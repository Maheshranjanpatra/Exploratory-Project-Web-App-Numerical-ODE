const APPLICATION_ID = "my-project-research-tracker";
const FOLDER_NAME = "Research Tracker";
const SYNC_FILE_NAME = "my-project-data.json";
const DRIVE_SCOPE = "openid email profile https://www.googleapis.com/auth/drive.file";

let accessToken = "";
let tokenExpiresAt = 0;

function getTokenClient(callback) {
  if (!window.google?.accounts?.oauth2) {
    throw new Error("Google Identity Services is not ready. Check your connection and try again.");
  }
  return window.google.accounts.oauth2.initTokenClient({
    client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
    scope: DRIVE_SCOPE,
    callback
  });
}

export function getGoogleDriveAccessToken() {
  if (!import.meta.env.VITE_GOOGLE_CLIENT_ID) {
    throw new Error("VITE_GOOGLE_CLIENT_ID is not configured for this deployment.");
  }
  if (accessToken && tokenExpiresAt > Date.now() + 30_000) return Promise.resolve(accessToken);

  return new Promise((resolve, reject) => {
    const client = getTokenClient(response => {
      if (response.error || !response.access_token) {
        reject(new Error(response.error_description || response.error || "Google Drive authorization failed."));
        return;
      }
      accessToken = response.access_token;
      tokenExpiresAt = Date.now() + Number(response.expires_in || 3600) * 1000;
      resolve(accessToken);
    });
    client.requestAccessToken();
  });
}

export async function getGoogleDriveAccount(token) {
  try {
    const response = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!response.ok) return null;
    const profile = await response.json();
    return { email: profile.email || "", name: profile.name || "" };
  } catch {
    return null;
  }
}

export function disconnectGoogleDrive() {
  if (accessToken && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(accessToken);
  }
  accessToken = "";
  tokenExpiresAt = 0;
}

async function driveRequest(token, path, options = {}) {
  const root = path.startsWith("/upload/")
    ? "https://www.googleapis.com"
    : "https://www.googleapis.com/drive/v3";
  const response = await fetch(`${root}${path}`, {
    method: options.method || "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    },
    body: options.body
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }
  if (!response.ok) {
    if (response.status === 401) {
      accessToken = "";
      tokenExpiresAt = 0;
    }
    throw new Error(data?.error?.message || data?.error || `Google Drive request failed (${response.status}).`);
  }
  return data;
}

async function findFolder(token) {
  const result = await driveRequest(token, `/files?${new URLSearchParams({
    q: `appProperties has { key='myProjectApplicationId' and value='${APPLICATION_ID}' } and mimeType='application/vnd.google-apps.folder' and trashed=false`,
    fields: "files(id,name,webViewLink,appProperties)",
    spaces: "drive",
    pageSize: "10"
  })}`);
  return result.files?.[0] || null;
}

export async function ensureDedicatedFolder(token) {
  const existing = await findFolder(token);
  if (existing) {
    if (!existing.webViewLink) {
      return driveRequest(token, `/files/${encodeURIComponent(existing.id)}?${new URLSearchParams({
        fields: "id,name,webViewLink,appProperties"
      })}`);
    }
    return existing;
  }
  return driveRequest(token, "/files?fields=id,name,webViewLink,appProperties", {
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

export async function findSyncFile(token, folderId) {
  const result = await driveRequest(token, `/files?${new URLSearchParams({
    q: `('${folderId}' in parents) and name='${SYNC_FILE_NAME}' and trashed=false`,
    fields: "files(id,name,modifiedTime,webViewLink,appProperties)",
    spaces: "drive",
    pageSize: "10"
  })}`);
  return result.files?.[0] || null;
}

export async function downloadSyncFile(token, file) {
  return driveRequest(token, `/files/${encodeURIComponent(file.id)}?alt=media`);
}

export async function uploadSyncFile(token, folderId, envelope, existingFile = null) {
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
  return driveRequest(token, path, {
    method: existingFile ? "PATCH" : "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body
  });
}
