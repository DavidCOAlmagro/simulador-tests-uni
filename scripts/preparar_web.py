"""Prepara una web estática con los bancos públicos versionados."""
import argparse
import html
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from catalogo import build_catalog


def tracked_questions():
    names = subprocess.check_output(["git", "-C", str(ROOT), "ls-files", "-z", "--", "preguntas"])
    return [ROOT / name for name in names.decode("utf-8").split("\0") if name]


def export_questions(output):
    for source in tracked_questions():
        relative = source.relative_to(ROOT / "preguntas")
        destination = output / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)


def build_web(output, local=False):
    if not local and (output / "fotos-locales").exists():
        raise SystemExit("Selecciona otra carpeta para la web pública. Esta contiene fotos locales.")
    output.mkdir(parents=True, exist_ok=True)
    for name in ("index.html", "estilo.css", "app.mjs", "bancos.mjs", "quiz.mjs", "offline.js",
                 "siStudyResources.mjs", "siStudyReader.mjs", "portada.png", "icono.png"):
        shutil.copyfile(ROOT / "web" / name, output / name)
    pdf_source = ROOT / "node_modules" / "pdfjs-dist"
    if not pdf_source.is_dir():
        raise SystemExit("Ejecuta npm ci --omit=optional para instalar el lector PDF.")
    pdf_output = output / "pdfjs"
    pdf_output.mkdir(exist_ok=True)
    for name in ("pdf.min.mjs", "pdf.worker.min.mjs", "pdf.renderer.min.mjs"):
        shutil.copyfile(pdf_source / "legacy" / "build" / name, pdf_output / name)
    shutil.copyfile(pdf_source / "LICENSE", pdf_output / "LICENSE")
    for folder in ("cmaps", "iccs", "standard_fonts", "wasm"):
        shutil.copytree(pdf_source / folder, pdf_output / folder, dirs_exist_ok=True)
    shutil.copytree(ROOT / "web" / "fotos", output / "fotos", dirs_exist_ok=True)
    address = html.escape(os.environ.get("TESTAUTOESCUELA_CATALOGO", "").strip(), quote=True)
    if address:
        index = output / "index.html"
        content = index.read_text(encoding="utf-8")
        index.write_text(content.replace('name="catalog-url" content=""',
                                        f'name="catalog-url" content="{address}"'), encoding="utf-8")
    if local:
        catalog = build_catalog(ROOT / "preguntas")
        user = Path(os.environ["LOCALAPPDATA"]) / "TestAutoescuela" / "bocetos"
        photos = [user / f"foto-{number}.jpg" for number in range(1, 6)]
        if all(photo.is_file() for photo in photos):
            target = output / "fotos-locales"
            target.mkdir(exist_ok=True)
            for photo in photos:
                shutil.copyfile(photo, target / photo.name)
            index = output / "index.html"
            content = index.read_text(encoding="utf-8")
            index.write_text(content.replace("<meta name=\"catalog-url\"", "<meta name=\"fotos-locales\" content=\"1\">\n  <meta name=\"catalog-url\""), encoding="utf-8")
    else:
        with tempfile.TemporaryDirectory() as temp:
            questions = Path(temp)
            export_questions(questions)
            catalog = build_catalog(questions)
    (output / "catalogo.json").write_text(json.dumps(catalog, ensure_ascii=False), encoding="utf-8")
    (output / ".nojekyll").touch()
    print(f"{len(catalog['banks'])} bancos en {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--solo-bancos", action="store_true", help="copia solo los bancos versionados")
    parser.add_argument("--local", action="store_true", help="prepara una vista privada para localhost, con bancos y fotos locales")
    args = parser.parse_args()
    if args.solo_bancos:
        export_questions(args.output)
    else:
        build_web(args.output, args.local)
