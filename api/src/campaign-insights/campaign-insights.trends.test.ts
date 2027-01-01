import assert from "node:assert/strict";
import test from "node:test";
import { buildCampaignInsightTrend, getCampaignInsightDailyCoverageNote } from "./campaign-insights.trends.js";

test("builds Google daily trends and preserves gaps as unavailable rather than zero", () => {
  const points = buildCampaignInsightTrend([
    {
      segments: { date: "2026-12-01" },
      metrics: {
        costMicros: "2500000",
        impressions: "100",
        clicks: "10",
        conversions: "2",
        conversionsValue: "25",
      },
    },
    {
      segments: { date: "2026-12-03" },
      metrics: {
        costMicros: "0",
        impressions: "0",
        clicks: "0",
        conversions: "0",
        conversionsValue: "0",
      },
    },
  ], "googleAds", "2026-12-01", "2026-12-03", true);

  assert.deepEqual(points.map((point) => point.date), [
    "2026-12-01", "2026-12-02", "2026-12-03",
  ]);
  assert.equal(points[0]?.metrics.spend, 2.5);
  assert.equal(points[0]?.metrics.clicks, 10);
  assert.equal(points[1]?.metrics.spend, 0);
  assert.equal(points[1]?.metrics.impressions, 0);
  assert.equal(points[2]?.metrics.spend, 0);
  assert.equal(points[2]?.metrics.clicks, 0);
});

test("keeps Meta daily reach/frequency and recognized conversion actions", () => {
  const points = buildCampaignInsightTrend([
    {
      date_start: "2026-12-04",
      date_stop: "2026-12-04",
      spend: "80.25",
      impressions: "2000",
      reach: "1500",
      frequency: "1.33",
      clicks: "70",
      inline_link_clicks: "55",
      actions: [{ action_type: "purchase", value: "4" }],
      action_values: [{ action_type: "purchase", value: "320" }],
    },
  ], "metaAds", "2026-12-04", "2026-12-04");

  assert.equal(points[0]?.metrics.spend, 80.25);
  assert.equal(points[0]?.metrics.reach, 1500);
  assert.equal(points[0]?.metrics.frequency, 1.33);
  assert.equal(points[0]?.metrics.conversions, 4);
  assert.equal(points[0]?.metrics.conversionValue, 320);
  assert.equal(points[0]?.metrics.linkClicks, 55);
});

test("ignores invalid and non-daily Meta date rows", () => {
  const points = buildCampaignInsightTrend([
    { date_start: "2026-12-01", date_stop: "2026-12-07", spend: "700" },
    { date_start: "not-a-date", date_stop: "not-a-date", spend: "10" },
  ], "metaAds", "2026-12-01", "2026-12-02");

  assert.equal(points.length, 2);
  assert.equal(points[0]?.metrics.spend, null);
  assert.equal(points[1]?.metrics.spend, null);
});


test("explains zero-suppressed Google daily rows only when the aggregate confirms zero", () => {
  assert.match(
    getCampaignInsightDailyCoverageNote("googleAds", 0, true) ?? "",
    /omitted daily rows.*separate period aggregate confirms zero/i,
  );
  assert.equal(
    getCampaignInsightDailyCoverageNote("googleAds", 0, false),
    "The provider returned no daily insight rows for this campaign and period; daily trend values are unavailable rather than assumed to be zero.",
  );
  assert.equal(
    getCampaignInsightDailyCoverageNote("metaAds", 0, true),
    "The provider returned no daily insight rows for this campaign and period; daily trend values are unavailable rather than assumed to be zero.",
  );
  assert.equal(getCampaignInsightDailyCoverageNote("googleAds", 1, true), null);
});

test("applies the Meta campaign objective consistently to daily trend metrics", () => {
  const points = buildCampaignInsightTrend([
    {
      date_start: "2026-12-01",
      date_stop: "2026-12-01",
      spend: "20",
      impressions: "1000",
      clicks: "40",
      actions: [
        { action_type: "purchase", value: "2" },
        { action_type: "lead", value: "3" },
      ],
      action_values: [
        { action_type: "purchase", value: "200" },
        { action_type: "lead", value: "90" },
      ],
    },
  ], "metaAds", "2026-12-01", "2026-12-01", false, "OUTCOME_SALES");

  assert.equal(points[0]?.metrics.conversions, null);
  assert.equal(points[0]?.metrics.conversionValue, null);
  assert.equal(points[0]?.metrics.cpa, null);
  assert.equal(points[0]?.metrics.roas, null);
});
