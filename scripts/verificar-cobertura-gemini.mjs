import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { buildOperationalBundle } from "./empacar-recorridos.mjs";
import { configuredProvider } from "../supabase/functions/consultar-fichas/provider.mjs";

if (!process.argv.includes("--plan-gratuito-confirmado") || !process.env.GEMINI_API_KEY) {
  throw new Error("Se requiere la clave de Cloud y --plan-gratuito-confirmado.");
}

const { createOperationalTurn, knowledgeVersion } = await import(
  "data:text/javascript;base64," + Buffer.from(await buildOperationalBundle()).toString("base64")
);
const calls = [];
const provider = configuredProvider((name) => ({
  AI_PROVIDER: "gemini", AI_MODEL: "gemini-3.1-flash-lite", AI_ALLOW_PAID: "false",
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
})[name], async (url, options) => {
  const call = { status: 0 };
  calls.push(call);
  const response = await fetch(url, options);
  call.status = response.status;
  const json = await response.clone().json().catch(() => null);
  const usage = json?.usageMetadata;
  call.finish = json?.candidates?.[0]?.finishReason;
  if (usage) {
    call.input = usage.promptTokenCount;
    call.output = usage.candidatesTokenCount;
    call.thoughts = usage.thoughtsTokenCount;
    call.total = usage.totalTokenCount;
  }
  if (process.argv.includes("--traza-ficticia")) {
    const { message } = JSON.parse(JSON.parse(options.body).contents[0].parts[0].text);
    const output = json?.candidates?.[0]?.content?.parts?.filter((part) => !part.thought).map((part) => part.text).join("");
    console.log(JSON.stringify({ entrada: message, interpretacion: output }));
  }
  return response;
});
const turn = createOperationalTurn(provider.request, crypto.randomUUID(), knowledgeVersion);

