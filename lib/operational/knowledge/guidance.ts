import { ambiguousTerms, factQuestions, retrievalKeywordGroups, topicAliases } from "../../../data/assistant-topics.mjs";
import { activeCategories, categoryTerms, operationalUnits, referenceUnits } from "./catalogue";
import type { Guidance, GuidanceItem, KnowledgeUnit } from "./types";

export const normalize = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, " ").trim();

const ignored = new Set("que cual como tengo hay esta este estoy una uno para con del las los por sin sus fue han son sido sobre hecho caso agente en si me al tu mi de la el un lo se y o no qué".split(" "));
const words = (text: string) => normalize(text).split(" ").filter((word) => word.length > 1 && !ignored.has(word))
  .map((word) => word.length > 5 ? word.replace(/([rndl])es$/, "$1").replace(/([aeiou])s$/, "$1") : word);
const hasPhrase = (text: string, phrase: string) => phrase && ` ${text} `.includes(` ${phrase} `);
const guidanceLimit = 5;
const candidateLimit = 12;
const fragmentLimit = 10;
const entries = [...operationalUnits, ...referenceUnits];
const indexed = entries.map((unit) => ({
  unit,
  title: normalize(unit.title),
  phrases: unit.terms.map(normalize).filter(Boolean),
  titleWords: new Set(words(unit.title)),
  terms: new Set(unit.terms.flatMap(words)),
  evidenceWords: new Set([...(unit.variantTerms ?? []).flatMap(words), ...unit.evidence.flatMap(({ text }) => words(text))]),
}));
const documentFrequency = new Map<string, number>();
for (const item of indexed) {
  for (const word of new Set([...item.titleWords, ...item.terms, ...item.evidenceWords])) {
    documentFrequency.set(word, (documentFrequency.get(word) ?? 0) + 1);
  }
}
const weight = (word: string) => Math.log2(1 + entries.length / (documentFrequency.get(word) ?? 1));
const categoryById = new Map(activeCategories.map((category) => [category.id, category]));
const aliases = topicAliases as Record<string, string[]>;
const keywordGroups = Object.values(retrievalKeywordGroups).flat().map((group) => group.map(normalize));
const documentaryQuestions: Record<string, Array<Array<RegExp | string | null>>> = factQuestions;
const followUp = /^(?:y |tambien |entonces |si |pero |sobre ese|en ese|y$|si$|no$|cual es|que (?:dice|norma|articulo|fuente|ficha|comprobamos)|donde (?:esta|se)|ya |consta|no lo se)/;

function rank(message: string, previous: string[]) {
  const text = normalize(message);
  const primary = new Set(words(text));
  const expanded = new Set(keywordGroups.filter((group) => group.some((phrase) => hasPhrase(text, phrase))).flatMap((group) => group.flatMap(words)));
  const scores = new Map<string, number>();
  for (const category of activeCategories) {
    const categoryMatches = [category.nombre, ...(aliases[category.id] ?? [])].map(normalize).filter((phrase) => hasPhrase(text, phrase));
    if (categoryMatches.length) scores.set(category.id, Math.max(...categoryMatches.map((phrase) => 4 + words(phrase).length * 2)));
  }
  const continueTopic = previous.length > 0 && (primary.size <= 2 || followUp.test(text)) && scores.size === 0;
  const referenceIntent = /\b(?:norma|articulo|fuentes?|precepto|documento|guia|protocolo|ley|ordenanza|manual|pdf|rdl|cp)\b/.test(text);
  return indexed.map((item) => {
    const { unit } = item;
    let score = normalize(unit.id) === text ? 100 : 0;
    for (const word of new Set([...primary, ...expanded])) {
      const match = item.titleWords.has(word) ? 2.4 : item.terms.has(word) ? 1.65 : item.evidenceWords.has(word) ? 0.6 : 0;
      score += match * weight(word) * (primary.has(word) ? 1 : 0.75);
    }
    const phrases = [item.title, ...item.phrases].filter((phrase) => hasPhrase(text, phrase) && words(phrase).length > 1);
    score += Math.min(20, phrases.reduce((sum, phrase) => sum + 2 * words(phrase).length, 0));
    if (unit.categoryId) score += scores.get(unit.categoryId) ?? 0;
    if (unit.type === "fuente" || unit.type === "documento") score *= referenceIntent ? 1.15 : 0.45;
    if (unit.type === "anexo") score *= referenceIntent ? 1.05 : 0.7;
    if (continueTopic && previous.includes(unit.id)) score += 21;
    return { unit, score, anchor: unit.categoryId ? scores.get(unit.categoryId) ?? 0 : 0 };
  }).filter(({ score }) => score >= 3).sort((a, b) => b.score - a.score);
}

const topicId = (id: string) => `materia:${id}`;
const topicKey = (id: string) => id.startsWith("materia:") ? id.slice("materia:".length) : undefined;
const referenceFollowUp = /^(?:y |tambien )?(?:donde (?:esta|se (?:consulta|encuentra)) |cual(?:es)? (?:es|son) |que )?(?:la fuente|las fuentes|su norma|el articulo|el precepto|norma|articulo|fuentes)$/;

