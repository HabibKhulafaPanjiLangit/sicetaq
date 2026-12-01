import { CalculationMethod, Coordinates, Madhab, PrayerTimes, Rounding } from "adhan";

const PRAYER_KEYS = ["fajr", "dhuhr", "asr", "maghrib", "isha"];
const PRAYER_ADJUSTMENTS = {
  fajr: 2,
  sunrise: -2,
  dhuhr: 2,
  asr: 2,
  maghrib: 2,
  isha: 2
};

function validDateParts(date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.toISOString().slice(0, 10) !== date) return null;
  return { year, month, day };
}

function formatTime(date, timeZone) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).format(date);
}

export function prayerTimesForDate({ latitude, longitude, date, timeZone }) {
  const parts = validDateParts(date);
  if (
    !parts ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180 ||
    typeof timeZone !== "string" ||
    !timeZone.trim()
  ) {
    throw new TypeError("Tanggal, koordinat, atau zona waktu tidak valid.");
  }

  const calculationDate = new Date(parts.year, parts.month - 1, parts.day, 12);
  const parameters = CalculationMethod.Other();
  parameters.madhab = Madhab.Shafi;
  parameters.fajrAngle = 18;
  parameters.ishaAngle = 18;
  parameters.rounding = Rounding.Up;
  parameters.adjustments = PRAYER_ADJUSTMENTS;
  const times = new PrayerTimes(
    new Coordinates(latitude, longitude),
    calculationDate,
    parameters
  );

  return Object.fromEntries(PRAYER_KEYS.map((key) => [key, formatTime(times[key], timeZone)]));
}

export function calculatePrayerTime(prayerKey, location, date) {
  if (!PRAYER_KEYS.includes(prayerKey)) {
    throw new TypeError("Waktu salat tidak dikenali.");
  }
  return prayerTimesForDate({ ...location, date })[prayerKey];
}
