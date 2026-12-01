export const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
    username TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL CHECK (role IN ('admin', 'imam', 'muadzin')),
    roles TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    password_hash TEXT,
    must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (
      (role = 'admin' AND password_hash IS NULL)
      OR (role <> 'admin' AND password_hash IS NOT NULL)
    )
  )`,
  `CREATE TABLE IF NOT EXISTS admin_config (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    admin_user_id TEXT NOT NULL REFERENCES users(id),
    pin_hash TEXT NOT NULL,
    config_version TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS recurring_schedules (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    service TEXT NOT NULL CHECK (char_length(service) BETWEEN 1 AND 60),
    time TIME NOT NULL,
    start_date DATE NOT NULL,
    weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS recurring_prayer_rules (
    recurring_rule_id TEXT PRIMARY KEY REFERENCES recurring_schedules(id) ON DELETE CASCADE,
    prayer_key TEXT NOT NULL CHECK (prayer_key IN ('fajr', 'dhuhr', 'asr', 'maghrib', 'isha')),
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    time_zone TEXT NOT NULL,
    calculation_profile TEXT NOT NULL DEFAULT 'kemenag-v1',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE recurring_prayer_rules
    ADD COLUMN IF NOT EXISTS calculation_profile TEXT NOT NULL DEFAULT 'kemenag-v1'`,
  `CREATE TABLE IF NOT EXISTS schedules (
    id TEXT PRIMARY KEY,
    recurring_rule_id TEXT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    service TEXT NOT NULL CHECK (char_length(service) BETWEEN 1 AND 60),
    date DATE NOT NULL,
    time TIME NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS schedules_date_idx ON schedules(date)`,
  `CREATE INDEX IF NOT EXISTS schedules_user_date_idx ON schedules(user_id, date)`,
  `CREATE INDEX IF NOT EXISTS schedules_recurring_idx ON schedules(recurring_rule_id)`,
  `CREATE TABLE IF NOT EXISTS attendance (
    schedule_id TEXT PRIMARY KEY REFERENCES schedules(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('hadir', 'tidak_hadir')),
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_backup BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS attendance_user_idx ON attendance(user_id)`,
  `CREATE TABLE IF NOT EXISTS quran_murojaah (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    surah_number SMALLINT NOT NULL CHECK (surah_number BETWEEN 1 AND 114),
    start_ayah SMALLINT NOT NULL CHECK (start_ayah >= 1),
    end_ayah SMALLINT NOT NULL CHECK (end_ayah >= start_ayah),
    status TEXT NOT NULL CHECK (status IN ('sedang_diproses', 'lancar', 'ulang_lagi')),
    notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500),
    session_date DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, surah_number, start_ayah, end_ayah)
  )`,
  `CREATE INDEX IF NOT EXISTS quran_murojaah_user_date_idx ON quran_murojaah(user_id, session_date DESC)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions(expires_at)`,
  `CREATE TABLE IF NOT EXISTS login_attempts (
    bucket_key TEXT PRIMARY KEY,
    failures INTEGER NOT NULL DEFAULT 0,
    window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    locked_until TIMESTAMPTZ
  )`
];

export async function initializeSchema(sql) {
  const existing = await sql`
    SELECT
      to_regclass('public.users') AS users,
      to_regclass('public.admin_config') AS admin_config,
      to_regclass('public.recurring_schedules') AS recurring_schedules,
      to_regclass('public.recurring_prayer_rules') AS recurring_prayer_rules,
      to_regclass('public.schedules') AS schedules,
      to_regclass('public.attendance') AS attendance,
      to_regclass('public.quran_murojaah') AS quran_murojaah,
      to_regclass('public.sessions') AS sessions,
      to_regclass('public.login_attempts') AS login_attempts,
      EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'recurring_prayer_rules'
          AND column_name = 'calculation_profile'
      ) AS recurring_prayer_profile
  `;
  if (existing.length && Object.values(existing[0]).every(Boolean)) return;
  await sql.transaction(SCHEMA_STATEMENTS.map((statement) => sql.query(statement)));
}
