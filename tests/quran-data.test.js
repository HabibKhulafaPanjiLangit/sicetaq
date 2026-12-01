import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { QURAN_AYAH_COUNTS } from "../lib/quran-murojaah.js";

test("bundled Quran reader data contains every surah and ayah with licensed source metadata", async () => {
  const index = JSON.parse(await readFile(new URL("../assets/quran/index.json", import.meta.url), "utf8"));
  const quranFont = await readFile(new URL("../assets/quran/fonts/NotoNaskhArabic.ttf", import.meta.url));
  const fontLicense = await readFile(new URL("../assets/quran/fonts/OFL.txt", import.meta.url), "utf8");
  assert.equal(index.totalSurahs, 114);
  assert.equal(index.totalAyahs, 6236);
  assert.equal(index.surahs.length, 114);
  assert.deepEqual(index.surahs.map((surah) => surah.ayahCount), QURAN_AYAH_COUNTS);
  assert.equal(quranFont.readUInt32BE(0), 0x00010000);
  assert.match(fontLicense, /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.equal(index.sources.meaning.edition, "indonesian_affairs");
  assert.equal(index.sources.meaning.version, "1.0.1");
  assert.equal(index.sources.tafsir.edition, "indonesian_mokhtasar");
  assert.ok(index.sources.tafsir.providerUrl);

  let totalAyahs = 0;
  for (const metadata of index.surahs) {
    const filename = String(metadata.number).padStart(3, "0") + ".json";
    const surah = JSON.parse(await readFile(new URL("../assets/quran/surahs/" + filename, import.meta.url), "utf8"));
    assert.equal(surah.surah, metadata.number);
    assert.equal(surah.ayahs.length, metadata.ayahCount);
    for (const ayah of surah.ayahs) {
      assert.equal(typeof ayah.textArabic, "string");
      assert.ok(ayah.textArabic.length > 0);
      assert.equal(typeof ayah.meaning, "string");
      assert.equal(typeof ayah.tafsir, "string");
      let end = 0;
      for (const span of ayah.tajweed) {
        assert.ok(span.start >= end);
        assert.ok(span.end > span.start);
        assert.ok(span.end <= ayah.textArabic.length);
        end = span.end;
      }
    }
    totalAyahs += surah.ayahs.length;
  }
  assert.equal(totalAyahs, 6236);
});
