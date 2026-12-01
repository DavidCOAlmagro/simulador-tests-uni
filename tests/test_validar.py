import sys
import tempfile
import unittest
from pathlib import Path

# validar.py vive en la plantilla del catálogo
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "catalogo-repo"))
from validar import validate  # noqa: E402

COMPLETA = """P: ¿Cuánto es 2 + 2?
a) Tres
b) Cuatro
c) Cinco
R: b
E: La correcta es la b), porque 2 + 2 = 4.
a) Incorrecta. Tres es 2 + 1.
c) Incorrecta. Cinco es 2 + 3.
Fuente: Mis apuntes.
Verificación: comprobada
"""
SIN_LAS_MALAS = COMPLETA.replace("a) Incorrecta. Tres es 2 + 1.\n", "")
SIN_REVISAR = """P: ¿Cuánto es 3 + 3?
a) Seis
b) Siete
R: a
E: Es seis.
Verificación: sin revisar
"""
ANTIGUA = """P: ¿Cuánto es 1 + 1?
a) Dos
b) Tres
R: a
E: Es dos.
Fuente: Vieja.
Verificación: comprobada
"""


def carpeta(root, nombre, texto):
    banco = root / nombre / "3.º" / "Mates" / "sumas.txt"
    banco.parent.mkdir(parents=True)
    banco.write_text(texto, encoding="utf-8")
    return root / nombre


class ValidarTest(unittest.TestCase):
    def comprobar(self, antes, despues):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            base = carpeta(root, "base", antes)
            nueva = carpeta(root, "nueva", despues)
            return validate(nueva, base)

    def test_nueva_con_todas_las_opciones_malas_explicadas(self):
        self.assertEqual(self.comprobar(ANTIGUA, ANTIGUA + "---\n" + COMPLETA), 2)

    def test_nueva_sin_explicar_una_opcion_mala_se_rechaza(self):
        with self.assertRaisesRegex(ValueError, r"por qué es incorrecta la opción a\)"):
            self.comprobar(ANTIGUA, ANTIGUA + "---\n" + SIN_LAS_MALAS)

    def test_sin_revisar_no_exige_explicacion_completa(self):
        self.assertEqual(self.comprobar(ANTIGUA, ANTIGUA + "---\n" + SIN_REVISAR), 2)

    def test_las_preguntas_antiguas_no_se_tocan(self):
        # La pregunta antigua no explica la opción mala, pero no ha cambiado: no se exige nada.
        self.assertEqual(self.comprobar(ANTIGUA, ANTIGUA), 1)


if __name__ == "__main__":
    unittest.main()
