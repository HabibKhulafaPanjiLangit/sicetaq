import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const highlightSource = await readFile(new URL("../assets/quran/tajweed-highlights.js", import.meta.url), "utf8");
const alBaqarah = JSON.parse(await readFile(new URL("../assets/quran/surahs/002.json", import.meta.url), "utf8"));
const highlightWindow = {};
runInNewContext(highlightSource, { window: highlightWindow });
const getQuranHighlightSegments = highlightWindow.sicetaqGetQuranHighlightSegments;
const toPlainRanges = (ranges) => Array.from(ranges || [], (range) => Array.from(range));

test("Quran tajweed ranges skip waqf signs without changing the source text", () => {
  const text = "بَۛتۖ";
  const segments = getQuranHighlightSegments(text, [
    { start: 0, end: text.length, rule: "maddNatural" }
  ]);

  assert.equal(text, "بَۛتۖ");
  assert.deepEqual(toPlainRanges(segments.byRule.maddNatural), [[0, 2], [3, 4]]);
  assert.deepEqual(toPlainRanges(segments.waqf), [[2, 3], [4, 5]]);
});

test("Quran tajweed ranges preserve UTF-16 offsets and ignore invalid overlaps", () => {
  const text = "😀بۛت";
  const segments = getQuranHighlightSegments(text, [
    { start: 2, end: 5, rule: "qalqalah" },
    { start: 4, end: 5, rule: "maddNatural" },
    { start: -1, end: 1, rule: "invalid" }
  ]);

  assert.deepEqual(toPlainRanges(segments.byRule.qalqalah), [[2, 3], [4, 5]]);
  assert.equal(segments.byRule.maddNatural, undefined);
  assert.deepEqual(toPlainRanges(segments.waqf), [[3, 4]]);
});

test("bundled Al-Baqarah waqf marks stay intact and are separately highlighted", () => {
  const ayah = alBaqarah.ayahs[1];
  const segments = getQuranHighlightSegments(ayah.textArabic, ayah.tajweed);
  const waqfMarks = toPlainRanges(segments.waqf).map(([start, end]) => ayah.textArabic.slice(start, end));

  assert.deepEqual(waqfMarks, ["ۛ", "ۛ"]);
});
