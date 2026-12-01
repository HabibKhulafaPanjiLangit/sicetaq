import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const highlightSource = await readFile(new URL("../assets/quran/tajweed-highlights.js", import.meta.url), "utf8");
const alBaqarah = JSON.parse(await readFile(new URL("../assets/quran/surahs/002.json", import.meta.url), "utf8"));
const indexHtml = await readFile(new URL("../index.html", import.meta.url), "utf8");
const registry = new Map();
const ranges = [];
const styleElement = { textContent: "" };
const highlightWindow = {
  CSS: { highlights: registry },
  Highlight: class {
    constructor(...items) {
      this.ranges = items;
    }
  },
  document: {
    getElementById: () => styleElement,
    createRange: () => {
      const range = {
        setStart(node, offset) { this.start = offset; this.node = node; },
        setEnd(node, offset) { this.end = offset; }
      };
      ranges.push(range);
      return range;
    },
    head: { appendChild() {} }
  }
};
runInNewContext(highlightSource, { window: highlightWindow });
const getQuranWaqfSegments = highlightWindow.sicetaqGetQuranWaqfSegments;
const applyQuranWaqfHighlights = highlightWindow.sicetaqApplyQuranWaqfHighlights;
const toPlainRanges = (items) => Array.from(items || [], (item) => Array.from(item));

test("Quran waqf marks are found without changing the source text", () => {
  const text = "بَۛتۖ";

  assert.deepEqual(toPlainRanges(getQuranWaqfSegments(text)), [[2, 3], [4, 5]]);
  assert.equal(text, "بَۛتۖ");
});

test("Quran waqf offsets preserve UTF-16 positions around supplementary characters", () => {
  assert.deepEqual(toPlainRanges(getQuranWaqfSegments("😀بۛت")), [[3, 4]]);
});

test("reader applies highlights only to original waqf marks", () => {
  const text = "بَۛتۖ";
  const textNode = { nodeType: 3, data: text };
  const container = {
    querySelectorAll: () => [{
      querySelector: () => ({ firstChild: textNode })
    }]
  };

  assert.equal(applyQuranWaqfHighlights(container, [
    { textArabic: text, tajweed: [{ start: 0, end: 2, rule: "maddNatural" }] }
  ]), true);

  assert.deepEqual(Array.from(registry.keys()), ["sicetaq-quran-waqf"]);
  assert.deepEqual(ranges.map((range) => [range.start, range.end]), [[2, 3], [4, 5]]);
  assert.equal(textNode.data, text);
  assert.match(styleElement.textContent, /sicetaq-quran-waqf/);
});

test("reader does not render unreviewed tajweed annotations", () => {
  assert.doesNotMatch(indexHtml, /renderTajweedArabic|quranCatalog\.tajweedRules|quran-ayah-tajweed|tajweed-legend/);
  assert.match(indexHtml, /Warna dan label hukum tajwid sementara disembunyikan/);
});

test("bundled Al-Baqarah waqf marks remain in the source text", () => {
  const ayah = alBaqarah.ayahs[1];
  const waqfMarks = toPlainRanges(getQuranWaqfSegments(ayah.textArabic))
    .map(([start, end]) => ayah.textArabic.slice(start, end));

  assert.deepEqual(waqfMarks, ["ۛ", "ۛ"]);
});
