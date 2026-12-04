import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createAssistantContract } from "../supabase/functions/consultar-fichas/assistant-contract.mjs";
import { createHandler } from "../supabase/functions/consultar-fichas/core.mjs";
import { configuredProvider } from "../supabase/functions/consultar-fichas/provider.mjs";

const battery = JSON.parse(await readFile(new URL("consultas-ficticias.json", import.meta.url), "utf8"));
const history = [{ user: battery.find(({ id }) => id === "itv-circulando").turnos[0].mensaje }];
const item = {
  id: "TR-ITV-OP-001", title: "ITV vencida — circulando", category: "itv", categoryTitle: "ITV",
  keywords: ["itv"], checks: ["Circulación efectiva del vehículo."], warnings: [],
};
const { id, title, category, categoryTitle, checks, warnings } = item;
const providerItem = { id, title, category, categoryTitle, checks, warnings };
const selection = { kind: "answer", entries: [{ id: item.id, checks: [0] }] };
const config = (env, fetcher) => configuredProvider((name) => env[name], fetcher);
const gemini = (value) => Response.json({
  candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(value) }] } }],
});
const openai = (value) => Response.json({
  status: "completed", output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: JSON.stringify(value) }] }],
});

test("Gemini es el valor inicial y el modelo se selecciona solo mediante el backend", async () => {
  const calls = [];
  const simulate = async (url, options) => {
    calls.push(url);
    const body = JSON.parse(options.body);
    assert.equal(options.headers["x-goog-api-key"], "clave-ficticia");
    assert.equal(body.generationConfig.maxOutputTokens, 512);
    assert.equal(body.generationConfig.responseJsonSchema.properties.entries.items.type, "object");
    assert.equal(body.tools, undefined);
    assert.deepEqual(JSON.parse(body.contents[0].parts[0].text), { history, candidates: [providerItem] });
    return gemini(selection);
  };
  const env = { GEMINI_API_KEY: "clave-ficticia" };
  const initial = config(env, simulate);
  assert.deepEqual(initial.status, { provider: "gemini", model: "gemini-3.1-flash-lite", allowPaid: false });
  assert.deepEqual(await createAssistantContract(initial.request).answer(history, [item]), selection);
  env.AI_MODEL = "gemini-3.5-flash-lite";
  const changed = config(env, simulate);
  await createAssistantContract(changed.request).answer(history, [item]);
  assert.match(calls[0], /models\/gemini-3\.1-flash-lite:generateContent$/);
  assert.match(calls[1], /models\/gemini-3\.5-flash-lite:generateContent$/);
  assert.equal(calls.length, 2);
});

test("OpenAI simulado usa Responses API y el mismo contrato con JSON Schema estricto", async () => {
  const expected = {
    ...selection,
    questionId: null,
    check: null,
    entries: [{ ...selection.entries[0], warnings: null, result: null }],
  };
  const adapter = config({ AI_PROVIDER: "openai", AI_MODEL: "gpt-4.1-mini", AI_ALLOW_PAID: "true", OPENAI_API_KEY: "ficticia" },
    async (url, options) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      assert.equal(options.headers.Authorization, "Bearer ficticia");
      const body = JSON.parse(options.body);
      assert.equal(body.model, "gpt-4.1-mini");
      assert.equal(body.store, false);
      assert.equal(body.max_output_tokens, 512);
      assert.equal(body.tools, undefined);
      assert.equal(body.text.format.strict, true);
      assert.equal(body.text.format.type, "json_schema");
      assert.deepEqual(JSON.parse(body.input), { history, candidates: [providerItem] });
      const { schema } = body.text.format;
      assert.deepEqual(schema.required, ["kind", "questionId", "check", "entries"]);
      assert.deepEqual(schema.properties.questionId.type, ["string", "null"]);
      assert.equal(schema.properties.entries.items.additionalProperties, false);
      assert.deepEqual(schema.properties.entries.items.required, ["id", "checks", "warnings", "result"]);
      return openai(expected);
    });
  assert.deepEqual(await createAssistantContract(adapter.request).answer(history, [item]), expected);
});

test("rechaza configuraciones desconocidas, credenciales ausentes y OpenAI en modalidad gratuita", () => {
  for (const [env, error] of [
    [{ AI_PROVIDER: "constructor" }, "provider_configuration"],
    [{ AI_MODEL: "https://example.test/" }, "provider_configuration"],
    [{ AI_ALLOW_PAID: "TRUE" }, "provider_configuration"],
    [{ AI_PROVIDER: "openai", AI_MODEL: "gemini-3.1-flash-lite" }, "provider_configuration"],
    [{ AI_PROVIDER: "openai", AI_MODEL: "gpt-4.1-mini" }, "provider_paid_disabled"],
    [{ AI_PROVIDER: "openai", AI_MODEL: "gpt-4.1-mini", AI_ALLOW_PAID: "true" }, "provider_credentials_missing"],
    [{ GEMINI_API_KEY: "   " }, "provider_credentials_missing"],
  ]) assert.throws(() => config(env, () => assert.fail("Sin llamadas al proveedor")), { message: error });
});

