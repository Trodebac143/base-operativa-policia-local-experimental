import { parseProviderOutput, postProvider } from "./provider-http.mjs";
import { createAssistantContract } from "./assistant-contract.mjs";

function geminiSchema(schema) {
  const { type, properties, items } = schema;
  return {
    ...schema,
    type: type.toUpperCase(),
    ...(properties && { properties: Object.fromEntries(Object.entries(properties).map(([name, value]) => [name, geminiSchema(value)])) }),
    ...(items && { items: geminiSchema(items) }),
  };
}

export function geminiRequest({ apiKey, model = "gemini-3.1-flash-lite", fetcher = fetch }) {
  return async ({ name, input, instructions, schema }) => {
    const result = await postProvider(fetcher,
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      { "x-goog-api-key": apiKey }, {
        systemInstruction: { parts: [{ text: instructions }] },
        contents: [{ role: "user", parts: [{ text: JSON.stringify(input) }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: name === "operational_turn_v2" ? 1800 : 1024,
          thinkingConfig: { thinkingLevel: "MINIMAL" },
          responseMimeType: "application/json",
          responseSchema: geminiSchema(schema),
        },
      }, { timeoutMs: 45000 });
    const candidate = result?.candidates?.[0];
    if (candidate?.finishReason !== "STOP" || !Array.isArray(candidate.content?.parts)) {
      throw new Error("provider_invalid_response");
    }
    return parseProviderOutput(candidate.content.parts.filter((part) => !part?.thought).map((part) => part?.text));
  };
}

// Keep the direct adapter entry points used by existing tests and callers.
export function geminiSelector(config) {
  return createAssistantContract(geminiRequest(config)).select;
}

export function geminiGrounding(config) {
  return createAssistantContract(geminiRequest(config)).answer;
}
