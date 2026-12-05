import { retrievalKeywordGroups, topicAliases } from "../../data/assistant-topics.mjs";
import { blockIds, compileKnowledge, type BlockId, type KnowledgeUnit } from "./knowledge/catalogue";
import type { Source } from "../../data/types";

export { blockIds, compileKnowledge };
export type { BlockId, KnowledgeBlock, KnowledgePackage, KnowledgeUnit } from "./knowledge/catalogue";

export type KnowledgeMode = "blocks" | "selective";
export type KnowledgeOptions = {
  /** Mensajes anteriores del usuario, del más antiguo al más reciente. */
  previousMessages?: readonly string[];
  previousBlocks?: readonly BlockId[];
  requiredUnitIds?: readonly string[];
  maxChars?: number;
};
export type KnowledgeBudget = {
  block: BlockId;
  availableUnits: number;
  selectedUnits: number;
  omittedUnits: number;
  contentCharacters: number;
};
export type PreparedKnowledge = {
  blocks: BlockId[];
  units: KnowledgeUnit[];
  sources: Source[];
  prompt: string;
  characters: number;
  omittedBlocks: BlockId[];
  budget: KnowledgeBudget[];
};

const defaults = { blocks: 55_000, selective: 16_000 };
const maxBudget = defaults.blocks;
const knowledge = compileKnowledge();
const unitsById = new Map([
  ...blockIds.flatMap((id) => knowledge.blocks[id].units), ...knowledge.shared,
].map((record) => [record.id, record]));
const aliases: Record<string, readonly string[]> = topicAliases;
const synonyms: Record<string, readonly (readonly string[])[]> = retrievalKeywordGroups;
const categoryById = new Map(blockIds.flatMap((id) => knowledge.blocks[id].categories).map((category) => [category.id, category]));
const stopwords = new Set("al algo algun alguna ante aqui asi bajo bien cada caso como con cual cuando da dado de del desde dice donde dos durante el ella ellos en entre era es esa ese esta estaba este esto fue ha haber hay la las le les lo los mas me mi mucho muy no nos o otra otro para pero por porque puede que quien se sea ser si sin sobre son su sus te tener toda todo tras tu un una uno uno unos usted va vez y ya yo".split(" "));

const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, " ").trim();
const stem = (word: string) => word.length > 4 ? word
  .replace(/([^aeiou])es$/, "$1").replace(/([aeiou])s$/, "$1").replace(/[ao]$/, "")
  .replace(/(?:ad|id|acion|icion|amiento|imiento)$/, "") : word;
function words(value: string) {
  return normalize(value).split(" ").filter((word) => word.length > 1 && !stopwords.has(word) && !/^\d+$/.test(word)).map(stem);
}
const unique = <T>(values: readonly T[]): T[] => [...new Set(values)];
const hasPhrase = (query: string, phrase: string) => Boolean(phrase) && (" " + query + " ").includes(" " + phrase + " ");
const categoryHints = new Map([...categoryById].map(([id, category]) => [id, [category.nombre, ...(aliases[id] ?? [])].map(normalize)]));
const expansions = Object.entries(synonyms).map(([id, groups]) => [id, groups.map((group) => group.map(normalize))] as const);

const silentMetadata = new Set(["id", "fuentes", "enlaces", "enlaces_operativos", "icono", "orden", "version", "fecha_revision"]);
function searchText(value: unknown): string[] {
  if (typeof value === "string") return /^https?:\/\//i.test(value) ? [] : [value];
  if (Array.isArray(value)) return value.flatMap(searchText);
  return value && typeof value === "object" ? Object.entries(value).flatMap(([key, child]) =>
    silentMetadata.has(key) ? [] : searchText(child)) : [];
}

const index = [...unitsById.values()].filter((unit) => unit.availability === "context").map((unit) => {
  const hints = [unit.title, ...unit.terms];
  const category = unit.category && categoryById.get(unit.category);
  const domainHints = [
    ...(unit.block ? aliases[unit.block] ?? [] : []),
    ...(category ? [category.nombre, ...(aliases[category.id] ?? [])] : []),
  ];
  return {
    unit, id: normalize(unit.id), primary: new Set(hints.flatMap(words)), broad: new Set(domainHints.flatMap(words)),
    phrases: unique(hints.map(normalize)).filter((phrase) => phrase.includes(" ") && phrase.length <= 60),
    body: new Set(searchText(unit.content).flatMap(words)),
  };
});
const frequency = new Map<string, number>();
for (const row of index) {
  for (const word of new Set([...row.primary, ...row.body])) frequency.set(word, (frequency.get(word) ?? 0) + 1);
}
const idf = (word: string) => Math.log(1 + index.length / (1 + (frequency.get(word) ?? 0)));
const weight = (word: string, row: typeof index[number]) =>
  row.primary.has(word) ? 2.8 : row.broad.has(word) ? 1.1 : row.body.has(word) ? 0.56 : 0;

