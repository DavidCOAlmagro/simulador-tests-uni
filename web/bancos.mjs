const separator = /^-{3,}$/;
const fence = String.fromCharCode(96).repeat(3);
const field = /^([PRET])\s*:\s?(.*)$/u;
const option = /^([A-Za-z])\)\s?(.*)$/u;
const directive = /^@([\p{L}\d_]+)\s*[:=]?\s*(.*)$/u;
export const imageLine = /^!\[([^\]]*)\]\(([^)]+)\)$/;

function join(lines) {
  let first = 0;
  let last = lines.length;
  while (first < last && !lines[first].trim()) first++;
  while (first < last && !lines[last - 1].trim()) last--;
  return lines.slice(first, last).join("\n");
}

function settingsValue(name, raw) {
  const value = raw.trim();
  const integer = text => {
    if (!/^[+-]?\d(?:_?\d)*$/.test(text.trim())) throw Error("entero no válido");
    return Number(text.replaceAll("_", ""));
  };
  if (name === "titulo") return value;
  if (name === "preguntas") return Math.max(1, integer(value));
  if (name === "tiempo") return Math.max(0, integer(value));
  if (name === "penalizacion") {
    const number = value.replace(",", ".");
    if (!number || !Number.isFinite(Number(number))) throw Error("penalización no válida");
    return Math.max(0, Number(number));
  }
  if (name === "reparto") return Object.fromEntries(value.split(";").map(part => {
    const [topic, count = ""] = part.split("=");
    return [topic.trim(), Math.max(0, integer(count))];
  }));
  throw Error("directiva desconocida");
}

async function questionKey(text, options) {
  const bytes = new TextEncoder().encode([text.trim(), ...options.map(value => value.trim())].join("\0"));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-1", bytes));
  return Array.from(hash.slice(0, 8), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function parseBank(text, name = "<texto>") {
  const settings = {};
  const questions = [];
  const warnings = [];
  let topic = "";
  let current;
  let state;
  let fenced = false;
  const warn = (line, message) => warnings.push(name + ":" + line + ": " + message);

  function finish() {
    if (!current) return;
    const prompt = join(current.text);
    const options = current.options.map(([, lines]) => join(lines));
    const letters = current.options.map(([letter]) => letter);
    const raw = current.answer?.replace(/([a-z])\s+(?:y|e|and)\s+(?=[a-z])/gi, "$1 ").replace(/[\s,;/+\-().]/g, "").toLowerCase();
    const correct = [...new Set([...(raw || "")].map(letter => letters.indexOf(letter)))].sort((a, b) => a - b);
    let problem;
    if (!prompt) problem = "pregunta sin texto";
    else if (options.length < 2) problem = "hacen falta al menos 2 opciones";
    else if (new Set(letters).size !== letters.length) problem = "hay letras de opción repetidas";
    else if (options.some(value => !value)) problem = "hay una opción vacía";
    else if (raw === undefined) problem = "falta la línea R: con la respuesta";
    else if (!raw) problem = "falta la respuesta en R:";
    else if (correct.includes(-1)) problem = "la respuesta no corresponde a ninguna opción";
    if (problem) warn(current.line, problem + "; se salta la pregunta");
    else questions.push({
      text: prompt, options, correct, explanation: join(current.explanation),
      topic: current.topic, line: current.line,
    });
    current = undefined;
    state = undefined;
  }

  function append(text, line) {
    if (state === "P") current.text.push(text);
    else if (state === "O") current.options.at(-1)[1].push(text);
    else if (state === "E") current.explanation.push(text);
    else if (text.trim()) warn(line, "línea ignorada: " + text.trim().slice(0, 50));
  }

  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/);
  for (const [index, raw] of lines.entries()) {
    const line = index + 1;
    const content = raw.trimEnd();
    const stripped = content.trim();
    if (fenced || stripped.startsWith(fence)) {
      if (stripped.startsWith(fence)) fenced = !fenced;
      append(content, line);
      continue;
    }
    if (separator.test(stripped)) { finish(); continue; }
    if (stripped.startsWith("%")) continue;
    if (!stripped) { append("", line); continue; }

    const setting = !current && directive.exec(stripped);
    if (setting) {
      const key = setting[1].toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "");
      try { settings[key] = settingsValue(key, setting[2]); }
      catch (error) { warn(line, "@" + key + ": " + error.message); }
      continue;
    }

    const match = field.exec(content.trimStart());
    if (match && (state !== "E" || ["P", "T"].includes(match[1]))) {
      const [, key, value] = match;
      if (key === "P") {
        finish();
        current = {line, topic, text: [value], options: [], explanation: []};
        state = "P";
      } else if (key === "T") {
        topic = value.trim();
        if (state === "P" || state === "O") current.topic = topic;
      } else if (!current) warn(line, key + ": sin una P: antes");
      else if (key === "R") {
        if (current.answer !== undefined) warn(line, "R: repetida, se usa la última");
        current.answer = value;
        state = "R";
      } else {
        current.explanation = [value];
        state = "E";
      }
      continue;
    }
    const choice = (state === "P" || state === "O") && option.exec(content.trimStart());
    if (choice) {
      current.options.push([choice[1].toLowerCase(), [choice[2]]]);
      state = "O";
    } else append(content, line);
  }
  if (fenced) warn(lines.length, "bloque de código sin cerrar");
  finish();
  await Promise.all(questions.map(async question => {
    question.key = await questionKey(question.text, question.options);
  }));
  return {settings, questions, warnings};
}

