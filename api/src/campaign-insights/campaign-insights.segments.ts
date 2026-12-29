import { buildCampaignInsightMetrics, withholdConversionEfficiency } from "./campaign-insights.metrics.js";
import type {
  CampaignInsightActionType,
  CampaignInsightMetrics,
  CampaignInsightProvider,
} from "./campaign-insights.analysis.js";

type JsonRecord = Record<string, unknown>;
export type CampaignInsightSegmentCategory = "placement" | "audience" | "device" | "keyword";
export type CampaignInsightSegmentStatus = "available" | "empty" | "unsupported" | "not_applicable" | "unavailable" | "partial" | "error";
type SegmentMetric = keyof CampaignInsightMetrics;

export interface CampaignInsightSegmentSource {
  dimension: string;
  endpoint: string;
  status: "available" | "unsupported" | "not_applicable" | "unavailable" | "error";
  rows: Array<{ key: string; label: string; row: JsonRecord }>;
  partial?: boolean;
  limitation?: string;
}

export interface CampaignInsightSegmentRow {
  id: string;
  dimension: string;
  label: string;
  metrics: CampaignInsightMetrics;
  previousMetrics: CampaignInsightMetrics;
  changes: Partial<Record<SegmentMetric, number | null>>;
  contribution: {
    spend: number | null;
    impressions: number | null;
    clicks: number | null;
    conversions: number | null;
  };
  rank: number | null;
  isBest: boolean;
  sampleStatus: "sufficient" | "low" | "unknown";
}

export interface CampaignInsightSegmentOutlier {
  id: string;
  dimension: string;
  segmentId: string;
  segmentLabel: string;
  metric: SegmentMetric;
  direction: "below_campaign" | "above_campaign";
  currentValue: number;
  campaignValue: number;
  deviationPercent: number;
  sampleSufficiency: "sufficient";
  confidence: "moderate";
  priority: "medium" | "high";
  title: string;
  rationale: string;
  proposedAction: {
    type: CampaignInsightActionType;
    description: string;
  };
  limitations: string[];
  advisoryOnly: true;
}

export interface CampaignInsightSegmentBreakdown {
  category: CampaignInsightSegmentCategory;
  status: CampaignInsightSegmentStatus;
  rankingMetric: SegmentMetric;
  rankingLabel: string;
  rows: CampaignInsightSegmentRow[];
  bestSegment: CampaignInsightSegmentRow | null;
  outliers: CampaignInsightSegmentOutlier[];
  dimensionRankings?: Array<{
    dimension: string;
    rankingMetric: SegmentMetric;
    rankingLabel: string;
    bestSegment: CampaignInsightSegmentRow | null;
  }>;
  sourceEndpoints: string[];
  limitations: string[];
  partial: boolean;
  advisoryOnly: true;
}

export interface CampaignInsightSegmentAnalysis {
  placement: CampaignInsightSegmentBreakdown;
  audience: CampaignInsightSegmentBreakdown;
  device: CampaignInsightSegmentBreakdown;
  keyword: CampaignInsightSegmentBreakdown;
}

interface BuildBreakdownInput {
  provider: CampaignInsightProvider;
  objective: string | null;
  category: CampaignInsightSegmentCategory;
  campaignMetrics: CampaignInsightMetrics;
  currentSources: CampaignInsightSegmentSource[];
  previousSources: CampaignInsightSegmentSource[];
  conversionMetricsComparable?: boolean;
  limitations?: string[];
}

const METRICS: SegmentMetric[] = [
  "spend", "impressions", "reach", "frequency", "clicks", "linkClicks",
  "ctr", "cpm", "cpc", "conversions", "conversionValue", "cpa", "roas",
];

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : {};
}

function emptyMetrics(provider: CampaignInsightProvider): CampaignInsightMetrics {
  return buildCampaignInsightMetrics([], provider);
}

function readMetric(metric: SegmentMetric, metrics: CampaignInsightMetrics): number | null {
  const value = metrics[metric];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function rankingMetric(
  provider: CampaignInsightProvider,
  campaignMetrics: CampaignInsightMetrics,
): SegmentMetric {
  if ((campaignMetrics.conversions ?? 0) >= 5) {
    if (campaignMetrics.conversionValue !== null && campaignMetrics.roas !== null) return "roas";
    return "conversions";
  }
  if (provider === "metaAds" && campaignMetrics.linkClicks !== null) return "linkClicks";
  if (campaignMetrics.clicks !== null) return "clicks";
  return "impressions";
}

function metricLabel(metric: SegmentMetric): string {
  const labels: Record<SegmentMetric, string> = {
    spend: "Spend",
    impressions: "Impressions",
    reach: "Reach",
    frequency: "Frequency",
    clicks: "Clicks",
    linkClicks: "Link clicks",
    ctr: "CTR",
    cpm: "CPM",
    cpc: "CPC",
    conversions: "Conversions",
    conversionValue: "Conversion value",
    cpa: "Cost per conversion",
    roas: "ROAS",
  };
  return labels[metric];
}

function percentShare(value: number | null, total: number | null): number | null {
  if (value === null || total === null || total <= 0) return null;
  return Math.round((value / total) * 10_000) / 100;
}

function percentChange(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 10_000) / 100;
}

