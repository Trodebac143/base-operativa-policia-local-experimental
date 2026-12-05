import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({ appType: "custom", configFile: false, server: { middlewareMode: true } });
after(() => vite.close());
const { chatbotToolOptions, runChatbotTool } = await vite.ssrLoadModule("/lib/chatbot/tools.ts");
const { calculateAlcoholemia } = await vite.ssrLoadModule("/data/alcoholemia.ts");
const { resolveUrbanismoRoute, urbanismoData } = await vite.ssrLoadModule("/data/urbanismo.ts");

const fact = (field, value, evidence) => ({ field, value, evidence });
const invoke = (name, facts, ...messages) => runChatbotTool({ name, facts }, messages);
const arithmetic = [
  fact("lectura", "0,68", "0,68 mg/L"),
  fact("modo", "servicio_periodica", "verificación periódica"),
];
const itv = [fact("itv", "caducada", "ITV caducada"), fact("uso", "circulaba", "circulaba")];

test("la herramienta reproduce el cálculo EMP validado y devuelve solo el resultado aritmético", () => {
  const message = "Lectura del ticket de alcoholemia: 0,68 mg/L. Etilómetro en servicio con verificación periódica. ¿Cuál es la lectura corregida?";
  assert.ok(chatbotToolOptions([message]).some(({ name }) => name === "calcular_alcoholemia"));
  const found = invoke("calcular_alcoholemia", arithmetic, message);
  const expected = calculateAlcoholemia("0,68", "servicio_periodica");
  assert.equal(found.status, "resuelto");
  for (const field of ["tasa_ticket", "emp_exacto", "corregido_interno_exacto", "emp_operacion", "etiqueta_modo", "modo"]) {
    assert.equal(found.result[field], expected[field], field);
  }
  assert.deepEqual(found.knowledgeIds, ["herramienta:alcoholemia"]);
  assert.ok(found.sourceIds.includes("ALC-SRC-TS-EMP"));
  assert.ok(!Object.hasOwn(found.result, "supera_umbral_penal"));
});

test("la herramienta EMP exige la unidad, una lectura inequívoca y la verificación correcta", () => {
  assert.equal(invoke("calcular_alcoholemia", arithmetic, "Lectura de alcoholemia 0,68. Verificación periódica.").status, "pendiente");
  assert.equal(invoke("calcular_alcoholemia", arithmetic, "Lectura de alcoholemia 0,68 mg/L y 0,61 mg/L. Verificación periódica.").status, "pendiente");
  assert.equal(invoke("calcular_alcoholemia", arithmetic, "Etilómetro con verificación periódica. Lectura de alcoholemia -0,68 mg/L.").status, "pendiente");
  assert.equal(invoke("calcular_alcoholemia", [arithmetic[0], fact("modo", "servicio_periodica", "en servicio")],
    "Alcoholemia 0,68 mg/L. Puesta en servicio del etilómetro.").status, "pendiente");
  const afterRepair = invoke("calcular_alcoholemia", [arithmetic[0], fact("modo", "puesta_servicio_o_post_reparacion", "tras reparación")],
    "Alcoholemia 0,68 mg/L. Verificación tras reparación del etilómetro.");
  assert.equal(afterRepair.result.emp_exacto, calculateAlcoholemia("0,68", "puesta_servicio_o_post_reparacion").emp_exacto);
});

test("el cálculo EMP recupera la lectura y modo literales ausentes de la propuesta", () => {
  const message = "Lectura de ticket 0,47 mg/L, etilómetro en servicio con verificación periódica ordinaria";
  const expected = calculateAlcoholemia("0,47", "servicio_periodica");
  for (const facts of [
    undefined, [], [{ field: "lectura" }], [{ field: "lectura", value: "0.470" }],
    [fact("lectura", "  0,470 mg / L  ", "")], [fact("lectura", "sin propuesta", "")],
    [fact("modo", "servicio_periodica", "")],
  ]) {
    const result = runChatbotTool({ name: "calcular_alcoholemia", facts }, [message]);
    assert.equal(result.status, "resuelto");
    assert.equal(result.result.corregido_interno_exacto, expected.corregido_interno_exacto);
    assert.equal(result.question, undefined);
  }
  assert.equal(invoke("calcular_alcoholemia", arithmetic, message).status, "pendiente");
  for (const otherReading of ["0,49 mg/l", "−0,47 mg/L"]) {
    assert.equal(invoke("calcular_alcoholemia", [fact("lectura", otherReading, "")], message).status, "pendiente");
  }
  assert.equal(invoke("calcular_alcoholemia", [{ field: "modo", value: "puesta_servicio_o_post_reparacion" }], message).status, "pendiente");
});