export function readImages(text) {
  let fenced = false;
  const found = [];
  for (const line of text.split("\n")) {
    if (line.trim().startsWith(fence)) fenced = !fenced;
    else if (!fenced) {
      const match = imageLine.exec(line.trim());
      if (match) found.push(match[2].trim());
    }
  }
  return found;
}

function safePath(value, suffix) {
  return typeof value === "string" && suffix.test(value) && value.split("/").every(part =>
    part && !part.startsWith(".") && !/[ .]$/.test(part) && !/[<>:"\\|?*\x00-\x1f]/.test(part));
}

function fromBase64(text) {
  return Uint8Array.from(atob(text), char => char.charCodeAt(0));
}

// Descifra un archivo privado (PBKDF2-SHA256 + AES-256-GCM) y devuelve el catálogo que contiene
export async function decryptPrivate(blob, password) {
  if (blob?.version !== 1 || blob.kdf !== "PBKDF2-SHA256" || !Number.isInteger(blob.iterations) ||
      blob.iterations < 1 || blob.iterations > 5_000_000 ||
      ![blob.salt, blob.iv, blob.data].every(item => typeof item === "string")) {
    throw Error("El archivo privado no tiene un formato válido.");
  }
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    {name: "PBKDF2", hash: "SHA-256", salt: fromBase64(blob.salt), iterations: blob.iterations},
    material, {name: "AES-GCM", length: 256}, false, ["decrypt"]);
  let plain;
  try {
    plain = await crypto.subtle.decrypt({name: "AES-GCM", iv: fromBase64(blob.iv)}, key, fromBase64(blob.data));
  } catch { throw Error("Contraseña incorrecta."); }
  return JSON.parse(new TextDecoder().decode(plain));
}

export async function readCatalog(data) {
  if (data?.version !== 1 || !Array.isArray(data.banks) || !data.banks.length ||
      !data.images || typeof data.images !== "object" || Array.isArray(data.images)) {
    throw Error("El formato del catálogo no es válido.");
  }
  const images = Object.create(null);
  for (const [path, content] of Object.entries(data.images)) {
    if (!safePath(path, /\.(png|gif)$/i) || typeof content !== "string" ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(content) || content.length % 4) {
      throw Error("El catálogo contiene una imagen no válida.");
    }
    const type = path.split(".").at(-1).toLowerCase();
    const prefix = atob(content.slice(0, 12));
    if (type === "png" ? !prefix.startsWith("\x89PNG\r\n\x1a\n") : !/^GIF8[79]a/.test(prefix)) {
      throw Error("El catálogo contiene una imagen no válida: " + path);
    }
    images[path] = "data:image/" + type + ";base64," + content;
  }
  const seen = new Set();
  return Promise.all(data.banks.map(async entry => {
    const path = entry?.path;
    if (!safePath(path, /\.txt$/i) || path.split("/").length > 3 || typeof entry.text !== "string" ||
        seen.has(path.toLowerCase())) throw Error("Hay un banco duplicado o con una ruta no válida.");
    seen.add(path.toLowerCase());
    const parts = path.split("/");
    const name = parts.at(-1);
    const course = parts.length === 3 ? parts[0] : "Sin curso";
    const subject = parts.length === 3 ? parts[1] : parts.length === 2 ? parts[0] : "Sin asignatura";
    const parsed = await parseBank(entry.text, name);
    if (parsed.warnings.length || !parsed.questions.length) {
      throw Error(parsed.warnings[0] || name + ": no contiene preguntas.");
    }
    // Las traducciones pueden conservar la clave usada para guardar fallos.
    const originalKeys = entry.originalKeys;
    if (originalKeys !== undefined && (!originalKeys || typeof originalKeys !== "object" ||
        Array.isArray(originalKeys) || Object.entries(originalKeys).some(([key, value]) =>
          !/^[0-9a-f]{16}$/.test(key) || typeof value !== "string" || !/^[0-9a-f]{16}$/.test(value)))) {
      throw Error(name + ": claves de traducción no válidas.");
    }
    for (const question of parsed.questions) {
      if (originalKeys && Object.hasOwn(originalKeys, question.key)) question.key = originalKeys[question.key];
      question.images = Object.create(null);
      question.file = name;
      if (entry.questionLanguage === "en") question.language = "en";
      for (const relative of readImages(question.text + "\n" + question.explanation)) {
        const imagePath = parts.slice(0, -1).concat(relative).join("/");
        if (!Object.hasOwn(images, imagePath)) throw Error(name + ": falta la imagen " + relative);
        question.images[relative] = images[imagePath];
      }
    }
    return {id: "cat:" + path, name, course, subject, title: parsed.settings.titulo || name.slice(0, -4), ...parsed};
  }));
}

export async function decodeFile(file) {
  const bytes = await file.arrayBuffer();
  try { return new TextDecoder("utf-8", {fatal: true}).decode(bytes); }
  catch { return Array.from(new Uint8Array(bytes), byte => String.fromCharCode(byte)).join(""); }
}

const aikenIdSource = "[A-Z0-9]+(?:\\s*-\\s*L\\d+)?\\s*-\\s*Q\\d+";
const aikenBracketId = /^\[([^\]\n]+)\]\s*/;
const aikenLeadingId = new RegExp("^(" + aikenIdSource + ")\\s*[-–—:]?\\s*", "i");
const aikenNoise = /^pregunta\s*:\s*/i;
const aikenOption = /^([a-h])[.):]\s*(.*)$/i;
const aikenNumOption = /^([1-8])[.):]\s+(.+)$/;
const aikenAnswerLine = /^(?:ANSWER|RESPUESTA)\s*:\s*(.*)$/i;
const aikenAnswerValueLine = /^(?:ANSWER|RESPUESTA)\s*:\s*[a-h1-8][.)]?(?:\s*,\s*[a-h1-8][.)]?)*$/i;
const aikenInlineAnswer = /\s+((?:ANSWER|RESPUESTA)\s*:\s*[a-h1-8](?:\s*,\s*[a-h1-8])*)\s*$/i;
const aikenLeadingAnswerId = new RegExp(
  "^((?:ANSWER|RESPUESTA)\\s*:\\s*[a-h1-8](?:\\s*,\\s*[a-h1-8])*)\\s+(" + aikenIdSource + "\\b.*)$", "i"
);
const aikenLeadingAnswerGap = /^((?:ANSWER|RESPUESTA)\s*:\s*[a-h1-8](?:\s*,\s*[a-h1-8])*)(?:\t| {2,})(\S.*)$/i;
const aikenMarkdownHeading = /^#{1,6}\s+\S/;
const aikenInlineOptionMarker = /(^|\s)([a-h])([.):])(?=\s)/gi;
const aikenFenceOpen = /^(`{3,})[^`]*$/;
const aikenTopicInId = /(?:^|-)\s*(L\d+)\b/i;
const aikenDefaultExplanation = "Respuesta importada en formato Aiken, sin revisar.\nVerificación: sin revisar";

