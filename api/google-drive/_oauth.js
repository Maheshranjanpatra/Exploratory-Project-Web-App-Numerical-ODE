import crypto from "node:crypto";
import { del, head, put } from "@vercel/blob";

export const DRIVE_SCOPE = "openid email profile https://www.googleapis.com/auth/drive.file";
export const STORAGE_PREFIX = "research-tracker/google-drive/";

export function json(response, status, value) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(value));
}

export function redirect(response, location) {
  response.statusCode = 302;
  response.setHeader("Location", location);
  response.setHeader("Cache-Control", "no-store");
  response.end();
}

export function oauthConfig() {
  return {
    clientId: process.env.GOOGLE_CLIENT_ID || "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
    redirectUri: process.env.GOOGLE_REDIRECT_URI || "",
    stateSecret: process.env.OAUTH_STATE_SECRET || "",
    encryptionKey: process.env.TOKEN_ENCRYPTION_KEY || "",
    blobToken: process.env.BLOB_READ_WRITE_TOKEN || ""
  };
}

export function configStatus() {
  const config = oauthConfig();
  return {
    oauthConfigured: Boolean(config.clientId && config.clientSecret && config.redirectUri && config.stateSecret),
    storageConfigured: Boolean(config.encryptionKey && config.blobToken),
    missing: [
      !config.clientId && "GOOGLE_CLIENT_ID",
      !config.clientSecret && "GOOGLE_CLIENT_SECRET",
      !config.redirectUri && "GOOGLE_REDIRECT_URI",
      !config.stateSecret && "OAUTH_STATE_SECRET",
      !config.encryptionKey && "TOKEN_ENCRYPTION_KEY",
      !config.blobToken && "BLOB_READ_WRITE_TOKEN"
    ].filter(Boolean)
  };
}

export function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

export function accountPath(accountEmail) {
  const hash = crypto.createHash("sha256").update(normalizeEmail(accountEmail)).digest("hex");
  return `${STORAGE_PREFIX}${hash}.enc`;
}

export function encryptionKey() {
  const config = oauthConfig();
  if (!config.encryptionKey) throw new Error("TOKEN_ENCRYPTION_KEY is not configured.");
  const key = Buffer.from(config.encryptionKey, "base64");
  if (key.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY must be a base32-byte base64 value.");
  return key;
}

export function encrypt(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}

export function decrypt(value) {
  const raw = Buffer.from(value, "base64");
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const encrypted = raw.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8"));
}

export async function storeRefreshToken(accountEmail, payload) {
  const config = oauthConfig();
  if (!config.blobToken) throw new Error("BLOB_READ_WRITE_TOKEN is not configured.");
  await put(accountPath(accountEmail), encrypt(payload), {
    access: "private",
    addRandomSuffix: false,
    token: config.blobToken,
    contentType: "application/octet-stream"
  });
}

export async function loadRefreshToken(accountEmail) {
  const config = oauthConfig();
  if (!config.blobToken) throw new Error("BLOB_READ_WRITE_TOKEN is not configured.");
  let metadata;
  try {
    metadata = await head(accountPath(accountEmail), { token: config.blobToken });
  } catch (error) {
    if (error?.status === 404 || error?.statusCode === 404) return null;
    throw error;
  }
  const response = await fetch(metadata.downloadUrl);
  if (!response.ok) throw new Error("Could not read encrypted Google Drive token.");
  return decrypt(await response.text());
}

export async function deleteRefreshToken(accountEmail) {
  const config = oauthConfig();
  if (!config.blobToken) return;
  await del(accountPath(accountEmail), { token: config.blobToken });
}

export function signState(payload) {
  const config = oauthConfig();
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto.createHmac("sha256", config.stateSecret).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

export function verifyState(value) {
  const config = oauthConfig();
  const [encoded, signature] = String(value || "").split(".");
  if (!encoded || !signature) throw new Error("Invalid OAuth state.");
  const expected = crypto.createHmac("sha256", config.stateSecret).update(encoded).digest("base64url");
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new Error("Invalid OAuth state.");
  const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  if (payload.exp < Date.now()) throw new Error("OAuth state expired.");
  return payload;
}

export function parseBody(request) {
  if (request.body && typeof request.body === "object") return request.body;
  if (typeof request.body === "string") return JSON.parse(request.body);
  return {};
}

export function isInvalidGrant(error) {
  return error?.error === "invalid_grant" || error?.error_description?.includes("invalid_grant");
}