const origin = "https://trodebac143.github.io";
const user = { id: "ficticio", role: "authenticated", is_anonymous: false, app_metadata: { base_operativa_ia: true } };
function request(payload, token = "autorizado") {
  return new Request("https://example.test/consultar-fichas", {
    method: "POST",
    headers: { origin, "Content-Type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify(payload),
  });
}

function handler(env, fetcher, { log = () => {}, ...overrides } = {}) {
  const provider = () => config(env, fetcher);
  return createHandler({
    origins: [origin], catalog: [item], knowledge: [item], log, providerStatus: () => provider().status,
    authorize: (token) => ({ autorizado: user, anonimo: { ...user, is_anonymous: true },
      denegado: { ...user, app_metadata: {} } })[token],
    ...createAssistantContract((input) => provider().request(input)),
    ...overrides,
  });
}

test("el estado del modelo exige autorización y no llama al proveedor", async () => {
  const service = handler({ GEMINI_API_KEY: "clave-ficticia" }, () => assert.fail("Estado sin consumo"));
  const body = { operation: "provider_status", provider: "openai", model: "arbitrario" };
  for (const [token, expected] of [["", 401], ["anonimo", 401], ["denegado", 403]]) {
    assert.equal((await service(request(body, token))).status, expected);
  }
  const response = await service(request(body));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), { provider: "gemini", model: "gemini-3.1-flash-lite", allowPaid: false });
});

test("ambos adaptadores comparten la validación de referencias y el contrato HTTP publicado", async () => {
  for (const [env, respond] of [[{ GEMINI_API_KEY: "ficticia" }, gemini],
    [{ AI_PROVIDER: "openai", AI_MODEL: "gpt-4.1-mini", AI_ALLOW_PAID: "true", OPENAI_API_KEY: "ficticia" }, openai]]) {
    const service = (value) => handler(env, () => respond(value));
    const query = { history, provider: "forzado-desde-cliente", model: "https://example.test" };
    const accepted = await service(selection)(request(query));
    assert.deepEqual(await accepted.json(), { kind: "guided", matches: [{ id: item.id, points: item.checks }] });
    const invented = await service({ kind: "answer", entries: [{ id: "ART-999" }] })(request(query));
    assert.equal(invented.status, 200);
    const fallback = await invented.json();
    assert.equal(fallback.kind, "catalog");
    assert.deepEqual(fallback.ids, [item.id]);
    assert.match(fallback.requestId, /^[a-f0-9-]{36}$/);
    const legacy = await service({ kind: "matches", ids: [item.id] })(request({ turns: [history[0].user] }));
    assert.deepEqual(await legacy.json(), { kind: "matches", ids: [item.id] });
  }
});

