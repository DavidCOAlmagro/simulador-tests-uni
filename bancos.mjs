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
    for (const question of parsed.questions) {
      question.images = Object.create(null);
      question.file = name;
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
