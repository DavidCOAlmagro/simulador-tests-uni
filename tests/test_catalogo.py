import tempfile
import unittest
from unittest.mock import patch

import test_app
from pathlib import Path

from catalogo import build_catalog, install_catalog, catalog_root

BANK = "P: ¿Cuánto es 2 + 2?\na) 3\nb) 4\nR: b\nE: La respuesta es cuatro.\n"


class RespuestaTest(unittest.TestCase):
    def test_respuesta_e_no_se_confunde_con_la_conjuncion(self):
        letras = list("abcde")
        self.assertEqual(test_app._parse_answer("e", letras)[0], {4})
        self.assertEqual(test_app._parse_answer("a, e", letras)[0], {0, 4})
        self.assertEqual(test_app._parse_answer("a e c", letras)[0], {0, 2})
        self.assertEqual(test_app._parse_answer("a y c", letras)[0], {0, 2})


class CatalogTest(unittest.TestCase):
    def test_build_install_and_keep_last_valid_version(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subject = root / "preguntas" / "3.º" / "Matemáticas"
            subject.mkdir(parents=True)
            bank = subject / "sumas.txt"
            bank.write_text(BANK, encoding="utf-8")
            catalog = build_catalog(root / "preguntas")
            self.assertEqual(len(catalog["banks"]), 1)
            self.assertEqual(catalog["banks"][0]["path"], "3.º/Matemáticas/sumas.txt")
            cache = root / "cache"
            self.assertTrue(install_catalog(catalog, cache))
            self.assertFalse(install_catalog(catalog, cache))
            active = catalog_root(cache)
            self.assertEqual((active / "3.º" / "Matemáticas" / bank.name).read_text(encoding="utf-8"), BANK)
            catalog["banks"][0]["path"] = "../fuera.txt"
            with self.assertRaises(ValueError):
                install_catalog(catalog, cache)
            self.assertEqual(catalog_root(cache), active)

    def test_three_levels_only_and_old_catalogs_still_install(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            deep = root / "preguntas" / "3.º" / "Matemáticas" / "extra"
            deep.mkdir(parents=True)
            (deep / "sumas.txt").write_text(BANK, encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "fuera de curso"):
                build_catalog(root / "preguntas")

            old = {"version": 1, "banks": [{"path": "Matemáticas/sumas.txt", "text": BANK}], "images": {}}
            cache = root / "cache"
            self.assertTrue(install_catalog(old, cache))
            self.assertEqual((catalog_root(cache) / "Matemáticas" / "sumas.txt").read_text(encoding="utf-8"), BANK)

    def test_missing_image_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "a.txt").write_text(BANK + "![Figura](img/no.png)\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                build_catalog(root)


    def test_bad_image_is_rejected_before_publication(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "a.txt").write_text(BANK + "![Figura](a.png)\n", encoding="utf-8")
            (root / "a.png").write_bytes(b"not a PNG")
            with self.assertRaisesRegex(ValueError, "Contenido de imagen no válido"):
                build_catalog(root)

    def test_frozen_bank_identity_is_independent_of_extraction_path(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            local = root / "perfil" / "preguntas"
            cache = root / "perfil" / ".catalogo"
            for app in [root / "_MEI123", root / "_MEI456"]:
                with patch.multiple(test_app, APP_DIR=app, QUESTIONS_DIR=local, CATALOG_CACHE=cache):
                    name = test_app.bank_identity(app / "preguntas" / "3.º" / "Curso" / "tema.txt")
                    self.assertEqual(name, "incluido:3.º/Curso/tema.txt")
                    self.assertIn("incluido:Curso/tema.txt", set(test_app.bank_identities(
                        app / "preguntas" / "3.º" / "Curso" / "tema.txt")))


if __name__ == "__main__":
    unittest.main()
