"""Catálogo estático de bancos .txt y sus imágenes."""
import argparse
import base64
import hashlib
import json
import re
import tempfile
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import urlopen


MAX_BYTES = 30 * 1024 * 1024
PRIVATE_NAME = "privado.enc.json"
MAX_ITERATIONS = 10_000_000
IMAGE_EXTENSIONS = {".png", ".gif"}
RESERVED = re.compile(r"^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])$", re.IGNORECASE)


def safe_path(value, extensions):
    if not isinstance(value, str):
        raise ValueError("El catálogo contiene una ruta no válida.")
    parts = value.split("/")
    if any(not part or part.startswith(".") or part.endswith((" ", "."))
           or re.search(r'[<>:"\\|?*\x00-\x1f]', part) or RESERVED.fullmatch(part.split(".")[0].rstrip())
           for part in parts) or Path(value).suffix.lower() not in extensions:
        raise ValueError(f"Ruta de catálogo no válida: {value}")
    return Path(*parts)


def validate_image(path, data):
    signatures = (b"\x89PNG\r\n\x1a\n",) if path.suffix.lower() == ".png" else (b"GIF87a", b"GIF89a")
    if not data.startswith(signatures):
        raise ValueError(f"Contenido de imagen no válido: {path.name}")


def build_catalog(root, paths=None):
    from test_app import image_paths, load_bank

    root = root.resolve()
    paths = sorted(root.rglob("*.txt")) if paths is None else sorted(paths)
    entries = []
    images = {}
    for path in paths:
        relative = path.relative_to(root).as_posix()
        if len(safe_path(relative, {".txt"}).parts) > 3 or not path.resolve().is_relative_to(root):
            raise ValueError(f"Banco fuera de curso o asignatura: {relative}")
        bank = load_bank(path)
        if bank.warnings or not bank.questions:
            raise ValueError("\n".join(bank.warnings) or f"{relative}: no contiene preguntas")
        data = path.read_bytes()
        try:
            content = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            content = data.decode("latin-1")
        entries.append({"path": relative, "text": content})
        for question in bank.questions:
            for name in image_paths(question.text + "\n" + question.explanation):
                target = path.parent / safe_path(name, IMAGE_EXTENSIONS)
                image_key = target.relative_to(root).as_posix()
                if not target.resolve().is_relative_to(root) or not target.is_file():
                    raise ValueError(f"Imagen no válida: {image_key}")
                if image_key not in images:
                    data = target.read_bytes()
                    validate_image(target, data)
                    images[image_key] = base64.b64encode(data).decode("ascii")
    if not entries:
        raise ValueError("El catálogo no contiene bancos.")
    return {"version": 1, "banks": entries, "images": images}


def catalog_root(cache):
    try:
        version = (cache / "actual").read_text(encoding="ascii").strip()
    except (OSError, UnicodeError):
        return None
    if re.fullmatch(r"[a-f0-9]{64}", version):
        root = cache / version
        if root.is_dir():
            return root
    return None


def install_catalog(catalog, cache):
    from test_app import image_paths, load_bank

    if (not isinstance(catalog, dict) or catalog.get("version") != 1
            or not isinstance(catalog.get("banks"), list) or not catalog["banks"]
            or not isinstance(catalog.get("images"), dict)):
        raise ValueError("El formato del catálogo no es válido.")
    payload = json.dumps(catalog, ensure_ascii=False, sort_keys=True).encode("utf-8")
    if len(payload) > MAX_BYTES:
        raise ValueError("El catálogo supera el tamaño admitido.")
    version = hashlib.sha256(payload).hexdigest()
    dest = cache / version
    if catalog_root(cache) == dest:
        return False

    cache.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=cache, prefix="descarga-") as stage:
        folder = Path(stage) / "preguntas"
        folder.mkdir()
        bank_paths = []
        seen = set()
        for entry in catalog["banks"]:
            if not isinstance(entry, dict) or not isinstance(entry.get("text"), str):
                raise ValueError("El catálogo contiene un banco no válido.")
            relative = safe_path(entry.get("path"), {".txt"})
            if len(relative.parts) > 3 or str(relative).casefold() in seen:
                raise ValueError(f"Banco duplicado o fuera de curso/asignatura: {relative}")
            seen.add(str(relative).casefold())
            path = folder / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(entry["text"], encoding="utf-8", newline="")
            bank_paths.append(path)

        for name, encoded in catalog["images"].items():
            relative = safe_path(name, IMAGE_EXTENSIONS)
            if str(relative).casefold() in seen or not isinstance(encoded, str):
                raise ValueError(f"Imagen duplicada o no válida: {name}")
            seen.add(str(relative).casefold())
            path = folder / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            data = base64.b64decode(encoded, validate=True)
            validate_image(path, data)
            path.write_bytes(data)

        for path in bank_paths:
            bank = load_bank(path)
            if bank.warnings or not bank.questions:
                raise ValueError("\n".join(bank.warnings) or f"{path.name}: no contiene preguntas")
            for question in bank.questions:
                for image in image_paths(question.text + "\n" + question.explanation):
                    safe_path(image, IMAGE_EXTENSIONS)

        if not dest.exists():
            try:
                folder.rename(dest)
            except OSError:
                if not dest.is_dir():
                    raise
        pointer = Path(stage) / "actual"
        pointer.write_text(version, encoding="ascii")
        pointer.replace(cache / "actual")
    return True


