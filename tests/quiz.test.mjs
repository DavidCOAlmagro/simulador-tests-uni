import assert from "node:assert/strict";
import {test} from "node:test";
import {score, sampleByTopic} from "../web/quiz.mjs";

test("práctica puntúa solo las corregidas y aplica penalización a los fallos", () => {
  const q = {correct: [0, 2]};
  const entries = [
    {q, selected: new Set([0, 2]), checked: true},
    {q, selected: new Set([0]), checked: true},
    {q, selected: new Set(), checked: true},
    {q, selected: new Set([0, 2]), checked: false},
  ];
  const result = score({mode: "practica", items: entries, penalty: 3});
  assert.deepEqual([result.ok, result.ko, result.blank], [1, 1, 1]);
  assert.ok(Math.abs(result.grade - 20 / 9) < 1e-10);
  assert.equal(score({mode: "examen", items: entries, penalty: 0}).grade, 5);
});

test("el reparto mantiene el total cuando faltan preguntas de un tema", () => {
  const pool = ["a", "b", "b", "b", "b", "c"].map(topic => ({topic}));
  const selected = sampleByTopic(pool, 5, {a: 3, b: 2});
  assert.equal(new Set(selected).size, 5);
  assert.equal(selected.filter(q => q.topic === "a").length, 1);
});
