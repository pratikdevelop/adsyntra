import { buildCampaignInsightMetrics, withholdConversionEfficiency } from "./campaign-insights.metrics.js";
import type { CampaignInsightActionType, CampaignInsightMetrics, CampaignInsightPeriod, CampaignInsightProvider } from "./campaign-insights.analysis.js";

type JsonRecord = Record<string, unknown>;
type EntityLevel = "adSet" | "ad" | "assetGroup";
type MetricKey = keyof CampaignInsightMetrics;

export interface CampaignEntityPerformanceRow {
  id: string;
  name: string;
  level: EntityLevel;
  metrics: CampaignInsightMetrics;
  previousMetrics: CampaignInsightMetrics;
  changes: Partial<Record<MetricKey, number | null>>;
  rank: number | null;
  isBest: boolean;
}

export interface CampaignEntityRecommendation {
  id: string;
  provider: CampaignInsightProvider;
  accountId: string | null;
  campaignId: string | null;
  sourceEndpoint: string | null;
  reportingPeriod: CampaignInsightPeriod | null;
  freshness: "fresh" | "partial" | "unknown";
  sampleSufficiency: "sufficient" | "inconclusive";
  status: "suggested";
  evidence: Array<{
    metric: MetricKey;
    currentValue: number;
    comparisonValue: number | null;
    changePercent: number | null;
  }>;
  proposedAction: {
    type: CampaignInsightActionType;
    description: string;
  };
  level: EntityLevel;
  entityId: string;
  entityName: string;
  category: "creative" | "efficiency" | "delivery" | "measurement";
  priority: "low" | "medium" | "high";
  title: string;
  rationale: string;
  recommendedAction: string;
  metric: MetricKey;
  currentValue: number;
  comparisonValue: number | null;
  confidence: "moderate" | "inconclusive";
  limitations: string[];
  advisoryOnly: true;
}

type CampaignEntityRecommendationDraft = Omit<
  CampaignEntityRecommendation,
  | "provider"
  | "accountId"
  | "campaignId"
  | "sourceEndpoint"
  | "reportingPeriod"
  | "freshness"
  | "sampleSufficiency"
  | "status"
  | "evidence"
  | "proposedAction"
>;

export interface CampaignHierarchyAnalysis {
  rankingMetric: MetricKey;
  rankingLabel: string;
  adSets: CampaignEntityPerformanceRow[];
  ads: CampaignEntityPerformanceRow[];
  assetGroups: CampaignEntityPerformanceRow[];
  bestAdSet: CampaignEntityPerformanceRow | null;
  bestAd: CampaignEntityPerformanceRow | null;
  bestAssetGroup: CampaignEntityPerformanceRow | null;
  recommendations: CampaignEntityRecommendation[];
  limitations: string[];
}

interface BuildInput {
  provider: CampaignInsightProvider;
  objective: string | null;
  campaignMetrics: CampaignInsightMetrics;
  currentAdSetRows: JsonRecord[];
  previousAdSetRows: JsonRecord[];
  currentAdRows: JsonRecord[];
  previousAdRows: JsonRecord[];
  currentAssetGroupRows?: JsonRecord[];
  previousAssetGroupRows?: JsonRecord[];
  currentPartial: boolean;
  previousPartial: boolean;
  /** False when provider attribution settings cannot be verified as comparable. */
  conversionMetricsComparable?: boolean;
  limitations?: string[];
  scope?: {
    accountId: string;
    campaignId: string;
    reportingPeriod: CampaignInsightPeriod;
  };
  sourceEndpoint?: string;
}

const METRIC_KEYS: MetricKey[] = [
  "spend", "impressions", "reach", "frequency", "clicks", "linkClicks",
  "ctr", "cpm", "cpc", "conversions", "conversionValue", "cpa", "roas",
];

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : {};
}

function readPath(value: unknown, path: string[]): unknown {
  let current: unknown = value;
  for (const key of path) current = asRecord(current)[key];
  return current;
}

function textValue(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const result = String(value).trim();
  return result || null;
}

