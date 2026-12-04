import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { buildOperationalBundle } from "../scripts/empacar-recorridos.mjs";
import { createHandler } from "../supabase/functions/consultar-fichas/core.mjs";

const { createOperationalTurn, knowledgeVersion } = await import(
  "data:text/javascript;base64," + Buffer.from(await buildOperationalBundle() + "\n//# sourceURL=operational.test.bundle.mjs").toString("base64")
);
const vite = await createServer({ appType: "custom", configFile: false, server: { middlewareMode: true } });
after(() => vite.close());

const fact = (field, value, evidence, operation = "aportar") => ({ field, value, evidence, operation });
const vehicle = (ref, facts, routes = []) => ({ ref, kind: "vehiculo", routes, facts });
const complaint = (ref, facts) => ({ ref, kind: "aviso_obra", routes: ["urbanismo_queja"], facts });
const interpretation = (...entities) => ({ entities, unhandled: false, wording: "completa" });

function scenario(...responses) {
  let index = 0;
  let cursor;
  const turn = createOperationalTurn(async ({ input, schema }) => {
    assert.ok(schema.required.includes("entities"));
    const next = responses[index++];
    assert.ok(next, "unexpected model call");
    if (typeof next === "function") return next(input);
    return next;
  }, "secreto-ficticio", knowledgeVersion);
  return async (message) => {
    const reply = await turn({ protocol: 1, message, cursor }, "piloto-ficticio");
    cursor = reply.cursor;
    return reply;
  };
}

const startTraffic = "Un turismo circulaba con la ITV caducada y sin seguro.";
const mixed = interpretation(vehicle("nuevo1", [
  fact("clase", "turismo", "turismo"), fact("uso", "circulaba", "circulaba"),
  fact("itv", "caducada", "ITV caducada"), fact("seguro", "sin_vigencia", "sin seguro"),
]));
const verify = (id) => vehicle(id, [fact("obligacion_soa", "si", "está sujeto al seguro obligatorio"),
  fact("consulta_soa", "si", "la consulta oficial lo confirma")]);
const rectification = interpretation(vehicle("e1", [
  fact("uso", "estacionado", "estaba estacionado", "rectificar"),
  fact("via_publica", "si", "vía pública"),
  fact("alta", "si", "de alta y puesto en circulación"),
]));

async function checkTraffic(result, expectedId) {
  const { itvCases } = await vite.ssrLoadModule("/data/itv.ts");
  const { seguroCases, insuranceBulletinText } = await vite.ssrLoadModule("/data/seguro.ts");
  const { visibleTextList } = await vite.ssrLoadModule("/data/visibility.ts");
  const expected = [...itvCases, ...seguroCases].find(({ id }) => id === expectedId);
  const variant = expected.datos_adicionales?.variantes_arci?.find(({ tipo_vehiculo }) => tipo_vehiculo === "Turismo");
  assert.equal(result.caseId, expectedId);
  assert.equal(result.conclusion, expected.resultado);
  assert.deepEqual(result.legal[0], { norm: expected.norma_infringida, article: expected.articulo_infringido });
  assert.equal(result.bulletin, variant ? insuranceBulletinText(expected, variant) : expected.textoDenuncia);
  assert.equal(result.arci, variant?.codificado ?? expected.codificado);
  assert.equal(result.classification, variant ? null : expected.calificacion);
  assert.equal(result.amount, variant?.importe_fijo ?? expected.importe_fijo);
  assert.equal(result.reduced, variant?.importe_reducido ?? expected.importe_reducido);
  assert.equal(result.responsible, expected.responsable);
  assert.equal(result.authority, expected.competencia_resuelve);
  assert.deepEqual(result.actions, visibleTextList(expected.actuacion_breve ?? expected.actuacion));
  assert.deepEqual(result.measures, expected.medida_operativa);
  assert.deepEqual(result.sourceIds, expected.fuentes);
}

