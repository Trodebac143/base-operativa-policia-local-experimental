import { OPERATIONAL_PROTOCOL, type Conversation, type TurnReply } from "./contracts";
import { driveTurn, type ProviderRequest } from "./dialogue";

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const ttlMs = 60 * 60 * 1000;
const maxTurns = 50;
const base64 = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const decode = (text: string) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));

type Envelope = { protocol: number; knowledge: string; userId: string; expires: number; state: Conversation };
export type TurnInput = { protocol: number; message: string; cursor?: string };

export function createOperationalTurn(request: ProviderRequest, secret: string | undefined, knowledge: string, now = Date.now) {
  // Domain separation keeps the existing runtime secret out of the conversation token.
  const key = secret && crypto.subtle.importKey("raw", encoder.encode("base-operativa/operational-state/v1\0" + secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

  async function restore(cursor: string, userId: string, signingKey: CryptoKey): Promise<Conversation> {
    try {
      if (!/^[\w-]+\.[\w-]+$/.test(cursor)) throw new Error();
      const [payload, signature] = cursor.split(".");
      if (!await crypto.subtle.verify("HMAC", signingKey, decode(signature), encoder.encode(payload))) throw new Error();
      const envelope: Envelope = JSON.parse(decoder.decode(decode(payload)));
      if (envelope.protocol !== OPERATIONAL_PROTOCOL || envelope.knowledge !== knowledge ||
          envelope.userId !== userId || envelope.expires <= now()) throw new Error();
      return envelope.state;
    } catch {
      throw new Error("operational_session_invalid");
    }
  }

  return async (input: TurnInput, userId: string): Promise<TurnReply> => {
    if (input.protocol !== OPERATIONAL_PROTOCOL) throw new Error("operational_protocol_mismatch");
    if (!key) throw new Error("provider_configuration");
    const signingKey = await key;
    const state = input.cursor ? await restore(input.cursor, userId, signingKey) : { turn: 0, entities: [] };
    if (state.turn >= maxTurns) throw new Error("operational_session_invalid");
    const { updated, ...view } = await driveTurn(state, input.message, request);
    const envelope: Envelope = { protocol: OPERATIONAL_PROTOCOL, knowledge, userId, expires: now() + ttlMs, state: updated };
    const payload = base64(encoder.encode(JSON.stringify(envelope)));
    const signature = base64(new Uint8Array(await crypto.subtle.sign("HMAC", signingKey, encoder.encode(payload))));
    return {
      protocol: OPERATIONAL_PROTOCOL, knowledge, cursor: payload + "." + signature,
      entities: updated.entities, ...view,
    };
  };
}
