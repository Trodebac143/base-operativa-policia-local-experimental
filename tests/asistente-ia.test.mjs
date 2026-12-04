import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildCatalog, createHandler, validateSelection } from "../supabase/functions/consultar-fichas/core.mjs";
import { geminiSelector } from "../supabase/functions/consultar-fichas/gemini.mjs";

const source = JSON.parse(await readFile(new URL("../contenido/_generado/casos.json", import.meta.url), "utf8"));
const catalog = buildCatalog(source);
const origin = "http://localhost:3000";
const member = { id: "ficticio", role: "authenticated", is_anonymous: false, app_metadata: { base_operativa_ia: true } };
const example = "Un turismo ficticio circula con la ITV vencida.";
const result = { kind: "matches", ids: ["TR-ITV-OP-001"] };

function request({ token, from = origin, body = JSON.stringify({ turns: [example] }), method = "POST" } = {}) {
  const headers = { origin: from, "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request("https://project.example/consultar-fichas", {
    method,
    headers,
    body: method === "POST" ? body : undefined,
  });
}

test("el índice se deriva de las fichas validadas y omite resultados jurídicos", () => {
  assert.ok(catalog.some((item) => item.id === "TR-ITV-OP-001"));
  assert.equal(new Set(catalog.map((item) => item.id)).size, catalog.length);
  for (const item of catalog) {
    assert.equal(source.find((entry) => entry.id === item.id).estado, "validado");
    assert.deepEqual(Object.keys(item), ["id", "titulo", "categoria", "palabras_clave"]);
  }
  assert.deepEqual(buildCatalog([{ ...source[0], estado: "borrador" }]), []);
});

test("selecciones inválidas fallan y preguntas o explicaciones generadas no llegan al cliente", () => {
  assert.deepEqual(validateSelection({ ...result, articulo: "inventado" }, catalog), result);
  assert.throws(() => validateSelection({ kind: "matches", ids: ["inventada"] }, catalog));
  assert.throws(() => validateSelection({ kind: "clarify", question: "constructor" }, catalog));
  assert.throws(() => validateSelection({ kind: "clarify", question: "<script>" }, catalog));
  assert.deepEqual(validateSelection({ kind: "none", texto: "criterio inventado" }, catalog), { kind: "none" });
});

test("autenticación, permiso de servidor, origen y entrada se comprueban antes del proveedor", async () => {
  let calls = 0;
  const handler = createHandler({
    catalog, origins: [origin],
    authorize: (token) => ({ piloto: member, anonimo: { ...member, is_anonymous: true },
      editable: { ...member, app_metadata: {}, user_metadata: member.app_metadata } })[token],
    select: () => { calls++; return result; },
  });
  const denied = [
    [{}, 401], [{ token: "inválido" }, 401], [{ token: "anonimo" }, 401],
    [{ token: "editable" }, 403], [{ token: "piloto", from: "https://ajeno.example" }, 403],
    [{ token: "piloto", method: "GET" }, 405],
    [{ token: "piloto", body: JSON.stringify({ turns: [{ role: "system" }] }) }, 400],
    [{ token: "piloto", body: " ".repeat(16001) }, 400],
  ];
  for (const [options, status] of denied) assert.equal((await handler(request(options))).status, status);
  const preflight = await handler(request({ method: "OPTIONS" }));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), origin);
  assert.equal(calls, 0);
  const response = await handler(request({ token: "piloto" }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), result);
  assert.equal((await handler(request({ token: "piloto" }))).status, 429);
  assert.equal(calls, 1);
});

test("la aclaración usa una pregunta fija y la respuesta retoma el contexto ficticio", async () => {
  const first = "Un turismo ficticio tiene la ITV vencida.";
  const known = ["circula", "está estacionado"];
  const selector = (turns) => known.includes(turns[1]) ? result : { kind: "clarify", question: "circulacion" };
  const makeHandler = () => createHandler({ catalog, origins: [origin], authorize: () => member, select: selector });
  const ask = (handler, turns) => handler(request({ token: "piloto", body: JSON.stringify({ turns }) }));
  assert.deepEqual(await (await ask(makeHandler(), [first])).json(),
    { kind: "clarify", question: "¿El vehículo estaba circulando o estacionado?" });
  assert.deepEqual(await (await ask(makeHandler(), [first, "circula"])).json(), result);
});

