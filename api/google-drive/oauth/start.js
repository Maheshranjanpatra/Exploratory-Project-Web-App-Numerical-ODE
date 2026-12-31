import crypto from "node:crypto";
import { configStatus, DRIVE_SCOPE, getCookie, json, oauthConfig, redirect, signState, verifySession } from "../_oauth.js";

export default async function handler(request, response) {
  if (request.method !== "GET") return json(response, 405, { error: "Method not allowed." });
  const config = oauthConfig();
  const status = configStatus();
  if (!status.oauthConfigured) return json(response, 503, { error: "Google OAuth server configuration is missing.", missing: status.missing });
  if (!status.storageConfigured) return json(response, 503, { error: "Persistent secure token storage is not configured.", missing: status.missing });
  let accountHash = "";
  const sessionCookie = getCookie(request, "google_drive_session");
  if (sessionCookie) {
    try {
      accountHash = await verifySession(sessionCookie) || "";
    } catch (error) {
      return json(response, 503, { error: "Google Drive session storage is unavailable.", storageError: error.message });
    }
  }
  const payload = { accountHash, nonce: crypto.randomBytes(16).toString("hex"), exp: Date.now() + 10 * 60 * 1000 };
  const state = signState(payload);
  response.setHeader("Set-Cookie", `google_oauth_state=${state}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`);
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: DRIVE_SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state
  });
  return redirect(response, `https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}
