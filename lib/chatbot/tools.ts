import { alcoholemia, calculateAlcoholemia, formatMg, type AlcoholemiaMode } from "../../data/alcoholemia";
import { resolveSourceReferences } from "../../data/sources";
import { engineRegistry, type Field } from "../operational/engines";
import { OPERATIONAL_PROTOCOL, type Entity, type FactState } from "../operational/contracts";

const alcoholTool = "calcular_alcoholemia";
const calculatorId = "herramienta:alcoholemia";
const alcoholModePatterns: Record<AlcoholemiaMode, RegExp> = {
  servicio_periodica: /(?:\bverificacion periodica\b|(?<!puesta )\ben servicio\b(?! tras))/g,
  puesta_servicio_o_post_reparacion: /\b(?:puesta en servicio|tras (?:su )?(?:reparacion|modificacion)|despues de (?:una )?(?:reparacion|modificacion))\b/g,
};

export type ToolFact = { field: string; value: string; evidence: string };
export type ToolResult = {
  name: string;
  status: "resuelto" | "pendiente" | "derivado";
  sourceIds: string[];
  knowledgeIds: string[];
  result?: object;
  question?: string;
  reason?: string;
  summary?: string;
};

const norm = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, " ").trim();
const messagesLast = (messages: readonly string[]) => messages.at(-1) ?? "";
const alcoholScope = /\b(?:alcoholemia|etilometro|alcoholimetro|emp|aire espirado|mg l)\b/;
const competingEntities = /\b(?:en cambio|por su parte|el otro|la otra|otra (?:moto|obra)|(?:y|ademas) (?:un|una) (?:vehiculo|turismo|coche|moto|obra|aviso|etilometro)|(?:un|una) (?:segundo|segunda|tercer|tercera|otro|otra) (?:vehiculo|turismo|coche|moto|obra|aviso|etilometro)|dos (?:vehiculos|coches|obras)|rectifico|corrijo)\b/;
const uncertain = /\b(?:si es cierto|en caso de que|no consta que|no (?:sabemos|se sabe|se|recuerdo|hemos comprobado|pudo comprobar) si|podria ser|puede que|tal vez|quizas|supuestamente|segun (?:el |un )?vecino|(?:dice|cree|manifiesta|sostiene|me han dicho) que|si estuviera|parecid[oa] a)\b/;
const negativePrefix = /\b(?:no|nunca|tampoco)(?: (?!y\b|pero\b|aunque\b|ni\b)[a-z]+){0,5}$/;
const separators = /[;.!?\n]/;
const canonicalSourceIds = (references: string[]) => [...new Set(resolveSourceReferences(references).map(({ id }) => id))];

function availableRoutes(message: string) {
  return engineRegistry(OPERATIONAL_PROTOCOL, norm(message), []).available;
}

export function chatbotToolOptions(messages: readonly string[]) {
  const message = messagesLast(messages);
  return [
    ...(alcoholScope.test(norm(message)) ? [{
      name: alcoholTool,
      description: "Aplica el cálculo EMP validado al ticket. Requiere una única lectura en mg/L y el modo del etilómetro expresamente indicado. No decide infracción, influencia, multa ni delito.",
      arguments: {
        lectura: { requirement: "Lectura decimal seguida de mg/L. Cita ambas de forma literal." },
        modo: { values: Object.fromEntries(Object.entries(alcoholemia.emp.modos).map(([id, mode]) => [id, mode.etiqueta])) },
      },
    }] : []),
    ...availableRoutes(message).map(({ id, intent, fields }) => ({
      name: id, description: `${intent}. Incluye solo hechos explícitos de la última intervención y del mismo supuesto.`,
      arguments: Object.fromEntries(Object.entries(fields).map(([id, field]) => [id, {
        requirement: field.meaning, values: field.values, multiple: Boolean(field.multiple),
      }])),
    })),
  ];
}

