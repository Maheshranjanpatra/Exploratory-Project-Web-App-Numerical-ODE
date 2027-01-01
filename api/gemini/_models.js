export const GEMINI_FREE_MODELS = Object.freeze([
  Object.freeze({ id: "gemini-helium", name: "Gemini Helium" }),
  Object.freeze({ id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen" }),
  Object.freeze({ id: "gemini-3.8-flash", name: "Gemini 3.8 Flash" }),
  Object.freeze({ id: "gemini-3.6-flash", name: "Gemini 3.6 Flash" }),
  Object.freeze({ id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash-Lite" })
]);
const SUPPORTED = new Set(GEMINI_FREE_MODELS.map(model => model.id));

export function isSupportedGeminiModel(modelId) {
  return typeof modelId === "string" && SUPPORTED.has(modelId);
}

export function isValidGeminiModel(modelId) {
  return typeof modelId === "string" &&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(modelId);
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
  if (status === 500 || status === 503) {
    return { status: 503, code: "GEMINI_BUSY", error: "Gemini is busy, try again." };
  }
  return { status: 502, code: "GEMINI_PROVIDER_ERROR", error: "Gemini rejected the request." };
}

function sanitiseProviderDetail(message) {
  return String(message || "")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[redacted]")
    .replace(/Bearer\s+[^\s]+/gi, "Bearer [redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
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
    if (error.name === "AbortError" || error.name === "TimeoutError") {
      throw Object.assign(new Error("Gemini request timed out."), { status: 504, code: "GEMINI_TIMEOUT" });
    }
    throw Object.assign(new Error("Gemini network request failed."), { status: 502, code: "GEMINI_NETWORK_ERROR" });
  }
  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    if (error.name === "AbortError" || error.name === "TimeoutError") {
      throw Object.assign(new Error("Gemini request timed out."), { status: 504, code: "GEMINI_TIMEOUT" });
    }
    payload = {};
  }
  if (!response.ok) {
    const providerStatus = payload.error?.status || payload.error?.details?.[0]?.reason || "";
    const providerMessage = String(payload.error?.message || "");
    console.error("Gemini provider error", {
      httpStatus: response.status,
      errorStatus: providerStatus,
      errorMessage: providerMessage
    });
    const classified = classifyGeminiProviderError(response.status, payload);
    const detail = sanitiseProviderDetail(providerMessage);
    const message = classified.code === "GEMINI_PROVIDER_ERROR" && detail
      ? `${classified.error} ${detail}`
      : classified.error;
    throw Object.assign(new Error(message), {
      status: classified.status,
      code: classified.code,
      providerStatus,
      providerMessage: detail
    });
  }
  return payload;
}
