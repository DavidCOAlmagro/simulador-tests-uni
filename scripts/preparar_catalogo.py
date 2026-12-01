"""Prepara los archivos para el repositorio de preguntas por separado."""
import argparse
import shutil
from pathlib import Path

from preparar_web import ROOT, export_questions


def prepare(output):
    output.mkdir(parents=True, exist_ok=True)
    if any(output.iterdir()):
        raise SystemExit("Elige una carpeta vacía para no sobrescribir archivos.")
    shutil.copytree(ROOT / "catalogo-repo", output, dirs_exist_ok=True, ignore=shutil.ignore_patterns("__pycache__"))
    for name in ("test_app.py", "catalogo.py", "LICENSE"):
        shutil.copyfile(ROOT / name, output / name)
    export_questions(output / "preguntas")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    prepare(parser.parse_args().output)
