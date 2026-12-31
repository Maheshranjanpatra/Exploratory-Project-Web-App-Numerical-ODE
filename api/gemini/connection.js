import { generateGeminiContent, getGeminiModel, unsupportedGeminiModelError } from "./_models.js";

function response(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

export default async function handler(request) {
  if (request.method !== "POST") return response({ error: "Method not allowed." }, 405);
  let input;
  try {
    const text = await request.text();
    if (text.length > 2048) return response({ error: "Request body is too large." }, 413);
    input = JSON.parse(text);
  } catch {
    return response({ error: "Invalid JSON request.", code: "INVALID_REQUEST" }, 400);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return response({ error: "GEMINI_API_KEY is not configured on this deployment.", code: "GEMINI_MISSING_API_KEY" }, 503);
  }
  const model = input && typeof input === "object" && typeof input.model === "string" ? input.model : "";
  if (!getGeminiModel(model)) {
    const unsupported = unsupportedGeminiModelError();
    return response(unsupported, unsupported.status);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const payload = await generateGeminiContent({
      apiKey,
      model,
      signal: controller.signal,
      contents: [{ role: "user", parts: [{ text: "Reply with OK." }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 4 }
    });
    const text = payload.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("").trim();
    if (!text) {
      return response({ error: "Gemini accepted the request but returned no text.", code: "GEMINI_EMPTY_RESPONSE" }, 502);
    }
    return response({ success: true, model });
  } catch (error) {
    return response({ error: error.message, code: error.code || "GEMINI_PROVIDER_ERROR" }, error.status || 502);
  } finally {
    clearTimeout(timeout);
  }
}
