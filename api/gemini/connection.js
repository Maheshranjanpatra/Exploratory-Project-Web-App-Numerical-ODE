import { generateGeminiContent, isSupportedGeminiModel } from "./_models.js";

function response(res, body, status = 200) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

export default async function handler(request, res) {
  if (request.method !== "POST") return response(res, { error: "Method not allowed." }, 405);
  let input = request.body;
  try {
    if (typeof input === "string") {
      if (Buffer.byteLength(input, "utf8") > 2048) return response(res, { error: "Request body is too large." }, 413);
      input = JSON.parse(input);
    } else if (Buffer.byteLength(JSON.stringify(input || {}), "utf8") > 2048) {
      return response(res, { error: "Request body is too large." }, 413);
    }
  } catch {
    return response(res, { error: "Invalid JSON request.", code: "INVALID_REQUEST" }, 400);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return response(res, { error: "GEMINI_API_KEY is not configured on this deployment.", code: "GEMINI_MISSING_API_KEY" }, 503);
  }
  const model = input && typeof input === "object" && typeof input.model === "string" ? input.model : "";
  if (!isSupportedGeminiModel(model)) {
    return response(res, {
      error: "Select one of the curated free-tier Gemini models.",
      code: "GEMINI_UNSUPPORTED_MODEL"
    }, 400);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const payload = await generateGeminiContent({
      apiKey,
      model,
      signal: controller.signal,
      contents: [{ role: "user", parts: [{ text: "Reply with exactly OK." }] }],
      generationConfig: { maxOutputTokens: 1024 }
    });
    const text = payload.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("").trim();
    if (!text) {
      return response(res, { error: "Gemini accepted the request but returned no text.", code: "GEMINI_EMPTY_RESPONSE" }, 502);
    }
    return response(res, { success: true, model });
  } catch (error) {
    console.error("Gemini connection error", {
      status: error.status,
      code: error.code,
      message: error.message
    });
    return response(res, { error: error.message, code: error.code || "GEMINI_PROVIDER_ERROR" }, error.status || 502);
  } finally {
    clearTimeout(timeout);
  }
}
