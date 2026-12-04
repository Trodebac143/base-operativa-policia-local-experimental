import { createRetriever, groundedReply } from "./retrieval.mjs";

import { questions } from "./assistant-contract.mjs";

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
    if (payload?.operation === "operational_turn") {
      const { protocol, message, cursor } = payload;
      if (!Number.isInteger(protocol) || typeof message !== "string" || !message.trim() || message.length > 600 ||
          (cursor !== undefined && (typeof cursor !== "string" || cursor.length < 1 || cursor.length > 18000))) return null;
      return { operational: { protocol, message: message.trim(), cursor } };
    }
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
  if (output?.kind === "clarify" && Object.hasOwn(questions, output.question)) {
    return { kind: "clarify", question: questions[output.question] };
  }
  if (output?.kind === "none") return { kind: "none" };
  if (output?.kind === "matches" && Array.isArray(output.ids) && output.ids.length >= 1 && output.ids.length <= 3 &&
      output.ids.every((id) => catalog.some((item) => item.id === id))) {
    return { kind: "matches", ids: [...new Set(output.ids)] };
  }
  throw new Error("invalid_provider_selection");
}

export function createHandler({ origins, authorize, select, catalog, knowledge = [], answer, providerStatus,
  operationalTurn, retrieve = createRetriever(knowledge) }) {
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
    try {
      const user = await authorize(token);
      if (!user || user.is_anonymous !== false || user.role !== "authenticated") {
        return reply({ error: "unauthorized" }, 401);
      }
      if (user.app_metadata?.base_operativa_ia !== true) return reply({ error: "forbidden" }, 403);

      const conversation = await readConversation(request);
      if (!conversation) return reply({ error: "invalid_input" }, 400);
      if (conversation.providerStatus) return providerStatus ? reply(providerStatus()) : reply({ error: "invalid_input" }, 400);
      const now = Date.now();
      for (const [id, at] of lastRequest) if (now - at >= 3000) lastRequest.delete(id);
      if (lastRequest.has(user.id)) return reply({ error: "rate_limit" }, 429);
      lastRequest.set(user.id, now);
      if (conversation.operational) {
        return operationalTurn ? reply(await operationalTurn(conversation.operational, user.id))
          : reply({ error: "operational_protocol_mismatch" }, 409);
      }
      if (conversation.history) {
        const retrieved = await retrieve(conversation.history);
        if (!retrieved.length) return reply({ kind: "none" });
        return reply(groundedReply(await answer(conversation.history, retrieved), retrieved, conversation.history));
      }
      return reply(validateSelection(await select(conversation.turns, catalog), catalog));
    } catch (error) {
      if (["operational_session_invalid", "operational_protocol_mismatch"].includes(error?.message)) {
        return reply({ error: error.message }, 409);
      }
      if (error?.message === "provider_quota") return reply({ error: "provider_quota" }, 429);
      if (["provider_configuration", "provider_paid_disabled", "provider_credentials_missing"].includes(error?.message)) {
        return reply({ error: "assistant_configuration" }, 503);
      }
      return reply({ error: "assistant_unavailable" }, 502);
    }
  };
}
