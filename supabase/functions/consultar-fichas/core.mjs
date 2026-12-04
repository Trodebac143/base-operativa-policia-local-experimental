import { createRetriever, groundedReply } from "./retrieval.mjs";

import { questions } from "./assistant-contract.mjs";
import { ProviderError, providerDiagnostic } from "./provider-http.mjs";

export function buildCatalog(cases) {
  const traffic = new Set(["seguridad_vial_itv", "seguridad_vial_seguro", "seguridad_vial_permisos"]);
  return cases.filter((item) => item.estado === "validado" &&
    (["animales", "policia_administrativa"].includes(item.modulo) || traffic.has(item.categoria)))
    .map(({ id, titulo, categoria, palabras_clave }) => ({ id, titulo, categoria, palabras_clave }));
}

async function readConversation(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json") || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 24000) { await reader.cancel(); return null; }
      body += decoder.decode(value, { stream: true });
    }
    const payload = JSON.parse(body + decoder.decode());
    if (payload?.operation === "provider_status") return { providerStatus: true };
    if (payload?.history !== undefined) {
      const history = payload.history;
      if (!Array.isArray(history) || history.length < 1 || history.length > 6) return null;
      if (!history.every((turn, index) => typeof turn?.user === "string" && turn.user.trim() &&
        turn.user.length <= 600 && (index === history.length - 1
          ? turn.assistant === undefined
          : typeof turn.assistant === "string" && turn.assistant.length <= 1400))) return null;
      return { history: history.map(({ user, assistant }) => ({ user: user.trim(), assistant })) };
    }
    const turns = payload?.turns;
    if (!Array.isArray(turns) || turns.length < 1 || turns.length > 6) return null;
    if (!turns.every((turn) => typeof turn === "string" && turn.trim() && turn.length <= 600)) return null;
    return { turns: turns.map((turn) => turn.trim()) };
  } catch {
    return null;
  }
}

export function validateSelection(output, catalog) {
  if (output?.kind === "clarify" && typeof output.question === "string" && Object.hasOwn(questions, output.question)) {
    return { kind: "clarify", question: questions[output.question] };
  }
  if (output?.kind === "none") return { kind: "none" };
  if (output?.kind === "matches" && Array.isArray(output.ids)) {
    const known = new Set(catalog.map(({ id }) => id));
    const ids = [...new Set(output.ids)].filter((id) => known.has(id)).slice(0, 3);
    if (ids.length) return { kind: "matches", ids, ...(ids.length !== output.ids.length && { partial: true }) };
  }
  throw new ProviderError("provider_invalid_selection");
}

export function createHandler({
  origins, authorize, select, catalog, knowledge = [], answer, providerStatus, log = console.warn,
  retrieve = createRetriever(knowledge), now = Date.now,
}) {
  const local = createRetriever(knowledge.length ? knowledge : catalog.map(({ id, titulo, categoria, palabras_clave }) => ({
    id, title: titulo, category: categoria, keywords: palabras_clave, checks: [], warnings: [],
  })));
  const lastRequest = new Map();
  return async (request) => {
    const origin = request.headers.get("origin");
    const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
    const reply = (data, status = 200) => Response.json(data, { status, headers });
    if (origin && !origins.includes(origin)) return reply({ error: "origin" }, 403);
    if (origin) headers.set("Access-Control-Allow-Origin", origin);
    if (request.method === "OPTIONS") {
      headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
      headers.set("Access-Control-Allow-Headers", "authorization, apikey, content-type");
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "POST") return reply({ error: "method" }, 405);
    const token = request.headers.get("authorization")?.match(/^Bearer (\S{1,8192})$/i)?.[1];
    if (!token) return reply({ error: "unauthorized" }, 401);
    const requestId = crypto.randomUUID();
    let stage = "auth";
    const diagnostic = (code, details = {}) => {
      log(JSON.stringify({ event: "consultar_fichas", requestId, stage, code, ...details }));
    };
    try {
      const user = await authorize(token);
      if (!user || user.is_anonymous !== false || user.role !== "authenticated") {
        return reply({ error: "unauthorized" }, 401);
      }
      if (user.app_metadata?.base_operativa_ia !== true) return reply({ error: "forbidden" }, 403);

      const conversation = await readConversation(request);
      if (!conversation) return reply({ error: "invalid_input" }, 400);
      if (conversation.providerStatus) {
        stage = "configuration";
        return providerStatus ? reply(providerStatus()) : reply({ error: "invalid_input" }, 400);
      }
      const time = now();
      for (const [id, at] of lastRequest) if (time - at >= 3000) lastRequest.delete(id);
      if (lastRequest.has(user.id)) return reply({ error: "rate_limit" }, 429);
      lastRequest.set(user.id, time);

      const history = conversation.history ?? conversation.turns.map((text) => ({ user: text }));
      let search = retrieve;
      let retrieved;
      stage = "retrieval";
      try {
        retrieved = await search(history);
      } catch {
        diagnostic("catalog_retrieval_failed");
        search = local;
        retrieved = local(history);
      }
      const fallback = async () => {
        stage = "catalog_fallback";
        let suggestions;
        try {
          suggestions = await search(history, { limit: 6, candidates: false });
        } catch {
          diagnostic("catalog_retrieval_failed");
          suggestions = local(history, { limit: 6, candidates: false });
        }
        return reply({ kind: "catalog", ids: [...new Set(suggestions.map(({ id }) => id))].slice(0, 6), requestId });
      };
      if (conversation.history && !retrieved.length) return reply({ kind: "none" });
      try {
        stage = "provider";
        const selected = conversation.history
          ? await answer(history, retrieved)
          : await select(conversation.turns, catalog);
        stage = "grounding";
        const result = conversation.history
          ? groundedReply(selected, retrieved, history)
          : validateSelection(selected, catalog);
        if (result.partial) diagnostic("provider_partial_selection");
        return reply(result);
      } catch (error) {
        const { code, ...details } = providerDiagnostic(error);
        diagnostic(code, details);
        return await fallback();
      }
    } catch (error) {
      const { code, ...details } = providerDiagnostic(error);
      if (stage === "configuration") {
        diagnostic(code, details);
        return reply({ error: "assistant_configuration", requestId }, 503);
      }
      diagnostic(stage === "auth" ? "auth_unavailable" : code, details);
      return reply({ error: stage === "auth" ? "auth_unavailable" : "assistant_unavailable", requestId }, 503);
    }
  };
}
