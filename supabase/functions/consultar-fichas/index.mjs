import data from "./catalog-source.json" with { type: "json" };
import { cachedRetriever } from "./retrieval.mjs";
import { createHandler } from "./core.mjs";
import { createAssistantContract } from "./assistant-contract.mjs";
import { configuredProvider } from "./provider.mjs";
import { createOperationalTurn, knowledgeVersion } from "./operational.mjs";

const project = Deno.env.get("SUPABASE_URL");
const apikey = Deno.env.get("SUPABASE_ANON_KEY");
const origins = (Deno.env.get("IA_ALLOWED_ORIGINS") ?? "http://localhost:3000,http://localhost:5173")
  .split(",").map((origin) => origin.trim());

origins.push(
  "https://trodebac143.github.io",
  "https://base-operativa-ia-experimental.vicentefy.chatgpt.site",
  "https://6ce07b0b973c81918d71e5277aabeae2--3000--preview.chatgpt.site",
);

const getProvider = () => configuredProvider((name) => Deno.env.get(name));
const assistant = createAssistantContract((request) => getProvider().request(request));
const operationalTurn = createOperationalTurn((request) => {
  const provider = getProvider();
  if (provider.status.provider !== "gemini" || provider.status.model !== "gemini-3.1-flash-lite" || provider.status.allowPaid) {
    throw new Error("provider_configuration");
  }
  return provider.request(request);
},
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), knowledgeVersion);

Deno.serve(createHandler({
  origins,
  catalog: data.catalog,
  retrieve: cachedRetriever(data.knowledge, {
    url: "https://trodebac143.github.io/base-operativa-policia-local-experimental/asistente-catalogo.json",
  }),
  ...assistant,
  operationalTurn,
  providerStatus: () => getProvider().status,
  authorize: async (token) => {
    const response = await fetch(`${project}/auth/v1/user`, {
      headers: { apikey, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw new Error("auth_unavailable");
    return await response.json();
  },
}));
