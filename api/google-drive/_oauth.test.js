import test from "node:test";
import assert from "node:assert/strict";
import {
  configStatus,
  encryptionKey,
  isValidEncryptionKey
} from "./_oauth.js";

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

test("configuration status accepts DATABASE_URL for persistent storage", t => {
  const previous = { ...process.env };
  process.env.DATABASE_URL = "postgres://example.invalid/database";
  process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
  t.after(() => {
    for (const key of Object.keys(process.env)) delete process.env[key];
    Object.assign(process.env, previous);
  });
  const status = configStatus();
  assert.equal(status.storageConfigured, true);
  assert.equal(status.databaseConfigured, true);
  assert.equal(status.encryptionKeyValid, true);
});
