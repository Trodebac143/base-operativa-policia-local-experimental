import { build } from "esbuild";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

export async function buildOperationalBundle() {
  const { outputFiles } = await build({
    absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
    entryPoints: ["lib/operational/session.ts"],
    bundle: true, write: false, format: "esm", platform: "neutral", target: "es2022",
    charset: "utf8", legalComments: "none",
  });
  const source = outputFiles[0].text;
  const version = createHash("sha256").update(source).digest("hex");
  return source + "\nexport const knowledgeVersion = " + JSON.stringify(version) + ";\n";
}
