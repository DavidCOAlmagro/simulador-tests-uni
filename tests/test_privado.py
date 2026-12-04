"""Pruebas del descifrado de bancos privados en la app de escritorio."""
import base64
import hashlib
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from catalogo import catalog_root, install_private, private_url

BANCO = """@titulo: Banco secreto
T: Tema 1
P: ¿Cuánto es 2+2?
a) 3
b) 4
R: b
E: Porque 2+2 es 4.
   a) Incorrecta. Es 4.
Fuente: prueba
Verificación: comprobada
"""


def cifrar(catalogo, password, iterations=1000):
    """Mismo formato que scripts/cifrar_privado.py del repositorio del catálogo."""
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    salt, iv = os.urandom(16), os.urandom(12)
    key = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations, dklen=32)
    plain = json.dumps(catalogo, ensure_ascii=False).encode("utf-8")
    data = AESGCM(key).encrypt(iv, plain, None)
    b64 = lambda raw: base64.b64encode(raw).decode("ascii")
    return {"version": 1, "kdf": "PBKDF2-SHA256", "iterations": iterations,
            "salt": b64(salt), "iv": b64(iv), "data": b64(data)}


class PrivadoTests(unittest.TestCase):
    catalogo = {"version": 1, "banks": [{"path": "3.º/Secreta/secreto.txt", "text": BANCO}], "images": {}}

    def test_instalar_en_la_app(self):
        data = json.dumps(cifrar(self.catalogo, "clave123")).encode("utf-8")
        with tempfile.TemporaryDirectory() as tmp:
            cache = Path(tmp) / ".privado"
            with self.assertRaisesRegex(ValueError, "Contraseña incorrecta"):
                install_private(data, "otra-clave", cache)
            self.assertIsNone(catalog_root(cache))
            self.assertTrue(install_private(data, "clave123", cache))
            self.assertFalse(install_private(data, "clave123", cache))
            bank = catalog_root(cache) / "3.º" / "Secreta" / "secreto.txt"
            self.assertEqual(bank.read_text(encoding="utf-8"), BANCO)

    def test_formato_no_valido(self):
        malo = {"version": 1, "kdf": "PBKDF2-SHA256", "iterations": 10**9, "salt": "", "iv": "", "data": ""}
        for data in (b"no es json", b"[]", json.dumps(malo).encode()):
            with self.assertRaises(ValueError):
                install_private(data, "clave123", Path(tempfile.gettempdir()) / "no-se-usa")

    def test_guia_y_libro_ida_y_vuelta(self):
        import base64
        import hashlib
        import os
        import struct
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        from catalogo import BOOK_AAD, BOOK_MAGIC, decrypt_book, decrypt_guide, resource_url

        def key(salt):
            return hashlib.pbkdf2_hmac("sha256", b"clave123", salt, 1000, dklen=32)

        salt, iv = os.urandom(16), os.urandom(12)
        html = "<!DOCTYPE html><html><body>guia</body></html>"
        blob = {"version": 1, "kdf": "PBKDF2-SHA256", "iterations": 1000,
                "salt": base64.b64encode(salt).decode(), "iv": base64.b64encode(iv).decode(),
                "data": base64.b64encode(AESGCM(key(salt)).encrypt(
                    iv, json.dumps({"html": html}).encode(), None)).decode()}
        self.assertEqual(decrypt_guide(blob, "clave123"), html)
        with self.assertRaises(ValueError):
            decrypt_guide(blob, "otra")
        pdf = b"%PDF-1.6\n" + bytes(range(256))
        data = BOOK_MAGIC + salt + struct.pack(">I", 1000) + iv + AESGCM(key(salt)).encrypt(iv, pdf, BOOK_AAD)
        self.assertEqual(decrypt_book(data, "clave123"), pdf)
        with self.assertRaises(ValueError):
            decrypt_book(data, "otra")
        with self.assertRaises(ValueError):
            decrypt_book(b"no es un libro" * 5, "clave123")
        self.assertEqual(resource_url("https://x.github.io/repo/catalogo.json?v=2", "aima.pdf.enc"),
                         "https://x.github.io/repo/aima.pdf.enc")

    def test_direccion_junto_al_catalogo(self):
        self.assertEqual(private_url("https://x.github.io/repo/catalogo.json?v=2"),
                         "https://x.github.io/repo/privado.enc.json")


if __name__ == "__main__":
    unittest.main()
