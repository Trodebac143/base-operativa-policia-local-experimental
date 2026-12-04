import itvMoving from "../../contenido/seguridad_vial/itv/casos/TR-ITV-OP-001.json";
import itvParked from "../../contenido/seguridad_vial/itv/casos/TR-ITV-OP-002.json";
import soaMoving from "../../contenido/seguridad_vial/seguro/casos/TR-SOA-OP-001.json";
import soaParked from "../../contenido/seguridad_vial/seguro/casos/TR-SOA-OP-002.json";
import { insuranceBulletinText, withTrafficMeasurePlan } from "../../data/traffic";
import { resolveUrbanismoRoute, urbanismoData, urbanismoProgress, urbanismoRoute } from "../../data/urbanismo";
import { visibleOperationalWarnings } from "../../data/warnings";
import { visibleTextList } from "../../data/visibility";
import type { ArciVariant, OperationalCase } from "../../data/types";
import { factValue, type Entity, type EntityKind, type Finding, type RouteId, type TrafficResult } from "./contracts";

const bool = { si: "Sí", no: "No" };
const categories = {
  ciclomotor: "Ciclomotor", motocicleta: "Motocicleta", turismo: "Turismo", tercera: "Vehículo de tercera categoría",
};
export type Field = { question: string; values: Record<string, string>; meaning: string; short?: string };
const complaint = urbanismoRoute("queja");
export const fields: Record<EntityKind, Record<string, Field>> = {
  vehiculo: {
    itv: { question: "¿Qué estado de la ITV consta en la documentación o en el registro?", short: "¿Figura caducada, en vigor o con otro estado?", meaning: "Estado de la inspección periódica. Caducada solo significa vencimiento del plazo, no resultado negativo o desfavorable.", values: { caducada: "Caducada", vigente: "En vigor", otra: "Otro estado" } },
    uso: { question: "¿Circulaba el vehículo, estaba estacionado o consta otro supuesto sin uso efectivo?", short: "¿El vehículo circulaba o estaba estacionado?", meaning: "Uso efectivo en el momento del hecho. Estacionado es más específico que solo no circulaba. No confundir era conducido con autorizado a circular.", values: { circulaba: "Circulaba", estacionado: "Estacionado", otro_sin_uso: "Otro supuesto sin uso efectivo" } },
    via_publica: { question: "¿Estaba estacionado en la vía pública?", meaning: "Lugar de estacionamiento. No deducirlo de la palabra estacionado.", values: bool },
    alta: { question: "¿Consta que el vehículo estaba de alta y ya se había puesto en circulación?", meaning: "Alta y puesta en circulación para la ficha ITV de estacionamiento. No confundir puesta en circulación histórica con uso efectivo actual.", values: bool },
    clase: { question: "¿Qué clase de vehículo consta en la documentación?", meaning: "Clase para seleccionar la fila ARCI. Coche o turismo significan turismo. Vehículo a secas no indica una clase.", values: { ...categories, otra: "Otra clase" } },
    obligacion_soa: { question: "¿Está comprobado que el vehículo está sujeto al seguro obligatorio?", meaning: "Constancia de sujeción al seguro. No inferirla de que sea turismo o esté estacionado. Es un dato comprobado por el usuario.", values: bool },
    seguro: { question: "¿Qué consta sobre la vigencia del seguro del vehículo?", meaning: "Vigencia de la póliza en la fecha del hecho, tanto si el usuario lo manifiesta como si indica comprobación.", values: { vigente: "Seguro en vigor", sin_vigencia: "Sin seguro en vigor" } },
    consulta_soa: { question: "¿Se ha comprobado el estado del seguro mediante la consulta oficial?", short: "¿Lo confirma la consulta oficial del seguro?", meaning: "La consulta oficial se hizo. Decir sin seguro no acredita por sí solo consulta oficial.", values: bool },
  },
  aviso_obra: Object.fromEntries(complaint.preguntas.map((question) => [question.id, {
    question: question.etiqueta,
    meaning: question.etiqueta,
    values: Object.fromEntries(question.opciones.map(({ valor, etiqueta }) => [valor, etiqueta])),
  }])),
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

function resolveComplaint(entity: Entity): Finding {
  const answers: Record<string, string> = {};
  for (const { id } of complaint.preguntas) {
    const value = factValue(entity, id);
    if (value) answers[id] = value;
  }
  const progress = urbanismoProgress("queja", answers);
  if (!progress.canResolve) return pending(progress.missing[0].id);
  return { state: "resuelto", result: {
    kind: "urbanismo",
    routeId: "queja",
    resolution: resolveUrbanismoRoute("queja", answers),
    sourceIds: urbanismoData.fuentes,
  } };
}

export const routes: Record<RouteId, { kind: EntityKind; title: string; resolve: (entity: Entity) => Finding }> = {
  itv_caducada: { kind: "vehiculo", title: "ITV caducada", resolve: resolveItv },
  seguro_convencional: { kind: "vehiculo", title: "Seguro obligatorio convencional", resolve: resolveSoa },
  urbanismo_queja: { kind: "aviso_obra", title: complaint.titulo, resolve: resolveComplaint },
};
