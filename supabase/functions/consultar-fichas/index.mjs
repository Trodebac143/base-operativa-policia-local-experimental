import data from "./catalog-source.json" with { type: "json" };
import { cachedRetriever } from "./retrieval.mjs";
import { createHandler } from "./core.mjs";
import { geminiGrounding, geminiSelector } from "./gemini.mjs";

const project = Deno.env.get("SUPABASE_URL");
const apikey = Deno.env.get("SUPABASE_ANON_KEY");
const origins = (Deno.env.get("IA_ALLOWED_ORIGINS") ?? "http://localhost:3000,http://localhost:5173")
  .split(",").map((origin) => origin.trim());

origins.push(
  "https://trodebac143.github.io",
  "https://base-operativa-ia-experimental.vicentefy.chatgpt.site",
  "https://6ce07b0b973c81918d71e5277aabeae2--3000--preview.chatgpt.site",
);

const provider = { apiKey: Deno.env.get("GEMINI_API_KEY"), model: "gemini-3.1-flash-lite" };

Deno.serve(createHandler({
  origins,
  catalog: data.catalog,
  retrieve: cachedRetriever(data.knowledge, {
    url: "https://trodebac143.github.io/base-operativa-policia-local-experimental/asistente-catalogo.json",
  }),
  select: geminiSelector(provider),
  answer: geminiGrounding(provider),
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
