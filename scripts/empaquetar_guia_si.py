"""Empaqueta y cifra la guía local de SI para el catálogo web privado."""

import argparse
import base64
import getpass
import hashlib
import json
import os
import re
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def bundle(folder):
    page = (folder / "pagina.html").read_text(encoding="utf-8")
    page = re.sub(r'<link\b[^>]*href="https?://[^"]+"[^>]*>\s*', "", page, flags=re.I)
    page = re.sub(
        r'<script src="([\w-]+\.js)"></script>',
        lambda match: "<script>\n" + re.sub(r"</script", r"<\\/script",
            (folder / match[1]).read_text(encoding="utf-8"), flags=re.I) + "\n</script>",
        page,
    )
    csp = ("default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
           "img-src data:; base-uri 'none'; form-action 'none'")
    page = page.replace("<head>", f'<head><meta http-equiv="Content-Security-Policy" content="{csp}">', 1)
    original = "current = (location.hash||'#inicio').slice(1) || 'inicio';"
    if original not in page:
        raise ValueError("Ha cambiado la navegación de la guía de estudio.")
    return page.replace(original, """const [topic, simulator] = location.hash.slice(1).split('/');
    current = topic || 'inicio';""").replace(
        "render(true);\n  }\n  window.addEventListener('hashchange', fromHash);",
        """render(true);
    const tab = Array.from(document.querySelectorAll('.tab')).find(el => el.dataset.sim === simulator);
    if (tab) {
      showSim(simulator);
      document.getElementById('simcard').scrollIntoView();
    }
  }
  window.addEventListener('hashchange', fromHash);""",
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("guia", type=Path)
    parser.add_argument("salida", type=Path)
    args = parser.parse_args()
    password = os.environ.get("PRIVADO_PASSWORD") or getpass.getpass("Contraseña del catálogo privado: ")
    salt, iv, iterations = os.urandom(16), os.urandom(12), 600_000
    key = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations, dklen=32)
    content = json.dumps({"html": bundle(args.guia)}, ensure_ascii=False).encode("utf-8")
    encrypted = AESGCM(key).encrypt(iv, content, None)
    envelope = {"version": 1, "kdf": "PBKDF2-SHA256", "iterations": iterations}
    for name, value in (("salt", salt), ("iv", iv), ("data", encrypted)):
        envelope[name] = base64.b64encode(value).decode("ascii")
    args.salida.write_text(json.dumps(envelope), encoding="utf-8")


if __name__ == "__main__":
    main()
