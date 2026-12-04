import itvMoving from "../../contenido/seguridad_vial/itv/casos/TR-ITV-OP-001.json";
import itvParked from "../../contenido/seguridad_vial/itv/casos/TR-ITV-OP-002.json";
import soaMoving from "../../contenido/seguridad_vial/seguro/casos/TR-SOA-OP-001.json";
import soaParked from "../../contenido/seguridad_vial/seguro/casos/TR-SOA-OP-002.json";
import { insuranceBulletinText, withTrafficMeasurePlan } from "../../data/traffic";
import { isExclusiveUrbanismoOption, resolveUrbanismoRoute, urbanismoData, urbanismoProgress, type UrbanismoAnswers, type UrbanismoRoute } from "../../data/urbanismo";
import { visibleOperationalWarnings } from "../../data/warnings";
import { visibleTextList } from "../../data/visibility";
import type { ArciVariant, OperationalCase } from "../../data/types";
import { factValue, knownValue, type Entity, type EntityKind, type Finding, type OperationalProtocol, type RouteId, type TrafficResult } from "./contracts";

const bool = { si: "Sí", no: "No" };
const categories = {
  ciclomotor: "Ciclomotor", motocicleta: "Motocicleta", turismo: "Turismo", tercera: "Vehículo de tercera categoría",
};
export type Field = {
  question: string;
  values: Record<string, string>;
  meaning: string;
  short?: string;
  multiple?: boolean;
  exclusiveOptions?: string[];
  parent?: { field: string; value: string };
  aliases?: Record<string, string>;
};
type Adapter = {
  id: RouteId;
  kind: EntityKind;
  title: string;
  intent: string;
  fields: Record<string, Field>;
  signal?: string;
  minimumProtocol: OperationalProtocol;
  scope: RegExp[];
  knowledgeIds: string[];
  resolve: (entity: Entity) => Finding;
};
const vehicleFields: Record<string, Field> = {
    itv: { question: "¿Qué estado de la ITV consta en la documentación o en el registro?", short: "¿Figura caducada, en vigor o con otro estado?", meaning: "Estado de la inspección periódica. Caducada solo significa vencimiento del plazo, no resultado negativo o desfavorable.", values: { caducada: "Caducada", vigente: "En vigor", otra: "Otro estado" } },
    uso: { question: "¿Circulaba el vehículo, estaba estacionado o consta otro supuesto sin uso efectivo?", short: "¿El vehículo circulaba o estaba estacionado?", meaning: "Uso efectivo en el momento del hecho. Estacionado es más específico que solo no circulaba. No confundir era conducido con autorizado a circular.", values: { circulaba: "Circulaba", estacionado: "Estacionado", otro_sin_uso: "Otro supuesto sin uso efectivo" } },
    via_publica: { question: "¿Estaba estacionado en la vía pública?", meaning: "Lugar de estacionamiento. No deducirlo de la palabra estacionado.", values: bool },
    alta: { question: "¿Consta que el vehículo estaba de alta y ya se había puesto en circulación?", meaning: "Alta y puesta en circulación para la ficha ITV de estacionamiento. No confundir puesta en circulación histórica con uso efectivo actual.", values: bool },
    clase: { question: "¿Qué clase de vehículo consta en la documentación?", meaning: "Clase para seleccionar la fila ARCI. Coche o turismo significan turismo. Vehículo a secas no indica una clase.", values: { ...categories, otra: "Otra clase" }, aliases: { coche: "turismo", moto: "motocicleta" } },
    obligacion_soa: { question: "¿Está comprobado que el vehículo está sujeto al seguro obligatorio?", meaning: "Constancia de sujeción al seguro. No inferirla de que sea turismo o esté estacionado. Es un dato comprobado por el usuario.", values: bool },
    seguro: { question: "¿Qué consta sobre la vigencia del seguro del vehículo?", meaning: "Vigencia de la póliza en la fecha del hecho, tanto si el usuario lo manifiesta como si indica comprobación.", values: { vigente: "Seguro en vigor", sin_vigencia: "Sin seguro en vigor" } },
    consulta_soa: { question: "¿Se ha comprobado el estado del seguro mediante la consulta oficial?", short: "¿Lo confirma la consulta oficial del seguro?", meaning: "La consulta oficial se hizo. Decir sin seguro no acredita por sí solo consulta oficial.", values: bool },
};

const trafficCases = [itvMoving, itvParked, soaMoving, soaParked]
  .map((item) => withTrafficMeasurePlan(item as OperationalCase));

function caseById(id: string) {
  const item = trafficCases.find((candidate) => candidate.id === id && candidate.estado === "validado");
  if (!item) throw new Error("operational_knowledge_mismatch");
  return item;
}

