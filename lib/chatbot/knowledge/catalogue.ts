import commonRules from "../../../contenido/juridico/reglas_generales_y_comunes.json";
import itvTree from "../../../contenido/seguridad_vial/itv/arbol.json";
import insuranceTree from "../../../contenido/seguridad_vial/seguro/arbol.json";
import saleSanctions from "../../../contenido/policia_administrativa/venta_no_sedentaria/regimen_sancionador.json";
import alcoholemia from "../../../contenido/seguridad_vial/alcoholemia.json";
import publicSafety from "../../../contenido/seguridad_publica/operativa.json";
import patrimony from "../../../contenido/seguridad_publica/patrimonio.json";
import vmp from "../../../contenido/seguridad_vial/vmp/guia.json";
import { rawCases } from "../../../data/case-catalog";
import { catalogoPenal } from "../../../data/catalogo-penal";
import { categories } from "../../../data/categories";
import { libraryDocuments } from "../../../data/documents";
import { establishmentsInspection } from "../../../data/establishments";
import { itvConcepts, itvLegalSheets, itvMeasures, itvRules } from "../../../data/itv";
import { modules } from "../../../data/modules";
import { penalArticles } from "../../../data/penal";
import { permisosGroups, permisosHelps, permisosLegalSheets, permisosRules } from "../../../data/permisos";
import { seguridadPublicaSearchEntries } from "../../../data/seguridad-publica";
import { seguroLegalSheets, seguroMeasures, seguroRules } from "../../../data/seguro";
import { resolveSourceReference, sources } from "../../../data/sources";
import { trafficMeasures, trafficMeasurePlans } from "../../../data/traffic";
import { urbanismoData } from "../../../data/urbanismo";
import { APP_VERSION } from "../../../data/version";
import type { Category, OperationalCase, Source } from "../../../data/types";

export const blockIds = ["animales", "seguridad_vial", "policia_administrativa", "seguridad_publica"] as const;
export type BlockId = typeof blockIds[number];
export type KnowledgeUnit = {
  id: string;
  block: BlockId | null;
  category?: string;
  title: string;
  origin: string;
  /** Contexto publicado, dependencia de motor, o material que conserva la compilación sin enviarlo al modelo. */
  availability: "context" | "tool" | "archive";
  role: "operational" | "support";
  sourceIds: string[];
  relatedIds: string[];
  terms: string[];
  content: unknown;
};
export type KnowledgeBlock = {
  id: BlockId;
  title: string;
  categories: Category[];
  units: KnowledgeUnit[];
  sourceIds: string[];
};
export type KnowledgePackage = {
  schema: 1;
  application: string;
  blocks: Record<BlockId, KnowledgeBlock>;
  shared: KnowledgeUnit[];
  sources: Record<string, Source>;
  documents: typeof libraryDocuments;
};

const byCategory = new Map(categories.map((category) => [category.id, category]));
const byModule = new Map(modules.map((module) => [module.id, module]));
const sourceKeys = new Set(["fuentes", "fuente_id", "fuenteId", "fuente_manual", "fuentes_v3", "fuentes_juridicas_validadas"]);

const unique = (values: string[]) => [...new Set(values.filter(Boolean))];
function sourceReferences(value: unknown, key = ""): string[] {
  if (typeof value === "string") return sourceKeys.has(key) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((item) => sourceReferences(item, key));
  return value && typeof value === "object"
    ? Object.entries(value).flatMap(([name, item]) => sourceReferences(item, name)) : [];
}
const resolveIds = (references: string[]) => unique(references.flatMap((reference) => resolveSourceReference(reference)?.id ?? []));

function item(
  id: string, block: BlockId | null, title: string, origin: string, content: unknown,
  { category, terms = [], sourceRefs = [], relatedIds = [], availability = "context", role = "support" }: {
    category?: string;
    terms?: string[];
    sourceRefs?: string[];
    relatedIds?: string[];
    availability?: KnowledgeUnit["availability"];
    role?: KnowledgeUnit["role"];
  } = {},
): KnowledgeUnit {
  return { id, block, category, title, origin: "contenido/" + origin, availability, role,
    sourceIds: resolveIds([...sourceReferences(content), ...sourceRefs]),
    relatedIds: unique(relatedIds), terms: unique(terms), content };
}

