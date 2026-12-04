import { readFile } from "node:fs/promises";
import { createAssistantContract } from "../supabase/functions/consultar-fichas/assistant-contract.mjs";
import { createHandler } from "../supabase/functions/consultar-fichas/core.mjs";
import { configuredProvider } from "../supabase/functions/consultar-fichas/provider.mjs";
import { clarificationText, createRetriever } from "../supabase/functions/consultar-fichas/retrieval.mjs";

const [mode, indexPath, onlyCase] = process.argv.slice(2);
if (!["--catalogo", "--gemini"].includes(mode) || !indexPath) {
  console.error("Uso: node tests/auditar-consultas.mjs --catalogo|--gemini <catalog-source.json> [id-supuesto]");
  process.exit(2);
}
const live = mode === "--gemini";
if (live && (!process.env.GEMINI_API_KEY?.trim() || process.env.GEMINI_FREE_TIER_CONFIRMED !== "true")) {
  console.error("Configura GEMINI_API_KEY y confirma el proyecto gratuito sin facturación con GEMINI_FREE_TIER_CONFIRMED=true.");
  process.exit(2);
}
const { catalog, knowledge } = JSON.parse(await readFile(indexPath, "utf8"));
const all = JSON.parse(await readFile(new URL("consultas-ficticias.json", import.meta.url), "utf8"));
const cases = onlyCase ? all.filter(({ id }) => id === onlyCase) : all;
if (!cases.length) {
  console.error("No se encontró el supuesto solicitado.");
  process.exit(2);
}
const byId = new Map(knowledge.map((item) => [item.id, item]));
const recover = createRetriever(knowledge);
const provider = live ? configuredProvider((name) => name === "GEMINI_API_KEY" ? process.env.GEMINI_API_KEY : undefined) : null;
let queries = 0;
let attemptedTurns = 0;
let passed = 0;
let completed = 0;
let lastCall;
let halt;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function assess(turn, reply, candidates, modelCalled) {
  const relevant = new Set(reply.matches?.map(({ id }) => id) ?? []);
  return [
    ...retrievalIssues(turn, candidates),
    ...(!turn.sin_ficha && !modelCalled ? ["No se invocó Gemini"] : []),
    ...(reply.kind === "catalog" ? ["Recuperación sin IA"] : []),
    ...(reply.partial ? ["Validación parcial"] : []),
    ...(turn.sin_ficha && reply.kind !== "none" ? ["Se esperaba abstención"] : []),
    ...(turn.fichas ?? []).filter((id) => !relevant.has(id)).map((id) => `Falta en respuesta ${id}`),
    ...(turn.alguna && !turn.alguna.some((id) => relevant.has(id) || byId.get(id)?.checks.some((c) =>
      reply.question === clarificationText(c))) ? [`Falta respuesta o aclaración sobre ${turn.alguna.join("/")}`] : []),
    ...(turn.aclarar && !reply.question ? ["Falta pregunta aclaratoria"] : []),
    ...(turn.excluir ?? []).filter((id) => relevant.has(id)).map((id) => `Ficha excluida ${id}`),
    ...(reply.matches ?? []).flatMap(({ id, points }) => {
      const known = byId.get(id);
      if (!known || !candidates.includes(id)) return [`Ficha ajena a la recuperación ${id}`];
      const allowed = [...known.checks, ...known.warnings];
      if (!known.guided && !known.conditional && !turn.sin_resultado?.includes(id) && known.result) allowed.push(known.result);
      if (turn.solo_navegar?.includes(id) || known.guided) return points.length ? [`El módulo contiene criterio generado ${id}`] : [];
      return points.some((point) => !allowed.includes(point)) ? [`Punto fuera de las fuentes o conclusión prematura ${id}`] : [];
    }),
    ...(reply.question && !candidates.some((id) => byId.get(id).checks.some((check) =>
      reply.question === clarificationText(check))) ? ["Pregunta fuera de las fuentes"] : []),
  ];
}

function retrievalIssues(turn, candidates) {
  return [
    ...(turn.sin_ficha && candidates.length ? ["Se recuperaron fichas sin cobertura"] : []),
    ...(turn.fichas ?? []).filter((id) => !candidates.includes(id)).map((id) => `Falta en recuperación ${id}`),
    ...(turn.alguna && !turn.alguna.some((id) => candidates.includes(id)) ? [`Falta recuperar ${turn.alguna.join("/")}`] : []),
  ];
}

for (const scenario of cases) {
  let history = [];
  let ok = true;
  let finished = 0;
  let previousAssistant;
  for (const [index, turn] of scenario.turnos.entries()) {
    history = [...history, { user: turn.mensaje }];
    const candidates = recover(history).map(({ id }) => id);
    let diagnostics = [];
    let responseKind;
    let issues;
    if (provider) {
      const before = queries;
      // Ejecución secuencial, hasta 6 peticiones/minuto, sin reintentos ni sustitución del modelo.
      const service = createHandler({
        origins: [], catalog, knowledge,
        authorize: () => ({ id: "auditoria-local", is_anonymous: false, role: "authenticated", app_metadata: { base_operativa_ia: true } }),
        log: (event) => diagnostics.push(JSON.parse(event).code),
        ...createAssistantContract(async (request) => {
          if (lastCall) await pause(Math.max(0, 10000 - (Date.now() - lastCall)));
          lastCall = Date.now();
          queries++;
          return provider.request(request);
        }),
      });
      const res = await service(new Request("https://auditoria.example/consultar-fichas", {
        method: "POST",
        headers: { authorization: "Bearer sesion-ficticia", "Content-Type": "application/json" },
        body: JSON.stringify({ history }),
      }));
      const reply = await res.json();
      responseKind = reply.kind;
      issues = assess(turn, reply, candidates, queries > before);
      if (reply.question && previousAssistant?.includes(reply.question)) issues.push("Aclaración repetida");
      previousAssistant = [reply.question, ...(reply.matches ?? []).flatMap(({ id, points }) => [byId.get(id)?.title, ...points])]
        .filter(Boolean).join(" ").slice(0, 1400);
      history.at(-1).assistant = previousAssistant;
      halt = diagnostics.find((code) => ["provider_quota", "provider_auth", "provider_model_unavailable",
        "provider_request_rejected", "provider_network", "provider_timeout"].includes(code));
    } else {
      issues = retrievalIssues(turn, candidates);
      history.at(-1).assistant = "";
    }
    attemptedTurns++;
    finished++;
    ok &&= !issues.length;
    console.log(JSON.stringify({ supuesto: scenario.id, turno: index + 1, candidatos: candidates,
      ...(responseKind && { respuesta: responseKind }), ...(diagnostics.length ? { diagnosticos: diagnostics } : {}), incidencias: issues }));
    if (halt) break;
  }
  if (finished === scenario.turnos.length) {
    completed++;
    if (ok) passed++;
  }
  if (halt) break;
}
console.log(JSON.stringify({ modo: mode, modelo: provider?.status.model, previstos: cases.length, completos: completed,
  correctos: passed, turnos: attemptedTurns, llamadasGemini: queries, detenido: halt }));
if (passed !== cases.length || halt) process.exitCode = 1;