test("flujo concurrente: ITV cierra antes, Seguro queda pendiente y ambos cambian al rectificar", async () => {
  const send = scenario(mixed, ({ pending, entities }) => {
    assert.equal(pending.field, "obligacion_soa");
    assert.equal(entities[0].facts.uso.value, "circulaba");
    return interpretation(verify("e1"));
  }, rectification);
  const first = await send(startTraffic);
  assert.equal(first.status, "preguntar");
  assert.equal(first.entities.length, 1);
  assert.equal(first.question.field, "obligacion_soa");
  assert.equal(first.outcomes[1].state, "pendiente");
  await checkTraffic(first.outcomes[0].result, "TR-ITV-OP-001");
  const closed = await send("Sí, está sujeto al seguro obligatorio y la consulta oficial lo confirma.");
  assert.equal(closed.status, "cerrada");
  assert.equal(closed.question, undefined);
  await checkTraffic(closed.outcomes[1].result, "TR-SOA-OP-001");
  const corrected = await send("Rectifico: estaba estacionado en vía pública, de alta y puesto en circulación.");
  assert.equal(corrected.status, "cerrada");
  assert.deepEqual(corrected.entities[0].facts.uso, { status: "rectificado", value: "estacionado", replaces: ["circulaba"], turn: 3 });
  assert.equal(corrected.entities[0].facts.seguro.turn, 1);
  await checkTraffic(corrected.outcomes[0].result, "TR-ITV-OP-002");
  await checkTraffic(corrected.outcomes[1].result, "TR-SOA-OP-002");
});

test("distingue vehículos, conserva una falta declarada y pide el dato desconocido solo si se retoma", async () => {
  const send = scenario(interpretation(
    vehicle("nuevo1", [fact("itv", "caducada", "ITV caducada")]),
    vehicle("nuevo2", [fact("clase", "turismo", "turismo"), fact("seguro", "sin_vigencia", "sin seguro")]),
  ), interpretation(vehicle("e1", [fact("uso", "desconocido", "no lo sé")])),
  interpretation(vehicle("e1", [fact("uso", "estacionado", "estacionado")])));
  const start = await send("Hay un vehículo con ITV caducada y otro turismo sin seguro.");
  assert.equal(start.question.entityId, "e1");
  const unknown = await send("Del primero no lo sé.");
  assert.equal(unknown.entities[0].facts.uso.status, "desconocido");
  assert.equal(unknown.entities[1].facts.itv, undefined);
  assert.equal(unknown.question.entityId, "e2");
  const continued = await send("El primero estaba estacionado.");
  assert.equal(continued.question.field, "via_publica");
  assert.ok(continued.outcomes.every(({ state }) => state === "pendiente"));
});

test("una contradicción suspende el resultado y no convierte ausencia de conducción en estacionamiento", async () => {
  const send = scenario(mixed,
    interpretation(vehicle("e1", [fact("uso", "estacionado", "Estaba estacionado")])),
    interpretation(vehicle("e1", [fact("uso", "otro_sin_uso", "no circulaba")])));
  await send(startTraffic);
  const conflict = await send("Estaba estacionado.");
  assert.equal(conflict.entities[0].facts.uso.status, "contradictorio");
  assert.ok(conflict.question.conflict);
  assert.equal(conflict.outcomes[0].state, "pendiente");
  const final = await send("Solo consta que no circulaba.");
  assert.equal(final.outcomes[0].state, "derivado");
  assert.equal(final.question.field, "obligacion_soa");
});

test("una consulta oficial aún no hecha deja solo el Seguro pendiente y permite completar después", async () => {
  const send = scenario(mixed, interpretation(vehicle("e1", [
    fact("obligacion_soa", "si", "está sujeto al seguro obligatorio"),
    fact("consulta_soa", "no", "aún no hice la consulta oficial"),
  ])), interpretation(vehicle("e1", [fact("consulta_soa", "si", "la consulta oficial confirma la carencia")])));
  await send(startTraffic);
  const waiting = await send("Sí, está sujeto al seguro obligatorio, pero aún no hice la consulta oficial.");
  assert.equal(waiting.status, "pendiente");
  assert.equal(waiting.question, undefined);
  assert.equal(waiting.outcomes[0].state, "resuelto");
  assert.equal(waiting.outcomes[1].state, "pendiente");
  assert.equal((await send("Ahora la consulta oficial confirma la carencia.")).status, "cerrada");
});