test("los fallos conservan diagnóstico acotado y activan el catálogo sin reintentos", async () => {
  const geminiEnv = { GEMINI_API_KEY: "ficticia" };
  const openaiEnv = { AI_PROVIDER: "openai", AI_MODEL: "gpt-4.1-mini", AI_ALLOW_PAID: "true", OPENAI_API_KEY: "ficticia" };
  for (const [env, reply, code, upstreamStatus, callsExpected = 1] of [
    [{}, () => assert.fail("Sin credenciales"), "provider_credentials_missing", undefined, 0],
    [geminiEnv, () => new Response("secreto-interno-ficticio", { status: 429 }), "provider_quota", 429],
    [geminiEnv, () => new Response("secreto-interno-ficticio", { status: 400 }), "provider_request_rejected", 400],
    [geminiEnv, () => new Response(null, { status: 403 }), "provider_auth", 403],
    [geminiEnv, () => new Response(null, { status: 404 }), "provider_model_unavailable", 404],
    [geminiEnv, () => new Response(null, { status: 503 }), "provider_upstream", 503],
    [geminiEnv, () => new Response("inválido"), "provider_invalid_envelope"],
    [geminiEnv, () => Response.json({ candidates: [{ finishReason: "MAX_TOKENS" }] }), "provider_truncated"],
    [geminiEnv, () => Response.json({ promptFeedback: { blockReason: "SAFETY" } }), "provider_blocked"],
    [geminiEnv, () => Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{" }] } }] }), "provider_invalid_json"],
    [geminiEnv, () => { throw new DOMException("secreto-interno-ficticio", "TimeoutError"); }, "provider_timeout"],
    [openaiEnv, () => Response.json({ status: "incomplete" }), "provider_incomplete"],
    [openaiEnv, () => Response.json({ status: "completed", output: [{
      role: "assistant", type: "message", content: [{ type: "refusal", refusal: "ficticio" }],
    }] }), "provider_blocked"],
    [geminiEnv, () => { throw new Error("secreto-interno-ficticio"); }, "provider_network"],
  ]) {
    let calls = 0;
    const logs = [];
    const service = handler(env, () => { calls++; return reply(); }, { log: (event) => logs.push(JSON.parse(event)) });
    const response = await service(request({ history }));
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result, { kind: "catalog", ids: [item.id], requestId: result.requestId });
    assert.deepEqual(logs, [{ event: "consultar_fichas", stage: "provider", requestId: result.requestId, code,
      ...(upstreamStatus && { upstreamStatus }) }]);
    assert.equal(calls, callsExpected);
  }
});

test("una salida JSON con tipos inválidos se distingue de una abstención válida", async () => {
  const env = { GEMINI_API_KEY: "ficticia" };
  const broken = await handler(env, () => gemini({ kind: "answer", entries: "incorrecto" }))(request({ history }));
  assert.equal((await broken.json()).kind, "catalog");
  const none = await handler(env, () => gemini({ kind: "none" }))(request({ history }));
  assert.deepEqual(await none.json(), { kind: "none" });
});

test("una ficha o aclaración inválida conserva las fichas y los puntos válidos", async () => {
  const other = { ...item, id: "TR-SOA-OP-001", title: "Circula sin seguro", category: "seguro", keywords: ["seguro"],
    checks: ["Consulta oficial del seguro."], result: "Resultado normativo publicado." };
  const logs = [];
  const response = await handler({ GEMINI_API_KEY: "ficticia" }, () => gemini({
    kind: "clarify", questionId: "ART-999", check: 300, entries: [
      { id: "ART-999", result: true },
      { id: item.id, checks: [0, 40], result: "texto no permitido" },
      { id: other.id, result: true, checks: [0] },
      { id: other.id, checks: [0] },
    ],
  }), { knowledge: [item, other], log: (event) => logs.push(JSON.parse(event)) })(request({
    history: [{ user: "Circula sin seguro y con la ITV vencida." }],
  }));
  assert.deepEqual(await response.json(), {
    kind: "guided", partial: true, matches: [
      { id: item.id, points: item.checks },
      { id: other.id, points: other.checks },
    ],
  });
  assert.equal(logs[0].code, "provider_partial_selection");
});

test("retiene la aclaración pero omite el resultado de su materia y de una ficha condicional", async () => {
  const other = { ...item, id: "TR-SOA-OP-001", title: "Circula sin seguro", category: "seguro", keywords: ["seguro"],
    checks: ["Consulta oficial del seguro."], result: "Resultado normativo publicado.", conditional: true };
  const first = { ...item, result: "Resultado requiere aclaración." };
  const response = await handler({ GEMINI_API_KEY: "ficticia" }, () => gemini({
    kind: "clarify", questionId: first.id, check: 0, entries: [
      { id: first.id, result: true, checks: [0] }, { id: other.id, result: true, checks: [0] },
    ],
  }), { knowledge: [first, other] })(request({ history: [{ user: "Circula sin seguro y con la ITV vencida." }] }));
  assert.deepEqual(await response.json(), {
    kind: "guided", matches: [{ id: first.id, points: first.checks }, { id: other.id, points: other.checks }],
    question: `Para precisar el supuesto, ¿qué has comprobado en este punto? ${first.checks[0]}`,
  });
});

test("la búsqueda no concede acceso y el límite local no se confunde con la cuota de Gemini", async () => {
  const service = handler({ GEMINI_API_KEY: "ficticia" }, () => new Response(null, { status: 429 }));
  assert.equal((await service(request({ history }, ""))).status, 401);
  assert.equal((await service(request({ history }, "denegado"))).status, 403);
  assert.equal((await (await service(request({ history }))).json()).kind, "catalog");
  const limited = await service(request({ history }));
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), { error: "rate_limit" });
});

test("si falla la recuperación dinámica, usa el índice empaquetado con el mismo contrato", async () => {
  const logs = [];
  const service = handler({ GEMINI_API_KEY: "ficticia" }, () => gemini(selection), {
    retrieve: () => { throw new Error("datos-internos"); },
    log: (event) => logs.push(JSON.parse(event)),
  });
  const reply = await service(request({ history }));
  assert.deepEqual(await reply.json(), { kind: "guided", matches: [{ id: item.id, points: item.checks }] });
  assert.deepEqual(logs.map(({ stage, code }) => ({ stage, code })), [{ stage: "retrieval", code: "catalog_retrieval_failed" }]);
});

test("una actualización de Pages inválida registra el motivo y conserva el catálogo local", async () => {
  const { cachedRetriever } = await import("../supabase/functions/consultar-fichas/retrieval.mjs");
  const logs = [];
  let requests = 0;
  const retrieve = cachedRetriever([item], {
    url: "https://example.test/catalog.json",
    fetcher: async () => {
      requests++;
      return Response.json({ knowledge: [{ ...item, result: { private: "contenido-ficticio" } }] });
    },
    log: (event) => logs.push(JSON.parse(event)),
  });
  const result = await Promise.all([retrieve(history), retrieve(history)]);
  assert.deepEqual(result, [[item], [item]]);
  assert.equal(requests, 1);
  assert.deepEqual(logs, [{ event: "consultar_fichas", stage: "catalog_refresh", code: "catalog_invalid_index" }]);
});