function buildSegmentOutliers(
  rows: CampaignInsightSegmentRow[],
  campaign: CampaignInsightMetrics,
  complete: boolean,
  conversionMetricsComparable: boolean,
): CampaignInsightSegmentOutlier[] {
  if (!complete) return [];
  const result: CampaignInsightSegmentOutlier[] = [];
  const add = (
    row: CampaignInsightSegmentRow,
    metric: SegmentMetric,
    direction: CampaignInsightSegmentOutlier["direction"],
    title: string,
    currentValue: number,
    campaignValue: number,
    proposedAction: CampaignInsightSegmentOutlier["proposedAction"],
  ) => {
    const deviationPercent = Math.round(((currentValue - campaignValue) / Math.abs(campaignValue)) * 10_000) / 100;
    result.push({
      id: "segment-outlier-" + row.id + "-" + metric,
      dimension: row.dimension,
      segmentId: row.id,
      segmentLabel: row.label,
      metric,
      direction,
      currentValue,
      campaignValue,
      deviationPercent,
      sampleSufficiency: "sufficient",
      confidence: "moderate",
      priority: Math.abs(deviationPercent) >= 50 ? "high" : "medium",
      title,
      rationale: row.label + " is " + Math.abs(deviationPercent).toFixed(1) + "% "
        + (direction === "below_campaign" ? "below" : "above")
        + " this campaign's " + metricLabel(metric) + " average. This is a within-campaign outlier signal, not a market benchmark or proof of cause.",
      proposedAction,
      limitations: [
        "Compared only with this campaign's aggregate for the same reporting window.",
        "The signal identifies an outlier, not its cause. Review provider detail and measurement before changing delivery.",
      ],
      advisoryOnly: true,
    });
  };

  for (const row of rows) {
    const metrics = row.metrics;
    if (
      metrics.ctr !== null && campaign.ctr !== null && campaign.ctr > 0
      && metrics.impressions !== null && metrics.impressions >= 1_000
      && (campaign.impressions ?? 0) >= 1_000
      && metrics.ctr <= campaign.ctr * 0.7
    ) {
      add(row, "ctr", "below_campaign", "CTR materially below campaign average", metrics.ctr, campaign.ctr, {
        type: "review_creative",
        description: "Review this segment's delivered ads and message relevance before testing a creative change.",
      });
    }

    if (
      metrics.cpc !== null && campaign.cpc !== null && campaign.cpc > 0
      && metrics.clicks !== null && metrics.clicks >= 30
      && (campaign.clicks ?? 0) >= 30
      && metrics.cpc >= campaign.cpc * 1.5
    ) {
      add(row, "cpc", "above_campaign", "CPC materially above campaign average", metrics.cpc, campaign.cpc, {
        type: "review_campaign",
        description: "Review this segment's placement or traffic mix and conversion quality before changing bids.",
      });
    }

    if (
      conversionMetricsComparable
      && metrics.cpa !== null && campaign.cpa !== null && campaign.cpa > 0
      && metrics.conversions !== null && metrics.conversions >= 5
      && (campaign.conversions ?? 0) >= 5
      && metrics.cpa >= campaign.cpa * 1.5
    ) {
      add(row, "cpa", "above_campaign", "CPA materially above campaign average", metrics.cpa, campaign.cpa, {
        type: "verify_measurement",
        description: "Verify conversion-event and attribution consistency, then review this segment's landing experience.",
      });
    }

    if (
      conversionMetricsComparable
      && metrics.roas !== null && campaign.roas !== null && campaign.roas > 0
      && metrics.conversions !== null && metrics.conversions >= 5
      && (campaign.conversions ?? 0) >= 5
      && metrics.roas <= campaign.roas * 0.7
    ) {
      add(row, "roas", "below_campaign", "ROAS materially below campaign average", metrics.roas, campaign.roas, {
        type: "verify_measurement",
        description: "Verify conversion-value quality and attribution, then review the segment's traffic and landing-page relevance.",
      });
    }
  }
  return result.sort((a, b) => (a.priority === b.priority ? 0 : a.priority === "high" ? -1 : 1));
}

