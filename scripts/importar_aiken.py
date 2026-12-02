#!/usr/bin/env python3
"""Convierte un banco en formato Aiken o Markdown al formato .txt del simulador.

Uso:
    python scripts/importar_aiken.py entrada.txt [-o salida.txt] [--titulo "..."] [--dedupe]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from aiken import convert_aiken, looks_like_aiken  # noqa: E402

__all__ = ["convert_aiken", "looks_like_aiken", "main"]


def _read_text(path: Path) -> str:
    data = path.read_bytes()
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("latin-1")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Convierte un archivo Aiken (.txt/.md) al formato del simulador.")
    parser.add_argument("entrada", type=Path, help="fichero de entrada en formato Aiken")
    parser.add_argument("-o", "--output", type=Path, help="fichero .txt de salida (por defecto imprime por pantalla)")
    parser.add_argument("--titulo", default="", help="directiva @titulo opcional para la cabecera")
    parser.add_argument("--dedupe", action="store_true", help="elimina preguntas duplicadas exactas")
    args = parser.parse_args(argv)

    try:
        raw = _read_text(args.entrada)
    except OSError as error:
        print(f"No se pudo leer {args.entrada}: {error}", file=sys.stderr)
        return 1

    canonical, warnings = convert_aiken(raw, title=args.titulo, dedupe=args.dedupe, source=args.entrada.name)
    for warning in warnings:
        print(f"Aviso: {warning}", file=sys.stderr)
    if not canonical.strip():
        print("No se han encontrado preguntas válidas en formato Aiken.", file=sys.stderr)
        return 1

    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(canonical, encoding="utf-8")
        count = sum(1 for line in canonical.splitlines() if line.startswith("P: "))
        print(f"{count} {'pregunta' if count == 1 else 'preguntas'} en {args.output}")
    else:
        sys.stdout.write(canonical)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
