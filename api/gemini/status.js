import { GEMINI_FREE_MODELS } from "./_models.js";

function response(res, body, status = 200) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

export default async function handler(request, res) {
  if (request.method !== "GET") return response(res, { error: "Method not allowed." }, 405);
  const apiKey = process.env.GEMINI_API_KEY;
  const catalogue = GEMINI_FREE_MODELS.map(model => ({ ...model, curatedFreeTier: true }));
  if (!apiKey) return response(res, { configured: false, catalogue, discovery: { status: "unavailable" } });
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    let provider;
    try {
      provider = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", {
        headers: { "x-goog-api-key": apiKey }, signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }
    const payload = await provider.json().catch(() => ({}));
    if (!provider.ok) return response(res, { configured: true, catalogue, discovery: { status: "error", error: "The current API key could not list models." } });
    const listed = new Set((payload.models || []).map(model => String(model.name || "").replace(/^models\//, "")));
    const generateContent = new Set((payload.models || []).filter(model => (model.supportedGenerationMethods || []).includes("generateContent")).map(model => String(model.name || "").replace(/^models\//, "")));
    return response(res, { configured: true, catalogue: catalogue.map(model => ({ ...model, listed: listed.has(model.id), generateContent: generateContent.has(model.id) })), discovery: { status: "ok" } });
  } catch {
    return response(res, { configured: true, catalogue, discovery: { status: "error", error: "Live model discovery failed." } });
  }
}
