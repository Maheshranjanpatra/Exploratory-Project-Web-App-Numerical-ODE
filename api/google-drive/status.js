import { configStatus, getCookie, json, loadRefreshTokenByHash, verifySession } from "./_oauth.js";

export default async function handler(request, response) {
  if (!["GET", "POST"].includes(request.method)) return json(response, 405, { error: "Method not allowed." });
  const status = configStatus();
  let accountHash = null;
  try {
    accountHash = await verifySession(getCookie(request, "google_drive_session"));
  } catch (error) {
    return json(response, 500, {
      error: "Could not verify the Google Drive session.",
      storageError: error.message,
      ...status,
      storageReady: false,
      connected: false
    });
  }
  let connected = false;
  let accountEmail = "";
  let accountName = "";
  let storageReady = status.storageConfigured;
  if (status.storageConfigured && accountHash) {
    try {
      const stored = await loadRefreshTokenByHash(accountHash);
      connected = Boolean(stored?.refreshToken);
      accountEmail = stored?.accountEmail || "";
      accountName = stored?.accountName || "";
    } catch (error) {
      storageReady = false;
      return json(response, 500, {
        error: "Could not verify secure Google Drive storage.",
        storageError: error.message,
        ...status,
        storageReady,
        connected: false
      });
    }
  }
  return json(response, 200, { ...status, storageReady, connected, accountEmail, accountName });
}
