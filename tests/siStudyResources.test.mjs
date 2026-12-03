import {test} from "node:test";
import assert from "node:assert/strict";
import {studyResourcesFor} from "../web/siStudyResources.mjs";

test("the English and Spanish minimax prompts lead to the same guide simulator and printed page", () => {
  const en = studyResourcesFor({topic: "Theory", text: "What is the minimax value of the root?"});
  const es = studyResourcesFor({topic: "Problemas · Minimax y poda alfa-beta", text: "¿Cuál es el valor minimax de la raíz?"});
  assert.deepEqual(en, es);
  assert.equal(en.topic, "problemas/minimaxduro");
  assert.deepEqual(en.aima, {section: "6.2.1", page: 196});
});

test("explicit AIMA references take precedence and project questions use their own guide section", () => {
  assert.deepEqual(studyResourcesFor({
    topic: "Reinforcement learning",
    text: "How is Q-learning updated?",
    explanation: "Source: AIMA, 4th ed., § 23.3.3.",
  }).aima, {section: "23.3.3", page: 852});
  const project = studyResourcesFor({topic: "Individual project", text: "How are the experiments compared?"});
  assert.equal(project.topic, "proyecto");
  assert.equal(project.aima, undefined);
});