function caseCategoryPath({ modulo, categoria }: OperationalCase): string {
  return modulo === "animales" ? modulo : [modulo, categoria.slice(modulo.length + 1)].join("/");
}

function activeCase(record: OperationalCase) {
  return record.estado === "validado" && byCategory.get(record.categoria)?.activo && byModule.get(record.modulo)?.activo;
}

function caseUnit(record: OperationalCase): KnowledgeUnit {
  const block = blockIds.find((candidate) => candidate === record.modulo);
  if (!block) throw new Error("Ficha sin bloque de conocimiento: " + record.id);
  const relatedPlan = trafficMeasurePlans[record.id] ? record.id : trafficMeasurePlans._por_categoria?.[record.categoria] ? record.categoria : undefined;
  return item(record.id, block, record.titulo, caseCategoryPath(record) + "/casos/" + record.id + ".json", record, {
    category: record.categoria,
    role: "operational",
    terms: record.palabras_clave,
    availability: activeCase(record) ? "context" : "archive",
    relatedIds: [
      ...(record.fichas_juridicas ?? []),
      ...(record.ayudas ?? []),
      ...(record.medidas ?? []),
      ...[record.regla_transversal, record.penal_article_id, record.datos_adicionales?.relevancia_penal_condicional?.penal_article_id]
        .filter((id): id is string => Boolean(id)),
      ...(relatedPlan ? ["medidas:" + relatedPlan] : []),
      ...(record.categoria === "policia_administrativa_venta_no_sedentaria" ? ["venta:regimen-sancionador"] : []),
    ],
  });
}

function administrativeUnits(): KnowledgeUnit[] {
  const { rutas, ...urbanHeader } = urbanismoData;
  const { controles, ...inspectionHeader } = establishmentsInspection;
  const urbanRef = "policia_administrativa/urbanismo/inspeccion.json";
  const inspectionRef = "policia_administrativa/establecimientos/inspeccion.json";
  return [
    item(urbanHeader.id, "policia_administrativa", urbanHeader.titulo, urbanRef, urbanHeader,
      { category: urbanHeader.categoria, terms: urbanHeader.palabras_clave }),
    ...rutas.map((route) => item("urbanismo:" + route.id, "policia_administrativa", route.titulo, urbanRef, route,
      { category: urbanHeader.categoria, terms: [route.descripcion_menu, route.objetivo], sourceRefs: urbanHeader.fuentes, role: "operational",
        relatedIds: [urbanHeader.id] })),
    item(inspectionHeader.id, "policia_administrativa", inspectionHeader.titulo, inspectionRef, inspectionHeader,
      { category: inspectionHeader.categoria }),
    ...controles.map((control) => item("establecimientos:" + control.id, "policia_administrativa", control.titulo, inspectionRef, control,
      { category: inspectionHeader.categoria, terms: [control.resumen, control.referencia], role: "operational",
        sourceRefs: inspectionHeader.fuentes, relatedIds: [inspectionHeader.id] })),
    item("venta:regimen-sancionador", "policia_administrativa", "Régimen sancionador de venta no sedentaria", "policia_administrativa/venta_no_sedentaria/regimen_sancionador.json", saleSanctions, {
      category: "policia_administrativa_venta_no_sedentaria", sourceRefs: [saleSanctions.norma],
    }),
  ];
}

const trafficPath = (path: string) => "seguridad_vial/" + path;
const trafficCategory = (category: string) => "seguridad_vial_" + category;
const vmpPath = trafficPath("vmp/guia.json");
const vmpCategory = trafficCategory("vmp");

