import { clearSessionCookie, configStatus, csrfValid, deleteRefreshTokenByHash, deleteSession, getCookie, json, loadRefreshTokenByHash, verifySession } from "./_oauth.js";

export default async function handler(request, response) {
  if (request.method !== "POST") return json(response, 405, { error: "Method not allowed." });
  if (!csrfValid(request)) return json(response, 403, { error: "Cross-origin request blocked." });
  const status = configStatus();
  const sessionCookie = getCookie(request, "google_drive_session");
  let accountHash;
  try {
    accountHash = await verifySession(sessionCookie);
  } catch (error) {
    return json(response, 503, { error: "Google Drive session storage is unavailable.", storageError: error.message });
  }
  if (!accountHash) return json(response, 401, { error: "Google Drive session is not authenticated." });
  if (!status.storageConfigured) return json(response, 503, { error: "Persistent secure token storage is not configured.", missing: status.missing });
  try {
    const stored = await loadRefreshTokenByHash(accountHash);
    if (stored?.refreshToken) {
      await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: stored.refreshToken })
      }).catch(() => null);
    }
    await deleteRefreshTokenByHash(accountHash);
    await deleteSession(sessionCookie);
    clearSessionCookie(response);
    return json(response, 200, { success: true });
  } catch (error) {
    return json(response, 500, { error: "Google Drive token could not be removed from secure storage." });
  }
}
