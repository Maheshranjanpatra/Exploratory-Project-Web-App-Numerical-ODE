const APPLICATION_ID = "my-project-research-tracker";
const FOLDER_NAME = "Research Tracker";
const SYNC_FILE_NAME = "my-project-data.json";

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error || `Google Drive server request failed (${response.status}).`);
    error.reconnectRequired = Boolean(body.reconnectRequired);
    error.missing = body.missing || [];
    error.storageError = body.storageError || "";
    error.storageReady = body.storageReady;
    error.storageConfigured = body.storageConfigured;
    error.oauthConfigured = body.oauthConfigured;
    throw error;
  }
  return body;
}

export async function getGoogleDriveStatus(accountEmail = "") {
  const params = accountEmail ? `?accountEmail=${encodeURIComponent(accountEmail)}` : "";
  return api(`/api/google-drive/status${params}`, { headers: {} });
}

export function connectGoogleDrive(accountEmail = "") {
  const params = accountEmail ? `?accountEmail=${encodeURIComponent(accountEmail)}` : "";
  window.location.assign(`/api/google-drive/oauth/start${params}`);
}

export async function disconnectGoogleDrive(accountEmail) {
  return api("/api/google-drive/disconnect", {
    method: "POST",
    body: JSON.stringify({ accountEmail })
  });
}

async function driveRequest(accountEmail, path, options = {}) {
  const result = await api("/api/google-drive/proxy", {
    method: "POST",
    body: JSON.stringify({
      accountEmail,
      path,
      method: options.method || "GET",
      headers: options.headers || {},
      body: options.body
    })
  });
  return result.data;
}

async function findFolder(accountEmail) {
  const exactAppFolder = await driveRequest(accountEmail, `/files?${new URLSearchParams({
    q: `appProperties has { key='myProjectApplicationId' and value='${APPLICATION_ID}' } and mimeType='application/vnd.google-apps.folder' and trashed=false`,
    fields: "files(id,name,webViewLink,appProperties)",
    spaces: "drive",
    pageSize: "10"
  })}`);
  return exactAppFolder.files?.[0] || null;
}

export async function ensureDedicatedFolder(accountEmail) {
  const existing = await findFolder(accountEmail);
  if (existing) {
    if (!existing.webViewLink) {
      return driveRequest(accountEmail, `/files/${encodeURIComponent(existing.id)}?${new URLSearchParams({
        fields: "id,name,webViewLink,appProperties"
      })}`);
    }
    return existing;
  }
  return driveRequest(accountEmail, "/files?fields=id,name,webViewLink,appProperties", {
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

export async function findSyncFile(accountEmail, folderId) {
  const result = await driveRequest(accountEmail, `/files?${new URLSearchParams({
    q: `('${folderId}' in parents) and name='${SYNC_FILE_NAME}' and trashed=false`,
    fields: "files(id,name,modifiedTime,webViewLink,appProperties)",
    spaces: "drive",
    pageSize: "10"
  })}`);
  return result.files?.[0] || null;
}

export async function downloadSyncFile(accountEmail, file) {
  return driveRequest(accountEmail, `/files/${encodeURIComponent(file.id)}?alt=media`);
}

export async function uploadSyncFile(accountEmail, folderId, envelope, existingFile = null) {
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
  return driveRequest(accountEmail, path, {
    method: existingFile ? "PATCH" : "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body
  });
}
