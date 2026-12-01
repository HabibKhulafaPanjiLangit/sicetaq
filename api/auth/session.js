import { api, getCurrentUser, getSql, json, requireMethod, ADMIN_PIN_CONFIG_VERSION } from "../../lib/server.js";

export default api(async function handler(req, res) {
  requireMethod(req, "GET");
  const sql = getSql();
  const config = await sql`SELECT config_version FROM admin_config WHERE id = 1`;
  const adminConfigured = config.length > 0 && config[0].config_version === ADMIN_PIN_CONFIG_VERSION;
  const user = await getCurrentUser(req);
  return json(res, 200, { adminConfigured, user });
});
