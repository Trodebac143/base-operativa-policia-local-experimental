import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { buildKnowledgeInventory } from "../scripts/inventariar-asistente.mjs";
import { buildOperationalBundle } from "../scripts/empacar-recorridos.mjs";

const vite = await createServer({ appType: "custom", configFile: false, server: { middlewareMode: true } });
after(() => vite.close());

const { createOperationalTurn, knowledgeVersion } = await import(
  "data:text/javascript;base64," + Buffer.from(await buildOperationalBundle() + "\n//# sourceURL=cobertura.test.bundle.mjs").toString("base64")
);
const testSession = (request) => {
  const turn = createOperationalTurn(request, "secreto-ficticio", knowledgeVersion);
  let cursor;
  return async (message) => {
    const reply = await turn({ protocol: 2, message, cursor }, "piloto-ficticio");
    cursor = reply.cursor;
    return reply;
  };
};
const result = (entities, items = [], ask = "ninguna") => ({
  entities, wording: "completa", unhandled: false, documentary: { items, ask },
});
const select = (id, evidence = []) => ({ id, evidence });
const fact = (field, values, evidence, operation = "aportar") => ({ field, values, evidence, operation });

test("cada unidad operativa tiene destino, evidencia canónica y acceso por su identificador", async () => {
  const inventory = await buildKnowledgeInventory();
  const { prepareGuidance } = await vite.ssrLoadModule("/lib/operational/knowledge/guidance.ts");
  const { categories } = await vite.ssrLoadModule("/data/categories.ts");
  assert.deepEqual(inventory.totales, { total: 154, ejecutable: 9, documental: 145, pendiente: 0 });
  assert.equal(new Set(inventory.unidades.map(({ id }) => id)).size, inventory.totales.total);
  assert.deepEqual(inventory.materias.map(({ id }) => id), categories.filter(({ activo }) => activo).map(({ id }) => id));
  assert.ok(inventory.materias.every(({ total }) => total > 0));
  assert.equal(inventory.materias.find(({ id }) => id.endsWith("_urbanismo")).estado, "plena");
  for (const unit of inventory.unidades) {
    assert.ok(unit.destino.kind && unit.fragmentos, unit.id);
    assert.ok(unit.fuentes.length, unit.id);
    assert.equal(prepareGuidance(unit.id).ranked[0].unit.id, unit.id);
    if (unit.tipo === "ficha") assert.ok(unit.archivoFicha?.endsWith(unit.id + ".json"), unit.id);
  }
  assert.equal(inventory.referencias.filter(({ tipo }) => tipo === "fuente").length, 72);
  assert.equal(inventory.referencias.filter(({ tipo }) => tipo === "documento").length, 9);
  assert.ok(inventory.variantesYApoyo.clasificacionYPena.some(({ pendiente }) => pendiente));
  assert.equal(inventory.variantesYApoyo.arbolesHistoricos.length, 2);
});

function* traditionalAnswers(route, index = 0, answers = {}) {
  const field = route.preguntas[index];
  if (!field) {
    yield answers;
    return;
  }
  if (field.mostrar_si && answers[field.mostrar_si.campo] !== field.mostrar_si.igual) {
    yield* traditionalAnswers(route, index + 1, answers);
    return;
  }
  const options = field.opciones.map(({ valor }) => valor);
  const combinations = field.tipo === "multiple" ? [...options.map((option) => [option]), options.slice(0, 2)] : options;
  for (const value of combinations) yield* traditionalAnswers(route, index + 1, { ...answers, [field.id]: value });
}

test("los cinco adaptadores de Urbanismo coinciden con el motor tradicional para las ramas válidas", async () => {
  const { adapters } = await vite.ssrLoadModule("/lib/operational/engines.ts");
  const { urbanismoData, urbanismoProgress, resolveUrbanismoRoute } = await vite.ssrLoadModule("/data/urbanismo.ts");
  let comparisons = 0;
  for (const route of urbanismoData.rutas) {
    const adapter = adapters.find(({ id }) => id === "urbanismo_" + route.id);
    for (const facts of traditionalAnswers(route)) {
      assert.equal(urbanismoProgress(route.id, facts).canResolve, true);
      const entity = { id: "e1", kind: "aviso_obra", routes: [adapter.id],
        facts: Object.fromEntries(Object.entries(facts).map(([field, value]) => [field, { status: "conocido", value, turn: 1 }])),
      };
      assert.deepEqual(adapter.resolve(entity), { state: "resuelto", result: {
        kind: "urbanismo", routeId: route.id, resolution: resolveUrbanismoRoute(route.id, facts), sourceIds: urbanismoData.fuentes,
      } });
      comparisons++;
    }
  }
  assert.ok(comparisons > 800, String(comparisons));
});

