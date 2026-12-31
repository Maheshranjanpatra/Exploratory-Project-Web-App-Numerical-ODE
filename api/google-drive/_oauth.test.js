import test from "node:test";
import assert from "node:assert/strict";
import {
  configStatus,
  encryptionKey,
  hasBlobCredentials,
  isValidEncryptionKey
} from "./_oauth.js";

test("Blob credential detection supports deployed OIDC and local static token", () => {
  assert.equal(hasBlobCredentials({ VERCEL_ENV: "production", BLOB_STORE_ID: "store_abc", VERCEL_OIDC_TOKEN: "oidc" }), true);
  assert.equal(hasBlobCredentials({ VERCEL_ENV: "preview", BLOB_STORE_ID: "store_abc", VERCEL_OIDC_TOKEN: "oidc" }), true);
  assert.equal(hasBlobCredentials({ VERCEL_ENV: "production", BLOB_STORE_ID: "store_abc" }), true);
  assert.equal(hasBlobCredentials({ VERCEL_ENV: "production", BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_abc" }), true);
  assert.equal(hasBlobCredentials({ VERCEL_ENV: "development", BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_abc" }), true);
  assert.equal(hasBlobCredentials({ VERCEL_ENV: "development", VERCEL_OIDC_TOKEN: "oidc", BLOB_STORE_ID: "store_abc" }), true);
  assert.equal(hasBlobCredentials({ VERCEL_ENV: "development" }), false);
});

test("encryption key validation accepts canonical 32-byte Base64 only", () => {
  const key = Buffer.alloc(32, 7).toString("base64");
  const previousKey = process.env.TOKEN_ENCRYPTION_KEY;
  process.env.TOKEN_ENCRYPTION_KEY = key;
  assert.equal(isValidEncryptionKey(key), true);
  assert.equal(isValidEncryptionKey(key.replace(/=$/, "")), true);
  assert.equal(isValidEncryptionKey("not-base64"), false);
  assert.equal(isValidEncryptionKey(Buffer.alloc(31).toString("base64")), false);
  assert.equal(isValidEncryptionKey(Buffer.alloc(33).toString("base64")), false);
  assert.equal(isValidEncryptionKey("!!!!"), false);
  assert.deepEqual(encryptionKey(), Buffer.alloc(32, 7));
  if (previousKey === undefined) delete process.env.TOKEN_ENCRYPTION_KEY;
  else process.env.TOKEN_ENCRYPTION_KEY = previousKey;
});

test("configuration status accepts a connected production store for runtime OIDC verification", t => {
  const previous = { ...process.env };
  process.env.VERCEL_ENV = "production";
  process.env.BLOB_STORE_ID = "store_abc";
  process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
  delete process.env.VERCEL_OIDC_TOKEN;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  t.after(() => {
    for (const key of Object.keys(process.env)) delete process.env[key];
    Object.assign(process.env, previous);
  });
  const status = configStatus();
  assert.equal(status.storageConfigured, true);
  assert.equal(status.blobStoreIdConfigured, true);
  assert.equal(status.blobOidcConfigured, false);
  assert.equal(status.encryptionKeyValid, true);
});
