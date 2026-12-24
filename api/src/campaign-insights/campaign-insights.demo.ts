import {
  analyzeCampaignPerformance,
  type CampaignInsightAnalysis,
  type CampaignInsightMetrics,
  type CampaignInsightProvider,
  type CampaignInsightSnapshot,
} from "./campaign-insights.analysis.js";

export interface CampaignInsightDemoRange {
  since: string;
  until: string;
}

export interface BuildCampaignInsightDemoAnalysisInput {
  provider: CampaignInsightProvider;
  range: CampaignInsightDemoRange;
  currentMetrics: CampaignInsightMetrics;
  previousMetrics: CampaignInsightMetrics;
}

function shiftUtcDays(value: string, amount: number): string {
  const date = new Date(value + "T00:00:00.000Z");
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function makeDemoSnapshot(
  provider: CampaignInsightProvider,
  range: CampaignInsightDemoRange,
  metrics: CampaignInsightMetrics,
  fetchedAt: string,
): CampaignInsightSnapshot {
  return {
    provider,
    accountId: "synthetic-demo-account-" + provider,
    campaignId: "synthetic-demo-campaign-" + provider,
    campaignName: "Synthetic demo campaign",
    objective: "SALES",
    metrics,
    period: {
      since: range.since,
      until: range.until,
      timezone: "Asia/Kolkata",
      currency: "INR",
      attributionSetting: "synthetic-demo-attribution",
      source: {
        endpoint: "Local demo fixture — no provider API request",
        metricLevel: "campaign",
        apiVersion: "DEMO",
        attributionReportTime: provider === "metaAds" ? "conversion" : null,
      },
      freshness: "fresh",
      fetchedAt,
    },
    partial: false,
    limitations: ["Synthetic demo metrics only; these values are not provider-reported campaign results."],
  };
}

/**
 * Runs the same deterministic PRA-17 analyzer against synthetic demo snapshots.
 * The identifiers and source metadata are synthetic and never resolve to a provider resource.
 */
export function buildCampaignInsightDemoAnalysis(
  input: BuildCampaignInsightDemoAnalysisInput,
): CampaignInsightAnalysis {
  const start = new Date(input.range.since + "T00:00:00.000Z");
  const end = new Date(input.range.until + "T00:00:00.000Z");
  const dayCount = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  if (
    !Number.isFinite(start.getTime())
    || !Number.isFinite(end.getTime())
    || dayCount < 1
    || dayCount > 92
    || input.range.since > input.range.until
  ) {
    throw new Error("Demo analysis requires a valid reporting range of 1 to 92 days.");
  }

  const previousUntil = shiftUtcDays(input.range.since, -1);
  const previousSince = shiftUtcDays(previousUntil, -(dayCount - 1));
  const fetchedAt = new Date().toISOString();
  const current = makeDemoSnapshot(input.provider, input.range, input.currentMetrics, fetchedAt);
  const previous = makeDemoSnapshot(
    input.provider,
    { since: previousSince, until: previousUntil },
    input.previousMetrics,
    fetchedAt,
  );
  return analyzeCampaignPerformance(current, previous);
}
