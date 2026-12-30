import assert from "node:assert/strict";
import test from "node:test";

import { resolveAiBlueprintLocationSuggestions } from "./ai-location-suggestions.ts";

test("reads AI blueprint included locations with country context", () => {
  const result = resolveAiBlueprintLocationSuggestions({
    geoStatus: "SUGGESTED_REQUIRES_CONFIRMATION",
    includedLocations: [
      { name: "Indore", countryCode: "in", evidenceIds: ["website-service-area-1"] },
      { name: "Bhopal", countryCode: "IN", evidenceIds: ["user-input-1"] },
    ],
  });

  assert.deepEqual(result, ["Indore, IN", "Bhopal, IN"]);
});

test("deduplicates AI locations and ignores malformed or blank entries", () => {
  const result = resolveAiBlueprintLocationSuggestions({
    includedLocations: [
      { name: "Indore", countryCode: "IN" },
      { name: " indore ", countryCode: "in" },
      { name: " ", countryCode: "IN" },
      null,
      { countryCode: "IN" },
    ],
  });

  assert.deepEqual(result, ["Indore, IN"]);
});

test("does not convert service areas or business profile context into AI targeting", () => {
  const result = resolveAiBlueprintLocationSuggestions({
    geoStatus: "UNKNOWN",
    includedLocations: [],
    serviceAreas: [{ name: "Pune", countryCode: "IN" }],
    businessAddress: "Pune, IN",
  });

  assert.deepEqual(result, []);
});


test("reads AI blueprint excluded locations separately from included locations", () => {
  const targeting = {
    includedLocations: [{ name: "Bhopal", countryCode: "IN" }],
    excludedLocations: [{ name: "Sehore", countryCode: "IN" }],
    serviceAreas: [{ name: "Pune", countryCode: "IN" }],
  };
  assert.deepEqual(resolveAiBlueprintLocationSuggestions(targeting), ["Bhopal, IN"]);
  assert.deepEqual(resolveAiBlueprintLocationSuggestions(targeting, "EXCLUDE"), ["Sehore, IN"]);
});

test("does not infer target locations from Business Profile service areas or address", () => {
  assert.deepEqual(resolveAiBlueprintLocationSuggestions({
    includedLocations: [],
    excludedLocations: [],
    serviceAreas: ["Bhopal"],
    businessAddress: "Bhopal, IN",
  }), []);
});
