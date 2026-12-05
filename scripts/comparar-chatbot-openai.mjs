import { readFile, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { buildChatbot } from "./empacar-chatbot.mjs";
import { benchmarkCases, scoreBenchmarkTurn } from "./chatbot-benchmark-cases.mjs";
import { openaiRequest } from "../supabase/functions/consultar-fichas/openai.mjs";

const MODEL = "gpt-6.2-sol";
const BUDGET_USD = 1;
const OUTPUT_LIMIT = 1500;
const PRICES = { input: 2 / 1e6, cachedInput: 0.1 / 1e6, output: 10 / 1e6 };
const output = new URL("../docs/auditoria-openai-chatbot.json", import.meta.url);
const phase = process.argv.find((arg) => arg.startsWith("--fase="))?.slice(7);
if (!["piloto", "resto"].includes(phase)) throw new Error("Indica --fase=piloto o --fase=resto.");
if (!process.env.OPENAI_API_KEY) throw new Error("Falta OPENAI_API_KEY.");

const { source } = await buildChatbot();
const runtime = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const tasks = ["selectivo", "bloques"].flatMap((mode) => benchmarkCases.flatMap((fixture) =>
  fixture.turns.map((turn, index) => ({ mode, fixture, turn, index, id: `${mode}/${fixture.id}/${index + 1}` }))));
const pilotIds = tasks.slice(0, 3).map(({ id }) => id);
let report;
try { report = JSON.parse(await readFile(output, "utf8")); } catch (error) {
  if (error.code !== "ENOENT") throw error;
  report = { model: MODEL, reasoning: "low", budgetUsd: BUDGET_USD, pricesPerMillion: {
    input: 2, cachedInput: 0.1, output: 10 }, baselineCommit: "98e8f24", pilotIds,
    results: [], failures: [], calls: [] };
}
if (report.model !== MODEL || report.budgetUsd !== BUDGET_USD || JSON.stringify(report.pilotIds) !== JSON.stringify(pilotIds)) {
  throw new Error("El fichero de resultados no corresponde a esta batería.");
}
report.failures ??= [];
report.failures.push(...report.results.filter((row) => row.error));
report.results = report.results.filter((row) => !row.error);
for (const call of report.calls) if (call.http === 401 && call.actualUsd == null) call.actualUsd = 0;
if (phase === "resto" && pilotIds.some((id) => !report.results.some((row) => row.id === id && row.score))) {
  throw new Error("Ejecuta y revisa primero las tres consultas piloto.");
}
const cost = (usage) => {
  const cached = usage.input_tokens_details?.cached_tokens ?? 0;
  return (usage.input_tokens - cached) * PRICES.input + cached * PRICES.cachedInput + usage.output_tokens * PRICES.output;
};
const spent = () => report.calls.reduce((sum, call) => sum + (call.actualUsd ?? call.reservedUsd), 0);
const save = () => writeFile(output, JSON.stringify({ ...report, estimatedSpentUsd: spent() }, null, 2) + "\n");
const pending = tasks.filter(({ id }) => !report.results.some((row) => row.id === id) &&
  (phase === "piloto" ? pilotIds.includes(id) : !pilotIds.includes(id)));

for (const task of pending) {
  const { mode, fixture, turn, index, id } = task;
  const prior = index ? report.results.find((row) => row.id === `${mode}/${fixture.id}/${index}`) : null;
  if (index && !prior?.state) {
    report.results.push({ id, error: "previous_turn_unavailable" });
    await save();
    continue;
  }
  const calls = [];
  let budgetStopped = false;
  const fetcher = async (url, options) => {
    const body = JSON.parse(options.body);
    // Conservative preflight: one input token per two UTF-8 bytes, plus 1,024 tokens
    // for framing. Reserve the entire allowed output, including reasoning tokens.
    const estimatedInput = Math.ceil(Buffer.byteLength(options.body, "utf8") / 2) + 1024;
    const reservedUsd = estimatedInput * PRICES.input + OUTPUT_LIMIT * PRICES.output;
    if (spent() + reservedUsd > BUDGET_USD) {
      budgetStopped = true;
      throw new Error("budget_exhausted");
    }
    const call = { id, phase: body.text.format.name, estimatedInput, reservedUsd, http: 0 };
    report.calls.push(call);
    calls.push(call);
    await save();
    const start = performance.now();
    try {
      const response = await fetch(url, options);
      call.http = response.status;
      const payload = await response.clone().json().catch(() => null);
      call.status = payload?.status;
      call.errorCode = payload?.error?.code;
      if (payload?.usage && Number.isFinite(payload.usage.input_tokens) && Number.isFinite(payload.usage.output_tokens)) {
        call.usage = {
          input: payload.usage.input_tokens,
          cachedInput: payload.usage.input_tokens_details?.cached_tokens ?? 0,
          output: payload.usage.output_tokens,
          reasoning: payload.usage.output_tokens_details?.reasoning_tokens ?? 0,
        };
        call.actualUsd = cost(payload.usage);
      } else if (response.status === 401) {
        // Authentication was rejected before inference; no model tokens were returned.
        call.actualUsd = 0;
      }
      return response;
    } finally {
      call.ms = Math.round(performance.now() - start);
      await save();
    }
  };
  const request = openaiRequest({ apiKey: process.env.OPENAI_API_KEY, model: MODEL, fetcher,
    reasoningEffort: "low", maxOutputTokens: OUTPUT_LIMIT, timeoutMs: 60000 });
  const start = performance.now();
  try {
    const result = await runtime.answerChatbot(request, mode, turn.message, prior?.state);
    const view = { text: result.reply.answer, sourceIds: result.reply.sources.map(({ id }) => id) };
    report.results.push({ id, split: fixture.split, blocks: fixture.blocks, ...view,
      status: result.reply.status, diagnostics: result.diagnostics, state: result.state,
      score: scoreBenchmarkTurn(turn, view), callIndexes: calls.map((call) => report.calls.indexOf(call)),
      answerMs: Math.round(performance.now() - start) });
  } catch (error) {
    const reason = budgetStopped ? "budget_exhausted" : calls.at(-1)?.errorCode ?? error.message;
    report.failures.push({ id, error: reason, callIndexes: calls.map((call) => report.calls.indexOf(call)) });
    await save();
    console.log(JSON.stringify({ id, error: reason, spentUsd: spent() }));
    break; // No automatic retries or new paid calls after an error.
  }
  await save();
  console.log(JSON.stringify({ id, score: report.results.at(-1).score.passed,
    total: report.results.at(-1).score.total, calls: calls.length, spentUsd: spent() }));
}
console.log(JSON.stringify({ phase, completed: report.results.filter((row) => row.score).length,
  pending: tasks.filter(({ id }) => !report.results.some((row) => row.id === id)).length,
  spentUsd: spent(), output: output.pathname }));
