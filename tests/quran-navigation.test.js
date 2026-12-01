import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const navigationSource = await readFile(new URL("../assets/quran/navigation.js", import.meta.url), "utf8");
const navigationWindow = {};
runInNewContext(navigationSource, { window: navigationWindow });
const getQuranPageDestination = navigationWindow.sicetaqGetQuranPageDestination;
const surahs = [{ ayahCount: 7 }, { ayahCount: 50 }, { ayahCount: 3 }];

function assertDestination(actual, surahNumber, pageNumber) {
  assert.equal(actual.surahNumber, surahNumber);
  assert.equal(actual.pageNumber, pageNumber);
}

test("Quran next and previous navigation cross surah boundaries", () => {
  assertDestination(getQuranPageDestination(surahs, 1, 1, "next", 24), 2, 1);
  assertDestination(getQuranPageDestination(surahs, 2, 1, "previous", 24), 1, 1);
  assertDestination(getQuranPageDestination(surahs, 3, 1, "previous", 24), 2, 3);
  assertDestination(getQuranPageDestination(surahs, 2, 3, "next", 24), 3, 1);
});

test("Quran page navigation advances within surahs and stops at both ends", () => {
  assertDestination(getQuranPageDestination(surahs, 2, 1, "next", 24), 2, 2);
  assertDestination(getQuranPageDestination(surahs, 2, 2, "previous", 24), 2, 1);
  assertDestination(getQuranPageDestination(surahs, 1, 1, "previous", 24), 1, 1);
  assertDestination(getQuranPageDestination(surahs, 3, 1, "next", 24), 3, 1);
});

test("Quran page navigation rejects invalid positions and directions", () => {
  assert.throws(() => getQuranPageDestination(surahs, 2, 4, "next", 24), (error) => error.name === "RangeError");
  assert.throws(() => getQuranPageDestination(surahs, 2, 1, "forward", 24), (error) => error.name === "TypeError");
});
