"""Construye el ejecutable Windows con PyInstaller y bancos versionados."""
import argparse
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from preparar_web import ROOT, export_questions


def build_exe(output):
    with tempfile.TemporaryDirectory(prefix="testautoescuela-build-") as temp:
        work = Path(temp)
        bank_dir = work / "preguntas"
        export_questions(bank_dir)
        asset_root = ROOT / "web"
        data = ["--add-data", f"{bank_dir}:preguntas",
                "--add-data", f"{asset_root / 'portada.png'}:web",
                "--add-data", f"{asset_root / 'icono.png'}:web",
                "--add-data", f"{asset_root / 'fotos'}:web/fotos"]
        icon = ROOT / "web" / "icono.ico"
        config = os.environ.get("TESTAUTOESCUELA_CATALOGO", "").strip()
        if config:
            (work / "catalogo-url.txt").write_text(config, encoding="utf-8")
            data += ["--add-data", f"{work / 'catalogo-url.txt'}:."]
        subprocess.run([sys.executable, "-m", "PyInstaller", "--noconfirm", "--onefile",
                        "--windowed", "--name", "TestAutoescuela", "--icon", str(icon),
                        "--distpath", str(output.resolve()), "--workpath", str(work / "build"),
                        "--specpath", str(work), *data, "test_app.py"], cwd=ROOT, check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", type=Path, default=ROOT / "dist")
    build_exe(parser.parse_args().output)
