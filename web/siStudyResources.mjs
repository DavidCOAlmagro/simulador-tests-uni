export const sections = {
  "2.1": 54, "2.2": 57, "2.3": 60, "2.4": 65,
  "3.1": 81, "3.2": 84, "3.3": 89, "3.4": 94, "3.5": 102, "3.6": 115,
  "4.1": 128, "4.1.1": 128, "4.1.2": 131, "4.1.4": 133, "5.1": 164, "5.2": 169, "5.3": 175,
  "6.1": 192, "6.2": 194, "6.2.1": 196, "6.2.3": 199, "6.3": 202, "6.4": 207, "6.5": 210,
  "11.1": 362, "16.1": 552, "16.1.1": 554, "16.1.2": 557, "16.1.3": 559, "16.1.4": 560,
  "16.2": 562, "16.2.1": 562, "16.2.2": 566, "16.2.3": 568, "16.2.4": 568, "16.3": 571, "16.4": 578,
  "23.1": 840, "23.2": 842, "23.2.1": 843, "23.2.2": 844, "23.2.3": 844,
  "23.3": 848, "23.3.1": 848, "23.3.3": 852,
};
export const guideTopics = {
  agentes: ["Agentes inteligentes", "2.1"],
  busqueda: ["Búsqueda no informada", "3.4"],
  informada: ["Búsqueda informada", "3.5"],
  psr: ["Satisfacción de restricciones", "5.1"],
  juegos: ["Búsqueda con adversario", "6.2.1"],
  local: ["Búsqueda local y algoritmos genéticos", "4.1.4"],
  pddl: ["Planificación clásica y PDDL", "11.1"],
  trabajo: ["Trabajo de PDDL por objetivos", "11.1"],
  loopover: ["Práctica Loopover", "3.6"],
  lab: ["Laboratorio de Loopover", "3.6"],
  mdp: ["Decisiones secuenciales y MDP", "16.1"],
  rl: ["Aprendizaje por refuerzo", "23.1"],
  proyecto: ["Interpretación de experimentos"],
  examenes: ["Exámenes antiguos"],
  simulacro: ["Simulacro del examen"],
  "problemas/minimaxduro": ["Ejercicios de minimax y alfa-beta", "6.2.1"],
  "problemas/cerradura": ["Ejercicios de espacio de estados y cerradura", "3.1"],
  "problemas/genaleatorio": ["Ejercicios de algoritmos genéticos", "4.1.4"],
};

function normalized(text = "") {
  return text.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

export function studyResourcesFor(question) {
  const title = normalized(question.topic).replace(/^tema\s+\d+\s*[-–·]\s*/, "");
  const file = (question.file || "").toLowerCase();
  const text = normalized(question.text);
  const explicit = [...(question.explanation || "").matchAll(/^(?:Fuente|Source):[^\n]*?\bAIMA\b[^\n]*?§\s*(\d+\.\d+(?:\.\d+)?)/gmi)]
    .map(match => match[1]).find(section => Object.hasOwn(sections, section));

  let topic;
  let section = explicit;
  if (/minimax|alpha[– -]?beta|alfa[– -]?beta|α\s*[– -]\s*β|\bmax\b.*α.*\bmin\b/.test(title + " " + text) || /problemas_minimax/.test(file)) {
    topic = "problemas/minimaxduro";
    section ||= /alpha[– -]?beta|alfa[– -]?beta|\bprun|\bpod[ae]|α.*\bmin\b/.test(text) ? "6.2.3" : "6.2.1";
  } else if (/loopover|laboratory/.test(title + " " + file)) {
    topic = /\blab|laborator|manhattan/.test(title + " " + file) ? "lab" : "loopover";
  } else if (/trabajo|pddl.objetivos/.test(title + " " + file)) {
    topic = "trabajo";
  } else if (/proyecto|project/.test(title + " " + file)) {
    topic = "proyecto";
  } else if (/cerradura|combination lock|\b[46] ruedas\b/.test(text) || /problemas_espacio|problemas · espacio/.test(file + " " + title)) {
    topic = "problemas/cerradura";
  } else if (/genetic/.test(title) || /genetic/.test(file) || /genetic|cromosom|chromosom|ruleta|roulette|crossover|mutation|mutacion/.test(text)) {
    topic = /problemas|problem solving/.test(title + " " + file) ? "problemas/genaleatorio" : "local";
  } else if (/hill.climbing|simulated annealing|ascenso de colina|recocido simulado/.test(text)) {
    topic = "local";
    section ||= /annealing|recocido/.test(text) ? "4.1.2" : "4.1.1";
  } else if (/examen antiguo/.test(title)) {
    topic = "examenes";
  } else if (/\bmdp\b/.test(title) || /cap16/.test(file) || explicit?.startsWith("16.") || /markov decision process|value iteration|iteracion de valores|γ.*(?:return|retorno).*(?:step|paso)/.test(text)) {
    topic = "mdp";
  } else if (/refuerzo|reinforcement/.test(title) || /cap23/.test(file) || explicit?.startsWith("23.") || /sarsa|q-learning|reinforcement learning|diferencias temporales|[εe]\s*[-–]\s*greedy|greedy policy|greedy exploration/.test(text)) {
    topic = "rl";
    if (/sarsa|q-learning/.test(text)) section ||= "23.3.3";
    else if (/greedy|voraz/.test(text)) section ||= "23.3.1";
  } else if (/satisfaccion|constraint satisfaction|\bpsr\b/.test(title) || /ac-?3|arc consistency|constraint satisfaction|consistencia de arco|\bcsp\b|\bmrv\b|forward checking/.test(text)) {
    topic = "psr";
    if (/forward checking|\bmrv\b/.test(text)) section ||= "5.3";
  } else if (/adversario|\bgames\b/.test(title) || /dice game|juego de dados/.test(text)) {
    topic = "juegos";
    if (/dice game|juego de dados/.test(text)) section ||= "6.5";
  } else if (/pddl|planificacion clasica|classical planning/.test(title) || /\bpddl\b|\bstrips\b/.test(text)) {
    topic = "pddl";
  } else if (/no informada|uninformed search/.test(title) || /breadth.first|depth.first|anchura|profundidad primero|uniform.cost|\bbfs\b|\bucs\b/.test(text)) {
    topic = "busqueda";
  } else if (/informada|informed search/.test(title) || /^3\.[56]$/.test(explicit || "") || /admissib|heuristic|\ba\*/.test(text)) {
    topic = "informada";
  } else if (/agentes|agents/.test(title) || /\bpeas\b|rational agent|agente racional|task environment|robot observes|mapa interno|classifier.*episode/.test(text)) {
    topic = "agentes";
    if (/robot observes|mapa interno/.test(text)) section ||= "2.4";
    else if (/classifier.*episode/.test(text)) section ||= "2.3";
  } else if (/espacio de estados|problem (formulation|solving)/.test(title)) {
    topic = "problemas/cerradura";
  } else {
    topic = /model|simulacro/.test(file) ? "simulacro" : "inicio";
  }

  const [titleText, fallbackSection] = guideTopics[topic] || ["Guía de Sistemas Inteligentes"];
  section ||= fallbackSection;
  return {topic, title: titleText, aima: section && {section, page: sections[section]}};
}
