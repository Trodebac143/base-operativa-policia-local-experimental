const stop = new Set("que cual como por para con sin una uno del las los este esta esto caso supuesto puede tengo hay sobre dice fue eran estaba estaban hacer dime quiero necesito hecho ficticio ficticia correspondiente obligatorio obligatoria".split(" "));

// Nombres que se usan en las consultas y no figuran en las palabras clave de la ficha.
const aliases = { "AN-OP-001": ["RIVIA", "RIAC", "registro de identificación"] };

function terms(text) {
  return new Set(text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .match(/[a-z0-9]{3,}/g)?.filter((word) => !stop.has(word)).map((word) => {
      if (word.length >= 5 && word.endsWith("s")) word = word.slice(0, -1);
      return word.length >= 7 ? word.slice(0, 6) : word;
    }) ?? []);
}

function overlap(left, right, weights) {
  let score = 0;
  for (const word of left) if (right.has(word)) score += weights.get(word) ?? 1;
  return score;
}

export function createCatalogMatcher(catalog) {
  const searchable = catalog.map((entry) => ({
    entry,
    strong: terms([entry.title, ...entry.keywords, ...(aliases[entry.id] ?? [])].join(" ")),
    weak: terms([entry.categoryTitle, ...entry.checks].join(" ")),
  }));
  const counts = new Map();
  for (const { strong } of searchable) for (const term of strong) counts.set(term, (counts.get(term) ?? 0) + 1);
  const weights = new Map([...counts].map(([term, count]) => [term, 1 + Math.min(1, 1 / count ** 0.5)]));

  return (history, { limit = 8, candidates = true } = {}) => {
    const currentText = history.at(-1)?.user ?? "";
    const current = terms(currentText);
    const previous = terms(history.slice(0, -1).map(({ user }) => user).join(" "));
    const context = terms(history.at(-2)?.assistant ?? "");
    const clauses = currentText.split(/[.;!?\n]+|\b(?:y|e|ni|tampoco|pero|adem[aá]s|por otro lado)\b/i)
      .slice(0, 12).map(terms).filter((words) => words.size > 0);
    const rank = (words, contextual = false) => searchable.map(({ entry, strong, weak }) => {
      const strongScore = overlap(words, strong, weights);
      const weakScore = overlap(words, weak, weights);
      const contextScore = contextual && candidates
        ? 1.8 * overlap(previous, strong, weights) + 0.6 * overlap(previous, weak, weights) +
          Number(overlap(context, strong, weights) >= 3)
        : 0;
      // Una palabra compartida en una comprobación puede ayudar al modelo, pero no basta para una sugerencia directa.
      if (!candidates && !strongScore && overlap(words, weak, weights) < 3) return { entry, score: 0 };
      return { entry, score: 5 * strongScore + 1.2 * weakScore + contextScore };
    }).filter(({ score }) => score >= 3).sort((a, b) => b.score - a.score);

    const shortlist = rank(current, true);
    const selected = new Map();
    const categories = new Map();
    let size = 0;
    function add({ entry }) {
      if (selected.has(entry.id) || selected.size >= limit) return;
      if ((categories.get(entry.category) ?? 0) >= 4) return;
      const length = JSON.stringify(entry).length;
      if (candidates && size + length > 36000) return;
      selected.set(entry.id, entry);
      categories.set(entry.category, (categories.get(entry.category) ?? 0) + 1);
      size += length;
    }

    // Dar un lugar a cada cláusula antes de llenar el resto del contexto por puntuación global.
    if (clauses.length > 1) {
      for (const words of clauses) {
        const first = rank(words).find(({ entry }) => !entry.guided);
        if (first) add(first);
      }
    }
    const best = shortlist[0]?.score ?? 0;
    for (const match of shortlist) {
      if (candidates || match.score >= best * 0.62) add(match);
      if (selected.size >= limit) break;
    }
    return [...selected.values()];
  };
}
