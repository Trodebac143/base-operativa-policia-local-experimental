import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createAssistantContract } from "../supabase/functions/consultar-fichas/assistant-contract.mjs";
import { createHandler } from "../supabase/functions/consultar-fichas/core.mjs";
import { configuredProvider } from "../supabase/functions/consultar-fichas/provider.mjs";

const battery = JSON.parse(await readFile(new URL("consultas-ficticias.json", import.meta.url), "utf8"));
const history = [{ user: battery.find(({ id }) => id === "itv-directa").mensajes[0] }];
const item = {
  id: "TR-ITV-OP-001", title: "ITV vencida — circulando", category: "itv", categoryTitle: "ITV",
  keywords: ["itv"], checks: ["Circulación efectiva del vehículo."], warnings: [],
};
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
    assert.equal(body.generationConfig.responseSchema.properties.entries.items.type, "OBJECT");
    assert.equal(body.tools, undefined);
    assert.deepEqual(JSON.parse(body.contents[0].parts[0].text), { history, candidates: [item] });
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
      assert.deepEqual(JSON.parse(body.input), { history, candidates: [item] });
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

function handler(env, fetcher) {
  const provider = () => config(env, fetcher);
  return createHandler({
    origins: [origin], catalog: [item], knowledge: [item], providerStatus: () => provider().status,
    authorize: (token) => ({ autorizado: user, anonimo: { ...user, is_anonymous: true },
      denegado: { ...user, app_metadata: {} } })[token],
    ...createAssistantContract((input) => provider().request(input)),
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
    assert.equal(invented.status, 502);
    assert.deepEqual(await invented.json(), { error: "assistant_unavailable" });
    const legacy = await service({ kind: "matches", ids: [item.id] })(request({ turns: [history[0].user] }));
    assert.deepEqual(await legacy.json(), { kind: "matches", ids: [item.id] });
  }
});

test("cuota, configuración, rechazo e interrupción conservan errores acotados, sin reintentos", async () => {
  const geminiEnv = { GEMINI_API_KEY: "ficticia" };
  const openaiEnv = { AI_PROVIDER: "openai", AI_MODEL: "gpt-4.1-mini", AI_ALLOW_PAID: "true", OPENAI_API_KEY: "ficticia" };
  for (const [env, reply, status, error, callsExpected] of [
    [{}, () => assert.fail("Sin credenciales"), 503, "assistant_configuration", 0],
    [geminiEnv, () => new Response(null, { status: 429 }), 429, "provider_quota", 1],
    [openaiEnv, () => new Response(null, { status: 429 }), 429, "provider_quota", 1],
    [openaiEnv, () => Response.json({ status: "incomplete" }), 502, "assistant_unavailable", 1],
    [openaiEnv, () => Response.json({ status: "completed", output: [{
      role: "assistant", type: "message", content: [{ type: "refusal", refusal: "ficticio" }],
    }] }), 502, "assistant_unavailable", 1],
    [geminiEnv, () => { throw new Error("secreto-interno-ficticio"); }, 502, "assistant_unavailable", 1],
  ]) {
    let calls = 0;
    const service = handler(env, () => { calls++; return reply(); });
    const response = await service(request({ history }));
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), { error });
    assert.equal(calls, callsExpected);
  }
});

test("una salida JSON con tipos inválidos se distingue de una abstención válida", async () => {
  const env = { GEMINI_API_KEY: "ficticia" };
  const broken = await handler(env, () => gemini({ kind: "answer", entries: "incorrecto" }))(request({ history }));
  assert.equal(broken.status, 502);
  const none = await handler(env, () => gemini({ kind: "none" }))(request({ history }));
  assert.deepEqual(await none.json(), { kind: "none" });
});
