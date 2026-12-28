import type { GoogleCampaignAttributionContext } from "./campaign-insights.google-attribution.js";

export type CampaignInsightProvider = "googleAds" | "metaAds";
export type CampaignInsightMetricName =
  | "spend"
  | "impressions"
  | "reach"
  | "frequency"
  | "clicks"
  | "linkClicks"
  | "ctr"
  | "cpm"
  | "cpc"
  | "conversions"
  | "conversionValue"
  | "cpa"
  | "roas";

export interface CampaignInsightMetrics {
  spend: number | null;
  impressions: number | null;
  reach: number | null;
  frequency: number | null;
  clicks: number | null;
  linkClicks: number | null;
  ctr: number | null;
  cpm: number | null;
  cpc: number | null;
  conversions: number | null;
  conversionValue: number | null;
  /** Same account currency as spend. */
  cpa: number | null;
  /** Conversion value divided by spend; currency cancels only within this account. */
  roas: number | null;
}

export interface CampaignInsightTrendPoint {
  date: string;
  metrics: CampaignInsightMetrics;
}

export interface CampaignInsightPeriod {
  since: string;
  until: string;
  timezone: string | null;
  currency: string | null;
  attributionSetting: string | null;
  source: {
    endpoint: string;
    metricLevel: "campaign";
    apiVersion: string;
    attributionReportTime: string | null;
  };
  freshness: "fresh" | "partial";
  fetchedAt: string;
}

export interface CampaignInsightSnapshot {
  provider: CampaignInsightProvider;
  accountId: string;
  campaignId: string;
  campaignName: string;
  objective: string | null;
  metrics: CampaignInsightMetrics;
  /** Daily provider values; missing provider days stay null rather than becoming zero. */
  trend?: CampaignInsightTrendPoint[];
  period: CampaignInsightPeriod;
  /** Current conversion-action settings and evidence collected for Google Ads attribution. */
  attributionContext?: GoogleCampaignAttributionContext;
  /** True when the provider response was truncated, delayed, or incomplete. */
  partial: boolean;
  limitations: string[];
}

export type CampaignInsightCategory =
  | "performance_change"
  | "measurement_quality"
  | "efficiency"
  | "opportunity";

export type CampaignInsightActionType =
  | "review_campaign"
  | "review_creative"
  | "review_landing_experience"
  | "verify_measurement";

export interface CampaignInsightEvidence {
  id: string;
  provider: CampaignInsightProvider;
  accountId: string;
  campaignId: string;
  metric: CampaignInsightMetricName;
  currentValue: number;
  previousValue: number;
  changePercent: number;
  currentPeriod: CampaignInsightPeriod;
  previousPeriod: CampaignInsightPeriod;
}

export interface CampaignInsightFinding {
  id: string;
  category: CampaignInsightCategory;
  title: string;
  summary: string;
  priority: "low" | "medium" | "high";
  confidence: "high" | "moderate" | "inconclusive";
  evidence: CampaignInsightEvidence[];
  limitation: string | null;
}

export interface CampaignOptimizationRecommendation {
  id: string;
  provider: CampaignInsightProvider;
  accountId: string;
  campaignId: string;
  category: CampaignInsightCategory;
  priority: "low" | "medium" | "high";
  title: string;
  rationale: string;
  proposedAction: {
    type: CampaignInsightActionType;
    description: string;
  };
  evidenceIds: string[];
  reportingPeriod: CampaignInsightPeriod;
  confidence: "high" | "moderate" | "inconclusive";
  limitations: string[];
  status: "suggested";
  advisoryOnly: true;
}

export interface CampaignInsightAnalysis {
  campaign: Pick<CampaignInsightSnapshot, "provider" | "accountId" | "campaignId" | "campaignName" | "objective">;
  current: CampaignInsightSnapshot;
  previous: CampaignInsightSnapshot;
  findings: CampaignInsightFinding[];
  recommendations: CampaignOptimizationRecommendation[];
  coverage: {
    complete: boolean;
    reasons: string[];
  };
}

const MIN_IMPRESSIONS_FOR_RATE_INSIGHT = 1_000;
const MIN_CLICKS_FOR_EFFICIENCY_INSIGHT = 30;
const MIN_CONVERSIONS_FOR_CONVERSION_INSIGHT = 5;
const MATERIAL_CHANGE_PERCENT = 20;

function finiteOrNull(value: number | null): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function validPeriod(period: CampaignInsightPeriod): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(period.since)
    && /^\d{4}-\d{2}-\d{2}$/.test(period.until)
    && period.since <= period.until;
}

