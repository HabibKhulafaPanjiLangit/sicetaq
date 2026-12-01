import { mkdir, writeFile } from "node:fs/promises";

const QURAN_REVISION = "edd7afc0551d4bbbb14416a661534f595c97bb67";
const QURAN_SOURCE = `https://raw.githubusercontent.com/TheAbubakrAbu/Quran-Tajweed-Engine/${QURAN_REVISION}/data`;
const QURANENC_API = "https://quranenc.com/api/v1";
const OUTPUT_DIR = new URL("../assets/quran/", import.meta.url);
const SURAH_DIR = new URL("../assets/quran/surahs/", import.meta.url);
const EDITIONS = {
  meaning: {
    key: "indonesian_affairs",
    version: "1.0.1"
  },
  tafsir: {
    key: "indonesian_mokhtasar",
    version: null
  }
};

async function fetchJson(url) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(url, { headers: { "User-Agent": "SICETAQ Quran Reader" } });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
    }
  }
  throw lastError;
}

async function mapConcurrent(items, limit, callback) {
  const results = new Array(items.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await callback(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

const [sourceSurahs, sourceAnnotations, sourceRules] = await Promise.all([
  fetchJson(`${QURAN_SOURCE}/quran.json`),
  fetchJson(`${QURAN_SOURCE}/tajweed-annotations.json`),
  fetchJson(`${QURAN_SOURCE}/tajweed-rules.json`)
]);
const translationCatalog = await fetchJson(`${QURANENC_API}/translations/list/id?localization=id`);
const meaningEdition = translationCatalog.translations.find((item) => item.key === EDITIONS.meaning.key);
if (!meaningEdition || meaningEdition.version !== EDITIONS.meaning.version) {
  throw new Error("The Kemenag translation version changed. Review its terms and update the pinned version before preparing assets.");
}
if (sourceSurahs.length !== 114 || sourceAnnotations.length !== 6236) {
  throw new Error("Upstream Quran text or tajweed annotation counts do not match the expected 114 surahs and 6,236 verses.");
}

const annotationsByAyah = new Map(
  sourceAnnotations.map((item) => [`${item.surah}:${item.ayah}`, item.annotations])
);
const categories = sourceRules.categories.map((item) => ({
  id: item.id,
  colorHex: item.colorHex,
  title: item.englishTitle,
  arabicTitle: item.arabicTitle,
  description: item.shortDescription
}));

await mkdir(SURAH_DIR, { recursive: true });

const surahIndex = await mapConcurrent(sourceSurahs, 4, async (surah) => {
  const [meaningData, tafsirData] = await Promise.all(
    Object.values(EDITIONS).map((edition) => fetchJson(
      `${QURANENC_API}/translation/sura/${edition.key}/${surah.id}`
    ))
  );
  const meaningVerses = meaningData.result;
  const tafsirVerses = tafsirData.result;
  if (
    !Array.isArray(meaningVerses) ||
    !Array.isArray(tafsirVerses) ||
    meaningVerses.length !== surah.numberOfAyahs ||
    tafsirVerses.length !== surah.numberOfAyahs
  ) {
    throw new Error(`QuranEnc verse count mismatch for surah ${surah.id}.`);
  }

  const ayahs = surah.ayahs.map((ayah, index) => {
    const meaning = meaningVerses[index];
    const tafsir = tafsirVerses[index];
    if (
      Number(meaning.sura) !== surah.id ||
      Number(meaning.aya) !== ayah.id ||
      Number(tafsir.sura) !== surah.id ||
      Number(tafsir.aya) !== ayah.id
    ) {
      throw new Error(`QuranEnc verse ordering mismatch at ${surah.id}:${ayah.id}.`);
    }
    const annotations = annotationsByAyah.get(`${surah.id}:${ayah.id}`) || [];
    let previousEnd = 0;
    for (const annotation of annotations) {
      if (
        !Number.isInteger(annotation.start) ||
        !Number.isInteger(annotation.end) ||
        annotation.start < previousEnd ||
        annotation.end <= annotation.start ||
        annotation.end > ayah.textArabic.length
      ) {
        throw new Error(`Invalid tajweed span at ${surah.id}:${ayah.id}.`);
      }
      previousEnd = annotation.end;
    }
    if (typeof meaning.translation !== "string" || typeof tafsir.translation !== "string") {
      throw new Error(`Missing Indonesian text at ${surah.id}:${ayah.id}.`);
    }
    return {
      number: ayah.id,
      textArabic: ayah.textArabic,
      tajweed: annotations,
      meaning: meaning.translation,
      meaningFootnotes: meaning.footnotes,
      tafsir: tafsir.translation,
      tafsirFootnotes: tafsir.footnotes
    };
  });

  const surahAsset = {
    surah: surah.id,
    ayahs
  };
  const filename = `${String(surah.id).padStart(3, "0")}.json`;
  await writeFile(new URL(filename, SURAH_DIR), JSON.stringify(surahAsset), "utf8");
  return {
    number: surah.id,
    name: surah.nameTransliteration,
    arabicName: surah.nameArabic,
    englishName: surah.nameEnglish,
    ayahCount: surah.numberOfAyahs
  };
});

const index = {
  totalSurahs: surahIndex.length,
  totalAyahs: sourceAnnotations.length,
  quranRevision: QURAN_REVISION,
  sources: {
    quran: {
      project: "Quran Tajweed Engine",
      projectUrl: "https://github.com/TheAbubakrAbu/Quran-Tajweed-Engine",
      quranTextPublisher: "King Fahd Glorious Quran Printing Complex (KFGQPC)",
      quranTextUrl: "https://github.com/thetruetruth/quran-data-kfgqpc",
      license: "MIT; preserve attribution and keep the Arabic Quran text unchanged."
    },
    meaning: {
      provider: "QuranEnc.com",
      providerUrl: "https://quranenc.com/id/browse/indonesian_affairs",
      publisher: "Kementerian Agama Republik Indonesia",
      edition: EDITIONS.meaning.key,
      version: EDITIONS.meaning.version
    },
    tafsir: {
      provider: "QuranEnc.com",
      providerUrl: "https://quranenc.com/id/browse/indonesian_mokhtasar",
      publisher: "Markaz Tafsir untuk Studi Al-Qur'an",
      edition: EDITIONS.tafsir.key,
      version: EDITIONS.tafsir.version
    }
  },
  tajweedRules: categories,
  surahs: surahIndex
};
await writeFile(new URL("index.json", OUTPUT_DIR), JSON.stringify(index), "utf8");
console.log(`Prepared ${surahIndex.length} surahs and ${sourceAnnotations.length} verses in assets/quran/.`);
