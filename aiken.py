"""Detección y conversión de bancos en formato Aiken / Markdown al formato del simulador."""
from __future__ import annotations

from dataclasses import dataclass, field
import re
import unicodedata

ID_RE = re.compile(r"[A-Z0-9]+(?:\s*-\s*L\d+)?\s*-\s*Q\d+", re.I)
BRACKET_ID_RE = re.compile(r"^\[([^\]\n]+)\]\s*")
NOISE_RE = re.compile(r"^pregunta\s*:\s*", re.I)
AIKEN_OPTION_RE = re.compile(r"^([a-h])[.):]\s*(.*)$", re.I)
AIKEN_NUM_OPTION_RE = re.compile(r"^([1-8])[.):]\s+(.+)$")
ANSWER_LINE_RE = re.compile(r"^(?:ANSWER|RESPUESTA)\s*:\s*(.*)$", re.I)
ANSWER_VALUE_LINE_RE = re.compile(
    r"^(?:ANSWER|RESPUESTA)\s*:\s*[a-h1-8][.)]?(?:\s*,\s*[a-h1-8][.)]?)*$",
    re.I,
)
INLINE_ANSWER_RE = re.compile(
    r"\s+((?:ANSWER|RESPUESTA)\s*:\s*[a-h1-8](?:\s*,\s*[a-h1-8])*)\s*$",
    re.I,
)
LEADING_ANSWER_ID_RE = re.compile(
    rf"^((?:ANSWER|RESPUESTA)\s*:\s*[a-h1-8](?:\s*,\s*[a-h1-8])*)\s+({ID_RE.pattern}\b.*)$",
    re.I,
)
LEADING_ANSWER_GAP_RE = re.compile(
    r"^((?:ANSWER|RESPUESTA)\s*:\s*[a-h1-8](?:\s*,\s*[a-h1-8])*)(?:\t| {2,})(\S.*)$",
    re.I,
)
MARKDOWN_HEADING_RE = re.compile(r"^#{1,6}\s+\S")
INLINE_OPTION_MARKER_RE = re.compile(r"(^|\s)([a-h])([.):])(?=\s)", re.I)
FENCE_OPEN_RE = re.compile(r"^(`{3,})[^`]*$")
TOPIC_IN_ID_RE = re.compile(r"(?:^|-)\s*(L\d+)\b", re.I)
CANONICAL_P_RE = re.compile(r"^P\s*:")
CANONICAL_R_RE = re.compile(r"^R\s*:")

DEFAULT_EXPLANATION = (
    "Respuesta importada en formato Aiken, sin revisar.\n"
    "Verificación: sin revisar"
)


@dataclass
class AikenQuestion:
    prompt: str
    options: dict[str, str] = field(default_factory=dict)
    answers: list[str] = field(default_factory=list)
    topic: str = ""
    id: str = ""
    line: int = 0
    invalid: bool = False


def split_prompt(text: str) -> tuple[str, str]:
    cleaned = NOISE_RE.sub("", text.strip())
    match = BRACKET_ID_RE.match(cleaned)
    if not match:
        match = re.match(rf"^({ID_RE.pattern})\s*[-–—:]?\s*", cleaned, re.I)
    if match:
        return match.group(1), NOISE_RE.sub("", cleaned[match.end():])
    return "", cleaned


def normalize_topic(value: str) -> str:
    match = re.fullmatch(r"L(\d+)", value.strip(), re.I)
    return f"L{int(match.group(1)):02d}" if match else value.strip()


def _normalize_stem(text: str) -> str:
    _, prompt = split_prompt(unicodedata.normalize("NFKC", text))
    return "".join(ch for ch in prompt.casefold() if ch.isalnum())


def _deduplicate(questions: list[AikenQuestion]) -> list[AikenQuestion]:
    unique: list[AikenQuestion] = []
    seen: set[tuple] = set()
    for question in questions:
        key = (
            _normalize_stem(question.prompt),
            tuple(sorted(
                (letter, " ".join(unicodedata.normalize("NFKC", value).split()).casefold())
                for letter, value in question.options.items()
            )),
            tuple(question.answers),
        )
        if key not in seen:
            seen.add(key)
            unique.append(question)
    return unique


