import assert from "node:assert/strict";
import test from "node:test";
import { resolveGoogleProximityLocationPrefill } from "./google-location-proximity-prefill.ts";

test("prefills a proximity draft from a verified Google City lookup", () => {
  assert.deepEqual(
    resolveGoogleProximityLocationPrefill([{
      name: "Bhopal",
      canonicalName: "Bhopal, Madhya Pradesh, India",
      countryCode: "IN",
      targetType: "City",
    }]),
    { countryCode: "IN", cityName: "Bhopal", provinceName: "Madhya Pradesh" },
  );
});

test("multiple AI cities in one country prefill only the unambiguous country code", () => {
  assert.deepEqual(
    resolveGoogleProximityLocationPrefill([
      { name: "Bhopal", canonicalName: "Bhopal, Madhya Pradesh, India", countryCode: "IN", targetType: "City" },
      { name: "Indore", canonicalName: "Indore, Madhya Pradesh, India", countryCode: "IN", targetType: "City" },
    ]),
    { countryCode: "IN", cityName: null, provinceName: null },
  );
});

test("mixed countries or non-city resources do not guess a proximity country", () => {
  assert.deepEqual(
    resolveGoogleProximityLocationPrefill([
      { name: "Bhopal", canonicalName: "Bhopal, Madhya Pradesh, India", countryCode: "IN", targetType: "City" },
      { name: "Dubai", canonicalName: "Dubai, United Arab Emirates", countryCode: "AE", targetType: "City" },
    ]),
    { countryCode: null, cityName: null, provinceName: null },
  );
  assert.deepEqual(
    resolveGoogleProximityLocationPrefill([
      { name: "India", canonicalName: "India", countryCode: "IN", targetType: "Country" },
      { name: "Madhya Pradesh", canonicalName: "Madhya Pradesh, India", countryCode: "IN", targetType: "State" },
    ]),
    { countryCode: null, cityName: null, provinceName: null },
  );
});
