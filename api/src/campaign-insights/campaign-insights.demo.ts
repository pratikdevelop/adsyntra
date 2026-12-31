import {
  analyzeCampaignPerformance,
  type CampaignInsightAnalysis,
  type CampaignInsightMetrics,
  type CampaignInsightProvider,
  type CampaignInsightSnapshot,
} from "./campaign-insights.analysis.js";
import {
  buildCampaignHierarchyAnalysis,
  type CampaignHierarchyAnalysis,
} from "./campaign-insights.hierarchy.js";
import {
  buildCampaignInsightSegmentAnalysis,
  type CampaignInsightSegmentAnalysis,
  type CampaignInsightSegmentCategory,
  type CampaignInsightSegmentSource,
} from "./campaign-insights.segments.js";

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

export type CampaignInsightDemoAnalysis = CampaignInsightAnalysis & {
  hierarchy: CampaignHierarchyAnalysis;
  segments: CampaignInsightSegmentAnalysis;
};

type JsonRecord = Record<string, unknown>;
type DemoMetricName = "spend" | "impressions" | "clicks" | "linkClicks" | "conversions" | "conversionValue";
type DemoRowKind = "adSet" | "ad" | "assetGroup" | "placement" | "age" | "gender" | "device" | "keyword";
type DemoIdentity = { key: string; label: string; id?: string; adSetId?: string; adSetName?: string; matchType?: string };

const DEMO_SOURCE = "Local demo fixture — no provider API request";
const DEMO_METRICS: DemoMetricName[] = [
  "spend", "impressions", "clicks", "linkClicks", "conversions", "conversionValue",
];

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
    objective: provider === "googleAds" ? "SEARCH" : "OUTCOME_SALES",
    metrics,
    period: {
      since: range.since,
      until: range.until,
      timezone: "Asia/Kolkata",
      currency: "INR",
      attributionSetting: "synthetic-demo-attribution",
      source: {
        endpoint: DEMO_SOURCE,
        metricLevel: "campaign",
        apiVersion: "DEMO",
        attributionReportTime: provider === "metaAds" ? "conversion" : null,
      },
      freshness: "fresh",
      fetchedAt,
    },
    partial: false,
    limitations: ["Synthetic customer-simulation inputs; no provider account or API was queried."],
  };
}

function metricWeights(count: number, metric: DemoMetricName, profile: number, previous: boolean): number[] {
  const metricIndex = DEMO_METRICS.indexOf(metric);
  const conversionBias = metric === "conversions" ? 0.9 : 0;
  const conversionValueBias = metric === "conversionValue" ? 3.5 : 0;
  const impressionBias = metric === "impressions" ? 0.18 : 0;
  const spendBias = metric === "spend" ? 0.12 : 0;
  const shift = previous ? 2 : 0;
  const raw = Array.from({ length: count }, (_, index) => {
    const position = count - index;
    const varied = ((index * 5 + metricIndex * 3 + profile * 2 + shift) % 7) * 0.075;
    const firstRowPreference = index === 0 ? conversionBias + conversionValueBias + spendBias : 0;
    const laterRowPreference = index === count - 1 && metric === "impressions" ? impressionBias : 0;
    return Math.max(0.2, position + varied + firstRowPreference + laterRowPreference);
  });
  const total = raw.reduce((sum, value) => sum + value, 0);
  return raw.map((value) => value / total);
}

function allocateMetric(value: number | null, weights: number[], precision: number): Array<number | null> {
  if (value === null || !Number.isFinite(value)) return weights.map(() => null);
  const scale = 10 ** precision;
  const totalUnits = Math.round(value * scale);
  let allocated = 0;
  return weights.map((weight, index) => {
    const units = index === weights.length - 1 ? totalUnits - allocated : Math.round(totalUnits * weight);
    allocated += units;
    return units / scale;
  });
}

function buildAllocatedMetrics(
  metrics: CampaignInsightMetrics,
  count: number,
  profile: number,
  previous: boolean,
): Array<Record<DemoMetricName, number | null>> {
  const allocations = Object.fromEntries(DEMO_METRICS.map((metric) => {
    const precision = metric === "impressions" || metric === "clicks" || metric === "linkClicks"
      ? 0
      : 2;
    return [metric, allocateMetric(metrics[metric], metricWeights(count, metric, profile, previous), precision)];
  })) as Record<DemoMetricName, Array<number | null>>;

  return Array.from({ length: count }, (_, index) => Object.fromEntries(
    DEMO_METRICS.map((metric) => [metric, allocations[metric][index] ?? null]),
  ) as Record<DemoMetricName, number | null>);
}

