import test from "node:test";
import assert from "node:assert/strict";
import handler from "./connection.js";
import { GEMINI_MODEL_CATALOG } from "./_models.js";

const request = model => new Request("https://example.test/api/gemini/test", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ model })
});

test("connection test reports missing server API key", async t => {
  const previousKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  });
  const response = await handler(request(GEMINI_MODEL_CATALOG[0].id));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, "GEMINI_MISSING_API_KEY");
});

test("connection test makes a real-shaped request and never returns its API key", async t => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = "server-test-secret";
  globalThis.fetch = async (url, options) => {
    assert.match(url, new RegExp(`${GEMINI_MODEL_CATALOG[0].id}:generateContent`));
    assert.equal(options.headers["x-goog-api-key"], "server-test-secret");
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "OK" }] } }]
    }), { status: 200 });
  };
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
    globalThis.fetch = previousFetch;
  });
  const response = await handler(request(GEMINI_MODEL_CATALOG[0].id));
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(result, { success: true, model: GEMINI_MODEL_CATALOG[0].id });
  assert.equal(JSON.stringify(result).includes("server-test-secret"), false);
});

test("connection test distinguishes invalid keys and unsupported models", async t => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = "invalid-test-secret";
  globalThis.fetch = async () => new Response(JSON.stringify({
    error: { message: "API key not valid." }
  }), { status: 401 });
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
    globalThis.fetch = previousFetch;
  });

  const invalidKey = await handler(request(GEMINI_MODEL_CATALOG[0].id));
  assert.equal((await invalidKey.json()).code, "GEMINI_INVALID_API_KEY");

  let fetched = false;
  globalThis.fetch = async () => {
    fetched = true;
    throw new Error("Unsupported models should not reach Google.");
  };
  const unsupported = await handler(request("arbitrary-model"));
  assert.equal((await unsupported.json()).code, "GEMINI_UNSUPPORTED_MODEL");
  assert.equal(fetched, false);
});
