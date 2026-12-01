import { randomUUID } from "node:crypto";
import {
  api,
  createSession,
  getSql,
  hashSecret,
  HttpError,
  json,
  publicUser,
  readJson,
  requirePasswordChangeAllowed,
  requireMethod,
  requireSameOrigin,
  requireUser,
  todayInJakarta,
  verifySecret,
  INITIAL_PASSWORD
} from "../lib/server.js";
import { calculatePrayerTime } from "../lib/prayer-times.js";

const VALID_ROLES = ["imam", "muadzin"];
const PRAYER_CALCULATION_PROFILE = "muhammadiyah-v1";
const PRAYER_KEYS = {
  Subuh: "fajr",
  Dzuhur: "dhuhr",
  Ashar: "asr",
  Maghrib: "maghrib",
  Isya: "isha"
};

function serviceRole(service) {
  if (service.indexOf("Imam ") === 0) return "imam";
  if (service.indexOf("Muadzin ") === 0) return "muadzin";
  return null;
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function recurringEndDate() {
  const today = todayInJakarta();
  const [year, month] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + 24, 0)).toISOString().slice(0, 10);
}

function mapSchedule(row) {
  const schedule = {
    id: row.id,
    userId: row.user_id,
    service: row.service,
    date: row.date,
    time: row.time
  };
  if (row.recurring_rule_id) schedule.recurringRuleId = row.recurring_rule_id;
  return schedule;
}

function mapAttendance(row) {
  return {
    scheduleId: row.schedule_id,
    status: row.status,
    userId: row.user_id,
    isBackup: Boolean(row.is_backup),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at)
  };
}

function prayerKeyForService(service) {
  const prayerName = service.replace(/^(Imam|Muadzin) /, "");
  return PRAYER_KEYS[prayerName] || null;
}

function prayerLocationFromBody(body) {
  const location = body.location || {};
  const latitude = Number(location.latitude);
  const longitude = Number(location.longitude);
  const timeZone = String(location.timeZone || "");
  if (
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180 ||
    timeZone.length > 100
  ) {
    throw new HttpError(400, "Lokasi admin tidak valid. Izinkan akses lokasi lalu coba lagi.");
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
  } catch {
    throw new HttpError(400, "Zona waktu lokasi tidak valid.");
  }
  return { latitude, longitude, timeZone };
}

function buildPrayerOccurrences(rule, location, prayerKey, startDate, endDate, today) {
  const occurrences = [];
  const start = new Date(startDate + "T00:00:00Z");
  const firstAllowed = new Date(today + "T00:00:00Z");
  const end = new Date(endDate + "T00:00:00Z");
  for (const date = start; date <= end; date.setUTCDate(date.getUTCDate() + 7)) {
    if (date < firstAllowed) continue;
    const dateString = date.toISOString().slice(0, 10);
    occurrences.push({
      id: `${rule.id}@${dateString}`,
      recurring_rule_id: rule.id,
      user_id: rule.userId,
      service: rule.service,
      date: dateString,
      time: calculatePrayerTime(prayerKey, location, dateString)
    });
  }
  return occurrences;
}

function scheduleOccurrencesQuery(sql, occurrences) {
  return sql`
    INSERT INTO schedules (id, recurring_rule_id, user_id, service, date, time)
    SELECT id, recurring_rule_id, user_id, service, date::date, time::time
    FROM jsonb_to_recordset(${JSON.stringify(occurrences)}::jsonb) AS occurrence(
      id text,
      recurring_rule_id text,
      user_id text,
      service text,
      date text,
      time text
    )
    ON CONFLICT (id) DO NOTHING
  `;
}

function scheduleTimesUpdateQuery(sql, updates, today) {
  return sql`
    UPDATE schedules AS schedule
    SET time = updated_values.time::time
    FROM jsonb_to_recordset(${JSON.stringify(updates)}::jsonb) AS updated_values(
      id text,
      time text
    )
    WHERE schedule.id = updated_values.id
      AND schedule.date >= ${today}::date
      AND NOT EXISTS (
        SELECT 1 FROM attendance
        WHERE attendance.schedule_id = schedule.id
      )
  `;
}

