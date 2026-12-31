export const FREE_TIER_MODEL_IDS = Object.freeze([
  "gemini-helium",
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash-lite"
]);

export const GEMINI_MODEL_CATALOG = Object.freeze([
  { id: "gemini-helium", name: "Gemini Helium" },
  { id: "gemini-4-hydrogen", name: "Gemini Hydrogen" },
  { id: "gemini-3.8-flash", name: "Gemini 3.8 Flash" },
  { id: "gemini-3.6-flash", name: "Gemini 3.6 Flash" },
  { id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash-Lite" },
  { id: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash-Lite" },
  { id: "gemini-2.5-flash-lite", name: "Gemini 2.5 Flash-Lite" }
]);

const catalogById = new Map(GEMINI_MODEL_CATALOG.map(model => [model.id, model]));

export function getGeminiModel(modelId) {
  return catalogById.get(modelId) || null;
}

export function unsupportedGeminiModelError() {
  return {
    status: 400,
    code: "GEMINI_UNSUPPORTED_MODEL",
    error: "Select a model from the supported free-tier model list."
  };
}

export function classifyGeminiProviderError(status, payload = {}) {
  const providerCode = payload.error?.status || payload.error?.details?.[0]?.reason || "";
  const message = String(payload.error?.message || "").toLowerCase();
  if (status === 429 || providerCode === "RESOURCE_EXHAUSTED") {
    return { status: 429, code: "GEMINI_QUOTA", error: "Gemini quota or rate limit exceeded. Try again later." };
  }
  if (providerCode === "API_KEY_INVALID" || message.includes("api key not valid") ||
      message.includes("invalid api key") || ((status === 401 || status === 403) && message.includes("api key"))) {
    return { status: 502, code: "GEMINI_INVALID_API_KEY", error: "Google rejected the Gemini API key." };
  }
  if (status === 404 || providerCode === "NOT_FOUND" ||
      message.includes("model is not found") || message.includes("model not found")) {
    return { status: 502, code: "GEMINI_MODEL_UNAVAILABLE", error: "The selected Gemini model is no longer available to this API key." };
  }
  if ((status === 400 || status === 403) &&
      (message.includes("model") || providerCode === "MODEL_PERMISSION_DENIED")) {
    return { status: 502, code: "GEMINI_MODEL_UNAVAILABLE", error: "The selected Gemini model is unavailable for this API key or region." };
  }
  return { status: 502, code: "GEMINI_PROVIDER_ERROR", error: "Gemini rejected the request. Check model access and API configuration." };
}

export async function listAvailableGeminiModels(apiKey, { fetchImpl = fetch, signal } = {}) {
  const available = new Map();
  let pageToken = "";
  for (let page = 0; page < 5; page += 1) {
    const params = new URLSearchParams({ pageSize: "1000" });
    if (pageToken) params.set("pageToken", pageToken);
    let response;
    try {
      response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models?${params}`, {
        headers: { "x-goog-api-key": apiKey },
        signal: signal || AbortSignal.timeout(7000)
      });
    } catch {
      throw Object.assign(new Error("Could not reach the Gemini model catalogue."), { code: "GEMINI_NETWORK_ERROR" });
    }
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw Object.assign(new Error(classifyGeminiProviderError(response.status, payload).error), {
        code: classifyGeminiProviderError(response.status, payload).code
      });
    }
    for (const model of payload.models || []) {
      const id = String(model.name || "").replace(/^models\//, "");
      if (FREE_TIER_MODEL_IDS.includes(id) && model.supportedGenerationMethods?.includes("generateContent")) {
        const serverModel = catalogById.get(id);
        available.set(id, {
          id,
          name: String(model.displayName || serverModel?.name || id)
        });
      }
    }
    pageToken = payload.nextPageToken || "";
    if (!pageToken) break;
  }
  return [...available.values()];
}

export async function generateGeminiContent({ apiKey, model, contents, generationConfig, signal, fetchImpl = fetch }) {
  let response;
  try {
    response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      signal,
      body: JSON.stringify({ contents, ...(generationConfig ? { generationConfig } : {}) })
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw Object.assign(new Error("Gemini request timed out."), { status: 504, code: "GEMINI_TIMEOUT" });
    }
    throw Object.assign(new Error("Gemini network request failed."), { status: 502, code: "GEMINI_NETWORK_ERROR" });
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const classified = classifyGeminiProviderError(response.status, payload);
    throw Object.assign(new Error(classified.error), { status: classified.status, code: classified.code });
  }
  return payload;
}