function splitAikenPrompt(text) {
  const cleaned = text.trim().replace(aikenNoise, "");
  const match = aikenBracketId.exec(cleaned) || aikenLeadingId.exec(cleaned);
  return match ? [match[1], cleaned.slice(match[0].length).replace(aikenNoise, "")] : ["", cleaned];
}

function normalizeAikenTopic(value) {
  const match = /^L(\d+)$/i.exec(value.trim());
  return match ? "L" + String(Number(match[1])).padStart(2, "0") : value.trim();
}

function normalizeAikenStem(text) {
  const [, prompt] = splitAikenPrompt(text.normalize("NFKC"));
  return [...prompt.toLowerCase()].filter(ch => /[\p{L}\p{N}]/u.test(ch)).join("");
}

function splitInlineAiken(raw, nextLetter = "a", nextLine = "", hasOptions = false) {
  const line = raw.trim();
  if (!line) return [raw];
  const lead = aikenLeadingAnswerId.exec(line) || aikenLeadingAnswerGap.exec(line);
  if (lead) return [lead[1].trim(), ...splitInlineAiken(lead[2], "a", nextLine, false)];
  const answerMatch = aikenInlineAnswer.exec(line);
  let trailingAnswer = answerMatch && answerMatch.index > 0 ? answerMatch[1].trim() : "";
  const body = trailingAnswer ? line.slice(0, answerMatch.index).trimEnd() : line;

  const candidates = [];
  for (const match of body.matchAll(aikenInlineOptionMarker)) {
    const letter = match[2];
    candidates.push({
      pos: match.index + match[1].length,
      letter: letter.toLowerCase(),
      upper: letter === letter.toUpperCase(),
      sep: match[3],
    });
  }
  let best = null;
  const startLetters = nextLetter === "a" ? ["a"] : ["a", nextLetter];
  for (const startCh of startLetters) {
    for (const sep of [".", ")", ":"]) {
      for (const upper of [true, false]) {
        const filtered = candidates.filter(c => c.upper === upper && c.sep === sep);
        const starts = [];
        filtered.forEach((c, idx) => {
          if (c.letter === startCh && (startCh === "a" || c.pos === 0)) starts.push(idx);
        });
        for (let i = starts.length - 1; i >= 0; i--) {
          const si = starts[i];
          const seq = [filtered[si]];
          let expected = startCh.charCodeAt(0) + 1;
          for (let j = si + 1; j < filtered.length; j++) {
            if (filtered[j].letter.charCodeAt(0) === expected) {
              seq.push(filtered[j]);
              expected++;
            }
          }
          if (seq.length >= 2) {
            if (!best || seq.length > best.length) best = seq;
            break;
          }
        }
      }
    }
  }

  if (best) {
    if (best[0].pos > 0) {
      const wideGap = /(?:\t| {2,})$/.test(body.slice(0, best[0].pos));
      if (!trailingAnswer && !wideGap) best = null;
    } else if (!trailingAnswer) {
      const nextOpt = aikenOption.exec(nextLine);
      if (nextOpt && nextOpt[1].toLowerCase() === best[1].letter) best = null;
    }
  }

  if (trailingAnswer && !best && !hasOptions && !aikenOption.test(body)) trailingAnswer = "";
  if (!best && !trailingAnswer) return [raw];

  const parts = [];
  if (best) {
    const prefix = body.slice(0, best[0].pos).trim();
    if (prefix) parts.push(prefix);
    best.forEach((entry, idx) => {
      const end = idx + 1 < best.length ? best[idx + 1].pos : body.length;
      parts.push(body.slice(entry.pos, end).trim());
    });
  } else if (body) {
    parts.push(body);
  }
  if (trailingAnswer) parts.push(trailingAnswer);
  return parts;
}

