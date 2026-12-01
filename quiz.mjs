const referential = /anteriores|lo anterior|\bninguna (es|de)\b|\btodas (las respuestas|las opciones|son)\b|\blas (tres|dos|otras)\b|\bambas\b|\bnone of\b|\ball of\b|\bboth\b|\babove\b|\b[a-h]\)?\s*,\s*[a-h]\b(?!')|\b[a-h]\)?\s+(y|e|and)\s+[a-h]\)?(?!\w)/i;

export function shuffle(values) {
  const copy = values.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function sampleByTopic(pool, count, distribution) {
  const target = Math.min(count, pool.length);
  const byTopic = new Map();
  for (const q of pool) {
    if (!byTopic.has(q.topic)) byTopic.set(q.topic, []);
    byTopic.get(q.topic).push(q);
  }
  for (const [topic, questions] of byTopic) byTopic.set(topic, shuffle(questions));
  const groups = Object.entries(distribution || {}).filter(([, amount]) => amount > 0);
  const total = groups.reduce((sum, [, amount]) => sum + amount, 0);
  const quotas = groups.map(([topic, amount]) => {
    const weight = target * amount / total;
    return {topic, size: Math.floor(weight), remainder: weight % 1};
  });
  const missing = target - quotas.reduce((sum, q) => sum + q.size, 0);
  quotas.slice().sort((a, b) => b.remainder - a.remainder).slice(0, missing).forEach(quota => quota.size++);
  const selected = [];
  for (const {topic, size} of quotas) {
    const available = [...byTopic].filter(([name]) => name.startsWith(topic)).flatMap(([, questions]) => questions);
    for (const question of available.slice(0, size)) {
      selected.push(question);
      const bucket = byTopic.get(question.topic);
      bucket.splice(bucket.indexOf(question), 1);
    }
  }
  while (selected.length < target) {
    for (const bucket of shuffle([...byTopic.values()])) {
      if (bucket.length) selected.push(bucket.pop());
      if (selected.length === target) break;
    }
  }
  return shuffle(selected);
}

export function newSession(questions, options) {
  const items = questions.map(q => {
    const order = q.options.map((_, index) => index);
    return {q, order: options.shuffleOptions && !q.options.some(value => referential.test(value)) ? shuffle(order) : order,
            selected: new Set(), checked: false};
  });
  return {...options, items, started: Date.now(), index: 0};
}

export function status(item) {
  if (!item.selected.size) return "blank";
  return item.selected.size === item.q.correct.length && item.q.correct.every(i => item.selected.has(i)) ? "ok" : "ko";
}

export function score(session) {
  const items = session.mode === "examen" ? session.items : session.items.filter(item => item.checked);
  const counts = {ok: 0, ko: 0, blank: 0};
  for (const item of items) counts[status(item)]++;
  const penalty = session.penalty ? counts.ko / session.penalty : 0;
  const grade = items.length ? Math.max(0, 10 * (counts.ok - penalty) / items.length) : 0;
  return {...counts, penalty, grade, items};
}

export function reaction(grade, counters) {
  const group = grade >= 8 ? [1, 5] : grade < 3 ? [3] : [2, 4];
  const index = (counters[group[0]] || 0) % group.length;
  counters[group[0]] = (index + 1) % group.length;
  return group[index];
}

export function remapLetters(text, order) {
  return text.replace(/\b([a-z])\)/g, (original, letter) => {
    const next = order.indexOf(letter.charCodeAt(0) - 97);
    return next < 0 ? original : String.fromCharCode(97 + next) + ")";
  });
}