function alcoholUnits() {
  const { tabla_limites, tabla_sancion_administrativa, tabla_rapida_servicio_periodica, nota_correccion_tabla_visual,
    resultado_operativo_agrupado, salida_administrativa_v2_consolidada, presentacion, selector_vehiculo, ...calculator } = alcoholemia;
  const origin = trafficPath("alcoholemia.json");
  const category = trafficCategory("alcoholemia");
  const common = { category, sourceRefs: alcoholemia.fuentes_v3 };
  return [
    item("herramienta:alcoholemia", "seguridad_vial", calculator.titulo, origin, calculator, {
      ...common,
      role: "operational",
      terms: ["aire espirado", "alcoholímetro", "etilómetro", "EMP", "mg/l", "segunda prueba", "tasa de alcohol"],
      relatedIds: ["alcoholemia:limites", "alcoholemia:actuacion"],
    }),
    item("alcoholemia:limites", "seguridad_vial", "Tasas y sanciones de alcoholemia", origin,
      { tabla_limites, tabla_sancion_administrativa, salida_administrativa_v2_consolidada },
      { ...common, relatedIds: ["herramienta:alcoholemia"] }),
    item("alcoholemia:actuacion", "seguridad_vial", "Actuación y tasa corregida de alcoholemia", origin,
      { resultado_operativo_agrupado, tabla_rapida_servicio_periodica, nota_correccion_tabla_visual },
      { ...common, relatedIds: ["herramienta:alcoholemia"] }),
    item("alcoholemia:presentacion", "seguridad_vial", "Presentación de la herramienta de alcoholemia", origin,
      { presentacion, selector_vehiculo }, { ...common, availability: "archive" }),
  ];
}

function trafficRecords(
  file: string, records: readonly { id: string; titulo?: string; nombre?: string; termino?: string; activo?: boolean }[],
  category?: string,
): KnowledgeUnit[] {
  return records.map((record) => item(record.id, "seguridad_vial", record.titulo ?? record.nombre ?? record.termino ?? record.id, trafficPath(file), record,
    { category, availability: record.activo === false ? "archive" : "context" }));
}

function trafficUnits(): KnowledgeUnit[] {
  const { areas, casos_practicos: practices, clasificacion, documentacion, seguro, tecnica, circulacion, menores, ...vmpHeader } = vmp;
  const areaContent = { clasificacion, documentacion, seguro, tecnica, circulacion, menores };
  const measureEntries = Object.entries(trafficMeasurePlans).filter(([id]) => id !== "_por_categoria");
  return [
    ...alcoholUnits(),
    item(vmpHeader.id, "seguridad_vial", vmpHeader.titulo, vmpPath, vmpHeader, { category: vmpCategory }),
    ...areas.map((area) => {
      const criteria = areaContent[area.id as keyof typeof areaContent];
      return item("vmp:area:" + area.id, "seguridad_vial", area.titulo, vmpPath, criteria ? { area, criterios: criteria } : { area }, {
        category: vmpCategory, sourceRefs: [vmp.fuente_manual], terms: [area.descripcion], role: "operational",
        relatedIds: [vmpHeader.id, ...(area.id === "alcohol" ? ["herramienta:alcoholemia"] : [])],
      });
    }),
    ...practices.map((practice) => item("vmp:practica:" + practice.id, "seguridad_vial", practice.titulo, vmpPath, practice,
      { category: vmpCategory, sourceRefs: [vmp.fuente_manual], terms: [practice.situacion], relatedIds: [vmpHeader.id], role: "operational" })),
    ...trafficRecords("medidas.json", trafficMeasures),
    ...[...measureEntries, ...Object.entries(trafficMeasurePlans._por_categoria ?? {})].map(([id, plan]) => {
      const record = rawCases.find((candidate) => candidate.id === id);
      return item("medidas:" + id, "seguridad_vial", "Plan de medidas: " + (record?.titulo ?? byCategory.get(id)?.nombre ?? id),
        trafficPath("medidas_por_caso.json"), plan, {
          category: record?.categoria ?? id, sourceRefs: [...(record?.fuentes ?? []), "TR-MOV-SRC-001"],
        });
    }),
    ...trafficRecords("itv/conceptos.json", itvConcepts, trafficCategory("itv")),
    ...trafficRecords("itv/fichas_juridicas.json", itvLegalSheets, trafficCategory("itv")),
    ...trafficRecords("itv/medidas.json", itvMeasures, trafficCategory("itv")),
    ...trafficRecords("itv/reglas.json", itvRules, trafficCategory("itv")),
    ...trafficRecords("seguro/medidas.json", seguroMeasures, trafficCategory("seguro")),
    ...trafficRecords("seguro/reglas.json", seguroRules, trafficCategory("seguro")),
    ...seguroLegalSheets.map((title, index) => item("anexo:seguro:" + (index + 1), "seguridad_vial", title,
      trafficPath("seguro/fichas_juridicas.json"), title, { category: trafficCategory("seguro") })),
    ...trafficRecords("permisos/ayudas.json", permisosHelps, trafficCategory("permisos")),
    ...trafficRecords("permisos/fichas_juridicas.json", permisosLegalSheets, trafficCategory("permisos")),
    ...trafficRecords("permisos/reglas.json", permisosRules, trafficCategory("permisos")),
    ...trafficRecords("permisos/subgrupos.json", permisosGroups, trafficCategory("permisos")),
    ...([["itv", itvTree], ["seguro", insuranceTree]] as const).map(([path, tree]) =>
      item(tree.id, "seguridad_vial", "Árbol histórico " + path, trafficPath(path + "/arbol.json"), tree,
        { category: tree.categoria, availability: "archive" })),
  ];
}

