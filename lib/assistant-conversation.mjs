import { ambiguousTerms, factQuestions, topicAliases } from "../data/assistant-topics.mjs";

const filler = new Set("a al algo ante aqui caso como con consulta cual cuando de del donde el ella en era es esa ese esta este esto fue ha hay he hola la las le lo los me mi nos o para pasado por porque puedo que quiero se si sin sobre son su te tengo un una uno y yo ficticio ficticia saber dime hace hacer hablo asunto tema pregunta".split(" "));
const generic = new Set("actividad actual adicional agente acta ambito aplicable caso categoria clasificacion comprobacion comprobar condiciones control datos dia documentacion estado hecho horario lugar medida municipio norma normativa objeto obligacion obligatorio observacion orden persona posible publico referente registro requisito resultado supuesto tipo vigente zona".split(" "));
const framing = /^(?:(?:hola|una duda|consulta|pregunta|hablame|dime|que pasa|quiero saber|me puedes ayudar|es por|se trata)(?: (?:de|del|sobre|por|con|el|la|los|las|un|una))* )+/;
const stale = /^(?:no se|ni idea|no lo se|no consta|no lo he comprobado|desconocido|gracia|gracias|vale|ok)$/;
const fresh = /^(?:otra consulta|cambio de tema|cambiando de tema|ahora quiero saber)\b/;
const alternative = /\b(?:no se si|o)\b/;

function normalize(text) {
  return text.replace(/\b(?:[a-z]\.){2,}[a-z]?\.?/gi, (initials) => initials.replaceAll(".", ""))
    .replace(/\b(?:[A-Z] ){2,}[A-Z]\b/g, (initials) => initials.replaceAll(" ", ""))
    .normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim().split(" ").map((word) => {
      if (word.length >= 5 && /[aeiou]s$/.test(word) && !filler.has(word)) return word.slice(0, -1);
      if (word.length >= 7 && /[nrl]es$/.test(word)) return word.slice(0, -2);
      return word;
    }).join(" ");
}

const meaningful = (text) => text.split(" ").filter((word) => (word.length >= 2 || /^\d$/.test(word)) && !filler.has(word));
const related = (topics, left, right) => left === right || topics.get(left)?.parent === right || topics.get(right)?.parent === left;

/** @typedef {{ id: string, name: string, parent?: string }} Topic */
/** @typedef {{ ids: string[], asked: string[], observations: string[] }} TopicContext */
/** @typedef {{ kind: "none" } | { kind: "needs_facts" | "ambiguous", subjects: Topic[], question?: string }} TopicReply */
/** @typedef {{ ids: string[], explicit: boolean, question?: string }} TopicMatch */

/**
 * Indexa los destinos activos. Cada ficha aporta términos a su categoría.
 * @param {{ modules: ReadonlyArray<{id: string, nombre: string, activo: boolean}>,
 *   categories: ReadonlyArray<{id: string, nombre: string, activo: boolean, modulo: string}>,
 *   cases: ReadonlyArray<{categoria: string, titulo: string, estado: string, palabras_clave: string[]}>,
 *   tools?: ReadonlyArray<{categoria: string, titulo: string, sinonimos: string[]}> }} source
 */
export function createTopicIndex({ modules, categories, cases, tools = [] }) {
  /** @type {Map<string, Topic>} */
  const topics = new Map();
  const terms = new Map();
  const caseTitles = new Set();
  const add = (id, value, weight, parts = false) => {
    const term = normalize(value);
    if (!term) return;
    const words = meaningful(term);
    if (!words.some((word) => !generic.has(word))) return;
    if (!terms.has(term)) terms.set(term, new Map());
    const destinations = terms.get(term);
    destinations.set(id, Math.max(weight, destinations.get(id) ?? 0));
    if (parts && words.length > 1) {
      for (const word of words) add(id, word, 3);
    }
  };
  for (const { id, nombre, activo } of modules) {
    if (activo) topics.set(id, { id, name: nombre, parent: undefined });
  }
  for (const { id, nombre, modulo, activo } of categories) {
    if (activo && topics.has(modulo)) topics.set(id, { id, name: nombre, parent: modulo });
  }
  for (const { id, name, parent } of topics.values()) {
    add(id, name, 12, Boolean(parent));
    for (const alias of topicAliases[id] ?? []) add(id, alias, 12);
  }
  for (const { categoria, titulo, estado, palabras_clave } of cases) {
    if (estado !== "validado" || !topics.has(categoria)) continue;
    caseTitles.add(normalize(titulo));
    add(categoria, titulo, 9, true);
    for (const word of palabras_clave) add(categoria, word, 6);
  }
  for (const { categoria, titulo, sinonimos } of tools) {
    if (!topics.has(categoria)) continue;
    add(categoria, titulo, 9, true);
    for (const synonym of sinonimos) add(categoria, synonym, 8);
  }
  return { topics, terms, caseTitles };
}

