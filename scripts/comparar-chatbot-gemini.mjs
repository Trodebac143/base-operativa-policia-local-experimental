import { writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { setTimeout as wait } from "node:timers/promises";
import { buildOperationalBundle } from "./empacar-recorridos.mjs";
import { buildChatbot } from "./empacar-chatbot.mjs";
import { configuredProvider } from "../supabase/functions/consultar-fichas/provider.mjs";
import { benchmarkCases, benchmarkBaselineView, scoreBenchmarkTurn } from "./chatbot-benchmark-cases.mjs";

const mode = process.argv.find((arg) => arg.startsWith("--arquitectura="))?.split("=")[1];
const path = process.argv.find((arg) => arg.startsWith("--salida="))?.slice(9);
const subset = process.argv.find((arg) => arg.startsWith("--casos="))?.slice(8).split(",");
const testCases = subset ? benchmarkCases.filter(({ id }) => subset.includes(id)) : benchmarkCases;
if (!["actual", "bloques", "selectivo"].includes(mode) || !path || !testCases.length) {
  throw new Error("Indica --arquitectura=actual|bloques|selectivo y --salida=archivo.json. --casos admite IDs separados por comas.");
}
if (!process.argv.includes("--plan-gratuito-confirmado") || !process.env.GEMINI_API_KEY) {
  throw new Error("Se requiere la clave de Cloud y confirmación de su modalidad gratuita.");
}

const packageSource = mode === "actual"
  ? { source: await buildOperationalBundle() }
  : await buildChatbot();
const runtime = await import("data:text/javascript;base64," +
  Buffer.from(packageSource.source + "\n//# sourceURL=comparativa-chatbot.mjs").toString("base64"));
const pending = new Set(testCases.flatMap(({ id, turns }) => turns.map((_, n) => id + "/" + (n + 1))));
const results = [];
let lastCallAt = -Infinity;
let networkMs = 0;
let pacing = 0;
let calls;
let phase;
const provider = configuredProvider((key) => ({
  AI_PROVIDER: "gemini", AI_MODEL: "gemini-3.1-flash-lite", AI_ALLOW_PAID: "false",
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
})[key], async (url, options) => {
  const delay = Math.max(0, 3600 - (performance.now() - lastCallAt));
  if (delay > 0) {
    const startDelay = performance.now();
    await wait(delay);
    pacing += performance.now() - startDelay;
  }
  const start = performance.now();
  lastCallAt = start;
  const call = { phase, http: 0 };
  calls.push(call);
  try {
    const response = await fetch(url, options);
    call.http = response.status;
    const body = await response.clone().json().catch(() => null);
    call.finish = body?.candidates?.[0]?.finishReason;
    if (body?.usageMetadata) call.tokens = {
      input: body.usageMetadata.promptTokenCount,
      output: body.usageMetadata.candidatesTokenCount,
      total: body.usageMetadata.totalTokenCount,
    };
    return response;
  } finally {
    call.ms = Math.round(performance.now() - start);
    networkMs += call.ms;
  }
});
const modelRequest = async (input) => {
  phase = input.name;
  try {
    return await provider.request(input);
  } catch (error) {
    if (error.message !== "provider_http_error" || ![0, 503].includes(calls.at(-1)?.http)) throw error;
    await wait(4000);
    pacing += 4000;
    return provider.request(input);
  }
};
const baseline = runtime.createOperationalTurn?.(modelRequest, "banco-ficticio", runtime.knowledgeVersion);
const run = {
  mode, model: provider.status.model, version: runtime.knowledgeVersion ?? packageSource.version, results,
};
async function save() {
  await writeFile(path, JSON.stringify({ ...run, pending: [...pending] }, null, 2) + "\n");
}

for (const fixture of testCases) {
  let cursor;
  let history;
  for (const [index, turn] of fixture.turns.entries()) {
    const id = fixture.id + "/" + (index + 1);
    calls = [];
    pacing = 0;
    networkMs = 0;
    const start = performance.now();
    try {
      let view;
      let diagnostics;
      if (mode === "actual") {
        const reply = await baseline({ protocol: 2, message: turn.message, cursor }, "piloto-ficticio");
        cursor = reply.cursor;
        view = benchmarkBaselineView(reply);
      } else {
        const generated = await runtime.answerChatbot(modelRequest, mode, turn.message, history);
        history = generated.state;
        diagnostics = generated.diagnostics;
        view = { text: generated.reply.answer, sourceIds: generated.reply.sources.map(({ id }) => id) };
      }
      results.push({ id, blocks: fixture.blocks, split: fixture.split, ...view, diagnostics, score: scoreBenchmarkTurn(turn, view),
        calls, answerMs: Math.round(performance.now() - start - pacing), networkMs });
      pending.delete(id);
    } catch (error) {
      results.push({ id, blocks: fixture.blocks, split: fixture.split, error: error.message, calls, networkMs });
      if ([429, 503, 0].includes(calls.at(-1)?.http)) {
        await save();
        process.exitCode = 1;
        break;
      }
      pending.delete(id);
    }
    await save();
    console.log(JSON.stringify({ mode, id, score: results.at(-1).score?.passed, error: results.at(-1).error, calls: calls.length }));
  }
  if (process.exitCode) break;
}
await save();
