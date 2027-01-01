const APPLICATION_ID = "my-project-research-tracker";
const FOLDER_NAME = "Research Tracker";
const SYNC_FILE_NAME = "my-project-data.json";
const DRIVE_SCOPE = "openid email profile https://www.googleapis.com/auth/drive.file";
const AUTH_TIMEOUT_MS = 60_000;
const REQUEST_TIMEOUT_MS = 30_000;

let accessToken = "";
let tokenExpiresAt = 0;

function getTokenClient(callback, clientId) {
  if (!window.google?.accounts?.oauth2) {
    throw new Error("Google Identity Services is not ready. Check your connection and try again.");
  }
  return window.google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: DRIVE_SCOPE,
    callback
  });
}

function timeoutError(message) {
  return Object.assign(new Error(message), { code: "REQUEST_TIMEOUT", name: "TimeoutError" });
}

function classifyAuthorizationError(response) {
  const code = response?.error || "";
  if (code === "popup_closed_by_user" || code === "user_closed_popup") {
    return new Error("Google authorization window was closed.");
  }
  if (code === "popup_failed_to_open") {
    return new Error("Google authorization popup was blocked. Allow popups and try again.");
  }
  if (code === "access_denied") {
    return new Error("Google Drive authorization was denied.");
  }
  return new Error(response?.error_description || response?.error || "Google Drive authorization failed.");
}

export function getGoogleDriveAccessToken(options = {}) {
  const clientId = options.clientId || import.meta.env?.VITE_GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw new Error("VITE_GOOGLE_CLIENT_ID is not configured for this deployment.");
  }
  if (accessToken && tokenExpiresAt > Date.now() + 30_000) return Promise.resolve(accessToken);

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer;
    const finish = (error, token) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
      if (error) reject(error);
      else resolve(token);
    };
    const onAbort = () => finish(new Error("Google authorization was cancelled."));
    if (options.signal?.aborted) return onAbort();
    options.signal?.addEventListener("abort", onAbort, { once: true });
    timer = setTimeout(() => finish(timeoutError("Google authorization timed out. Complete the Google sign-in window and try again.")), options.timeoutMs || AUTH_TIMEOUT_MS);
    try {
      const client = getTokenClient(response => {
        if (settled) return;
        if (response.error || !response.access_token) return finish(classifyAuthorizationError(response));
        accessToken = response.access_token;
        tokenExpiresAt = Date.now() + Number(response.expires_in || 3600) * 1000;
        finish(null, accessToken);
      }, clientId);
      client.requestAccessToken();
    } catch (error) {
      finish(new Error(`Google authorization could not start: ${error.message}`));
    }
  });
}

export async function getGoogleDriveAccount(token, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const response = await (options.fetchImpl || fetch)("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal
    });
    if (!response.ok) {
      if (response.status === 401) throw new Error("The Google access token is invalid or expired.");
      throw new Error(`Google account retrieval failed (${response.status}).`);
    }
    const profile = await response.json();
    if (!profile.email) throw new Error("Google account information was unavailable.");
    return { email: profile.email || "", name: profile.name || "" };
  } catch (error) {
    if (error.name === "AbortError") {
      if (options.signal?.aborted) throw new Error("Google account retrieval was cancelled.");
      throw timeoutError("Google account retrieval timed out.");
    }
    if (error instanceof TypeError) {
      throw new Error("Internet connection lost or Google account request failed.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", onAbort);
  }
}

export function disconnectGoogleDrive() {
  if (accessToken && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(accessToken);
  }
  accessToken = "";
  tokenExpiresAt = 0;
}