function identity(row: JsonRecord, provider: CampaignInsightProvider, level: EntityLevel): { id: string | null; name: string | null } {
  if (provider === "googleAds") {
    if (level === "assetGroup") {
      return {
        id: textValue(readPath(row, ["assetGroup", "id"])),
        name: textValue(readPath(row, ["assetGroup", "name"])),
      };
    }
    if (level === "adSet") {
      return {
        id: textValue(readPath(row, ["adGroup", "id"])),
        name: textValue(readPath(row, ["adGroup", "name"])),
      };
    }
    return {
      id: textValue(readPath(row, ["adGroupAd", "ad", "id"])),
      name: textValue(readPath(row, ["adGroupAd", "ad", "name"]))
        ?? textValue(readPath(row, ["adGroup", "name"])),
    };
  }
  if (level === "assetGroup") return { id: null, name: null };
  return level === "adSet"
    ? { id: textValue(row.adset_id), name: textValue(row.adset_name) }
    : { id: textValue(row.ad_id), name: textValue(row.ad_name) };
}

function emptyMetrics(provider: CampaignInsightProvider): CampaignInsightMetrics {
  return buildCampaignInsightMetrics([], provider);
}

function groupedRows(
  rows: JsonRecord[],
  provider: CampaignInsightProvider,
  level: EntityLevel,
): Map<string, { name: string; rows: JsonRecord[] }> {
  const groups = new Map<string, { name: string; rows: JsonRecord[] }>();
  for (const row of rows) {
    const key = identity(row, provider, level);
    if (!key.id) continue;
    const group = groups.get(key.id) ?? {
      name: key.name ?? (level === "adSet" ? "Unnamed ad group / ad set" : level === "assetGroup" ? "Unnamed asset group" : "Unnamed ad"),
      rows: [],
    };
    if (key.name) group.name = key.name;
    group.rows.push(row);
    groups.set(key.id, group);
  }
  return groups;
}

function percentChange(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 10000) / 100;
}

function metricLabel(metric: MetricKey): string {
  const labels: Record<MetricKey, string> = {
    spend: "Spend", impressions: "Impressions", reach: "Reach", frequency: "Frequency",
    clicks: "Clicks", linkClicks: "Link clicks", ctr: "CTR", cpm: "CPM", cpc: "CPC",
    conversions: "Conversions", conversionValue: "Conversion value", cpa: "Cost per conversion", roas: "ROAS",
  };
  return labels[metric];
}

function selectRankingMetric(
  provider: CampaignInsightProvider,
  objective: string | null,
  campaign: CampaignInsightMetrics,
): MetricKey {
  const normalizedObjective = (objective ?? "").toUpperCase();
  if (/AWARENESS|REACH|BRAND/.test(normalizedObjective)) {
    return provider === "metaAds" && campaign.reach !== null ? "reach" : "impressions";
  }
  if (/TRAFFIC|LINK_CLICKS|CLICK|ENGAGEMENT|VIDEO_VIEWS/.test(normalizedObjective)) {
    if (provider === "metaAds" && campaign.linkClicks !== null) return "linkClicks";
    if (campaign.clicks !== null) return "clicks";
    return "impressions";
  }
  // Avoid declaring a winner from a tiny conversion sample.
  if ((campaign.conversions ?? 0) >= 5 && campaign.conversionValue !== null && campaign.roas !== null) return "roas";
  if ((campaign.conversions ?? 0) >= 5) return "conversions";
  if (provider === "metaAds" && campaign.linkClicks !== null) return "linkClicks";
  if (campaign.clicks !== null) return "clicks";
  return "impressions";
}