/** @returns {TopicMatch} */
function detect(index, query) {
  const exact = ambiguousTerms.find(({ terms }) => terms.some((term) => normalize(term) === query));
  if (exact) {
    const ids = exact.ids.filter((id) => index.topics.has(id));
    if (ids.length > 1) return { ids, explicit: true, question: exact.question };
  }
  const scores = new Map();
  const text = ` ${query} `;
  for (const [term, destinations] of index.terms) {
    if (!text.includes(` ${term} `)) continue;
    for (const [id, weight] of destinations) {
      const score = scores.get(id) ?? { best: 0, hits: 0, named: false };
      score.best = Math.max(score.best, weight + (term === query ? 6 : 0));
      score.hits++;
      score.named ||= weight >= 12 || (weight === 9 && term === query);
      scores.set(id, score);
    }
  }
  const ranked = [...scores].map(([id, { best, hits, named }]) => ({ id, best, named, score: best + Math.min(hits - 1, 3) * 2 }))
    .sort((a, b) => b.score - a.score || b.best - a.best || a.id.localeCompare(b.id));
  if (!index.terms.has(query)) {
    const segments = query.split(/ (?:o|y) /);
    if (segments.length > 1 && segments.every((part) => meaningful(part).length <= 3)) {
      const options = segments.map((part) => detect(index, part));
      if (options.every(({ explicit }) => explicit)) {
        const primary = options.map(({ ids }) => ids[0]);
        const secondary = options.flatMap(({ ids }) => ids.slice(1));
        return { ids: [...new Set([...primary, ...secondary])].slice(0, 4), explicit: true };
      }
    }
  }
  const candidates = ranked.filter(({ score, best }) => best >= 6 && score >= ranked[0].score - 3);
  const ids = candidates.filter(({ id }) => !candidates.some(({ id: other }) => index.topics.get(other).parent === id))
    .slice(0, 4).map(({ id }) => id);
  return { ids, explicit: ids.some((id) => scores.get(id).named) };
}

const generalQuestions = [
  "¿Qué hecho observaste y dónde ocurrió?",
  "¿Qué dato se ha comprobado y cuál queda por confirmar?",
  "¿Qué aspecto concreto quieres contrastar con las fichas de la Base?",
];

/** @returns {TopicReply} */
function clarification(index, ids, facts, asked, ambiguity) {
  if (!ids.length) return { kind: /** @type {const} */ ("none") };
  const subjects = ids.map((id) => index.topics.get(id));
  if (ambiguity) {
    const question = ambiguity === true
      ? `¿Cuál es el motivo de la consulta? Podría referirse a ${subjects.map(({ name }) => name).join(" / ")}.`
      : ambiguity;
    return { kind: "ambiguous", subjects,
      question: [question, ...generalQuestions.slice().reverse()].find((candidate) => !asked.includes(candidate)) };
  }
  const questions = (factQuestions[ids[0]] ?? []).filter(([pattern]) => !pattern || !pattern.test(facts)).map(([, question]) => question);
  const question = [...questions, ...generalQuestions].find((candidate) => !asked.includes(candidate));
  return { kind: /** @type {const} */ ("needs_facts"), subjects, question };
}

/**
 * Planifica el turno y prepara una pregunta si las fichas no resuelven el supuesto.
 * @param {ReturnType<typeof createTopicIndex>} index
 * @param {string} message
 * @param {TopicContext | null} previous
 */
export function planConsultation(index, message, previous = null) {
  const query = normalize(message).replace(framing, "").replace(/^seguro que /, "");
  const terms = meaningful(query);
  const detected = detect(index, query);
  const unrelated = previous?.ids.length && detected.ids.length > 0 && !detected.ids.some((id) =>
    previous.ids.some((other) => related(index.topics, id, other)));
  const continued = Boolean(previous && (previous.ids.length || previous.asked.length) && !fresh.test(query) && !(unrelated && detected.explicit) &&
    !(detected.ids.length === 0 && /^(?:como|que|quien|cuando|donde)\b/.test(query) && terms.length > 1));
  const prior = continued ? previous : null;
  const compatible = detected.ids.filter((id) => prior?.ids.some((other) => related(index.topics, id, other)));
  const hinted = prior && prior.ids.length > 1 ? prior.ids.filter((id) =>
    factQuestions[id]?.some(([pattern]) => pattern && pattern.test(query))) : [];
  const ids = !prior?.ids.length || detected.explicit ? detected.ids
    : compatible.length ? compatible : hinted.length === 1 ? hinted : prior.ids;
  const asked = prior?.asked ?? [];
  const observations = [...(prior?.observations ?? []), query];
  const facts = observations.join(" ");
  const checks = factQuestions[ids[0]] ?? [];
  const structured = checks.length > 1 && checks.every(([pattern]) => pattern);
  const specific = structured && checks.every(([pattern]) => pattern.test(facts));
  const selectedTopic = prior && ids.length === 1 && terms.length <= 2 &&
    (prior.ids.length > 1 || (detected.explicit && !/\b(?:sin|no|falta)\b/.test(query)));
  const detail = !stale.test(query) && (specific || terms.length >= 5 || index.caseTitles.has(query) ||
    Boolean(prior && query && !structured && !selectedTopic && !detected.question && query !== prior.observations.at(-1)));
  const ambiguous = detected.question ?? (ids.length > 1 && (!detail || alternative.test(query) || /\s\/\s/.test(message)));
  const fallback = clarification(index, ids, facts, asked, ambiguous);
  return { useModel: !ambiguous && detail && (!detected.explicit || terms.length > 1 || Boolean(prior)),
    fallback, continued, context: { ids, asked, observations } };
}

/**
 * @template {{ kind: string, question?: string }} T
 * @param {ReturnType<typeof planConsultation>} plan
 * @param {T} reply
 * @returns {T | TopicReply}
 */
export function conversationReply(plan, reply) {
  if (reply.kind === "none" || (reply.question && plan.context.asked.includes(reply.question))) return plan.fallback;
  return reply;
}

// La navegación por materias usa datos públicos. La sesión debe seguir vigente
// y tener el mismo permiso piloto que verifica la función de consulta.
export function hasPilotAccess(user) {
  return Boolean(user?.id && user.is_anonymous === false && user.role === "authenticated" &&
    user.app_metadata?.base_operativa_ia === true);
}
