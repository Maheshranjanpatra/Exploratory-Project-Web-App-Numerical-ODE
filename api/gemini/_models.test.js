import test from "node:test";
import assert from "node:assert/strict";
import { classifyGeminiProviderError, generateGeminiContent, isValidGeminiModel } from "./_models.js";

test("accepts a simple model ID and rejects missing or malformed IDs", () => {
  assert.equal(isValidGeminiModel("gemini-2.5-flash"), true);
  assert.equal(isValidGeminiModel(""), false);
  assert.equal(isValidGeminiModel("../models"), false);
  assert.equal(isValidGeminiModel("a".repeat(129)), false);
});

test("Gemini provider errors are classified without returning provider details", () => {
  assert.equal(classifyGeminiProviderError(401, { error: { message: "API key not valid." } }).code, "GEMINI_INVALID_API_KEY");
  assert.equal(classifyGeminiProviderError(429).code, "GEMINI_QUOTA");
  assert.equal(classifyGeminiProviderError(404).code, "GEMINI_MODEL_UNAVAILABLE");
});

test("AbortError and TimeoutError both become Gemini timeout errors", async () => {
  for (const name of ["AbortError", "TimeoutError"]) {
    await assert.rejects(
      generateGeminiContent({
        apiKey: "test",
        model: "gemini-helium",
        contents: [],
        fetchImpl: async () => {
          throw Object.assign(new Error("timed out"), { name });
        }
      }),
      error => error.code === "GEMINI_TIMEOUT" && error.status === 504
    );
  }
});
