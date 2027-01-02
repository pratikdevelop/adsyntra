import assert from "node:assert/strict";
import test from "node:test";
import {
  mergeMetaLocationCountryContexts,
  resolveMetaLocationCountryContexts,
} from "./meta-location-country-context.ts";

test("resolves country context for Meta city, region and postal matches", () => {
  const result = resolveMetaLocationCountryContexts([
    { kind: "city", option: { key: "city-1", country_code: "IN", country_name: "India" } },
    { kind: "city", option: { key: "city-2", countryCode: "IN", countryName: "India" } },
    { kind: "region", option: { key: "region-1", country_code: "US", country_name: "United States" } },
    { kind: "zip", option: { key: "zip-1", country_code: "IN", country_name: "India" } },
    { kind: "country", option: { key: "IN", country_code: "IN", country_name: "India" } },
    { kind: "city", option: { key: "city-3", country_code: "IND" } },
  ]);

  assert.deepEqual(result, [
    { countryCode: "IN", countryName: "India", locationKeys: ["city:city-1", "city:city-2", "zip:zip-1"] },
    { countryCode: "US", countryName: "United States", locationKeys: ["region:region-1"] },
  ]);
});

test("merges country context once per verified country code", () => {
  assert.deepEqual(
    mergeMetaLocationCountryContexts(
      [{ countryCode: "IN", countryName: "India", locationKeys: ["city:city-1"] }],
      [
        { countryCode: "IN", countryName: "India", locationKeys: ["city:city-2"] },
        { countryCode: "US", countryName: "United States", locationKeys: ["region:region-1"] },
      ],
    ),
    [
      { countryCode: "IN", countryName: "India", locationKeys: ["city:city-1", "city:city-2"] },
      { countryCode: "US", countryName: "United States", locationKeys: ["region:region-1"] },
    ],
  );
});
