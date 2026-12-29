import assert from "node:assert/strict";
import test from "node:test";
import { buildCampaignInsightDemoAnalysis } from "./campaign-insights.demo.js";
import type { CampaignInsightMetrics } from "./campaign-insights.analysis.js";

function metrics(values: Partial<CampaignInsightMetrics> = {}): CampaignInsightMetrics {
  return {
    spend: 10_000,
    impressions: 20_000,
    reach: 15_000,
    frequency: 1.33,
    clicks: 600,
    linkClicks: 480,
    ctr: 3,
    cpm: 500,
    cpc: 16.67,
    conversions: 30,
    conversionValue: 30_000,
    cpa: 333.33,
    roas: 3,
    ...values,
  };
}

function sum(values: Array<number | null>): number {
  return values.reduce<number>((total, value) => total + (value ?? 0), 0);
}

test("demo analysis runs campaign, hierarchy and segment analyzers over synthetic customer-simulation inputs", () => {
  const analysis = buildCampaignInsightDemoAnalysis({
    provider: "googleAds",
    range: { since: "2026-12-01", until: "2026-12-07" },
    currentMetrics: metrics({ ctr: 3, cpa: 333.33, roas: 3 }),
    previousMetrics: metrics({
      spend: 8_000,
      impressions: 25_000,
      reach: 18_000,
      clicks: 1_000,
      linkClicks: 800,
      ctr: 4,
      conversions: 40,
      conversionValue: 50_000,
      cpa: 200,
      roas: 6.25,
    }),
  });

  assert.equal(analysis.campaign.provider, "googleAds");
  assert.equal(analysis.campaign.accountId, "synthetic-demo-account-googleAds");
  assert.equal(analysis.campaign.campaignId, "synthetic-demo-campaign-googleAds");
  assert.equal(analysis.current.period.source.apiVersion, "DEMO");
  assert.match(analysis.current.period.source.endpoint, /no provider API request/i);
  assert.equal(analysis.current.period.since, "2026-12-01");
  assert.equal(analysis.previous.period.since, "2026-11-24");

  assert.ok(analysis.findings.some((finding) => finding.evidence.some((item) => item.metric === "ctr")));
  assert.ok(analysis.findings.length > 0);
  assert.ok(analysis.recommendations.every((item) => item.advisoryOnly && item.status === "suggested"));

  assert.equal(analysis.hierarchy.adSets.length, 2);
  assert.equal(analysis.hierarchy.ads.length, 3);
  assert.ok(analysis.hierarchy.bestAdSet);
  assert.ok(analysis.hierarchy.bestAd);
  assert.ok(analysis.hierarchy.adSets.every((row) => row.metrics.roas !== null && row.metrics.cpa !== null));
  assert.ok(new Set(analysis.hierarchy.adSets.map((row) => row.metrics.ctr)).size > 1);
  assert.ok(analysis.hierarchy.recommendations.length > 0);
  assert.ok(analysis.hierarchy.recommendations.every((item) => item.advisoryOnly));
  assert.ok(analysis.hierarchy.recommendations.every((item) => item.sourceEndpoint.includes("Local demo fixture")));

  assert.ok(analysis.segments.placement.rows.length >= 2);
  assert.ok(analysis.segments.audience.rows.some((row) => row.dimension === "age"));
  assert.ok(analysis.segments.audience.rows.some((row) => row.dimension === "gender"));
  assert.equal(analysis.segments.audience.bestSegment, null);
  assert.equal(analysis.segments.audience.dimensionRankings?.length, 2);
  assert.ok(analysis.segments.device.rows.length >= 2);
  assert.ok(analysis.segments.keyword.rows.length >= 2);
  assert.ok(new Set(analysis.segments.device.rows.map((row) => row.metrics.roas)).size > 1);

  for (const dimension of ["age", "gender"]) {
    const rows = analysis.segments.audience.rows.filter((row) => row.dimension === dimension);
    assert.ok(Math.abs(sum(rows.map((row) => row.contribution.spend)) - 100) < 0.2);
  }
});

test("Meta demo analysis keeps keyword reporting unsupported and separates age from gender", () => {
  const analysis = buildCampaignInsightDemoAnalysis({
    provider: "metaAds",
    range: { since: "2026-12-01", until: "2026-12-07" },
    currentMetrics: metrics(),
    previousMetrics: metrics({ spend: 8_800, impressions: 18_000, clicks: 520, conversions: 24, conversionValue: 22_000 }),
  });

  assert.equal(analysis.segments.keyword.status, "unsupported");
  assert.ok(analysis.segments.audience.rows.some((row) => row.dimension === "age"));
  assert.ok(analysis.segments.audience.rows.some((row) => row.dimension === "gender"));
  assert.ok(analysis.hierarchy.adSets.every((row) => row.metrics.linkClicks !== null));
  assert.ok(analysis.segments.placement.rows.some((row) => row.dimension === "placement"));
});

test("zero-delivery demo fixture stays inconclusive and does not invent ranked results", () => {
  const zero = metrics({
    spend: 0,
    impressions: 0,
    reach: 0,
    frequency: null,
    clicks: 0,
    linkClicks: 0,
    ctr: null,
    cpm: null,
    cpc: null,
    conversions: 0,
    conversionValue: 0,
    cpa: null,
    roas: null,
  });
  const analysis = buildCampaignInsightDemoAnalysis({
    provider: "metaAds",
    range: { since: "2026-12-01", until: "2026-12-07" },
    currentMetrics: zero,
    previousMetrics: zero,
  });

  assert.equal(analysis.current.period.source.attributionReportTime, "conversion");
  assert.equal(analysis.findings.length, 0);
  assert.equal(analysis.recommendations.length, 0);
  assert.equal(analysis.hierarchy.bestAd, null);
  assert.equal(analysis.hierarchy.bestAdSet, null);
  assert.equal(analysis.segments.device.rows.length, 0);
  assert.equal(analysis.segments.keyword.status, "unsupported");
  assert.equal(analysis.coverage.complete, false);
  assert.ok(analysis.coverage.reasons.some((reason) => /sample/i.test(reason)));
});

test("demo analysis rejects invalid or overlong ranges", () => {
  assert.throws(() => buildCampaignInsightDemoAnalysis({
    provider: "googleAds",
    range: { since: "2026-01-01", until: "2026-04-30" },
    currentMetrics: metrics(),
    previousMetrics: metrics(),
  }), /1 to 92 days/);
});
