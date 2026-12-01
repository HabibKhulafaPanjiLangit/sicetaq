import { randomUUID } from "node:crypto";
import {
  api,
  getSql,
  HttpError,
  json,
  readJson,
  requireMethod,
  requirePasswordChangeAllowed,
  requireSameOrigin,
  requireUser,
  todayInJakarta
} from "../lib/server.js";
import { parseMurojaahInput } from "../lib/quran-murojaah.js";

function mapProgress(row) {
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    surahNumber: Number(row.surah_number),
    startAyah: Number(row.start_ayah),
    endAyah: Number(row.end_ayah),
    status: row.status,
    notes: row.notes,
    sessionDate: row.session_date,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at)
  };
}

export default api(async function handler(req, res) {
  const sql = getSql();
  const user = await requireUser(req);
  requirePasswordChangeAllowed(user, "quran-progress");

  if (req.method === "GET") {
    const rows = user.role === "admin"
      ? await sql`
          SELECT progress.id, progress.user_id, account.name AS user_name,
            progress.surah_number, progress.start_ayah, progress.end_ayah,
            progress.status, progress.notes,
            TO_CHAR(progress.session_date, 'YYYY-MM-DD') AS session_date,
            progress.updated_at
          FROM quran_murojaah progress
          JOIN users account ON account.id = progress.user_id
          ORDER BY progress.session_date DESC, progress.updated_at DESC
        `
      : await sql`
          SELECT progress.id, progress.user_id, account.name AS user_name,
            progress.surah_number, progress.start_ayah, progress.end_ayah,
            progress.status, progress.notes,
            TO_CHAR(progress.session_date, 'YYYY-MM-DD') AS session_date,
            progress.updated_at
          FROM quran_murojaah progress
          JOIN users account ON account.id = progress.user_id
          WHERE progress.user_id = ${user.id}
          ORDER BY progress.session_date DESC, progress.updated_at DESC
        `;
    return json(res, 200, { progress: rows.map(mapProgress) });
  }

  requireMethod(req, "POST");
  requireSameOrigin(req);
  const body = await readJson(req);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "Isi permintaan murojaah tidak valid.");
  }
  const action = String(body.action || "");
  if (action === "delete") {
    const id = String(body.id || "");
    if (!id) throw new HttpError(400, "Catatan murojaah tidak valid.");
    const rows = await sql`
      DELETE FROM quran_murojaah
      WHERE id = ${id} AND user_id = ${user.id}
      RETURNING id
    `;
    if (!rows.length) throw new HttpError(404, "Catatan murojaah tidak ditemukan.");
    return json(res, 200, { ok: true });
  }
  if (action !== "save") throw new HttpError(400, "Tindakan murojaah tidak dikenal.");

  const progress = parseMurojaahInput(body, todayInJakarta());
  const rows = await sql`
    INSERT INTO quran_murojaah (
      id, user_id, surah_number, start_ayah, end_ayah, status, notes, session_date
    )
    VALUES (
      ${randomUUID()}, ${user.id}, ${progress.surahNumber}, ${progress.startAyah},
      ${progress.endAyah}, ${progress.status}, ${progress.notes}, ${progress.sessionDate}::date
    )
    ON CONFLICT (user_id, surah_number, start_ayah, end_ayah)
    DO UPDATE SET
      status = EXCLUDED.status,
      notes = EXCLUDED.notes,
      session_date = EXCLUDED.session_date,
      updated_at = NOW()
    RETURNING id, user_id, ${user.name}::text AS user_name,
      surah_number, start_ayah, end_ayah, status, notes,
      TO_CHAR(session_date, 'YYYY-MM-DD') AS session_date, updated_at
  `;
  return json(res, 200, { ok: true, record: mapProgress(rows[0]) });
});