function relevance(message: string, previous: string[]) {
  const query = normalize(message);
  const search = unique(words(message));
  const historyWords = unique(previous.flatMap(words));
  const hints = new Map([...categoryHints].flatMap(([id, phrases]) => {
    const matches = phrases.filter((phrase) => hasPhrase(query, phrase));
    if (!matches.length) return [];
    return [[id, Math.max(...matches.map((phrase) => phrase === query ? 16 : phrase.includes(" ") ? 8 : 3))] as const];
  }));
  const extraWords = new Map(expansions.map(([id, groups]) => [id, unique(groups.filter((group) =>
    group.some((phrase) => hasPhrase(query, phrase))).flatMap((group) => group.flatMap(words))).filter((token) => !search.includes(token))]));
  return index.map((row) => {
    const direct = query === row.id ? 70 : 0;
    const phraseScore = row.phrases.reduce((score, phrase) => score + Number(hasPhrase(query, phrase)), 0);
    const category = row.unit.category ?? "";
    const expandedScore = (extraWords.get(category) ?? []).reduce((score, token) => score + weight(token, row) * idf(token) * 0.8, 0);
    const match = search.reduce((score, token) => score + weight(token, row) * idf(token), 0);
    const relevance = direct + (Math.min(7, phraseScore * 2.4) + match + (hints.get(category) ?? 0) + expandedScore) *
      (row.unit.role === "operational" ? 1 : 0.78);
    const memory = historyWords.reduce((score, token) => score + weight(token, row) * idf(token) * 0.25, 0);
    return { unit: row.unit, relevance, score: relevance + Math.min(memory, 18) };
  }).sort((a, b) => b.score - a.score || a.unit.id.localeCompare(b.unit.id));
}

function related(ids: readonly string[]) {
  return ids.flatMap((id) => {
    const record = unitsById.get(id);
    return record?.availability === "context" ? [record] : [];
  });
}

/** Devuelve una unidad publicada para citar o comprobar la salida del motor. */
export function findKnowledgeUnit(id: string): KnowledgeUnit | undefined {
  const unit = unitsById.get(id);
  return unit?.availability === "context" ? unit : undefined;
}

function strongestByClause(message: string, restrictTo?: readonly BlockId[]) {
  return message.split(/(?:[!?;.]\s+|\s+(?:y|ni|pero|además|también|mientras)\s+)/i)
    .map((part) => part.trim()).filter(Boolean).slice(0, 6).flatMap((part) => {
      const match = relevance(part, []).find(({ unit, relevance }) => unit.block && relevance >= 4 &&
        (!restrictTo || restrictTo.includes(unit.block)));
      return match ? [match.unit] : [];
    });
}

