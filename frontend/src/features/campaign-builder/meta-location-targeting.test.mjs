import assert from "node:assert/strict";
import test from "node:test";
import {
  buildMetaGeoLocationPayload,
  convertMetaCityRadiusUnit,
  getMetaCityRadiusBounds,
  getMetaCityRadiusError,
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
  cityRadius: "17",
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

test("validates Meta city radii using the provider's unit-specific bounds", () => {
  assert.match(
    getMetaLocationTargetingError({ ...included, cityRadius: "10" }, excluded) ?? "",
    /between 17 and 80 km/,
  );
  assert.match(
    getMetaLocationTargetingError({ ...included, cityRadius: "81" }, excluded) ?? "",
    /between 17 and 80 km/,
  );
  assert.equal(getMetaLocationTargetingError({ ...included, cityRadius: "80" }, excluded), null);
  assert.match(
    getMetaLocationTargetingError({ ...included, cityRadius: "9", cityDistanceUnit: "mile" }, excluded) ?? "",
    /between 10 and 50 miles/,
  );
  assert.equal(getMetaLocationTargetingError({ ...included, cityRadius: "10", cityDistanceUnit: "mile" }, excluded), null);
  assert.equal(getMetaLocationTargetingError({ ...included, cityRadius: "50", cityDistanceUnit: "mile" }, excluded), null);
  assert.match(
    getMetaLocationTargetingError({ ...included, countries: "" }, excluded, true) ?? "",
    /Special Ad Category campaigns require at least one included country/,
  );
});

test("rejects country-wide targeting that overlaps verified child locations", () => {
  const overlapping = {
    ...included,
    countries: "IN",
    regionKeys: "",
    cityKeys: "1019761",
    zipKeys: "",
    countryContexts: [{ countryCode: "IN", countryName: "India" }],
  };
  assert.match(
    getMetaLocationTargetingError(overlapping, { ...excluded, countries: "", regionKeys: "", cityKeys: "", zipKeys: "" }) ?? "",
    /country-wide targeting \(India\).*overlaps.*Meta rejects overlapping geo targets/i,
  );

  const nonOverlapping = {
    ...overlapping,
    countryContexts: [{ countryCode: "AU", countryName: "Australia" }],
  };
  assert.equal(
    getMetaLocationTargetingError(nonOverlapping, { ...excluded, countries: "", regionKeys: "", cityKeys: "", zipKeys: "" }),
    null,
  );
});

test("ignores stale country context after its city key is removed from the draft", () => {
  const edited = {
    ...included,
    countries: "IN",
    regionKeys: "",
    cityKeys: "",
    zipKeys: "",
    countryContexts: [{
      countryCode: "IN",
      countryName: "India",
      locationKeys: ["city:1019761"],
    }],
  };
  assert.equal(
    getMetaLocationTargetingError(edited, { ...excluded, countries: "", regionKeys: "", cityKeys: "", zipKeys: "" }),
    null,
  );
  assert.equal(
    buildMetaGeoLocationPayload(edited)._adSyntraCountryContexts,
    undefined,
  );
});

test("passes verified country context as internal metadata for API-side Meta validation", () => {
  const payload = buildMetaGeoLocationPayload({
    ...included,
    countryContexts: [{ countryCode: "IN", countryName: "India" }],
  });
  assert.deepEqual(payload._adSyntraCountryContexts, [
    { countryCode: "IN", countryName: "India" },
  ]);
});

test("builds payload from the same validated values, including exclusions", () => {
  assert.deepEqual(buildMetaGeoLocationPayload(included), {
    countries: ["IN"],
    regions: [{ key: "123" }, { key: "456" }],
    cities: [
      { key: "789", radius: 17, distance_unit: "kilometer" },
      { key: "987", radius: 17, distance_unit: "kilometer" },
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


test("exposes Meta city radius bounds and preserves approximate distance when switching units", () => {
  assert.deepEqual(getMetaCityRadiusBounds("kilometer"), { min: 17, max: 80, unitLabel: "km" });
  assert.deepEqual(getMetaCityRadiusBounds("mile"), { min: 10, max: 50, unitLabel: "miles" });
  assert.equal(getMetaCityRadiusError("10", "kilometer"), "City radius must be between 17 and 80 km (Meta city targeting supports 17–80 km or 10–50 miles).");
  assert.equal(convertMetaCityRadiusUnit("17", "kilometer", "mile"), "10.6");
  assert.equal(convertMetaCityRadiusUnit("10", "mile", "kilometer"), "16.1");
});
