import { randomUUID } from "node:crypto";
import {
  ADMIN_PIN_CONFIG_VERSION,
  api,
  getSql,
  hashSecret,
  HttpError,
  json,
  readJson,
  requireMethod,
  requireSameOrigin,
  verifySetupToken
} from "../../lib/server.js";

export default api(async function handler(req, res) {
  requireMethod(req, "POST");
  requireSameOrigin(req);
  const body = await readJson(req);
  if (!verifySetupToken(body.setupToken)) {
    throw new HttpError(403, "Token aktivasi awal tidak sesuai.");
  }
  const pin = String(body.pin || "");
  const pinConfirm = String(body.pinConfirm || "");
  if (!/^\d{6}$/.test(pin)) throw new HttpError(400, "PIN admin harus terdiri dari 6 angka.");
  if (pin !== pinConfirm) throw new HttpError(400, "Konfirmasi PIN belum cocok.");

  const sql = getSql();
  const pinHash = await hashSecret(pin);
  const rows = await sql`
    WITH admin_user AS (
      INSERT INTO users (id, name, username, role, roles, password_hash, must_change_password)
      VALUES (${randomUUID()}, 'Administrator', 'admin', 'admin', ARRAY[]::TEXT[], NULL, FALSE)
      ON CONFLICT (username) DO UPDATE SET username = users.username
      RETURNING id
    )
    INSERT INTO admin_config (id, admin_user_id, pin_hash, config_version, updated_at)
    SELECT 1, admin_user.id, ${pinHash}, ${ADMIN_PIN_CONFIG_VERSION}, NOW()
    FROM admin_user
    ON CONFLICT (id) DO UPDATE SET
      admin_user_id = EXCLUDED.admin_user_id,
      pin_hash = EXCLUDED.pin_hash,
      config_version = EXCLUDED.config_version,
      updated_at = NOW()
    WHERE admin_config.config_version <> EXCLUDED.config_version
    RETURNING admin_user_id
  `;
  if (!rows.length) {
    throw new HttpError(409, "PIN admin sudah pernah dibuat. Untuk menggantinya, developer perlu menaikkan ADMIN_PIN_CONFIG_VERSION di lib/server.js.");
  }
  await sql`DELETE FROM sessions WHERE user_id = ${rows[0].admin_user_id}`;
  return json(res, 201, { ok: true });
});