def valid_url(url):
    address = urlsplit(url)
    return bool(address.hostname and (address.scheme == "https" or (
        address.scheme == "http" and address.hostname in {"localhost", "127.0.0.1", "::1"}
    )))


def download_catalog(url, cache):
    return install_catalog(fetch_catalog(url), cache)


def describe_changes(catalog, cache):
    """Compara el catálogo descargado con el instalado: bancos nuevos, modificados y retirados."""
    from test_app import parse_text

    root = catalog_root(cache)
    installed = {}
    if root:
        for path in root.rglob("*.txt"):
            installed[path.relative_to(root).as_posix()] = path.read_bytes().decode("utf-8")  # sin cambiar los saltos de línea
    new = {}
    for entry in catalog.get("banks", []):
        if isinstance(entry, dict) and isinstance(entry.get("path"), str) and isinstance(entry.get("text"), str):
            new[entry["path"]] = entry["text"]
    added = [p for p in new if p not in installed]
    changed = [p for p in new if p in installed and new[p] != installed[p]]
    removed = [p for p in installed if p not in new]
    questions = {p: len(parse_text(new[p], p)[1]) for p in added + changed}
    return {"added": added, "changed": changed, "removed": removed, "questions": questions}


def changes_text(changes):
    """Resume los cambios en una frase por tipo, para enseñarlos antes de actualizar."""
    def part(label, paths):
        if not paths:
            return ""
        subjects = sorted({" · ".join(Path(p).parts[:-1]) or "Sin asignatura" for p in paths})
        count = sum(changes["questions"].get(p, 0) for p in paths)
        noun = "banco" if len(paths) == 1 else "bancos"
        text = f"{label}: {len(paths)} {noun}"
        if count:
            text += f" ({count} preguntas)"
        return text + " en " + ", ".join(subjects) + ". "

    text = part("Nuevos", changes["added"]) + part("Modificados", changes["changed"]) + part("Retirados", changes["removed"])
    return text.strip()


def read_url(url, what="catálogo", limit=MAX_BYTES):
    if not valid_url(url):
        raise ValueError(f"Introduce una dirección HTTPS del {what}.")
    try:
        with urlopen(url, timeout=15) as response:
            if not valid_url(response.url):
                raise ValueError(f"La dirección final del {what} no es válida.")
            data = response.read(limit + 1)
    except HTTPError as error:
        raise ValueError(f"El servidor del {what} respondió con código {error.code}.") from error
    except (URLError, TimeoutError) as error:
        raise ValueError(f"No se pudo conectar con el {what}. Comprueba la red o la dirección.") from error
    if len(data) > limit:
        raise ValueError(f"El {what} supera el tamaño admitido.")
    return data


def fetch_catalog(url):
    data = read_url(url)
    try:
        return json.loads(data)
    except (UnicodeError, ValueError) as error:
        raise ValueError("El servidor no devolvió un catálogo JSON válido.") from error


def private_url(catalog_url):
    """Dirección de los bancos privados: el privado.enc.json junto al catalogo.json."""
    address = urlsplit(catalog_url)
    folder = address.path.rsplit("/", 1)[0]
    return address._replace(path=f"{folder}/{PRIVATE_NAME}", query="", fragment="").geturl()


def derive_key(password, salt, iterations):
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations, dklen=32)


