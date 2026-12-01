(function (global) {
  function getQuranPageDestination(surahs, surahNumber, pageNumber, direction, pageSize) {
    if (
      !Array.isArray(surahs) ||
      !Number.isInteger(surahNumber) ||
      !Number.isInteger(pageNumber) ||
      !Number.isInteger(pageSize) ||
      pageSize < 1 ||
      (direction !== "previous" && direction !== "next")
    ) {
      throw new TypeError("Navigasi halaman Al-Qur'an tidak valid.");
    }

    const surah = surahs[surahNumber - 1];
    if (
      !surah ||
      !Number.isInteger(surah.ayahCount) ||
      surah.ayahCount < 1
    ) {
      throw new RangeError("Surah Al-Qur'an tidak tersedia.");
    }

    const pageCount = Math.max(1, Math.ceil(surah.ayahCount / pageSize));
    if (pageNumber < 1 || pageNumber > pageCount) {
      throw new RangeError("Halaman Al-Qur'an tidak tersedia.");
    }

    if (direction === "next") {
      if (pageNumber < pageCount) return { surahNumber, pageNumber: pageNumber + 1 };
      if (surahNumber < surahs.length) return { surahNumber: surahNumber + 1, pageNumber: 1 };
    } else {
      if (pageNumber > 1) return { surahNumber, pageNumber: pageNumber - 1 };
      if (surahNumber > 1) {
        const previousSurah = surahs[surahNumber - 2];
        if (!previousSurah || !Number.isInteger(previousSurah.ayahCount) || previousSurah.ayahCount < 1) {
          throw new RangeError("Surah Al-Qur'an sebelumnya tidak tersedia.");
        }
        const previousPageCount = Math.max(1, Math.ceil(previousSurah.ayahCount / pageSize));
        return { surahNumber: surahNumber - 1, pageNumber: previousPageCount };
      }
    }

    return { surahNumber, pageNumber };
  }

  global.sicetaqGetQuranPageDestination = getQuranPageDestination;
})(window);