export function prepareGuidance(message: string, previous: string[] = []) {
  const knownReferences = referenceFollowUp.test(normalize(message))
    ? previous.flatMap((id) => entries.filter((unit) => unit.id === id && unit.sourceIds.length)) : [];
  const ranked = knownReferences.length ? [] : rank(message, previous);
  const candidates = new Map<string, KnowledgeUnit>();
  const knownSourceIds = new Set(knownReferences.flatMap(({ sourceIds }) => sourceIds));
  for (const unit of [...knownReferences, ...referenceUnits.filter(({ id }) =>
    id.startsWith("fuente:") && knownSourceIds.has(id.slice("fuente:".length)))].slice(0, candidateLimit)) {
    candidates.set(unit.id, unit);
  }
  const clauses = message.split(/(?:[.!?;]\s+|\s+(?:y|además|también|por otro lado)\s+)/i)
    .map((clause) => clause.trim()).filter((clause) => words(clause).length >= 3).slice(0, 5);
  const passageOptions = clauses.length > 1 ? clauses.map((clause) => ({ clause, ranked: rank(clause, []) })) : [];
  for (const { ranked: matches } of passageOptions) {
    for (const { unit } of matches.slice(0, 2)) candidates.set(unit.id, unit);
  }
  // Reserve space for concurrent materias before filling by overall relevance.
  const seenCategories = new Set<string>();
  const top = ranked[0]?.score ?? 0;
  for (const { unit, score } of ranked) {
    if (candidates.size >= candidateLimit - 2 || score < top * 0.35) break;
    const category = unit.categoryId ?? unit.type;
    if (seenCategories.has(category)) continue;
    candidates.set(unit.id, unit);
    seenCategories.add(category);
  }
  for (const { unit } of ranked) {
    if (candidates.size >= candidateLimit) break;
    candidates.set(unit.id, unit);
  }
  return {
    candidates,
    ranked,
    knownReferences,
    passageOptions,
    input: {
      materias: activeCategories.map(({ id, nombre, modulo }) => ({ id: topicId(id), nombre, modulo, terms: categoryTerms(id).slice(1) })),
      opciones: [...candidates.values()].map(({ id, categoryId, title, type, evidence }) => ({
        id, materia: categoryId, title, type,
        fragmentos: evidence.slice(0, fragmentLimit).map(({ kind, text }, index) => ({ index, kind, fragmento: text.slice(0, 150) })),
      })),
      anteriores: previous.flatMap((id) => {
        const unit = entries.find((candidate) => candidate.id === id);
        const category = categoryById.get(topicKey(id) ?? "");
        return unit ? [{ id, title: unit.title }] : category ? [{ id, title: category.nombre }] : [];
      }),
      ...(passageOptions.length ? { hechos: passageOptions.map(({ clause, ranked: matches }) =>
        ({ fragmento: clause, opciones: matches.slice(0, 2).map(({ unit }) => unit.id) })) } : {}),
    },
  };
}

type ModelGuidance = { items: { id: string; evidence: number[] }[]; ask: string };
export const guidanceSchema = {
  items: { type: "array", items: { type: "object", properties: {
    id: { type: "string" },
    evidence: { type: "array", items: { type: "integer" } },
  }, required: ["id", "evidence"] } },
  ask: { type: "string" },
};

function itemForUnit(unit: KnowledgeUnit, indices: number[]): GuidanceItem {
  const selected = [...new Set(indices)].filter((value) => Number.isInteger(value) && value >= 0 && value < fragmentLimit)
    .flatMap((index) => unit.evidence[index] ? [unit.evidence[index]] : []).slice(0, 3);
  const fallback = unit.evidence.slice(0, 2);
  return {
    id: unit.id, title: unit.title, evidence: selected.length ? selected : fallback,
    scope: unit.categoryId ? "orientacion" : "referencia",
    sourceIds: unit.sourceIds, destination: unit.destination,
  };
}

export function continueOrientation(ids: string[], activeUnits: Set<string>): Guidance | undefined {
  const items = ids.flatMap((id) => {
    const unit = entries.find((candidate) => candidate.id === id);
    if (unit?.categoryId && !activeUnits.has(id)) return [itemForUnit(unit, [])];
    const category = categoryById.get(topicKey(id) ?? "");
    if (!category) return [];
    return [{
      id, title: category.nombre, scope: "orientacion", sourceIds: [],
      evidence: category.descripcion ? [{ kind: "contexto", text: category.descripcion }] : [],
      destination: { kind: "category", id: category.id },
    } satisfies GuidanceItem];
  });
  return items.length ? { items } : undefined;
}