// Patterns recognize literal declarations in the input. All applicability and outcome logic stays in the existing motors.
const assertions: Record<string, Record<string, RegExp>> = {
  itv: {
    caducada: /\b(?:itv|inspeccion (?:tecnica|periodica)) (?:estaba |esta |figura |consta )?(?:caducada|vencida|fuera de plazo)\b/,
    vigente: /\b(?:itv|inspeccion (?:tecnica|periodica)) (?:esta |figura |consta )?(?:vigente|en vigor)\b/,
  },
  uso: {
    circulaba: /\b(?:circulaba|circulando|circulacion efectiva|circula|en marcha)\b/,
    estacionado: /\b(?:estacionad[ao]|aparcad[ao])\b/,
  },
  via_publica: {
    si: /\ben (?:la )?via publica\b/,
    no: /\b(?:en (?:un |el )?(?:recinto|garaje|aparcamiento) privado|no estaba en (?:la )?via publica)\b/,
  },
  alta: {
    si: /\b(?:de |en )alta y (?:ya )?(?:(?:ha(?:bia)?|se ha(?:bia)?) (?:sido )?)?puest[oa] en circulacion\b/,
    no: /\b(?:dado de baja|de baja administrativa|nunca se ha puesto en circulacion|no consta de alta)\b/,
  },
  obligacion_soa: {
    si: /\b(?:sujet[ao] a (?:la obligacion de )?(?:tener )?(?:el |al )?seguro obligatorio|sujet[ao] al seguro obligatorio|obligacion de aseguramiento confirmada)\b/,
    no: /\b(?:no (?:esta |estaba )?sujet[ao] al seguro obligatorio|no (?:tiene |existe )?obligacion de aseguramiento)\b/,
  },
  seguro: {
    vigente: /\b(?:seguro|poliza) (?:esta |estaba )?(?:vigente|en vigor)\b/,
    sin_vigencia: /\b(?:sin seguro|carec(?:e|ia) de seguro|no (?:tenia|tiene|consta) seguro|(?:seguro|poliza) (?:esta |estaba )?caducad[oa])\b/,
  },
  consulta_soa: {
    si: /\b(?:consulta oficial (?:confirma|confirmo|acredita|acredito|realizada)|consult(?:ado|e|amos) oficialmente|fiva (?:confirma|confirmo)|(?:ya )?se (?:hizo|realizo) la consulta oficial)\b/,
    no: /\bno (?:se )?(?:hizo|ha hecho|realizo|ha realizado) la consulta oficial\b/,
  },
  comprobacion_directa: {
    si: /\b(?:comprobamos directamente|observamos directamente|la patrulla (?:comprobo|observo) directamente|hemos (?:comprobado|observado) directamente)\b/,
    no: /\b(?:no (?:se )?(?:pudo |puede )?comprob(?:ar|amos|o) (?:la obra |los trabajos )?directamente|sin comprobar directamente|no (?:pudo |puede )?observarse directamente)\b/,
  },
  riesgo_inmediato: {
    si: /\b(?:hay|existe|observamos|constatamos|se confirma|se ha observado) (?:un )?(?:riesgo|peligro) (?:inmediato|inminente)\b/,
    no: /\b(?:no (?:hay|existe|se observa) (?:un )?(?:riesgo|peligro) (?:inmediato|inminente)|sin riesgo inmediato)\b/,
    indeterminado: /\b(?:no puede determinarse con seguridad|no se pudo determinar el riesgo inmediato)\b/,
  },
  trabajos_actuales: {
    si: /\b(?:obras? en (?:ejecucion|curso|marcha)|trabajos en curso|se estan realizando trabajos)\b/,
    no: /\b(?:no (?:hay|se observan|se estan realizando) trabajos|trabajos (?:parados|detenidos))\b/,
  },
  consta_orden: {
    si: /\b(?:consta (?:una )?orden de (?:paralizacion|suspension|restauracion)|consta (?:un )?precinto)\b/,
    no: /\b(?:no consta (?:ninguna |una )?orden previa|no consta (?:una )?orden de (?:paralizacion|suspension|restauracion))\b/,
    no_comprobable: /\b(?:no (?:se )?puede comprobar (?:la )?orden|no ha podido comprobarse la orden)\b/,
  },
  existe_precinto: {
    si: /\b(?:hay (?:un )?precinto|se (?:observa|comprueba) (?:un )?precinto|precinto (?:intacto|roto|manipulado))\b/,
    no: /\b(?:no hay (?:ningun |un )?precinto|no se observa precinto)\b/,
  },
};

function assertionClause(message: string, evidence: string): string | undefined {
  const index = message.indexOf(evidence);
  if (index < 0 || message.indexOf(evidence, index + evidence.length) >= 0) return;
  const prefix = message.slice(0, index).split(separators).at(-1) ?? "";
  const suffix = message.slice(index + evidence.length).split(separators)[0] ?? "";
  const clause = `${prefix}${evidence}${suffix}`.trim();
  const comparable = norm(clause);
  if (clause.startsWith("¿") || /^si\b/.test(comparable) || uncertain.test(comparable)) return;
  return comparable;
}

