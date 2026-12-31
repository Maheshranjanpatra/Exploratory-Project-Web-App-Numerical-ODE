import { GEMINI_MODEL_CATALOG, getGeminiModel, listAvailableGeminiModels } from "./_models.js";

function response(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

export default async function handler(request) {
  if (request.method !== "GET") return response({ error: "Method not allowed." }, 405);
  const selectedModel = new URL(request.url, "http://localhost").searchParams.get("model") || "";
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
  if (selectedModel && !modelIsAllowed) return response({ ...base, connectionStatus: "unsupported_model" });

  try {
    const availableModels = await listAvailableGeminiModels(apiKey);
    const availableModelIds = availableModels.map(model => model.id);
    const selectedModelAvailable = selectedModel ? availableModelIds.includes(selectedModel) : false;
    return response({
      ...base,
      catalog: availableModels,
      availableModelIds,
      selectedModelAvailable,
      connectionStatus: !selectedModel ? "catalog_ready"
        : selectedModelAvailable ? "ready_to_test" : "model_unavailable"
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
