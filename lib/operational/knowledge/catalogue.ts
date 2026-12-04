import { alcoholemia } from "../../../data/alcoholemia";
import { rawCases } from "../../../data/case-catalog";
import { categories } from "../../../data/categories";
import { libraryDocuments } from "../../../data/documents";
import { establishmentsInspection } from "../../../data/establishments";
import { modules } from "../../../data/modules";
import { seguridadPublica, seguridadPublicaSearchEntries } from "../../../data/seguridad-publica";
import { sources } from "../../../data/sources";
import { urbanismoData, type UrbanismoRoute } from "../../../data/urbanismo";
import { vmpGuide } from "../../../data/vmp";
import { topicAliases } from "../../../data/assistant-topics.mjs";
import { adapters } from "../engines";
import { describeCaseVariants } from "./case-variants";
import { referenceAnnexes } from "./references";
import { evidence, sourceIds } from "./evidence";
import type { Evidence, KnowledgeUnit, Coverage } from "./types";

export const activeModules = modules.filter(({ activo }) => activo);
const activeModuleIds = new Set(activeModules.map(({ id }) => id));
export const activeCategories = categories.filter(({ activo, modulo }) => activo && activeModuleIds.has(modulo));
const categoryIds = new Set(activeCategories.map(({ id }) => id));

const caseUnits: KnowledgeUnit[] = rawCases.filter(({ estado, categoria }) => estado === "validado" && categoryIds.has(categoria)).map((item) => {
  const { choices, arciVariants, conditionalFit } = describeCaseVariants(item);
  return {
    id: item.id, type: "ficha", title: item.titulo, categoryId: item.categoria,
    terms: [...item.palabras_clave, item.situacion ?? "", item.norma, item.articulo, ...conditionalFit,
      ...arciVariants.map(({ codificado }) => codificado)],
    variantTerms: choices.flatMap(({ label, options }) => [label, ...options]),
    sourceIds: sourceIds(item.fuentes),
    evidence: [
      ...evidence("comprobacion", ...item.que_comprobar, ...choices.map(({ label }) => label)),
      ...evidence("criterio", item.resultado),
      ...evidence("limite", ...item.advertencias),
    ],
    destination: { kind: "case", id: item.id },
  };
});

function urbanismoUnit(route: UrbanismoRoute): KnowledgeUnit {
  return {
    id: `urbanismo:${route.id}`, type: "ruta", title: route.titulo, categoryId: urbanismoData.categoria,
    terms: [urbanismoData.titulo, route.descripcion_menu, route.objetivo, ...urbanismoData.palabras_clave],
    sourceIds: sourceIds(urbanismoData.fuentes),
    evidence: [
      ...evidence("contexto", route.objetivo),
      ...evidence("comprobacion", ...route.preguntas.map(({ etiqueta }) => etiqueta)),
      ...evidence("limite", route.aviso_inicial),
    ],
    destination: { kind: "urbanismo", id: route.id },
  };
}

const inspections: KnowledgeUnit[] = establishmentsInspection.controles.map((control) => ({
  id: `establecimientos:${control.id}`, type: "control", title: control.titulo, categoryId: establishmentsInspection.categoria,
  terms: [control.resumen, control.referencia, ...control.preguntas.flatMap(({ etiqueta, opciones }) =>
    [etiqueta, ...(opciones ?? []).map((option) => option.etiqueta)]), ...control.resultados.map(({ titulo }) => titulo)],
  sourceIds: sourceIds(establishmentsInspection.fuentes),
  evidence: [
    ...evidence("contexto", control.resumen),
    ...evidence("comprobacion", ...control.preguntas.map(({ etiqueta }) => etiqueta)),
    ...evidence("criterio", control.referencia),
  ],
  destination: { kind: "establishment", id: control.id },
}));

const publicSecurity: KnowledgeUnit[] = seguridadPublicaSearchEntries.map((concept) => ({
  id: `seguridad-publica:${concept.id}`, type: "concepto", title: concept.titulo, categoryId: concept.categoria,
  terms: [concept.bloque, ...concept.sinonimos, concept.norma],
  sourceIds: sourceIds(concept.fuentes ?? seguridadPublica.fuentes),
  evidence: [
    ...evidence("comprobacion", ...concept.comprobar),
    ...evidence("limite", concept.frontera),
    ...evidence("criterio", concept.norma),
  ],
  destination: { kind: "publicSecurity", id: concept.id, categoryId: concept.categoria },
}));

