import { neon } from "@neondatabase/serverless";
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { initializeSchema } from "./schema.js";

const scrypt = promisify(scryptCallback);
const SCRYPT_COST = 32768;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLELIZATION = 1;
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const COOKIE_NAME = process.env.NODE_ENV === "production" ? "__Host-sicetaq_session" : "sicetaq_session";
export const ADMIN_PIN_CONFIG_VERSION = "1";
export const INITIAL_PASSWORD = "attaqwajateng";

let sqlClient;
let schemaReady;

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function getSql() {
  if (!process.env.DATABASE_URL) {
    throw new HttpError(503, "DATABASE_URL belum diatur pada Environment Variables.");
  }
  if (!sqlClient) sqlClient = neon(process.env.DATABASE_URL);
  return sqlClient;
}

async function runSchemaBootstrap() {
  await initializeSchema(getSql());
}

export async function ensureSchema() {
  if (!schemaReady) {
    schemaReady = runSchemaBootstrap().catch((error) => {
      schemaReady = undefined;
      throw error;
    });
  }
  await schemaReady;
}

export function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.end(JSON.stringify(body));
}

export function api(handler) {
  return async function apiHandler(req, res) {
    try {
      await ensureSchema();
      await handler(req, res);
    } catch (error) {
      if (error instanceof HttpError) {
        return json(res, error.status, { error: error.message });
      }
      if (error && error.code === "42P01") {
        return json(res, 503, { error: "Schema database belum lengkap. Periksa izin DATABASE_URL lalu coba lagi." });
      }
      if (error && error.code === "42501") {
        return json(res, 503, { error: "Bootstrap otomatis membutuhkan role database dengan izin membuat tabel, seperti neondb_owner." });
      }
      if (error && error.code === "23505") {
        return json(res, 409, { error: "Data tersebut sudah terdaftar." });
      }
      console.error("SICETAQ API error:", error instanceof Error ? error.message : "Unknown error");
      return json(res, 500, { error: "Terjadi kesalahan server. Silakan coba lagi." });
    }
  };
}

export function requireMethod(req, method) {
  if (req.method !== method) {
    throw new HttpError(405, "Metode permintaan tidak didukung.");
  }
}

export function requireSameOrigin(req) {
  const origin = req.headers.origin;
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  if (!origin || !host) throw new HttpError(403, "Permintaan lintas situs ditolak.");
  let originUrl;
  try {
    originUrl = new URL(origin);
  } catch {
    throw new HttpError(403, "Origin permintaan tidak valid.");
  }
  if (originUrl.host !== host || !["http:", "https:"].includes(originUrl.protocol)) {
    throw new HttpError(403, "Permintaan lintas situs ditolak.");
  }
  if (req.headers["sec-fetch-site"] === "cross-site") {
    throw new HttpError(403, "Permintaan lintas situs ditolak.");
  }
}

export async function readJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      throw new HttpError(400, "Isi permintaan tidak valid.");
    }
  }
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 32768) throw new HttpError(413, "Isi permintaan terlalu besar.");
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, "Isi permintaan tidak valid.");
  }
}

export async function hashSecret(secret) {
  const salt = randomBytes(16);
  const hash = await scrypt(secret, salt, 64, {
    N: SCRYPT_COST,
    r: SCRYPT_BLOCK_SIZE,
    p: SCRYPT_PARALLELIZATION,
    maxmem: 64 * 1024 * 1024
  });
  return "scrypt$" + SCRYPT_COST + "$" + salt.toString("base64url") + "$" + Buffer.from(hash).toString("base64url");
}

export async function verifySecret(secret, encoded) {
  if (typeof encoded !== "string") return false;
  const parts = encoded.split("$");
  if (parts.length !== 4 || parts[0] !== "scrypt" || Number(parts[1]) !== SCRYPT_COST) return false;
  let salt;
  let expected;
  try {
    salt = Buffer.from(parts[2], "base64url");
    expected = Buffer.from(parts[3], "base64url");
  } catch {
    return false;
  }
  if (salt.length !== 16 || expected.length !== 64) return false;
  const actual = Buffer.from(await scrypt(secret, salt, 64, {
    N: SCRYPT_COST,
    r: SCRYPT_BLOCK_SIZE,
    p: SCRYPT_PARALLELIZATION,
    maxmem: 64 * 1024 * 1024
  }));
  return timingSafeEqual(actual, expected);
}

