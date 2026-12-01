import { api, deleteCurrentSession, json, requireMethod, requireSameOrigin } from "../../lib/server.js";

export default api(async function handler(req, res) {
  requireMethod(req, "POST");
  requireSameOrigin(req);
  await deleteCurrentSession(req, res);
  return json(res, 200, { ok: true });
});
