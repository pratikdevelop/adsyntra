import assert from "node:assert/strict";
import test from "node:test";
import { buildCampaignInsightDemoAnalysis } from "./campaign-insights.demo.js";
import type { CampaignInsightMetrics } from "./campaign-insights.analysis.js";

function metrics(values: Partial<CampaignInsightMetrics> = {}): CampaignInsightMetrics {
  return {
    spend: 10_000,
    impressions: 20_000,
    reach: null,
    frequency: null,
    clicks: 600,
    linkClicks: null,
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

test("demo analysis runs PRA-17 evidence checks against isolated synthetic snapshots", () => {
  const analysis = buildCampaignInsightDemoAnalysis({
    provider: "googleAds",
    range: { since: "2026-12-01", until: "2026-12-07" },
    currentMetrics: metrics({ ctr: 3, cpa: 333.33, roas: 3 }),
    previousMetrics: metrics({
      spend: 8_000,
      impressions: 25_000,
      clicks: 1_000,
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
});

test("zero-delivery demo fixture stays inconclusive and does not invent findings", () => {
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