const vmpAreas: KnowledgeUnit[] = vmpGuide.areas.map((area) => {
  const relevant: Record<typeof area.id, Evidence[]> = {
    clasificacion: evidence("comprobacion", ...vmpGuide.clasificacion.datos_minimos),
    documentacion: evidence("limite", vmpGuide.documentacion.aviso_transitorio),
    seguro: evidence("limite", vmpGuide.seguro.sin_denuncia, vmpGuide.seguro.no_vmp),
    tecnica: evidence("comprobacion", ...vmpGuide.tecnica.comprobaciones),
    circulacion: evidence("limite", vmpGuide.circulacion.maniobras.recordatorio, vmpGuide.circulacion.maniobras.limite_codificacion),
    alcohol: evidence("comprobacion", alcoholemia.practica_pruebas.segunda_prueba, alcoholemia.practica_pruebas.intervalo),
    menores: evidence("criterio", vmpGuide.menores.regla, vmpGuide.menores.datos_responsable),
  };
  return {
    id: `vmp:area:${area.id}`, type: "area", title: area.titulo, categoryId: vmpGuide.categoria,
    terms: [area.descripcion, vmpGuide.titulo], sourceIds: sourceIds([vmpGuide.fuente_manual]),
    evidence: [...evidence("contexto", area.descripcion), ...relevant[area.id]],
    destination: { kind: "vmpArea", id: area.id },
  };
});

const vmpPractices: KnowledgeUnit[] = vmpGuide.casos_practicos.map((item) => ({
  id: `vmp:practica:${item.id}`, type: "practica", title: item.titulo, categoryId: vmpGuide.categoria,
  terms: [item.situacion, ...item.datos_clave], sourceIds: sourceIds([vmpGuide.fuente_manual]),
  evidence: [...evidence("comprobacion", ...item.que_comprobar), ...evidence("criterio", item.por_que)],
  destination: { kind: "vmpPractice", id: item.id },
}));

const calculator: KnowledgeUnit = {
  id: "herramienta:alcoholemia", type: "herramienta", title: alcoholemia.titulo, categoryId: "seguridad_vial_alcoholemia",
  terms: ["alcoholemia", "alcoholímetro", "etilómetro", "mg/l", "tasa de alcohol", "segunda prueba", "contraste", "EMP"],
  sourceIds: sourceIds(alcoholemia.fuentes_v3),
  evidence: [
    ...evidence("comprobacion", alcoholemia.presentacion.calculo_operativo.ayuda_entrada, alcoholemia.practica_pruebas.segunda_prueba),
    ...evidence("criterio", alcoholemia.practica_pruebas.intervalo, ...alcoholemia.practica_pruebas.derechos),
    ...evidence("limite", alcoholemia.emp.aviso),
  ],
  destination: { kind: "category", id: "seguridad_vial_alcoholemia" },
};

export const operationalUnits = [
  ...caseUnits, ...urbanismoData.rutas.map(urbanismoUnit), ...inspections, ...publicSecurity, ...vmpAreas, ...vmpPractices, calculator,
];

export const categoryTerms = (id: string) => {
  const category = activeCategories.find((item) => item.id === id);
  const localAliases = topicAliases as Record<string, string[]>;
  return category ? [category.nombre, ...(localAliases[id] ?? []), ...(localAliases[category.modulo] ?? [])] : [];
};

export const referenceUnits: KnowledgeUnit[] = [
  ...referenceAnnexes,
  ...sources.map((source): KnowledgeUnit => ({
    id: `fuente:${source.id}`, type: "fuente", title: source.nombre,
    terms: [source.nombreCorto ?? "", ...(source.referencias ?? []), ...(source.preceptos ?? [])],
    sourceIds: [source.id], evidence: evidence("limite", source.consultaPendiente),
    destination: { kind: "library" },
  })),
  ...libraryDocuments.map((document): KnowledgeUnit => ({
    id: `documento:${document.id}`, type: "documento", title: document.titulo, terms: [],
    sourceIds: sourceIds(document.fuenteId ? [document.fuenteId] : []),
    evidence: evidence("contexto", document.descripcion),
    destination: { kind: "document", id: document.id },
  })),
];

const executableIds = new Set(adapters.flatMap(({ knowledgeIds }) => knowledgeIds));
export const coverage = (id: string): Coverage => executableIds.has(id) ? "ejecutable" : "documental";
