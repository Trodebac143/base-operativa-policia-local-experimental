import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));

export async function buildKnowledgeModule() {
  const result = await build({
    absWorkingDir: projectRoot,
    entryPoints: ["lib/chatbot/knowledge.ts"],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
  });
  const href = "data:text/javascript;base64," + Buffer.from(result.outputFiles[0].contents).toString("base64");
  return await import(href);
}

export async function writeKnowledgePackages(directory) {
  const { compileKnowledge } = await buildKnowledgeModule();
  const compiled = compileKnowledge();
  const version = createHash("sha256").update(JSON.stringify(compiled)).digest("hex");
  await mkdir(directory, { recursive: true });
  const save = (name, value) => writeFile(resolve(directory, name + ".json"), JSON.stringify(value) + "\n");
  const blockManifest = Object.values(compiled.blocks).map((block) => ({
    id: block.id,
    title: block.title,
    file: block.id + ".json",
    units: block.units.length,
    inContext: block.units.filter(({ availability }) => availability === "context").length,
    archived: block.units.filter(({ availability }) => availability === "archive").length,
    characters: JSON.stringify(block).length,
  }));
  const manifest = {
    schema: compiled.schema,
    application: compiled.application,
    version,
    blocks: blockManifest,
    references: "referencias-juridicas.json",
  };
  await Promise.all([
    ...Object.values(compiled.blocks).map((block) => save(block.id, block)),
    save("referencias-juridicas", { sources: compiled.sources, documents: compiled.documents, shared: compiled.shared }),
    save("manifest", manifest),
  ]);
  return manifest;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const directory = resolve(projectRoot, process.argv[2] ?? "work/chatbot-knowledge");
  const manifest = await writeKnowledgePackages(directory);
  console.log(JSON.stringify({ directory, ...manifest }, null, 2));
}
