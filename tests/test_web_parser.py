import dataclasses
import json
import subprocess
import unittest
from pathlib import Path

from catalogo import build_catalog
from test_app import load_bank, parse_text


def export(question):
    value = dataclasses.asdict(question)
    del value["source"]
    value["correct"] = sorted(value["correct"])
    value["key"] = question.key
    return value


class WebParserTest(unittest.TestCase):
    def test_parser_matches_python(self):
        for path in sorted(Path("preguntas").rglob("*.txt")):
            with self.subTest(path=path):
                data = path.read_bytes()
                try:
                    bank_text = data.decode("utf-8-sig")
                except UnicodeDecodeError:
                    bank_text = data.decode("latin-1")
                bank = load_bank(path)
                self.compare(bank_text, bank.settings, bank.questions, path.name)

    def test_fenced_code_multiple_answers_and_skipped_option(self):
        text = "@preguntas: 3\nT: Uno\nP: Código\n```\na) variable\n```\nc) Sí\nd) No\ne) Otra\nR: c y e\nE: Explicación\n---\nP: Mala\na) Única\nR: a"
        settings, questions, _ = parse_text(text)
        self.compare(text, settings, questions, "prueba.txt")

    def test_catalog_courses_match_python(self):
        root = Path("preguntas")
        catalog = build_catalog(root)
        outcome = subprocess.run(
            ["node", "--input-type=module", "-e",
             "import {readCatalog} from './web/bancos.mjs'; import {readFileSync} from 'node:fs';"
             "const data=JSON.parse(readFileSync(0,'utf8'));"
             "console.log(JSON.stringify(await readCatalog(data)));"],
            input=json.dumps(catalog).encode("utf-8"), capture_output=True, check=True
        )
        parsed = {bank["id"]: bank for bank in json.loads(outcome.stdout)}
        self.assertEqual(len(parsed), len(catalog["banks"]))
        for entry in catalog["banks"]:
            path = entry["path"]
            parts = path.split("/")
            bank = load_bank(root / path)
            loaded = parsed["cat:" + path]
            expected_course = parts[0] if len(parts) == 3 else "Sin curso"
            expected_subject = parts[1] if len(parts) == 3 else parts[0]
            self.assertEqual((loaded["course"], loaded["subject"], loaded["name"]),
                             (expected_course, expected_subject, parts[-1]))
            self.assertEqual(loaded["settings"], bank.settings)
            questions = []
            for question in loaded["questions"]:
                value = dict(question)
                value.pop("images", None)
                value.pop("file", None)
                questions.append(value)
            self.assertEqual(questions, list(map(export, bank.questions)))

    def compare(self, bank_text, settings, questions, path):
        outcome = subprocess.run(
            ["node", "--input-type=module", "-e",
             "import {parseBank} from './web/bancos.mjs'; import {readFileSync} from 'node:fs';"
             "console.log(JSON.stringify(await parseBank(readFileSync(0,'utf8'),process.argv[1])));", path],
            input=bank_text.encode("utf-8"), capture_output=True, check=True
        )
        parsed = json.loads(outcome.stdout)
        self.assertEqual(parsed["settings"], settings)
        self.assertEqual(parsed["questions"], list(map(export, questions)))