function trafficResult(item: OperationalCase, variant?: ArciVariant): Finding {
  const legal = [
    { norm: item.norma_infringida ?? item.norma, article: item.articulo_infringido ?? item.articulo },
    ...(item.tipificacion_norma ? [{ norm: item.tipificacion_norma, article: item.tipificacion_articulo }] : []),
  ];
  const result: TrafficResult = {
    kind: "trafico",
    caseId: item.id,
    title: item.titulo,
    conclusion: item.resultado,
    legal,
    arci: variant?.codificado ?? item.codificado,
    classification: variant ? null : item.calificacion,
    amount: variant?.importe_fijo ?? item.importe_fijo,
    reduced: variant?.importe_reducido ?? item.importe_reducido,
    bulletin: variant ? insuranceBulletinText(item, variant) : item.textoDenuncia,
    responsible: item.responsable,
    authority: item.competencia_resuelve,
    actions: visibleTextList(item.actuacion_breve ?? item.actuacion),
    warnings: visibleOperationalWarnings(item),
    measures: item.medida_operativa,
    sourceIds: item.fuentes,
  };
  return { state: "resuelto", result };
}

const pending = (field: string): Finding => ({ state: "pendiente", field });
const refer = (reason: string): Finding => ({ state: "derivado", reason });

function resolveItv(entity: Entity): Finding {
  const itv = factValue(entity, "itv");
  if (!itv) return pending("itv");
  if (itv !== "caducada") return refer("El recorrido de ITV caducada no corresponde al estado indicado. Consulta el módulo de ITV.");
  const use = factValue(entity, "uso");
  if (!use) return pending("uso");
  if (use === "circulaba") return trafficResult(caseById(itvMoving.id));
  if (use !== "estacionado") return refer("El recorrido requiere circulación efectiva o estacionamiento en vía pública. Revisa la ficha de ITV aplicable.");
  const publicRoad = factValue(entity, "via_publica");
  if (!publicRoad) return pending("via_publica");
  if (publicRoad === "no") return refer("El estacionamiento descrito queda fuera de esta ficha de vía pública.");
  const active = factValue(entity, "alta");
  if (!active) return pending("alta");
  if (active === "no") return refer("Con los datos indicados no se cumplen las comprobaciones de esta ficha. Consulta el módulo de ITV.");
  return trafficResult(caseById(itvParked.id));
}

function resolveSoa(entity: Entity): Finding {
  const vehicleClass = factValue(entity, "clase");
  if (!vehicleClass) return pending("clase");
  if (vehicleClass === "otra") return refer("Consulta el régimen de seguro de esa clase de vehículo en el módulo correspondiente.");
  const obligation = factValue(entity, "obligacion_soa");
  if (!obligation) return pending("obligacion_soa");
  if (obligation === "no") return refer("El recorrido de carencia de seguro obligatorio solo cubre vehículos sujetos a esa obligación.");
  const insurance = factValue(entity, "seguro");
  if (!insurance) return pending("seguro");
  const checked = factValue(entity, "consulta_soa");
  if (!checked) return pending("consulta_soa");
  if (checked === "no") return { state: "pendiente", field: "consulta_soa",
    reason: "Queda pendiente comprobar oficialmente el seguro antes de aplicar esta ficha." };
  if (insurance === "vigente") return refer("El seguro figura en vigor. No corresponde una ficha de carencia de seguro.");
  const use = factValue(entity, "uso");
  if (!use) return pending("uso");
  const item = caseById(use === "circulaba" ? soaMoving.id : soaParked.id);
  const variant = item.datos_adicionales?.variantes_arci?.find((row) => row.tipo_vehiculo === categories[vehicleClass as keyof typeof categories]);
  if (!variant) throw new Error("operational_knowledge_mismatch");
  return trafficResult(item, variant);
}

function resolveUrbanismo(route: UrbanismoRoute, entity: Entity): Finding {
  const answers: UrbanismoAnswers = {};
  for (const { id, mostrar_si } of route.preguntas) {
    if (mostrar_si && answers[mostrar_si.campo] !== mostrar_si.igual) continue;
    const value = knownValue(entity, id);
    if (value) answers[id] = value;
  }
  const progress = urbanismoProgress(route.id, answers);
  if (!progress.canResolve) return pending(progress.missing[0].id);
  return { state: "resuelto", result: {
    kind: "urbanismo",
    routeId: route.id,
    resolution: resolveUrbanismoRoute(route.id, answers),
    sourceIds: urbanismoData.fuentes,
  } };
}

