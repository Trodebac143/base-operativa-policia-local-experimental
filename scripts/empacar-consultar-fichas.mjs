import { copyFile, mkdir, readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";

const [indexPath, destination = "work/consultar-fichas"] = process.argv.slice(2);
if (!indexPath) throw new Error("Indica la ruta de catalog-source.json generado en la rama experimental.");
const index = resolve(indexPath);
const { catalog, knowledge } = JSON.parse(await readFile(index, "utf8"));
if (!Array.isArray(catalog) || !catalog.length || !Array.isArray(knowledge) || !knowledge.length) {
  throw new Error("El índice necesita catalog y knowledge.");
}
const target = resolve(destination);
const source = new URL("../supabase/functions/consultar-fichas/", import.meta.url);
await mkdir(target, { recursive: true });
const files = (await readdir(source)).filter((name) => name.endsWith(".mjs"));
await Promise.all([
  ...files.map((name) => copyFile(new URL(name, source), resolve(target, name))),
  copyFile(index, resolve(target, "catalog-source.json")),
]);
