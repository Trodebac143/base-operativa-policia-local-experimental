import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = new URL("../", import.meta.url);

export async function buildChatbot(entry = "lib/chatbot/core.ts") {
  const { outputFiles } = await build({
    absWorkingDir: fileURLToPath(root), entryPoints: [entry],
    bundle: true, write: false, format: "esm", platform: "neutral", target: "es2022",
    charset: "utf8", legalComments: "none",
  });
  const source = outputFiles[0].text;
  const version = createHash("sha256").update(source).digest("hex");
  return { source: source.replaceAll("__CHATBOT_PACKAGE_VERSION__", JSON.stringify(version)), version };
}

export async function loadChatbot(entry) {
  const { source } = await buildChatbot(entry);
  return import("data:text/javascript;base64," + Buffer.from(source + "\n//# sourceURL=chatbot-prototipo.mjs").toString("base64"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { source, version } = await buildChatbot("supabase/functions/chatbot-generativo/index.mjs");
  const destination = new URL("work/chatbot-generativo/", root);
  await mkdir(destination, { recursive: true });
  await writeFile(new URL("index.mjs", destination), source);
  console.log(JSON.stringify({ function: "chatbot-generativo", entry: "index.mjs", version }));
}
