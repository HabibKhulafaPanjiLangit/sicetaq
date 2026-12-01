import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hashSecret, HttpError, INITIAL_PASSWORD, requirePasswordChangeAllowed, requireSameOrigin, verifySecret, verifySetupToken } from "../lib/server.js";
import { initializeSchema, SCHEMA_STATEMENTS } from "../lib/schema.js";
import { resetAllUserPasswords } from "../api/data.js";

test("secret hashes verify without storing plaintext", async () => {
  const secret = "012345";
  const encoded = await hashSecret(secret);
  assert.notEqual(encoded, secret);
  assert.match(encoded, /^scrypt\$32768\$/);
  assert.equal(await verifySecret(secret, encoded), true);
  assert.equal(await verifySecret("wrong", encoded), false);
  assert.equal(await verifySecret(secret, "invalid"), false);
});

test("setup token must be configured and compared exactly", () => {
  const original = process.env.SICETAQ_SETUP_TOKEN;
  try {
    delete process.env.SICETAQ_SETUP_TOKEN;
    assert.throws(() => verifySetupToken("guess"), (error) => error instanceof HttpError && error.status === 503);
    process.env.SICETAQ_SETUP_TOKEN = "a".repeat(32);
    assert.equal(verifySetupToken("a".repeat(32)), true);
    assert.equal(verifySetupToken("b".repeat(32)), false);
  } finally {
    if (original === undefined) delete process.env.SICETAQ_SETUP_TOKEN;
    else process.env.SICETAQ_SETUP_TOKEN = original;
  }
});

test("mutating requests reject cross-origin origins", () => {
  assert.throws(
    () => requireSameOrigin({ headers: { origin: "https://attacker.example", host: "sicetaq.example" } }),
    (error) => error instanceof HttpError && error.status === 403
  );
  assert.doesNotThrow(() => requireSameOrigin({
    headers: { origin: "https://sicetaq.example", host: "sicetaq.example" }
  }));
});

test("users required to change their initial password cannot use Quran progress", () => {
  assert.throws(
    () => requirePasswordChangeAllowed({ role: "imam", mustChangePassword: true }, "quran-progress"),
    (error) => error instanceof HttpError && error.status === 403
  );
  assert.doesNotThrow(() => requirePasswordChangeAllowed({ role: "admin", mustChangePassword: false }, "quran-progress"));
});

test("bulk credential reset hashes the shared initial password and invalidates user sessions", async () => {
  const updatedRows = [
    { id: "user-2", name: "Zahra", username: "zahra", role: "imam", roles: ["imam"], must_change_password: true },
    { id: "user-1", name: "Ahmad", username: "ahmad", role: "muadzin", roles: ["muadzin"], must_change_password: true }
  ];
  const queries = [];
  const sql = (strings, ...values) => {
    const query = { text: strings.join("?"), values };
    queries.push(query);
    return Promise.resolve(query.text.includes("UPDATE users") ? updatedRows : []);
  };
  sql.transaction = async (statements) => Promise.all(statements);

  const users = await resetAllUserPasswords(sql);

  assert.deepEqual(users.map((user) => user.username), ["ahmad", "zahra"]);
  assert.ok(users.every((user) => user.mustChangePassword));
  assert.equal(queries.length, 2);
  assert.match(queries[0].text, /WHERE role <> 'admin'/);
  assert.match(queries[0].text, /must_change_password = TRUE/);
  assert.notEqual(queries[0].values[0], INITIAL_PASSWORD);
  assert.equal(await verifySecret(INITIAL_PASSWORD, queries[0].values[0]), true);
  assert.match(queries[1].text, /DELETE FROM sessions/);
  assert.match(queries[1].text, /role <> 'admin'/);
});

test("bulk credential reset rejects an empty non-admin account list", async () => {
  const sql = () => Promise.resolve([]);
  sql.transaction = async (statements) => Promise.all(statements);
  await assert.rejects(
    resetAllUserPasswords(sql),
    (error) => error instanceof HttpError && error.status === 404
  );
});

test("automatic database schema matches the manual SQL reference", () => {
  const manualStatements = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8")
    .split(";")
    .map((statement) => statement.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  const automaticStatements = SCHEMA_STATEMENTS.map((statement) => statement.trim().replace(/\s+/g, " "));
  assert.deepEqual(automaticStatements, manualStatements);
});

test("automatic schema bootstrap creates missing tables and skips a complete schema", async () => {
  const tableNames = [
    "users",
    "admin_config",
    "recurring_schedules",
    "recurring_prayer_rules",
    "schedules",
    "attendance",
    "quran_murojaah",
    "sessions",
    "login_attempts",
    "recurring_prayer_profile"
  ];
  const makeSql = (existing) => {
    const executed = [];
    const sql = async () => [existing];
    sql.query = (statement) => ({ statement });
    sql.transaction = async (queries) => {
      executed.push(...queries.map((query) => query.statement));
    };
    return { sql, executed };
  };

  const blankDatabase = makeSql(Object.fromEntries(tableNames.map((name) => [name, null])));
  await initializeSchema(blankDatabase.sql);
  assert.deepEqual(blankDatabase.executed, SCHEMA_STATEMENTS);

  const legacyDatabase = makeSql(Object.fromEntries(tableNames.map((name) => [
    name,
    name === "recurring_prayer_profile" ? null : name
  ])));
  await initializeSchema(legacyDatabase.sql);
  assert.deepEqual(legacyDatabase.executed, SCHEMA_STATEMENTS);

  const readyDatabase = makeSql(Object.fromEntries(tableNames.map((name) => [name, name])));
  await initializeSchema(readyDatabase.sql);
  assert.deepEqual(readyDatabase.executed, []);
});