function providerMetricRow(
  provider: CampaignInsightProvider,
  metrics: Record<DemoMetricName, number | null>,
  campaignMetrics: CampaignInsightMetrics,
): JsonRecord {
  const reach = campaignMetrics.reach === null
    ? null
    : Math.round(campaignMetrics.reach * ((metrics.impressions ?? 0) / Math.max(campaignMetrics.impressions ?? 1, 1)));
  if (provider === "googleAds") {
    return {
      metrics: {
        costMicros: metrics.spend === null ? null : Math.round(metrics.spend * 1_000_000),
        impressions: metrics.impressions,
        clicks: metrics.clicks,
        conversions: metrics.conversions,
        conversionsValue: metrics.conversionValue,
      },
    };
  }

  const row: JsonRecord = {
    spend: metrics.spend,
    impressions: metrics.impressions,
    reach,
    frequency: reach && reach > 0 ? Number(((metrics.impressions ?? 0) / reach).toFixed(2)) : null,
    clicks: metrics.clicks,
    inline_link_clicks: metrics.linkClicks,
  };
  if (metrics.conversions !== null) row.actions = [{ action_type: "purchase", value: metrics.conversions }];
  if (metrics.conversionValue !== null) row.action_values = [{ action_type: "purchase", value: metrics.conversionValue }];
  return row;
}

function metricRows(
  provider: CampaignInsightProvider,
  metrics: CampaignInsightMetrics,
  identities: DemoIdentity[],
  kind: DemoRowKind,
  profile: number,
  previous: boolean,
): JsonRecord[] {
  if (!identities.length || (metrics.impressions ?? 0) <= 0) return [];
  const allocated = buildAllocatedMetrics(metrics, identities.length, profile, previous);
  return identities.map((identity, index) => {
    const row = providerMetricRow(provider, allocated[index]!, metrics);
    if (provider === "googleAds") {
      if (kind === "adSet") row.adGroup = { id: identity.id, name: identity.label };
      else if (kind === "ad") {
        row.adGroup = { id: identity.adSetId, name: identity.adSetName };
        row.adGroupAd = { ad: { id: identity.id, name: identity.label } };
      } else if (kind === "assetGroup") row.assetGroup = { id: identity.id, name: identity.label };
      else if (kind === "placement") row.segments = { adNetworkType: identity.key };
      else if (kind === "device") row.segments = { device: identity.key };
      else if (kind === "age") row.adGroupCriterion = { ageRange: { type: identity.key } };
      else if (kind === "gender") row.adGroupCriterion = { gender: { type: identity.key } };
      else if (kind === "keyword") row.adGroupCriterion = { keyword: { text: identity.label, matchType: identity.matchType ?? "EXACT" } };
    } else {
      if (kind === "adSet") {
        row.adset_id = identity.id;
        row.adset_name = identity.label;
      } else if (kind === "ad") {
        row.adset_id = identity.adSetId;
        row.adset_name = identity.adSetName;
        row.ad_id = identity.id;
        row.ad_name = identity.label;
      } else if (kind === "placement") {
        const [platform, position] = identity.key.split("|");
        row.publisher_platform = platform;
        row.platform_position = position;
      } else if (kind === "age") row.age = identity.key;
      else if (kind === "gender") row.gender = identity.key;
      else if (kind === "device") row.device_platform = identity.key;
    }
    return row;
  });
}

function segmentSource(
  provider: CampaignInsightProvider,
  dimension: string,
  identities: DemoIdentity[],
  metrics: CampaignInsightMetrics,
  profile: number,
  previous: boolean,
): CampaignInsightSegmentSource {
  const kind = dimension as DemoRowKind;
  return {
    dimension,
    endpoint: DEMO_SOURCE,
    status: "available",
    rows: metricRows(provider, metrics, identities, kind, profile, previous).map((row, index) => ({
      key: identities[index]!.key,
      label: identities[index]!.label,
      row,
    })),
  };
}

function emptySource(dimension: string): CampaignInsightSegmentSource {
  return { dimension, endpoint: DEMO_SOURCE, status: "available", rows: [] };
}

