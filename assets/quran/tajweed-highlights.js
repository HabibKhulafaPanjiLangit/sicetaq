(function (global) {
  "use strict";

  const HIGHLIGHT_PREFIX = "sicetaq-quran-tajweed-";
  const WAQF_HIGHLIGHT_NAME = "sicetaq-quran-waqf";
  let activeHighlightNames = [];

  function appendNonWaqfSegments(text, start, end, segments) {
    let segmentStart = start;
    for (let offset = start; offset < end;) {
      const codePoint = text.codePointAt(offset);
      const codePointLength = codePoint > 0xffff ? 2 : 1;
      if (codePoint >= 0x06d6 && codePoint <= 0x06dc) {
        if (segmentStart < offset) segments.push([segmentStart, offset]);
        segmentStart = offset + codePointLength;
      }
      offset += codePointLength;
    }
    if (segmentStart < end) segments.push([segmentStart, end]);
  }

  function getQuranHighlightSegments(text, annotations) {
    if (typeof text !== "string" || !Array.isArray(annotations)) {
      throw new TypeError("Data teks atau tajwid Al-Qur'an tidak valid.");
    }

    const byRule = Object.create(null);
    const waqf = [];
    for (let offset = 0; offset < text.length;) {
      const codePoint = text.codePointAt(offset);
      const codePointLength = codePoint > 0xffff ? 2 : 1;
      if (codePoint >= 0x06d6 && codePoint <= 0x06dc) {
        waqf.push([offset, offset + codePointLength]);
      }
      offset += codePointLength;
    }

    let cursor = 0;
    annotations.forEach(function (annotation) {
      if (
        !annotation ||
        typeof annotation.rule !== "string" ||
        !annotation.rule ||
        !Number.isInteger(annotation.start) ||
        !Number.isInteger(annotation.end) ||
        annotation.start < cursor ||
        annotation.end <= annotation.start ||
        annotation.end > text.length
      ) return;

      if (!byRule[annotation.rule]) byRule[annotation.rule] = [];
      appendNonWaqfSegments(text, annotation.start, annotation.end, byRule[annotation.rule]);
      cursor = annotation.end;
    });

    return { byRule: byRule, waqf: waqf };
  }

  function clearActiveHighlights(registry) {
    if (registry) {
      activeHighlightNames.forEach(function (name) { registry.delete(name); });
    }
    activeHighlightNames = [];
  }

  function applyQuranTajweedHighlights(container, ayahs, rules) {
    const registry = global.CSS && global.CSS.highlights;
    clearActiveHighlights(registry);
    if (!registry || typeof global.Highlight !== "function") return false;
    if (!container || !Array.isArray(ayahs) || !Array.isArray(rules)) {
      throw new TypeError("Elemen pembaca atau data tajwid Al-Qur'an tidak valid.");
    }

    const rulesById = Object.create(null);
    rules.forEach(function (rule) {
      if (
        rule &&
        typeof rule.id === "string" &&
        /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(rule.id) &&
        typeof rule.colorHex === "string" &&
        /^#[0-9a-f]{6}$/i.test(rule.colorHex)
      ) rulesById[rule.id] = rule;
    });

    const styleElementId = "sicetaq-quran-highlight-styles";
    let styleElement = global.document.getElementById(styleElementId);
    if (!styleElement) {
      styleElement = global.document.createElement("style");
      styleElement.id = styleElementId;
      global.document.head.appendChild(styleElement);
    }
    styleElement.textContent = [
      "::highlight(" + WAQF_HIGHLIGHT_NAME + ") { color: #8b5e18; text-shadow: 0 0 .45px #8b5e18; }"
    ].concat(Object.keys(rulesById).map(function (ruleId) {
      return "::highlight(" + HIGHLIGHT_PREFIX + ruleId + ") { color: " + rulesById[ruleId].colorHex + "; }";
    })).join("\n");

    const rangesByName = Object.create(null);
    const waqfRanges = [];
    const ayahElements = container.querySelectorAll(".quran-ayah");
    if (ayahElements.length !== ayahs.length) {
      throw new Error("Jumlah ayat yang ditampilkan tidak sesuai dengan data tajwid.");
    }

    ayahElements.forEach(function (ayahElement, index) {
      const textElement = ayahElement.querySelector(".quran-arabic-plain");
      const textNode = textElement && textElement.firstChild;
      const ayah = ayahs[index];
      if (!textNode || textNode.nodeType !== 3 || textNode.data !== ayah.textArabic) {
        throw new Error("Teks ayat tidak cocok dengan rentang tajwid.");
      }

      const segments = getQuranHighlightSegments(ayah.textArabic, ayah.tajweed || []);
      Object.keys(segments.byRule).forEach(function (ruleId) {
        if (!rulesById[ruleId]) return;
        const name = HIGHLIGHT_PREFIX + ruleId;
        if (!rangesByName[name]) rangesByName[name] = [];
        segments.byRule[ruleId].forEach(function (segment) {
          const range = global.document.createRange();
          range.setStart(textNode, segment[0]);
          range.setEnd(textNode, segment[1]);
          rangesByName[name].push(range);
        });
      });

      segments.waqf.forEach(function (segment) {
        const range = global.document.createRange();
        range.setStart(textNode, segment[0]);
        range.setEnd(textNode, segment[1]);
        waqfRanges.push(range);
      });
    });

    Object.keys(rangesByName).forEach(function (name) {
      registry.set(name, new global.Highlight(...rangesByName[name]));
      activeHighlightNames.push(name);
    });
    if (waqfRanges.length) {
      registry.set(WAQF_HIGHLIGHT_NAME, new global.Highlight(...waqfRanges));
      activeHighlightNames.push(WAQF_HIGHLIGHT_NAME);
    }
    return true;
  }

  global.sicetaqGetQuranHighlightSegments = getQuranHighlightSegments;
  global.sicetaqApplyQuranTajweedHighlights = applyQuranTajweedHighlights;
})(window);
