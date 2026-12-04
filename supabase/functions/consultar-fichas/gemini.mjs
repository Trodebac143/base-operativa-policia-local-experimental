import { MAX_OUTPUT_TOKENS, parseProviderOutput, postProvider, ProviderError } from "./provider-http.mjs";

const blocked = new Set([
  "SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII",
  "IMAGE_SAFETY", "IMAGE_PROHIBITED_CONTENT", "MODEL_ARMOR",
]);

export function geminiRequest({ apiKey, model, fetcher = fetch }) {
  return async ({ input, instructions, schema }) => {
    const result = await postProvider(fetcher,
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      { "x-goog-api-key": apiKey }, {
        systemInstruction: { parts: [{ text: instructions }] },
        contents: [{ role: "user", parts: [{ text: JSON.stringify(input) }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          thinkingConfig: { thinkingLevel: "MINIMAL" },
          responseMimeType: "application/json",
          responseJsonSchema: schema,
        },
      });
    const candidate = result?.candidates?.[0];
    const reason = candidate?.finishReason;
    if (reason === "MAX_TOKENS") throw new ProviderError("provider_truncated");
    if (blocked.has(reason) || (!candidate && result?.promptFeedback?.blockReason &&
        result.promptFeedback.blockReason !== "BLOCK_REASON_UNSPECIFIED")) {
      throw new ProviderError("provider_blocked");
    }
    if (reason && reason !== "STOP") throw new ProviderError("provider_incomplete");
    if (reason !== "STOP" || !Array.isArray(candidate?.content?.parts)) {
      throw new ProviderError("provider_invalid_envelope");
    }
    return parseProviderOutput(candidate.content.parts.filter((part) => !part?.thought).map((part) => part?.text));
  };
}
