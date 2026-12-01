"""Crea el zip para repartir: el ejecutable, el LÉEME y un test de ejemplo.

Uso:
    python scripts/crear_zip.py dist/TestAutoescuela.exe dist/TestAutoescuela-Windows.zip
"""
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXTRAS = [ROOT / "distribucion" / "LEEME.txt", ROOT / "distribucion" / "ejemplo-test.txt"]


def crear_zip(exe, salida):
    exe, salida = Path(exe), Path(salida)
    if not exe.is_file():
        raise SystemExit(f"No encuentro el ejecutable: {exe}")
    salida.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(salida, "w", zipfile.ZIP_DEFLATED) as zf:
        # el LÉEME va primero para que sea lo primero que se vea al abrir el zip
        zf.write(EXTRAS[0], EXTRAS[0].name)
        zf.write(exe, "TestAutoescuela.exe")
        zf.write(EXTRAS[1], EXTRAS[1].name)
    print(f"Zip creado: {salida} ({salida.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Uso: python scripts/crear_zip.py TestAutoescuela.exe salida.zip")
    crear_zip(sys.argv[1], sys.argv[2])
