import { alcoholemia } from "../../../data/alcoholemia";
import { rawCases } from "../../../data/case-catalog";
import { catalogoPenal } from "../../../data/catalogo-penal";
import { convivenciaGroups } from "../../../data/convivencia";
import { establishmentsInspection } from "../../../data/establishments";
import { itvDecisionTree } from "../../../data/itv";
import { penalArticles } from "../../../data/penal";
import { permisosGroups } from "../../../data/permisos";
import { seguroDecisionTree } from "../../../data/seguro";
import { urbanismoData } from "../../../data/urbanismo";
import { vmpGuide } from "../../../data/vmp";
import { adapters } from "../engines";
import { activeCategories, activeModules, coverage, operationalUnits, referenceUnits } from "./catalogue";
import { describeCaseVariants } from "./case-variants";
import type { KnowledgeUnit } from "./types";

export function knowledgeInventory() {
  const count = (units: KnowledgeUnit[]) => {
    const executable = units.filter(({ id }) => coverage(id) === "ejecutable").length;
    const documentary = units.filter(({ id, evidence }) => coverage(id) !== "ejecutable" && evidence.length > 0).length;
    return { total: units.length, ejecutable: executable, documental: documentary, pendiente: units.length - executable - documentary };
  };
  const measure = (units: KnowledgeUnit[]) => {
    const counts = count(units);
    const status = counts.total > 0 && counts.ejecutable === counts.total ? "plena"
      : counts.ejecutable > 0 ? "parcial" : counts.documental > 0 ? "documental" : "pendiente";
    return { ...counts, estado: status };
  };
  const caseIndex = new Map(rawCases.map((item) => [item.id, item]));
  const unitRecord = (unit: KnowledgeUnit) => {
    const { destination } = unit;
    const item = caseIndex.get(unit.id);
    const adapter = adapters.find(({ knowledgeIds }) => knowledgeIds.includes(unit.id));
    const control = destination.kind === "establishment" ? establishmentsInspection.controles.find(({ id }) => id === destination.id) : undefined;
    const urban = destination.kind === "urbanismo" ? urbanismoData.rutas.find(({ id }) => id === destination.id) : undefined;
    return {
      id: unit.id, tipo: unit.type, titulo: unit.title, categoria: unit.categoryId, destino: unit.destination,
      estado: adapter ? "ejecutable" : unit.evidence.length ? "documental" : "pendiente",
      fuentes: unit.sourceIds,
      fragmentos: unit.evidence.length,
      adaptador: adapter?.id, entradas: adapter ? Object.keys(adapter.fields) : undefined,
      control: control && {
        preguntas: control.preguntas.map(({ id, tipo }) => ({ id, tipo })),
        salidas: control.resultados.map(({ id, via, cuando, cuando_alguno }) => ({ id, via, cuando, cuando_alguno })),
      },
      ruta: urban && {
        preguntas: urban.preguntas.map(({ id, tipo, mostrar_si }) => ({ id, tipo, mostrar_si })),
        salidas: Object.keys(urban.salidas),
      },
      variantes: item ? describeCaseVariants(item) : undefined,
      referenciasFicha: item ? {
        medidas: item.medidas, ayudas: item.ayudas, fichasJuridicas: item.fichas_juridicas,
        preceptoPenal: item.penal_article_id, enlaces: item.enlaces_operativos,
      } : undefined,
    };
  };
  return {
    totales: count(operationalUnits),
    modulos: activeModules.map(({ id, nombre }) => ({
      id, nombre, ...measure(operationalUnits.filter(({ categoryId }) => activeCategories.some((c) => c.id === categoryId && c.modulo === id))),
    })),
    materias: activeCategories.map(({ id, nombre, modulo }) => ({
      id, nombre, modulo, ...measure(operationalUnits.filter(({ categoryId }) => categoryId === id)),
    })),
    unidades: operationalUnits.map(unitRecord),
    referencias: referenceUnits.map(({ id, type, categoryId, title, sourceIds, destination }) =>
      ({ id, tipo: type, categoria: categoryId, titulo: title, fuentes: sourceIds, destino: destination })),
    variantesYApoyo: {
      rutasOperativas: adapters.map(({ id, knowledgeIds, minimumProtocol, fields }) => ({
        id, unidades: knowledgeIds, desdeProtocolo: minimumProtocol, entradas: Object.keys(fields),
      })),
      permisoGrupos: permisosGroups.map(({ id, casos, ayudas }) => ({ id, casos, ayudas })),
      convivenciaGrupos: convivenciaGroups,
      clasificacionYPena: Object.values(catalogoPenal).map(({ id, articulo, penas, fuentesOficiales }) =>
        ({ id, articulo, pendiente: penas.tipo === "pendiente", fuentesOficiales })),
      preceptos: penalArticles.map(({ id, estado, fuente_id }) => ({ id, estado, fuente_id })),
      arbolesHistoricos: [itvDecisionTree, seguroDecisionTree].map(({ id, entrada, nodes, outcomes }) => ({
        id, entrada, nodos: nodes.map(({ id }) => id), salidas: Object.keys(outcomes),
      })),
      alcohol: {
        modosEMP: Object.keys(alcoholemia.emp.modos), limites: alcoholemia.tabla_limites.map(({ tipo }) => tipo),
        salidas: alcoholemia.resultado_operativo_agrupado.map(({ id }) => id),
      },
      vmp: {
        documentacion: vmpGuide.documentacion.infracciones.map(({ id }) => id),
        tecnica: vmpGuide.tecnica.infracciones.map(({ id }) => id),
        circulacion: vmpGuide.circulacion.infracciones.map(({ id }) => id),
        seguro: { A: vmpGuide.seguro.categoria_a_casos, B: vmpGuide.seguro.categoria_b_casos },
      },
    },
  };
}