test("el cálculo EMP solicita aclaración ante negaciones, hipótesis o varios datos", () => {
  for (const message of [
    "Alcoholemia: el ticket no muestra 0,47 mg/L. Etilómetro en servicio.",
    "Si la lectura fuera 0,47 mg/L y el etilómetro estuviera en servicio, ¿qué lectura corregida sería?",
    "Alcoholemia: lectura de ticket − 0,47 mg/L. Etilómetro en servicio.",
    "Lecturas de ticket 0,47 mg/L y 0,50 mg/L. Etilómetro en servicio.",
    "Lectura de ticket 0,47 mg/L. Verificación periódica o tras reparación del etilómetro.",
    "Lectura de ticket 0,47 mg/L. No está en servicio el etilómetro.",
    "Lectura de ticket 0,47 mg/L. El etilómetro está en servicio pero no consta la verificación periódica.",
  ]) {
    const result = invoke("calcular_alcoholemia", [], message);
    assert.equal(result.status, "pendiente", message);
    assert.equal(result.result, undefined, message);
  }
  const result = invoke("calcular_alcoholemia", [], "Alcoholemia 0,47 mg/L.", "El etilómetro en servicio tiene verificación periódica.");
  assert.equal(result.status, "pendiente");
});

test("los dos encajes de ITV usan las fichas del motor existente y conservan sus fuentes", () => {
  const moving = invoke("itv_caducada", itv, "Un turismo circulaba con la ITV caducada.");
  assert.equal(moving.status, "resuelto");
  assert.equal(moving.result.caseId, "TR-ITV-OP-001");
  assert.ok(moving.sourceIds.length);
  const parked = invoke("itv_caducada", [itv[0], fact("uso", "estacionado", "estacionado"),
    fact("via_publica", "si", "en la vía pública"), fact("alta", "si", "de alta y puesto en circulación")],
  "Turismo estacionado en la vía pública con la ITV caducada. Dado de alta y puesto en circulación.");
  assert.equal(parked.status, "resuelto");
  assert.equal(parked.result.caseId, "TR-ITV-OP-002");
});

test("una sugerencia inventada, negada, contradictoria o procedente de otro turno no resuelve ITV", () => {
  for (const message of [
    "Un turismo no circulaba. ITV caducada.",
    "No sabemos si el turismo circulaba. ITV caducada.",
    "¿El turismo circulaba con la ITV caducada?",
    "ITV caducada. Turismo circulaba y estaba estacionado.",
    "La ITV caducada consta en un turismo y un segundo coche circulaba.",
    "Consta la ITV caducada y no puedo confirmar el uso del vehículo.",
  ]) {
    const found = invoke("itv_caducada", itv, "Circulaba un turismo.", message);
    assert.equal(found.status, "pendiente", message);
    assert.equal(found.result, undefined, message);
  }
  assert.equal(invoke("ejecutar_cualquier_cosa", [], "Circulaba un turismo."), undefined);
});

test("el seguro conserva la comprobación oficial y la separación respecto a VMP", () => {
  const facts = [fact("clase", "turismo", "turismo"), fact("uso", "circulaba", "circulaba"),
    fact("seguro", "sin_vigencia", "sin seguro"), fact("obligacion_soa", "si", "sujeto al seguro obligatorio"),
    fact("consulta_soa", "si", "consulta oficial confirma")];
  const alleged = "El turismo circulaba sin seguro. Consta que está sujeto al seguro obligatorio.";
  assert.equal(invoke("seguro_convencional", facts, alleged).status, "pendiente");
  const confirmed = invoke("seguro_convencional", facts, alleged + " La consulta oficial confirma que no tenía seguro en vigor.");
  assert.equal(confirmed.status, "resuelto");
  assert.equal(confirmed.result.caseId, "TR-SOA-OP-001");
  assert.ok(confirmed.result.arci);
  assert.equal(invoke("seguro_convencional", facts, "Un patinete eléctrico circulaba sin seguro."), undefined);
});

test("el aviso de obra sin comprobación reproduce la salida vigente de Urbanismo", () => {
  const result = invoke("urbanismo_queja", [fact("comprobacion_directa", "no", "no pudo comprobar la obra directamente")],
    "Un vecino comunica una queja por obra irregular. La patrulla no pudo comprobar la obra directamente.");
  assert.equal(result.status, "resuelto");
  assert.deepEqual(result.result.resolution, resolveUrbanismoRoute("queja", { comprobacion_directa: "no" }));
  assert.deepEqual(result.sourceIds, urbanismoData.fuentes);
});
