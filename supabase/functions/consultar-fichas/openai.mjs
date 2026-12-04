import { MAX_OUTPUT_TOKENS, parseProviderOutput, postProvider, ProviderError } from "./provider-http.mjs";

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

export function openaiRequest({ apiKey, model, fetcher = fetch }) {
  return async ({ name, input, instructions, schema }) => {
    const result = await postProvider(fetcher, "https://api.openai.com/v1/responses", {
      Authorization: `Bearer ${apiKey}`,
    }, {
      model,
      instructions,
      input: JSON.stringify(input),
      store: false,
      max_output_tokens: MAX_OUTPUT_TOKENS,
      text: { format: { type: "json_schema", name, strict: true, schema: strictSchema(schema) } },
    });
    if (result?.status === "incomplete") {
      const reason = result.incomplete_details?.reason;
      throw new ProviderError(reason === "max_output_tokens" ? "provider_truncated"
        : reason === "content_filter" ? "provider_blocked" : "provider_incomplete");
    }
    if (result?.status !== "completed" || !Array.isArray(result.output)) throw new ProviderError("provider_invalid_envelope");
    const messages = result.output.filter((item) => item?.type === "message" && item.role === "assistant");
    const parts = messages.flatMap(({ content }) => Array.isArray(content) ? content : []);
    if (parts.some((part) => part?.type === "refusal")) throw new ProviderError("provider_blocked");
    if (parts.some((part) => part?.type !== "output_text")) throw new ProviderError("provider_invalid_envelope");
    return parseProviderOutput(parts.map(({ text }) => text));
  };
}