function buildLevelRows(
  provider: CampaignInsightProvider,
  level: EntityLevel,
  currentRows: JsonRecord[],
  previousRows: JsonRecord[],
  rankingMetric: MetricKey,
  conversionMetricsComparable: boolean,
): CampaignEntityPerformanceRow[] {
  const currentGroups = groupedRows(currentRows, provider, level);
  const previousGroups = groupedRows(previousRows, provider, level);
  const ids = new Set([...currentGroups.keys(), ...previousGroups.keys()]);
  const rows: CampaignEntityPerformanceRow[] = [];

  for (const id of ids) {
    const currentGroup = currentGroups.get(id);
    const previousGroup = previousGroups.get(id);
    const currentMetricsRaw = currentGroup
      ? buildCampaignInsightMetrics(currentGroup.rows, provider, provider === "metaAds" ? currentGroup.rows[0] ?? null : null)
      : emptyMetrics(provider);
    const previousMetricsRaw = previousGroup
      ? buildCampaignInsightMetrics(previousGroup.rows, provider, provider === "metaAds" ? previousGroup.rows[0] ?? null : null)
      : emptyMetrics(provider);
    const currentMetrics = conversionMetricsComparable
      ? currentMetricsRaw
      : withholdConversionEfficiency(currentMetricsRaw);
    const previousMetrics = conversionMetricsComparable
      ? previousMetricsRaw
      : withholdConversionEfficiency(previousMetricsRaw);
    const changes: Partial<Record<MetricKey, number | null>> = {};
    for (const metric of METRIC_KEYS) changes[metric] = percentChange(currentMetrics[metric], previousMetrics[metric]);
    rows.push({
      id,
      name: currentGroup?.name ?? previousGroup?.name ?? (level === "adSet" ? "Unnamed ad group / ad set" : level === "assetGroup" ? "Unnamed asset group" : "Unnamed ad"),
      level,
      metrics: currentMetrics,
      previousMetrics,
      changes,
      rank: null,
      isBest: false,
    });
  }

  const ranked = rows
    .filter((row) => row.metrics[rankingMetric] !== null && (row.metrics[rankingMetric] ?? 0) > 0)
    .sort((a, b) => {
      const difference = (b.metrics[rankingMetric] ?? 0) - (a.metrics[rankingMetric] ?? 0);
      if (difference !== 0) return difference;
      return (a.metrics.cpa ?? Number.POSITIVE_INFINITY) - (b.metrics.cpa ?? Number.POSITIVE_INFINITY);
    });
  const rankById = new Map(ranked.map((row, index) => [row.id, index + 1]));
  return rows
    .map((row) => ({ ...row, rank: rankById.get(row.id) ?? null, isBest: rankById.get(row.id) === 1 }))
    .sort((a, b) => (a.rank ?? Number.POSITIVE_INFINITY) - (b.rank ?? Number.POSITIVE_INFINITY)
      || (b.metrics.impressions ?? 0) - (a.metrics.impressions ?? 0));
}

function recommendation(
  level: EntityLevel,
  row: CampaignEntityPerformanceRow,
  category: CampaignEntityRecommendation["category"],
  priority: CampaignEntityRecommendation["priority"],
  title: string,
  rationale: string,
  recommendedAction: string,
  metric: MetricKey,
  comparisonValue: number | null,
  confidence: CampaignEntityRecommendation["confidence"] = "moderate",
): CampaignEntityRecommendationDraft {
  return {
    id: level + "-" + row.id + "-" + metric + "-" + title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    level,
    entityId: row.id,
    entityName: row.name,
    category,
    priority,
    title,
    rationale,
    recommendedAction,
    metric,
    currentValue: row.metrics[metric] ?? 0,
    comparisonValue,
    confidence,
    limitations: [
      "This recommendation is based on measured performance totals. It does not prove the cause of the result.",
      "No targeting, bidding, budget, creative or delivery setting is changed automatically.",
    ],
    advisoryOnly: true,
  };
}

