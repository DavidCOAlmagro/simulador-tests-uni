import http.server
import json
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

import aiken
import test_app
from catalogo import build_catalog, catalog_root


STANDARD_AIKEN = """# Bloque 1

Sección introductoria sin preguntas

[BC01-L11-Q01] ¿Qué comando lista archivos en Linux?
A. rm
B. ls
C. cp
D. mv
ANSWER: B

[BC01-L3-Q02] Selecciona los números pares
a) 2
b) 3
c) 4
RESPUESTA: a, c
"""

FALSE_POSITIVE_CASES = """¿Qué opción es la correcta?
a) Primera opción que cita b) en el texto
b) Segunda opción real
ANSWER: b

¿Qué indica un texto que termina en ANSWER: A
A. Nada especial
B. Otra cosa
ANSWER: A

Enunciado que menciona a) algo y b) otro sin tabulador
A. Opción uno
B. Opción dos
ANSWER: B
"""

CANONICAL_WITH_CODE = """P: ¿Qué imprime este bloque?
```
ANSWER: A
```
a) Nada
b) Error
R: a
E: No tiene nada que ver con ANSWER: B en la explicación.
"""


class AikenPythonTest(unittest.TestCase):
    def test_looks_like_aiken_detection(self):
        self.assertTrue(aiken.looks_like_aiken(STANDARD_AIKEN))
        self.assertTrue(aiken.looks_like_aiken("¿2+2? A. 3 B. 4 ANSWER: B"))
        self.assertTrue(aiken.looks_like_aiken("Pregunta\n1. Uno\n2. Dos\nRESPUESTA: 1\n"))
        self.assertFalse(aiken.looks_like_aiken(CANONICAL_WITH_CODE))
        self.assertFalse(aiken.looks_like_aiken("P: ¿2+2?\na) 3\nb) 4\nR: b\n"))
        self.assertFalse(aiken.looks_like_aiken("Apuntes normales.\nRespuesta: ver el libro.\n"))

    def test_standard_markdown_headings_orphan_section_and_topics(self):
        canonical, warnings = aiken.convert_aiken(STANDARD_AIKEN, title="Banco Aiken")
        self.assertEqual(warnings, [])
        settings, questions, parse_warnings = test_app.parse_text(canonical, "aiken.txt")
        self.assertEqual(parse_warnings, [])
        self.assertEqual(settings.get("titulo"), "Banco Aiken")
        self.assertEqual(len(questions), 2)
        self.assertEqual(questions[0].topic, "L11")
        self.assertEqual(questions[0].text, "[BC01-L11-Q01] ¿Qué comando lista archivos en Linux?")
        self.assertEqual(questions[0].correct, frozenset({1}))
        self.assertEqual(test_app.review_label(questions[0]), "Sin revisar")
        self.assertEqual(questions[1].topic, "L03")
        self.assertEqual(questions[1].correct, frozenset({0, 2}))

    def test_inline_numbered_and_rollback(self):
        sample = """¿Cuál es protocolo de aplicación? A. IP B. HTTP C. ICMP ANSWER: B

Ordena los pasos del proceso:
1. Analizar requisitos
2. Diseñar arquitectura
A. 1 luego 2
B. 2 luego 1
ANSWER: A

¿Cuál es la capital de Francia?
1. Madrid
2. París
3. Roma
RESPUESTA: 2
"""
        canonical, warnings = aiken.convert_aiken(sample)
        self.assertEqual(warnings, [])
        _, questions, parse_warnings = test_app.parse_text(canonical)
        self.assertEqual(parse_warnings, [])
        self.assertEqual(len(questions), 3)
        self.assertEqual(questions[0].options, ["IP", "HTTP", "ICMP"])
        self.assertEqual(questions[0].correct, frozenset({1}))
        self.assertIn("1. Analizar requisitos", questions[1].text)
        self.assertIn("2. Diseñar arquitectura", questions[1].text)
        self.assertEqual(questions[1].options, ["1 luego 2", "2 luego 1"])
        self.assertEqual(questions[1].correct, frozenset({0}))
        self.assertEqual(questions[2].options, ["Madrid", "París", "Roma"])
        self.assertEqual(questions[2].correct, frozenset({1}))

    def test_leading_answer_split(self):
        sample = (
            "[BC01-L02-Q01] Primera\nA. Sí\nB. No\n"
            "ANSWER: A BC01-L02-Q02 Segunda\nA. Uno\nB. Dos\nANSWER: B\n"
        )
        canonical, warnings = aiken.convert_aiken(sample)
        self.assertEqual(warnings, [])
        _, questions, parse_warnings = test_app.parse_text(canonical)
        self.assertEqual(parse_warnings, [])
        self.assertEqual(len(questions), 2)
        self.assertEqual(questions[0].correct, frozenset({0}))
        self.assertEqual(questions[1].topic, "L02")
        self.assertEqual(questions[1].correct, frozenset({1}))

    def test_false_positive_prevention(self):
        canonical, warnings = aiken.convert_aiken(FALSE_POSITIVE_CASES)
        self.assertEqual(warnings, [])
        _, questions, parse_warnings = test_app.parse_text(canonical)
        self.assertEqual(parse_warnings, [])
        self.assertEqual(len(questions), 3)
        self.assertEqual(questions[0].options[0], "Primera opción que cita b) en el texto")
        self.assertIn("ANSWER: A", questions[1].text)
        self.assertIn("a) algo y b) otro", questions[2].text)

    def test_dedupe_option(self):
        dup = "¿Cuánto es 2+2?\nA. 3\nB. 4\nANSWER: B\n\n¿Cuánto es 2+2?\nA. 3\nB. 4\nANSWER: B\n"
        c_all, _ = aiken.convert_aiken(dup, dedupe=False)
        c_uniq, _ = aiken.convert_aiken(dup, dedupe=True)
        self.assertEqual(len(test_app.parse_text(c_all)[1]), 2)
        self.assertEqual(len(test_app.parse_text(c_uniq)[1]), 1)

    def test_python_js_parity(self):
        samples = [
            STANDARD_AIKEN,
            FALSE_POSITIVE_CASES,
            "¿2+2? A. 3 B. 4 ANSWER: B\n",
            "Ordena:\n1. Primero\n2. Segundo\nA. 1-2\nB. 2-1\nANSWER: A\n",
            "Capital:\n1) Madrid\n2) París\nRESPUESTA: 2\n",
            CANONICAL_WITH_CODE,
            "Texto cualquiera sin preguntas.\n",
            "Pregunta sin respuesta\nA. Uno\nB. Dos\n",
        ]
        script = (
            "import {looksLikeAiken, convertAikenToCanonical, parseBank} from './web/bancos.mjs';"
            "import {readFileSync} from 'node:fs';"
            "const samples = JSON.parse(readFileSync(0, 'utf8'));"
            "const out = [];"
            "for (const text of samples) {"
            "  const detected = looksLikeAiken(text);"
            "  const conv = convertAikenToCanonical(text, 'muestra.txt');"
            "  const parsed = conv.text ? await parseBank(conv.text, 'muestra.txt') : null;"
            "  out.push({detected, text: conv.text, warnings: conv.warnings, count: parsed ? parsed.questions.length : 0, parseWarnings: parsed ? parsed.warnings : []});"
            "}"
            "console.log(JSON.stringify(out));"
        )
        outcome = subprocess.run(
            ["node", "--input-type=module", "-e", script],
            input=json.dumps(samples).encode("utf-8"),
            capture_output=True,
            check=True,
        )
        js_results = json.loads(outcome.stdout)
        for sample, js_res in zip(samples, js_results):
            with self.subTest(sample=sample[:40]):
                self.assertEqual(js_res["detected"], aiken.looks_like_aiken(sample))
                py_text, py_warnings = aiken.convert_aiken(sample, source="muestra.txt")
                self.assertEqual(js_res["text"], py_text)
                self.assertEqual(js_res["warnings"], py_warnings)
                if py_text:
                    _, py_qs, py_parse_warnings = test_app.parse_text(py_text, "muestra.txt")
                    self.assertEqual(py_parse_warnings, [])
                    self.assertEqual(js_res["parseWarnings"], [])
                    self.assertEqual(js_res["count"], len(py_qs))

    def test_cli_script_importar_aiken(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src = root / "entrada.md"
            out = root / "salida.txt"
            src.write_text(STANDARD_AIKEN + "\n" + STANDARD_AIKEN, encoding="utf-8")
            proc = subprocess.run(
                [sys.executable, "scripts/importar_aiken.py", str(src), "-o", str(out),
                 "--titulo", "Prueba CLI", "--dedupe"],
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertIn("2 preguntas", proc.stdout)
            bank = test_app.load_bank(out)
            self.assertEqual(bank.warnings, [])
            self.assertEqual(bank.title, "Prueba CLI")
            self.assertEqual(len(bank.questions), 2)


class DesktopImportAndSyncTest(unittest.TestCase):
    def test_import_into_folder_converts_aiken_md_to_txt(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src = root / "tema_aiken.md"
            src.write_text(STANDARD_AIKEN, encoding="utf-8")
            folder = root / "preguntas" / "3.º" / "ISO II"
            dest, warnings = test_app.import_into_folder(src, folder)
            self.assertEqual(warnings, [])
            self.assertEqual(dest, folder / "tema_aiken.txt")
            self.assertTrue(dest.is_file())
            bank = test_app.load_bank(dest)
            self.assertEqual(bank.warnings, [])
            self.assertEqual(len(bank.questions), 2)
            self.assertEqual(bank.questions[0].topic, "L11")

            # Rechazar reemplazo si confirm_replace devuelve False
            skipped, warnings2 = test_app.import_into_folder(src, folder, confirm_replace=lambda _: False)
            self.assertIsNone(skipped)
            self.assertEqual(warnings2, [])

            # Un Aiken roto no se importa ni crea ficheros nuevos
            broken = root / "roto.md"
            broken.write_text("Pregunta sin respuesta\nA. Uno\nB. Dos\n", encoding="utf-8")
            bad_dest, bad_warnings = test_app.import_into_folder(broken, folder)
            self.assertIsNone(bad_dest)
            self.assertTrue(bad_warnings)
            self.assertFalse((folder / "roto.txt").exists())

    def test_cli_sync_with_catalog_url(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            bank_dir = root / "fuente" / "3.º" / "Redes"
            bank_dir.mkdir(parents=True)
            (bank_dir / "tema1.txt").write_text(
                "P: ¿Puerto de HTTPS?\na) 80\nb) 443\nR: b\n", encoding="utf-8"
            )
            payload = json.dumps(build_catalog(root / "fuente"), ensure_ascii=False).encode("utf-8")

            class Handler(http.server.BaseHTTPRequestHandler):
                def do_GET(self):
                    if self.path == "/catalogo.json":
                        self.send_response(200)
                        self.send_header("Content-Type", "application/json")
                        self.send_header("Content-Length", str(len(payload)))
                        self.end_headers()
                        self.wfile.write(payload)
                    else:
                        self.send_response(404)
                        self.end_headers()

                def log_message(self, format, *args):
                    pass

            server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            self.addCleanup(server.shutdown)
            self.addCleanup(server.server_close)

            url = f"http://127.0.0.1:{server.server_address[1]}/catalogo.json"
            data_dir = root / "datos"
            cache_dir = data_dir / ".catalogo"
            with patch.multiple(test_app, DATA_DIR=data_dir, CATALOG_CACHE=cache_dir):
                with self.assertRaises(SystemExit) as ctx1:
                    test_app.main(["--sync", "--catalog-url", url])
                self.assertEqual(ctx1.exception.code, 0)
                active = catalog_root(cache_dir)
                self.assertIsNotNone(active)
                self.assertTrue((active / "3.º" / "Redes" / "tema1.txt").is_file())
                self.assertEqual(test_app.load_settings().get("catalog_url"), url)

                # Segunda ejecución usando la URL guardada en ajustes.json
                with self.assertRaises(SystemExit) as ctx2:
                    test_app.main(["--sync"])
                self.assertEqual(ctx2.exception.code, 0)

                # Error de servidor devuelve código 1
                bad_url = f"http://127.0.0.1:{server.server_address[1]}/no-existe.json"
                with self.assertRaises(SystemExit) as ctx3:
                    test_app.main(["--sync", "--catalog-url", bad_url])
                self.assertEqual(ctx3.exception.code, 1)


if __name__ == "__main__":
    unittest.main()