def split_inline_aiken(
    raw: str,
    next_letter: str = "a",
    next_line: str = "",
    has_options: bool = False,
) -> list[str]:
    line = raw.strip()
    if not line:
        return [raw]
    lead = LEADING_ANSWER_ID_RE.match(line) or LEADING_ANSWER_GAP_RE.match(line)
    if lead:
        return [lead.group(1).strip(), *split_inline_aiken(lead.group(2), "a", next_line, False)]
    answer_match = INLINE_ANSWER_RE.search(line)
    trailing_answer = answer_match.group(1).strip() if answer_match and answer_match.start() > 0 else ""
    body = line[:answer_match.start()].rstrip() if trailing_answer else line

    candidates = [
        (match.start() + len(match.group(1)), match.group(2).lower(), match.group(2).isupper(), match.group(3))
        for match in INLINE_OPTION_MARKER_RE.finditer(body)
    ]
    best = None
    start_letters = ("a",) if next_letter == "a" else ("a", next_letter)
    for start_ch in start_letters:
        for sep in (".", ")", ":"):
            for is_upper in (True, False):
                filtered = [c for c in candidates if c[2] == is_upper and c[3] == sep]
                starts = [
                    i for i, c in enumerate(filtered)
                    if c[1] == start_ch and (start_ch == "a" or c[0] == 0)
                ]
                for si in reversed(starts):
                    seq = [filtered[si]]
                    expected = ord(start_ch) + 1
                    for c in filtered[si + 1:]:
                        if ord(c[1]) == expected:
                            seq.append(c)
                            expected += 1
                    if len(seq) >= 2:
                        if best is None or len(seq) > len(best):
                            best = seq
                        break

    if best:
        if best[0][0] > 0:
            wide_gap = bool(re.search(r"(?:\t| {2,})$", body[:best[0][0]]))
            if not trailing_answer and not wide_gap:
                best = None
        elif not trailing_answer:
            next_opt = AIKEN_OPTION_RE.fullmatch(next_line)
            if next_opt and next_opt.group(1).lower() == best[1][1]:
                best = None

    if trailing_answer and not best and not has_options and not AIKEN_OPTION_RE.fullmatch(body):
        trailing_answer = ""
    if not best and not trailing_answer:
        return [raw]

    parts: list[str] = []
    if best:
        prefix = body[:best[0][0]].strip()
        if prefix:
            parts.append(prefix)
        for idx, (pos, _, _, _) in enumerate(best):
            end = best[idx + 1][0] if idx + 1 < len(best) else len(body)
            parts.append(body[pos:end].strip())
    elif body:
        parts.append(body)
    if trailing_answer:
        parts.append(trailing_answer)
    return parts


def looks_like_aiken(text: str) -> bool:
    """Detecta si el texto usa formato Aiken (ANSWER:/RESPUESTA:) y no el formato canónico P:/R:."""
    fence = 0
    has_p = False
    has_r = False
    has_aiken_answer = False
    for raw in text.removeprefix("\ufeff").splitlines():
        line = raw.strip()
        if fence:
            if re.fullmatch(r"`{%d,}" % fence, line):
                fence = 0
            continue
        marker = FENCE_OPEN_RE.fullmatch(line)
        if marker:
            fence = len(marker.group(1))
            continue
        if CANONICAL_P_RE.match(line):
            has_p = True
        elif CANONICAL_R_RE.match(line):
            has_r = True
        elif (
            ANSWER_VALUE_LINE_RE.fullmatch(line)
            or INLINE_ANSWER_RE.search(line)
            or LEADING_ANSWER_ID_RE.match(line)
            or LEADING_ANSWER_GAP_RE.match(line)
        ):
            has_aiken_answer = True
    return has_aiken_answer and not (has_p and has_r)


