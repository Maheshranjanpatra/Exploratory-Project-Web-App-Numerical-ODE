import { configStatus, deleteRefreshToken, isInvalidGrant, json, loadRefreshToken, normalizeEmail, parseBody } from "./_oauth.js";

async function refreshAccessToken(refreshToken) {
  const clientId = process.env.GOOGLE_CLIENT_ID || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || "";
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token"
    })
  });
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body.error_description || "Google access token refresh failed.");
    error.error = body.error;
    throw error;
  }
  return body.access_token;
}

export default async function handler(request, response) {
  if (request.method !== "POST") return json(response, 405, { error: "Method not allowed." });
  const status = configStatus();
  if (!status.oauthConfigured) return json(response, 503, { error: "Google OAuth server configuration is missing.", missing: status.missing });
  if (!status.storageConfigured) return json(response, 503, { error: "Persistent secure token storage is not configured.", missing: status.missing });
  const body = parseBody(request);
  const accountEmail = normalizeEmail(body.accountEmail);
  if (!accountEmail) return json(response, 400, { error: "Account email is required." });
  if (!/^\/(files|about)(\?|\/|$)/.test(body.path || "") &&
      !/^\/upload\/drive\/v3\/files(\?|\/|$)/.test(body.path || "")) return json(response, 400, { error: "Invalid Drive API path." });
  try {
    const stored = await loadRefreshToken(accountEmail);
    if (!stored?.refreshToken) return json(response, 409, { reconnectRequired: true, error: "Google Drive authorization is not connected." });
    let accessToken;
    try {
      accessToken = await refreshAccessToken(stored.refreshToken);
    } catch (error) {
      if (isInvalidGrant(error)) {
        try {
          await deleteRefreshToken(accountEmail);
        } catch {
          console.error("Could not delete an invalid Google Drive refresh token.");
        }
        return json(response, 409, { reconnectRequired: true, error: "Google Drive authorization was revoked or expired." });
      }
      throw error;
    }
    const root = body.path.startsWith("/upload/") ? "https://www.googleapis.com" : "https://www.googleapis.com/drive/v3";
    const driveResponse = await fetch(`${root}${body.path}`, {
      method: body.method || "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(body.headers || {})
      },
      body: body.body === undefined ? undefined : body.body
    });
    const text = await driveResponse.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = text; }
    }
    if (!driveResponse.ok) {
      if (driveResponse.status === 401) {
        try {
          await deleteRefreshToken(accountEmail);
        } catch {
          console.error("Could not delete a revoked Google Drive refresh token.");
        }
        return json(response, 409, { reconnectRequired: true, error: "Google Drive authorization was revoked or expired." });
      }
      return json(response, driveResponse.status, { error: data?.error?.message || data?.error || `Google Drive request failed (${driveResponse.status}).` });
    }
    return json(response, 200, { data });
  } catch (error) {
    return json(response, 500, { error: error.message || "Google Drive request failed." });
  }
}
