import assert from "node:assert/strict";
import test from "node:test";
import {
  applyMetaCampaignLocationPatchValue,
  buildMetaCampaignLocationPatchValue,
  isMetaCampaignLocationPatchValue,
  mergeMetaCampaignLocationMatches,
} from "./meta-location-patch.ts";

test("builds typed Meta location snapshots with distinct included and excluded categories", () => {
  const value = buildMetaCampaignLocationPatchValue({
    includedCountries: "in, US",
    includedRegionKeys: "region-1",
    includedCityKeys: "city-1",
    includedZipKeys: "US:94103",
    excludedCountries: "GB",
    excludedRegionKeys: "",
    excludedCityKeys: "city-2",
    excludedZipKeys: "",
  });
  assert.ok(value);
  assert.deepEqual(value.included, {
    countries: ["IN", "US"],
    regionKeys: ["region-1"],
    cityKeys: ["city-1"],
    zipKeys: ["US:94103"],
  });
  assert.deepEqual(value.excluded, {
    countries: ["GB"],
    regionKeys: [],
    cityKeys: ["city-2"],
    zipKeys: [],
  });
});

test("merges only verified selected Meta location matches into the requested include or exclude group", () => {
  const current = buildMetaCampaignLocationPatchValue({
    includedCountries: "IN",
    includedRegionKeys: "",
    includedCityKeys: "",
    includedZipKeys: "",
    excludedCountries: "",
    excludedRegionKeys: "",
    excludedCityKeys: "",
    excludedZipKeys: "",
  });
  const included = mergeMetaCampaignLocationMatches(current, [
    { kind: "city", key: "city-100" },
    { kind: "country", key: "us" },
  ], "INCLUDE");
  assert.deepEqual(included?.included, {
    countries: ["IN", "US"],
    regionKeys: [],
    cityKeys: ["city-100"],
    zipKeys: [],
  });
  assert.deepEqual(included?.excluded, current?.excluded);

  const excluded = mergeMetaCampaignLocationMatches(included, [
    { kind: "region", key: "region-9" },
  ], "EXCLUDE");
  assert.deepEqual(excluded?.included, included?.included);
  assert.deepEqual(excluded?.excluded.regionKeys, ["region-9"]);
});

test("rejects unverified or malformed Meta location identifiers and empty snapshots", () => {
  assert.equal(mergeMetaCampaignLocationMatches(null, [
    { kind: "country", key: "not-a-country-code" },
  ], "INCLUDE"), null);
  assert.equal(buildMetaCampaignLocationPatchValue({
    includedCountries: "USA",
    includedRegionKeys: "",
    includedCityKeys: "",
    includedZipKeys: "",
    excludedCountries: "",
    excludedRegionKeys: "",
    excludedCityKeys: "",
    excludedZipKeys: "",
  }), null);
  assert.equal(isMetaCampaignLocationPatchValue({
    source: "SAVED_BUSINESS_PROFILE",
    mode: "ADVERTISER_DEFINED",
    included: { countries: ["IN"], regionKeys: [], cityKeys: [], zipKeys: [] },
    excluded: { countries: [], regionKeys: [], cityKeys: [], zipKeys: [] },
    recommendationOnly: true,
  }), false);
});

test("converts Meta location patch values back to only the eight targeting inputs", () => {
  const value = buildMetaCampaignLocationPatchValue({
    includedCountries: "IN",
    includedRegionKeys: "region-1",
    includedCityKeys: "",
    includedZipKeys: "",
    excludedCountries: "",
    excludedRegionKeys: "",
    excludedCityKeys: "city-2",
    excludedZipKeys: "",
  });
  assert.deepEqual(applyMetaCampaignLocationPatchValue(value), {
    metaCountries: "IN",
    metaRegionKeys: "region-1",
    metaCityKeys: "",
    metaZipKeys: "",
    metaExcludedCountries: "",
    metaExcludedRegionKeys: "",
    metaExcludedCityKeys: "city-2",
    metaExcludedZipKeys: "",
  });
});