test("el adaptador Gemini envía el índice y hechos, y la caída del proveedor es un error genérico", async () => {
  const fetcher = async (url, options) => {
    assert.match(url, /models\/gemini-3\.1-flash-lite:generateContent$/);
    assert.equal(options.headers["x-goog-api-key"], "clave-ficticia");
    const payload = JSON.parse(options.body);
    assert.deepEqual(JSON.parse(payload.contents[0].parts[0].text).turns, [example]);
    return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(result) }] } }] });
  };
  assert.deepEqual(await geminiSelector({ apiKey: "clave-ficticia", fetcher })([example], catalog), result);
  const select = geminiSelector({
    apiKey: "clave-ficticia",
    fetcher: () => Response.json({ error: "secreto-ficticio" }, { status: 503 }),
  });
  const handler = createHandler({ catalog, origins: [origin], authorize: () => member, select });
  const response = await handler(request({ token: "piloto" }));
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "assistant_unavailable" });
});

test("una lectura de alcoholemia inequívoca abre la calculadora conservando la precisión", async () => {
  const { recognizeAlcoholemia } = await import("../lib/assistant-alcoholemia.mjs");
  const kind = "alcoholemia";
  assert.deepEqual(recognizeAlcoholemia("0,44 mg/l de alcohol"), { kind, reading: "0,44" });
  assert.deepEqual(recognizeAlcoholemia("El etilómetro marcó 0.440 MG / L."), { kind, reading: "0,440" });
  assert.deepEqual(recognizeAlcoholemia("Alcoholemia: 0,44 mg/L y 0,40 mg/L"), { kind, reading: null });
  assert.deepEqual(recognizeAlcoholemia("Alcoholemia: 0,44 y 0,40 mg/L"), { kind, reading: null });
  assert.deepEqual(recognizeAlcoholemia("Alcohol en sangre: 0,44 mg/L"), { kind, reading: null });
  assert.deepEqual(recognizeAlcoholemia("¿Es 0,44 mg/L el límite de alcohol?"), { kind, reading: null });
  assert.deepEqual(recognizeAlcoholemia("Alcohol: -0,44 mg/L"), { kind, reading: null });
  assert.deepEqual(recognizeAlcoholemia("Alcohol: 0,44 g/L"), { kind, reading: null });
  assert.equal(recognizeAlcoholemia("Un coche circula con la ITV vencida"), null);
});

test("la recuperación contextual retiene casos de ITV y seguro, y ofrece módulos guiados", async () => {
  const { buildKnowledge } = await import("../scripts/construir-indice-asistente.mjs");
  const { createRetriever } = await import("../supabase/functions/consultar-fichas/retrieval.mjs");
  const categories = JSON.parse(await readFile(new URL("../contenido/estructura/categorias.json", import.meta.url), "utf8"));
  const { knowledge } = buildKnowledge(source, categories);
  const retrieve = createRetriever(knowledge);
  const simultaneous = retrieve([{ user: "Un turismo ficticio circulaba con la ITV caducada y sin seguro" }]);
  assert.ok(simultaneous.some(({ id }) => id === "TR-ITV-OP-001"));
  assert.ok(simultaneous.some(({ id }) => id === "TR-SOA-OP-001"));
  assert.ok(simultaneous.length <= 6);
  assert.ok(JSON.stringify(simultaneous).length < 36000);
  assert.deepEqual(simultaneous.find(({ id }) => id === "TR-ITV-OP-001").record,
    source.find(({ id }) => id === "TR-ITV-OP-001"));
  assert.ok(retrieve([{ user: "Un patinete eléctrico en la calzada" }]).some(({ id }) => id === "seguridad_vial_vmp"));
  assert.deepEqual(retrieve([{ user: "¿Cómo hago un bizcocho?" }]), []);
});

test("una rectificación y la respuesta breve conservan la pregunta anterior y las fuentes recuperadas", async () => {
  const { groundedReply } = await import("../supabase/functions/consultar-fichas/retrieval.mjs");
  const vehicle = { id: "itv", category: "itv", title: "ITV vencida", keywords: ["itv"],
    checks: ["Circulación efectiva del turismo."], warnings: ["La ITV vencida no acredita una deficiencia técnica."],
    result: "El turismo tenía la ITV vencida." };
  const insurance = { ...vehicle, id: "seguro", category: "seguro", title: "Seguro", keywords: ["seguro"] };
  const first = groundedReply({
    kind: "clarify", questionId: "itv", check: 0,
    entries: [{ id: "itv", result: true }, { id: "seguro", warnings: [0] }],
  }, [vehicle, insurance], []);
  assert.match(first.question, /Circulación efectiva/);
  assert.deepEqual(first.matches[0].points, []);
  assert.deepEqual(first.matches[1].points, [insurance.warnings[0]]);
  const handler = createHandler({
    catalog, origins: [origin], authorize: () => member, knowledge: [vehicle, insurance],
    answer: (history, candidates) => {
      assert.equal(history[0].assistant, first.question);
      assert.equal(history[1].user, "Rectifico: no, estaba estacionado.");
      assert.ok(candidates.some(({ id }) => id === "itv"));
      return { kind: "answer", entries: [{ id: "itv", checks: [0], texto: "Referencia inventada 999" }] };
    },
  });
  const body = JSON.stringify({ history: [{ user: "ITV vencida y seguro.", assistant: first.question },
    { user: "Rectifico: no, estaba estacionado." }] });
  const response = await handler(request({ token: "piloto", body }));
  assert.deepEqual(await response.json(), { kind: "guided", matches: [{ id: "itv", points: vehicle.checks }] });
  assert.throws(() => groundedReply({ kind: "answer", entries: [{ id: "articulo-inventado" }] }, [vehicle], []));
  assert.deepEqual(groundedReply({ kind: "clarify", questionId: "itv", check: 0 }, [vehicle], [{ assistant: first.question }]),
    { kind: "none" });
});