const selectFields = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, vehicleFields[id]]));
const urbanScope = /\b(?:urbanismo|obras?|reformas?|construccion|andamios?|zanjas?|cala|derrumbe|desprendimientos?|fachadas?|excavaciones?|muros?|precintos?|vallas de obra)\b/;
const urbanAdditionalScope: Partial<Record<UrbanismoRoute["id"], RegExp>> = {
  obras_ejecucion: /\b(?:obras? en (?:ejecucion|marcha|curso)|trabaj\w*|licencia (?:municipal|de obras?)|declaracion responsable|reforma interior|demoliendo|edificando|construyendo|haciendo una obra)\b/,
  queja: /\b(?:quejas?|avis\w*|vecin\w*|requir\w*|denunci\w*|llam\w*|comunic\w*|nos (?:dicen|informan)|dice|manifiesta\w*)\b/,
  via_publica: /\b(?:via publica|ocupaci\w*|aceras?|paso|trafico|zanjas?|andamios?|contenedores?|vallad\w*)\b/,
  riesgo: /\b(?:riesgos?|peligro|derrumbe|desprendimientos?|hundim\w*|inestable)\b/,
  orden_previa: /\b(?:precint\w*|paraliz\w*|suspension|orden previa|orden de restauracion)\b/,
};

export const adapters: Adapter[] = [
  {
    id: "itv_caducada", kind: "vehiculo", title: "ITV caducada",
    intent: "ITV periódica caducada o petición sobre su vencimiento",
    scope: [/\b(?:itv|inspeccion (?:tecnica|periodica)|revision del (?:vehiculo|coche))\b/, /\b(?:caduc\w*|venc\w*|plazo expir\w*|pasad[ao] de fecha|fuera de plazo)\b/],
    fields: selectFields(["itv", "uso", "via_publica", "alta"]), signal: "itv", minimumProtocol: 1,
    knowledgeIds: [itvMoving.id, itvParked.id], resolve: resolveItv,
  },
  {
    id: "seguro_convencional", kind: "vehiculo", title: "Seguro obligatorio convencional",
    intent: "Vigencia o carencia de seguro obligatorio de vehículo convencional",
    scope: [/\b(?:seguro|asegur\w*|soa|poliza)\b/, /\b(?:vehiculos? (?:a motor|convencional)|vehiculos?(?! (?:de movilidad|vmp|vpl))|turismos?|coches?|automoviles?|motocicletas?|motos?|ciclomotores?|furgonetas?|camiones?)\b/],
    fields: selectFields(["clase", "obligacion_soa", "seguro", "consulta_soa", "uso"]), signal: "seguro", minimumProtocol: 1,
    knowledgeIds: [soaMoving.id, soaParked.id], resolve: resolveSoa,
  },
  ...urbanismoData.rutas.map((route): Adapter => ({
    id: `urbanismo_${route.id}`, kind: "aviso_obra", title: route.titulo,
    intent: route.id === "queja" ? "Queja o aviso por obra supuestamente irregular" : route.descripcion_menu,
    fields: Object.fromEntries(route.preguntas.map((question) => [question.id, {
      question: question.etiqueta,
      meaning: [question.etiqueta, question.ayuda].filter(Boolean).join(" "),
      values: Object.fromEntries(question.opciones.map(({ valor, etiqueta }) => [valor, etiqueta])),
      ...(question.tipo === "multiple" ? { multiple: true,
        exclusiveOptions: question.opciones.map(({ valor }) => valor).filter(isExclusiveUrbanismoOption),
      } : {}),
      ...(question.mostrar_si ? { parent: { field: question.mostrar_si.campo, value: question.mostrar_si.igual } } : {}),
    }])),
    signal: route.id === "queja" ? "comprobacion_directa" : undefined,
    minimumProtocol: route.id === "queja" ? 1 : 2,
    scope: [urbanScope, ...[urbanAdditionalScope[route.id]].filter((pattern): pattern is RegExp => Boolean(pattern))],
    knowledgeIds: [`urbanismo:${route.id}`],
    resolve: (entity) => resolveUrbanismo(route, entity),
  })),
];

export function engineRegistry(protocol: OperationalProtocol, text: string, previous: RouteId[]) {
  const available = adapters.filter(({ id, minimumProtocol, scope }) => minimumProtocol <= protocol &&
    (protocol === 1 || previous.includes(id) || scope.every((pattern) => pattern.test(text))));
  const byId = new Map(available.map((adapter) => [adapter.id, adapter]));
  const fields: Record<EntityKind, Record<string, Field>> = { vehiculo: {}, aviso_obra: {} };
  for (const adapter of available) {
    for (const [id, field] of Object.entries(adapter.fields)) {
      const current = fields[adapter.kind][id];
      if (!current || (current.parent && !field.parent)) fields[adapter.kind][id] = field;
    }
  }
  return { available, byId, fields };
}
