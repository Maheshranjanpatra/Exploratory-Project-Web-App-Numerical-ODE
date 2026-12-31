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
    encryptionKey: process.env.TOKEN_ENCRYPTION_KEY || ""
  };
}

export function hasBlobCredentials(env = process.env) {
  const deployedEnvironment = env.VERCEL_ENV === "production" || env.VERCEL_ENV === "preview";
  if (deployedEnvironment) return Boolean(env.BLOB_STORE_ID);
  return Boolean(env.BLOB_READ_WRITE_TOKEN) ||
    Boolean(env.VERCEL_OIDC_TOKEN && env.BLOB_STORE_ID);
}

export function isValidEncryptionKey(value) {
  if (typeof value !== "string") return false;
  const compact = value.replace(/=+$/, "");
  if (!/^[A-Za-z0-9+/]{43}$/.test(compact)) return false;
  try {
    const decoded = Buffer.from(value, "base64");
    return decoded.length === 32 &&
      decoded.toString("base64").replace(/=+$/, "") === compact;
  } catch {
    return false;
  }
}

export function configStatus() {
  const config = oauthConfig();
  const blobCredentialsConfigured = hasBlobCredentials();
  const encryptionKeyConfigured = Boolean(config.encryptionKey);
  const encryptionKeyValid = isValidEncryptionKey(config.encryptionKey);
  const deployedEnvironment = process.env.VERCEL_ENV === "production" || process.env.VERCEL_ENV === "preview";
  return {
    oauthConfigured: Boolean(config.clientId && config.clientSecret && config.redirectUri && config.stateSecret),
    storageConfigured: Boolean(encryptionKeyValid && blobCredentialsConfigured),
    encryptionKeyConfigured,
    encryptionKeyValid,
    blobStoreIdConfigured: Boolean(process.env.BLOB_STORE_ID),
    blobOidcConfigured: deployedEnvironment ? Boolean(process.env.BLOB_STORE_ID) : Boolean(process.env.VERCEL_OIDC_TOKEN && process.env.BLOB_STORE_ID),
    blobStaticTokenConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
    missing: [
      !config.clientId && "GOOGLE_CLIENT_ID",
      !config.clientSecret && "GOOGLE_CLIENT_SECRET",
      !config.redirectUri && "GOOGLE_REDIRECT_URI",
      !config.stateSecret && "OAUTH_STATE_SECRET",
      !encryptionKeyConfigured && "TOKEN_ENCRYPTION_KEY",
      encryptionKeyConfigured && !encryptionKeyValid && "TOKEN_ENCRYPTION_KEY (must be Base64 for exactly 32 bytes)",
      !blobCredentialsConfigured && (process.env.VERCEL_ENV === "production" || process.env.VERCEL_ENV === "preview"
        ? "Connect a private Vercel Blob store to this project and environment"
        : "Set BLOB_READ_WRITE_TOKEN locally, or use VERCEL_OIDC_TOKEN plus BLOB_STORE_ID")
    ].filter(Boolean)
  };
}

function ensureBlobCredentials() {
  if (!hasBlobCredentials()) {
    throw new Error(process.env.VERCEL_ENV === "production" || process.env.VERCEL_ENV === "preview"
      ? "Vercel Blob is not connected to this Vercel project. Connect a private Blob store for this environment."
      : "Vercel Blob credentials are missing. Set a local BLOB_READ_WRITE_TOKEN for the private Blob store.");
  }
}

function blobFailure(error) {
  const code = error?.code || error?.name || "";
  if (/notfound|store.?not.?found|token.?invalid|unauthorized|forbidden|access/i.test(code)) {
    return new Error("Vercel Blob could not access the connected store. Check that the private Blob store is connected to this project and environment.");
  }
  return new Error("Vercel Blob token storage failed. Check the connected private Blob store and its availability.");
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
  if (!isValidEncryptionKey(config.encryptionKey)) {
    throw new Error("TOKEN_ENCRYPTION_KEY must be canonical Base64 for exactly 32 bytes.");
  }
  return Buffer.from(config.encryptionKey, "base64");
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
  ensureBlobCredentials();
  try {
    await put(accountPath(accountEmail), encrypt(payload), {
      access: "private",
      addRandomSuffix: false,
      contentType: "application/octet-stream"
    });
  } catch (error) {
    throw blobFailure(error);
  }
}

export async function loadRefreshToken(accountEmail) {
  ensureBlobCredentials();
  let metadata;
  try {
    metadata = await head(accountPath(accountEmail));
  } catch (error) {
    if (error?.status === 404 || error?.statusCode === 404) return null;
    throw blobFailure(error);
  }
  try {
    const response = await fetch(metadata.downloadUrl);
    if (!response.ok) throw new Error("Private Blob download failed.");
    return decrypt(await response.text());
  } catch {
    throw new Error("Vercel Blob could not read the encrypted token from the connected private store.");
  }
}

export async function deleteRefreshToken(accountEmail) {
  ensureBlobCredentials();
  try {
    await del(accountPath(accountEmail));
  } catch (error) {
    if (error?.status === 404 || error?.statusCode === 404) return;
    throw blobFailure(error);
  }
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