def decrypt_catalog(blob, password):
    """Descifra un catálogo cifrado con scripts/cifrar_privado.py (PBKDF2-SHA256 + AES-256-GCM)."""
    try:
        from cryptography.exceptions import InvalidTag
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    except ImportError as error:
        raise ValueError("Para descifrar hace falta el paquete cryptography: "
                         "python -m pip install cryptography") from error
    try:
        iterations = blob["iterations"]
        if (blob.get("version") != 1 or blob.get("kdf") != "PBKDF2-SHA256"
                or not isinstance(iterations, int) or not 0 < iterations <= MAX_ITERATIONS):
            raise ValueError
        salt, iv, data = (base64.b64decode(blob[key], validate=True) for key in ("salt", "iv", "data"))
    except (AttributeError, KeyError, TypeError, ValueError) as error:
        raise ValueError("El archivo de bancos privados no tiene un formato válido.") from error
    try:
        plain = AESGCM(derive_key(password, salt, iterations)).decrypt(iv, data, None)
    except (InvalidTag, ValueError) as error:
        raise ValueError("Contraseña incorrecta.") from error
    try:
        return json.loads(plain.decode("utf-8"))
    except (UnicodeError, ValueError) as error:
        raise ValueError("El contenido descifrado no es un catálogo válido.") from error


def install_private(data, password, cache):
    """Descifra los bytes de un privado.enc.json y deja sus bancos en cache."""
    if len(data) > MAX_BYTES:
        raise ValueError("El archivo de bancos privados supera el tamaño admitido.")
    try:
        blob = json.loads(data)
    except (UnicodeError, ValueError) as error:
        raise ValueError("El archivo de bancos privados no es un JSON válido.") from error
    return install_catalog(decrypt_catalog(blob, password), cache)


STUDY_GUIDE = "guia-si.enc.json"
STUDY_BOOK = "aima.pdf.enc"
BOOK_MAGIC = b"AIMAFILE1"
BOOK_AAD = b"aima.pdf"
MAX_BOOK_BYTES = 100 * 1024 * 1024


def resource_url(catalog_url, name):
    """Dirección de un archivo publicado junto al catalogo.json."""
    address = urlsplit(catalog_url)
    folder = address.path.rsplit("/", 1)[0]
    return address._replace(path=f"{folder}/{name}", query="", fragment="").geturl()


def decrypt_guide(blob, password):
    """Descifra guia-si.enc.json y devuelve el HTML de la guía de estudio."""
    html = decrypt_catalog(blob, password).get("html")
    if not isinstance(html, str) or not html.lower().startswith("<!doctype html>"):
        raise ValueError("El archivo de la guía no tiene el formato esperado.")
    return html


def decrypt_book(data, password):
    """Descifra aima.pdf.enc (formato AIMAFILE1: sal, iteraciones, iv y AES-256-GCM)."""
    try:
        from cryptography.exceptions import InvalidTag
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    except ImportError as error:
        raise ValueError("Para descifrar hace falta el paquete cryptography.") from error
    start = len(BOOK_MAGIC)
    if len(data) < start + 32 or not data.startswith(BOOK_MAGIC):
        raise ValueError("El archivo del libro no tiene el formato esperado.")
    salt = data[start:start + 16]
    iterations = int.from_bytes(data[start + 16:start + 20], "big")
    if not 0 < iterations <= MAX_ITERATIONS:
        raise ValueError("El archivo del libro no tiene un formato válido.")
    iv, body = data[start + 20:start + 32], data[start + 32:]
    try:
        plain = AESGCM(derive_key(password, salt, iterations)).decrypt(iv, body, BOOK_AAD)
    except (InvalidTag, ValueError) as error:
        raise ValueError("Contraseña incorrecta.") from error
    if not plain.startswith(b"%PDF"):
        raise ValueError("El libro descifrado no es un PDF.")
    return plain


def fetch_study(catalog_url, password, kind, folder):
    """Descarga y descifra la guía ('guia') o el libro ('libro') y devuelve la ruta del archivo."""
    folder.mkdir(parents=True, exist_ok=True)
    if kind == "guia":
        data = read_url(resource_url(catalog_url, STUDY_GUIDE), "archivo de la guía")
        try:
            blob = json.loads(data)
        except (UnicodeError, ValueError) as error:
            raise ValueError("El archivo de la guía no es un JSON válido.") from error
        target = folder / "guia-si.html"
        target.write_text(decrypt_guide(blob, password), encoding="utf-8")
    else:
        data = read_url(resource_url(catalog_url, STUDY_BOOK), "libro", limit=MAX_BOOK_BYTES)
        target = folder / "AIMA - Artificial Intelligence a Modern Approach (4.ª ed).pdf"
        target.write_bytes(decrypt_book(data, password))
    return target


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("questions", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        catalog = build_catalog(args.questions)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(catalog['banks'])} bancos en {args.output}")


if __name__ == "__main__":
    main()