test("v2 admite varios valores, conserva comprobaciones y descarta hechos al rectificar una condición padre", async () => {
  const send = testSession(({ input }) => {
    if (input.message.startsWith("Obra")) return result([{
      ref: "nuevo1", kind: "aviso_obra", routes: ["urbanismo_obras_ejecucion", "urbanismo_orden_previa"],
      facts: [
        fact("tipo_actuacion", ["fachada_exterior"], "fachada"),
        fact("trabajos_actuales", ["si"], "en ejecución"),
        fact("personas_relacionadas", ["propietario_promotor", "trabajadores"], "propietario y trabajadores"),
        fact("documentacion_municipal", ["no_comprobable"], "sin poder comprobar la documentación municipal"),
        fact("problemas_adicionales", ["orden_previa"], "orden de paralización"),
        fact("consta_orden", ["si"], "orden de paralización"),
        fact("afecta_orden", ["si"], "afecta al mismo lugar"),
        fact("existe_precinto", ["si"], "precinto"),
        fact("estado_precinto", ["roto"], "precinto roto"),
        fact("personas_trabajos", ["si"], "trabajadores"),
      ],
    }]);
    return result([{
      ref: "e1", kind: "aviso_obra", routes: [],
      facts: [fact("consta_orden", ["no"], "no consta ninguna orden", "rectificar")],
    }]);
  });
  const first = await send("Obra de fachada en ejecución, con propietario y trabajadores, sin poder comprobar la documentación municipal. Hay orden de paralización que afecta al mismo lugar y se observa un precinto roto.");
  assert.equal(first.status, "cerrada");
  assert.deepEqual(first.entities[0].facts.personas_relacionadas.value, ["propietario_promotor", "trabajadores"]);
  const second = await send("Rectifico: no consta ninguna orden.");
  assert.equal(second.status, "cerrada");
  assert.equal(second.entities[0].facts.consta_orden.status, "rectificado");
  assert.equal(second.entities[0].facts.trabajos_actuales.value, "si");
  for (const id of ["afecta_orden", "existe_precinto", "estado_precinto", "personas_trabajos"]) assert.ok(!second.entities[0].facts[id], id);
  const { resolveUrbanismoRoute } = await vite.ssrLoadModule("/data/urbanismo.ts");
  assert.deepEqual(second.outcomes.find(({ routeId }) => routeId === "urbanismo_orden_previa").result.resolution,
    resolveUrbanismoRoute("orden_previa", { consta_orden: "no" }));
});

test("v2 integra orientación concurrente y rechaza fragmentos e identificadores inventados", async () => {
  const send = testSession(({ input, schema }) => {
    assert.ok(schema.required.includes("documentary"));
    assert.deepEqual(Object.keys(input.routeIds), ["itv_caducada"]);
    return result([{
      ref: "nuevo1", kind: "vehiculo", routes: ["itv_caducada"],
      facts: [fact("itv", ["caducada"], "ITV caducada"), fact("uso", ["circulaba"], "circulaba")],
    }], [
      { ...select("AN-OP-010", [0, 999]), title: "sanción inventada" },
      select("inexistente", [0]),
      select("TR-ITV-OP-001", [0]),
    ]);
  });
  const reply = await send("Un vehículo circulaba con la ITV caducada y se encuentra un perro sin vacuna antirrábica.");
  assert.equal(reply.status, "derivada");
  assert.equal(reply.outcomes[0].result.caseId, "TR-ITV-OP-001");
  assert.deepEqual(reply.guidance.items.map(({ id }) => id), ["AN-OP-010"]);
  assert.equal(reply.guidance.items[0].evidence.length, 1);
  assert.equal(reply.guidance.items[0].title, "Vacunación antirrábica obligatoria no realizada");
});

