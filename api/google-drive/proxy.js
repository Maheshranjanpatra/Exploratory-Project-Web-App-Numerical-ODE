import { configStatus, csrfValid, deleteRefreshTokenByHash, getCookie, isInvalidGrant, json, loadRefreshTokenByHash, safeJsonBody, verifySession } from "./_oauth.js";

const accessTokenCache = new Map();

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
  return {
    accessToken: body.access_token,
    expiresAt: Date.now() + Math.max(60, Number(body.expires_in || 3600) - 60) * 1000
  };
}

function validDriveOperation(path, method) {
  let url;
  try {
    url = new URL(path, "https://www.googleapis.com");
  } catch {
    return false;
  }
  const p = url.pathname;
  const fileId = /^\/files\/[^/]+$/.test(p);
  const uploadFileId = /^\/upload\/drive\/v3\/files\/[^/]+$/.test(p);
  if (p === "/files") return method === "GET" || method === "POST";
  if (fileId) return method === "GET" || method === "PATCH";
  if (p === "/about") return method === "GET";
  if (p === "/upload/drive/v3/files") return method === "POST";
  if (uploadFileId) return method === "PATCH";
  return false;
}

export default async function handler(request, response) {
  if (request.method !== "POST") return json(response, 405, { error: "Method not allowed." });
  if (!csrfValid(request)) return json(response, 403, { error: "Cross-origin request blocked." });
  const status = configStatus();
  if (!status.oauthConfigured) return json(response, 503, { error: "Google OAuth server configuration is missing.", missing: status.missing });
  if (!status.storageConfigured) return json(response, 503, { error: "Persistent secure token storage is not configured.", missing: status.missing });
  let body;
  try {
    body = safeJsonBody(request, 8 * 1024 * 1024);
  } catch (error) {
    return json(response, error.status === 400 ? 400 : 413, { error: error.message });
  }
  let accountHash;
  try {
    accountHash = await verifySession(getCookie(request, "google_drive_session"));
  } catch (error) {
    return json(response, 503, { error: "Google Drive session storage is unavailable.", storageError: error.message });
  }
  if (!accountHash) return json(response, 401, { error: "Google Drive session is not authenticated." });
  const method = body.method || "GET";
  if (!["GET", "POST", "PATCH"].includes(method)) return json(response, 400, { error: "Invalid Drive API method." });
  if (!validDriveOperation(body.path || "", method)) return json(response, 400, { error: "Invalid Drive API operation." });
  if (body.method === "GET" && body.body !== undefined) return json(response, 400, { error: "GET requests cannot include a body." });
  try {
    const stored = await loadRefreshTokenByHash(accountHash);
    if (!stored?.refreshToken) return json(response, 409, { reconnectRequired: true, error: "Google Drive authorization is not connected." });
    let accessToken;
    try {
      const cached = accessTokenCache.get(accountHash);
      if (cached && cached.expiresAt > Date.now()) {
        accessToken = cached.accessToken;
      } else {
        const refreshed = await refreshAccessToken(stored.refreshToken);
        accessToken = refreshed.accessToken;
        accessTokenCache.set(accountHash, refreshed);
      }
    } catch (error) {
      if (isInvalidGrant(error)) {
        try {
          await deleteRefreshTokenByHash(accountHash);
        } catch {
          console.error("Could not delete an invalid Google Drive refresh token.");
        }
        accessTokenCache.delete(accountHash);
        return json(response, 409, { reconnectRequired: true, error: "Google Drive authorization was revoked or expired." });
      }
      throw error;
    }
    const root = body.path.startsWith("/upload/") ? "https://www.googleapis.com" : "https://www.googleapis.com/drive/v3";
    const contentType = body.headers?.["Content-Type"] || body.headers?.["content-type"] || "";
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25_000);
    const driveResponse = await fetch(`${root}${body.path}`, {
      method: body.method || "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(contentType ? { "Content-Type": contentType } : {})
      },
      body: body.body === undefined ? undefined : body.body,
      signal: controller.signal
    }).finally(() => clearTimeout(timeout));
    const text = await driveResponse.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = text; }
    }
    if (!driveResponse.ok) {
      if (driveResponse.status === 401) {
        try {
          await deleteRefreshTokenByHash(accountHash);
        } catch {
          console.error("Could not delete a revoked Google Drive refresh token.");
        }
        accessTokenCache.delete(accountHash);
        return json(response, 409, { reconnectRequired: true, error: "Google Drive authorization was revoked or expired." });
      }
      return json(response, driveResponse.status, { error: data?.error?.message || data?.error || `Google Drive request failed (${driveResponse.status}).` });
    }
    return json(response, 200, { data });
  } catch (error) {
    return json(response, 500, { error: error.message || "Google Drive request failed." });
  }
}
