import { MAX_OUTPUT_TOKENS, parseProviderOutput, postProvider } from "./provider-http.mjs";

function geminiSchema(schema) {
  const { type, properties, items } = schema;
  return {
    ...schema,
    type: type.toUpperCase(),
    ...(properties && { properties: Object.fromEntries(Object.entries(properties).map(([name, value]) => [name, geminiSchema(value)])) }),
    ...(items && { items: geminiSchema(items) }),
  };
}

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
          responseMimeType: "application/json",
          responseSchema: geminiSchema(schema),
        },
      });
    const candidate = result?.candidates?.[0];
    if (candidate?.finishReason !== "STOP" || !Array.isArray(candidate.content?.parts)) {
      throw new Error("provider_invalid_response");
    }
    return parseProviderOutput(candidate.content.parts.filter((part) => !part?.thought).map((part) => part?.text));
  };
}