test("el ámbito del motor filtra VMP, ITV desfavorable y Venta aunque el proveedor devuelva rutas ajenas", async () => {
  const send = testSession(({ schema, input }) => {
    assert.ok(!schema.required.includes("entities"));
    assert.equal(input.routeIds, undefined);
    const id = input.message.includes("patinete") ? "vmp:area:seguro"
      : input.message.includes("desfavorable") ? "TR-ITV-OP-003" : "VNS-OP-006";
    return result([{ ref: "nuevo1", kind: "vehiculo", routes: ["itv_caducada"], facts: [] }], [select(id)]);
  });
  for (const message of [
    "Un patinete eléctrico circula sin seguro.", "Un turismo tiene ITV desfavorable.", "Hay un puesto del mercadillo fuera del emplazamiento.",
  ]) {
    const reply = await send(message);
    assert.equal(reply.outcomes.length, 0);
    assert.ok(reply.guidance.items.length > 0);
  }
});

test("una respuesta directa recupera una clase omitida y no vuelve a pedirla", async () => {
  const send = testSession(({ input }) => input.pending ? result([{
    ref: "e1", kind: "vehiculo", routes: [],
    facts: [fact("obligacion_soa", ["si"], "sujeto al seguro obligatorio"), fact("consulta_soa", ["si"], "consulta oficial")],
  }]) : result([{
    ref: "nuevo1", kind: "vehiculo", routes: ["seguro_convencional"],
    facts: [fact("uso", ["circulaba"], "circulaba"), fact("seguro", ["sin_vigencia"], "sin seguro")],
  }]));
  assert.equal((await send("Un vehículo circulaba sin seguro.")).question.field, "clase");
  const followUp = await send("Era un turismo sujeto al seguro obligatorio y lo confirma la consulta oficial.");
  assert.equal(followUp.status, "cerrada");
  assert.equal(followUp.outcomes[0].result.caseId, "TR-SOA-OP-001");
});

test("las preguntas documentales ignoran comprobaciones aportadas y conservan la referencia en el seguimiento", async () => {
  let calls = 0;
  const send = testSession(({ input }) => {
    calls++;
    const caseId = "AN-OP-010";
    if (calls === 1) return result([], [select(caseId, [2])], caseId + "#2");
    assert.ok(input.documentation.anteriores.some(({ id }) => id === caseId));
    assert.ok(input.documentation.opciones.some(({ id }) => id === caseId));
    return result([], [select(caseId, [3])]);
  });
  const first = await send("En el pasaporte o documentación sanitaria del perro no consta vacunación antirrábica.");
  assert.equal(first.guidance.question, undefined);
  const follow = await send("¿Y la fuente?");
  assert.ok(follow.guidance.items[0].sourceIds.length);
});

test("una materia documental concurrente reconocible conserva su orientación aunque el proveedor la omita", async () => {
  const send = testSession(({ input }) => {
    assert.equal(input.documentation.hechos.length, 2);
    return result([], [select("TER-OP-005")]);
  });
  const reply = await send("Hay música alta en una vivienda y una terraza invade el paso por la acera.");
  assert.ok(reply.guidance.items.some(({ id }) => id === "TER-OP-005"));
  assert.ok(reply.guidance.items.some(({ id }) => id === "CONV-OP-001"));
});

test("una elección exclusiva y otra observación simultánea quedan pendientes de una aclaración", async () => {
  const send = testSession(() => result([{
    ref: "nuevo1", kind: "aviso_obra", routes: ["urbanismo_obras_ejecucion"],
    facts: [fact("personas_relacionadas", ["trabajadores", "nadie"], "nadie, aunque vi trabajadores")],
  }]));
  const reply = await send("En esta obra no había nadie, aunque vi trabajadores.");
  assert.equal(reply.entities[0].facts.personas_relacionadas.status, "contradictorio");
  assert.notEqual(reply.outcomes[0].state, "resuelto");
});

test("una queja no presupone obra en ejecución y al cerrarla se conserva la otra materia documental", async () => {
  const send = testSession(({ input }) => {
    assert.deepEqual(Object.keys(input.routeIds), ["urbanismo_queja"]);
    return input.pending ? result([{
      ref: "e1", kind: "aviso_obra", routes: [],
      facts: [fact("comprobacion_directa", ["no"], "no pudo comprobar")],
    }]) : result([{
      ref: "nuevo1", kind: "aviso_obra", routes: ["urbanismo_queja"], facts: [],
    }], [select("VNS-OP-001")]);
  });
  const start = await send("Un vecino comunica una queja por obra irregular. En otra calle hay un puesto de venta ambulante.");
  assert.equal(start.question.field, "comprobacion_directa");
  const next = await send("La patrulla no pudo comprobar la obra desde la calle.");
  assert.equal(next.outcomes[0].state, "resuelto");
  assert.equal(next.guidance.items[0].id, "VNS-OP-001");
  assert.equal(next.status, "derivada");
});