function assertKnowledge(reply, expected) {
  const ids = reply.guidance?.items.map(({ id }) => id) ?? [];
  for (const match of expected) assert.ok(ids.some((id) => match.test(id)), "Falta la materia " + match);
}
const item = (label, message, ...ids) => ({
  label, message, check: (reply) => {
    assert.equal(reply.outcomes.length, 0, "Activó un motor ajeno a la consulta");
    assertKnowledge(reply, ids);
  },
});
const resolved = (reply, routeId) => {
  const outcome = reply.outcomes.find((item) => item.routeId === routeId);
  assert.equal(outcome?.state, "resuelto");
  return outcome.result;
};
const documented = [
  item("01 Venta aislada", "Venta", /VNS-|materia:policia_administrativa_venta_no_sedentaria/),
  item("02 Vacuna y RIVIA", "Tengo un perro que no está vacunado ni registrado en RIVIA", /AN-OP-010|materia:animales_sanidad/, /AN-OP-00[12]|materia:animales_identificacion/),
  item("03 Mesas en vía pública", "Hay un establecimiento con mesas en la vía pública", /TER-|materia:policia_administrativa_terrazas/),
  item("04 PPP", "Un perro potencialmente peligroso está en el parque sin bozal.", /AN-OP-006|materia:animales_ppp/),
  item("05 Animal abandonado", "La patrulla encuentra un perro abandonado junto a un contenedor.", /AN-OP-012|materia:animales_abandono/),
  item("06 Excrementos", "Una persona deja los excrementos de su perro en la acera y se va.", /AN-OP-013|materia:animales_convivencia/),
  item("07 ITV desfavorable", "En el registro del turismo figura una ITV desfavorable.", /TR-ITV-OP-00[3-7]|materia:seguridad_vial_itv/),
  item("08 Seguro VMP/VPL", "Un patinete eléctrico regularizado circula sin seguro, ¿qué compruebo?", /vmp:|TR-SOA-OP-00[3-6]|materia:seguridad_vial_vmp/),
  item("09 Permiso extranjero", "Conductora con permiso extranjero de un tercer país, ¿qué debe comprobarse?", /TR-PERM-|materia:seguridad_vial_permisos/),
  item("10 Alcoholemia", "¿Qué comprobaciones prevé la segunda prueba de alcoholemia?", /herramienta:alcoholemia|materia:seguridad_vial_alcoholemia/),
  item("11 VMP circulación", "Un patinete circula por la acera.", /vmp:|materia:seguridad_vial_vmp/),
  item("12 Drogas", "Se observa consumo de cannabis en un parque público.", /seguridad-publica:.*(?:droga|consumo)|materia:seguridad_publica_drogas/),
  item("13 Hechos contra agentes", "Durante una identificación alguien se opone físicamente a los agentes.", /seguridad-publica:.*(?:resistencia|atentado|desobediencia)|materia:seguridad_publica_agentes/),
  item("14 Armas", "En un control se observa que una persona porta un arma. ¿Qué debe verificarse?", /seguridad-publica:.*arma|materia:seguridad_publica_armas/),
  item("15 Violencia relacional", "Una mujer manifiesta haber sido agredida por su expareja.", /seguridad-publica:.*violencia|materia:seguridad_publica_violencia_relacional/),
  item("16 Lesiones", "Una persona recibió un golpe y dice que necesitó tratamiento médico después.", /seguridad-publica:.*(?:lesion|agresion)|materia:seguridad_publica_agresiones_lesiones/),
  item("17 Violencia sexual", "Una persona informa de una posible agresión sexual.", /seguridad-publica:.*sexual|materia:seguridad_publica_agresiones_sexuales/),
  item("18 Riña", "Cuatro personas se golpeaban en una riña en la plaza.", /seguridad-publica:.*(?:rina|pelea)|materia:seguridad_publica_peleas_rinas/),
  item("19 Amenazas", "Un vecino amenaza con agredir a otro. ¿Qué datos conviene recoger?", /seguridad-publica:.*(?:amenaza|coaccion)|materia:seguridad_publica_amenazas_coacciones/),
  item("20 Patrimonio", "En una tienda alguien sustrae un objeto sin emplear fuerza.", /seguridad-publica:.*(?:hurto|patrimonio)|materia:seguridad_publica_patrimonio/),
  item("21 Convivencia", "Música alta de una vivienda a las dos de la madrugada.", /CONV-OP-|materia:policia_administrativa_convivencia/),
  item("22 Control de establecimiento", "En un local público la salida de emergencia está bloqueada.", /establecimientos:seguridad_evacuacion/),
  item("23 Variante de terraza", "Mesas y sillas de una terraza dejan un paso peatonal muy estrecho.", /TER-|materia:policia_administrativa_terrazas/),
  item("24 Variante de venta", "Un puesto de mercadillo está fuera de su emplazamiento autorizado.", /VNS-|materia:policia_administrativa_venta_no_sedentaria/),
  item("25 Norma original", "¿Dónde consultar el artículo 384 del Código Penal?", /precepto:CP-384|fuente:AN-SRC-007|fuente:.*CP/),
  item("26 Consulta documental simultánea", "Hay música alta en una vivienda y una terraza invade el paso por la acera.", /CONV-OP-001|materia:policia_administrativa_convivencia/, /TER-|materia:policia_administrativa_terrazas/),
];
const sequences = [...documented.map((step) => [step]), [
  { label: "27 ITV y SOA concurrentes", message: "Tengo un vehículo circulando sin seguro y con la ITV caducada", check: (reply) => {
    assert.equal(resolved(reply, "itv_caducada").caseId, "TR-ITV-OP-001");
    assert.equal(reply.question?.field, "clase");
  } },
  { label: "28 Cierre del seguro", message: "Era un turismo sujeto al seguro obligatorio. La consulta oficial confirma que no tenía seguro en vigor.", check: (reply) => {
    assert.equal(resolved(reply, "seguro_convencional").caseId, "TR-SOA-OP-001");
    assert.equal(reply.status, "cerrada");
  } },
  { label: "29 Rectificación del uso", message: "Rectifico: estaba estacionado en la vía pública; consta de alta y ya se había puesto en circulación anteriormente.", check: (reply) => {
    assert.equal(resolved(reply, "itv_caducada").caseId, "TR-ITV-OP-002");
    assert.equal(resolved(reply, "seguro_convencional").caseId, "TR-SOA-OP-002");
    assert.equal(reply.entities[0].facts.uso.status, "rectificado");
  } },
], [
  { label: "30 Urbanismo y materia documental", message: "Un vecino comunica una queja por obra irregular. En otra calle hay un puesto de venta ambulante.", check: (reply) => {
    assert.equal(reply.question?.field, "comprobacion_directa");
    assertKnowledge(reply, [/VNS-|materia:policia_administrativa_venta_no_sedentaria/]);
  } },
  { label: "31 Cierre del aviso de obra", message: "No, la patrulla no pudo comprobar la obra directamente.", check: (reply) => {
    assert.equal(resolved(reply, "urbanismo_queja").resolution.titulo, "QUEJA NO COMPROBADA DIRECTAMENTE");
    assertKnowledge(reply, [/VNS-|materia:policia_administrativa_venta_no_sedentaria/]);
  } },
], [
  { label: "32 Riesgo urbanístico", message: "La patrulla ha visto desprendimientos de la fachada y ha comprobado que hay riesgo inmediato para las personas.", check: (reply) => {
    assert.equal(resolved(reply, "urbanismo_riesgo").resolution.tono, "priority");
  } },
], [
  { label: "33 Orientación y fuentes", message: "En un puesto de mercadillo se vende sin autorización municipal. ¿Qué compruebo?", check: (reply) => {
    assertKnowledge(reply, [/VNS-OP-001/]);
    assert.ok(reply.guidance.items.some(({ evidence, sourceIds }) => evidence.length && sourceIds.length));
  } },
  { label: "34 Seguimiento documental", message: "¿Y dónde está la fuente?", check: (reply) => {
    assert.ok(reply.guidance?.items.some(({ id, sourceIds }) => (/VNS-OP-|^fuente:/).test(id) && sourceIds.length));
  } },
]];