function sameReportingContext(current: CampaignInsightSnapshot, previous: CampaignInsightSnapshot): boolean {
  return current.provider === previous.provider
    && current.accountId === previous.accountId
    && current.campaignId === previous.campaignId
    && current.period.currency?.toUpperCase() === previous.period.currency?.toUpperCase()
    && current.period.timezone === previous.period.timezone;
}

function makeEvidence(
  current: CampaignInsightSnapshot,
  previous: CampaignInsightSnapshot,
  metric: CampaignInsightMetricName,
  currentValue: number,
  previousValue: number,
): CampaignInsightEvidence {
  const changePercent = previousValue === 0
    ? 0
    : ((currentValue - previousValue) / Math.abs(previousValue)) * 100;
  return {
    id: `evidence-${current.provider}-${current.campaignId}-${metric}-${current.period.since}-${current.period.until}`,
    provider: current.provider,
    accountId: current.accountId,
    campaignId: current.campaignId,
    metric,
    currentValue,
    previousValue,
    changePercent: Math.round(changePercent * 100) / 100,
    currentPeriod: current.period,
    previousPeriod: previous.period,
  };
}

function changedMaterially(evidence: CampaignInsightEvidence): boolean {
  return Math.abs(evidence.changePercent) >= MATERIAL_CHANGE_PERCENT;
}

function makeFinding(input: Omit<CampaignInsightFinding, "id">): CampaignInsightFinding {
  const evidenceKey = input.evidence.map((item) => item.id).sort().join("|");
  return {
    ...input,
    id: `finding-${evidenceKey || input.category}`,
  };
}

function recommendationFor(
  current: CampaignInsightSnapshot,
  finding: CampaignInsightFinding,
  action: CampaignOptimizationRecommendation["proposedAction"],
): CampaignOptimizationRecommendation {
  return {
    id: `recommendation-${finding.id}`,
    provider: current.provider,
    accountId: current.accountId,
    campaignId: current.campaignId,
    category: finding.category,
    priority: finding.priority,
    title: finding.title,
    rationale: finding.summary,
    proposedAction: action,
    evidenceIds: finding.evidence.map((item) => item.id),
    reportingPeriod: current.period,
    confidence: finding.confidence,
    limitations: [
      ...(finding.limitation ? [finding.limitation] : []),
      "This is advisory guidance. No provider setting or live campaign will be changed automatically.",
    ],
    status: "suggested",
    advisoryOnly: true,
  };
}

/**
 * Produces deterministic, evidence-linked insights from provider snapshots.
 * It intentionally does not infer causes, benchmarks, audience traits or budget changes.
 */
