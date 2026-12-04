import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { operationalToolSearchEntries } from "../data/operational-tools.ts";
import { conversationReply, createTopicIndex, hasPilotAccess, planConsultation } from "../lib/assistant-conversation.mjs";
import { buildKnowledge } from "../scripts/construir-indice-asistente.mjs";
import { createRetriever } from "../supabase/functions/consultar-fichas/retrieval.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8").then(JSON.parse);
const [modules, categories, cases] = await Promise.all([
  read("../contenido/estructura/modulos.json"),
  read("../contenido/estructura/categorias.json"),
  read("../contenido/_generado/casos.json"),
]);
const index = createTopicIndex({ modules, categories, cases, tools: operationalToolSearchEntries });
const plan = (text, previous) => planConsultation(index, text, previous);
const after = ({ context, fallback }) => ({ ...context, asked: [...context.asked, fallback.question] });

const shortQueries = [
  ["venta", "needs_facts", ["policia_administrativa_venta_no_sedentaria"], /mercado/],
  ["perro", "needs_facts", ["animales"], /animal/],
  ["ruidos", "needs_facts", ["policia_administrativa_convivencia"], /hora/],
  ["seguro", "ambiguous", ["seguridad_vial_seguro", "animales_ppp"], /vehículo.*perro/],
  ["ITV", "needs_facts", ["seguridad_vial_itv"], /estado de la ITV/],
  ["patinete", "needs_facts", ["seguridad_vial_vmp"], /patinete/],
  ["terraza", "needs_facts", ["policia_administrativa_terrazas"], /hostelería/],
  ["obras", "ambiguous", ["policia_administrativa_urbanismo", "policia_administrativa_convivencia"], /licencia.*horario/],
];

for (const [query, kind, ids, question] of shortQueries) {
  test(`«${query}» abre una aclaración sin llamar al modelo`, () => {
    const result = plan(query);
    assert.equal(result.useModel, false);
    assert.equal(result.fallback.kind, kind);
    assert.deepEqual(result.context.ids, ids);
    assert.match(result.fallback.question, question);
    assert.equal("matches" in result.fallback, false);
  });
}

test("recupera nombres editoriales, coloquialismos, plurales y siglas", () => {
  for (const [text, id] of [
    ["¿Y lo de los mercadillos?", "policia_administrativa_venta_no_sedentaria"],
    ["V.N.S.", "policia_administrativa_venta_no_sedentaria"],
    ["top manta", "policia_administrativa_venta_no_sedentaria"],
    ["la bulla", "policia_administrativa_convivencia"],
    ["I.T.V.", "seguridad_vial_itv"],
    ["S O A", "seguridad_vial_seguro"],
    ["patín eléctrico", "seguridad_vial_vmp"],
    ["caca de perro", "animales_convivencia"],
    ["Seguridad Pública", "seguridad_publica"],
    ["agresiones sexuales", "seguridad_publica_agresiones_sexuales"],
    ["inspección de establecimientos públicos", "policia_administrativa_establecimientos_actividades"],
  ]) assert.ok(plan(text).context.ids.includes(id), text);
  for (const category of categories.filter(({ activo }) => activo)) {
    assert.ok(plan(category.nombre).context.ids.includes(category.id), category.id);
  }
  for (const item of cases.filter(({ estado }) => estado === "validado")) {
    assert.ok(plan(item.titulo).context.ids.includes(item.categoria), item.id);
  }
});

test("solo incorpora fichas validadas y materias activas", () => {
  const sample = createTopicIndex({ modules, categories, cases: [{
    categoria: "seguridad_vial_itv", titulo: "Administración de aeronaves", palabras_clave: ["aeronave"], estado: "borrador",
  }], tools: [{ categoria: "inactiva", titulo: "Navegación marítima", sinonimos: ["barco"] }] });
  for (const word of ["aeronave", "barco"]) assert.equal(planConsultation(sample, word).fallback.kind, "none");
});