function supportsValue(fact: ToolFact, definition: Field, clause: string): boolean {
  const evidence = norm(fact.evidence);
  const rule = assertions[fact.field]?.[fact.value];
  const explicitAssignment = norm(fact.field);
  // The canonical field/value may be supplied explicitly, for example when quoting the checked box from the traditional view.
  const assignment = clause === evidence && evidence === `${explicitAssignment} ${norm(fact.value)}`;
  const option = norm(definition.values[fact.value]);
  const labels = [option, ...Object.entries(definition.aliases ?? {}).filter(([, value]) => value === fact.value).map(([alias]) => norm(alias))];
  const recognised = rule?.exec(evidence)?.[0] ?? labels.find((label) =>
    !/^(?:si|no|no procede|otro|ninguno)$/.test(label) && label.length >= 4 && evidence === label);
  if (!assignment && !recognised) return false;
  const literal = assignment ? evidence : recognised!;
  const prefix = clause.slice(0, clause.indexOf(literal)).trimEnd();
  return !negativePrefix.test(prefix);
}

function addExplicitConflicts(values: Set<string>, field: string, definition: Field, message: string) {
  if (definition.multiple) return;
  for (const alternative of Object.keys(assertions[field] ?? {})) {
    if (values.has(alternative)) continue;
    for (const part of message.split(separators)) {
      const evidence = part.trim();
      if (!evidence) continue;
      const clause = assertionClause(message, evidence);
      if (clause && supportsValue({ field, value: alternative, evidence }, definition, clause)) values.add(alternative);
    }
  }
}

function readFacts(raw: unknown, optionalEvidence = false) {
  if (!Array.isArray(raw) || raw.length > 24) return;
  const facts: ToolFact[] = [];
  for (const fact of raw) {
    if (!fact || typeof fact.field !== "string") return;
    const value = optionalEvidence ? fact.value ?? "" : fact.value;
    const evidence = optionalEvidence ? fact.evidence ?? "" : fact.evidence;
    if (!/^[\w-]{1,60}$/.test(fact.field) || typeof value !== "string" || value.length > 80 ||
        typeof evidence !== "string" || evidence.length > 180 || (!optionalEvidence && (!evidence.trim() || !value.trim()))) return;
    if (value.trim()) facts.push({ field: fact.field, value, evidence });
  }
  return facts;
}

function pendingCalculator(question: string): ToolResult {
  return { name: alcoholTool, status: "pendiente", knowledgeIds: [calculatorId], sourceIds: [], question };
}

function readingValue(text: string): number | undefined {
  const raw = text.trim().replace(/\s*mg\s*\/\s*l$/i, "").replace(",", ".").replace("−", "-");
  if (!/^[+-]?(?:\d{1,4}(?:\.\d{1,6})?|\.\d{1,6})$/.test(raw)) return;
  return Number(raw);
}

function runAlcoholemia(facts: ToolFact[], message: string): ToolResult {
  const readings = [];
  const modes = new Set<AlcoholemiaMode>();
  let readingAmbiguous = competingEntities.test(norm(message));
  let modeAmbiguous = readingAmbiguous;
  for (const part of message.split(/[;!?\n]|(?<!\d)\.|\.(?!\d)/)) {
    const text = norm(part);
    const hypothetical = part.trimStart().startsWith("¿") || /^si\b/.test(text) || uncertain.test(text) ||
      /\b(?:supongamos|imaginemos|hipotetic\w*|si (?:fuese|fuera)|(?:averiguar|quiero saber|pregunto) si)\b/.test(text);
    for (const match of part.matchAll(/(?<![\w,.])([+\-−]?\s*(?:\d{1,4}(?:[.,]\d{1,6})?|[.,]\d{1,6}))\s*mg\s*\/\s*l\b/gi)) {
      const value = readingValue(match[1]);
      if (value === undefined || /^[-−]/.test(match[1]) || hypothetical ||
          negativePrefix.test(norm(part.slice(0, match.index)))) readingAmbiguous = true;
      else readings.push(match[1].trim());
    }
    for (const [mode, pattern] of Object.entries(alcoholModePatterns) as [AlcoholemiaMode, RegExp][]) {
      for (const match of text.matchAll(pattern)) {
        if (hypothetical || negativePrefix.test(text.slice(0, match.index).trimEnd())) modeAmbiguous = true;
        else modes.add(mode);
      }
    }
  }
  const reading = readings.length === 1 ? readings[0] : undefined;
  const proposedReadings = facts.filter(({ field }) => field === "lectura").map(({ value }) => readingValue(value));
  if (reading === undefined || readingAmbiguous ||
      proposedReadings.some((value) => value !== undefined && value !== readingValue(reading))) {
    return pendingCalculator("¿Qué lectura del ticket en mg/L quieres comprobar?");
  }
  const [mode] = modes;
  if (modes.size !== 1 || modeAmbiguous || facts.some(({ field, value }) => field === "modo" && value !== mode)) {
    return pendingCalculator("¿El etilómetro está en servicio con verificación periódica o se trata de la puesta en servicio o verificación tras reparación o modificación?");
  }
  const calculation = calculateAlcoholemia(reading, mode);
  const { tasa_ticket, emp_exacto, corregido_interno_exacto, emp_operacion, etiqueta_modo, modo } = calculation;
  return {
    name: alcoholTool, status: "resuelto", knowledgeIds: [calculatorId],
    sourceIds: canonicalSourceIds(alcoholemia.fuentes_v3),
    result: { tasa_ticket, emp_exacto, corregido_interno_exacto, emp_operacion, etiqueta_modo, modo },
    summary: `${etiqueta_modo}. Lectura del ticket: ${formatMg(tasa_ticket)} mg/L. Error máximo permitido aplicado: ${formatMg(emp_exacto)} mg/L. Lectura corregida exacta: ${formatMg(corregido_interno_exacto)} mg/L.`,
  };
}

