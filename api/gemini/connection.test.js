import test from "node:test";
import assert from "node:assert/strict";
import handler from "./connection.js";

function invoke(body, method = "POST") {
  const response = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(value) { this.body = value; }
  };
  return handler({ method, body }, response).then(() => ({
    ...response,
    json() { return Promise.resolve(JSON.parse(this.body)); }
  }));
}

test("connection test reports missing server API key", async t => {
  const previousKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  });
  const response = await invoke({ model: "gemini-helium" });
  assert.equal(response.statusCode, 503);
  assert.equal((await response.json()).code, "GEMINI_MISSING_API_KEY");
});

test("connection test makes a real-shaped request and never returns its API key", async t => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = "server-test-secret";
  let requestedModel = "";
  globalThis.fetch = async (url, options) => {
    assert.match(url, new RegExp(`${requestedModel}:generateContent`));
    assert.equal(options.headers["x-goog-api-key"], "server-test-secret");
    const body = JSON.parse(options.body);
    assert.equal(body.generationConfig.maxOutputTokens, 1024);
    assert.equal(body.generationConfig.temperature, undefined);
    assert.equal(body.generationConfig.thinkingConfig, undefined);
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "OK" }] } }]
    }), { status: 200 });
  };
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
    globalThis.fetch = previousFetch;
  });
  for (const model of ["gemini-helium", "gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"]) {
    requestedModel = model;
    const response = await invoke({ model });
    const result = await response.json();
    assert.equal(response.statusCode, 200);
    assert.deepEqual(result, { success: true, model });
    assert.equal(JSON.stringify(result).includes("server-test-secret"), false);
  }
});

test("connection test rejects missing and invalid model IDs before calling Gemini", async t => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = "server-test-secret";
  let fetched = false;
  globalThis.fetch = async () => {
    fetched = true;
    throw new Error("Invalid model IDs should not reach Google.");
  };
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
    globalThis.fetch = previousFetch;
  });

  for (const model of ["", "invalid/model"]) {
    const invalid = await invoke({ model });
    assert.equal(invalid.statusCode, 400);
    assert.equal((await invalid.json()).code, "GEMINI_UNSUPPORTED_MODEL");
  }
  assert.equal(fetched, false);
});
