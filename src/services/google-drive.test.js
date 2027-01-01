import test from "node:test";
import assert from "node:assert/strict";
import {
  getGoogleDriveAccessToken,
  getGoogleDriveAccount,
  driveRequest,
  ensureDedicatedFolder,
  downloadSyncFile,
  uploadSyncFile
} from "./google-drive.js";

function installGoogle(callbackHolder) {
  globalThis.window = {
    google: {
      accounts: {
        oauth2: {
          initTokenClient(options) {
            callbackHolder.options = options;
            return {
              requestAccessToken() {
                callbackHolder.requested = true;
              }
            };
          }
        }
      }
    }
  };
}

function hangingFetch(_url, options) {
  return new Promise((_resolve, reject) => {
    options.signal.addEventListener("abort", () => {
      reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
    }, { once: true });
  });
}

test("authorization callback never arriving times out", async () => {
  const holder = {};
  installGoogle(holder);
  await assert.rejects(
    getGoogleDriveAccessToken({ clientId: "test-client", timeoutMs: 10 }),
    /authorization timed out/
  );
});

test("authorization callback error is returned", async () => {
  const holder = {};
  installGoogle(holder);
  const promise = getGoogleDriveAccessToken({ clientId: "test-client", timeoutMs: 100 });
  holder.options.callback({ error: "access_denied" });
  await assert.rejects(promise, /authorization was denied/);
});

test("authorization callback arriving after timeout is ignored", async () => {
  const holder = {};
  installGoogle(holder);
  const promise = getGoogleDriveAccessToken({ clientId: "test-client", timeoutMs: 10 });
  await assert.rejects(promise, /authorization timed out/);
  holder.options.callback({ access_token: "late-token", expires_in: 3600 });
  await new Promise(resolve => setTimeout(resolve, 5));
});

test("userinfo request hanging times out", async () => {
  await assert.rejects(
    getGoogleDriveAccount("token", {
      timeoutMs: 10,
      fetchImpl: hangingFetch
    }),
    /account retrieval timed out/
  );
});

test("Google Drive API request hanging times out", async () => {
  await assert.rejects(
    driveRequest("token", "/files", {
      timeoutMs: 10,
      fetchImpl: hangingFetch
    }),
    /Google Drive request timed out/
  );
});

test("folder lookup timing out is reported", async () => {
  await assert.rejects(
    ensureDedicatedFolder("token", {
      timeoutMs: 10,
      fetchImpl: hangingFetch
    }),
    /Google Drive request timed out/
  );
});

test("backup download timing out is reported", async () => {
  await assert.rejects(
    downloadSyncFile("token", { id: "file-1" }, {
      timeoutMs: 10,
      fetchImpl: hangingFetch
    }),
    /Google Drive request timed out/
  );
});

test("backup upload timing out is reported", async () => {
  await assert.rejects(
    uploadSyncFile("token", "folder-1", { revision: 1, updatedAt: "2027-01-01" }, null, {
      timeoutMs: 10,
      fetchImpl: hangingFetch
    }),
    /Google Drive request timed out/
  );
});
