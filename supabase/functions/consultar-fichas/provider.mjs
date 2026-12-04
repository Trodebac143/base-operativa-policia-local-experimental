import { geminiRequest } from "./gemini.mjs";
import { openaiRequest } from "./openai.mjs";

import { ProviderError } from "./provider-http.mjs";

const defaultProvider = "gemini";
const defaultModel = "gemini-3.1-flash-lite";

const providers = {
  gemini: {
    secret: "GEMINI_API_KEY",
    models: new Set([defaultModel, "gemini-3.5-flash-lite"]),
    requiresPaid: false,
    create: geminiRequest,
  },
  openai: {
    secret: "OPENAI_API_KEY",
    models: new Set(["gpt-4.1-mini", "gpt-4o-mini"]),
    requiresPaid: true,
    create: openaiRequest,
  },
};

export function configuredProvider(getEnv, fetcher = fetch) {
  const provider = getEnv("AI_PROVIDER") ?? defaultProvider;
  const model = getEnv("AI_MODEL") ?? defaultModel;
  const paidSetting = getEnv("AI_ALLOW_PAID") ?? "false";
  if (!Object.hasOwn(providers, provider) || (paidSetting !== "false" && paidSetting !== "true")) {
    throw new ProviderError("provider_configuration");
  }
  const definition = providers[provider];
  if (!definition.models.has(model)) throw new ProviderError("provider_configuration");
  const allowPaid = paidSetting === "true";
  if (definition.requiresPaid && !allowPaid) throw new ProviderError("provider_paid_disabled");
  const apiKey = getEnv(definition.secret)?.trim();
  if (!apiKey) throw new ProviderError("provider_credentials_missing");
  return { status: { provider, model, allowPaid }, request: definition.create({ apiKey, model, fetcher }) };
}
