import tempfile
import unittest
from pathlib import Path

from catalogo import build_catalog, changes_text, describe_changes, install_catalog

BANK = "P: ¿Cuánto es 2 + 2?\na) 3\nb) 4\nR: b\nE: Dos más dos son cuatro.\n"
BANK2 = BANK + "---\nP: ¿Cuánto es 3 + 3?\na) 6\nb) 7\nR: a\nE: Tres más tres son seis.\n"


def make_catalog(root, banks):
    """Crea una carpeta de preguntas con los bancos dados {ruta: texto} y devuelve su catálogo."""
    folder = root / "preguntas"
    for relative, text in banks.items():
        path = folder / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    return build_catalog(folder)


class NovedadesTest(unittest.TestCase):
    def test_primera_vez_todo_es_nuevo(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            catalog = make_catalog(root, {"3.º/Mates/sumas.txt": BANK})
            changes = describe_changes(catalog, root / "cache")
            self.assertEqual(changes["added"], ["3.º/Mates/sumas.txt"])
            self.assertEqual(changes["changed"] + changes["removed"], [])
            self.assertIn("Nuevos: 1 banco (1 preguntas) en 3.º · Mates.", changes_text(changes))

    def test_sin_cambios_modificado_y_retirado(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            cache = root / "cache"
            install_catalog(make_catalog(root / "a", {"3.º/Mates/sumas.txt": BANK, "3.º/Mates/viejo.txt": BANK}), cache)

            igual = make_catalog(root / "b", {"3.º/Mates/sumas.txt": BANK, "3.º/Mates/viejo.txt": BANK})
            changes = describe_changes(igual, cache)
            self.assertEqual(changes["added"] + changes["changed"] + changes["removed"], [])

            nuevo = make_catalog(root / "c", {"3.º/Mates/sumas.txt": BANK2, "3.º/Mates/otro.txt": BANK})
            changes = describe_changes(nuevo, cache)
            self.assertEqual(changes["added"], ["3.º/Mates/otro.txt"])
            self.assertEqual(changes["changed"], ["3.º/Mates/sumas.txt"])
            self.assertEqual(changes["removed"], ["3.º/Mates/viejo.txt"])
            text = changes_text(changes)
            self.assertIn("Modificados: 1 banco (2 preguntas)", text)
            self.assertIn("Retirados: 1 banco", text)


if __name__ == "__main__":
    unittest.main()
