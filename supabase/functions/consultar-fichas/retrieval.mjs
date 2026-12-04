import { topicAliases } from "../../../data/assistant-topics.mjs";

const stop = new Set("que cual como por para con sin una uno del las los este esta esto caso supuesto puede tengo hay sobre dice fue eran estaba estaban hacer dime quiero necesito hecho ficticio ficticia via publica publico establecimiento".split(" "));

function terms(text) {
  return new Set(text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .match(/[a-z0-9]{3,}/g)?.filter((word) => !stop.has(word)).map((word) => {
      if (word.length >= 5 && word.endsWith("s")) word = word.slice(0, -1);
      return word.length >= 7 ? word.slice(0, 6) : word;
    }) ?? []);
}

function overlap(left, right) {
  let count = 0;
  for (const word of left) if (right.has(word)) count++;
  return count;
}

export function createRetriever(catalog) {
  const searchable = catalog.map((entry) => ({
    entry,
    strong: terms([entry.title, ...entry.keywords].join(" ")),
    weak: terms([entry.categoryTitle, ...entry.checks].join(" ")),
  }));

  return (history) => {
    const raw = history.at(-1).user.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    const explicitCategories = new Set(Object.entries(topicAliases).filter(([id, aliases]) =>
      id.includes("_") && aliases.some((alias) => {
        const phrase = alias.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
        return new RegExp(`(^|[^a-z0-9])${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(raw);
      })).map(([id]) => id));
    if (/\b(?:vehiculo|turismo|coche|moto|motocicleta|furgoneta|camion)\b/.test(raw) &&
      /\b(?:sin seguro|carece de seguro|poliza)\b/.test(raw)) explicitCategories.add("seguridad_vial_seguro");
    const current = terms(history.at(-1).user);
    const previous = terms(history.slice(0, -1).map(({ user }) => user).join(" "));
    const context = terms(history.at(-2)?.assistant ?? "");
    const candidates = searchable.map(({ entry, strong, weak }) => ({
      entry,
      score: 6 * overlap(current, strong) + 2 * overlap(current, weak) +
        3 * overlap(previous, strong) + overlap(previous, weak) + Number(overlap(context, strong) >= 2) +
        (explicitCategories.has(entry.category) ? 12 : 0),
    })).filter(({ entry, score }) => score >= 3 &&
      !(entry.category === "policia_administrativa_terrazas" &&
        explicitCategories.has("policia_administrativa_convivencia") &&
        !explicitCategories.has("policia_administrativa_terrazas")))
      .sort((a, b) => b.score - a.score);

    const counts = new Map();
    const selected = [];
    let size = 0;
    for (const { entry } of candidates) {
      if ((counts.get(entry.category) ?? 0) >= 3) continue;
      const length = JSON.stringify(entry).length;
      if (size + length > 36000) continue;
      selected.push(entry);
      counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1);
      size += length;
      if (selected.length === 6) break;
    }
    return selected;
  };
}

export function clarificationText(check) {
  const specific = {
    "Existencia de autorización municipal": "¿Se ha comprobado si dispone de autorización municipal?",
    "Modalidad o mercado": "¿En qué modalidad o mercado se realizaba la venta?",
    "Conducta concreta observada": "¿Qué conducta concreta observaron los agentes?",
    "Clase del vehículo.": "¿De qué clase de vehículo se trata?",
  };
  if (specific[check]) return specific[check];
  return `Para precisar el supuesto, ¿qué has comprobado en este punto? ${check}`;
}

export function groundedReply(selection, retrieved, history) {
  if (selection?.kind === "none") return { kind: "none" };
  if (selection?.kind !== "answer" && selection?.kind !== "clarify") throw new Error("invalid_provider_selection");
  const entries = Array.isArray(selection.entries) ? selection.entries : [];
  if (entries.length > 4) throw new Error("invalid_provider_selection");
  const offered = new Map(retrieved.map((entry) => [entry.id, entry]));
  const questionEntry = offered.get(selection.questionId);
  const check = Number.isInteger(selection.check) ? questionEntry?.checks[selection.check] : undefined;
  const question = check ? clarificationText(check) : undefined;
  const repeated = question && history.some(({ assistant }) => assistant?.includes(question));
  if (selection.kind === "clarify" && (!question || repeated)) return { kind: "none" };
  const ids = new Set();
  const matches = [];
  for (const choice of entries) {
    const entry = offered.get(choice?.id);
    if (!entry || ids.has(entry.id)) throw new Error("invalid_provider_selection");
    ids.add(entry.id);
    // An unresolved condition prevents presenting a result for the affected entry.
    const result = choice.result === true && !entry.guided && !entry.conditional &&
      !(selection.kind === "clarify" && questionEntry.category === entry.category);
    const points = [
      ...(result && entry.result ? [entry.result] : []),
      ...indices(choice.checks, entry.checks),
      ...indices(choice.warnings, entry.warnings),
    ];
    matches.push({ id: entry.id, points: [...new Set(points)].slice(0, 4) });
  }
  if (selection.kind === "clarify") return { kind: "guided", matches, question };
  return matches.length ? { kind: "guided", matches } : { kind: "none" };
}

function indices(values, options) {
  return Array.isArray(values) ? values.slice(0, 2).flatMap((value) =>
    Number.isInteger(value) && typeof options[value] === "string" ? [options[value]] : []) : [];
}

export function cachedRetriever(initial, { url, fetcher = fetch, now = Date.now }) {
  let retrieve = createRetriever(initial);
  let refreshAfter = 0;
  let etag = "";
  let pending;
  return async (history) => {
    if (now() >= refreshAfter) {
      pending ??= (async () => {
        try {
          const headers = etag ? { "If-None-Match": etag } : {};
          const response = await fetcher(url, { headers, redirect: "error", signal: AbortSignal.timeout(2500) });
          if (response.status === 304) return;
          if (!response.ok) return;
          const body = await response.text();
          if (body.length > 2000000) return;
          const { knowledge } = JSON.parse(body);
          if (!Array.isArray(knowledge) || !knowledge.length || knowledge.length > 2000 ||
            knowledge.some((entry) => !entry || typeof entry.id !== "string" ||
              typeof entry.title !== "string" || typeof entry.category !== "string" ||
              ![entry.keywords, entry.checks, entry.warnings].every((values) =>
                Array.isArray(values) && values.every((value) => typeof value === "string")))) return;
          retrieve = createRetriever(knowledge);
          etag = response.headers.get("etag") ?? "";
        } catch {
          // Keep the last working index when Pages is unavailable.
        } finally {
          refreshAfter = now() + 300000;
        }
      })().finally(() => { pending = undefined; });
      await pending;
    }
    return retrieve(history);
  };
}
