const GIS_SCRIPT_URL = "https://accounts.google.com/gsi/client";
const DRIVE_ROOT = "https://www.googleapis.com/drive/v3";
const UPLOAD_ROOT = "https://www.googleapis.com/upload/drive/v3";
const APPLICATION_ID = "my-project-research-tracker";
const FOLDER_NAME = "Research Tracker";
const SYNC_FILE_NAME = "my-project-data.json";
const SCOPES = "openid email profile https://www.googleapis.com/auth/drive.file";

let gisPromise;
let tokenClient;
let accessToken = null;
let tokenExpiresAt = 0;

export function isGoogleDriveConfigured() {
  return Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);
}

export function isAuthorized() {
  return Boolean(accessToken && Date.now() < tokenExpiresAt);
}

function loadGoogleIdentityServices() {
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve();
      return;
    }
    const script = document.querySelector('script[data-google-identity]');
    if (script) {
      script.addEventListener("load", resolve, { once: true });
      script.addEventListener("error", () => reject(new Error("Google Identity Services could not be loaded.")), { once: true });
      return;
    }
    const element = document.createElement("script");
    element.src = GIS_SCRIPT_URL;
    element.async = true;
    element.defer = true;
    element.dataset.googleIdentity = "true";
    element.onload = resolve;
    element.onerror = () => reject(new Error("Google Identity Services could not be loaded."));
    document.head.append(element);
  });
  return gisPromise;
}

export async function authorizeGoogleDrive({ prompt = "" } = {}) {
  if (!isGoogleDriveConfigured()) throw new Error("VITE_GOOGLE_CLIENT_ID is not configured.");
  await loadGoogleIdentityServices();
  return new Promise((resolve, reject) => {
    tokenClient = tokenClient || window.google.accounts.oauth2.initTokenClient({
      client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
      scope: SCOPES,
      callback: async response => {
        if (response.error) {
          if (response.error === "access_denied") reject(new Error("Google Drive authorization was cancelled."));
          else reject(new Error(`Google authorization failed: ${response.error}`));
          return;
        }
        accessToken = response.access_token;
        tokenExpiresAt = Date.now() + (Number(response.expires_in || 3600) - 60) * 1000;
        try {
          resolve({ accessToken, expiresAt: tokenExpiresAt });
        } catch (error) {
          reject(error);
        }
      },
      error_callback: error => reject(new Error(error?.type === "popup_closed" ? "Google Drive authorization was cancelled." : "Google Drive authorization could not be completed."))
    });
    tokenClient.requestAccessToken({ prompt });
  });
}

export function revokeGoogleDriveAccess() {
  if (accessToken && window.google?.accounts?.oauth2?.revoke) {
    window.google.accounts.oauth2.revoke(accessToken, () => {});
  }
  accessToken = null;
  tokenExpiresAt = 0;
}

export async function ensureValidToken() {
  if (!accessToken || Date.now() >= tokenExpiresAt) {
    throw new Error("Google Drive authorization expired. Connect Google Drive again.");
  }
  return accessToken;
}

async function driveRequest(path, options = {}) {
  const token = await ensureValidToken();
  const response = await fetch(`${path.startsWith("http") ? "" : DRIVE_ROOT}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    }
  });
  if (response.status === 401) {
    revokeGoogleDriveAccess();
    throw new Error("Google Drive authorization expired or was revoked. Connect again.");
  }
  if (!response.ok) {
    let detail = "";
    try {
      const body = await response.json();
      detail = body.error?.message || "";
    } catch {}
    throw new Error(detail ? `Google Drive request failed: ${detail}` : `Google Drive request failed (${response.status}).`);
  }
  return response.status === 204 ? null : response.json();
}

export async function getGoogleAccount() {
  const token = await ensureValidToken();
  const response = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok) throw new Error("Could not retrieve the connected Google account.");
  const profile = await response.json();
  return {
    email: profile.email || null,
    name: profile.name || null,
    id: profile.id || null
  };
}

async function findFolder() {
  const exactAppFolder = await driveRequest(`/files?${new URLSearchParams({
    q: `appProperties has { key='myProjectApplicationId' and value='${APPLICATION_ID}' } and mimeType='application/vnd.google-apps.folder' and trashed=false`,
    fields: "files(id,name,webViewLink,appProperties)",
    spaces: "drive",
    pageSize: "10"
  })}`);
  if (exactAppFolder.files?.length) return exactAppFolder.files[0];

  return null;
}

export async function ensureDedicatedFolder() {
  await ensureValidToken();
  const existing = await findFolder();
  if (existing) {
    if (!existing.webViewLink) {
      const refreshed = await driveRequest(`/files/${encodeURIComponent(existing.id)}?${new URLSearchParams({ fields: "id,name,webViewLink,appProperties" })}`);
      return refreshed;
    }
    return existing;
  }
  return driveRequest("/files?fields=id,name,webViewLink,appProperties", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: FOLDER_NAME,
      mimeType: "application/vnd.google-apps.folder",
      appProperties: {
        myProjectApplicationId: APPLICATION_ID,
        myProjectFolder: "true"
      }
    })
  });
}

export async function findSyncFile(folderId) {
  const result = await driveRequest(`/files?${new URLSearchParams({
    q: `('${folderId}' in parents) and name='${SYNC_FILE_NAME}' and trashed=false`,
    fields: "files(id,name,modifiedTime,webViewLink,appProperties)",
    spaces: "drive",
    pageSize: "10"
  })}`);
  return result.files?.[0] || null;
}

export async function downloadSyncFile(file) {
  const token = await ensureValidToken();
  const response = await fetch(`${DRIVE_ROOT}/files/${encodeURIComponent(file.id)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (response.status === 401) {
    revokeGoogleDriveAccess();
    throw new Error("Google Drive authorization expired or was revoked. Connect again.");
  }
  if (!response.ok) throw new Error(`Could not download the remote research backup (${response.status}).`);
  return response.json();
}

export async function uploadSyncFile(folderId, envelope, existingFile = null) {
  const token = await ensureValidToken();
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
  const url = existingFile
    ? `${UPLOAD_ROOT}/files/${encodeURIComponent(existingFile.id)}?uploadType=multipart&fields=id,name,modifiedTime,webViewLink,appProperties`
    : `${UPLOAD_ROOT}/files?uploadType=multipart&fields=id,name,modifiedTime,webViewLink,appProperties`;
  const response = await fetch(url, {
    method: existingFile ? "PATCH" : "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": `multipart/related; boundary=${boundary}`
    },
    body
  });
  if (response.status === 401) {
    revokeGoogleDriveAccess();
    throw new Error("Google Drive authorization expired or was revoked. Connect again.");
  }
  if (!response.ok) {
    let detail = "";
    try {
      detail = (await response.json()).error?.message || "";
    } catch {}
    throw new Error(detail ? `Google Drive upload failed: ${detail}` : `Google Drive upload failed (${response.status}).`);
  }
  return response.json();
}
