import assert from "node:assert/strict";
import test from "node:test";
import { buildCampaignInsightMetrics } from "./campaign-insights.metrics.js";

test("Google normalizes micros and derives CPC, CPM, CTR, CPA and ROAS without inventing unsupported metrics", () => {
  const metrics = buildCampaignInsightMetrics([
    { metrics: { costMicros: "2500000", impressions: "10000", clicks: "250", conversions: "10", conversionsValue: "12500" } },
    { metrics: { costMicros: "500000", impressions: "2000", clicks: "50", conversions: "2", conversionsValue: "2500" } },
  ], "googleAds");
  assert.equal(metrics.spend, 3);
  assert.equal(metrics.impressions, 12000);
  assert.equal(metrics.clicks, 300);
  assert.equal(metrics.ctr, 2.5);
  assert.equal(metrics.cpc, 0.01);
  assert.equal(metrics.cpm, 0.25);
  assert.equal(metrics.conversions, 12);
  assert.equal(metrics.conversionValue, 15000);
  assert.equal(metrics.cpa, 0.25);
  assert.equal(metrics.roas, 5000);
  assert.equal(metrics.reach, null);
  assert.equal(metrics.frequency, null);
  assert.equal(metrics.linkClicks, null);
});

test("Meta uses period aggregate for unique reach/frequency and sums daily link clicks", () => {
  const metrics = buildCampaignInsightMetrics([
    {
      spend: "12.50", impressions: "1000", clicks: "100", inline_link_clicks: "80",
      actions: [{ action_type: "purchase", value: "2" }, { action_type: "page_view", value: "40" }],
      action_values: [{ action_type: "purchase", value: "250" }],
    },
    {
      spend: "7.50", impressions: "500", clicks: "50", inline_link_clicks: "40",
      actions: [{ action_type: "lead", value: "1" }],
      action_values: [{ action_type: "lead", value: "100" }],
    },
  ], "metaAds", { reach: "1200", frequency: "1.25" });
  assert.equal(metrics.spend, 20);
  assert.equal(metrics.impressions, 1500);
  assert.equal(metrics.reach, 1200);
  assert.equal(metrics.frequency, 1.25);
  assert.equal(metrics.linkClicks, 120);
  assert.equal(metrics.conversions, 3);
  assert.equal(metrics.conversionValue, 350);
});

test("missing rows and zero denominators remain unavailable rather than becoming zero", () => {
  const missing = buildCampaignInsightMetrics([], "googleAds");
  assert.equal(missing.spend, null);
  assert.equal(missing.impressions, null);
  const zero = buildCampaignInsightMetrics([
    { metrics: { costMicros: "0", impressions: "0", clicks: "0", conversions: "0", conversionsValue: "0" } },
  ], "googleAds");
  assert.equal(zero.spend, 0);
  assert.equal(zero.impressions, 0);
  assert.equal(zero.ctr, null);
  assert.equal(zero.cpc, null);
  assert.equal(zero.cpm, null);
  assert.equal(zero.cpa, null);
  assert.equal(zero.roas, null);
});