function buildSegmentSources(
  provider: CampaignInsightProvider,
  metrics: CampaignInsightMetrics,
  previous: boolean,
): Record<CampaignInsightSegmentCategory, CampaignInsightSegmentSource[]> {
  const hasDelivery = (metrics.impressions ?? 0) > 0;
  if (!hasDelivery) {
    return {
      placement: [emptySource("placement")],
      audience: [emptySource("age"), emptySource("gender")],
      device: [emptySource("device")],
      keyword: provider === "metaAds"
        ? [{ dimension: "keyword", endpoint: DEMO_SOURCE, status: "unsupported", rows: [], limitation: "Meta Ads does not provide a standard targeted-keyword performance breakdown." }]
        : [emptySource("keyword")],
    };
  }

  const placements: DemoIdentity[] = provider === "googleAds"
    ? [
      { key: "SEARCH", label: "Google Search" },
      { key: "SEARCH_PARTNERS", label: "Search Partners" },
    ]
    : [
      { key: "instagram|feed", label: "Instagram · Feed" },
      { key: "facebook|feed", label: "Facebook · Feed" },
      { key: "instagram|story", label: "Instagram · Stories" },
    ];
  const ages: DemoIdentity[] = provider === "googleAds"
    ? [
      { key: "AGE_RANGE_25_34", label: "Age 25–34" },
      { key: "AGE_RANGE_35_44", label: "Age 35–44" },
      { key: "AGE_RANGE_18_24", label: "Age 18–24" },
    ]
    : [
      { key: "25-34", label: "Age 25–34" },
      { key: "35-44", label: "Age 35–44" },
      { key: "18-24", label: "Age 18–24" },
    ];
  const genders: DemoIdentity[] = provider === "googleAds"
    ? [
      { key: "FEMALE", label: "Female" },
      { key: "MALE", label: "Male" },
    ]
    : [
      { key: "female", label: "Female" },
      { key: "male", label: "Male" },
    ];
  const devices: DemoIdentity[] = provider === "googleAds"
    ? [{ key: "MOBILE", label: "Mobile" }, { key: "DESKTOP", label: "Desktop" }]
    : [{ key: "mobile", label: "Mobile" }, { key: "desktop", label: "Desktop" }];
  const keywords: DemoIdentity[] = [
    { key: "minimal-decor|EXACT", label: "minimal decor (exact)", matchType: "EXACT" },
    { key: "home-furniture|PHRASE", label: "home furniture (phrase)", matchType: "PHRASE" },
    { key: "modern-lighting|BROAD", label: "modern lighting (broad)", matchType: "BROAD" },
  ];

  return {
    placement: [segmentSource(provider, "placement", placements, metrics, 1, previous)],
    audience: [
      segmentSource(provider, "age", ages, metrics, 2, previous),
      segmentSource(provider, "gender", genders, metrics, 3, previous),
    ],
    device: [segmentSource(provider, "device", devices, metrics, 4, previous)],
    keyword: provider === "metaAds"
      ? [{ dimension: "keyword", endpoint: DEMO_SOURCE, status: "unsupported", rows: [], limitation: "Meta Ads does not provide a standard targeted-keyword performance breakdown." }]
      : [segmentSource(provider, "keyword", keywords, metrics, 5, previous)],
  };
}

function hierarchyIdentities(provider: CampaignInsightProvider) {
  const adSets: DemoIdentity[] = provider === "googleAds"
    ? [
      { id: "demo-ad-group-101", key: "101", label: "High-intent Search" },
      { id: "demo-ad-group-102", key: "102", label: "Product Discovery" },
    ]
    : [
      { id: "demo-ad-set-201", key: "201", label: "Website Visitors" },
      { id: "demo-ad-set-202", key: "202", label: "Broad Prospecting" },
    ];
  const ads: DemoIdentity[] = provider === "googleAds"
    ? [
      { id: "demo-ad-301", key: "301", label: "Responsive ad — product benefits", adSetId: "demo-ad-group-101", adSetName: "High-intent Search" },
      { id: "demo-ad-302", key: "302", label: "Responsive ad — seasonal offer", adSetId: "demo-ad-group-101", adSetName: "High-intent Search" },
      { id: "demo-ad-303", key: "303", label: "Responsive ad — curated collection", adSetId: "demo-ad-group-102", adSetName: "Product Discovery" },
    ]
    : [
      { id: "demo-ad-401", key: "401", label: "Collection carousel — lifestyle", adSetId: "demo-ad-set-201", adSetName: "Website Visitors" },
      { id: "demo-ad-402", key: "402", label: "Product story — short video", adSetId: "demo-ad-set-201", adSetName: "Website Visitors" },
      { id: "demo-ad-403", key: "403", label: "Catalog — broad audience", adSetId: "demo-ad-set-202", adSetName: "Broad Prospecting" },
    ];
  return { adSets, ads };
}

