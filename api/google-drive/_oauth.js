import crypto from "node:crypto";
import pg from "pg";

export const DRIVE_SCOPE = "openid email profile https://www.googleapis.com/auth/drive.file";
const { Pool } = pg;
let pool;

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
    sessionSecret: process.env.SESSION_SECRET || "",
    encryptionKey: process.env.TOKEN_ENCRYPTION_KEY || ""
  };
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
  const encryptionKeyConfigured = Boolean(config.encryptionKey);
  const encryptionKeyValid = isValidEncryptionKey(config.encryptionKey);
  const databaseConfigured = Boolean(process.env.DATABASE_URL);
  return {
    oauthConfigured: Boolean(config.clientId && config.clientSecret && config.redirectUri && config.stateSecret && config.sessionSecret),
    storageConfigured: Boolean(encryptionKeyValid && databaseConfigured),
    databaseConfigured,
    encryptionKeyConfigured,
    encryptionKeyValid,
    missing: [
      !config.clientId && "GOOGLE_CLIENT_ID",
      !config.clientSecret && "GOOGLE_CLIENT_SECRET",
      !config.redirectUri && "GOOGLE_REDIRECT_URI",
      !config.stateSecret && "OAUTH_STATE_SECRET",
      !config.sessionSecret && "SESSION_SECRET",
      !encryptionKeyConfigured && "TOKEN_ENCRYPTION_KEY",
      encryptionKeyConfigured && !encryptionKeyValid && "TOKEN_ENCRYPTION_KEY (must be Base64 for exactly 32 bytes)",
      !databaseConfigured && "DATABASE_URL"
    ].filter(Boolean)
  };
}

export function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

export function accountHash(accountEmail) {
  return crypto.createHash("sha256").update(normalizeEmail(accountEmail)).digest("hex");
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

function databasePool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured.");
  if (!pool) pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false },
    max: 1,
    idleTimeoutMillis: 10_000
  });
  return pool;
}

function databaseFailure(error) {
  return new Error(`PostgreSQL token storage failed: ${error?.message || "database unavailable"}`);
}

export async function storeRefreshToken(accountEmail, payload) {
  try {
    await databasePool().query(
      `INSERT INTO google_drive_tokens (account_hash, encrypted_refresh_token, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (account_hash) DO UPDATE SET encrypted_refresh_token = EXCLUDED.encrypted_refresh_token, updated_at = NOW()`,
      [accountHash(accountEmail), encrypt(payload)]
    );
  } catch (error) {
    throw databaseFailure(error);
  }
}

export async function loadRefreshToken(accountEmail) {
  return loadRefreshTokenByHash(accountHash(accountEmail));
}

export async function loadRefreshTokenByHash(hash) {
  try {
    const result = await databasePool().query(
      "SELECT encrypted_refresh_token FROM google_drive_tokens WHERE account_hash = $1",
      [hash]
    );
    if (!result.rows.length) return null;
    return decrypt(result.rows[0].encrypted_refresh_token);
  } catch (error) {
    throw databaseFailure(error);
  }
}

export async function deleteRefreshToken(accountEmail) {
  return deleteRefreshTokenByHash(accountHash(accountEmail));
}

export async function deleteRefreshTokenByHash(hash) {
  try {
    await databasePool().query("DELETE FROM google_drive_tokens WHERE account_hash = $1", [hash]);
  } catch (error) {
    throw databaseFailure(error);
  }
}

export function getCookie(request, name) {
  const prefix = `${name}=`;
  const value = String(request.headers.cookie || "")
    .split(";")
    .map(item => item.trim())
    .find(item => item.startsWith(prefix));
  return value ? decodeURIComponent(value.slice(prefix.length)) : "";
}

export function csrfValid(request) {
  const origin = String(request.headers.origin || "");
  const host = String(request.headers.host || "");
  if (!origin || !host) return false;
  try {
    const url = new URL(origin);
    return url.host === host && (url.protocol === "https:" || url.protocol === "http:");
  } catch {
    return false;
  }
}

export async function createSession(accountEmail) {
  const id = crypto.randomBytes(32).toString("base64url");
  const hash = crypto.createHash("sha256").update(id).digest("hex");
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  try {
    await databasePool().query(
      "INSERT INTO google_drive_sessions (session_hash, account_hash, expires_at) VALUES ($1, $2, $3)",
      [hash, accountHash(accountEmail), expiresAt]
    );
    return id;
  } catch (error) {
    throw databaseFailure(error);
  }
}

export async function verifySession(value) {
  const [id, signature] = String(value || "").split(".");
  if (!id || !signature) return null;
  const expected = crypto.createHmac("sha256", oauthConfig().sessionSecret).update(id).digest("base64url");
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (signatureBuffer.length !== expectedBuffer.length ||
      !crypto.timingSafeEqual(signatureBuffer, expectedBuffer)) return null;
  const hash = crypto.createHash("sha256").update(id).digest("hex");
  try {
    const result = await databasePool().query(
      "SELECT account_hash FROM google_drive_sessions WHERE session_hash = $1 AND expires_at > NOW()",
      [hash]
    );
    return result.rows[0]?.account_hash || null;
  } catch (error) {
    throw databaseFailure(error);
  }
}

export async function deleteSession(value) {
  const id = String(value || "").split(".")[0];
  if (!id) return;
  const hash = crypto.createHash("sha256").update(id).digest("hex");
  try {
    await databasePool().query("DELETE FROM google_drive_sessions WHERE session_hash = $1", [hash]);
  } catch (error) {
    throw databaseFailure(error);
  }
}

export function clearSessionCookie(response) {
  response.setHeader("Set-Cookie", "google_drive_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
}

export function signSession(id) {
  const signature = crypto.createHmac("sha256", oauthConfig().sessionSecret).update(id).digest("base64url");
  return `${id}.${signature}`;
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
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (signatureBuffer.length !== expectedBuffer.length ||
      !crypto.timingSafeEqual(signatureBuffer, expectedBuffer)) throw new Error("Invalid OAuth state.");
  const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  if (payload.exp < Date.now()) throw new Error("OAuth state expired.");
  return payload;
}

export function parseBody(request) {
  if (request.body && typeof request.body === "object") return request.body;
  if (typeof request.body === "string") return JSON.parse(request.body);
  return {};
}

export function safeJsonBody(request, maxBytes = 8 * 1024 * 1024) {
  const body = request.body;
  if (typeof body === "string") {
    if (Buffer.byteLength(body, "utf8") > maxBytes) {
      const error = new Error("Request body is too large.");
      error.status = 413;
      throw error;
    }
    try {
      const parsed = JSON.parse(body);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        const error = new Error("Request body must be a JSON object.");
        error.status = 400;
        throw error;
      }
      return parsed;
    } catch (error) {
      if (error.status) throw error;
      const invalid = new Error("Request body is invalid JSON.");
      invalid.status = 400;
      throw invalid;
    }
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    const error = new Error("Request body must be a JSON object.");
    error.status = 400;
    throw error;
  }
  const serialized = JSON.stringify(body);
  if (Buffer.byteLength(serialized, "utf8") > maxBytes) {
    const error = new Error("Request body is too large.");
    error.status = 413;
    throw error;
  }
  return body;
}

export function safeJsonBody(request, limit = 64 * 1024) {
  const body = parseBody(request);
  const serialized = JSON.stringify(body);
  if (serialized.length > limit) throw new Error("Request body is too large.");
  return body;
}

export function isInvalidGrant(error) {
  return error?.error === "invalid_grant" || error?.error_description?.includes("invalid_grant");
}