function publicUnits(): KnowledgeUnit[] {
  const { conceptos, ...header } = publicSafety;
  const origin = "seguridad_publica/operativa.json";
  const commonId = "seguridad-publica:comunes";
  return [
    item(commonId, "seguridad_publica", "Criterios y actuaciones comunes de Seguridad Pública", origin, header),
    ...conceptos.map((concept) => item("seguridad-publica:" + concept.id, "seguridad_publica", concept.titulo, origin, concept, {
      category: seguridadPublicaSearchEntries.find((entry) => entry.id === concept.id)?.categoria,
      terms: concept.sinonimos, sourceRefs: concept.fuentes ?? header.fuentes, relatedIds: [commonId], role: "operational",
    })),
    item(patrimony.id, "seguridad_publica", patrimony.titulo, "seguridad_publica/patrimonio.json", patrimony,
      { category: "seguridad_publica_patrimonio", terms: patrimony.alcance, role: "operational" }),
  ];
}

function sharedUnits(): KnowledgeUnit[] {
  const rules = commonRules.map((record) => item(record.id, null, record.nombre, "juridico/reglas_generales_y_comunes.json", record, {
    availability: record.activo === false || record.tipo === "control_presentacion" ? "archive" : "context",
  }));
  const precepts = penalArticles.map((record) => item(record.id, null, record.norma + " · " + record.articulo,
    "juridico/articulos_penales.json", record, { availability: record.estado === "validado" ? "context" : "archive" }));
  const engineRecords: KnowledgeUnit[] = Object.values(catalogoPenal).map((record) => ({
    ...item("penal:supuesto:" + record.id, null, record.subtipo, "juridico/articulos_penales.json", record, {
      availability: "tool",
    }),
    origin: "data/catalogo-penal.ts",
  }));
  return [...rules, ...precepts, ...engineRecords];
}

export function compileKnowledge(): KnowledgePackage {
  const core = rawCases.map(caseUnit);
  const mapped = [...core, ...administrativeUnits(), ...trafficUnits(), ...publicUnits()];
  const shared = sharedUnits();
  const all = [...mapped, ...shared];
  if (new Set(all.map(({ id }) => id)).size !== all.length) throw new Error("El compilador encontró identificadores duplicados.");
  const derivedSources = new Map<string, string[]>();
  for (const unit of core.filter(({ availability }) => availability === "context")) {
    for (const id of unit.relatedIds) derivedSources.set(id, unique([...(derivedSources.get(id) ?? []), ...unit.sourceIds]));
  }
  for (const unit of all) {
    // Solo se hereda de enlaces declarados en la ficha que usa el criterio.
    if (!unit.sourceIds.length) unit.sourceIds = derivedSources.get(unit.id) ?? [];
    if ((unit.category && byCategory.get(unit.category)?.activo === false) || (unit.block && !byModule.get(unit.block)?.activo)) {
      unit.availability = "archive";
    }
  }
  const blocks = {} as Record<BlockId, KnowledgeBlock>;
  for (const id of blockIds) {
    const units = mapped.filter((unit) => unit.block === id);
    blocks[id] = {
      id, title: byModule.get(id)?.nombre ?? id, categories: categories.filter((category) => category.activo && category.modulo === id),
      units, sourceIds: unique(units.flatMap((unit) => unit.sourceIds)),
    };
  }
  return { schema: 1, application: APP_VERSION, blocks, shared,
    sources: Object.fromEntries(sources.map((source) => [source.id, source])), documents: libraryDocuments };
}
