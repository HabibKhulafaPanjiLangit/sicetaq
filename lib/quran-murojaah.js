import { HttpError } from "./server.js";

export const QURAN_AYAH_COUNTS = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98,
  135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85,
  54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11,
  11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25,
  22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3,
  5, 4, 5, 6
];

const VALID_STATUSES = ["sedang_diproses", "lancar", "ulang_lagi"];

function isValidDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function parseMurojaahInput(body, today) {
  const surahNumber = Number(body.surahNumber);
  const startAyah = Number(body.startAyah);
  const endAyah = Number(body.endAyah);
  const status = String(body.status || "");
  const notes = body.notes === undefined ? "" : body.notes;
  const sessionDate = body.sessionDate === undefined ? today : body.sessionDate;

  if (
    !Number.isInteger(surahNumber) ||
    surahNumber < 1 ||
    surahNumber > QURAN_AYAH_COUNTS.length ||
    !Number.isInteger(startAyah) ||
    startAyah < 1 ||
    !Number.isInteger(endAyah) ||
    endAyah < startAyah ||
    endAyah > QURAN_AYAH_COUNTS[surahNumber - 1]
  ) {
    throw new HttpError(400, "Surah atau rentang ayat murojaah tidak valid.");
  }
  if (!VALID_STATUSES.includes(status)) {
    throw new HttpError(400, "Status murojaah tidak valid.");
  }
  if (typeof notes !== "string" || notes.length > 500) {
    throw new HttpError(400, "Catatan murojaah maksimal 500 karakter.");
  }
  if (!isValidDate(sessionDate) || sessionDate > today) {
    throw new HttpError(400, "Tanggal murojaah tidak valid atau berada di masa depan.");
  }
  return { surahNumber, startAyah, endAyah, status, notes: notes.trim(), sessionDate };
}
