import { configuredProvider } from "../consultar-fichas/provider.mjs";
import { createChatbotHandler } from "../../../lib/chatbot/endpoint.ts";

const read = (name) => Deno.env.get(name);
const project = read("SUPABASE_URL");
const apikey = read("SUPABASE_ANON_KEY");
const origins = (read("CHATBOT_ALLOWED_ORIGINS") ?? "").split(",").map((value) => value.trim()).filter(Boolean);

Deno.serve(createChatbotHandler({
  origins,
  secret: read("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  version: __CHATBOT_PACKAGE_VERSION__,
  provider: async (request) => {
    const provider = configuredProvider(read);
    if (provider.status.provider !== "gemini" || provider.status.model !== "gemini-3.1-flash-lite" || provider.status.allowPaid) {
      throw new Error("provider_configuration");
    }
    return provider.request(request);
  },
  authorize: async (token) => {
    if (!project || !apikey) throw new Error("provider_configuration");
    const response = await fetch(project + "/auth/v1/user", {
      headers: { apikey, Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw new Error("auth_unavailable");
    return response.json();
  },
}));