export async function driveRequest(token, path, options = {}) {
  const root = path.startsWith("/upload/")
    ? "https://www.googleapis.com"
    : "https://www.googleapis.com/drive/v3";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onAbort, { once: true });
  let response;
  let text;
  try {
    response = await (options.fetchImpl || fetch)(`${root}${path}`, {
      method: options.method || "GET",
      headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) },
      body: options.body,
      signal: controller.signal
    });
    text = await response.text();
  } catch (error) {
    if (error.name === "AbortError") {
      if (options.signal?.aborted) throw new Error("Google Drive request was cancelled.");
      throw timeoutError("Google Drive request timed out.");
    }
    if (error instanceof TypeError) {
      throw new Error("Internet connection lost or Google Drive network request failed.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", onAbort);
  }
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }
  if (!response.ok) {
    if (response.status === 401) {
      accessToken = "";
      tokenExpiresAt = 0;
    }
    const providerMessage = data?.error?.message || data?.error || "";
    if (response.status === 401) throw new Error("The Google access token is invalid or expired.");
    if (response.status === 403) throw new Error(`Google Drive permission denied. ${providerMessage}`.trim());
    if (response.status === 429) throw new Error("Google Drive API quota exceeded. Try again later.");
    throw new Error(providerMessage || `Google Drive request failed (${response.status}).`);
  }
  return data;
}

async function findFolder(token, options = {}) {
  let result;
  try {
    result = await driveRequest(token, `/files?${new URLSearchParams({
      q: `appProperties has { key='myProjectApplicationId' and value='${APPLICATION_ID}' } and mimeType='application/vnd.google-apps.folder' and trashed=false`,
      fields: "files(id,name,webViewLink,appProperties)",
      spaces: "drive",
      pageSize: "10"
    })}`, options);
  } catch (error) {
    throw new Error(`Folder lookup failed: ${error.message}`);
  }
  return result.files?.[0] || null;
}

export async function ensureDedicatedFolder(token, options = {}) {
  const existing = await findFolder(token, options);
  if (existing) {
    if (!existing.webViewLink) {
      try {
        return await driveRequest(token, `/files/${encodeURIComponent(existing.id)}?${new URLSearchParams({
          fields: "id,name,webViewLink,appProperties"
        })}`, options);
      } catch (error) {
        throw new Error(`Folder lookup failed: ${error.message}`);
      }
    }
    return existing;
  }
  try {
    return await driveRequest(token, "/files?fields=id,name,webViewLink,appProperties", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: FOLDER_NAME,
      mimeType: "application/vnd.google-apps.folder",
      appProperties: {
        myProjectApplicationId: APPLICATION_ID,
        myProjectFolder: "true"
      }
    }),
      ...options
    });
  } catch (error) {
    throw new Error(`Folder creation failed: ${error.message}`);
  }
}

export async function findSyncFile(token, folderId, options = {}) {
  let result;
  try {
    result = await driveRequest(token, `/files?${new URLSearchParams({
      q: `('${folderId}' in parents) and name='${SYNC_FILE_NAME}' and trashed=false`,
      fields: "files(id,name,modifiedTime,webViewLink,appProperties)",
      spaces: "drive",
      pageSize: "10"
    })}`, options);
  } catch (error) {
    throw new Error(`Backup discovery failed: ${error.message}`);
  }
  return result.files?.[0] || null;
}

export async function downloadSyncFile(token, file, options = {}) {
  try {
    return await driveRequest(token, `/files/${encodeURIComponent(file.id)}?alt=media`, options);
  } catch (error) {
    throw new Error(`Backup download failed: ${error.message}`);
  }
}

export async function uploadSyncFile(token, folderId, envelope, existingFile = null, options = {}) {
  const metadata = {
    name: SYNC_FILE_NAME,
    mimeType: "application/json",
    appProperties: {
      myProjectApplicationId: APPLICATION_ID,
      myProjectDataFile: "true",
      myProjectRevision: String(envelope.revision || 0),
      myProjectUpdatedAt: envelope.updatedAt
    },
    ...(existingFile ? {} : { parents: [folderId] })
  };
  const boundary = `my-project-${crypto.randomUUID()}`;
  const body = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify(metadata),
    `--${boundary}`,
    "Content-Type: application/json",
    "",
    JSON.stringify(envelope),
    `--${boundary}--`,
    ""
  ].join("\r\n");
  const path = existingFile
    ? `/upload/drive/v3/files/${encodeURIComponent(existingFile.id)}?uploadType=multipart&fields=id,name,modifiedTime,webViewLink,appProperties`
    : "/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,webViewLink,appProperties";
  try {
    return await driveRequest(token, path, {
    method: existingFile ? "PATCH" : "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
      ...options
    });
  } catch (error) {
    throw new Error(`Backup upload failed: ${error.message}`);
  }
}
