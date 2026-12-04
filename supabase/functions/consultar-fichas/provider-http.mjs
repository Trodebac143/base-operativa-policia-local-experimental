export const MAX_OUTPUT_TOKENS = 512;

const codes = new Set([
  "provider_configuration", "provider_paid_disabled", "provider_credentials_missing",
  "provider_quota", "provider_timeout", "provider_network", "provider_request_rejected",
  "provider_auth", "provider_model_unavailable", "provider_upstream",
  "provider_invalid_envelope", "provider_blocked", "provider_truncated", "provider_incomplete",
  "provider_invalid_json", "provider_schema", "provider_invalid_selection",
]);

export class ProviderError extends Error {
  constructor(code, status) {
    super(code);
    this.status = status;
  }
}

export function providerDiagnostic(error) {
  if (!(error instanceof ProviderError) || !codes.has(error.message)) return { code: "unexpected" };
  const status = error.status;
  return { code: error.message, ...(Number.isInteger(status) && status >= 400 && status <= 599 && { upstreamStatus: status }) };
}

export async function postProvider(fetcher, url, headers, body) {
  const signal = AbortSignal.timeout(20000);
  try {
    const response = await fetcher(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      signal,
      body: JSON.stringify(body),
    });
    const status = response.status;
    if (!response.ok) {
      // Google and OpenAI can include user data in error bodies. Keep only the status.
      await response.body?.cancel().catch(() => {});
      if (status === 429) throw new ProviderError("provider_quota", status);
      if (status === 401 || status === 403) throw new ProviderError("provider_auth", status);
      if (status === 404) throw new ProviderError("provider_model_unavailable", status);
      if (status === 408 || status === 504) throw new ProviderError("provider_timeout", status);
      if (status >= 500) throw new ProviderError("provider_upstream", status);
      throw new ProviderError("provider_request_rejected", status);
    }
    try {
      return await response.json();
    } catch (error) {
      if (signal.aborted) throw error;
      throw new ProviderError("provider_invalid_envelope");
    }
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (signal.aborted || error?.name === "TimeoutError") throw new ProviderError("provider_timeout");
    throw new ProviderError("provider_network");
  }
}

export function parseProviderOutput(parts) {
  if (!parts.length || parts.some((text) => typeof text !== "string")) {
    throw new ProviderError("provider_invalid_envelope");
  }
  let value;
  try {
    value = JSON.parse(parts.join(""));
  } catch {
    throw new ProviderError("provider_invalid_json");
  }
  if (!value || Array.isArray(value) || typeof value !== "object") throw new ProviderError("provider_schema");
  return value;
}
