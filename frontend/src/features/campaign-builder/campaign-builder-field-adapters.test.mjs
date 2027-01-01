import assert from "node:assert/strict";
import test from "node:test";
import {
  applyCampaignBuilderField,
  readCampaignBuilderField,
} from "./campaign-builder-field-adapters.ts";

const snapshot = {
  objective: "SALES",
  campaignName: "",
  websiteUrl: "https://example.com",
  description: "A verified campaign description",
  googleBudgetMode: "DAILY",
  googleDailyBudget: "",
  googleStartDate: "2026-12-01",
  googleEndDate: "",
  googleKeywordLines: "home decor\nmodern furniture\nHOME DECOR",
  metaBudgetLevel: "CAMPAIGN",
  metaBudgetMode: "DAILY",
  metaDailyBudget: "250",
};

test("reads Campaign Basics values without confusing empty fields with unsupported adapters", () => {
  assert.deepEqual(readCampaignBuilderField("campaign.name", "googleAds", "SEARCH", snapshot), {
    supported: true, value: null,
  });
  assert.deepEqual(readCampaignBuilderField("campaign.websiteUrl", "metaAds", "CAMPAIGN", snapshot), {
    supported: true, value: "https://example.com",
  });
  assert.deepEqual(readCampaignBuilderField("campaign.description", "googleAds", "SEARCH", snapshot), {
    supported: true, value: "A verified campaign description",
  });
});

test("daily budget adapters respect Google daily and Meta Campaign-level daily modes", () => {
  assert.deepEqual(readCampaignBuilderField("campaign.dailyBudget", "googleAds", "SEARCH", snapshot), {
    supported: true, value: null,
  });
  assert.deepEqual(readCampaignBuilderField("campaign.dailyBudget", "metaAds", "CAMPAIGN", snapshot), {
    supported: true, value: 250,
  });
  assert.equal(readCampaignBuilderField("campaign.dailyBudget", "googleAds", "SEARCH", {
    ...snapshot, googleBudgetMode: "CAMPAIGN_TOTAL",
  }).supported, false);
  assert.equal(readCampaignBuilderField("campaign.dailyBudget", "metaAds", "CAMPAIGN", {
    ...snapshot, metaBudgetLevel: "AD_SET",
  }).supported, false);
  assert.equal(readCampaignBuilderField("campaign.dailyBudget", "googleAds", "SEARCH", {
    ...snapshot, googleDailyBudget: "not-a-number",
  }).supported, false);
});

test("dates are exposed only for Google date inputs and preserve blank values", () => {
  assert.deepEqual(readCampaignBuilderField("campaign.startDate", "googleAds", "SEARCH", snapshot), {
    supported: true, value: "2026-12-01",
  });
  assert.deepEqual(readCampaignBuilderField("campaign.endDate", "googleAds", "SEARCH", snapshot), {
    supported: true, value: null,
  });
  assert.equal(readCampaignBuilderField("campaign.startDate", "metaAds", "CAMPAIGN", snapshot).supported, false);
});

test("keyword adapters are Google Search-only and return deduplicated values", () => {
  assert.deepEqual(readCampaignBuilderField("campaign.keywords", "googleAds", "SEARCH", snapshot), {
    supported: true, value: ["home decor", "modern furniture"],
  });
  assert.equal(readCampaignBuilderField("campaign.keywords", "googleAds", "DISPLAY", snapshot).supported, false);
  assert.equal(readCampaignBuilderField("campaign.keywords", "metaAds", "CAMPAIGN", snapshot).supported, false);
});

test("applying a field patch returns only that field's Builder state update", () => {
  assert.deepEqual(applyCampaignBuilderField("campaign.name", "googleAds", "SEARCH", "New name", snapshot), {
    supported: true, updates: { campaignName: "New name" },
  });
  assert.deepEqual(applyCampaignBuilderField("campaign.dailyBudget", "metaAds", "CAMPAIGN", 300, snapshot), {
    supported: true, updates: { metaDailyBudget: "300" },
  });
  assert.deepEqual(applyCampaignBuilderField("campaign.keywords", "googleAds", "SEARCH", ["new keyword"], snapshot), {
    supported: true, updates: { googleKeywordLines: "new keyword" },
  });
  assert.deepEqual(applyCampaignBuilderField("campaign.endDate", "googleAds", "SEARCH", null, snapshot), {
    supported: true, updates: { googleEndDate: "" },
  });
  assert.equal(applyCampaignBuilderField("campaign.keywords", "metaAds", "CAMPAIGN", ["keyword"], snapshot).supported, false);
});

test("reads a shared business objective without provider-specific side effects", () => {
  assert.deepEqual(readCampaignBuilderField("campaign.objective", "metaAds", "CAMPAIGN", snapshot), {
    supported: true, value: "SALES",
  });
});

test("applies a Meta objective without changing Google-specific marketing intent", () => {
  assert.deepEqual(applyCampaignBuilderField("campaign.objective", "metaAds", "CAMPAIGN", "ENGAGEMENT", snapshot), {
    supported: true,
    updates: { objective: "ENGAGEMENT" },
  });
});

test("applies a Google objective with only Google's marketing-intent mapping", () => {
  assert.deepEqual(applyCampaignBuilderField("campaign.objective", "googleAds", "SEARCH", "LEADS", snapshot), {
    supported: true,
    updates: { objective: "LEADS", googleMarketingObjective: "LEAD" },
  });
});

test("rejects an objective outside AdSyntra's shared objective allowlist", () => {
  assert.equal(applyCampaignBuilderField("campaign.objective", "googleAds", "SEARCH", "LOCAL_STORES_VISITS", snapshot).supported, false);
  assert.equal(applyCampaignBuilderField("campaign.objective", "metaAds", "CAMPAIGN", "LOCAL_STORES_VISITS", snapshot).supported, false);
});
