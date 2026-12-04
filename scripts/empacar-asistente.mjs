import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { buildKnowledge } from "./construir-indice-asistente.mjs";
import { buildOperationalBundle } from "./empacar-recorridos.mjs";

const destination = new URL("../work/asistente/", import.meta.url);
const source = new URL("../supabase/functions/consultar-fichas/", import.meta.url);
const read = (path) => readFile(new URL(path, import.meta.url), "utf8").then(JSON.parse);
const [cases, categories] = await Promise.all([
  read("../contenido/_generado/casos.json"),
  read("../contenido/estructura/categorias.json"),
]);
const index = buildKnowledge(cases, categories);
await mkdir(destination, { recursive: true });
await Promise.all([
  ...["index.mjs", "core.mjs", "assistant-contract.mjs", "provider.mjs", "provider-http.mjs",
    "gemini.mjs", "openai.mjs", "retrieval.mjs", "assistant-topics.mjs"]
    .map((name) => copyFile(new URL(name, source), new URL(name, destination))),
  writeFile(new URL("catalog-source.json", destination), JSON.stringify(index)),
  buildOperationalBundle().then((source) => writeFile(new URL("operational.mjs", destination), source)),
]);
