import assert from "node:assert/strict";
import test from "node:test";

import {
  getReviewableLanguageCandidates,
  prioritizeLocationSuggestions,
  suggestedLanguageOptionValues,
} from "./provider-draft-recovery.js";

test("language suggestions require an explicit language hint, not a country code", () => {
  const options = [
    { value: "languageConstants/1000", label: "English · en" },
    { value: "languageConstants/1011", label: "Hindi · hi" },
  ];

  assert.deepEqual(suggestedLanguageOptionValues(["IN"], options), []);
  assert.deepEqual(
    suggestedLanguageOptionValues(["English"], options),
    ["languageConstants/1000"],
  );
});

test("website language candidates are extracted only from language-specific evidence", () => {
  assert.deepEqual(
    getReviewableLanguageCandidates([], [
      "The site offers customer support in English.",
      "The business operates in India.",
    ]),
    ["English"],
  );
});

test("location suggestions prioritize explicit and confirmed choices over service areas", () => {
  assert.deepEqual(
    prioritizeLocationSuggestions({
      explicitLocations: ["City A"],
      confirmedLocations: ["City B"],
      serviceAreas: ["City C"],
      evidenceLocations: ["City D"],
    }),
    ["City A", "City B"],
  );
  assert.deepEqual(
    prioritizeLocationSuggestions({
      explicitLocations: [],
      confirmedLocations: [],
      serviceAreas: ["City C"],
      evidenceLocations: ["City D"],
    }),
    ["City C"],
  );
});
