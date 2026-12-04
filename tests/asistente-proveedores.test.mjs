import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { configuredProvider } from "../supabase/functions/consultar-fichas/provider.mjs";
import { createHandler } from "../supabase/functions/consultar-fichas/core.mjs";

const origin = "https://trodebac143.github.io";
const member = { id: "piloto-ficticio", role: "authenticated", is_anonymous: false,
  app_metadata: { base_operativa_ia: true } };

test("Gemini 3.1 Flash-Lite es el proveedor predeterminado y OpenAI sigue bloqueado sin permiso de pago", () => {
  const provider = configuredProvider((name) => ({ GEMINI_API_KEY: "ficticia" })[name]);
  assert.deepEqual(provider.status, { provider: "gemini", model: "gemini-3.1-flash-lite", allowPaid: false });
  assert.throws(() => configuredProvider((name) => ({ AI_PROVIDER: "openai", AI_MODEL: "gpt-4.1-mini",
    OPENAI_API_KEY: "ficticia" })[name]), { message: "provider_paid_disabled" });
  assert.throws(() => configuredProvider((name) => ({ AI_PROVIDER: "gemini", AI_MODEL: "otro",
    GEMINI_API_KEY: "ficticia" })[name]), { message: "provider_configuration" });
});

test("el estado del proveedor requiere sesión y autorización y no muestra credenciales", async () => {
  let providerCalls = 0;
  const handler = createHandler({ origins: [origin], catalog: [], knowledge: [],
    authorize: (token) => token === "piloto" ? member : token === "sin-permiso"
      ? { ...member, app_metadata: {} } : null,
    providerStatus: () => { providerCalls++; return { provider: "gemini", model: "gemini-3.1-flash-lite", allowPaid: false }; },
  });
  const request = (token, from = origin) => new Request("https://example.test/functions/v1/consultar-fichas", {
    method: "POST", headers: { origin: from, "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ operation: "provider_status" }),
  });
  assert.equal((await handler(request(null))).status, 401);
  assert.equal((await handler(request("sin-permiso"))).status, 403);
  assert.equal((await handler(request("piloto", "https://ajeno.example"))).status, 403);
  assert.equal(providerCalls, 0);
  const response = await handler(request("piloto"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { provider: "gemini", model: "gemini-3.1-flash-lite", allowPaid: false });
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
});

test("el vocabulario empaquetado coincide con el de la interfaz publicada", async () => {
  await import("../scripts/empacar-asistente.mjs");
  const source = await readFile(new URL("../data/assistant-topics.mjs", import.meta.url), "utf8");
  const edge = await readFile(new URL("../work/asistente/assistant-topics.mjs", import.meta.url), "utf8");
  assert.equal(edge, source);
});
