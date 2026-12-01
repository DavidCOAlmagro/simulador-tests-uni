import assert from "node:assert/strict";
import {test} from "node:test";
import {readCatalog} from "../web/bancos.mjs";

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
