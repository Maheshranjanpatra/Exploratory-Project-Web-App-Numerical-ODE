import { configStatus, json, loadRefreshToken, normalizeEmail, parseBody } from "./_oauth.js";

export default async function handler(request, response) {
  if (!["GET", "POST"].includes(request.method)) return json(response, 405, { error: "Method not allowed." });
  const status = configStatus();
  const body = parseBody(request);
  const accountEmail = normalizeEmail(request.query.accountEmail || body.accountEmail);
  let connected = false;
  if (status.storageConfigured && accountEmail) {
    try {
      connected = Boolean(await loadRefreshToken(accountEmail));
    } catch (error) {
      return json(response, 500, { error: "Could not verify secure Google Drive storage.", ...status, connected: false });
    }
  }
  return json(response, 200, { ...status, connected, accountEmail });
}
