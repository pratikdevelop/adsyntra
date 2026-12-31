import test from "node:test";
import assert from "node:assert/strict";
import { resolveBusinessProfileLocationSuggestion } from "./business-profile-location-suggestions.ts";

test("builds a qualified city and country suggestion from the saved Business Profile address", () => {
  assert.deepEqual(
    resolveBusinessProfileLocationSuggestion({
      countryCode: "IN",
      address: {
        locality: "Bhopal",
        administrativeArea: "Madhya Pradesh",
        postalCode: "462001",
        countryCode: "in",
      },
      targetLocations: ["India"],
      serviceAreas: ["Indore"],
    }),
    {
      cityName: "Bhopal",
      provinceName: "Madhya Pradesh",
      postalCode: "462001",
      countryCode: "IN",
      label: "Bhopal, Madhya Pradesh, IN",
    },
  );
});

test("uses the profile country when the nested address has no country code", () => {
  const suggestion = resolveBusinessProfileLocationSuggestion({
    countryCode: "US",
    address: { locality: "Austin", administrativeArea: "Texas" },
  });
  assert.equal(suggestion?.label, "Austin, Texas, US");
});

test("does not turn service areas or preferred target locations into address-radius suggestions", () => {
  assert.equal(resolveBusinessProfileLocationSuggestion({
    countryCode: "IN",
    targetLocations: ["Bhopal"],
    serviceAreas: ["Sehore"],
  }), null);
});
