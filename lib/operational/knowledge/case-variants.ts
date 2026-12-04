import type { OperationalCase } from "../../../data/types";

type TerraceInventory = {
  fields: Array<{ id: string; label: string; options?: Array<{ label: string }> }>;
  outcomes: Array<{ id: string; title: string; status: string }>;
  information?: string[];
  calculation?: string;
};

export function describeCaseVariants(item: OperationalCase) {
  const data = item.datos_adicionales;
  const terrace = data?.terrazas as TerraceInventory | undefined;
  const convivencia = data?.convivencia;
  const sale = data?.venta_no_sedentaria;
  const choices = [
    ...(terrace?.fields ?? []).map(({ id, label, options }) => ({ id, label, options: options?.map(({ label }) => label) ?? [] })),
    ...[...(convivencia?.condiciones ?? []), ...(sale?.condiciones ?? [])]
      .map(({ id, etiqueta, opciones }) => ({ id, label: etiqueta, options: opciones.map(({ etiqueta }) => etiqueta) })),
  ];
  return {
    choices,
    outcomes: [
      ...(terrace?.outcomes ?? []).map(({ id, title, status }) => ({ id, title, status })),
      ...(convivencia?.salidas ?? []).map(({ cuando, estadoSalida, pendiente, sinInfraccion, regulacionEspecifica }, index) => ({
        id: `convivencia:${index + 1}`, cuando, estadoSalida, pendiente, sinInfraccion, regulacionEspecifica: regulacionEspecifica?.destino,
      })),
      ...(sale?.salidas ?? []).map(({ cuando, sinInfraccion }, index) => ({ id: `venta:${index + 1}`, cuando, sinInfraccion })),
    ],
    informationalEntries: terrace?.information?.length ?? 0,
    calculation: terrace?.calculation,
    arciVariants: data?.variantes_arci?.map(({ codificado, tipo_vehiculo }) => ({ codificado, tipo_vehiculo })) ?? [],
    conditionalFit: data?.encaje_condicional?.map(({ articulo }) => articulo) ?? [],
    conditionalClassification: Boolean(data?.calificacion_condicional),
    conditionalPenalReference: data?.relevancia_penal_condicional?.penal_article_id,
  };
}
