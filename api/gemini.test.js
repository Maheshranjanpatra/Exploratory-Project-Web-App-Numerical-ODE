import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { Agent, fetch as undiciFetch } from "undici";
import handler, { RESOURCE_RESPONSE_JSON_SCHEMA } from "./gemini.js";

function invoke({ method = "POST", body = {} } = {}) {
  const response = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(value) { this.body = value; }
  };
  return handler({ method, body, headers: {} }, response).then(() => ({
    ...response,
    json() { return Promise.resolve(JSON.parse(this.body)); }
  }));
}

test("Gemini analysis requires a model ID before fetching the submitted resource", async t => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = "server-test-secret";
  let fetched = false;
  globalThis.fetch = async () => {
    fetched = true;
    throw new Error("Missing model IDs must not trigger provider requests.");
  };
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
    globalThis.fetch = previousFetch;
  });

  const response = await invoke({ body: { url: "https://example.test/resource" } });
  assert.equal(response.statusCode, 400);
  assert.equal((await response.json()).code, "GEMINI_UNSUPPORTED_MODEL");
  assert.equal(fetched, false);
});

test("Gemini API uses a Node response and rejects non-POST requests", async () => {
  const response = await invoke({ method: "GET" });
  assert.equal(response.statusCode, 405);
  assert.equal(response.headers["Content-Type"], "application/json");
});

test("resource response schema uses JSON Schema null unions", () => {
  const title = RESOURCE_RESPONSE_JSON_SCHEMA.properties.metadata.properties.title;
  const year = RESOURCE_RESPONSE_JSON_SCHEMA.properties.metadata.properties.publicationYear;
  assert.equal(title.anyOf[1].type, "null");
  assert.equal(year.anyOf[1].type, "null");
  assert.equal("type" in title, false);
});

test("real undici Agent lookup supports options.all with a local server", async () => {
  const server = http.createServer((request, response) => {
    response.writeHead(200, { "Content-Type": "text/plain" });
    response.end("local-undici-ok");
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const address = "127.0.0.1";
    const family = 4;
    const dispatcher = new Agent({
      connect: {
        lookup(hostname, options, callback) {
          if (options.all) return callback(null, [{ address, family }]);
          callback(null, address, family);
        }
      }
    });
    const response = await undiciFetch(`http://127.0.0.1:${server.address().port}/`, {
      dispatcher
    });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "local-undici-ok");
    await dispatcher.close();
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