export function looksLikeAiken(text) {
  let openFence = 0;
  let hasP = false;
  let hasR = false;
  let hasAikenAnswer = false;
  const rawLines = text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  for (const raw of rawLines) {
    const line = raw.trim();
    if (openFence) {
      if (/^`+$/.test(line) && line.length >= openFence) openFence = 0;
      continue;
    }
    const marker = aikenFenceOpen.exec(line);
    if (marker) {
      openFence = marker[1].length;
      continue;
    }
    if (/^P\s*:/.test(line)) hasP = true;
    else if (/^R\s*:/.test(line)) hasR = true;
    else if (
      aikenAnswerValueLine.test(line) ||
      aikenInlineAnswer.test(line) ||
      aikenLeadingAnswerId.test(line) ||
      aikenLeadingAnswerGap.test(line)
    ) {
      hasAikenAnswer = true;
    }
  }
  return hasAikenAnswer && !(hasP && hasR);
}

export function convertAikenToCanonical(text, name = "<texto>", {title = "", dedupe = false} = {}) {
  const questions = [];
  const warnings = [];
  const prefix = name ? name + ":" : "Línea ";
  let current = null;
  let target = "";
  let openFence = 0;
  let numericOptions = false;

  const warn = (lineNo, message) => {
    warnings.push(prefix + lineNo + ": " + message);
    if (current) current.invalid = true;
  };
  const checkFence = value => {
    const marker = aikenFenceOpen.exec(value.trim());
    if (marker) openFence = marker[1].length;
  };
  const append = segment => {
    if (target === "prompt") current.prompt += (current.prompt ? "\n" : "") + segment;
    else {
      const prev = current.options.get(target);
      current.options.set(target, prev + (prev ? "\n" : "") + segment);
    }
  };
  const finish = () => {
    if (!current) return;
    current.prompt = current.prompt.trim();
    for (const [k, v] of current.options) current.options.set(k, v.trim());
    let problem = null;
    if (!current.prompt) problem = "pregunta sin texto";
    else if (current.options.size < 2) problem = "hacen falta al menos 2 opciones";
    else if ([...current.options.values()].some(v => !v)) problem = "hay una opción vacía";
    else if (!current.answers.length) problem = "falta la respuesta (ANSWER: o RESPUESTA:)";
    else if (new Set(current.answers).size !== current.answers.length ||
             current.answers.some(letter => !current.options.has(letter))) {
      problem = "la respuesta no corresponde a ninguna opción";
    }
    if (problem) warnings.push(prefix + current.line + ": " + problem + "; se salta la pregunta");
    else if (!current.invalid) questions.push(current);
    current = null;
    target = "";
    numericOptions = false;
  };

  const rawLines = text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  const nextNonempty = new Array(rawLines.length).fill("");
  let upcoming = "";
  for (let i = rawLines.length - 1; i >= 0; i--) {
    nextNonempty[i] = upcoming;
    const stripped = rawLines[i].trim();
    if (stripped) upcoming = stripped;
  }

  for (let index = 0; index < rawLines.length; index++) {
    const raw = rawLines[index];
    const number = index + 1;
    let segments;
    if (!openFence) {
      let lastKey;
      if (current && current.options.size) {
        for (const key of current.options.keys()) lastKey = key;
      }
      const nextLetter = lastKey && lastKey < "h" ? String.fromCharCode(lastKey.charCodeAt(0) + 1) : "a";
      segments = splitInlineAiken(raw, nextLetter, nextNonempty[index], Boolean(current && current.options.size));
    } else {
      segments = [raw];
    }

    for (const segment of segments) {
      const line = segment.trim();
      if (openFence) {
        append(segment);
        if (/^`+$/.test(line) && line.length >= openFence) openFence = 0;
        continue;
      }
      if (current && target) {
        checkFence(line);
        if (openFence) {
          append(segment);
          continue;
        }
      }

      const opt = aikenOption.exec(line);
      let numOpt = null;
      if (!opt && current) {
        const candidate = aikenNumOption.exec(line);
        if (candidate && (
          (!current.options.size && candidate[1] === "1") ||
          (numericOptions && Number(candidate[1]) === current.options.size + 1)
        )) {
          numOpt = candidate;
        }
      }
      const ans = aikenAnswerLine.exec(line);

      if (opt || numOpt || ans) {
        if (!current) {
          warn(number, "campo sin enunciado: " + line);
          continue;
        }
        if (opt) {
          if (numericOptions && opt[1].toLowerCase() === "a") {
            let idx = 1;
            for (const val of current.options.values()) {
              current.prompt += (current.prompt ? "\n" : "") + idx + ". " + val;
              idx++;
            }
            current.options.clear();
            numericOptions = false;
          }
          target = opt[1].toLowerCase();
          if (current.options.has(target)) warn(number, "opción repetida: " + target);
          current.options.set(target, opt[2]);
          checkFence(opt[2]);
        } else if (numOpt) {
          numericOptions = true;
          target = String.fromCharCode(97 + Number(numOpt[1]) - 1);
          current.options.set(target, numOpt[2]);
          checkFence(numOpt[2]);
        } else {
          if (current.answers.length) warn(number, "respuesta repetida");
          const rawAnswer = ans[1].trim();
          const tokens = [];
          if (rawAnswer) {
            for (const rawTok of rawAnswer.split(",")) {
              let tok = rawTok.trim().replace(/[.)]+$/, "").toLowerCase();
              if (/^[1-8]$/.test(tok)) tok = String.fromCharCode(97 + Number(tok) - 1);
              tokens.push(tok);
            }
          }
          current.answers = tokens;
          target = "";
          finish();
        }
        continue;
      }

      if (!current && aikenMarkdownHeading.test(line)) continue;

      const hasId = Boolean(line && splitAikenPrompt(line)[0]);
      if (line && (!current || hasId)) {
        if (current && !current.id && !current.options.size && !current.answers.length) {
          current = null;
        } else {
          finish();
        }
        const [identifier, prompt] = splitAikenPrompt(line);
        const topicMatch = aikenTopicInId.exec(identifier);
        const topic = topicMatch ? normalizeAikenTopic(topicMatch[1]) : "";
        current = {prompt, options: new Map(), answers: [], topic, id: identifier, line: number, invalid: false};
        target = "prompt";
        checkFence(prompt);
      } else if (current && target) {
        append(segment);
      } else if (line) {
        warn(number, "texto fuera de pregunta: " + line);
      }
    }
  }

  if (openFence) warn(current ? current.line : rawLines.length, "bloque de código sin cerrar");
  finish();

  let finalQuestions = questions;
  if (dedupe) {
    const seen = new Set();
    finalQuestions = [];
    for (const q of questions) {
      const opts = [...q.options.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => k + ":" + v.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase());
      const key = JSON.stringify([normalizeAikenStem(q.prompt), opts, q.answers]);
      if (!seen.has(key)) {
        seen.add(key);
        finalQuestions.push(q);
      }
    }
  }

  if (!finalQuestions.length) return {text: "", warnings};

  const out = [];
  const cleanTitle = title.trim();
  if (cleanTitle) out.push("@titulo: " + cleanTitle, "");
  let lastTopic = "";
  for (const q of finalQuestions) {
    if (q.topic !== lastTopic) {
      lastTopic = q.topic;
      if (out.length && out.at(-1) !== "") out.push("");
      out.push(lastTopic ? "T: " + lastTopic : "T:", "");
    }
    const identifier = q.id ? "[" + q.id + "] " : "";
    out.push("P: " + identifier + q.prompt);
    for (const [letter, value] of q.options) out.push(letter + ") " + value);
    out.push("R: " + q.answers.join(", "));
    out.push("E: " + aikenDefaultExplanation);
    out.push("---", "");
  }
  return {text: out.join("\n").trim() + "\n", warnings};
}
