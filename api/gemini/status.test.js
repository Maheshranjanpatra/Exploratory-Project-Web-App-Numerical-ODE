import test from "node:test";
import assert from "node:assert/strict";
import handler from "./status.js";
import { GEMINI_MODEL_CATALOG } from "./_models.js";

const request = model => new Request(`https://example.test/api/gemini/status?model=${encodeURIComponent(model || "")}`);

test("status reports missing key and server catalogue without requiring a selected model", async t => {
  const previousKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  });
  const response = await handler(request(""));
  const body = await response.json();
  assert.equal(body.connectionStatus, "missing_api_key");
  assert.equal(body.catalog.length, GEMINI_MODEL_CATALOG.length);
  assert.equal(body.catalog[0].id, GEMINI_MODEL_CATALOG[0].id);
});

test("status dynamically returns generateContent models and preserves pagination", async t => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = "test-key";
  let calls = 0;
  globalThis.fetch = async url => {
    calls += 1;
    if (calls === 1) {
      return new Response(JSON.stringify({
        models: [{ name: `models/${GEMINI_MODEL_CATALOG[0].id}`, displayName: "Official First", supportedGenerationMethods: ["generateContent"] }],
        nextPageToken: "next"
      }), { status: 200 });
    }
    assert.match(url, /pageToken=next/);
    return new Response(JSON.stringify({
      models: [{ name: `models/${GEMINI_MODEL_CATALOG[1].id}`, displayName: "Official Second", supportedGenerationMethods: ["generateContent"] }]
    }), { status: 200 });
  };
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
    globalThis.fetch = previousFetch;
  });
  const response = await handler(request(""));
  const body = await response.json();
  assert.equal(body.connectionStatus, "catalog_ready");
  assert.deepEqual(body.availableModelIds, [GEMINI_MODEL_CATALOG[0].id, GEMINI_MODEL_CATALOG[1].id]);
  assert.equal(body.catalog[0].name, "Official First");
  assert.equal(calls, 2);
});

test("status classifies invalid API key separately", async t => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = "invalid";
  globalThis.fetch = async () => new Response(JSON.stringify({
    error: { message: "API key not valid." }
  }), { status: 401 });
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
    globalThis.fetch = previousFetch;
  });
  const response = await handler(request(GEMINI_MODEL_CATALOG[0].id));
  const body = await response.json();
  assert.equal(body.connectionStatus, "invalid_api_key");
  assert.equal(body.statusErrorCode, "GEMINI_INVALID_API_KEY");
});
