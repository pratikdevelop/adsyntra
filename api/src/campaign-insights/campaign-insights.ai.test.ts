import assert from "node:assert/strict";
import test from "node:test";
import {
  validateCampaignInsightNarrative,
} from "./campaign-insights.ai.js";
import {
  analyzeCampaignPerformance,
  type CampaignInsightSnapshot,
} from "./campaign-insights.analysis.js";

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

test("AI explanations with invented numbers or causal claims fall back to deterministic findings", () => {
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