export function tokenHash(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function verifySetupToken(suppliedToken) {
  const expectedToken = process.env.SICETAQ_SETUP_TOKEN;
  if (!expectedToken || expectedToken.length < 32) {
    throw new HttpError(503, "SICETAQ_SETUP_TOKEN belum diatur atau panjangnya kurang dari 32 karakter.");
  }
  const expected = Buffer.from(expectedToken);
  const supplied = Buffer.from(String(suppliedToken || ""));
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

function cookieValue(req) {
  const cookies = String(req.headers.cookie || "").split(";");
  for (const cookie of cookies) {
    const separator = cookie.indexOf("=");
    if (separator < 0) continue;
    if (cookie.slice(0, separator).trim() === COOKIE_NAME) return cookie.slice(separator + 1).trim();
  }
  return "";
}

function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", COOKIE_NAME + "=" + token + "; HttpOnly; Path=/; SameSite=Strict; Max-Age=" + SESSION_TTL_SECONDS + secure);
}

export function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", COOKIE_NAME + "=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0" + secure);
}

export function publicUser(row, includeUsername) {
  const user = {
    id: row.id,
    name: row.name,
    role: row.role,
    roles: Array.isArray(row.roles) ? row.roles : [],
    mustChangePassword: Boolean(row.must_change_password)
  };
  if (includeUsername) user.username = row.username;
  return user;
}

export async function getCurrentUser(req) {
  const token = cookieValue(req);
  if (!token || token.length > 128) return null;
  const sql = getSql();
  const rows = await sql`
    SELECT u.id, u.name, u.username, u.role, u.roles, u.must_change_password
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${tokenHash(token)} AND s.expires_at > NOW()
      AND (
        u.role <> 'admin'
        OR EXISTS (
          SELECT 1 FROM admin_config c
          WHERE c.id = 1
            AND c.admin_user_id = u.id
            AND c.config_version = ${ADMIN_PIN_CONFIG_VERSION}
        )
      )
    LIMIT 1
  `;
  return rows.length ? publicUser(rows[0], true) : null;
}

export async function requireUser(req) {
  const user = await getCurrentUser(req);
  if (!user) throw new HttpError(401, "Sesi berakhir. Silakan masuk kembali.");
  return user;
}

export function requirePasswordChangeAllowed(user, action) {
  if (user.role !== "admin" && user.mustChangePassword && action !== "change-password") {
    throw new HttpError(403, "Ganti kata sandi awal sebelum menggunakan fitur lainnya.");
  }
}

export async function createSession(res, userId) {
  const token = randomBytes(32).toString("base64url");
  const sql = getSql();
  await sql`DELETE FROM sessions WHERE expires_at <= NOW()`;
  await sql`
    INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (${tokenHash(token)}, ${userId}, NOW() + (${SESSION_TTL_SECONDS} * INTERVAL '1 second'))
  `;
  setSessionCookie(res, token);
}

export async function deleteCurrentSession(req, res) {
  const token = cookieValue(req);
  if (token) {
    const sql = getSql();
    await sql`DELETE FROM sessions WHERE token_hash = ${tokenHash(token)}`;
  }
  clearSessionCookie(res);
}

export function todayInJakarta() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return values.year + "-" + values.month + "-" + values.day;
}

export function loginBucket(role, identifier) {
  return role + ":" + createHash("sha256").update(identifier).digest("hex");
}

export async function assertLoginNotLocked(sql, bucket) {
  const rows = await sql`SELECT locked_until FROM login_attempts WHERE bucket_key = ${bucket}`;
  if (rows.length && rows[0].locked_until && new Date(rows[0].locked_until).getTime() > Date.now()) {
    throw new HttpError(429, "Terlalu banyak percobaan masuk. Coba lagi satu jam lagi.");
  }
}

export async function recordLoginFailure(sql, bucket) {
  await sql`
    INSERT INTO login_attempts (bucket_key, failures, window_started_at, locked_until)
    VALUES (${bucket}, 1, NOW(), NULL)
    ON CONFLICT (bucket_key) DO UPDATE SET
      failures = CASE
        WHEN login_attempts.window_started_at <= NOW() - INTERVAL '1 hour' THEN 1
        ELSE login_attempts.failures + 1
      END,
      window_started_at = CASE
        WHEN login_attempts.window_started_at <= NOW() - INTERVAL '1 hour' THEN NOW()
        ELSE login_attempts.window_started_at
      END,
      locked_until = CASE
        WHEN (
          CASE
            WHEN login_attempts.window_started_at <= NOW() - INTERVAL '1 hour' THEN 1
            ELSE login_attempts.failures + 1
          END
        ) >= 3 THEN NOW() + INTERVAL '1 hour'
        ELSE NULL
      END
  `;
}

export async function clearLoginFailures(sql, bucket) {
  await sql`DELETE FROM login_attempts WHERE bucket_key = ${bucket}`;
}
