import assert from "node:assert/strict";
import {test} from "node:test";
import {convertAikenToCanonical, decryptPrivate, looksLikeAiken, parseBank, readCatalog} from "../web/bancos.mjs";

const bank = "P: ¿Cuánto es 2 + 2?\na) 3\nb) 4\nR: b\n";

function catalog(path) {
  return {version: 1, banks: [{path, text: bank}], images: {}};
}

test("el catálogo por curso devuelve curso y asignatura", async () => {
  const [loaded] = await readCatalog(catalog("3.º/ArCo/sumas.txt"));
  assert.equal(loaded.id, "cat:3.º/ArCo/sumas.txt");
  assert.equal(loaded.course, "3.º");
  assert.equal(loaded.subject, "ArCo");
  assert.equal(loaded.name, "sumas.txt");
  assert.equal(loaded.questions.length, 1);
});

test("los catálogos antiguos de dos niveles siguen funcionando", async () => {
  const [loaded] = await readCatalog(catalog("ArCo/sumas.txt"));
  assert.equal(loaded.course, "Sin curso");
  assert.equal(loaded.subject, "ArCo");
});

test("un banco con más de curso/asignatura/fichero se rechaza", async () => {
  await assert.rejects(readCatalog(catalog("3.º/ArCo/extra/sumas.txt")), /ruta no válida/);
});

test("looksLikeAiken distingue formato Aiken del formato canónico", () => {
  assert.equal(looksLikeAiken("¿2 + 2?\nA. 3\nB. 4\nANSWER: B\n"), true);
  assert.equal(looksLikeAiken("¿2 + 2? A. 3 B. 4 RESPUESTA: B"), true);
  assert.equal(looksLikeAiken(bank), false);
  assert.equal(looksLikeAiken("Texto libre.\nRespuesta: consultar apuntes.\n"), false);
});

test("convertAikenToCanonical convierte Aiken, numeradas con rollback, temas y pasa parseBank", async () => {
  const raw = [
    "# Tema de pruebas",
    "",
    "Sección sin preguntas",
    "",
    "[BC01-L11-Q01] ¿Comando para listar?",
    "A. rm",
    "B. ls",
    "ANSWER: B",
    "",
    "Ordena los pasos:",
    "1. Paso uno",
    "2. Paso dos",
    "A. 1 y 2",
    "B. 2 y 1",
    "ANSWER: A",
    "",
    "¿Cuáles son pares?",
    "1) 2",
    "2) 3",
    "3) 4",
    "RESPUESTA: 1, 3",
    "",
    "Pregunta en línea A. Uno B. Dos ANSWER: B",
  ].join("\n");

  assert.equal(looksLikeAiken(raw), true);
  const {text, warnings} = convertAikenToCanonical(raw, "aiken.md");
  assert.deepEqual(warnings, []);
  const parsed = await parseBank(text, "aiken.md");
  assert.deepEqual(parsed.warnings, []);
  assert.equal(parsed.questions.length, 4);
  assert.equal(parsed.questions[0].topic, "L11");
  assert.deepEqual(parsed.questions[0].correct, [1]);
  assert.match(parsed.questions[0].explanation, /Verificación: sin revisar/);
  assert.match(parsed.questions[1].text, /1\. Paso uno/);
  assert.deepEqual(parsed.questions[1].options, ["1 y 2", "2 y 1"]);
  assert.deepEqual(parsed.questions[2].correct, [0, 2]);
  assert.deepEqual(parsed.questions[3].options, ["Uno", "Dos"]);
  assert.deepEqual(parsed.questions[3].correct, [1]);
});

test("decryptPrivate abre un archivo cifrado con scripts/cifrar_privado.py", async () => {
  const blob = {"version": 1, "kdf": "PBKDF2-SHA256", "iterations": 1000, "salt": "OzTDYDf+E9i4V3bAGnHqRw==", "iv": "+SiFaWqx4KoKtdlv", "data": "IebTcxZ4fOFUXHyR9uC20ejE6SenqIiMeSLWHB/9YTkCiRLxgUDsf4Mc02VFJuBFBogUN6fpaqovDLP73r/5usa4mxK0lpdRC+sT0pDISoz+1nSDomyqAV8mXSaelEueWogugd380eGS42bMlkSvPiHy0xZZHd8HWddoW1+nvihclH+Dme6qWYoZ2w=="};
  const data = await decryptPrivate(blob, "clave123");
  const [loaded] = await readCatalog(data);
  assert.equal(loaded.subject, "Secreta");
  assert.equal(loaded.questions.length, 1);
  await assert.rejects(decryptPrivate(blob, "otra"), /Contraseña incorrecta/);
});

test("un banco traducido conserva el identificador de los fallos anteriores", async () => {
  const data = catalog("3.º/SI/example.txt");
  const [before] = await readCatalog(data);
  data.banks[0].text = bank.replace("¿Cuánto es", "What is");
  const [translated] = await readCatalog(data);
  const oldKey = before.questions[0].key;
  const newKey = translated.questions[0].key;
  assert.notEqual(newKey, oldKey);
  data.banks[0].originalKeys = {[newKey]: oldKey};
  const [updated] = await readCatalog(data);
  assert.equal(updated.questions[0].key, oldKey);
});
