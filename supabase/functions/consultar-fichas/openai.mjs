import { MAX_OUTPUT_TOKENS, parseProviderOutput, postProvider } from "./provider-http.mjs";

// Structured Outputs exige todas las propiedades. Las opcionales del contrato admiten null.
function strictSchema(schema, optional = false) {
  const { type, properties, required = [], items, ...rest } = schema;
  return {
    ...rest,
    type: optional ? [type, "null"] : type,
    ...(optional && rest.enum && { enum: [...rest.enum, null] }),
    ...(properties && {
      additionalProperties: false,
      required: Object.keys(properties),
      properties: Object.fromEntries(Object.entries(properties).map(([name, value]) =>
        [name, strictSchema(value, !required.includes(name))])),
    }),
    ...(items && { items: strictSchema(items) }),
  };
}

export function openaiRequest({ apiKey, model, fetcher = fetch, reasoningEffort, maxOutputTokens = MAX_OUTPUT_TOKENS,
  timeoutMs = 20000 }) {
  return async ({ name, input, instructions, schema }) => {
    const result = await postProvider(fetcher, "https://api.openai.com/v1/responses", {
      Authorization: `Bearer ${apiKey}`,
    }, {
      model,
      instructions,
      input: JSON.stringify(input),
      store: false,
      max_output_tokens: maxOutputTokens,
      ...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {}),
      text: { format: { type: "json_schema", name, strict: true, schema: strictSchema(schema) } },
    }, { timeoutMs });
    if (result?.status !== "completed" || !Array.isArray(result.output)) throw new Error("provider_invalid_response");
    const messages = result.output.filter((item) => item?.type === "message" && item.role === "assistant");
    const parts = messages.flatMap(({ content }) => Array.isArray(content) ? content : []);
    if (parts.some((part) => part?.type !== "output_text")) throw new Error("provider_invalid_response");
    return parseProviderOutput(parts.map(({ text }) => text));
  };
}
