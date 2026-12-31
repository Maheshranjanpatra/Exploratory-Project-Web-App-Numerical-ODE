import { accountHash, configStatus, createSession, json, normalizeEmail, oauthConfig, redirect, signSession, storeRefreshToken, verifyState } from "../_oauth.js";

function callbackUrl(error) {
  return `/?google_drive_error=${encodeURIComponent(error)}`;
}

export default async function handler(request, response) {
  if (request.method !== "GET") return json(response, 405, { error: "Method not allowed." });
  const status = configStatus();
  if (!status.oauthConfigured) return redirect(response, callbackUrl("Google OAuth server configuration is missing."));
  if (!status.storageConfigured) return redirect(response, callbackUrl("Persistent secure token storage is not configured."));
  const cookie = request.headers.cookie || "";
  const stateCookie = cookie.split(";").map(value => value.trim()).find(value => value.startsWith("google_oauth_state="));
  const cookieState = stateCookie ? decodeURIComponent(stateCookie.slice("google_oauth_state=".length)) : "";
  try {
    const queryState = String(request.query.state || "");
    if (!cookieState || queryState !== cookieState) throw new Error("OAuth state cookie mismatch.");
    const state = verifyState(queryState);
    if (request.query.error) throw new Error(request.query.error === "access_denied" ? "Google Drive authorization was cancelled." : `Google authorization failed: ${request.query.error}`);
    if (!request.query.code) throw new Error("Google did not return an authorization code.");
    const config = oauthConfig();
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: request.query.code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        grant_type: "authorization_code"
      })
    });
    const token = await tokenResponse.json();
    if (!tokenResponse.ok || !token.refresh_token) {
      throw new Error(token.error === "invalid_grant" ? "Google authorization code expired. Please reconnect." : "Google did not issue a refresh token. Reconnect with consent.");
    }
    if (!token.access_token) throw new Error("Google did not issue an access token.");
    const profileResponse = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${token.access_token}` }
    });
    const profile = await profileResponse.json();
    if (!profileResponse.ok || !profile.email) throw new Error("Could not retrieve the connected Google account.");
    const email = normalizeEmail(profile.email);
    const hash = accountHash(email);
    if (state.accountHash && state.accountHash !== hash) {
      throw new Error("The connected Google account does not match the existing account association.");
    }
    await storeRefreshToken(email, {
      refreshToken: token.refresh_token,
      accountEmail: email,
      accountName: profile.name || "",
      accountId: profile.sub || ""
    });
    const sessionId = await createSession(email);
    const params = new URLSearchParams({ google_drive: "connected" });
    response.setHeader("Set-Cookie", [
      `google_drive_session=${encodeURIComponent(signSession(sessionId))}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`,
      "google_oauth_state=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"
    ]);
    return redirect(response, `/?${params}`);
  } catch (error) {
    return redirect(response, callbackUrl(error.message || "Google Drive connection failed."));
  }
}
