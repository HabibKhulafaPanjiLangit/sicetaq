import test from "node:test";
import assert from "node:assert/strict";
import { HttpError } from "../lib/server.js";
import { parseMurojaahInput } from "../lib/quran-murojaah.js";

test("murojaah progress accepts a valid verse range and trims its note", () => {
  assert.deepEqual(parseMurojaahInput({
    surahNumber: "2",
    startAyah: "255",
    endAyah: "257",
    status: "lancar",
    sessionDate: "2026-12-01",
    notes: "  Ayat Kursi  "
  }, "2026-12-01"), {
    surahNumber: 2,
    startAyah: 255,
    endAyah: 257,
    status: "lancar",
    sessionDate: "2026-12-01",
    notes: "Ayat Kursi"
  });
});

test("murojaah progress rejects ranges outside the selected surah", () => {
  assert.throws(
    () => parseMurojaahInput({
      surahNumber: 1,
      startAyah: 1,
      endAyah: 8,
      status: "lancar"
    }, "2026-12-01"),
    (error) => error instanceof HttpError && error.status === 400
  );
  assert.throws(
    () => parseMurojaahInput({
      surahNumber: 2,
      startAyah: 10,
      endAyah: 9,
      status: "lancar"
    }, "2026-12-01"),
    (error) => error instanceof HttpError && error.status === 400
  );
});

test("murojaah progress rejects unknown statuses, future dates, and long notes", () => {
  const valid = {
    surahNumber: 1,
    startAyah: 1,
    endAyah: 7,
    status: "lancar",
    sessionDate: "2026-12-01"
  };
  assert.throws(
    () => parseMurojaahInput({ ...valid, status: "unknown" }, "2026-12-01"),
    (error) => error instanceof HttpError && error.status === 400
  );
  assert.throws(
    () => parseMurojaahInput({ ...valid, sessionDate: "2026-12-02" }, "2026-12-01"),
    (error) => error instanceof HttpError && error.status === 400
  );
  assert.throws(
    () => parseMurojaahInput({ ...valid, notes: "x".repeat(501) }, "2026-12-01"),
    (error) => error instanceof HttpError && error.status === 400
  );
});
