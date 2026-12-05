import { acceptsMessage, acceptsStrategy, answerChatbot, type Strategy } from "./core";
import type { ProviderRequest } from "../operational/dialogue";

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const lifetime = 60 * 60 * 1000;
const maxBody = 20000;
const maxTurns = 10;
const base64 = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const decode = (value: string) => Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));

type History = Awaited<ReturnType<typeof answerChatbot>>["state"];
type Session = { userId: string; version: string; strategy: Strategy; expires: number; history: History };
type Account = { id: string; role: string; is_anonymous: boolean; app_metadata?: { base_operativa_ia?: boolean } };
type HandlerConfig = {
  authorize: (token: string) => Account | null | Promise<Account | null>;
  provider: ProviderRequest;
  secret: string;
  version: string;
  origins: readonly string[];
  now?: () => number;
};

async function readInput(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json") || !request.body) return;
  const reader = request.body.getReader();
  const utf8 = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const current = await reader.read();
      if (current.done) break;
      bytes += current.value.byteLength;
      if (bytes > maxBody) { await reader.cancel(); return; }
      text += utf8.decode(current.value, { stream: true });
    }
    const input = JSON.parse(text + utf8.decode());
    if (!acceptsMessage(input?.message) || !acceptsStrategy(input?.strategy) ||
      (input.cursor !== undefined && (typeof input.cursor !== "string" || !/^[\w-]+\.[\w-]+$/.test(input.cursor)))) return;
    return { message: input.message.trim() as string, strategy: input.strategy as Strategy, cursor: input.cursor as string | undefined };
  } catch {
    return;
  } finally {
    reader.releaseLock();
  }
}

export function createChatbotHandler({ authorize, provider, secret, version, origins, now = Date.now }: HandlerConfig) {
  const key = secret ? crypto.subtle.importKey("raw", encoder.encode("base-operativa/chatbot-generativo/v1\0" + secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]) : undefined;
  const last = new Map<string, number>();
  const inflight = new Set<string>();

  async function restore(cursor: string, userId: string, strategy: Strategy, signer: CryptoKey) {
    try {
      const [payload, signature] = cursor.split(".");
      if (!await crypto.subtle.verify("HMAC", signer, decode(signature), encoder.encode(payload))) return;
      const session = JSON.parse(decoder.decode(decode(payload))) as Session;
      return session.userId === userId && session.version === version && session.strategy === strategy &&
        session.expires > now() && session.history.user.length < maxTurns ? session.history : undefined;
    } catch {
      return undefined;
    }
  }

  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get("origin");
    const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
    const reply = (data: unknown, status = 200) => Response.json(data, { headers, status });
    if (origin && !origins.includes(origin)) return reply({ error: "origin" }, 403);
    if (origin) headers.set("Access-Control-Allow-Origin", origin);
    if (request.method === "OPTIONS") {
      headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
      headers.set("Access-Control-Allow-Headers", "authorization, apikey, content-type");
      return new Response(null, { headers, status: 204 });
    }
    if (request.method !== "POST") return reply({ error: "method" }, 405);
    const token = request.headers.get("Authorization")?.match(/^Bearer (\S{1,8192})$/i)?.[1];
    if (!token) return reply({ error: "unauthorized" }, 401);
    try {
      const user = await authorize(token);
      if (!user?.id || user.role !== "authenticated" || user.is_anonymous !== false) return reply({ error: "unauthorized" }, 401);
      if (user.app_metadata?.base_operativa_ia !== true) return reply({ error: "forbidden" }, 403);
      const input = await readInput(request);
      if (!input) return reply({ error: "invalid_input" }, 400);
      if (!key) return reply({ error: "assistant_configuration" }, 503);
      const signer = await key;
      const history = input.cursor ? await restore(input.cursor, user.id, input.strategy, signer) : { user: [] as string[] };
      if (!history) return reply({ error: "session_invalid" }, 409);
      const instant = now();
      for (const [id, at] of last) if (instant - at >= 3000) last.delete(id);
      if (last.has(user.id) || inflight.has(user.id)) return reply({ error: "rate_limit" }, 429);
      last.set(user.id, instant);
      inflight.add(user.id);
      try {
        const { reply: result, state } = await answerChatbot(provider, input.strategy, input.message, history);
        const session: Session = { userId: user.id, strategy: input.strategy, version, expires: now() + lifetime, history: state };
        const payload = base64(encoder.encode(JSON.stringify(session)));
        const signature = base64(new Uint8Array(await crypto.subtle.sign("HMAC", signer, encoder.encode(payload))));
        return reply({ ...result, cursor: payload + "." + signature });
      } finally {
        inflight.delete(user.id);
      }
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      if (code === "provider_quota") return reply({ error: code }, 429);
      if (["provider_configuration", "provider_paid_disabled", "provider_credentials_missing"].includes(code)) {
        return reply({ error: "assistant_configuration" }, 503);
      }
      return reply({ error: "assistant_unavailable" }, 502);
    }
  };
}
