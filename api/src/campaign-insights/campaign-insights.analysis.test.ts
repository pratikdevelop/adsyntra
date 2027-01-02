import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeCampaignPerformance,
  type CampaignInsightSnapshot,
} from "./campaign-insights.analysis.js";

const period = (since: string, until: string) => ({
  since,
  until,
  timezone: "Asia/Kolkata",
  currency: "INR",
  attributionSetting: "provider-default",
  source: { endpoint: "Google Ads API GoogleAdsService.Search", metricLevel: "campaign" as const, apiVersion: "v26", attributionReportTime: null },
  freshness: "fresh" as const,
  fetchedAt: "2026-12-24T00:00:00.000Z",
});

function snapshot(overrides: Partial<CampaignInsightSnapshot> = {}): CampaignInsightSnapshot {
  return {
    provider: "googleAds",
    accountId: "1234567890",
    campaignId: "campaign-1",
    campaignName: "Search campaign",
    objective: "SALES",
    metrics: {
      spend: 1000,
      impressions: 5000,
      reach: 4200,
      frequency: 1.2,
      clicks: 300,
      linkClicks: 250,
      ctr: 6,
      cpm: 200,
      cpc: 3.33,
      conversions: 20,
      conversionValue: 4000,
      cpa: 50,
      roas: 4,
    },
    period: period("2026-12-01", "2026-12-07"),
    partial: false,
    limitations: [],
    ...overrides,
  };
}

test("emits an evidence-backed CTR finding only when both periods meet sample minimums", () => {
  const current = snapshot({
    metrics: { ...snapshot().metrics, ctr: 4.5 },
    period: period("2026-12-08", "2026-12-14"),
  });
  const previous = snapshot();
  const result = analyzeCampaignPerformance(current, previous);
  const finding = result.findings.find((item) => item.title.includes("Click-through rate"));
  assert.ok(finding);
  assert.equal(finding.evidence[0]?.metric, "ctr");
  assert.equal(finding.evidence[0]?.changePercent, -25);
  assert.equal(result.recommendations[0]?.proposedAction.type, "review_creative");
  assert.equal(result.recommendations[0]?.advisoryOnly, true);
});

test("missing metrics are not interpreted as zero and produce an inconclusive quality finding", () => {
  const current = snapshot({
    metrics: { ...snapshot().metrics, impressions: null, ctr: null },
    period: period("2026-12-08", "2026-12-14"),
  });
  const result = analyzeCampaignPerformance(current, snapshot());
  assert.equal(result.findings.some((item) => item.confidence === "inconclusive"), true);
  assert.equal(result.findings.some((item) => item.title.includes("Click-through rate")), false);
  assert.equal(result.coverage.complete, false);
  assert.match(result.coverage.reasons.join(" "), /Core campaign metrics are unavailable/);
});

test("does not emit material efficiency recommendations for low-volume samples", () => {
  const current = snapshot({
    metrics: { ...snapshot().metrics, conversions: 2, cpa: 100, roas: 2 },
    period: period("2026-12-08", "2026-12-14"),
  });
  const previous = snapshot({
    metrics: { ...snapshot().metrics, conversions: 2 },
  });
  const result = analyzeCampaignPerformance(current, previous);
  assert.equal(result.recommendations.length, 0);
});

test("rejects comparisons across accounts, currencies, timezones, attribution or overlapping periods", () => {
  assert.throws(() => analyzeCampaignPerformance(
    snapshot({ period: period("2026-12-08", "2026-12-14") }),
    snapshot({ accountId: "another-account" }),
  ), /same provider, account/);
  assert.throws(() => analyzeCampaignPerformance(
    snapshot({ period: { ...period("2026-12-08", "2026-12-14"), currency: "USD" } }),
    snapshot(),
  ), /same provider, account/);
  assert.throws(() => analyzeCampaignPerformance(
    snapshot({ period: period("2026-12-01", "2026-12-14") }),
    snapshot(),
  ), /must not overlap/);
});

test("attribution changes preserve non-conversion findings but withhold CPA and ROAS recommendations", () => {
  const current = snapshot({
    metrics: { ...snapshot().metrics, ctr: 4.5, cpa: 100, roas: 2 },
    period: { ...period("2026-12-08", "2026-12-14"), attributionSetting: "different-account-setting" },
  });
  const result = analyzeCampaignPerformance(current, snapshot());
  assert.equal(result.findings.some((item) => item.title.includes("Click-through rate")), true);
  assert.equal(result.recommendations.some((item) => item.category === "efficiency"), false);
  assert.equal(result.coverage.complete, false);
  assert.match(result.coverage.reasons.join(" "), /Attribution settings differ/);
});

test("attribution report-time differences prevent conversion-efficiency recommendations", () => {
  const current = snapshot({
    provider: "metaAds",
    metrics: { ...snapshot().metrics, cpa: 100, roas: 2 },
    period: {
      ...period("2026-12-08", "2026-12-14"),
      source: {
        endpoint: "Meta Marketing API campaign Insights",
        metricLevel: "campaign",
        apiVersion: "v26",
        attributionReportTime: "conversion",
      },
    },
  });
  const previous = snapshot({
    provider: "metaAds",
    metrics: { ...snapshot().metrics, cpa: 50, roas: 4 },
    period: {
      ...period("2026-12-01", "2026-12-07"),
      source: {
        endpoint: "Meta Marketing API campaign Insights",
        metricLevel: "campaign",
        apiVersion: "v26",
        attributionReportTime: "impression",
      },
    },
  });
  const result = analyzeCampaignPerformance(current, previous);
  assert.equal(result.recommendations.some((item) => item.category === "efficiency"), false);
  assert.match(result.coverage.reasons.join(" "), /report-time modes differ/);
});

test("partial provider data prevents recommendations and marks report coverage incomplete", () => {
  const current = snapshot({
    partial: true,
    metrics: { ...snapshot().metrics, ctr: 4 },
    period: period("2026-12-08", "2026-12-14"),
  });
  const result = analyzeCampaignPerformance(current, snapshot());
  assert.equal(result.recommendations.length, 0);
  assert.equal(result.coverage.complete, false);
  assert.match(result.coverage.reasons.join(" "), /partial/);
});

test("does not compare conversion efficiency when currencies or attribution settings are unknown", () => {
  const current = snapshot({
    metrics: { ...snapshot().metrics, cpa: 100, roas: 2 },
    period: { ...period("2026-12-08", "2026-12-14"), currency: null, attributionSetting: null },
  });
  const previous = snapshot({
    period: { ...period("2026-12-01", "2026-12-07"), currency: null, attributionSetting: null },
  });
  const result = analyzeCampaignPerformance(current, previous);
  assert.equal(result.recommendations.length, 0);
  assert.equal(result.coverage.complete, false);
  assert.equal(result.current.metrics.cpa, null);
  assert.equal(result.current.metrics.roas, null);
  assert.equal(result.previous.metrics.cpa, null);
  assert.equal(result.previous.metrics.roas, null);
});
