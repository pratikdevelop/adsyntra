import assert from "node:assert/strict";
import test from "node:test";
import {
  appendUniqueAdRecords, filterAdRecords, nextAdProviderStatus, serializeAdsCsv,
} from "./ads-management.utils.ts";

const googleAd = {
  provider: "googleAds", recordKind: "STANDARD_AD", id: "g-1",
  name: "Spring search ad", status: "PAUSED", primaryStatus: "ELIGIBLE",
  campaign: "Spring campaign", type: "RESPONSIVE_SEARCH_AD",
  text: ["Seasonal offer", "Book today"],
};
const metaAd = {
  provider: "metaAds", recordKind: "STANDARD_AD", id: "m-1",
  name: "Instagram story", status: "ACTIVE", campaign: "Summer campaign",
  type: "VIDEO", text: ["Summer launch"],
};
const filters = (overrides = {}) => ({
  provider: "ALL", status: "ALL", campaign: "ALL", type: "ALL", search: "", ...overrides,
});

test("pagination de-duplicates by provider, record kind and ID", () => {
  const pmax = { ...googleAd, recordKind: "PMAX_ASSET" };
  const result = appendUniqueAdRecords([googleAd], [{ ...googleAd, name: "duplicate" }, metaAd, pmax, metaAd]);
  assert.deepEqual(result.map((r) => `${r.provider}:${r.recordKind}:${r.id}`), [
    "googleAds:STANDARD_AD:g-1", "metaAds:STANDARD_AD:m-1", "googleAds:PMAX_ASSET:g-1",
  ]);
  assert.equal(result[1].name, "Instagram story");
});

test("provider, campaign, type and case-insensitive search filters compose", () => {
  assert.deepEqual(filterAdRecords([googleAd, metaAd], filters({
    provider: "metaAds", campaign: "Summer campaign",
  })), [metaAd]);
  assert.deepEqual(filterAdRecords([googleAd, metaAd], filters({ search: "SEASONAL OFFER" })), [googleAd]);
  assert.deepEqual(filterAdRecords([googleAd, metaAd], filters({ type: "VIDEO" })), [metaAd]);
});

test("status filtering checks primary and provider-specific status fields", () => {
  const reviewAd = { ...googleAd, status: "ACTIVE", primaryStatus: "NOT_ELIGIBLE" };
  assert.deepEqual(filterAdRecords([reviewAd], filters({ status: "NOT_ELIGIBLE" })), [reviewAd]);
  assert.deepEqual(filterAdRecords([googleAd], filters({ status: "ENABLED" }), {
    providerStatus: () => "ENABLED",
  }), [googleAd]);
});

test("WITH_ISSUES and diagnostic text use provider diagnostics callbacks", () => {
  const blocked = { ...metaAd, status: "ACTIVE" };
  const normal = { ...googleAd, status: "ENABLED" };
  assert.deepEqual(filterAdRecords([blocked, normal], filters({ status: "WITH_ISSUES" }), {
    diagnosticsForRecord: (r) => r.provider === "metaAds" ? ["Creative rejected by policy"] : [],
    recordNeedsAttention: (r) => r.provider === "metaAds",
  }), [blocked]);
  assert.deepEqual(filterAdRecords([blocked], filters({ search: "policy" }), {
    diagnosticsForRecord: () => ["Creative rejected by policy"],
  }), [blocked]);
});

test("provider pause/resume mapping is correct and removed ads are immutable", () => {
  assert.equal(nextAdProviderStatus("googleAds", "ENABLED"), "PAUSED");
  assert.equal(nextAdProviderStatus("googleAds", "PAUSED"), "ENABLED");
  assert.equal(nextAdProviderStatus("metaAds", "ACTIVE"), "PAUSED");
  assert.equal(nextAdProviderStatus("metaAds", "PAUSED"), "ACTIVE");
  assert.equal(nextAdProviderStatus("googleAds", "REMOVED"), null);
});

test("CSV escaping handles commas, quotes, newlines and null values", () => {
  assert.equal(serializeAdsCsv(["Name", "Copy", "Spend"], [
    ["Spring, sale", 'Say "hello"\nnow', null],
  ]), '"Name","Copy","Spend"\r\n"Spring, sale","Say ""hello""\nnow",""');
});


test("hierarchy filtering distinguishes Google Ad Groups and Meta Ad Sets", () => {
  const googleWithGroup = { ...googleAd, hierarchy: "Search - Core" };
  const metaWithAdSet = { ...metaAd, hierarchy: "Retargeting" };
  assert.deepEqual(filterAdRecords([googleWithGroup, metaWithAdSet], filters({
    hierarchy: "Search - Core",
  })), [googleWithGroup]);
  assert.deepEqual(filterAdRecords([googleWithGroup, metaWithAdSet], filters({
    search: "Retargeting",
  })), [metaWithAdSet]);
});
