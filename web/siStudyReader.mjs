import {decryptPrivate} from "./bancos.mjs";

let storage;
let guideBase;
let guideURL;
let currentGuide;
let currentGuideBase;
let aimaFile;
let pdfTask;
let pageKey;
let reader;

export function configureStudyReader(save, base) {
  storage = save;
  guideBase = base;
}

export async function unlockStudyGuide(base, password, refresh = false) {
  if (guideURL && currentGuideBase === base && !refresh) return;
  const url = new URL("guia-si.enc.json", base).href;
  const cacheKey = "guia-si-con-paginas:" + url;
  let encrypted;
  if (!refresh) encrypted = await storage(cacheKey).catch(() => undefined);
  if (!encrypted) {
    const response = await fetch(url, {cache: "no-cache", signal: AbortSignal.timeout(15000)});
    if (!response.ok) throw Error("La guía privada no está disponible en este catálogo.");
    encrypted = await response.json();
  }
  const {html, aimaKey} = await decryptPrivate(encrypted, password);
  if (typeof html !== "string" || !html.startsWith("<!DOCTYPE html>") && !html.startsWith("<!doctype html>")) {
    throw Error("El archivo de la guía no tiene el formato esperado.");
  }
  const importedKey = aimaKey && await crypto.subtle.importKey("raw",
    Uint8Array.from(atob(aimaKey), c => c.charCodeAt(0)), "AES-GCM", false, ["decrypt"]);
  pageKey = importedKey;
  if (guideURL) URL.revokeObjectURL(guideURL);
  guideURL = URL.createObjectURL(new Blob([html], {type: "text/html;charset=utf-8"}));
  currentGuideBase = base;
  await storage(cacheKey, encrypted).catch(() => {});
}

export function prepareStudyGuide(base, password) {
  currentGuide = unlockStudyGuide(base, password, true).catch(() => {});
}

function makeDialog(title) {
  reader?.close();
  const element = document.createElement("dialog");
  element.className = "study-reader";
  const bar = document.createElement("header");
  const heading = document.createElement("h2");
  heading.id = "study-reader-title";
  heading.textContent = title;
  element.setAttribute("aria-labelledby", heading.id);
  const close = document.createElement("button");
  close.type = "button";
  close.className = "small-btn";
  close.textContent = "Cerrar";
  close.addEventListener("click", () => element.close());
  const body = document.createElement("div");
  body.className = "study-reader-body";
  bar.append(heading, close);
  element.append(bar, body);
  document.body.append(element);
  reader = element;
  element.addEventListener("close", () => {
    element.remove();
    if (reader === element) reader = null;
  }, {once: true});
  element.showModal();
  return {element, heading, body};
}

export async function openStudyGuide(topic = "inicio") {
  const {body, element} = makeDialog("Guía de Sistemas Inteligentes");
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  status.textContent = "Abriendo la guía…";
  body.append(status);
  function showGuide() {
    if (!element.open) return;
    const frame = document.createElement("iframe");
    frame.title = "Guía de Sistemas Inteligentes";
    frame.setAttribute("sandbox", "allow-scripts");
    frame.src = guideURL + "#" + topic;
    body.replaceChildren(frame);
  }
  await withStudyAccess(element, body, status, showGuide, "Abrir guía");
}

async function withStudyAccess(element, body, status, show, action) {
  await currentGuide;
  if (!element.open) return;
  if (guideURL && currentGuideBase === guideBase()) {
    await show();
    return;
  }
  const form = document.createElement("form");
  const label = document.createElement("label");
  label.textContent = "Contraseña de los bancos privados";
  const input = document.createElement("input");
  input.type = "password";
  input.autocomplete = "current-password";
  input.required = true;
  label.append(input);
  const submit = document.createElement("button");
  submit.textContent = action;
  form.append(label, submit);
  body.append(form);
  status.textContent = "";
  input.focus();
  form.addEventListener("submit", async event => {
    event.preventDefault();
    submit.disabled = true;
    status.textContent = "Descifrando…";
    try {
      await unlockStudyGuide(guideBase(), input.value);
      input.value = "";
      form.remove();
      await show();
    } catch (error) {
      status.textContent = error.message || "No se pudo abrir la guía.";
      submit.disabled = false;
    }
  });
}

function pickFile() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".pdf,application/pdf";
  return new Promise(resolve => {
    input.addEventListener("change", () => resolve(input.files[0]), {once: true});
    input.addEventListener("cancel", () => resolve(null), {once: true});
    input.click();
  });
}

