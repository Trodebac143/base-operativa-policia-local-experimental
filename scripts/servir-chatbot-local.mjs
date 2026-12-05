import { createServer } from "node:http";
import { Readable } from "node:stream";
import { randomUUID } from "node:crypto";
import { buildChatbot } from "./empacar-chatbot.mjs";
import { configuredProvider } from "../supabase/functions/consultar-fichas/provider.mjs";

if (!process.argv.includes("--plan-gratuito-confirmado") || !process.env.GEMINI_API_KEY) {
  throw new Error("Se requiere la clave de Cloud y confirmación de su modalidad gratuita.");
}

const { source, version } = await buildChatbot("lib/chatbot/endpoint.ts");
const { createChatbotHandler } = await import("data:text/javascript;base64," +
  Buffer.from(source + "\n//# sourceURL=chatbot-local.mjs").toString("base64"));
const provider = configuredProvider((key) => ({
  AI_PROVIDER: "gemini", AI_MODEL: "gemini-3.1-flash-lite", AI_ALLOW_PAID: "false",
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
})[key]);
const host = "127.0.0.1";
const port = 3031;
const path = "/chat";
const handler = createChatbotHandler({
  provider: provider.request, version, secret: randomUUID(),
  authorize: () => ({ id: "piloto-ficticio-local", role: "authenticated", is_anonymous: false,
    app_metadata: { base_operativa_ia: true } }),
  origins: ["http://localhost:3000", "http://127.0.0.1:3000"],
});

createServer(async (req, res) => {
  if (req.url !== path) { res.writeHead(404).end(); return; }
  const headers = new Headers(req.headers);
  headers.set("Authorization", "Bearer piloto-ficticio-local");
  const method = req.method ?? "GET";
  const request = new Request(`http://${host}:${port}${path}`, {
    method, headers, ...(method === "POST" ? { body: Readable.toWeb(req), duplex: "half" } : {}),
  });
  const reply = await handler(request);
  res.writeHead(reply.status, Object.fromEntries(reply.headers));
  res.end(await reply.text());
}).listen(port, host, () => {
  console.log(`Prototipo local con autenticación simulada · http://${host}:${port}${path}`);
});
