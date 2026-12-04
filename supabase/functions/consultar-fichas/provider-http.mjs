export const MAX_OUTPUT_TOKENS = 512;

export async function postProvider(fetcher, url, headers, body, { timeoutMs = 20000 } = {}) {
  let response;
  try {
    response = await fetcher(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("provider_http_error");
  }
  if (response.status === 429) throw new Error("provider_quota");
  if (!response.ok) throw new Error("provider_http_error");
  try {
    return await response.json();
  } catch {
    throw new Error("provider_invalid_response");
  }
}

export function parseProviderOutput(parts) {
  if (!Array.isArray(parts) || !parts.length || parts.some((text) => typeof text !== "string")) {
    throw new Error("provider_invalid_response");
  }
  try {
    const value = JSON.parse(parts.join(""));
    if (!value || Array.isArray(value) || typeof value !== "object") throw new Error();
    return value;
  } catch {
    throw new Error("provider_invalid_response");
  }
}
