import {guideTopics, sections, studyResourcesFor} from "./siStudyResources.mjs";
import {
  chooseAimaPdf, configureStudyReader, downloadAimaPdf,
  mountStudyGuide, openAimaPage, openStudyGuide, prepareStudyGuide,
} from "./siStudyReader.mjs";
import {convertAikenToCanonical, decodeFile, decryptPrivate, imageLine, looksLikeAiken, parseBank, readCatalog, readImages} from "./bancos.mjs";
import {newSession, reaction, remapLetters, sampleByTopic, score, shuffle, status} from "./quiz.mjs";

const main = document.querySelector("main");
const themeButton = document.querySelector("#theme");
const dialog = document.querySelector("#confirm");
const notice = document.querySelector("#notice");
const allTopics = "Todos los temas";
const noCourse = "Sin curso";
const modeNames = {practica: "Práctica", examen: "Examen", repaso: "Repaso de fallos"};
const startNames = {practica: "Empezar la práctica", examen: "Empezar el examen", repaso: "Empezar el repaso"};
const gradeFormat = new Intl.NumberFormat("es", {maximumFractionDigits: 2});
const sizeLimit = 30 * 1024 * 1024;
const defaultCatalog = new URL("catalogo.json", location.href).href;
const configuredCatalog = document.querySelector('meta[name="catalog-url"]').content;
const siSubject = "Sistemas Inteligentes";
let preferences = readLocal("ajustes", {});
let failures = readLocal("fallos", {});
let remote = [];
let imported = [];
let photoURLs = [];
let catalogText = "";
let homeStatus = "";
let course = preferences.course || "";
let subject = preferences.subject || "";
let mode = preferences.mode || "practica";
let selected = new Set(preferences.banks || []);
const savedTest = preferences.test || {};
const initialTopics = Array.isArray(savedTest.topics)
  ? savedTest.topics.filter(item => typeof item === "string" && item && item !== allTopics)
  : savedTest.topic && savedTest.topic !== allTopics ? [savedTest.topic] : [];
let options = {count: 15, time: 0, penalty: 0, shuffleQuestions: true, shuffleOptions: true,
               ...savedTest, topics: [...new Set(initialTopics)]};
delete options.topic;
let screen = "";
let session;
let review;
let reviewIndex = 0;
let timer;
let gridOpen;
let updating = false;

function readLocal(name, fallback) {
  try { return JSON.parse(localStorage.getItem("testautoescuela:" + name)) || fallback; }
  catch { return fallback; }
}

function saveLocal(name, value) {
  try { localStorage.setItem("testautoescuela:" + name, JSON.stringify(value)); }
  catch { notice.textContent = "Este navegador no ha podido guardar los cambios."; }
}

