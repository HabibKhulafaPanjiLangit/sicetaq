(function (global) {
  "use strict";

  const WAQF_HIGHLIGHT_NAME = "sicetaq-quran-waqf";
  let hasActiveWaqfHighlight = false;

  function getQuranWaqfSegments(text) {
    if (typeof text !== "string") {
      throw new TypeError("Data teks Al-Qur'an tidak valid.");
    }

    const segments = [];
    for (let offset = 0; offset < text.length;) {
      const codePoint = text.codePointAt(offset);
      const codePointLength = codePoint > 0xffff ? 2 : 1;
      if (codePoint >= 0x06d6 && codePoint <= 0x06dc) {
        segments.push([offset, offset + codePointLength]);
      }
      offset += codePointLength;
    }
    return segments;
  }

  function clearActiveWaqfHighlight(registry) {
    if (registry && hasActiveWaqfHighlight) {
      registry.delete(WAQF_HIGHLIGHT_NAME);
    }
    hasActiveWaqfHighlight = false;
  }

  function applyQuranWaqfHighlights(container, ayahs) {
    const registry = global.CSS && global.CSS.highlights;
    clearActiveWaqfHighlight(registry);
    if (!registry || typeof global.Highlight !== "function") return false;
    if (!container || !Array.isArray(ayahs)) {
      throw new TypeError("Elemen pembaca atau data teks Al-Qur'an tidak valid.");
    }

    const styleElementId = "sicetaq-quran-highlight-styles";
    let styleElement = global.document.getElementById(styleElementId);
    if (!styleElement) {
      styleElement = global.document.createElement("style");
      styleElement.id = styleElementId;
      global.document.head.appendChild(styleElement);
    }
    styleElement.textContent = "::highlight(" + WAQF_HIGHLIGHT_NAME + ") { color: #8b5e18; text-shadow: 0 0 .45px #8b5e18; }";

    const waqfRanges = [];
    const ayahElements = container.querySelectorAll(".quran-ayah");
    if (ayahElements.length !== ayahs.length) {
      throw new Error("Jumlah ayat yang ditampilkan tidak sesuai dengan data teks.");
    }

    ayahElements.forEach(function (ayahElement, index) {
      const textElement = ayahElement.querySelector(".quran-arabic-plain");
      const textNode = textElement && textElement.firstChild;
      const ayah = ayahs[index];
      if (!textNode || textNode.nodeType !== 3 || textNode.data !== ayah.textArabic) {
        throw new Error("Teks ayat yang ditampilkan tidak cocok dengan sumber data.");
      }

      getQuranWaqfSegments(ayah.textArabic).forEach(function (segment) {
        const range = global.document.createRange();
        range.setStart(textNode, segment[0]);
        range.setEnd(textNode, segment[1]);
        waqfRanges.push(range);
      });
    });

    if (waqfRanges.length) {
      registry.set(WAQF_HIGHLIGHT_NAME, new global.Highlight(...waqfRanges));
      hasActiveWaqfHighlight = true;
    }
    return true;
  }

  global.sicetaqGetQuranWaqfSegments = getQuranWaqfSegments;
  global.sicetaqApplyQuranWaqfHighlights = applyQuranWaqfHighlights;
})(window);
