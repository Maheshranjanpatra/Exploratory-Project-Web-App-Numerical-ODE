import { GEMINI_MODEL_CATALOG, getGeminiModel, listAvailableGeminiModels } from "./_models.js";

function response(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

export default async function handler(request) {
  if (request.method !== "GET") return response({ error: "Method not allowed." }, 405);
  const selectedModel = new URL(request.url).searchParams.get("model") || "";
  const apiKey = process.env.GEMINI_API_KEY;
  const modelIsAllowed = Boolean(getGeminiModel(selectedModel));
  const base = {
    configured: Boolean(apiKey),
    selectedModel,
    modelIsAllowed,
    defaultModel: GEMINI_MODEL_CATALOG[0].id,
    catalog: GEMINI_MODEL_CATALOG,
    availableModelIds: null,
    connectionStatus: "not_tested"
  };
  if (!apiKey) return response({ ...base, connectionStatus: "missing_api_key" });
  if (!modelIsAllowed) return response({ ...base, connectionStatus: "unsupported_model" });

  try {
    const availableModelIds = await listAvailableGeminiModels(apiKey);
    const selectedModelAvailable = availableModelIds.includes(selectedModel);
    return response({
      ...base,
      availableModelIds,
      selectedModelAvailable,
      connectionStatus: selectedModelAvailable ? "ready_to_test" : "model_unavailable"
    });
  } catch (error) {
    const connectionStatus = error.code === "GEMINI_INVALID_API_KEY"
      ? "invalid_api_key"
      : error.code === "GEMINI_NETWORK_ERROR" ? "network_error"
        : error.code === "GEMINI_QUOTA" ? "quota_exceeded" : "status_unavailable";
    return response({
      ...base,
      connectionStatus,
      statusError: error.message,
      statusErrorCode: error.code || "GEMINI_PROVIDER_ERROR"
    });
  }
}
