import test from "node:test";
import assert from "node:assert/strict";
import { calculatePrayerTime, prayerTimesForDate } from "../lib/prayer-times.js";

const semarang = {
  latitude: -6.9667,
  longitude: 110.4167,
  timeZone: "Asia/Jakarta"
};

test("calculates all five prayer times for Semarang in its local time zone", () => {
  const times = prayerTimesForDate({ ...semarang, date: "2026-01-15" });
  assert.deepEqual(Object.keys(times), ["fajr", "dhuhr", "asr", "maghrib", "isha"]);
  for (const time of Object.values(times)) assert.match(time, /^([01]\d|2[0-3]):[0-5]\d$/);
  assert.equal(times.fajr, "04:20");
  assert.equal(times.isha, "19:20");
});

test("calculates a selected prayer time and rejects invalid input", () => {
  assert.equal(calculatePrayerTime("maghrib", semarang, "2026-01-15"), "18:05");
  assert.throws(
    () => calculatePrayerTime("sunrise", semarang, "2026-01-15"),
    /Waktu salat tidak dikenali/
  );
  assert.throws(
    () => prayerTimesForDate({ ...semarang, date: "2026-02-30" }),
    /Tanggal, koordinat, atau zona waktu tidak valid/
  );
});

test("recalculates weekly occurrences for their own calendar dates", () => {
  const firstWeek = calculatePrayerTime("fajr", semarang, "2026-01-15");
  const nextWeek = calculatePrayerTime("fajr", semarang, "2026-01-22");
  assert.equal(firstWeek, "04:20");
  assert.equal(nextWeek, "04:24");
  assert.notEqual(firstWeek, nextWeek);
});
