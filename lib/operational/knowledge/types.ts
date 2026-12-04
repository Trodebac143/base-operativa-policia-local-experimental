import type { UrbanismoRouteId } from "../../../data/urbanismo";
import type { vmpGuide } from "../../../data/vmp";

export type KnowledgeDestination =
  | { kind: "case"; id: string }
  | { kind: "category"; id: string }
  | { kind: "urbanismo"; id: UrbanismoRouteId }
  | { kind: "publicSecurity"; id: string; categoryId: string }
  | { kind: "establishment"; id: string }
  | { kind: "vmpArea"; id: (typeof vmpGuide.areas)[number]["id"] }
  | { kind: "vmpPractice"; id: string }
  | { kind: "document"; id: string }
  | { kind: "library" };

export type EvidenceKind = "contexto" | "comprobacion" | "criterio" | "limite";
export type Evidence = { kind: EvidenceKind; text: string };
export type Coverage = "ejecutable" | "documental";
export type KnowledgeUnit = {
  id: string;
  type: "ficha" | "ruta" | "control" | "concepto" | "area" | "practica" | "herramienta" | "anexo" | "fuente" | "documento";
  categoryId?: string;
  title: string;
  terms: string[];
  variantTerms?: string[];
  sourceIds: string[];
  evidence: Evidence[];
  destination: KnowledgeDestination;
};
export type GuidanceItem = {
  id: string;
  title: string;
  scope: "orientacion" | "referencia";
  evidence: Evidence[];
  sourceIds: string[];
  destination: KnowledgeDestination;
};
export type Guidance = {
  items: GuidanceItem[];
  question?: string;
};
