import type { TrafficMeasurePlan } from "../../data/types";
import type { UrbanismoResolution } from "../../data/urbanismo";

export const OPERATIONAL_PROTOCOL = 1;
export const routeIds = ["itv_caducada", "seguro_convencional", "urbanismo_queja"] as const;
export type RouteId = typeof routeIds[number];
export type EntityKind = "vehiculo" | "aviso_obra";

export type FactState =
  | { status: "conocido" | "rectificado"; value: string; turn: number; replaces?: string[] }
  | { status: "desconocido"; turn: number }
  | { status: "contradictorio"; values: string[]; turn: number };

export type Entity = {
  id: string;
  kind: EntityKind;
  routes: RouteId[];
  facts: Record<string, FactState>;
};
export type Question = {
  entityId: string;
  field: string;
  text: string;
  conflict?: boolean;
  options: string[];
};
export type Conversation = {
  turn: number;
  entities: Entity[];
  pending?: Question;
};
export type TrafficResult = {
  kind: "trafico";
  caseId: string;
  title: string;
  conclusion: string;
  legal: Array<{ norm: string; article?: string | null }>;
  arci?: string | null;
  classification?: string | null;
  amount?: number | null;
  reduced?: number | null;
  bulletin?: string | null;
  responsible?: string | null;
  authority: string;
  actions: string[];
  warnings: string[];
  measures?: TrafficMeasurePlan;
  sourceIds: string[];
};
export type UrbanResult = {
  kind: "urbanismo";
  routeId: "queja";
  resolution: UrbanismoResolution;
  sourceIds: string[];
};
export type Finding =
  | { state: "pendiente"; field: string; reason?: string }
  | { state: "derivado"; reason: string; caseId?: string }
  | { state: "resuelto"; result: TrafficResult | UrbanResult };
export type RouteOutcome = Finding & { entityId: string; routeId: RouteId; title: string };
export type TurnReply = {
  protocol: typeof OPERATIONAL_PROTOCOL;
  knowledge: string;
  cursor: string;
  entities: Entity[];
  outcomes: RouteOutcome[];
  question?: Question;
  status: "orientar" | "preguntar" | "pendiente" | "cerrada" | "derivada";
  unhandled: boolean;
};

export const factValue = (entity: Entity, field: string): string | undefined => {
  const fact = entity.facts[field];
  return fact?.status === "conocido" || fact?.status === "rectificado" ? fact.value : undefined;
};