function mergeReasons(...groups: string[][]): string[] {
  return [...new Set(groups.flat().filter(Boolean))];
}

/**
 * Runs the same deterministic campaign, hierarchy and segment analyzers as a
 * live report, but feeds them synthetic customer-simulation rows.
 */
export function buildCampaignInsightDemoAnalysis(
  input: BuildCampaignInsightDemoAnalysisInput,
): CampaignInsightDemoAnalysis {
  const start = new Date(input.range.since + "T00:00:00.000Z");
  const end = new Date(input.range.until + "T00:00:00.000Z");
  const dayCount = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  if (
    !Number.isFinite(start.getTime())
    || !Number.isFinite(end.getTime())
    || dayCount < 1
    || dayCount > 92
    || input.range.since > input.range.until
    || start.toISOString().slice(0, 10) !== input.range.since
    || end.toISOString().slice(0, 10) !== input.range.until
  ) {
    throw new Error("Demo analysis requires a valid reporting range of 1 to 92 days.");
  }

  const previousUntil = shiftUtcDays(input.range.since, -1);
  const previousSince = shiftUtcDays(previousUntil, -(dayCount - 1));
  const fetchedAt = new Date().toISOString();
  const current = makeDemoSnapshot(input.provider, input.range, input.currentMetrics, fetchedAt);
  const previous = makeDemoSnapshot(input.provider, { since: previousSince, until: previousUntil }, input.previousMetrics, fetchedAt);
  const analysis = analyzeCampaignPerformance(current, previous);

  const identities = hierarchyIdentities(input.provider);
  const currentHasDelivery = (current.metrics.impressions ?? 0) > 0;
  const previousHasDelivery = (previous.metrics.impressions ?? 0) > 0;
  const currentAdSets = currentHasDelivery ? metricRows(input.provider, current.metrics, identities.adSets, "adSet", 6, false) : [];
  const previousAdSets = previousHasDelivery ? metricRows(input.provider, previous.metrics, identities.adSets, "adSet", 6, true) : [];
  const currentAds = currentHasDelivery ? metricRows(input.provider, current.metrics, identities.ads, "ad", 7, false) : [];
  const previousAds = previousHasDelivery ? metricRows(input.provider, previous.metrics, identities.ads, "ad", 7, true) : [];

  const hierarchy = buildCampaignHierarchyAnalysis({
    provider: input.provider,
    objective: current.objective,
    campaignMetrics: current.metrics,
    currentAdSetRows: currentAdSets,
    previousAdSetRows: previousAdSets,
    currentAdRows: currentAds,
    previousAdRows: previousAds,
    // Synthetic rows share one consistent definition, so conversion efficiency is comparable.
    conversionMetricsComparable: true,
    currentPartial: false,
    previousPartial: false,
    limitations: ["Entity rows are generated from a synthetic customer-simulation fixture."],
    sourceEndpoint: DEMO_SOURCE,
    scope: {
      accountId: current.accountId,
      campaignId: current.campaignId,
      reportingPeriod: current.period,
    },
  });

  const segments = buildCampaignInsightSegmentAnalysis({
    provider: input.provider,
    objective: current.objective,
    campaignMetrics: current.metrics,
    currentSources: buildSegmentSources(input.provider, current.metrics, false),
    previousSources: buildSegmentSources(input.provider, previous.metrics, true),
    conversionMetricsComparable: true,
    limitations: ["Segment rows are synthetic examples, not independently measured provider breakdowns."],
  });
  const hierarchyPartial = hierarchy.limitations.some((limitation) => /unavailable|partial/i.test(limitation));
  const segmentIncomplete = Object.values(segments).some((item) => item.partial || item.status !== "available");
  const reasons = mergeReasons(
    analysis.coverage.reasons,
    hierarchyPartial ? hierarchy.limitations : [],
    Object.values(segments).flatMap((item) => item.limitations),
  );

  return {
    ...analysis,
    coverage: {
      complete: analysis.coverage.complete && !hierarchyPartial && !segmentIncomplete,
      reasons,
    },
    hierarchy,
    segments,
  };
}