async function extendRecurringSchedules(sql) {
  const endDate = recurringEndDate();
  const today = todayInJakarta();
  await sql`
    INSERT INTO schedules (id, recurring_rule_id, user_id, service, date, time)
    SELECT
      rule.id || '@' || TO_CHAR(day, 'YYYY-MM-DD'),
      rule.id,
      rule.user_id,
      rule.service,
      day::date,
      rule.time
    FROM recurring_schedules rule
    CROSS JOIN LATERAL GENERATE_SERIES(
      GREATEST(rule.start_date, ${today}::date)::timestamp,
      ${endDate}::date::timestamp,
      INTERVAL '1 day'
    ) AS occurrence(day)
    WHERE EXTRACT(DOW FROM day) = rule.weekday
      AND NOT EXISTS (
        SELECT 1 FROM recurring_prayer_rules prayer_rule
        WHERE prayer_rule.recurring_rule_id = rule.id
      )
    ON CONFLICT (id) DO NOTHING
  `;

  const missingPrayerOccurrences = await sql`
    SELECT rule.id, rule.user_id, rule.service,
      TO_CHAR(day, 'YYYY-MM-DD') AS date,
      prayer_rule.prayer_key, prayer_rule.latitude, prayer_rule.longitude, prayer_rule.time_zone
    FROM recurring_schedules rule
    JOIN recurring_prayer_rules prayer_rule ON prayer_rule.recurring_rule_id = rule.id
    CROSS JOIN LATERAL GENERATE_SERIES(
      GREATEST(rule.start_date, ${today}::date)::timestamp,
      ${endDate}::date::timestamp,
      INTERVAL '1 day'
    ) AS occurrence(day)
    WHERE rule.start_date <= ${endDate}::date
      AND EXTRACT(DOW FROM day) = rule.weekday
      AND NOT EXISTS (
        SELECT 1 FROM schedules schedule
        WHERE schedule.id = rule.id || '@' || TO_CHAR(day, 'YYYY-MM-DD')
      )
  `;
  const outdatedPrayerOccurrences = await sql`
    SELECT schedule.id, TO_CHAR(schedule.date, 'YYYY-MM-DD') AS date,
      prayer_rule.prayer_key, prayer_rule.latitude, prayer_rule.longitude, prayer_rule.time_zone
    FROM schedules schedule
    JOIN recurring_prayer_rules prayer_rule
      ON prayer_rule.recurring_rule_id = schedule.recurring_rule_id
    WHERE prayer_rule.calculation_profile <> ${PRAYER_CALCULATION_PROFILE}
      AND schedule.date >= ${today}::date
      AND NOT EXISTS (
        SELECT 1 FROM attendance
        WHERE attendance.schedule_id = schedule.id
      )
  `;
  const occurrences = [];
  for (const occurrence of missingPrayerOccurrences) {
    occurrences.push({
      id: `${occurrence.id}@${occurrence.date}`,
      recurring_rule_id: occurrence.id,
      user_id: occurrence.user_id,
      service: occurrence.service,
      date: occurrence.date,
      time: calculatePrayerTime(
        occurrence.prayer_key,
        {
          latitude: Number(occurrence.latitude),
          longitude: Number(occurrence.longitude),
          timeZone: occurrence.time_zone
        },
        occurrence.date
      )
    });
  }
  const updatedTimes = outdatedPrayerOccurrences.map((occurrence) => ({
    id: occurrence.id,
    time: calculatePrayerTime(
      occurrence.prayer_key,
      {
        latitude: Number(occurrence.latitude),
        longitude: Number(occurrence.longitude),
        timeZone: occurrence.time_zone
      },
      occurrence.date
    )
  }));
  const statements = [];
  for (let index = 0; index < occurrences.length; index += 500) {
    statements.push(scheduleOccurrencesQuery(sql, occurrences.slice(index, index + 500)));
  }
  for (let index = 0; index < updatedTimes.length; index += 500) {
    statements.push(scheduleTimesUpdateQuery(sql, updatedTimes.slice(index, index + 500), today));
  }
  statements.push(sql`
    UPDATE recurring_prayer_rules
    SET calculation_profile = ${PRAYER_CALCULATION_PROFILE}
    WHERE calculation_profile <> ${PRAYER_CALCULATION_PROFILE}
  `);
  if (statements.length) {
    await sql.transaction(statements);
  }
}

