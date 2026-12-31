import test from "node:test";
import assert from "node:assert/strict";
import {
  GEMINI_MODEL_CATALOG,
  classifyGeminiProviderError,
  getGeminiModel,
  listAvailableGeminiModels,
  unsupportedGeminiModelError
} from "./_models.js";

test("curated Gemini models are allowlisted and unknown browser selections are rejected", () => {
  assert.ok(GEMINI_MODEL_CATALOG.length > 0);
  for (const model of GEMINI_MODEL_CATALOG) {
    assert.equal(getGeminiModel(model.id), model);
  }
  assert.equal(getGeminiModel("arbitrary-model"), null);
  assert.equal(unsupportedGeminiModelError().code, "GEMINI_UNSUPPORTED_MODEL");
});

test("model availability intersects the curated catalogue with generateContent support", async () => {
  const ids = await listAvailableGeminiModels("test-key", {
    fetchImpl: async () => new Response(JSON.stringify({
      models: [
        { name: `models/${GEMINI_MODEL_CATALOG[0].id}`, supportedGenerationMethods: ["generateContent"] },
        { name: `models/${GEMINI_MODEL_CATALOG[1].id}`, supportedGenerationMethods: ["embedContent"] },
        { name: "models/not-allowlisted", supportedGenerationMethods: ["generateContent"] }
      ]
    }), { status: 200 })
  });
  assert.deepEqual(ids, [GEMINI_MODEL_CATALOG[0].id]);
});

test("Gemini provider errors are classified without returning provider details", () => {
  assert.equal(classifyGeminiProviderError(401, { error: { message: "API key not valid." } }).code, "GEMINI_INVALID_API_KEY");
  assert.equal(classifyGeminiProviderError(429).code, "GEMINI_QUOTA");
  assert.equal(classifyGeminiProviderError(404).code, "GEMINI_MODEL_UNAVAILABLE");
});