const database = new Promise((resolve, reject) => {
  const request = indexedDB.open("testautoescuela", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("datos");
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
database.catch(() => {});

async function saved(key, value) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("datos", value === undefined ? "readonly" : "readwrite");
    const store = transaction.objectStore("datos");
    const request = value === undefined ? store.get(key) : store.put(value, key);
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

function setPhotos(files) {
  for (const url of photoURLs) URL.revokeObjectURL(url);
  photoURLs = (files || []).map(file => URL.createObjectURL(file));
}

function node(tag, value = "", classes = "") {
  const element = document.createElement(tag);
  if (value) element.textContent = value;
  if (classes) element.className = classes;
  return element;
}

function button(label, action, classes = "") {
  const element = node("button", label, classes);
  element.type = "button";
  element.addEventListener("click", action);
  return element;
}

function externalLink(label, url) {
  const link = node("a", label);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function studyLink(label, kind, value, open) {
  const link = node("a", label, "small-btn");
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set(kind, value);
  link.href = url.href;
  link.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    open();
  });
  return link;
}

function siStudyResources(question) {
  const {topic, title, aima} = studyResourcesFor(question);
  const resources = node("div", "", "actions study-resources");
  resources.append(studyLink("Guía · " + title, "guia", topic, () => openStudyGuide(topic)));
  if (aima) {
    resources.append(studyLink("AIMA · § " + aima.section + " · p. " + aima.page, "aima", aima.section,
      () => openAimaPage(aima)));
  }
  return resources;
}

const chapterNames = {
  "2": "Agentes inteligentes",
  "3": "Búsqueda",
  "4": "Búsqueda local y genéticos",
  "5": "Satisfacción de restricciones",
  "6": "Juegos y adversarios",
  "11": "Planificación y PDDL",
  "16": "Decisiones secuenciales (MDP)",
  "23": "Aprendizaje por refuerzo",
};

function bookPages() {
  const titles = new Map();
  for (const [, [title, section]] of Object.entries(guideTopics)) {
    if (Object.hasOwn(sections, section) && !titles.has(section)) titles.set(section, title);
  }
  return Object.entries(sections)
    .map(([section, page]) => ({section, page, title: titles.get(section) || "AIMA § " + section}))
    .sort((a, b) => a.page - b.page);
}

function chapterFor(section) {
  return chapterNames[section.split(".")[0]] || "Otros apartados";
}

function guideTopicsList() {
  return Object.entries(guideTopics).map(([topic, [title, section]]) => ({topic, title, section}));
}

function guideTabLink(label = "Abrir en otra pestaña") {
  const link = node("a", label, "small-btn");
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set("guia", "inicio");
  link.href = url.href;
  link.target = "_blank";
  link.rel = "noopener";
  return link;
}

function openBookPage(entry) {
  openAimaPage(entry);
}

function studyZone() {
  const zone = node("section", "", "study-zone");
  zone.setAttribute("aria-labelledby", "study-heading");
  const head = node("div", "", "study-head");
  const copy = node("div");
  copy.append(node("h2", "Apuntes de Sistemas Inteligentes"));
  copy.lastChild.id = "study-heading";
  copy.append(node("p", "La guía interactiva y el libro, a un toque. También dentro de cada corrección.", "muted"));
  const all = node("a", "Ver todos los apuntes", "small-btn");
  all.href = "?apuntes=1";
  all.dataset.screen = "resources";
  head.append(copy, all);
  zone.append(head);

  const cards = node("div", "", "study-cards");
  const guideCard = node("article", "", "study-card study-card-primary");
  const guideTop = node("div", "", "study-card-top");
  guideTop.append(node("span", "Guía interactiva", "study-kicker"), node("span", "12 temas", "study-badge"));
  guideCard.append(guideTop);
  guideCard.append(node("h3", "Estudia con simuladores, no solo con tests"));
  guideCard.append(node("p", "Agentes, búsqueda, PSR, minimax, PDDL, MDP, refuerzo y Loopover explicados paso a paso, con ejemplos que puedes tocar.", "muted"));
  const guideActions = node("div", "", "actions");
  guideActions.append(button("Abrir guía", () => openStudyGuide("inicio"), "primary"));
  guideActions.append(guideTabLink());
  guideCard.append(guideActions);

  const bookCard = node("article", "", "study-card");
  const bookTop = node("div", "", "study-card-top");
  bookTop.append(node("span", "Libro AIMA · 4.ª ed.", "study-kicker"), node("span", bookPages().length + " páginas", "study-badge"));
  bookCard.append(bookTop);
  bookCard.append(node("h3", "La página exacta de cada pregunta"));
  bookCard.append(node("p", "Abre la página citada sin buscar en el PDF. Si prefieres el libro entero, descárgalo con la misma contraseña.", "muted"));
  const bookActions = node("div", "", "actions");
  bookActions.append(button("Abrir p. " + sections["6.2.1"] + " · minimax", () => openBookPage({section: "6.2.1", page: sections["6.2.1"]})));
  const bookLink = node("a", "Todas las páginas", "small-btn");
  bookLink.href = "?apuntes=1&libro=1";
  bookLink.dataset.screen = "resources";
  bookActions.append(bookLink);
  bookActions.append(button("Descargar PDF", () => downloadAimaPdf(notice), "small-btn"));
  bookCard.append(bookActions);

  cards.append(guideCard, bookCard);
  zone.append(cards);

  const topics = node("div", "", "study-topics");
  topics.append(node("span", "Ir directo a", "study-topics-label"));
  for (const item of guideTopicsList().slice(0, 9)) {
    topics.append(button(item.title, () => openStudyGuide(item.topic), "study-chip"));
  }
  zone.append(topics);
  return zone;
}

function renderStudyZone() {
  const zone = main.querySelector("#study-zone");
  if (!zone) return;
  zone.replaceChildren();
  if (subject === siSubject) zone.append(studyZone());
}



function focusTitle() {
  const target = main.querySelector("h1");
  target.tabIndex = -1;
  target.focus({preventScroll: true});
  window.scrollTo(0, 0);
}

function show(name, html) {
  screen = name;
  clearInterval(timer);
  main.innerHTML = html;
}

function setTheme(value) {
  document.documentElement.dataset.theme = value;
  themeButton.textContent = value === "dark" ? "Tema claro" : "Tema oscuro";
  document.querySelector('meta[name="theme-color"]').content = value === "dark" ? "#14161a" : "#f4f2ed";
}

setTheme(preferences.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
themeButton.addEventListener("click", () => {
  preferences.theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(preferences.theme);
  saveLocal("ajustes", preferences);
});

function setSelect(select, choices, value) {
  select.replaceChildren(...choices.map(choice => new Option(choice, choice)));
  if (choices.includes(value)) select.value = value;
}

function currentBanks() {
  return [...remote, ...imported].filter(bank => bank.course === course && bank.subject === subject);
}

function courses() {
  return [...new Set([...remote, ...imported].map(bank => bank.course || noCourse))]
    .sort((a, b) => a.localeCompare(b, "es", {numeric: true}));
}

function subjectsFor(value) {
  return [...new Set([...remote, ...imported]
    .filter(bank => (bank.course || noCourse) === value)
    .map(bank => bank.subject))]
    .sort((a, b) => a.localeCompare(b, "es"));
}

function initialiseCourse() {
  const names = courses();
  if (names.length && !names.includes(course)) {
    const withSubject = names.find(name => [...remote, ...imported]
      .some(bank => (bank.course || noCourse) === name && bank.subject === subject));
    course = withSubject || (names.includes("3.º") ? "3.º" : names[0]);
  }
  return names;
}

function migrateSelection() {
  // los ajustes guardados antes de separar por curso tenían ids sin curso
  const ids = new Set([...remote, ...imported].map(bank => bank.id));
  for (const id of [...selected]) {
    if (ids.has(id)) continue;
    const [kind, ...rest] = id.split(":");
    const parts = rest.join(":").split("/");
    if ((kind === "cat" || kind === "local") && parts.length === 2) {
      const updated = kind + ":" + course + "/" + parts[0] + "/" + parts[1];
      if (ids.has(updated)) {
        selected.delete(id);
        selected.add(updated);
      }
    }
  }
}

function initialiseSubject() {
  const names = subjectsFor(course);
  const known = new Set(currentBanks().map(bank => bank.id));
  const stale = selected.size > 0 && ![...selected].some(id => known.has(id));
  if (names.length && (!names.includes(subject) || stale)) {
    subject = names.includes("Sistemas Distribuidos") ? "Sistemas Distribuidos" : names[0];
    selected = new Set(currentBanks().map(bank => bank.id));
    useBankDefaults();
  }
  return names;
}

function migrateImported() {
  let changed = false;
  for (const bank of imported) {
    if (bank.course !== noCourse) continue;
    const found = [...new Set(remote.filter(item => item.subject === bank.subject).map(item => item.course))];
    if (found.length === 1) { bank.course = found[0]; changed = true; }
  }
  if (changed) saved("importados", imported).catch(() => {});
}

function useBankDefaults() {
  const bank = currentBanks().find(item => selected.has(item.id));
  options.count = bank?.settings.preguntas ?? 15;
  options.time = bank?.settings.tiempo ?? 0;
  options.penalty = bank?.settings.penalizacion ?? 0;
}

function saveHome() {
  preferences = {...preferences, course, subject, mode, banks: [...selected], test: options};
  saveLocal("ajustes", preferences);
}

function pool(onlyFailures = mode === "repaso") {
  const items = new Map();
  for (const bank of currentBanks()) {
    if (!selected.has(bank.id)) continue;
    for (const q of bank.questions) {
      if ((!options.topics.length || options.topics.includes(q.topic)) &&
          (!onlyFailures || Object.hasOwn(failures[subject] || {}, q.key)) && !items.has(q.key)) items.set(q.key, q);
    }
  }
  return [...items.values()];
}

function updateHome() {
  const bankList = main.querySelector("#bank-list");
  bankList.replaceChildren();
  const banks = currentBanks();
  const multiBank = banks.length > 1;
  main.querySelector("#bank-quick").hidden = !multiBank;
  for (const [index, bank] of banks.entries()) {
    const row = node("div", "", "choice bank");
    const label = node("label", "", "bank-pick");
    const input = node("input");
    input.type = "checkbox";
    input.checked = selected.has(bank.id);
    input.addEventListener("change", () => {
      if (input.checked) selected.add(bank.id);
      else selected.delete(bank.id);
      refreshSettings();
      saveHome();
    });
    const text = node("span", "", "text");
    text.append(node("strong", bank.title), node("small", bank.questions.length + " preguntas"));
    label.append(input, text);
    row.append(label);
    if (multiBank) {
      const solo = button("Solo este", () => {
        selected = new Set([bank.id]);
        updateHome();
        saveHome();
        bankList.children[index]?.querySelector(".bank-solo")?.focus();
      }, "small-btn bank-solo");
      solo.setAttribute("aria-label", "Seleccionar solo " + bank.title);
      row.append(solo);
    }
    bankList.append(row);
  }
  if (!banks.length) bankList.append(node("p", "Todavía no hay bancos. Abre «Actualizar preguntas» para añadir uno.", "panel muted"));
  refreshSettings();
}

function refreshSettings() {
  const banks = currentBanks().filter(bank => selected.has(bank.id));
  const topics = [...new Set(banks.flatMap(bank => bank.questions.map(q => q.topic).filter(Boolean)))]
    .sort((a, b) => a.localeCompare(b, "es", {numeric: true}));
  options.topics = options.topics.filter(topic => topics.includes(topic));
  const topicField = main.querySelector("#topic-field");
  const topicChips = main.querySelector("#topic-chips");
  topicField.hidden = !topics.length;
  if (topics.length) {
    const allBtn = button(allTopics, () => {
      options.topics = [];
      refreshSettings();
      saveHome();
      topicChips.firstElementChild?.focus();
    });
    allBtn.setAttribute("aria-pressed", String(!options.topics.length));
    const chips = topics.map((topic, index) => {
      const chip = button(topic, () => {
        if (options.topics.includes(topic)) options.topics = options.topics.filter(item => item !== topic);
        else options.topics = [...options.topics, topic];
        refreshSettings();
        saveHome();
        topicChips.children[index + 1]?.focus();
      });
      chip.setAttribute("aria-pressed", String(options.topics.includes(topic)));
      return chip;
    });
    topicChips.replaceChildren(allBtn, ...chips);
  } else {
    topicChips.replaceChildren();
  }
  const count = pool().length;
  const fails = pool(false).filter(q => Object.hasOwn(failures[subject] || {}, q.key)).length;
  const subjectFails = Object.keys(failures[subject] || {}).length;
  const descriptions = {
    practica: "Corrige al momento y lee la explicación.",
    examen: "Responde a tu ritmo o con tiempo límite. Se corrige al entregar.",
    repaso: fails ? "Practica las preguntas que tienes pendientes de repasar." : "Todavía no tienes fallos para repasar.",
  };
  main.querySelector("#mode-description").textContent = descriptions[mode];
  main.querySelector("#clear-fails").hidden = !subjectFails;
  const start = main.querySelector("#start");
  start.textContent = startNames[mode];
  start.disabled = !count;
  main.querySelector("#practice-empty").hidden = mode !== "repaso" || count > 0;
  const quantity = Math.min(count, options.count);
  const topicSummary = !options.topics.length ? allTopics
    : options.topics.length === 1 ? options.topics[0]
    : options.topics.length + " temas";
  main.querySelector("#summary").textContent = count
    ? quantity + (quantity === 1 ? " pregunta" : " preguntas") + " · " + topicSummary
    : mode === "repaso" ? "" : "Elige un banco con preguntas para empezar.";
  for (const control of main.querySelectorAll("[data-mode]")) {
    control.setAttribute("aria-pressed", control.dataset.mode === mode);
  }
}

function home(focus = true) {
  const courseNames = initialiseCourse();
  migrateSelection();
  const subjects = initialiseSubject();
  if (!modeNames[mode]) mode = "practica";
  show("home", `
    <section class="hero"><div><h1>Prepara tu test</h1>
      <p class="muted">Elige el curso y la asignatura, repasa los apuntes y empieza a practicar.</p></div>
      <img class="cover" src="portada.png" alt="" width="185" height="138"></section>
    <div id="study-zone"></div>
    <div class="filter">
      <label class="field">Curso<select id="course"></select></label>
      <label class="field">Asignatura<select id="subject"></select></label>
      <div class="actions bank-actions">
        <button class="updates" type="button">Actualizar preguntas</button>
        <button class="add-bank" type="button">Añadir test</button>
      </div></div>
    <div class="columns">
      <section class="home-setup stack">
        <h2>Modo</h2><div class="modes" role="group" aria-label="Modo de estudio">
          <button type="button" data-mode="practica">Práctica</button>
          <button type="button" data-mode="examen">Examen</button>
          <button type="button" data-mode="repaso">Repaso</button>
        </div>
        <div class="mode-meta">
          <p class="muted" id="mode-description"></p>
          <button type="button" class="small-btn danger" id="clear-fails" hidden>Borrar fallos</button>
        </div>
        <p class="muted" id="summary"></p>
        <button class="primary start" type="button" id="start"></button>
        <button type="button" id="practice-empty" hidden>Volver a práctica</button>
        <details><summary>Ajustes del test</summary>
          <div class="settings">
            <div class="field" id="topic-field">
              <span>Temas</span>
              <div class="chips" id="topic-chips" role="group" aria-label="Filtrar por tema"></div>
            </div>
            <div class="settings-row">
              <label class="field">Preguntas<input type="number" id="count" min="1" max="9999"></label>
              <label class="field">Tiempo (min)<input type="number" id="time" min="0" max="600"></label>
              <label class="field">Fallos por acierto<input type="number" id="penalty" min="0" step="any"></label>
            </div>
            <label class="choice"><input type="checkbox" id="shuffleQuestions">Barajar preguntas</label>
            <label class="choice"><input type="checkbox" id="shuffleOptions">Barajar opciones</label>
            <small>Un 0 en tiempo o penalización los desactiva.</small>
          </div>
        </details>
      </section>
      <section class="home-banks">
        <div class="spread bank-header">
          <h2>Bancos de preguntas</h2>
          <div class="actions bank-quick" id="bank-quick" hidden>
            <button type="button" class="small-btn" id="banks-all">Todos</button>
            <button type="button" class="small-btn" id="banks-none">Ninguno</button>
          </div>
        </div>
        <div class="bank-list stack" id="bank-list"></div>
      </section>
    </div>
    <div class="actions mobile-update question-tools">
      <button class="updates" type="button">Actualizar preguntas</button>
      <button class="add-bank" type="button">Añadir test</button>
    </div>
    <button type="button" class="question-tools" id="share" hidden>Compartir app</button>
    <p id="home-status" class="muted question-tools" role="status"></p>`);
  setNav("home");
  main.querySelector("#home-status").textContent = homeStatus;
  renderStudyZone();
  const courseControl = main.querySelector("#course");
  setSelect(courseControl, courseNames.length ? courseNames : [noCourse], course);
  const subjectControl = main.querySelector("#subject");
  setSelect(subjectControl, subjects.length ? subjects : ["Sin asignatura"], subject);
  courseControl.addEventListener("change", () => {
    course = courseControl.value;
    const available = subjectsFor(course);
    subject = available.includes(subject) ? subject : available[0] || "Sin asignatura";
    selected = new Set(currentBanks().map(bank => bank.id));
    options.topics = [];
    useBankDefaults();
    saveHome();
    home(false);
  });
  subjectControl.addEventListener("change", () => {
    subject = subjectControl.value;
    selected = new Set(currentBanks().map(bank => bank.id));
    options.topics = [];
    useBankDefaults();
    renderStudyZone();
    showOptions();
    updateHome();
    saveHome();
  });
  const switchMode = value => {
    mode = value;
    refreshSettings();
    saveHome();
  };
  for (const control of main.querySelectorAll("[data-mode]")) {
    control.addEventListener("click", () => switchMode(control.dataset.mode));
  }
  main.querySelector("#practice-empty").addEventListener("click", () => switchMode("practica"));
  main.querySelector("#clear-fails").addEventListener("click", async () => {
    const total = Object.keys(failures[subject] || {}).length;
    if (!total) return;
    const detail = total === 1
      ? "Se olvidará la pregunta que tenías marcada como fallada en " + subject + ". No se puede deshacer."
      : "Se olvidarán las " + total + " preguntas que tenías marcadas como falladas en " + subject + ". No se puede deshacer.";
    if (await confirmAction("Borrar fallos guardados", detail, "Borrar")) {
      delete failures[subject];
      saveLocal("fallos", failures);
      refreshSettings();
      notice.textContent = "Fallos borrados.";
    }
  });
  main.querySelector("#banks-all").addEventListener("click", () => {
    for (const bank of currentBanks()) selected.add(bank.id);
    updateHome();
    saveHome();
  });
  main.querySelector("#banks-none").addEventListener("click", () => {
    for (const bank of currentBanks()) selected.delete(bank.id);
    updateHome();
    saveHome();
  });
  for (const control of main.querySelectorAll(".updates")) control.addEventListener("click", () => updates());
  for (const control of main.querySelectorAll(".add-bank")) control.addEventListener("click", () => {
    updates();
    main.querySelector("#bank-file").click();
  });
  const share = main.querySelector("#share");
  share.hidden = location.protocol !== "https:";
  share.addEventListener("click", async () => {
    const message = main.querySelector("#home-status");
    const link = new URL(location.pathname, location.origin).href;
    try {
      if (navigator.share) await navigator.share({title: document.title, url: link});
      else {
        await navigator.clipboard.writeText(link);
        message.textContent = "Enlace copiado. Ya puedes compartirlo.";
      }
    } catch (error) {
      if (error.name !== "AbortError") message.textContent = "Copia el enlace desde la barra del navegador para compartirlo.";
    }
  });
  main.querySelector("#start").addEventListener("click", start);
  for (const [id, min, max] of [["count", 1, 9999], ["time", 0, 600], ["penalty", 0, 1e6]]) {
    const input = main.querySelector("#" + id);
    input.addEventListener("change", () => {
      const value = input.valueAsNumber;
      options[id] = Number.isFinite(value) ? Math.min(max, Math.max(min, id === "penalty" ? value : Math.floor(value))) : min;
      input.value = options[id];
      refreshSettings();
      saveHome();
    });
  }
  for (const id of ["shuffleQuestions", "shuffleOptions"]) {
    main.querySelector("#" + id).addEventListener("change", event => {
      options[id] = event.target.checked;
      saveHome();
    });
  }
  showOptions();
  updateHome();
  if (focus) focusTitle();
}

function showOptions() {
  for (const id of ["count", "time", "penalty"]) main.querySelector("#" + id).value = options[id];
  for (const id of ["shuffleQuestions", "shuffleOptions"]) main.querySelector("#" + id).checked = options[id];
}

function start() {
  let questions = pool();
  if (!questions.length) return;
  const banks = currentBanks().filter(bank => selected.has(bank.id));
  const distribution = banks.length === 1 ? banks[0].settings.reparto : undefined;
  questions = options.shuffleQuestions ? sampleByTopic(questions, options.count, distribution)
    : questions.slice(0, options.count);
  saveHome();
  begin(questions, {...options, mode, course, subject});
}

function begin(questions, config) {
  session = newSession(questions, config);
  review = null;
  gridOpen = undefined;
  question();
}

function rich(text, images = {}, classes = "") {
  const wrapper = node("div", "", classes);
  let lines = [];
  let fenced = false;
  const flush = () => {
    if (!lines.length) return;
    if (fenced) {
      const pre = node("pre");
      pre.append(node("code", lines.join("\n")));
      wrapper.append(pre);
    } else {
      const paragraph = node("div", "", "rich");
      const pieces = lines.join("\n").split(/`([^`\n]+)`/);
      pieces.forEach((value, index) => paragraph.append(index % 2 ? node("code", value) : document.createTextNode(value)));
      wrapper.append(paragraph);
    }
    lines = [];
  };
  for (const line of text.split("\n")) {
    if (line.trim().startsWith("```")) { flush(); fenced = !fenced; continue; }
    const match = !fenced && imageLine.exec(line.trim());
    if (match) {
      flush();
      const [, description, path] = match;
      if (Object.hasOwn(images, path.trim())) {
        const image = node("img", "", "bank-img");
        image.src = images[path.trim()];
        image.alt = description;
        wrapper.append(image);
      } else wrapper.append(node("p", description || "Imagen no disponible", "muted"));
    } else lines.push(line);
  }
  flush();
  return wrapper;
}

function correctionExplanation(explanation, images) {
  const content = node("div", "", "correction-explanation");
  const summary = [];
  const choices = [];
  const sources = [];
  let fenced = false;
  for (const line of explanation.split("\n")) {
    const option = !fenced && line.match(/^([a-z])\)\s+((?:Correcta|Incorrecta)\b.*)$/i);
    if (!fenced && /^(?:Fuente|Verificación)\s*:/i.test(line)) {
      sources.push(line);
    } else if (option) {
      choices.push({letter: option[1], lines: [option[2]]});
    } else if (sources.length) {
      sources.push(line);
    } else if (choices.length) {
      choices.at(-1).lines.push(line);
    } else {
      summary.push(line);
    }
    if (line.trim().startsWith("```")) fenced = !fenced;
  }
  const summaryText = summary.join("\n").trim();
  if (summaryText) {
    const explanationBlock = node("section", "", "correction-summary");
    explanationBlock.append(node("h3", "Explicación"), rich(summaryText, images));
    content.append(explanationBlock);
  }
  if (choices.length) {
    const reasons = node("section", "", "correction-options");
    const list = node("ul");
    for (const {letter, lines} of choices) {
      const option = node("li");
      option.append(node("strong", letter.toUpperCase()), rich(lines.join("\n").trim(), images));
      list.append(option);
    }
    reasons.append(node("h3", "Justificación por opción"), list);
    content.append(reasons);
  }
  if (sources.length) content.append(rich(sources.join("\n").trim(), images, "correction-source"));
  return content;
}

function questions() { return review || session.items; }
function index() { return review ? reviewIndex : session.index; }
function current() { return questions()[index()]; }
function isExam() { return !review && session.mode === "examen"; }

function selectAnswer(original) {
  const item = current();
  if (review || item.checked) return;
  if (item.q.correct.length > 1) {
    if (item.selected.has(original)) item.selected.delete(original);
    else item.selected.add(original);
  } else {
    item.selected.clear();
    item.selected.add(original);
  }
  updateChoices();
}

function updateChoices() {
  const item = current();
  const inputs = main.querySelectorAll("#answers input");
  inputs.forEach(input => { input.checked = item.selected.has(Number(input.value)); });
  const clear = main.querySelector("#clear");
  if (clear) clear.disabled = !item.selected.size;
  updateGrid();
}

function record(item) {
  const bank = Object.hasOwn(failures, session.subject) ? failures[session.subject] : {};
  if (status(item) === "ok") delete bank[item.q.key];
  else bank[item.q.key] = true;
  Object.defineProperty(failures, session.subject, {value: bank, writable: true, enumerable: true, configurable: true});
}

function go(target) {
  if (target < 0 || target >= questions().length) return;
  if (!review && !isExam() && target > session.index && !current().checked) return;
  if (review) reviewIndex = target;
  else session.index = target;
  question();
}

function updateGrid() {
  const buttons = main.querySelectorAll("#number-grid button");
  const items = questions();
  for (const [i, control] of [...buttons].entries()) {
    const done = review || (isExam() ? items[i].selected.size > 0 : items[i].checked);
    control.classList.toggle("done", done);
    control.setAttribute("aria-label", "Pregunta " + (i + 1) + (done ? ", respondida" : ", pendiente"));
    if (i === index()) control.setAttribute("aria-current", "step");
  }
  const done = review ? items.length : items.filter(item => isExam() ? item.selected.size : item.checked).length;
  main.querySelector("#progress").value = done;
  main.querySelector("#grid-status").textContent = done + (isExam() ? " respondidas" : " corregidas") + " · " +
    (items.length - done) + " pendientes";
}

function question(focus = true) {
  const item = current();
  const exam = isExam();
  const corrected = item.checked || Boolean(review);
  const multiple = item.q.correct.length > 1;
  show("quiz", `
    <div class="columns quiz-columns">
      <section class="question stack">
        <div class="question-top">
          <div class="spread"><p class="muted" id="quiz-mode"></p><span id="timer" class="timer"></span></div>
          <h1 id="question-number"></h1>
          <progress class="progress" id="progress" aria-label="Progreso del test"></progress>
          <p class="muted" id="topic-label"></p>
        </div>
        <div id="prompt"></div>
        <fieldset><legend id="hint"></legend><div class="answer-list" id="answers"></div></fieldset>
        <section id="correction" aria-labelledby="correction-status" hidden></section>
      </section>
      <aside class="stack">
        <details id="question-list">
          <summary>Ver preguntas</summary>
          <div class="number-grid" id="number-grid"></div>
          <p class="muted" id="grid-status"></p>
        </details>
        <div class="actions" id="question-tools"></div>
        <small>Atajos: letras o números para elegir, Intro para avanzar y flechas para navegar.</small>
      </aside>
    </div>
    <div class="quiz-footer"><div class="actions" id="navigation"></div></div>`);
  main.querySelector("#quiz-mode").textContent = (review ? "Revisión" : modeNames[session.mode]) + " · " +
    [session.course, session.subject].filter(Boolean).join(" · ");
  main.querySelector("#question-number").textContent = "Pregunta " + (index() + 1) + " de " + questions().length;
  main.querySelector("#topic-label").textContent = [item.q.topic, reviewLabel(item.q)].filter(Boolean).join(" · ");
  main.querySelector("#progress").max = questions().length;
  main.querySelector("#progress").value = 0;
  const prompt = rich(item.q.text, item.q.images, "question-text");
  if (item.q.language) prompt.lang = item.q.language;
  prompt.classList.toggle("question-text-long", item.q.text.length > 150 || item.q.text.includes("\n"));
  main.querySelector("#prompt").append(prompt);
  main.querySelector("#hint").textContent = corrected ? "Opciones" : multiple ? "Marca todas las opciones correctas." : "Elige una respuesta.";
  const answers = main.querySelector("#answers");
  answers.classList.toggle("answer-list-compact", item.q.options.length > 2 &&
    item.q.options.every(option => option.length <= 52 && !option.includes("\n")));
  for (const [position, original] of item.order.entries()) {
    const label = node("label", "", "choice");
    const input = node("input");
    input.type = multiple ? "checkbox" : "radio";
    input.name = "answer";
    input.value = original;
    input.checked = item.selected.has(original);
    input.disabled = corrected;
    input.addEventListener("change", () => selectAnswer(original));
    const text = node("span", "", "text");
    const body = node("span", "", "option-body");
    const optionText = node("span", item.q.options[original], "option-text");
    if (item.q.language) optionText.lang = item.q.language;
    const letter = node("span", String.fromCharCode(65 + position), "option-letter");
    letter.setAttribute("aria-hidden", "true");
    body.append(optionText);
    text.append(letter, body);
    label.append(input, text);
    if (corrected && item.q.correct.includes(original)) {
      label.classList.add("correct");
      body.append(node("small", "Respuesta correcta"));
    } else if (corrected && item.selected.has(original)) {
      label.classList.add("incorrect");
      body.append(node("small", "Respuesta incorrecta"));
    }
    answers.append(label);
  }

  if (corrected) {
    const state = status(item);
    const correction = main.querySelector("#correction");
    correction.hidden = false;
    correction.className = "callout correction";
    correction.dataset.state = state;
    const heading = node("h2", {ok: "Respuesta correcta", ko: "Respuesta incorrecta", blank: "Respuesta en blanco"}[state]);
    heading.id = "correction-status";
    correction.append(heading);
    if (item.q.explanation) {
      correction.append(correctionExplanation(remapLetters(item.q.explanation, item.order), item.q.images));
    }
    if (session.subject === siSubject) {
      correction.append(siStudyResources(item.q));
    }
  }

  const details = main.querySelector("#question-list");
  details.open = gridOpen ?? !narrow.matches;
  details.querySelector("summary").addEventListener("click", () => { gridOpen = !details.open; });
  const grid = main.querySelector("#number-grid");
  for (const [i] of questions().entries()) {
    const control = button(String(i + 1), () => go(i));
    control.disabled = !review && !exam && i > session.index && !item.checked;
    grid.append(control);
  }
  const tools = main.querySelector("#question-tools");
  tools.append(button("Copiar pregunta", copyQuestion));
  if (exam) {
    const clear = button("Borrar respuesta", () => { item.selected.clear(); updateChoices(); });
    clear.id = "clear";
    tools.append(clear, button("Abandonar", abandon));
  } else if (!review) tools.append(button("Terminar", endPractice));
  else tools.append(button("Volver a resultados", () => results()));
  const navigation = main.querySelector("#navigation");
  const previous = button("Anterior", () => go(index() - 1));
  previous.disabled = !index();
  navigation.append(previous);
  if (exam || review) {
    const next = button("Siguiente", () => go(index() + 1));
    next.disabled = index() === questions().length - 1;
    navigation.append(next);
  }
  if (!review) {
    const label = exam ? "Entregar" : !corrected ? "Ver respuesta"
      : index() === questions().length - 1 ? "Ver resultados" : "Siguiente";
    const primary = button(label, exam ? submit : advance, "primary");
    primary.id = "quiz-primary";
    navigation.append(primary);
  }
  updateChoices();
  if (!review) {
    tick();
    if (screen === "quiz") timer = setInterval(tick, 1000);
  }
  if (focus && screen === "quiz") focusTitle();
}

const narrow = matchMedia("(max-width: 43rem)");
narrow.addEventListener("change", () => {
  if (screen === "quiz" && gridOpen === undefined) main.querySelector("#question-list").open = !narrow.matches;
});

function timeText(seconds) {
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function tick() {
  const elapsed = Math.floor((Date.now() - session.started) / 1000);
  const remaining = session.time ? Math.max(0, session.time * 60 - elapsed) : elapsed;
  main.querySelector("#timer").textContent = timeText(remaining);
  if (session.time && !remaining) {
    if (dialog.open) dialog.close("cancel");
    finish();
  }
}

function advance() {
  const item = current();
  if (!item.checked) {
    item.checked = true;
    record(item);
    saveLocal("fallos", failures);
    question(false);
    if (screen !== "quiz") return;
    const heading = main.querySelector("#correction h2");
    heading.tabIndex = -1;
    heading.focus();
  } else if (index() < questions().length - 1) go(index() + 1);
  else finish();
}

async function confirmAction(title, text, label) {
  dialog.setAttribute("aria-labelledby", "confirm-title");
  dialog.querySelector("#confirm-title").textContent = title;
  dialog.querySelector("#confirm-message").textContent = text;
  dialog.querySelector("#confirm-ok").textContent = label;
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener("close", () => resolve(dialog.returnValue === "ok"), {once: true}));
}

async function submit() {
  const blank = session.items.filter(item => !item.selected.size).length;
  if (await confirmAction("¿Entregar el examen?", blank ? "Preguntas en blanco: " + blank + ". No restan."
    : "Has contestado todas las preguntas.", "Entregar")) finish();
}

async function abandon() {
  if (await confirmAction("¿Abandonar el examen?", "Se perderá este intento.", "Abandonar")) home();
}

async function endPractice() {
  if (!session.items.some(item => item.checked)) { home(); return; }
  if (await confirmAction("¿Terminar la práctica?", "Se puntuarán las preguntas que hayas corregido.", "Ver resultados")) finish();
}

function finish() {
  if (session.finished) return;
  session.finished = Date.now();
  if (session.mode === "examen") {
    for (const item of session.items) record(item);
    saveLocal("fallos", failures);
  }
  const result = score(session);
  if (!result.items.length) { home(); return; }
  preferences.photos ||= {};
  session.photo = reaction(result.grade, preferences.photos);
  saveLocal("ajustes", preferences);
  results();
}

async function copyQuestion() {
  const item = current();
  const lines = item.order.map((original, position) => String.fromCharCode(97 + position) + ") " + item.q.options[original]);
  if (item.checked || review) {
    const solution = item.order.flatMap((original, position) => item.q.correct.includes(original)
      ? [String.fromCharCode(97 + position)] : []);
    lines.push("", "Respuesta: " + solution.join(", "), remapLetters(item.q.explanation, item.order));
  }
  try {
    await navigator.clipboard.writeText([item.q.text, ...lines].join("\n"));
    notice.textContent = "Pregunta copiada.";
  } catch { notice.textContent = "El navegador no ha podido copiar la pregunta."; }
}

function results() {
  review = null;
  const summary = score(session);
  const wrong = summary.items.filter(item => status(item) !== "ok");
  show("results", `
    <section class="hero"><div><h1>Resultados</h1><p class="muted" id="result-subtitle"></p></div></section>
    <div class="columns">
      <section class="stack">
        <div class="panel stack">
          <div class="spread"><div><strong class="grade"></strong> <span class="muted">/ 10</span></div><span class="badge"></span></div>
          <p class="muted" id="total"></p>
          <div class="stat-visual" aria-hidden="true"><span></span><span></span></div>
          <div class="stats" id="stats"></div><small id="penalty-label"></small>
        </div><div class="stack" id="result-actions"></div><div id="photo" hidden></div>
      </section>
      <div class="stack" id="detail"></div>
    </div>`);
  main.querySelector("#result-subtitle").textContent = modeNames[session.mode] + " · " +
    [session.course, session.subject].filter(Boolean).join(" · ");
  if (photoURLs[session.photo - 1]) {
    const image = node("img", "", "reaction");
    image.src = photoURLs[session.photo - 1];
    image.alt = "";
    image.style.objectPosition = "50% " + [50, 18, 39, 57, 50][session.photo - 1] + "%";
    const photo = main.querySelector("#photo");
    photo.hidden = false;
    photo.append(image);
  }
  main.querySelector(".grade").textContent = gradeFormat.format(summary.grade);
  const badge = main.querySelector(".badge");
  badge.textContent = summary.grade >= 5 ? "Aprobado" : "Suspenso";
  badge.classList.toggle("bad", summary.grade < 5);
  main.querySelector("#total").textContent = summary.items.length + (summary.items.length === 1 ? " pregunta · " : " preguntas · ") +
    timeText(Math.floor((session.finished - session.started) / 1000));
  main.querySelector("#penalty-label").textContent = session.penalty ? "Penalización: " + gradeFormat.format(summary.penalty) + " puntos netos" : "";
  main.querySelector("#penalty-label").hidden = !session.penalty;
  const bars = main.querySelectorAll(".stat-visual span");
  bars[0].style.width = 100 * summary.ok / summary.items.length + "%";
  bars[1].style.width = 100 * summary.ko / summary.items.length + "%";
  for (const [count, label] of [[summary.ok, "Aciertos"], [summary.ko, "Fallos"], [summary.blank, "En blanco"]]) {
    const stat = node("div", "", "stat");
    stat.append(node("strong", String(count)), node("small", label));
    main.querySelector("#stats").append(stat);
  }
  const actions = main.querySelector("#result-actions");
  if (wrong.length) {
    const label = summary.ko && summary.blank ? "Practicar fallos y en blanco" : summary.ko ? "Practicar los fallos" : "Practicar en blanco";
    actions.append(button(label + " (" + wrong.length + ")", () =>
      begin(wrong.map(item => item.q), {...session, mode: "practica", time: 0, finished: undefined, photo: undefined}), "primary"));
  }
  actions.append(button("Revisar todas", () => openReview(summary.items, 0)));
  actions.append(button("Repetir test", () => {
    let list = session.items.map(item => item.q);
    if (session.shuffleQuestions) list = shuffle(list);
    begin(list, {...session, finished: undefined, photo: undefined});
  }));
  actions.append(button("Volver al inicio", () => home(), wrong.length ? "" : "primary"));
  const detail = main.querySelector("#detail");
  if (wrong.length) {
    const list = node("section", "", "stack");
    list.append(node("h2", "Para repasar"));
    for (const [i, item] of wrong.entries()) {
      const line = item.q.text.split("\n").find(value => value.trim() && !imageLine.test(value.trim())) || "Pregunta con imagen";
      list.append(button((status(item) === "ko" ? "Fallo" : "En blanco") + " · " + line, () => openReview(wrong, i), "review-link"));
    }
    detail.append(list);
  }
  const topics = new Map();
  for (const item of summary.items) {
    if (!item.q.topic) continue;
    const topic = topics.get(item.q.topic) || {total: 0, correct: 0};
    topic.total++;
    topic.correct += Number(status(item) === "ok");
    topics.set(item.q.topic, topic);
  }
  if (topics.size > 1) {
    const list = node("section", "", "stack");
    list.append(node("h2", "Por temas"));
    for (const [name, topic] of topics) {
      const row = node("div", "", "stack");
      const caption = node("div", "", "spread");
      caption.append(node("span", name), node("strong", topic.correct + "/" + topic.total));
      const progress = node("progress", "", "progress");
      progress.value = topic.correct;
      progress.max = topic.total;
      progress.setAttribute("aria-label", name);
      row.append(caption, progress);
      list.append(row);
    }
    detail.append(list);
  }
  focusTitle();
}

function openReview(items, at) {
  review = items;
  reviewIndex = at;
  question();
}

function checkedURL(value) {
  const url = new URL(value, location.href);
  if (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
    throw Error("Introduce una dirección HTTPS del catálogo.");
  }
  return url.href;
}

async function getCatalog(url, refresh = false) {
  const address = checkedURL(url);
  let response;
  try {
    response = await fetch(address, {signal: AbortSignal.timeout(15000), cache: refresh ? "no-cache" : "default"});
  } catch {
    throw Error("No se pudo conectar con el catálogo. Comprueba la red o la dirección.");
  }
  if (!response.ok) throw Error("El servidor ha respondido con el código " + response.status + ".");
  checkedURL(response.url || url);
  const body = await response.blob();
  if (body.size > sizeLimit) throw Error("El catálogo supera el tamaño admitido.");
  const text = await body.text();
  let data;
  try { data = JSON.parse(text); }
  catch { throw Error("El servidor no devolvió un catálogo JSON válido."); }
  return {text, banks: await readCatalog(data)};
}

function setNav(name) {
  for (const link of document.querySelectorAll(".top-nav a[data-screen]")) {
    if (link.dataset.screen === name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

function resources(tab = "guia", focus = true) {
  show("resources", `
    <section class="resources-hero">
      <div>
        <h1>Apuntes y libro</h1>
        <p class="muted">La guía interactiva, las páginas del AIMA y el PDF completo. Todo con la misma contraseña de los bancos privados.</p>
      </div>
      <div class="actions">
        <button type="button" class="primary" id="open-guide">Abrir guía</button>
        <button type="button" id="download-book">Descargar AIMA (PDF)</button>
        <button type="button" class="small-btn" id="choose-book">Elegir mi PDF</button>
      </div>
    </section>
    <div class="resource-tabs" role="tablist" aria-label="Apuntes">
      <button type="button" role="tab" data-resource-tab="guia">Guía interactiva</button>
      <button type="button" role="tab" data-resource-tab="libro">Libro AIMA</button>
      <button type="button" role="tab" data-resource-tab="temas">Temas</button>
    </div>
    <section id="resource-panel" class="resource-panel" role="tabpanel"></section>
    <p id="resource-status" class="muted" role="status"></p>`);
  const panel = main.querySelector("#resource-panel");
  const status = main.querySelector("#resource-status");

  function selectTab(name) {
    for (const control of main.querySelectorAll("[data-resource-tab]")) {
      control.setAttribute("aria-selected", String(control.dataset.resourceTab === name));
    }
    panel.replaceChildren();
    if (name === "libro") renderBook(panel);
    else if (name === "temas") renderTopics(panel);
    else {
      const host = node("div", "", "guide-host");
      const guideStatus = node("p", "Abriendo la guía.", "guide-status");
      guideStatus.setAttribute("role", "status");
      host.append(guideStatus);
      panel.append(host);
      mountStudyGuide(host, "inicio", guideStatus);
    }
  }

  for (const control of main.querySelectorAll("[data-resource-tab]")) {
    control.addEventListener("click", () => selectTab(control.dataset.resourceTab));
  }
  main.querySelector("#open-guide").addEventListener("click", () => selectTab("guia"));
  main.querySelector("#download-book").addEventListener("click", () => downloadAimaPdf(status));
  main.querySelector("#choose-book").addEventListener("click", async () => {
    if (await chooseAimaPdf(status)) status.textContent = "PDF elegido en este navegador.";
  });
  selectTab(tab);
  setNav("resources");
  if (focus) focusTitle();
}

function renderBook(panel) {
  const intro = node("div", "", "resource-intro");
  intro.append(node("p", "Páginas citadas por las preguntas. Se descargan solo al abrirlas, así en el móvil no pesa el libro entero."));
  const choose = button("Elegir mi PDF de AIMA", () => chooseAimaPdf(main.querySelector("#resource-status")), "small-btn");
  intro.append(choose);
  panel.append(intro);
  const groups = new Map();
  for (const entry of bookPages()) {
    const chapter = chapterFor(entry.section);
    if (!groups.has(chapter)) groups.set(chapter, []);
    groups.get(chapter).push(entry);
  }
  for (const [chapter, pages] of groups) {
    const section = node("section", "", "book-chapter");
    section.append(node("h2", chapter));
    const grid = node("div", "", "book-grid");
    for (const entry of pages) {
      const card = button("", () => openBookPage(entry), "book-page");
      card.append(node("strong", "§ " + entry.section), node("span", entry.title), node("small", "página " + entry.page));
      card.setAttribute("aria-label", "AIMA " + entry.section + ", " + entry.title + ", página " + entry.page);
      grid.append(card);
    }
    section.append(grid);
    panel.append(section);
  }
}

function renderTopics(panel) {
  const intro = node("p", "Cada tema abre la guía en su apartado. Después puedes seguir navegando dentro.", "muted");
  panel.append(intro);
  const grid = node("div", "", "topic-grid");
  for (const item of guideTopicsList()) {
    const card = button("", () => openStudyGuide(item.topic), "topic-card");
    card.append(node("span", item.title), node("small", "AIMA § " + item.section));
    grid.append(card);
  }
  panel.append(grid);
}

function updates(focus = true) {
  show("updates", `
    <button class="back" type="button" id="back">Volver al inicio</button>
    <h1>Actualizar preguntas</h1><p class="muted">Descarga bancos del catálogo común o añade tus propios archivos.</p>
    <div class="columns update-grid">
      <section class="panel stack">
        <h2>Catálogo común</h2>
        <form class="stack" id="catalog-form">
          <label class="field">Dirección del catálogo<input id="catalog-url" type="url" required></label>
          <button class="primary" type="submit" id="catalog-button">Buscar actualizaciones</button>
        </form>
        <div id="catalog-status" class="callout" role="status"></div>
        <h2>Bancos privados</h2>
        <p class="muted">Bancos cifrados del catálogo. Se descifran aquí, con la contraseña, y se guardan solo en este dispositivo.</p>
        <form class="stack" id="private-form">
          <label class="field">Contraseña<input id="private-password" type="password" autocomplete="off" required></label>
          <button type="submit" id="private-button">Desbloquear</button>
        </form>
        <div id="private-status" class="callout" role="status"></div>
      </section>
      <div class="stack">
        <section class="panel stack"><h2>Añadir preguntas</h2>
          <form id="bank-form" class="stack">
            <label class="field">Curso<input type="text" list="courses-list" id="import-course" required maxlength="100"></label>
            <datalist id="courses-list"></datalist>
            <label class="field">Asignatura<input type="text" list="subjects-list" id="import-subject" required maxlength="100"></label>
            <datalist id="subjects-list"></datalist>
            <label class="field">Archivo .txt o .md<input id="bank-file" type="file" accept=".txt,.md,text/plain,text/markdown" required></label>
            <button type="submit">Añadir test</button>
          </form>
          <p role="status" id="import-status"></p>
        </section>
        <section class="panel stack" id="format-help"><h2>Cómo subir tus tests</h2>
          <ol class="steps">
            <li>Escribe tus preguntas en un archivo <strong>.txt</strong> (guárdalo en UTF-8) con el formato de abajo. Si importas un archivo <strong>.txt</strong> o <strong>.md</strong> en formato Aiken (con <code>ANSWER:</code> o <code>RESPUESTA:</code>), se convierte solo al añadirlo.</li>
            <li>Elige el curso y la asignatura, selecciona el archivo y pulsa <strong>Añadir test</strong>. Se queda solo en este navegador: nadie más lo ve.</li>
            <li>Para que lo tengan todos, propónlo al
              <a href="https://github.com/DavidCOAlmagro/simulador-tests-catalogo" target="_blank" rel="noopener">catálogo común</a>:
              con el <a href="https://github.com/DavidCOAlmagro/simulador-tests-catalogo/issues/new?template=proponer-pregunta.yml" target="_blank" rel="noopener">formulario</a>
              (necesitas cuenta de GitHub) o enviando el archivo. Lo revisa David antes de añadirlo.</li>
          </ol>
          <details><summary>Ver el formato del archivo .txt</summary>
            <pre class="format-example" id="format-example">@titulo: Mi test de ejemplo
@tiempo: 10
@penalizacion: 3

T: Tema 1 - Linux básico
P: ¿Para qué sirve el comando ls en Linux?
a) Para borrar archivos
b) Para listar los archivos de una carpeta
c) Para copiar archivos
d) Para cambiar de carpeta
R: b
E: La correcta es la b). El nombre ls viene de «list», que en inglés significa «listar». Este comando enseña por pantalla los archivos y carpetas que hay dentro de la carpeta en la que estás, igual que cuando abres una carpeta en el explorador de Windows y miras lo que contiene.
a) Incorrecta. Para borrar archivos se usa otro comando, rm (de «remove», quitar). ls solo enseña lo que hay, nunca borra nada.
c) Incorrecta. Para copiar se usa cp (de «copy», copiar). ls no crea copias de nada.
d) Incorrecta. Para moverte a otra carpeta se usa cd (de «change directory», cambiar de directorio). ls te enseña dónde estás, pero no te mueve.
Fuente: Mis apuntes, tema 1.
Verificación: sin revisar
---
P: ¿Cuáles de estos números son pares? (varias respuestas)
a) 2
b) 3
c) 4
R: a, c
E: Son correctas la a) y la c). Un número es par cuando se puede repartir en dos grupos iguales sin que sobre nada, es decir, cuando al dividirlo entre 2 el resto es 0. 2 entre 2 es 1 y 4 entre 2 es 2, sin sobrante.
b) Incorrecta. 3 entre 2 es 1 y sobra 1, así que es impar. Por eso no hay que marcarla.</pre>
            <ul class="steps">
              <li><strong>P:</strong> es la pregunta (puede ocupar varias líneas). <strong>a) b) c)</strong> son las opciones y <strong>R:</strong> la letra correcta; si hay varias, sepáralas con comas (<code>R: a, c</code>).</li>
              <li><strong>E:</strong> es la explicación, lo que se lee al corregir. Es opcional, pero es lo que más ayuda a estudiar (mira «Cómo escribir una buena explicación» más abajo). <strong>T:</strong> es el tema (opcional) y vale para las preguntas siguientes.</li>
              <li><strong>---</strong> separa preguntas. Las líneas que empiezan por <strong>%</strong> son comentarios.</li>
              <li>Los datos de arriba del archivo son opcionales: <strong>@titulo</strong>, <strong>@tiempo</strong> (minutos), <strong>@penalizacion</strong> (cada N fallos restan un acierto).</li>
              <li>Para código, ponlo entre líneas con tres acentos graves. Para una imagen, escribe en una línea aparte <code>![descripción](img/figura.png)</code>.</li>
              <li><strong>Para el catálogo común:</strong> si conoces la fuente, añade <code>Fuente:</code> y <code>Verificación: comprobada</code> al final de la explicación. Si no has podido comprobar la respuesta, pon <code>Verificación: sin revisar</code>.</li>
            </ul>
            <h3>Cómo escribir una buena explicación</h3>
            <p class="muted">Una buena explicación hace que quien falla aprenda algo, en vez de ver solo «era la b».</p>
            <ol class="steps">
              <li><strong>Empieza por la correcta.</strong> Di cuál es y por qué, con palabras sencillas, como si se lo contaras a alguien que no sabe del tema.</li>
              <li><strong>Después, una línea por cada opción mala,</strong> con su letra y la palabra «Incorrecta» (<code>a) Incorrecta. …</code>), explicando por qué no es la buena: qué dice en realidad, a qué otra cosa corresponde o en qué se equivoca.</li>
              <li><strong>Explica los términos técnicos</strong> la primera vez que salgan.</li>
              <li><strong>No pasa nada si queda larga:</strong> mejor clara y completa que corta y críptica. Tiene que entenderse sin los apuntes delante.</li>
              <li><strong>Usa las letras tal como están en las opciones.</strong> Cuando la app baraja las opciones, cambia sola las letras de la explicación para que sigan coincidiendo.</li>
            </ol>
            <button type="button" id="copy-format">Copiar el ejemplo</button>
            <p role="status" id="copy-status"></p>
          </details>
        </section>
      </div>
    </div>`);
  main.querySelector("#back").addEventListener("click", () => home());
  main.querySelector("#catalog-url").value = preferences.catalogUrl || configuredCatalog || defaultCatalog;
  main.querySelector("#catalog-status").textContent = remote.length ? remote.length + " bancos disponibles en este dispositivo." : "Todavía no hay bancos del catálogo.";
  main.querySelector("#import-course").value = course || noCourse;
  main.querySelector("#import-subject").value = subject || "Sin asignatura";
  for (const name of initialiseCourse()) {
    const option = node("option");
    option.value = name;
    main.querySelector("#courses-list").append(option);
  }
  for (const name of subjectsFor(course)) {
    const option = node("option");
    option.value = name;
    main.querySelector("#subjects-list").append(option);
  }
  main.querySelector("#copy-format").addEventListener("click", async () => {
    const status = main.querySelector("#copy-status");
    try {
      await navigator.clipboard.writeText(main.querySelector("#format-example").textContent);
      status.textContent = "Ejemplo copiado.";
    } catch { status.textContent = "No se pudo copiar. Selecciona el texto y copia con Ctrl+C."; }
  });
  main.querySelector("#catalog-form").addEventListener("submit", refreshCatalog);
  main.querySelector("#private-form").addEventListener("submit", unlockPrivate);
  const bankForm = main.querySelector("#bank-form");
  bankForm.addEventListener("submit", importBank);
  bankForm.querySelector("#bank-file").addEventListener("change", () => bankForm.requestSubmit());
  if (focus) focusTitle();
}

// Avisa en la pregunta si su respuesta todavía no está comprobada
function reviewLabel(question) {
  const match = /^Verificación:[ \t]*(sin revisar|deducida por IA)[ \t]*$/im.exec(question.explanation || "");
  if (!match) return "";
  return match[1].toLowerCase() === "sin revisar" ? "Sin revisar" : "Respuesta deducida por IA";
}

// Compara los bancos que ya tienes con los que trae el catálogo: nuevos, modificados y retirados
function describeChanges(oldBanks, newBanks) {
  const fingerprint = bank => JSON.stringify(bank.questions, (key, value) => key === "images" ? undefined : value);
  const before = new Map(oldBanks.map(bank => [bank.id, bank]));
  const added = [], changed = [];
  for (const bank of newBanks) {
    if (!before.has(bank.id)) added.push(bank);
    else if (fingerprint(before.get(bank.id)) !== fingerprint(bank)) changed.push(bank);
  }
  const kept = new Set(newBanks.map(bank => bank.id));
  const removed = oldBanks.filter(bank => !kept.has(bank.id));
  return {added, changed, removed, total: added.length + changed.length + removed.length};
}

function changesText({added, changed, removed}) {
  const part = (label, banks) => {
    if (!banks.length) return "";
    const subjects = [...new Set(banks.map(bank => bank.course + " · " + bank.subject))].join(", ");
    const questions = banks.reduce((sum, bank) => sum + bank.questions.length, 0);
    return label + ": " + banks.length + (banks.length === 1 ? " banco" : " bancos") + " (" + questions + " preguntas) en " + subjects + ". ";
  };
  return (part("Nuevos", added) + part("Modificados", changed) + part("Retirados", removed)).trim();
}

async function refreshCatalog(event) {
  event.preventDefault();
  if (updating) return;
  updating = true;
  const form = event.currentTarget;
  const update = form.querySelector("button");
  const field = form.querySelector("input");
  const message = main.querySelector("#catalog-status");
  update.disabled = true;
  field.disabled = true;
  message.className = "callout";
  message.textContent = "Consultando el catálogo…";
  try {
    const url = checkedURL(field.value.trim());
    const loaded = await getCatalog(url, true);
    const same = loaded.text === catalogText;
    // Antes de cambiar nada, se enseña qué hay de nuevo y se deja elegir si actualizar
    const changes = same ? null : describeChanges(remote, loaded.banks);
    if (changes && changes.total && !(await confirmAction("Hay novedades en el catálogo",
        changesText(changes) + " ¿Quieres actualizar?", "Actualizar"))) {
      message.className = "callout";
      message.textContent = "No se ha actualizado. Sigues con tus bancos actuales.";
      update.textContent = "Buscar actualizaciones";
      return;
    }
    await saved("catalogo", loaded.text);
    catalogText = loaded.text;
    const previous = new Set(remote.map(bank => bank.id));
    remote = loaded.banks;
    migrateImported();
    migrateSelection();
    for (const bank of currentBanks()) if (!previous.has(bank.id)) selected.add(bank.id);
    preferences.catalogUrl = url;
    saveHome();
    message.className = "callout ok";
    message.textContent = same ? "Tus bancos están al día." : "Bancos actualizados. Disponibles al volver al inicio.";
    update.textContent = "Buscar actualizaciones";
  } catch (error) {
    message.className = "callout error";
    message.textContent = "No se pudo actualizar. Puedes seguir practicando con tus bancos. " + error.message;
    update.textContent = "Reintentar";
  } finally {
    updating = false;
    update.disabled = false;
    field.disabled = false;
    if (screen === "home") home(false);
  }
}

async function unlockPrivate(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const message = form.parentElement.querySelector("#private-status");
  const button = form.querySelector("button");
  const field = form.querySelector("input");
  button.disabled = true;
  message.className = "callout";
  message.textContent = "Descifrando…";
  try {
    const base = checkedURL(main.querySelector("#catalog-url").value);
    let response;
    try { response = await fetch(new URL("privado.enc.json", base).href, {signal: AbortSignal.timeout(15000), cache: "no-cache"}); }
    catch { throw Error("No se pudo conectar. Comprueba la red."); }
    if (response.status === 404) throw Error("Este catálogo no tiene bancos privados.");
    if (!response.ok) throw Error("El servidor ha respondido con el código " + response.status + ".");
    const blob = await response.json().catch(() => { throw Error("El archivo privado no es válido."); });
    const banks = await readCatalog(await decryptPrivate(blob, field.value));
    const mine = banks.map(bank => ({...bank, id: "local:" + bank.course + "/" + bank.subject + "/" + bank.name, private: true}));
    const ids = new Set(mine.map(bank => bank.id));
    const next = [...imported.filter(bank => !ids.has(bank.id)), ...mine];
    await saved("importados", next);
    imported = next;
    for (const id of ids) selected.add(id);
    preferences.privateCatalogUrl = base;
    saveHome();
    prepareStudyGuide(base, field.value);
    field.value = "";
    message.className = "callout ok";
    message.textContent = mine.length + " bancos privados guardados en este dispositivo. Disponibles al volver al inicio.";
  } catch (error) {
    message.className = "callout error";
    message.textContent = error.message;
  } finally { button.disabled = false; }
}

async function importBank(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const message = form.parentElement.querySelector("#import-status");
  const submit = form.querySelector("button");
  submit.disabled = true;
  try {
    const courseName = form.querySelector("#import-course").value.trim() || noCourse;
    const subjectName = form.querySelector("#import-subject").value.trim();
    const file = form.querySelector("#bank-file").files[0];
    const validName = value => value && !/[<>:"\\|?*\/\x00-\x1f]/.test(value) && !value.startsWith(".");
    if (!validName(courseName)) throw Error("Escribe un nombre de curso válido.");
    if (!validName(subjectName)) throw Error("Escribe un nombre de asignatura válido.");
    if (!file || !/\.(txt|md)$/i.test(file.name) || file.size > 5 * 1024 * 1024) throw Error("Elige un .txt o .md de hasta 5 MB.");
    const rawText = await decodeFile(file);
    const fromAiken = looksLikeAiken(rawText);
    let bankText = rawText;
    if (fromAiken) {
      const converted = convertAikenToCanonical(rawText, file.name);
      if (converted.warnings.length || !converted.text.trim()) {
        throw Error(converted.warnings[0] || "El archivo no contiene preguntas válidas en formato Aiken.");
      }
      bankText = converted.text;
    }
    const parsed = await parseBank(bankText, file.name);
    if (!parsed.questions.length || parsed.warnings.length) throw Error(parsed.warnings[0] || "El archivo no contiene preguntas.");
    const id = "local:" + courseName + "/" + subjectName + "/" + file.name;
    if (imported.some(bank => bank.id === id)) throw Error("Ese banco ya existe. Cambia el nombre del archivo para conservar ambas versiones.");
    const missingImages = parsed.questions.some(q => readImages(q.text + "\n" + q.explanation).length);
    const bank = {id, course: courseName, subject: subjectName, name: file.name,
                  title: parsed.settings.titulo || file.name.replace(/\.(txt|md)$/i, ""), ...parsed};
    await saved("importados", [...imported, bank]);
    imported.push(bank);
    if (course !== courseName || subject !== subjectName) {
      course = courseName;
      subject = subjectName;
      selected = new Set(currentBanks().map(entry => entry.id));
      options.topics = [];
      useBankDefaults();
    }
    selected.add(id);
    saveHome();
    form.querySelector("#bank-file").value = "";
    message.textContent = (fromAiken ? "Banco añadido (convertido desde formato Aiken)." : "Banco añadido.") +
      (missingImages ? " Las imágenes externas del .txt se muestran como texto alternativo." : "");
  } catch (error) { message.textContent = "No se pudo importar. " + error.message; }
  finally { submit.disabled = false; }
}

document.addEventListener("keydown", event => {
  if (screen !== "quiz" || dialog.open || event.altKey || event.metaKey) return;
  const target = event.target;
  const typing = target instanceof HTMLInputElement && !["radio", "checkbox"].includes(target.type);
  if (typing || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable) return;
  const key = event.key.toLowerCase();
  if (event.ctrlKey) {
    if (key === "c" && !getSelection()?.toString()) { event.preventDefault(); copyQuestion(); }
    return;
  }
  if (key === "arrowleft" || key === "arrowright") {
    if (target instanceof HTMLInputElement) return;
    event.preventDefault();
    go(index() + (key === "arrowright" ? 1 : -1));
  } else if (key === "enter" && !target.closest?.("button, summary, a")) {
    event.preventDefault();
    if (review || isExam()) go(index() + 1);
    else advance();
  } else if (/^[a-z1-9]$/.test(key) && !review) {
    const slot = /^[1-9]$/.test(key) ? Number(key) - 1 : key.charCodeAt(0) - 97;
    const original = current().order[slot];
    if (original !== undefined) selectAnswer(original);
  } else if ((key === "delete" || key === "backspace") && isExam()) {
    event.preventDefault();
    current().selected.clear();
    updateChoices();
  }
});

configureStudyReader(saved, () =>
  checkedURL(preferences.privateCatalogUrl || preferences.catalogUrl || configuredCatalog || defaultCatalog));

async function initialise() {
  try {
    const [cached, own, photos] = await Promise.all([saved("catalogo"), saved("importados"), saved("fotos")]);
    imported = (own || []).map(bank => ({...bank, course: bank.course || noCourse}));
    setPhotos(photos);
    if (!photos?.length) {
      try {
        const group = await Promise.all([1, 2, 3, 4, 5].map(async number => {
          const response = await fetch("fotos/foto-" + number + ".png");
          if (!response.ok) throw Error();
          return response.blob();
        }));
        setPhotos(group);
      } catch { /* Sin fotos del grupo, los resultados salen sin foto. */ }
    }
    if (!photos?.length && document.querySelector('meta[name="fotos-locales"]') &&
        ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
      try {
        const loaded = await Promise.all([1, 2, 3, 4, 5].map(async number => {
          const response = await fetch("fotos-locales/foto-" + number + ".jpg");
          if (!response.ok) throw Error();
          return response.blob();
        }));
        setPhotos(loaded);
        await saved("fotos", loaded);
      } catch { /* La vista funciona sin estas fotos. */ }
    }
    if (cached) {
      remote = await readCatalog(JSON.parse(cached));
      catalogText = cached;
      migrateImported();
    }
  } catch { homeStatus = "El navegador no pudo leer los bancos guardados."; }
  if (!remote.length) {
    try {
      const base = await getCatalog(defaultCatalog);
      remote = base.banks;
      catalogText = base.text;
      migrateImported();
      try { await saved("catalogo", catalogText); }
      catch { homeStatus = "Puedes practicar ahora. El navegador no ha guardado estos bancos para usarlos sin conexión."; }
    } catch { homeStatus = "No se pudieron cargar los bancos iniciales. Puedes importar un .txt en «Actualizar preguntas»."; }
  }
  home(false);
  // También se carga el catálogo común si lo único guardado es el catálogo incluido en la propia web
  if ((!preferences.catalogUrl || preferences.catalogUrl === defaultCatalog) && configuredCatalog && navigator.onLine) {
    try {
      const loaded = await getCatalog(configuredCatalog);
      await saved("catalogo", loaded.text);
      catalogText = loaded.text;
      const previous = new Set(remote.map(bank => bank.id));
      remote = loaded.banks;
      migrateImported();
      for (const bank of currentBanks()) if (!previous.has(bank.id)) selected.add(bank.id);
      preferences.catalogUrl = configuredCatalog;
      saveHome();
      if (screen === "home" && !main.contains(document.activeElement)) home(false);
    } catch { /* Los bancos de inicio siguen disponibles. */ }
  }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./offline.js").catch(() => {});
}

document.addEventListener("click", event => {
  const link = event.target.closest?.("a[data-screen]");
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  history.replaceState(null, "", link.href);
  if (link.dataset.screen === "resources") {
    const book = new URL(link.href, location.href).searchParams.has("libro");
    resources(book ? "libro" : "guia");
  } else {
    home();
  }
});

initialise().then(() => {
  const params = new URLSearchParams(location.search);
  if (params.has("apuntes")) {
    resources(params.has("libro") ? "libro" : "guia");
    return;
  }
  const section = params.get("aima");
  const topic = params.get("guia");
  if (Object.hasOwn(sections, section)) openAimaPage({section, page: sections[section]});
  else if (topic === "inicio" || Object.hasOwn(guideTopics, topic)) openStudyGuide(topic);
});