test("Urbanismo respeta las preguntas visibles, la rama directa y su rectificación", async () => {
  const send = scenario(interpretation(complaint("nuevo1", [])),
    interpretation(complaint("e1", [fact("comprobacion_directa", "si", "Sí")])),
    interpretation(complaint("e1", [fact("actuacion_observada", "fachada_exterior", "fachada")])),
    interpretation(complaint("e1", [fact("comprobacion_directa", "no", "no pudimos comprobarlo", "rectificar")])));
  const urban = await vite.ssrLoadModule("/data/urbanismo.ts");
  assert.equal((await send("Aviso de una obra.")).question.field, "comprobacion_directa");
  assert.equal((await send("Sí.")).question.field, "actuacion_observada");
  const observed = await send("Era una obra de fachada.");
  assert.deepEqual(observed.outcomes[0].result.resolution,
    urban.resolveUrbanismoRoute("queja", { comprobacion_directa: "si", actuacion_observada: "fachada_exterior" }));
  const declared = await send("Rectifico: no pudimos comprobarlo.");
  assert.equal(declared.status, "cerrada");
  assert.equal(declared.entities[0].facts.actuacion_observada, undefined);
  assert.deepEqual(declared.outcomes[0].result.resolution,
    urban.resolveUrbanismoRoute("queja", { comprobacion_directa: "no" }));
  assert.deepEqual(declared.outcomes[0].result.sourceIds, urban.urbanismoData.fuentes);
});

test("la sesión exige versión, firma, titular y vigencia; descarta hechos fuera del contrato", async () => {
  let now = 0;
  let calls = 0;
  const provider = () => {
    calls++;
    return interpretation();
  };
  const secret = "secreto-ficticio";
  const send = createOperationalTurn(provider, secret, knowledgeVersion, () => now);
  const input = { protocol: 1, message: "Hola" };
  const { cursor, knowledge } = await send(input, "cuenta1");
  assert.equal(knowledge, knowledgeVersion);
  await assert.rejects(() => send({ ...input, protocol: 3 }, "cuenta1"), { message: "operational_protocol_mismatch" });
  await assert.rejects(() => send({ ...input, protocol: 2, cursor }, "cuenta1"), { message: "operational_session_invalid" });
  const tampered = (cursor.startsWith("A") ? "B" : "A") + cursor.slice(1);
  await assert.rejects(() => send({ ...input, cursor: tampered }, "cuenta1"), { message: "operational_session_invalid" });
  await assert.rejects(() => send({ ...input, cursor }, "cuenta2"), { message: "operational_session_invalid" });
  const updated = createOperationalTurn(provider, secret, "otra-version");
  await assert.rejects(() => updated({ ...input, cursor }, "cuenta1"), { message: "operational_session_invalid" });
  now = 60 * 60 * 1000;
  await assert.rejects(() => send({ ...input, cursor }, "cuenta1"), { message: "operational_session_invalid" });
  assert.equal(calls, 1);
  const invalid = scenario(interpretation(vehicle("nuevo1", [fact("uso", "circulaba", "viajaba por la vía")])));
  await assert.rejects(() => invalid("Solo consta un coche."), { message: "provider_invalid_response" });
});

test("la operación versionada mantiene las barreras del endpoint y la cuota por cuenta", async () => {
  const origin = "https://trodebac143.github.io";
  let calls = 0;
  const operationalTurn = createOperationalTurn(() => { calls++; return interpretation(); }, "secreto-ficticio", knowledgeVersion);
  const handler = createHandler({ origins: [origin], catalog: [], operationalTurn, authorize: (token) => ({
    id: token, role: "authenticated", is_anonymous: false, app_metadata: { base_operativa_ia: token === "permitido" },
  }) });
  const request = (token, from = origin, body = { operation: "operational_turn", protocol: 1, message: "Hola" }) =>
    new Request("https://example.test/functions/v1/consultar-fichas", {
      method: "POST", headers: { origin: from, "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
      body: JSON.stringify(body),
    });
  assert.equal((await handler(request(null))).status, 401);
  assert.equal((await handler(request("sin-permiso"))).status, 403);
  assert.equal((await handler(request("permitido", "https://example.net"))).status, 403);
  assert.equal((await handler(request("permitido", origin, { operation: "operational_turn", protocol: 1, message: "x".repeat(601) }))).status, 400);
  assert.equal(calls, 0);
  const response = await handler(request("permitido"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal((await response.json()).knowledge, knowledgeVersion);
  assert.equal((await handler(request("permitido"))).status, 429);
  assert.equal(calls, 1);
});
