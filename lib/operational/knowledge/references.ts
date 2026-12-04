import patrimony from "../../../contenido/seguridad_publica/patrimonio.json";
import { rawCases } from "../../../data/case-catalog";
import { penalArticles } from "../../../data/penal";
import { permisosHelps } from "../../../data/permisos";
import { vmpGuide } from "../../../data/vmp";
import { evidence, sourceIds } from "./evidence";
import type { KnowledgeUnit } from "./types";

const patrimonyCategory = "seguridad_publica_patrimonio";
const vmpSections = [
  { area: "documentacion", entries: vmpGuide.documentacion.infracciones },
  { area: "tecnica", entries: [...vmpGuide.tecnica.infracciones, vmpGuide.tecnica.no_vmp_no_matriculable] },
  { area: "circulacion", entries: vmpGuide.circulacion.infracciones },
] as const;

export const referenceAnnexes: KnowledgeUnit[] = [
  ...Object.entries(patrimony.fronteras).map(([id, text]): KnowledgeUnit => ({
    id: `patrimonio:frontera:${id}`, type: "anexo", title: id.replaceAll("_", " "),
    categoryId: patrimonyCategory, terms: [text], sourceIds: sourceIds(patrimony.fuentes),
    evidence: evidence("limite", text), destination: { kind: "category", id: patrimonyCategory },
  })),
  ...permisosHelps.map((item): KnowledgeUnit => ({
    id: item.id, type: "anexo", title: item.titulo, categoryId: "seguridad_vial_permisos",
    terms: [item.introduccion, ...item.secciones.map(({ titulo }) => titulo)],
    sourceIds: sourceIds(rawCases.filter(({ ayudas }) => ayudas?.includes(item.id)).flatMap(({ fuentes }) => fuentes)), evidence: evidence("limite", item.introduccion),
    destination: { kind: "category", id: "seguridad_vial_permisos" },
  })),
  ...vmpSections.flatMap(({ area, entries }) => entries.map((item): KnowledgeUnit => ({
    id: `vmp:${area}:${item.id}`, type: "anexo", title: item.titulo, categoryId: vmpGuide.categoria,
    terms: [item.codigo ?? "", item.articulo ?? "", item.descripcion_operativa ?? ""],
    sourceIds: sourceIds([vmpGuide.fuente_manual]),
    evidence: evidence("contexto", item.descripcion_operativa),
    destination: { kind: "vmpArea", id: area },
  }))),
  ...penalArticles.filter(({ estado, texto_literal }) => estado === "validado" && texto_literal.trim()).map((item): KnowledgeUnit => ({
    id: `precepto:${item.id}`, type: "anexo", title: `Código Penal · artículo ${item.articulo}`,
    terms: [item.id, `artículo ${item.articulo}`, `art ${item.articulo} CP`], sourceIds: sourceIds([item.fuente_id]),
    evidence: [], destination: { kind: "library" },
  })),
];