async function getState(sql, user) {
  let userRows;
  let scheduleRows;
  if (user.role === "admin") {
    [scheduleRows, userRows] = await Promise.all([
      sql`
        SELECT id, recurring_rule_id, user_id, service,
          TO_CHAR(date, 'YYYY-MM-DD') AS date,
          TO_CHAR(time, 'HH24:MI') AS time
        FROM schedules
        ORDER BY date, time
      `,
      sql`
        SELECT id, name, username, role, roles, must_change_password
        FROM users
        ORDER BY name
      `
    ]);
  } else {
    const today = todayInJakarta();
    scheduleRows = await sql`
      SELECT id, recurring_rule_id, user_id, service,
        TO_CHAR(date, 'YYYY-MM-DD') AS date,
        TO_CHAR(time, 'HH24:MI') AS time
      FROM schedules
      WHERE user_id = ${user.id}
        OR EXISTS (
          SELECT 1 FROM attendance own_record
          WHERE own_record.schedule_id = schedules.id AND own_record.user_id = ${user.id}
        )
        OR (
          date = ${today}::date
          AND (
            (service LIKE 'Imam %' AND 'imam' = ANY(${user.roles}::text[]))
            OR (service LIKE 'Muadzin %' AND 'muadzin' = ANY(${user.roles}::text[]))
          )
        )
      ORDER BY date, time
    `;
  }

  let attendanceRows;
  let recurringRows;
  if (user.role === "admin") {
    [attendanceRows, recurringRows] = await Promise.all([
      sql`
        SELECT schedule_id, status, user_id, is_backup, updated_at
        FROM attendance
        ORDER BY updated_at DESC
      `,
      sql`
        SELECT id, user_id, service, TO_CHAR(time, 'HH24:MI') AS time,
          TO_CHAR(start_date, 'YYYY-MM-DD') AS start_date, weekday
        FROM recurring_schedules
        ORDER BY start_date, time
      `
    ]);
  } else {
    const scheduleIds = scheduleRows.map((row) => row.id);
    attendanceRows = scheduleIds.length
      ? await sql`
          SELECT schedule_id, status, user_id, is_backup, updated_at
          FROM attendance
          WHERE schedule_id = ANY(${scheduleIds}::text[])
          ORDER BY updated_at DESC
        `
      : [];
    recurringRows = [];
  }
  if (user.role !== "admin") {
    const visibleUserIds = [...new Set([
      user.id,
      ...scheduleRows.map((row) => row.user_id),
      ...attendanceRows.map((row) => row.user_id)
    ])];
    userRows = await sql`
      SELECT id, name, role, roles
      FROM users
      WHERE id = ANY(${visibleUserIds}::text[])
      ORDER BY name
    `;
  }

  return {
    users: userRows.map((row) => publicUser(row, user.role === "admin")),
    schedules: scheduleRows.map(mapSchedule),
    recurringSchedules: recurringRows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      service: row.service,
      time: row.time,
      startDate: row.start_date,
      weekday: Number(row.weekday)
    })),
    attendance: attendanceRows.map(mapAttendance)
  };
}

function requireAdmin(user) {
  if (user.role !== "admin") throw new HttpError(403, "Hanya administrator yang dapat melakukan tindakan ini.");
}

async function createUser(sql, body) {
  const name = String(body.name || "").trim();
  const username = String(body.username || "").trim().toLowerCase();
  const roles = Array.isArray(body.roles)
    ? [...new Set(body.roles.filter((role) => VALID_ROLES.includes(role)))]
    : [];
  if (!name || name.length > 80) throw new HttpError(400, "Nama harus berisi 1 sampai 80 karakter.");
  if (!/^[a-z0-9._-]{1,32}$/.test(username) || username === "admin") {
    throw new HttpError(400, "Nama pengguna tidak valid atau telah dicadangkan.");
  }
  if (!roles.length) throw new HttpError(400, "Pilih minimal satu peran untuk pengguna.");
  const passwordHash = await hashSecret(INITIAL_PASSWORD);
  const rows = await sql`
    INSERT INTO users (id, name, username, role, roles, password_hash, must_change_password)
    VALUES (${randomUUID()}, ${name}, ${username}, ${roles[0]}, ${roles}::text[], ${passwordHash}, TRUE)
    RETURNING id, name, username, role, roles, must_change_password
  `;
  return publicUser(rows[0], true);
}