export function runChatbotTool(raw: unknown, messages: readonly string[]): ToolResult | undefined {
  if (!raw || typeof raw !== "object") return;
  const { name, facts: input } = raw as { name?: unknown; facts?: unknown };
  if (typeof name !== "string") return;
  const calculator = name === alcoholTool;
  const facts = readFacts(calculator ? input ?? [] : input, calculator);
  if (!facts) return;
  const message = messagesLast(messages);
  if (name === alcoholTool && alcoholScope.test(norm(message))) return runAlcoholemia(facts, message);
  const route = availableRoutes(message).find(({ id }) => id === name);
  if (!route) return;
  if (competingEntities.test(norm(message))) return {
    name, status: "pendiente", knowledgeIds: route.knowledgeIds, sourceIds: [],
    question: "¿Puedes reunir los datos confirmados de un solo supuesto en un mismo mensaje?",
  };

  const verified = new Map<string, Set<string>>();
  for (const fact of facts) {
    if (!Object.hasOwn(route.fields, fact.field)) continue;
    const definition = route.fields[fact.field];
    if (!Object.hasOwn(definition.values, fact.value)) continue;
    const clause = assertionClause(message, fact.evidence);
    if (!clause || !supportsValue(fact, definition, clause)) continue;
    const values = verified.get(fact.field) ?? new Set<string>();
    values.add(fact.value);
    verified.set(fact.field, values);
  }
  const entity: Entity = { id: "chatbot", kind: route.kind, routes: [route.id], facts: {} };
  for (const [fieldId, options] of verified) {
    const definition = route.fields[fieldId];
    addExplicitConflicts(options, fieldId, definition, message);
    const values = [...options];
    const contradiction = values.length > 1 && (!definition.multiple || values.some((value) => definition.exclusiveOptions?.includes(value)));
    const state: FactState = contradiction ? { status: "contradictorio", values, turn: 1 }
      : { status: "conocido", value: definition.multiple ? values : values[0], turn: 1 };
    entity.facts[fieldId] = state;
  }
  const finding = route.resolve(entity);
  if (finding.state === "pendiente") return {
    name, status: "pendiente", knowledgeIds: route.knowledgeIds, sourceIds: [],
    question: route.fields[finding.field].question, reason: finding.reason,
  };
  if (finding.state === "derivado") return {
    name, status: "derivado", knowledgeIds: route.knowledgeIds, sourceIds: [], reason: finding.reason,
  };
  const result = finding.result;
  const summary = result.kind === "trafico" ? [result.title, result.conclusion,
    ...result.legal.map(({ norm, article }) => article ? `${norm}, art. ${article}` : norm),
    result.arci && `Codificado: ${result.arci}.`, result.amount != null && `Importe: ${result.amount} €.`].filter(Boolean).join("\n")
    : [result.resolution.titulo, ...result.resolution.secciones.flatMap(({ items }) => items), result.resolution.aviso].filter(Boolean).join("\n");
  return { name, status: "resuelto", knowledgeIds: result.kind === "trafico" ? [result.caseId] : route.knowledgeIds,
    sourceIds: canonicalSourceIds(result.sourceIds), result, summary };
}
