import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadChatbot } from "../scripts/empacar-chatbot.mjs";

const { answerChatbot, acceptsMessage } = await loadChatbot();
const { createChatbotHandler } = await loadChatbot("lib/chatbot/endpoint.ts");

const animal = JSON.parse(await readFile(new URL("../contenido/animales/casos/AN-OP-001.json", import.meta.url), "utf8"));
const message = "Una patrulla ficticia pasa el lector a un perro y no encuentra el chip.";
const record = (text, id = animal.id, quote = animal.que_comprobar[0]) => ({ text, evidence: [{ id, quote }] });
const draft = (paragraphs, question = "", tool = { name: "", facts: [] }) => ({ status: "respondida", paragraphs, question, tool });
const legal = record("El siguiente paso es comprobar si el lector detecta el microchip.");

test("la generación conserva prosa respaldada y descarta unidades, citas y cifras ajenas", async () => {
  const turn = await answerChatbot(async ({ name, input }) => {
    if (name === "chatbot_draft") return draft([
      legal,
      record("Existe una sanción de 7654 euros."),
      record("La identificación telemática excluye cualquier traslado a dependencias."),
      record("Este párrafo no debe llegar al usuario.", "UNIDAD-INEXISTENTE"),
    ]);
    assert.equal(name, "chatbot_review");
    assert.equal(input.candidates.length, 1);
    assert.deepEqual(input.documents.map(({ id }) => id), [animal.id]);
    return { accepted: [0], questionSupported: false };
  }, "selectivo", message);
  assert.match(turn.reply.answer, /lector detecta el microchip/);
  assert.doesNotMatch(turn.reply.answer, /7654|no debe llegar/);
  assert.ok(turn.reply.sources.some(({ id }) => animal.fuentes.includes(id)));
});

test("el núcleo se abstiene si falla la comprobación de apoyo semántico", async () => {
  const turn = await answerChatbot(async ({ name }) => name === "chatbot_draft"
    ? draft([record("Que falte un chip acredita por sí solo todos los hechos necesarios.")])
    : { accepted: [], questionSupported: false }, "bloques", message);
  assert.equal(turn.reply.status, "abstencion");
  assert.doesNotMatch(turn.reply.answer, /acredita por sí solo/);
});

test("el cálculo se muestra con valores del motor y sin aceptar un número propuesto por Gemini", async () => {
  const reading = "Lectura del ticket de alcoholemia: 0,68 mg/L. Etilómetro en servicio con verificación periódica.";
  const turn = await answerChatbot(() => Promise.resolve(draft([], "", {
    name: "calcular_alcoholemia",
    facts: [
      { field: "lectura", value: "0,68", evidence: "0,68 mg/L" },
      { field: "modo", value: "servicio_periodica", evidence: "verificación periódica" },
    ],
  })), "selectivo", reading);
  assert.equal(turn.diagnostics.toolStatus, "resuelto");
  assert.match(turn.reply.answer, /0[.,]629\b/);
  assert.doesNotMatch(turn.reply.answer, /denuncia|delito|multa/i);
});

test("el endpoint verifica origen, permiso, cursor, cuenta, estrategia, tamaño y datos identificativos", async () => {
  const origin = "http://localhost:3000";
  let now = 0;
  let calls = 0;
  const handler = createChatbotHandler({ origins: [origin], now: () => now, version: "ensayo", secret: "firma-ficticia",
    provider: async () => { calls++; return { status: "abstencion", paragraphs: [], question: "", tool: { name: "", facts: [] } }; },
    authorize: (token) => ({ id: token, role: "authenticated", is_anonymous: false,
      app_metadata: { base_operativa_ia: token.startsWith("piloto") } }),
  });
  const request = (token, input = { strategy: "selectivo", message }, caller = origin) => new Request("http://mock.test/", {
    method: "POST", headers: { origin: caller, Authorization: token ? "Bearer " + token : "", "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  assert.equal((await handler(request(null))).status, 401);
  assert.equal((await handler(request("visitante"))).status, 403);
  assert.equal((await handler(request("piloto1", undefined, "http://elsewhere.test"))).status, 403);
  assert.equal((await handler(request("piloto1", { strategy: "selectivo", message: "x".repeat(22000) }))).status, 400);
  assert.equal((await handler(request("piloto1", { strategy: "selectivo", message: "Correo persona@ejemplo.invalid" }))).status, 400);
  assert.equal(calls, 0);
  const response = await handler(request("piloto1"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const { cursor } = await response.json();
  assert.ok(cursor);
  assert.equal((await handler(request("piloto1"))).status, 429);
  now = 4000;
  assert.equal((await handler(request("piloto2", { strategy: "selectivo", message, cursor }))).status, 409);
  assert.equal((await handler(request("piloto1", { strategy: "bloques", message, cursor }))).status, 409);
  assert.equal((await handler(request("piloto1", { strategy: "selectivo", message, cursor: "X" + cursor }))).status, 409);
  assert.equal((await handler(request("piloto1", { strategy: "selectivo", message, cursor }))).status, 200);
  now = 3_600_001;
  assert.equal((await handler(request("piloto1", { strategy: "selectivo", message, cursor }))).status, 409);
  assert.equal(calls, 2);
  assert.equal(acceptsMessage("Medición ficticia 0,68 mg/L."), true);
});