export function analyzeCampaignPerformance(
  current: CampaignInsightSnapshot,
  previous: CampaignInsightSnapshot,
): CampaignInsightAnalysis {
  if (!sameReportingContext(current, previous)) {
    throw new Error("Campaign insight snapshots must use the same provider, account, campaign, currency, timezone and attribution context.");
  }
  if (!validPeriod(current.period) || !validPeriod(previous.period)) {
    throw new Error("Campaign insight snapshots must contain valid ISO reporting periods.");
  }
  if (current.period.since <= previous.period.until) {
    throw new Error("The current and comparison reporting periods must not overlap.");
  }

  const findings: CampaignInsightFinding[] = [];
  const recommendations: CampaignOptimizationRecommendation[] = [];
  const reasons = [
    ...(current.partial ? ["Current-period provider data is partial or truncated."] : []),
    ...(previous.partial ? ["Comparison-period provider data is partial or truncated."] : []),
  ];
  const metricPairs: Array<[CampaignInsightMetricName, number | null, number | null]> = [
    ["spend", finiteOrNull(current.metrics.spend), finiteOrNull(previous.metrics.spend)],
    ["impressions", finiteOrNull(current.metrics.impressions), finiteOrNull(previous.metrics.impressions)],
    ["reach", finiteOrNull(current.metrics.reach), finiteOrNull(previous.metrics.reach)],
    ["frequency", finiteOrNull(current.metrics.frequency), finiteOrNull(previous.metrics.frequency)],
    ["clicks", finiteOrNull(current.metrics.clicks), finiteOrNull(previous.metrics.clicks)],
    ["linkClicks", finiteOrNull(current.metrics.linkClicks), finiteOrNull(previous.metrics.linkClicks)],
    ["ctr", finiteOrNull(current.metrics.ctr), finiteOrNull(previous.metrics.ctr)],
    ["cpm", finiteOrNull(current.metrics.cpm), finiteOrNull(previous.metrics.cpm)],
    ["cpc", finiteOrNull(current.metrics.cpc), finiteOrNull(previous.metrics.cpc)],
    ["conversions", finiteOrNull(current.metrics.conversions), finiteOrNull(previous.metrics.conversions)],
    ["conversionValue", finiteOrNull(current.metrics.conversionValue), finiteOrNull(previous.metrics.conversionValue)],
    ["cpa", finiteOrNull(current.metrics.cpa), finiteOrNull(previous.metrics.cpa)],
    ["roas", finiteOrNull(current.metrics.roas), finiteOrNull(previous.metrics.roas)],
  ];

  const evidenceByMetric = new Map<CampaignInsightMetricName, CampaignInsightEvidence>();
  for (const [metric, currentValue, previousValue] of metricPairs) {
    if (currentValue === null || previousValue === null || previousValue === 0) continue;
    evidenceByMetric.set(metric, makeEvidence(current, previous, metric, currentValue, previousValue));
  }

  const missingCoreMetrics = [
    ["spend", finiteOrNull(current.metrics.spend), finiteOrNull(previous.metrics.spend)],
    ["impressions", finiteOrNull(current.metrics.impressions), finiteOrNull(previous.metrics.impressions)],
    ["clicks", finiteOrNull(current.metrics.clicks), finiteOrNull(previous.metrics.clicks)],
  ].filter(([, currentValue, previousValue]) => currentValue === null || previousValue === null);
  if (missingCoreMetrics.length > 0) {
    reasons.push(
      "Core campaign metrics are unavailable for one or both periods: "
      + missingCoreMetrics.map(([metric]) => metric).join(", ")
      + ". Missing values were not interpreted as zero.",
    );
  }

  const currentImpressions = finiteOrNull(current.metrics.impressions);
  const previousImpressions = finiteOrNull(previous.metrics.impressions);
  const currentClicks = finiteOrNull(current.metrics.clicks);
  const previousClicks = finiteOrNull(previous.metrics.clicks);
  const currentConversions = finiteOrNull(current.metrics.conversions);
  const previousConversions = finiteOrNull(previous.metrics.conversions);

  const comparableDateContext = Boolean(current.period.timezone && previous.period.timezone);
  const comparableConversionContext = comparableDateContext
    && Boolean(current.period.currency && previous.period.currency)
    && Boolean(current.period.attributionSetting && previous.period.attributionSetting)
    && current.period.attributionSetting === previous.period.attributionSetting
    && current.period.source.attributionReportTime === previous.period.source.attributionReportTime;

  const ctrEvidence = evidenceByMetric.get("ctr");
  if (
    ctrEvidence
    && changedMaterially(ctrEvidence)
    && currentImpressions !== null
    && previousImpressions !== null
    && currentImpressions >= MIN_IMPRESSIONS_FOR_RATE_INSIGHT
    && previousImpressions >= MIN_IMPRESSIONS_FOR_RATE_INSIGHT
    && comparableDateContext
    && !current.partial
    && !previous.partial
  ) {
    const decreased = ctrEvidence.changePercent < 0;
    const finding = makeFinding({
      category: "performance_change",
      title: decreased ? "Click-through rate decreased materially" : "Click-through rate increased materially",
      summary: `CTR changed by ${ctrEvidence.changePercent.toFixed(1)}% between the two reporting periods. This is a measured change, not proof of its cause.`,
      priority: decreased ? "medium" : "low",
      confidence: "moderate",
      evidence: [ctrEvidence],
      limitation: "CTR alone cannot identify whether the change came from creative, audience, placement, competition or seasonality.",
    });
    findings.push(finding);
    if (decreased) {
      recommendations.push(recommendationFor(current, finding, {
        type: "review_creative",
        description: "Review the delivered ads and creative variants for this campaign before making any change.",
      }));
    }
  }

  const cpaEvidence = evidenceByMetric.get("cpa");
  if (
    cpaEvidence
    && cpaEvidence.changePercent >= MATERIAL_CHANGE_PERCENT
    && currentConversions !== null
    && previousConversions !== null
    && currentConversions >= MIN_CONVERSIONS_FOR_CONVERSION_INSIGHT
    && previousConversions >= MIN_CONVERSIONS_FOR_CONVERSION_INSIGHT
    && comparableConversionContext
    && !current.partial
    && !previous.partial
  ) {
    const finding = makeFinding({
      category: "efficiency",
      title: "Cost per conversion increased materially",
      summary: `CPA increased by ${cpaEvidence.changePercent.toFixed(1)}% between comparable reporting periods.`,
      priority: "high",
      confidence: "moderate",
      evidence: [cpaEvidence],
      limitation: "This change does not establish why CPA increased. Confirm conversion tracking, attribution and campaign changes before acting.",
    });
    findings.push(finding);
    recommendations.push(recommendationFor(current, finding, {
      type: "review_campaign",
      description: "Review campaign delivery, bidding and conversion measurement; do not change spend or settings automatically.",
    }));
  }

  const roasEvidence = evidenceByMetric.get("roas");
  if (
    roasEvidence
    && roasEvidence.changePercent <= -MATERIAL_CHANGE_PERCENT
    && currentConversions !== null
    && previousConversions !== null
    && currentConversions >= MIN_CONVERSIONS_FOR_CONVERSION_INSIGHT
    && previousConversions >= MIN_CONVERSIONS_FOR_CONVERSION_INSIGHT
    && comparableConversionContext
    && !current.partial
    && !previous.partial
  ) {
    const finding = makeFinding({
      category: "efficiency",
      title: "Return on ad spend decreased materially",
      summary: `ROAS decreased by ${Math.abs(roasEvidence.changePercent).toFixed(1)}% between comparable reporting periods.`,
      priority: "high",
      confidence: "moderate",
      evidence: [roasEvidence],
      limitation: "ROAS depends on provider-attributed conversion value and is not directly comparable across platforms or different attribution settings.",
    });
    findings.push(finding);
    recommendations.push(recommendationFor(current, finding, {
      type: "verify_measurement",
      description: "Verify conversion-value accuracy and attribution settings, then inspect the campaign's delivery mix.",
    }));
  }

  if (currentImpressions === null || previousImpressions === null || currentClicks === null || previousClicks === null) {
    findings.push(makeFinding({
      category: "measurement_quality",
      title: "Insufficient metrics for a complete performance comparison",
      summary: "One or more core metrics are unavailable in the provider response; missing values were not treated as zero.",
      priority: "low",
      confidence: "inconclusive",
      evidence: [],
      limitation: "Refresh reporting or verify provider permissions and supported metric fields.",
    }));
  } else if (
    (currentImpressions < MIN_IMPRESSIONS_FOR_RATE_INSIGHT || previousImpressions < MIN_IMPRESSIONS_FOR_RATE_INSIGHT)
    || (currentClicks < MIN_CLICKS_FOR_EFFICIENCY_INSIGHT || previousClicks < MIN_CLICKS_FOR_EFFICIENCY_INSIGHT)
  ) {
    reasons.push("The reporting sample is below the internal minimum for rate and efficiency recommendations.");
  }

  if (current.period.currency === null || previous.period.currency === null) {
    reasons.push("Account currency is unavailable; monetary comparisons are withheld.");
  }
  if (current.period.timezone === null || previous.period.timezone === null) {
    reasons.push("Reporting timezone is unavailable; date-boundary comparability cannot be fully verified.");
  }
  if (current.period.attributionSetting !== previous.period.attributionSetting) {
    reasons.push("Attribution settings differ; conversion efficiency comparisons are not valid.");
  }
  if (current.period.attributionSetting === null || previous.period.attributionSetting === null) {
    reasons.push("Attribution configuration is not fully resolved; conversion-efficiency comparisons are withheld.");
  }
  if (current.period.source.attributionReportTime !== previous.period.source.attributionReportTime) {
    reasons.push("Attribution report-time modes differ; conversion-efficiency comparisons are withheld.");
  }

  const coverageReasons = [...new Set([
    ...reasons,
    ...current.limitations,
    ...previous.limitations,
  ])];
  const complete = reasons.length === 0 && !current.partial && !previous.partial;
  const snapshotForOutput = (snapshot: CampaignInsightSnapshot): CampaignInsightSnapshot => {
    if (comparableConversionContext) return snapshot;
    return {
      ...snapshot,
      metrics: { ...snapshot.metrics, cpa: null, roas: null },
      trend: snapshot.trend?.map((point) => ({
        ...point,
        metrics: { ...point.metrics, cpa: null, roas: null },
      })),
    };
  };
  return {
    campaign: {
      provider: current.provider,
      accountId: current.accountId,
      campaignId: current.campaignId,
      campaignName: current.campaignName,
      objective: current.objective,
    },
    current: snapshotForOutput(current),
    previous: snapshotForOutput(previous),
    findings,
    recommendations,
    coverage: { complete, reasons: coverageReasons },
  };
}