function packCandidates(message: string, mode: KnowledgeMode, options: KnowledgeOptions) {
  const previous = [...(options.previousMessages ?? [])].slice(-3);
  const ranked = relevance(message, previous);
  const clauseSeeds = strongestByClause(message);
  const primary = ranked.filter(({ relevance, unit }) => relevance >= 3 && unit.block);
  const strongest = primary[0]?.relevance ?? 0;
  const strongestInBlock = new Map<BlockId, number>();
  for (const row of primary) {
    const block = row.unit.block as BlockId;
    strongestInBlock.set(block, Math.max(strongestInBlock.get(block) ?? 0, row.relevance));
  }
  const shortContinuation = words(message).length <= 4 && options.previousBlocks?.length;
  const historical = shortContinuation || !strongest
    ? [...(options.previousBlocks ?? []), ...ranked.filter(({ unit, score }) => unit.block && score >= 4)
      .slice(0, 3).map(({ unit }) => unit.block as BlockId)] : [];
  const explicit = blockIds.filter((id) => {
    const name = normalize(knowledge.blocks[id].title);
    return (" " + normalize(message) + " ").includes(" " + name + " ");
  });
  const required = related(options.requiredUnitIds ?? []);
  const blocks = unique([
    ...explicit, ...required.flatMap(({ block }) => block ?? []), ...clauseSeeds.map((record) => record.block as BlockId),
    ...[...strongestInBlock].filter(([, score]) => score >= 5 && score >= strongest * 0.7).map(([block]) => block),
    ...historical,
  ]);
  if (!blocks.length && primary[0]?.unit.block) blocks.push(primary[0].unit.block);
  const perBlock = blocks.map((block) => ranked.filter(({ unit }) => unit.block === block).map(({ unit }) => unit));
  const firstInEachBlock = perBlock.flatMap((list) => list[0] ?? []);
  const priorMessage = previous.at(-1);
  const contextSeeds = priorMessage && shortContinuation &&
    (/^(?:y |entonces |ahora |pero )/.test(normalize(message)) || strongest < 5)
    ? strongestByClause(priorMessage, options.previousBlocks) : [];
  const seeds = unique([...required, ...contextSeeds, ...clauseSeeds, ...firstInEachBlock])
    .filter((record) => !record.block || blocks.includes(record.block));
  const explicitReference = /\b(?:articulo|art|precepto|regla)\b/.test(normalize(message));
  const sharedMatches = explicitReference ? ranked.filter(({ unit, relevance }) => unit.block === null && relevance >= 5).slice(0, 2)
    .map(({ unit }) => unit) : [];
  const primaryCandidates = unique([...seeds, ...seeds.flatMap(({ relatedIds }) => related(relatedIds)), ...sharedMatches]);
  if (mode === "selective") {
    const best = ranked.filter(({ unit, score }) => unit.block && blocks.includes(unit.block) && score >= 3)
      .slice(0, Math.max(4, blocks.length * 3)).map(({ unit }) => unit);
    return { blocks, candidates: unique([...primaryCandidates, ...best, ...best.flatMap(({ relatedIds }) => related(relatedIds))]) };
  }
  const broad = [];
  for (let position = 0; position < Math.max(0, ...perBlock.map((list) => list.length)); position++) {
    for (const list of perBlock) if (list[position]) broad.push(list[position]);
  }
  return { blocks, candidates: unique([...primaryCandidates, ...broad]) };
}

const promptUnit = ({ id, block, category, title, sourceIds, content }: KnowledgeUnit) => ({
  id, bloque: block, materia: category, titulo: title, fuentes: sourceIds, contenido: content,
});
const promptSource = ({ id, nombre, nombreCorto, ambito, preceptos, referencias, consultaPendiente, verificacionDocumental }: Source) => ({
  id, nombre, nombreCorto, ambito, preceptos, referencias, consultaPendiente, verificacionDocumental,
});

export function prepareKnowledge(message: string, mode: KnowledgeMode, options: KnowledgeOptions = {}): PreparedKnowledge {
  const { blocks, candidates } = packCandidates(message, mode, options);
  const requested = Number.isFinite(options.maxChars) ? Math.floor(options.maxChars as number) : defaults[mode];
  const cap = Math.min(maxBudget, Math.max(256, requested));
  const unitChunks: string[] = [];
  const sourceChunks: string[] = [];
  const selected: KnowledgeUnit[] = [];
  const sources = new Map<string, Source>();
  const promptHeader = "{\"bloques\":" + JSON.stringify(blocks) + ",\"unidades\":[";
  const middle = "],\"fuentes\":[";
  const end = "]}";
  let length = promptHeader.length + middle.length + end.length;
  const sizes = new Map<BlockId, number>();
  for (const unit of candidates) {
    const unitChunk = JSON.stringify(promptUnit(unit));
    const newSources = unit.sourceIds.flatMap((id) => !sources.has(id) && knowledge.sources[id] ? [knowledge.sources[id]] : []);
    const newSourceChunks = newSources.map((source) => JSON.stringify(promptSource(source)));
    const commas = Number(unitChunks.length > 0) + Math.max(0, newSourceChunks.length - Number(sourceChunks.length === 0));
    const added = unitChunk.length + newSourceChunks.reduce((sum, chunk) => sum + chunk.length, 0) + commas;
    if (length + added > cap) continue;
    length += added;
    selected.push(unit);
    unitChunks.push(unitChunk);
    sourceChunks.push(...newSourceChunks);
    for (const source of newSources) sources.set(source.id, source);
    if (unit.block) sizes.set(unit.block, (sizes.get(unit.block) ?? 0) + unitChunk.length);
  }

  const budget = blocks.map((block) => {
    const availableUnits = knowledge.blocks[block].units.filter(({ availability }) => availability === "context").length;
    const selectedUnits = selected.filter((unit) => unit.block === block).length;
    return { block, availableUnits, selectedUnits, omittedUnits: availableUnits - selectedUnits,
      contentCharacters: sizes.get(block) ?? 0 };
  });
  return { blocks, units: selected, sources: [...sources.values()], characters: length,
    prompt: promptHeader + unitChunks.join(",") + middle + sourceChunks.join(",") + end,
    omittedBlocks: budget.filter(({ selectedUnits }) => selectedUnits === 0).map(({ block }) => block),
    budget };
}