function buildRecommendations(input: {
  provider: CampaignInsightProvider;
  rows: CampaignEntityPerformanceRow[];
  level: EntityLevel;
  campaign: CampaignInsightMetrics;
  partial: boolean;
  conversionMetricsComparable: boolean;
  scope?: BuildInput["scope"];
  sourceEndpoint?: string;
}): CampaignEntityRecommendation[] {
  if (input.partial) return [];
  const result: CampaignEntityRecommendationDraft[] = [];
  const campaignCtr = input.campaign.ctr;
  const campaignCpa = input.campaign.cpa;
  const campaignSpend = input.campaign.spend ?? 0;

  for (const row of input.rows) {
    const metrics = row.metrics;
    const hasVolume = (metrics.impressions ?? 0) >= 1_000;

    if (hasVolume && campaignCtr !== null && campaignCtr > 0 && metrics.ctr !== null && metrics.ctr < campaignCtr * 0.7) {
      result.push(recommendation(
        input.level, row, "creative", "medium", "Below-campaign click-through rate",
        row.name + " has a " + metrics.ctr.toFixed(2) + "% CTR versus " + campaignCtr.toFixed(2) + "% for the campaign, with at least 1,000 impressions. This indicates weaker click response, not the reason for it.",
        "Review the ad message, offer, visual or format, and its relevance to the selected audience. Test one creative change at a time and compare after a meaningful sample.",
        "ctr", campaignCtr,
      ));
    }

    if (input.conversionMetricsComparable && metrics.conversions !== null && metrics.conversions >= 3 && metrics.cpa !== null && campaignCpa !== null && campaignCpa > 0 && metrics.cpa >= campaignCpa * 1.5) {
      result.push(recommendation(
        input.level, row, "efficiency", "high", "Cost per conversion is well above the campaign average",
        row.name + " reports a cost per conversion of " + metrics.cpa.toFixed(2) + ", compared with " + campaignCpa.toFixed(2) + " for the campaign, across at least three conversions.",
        "Review audience or search-term relevance, placement mix, creative promise and landing-page consistency. Compare the segment's conversion quality before reducing or reallocating spend.",
        "cpa", campaignCpa,
      ));
    }

    if (input.conversionMetricsComparable && campaignSpend > 0 && metrics.spend !== null && metrics.spend >= campaignSpend * 0.1 && (metrics.clicks ?? 0) >= 30 && metrics.conversions === 0) {
      result.push(recommendation(
        input.level, row, "measurement", "high", "Spend and clicks without recorded conversions",
        row.name + " accounts for at least 10% of campaign spend and has at least 30 clicks, but no conversions are reported for this period.",
        "First verify the conversion event, attribution window and landing-page flow. Then inspect traffic relevance and page completion before changing bids or budget.",
        "clicks", null, "inconclusive",
      ));
    }

    if (input.provider === "metaAds" && metrics.frequency !== null && metrics.frequency >= 2.5 && campaignCtr !== null && metrics.ctr !== null && metrics.ctr < campaignCtr * 0.8) {
      result.push(recommendation(
        input.level, row, "delivery", "medium", "High frequency with weaker click response",
        row.name + " has frequency " + metrics.frequency.toFixed(2) + " and CTR below 80% of the campaign average. This can be a sign of audience saturation, but does not establish creative fatigue.",
        "Review audience size, placement distribution and recent creative performance. Consider a fresh creative test or audience expansion only after checking reach and conversion quality.",
        "frequency", null, "inconclusive",
      ));
    }

    if (metrics.cpc !== null && input.campaign.cpc !== null && input.campaign.cpc > 0 && metrics.cpc >= input.campaign.cpc * 1.5 && (metrics.clicks ?? 0) >= 30) {
      result.push(recommendation(
        input.level, row, "efficiency", "medium", "Cost per click is above the campaign average",
        row.name + " has a CPC of " + metrics.cpc.toFixed(2) + ", at least 50% above the campaign average of " + input.campaign.cpc.toFixed(2) + ".",
        "Review search terms or audience relevance, placement mix and message-to-landing-page match. Check conversion quality before changing bids or delivery settings.",
        "cpc", input.campaign.cpc,
      ));
    }

    if (input.conversionMetricsComparable && metrics.roas !== null && input.campaign.roas !== null && input.campaign.roas > 0 && metrics.roas <= input.campaign.roas * 0.7 && (metrics.conversions ?? 0) >= 3) {
      result.push(recommendation(
        input.level, row, "efficiency", "high", "Return on ad spend is below the campaign average",
        row.name + " reports " + metrics.roas.toFixed(2) + "x ROAS versus " + input.campaign.roas.toFixed(2) + "x for the campaign, across at least three conversions.",
        "Check conversion value quality, traffic intent, offer, product availability and landing-page completion. Compare margin and conversion quality before considering any spend change.",
        "roas", input.campaign.roas,
      ));
    }

    if (input.conversionMetricsComparable && metrics.roas !== null && input.campaign.roas !== null && input.campaign.roas > 0 && metrics.roas >= input.campaign.roas * 1.25 && (metrics.conversions ?? 0) >= 5) {
      result.push(recommendation(
        input.level, row, "efficiency", "medium", "Potential scaling candidate",
        row.name + " reports " + metrics.roas.toFixed(2) + "x ROAS versus " + input.campaign.roas.toFixed(2) + "x for the campaign, with at least five conversions. This is a candidate for review, not an automatic budget recommendation.",
        "Validate profit margin, inventory or lead capacity, conversion quality and audience saturation. Consider a controlled test only after those checks; do not scale solely from ROAS.",
        "roas", input.campaign.roas,
      ));
    }

    const currentConversionRate = input.conversionMetricsComparable && metrics.clicks !== null && metrics.clicks > 0 && metrics.conversions !== null ? metrics.conversions / metrics.clicks * 100 : null;
    const campaignConversionRate = input.conversionMetricsComparable && input.campaign.clicks !== null && input.campaign.clicks > 0 && input.campaign.conversions !== null ? input.campaign.conversions / input.campaign.clicks * 100 : null;
    if (currentConversionRate !== null && campaignConversionRate !== null && campaignConversionRate > 0 && currentConversionRate < campaignConversionRate * 0.7 && (metrics.clicks ?? 0) >= 30 && (metrics.conversions ?? 0) >= 2) {
      result.push(recommendation(
        input.level, row, "delivery", "medium", "Click-to-conversion rate is below the campaign average",
        row.name + " converts " + currentConversionRate.toFixed(2) + "% of clicks compared with " + campaignConversionRate.toFixed(2) + "% for the campaign.",
        "Review traffic intent, targeting or keyword relevance, offer clarity and the landing-page or form experience. Confirm conversion tracking before making delivery changes.",
        "conversions", input.campaign.conversions,
      ));
    }
    const ctrChange = row.changes.ctr;
    if (ctrChange !== null && ctrChange <= -25 && (metrics.impressions ?? 0) >= 500 && (row.previousMetrics.impressions ?? 0) >= 500) {
      result.push(recommendation(
        input.level, row, "creative", "medium", "CTR dropped versus the previous period",
        row.name + " CTR is down " + Math.abs(ctrChange).toFixed(1) + "% from the previous equal-length period, with at least 500 impressions in each period.",
        "Compare the current and previous creative, message and placement mix. Refresh only the weak variant after checking whether the audience and campaign objective stayed comparable.",
        "ctr", row.previousMetrics.ctr,
      ));
    }
  }
  const sourceEndpoint = input.sourceEndpoint ?? (input.provider === "googleAds"
    ? "Google Ads API GoogleAdsService.Search (entity-level reporting)"
    : "Meta Marketing API Insights (level=adset/ad)");
  return result.map((item) => ({
    ...item,
    provider: input.provider,
    accountId: input.scope?.accountId ?? null,
    campaignId: input.scope?.campaignId ?? null,
    sourceEndpoint,
    reportingPeriod: input.scope?.reportingPeriod ?? null,
    freshness: input.scope?.reportingPeriod.freshness ?? "unknown",
    sampleSufficiency: item.confidence === "inconclusive" ? "inconclusive" : "sufficient",
    status: "suggested" as const,
    evidence: [{
      metric: item.metric,
      currentValue: item.currentValue,
      comparisonValue: item.comparisonValue,
      changePercent: rowChangeForRecommendation(input.rows, item.entityId, item.metric),
    }],
    proposedAction: {
      type: item.category === "measurement"
        ? "verify_measurement" as const
        : item.category === "creative"
          ? "review_creative" as const
          : "review_campaign" as const,
      description: item.recommendedAction,
    },
  }));
}

