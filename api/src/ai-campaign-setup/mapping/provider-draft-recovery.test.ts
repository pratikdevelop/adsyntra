import assert from "node:assert/strict";
import test from "node:test";

import {
  getReviewableLanguageCandidates,
  prioritizeLocationSuggestions,
  selectUniqueExactCityResourceValues,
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

test("exact city lookup preselects only unique city resources in the explicit country", () => {
  const options = [
    { value: "geoTargetConstants/1", label: "Indore,Indore,Madhya Pradesh,India · IN · City" },
    { value: "city:2", label: "Bhopal · city · IN" },
    { value: "region:3", label: "Indore · region · IN" },
    { value: "city:4", label: "Indore · city · US" },
  ];
  assert.deepEqual(
    selectUniqueExactCityResourceValues(["Indore", "Bhopal"], options, "IN"),
    ["geoTargetConstants/1", "city:2"],
  );
  assert.deepEqual(
    selectUniqueExactCityResourceValues(["Indore"], [
      ...options,
      { value: "city:5", label: "Indore · city · IN" },
    ], "IN"),
    [],
  );
  assert.deepEqual(selectUniqueExactCityResourceValues(["Indore"], options, "US"), ["city:4"]);
  assert.deepEqual(selectUniqueExactCityResourceValues(["Indore"], options, undefined), []);
});