async function addUserRole(sql, body) {
  const userId = String(body.userId || "");
  const role = String(body.role || "");
  if (!userId || !VALID_ROLES.includes(role)) throw new HttpError(400, "Pengguna atau peran tidak valid.");
  const rows = await sql`
    UPDATE users
    SET roles = array_append(roles, ${role})
    WHERE id = ${userId} AND role <> 'admin' AND NOT (roles @> ARRAY[${role}]::text[])
    RETURNING id, name, username, role, roles, must_change_password
  `;
  if (!rows.length) throw new HttpError(409, "Pengguna tidak ditemukan atau sudah memiliki peran tersebut.");
  return publicUser(rows[0], true);
}

async function createSchedule(sql, body) {
  const userId = String(body.userId || "");
  const service = String(body.service || "").trim();
  const date = String(body.date || "");
  let time = String(body.time || "");
  const repeatWeekly = body.repeatWeekly === true;
  const prayerKey = prayerKeyForService(service);
  const location = prayerKey ? prayerLocationFromBody(body) : null;
  if (!userId || !service || service.length > 60 || !validDate(date) || (!prayerKey && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) {
    throw new HttpError(400, "Data jadwal tidak valid.");
  }
  if (prayerKey) {
    try {
      time = calculatePrayerTime(prayerKey, location, date);
    } catch (error) {
      if (error instanceof TypeError) throw new HttpError(400, error.message);
      throw error;
    }
  }
  const today = todayInJakarta();
  const endDate = recurringEndDate();
  const fiveYearsAhead = new Date(today + "T00:00:00Z");
  fiveYearsAhead.setUTCFullYear(fiveYearsAhead.getUTCFullYear() + 5);
  if (date < today || date > fiveYearsAhead.toISOString().slice(0, 10)) {
    throw new HttpError(400, "Tanggal jadwal harus dari hari ini sampai lima tahun ke depan.");
  }
  if (repeatWeekly && date > endDate) {
    throw new HttpError(400, "Pola mingguan harus dimulai dalam rentang 24 bulan ke depan.");
  }
  const role = serviceRole(service);
  const eligible = await sql`
    SELECT id, roles FROM users
    WHERE id = ${userId} AND role <> 'admin'
    LIMIT 1
  `;
  if (!eligible.length || (role && !eligible[0].roles.includes(role))) {
    throw new HttpError(400, "Pilih petugas dengan peran yang sesuai dengan tugas.");
  }

  if (!repeatWeekly) {
    await sql`
      INSERT INTO schedules (id, user_id, service, date, time)
      VALUES (${randomUUID()}, ${userId}, ${service}, ${date}::date, ${time}::time)
    `;
    return;
  }

  const ruleId = randomUUID();
  const weekday = new Date(date + "T00:00:00Z").getUTCDay();
  const statements = [
    sql`
      INSERT INTO recurring_schedules (id, user_id, service, time, start_date, weekday)
      VALUES (${ruleId}, ${userId}, ${service}, ${time}::time, ${date}::date, ${weekday})
    `
  ];
  if (prayerKey) {
    statements.push(sql`
      INSERT INTO recurring_prayer_rules (
        recurring_rule_id, prayer_key, latitude, longitude, time_zone, calculation_profile
      )
      VALUES (
        ${ruleId}, ${prayerKey}, ${location.latitude}, ${location.longitude},
        ${location.timeZone}, ${PRAYER_CALCULATION_PROFILE}
      )
    `);
    const occurrences = buildPrayerOccurrences(
      { id: ruleId, userId, service },
      location,
      prayerKey,
      date,
      endDate,
      today
    );
    if (occurrences.length) statements.push(scheduleOccurrencesQuery(sql, occurrences));
  } else {
    statements.push(sql`
      INSERT INTO schedules (id, recurring_rule_id, user_id, service, date, time)
      SELECT
        ${ruleId} || '@' || TO_CHAR(day, 'YYYY-MM-DD'),
        ${ruleId},
        ${userId},
        ${service},
        day::date,
        ${time}::time
      FROM GENERATE_SERIES(${date}::date::timestamp, ${endDate}::date::timestamp, INTERVAL '7 days') AS occurrence(day)
      ON CONFLICT (id) DO NOTHING
    `);
  }
  await sql.transaction(statements);
}

async function changePassword(sql, user, body, res) {
  const currentPassword = String(body.currentPassword || "");
  const newPassword = String(body.newPassword || "");
  if (newPassword.length < 8 || newPassword.length > 128) {
    throw new HttpError(400, "Kata sandi baru harus berisi 8 sampai 128 karakter.");
  }
  const rows = await sql`SELECT password_hash FROM users WHERE id = ${user.id} AND role <> 'admin'`;
  if (!rows.length || !(await verifySecret(currentPassword, rows[0].password_hash))) {
    throw new HttpError(400, "Kata sandi saat ini tidak sesuai.");
  }
  const passwordHash = await hashSecret(newPassword);
  const results = await sql.transaction([
    sql`
      UPDATE users SET password_hash = ${passwordHash}, must_change_password = FALSE
      WHERE id = ${user.id} AND role <> 'admin'
      RETURNING id
    `,
    sql`DELETE FROM sessions WHERE user_id = ${user.id}`
  ]);
  if (!results[0].length) throw new HttpError(404, "Akun pengguna tidak ditemukan.");
  await createSession(res, user.id);
  return { ...user, mustChangePassword: false };
}

async function recordAttendance(sql, user, body) {
  const scheduleId = String(body.scheduleId || "");
  const status = String(body.status || "");
  const isBackup = body.isBackup === true;
  if (!scheduleId || !["hadir", "tidak_hadir"].includes(status)) {
    throw new HttpError(400, "Jadwal atau status presensi tidak valid.");
  }
  const today = todayInJakarta();
  let rows;
  if (isBackup) {
    if (status !== "hadir") throw new HttpError(400, "Presensi backup hanya dapat dicatat sebagai hadir.");
    rows = await sql`
      INSERT INTO attendance (schedule_id, status, user_id, is_backup, updated_at)
      SELECT s.id, 'hadir', ${user.id}, TRUE, NOW()
      FROM schedules s
      JOIN users actor ON actor.id = ${user.id}
      WHERE s.id = ${scheduleId}
        AND s.user_id <> ${user.id}
        AND s.date = ${today}::date
        AND (
          (s.service LIKE 'Imam %' AND 'imam' = ANY(actor.roles))
          OR (s.service LIKE 'Muadzin %' AND 'muadzin' = ANY(actor.roles))
        )
        AND (
          NOT EXISTS (SELECT 1 FROM attendance a WHERE a.schedule_id = s.id)
          OR EXISTS (
            SELECT 1 FROM attendance a
            WHERE a.schedule_id = s.id
              AND a.status = 'tidak_hadir'
              AND a.user_id = s.user_id
          )
        )
      ON CONFLICT (schedule_id) DO UPDATE SET
        status = 'hadir',
        user_id = EXCLUDED.user_id,
        is_backup = TRUE,
        updated_at = NOW()
      WHERE attendance.status = 'tidak_hadir'
        AND attendance.user_id = (SELECT user_id FROM schedules WHERE id = ${scheduleId})
      RETURNING schedule_id, status, user_id, is_backup, updated_at
    `;
  } else {
    rows = await sql`
      INSERT INTO attendance (schedule_id, status, user_id, is_backup, updated_at)
      SELECT s.id, ${status}, ${user.id}, FALSE, NOW()
      FROM schedules s
      WHERE s.id = ${scheduleId}
        AND s.user_id = ${user.id}
        AND s.date = ${today}::date
        AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.schedule_id = s.id)
      ON CONFLICT (schedule_id) DO NOTHING
      RETURNING schedule_id, status, user_id, is_backup, updated_at
    `;
  }
  if (!rows.length) {
    throw new HttpError(409, "Presensi tidak dapat disimpan. Pastikan jadwal hari ini belum diisi atau sudah ditandai tidak hadir.");
  }
  return rows[0];
}

async function resetUserPassword(sql, body) {
  const userId = String(body.userId || "");
  if (!userId) throw new HttpError(400, "Pengguna tidak valid.");
  const passwordHash = await hashSecret(INITIAL_PASSWORD);
  const results = await sql.transaction([
    sql`
      UPDATE users
      SET password_hash = ${passwordHash}, must_change_password = TRUE
      WHERE id = ${userId} AND role <> 'admin'
      RETURNING id
    `,
    sql`DELETE FROM sessions WHERE user_id = ${userId}`
  ]);
  if (!results[0].length) throw new HttpError(404, "Pengguna tidak ditemukan.");
}

export async function resetAllUserPasswords(sql) {
  const passwordHash = await hashSecret(INITIAL_PASSWORD);
  const results = await sql.transaction([
    sql`
      UPDATE users
      SET password_hash = ${passwordHash}, must_change_password = TRUE
      WHERE role <> 'admin'
      RETURNING id, name, username, role, roles, must_change_password
    `,
    sql`DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role <> 'admin')`
  ]);
  if (!results[0].length) throw new HttpError(404, "Tidak ada akun pengguna non-admin untuk diekspor.");
  return results[0]
    .map((row) => publicUser(row, true))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function deleteUser(sql, body) {
  const userId = String(body.userId || "");
  if (!userId) throw new HttpError(400, "Pengguna tidak valid.");
  const rows = await sql`DELETE FROM users WHERE id = ${userId} AND role <> 'admin' RETURNING id`;
  if (!rows.length) throw new HttpError(404, "Pengguna tidak ditemukan.");
}

async function deleteSchedule(sql, body) {
  const scheduleId = String(body.scheduleId || "");
  if (!scheduleId) throw new HttpError(400, "Jadwal tidak valid.");
  const rows = await sql`
    SELECT id, recurring_rule_id
    FROM schedules
    WHERE id = ${scheduleId}
    LIMIT 1
  `;
  if (!rows.length) throw new HttpError(404, "Jadwal tidak ditemukan.");
  const ruleId = rows[0].recurring_rule_id;
  if (!ruleId) {
    await sql`DELETE FROM schedules WHERE id = ${scheduleId}`;
    return;
  }
  const today = todayInJakarta();
  await sql.transaction([
    sql`DELETE FROM recurring_schedules WHERE id = ${ruleId}`,
    sql`
      DELETE FROM schedules s
      WHERE s.recurring_rule_id = ${ruleId}
        AND s.date >= ${today}::date
        AND NOT (
          s.date = ${today}::date
          AND EXISTS (SELECT 1 FROM attendance a WHERE a.schedule_id = s.id)
        )
    `
  ]);
}

async function postAction(sql, user, body, res) {
  const action = String(body.action || "");
  requirePasswordChangeAllowed(user, action);
  if (action === "change-password") {
    if (user.role === "admin") throw new HttpError(403, "PIN admin hanya dapat diubah melalui prosedur developer.");
    const updatedUser = await changePassword(sql, user, body, res);
    return { ok: true, user: updatedUser };
  }
  if (action === "mark-attendance") {
    if (user.role === "admin") throw new HttpError(403, "Hanya akun pengguna yang dapat mengisi presensi.");
    const record = await recordAttendance(sql, user, body);
    return { ok: true, attendance: mapAttendance(record) };
  }

  requireAdmin(user);
  if (action === "create-user") return { ok: true, createdUser: await createUser(sql, body) };
  else if (action === "add-role") return { ok: true, updatedUser: await addUserRole(sql, body) };
  else if (action === "create-schedule") await createSchedule(sql, body);
  else if (action === "extend-recurring") await extendRecurringSchedules(sql);
  else if (action === "reset-password") await resetUserPassword(sql, body);
  else if (action === "reset-all-passwords") return { ok: true, users: await resetAllUserPasswords(sql) };
  else if (action === "delete-user") await deleteUser(sql, body);
  else if (action === "delete-schedule") await deleteSchedule(sql, body);
  else throw new HttpError(400, "Tindakan tidak dikenal.");
  return { ok: true };
}

export default api(async function handler(req, res) {
  const sql = getSql();
  const user = await requireUser(req);
  if (req.method === "GET") {
    requirePasswordChangeAllowed(user, "read-data");
    return json(res, 200, await getState(sql, user));
  }
  requireMethod(req, "POST");
  requireSameOrigin(req);
  const body = await readJson(req);
  const result = await postAction(sql, user, body, res);
  return json(res, 200, result);
});
