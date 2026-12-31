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
  return { status: 502, code: "GEMINI_PROVIDER_ERROR", error: "Gemini rejected the request. Check model access and API configuration." };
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
