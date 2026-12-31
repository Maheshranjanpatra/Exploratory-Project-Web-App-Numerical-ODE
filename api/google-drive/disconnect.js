import { configStatus, deleteRefreshToken, json, loadRefreshToken, normalizeEmail, parseBody } from "./_oauth.js";

export default async function handler(request, response) {
  if (request.method !== "POST") return json(response, 405, { error: "Method not allowed." });
  const status = configStatus();
  const { accountEmail: rawEmail } = parseBody(request);
  const accountEmail = normalizeEmail(rawEmail);
  if (!accountEmail) return json(response, 400, { error: "Account email is required." });
  if (!status.storageConfigured) return json(response, 503, { error: "Persistent secure token storage is not configured.", missing: status.missing });
  try {
    const stored = await loadRefreshToken(accountEmail);
    if (stored?.refreshToken) {
      await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: stored.refreshToken })
      }).catch(() => null);
    }
    await deleteRefreshToken(accountEmail);
    return json(response, 200, { success: true });
  } catch (error) {
    return json(response, 500, { error: "Google Drive token could not be removed from secure storage." });
  }
}
