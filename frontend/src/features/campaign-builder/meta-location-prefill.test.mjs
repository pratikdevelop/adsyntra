import assert from "node:assert/strict";
import test from "node:test";
import { appendConfirmedMetaLocations } from "./meta-location-prefill.ts";

test("confirmed Meta location resources populate country, region, city and ZIP fields separately", () => {
  const params = new URLSearchParams();
  appendConfirmedMetaLocations(params, "meta", [
    "country:us",
    "region:123",
    "city:456",
    "zip:US:94103",
  ]);
  assert.equal(params.get("metaCountry"), "US");
  assert.equal(params.get("metaRegion"), "123");
  assert.equal(params.get("metaCity"), "456");
  assert.equal(params.get("metaZip"), "US:94103");
});

test("excluded and included Meta locations stay in separate parameter namespaces", () => {
  const params = new URLSearchParams();
  appendConfirmedMetaLocations(params, "meta", ["country:US", "city:456"]);
  appendConfirmedMetaLocations(params, "metaExcluded", ["country:CA", "city:789"]);
  assert.equal(params.get("metaCountry"), "US");
  assert.equal(params.get("metaCity"), "456");
  assert.equal(params.get("metaExcludedCountry"), "CA");
  assert.equal(params.get("metaExcludedCity"), "789");
});

test("invalid or untyped Meta location resources are ignored", () => {
  const params = new URLSearchParams();
  appendConfirmedMetaLocations(params, "meta", [
    "United States",
    "country:USA",
    "city:not-a-key",
  ]);
  assert.equal(params.get("metaCountry"), null);
  assert.equal(params.get("metaCity"), null);
});
