import {
  ADMIN_PIN_CONFIG_VERSION,
  api,
  assertLoginNotLocked,
  clearLoginFailures,
  createSession,
  getSql,
  hashSecret,
  HttpError,
  json,
  loginBucket,
  readJson,
  recordLoginFailure,
  requireMethod,
  requireSameOrigin,
  verifySecret,
  publicUser
} from "../../lib/server.js";

export default api(async function handler(req, res) {
  requireMethod(req, "POST");
  requireSameOrigin(req);
  const body = await readJson(req);
  const role = body.role === "admin" ? "admin" : body.role === "user" ? "user" : "";
  const username = role === "user" ? String(body.username || "").trim().toLowerCase() : "admin";
  const secret = String(body.password || "");
  if (!role || !secret || secret.length > 128) throw new HttpError(400, "Lengkapi jenis akun dan kata sandi.");
  if (role === "admin" && !/^\d{6}$/.test(secret)) throw new HttpError(400, "PIN admin harus terdiri dari 6 angka.");
  if (role === "user" && !/^[a-z0-9._-]{1,32}$/.test(username)) throw new HttpError(400, "Nama pengguna atau kata sandi salah.");

  const sql = getSql();
  const bucket = loginBucket(role, username);
  await assertLoginNotLocked(sql, bucket);

  let userRow;
  let validSecret = false;
  if (role === "admin") {
    const rows = await sql`
      SELECT u.id, u.name, u.username, u.role, u.roles, u.must_change_password, c.pin_hash, c.config_version
      FROM admin_config c
      JOIN users u ON u.id = c.admin_user_id
      WHERE c.id = 1
      LIMIT 1
    `;
    if (!rows.length || rows[0].config_version !== ADMIN_PIN_CONFIG_VERSION) {
      throw new HttpError(409, "PIN admin belum disiapkan. Buat PIN baru terlebih dahulu.");
    }
    userRow = rows[0];
    validSecret = await verifySecret(secret, userRow.pin_hash);
  } else {
    const rows = await sql`
      SELECT id, name, username, role, roles, must_change_password, password_hash
      FROM users
      WHERE username = ${username} AND role <> 'admin'
      LIMIT 1
    `;
    userRow = rows[0];
    if (userRow) validSecret = await verifySecret(secret, userRow.password_hash);
    else {
      await hashSecret(secret);
      validSecret = false;
    }
  }

  if (!userRow || !validSecret) {
    await recordLoginFailure(sql, bucket);
    throw new HttpError(401, "Nama pengguna atau kata sandi salah.");
  }

  await clearLoginFailures(sql, bucket);
  await createSession(res, userRow.id);
  return json(res, 200, { user: publicUser(userRow, true) });
});