function aggregateSourceRows(
  sources: CampaignInsightSegmentSource[],
): Map<string, { dimension: string; label: string; rows: JsonRecord[] }> {
  const groups = new Map<string, { dimension: string; label: string; rows: JsonRecord[] }>();
  for (const source of sources) {
    if (source.status !== "available") continue;
    for (const segment of source.rows) {
      const key = source.dimension + ":" + segment.key;
      const group = groups.get(key) ?? { dimension: source.dimension, label: segment.label, rows: [] };
      group.rows.push(asRecord(segment.row));
      groups.set(key, group);
    }
  }
  return groups;
}

function buildBreakdown(input: BuildBreakdownInput): CampaignInsightSegmentBreakdown {
  const {
    provider, category, campaignMetrics,
    currentSources, previousSources,
  } = input;
  const safeCampaignMetrics = input.conversionMetricsComparable !== true
    ? withholdConversionEfficiency(campaignMetrics)
    : campaignMetrics;
  const preferredMetric = rankingMetric(provider, safeCampaignMetrics);
  const currentGroups = aggregateSourceRows(currentSources);
  const previousGroups = aggregateSourceRows(previousSources);
  const ids = new Set([...currentGroups.keys(), ...previousGroups.keys()]);
  const rows: CampaignInsightSegmentRow[] = [];

  for (const id of ids) {
    const currentGroup = currentGroups.get(id);
    const previousGroup = previousGroups.get(id);
    const currentRows = currentGroup?.rows ?? [];
    const previousRows = previousGroup?.rows ?? [];
    const currentRaw = currentRows.length
      ? buildCampaignInsightMetrics(currentRows, provider, provider === "metaAds" ? currentRows[0] : null, input.objective)
      : emptyMetrics(provider);
    const previousRaw = previousRows.length
      ? buildCampaignInsightMetrics(previousRows, provider, provider === "metaAds" ? previousRows[0] : null, input.objective)
      : emptyMetrics(provider);
    const current = input.conversionMetricsComparable !== true
      ? withholdConversionEfficiency(currentRaw)
      : currentRaw;
    const previous = input.conversionMetricsComparable !== true
      ? withholdConversionEfficiency(previousRaw)
      : previousRaw;
    const changes: Partial<Record<SegmentMetric, number | null>> = {};
    for (const name of METRICS) changes[name] = percentChange(readMetric(name, current), readMetric(name, previous));

    rows.push({
      id,
      dimension: currentGroup?.dimension ?? previousGroup?.dimension ?? "unknown",
      label: currentGroup?.label ?? previousGroup?.label ?? "Unknown segment",
      metrics: current,
      previousMetrics: previous,
      changes,
      contribution: {
        spend: percentShare(current.spend, safeCampaignMetrics.spend),
        impressions: percentShare(current.impressions, safeCampaignMetrics.impressions),
        clicks: percentShare(current.clicks, safeCampaignMetrics.clicks),
        conversions: percentShare(current.conversions, safeCampaignMetrics.conversions),
      },
      rank: null,
      isBest: false,
      sampleStatus: "unknown",
    });
  }

  const hasMetric = (candidate: SegmentMetric) =>
    rows.some((row) => readMetric(candidate, row.metrics) !== null);
  const fallbackMetric: SegmentMetric = provider === "metaAds" ? "linkClicks" : "clicks";
  const metric: SegmentMetric = hasMetric(preferredMetric)
    ? preferredMetric
    : hasMetric(fallbackMetric)
      ? fallbackMetric
      : hasMetric("impressions")
        ? "impressions"
        : preferredMetric;
  const ranked = rows
    .filter((row) => readMetric(metric, row.metrics) !== null && (readMetric(metric, row.metrics) ?? 0) > 0)
    .sort((a, b) => {
      const difference = (readMetric(metric, b.metrics) ?? 0) - (readMetric(metric, a.metrics) ?? 0);
      return difference || (a.metrics.cpa ?? Number.POSITIVE_INFINITY) - (b.metrics.cpa ?? Number.POSITIVE_INFINITY);
    });
  const dimensions = [...new Set(rows.map((row) => row.dimension))];
  const rankById = new Map<string, number>();
  for (const dimension of dimensions) {
    const dimensionRows = ranked.filter((row) => row.dimension === dimension);
    dimensionRows.forEach((row, index) => rankById.set(row.id, index + 1));
  }
  const conversionRank = metric === "conversions" || metric === "roas";
  const rankedRows = rows
    .map((row) => {
      const clickMetric = metric === "linkClicks" ? row.metrics.linkClicks : row.metrics.clicks;
      const sampleStatus = conversionRank
        ? row.metrics.conversions === null ? "unknown" as const : row.metrics.conversions >= 5 ? "sufficient" as const : "low" as const
        : row.metrics.impressions === null
          ? "unknown" as const
          : row.metrics.impressions >= 1_000
            && (metric === "impressions" || (clickMetric !== null && clickMetric >= 30))
            ? "sufficient" as const
            : "low" as const;
      return { ...row, rank: rankById.get(row.id) ?? null, isBest: rankById.get(row.id) === 1, sampleStatus };
    })
    .sort((a, b) => dimensions.indexOf(a.dimension) - dimensions.indexOf(b.dimension)
      || (a.rank ?? Number.POSITIVE_INFINITY) - (b.rank ?? Number.POSITIVE_INFINITY)
      || (b.metrics.impressions ?? 0) - (a.metrics.impressions ?? 0));
  const dimensionRankings = dimensions.length > 1
    ? dimensions.map((dimension) => ({
      dimension,
      rankingMetric: metric,
      rankingLabel: metricLabel(metric),
      bestSegment: rankedRows.find((row) => row.dimension === dimension && row.isBest) ?? null,
    }))
    : undefined;
  const bestSegment = dimensions.length === 1
    ? rankedRows.find((row) => row.isBest) ?? null
    : null;

  const allSources = [...currentSources, ...previousSources];
  const limitations = [
    ...(input.limitations ?? []),
    ...allSources.map((source) => source.limitation).filter((value): value is string => Boolean(value)),
    ...(rankedRows.some((row) => row.sampleStatus === "low")
      ? ["Some segment samples are below the internal minimum for the selected ranking metric; treat their results as directional only."]
      : []),
    ...(rankedRows.some((row) => row.changes[metric] === null)
      ? ["Some segment rows have no like-for-like previous-period baseline, so period changes are withheld."]
      : []),
  ];
  const uniqueLimitations = [...new Set(limitations)];
  const currentAvailable = currentSources.some((source) => source.status === "available");
  const currentApplicableSources = currentSources.filter((source) =>
    source.status !== "unsupported" && source.status !== "not_applicable",
  );
  const currentErrors = currentApplicableSources.filter((source) => source.status === "error").length;
  const currentUnavailable = currentApplicableSources.filter((source) => source.status === "unavailable").length;
  const currentUnsupported = currentSources.length > 0
    && currentSources.every((source) => source.status === "unsupported");
  const currentNotApplicable = currentSources.length > 0
    && currentSources.every((source) => source.status === "not_applicable");
  const partial = currentSources.some((source) =>
    source.partial || source.status === "error" || source.status === "unavailable",
  ) || previousSources.some((source) =>
    source.partial || source.status === "error" || source.status === "unavailable",
  );
  let status: CampaignInsightSegmentStatus;
  if (currentUnsupported) status = "unsupported";
  else if (currentNotApplicable) status = "not_applicable";
  else if (!currentAvailable && currentUnavailable === currentApplicableSources.length && currentApplicableSources.length > 0) status = "unavailable";
  else if (!currentAvailable && currentErrors === currentApplicableSources.length && currentApplicableSources.length > 0) status = "error";
  else if (partial) status = "partial";
  else if (!currentAvailable) status = "empty";
  else status = rankedRows.length > 0 ? "available" : "empty";
  const outliers = buildSegmentOutliers(
    rankedRows,
    safeCampaignMetrics,
    status === "available" && !partial,
    input.conversionMetricsComparable === true,
  );

  return {
    category,
    status,
    rankingMetric: metric,
    rankingLabel: metricLabel(metric),
    rows: rankedRows,
    bestSegment,
    outliers,
    ...(dimensionRankings ? { dimensionRankings } : {}),
    sourceEndpoints: [...new Set(currentSources.map((source) => source.endpoint).filter(Boolean))],
    limitations: uniqueLimitations,
    partial,
    advisoryOnly: true,
  };
}

export function buildCampaignInsightSegmentAnalysis(input: {
  provider: CampaignInsightProvider;
  objective?: string | null;
  campaignMetrics: CampaignInsightMetrics;
  currentSources: Record<CampaignInsightSegmentCategory, CampaignInsightSegmentSource[]>;
  previousSources: Record<CampaignInsightSegmentCategory, CampaignInsightSegmentSource[]>;
  conversionMetricsComparable?: boolean;
  limitations?: string[];
}): CampaignInsightSegmentAnalysis {
  const build = (category: CampaignInsightSegmentCategory) => buildBreakdown({
    provider: input.provider,
    objective: input.objective ?? null,
    category,
    campaignMetrics: input.campaignMetrics,
    currentSources: input.currentSources[category],
    previousSources: input.previousSources[category],
    conversionMetricsComparable: input.conversionMetricsComparable,
    limitations: [
      ...(input.limitations ?? []),
      ...(input.conversionMetricsComparable !== true
        ? ["Conversion-based segment outliers are withheld because attribution settings are not verified as comparable."]
        : []),
    ],
  });
  return {
    placement: build("placement"),
    audience: build("audience"),
    device: build("device"),
    keyword: build("keyword"),
  };
}