function groundQuestion(ask: string, items: Map<string, GuidanceItem>, candidates: Map<string, KnowledgeUnit>, message: string): string | undefined {
  const [id, rawIndex] = ask.split("#");
  if (!items.has(id) || !/^\d+$/.test(rawIndex ?? "")) return;
  const index = Number(rawIndex);
  if (index >= fragmentLimit) return;
  const fragment = candidates.get(id)?.evidence[index];
  if (fragment?.kind !== "comprobacion" || fragment.text.length > 130) return;
  const shared = new Set(words(message));
  const checkWords = words(fragment.text).filter((word) => !["consta", "comprobar", "comprobado", "hacer", "documentar", "hecho", "verificar"].includes(word));
  if (!checkWords.length || checkWords.filter((word) => shared.has(word)).length >= Math.ceil(checkWords.length / 2)) return;
  if (fragment.text.startsWith("¿") && fragment.text.endsWith("?")) return fragment.text;
  const action = /^(?:comprobar|verificar|confirmar|revisar) (.+?)\.?$/i.exec(fragment.text);
  if (action) return `¿Se ha podido ${fragment.text[0].toLowerCase() + fragment.text.slice(1).replace(/\.$/, "")}?`;
}

export function renderGuidance(
  raw: unknown, retrieval: ReturnType<typeof prepareGuidance>, message: string,
  activeUnits: Set<string>, allowedQuestions: boolean, lastQuestion?: string,
): Guidance | undefined {
  const plan = raw && typeof raw === "object" ? raw as Partial<ModelGuidance> : {};
  const items = new Map<string, GuidanceItem>();
  const text = normalize(message);
  const byTopic = new Set<string>();
  const activeTopic = new Set(operationalUnits.filter(({ id }) => activeUnits.has(id)).map(({ categoryId }) => categoryId));
  const lookUp = (id: string, indices: number[]) => {
    const unit = retrieval.candidates.get(id);
    if (unit && !activeUnits.has(id)) {
      if (unit.categoryId) byTopic.add(unit.categoryId);
      items.set(id, itemForUnit(unit, indices));
      return;
    }
    const categoryId = topicKey(id);
    const category = categoryId ? categoryById.get(categoryId) : undefined;
    if (!category || activeTopic.has(category.id) || byTopic.has(category.id)) return;
    if (category.descripcion) {
      items.set(id, {
        id, title: category.nombre, scope: "orientacion", evidence: [{ kind: "contexto", text: category.descripcion }],
        sourceIds: [], destination: { kind: "category", id: category.id },
      });
    } else {
      items.set(id, { id, title: category.nombre, scope: "orientacion", evidence: [], sourceIds: [], destination: { kind: "category", id: category.id } });
    }
  };

  if (Array.isArray(plan.items)) {
    for (const item of plan.items.slice(0, guidanceLimit)) {
      if (item && typeof item.id === "string" && Array.isArray(item.evidence)) lookUp(item.id, item.evidence.slice(0, 8));
    }
  }
  if (retrieval.knownReferences.length) {
    for (const unit of retrieval.knownReferences) {
      if (!items.has(unit.id)) items.set(unit.id, { ...itemForUnit(unit, []), evidence: [], scope: "referencia" });
    }
    return { items: [...items.values()].map((item) => ({ ...item, scope: "referencia" as const })) };
  }
  // An independently anchored clause can be missed when the model focuses on a concurrent matter.
  for (const { ranked } of retrieval.passageOptions) {
    if (items.size >= guidanceLimit) break;
    const supported = ranked.find(({ unit, score, anchor }) => unit.categoryId && anchor >= 8 && score >= 15);
    const topic = supported?.unit.categoryId;
    if (!topic || activeTopic.has(topic) || byTopic.has(topic) || items.has(topicId(topic))) continue;
    if (retrieval.candidates.has(supported.unit.id)) lookUp(supported.unit.id, []);
    else lookUp(topicId(topic), []);
  }
  if (!items.size && !activeUnits.size && retrieval.ranked[0]?.score >= 10) {
    const [best] = retrieval.ranked;
    lookUp(best.unit.id, []);
  }

  const ambiguity = ambiguousTerms.find(({ terms }) => terms.some((term) => normalize(term) === text));
  let question = allowedQuestions ? ambiguity?.question : undefined;
  const ask = typeof plan.ask === "string" ? plan.ask : "";
  if (!question && allowedQuestions) question = groundQuestion(ask, items, retrieval.candidates, message);
  const askId = topicKey(ask);
  if (!question && allowedQuestions && askId && words(text).length <= 3 && categoryById.has(askId) && !activeTopic.has(askId)) {
    const askCategory = categoryById.get(askId)!;
    if (items.has(topicId(askId)) || byTopic.has(askId)) {
      const written = documentaryQuestions[askId]?.find(([pattern]) => !(pattern instanceof RegExp) || !pattern.test(text))?.[1];
      question = typeof written === "string" ? written
        : `¿Qué ocurrió en concreto? Describe lo que se observó o comprobó sobre ${askCategory.nombre.toLowerCase()}.`;
    }
  }
  if (question === lastQuestion) question = undefined;
  return items.size || question ? { items: [...items.values()], ...(question ? { question } : {}) } : undefined;
}