test("la consulta conserva materia, recoge hechos y admite una rectificación", () => {
  const first = plan("ITV");
  const second = plan("caducada", after(first));
  assert.equal(second.continued, true);
  assert.equal(second.useModel, false);
  assert.deepEqual(second.context.ids, first.context.ids);
  assert.match(second.fallback.question, /circulando o estacionado/);
  assert.equal(plan("ITV vencida, vehículo parado").useModel, false);
  const third = plan("estacionado", after(second));
  assert.equal(third.useModel, true);
  assert.deepEqual(third.context.ids, first.context.ids);
  assert.equal(plan("Rectifico: circulaba", third.context).useModel, true);
  const answered = { kind: "guided", matches: [{ id: "TR-ITV-OP-002", points: [] }] };
  assert.equal(conversationReply(third, answered), answered);
  const abstention = conversationReply(third, { kind: "none" });
  assert.equal(abstention.kind, "needs_facts");
  assert.ok(abstention.question && !third.context.asked.includes(abstention.question));
  assert.equal(conversationReply(third, { kind: "clarify", question: second.fallback.question }), abstention);
});

test("una elección acota la ambigüedad y un tema nuevo no arrastra el historial", () => {
  const ambiguous = plan("seguro");
  const narrowed = plan("un coche", after(ambiguous));
  assert.equal(narrowed.continued, true);
  assert.equal(narrowed.useModel, false);
  assert.deepEqual(narrowed.context.ids, ["seguridad_vial_seguro"]);
  assert.match(narrowed.fallback.question, /circulando o estacionado/);
  assert.equal(plan("ITV o seguro").fallback.kind, "ambiguous");
  assert.equal(plan("ruido", after(plan("obras"))).fallback.kind, "needs_facts");
  const changed = plan("terraza", after(narrowed));
  assert.equal(changed.continued, false);
  assert.deepEqual(changed.context.ids, ["policia_administrativa_terrazas"]);
  assert.equal(plan("¿Cómo hago un bizcocho?", after(changed)).fallback.kind, "none");
  assert.equal(plan("gracias", after(changed)).useModel, false);
});

test("una consulta suficientemente concreta pasa por la recuperación de fichas original", () => {
  const retrieve = createRetriever(buildKnowledge(cases, categories).knowledge);
  for (const [query, expected] of [
    ["El coche circulaba con la ITV pasada y sin seguro", ["TR-ITV-OP-001", "TR-SOA-OP-001"]],
    ["Un turismo circulaba con la ITV vencida", ["TR-ITV-OP-001"]],
    ["Turismo circulando sin seguro", ["TR-SOA-OP-001"]],
    ["En un puesto del mercadillo venden fuera del horario autorizado", ["VNS-OP-004"]],
  ]) {
    const turn = plan(query);
    assert.equal(turn.useModel, true, query);
    const results = retrieve([{ user: query }]);
    for (const id of expected) assert.ok(results.some((entry) => entry.id === id), `${query} → ${id}`);
  }
});

test("una consulta sin relación se distingue del supuesto reconocido sin hechos", () => {
  for (const request of ["bizcocho", "cómo hago un bizcocho", "seguro que puedes darme una receta", "astronomía"]) {
    const result = plan(request);
    assert.equal(result.fallback.kind, "none");
    assert.equal(result.useModel, false);
  }
});

test("la respuesta local exige sesión autenticada y permiso en los metadatos de aplicación", () => {
  const pilot = { id: "ficticio", role: "authenticated", is_anonymous: false, app_metadata: { base_operativa_ia: true } };
  assert.equal(hasPilotAccess(pilot), true);
  assert.equal(hasPilotAccess(null), false);
  assert.equal(hasPilotAccess({ ...pilot, is_anonymous: true }), false);
  assert.equal(hasPilotAccess({ ...pilot, role: "anon" }), false);
  assert.equal(hasPilotAccess({ ...pilot, app_metadata: {}, user_metadata: pilot.app_metadata }), false);
});
