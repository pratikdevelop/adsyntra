import assert from "node:assert/strict";
import test from "node:test";
import {
  validateCampaignInsightNarrative,
} from "./campaign-insights.ai.js";
import {
  analyzeCampaignPerformance,
  type CampaignInsightSnapshot,
} from "./campaign-insights.analysis.js";
import {
  buildCampaignInsightSegmentAnalysis,
  type CampaignInsightSegmentSource,
} from "./campaign-insights.segments.js";


const period = (since: string, until: string) => ({
  since, until, timezone: "Asia/Kolkata", currency: "INR",
  attributionSetting: "provider-default",
  source: { endpoint: "Google Ads API GoogleAdsService.Search", metricLevel: "campaign" as const, apiVersion: "v26", attributionReportTime: null },
  freshness: "fresh" as const,
  fetchedAt: "2026-12-24T00:00:00.000Z",
});
function snapshot(overrides: Partial<CampaignInsightSnapshot> = {}): CampaignInsightSnapshot {
  return {
    provider: "googleAds", accountId: "1234567890", campaignId: "campaign-1",
    campaignName: "Search campaign", objective: "SALES",
    metrics: { spend: 1000, impressions: 5000, reach: 4200, frequency: 1.2, clicks: 300, linkClicks: 250, ctr: 6, cpm: 200, cpc: 3.33, conversions: 20, conversionValue: 4000, cpa: 50, roas: 4 },
    period: period("2026-12-08", "2026-12-14"), partial: false, limitations: [], ...overrides,
  };
}
const analysis = analyzeCampaignPerformance(
  snapshot({ metrics: { ...snapshot().metrics, ctr: 4.5 } }),
  snapshot({ period: period("2026-12-01", "2026-12-07") }),
);

test("AI narrative validator accepts explanations tied to every deterministic finding", () => {
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "Click-through rate decreased in the current period.",
    explanations: [{
      findingId: finding.id,
      explanation: "The measured click-through rate is lower than the comparison period.",
      uncertainty: "The metrics do not identify the cause of the change.",
    }],
  }, analysis);
  assert.ok(result);
  assert.equal(result.explanations[0]?.findingId, finding.id);
});

test("AI-supplied executive summary is replaced with deterministic evidence text", () => {
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "Sales increased by 500% and this ad is guaranteed to convert.",
    explanations: [{
      findingId: finding.id,
      explanation: "The measured click-through rate is lower than the comparison period.",
      uncertainty: "The metrics do not identify the cause of the change.",
    }],
  }, analysis);

  assert.ok(result);
  assert.notEqual(result.executiveSummary, "Sales increased by 500% and this ad is guaranteed to convert.");
  assert.ok(result.executiveSummary.includes(finding.title));
  assert.ok(!result.executiveSummary.includes("500%"));
});

test("AI explanations with invented numbers, causal claims or mismatched currency fall back to deterministic findings", () => {
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "The measured click-through rate changed in the selected period.",
    explanations: [{
      findingId: finding.id,
      explanation: "CTR fell by 500% because competitors changed their bids.",
      uncertainty: "This explanation is certain.",
    }],
  }, analysis);

  assert.ok(result);
  assert.equal(result.explanations[0]?.explanation, finding.summary);
  assert.equal(result.explanations[0]?.uncertainty, finding.limitation);

  const wrongCurrency = validateCampaignInsightNarrative({
    executiveSummary: "The measured cost per conversion changed in the selected period.",
    explanations: [{
      findingId: finding.id,
      explanation: "CTR is 4.5% and the reported rate was $4.5.",
      uncertainty: "The metrics do not identify the cause of the change.",
    }],
  }, analysis);
  assert.ok(wrongCurrency);
  assert.equal(wrongCurrency.explanations[0]?.explanation, finding.summary);
});

test("deterministic executive summary identifies measured segment leaders", () => {
  const source = (dimension: string, key: string, label: string, row: Record<string, unknown>): CampaignInsightSegmentSource => ({
    dimension,
    endpoint: "Google Ads API test fixture",
    status: "available",
    rows: [{ key, label, row }],
  });
  const empty = (): CampaignInsightSegmentSource[] => [];
  const segments = buildCampaignInsightSegmentAnalysis({
    provider: "googleAds",
    campaignMetrics: snapshot().metrics,
    currentSources: {
      placement: [source("placement", "youtube", "YouTube", {
        metrics: { impressions: 4_000, clicks: 200, costMicros: 100_000_000, conversions: 10, conversionsValue: 800 },
      })],
      audience: [
        source("age", "25_34", "25–34", {
          metrics: { impressions: 3_000, clicks: 150, costMicros: 50_000_000, conversions: 8, conversionsValue: 600 },
        }),
        source("gender", "FEMALE", "Female", {
          metrics: { impressions: 2_500, clicks: 140, costMicros: 30_000_000, conversions: 7, conversionsValue: 450 },
        }),
      ],
      device: [source("device", "MOBILE", "Mobile", {
        metrics: { impressions: 5_000, clicks: 250, costMicros: 80_000_000, conversions: 9, conversionsValue: 700 },
      })],
      keyword: [source("keyword", "minimal-decor", "minimal decor (exact)", {
        metrics: { impressions: 2_000, clicks: 100, costMicros: 40_000_000, conversions: 6, conversionsValue: 500 },
      })],
    },
    previousSources: {
      placement: empty(),
      audience: empty(),
      device: empty(),
      keyword: empty(),
    },
  });
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "The report includes provider-backed segment performance.",
    explanations: [{
      findingId: finding.id,
      explanation: finding.summary,
      uncertainty: finding.limitation ?? "The metrics do not establish the cause of the result.",
    }],
  }, { ...analysis, segments });

  assert.ok(result);
  assert.ok(result.executiveSummary.includes("Highest measured placement segment: YouTube"));
  assert.ok(result.executiveSummary.includes("Highest measured age audience segment: 25–34"));
  assert.ok(result.executiveSummary.includes("Highest measured gender audience segment: Female"));
  assert.ok(result.executiveSummary.includes("Highest measured device segment: Mobile"));
  assert.ok(result.executiveSummary.includes("Highest measured keyword segment: minimal decor"));
  assert.ok(result.executiveSummary.includes("not proof of its cause"));
});

test("AI narrative validator rejects invented, missing, duplicate or unbounded finding references", () => {
  const finding = analysis.findings[0]!;
  const base = {
    executiveSummary: "Click-through rate decreased in the current period.",
    explanations: [{
      findingId: finding.id,
      explanation: "The measured click-through rate is lower than the comparison period.",
      uncertainty: "The metrics do not identify the cause of the change.",
    }],
  };
  assert.equal(validateCampaignInsightNarrative({ ...base, explanations: [{ ...base.explanations[0], findingId: "invented" }] }, analysis), null);
  assert.equal(validateCampaignInsightNarrative({ ...base, explanations: [] }, analysis), null);
  assert.equal(validateCampaignInsightNarrative({ ...base, explanations: [base.explanations[0], base.explanations[0]] }, analysis), null);
  assert.equal(validateCampaignInsightNarrative({ ...base, executiveSummary: "x".repeat(701) }, analysis), null);
});