def parse_aiken(text: str, source: str = "") -> tuple[list[AikenQuestion], list[str]]:
    """Analiza un texto en formato Aiken y devuelve (preguntas válidas, avisos)."""
    questions: list[AikenQuestion] = []
    warnings: list[str] = []
    prefix = f"{source}:" if source else "Línea "
    current: AikenQuestion | None = None
    target = ""
    fence = 0
    numeric_options = False

    def warn(line_no: int, message: str) -> None:
        warnings.append(f"{prefix}{line_no}: {message}")
        if current is not None:
            current.invalid = True

    def open_fence(value: str) -> None:
        nonlocal fence
        marker = FENCE_OPEN_RE.fullmatch(value.strip())
        if marker:
            fence = len(marker.group(1))

    def append(segment: str) -> None:
        assert current is not None
        if target == "prompt":
            current.prompt += ("\n" if current.prompt else "") + segment
        else:
            previous = current.options[target]
            current.options[target] = previous + ("\n" if previous else "") + segment

    def finish() -> None:
        nonlocal current, target, numeric_options
        if current is None:
            return
        current.prompt = current.prompt.strip()
        current.options = {key: value.strip() for key, value in current.options.items()}
        problem = None
        if not current.prompt:
            problem = "pregunta sin texto"
        elif len(current.options) < 2:
            problem = "hacen falta al menos 2 opciones"
        elif any(not value for value in current.options.values()):
            problem = "hay una opción vacía"
        elif not current.answers:
            problem = "falta la respuesta (ANSWER: o RESPUESTA:)"
        elif len(set(current.answers)) != len(current.answers) or any(
            letter not in current.options for letter in current.answers
        ):
            problem = "la respuesta no corresponde a ninguna opción"
        if problem:
            warnings.append(f"{prefix}{current.line}: {problem}; se salta la pregunta")
        elif not current.invalid:
            questions.append(current)
        current, target, numeric_options = None, "", False

    raw_lines = text.removeprefix("\ufeff").splitlines()
    next_nonempty = [""] * len(raw_lines)
    upcoming = ""
    for index in range(len(raw_lines) - 1, -1, -1):
        next_nonempty[index] = upcoming
        stripped = raw_lines[index].strip()
        if stripped:
            upcoming = stripped

    for index, raw in enumerate(raw_lines):
        number = index + 1
        if not fence:
            if current and current.options:
                last_key = next(reversed(current.options))
                next_letter = chr(ord(last_key) + 1) if last_key < "h" else "a"
            else:
                next_letter = "a"
            segments = split_inline_aiken(
                raw, next_letter, next_nonempty[index], bool(current and current.options)
            )
        else:
            segments = [raw]

        for segment in segments:
            line = segment.strip()
            if fence:
                append(segment)
                if re.fullmatch(r"`{%d,}" % fence, line):
                    fence = 0
                continue
            if current is not None and target:
                open_fence(line)
                if fence:
                    append(segment)
                    continue

            option = AIKEN_OPTION_RE.fullmatch(line)
            num_option = None
            if not option and current is not None:
                candidate = AIKEN_NUM_OPTION_RE.fullmatch(line)
                if candidate and (
                    (not current.options and candidate.group(1) == "1")
                    or (numeric_options and int(candidate.group(1)) == len(current.options) + 1)
                ):
                    num_option = candidate
            answer = ANSWER_LINE_RE.fullmatch(line)

            if option or num_option or answer:
                if current is None:
                    warn(number, f"campo sin enunciado: {line}")
                    continue
                if option:
                    if numeric_options and option.group(1).lower() == "a":
                        for idx, val in enumerate(current.options.values(), 1):
                            current.prompt += ("\n" if current.prompt else "") + f"{idx}. {val}"
                        current.options.clear()
                        numeric_options = False
                    target = option.group(1).lower()
                    if target in current.options:
                        warn(number, f"opción repetida: {target}")
                    current.options[target] = option.group(2)
                    open_fence(option.group(2))
                elif num_option:
                    numeric_options = True
                    target = chr(ord("a") + int(num_option.group(1)) - 1)
                    current.options[target] = num_option.group(2)
                    open_fence(num_option.group(2))
                else:
                    if current.answers:
                        warn(number, "respuesta repetida")
                    raw_answer = answer.group(1).strip()
                    tokens: list[str] = []
                    if raw_answer:
                        for raw_tok in raw_answer.split(","):
                            tok = raw_tok.strip().rstrip(".)").lower()
                            if len(tok) == 1 and tok in "12345678":
                                tok = chr(ord("a") + int(tok) - 1)
                            tokens.append(tok)
                    current.answers = tokens
                    target = ""
                    finish()
                continue

            if current is None and MARKDOWN_HEADING_RE.match(line):
                continue

            has_id = bool(line and split_prompt(line)[0])
            if line and (current is None or has_id):
                if current is not None and not current.id and not current.options and not current.answers:
                    current = None
                else:
                    finish()
                identifier, prompt = split_prompt(line)
                topic_match = TOPIC_IN_ID_RE.search(identifier)
                topic = normalize_topic(topic_match.group(1)) if topic_match else ""
                current = AikenQuestion(prompt=prompt, topic=topic, id=identifier, line=number)
                target = "prompt"
                open_fence(prompt)
            elif current is not None and target:
                append(segment)
            elif line:
                warn(number, f"texto fuera de pregunta: {line}")

    if fence:
        warn(current.line if current is not None else len(raw_lines), "bloque de código sin cerrar")
    finish()
    return questions, warnings


def format_canonical(questions: list[AikenQuestion], title: str = "") -> str:
    """Formatea una lista de preguntas Aiken al formato canónico .txt del simulador."""
    if not questions:
        return ""
    lines: list[str] = []
    clean_title = title.strip()
    if clean_title:
        lines.extend((f"@titulo: {clean_title}", ""))
    last_topic = ""
    for question in questions:
        if question.topic != last_topic:
            last_topic = question.topic
            if lines and lines[-1] != "":
                lines.append("")
            lines.append(f"T: {last_topic}" if last_topic else "T:")
            lines.append("")
        identifier = f"[{question.id}] " if question.id else ""
        lines.append(f"P: {identifier}{question.prompt}")
        for letter, value in question.options.items():
            lines.append(f"{letter}) {value}")
        lines.append(f"R: {', '.join(question.answers)}")
        lines.append(f"E: {DEFAULT_EXPLANATION}")
        lines.extend(("---", ""))
    return "\n".join(lines).strip() + "\n"


def convert_aiken(
    text: str,
    title: str = "",
    dedupe: bool = False,
    source: str = "",
) -> tuple[str, list[str]]:
    """Convierte texto Aiken al formato canónico del simulador y devuelve (texto, avisos)."""
    questions, warnings = parse_aiken(text, source=source)
    if dedupe:
        questions = _deduplicate(questions)
    return format_canonical(questions, title=title), warnings
