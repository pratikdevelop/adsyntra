import assert from "node:assert/strict";
import test from "node:test";
import {
  buildMetaGeoLocationPayload,
  getMetaLocationTargetingError,
  isRealMetaGeoResourceKey,
  normalizeMetaCountryCodes,
  splitMetaLocationValues,
} from "./meta-location-targeting.ts";

const included = {
  countries: "IN",
  regionKeys: "123\n456",
  cityKeys: "789\n987",
  zipKeys: "IN:452001\nIN:452002",
  cityRadius: "15",
  cityDistanceUnit: "kilometer",
};
const excluded = {
  countries: "US",
  regionKeys: "321",
  cityKeys: "654",
  zipKeys: "US:94103",
  cityRadius: "10",
  cityDistanceUnit: "mile",
};

test("splits comma and real newline separated values", () => {
  assert.deepEqual(splitMetaLocationValues("123\n456,789\r\n987"), [
    "123", "456", "789", "987",
  ]);
  assert.deepEqual(normalizeMetaCountryCodes("in\nUS,gb"), ["IN", "US", "GB"]);
});

test("accepts valid provider-native country, region, city and ZIP selections", () => {
  assert.equal(getMetaLocationTargetingError(included, excluded), null);
  assert.equal(isRealMetaGeoResourceKey("123"), true);
  assert.equal(isRealMetaGeoResourceKey("600000000000001"), false);
});

test("requires at least one included location and never treats exclusions as included", () => {
  const empty = { ...included, countries: "", regionKeys: "", cityKeys: "", zipKeys: "" };
  assert.match(getMetaLocationTargetingError(empty, excluded) ?? "", /at least one included/);
});

test("rejects free-form names and invalid provider keys with actionable errors", () => {
  assert.match(
    getMetaLocationTargetingError({ ...included, cityKeys: "Indore" }, excluded) ?? "",
    /city selections are not valid Meta provider keys/,
  );
  assert.match(
    getMetaLocationTargetingError({ ...included, countries: "India" }, excluded) ?? "",
    /two-letter codes/,
  );
  assert.match(
    getMetaLocationTargetingError({ ...included, regionKeys: "region-123" }, excluded) ?? "",
    /region selections are not valid Meta provider keys/,
  );
});

test("validates city radius and special-category country requirements", () => {
  assert.match(
    getMetaLocationTargetingError({ ...included, cityRadius: "0" }, excluded) ?? "",
    /radius between 1 and 80/,
  );
  assert.match(
    getMetaLocationTargetingError({ ...included, countries: "" }, excluded, true) ?? "",
    /Special Ad Category campaigns require at least one included country/,
  );
});

test("builds payload from the same validated values, including exclusions", () => {
  assert.deepEqual(buildMetaGeoLocationPayload(included), {
    countries: ["IN"],
    regions: [{ key: "123" }, { key: "456" }],
    cities: [
      { key: "789", radius: 15, distance_unit: "kilometer" },
      { key: "987", radius: 15, distance_unit: "kilometer" },
    ],
    zips: [{ key: "IN:452001" }, { key: "IN:452002" }],
  });
  assert.deepEqual(buildMetaGeoLocationPayload(excluded), {
    countries: ["US"],
    regions: [{ key: "321" }],
    cities: [{ key: "654", radius: 10, distance_unit: "mile" }],
    zips: [{ key: "US:94103" }],
  });
});

test("payload builder refuses malformed values instead of silently dropping them", () => {
  assert.throws(
    () => buildMetaGeoLocationPayload({ ...included, cityKeys: "Indore" }),
    /city selections are not valid Meta provider keys/,
  );
});
