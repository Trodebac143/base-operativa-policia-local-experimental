import assert from "node:assert/strict";
import { buildOperationalBundle } from "./empacar-recorridos.mjs";
import { configuredProvider } from "../supabase/functions/consultar-fichas/provider.mjs";

if (!process.argv.includes("--plan-gratuito-confirmado") || !process.env.GEMINI_API_KEY) {
  throw new Error("Se requiere una clave Gemini de Cloud y confirmar su plan gratuito con --plan-gratuito-confirmado.");
}

const { createOperationalTurn, knowledgeVersion } = await import(
  "data:text/javascript;base64," + Buffer.from(await buildOperationalBundle()).toString("base64")
);
const calls = [];
const observedFetch = async (url, options) => {
  const request = { status: 0 };
  calls.push(request);
  const response = await fetch(url, options);
  request.status = response.status;
  const json = await response.clone().json().catch(() => null);
  request.tokens = json?.usageMetadata?.totalTokenCount;
  request.finish = json?.candidates?.[0]?.finishReason;
  return response;
};
const provider = configuredProvider((name) => ({
  AI_PROVIDER: "gemini", AI_MODEL: "gemini-3.1-flash-lite", AI_ALLOW_PAID: "false",
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
})[name], observedFetch);
const turn = createOperationalTurn(provider.request, crypto.randomUUID(), knowledgeVersion);
const delay = () => new Promise((resolve) => setTimeout(resolve, 3500));
const steps = [
  ["Un turismo circulaba con la ITV caducada y sin seguro.", "consulta o sujeción", (reply) => {
    assert.equal(reply.entities.length, 1);
    assert.deepEqual(reply.entities[0].routes, ["itv_caducada", "seguro_convencional"]);
    assert.equal(reply.outcomes[0].result.caseId, "TR-ITV-OP-001");
    assert.equal(reply.outcomes[1].state, "pendiente");
    assert.ok(["obligacion_soa", "consulta_soa"].includes(reply.question.field));
  }],
  ["Está comprobado que el turismo está sujeto al seguro obligatorio y la consulta oficial confirma que carece de seguro en vigor.", "cierre concurrente", (reply) => {
    assert.deepEqual(reply.outcomes.map(({ result }) => result.caseId), ["TR-ITV-OP-001", "TR-SOA-OP-001"]);
    assert.equal(reply.status, "cerrada");
  }],
  ["Rectifico: no circulaba. Estaba estacionado en la vía pública. Consta de alta y ya se había puesto en circulación anteriormente.", "rectificación", (reply) => {
    assert.deepEqual(reply.outcomes.map(({ result }) => result.caseId), ["TR-ITV-OP-002", "TR-SOA-OP-002"]);
    assert.equal(reply.entities[0].facts.uso.status, "rectificado");
    assert.equal(reply.status, "cerrada");
  }],
];
const urban = [
  ["Un vecino presenta una queja por una posible obra irregular en el local de al lado.", "pregunta de comprobación", (reply) => {
    assert.equal(reply.question.field, "comprobacion_directa");
  }],
  ["No, la patrulla no pudo comprobar la obra directamente.", "cierre Urbanismo", (reply) => {
    assert.equal(reply.outcomes[0].result.resolution.titulo, "QUEJA NO COMPROBADA DIRECTAMENTE");
    assert.equal(reply.status, "cerrada");
    assert.equal(reply.question, undefined);
  }],
];

const failures = [];
try {
  sequences: for (const sequence of [steps, urban]) {
    let cursor;
    for (const [message, label, check] of sequence) {
      if (calls.length) await delay();
      try {
        const reply = await turn({ protocol: 1, message, cursor }, "piloto-ficticio");
        cursor = reply.cursor;
        console.log(JSON.stringify({ label, status: reply.status, outcomes: reply.outcomes.map(({ routeId, state, result }) => ({
          routeId, state, destination: result?.caseId ?? result?.resolution?.titulo,
        })), question: reply.question?.field, facts: reply.entities.map(({ facts }) => facts) }));
        check(reply);
      } catch (error) {
        failures.push(label);
        console.log(JSON.stringify({ label, error: error.message }));
        if (calls.at(-1)?.status === 429 || calls.at(-1)?.status === 503 || !calls.at(-1)?.status) break sequences;
      }
    }
  }
} finally {
  console.log(JSON.stringify({ model: provider.status.model, knowledge: knowledgeVersion, calls, failures,
    reportedTokens: calls.reduce((sum, { tokens }) => sum + (tokens ?? 0), 0) }));
  if (failures.length) process.exitCode = 1;
}
