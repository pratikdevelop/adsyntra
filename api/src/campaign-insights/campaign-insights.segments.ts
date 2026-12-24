import { buildCampaignInsightMetrics } from "./campaign-insights.metrics.js";
import type {
  CampaignInsightMetrics,
  CampaignInsightProvider,
} from "./campaign-insights.analysis.js";

type JsonRecord = Record<string, unknown>;
export type CampaignInsightSegmentCategory = "placement" | "audience" | "device" | "keyword";
export type CampaignInsightSegmentStatus = "available" | "empty" | "unsupported" | "partial" | "error";
type SegmentMetric = keyof CampaignInsightMetrics;

export interface CampaignInsightSegmentSource {
  dimension: string;
  endpoint: string;
  status: "available" | "unsupported" | "error";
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

export interface CampaignInsightSegmentBreakdown {
  category: CampaignInsightSegmentCategory;
  status: CampaignInsightSegmentStatus;
  rankingMetric: SegmentMetric;
  rankingLabel: string;
  rows: CampaignInsightSegmentRow[];
  bestSegment: CampaignInsightSegmentRow | null;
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
  category: CampaignInsightSegmentCategory;
  campaignMetrics: CampaignInsightMetrics;
  currentSources: CampaignInsightSegmentSource[];
  previousSources: CampaignInsightSegmentSource[];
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
  const preferredMetric = rankingMetric(provider, campaignMetrics);
  const currentGroups = aggregateSourceRows(currentSources);
  const previousGroups = aggregateSourceRows(previousSources);
  const ids = new Set([...currentGroups.keys(), ...previousGroups.keys()]);
  const rows: CampaignInsightSegmentRow[] = [];

  for (const id of ids) {
    const currentGroup = currentGroups.get(id);
    const previousGroup = previousGroups.get(id);
    const currentRows = currentGroup?.rows ?? [];
    const previousRows = previousGroup?.rows ?? [];
    const current = currentRows.length
      ? buildCampaignInsightMetrics(currentRows, provider, provider === "metaAds" ? currentRows[0] : null)
      : emptyMetrics(provider);
    const previous = previousRows.length
      ? buildCampaignInsightMetrics(previousRows, provider, provider === "metaAds" ? previousRows[0] : null)
      : emptyMetrics(provider);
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
        spend: percentShare(current.spend, campaignMetrics.spend),
        impressions: percentShare(current.impressions, campaignMetrics.impressions),
        clicks: percentShare(current.clicks, campaignMetrics.clicks),
        conversions: percentShare(current.conversions, campaignMetrics.conversions),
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
  const currentErrors = currentSources.filter((source) => source.status === "error").length;
  const currentUnsupported = currentSources.length > 0 && currentSources.every((source) => source.status === "unsupported");
  const partial = currentSources.some((source) => source.partial || source.status === "error")
    || previousSources.some((source) => source.partial || source.status === "error");
  let status: CampaignInsightSegmentStatus;
  if (currentUnsupported) status = "unsupported";
  else if (currentErrors === currentSources.length && currentSources.length > 0) status = "error";
  else if (partial) status = "partial";
  else if (!currentAvailable) status = "empty";
  else status = rankedRows.length > 0 ? "available" : "empty";

  return {
    category,
    status,
    rankingMetric: metric,
    rankingLabel: metricLabel(metric),
    rows: rankedRows,
    bestSegment,
    ...(dimensionRankings ? { dimensionRankings } : {}),
    sourceEndpoints: [...new Set(currentSources.map((source) => source.endpoint).filter(Boolean))],
    limitations: uniqueLimitations,
    partial,
    advisoryOnly: true,
  };
}

export function buildCampaignInsightSegmentAnalysis(input: {
  provider: CampaignInsightProvider;
  campaignMetrics: CampaignInsightMetrics;
  currentSources: Record<CampaignInsightSegmentCategory, CampaignInsightSegmentSource[]>;
  previousSources: Record<CampaignInsightSegmentCategory, CampaignInsightSegmentSource[]>;
  limitations?: string[];
}): CampaignInsightSegmentAnalysis {
  const build = (category: CampaignInsightSegmentCategory) => buildBreakdown({
    provider: input.provider,
    category,
    campaignMetrics: input.campaignMetrics,
    currentSources: input.currentSources[category],
    previousSources: input.previousSources[category],
    limitations: input.limitations,
  });
  return {
    placement: build("placement"),
    audience: build("audience"),
    device: build("device"),
    keyword: build("keyword"),
  };
}