const from = process.argv.find((argument) => argument.startsWith("--desde="))?.slice(8);
const until = process.argv.find((argument) => argument.startsWith("--hasta="))?.slice(8);
const selected = sequences.filter((sequence) => (!from || sequence.at(-1).label.slice(0, 2) >= from) && (!until || sequence[0].label.slice(0, 2) <= until));
const pending = new Set(selected.flat().map(({ label }) => label));
const failures = [];
let passed = 0;
try {
  scenarios: for (const sequence of selected) {
    let cursor;
    for (const { label, message, check } of sequence) {
      if (calls.length) await wait(3400);
      try {
        const reply = await turn({ protocol: 2, message, cursor }, "ensayo-ficticio");
        cursor = reply.cursor;
        const summary = { label, status: reply.status, outcomes: reply.outcomes.map(({ routeId, state, result }) => ({
          routeId, state, result: result?.caseId ?? result?.resolution?.titulo,
        })), question: reply.question?.field ?? reply.guidance?.question, guidance: reply.guidance?.items.map(({ id }) => id) };
        console.log(JSON.stringify(summary));
        check(reply);
        passed++;
        pending.delete(label);
      } catch (error) {
        const status = calls.at(-1)?.status;
        console.log(JSON.stringify({ label, status, error: error.message }));
        if (status === 429 || status === 503 || !status) break scenarios;
        failures.push(label);
        pending.delete(label);
        if (!cursor && sequence.length > 1) break;
      }
    }
  }
} finally {
  const totals = Object.fromEntries(["input", "output", "thoughts", "total"].map((key) => [key, calls.reduce((sum, call) => sum + (call[key] ?? 0), 0)]));
  console.log(JSON.stringify({ model: provider.status.model, knowledge: knowledgeVersion, calls, passed, failures, pending: [...pending], totals }));
  if (pending.size || failures.length) process.exitCode = 1;
}
