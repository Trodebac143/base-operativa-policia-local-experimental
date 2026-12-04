import type { TrafficMeasurePlan } from "../../data/types";
import type { UrbanismoResolution, UrbanismoRouteId } from "../../data/urbanismo";
import type { Guidance } from "./knowledge/types";

export const OPERATIONAL_PROTOCOL = 2;
export type OperationalProtocol = 1 | typeof OPERATIONAL_PROTOCOL;
export type RouteId = "itv_caducada" | "seguro_convencional" | `urbanismo_${UrbanismoRouteId}`;
export type EntityKind = "vehiculo" | "aviso_obra";
export type FactValue = string | string[];

export type FactState =
  | { status: "conocido" | "rectificado"; value: FactValue; turn: number; replaces?: FactValue[] }
  | { status: "desconocido"; turn: number }
  | { status: "contradictorio"; values: FactValue[]; turn: number };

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
  multiple?: boolean;
  options: string[];
};
export type Conversation = {
  turn: number;
  entities: Entity[];
  pending?: Question;
  documentaryIds?: string[];
  lastDocumentaryQuestion?: string;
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
  routeId: UrbanismoRouteId;
  resolution: UrbanismoResolution;
  sourceIds: string[];
};
export type Finding =
  | { state: "pendiente"; field: string; reason?: string }
  | { state: "derivado"; reason: string; caseId?: string }
  | { state: "resuelto"; result: TrafficResult | UrbanResult };
export type RouteOutcome = Finding & { entityId: string; routeId: RouteId; title: string };
export type TurnReply = {
  protocol: OperationalProtocol;
  knowledge: string;
  cursor: string;
  entities: Entity[];
  outcomes: RouteOutcome[];
  guidance?: Guidance;
  question?: Question;
  status: "orientar" | "preguntar" | "pendiente" | "cerrada" | "derivada";
  unhandled: boolean;
};

export const knownValue = (entity: Entity, field: string): FactValue | undefined => {
  const fact = entity.facts[field];
  return fact?.status === "conocido" || fact?.status === "rectificado" ? fact.value : undefined;
};

export const factValue = (entity: Entity, field: string): string | undefined => {
  const value = knownValue(entity, field);
  return typeof value === "string" ? value : undefined;
};
