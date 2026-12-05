import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import { join } from "node:path";
import test from "node:test";
import { caseFiles, readJson } from "../scripts/contenido-config.mjs";
import { buildKnowledgeModule, writeKnowledgePackages } from "../scripts/compilar-conocimiento-chatbot.mjs";

const { compileKnowledge, findKnowledgeUnit, prepareKnowledge } = await buildKnowledgeModule();

test("compila los cuatro bloques y conserva todas las fichas canónicas completas", () => {
  const packageData = compileKnowledge();
  const units = Object.values(packageData.blocks).flatMap(({ units }) => units);
  assert.deepEqual(Object.keys(packageData.blocks), ["animales", "seguridad_vial", "policia_administrativa", "seguridad_publica"]);
  for (const file of caseFiles()) {
    const expected = readJson(file);
    const unit = units.find(({ id }) => id === expected.id);
    assert.deepEqual(unit?.content, expected, expected.id);
    assert.ok(Object.keys(unit.content).includes("fuentes"), expected.id);
    for (const sourceId of unit.sourceIds) assert.ok(packageData.sources[sourceId], sourceId);
  }
  assert.ok(units.some(({ id }) => id === "herramienta:alcoholemia"));
  assert.ok(units.some(({ id }) => id === "urbanismo:riesgo"));
  assert.ok(units.some(({ id }) => id === "vmp:area:documentacion"));
  assert.ok(units.some(({ id }) => id === "establecimientos:tabaco"));
  assert.ok(units.some(({ id }) => id.startsWith("seguridad-publica:")));
  assert.ok(packageData.shared.some(({ availability }) => availability === "tool"));
  assert.ok(packageData.documents.length > 0);
});

test("distingue el material histórico y conserva relaciones con fuentes y variantes", () => {
  const { blocks } = compileKnowledge();
  const archived = blocks.seguridad_vial.units.filter(({ availability, origin }) => availability === "archive" && origin.endsWith("/arbol.json"));
  assert.equal(archived.length, 2);
  assert.ok(archived.every(({ id }) => findKnowledgeUnit(id) === undefined));
  const result = prepareKnowledge("Vehículo sin seguro y con la ITV caducada", "blocks");
  assert.ok(archived.every((archivedUnit) => !result.units.some(({ id }) => id === archivedUnit.id)));
  assert.ok(result.units.some(({ id }) => id === "TR-SOA-OP-001"));
  assert.ok(result.units.some(({ id }) => id === "TR-ITV-OP-001"));
  const insurance = result.units.find(({ id }) => id === "TR-SOA-OP-001");
  assert.ok(insurance.content.datos_adicionales.variantes_arci.length > 1);
  assert.ok(insurance.relatedIds.includes("medidas:seguridad_vial_seguro"));
});

test("recupera ambas materias del mismo animal y mantiene un bloque en el seguimiento", () => {
  const initial = "Tengo un perro que no está vacunado ni registrado en RIVIA";
  const first = prepareKnowledge(initial, "selective");
  assert.deepEqual(first.blocks, ["animales"]);
  assert.ok(first.units.some(({ id }) => id === "AN-OP-010"));
  assert.ok(first.units.some(({ id }) => id === "AN-OP-001"));
  const continuation = prepareKnowledge("¿Y si ya está hecha?", "selective", {
    previousMessages: [initial], previousBlocks: first.blocks,
  });
  assert.ok(continuation.blocks.includes("animales"));
  assert.ok(continuation.units.some(({ id }) => id === "AN-OP-010"));
});

test("carga dos bloques para dos materias independientes", () => {
  const result = prepareKnowledge("Encontramos una bicicleta colgando del balcón y un perro perdido", "selective");
  assert.ok(result.blocks.includes("policia_administrativa"));
  assert.ok(result.blocks.includes("animales"));
  assert.ok(result.units.some(({ block }) => block === "policia_administrativa"));
  assert.ok(result.units.some(({ block }) => block === "animales"));
  assert.equal(prepareKnowledge("Una historia de dragones", "selective").units.length, 0);
});

test("los modos conservan unidades completas, fuentes canónicas y contabilidad exacta", () => {
  const message = "Venta";
  const broad = prepareKnowledge(message, "blocks");
  const narrow = prepareKnowledge(message, "selective");
  assert.deepEqual(broad.blocks, ["policia_administrativa"]);
  assert.deepEqual(narrow.blocks, broad.blocks);
  assert.ok(narrow.units.some(({ id }) => id === "VNS-OP-001"));
  assert.ok(broad.units.length > narrow.units.length);
  assert.ok(broad.characters > narrow.characters);

  for (const response of [broad, narrow, prepareKnowledge(message, "selective", { maxChars: 1024 })]) {
    assert.equal(response.characters, response.prompt.length);
    assert.ok(response.characters <= (response === broad ? 55_000 : response === narrow ? 16_000 : 1024));
    const prompt = JSON.parse(response.prompt);
    assert.deepEqual(prompt.unidades.map(({ id, contenido }) => [id, contenido]), response.units.map(({ id, content }) => [id, content]));
    assert.deepEqual(prompt.fuentes.map(({ id }) => id), response.sources.map(({ id }) => id));
    for (const budget of response.budget) {
      assert.equal(budget.omittedUnits, budget.availableUnits - budget.selectedUnits);
    }
  }
});

test("exporta cuatro paquetes reproducibles y un único registro jurídico", async () => {
  const directory = await mkdtemp(join(os.tmpdir(), "base-chatbot-"));
  try {
    const manifest = await writeKnowledgePackages(directory);
    assert.equal(manifest.blocks.length, 4);
    assert.match(manifest.version, /^[a-f0-9]{64}$/);
    assert.equal((await writeKnowledgePackages(directory)).version, manifest.version);
    for (const block of manifest.blocks) {
      const file = JSON.parse(await readFile(join(directory, block.file), "utf8"));
      assert.equal(file.units.length, block.units);
      assert.equal(file.sources, undefined);
    }
    const references = JSON.parse(await readFile(join(directory, manifest.references), "utf8"));
    assert.deepEqual(references.sources, compileKnowledge().sources);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
