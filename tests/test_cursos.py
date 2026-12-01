import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import test_app

BANK = "P: ¿Cuánto es 2 + 2?\na) 3\nb) 4\nR: b\n"


class CourseStructureTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.questions = root / "preguntas"
        self.cache = root / ".catalogo"
        self.app = root / "_MEI"
        for relative in ("3.º/ArCO/arco.txt", "2.º/Sistemas Operativos/so.txt",
                         "Vieja/antigua.txt", "suelto.txt"):
            path = self.questions / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(BANK, encoding="utf-8")
        (self.questions / "Vieja" / "img").mkdir()
        (self.questions / "Vieja" / "img" / "figura.png").write_bytes(b"PNG")
        self.patch = patch.multiple(test_app, APP_DIR=self.app, QUESTIONS_DIR=self.questions,
                                    CATALOG_CACHE=self.cache)
        self.patch.start()
        self.addCleanup(self.patch.stop)

    def test_courses_and_subjects_are_read_by_level(self):
        self.assertEqual(test_app.list_courses(), ["2.º", "3.º", test_app.NO_COURSE])
        self.assertEqual(test_app.list_subjects("3.º"), ["ArCO"])
        self.assertEqual(test_app.list_subjects("2.º"), ["Sistemas Operativos"])
        self.assertEqual(test_app.list_subjects(test_app.NO_COURSE), ["Sin asignatura", "Vieja"])
        self.assertEqual(test_app.list_subjects(), ["ArCO", "Sin asignatura", "Sistemas Operativos", "Vieja"])
        self.assertEqual([p.name for p in test_app.subject_files("3.º", "ArCO")], ["arco.txt"])
        self.assertEqual([p.name for p in test_app.subject_files(test_app.NO_COURSE, "Vieja")], ["antigua.txt"])
        self.assertEqual(test_app.subject_dir("2.º", "Sistemas Operativos"),
                         self.questions / "2.º" / "Sistemas Operativos")

    def test_identities_keep_old_saved_settings_working(self):
        path = self.questions / "3.º" / "ArCO" / "arco.txt"
        self.assertEqual(test_app.bank_identity(path), "local:3.º/ArCO/arco.txt")
        self.assertEqual(set(test_app.bank_identities(path)),
                         {"local:3.º/ArCO/arco.txt", "local:ArCO/arco.txt"})


if __name__ == "__main__":
    unittest.main()