function rowChangeForRecommendation(
  rows: CampaignEntityPerformanceRow[],
  entityId: string,
  metric: MetricKey,
): number | null {
  return rows.find((row) => row.id === entityId)?.changes[metric] ?? null;
}

/** Builds campaign-local ad group/ad set and individual-ad performance rankings and recommendations. */
export function buildCampaignHierarchyAnalysis(input: BuildInput): CampaignHierarchyAnalysis {
  const conversionMetricsComparable = input.conversionMetricsComparable !== false;
  const campaignMetrics = conversionMetricsComparable
    ? input.campaignMetrics
    : withholdConversionEfficiency(input.campaignMetrics);
  const rankingMetric = selectRankingMetric(input.provider, input.objective, campaignMetrics);
  const adSets = buildLevelRows(input.provider, "adSet", input.currentAdSetRows, input.previousAdSetRows, rankingMetric, conversionMetricsComparable);
  const ads = buildLevelRows(input.provider, "ad", input.currentAdRows, input.previousAdRows, rankingMetric, conversionMetricsComparable);
  const assetGroups = buildLevelRows(input.provider, "assetGroup", input.currentAssetGroupRows ?? [], input.previousAssetGroupRows ?? [], rankingMetric, conversionMetricsComparable);
  const limitations = [...(input.limitations ?? [])];

  if (input.currentPartial || input.previousPartial) {
    limitations.push("One or both hierarchy reporting periods are partial; performance rankings are indicative and optimization recommendations are withheld.");
  }
  if (adSets.length === 0) limitations.push("No ad group / ad set performance rows were returned for this campaign and reporting period.");
  if (ads.length === 0) limitations.push("No individual ad performance rows were returned for this campaign and reporting period.");
  if (assetGroups.length === 0 && input.provider === "googleAds" && /PERFORMANCE_MAX/.test((input.objective ?? "").toUpperCase())) limitations.push("No Google Performance Max asset-group performance rows were returned for this campaign and reporting period.");
  if (input.conversionMetricsComparable === false) limitations.push("Conversion-based ad, ad-group and asset-group recommendations are withheld because attribution settings are not verified as comparable.");
  if (input.provider === "googleAds" && /PERFORMANCE_MAX/.test((input.objective ?? "").toUpperCase())) {
    limitations.push("Performance Max asset groups are ranked separately above; individual asset-level performance and creative asset ratings are not included in this report.");
  } else if (input.provider === "googleAds" && /DEMAND_GEN|APP|VIDEO/.test((input.objective ?? "").toUpperCase())) {
    limitations.push("This Google campaign type can use additional asset-level reporting; the current report focuses on available ad-group and ad metrics and does not rank every underlying asset.");
  }

  const partial = input.currentPartial || input.previousPartial;
  const recommendations = [
    ...buildRecommendations({ provider: input.provider, rows: adSets, level: "adSet", campaign: campaignMetrics, partial, conversionMetricsComparable: input.conversionMetricsComparable !== false, scope: input.scope, sourceEndpoint: input.sourceEndpoint }),
    ...buildRecommendations({ provider: input.provider, rows: ads, level: "ad", campaign: campaignMetrics, partial, conversionMetricsComparable: input.conversionMetricsComparable !== false, scope: input.scope, sourceEndpoint: input.sourceEndpoint }),
    ...buildRecommendations({ provider: input.provider, rows: assetGroups, level: "assetGroup", campaign: campaignMetrics, partial, conversionMetricsComparable: input.conversionMetricsComparable !== false, scope: input.scope, sourceEndpoint: input.sourceEndpoint }),
  ].sort((a, b) => {
    const weight = { high: 3, medium: 2, low: 1 };
    return weight[b.priority] - weight[a.priority];
  });

  return {
    rankingMetric,
    rankingLabel: metricLabel(rankingMetric),
    adSets,
    ads,
    assetGroups,
    bestAdSet: adSets.find((row) => row.isBest) ?? null,
    bestAd: ads.find((row) => row.isBest) ?? null,
    bestAssetGroup: assetGroups.find((row) => row.isBest) ?? null,
    recommendations,
    limitations: [...new Set(limitations)],
  };
}