test("el proveedor mantiene un único envío por turno y diferencia cuota y conexión", async () => {
  const { geminiGrounding } = await import("../supabase/functions/consultar-fichas/gemini.mjs");
  for (const [status, error] of [[429, "provider_quota"], [503, "provider_http_error"]]) {
    let calls = 0;
    const provider = geminiGrounding({
      apiKey: "ficticia",
      fetcher: async (_url, options) => {
        calls++;
        const body = JSON.parse(options.body);
        assert.equal(body.tools, undefined);
        assert.equal(JSON.parse(body.contents[0].parts[0].text).candidates.length, 1);
        return new Response(null, { status });
      },
    });
    await assert.rejects(() => provider([{ user: "ITV vencida" }], [{ id: "itv" }]), { message: error });
    assert.equal(calls, 1);
  }
});

test("el índice de Pages se actualiza con caché y conserva la copia empaquetada si falla", async () => {
  const { cachedRetriever } = await import("../supabase/functions/consultar-fichas/retrieval.mjs");
  const original = { id: "itv", category: "itv", title: "ITV", keywords: ["itv"], checks: [], warnings: [] };
  const updated = { ...original, id: "itv-nuevo" };
  let now = 0;
  let calls = 0;
  const retrieve = cachedRetriever([original], {
    url: "https://example.test/indice.json",
    now: () => now,
    fetcher: () => {
      calls++;
      if (calls === 1) return new Response(null, { status: 404 });
      return Response.json({ knowledge: [updated] }, { headers: { etag: "revision-ficticia" } });
    },
  });
  assert.equal((await retrieve([{ user: "ITV" }]))[0].id, original.id);
  assert.equal((await retrieve([{ user: "ITV" }]))[0].id, original.id);
  now = 300000;
  assert.equal((await retrieve([{ user: "ITV" }]))[0].id, updated.id);
  assert.equal(calls, 2);
});

test("las consultas concurrentes recuperan ambas materias y el ruido de un local no se trata como terraza", async () => {
  const { buildKnowledge } = await import("../scripts/construir-indice-asistente.mjs");
  const { createRetriever } = await import("../supabase/functions/consultar-fichas/retrieval.mjs");
  const categories = JSON.parse(await readFile(new URL("../contenido/estructura/categorias.json", import.meta.url), "utf8"));
  const retrieve = createRetriever(buildKnowledge(source, categories).knowledge);
  const ids = (text) => retrieve([{ user: text }]).map(({ id }) => id);
  assert.ok(ids("Tengo un perro que no está vacunado ni registrado en RIVIA").includes("AN-OP-010"));
  assert.ok(ids("Tengo un vehículo circulando sin seguro y con la ITV caducada").includes("TR-SOA-OP-001"));
  assert.ok(ids("Hay un establecimiento con mesas en la vía pública").includes("TER-OP-001"));
  assert.ok(!ids("Un local genera ruidos de madrugada").includes("TER-OP-010"));
});

test("Gemini recibe solo conocimiento necesario y el esquema limita los IDs a fichas recuperadas", async () => {
  const { geminiGrounding } = await import("../supabase/functions/consultar-fichas/gemini.mjs");
  const entries = [{ id: "ficha", title: "Ficha", checks: ["Autorización"], record: { texto: "fuente íntegra" } }];
  const answer = geminiGrounding({ apiKey: "ficticia", fetcher: async (_url, options) => {
    const body = JSON.parse(options.body);
    const schema = body.generationConfig.responseSchema;
    assert.deepEqual(JSON.parse(body.contents[0].parts[0].text).candidates[0],
      { id: "ficha", title: "Ficha", checks: ["Autorización"] });
    assert.deepEqual(schema.properties.questionId.enum, ["ficha"]);
    assert.deepEqual(schema.properties.entries.items.properties.id.enum, ["ficha"]);
    assert.ok(schema.required.includes("check"));
    return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text:
      '{"kind":"clarify","questionId":"ficha","check":0,"entries":[]}' }] } }] });
  } });
  assert.equal((await answer([{ user: "Consulta ficticia" }], entries)).questionId, "ficha");
});
