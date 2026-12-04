import { createCatalogMatcher } from "./catalog-match.mjs";
import { ProviderError } from "./provider-http.mjs";

export const createRetriever = createCatalogMatcher;

export function clarificationText(check) {
  return `Para precisar el supuesto, ¿qué has comprobado en este punto? ${check}`;
}

export function groundedReply(selection, retrieved, history) {
  if (selection?.kind === "none") return { kind: "none" };
  if (selection?.kind !== "answer" && selection?.kind !== "clarify") throw new ProviderError("provider_schema");
  if (selection.entries != null && !Array.isArray(selection.entries)) throw new ProviderError("provider_schema");

  const offered = new Map(retrieved.map((entry) => [entry.id, entry]));
  const questionEntry = offered.get(selection.questionId);
  const check = validIndex(selection.check, questionEntry?.checks ?? []) ? questionEntry.checks[selection.check] : undefined;
  const question = check ? clarificationText(check) : undefined;
  const isClarifying = selection.kind === "clarify";
  const repeated = question && history.some(({ assistant }) => assistant?.includes(question));
  const usableQuestion = isClarifying && question && !repeated ? question : undefined;
  const entries = selection.entries ?? [];
  let rejected = Number(entries.length > 4) + Number(isClarifying && !usableQuestion);
  const seen = new Set();
  const matches = [];
  for (const choice of entries) {
    if (matches.length >= 4) break;
    const entry = offered.get(choice?.id);
    if (!entry || seen.has(entry.id)) {
      rejected++;
      continue;
    }
    const checks = checkedIndices(choice.checks, entry.checks);
    const warnings = checkedIndices(choice.warnings, entry.warnings);
    const invalid = checks.invalid || warnings.invalid || (choice.result != null && typeof choice.result !== "boolean");
    if (invalid) {
      rejected++;
      if (!checks.points.length && !warnings.points.length) continue;
    }
    seen.add(entry.id);
    // Una aclaración inválida o pendiente nunca habilita el resultado de la materia afectada.
    const result = choice.result === true && !invalid && !entry.guided && !entry.conditional &&
      (!isClarifying || (questionEntry && questionEntry.category !== entry.category));
    const points = [
      ...(result && entry.result ? [entry.result] : []),
      ...checks.points,
      ...warnings.points,
    ];
    matches.push({ id: entry.id, points: [...new Set(points)].slice(0, 4) });
  }
  if (!matches.length && !usableQuestion) throw new ProviderError("provider_invalid_selection");
  return { kind: "guided", matches, ...(usableQuestion && { question: usableQuestion }), ...(rejected > 0 && { partial: true }) };
}

function validIndex(value, options) {
  return Number.isInteger(value) && value >= 0 && typeof options[value] === "string" && Boolean(options[value].trim());
}

function checkedIndices(values, options) {
  if (values == null) return { points: [], invalid: false };
  if (!Array.isArray(values)) return { points: [], invalid: true };
  const valid = values.slice(0, 2).filter((value) => validIndex(value, options));
  return { points: valid.map((value) => options[value]), invalid: valid.length !== values.length };
}

export function cachedRetriever(initial, { url, fetcher = fetch, now = Date.now, log = console.warn }) {
  let retrieve = createCatalogMatcher(initial);
  let refreshAfter = 0;
  let etag = "";
  let pending;
  const report = (code, details = {}) => log(JSON.stringify({
    event: "consultar_fichas", stage: "catalog_refresh", code, ...details,
  }));
  return async (history, options) => {
    if (now() >= refreshAfter) {
      pending ??= (async () => {
        const signal = AbortSignal.timeout(2500);
        try {
          const headers = etag ? { "If-None-Match": etag } : {};
          const response = await fetcher(url, { headers, redirect: "error", signal });
          if (response.status === 304) return;
          if (!response.ok) {
            report("catalog_http_error", { upstreamStatus: response.status });
            return;
          }
          const body = await response.text();
          let knowledge;
          try {
            if (body.length <= 2000000) ({ knowledge } = JSON.parse(body));
          } catch {
            // La copia empaquetada o la última actualización válida siguen disponibles.
          }
          if (!Array.isArray(knowledge) || !knowledge.length || knowledge.length > 2000 ||
            knowledge.some((entry) => !entry || typeof entry.id !== "string" ||
              typeof entry.title !== "string" || typeof entry.category !== "string" ||
              (entry.categoryTitle != null && typeof entry.categoryTitle !== "string") ||
              (entry.result != null && typeof entry.result !== "string") ||
              (entry.guided != null && typeof entry.guided !== "boolean") ||
              (entry.conditional != null && typeof entry.conditional !== "boolean") ||
              ![entry.keywords, entry.checks, entry.warnings].every((values) =>
                Array.isArray(values) && values.every((value) => typeof value === "string"))) ||
            new Set(knowledge.map(({ id }) => id)).size !== knowledge.length) {
            report("catalog_invalid_index");
            return;
          }
          retrieve = createCatalogMatcher(knowledge);
          etag = response.headers.get("etag") ?? "";
        } catch {
          report(signal.aborted ? "catalog_timeout" : "catalog_network");
        } finally {
          refreshAfter = now() + 300000;
        }
      })().finally(() => { pending = undefined; });
      await pending;
    }
    return retrieve(history, options);
  };
}