async function startPdf(file) {
  const lib = await import("./pdfjs/pdf.min.mjs");
  const asset = name => new URL("./pdfjs/" + name, import.meta.url).href;
  lib.GlobalWorkerOptions.workerSrc = asset("pdf.worker.min.mjs");
  const data = new Uint8Array(await file.arrayBuffer());
  return lib.getDocument({
    data, cMapUrl: asset("cmaps/"), iccUrl: asset("iccs/"),
    standardFontDataUrl: asset("standard_fonts/"), wasmUrl: asset("wasm/"),
  });
}

export async function chooseAimaPdf(status) {
  const file = await pickFile();
  if (!file) return false;
  status.textContent = "Abriendo PDF…";
  let task;
  try {
    task = await startPdf(file);
    await task.promise;
  } catch {
    await task?.destroy().catch(() => {});
    status.textContent = "No se pudo leer el PDF. Elige AIMA Global, 4.ª edición.";
    return false;
  }
  await pdfTask?.destroy().catch(() => {});
  aimaFile = file;
  pdfTask = task;
  try {
    await storage("aima-pdf", file);
    status.textContent = "PDF guardado en este navegador · " + file.name;
  } catch {
    status.textContent = "PDF disponible en esta sesión. El navegador no pudo guardarlo.";
  }
  return true;
}

export async function openAimaPage({section, page}) {
  const {element, body} = makeDialog("AIMA · § " + section + " · página " + page);
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  status.textContent = "Abriendo PDF…";
  const select = document.createElement("button");
  select.type = "button";
  select.className = "small-btn";
  select.textContent = "Elegir PDF de AIMA Global, 4.ª ed.";
  const canvas = document.createElement("canvas");
  canvas.hidden = true;
  canvas.setAttribute("aria-label", "Página " + page + " de AIMA");
  const storageStatus = document.createElement("p");
  storageStatus.setAttribute("role", "status");
  body.append(select, storageStatus, status, canvas);

  async function render() {
    if (!element.open) return;
    status.textContent = "Abriendo página…";
    canvas.hidden = true;
    select.disabled = true;
    try {
      pdfTask ||= await startPdf(aimaFile);
      const pdf = await pdfTask.promise;
      const labels = await pdf.getPageLabels().catch(() => null);
      const numericLabels = labels?.some((label, index) => label === String(index) && index > 100);
      const physical = (numericLabels ? labels.indexOf(String(page)) + 1 : 0) || page + 1;
      if (physical < 1 || physical > pdf.numPages) {
        throw Error("La página no está en este PDF. Elige AIMA Global, 4.ª edición.");
      }
      const source = await pdf.getPage(physical);
      if (!element.open) return;
      const viewport = source.getViewport({scale: 2});
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const rendering = source.render({canvas, viewport});
      element.addEventListener("close", () => rendering.cancel(), {once: true});
      await rendering.promise;
      canvas.dataset.pdfPage = String(physical);
      canvas.hidden = false;
      status.textContent = aimaFile.name + " · página " + physical + " del PDF";
    } catch (error) {
      if (element.open) status.textContent = error.message || "No se pudo mostrar la página.";
    } finally {
      select.disabled = false;
    }
  }

  select.addEventListener("click", async () => {
    select.disabled = true;
    const selected = await chooseAimaPdf(storageStatus);
    select.disabled = false;
    if (selected) await render();
  });
  aimaFile ||= await storage("aima-pdf").catch(() => undefined);
  if (!element.open) return;
  if (aimaFile) await render();
  else {
    await withStudyAccess(element, body, status, async () => {
      if (!element.open || aimaFile) return;
      status.textContent = "Cargando la página del catálogo…";
      try {
        if (!pageKey) throw Error("Este catálogo no incluye páginas de AIMA.");
        const url = new URL("aima/" + page + ".enc", currentGuideBase);
        const response = await fetch(url, {signal: AbortSignal.timeout(30000)});
        if (!response.ok) throw Error("No se pudo descargar la página.");
        const bytes = new Uint8Array(await response.arrayBuffer());
        const plain = await crypto.subtle.decrypt({
          name: "AES-GCM", iv: bytes.subarray(0, 12), additionalData: new TextEncoder().encode(String(page)),
        }, pageKey, bytes.subarray(12));
        if (!element.open || aimaFile) return;
        const image = document.createElement("img");
        const src = URL.createObjectURL(new Blob([plain], {type: "image/webp"}));
        element.addEventListener("close", () => URL.revokeObjectURL(src), {once: true});
        image.src = src;
        image.alt = "AIMA Global, sección " + section + ", página " + page;
        body.replaceChildren(status, image);
        status.textContent = "AIMA Global · página " + page;
      } catch {
        if (element.open && !aimaFile) status.textContent = "No se pudo abrir la página compartida. Comprueba la conexión o elige tu PDF.";
      }
    }, "Abrir página");
  }
}
