"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Checkbox,
  Divider,
  MenuItem,
  Stack,
  Tab,
  Tabs,
  TextField,
} from "@mui/material";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import AiProcessingDisclosure from "@/components/ai-processing-disclosure";
import {
  buildDemoReviewRecommendations,
  buildChangeEntries,
  buildInsightsSummary,
  evaluateTargets,
  explainChanges,
  parseTargetField,
  pickTopActions,
  sortByPriority,
  type AdvertiserTargets,
  type SummaryMetricKey,
  type SummaryVerdict,
  type TargetCheckItem,
} from "./campaign-insights-summary";
import Typography from "./InsightTypography";
import { loadAiDecisionEvents, recordAiDecisionEvent } from "@/lib/ai-decision-events";

type ProviderKey = "googleAds" | "metaAds";

function insightSuggestionEventId(recommendationId: string): string {
  const normalized = recommendationId.trim();
  let hash = 2166136261;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return "campaign-insight:" + normalized.slice(0, 90) + ":" + (hash >>> 0).toString(36);
}
type RangeKey = "today" | "yesterday" | "7d" | "14d" | "30d" | "90d" | "thisMonth" | "lastMonth" | "custom";
type DemoScenario = "performance" | "zeroDelivery";

interface Metrics {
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
  cpa: number | null;
  roas: number | null;
}
interface TrendPoint {
  date: string;
  metrics: Metrics;
}
interface GoogleConversionActionAttribution {
  id: string;
  name: string | null;
  status: string | null;
  type: string | null;
  category: string | null;
  origin: string | null;
  attributionModel: string | null;
  dataDrivenModelStatus: string | null;
  clickThroughLookbackDays: number | null;
  viewThroughLookbackDays: number | null;
  countingType: string | null;
  primaryForGoal: boolean | null;
  includeInConversionsMetric: boolean | null;
  conversions: number;
  conversionValue: number;
}
interface GoogleCampaignGoalConfiguration {
  status: "resolved" | "unavailable";
  goalConfigLevel: "CUSTOMER" | "CAMPAIGN" | null;
  customGoalName: string | null;
  customGoalStatus: string | null;
  customGoalActionResourceNames: string[];
  campaignGoals: Array<{ category: string; origin: string; biddable: boolean }>;
  limitations: string[];
}
interface GoogleAttributionContext {
  status: "current_configuration_resolved" | "no_conversion_activity" | "unresolved" | "unavailable";
  actionCount: number;
  historicalSettingsVerified: false;
  actions: GoogleConversionActionAttribution[];
  goalConfiguration: GoogleCampaignGoalConfiguration;
  limitations: string[];
}
interface Period {
  since: string;
  until: string;
  timezone: string | null;
  currency: string | null;
  attributionSetting: string | null;
  source: { endpoint: string; metricLevel: "campaign"; apiVersion: string; attributionReportTime: string | null };
  freshness: "fresh" | "partial";
  fetchedAt: string;
}
interface Finding {
  evidence?: Array<{ id?: string; metric: string; currentValue: number | null; previousValue: number | null; changePercent: number | null }>;
  id: string;
  category: string;
  title: string;
  summary: string;
  priority: "low" | "medium" | "high";
  confidence: "high" | "moderate" | "inconclusive";
  limitation: string | null;
}
function safeExternalHref(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

interface Recommendation {
  id: string;
  title: string;
  rationale: string;
  priority: "low" | "medium" | "high";
  proposedAction: { type: string; description: string };
  limitations: string[];
  evidenceIds?: string[];
  advisoryOnly: true;
  demoOnly?: true;
}
interface EntityPerformanceRow {
  id: string;
  name: string;
  level: "adSet" | "ad" | "assetGroup";
  metrics: Metrics;
  previousMetrics: Metrics;
  changes: Partial<Record<keyof Metrics, number | null>>;
  rank: number | null;
  isBest: boolean;
}
interface EntityRecommendation {
  id: string;
  provider: ProviderKey;
  accountId: string | null;
  campaignId: string | null;
  sourceEndpoint: string | null;
  reportingPeriod: Period | null;
  freshness: "fresh" | "partial" | "unknown";
  sampleSufficiency: "sufficient" | "inconclusive";
  status: "suggested";
  evidence: Array<{ metric: keyof Metrics; currentValue: number; comparisonValue: number | null; changePercent: number | null }>;
  proposedAction: { type: "review_campaign" | "review_creative" | "review_landing_experience" | "verify_measurement"; description: string };
  level: "adSet" | "ad" | "assetGroup";
  entityId: string;
  entityName: string;
  category: string;
  priority: "low" | "medium" | "high";
  title: string;
  rationale: string;
  recommendedAction: string;
  metric: keyof Metrics;
  currentValue: number;
  comparisonValue: number | null;
  confidence: "moderate" | "inconclusive";
  limitations: string[];
  advisoryOnly: true;
}
interface HierarchyAnalysis {
  rankingMetric: keyof Metrics;
  rankingLabel: string;
  adSets: EntityPerformanceRow[];
  ads: EntityPerformanceRow[];
  assetGroups: EntityPerformanceRow[];
  bestAdSet: EntityPerformanceRow | null;
  bestAd: EntityPerformanceRow | null;
  bestAssetGroup: EntityPerformanceRow | null;
  recommendations: EntityRecommendation[];
  limitations: string[];
}
interface SegmentPerformanceRow {
  id: string;
  dimension: string;
  label: string;
  metrics: Metrics;
  previousMetrics: Metrics;
  changes: Partial<Record<keyof Metrics, number | null>>;
  contribution: { spend: number | null; impressions: number | null; clicks: number | null; conversions: number | null };
  rank: number | null;
  isBest: boolean;
  sampleStatus: "sufficient" | "low" | "unknown";
}
interface SegmentOutlier {
  id: string;
  dimension: string;
  segmentId: string;
  segmentLabel: string;
  metric: keyof Metrics;
  direction: "below_campaign" | "above_campaign";
  currentValue: number;
  campaignValue: number;
  deviationPercent: number;
  sampleSufficiency: "sufficient";
  confidence: "moderate";
  priority: "medium" | "high";
  title: string;
  rationale: string;
  proposedAction: { type: string; description: string };
  limitations: string[];
  advisoryOnly: true;
}
interface SegmentBreakdown {
  category: "placement" | "audience" | "device" | "keyword";
  status: "available" | "empty" | "unsupported" | "not_applicable" | "unavailable" | "partial" | "error";
  rankingMetric: keyof Metrics;
  rankingLabel: string;
  rows: SegmentPerformanceRow[];
  bestSegment: SegmentPerformanceRow | null;
  outliers?: SegmentOutlier[];
  sourceEndpoints: string[];
  limitations: string[];
  partial: boolean;
  advisoryOnly: true;
}
interface SegmentAnalysis {
  placement: SegmentBreakdown;
  audience: SegmentBreakdown;
  device: SegmentBreakdown;
  keyword: SegmentBreakdown;
}
interface ProviderNativeRecommendation {
  resourceName: string;
  type: string;
  title: string;
  description: string;
  campaignId: string;
  adGroupResourceName: string | null;
  details: string[];
  impactEstimate: Array<{ metric: string; baseline: number; potential: number }>;
  impactEstimateNote: string | null;
  source: "google_ads_recommendation";
  status: "active";
  advisoryOnly: true;
}
interface BudgetGuidance {
  status: "recommended" | "withheld";
  state?: "suggested" | "withheld";
  provider?: ProviderKey;
  accountId?: string | null;
  campaignId?: string | null;
  reportingPeriod?: { since: string; until: string; timezone: string | null; currency: string | null } | null;
  freshness?: "fresh" | "unknown";
  sampleSufficiency?: "sufficient" | "inconclusive";
  confidence?: "provider_native" | "inconclusive";
  source?: "google_ads_recommendation" | "none";
  currency?: string | null;
  range: { minDailyAmount: number; maxDailyAmount: number } | null;
  currentDailyAmount?: number | null;
  recommendedDailyAmount?: number | null;
  recommendationType?: string | null;
  evidence?: { sourceEndpoint: string | null; fetchedAt: string; optionCount: number; currentDailyAmount: number | null; recommendedDailyAmount: number | null; range: { minDailyAmount: number; maxDailyAmount: number } | null };
  proposedAction?: { type: "review_campaign"; description: string };
  limitations?: string[];
  sourceEndpoint?: string | null;
  fetchedAt?: string;
  advisoryOnly: true;
  reason: string;
}
interface Report {
  current: { metrics: Metrics; period: Period; partial: boolean; limitations: string[]; trend?: TrendPoint[]; attributionContext?: GoogleAttributionContext };
  previous: { metrics: Metrics; period: Period; partial: boolean; limitations: string[]; trend?: TrendPoint[]; attributionContext?: GoogleAttributionContext };
  findings: Finding[];
  recommendations: Recommendation[];
  coverage: { complete: boolean; reasons: string[] };
  hierarchy?: HierarchyAnalysis;
  segments?: SegmentAnalysis;
  budgetGuidance?: BudgetGuidance;
  providerRecommendations?: ProviderNativeRecommendation[];
  providerRecommendationLimitations?: string[];
}
interface EvidenceReference { id: string; label: string; detail: string; source: string; }
interface DeepAnalysis {
  overallAssessment: string;
  keyDrivers: Array<{ title: string; interpretation: string; direction: "positive" | "negative" | "mixed" | "neutral"; confidence: "moderate" | "low"; evidence: EvidenceReference[] }>;
  hypotheses: Array<{ title: string; hypothesis: string; alternativeExplanations: string[]; verificationSteps: string[]; confidence: "moderate" | "low"; evidence: EvidenceReference[] }>;
  researchPlan: Array<{ area: string; whyItMatters: string; nextDataToCollect: string; sourceKey: string; sourceLabel: string; sourceUrl: string | null; status: "already_in_report" | "partially_available" | "not_collected" | "not_applicable" }>;
}
interface AiRecommendation {
  id: string; category: string; title: string; rationale: string; priority: "high" | "medium" | "low";
  actionSteps: string[]; expectedOutcome: string; validationPlan: string[]; prerequisites: string[];
  risk: "high" | "medium" | "low"; confidence: "moderate" | "low"; evidence: EvidenceReference[]; advisoryOnly: true;
}
interface Narrative {
  executiveSummary: string;
  explanations: Array<{ findingId: string; explanation: string; uncertainty: string }>;
  deepAnalysis?: DeepAnalysis;
  recommendations?: AiRecommendation[];
  model: string;
  generatedAt: string;
}
interface Props {
  provider: ProviderKey;
  campaignId: string;
  accountId?: string | null;
  campaignName: string;
  backendUrl: string;
  campaignStatus?: string | null;
  campaignDailyBudgetAmount?: number | null;
  campaignDailyBudgetPeriod?: string | null;
  onCampaignUpdated?: () => Promise<void>;
}

const SUMMARY_SEVERITY: Record<SummaryVerdict, "error" | "warning" | "success" | "info"> = {
  attention: "error",
  watch: "warning",
  on_target: "success",
  no_major_changes: "success",
  limited_data: "info",
  no_delivery: "warning",
};

const RANGE_OPTIONS: Array<{ value: RangeKey; label: string }> = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7d", label: "Last 7 days" },
  { value: "14d", label: "Last 14 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "thisMonth", label: "This month" },
  { value: "lastMonth", label: "Last month" },
  { value: "custom", label: "Custom range" },
];


function addUtcDays(value: string, amount: number): string {
  const date = new Date(value + "T00:00:00.000Z");
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function demoDayCount(since: string, until: string): number {
  const start = new Date(since + "T00:00:00.000Z").getTime();
  const end = new Date(until + "T00:00:00.000Z").getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 0;
  return Math.min(92, Math.round((end - start) / 86_400_000) + 1);
}

function rounded(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function makeDemoMetrics(
  provider: ProviderKey,
  values: { spend: number; impressions: number; clicks: number; conversions: number; conversionValue: number },
): Metrics {
  const spend = rounded(values.spend);
  const impressions = Math.round(values.impressions);
  const clicks = Math.round(values.clicks);
  const conversions = Math.round(values.conversions);
  const conversionValue = rounded(values.conversionValue);
  return {
    spend,
    impressions,
    reach: provider === "metaAds" ? (impressions > 0 ? Math.round(impressions / 1.55) : 0) : null,
    frequency: provider === "metaAds" && impressions > 0 ? 1.55 : null,
    clicks,
    linkClicks: provider === "metaAds" ? Math.round(clicks * 0.78) : null,
    ctr: impressions > 0 ? rounded((clicks / impressions) * 100, 2) : null,
    cpm: impressions > 0 ? rounded((spend / impressions) * 1000) : null,
    cpc: clicks > 0 ? rounded(spend / clicks) : null,
    conversions,
    conversionValue,
    cpa: conversions > 0 ? rounded(spend / conversions) : null,
    roas: spend > 0 ? rounded(conversionValue / spend, 2) : null,
  };
}

function buildDemoTrend(
  provider: ProviderKey,
  since: string,
  count: number,
  scenario: DemoScenario,
  scale: number,
): TrendPoint[] {
  return Array.from({ length: count }, (_, index) => {
    const date = addUtcDays(since, index);
    const pattern = 0.84 + ((index * 5) % 7) * 0.045;
    const activity = scenario === "zeroDelivery" ? 0 : pattern * scale;
    const spend = rounded(480 * activity);
    const impressions = Math.round(4_800 * activity);
    const comparisonPeriod = scale < 1;
    const clicks = Math.round((comparisonPeriod ? 180 : 140) * activity);
    const conversions = Math.round((comparisonPeriod ? 4 : 3) * activity);
    const conversionValue = rounded(conversions * (comparisonPeriod ? 1_750 : 1_450));
    return {
      date,
      metrics: makeDemoMetrics(provider, { spend, impressions, clicks, conversions, conversionValue }),
    };
  });
}

function totalDemoTrend(provider: ProviderKey, points: TrendPoint[]): Metrics {
  const totals = points.reduce(
    (result, point) => ({
      spend: result.spend + (point.metrics.spend ?? 0),
      impressions: result.impressions + (point.metrics.impressions ?? 0),
      clicks: result.clicks + (point.metrics.clicks ?? 0),
      conversions: result.conversions + (point.metrics.conversions ?? 0),
      conversionValue: result.conversionValue + (point.metrics.conversionValue ?? 0),
    }),
    { spend: 0, impressions: 0, clicks: 0, conversions: 0, conversionValue: 0 },
  );
  return makeDemoMetrics(provider, totals);
}

function scaleDemoMetrics(provider: ProviderKey, metrics: Metrics, share: number): Metrics {
  return makeDemoMetrics(provider, {
    spend: (metrics.spend ?? 0) * share,
    impressions: (metrics.impressions ?? 0) * share,
    clicks: (metrics.clicks ?? 0) * share,
    conversions: (metrics.conversions ?? 0) * share,
    conversionValue: (metrics.conversionValue ?? 0) * share,
  });
}

function demoMetricChange(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) return null;
  return rounded(((current - previous) / Math.abs(previous)) * 100, 1);
}

function makeDemoPeriod(provider: ProviderKey, since: string, until: string, fetchedAt: string): Period {
  return {
    since,
    until,
    timezone: "Asia/Calcutta",
    currency: "INR",
    attributionSetting: "Synthetic demo setting",
    source: {
      endpoint: "Local demo fixture — no provider API request",
      metricLevel: "campaign",
      apiVersion: "DEMO",
      attributionReportTime: provider === "metaAds" ? "conversion" : null,
    },
    freshness: "fresh",
    fetchedAt,
  };
}

function makeDemoEntity(
  provider: ProviderKey,
  id: string,
  name: string,
  level: "adSet" | "ad" | "assetGroup",
  current: Metrics,
  previous: Metrics,
  share: number,
  rank: number,
): EntityPerformanceRow {
  const metrics = scaleDemoMetrics(provider, current, share);
  const previousMetrics = scaleDemoMetrics(provider, previous, share);
  return {
    id,
    name,
    level,
    metrics,
    previousMetrics,
    changes: {
      spend: demoMetricChange(metrics.spend, previousMetrics.spend),
      impressions: demoMetricChange(metrics.impressions, previousMetrics.impressions),
      clicks: demoMetricChange(metrics.clicks, previousMetrics.clicks),
      ctr: demoMetricChange(metrics.ctr, previousMetrics.ctr),
      conversions: demoMetricChange(metrics.conversions, previousMetrics.conversions),
      conversionValue: demoMetricChange(metrics.conversionValue, previousMetrics.conversionValue),
    },
    rank,
    isBest: rank === 1,
  };
}

function makeDemoSegmentBreakdown(
  provider: ProviderKey,
  category: SegmentBreakdown["category"],
  labels: string[],
  current: Metrics,
  previous: Metrics,
  scenario: DemoScenario,
): SegmentBreakdown {
  const shares = labels.length === 2 ? [0.64, 0.36] : labels.length === 3 ? [0.46, 0.34, 0.2] : [0.3, 0.26, 0.2, 0.14, 0.1];
  const rows: SegmentPerformanceRow[] = labels.map((label, index) => {
    const share = shares[index] ?? 1 / Math.max(1, labels.length);
    const metrics = scaleDemoMetrics(provider, current, share);
    const previousMetrics = scaleDemoMetrics(provider, previous, share);
    return {
      id: `demo-${category}-${index + 1}`,
      dimension: category,
      label,
      metrics,
      previousMetrics,
      changes: {
        spend: demoMetricChange(metrics.spend, previousMetrics.spend),
        impressions: demoMetricChange(metrics.impressions, previousMetrics.impressions),
        clicks: demoMetricChange(metrics.clicks, previousMetrics.clicks),
        ctr: demoMetricChange(metrics.ctr, previousMetrics.ctr),
        conversions: demoMetricChange(metrics.conversions, previousMetrics.conversions),
        conversionValue: demoMetricChange(metrics.conversionValue, previousMetrics.conversionValue),
      },
      contribution: {
        spend: (current.spend ?? 0) > 0 ? rounded(share * 100, 1) : null,
        impressions: (current.impressions ?? 0) > 0 ? rounded(share * 100, 1) : null,
        clicks: (current.clicks ?? 0) > 0 ? rounded(share * 100, 1) : null,
        conversions: (current.conversions ?? 0) > 0 ? rounded(share * 100, 1) : null,
      },
      rank: index + 1,
      isBest: index === 0 && (current.spend ?? 0) > 0,
      sampleStatus: scenario === "zeroDelivery" ? "low" : "sufficient",
    };
  });
  const unsupported = provider === "metaAds" && category === "keyword";
  return {
    category,
    status: unsupported ? "unsupported" : rows.length > 0 ? "available" : "empty",
    rankingMetric: "clicks",
    rankingLabel: "Clicks",
    rows: unsupported ? [] : rows,
    bestSegment: !unsupported && rows.length > 0 ? rows[0] ?? null : null,
    sourceEndpoints: [provider === "googleAds" ? "Google Ads demo fixture" : "Meta Ads demo fixture"],
    limitations: unsupported
      ? ["Meta Ads does not provide a standard targeted-keyword performance breakdown."]
      : scenario === "zeroDelivery" && rows.length > 0
        ? ["This sample intentionally contains zero activity to exercise low-sample handling."]
        : [],
    partial: false,
    advisoryOnly: true,
  };
}

function createCampaignInsightsDemoReport(
  provider: ProviderKey,
  dates: { since: string; until: string },
  scenario: DemoScenario,
): Report | null {
  const count = demoDayCount(dates.since, dates.until);
  if (!count) return null;
  const previousSince = addUtcDays(dates.since, -count);
  const previousUntil = addUtcDays(dates.since, -1);
  const fetchedAt = new Date().toISOString();
  const currentTrend = buildDemoTrend(provider, dates.since, count, scenario, 1);
  const previousTrend = buildDemoTrend(provider, previousSince, count, scenario, 0.78);
  const currentMetrics = totalDemoTrend(provider, currentTrend);
  const previousMetrics = totalDemoTrend(provider, previousTrend);
  const performanceSample = scenario === "performance";

  const groupRows = performanceSample ? [
    makeDemoEntity(provider, "demo-group-1", provider === "googleAds" ? "High-intent Search" : "Website visitors", "adSet", currentMetrics, previousMetrics, 0.64, 1),
    makeDemoEntity(provider, "demo-group-2", provider === "googleAds" ? "Product discovery" : "Broad prospecting", "adSet", currentMetrics, previousMetrics, 0.36, 2),
  ] : [];
  const adRows = performanceSample ? [
    makeDemoEntity(provider, "demo-ad-1", "Responsive ad — product benefits", "ad", currentMetrics, previousMetrics, 0.58, 1),
    makeDemoEntity(provider, "demo-ad-2", "Responsive ad — seasonal offer", "ad", currentMetrics, previousMetrics, 0.42, 2),
  ] : [];

  const segmentItems = provider === "googleAds" ? {
    placement: performanceSample ? ["Google Search", "Search Partners"] : [],
    audience: ["Age 18–24", "Age 25–34", "Age 35–44", "Female", "Male"],
    device: performanceSample ? ["Mobile", "Desktop"] : [],
    keyword: ["home decor (broad)", "minimalist furniture (phrase)"],
  } : {
    placement: performanceSample ? ["Instagram Feed", "Facebook Feed", "Instagram Stories"] : [],
    audience: ["Age 25–34", "Age 35–44", "Female", "Male"],
    device: performanceSample ? ["Mobile", "Desktop"] : [],
    keyword: [],
  };

  // Keep illustrative review suggestions available before the optional AI narrative is generated.
  const findings: Finding[] = [];
  const recommendations: Recommendation[] = buildDemoReviewRecommendations({
    provider,
    scenario,
    currentMetrics,
    previousMetrics,
  });

  return {
    current: {
      metrics: currentMetrics,
      period: makeDemoPeriod(provider, dates.since, dates.until, fetchedAt),
      partial: false,
      limitations: ["Synthetic demo data; it is not returned by Google Ads or Meta."],
      trend: currentTrend,
    },
    previous: {
      metrics: previousMetrics,
      period: makeDemoPeriod(provider, previousSince, previousUntil, fetchedAt),
      partial: false,
      limitations: ["Synthetic comparison data."],
      trend: previousTrend,
    },
    findings,
    recommendations,
    coverage: {
      complete: true,
      reasons: scenario === "zeroDelivery"
        ? ["This demo scenario intentionally contains zero delivery and zero-valued segment samples."]
        : [],
    },
    hierarchy: {
      rankingMetric: "clicks",
      rankingLabel: "Clicks",
      adSets: groupRows,
      ads: adRows,
      assetGroups: [],
      bestAdSet: groupRows[0] ?? null,
      bestAd: adRows[0] ?? null,
      bestAssetGroup: null,
      recommendations: [],
      limitations: performanceSample ? [] : ["The zero-delivery demo intentionally has no measurable ad or ad-group performance rows."],
    },
    segments: {
      placement: makeDemoSegmentBreakdown(provider, "placement", segmentItems.placement, currentMetrics, previousMetrics, scenario),
      audience: makeDemoSegmentBreakdown(provider, "audience", segmentItems.audience, currentMetrics, previousMetrics, scenario),
      device: makeDemoSegmentBreakdown(provider, "device", segmentItems.device, currentMetrics, previousMetrics, scenario),
      keyword: makeDemoSegmentBreakdown(provider, "keyword", segmentItems.keyword, currentMetrics, previousMetrics, scenario),
    },
    budgetGuidance: {
      status: "withheld",
      range: null,
      advisoryOnly: true,
      reason: "A live budget recommendation requires verified advertising-account history and provider-native evidence.",
    },
  };
}

function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
function rangeDates(range: RangeKey, customSince: string, customUntil: string): { since: string; until: string } {
  if (range === "custom") return { since: customSince, until: customUntil };
  const today = new Date();
  if (range === "today") return { since: dateKey(today), until: dateKey(today) };
  if (range === "yesterday") {
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    return { since: dateKey(yesterday), until: dateKey(yesterday) };
  }
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (range === "thisMonth") {
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const end = yesterday >= monthStart ? yesterday : today;
    return { since: dateKey(monthStart), until: dateKey(end) };
  }
  if (range === "lastMonth") {
    const monthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const monthEnd = new Date(today.getFullYear(), today.getMonth(), 0);
    return { since: dateKey(monthStart), until: dateKey(monthEnd) };
  }
  const days = Number.parseInt(range, 10);
  const start = new Date(yesterday);
  start.setDate(start.getDate() - (days - 1));
  return { since: dateKey(start), until: dateKey(yesterday) };
}
function formatNumber(value: number | null): string {
  return value === null ? "—" : new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
}
function formatMoney(value: number | null, currency: string | null): string {
  if (value === null) return "—";
  if (!currency) return formatNumber(value);
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${formatNumber(value)} ${currency}`;
  }
}
function metricValue(key: keyof Metrics, metrics: Metrics, currency: string | null): string {
  if (key === "spend" || key === "cpm" || key === "cpc" || key === "cpa" || key === "conversionValue") return formatMoney(metrics[key], currency);
  if (key === "ctr") return metrics.ctr === null ? "—" : `${formatNumber(metrics.ctr)}%`;
  if (key === "roas") return metrics.roas === null ? "—" : `${formatNumber(metrics.roas)}x`;
  return formatNumber(metrics[key]);
}
function formatMetricAmount(key: keyof Metrics, value: number | null, currency: string | null): string {
  if (value === null) return "—";
  if (key === "spend" || key === "cpm" || key === "cpc" || key === "cpa" || key === "conversionValue") return formatMoney(value, currency);
  if (key === "ctr") return formatNumber(value) + "%";
  if (key === "roas") return formatNumber(value) + "x";
  return formatNumber(value);
}

function formatChange(value: number | null): string {
  if (value === null) return "No comparable data";
  return (value > 0 ? "+" : "") + value.toFixed(1) + "% vs previous period";
}
function formatShare(value: number | null): string {
  return value === null ? "—" : value.toFixed(1) + "%";
}
function delta(current: number | null, previous: number | null): string {
  if (current === null || previous === null || previous === 0) return "No comparable data";
  const change = ((current - previous) / Math.abs(previous)) * 100;
  return `${change > 0 ? "+" : ""}${change.toFixed(1)}% vs previous period`;
}


type TrendMetric = "spend" | "impressions" | "clicks" | "conversions";

function trendCoordinates(
  points: TrendPoint[] | undefined,
  metric: TrendMetric,
  maximum: number,
  count: number,
): Array<{ x: number; y: number } | null> {
  return Array.from({ length: count }, (_, index) => {
    const value = points?.[index]?.metrics[metric] ?? null;
    if (value === null || !Number.isFinite(value)) return null;
    const x = count <= 1 ? 250 : 12 + (index / (count - 1)) * 476;
    const y = 78 - (Math.max(0, value) / maximum) * 64;
    return { x, y };
  });
}

function trendPath(coordinates: Array<{ x: number; y: number } | null>): string {
  let path = "";
  let drawing = false;
  for (const point of coordinates) {
    if (!point) {
      drawing = false;
      continue;
    }
    path += (drawing ? " L" : " M") + point.x.toFixed(1) + " " + point.y.toFixed(1);
    drawing = true;
  }
  return path.trim();
}

function DailyTrendChart({
  title,
  metric,
  current,
  previous,
  currency,
}: {
  title: string;
  metric: TrendMetric;
  current: TrendPoint[] | undefined;
  previous: TrendPoint[] | undefined;
  currency: string | null;
}) {
  const count = Math.max(current?.length ?? 0, previous?.length ?? 0);
  const values = [
    ...(current ?? []).map((point) => point.metrics[metric]),
    ...(previous ?? []).map((point) => point.metrics[metric]),
  ].filter((value): value is number => value !== null && Number.isFinite(value));
  const maximum = Math.max(1, ...values);
  const currentCoordinates = trendCoordinates(current, metric, maximum, count);
  const previousCoordinates = trendCoordinates(previous, metric, maximum, count);
  const latest = (points: TrendPoint[] | undefined) => [...(points ?? [])]
    .reverse()
    .find((point) => point.metrics[metric] !== null)?.metrics[metric] ?? null;

  return (
    <Box sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.5, minWidth: 0 }}>
      <Typography variant="subtitle2" fontWeight={800}>{title}</Typography>
      {values.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
          Daily values are unavailable for this period.
        </Typography>
      ) : (
        <>
          <svg viewBox="0 0 500 92" role="img" aria-label={title + " daily trend, current period compared with previous period"} width="100%" height="92" style={{ color: "var(--mui-palette-primary-main)" }}>
            <line x1="8" y1="82" x2="492" y2="82" stroke="currentColor" opacity="0.18" />
            <path d={trendPath(previousCoordinates)} fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray="6 5" opacity="0.35" />
            <path d={trendPath(currentCoordinates)} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            {currentCoordinates.map((point, index) => point ? <circle key={"current-" + index} cx={point.x} cy={point.y} r="2.8" fill="currentColor" /> : null)}
          </svg>
          <Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: "wrap", alignItems: "center" }}>
            <Stack direction="row" spacing={0.6} sx={{ alignItems: "center" }}>
              <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: "primary.main" }} />
              <Typography variant="caption" color="text.secondary">Current: {formatMetricAmount(metric, latest(current), currency)}</Typography>
            </Stack>
            <Stack direction="row" spacing={0.6} sx={{ alignItems: "center" }}>
              <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: "text.disabled" }} />
              <Typography variant="caption" color="text.secondary">Previous: {formatMetricAmount(metric, latest(previous), currency)}</Typography>
            </Stack>
          </Stack>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
            {current?.[0]?.date ?? "—"} to {current?.[current.length - 1]?.date ?? "—"}
          </Typography>
        </>
      )}
    </Box>
  );
}

export default function CampaignInsightsPanel({
  provider,
  campaignId,
  accountId = null,
  campaignName,
  backendUrl,
  campaignStatus = null,
  campaignDailyBudgetAmount = null,
  campaignDailyBudgetPeriod = null,
  onCampaignUpdated,
}: Props) {
  const [range, setRange] = useState<RangeKey>("30d");
  const [customSince, setCustomSince] = useState("");
  const [customUntil, setCustomUntil] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [narrative, setNarrative] = useState<Narrative | null>(null);
  const [activeReportTab, setActiveReportTab] = useState<"analysis" | "recommendations">("analysis");
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [showDataDetails, setShowDataDetails] = useState(false);
  const targetsUrl = `${backendUrl}/api/campaign-insights/${provider}/${encodeURIComponent(campaignId)}/targets`;
  // Targets belong to one campaign: the state remembers which URL it was loaded for, so a
  // campaign switch never shows the previous campaign's targets while the new ones load.
  const [targetsState, setTargetsState] = useState<{ key: string; value: AdvertiserTargets | null; error: string | null }>({ key: "", value: null, error: null });
  const targets = targetsState.key === targetsUrl ? targetsState.value : null;
  const targetsError = targetsState.key === targetsUrl ? targetsState.error : null;
  const [targetEditorOpen, setTargetEditorOpen] = useState(false);
  const [targetCpaInput, setTargetCpaInput] = useState("");
  const [targetRoasInput, setTargetRoasInput] = useState("");
  const [targetSaving, setTargetSaving] = useState(false);
  const [targetFormError, setTargetFormError] = useState<string | null>(null);
  const targetRequestSequence = useRef(0);
  const [demoScenario, setDemoScenario] = useState<DemoScenario>("performance");
  const [budgetApplyDialogOpen, setBudgetApplyDialogOpen] = useState(false);
  const [budgetApplyChange, setBudgetApplyChange] = useState<{ currentAmount: number; proposedAmount: number; currency: string | null } | null>(null);
  const [budgetApplyPreview, setBudgetApplyPreview] = useState<{ providerValidated: boolean; message: string } | null>(null);
  const [budgetApplyLoading, setBudgetApplyLoading] = useState(false);
  const [budgetApplyApplying, setBudgetApplyApplying] = useState(false);
  const [budgetApplyApproved, setBudgetApplyApproved] = useState(false);
  const [budgetApplyComplete, setBudgetApplyComplete] = useState(false);
  const [budgetApplyError, setBudgetApplyError] = useState<string | null>(null);
  const [enableCampaignDialogOpen, setEnableCampaignDialogOpen] = useState(false);
  const [enableCampaignPreview, setEnableCampaignPreview] = useState<{ providerValidated: boolean; message: string } | null>(null);
  const [enableCampaignLoading, setEnableCampaignLoading] = useState(false);
  const [enableCampaignApplying, setEnableCampaignApplying] = useState(false);
  const [enableCampaignApproved, setEnableCampaignApproved] = useState(false);
  const [enableCampaignComplete, setEnableCampaignComplete] = useState(false);
  const [enableCampaignError, setEnableCampaignError] = useState<string | null>(null);
  const [providerRecommendationDialogOpen, setProviderRecommendationDialogOpen] = useState(false);
  const [selectedProviderRecommendation, setSelectedProviderRecommendation] = useState<ProviderNativeRecommendation | null>(null);
  const [providerRecommendationPreview, setProviderRecommendationPreview] = useState<{ previewValidated: boolean; message: string } | null>(null);
  const [providerRecommendationLoading, setProviderRecommendationLoading] = useState(false);
  const [providerRecommendationApplying, setProviderRecommendationApplying] = useState(false);
  const [providerRecommendationApproved, setProviderRecommendationApproved] = useState(false);
  const [providerRecommendationComplete, setProviderRecommendationComplete] = useState(false);
  const [providerRecommendationError, setProviderRecommendationError] = useState<string | null>(null);
  const [recommendationDecisions, setRecommendationDecisions] = useState<Record<string, "ACCEPTED" | "REJECTED">>({});
  const [recommendationDecisionSaving, setRecommendationDecisionSaving] = useState<Record<string, boolean>>({});
  const [recommendationDecisionError, setRecommendationDecisionError] = useState<string | null>(null);
  const recommendationDraftId = useMemo(
    () => ("campaign-insights:" + provider + ":" + (accountId ?? "unknown") + ":" + campaignId).slice(0, 128),
    [accountId, campaignId, provider],
  );
  const requestSequence = useRef(0);
  const analyzingRef = useRef(false);
  const budgetApplySubmittingRef = useRef(false);
  const enableCampaignSubmittingRef = useRef(false);
  const providerRecommendationSubmittingRef = useRef(false);
  const budgetIdempotencyKeyRef = useRef<string | null>(null);
  const enableIdempotencyKeyRef = useRef<string | null>(null);
  const recommendationIdempotencyKeyRef = useRef<string | null>(null);

  const dates = useMemo(() => rangeDates(range, customSince, customUntil), [range, customSince, customUntil]);
  const validDates = /^\d{4}-\d{2}-\d{2}$/.test(dates.since)
    && /^\d{4}-\d{2}-\d{2}$/.test(dates.until)
    && dates.since <= dates.until;
  const demoReport = useMemo(
    () => createCampaignInsightsDemoReport(provider, dates, demoScenario),
    [provider, dates.since, dates.until, demoScenario],
  );

  const requestReport = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setAnalyzing(false);
    if (!validDates) {
      setReport(null);
      setNarrative(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setReport(null);
    setNarrative(null);
    try {
      const tokenResponse = await axios.get("/api/token");
      const token = tokenResponse.data?.token;
      if (typeof token !== "string" || !token.trim()) throw new Error("Your session has expired. Please sign in again.");
      const response = await axios.get(
        `${backendUrl}/api/campaign-insights/${provider}/${encodeURIComponent(campaignId)}/report`,
        { headers: { Authorization: `Bearer ${token}` }, params: { ...dates, range } },
      );
      if (requestId !== requestSequence.current) return;
      if (!response.data?.success || !response.data.analysis) throw new Error(response.data?.message || "Campaign report could not be loaded.");
      setReport(response.data.analysis as Report);
    } catch (requestError) {
      if (requestId !== requestSequence.current) return;
      setReport(null);
      setError(axios.isAxiosError(requestError)
        ? String(requestError.response?.data?.message || requestError.message)
        : requestError instanceof Error ? requestError.message : "Campaign report could not be loaded.");
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [backendUrl, campaignId, dates, provider, range, validDates]);

  useEffect(() => {
    if (!isDemoMode) void requestReport();
  }, [requestReport, isDemoMode]);

  useEffect(() => {
    if (isDemoMode) return;
    const requestId = ++targetRequestSequence.current;
    void (async () => {
      try {
        const tokenResponse = await axios.get("/api/token");
        const token = tokenResponse.data?.token;
        if (typeof token !== "string" || !token.trim()) throw new Error("Your session has expired. Please sign in again.");
        const response = await axios.get(targetsUrl, { headers: { Authorization: `Bearer ${token}` } });
        if (requestId !== targetRequestSequence.current) return;
        if (!response.data?.success) throw new Error(response.data?.message || "Your targets could not be loaded.");
        setTargetsState({ key: targetsUrl, value: (response.data.targets ?? null) as AdvertiserTargets | null, error: null });
      } catch {
        if (requestId !== targetRequestSequence.current) return;
        setTargetsState({ key: targetsUrl, value: null, error: "Your targets could not be loaded right now." });
      }
    })();
  }, [targetsUrl, isDemoMode]);

  const saveTargets = useCallback(async (values: { targetCpa: number | null; targetRoas: number | null }) => {
    setTargetSaving(true);
    setTargetFormError(null);
    try {
      const tokenResponse = await axios.get("/api/token");
      const token = tokenResponse.data?.token;
      if (typeof token !== "string" || !token.trim()) throw new Error("Your session has expired. Please sign in again.");
      const response = await axios.put(targetsUrl, values, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.data?.success) throw new Error(response.data?.message || "Your targets could not be saved.");
      targetRequestSequence.current += 1;
      setTargetsState({ key: targetsUrl, value: (response.data.targets ?? null) as AdvertiserTargets | null, error: null });
      setTargetEditorOpen(false);
    } catch (saveError) {
      setTargetFormError(axios.isAxiosError(saveError)
        ? String(saveError.response?.data?.message || "Your targets could not be saved.")
        : saveError instanceof Error ? saveError.message : "Your targets could not be saved.");
    } finally {
      setTargetSaving(false);
    }
  }, [targetsUrl]);

  const openTargetEditor = () => {
    setTargetCpaInput(targets?.targetCpa != null ? String(targets.targetCpa) : "");
    setTargetRoasInput(targets?.targetRoas != null ? String(targets.targetRoas) : "");
    setTargetFormError(null);
    setTargetEditorOpen(true);
  };
  const submitTargetForm = () => {
    const cpa = parseTargetField(targetCpaInput);
    const roas = parseTargetField(targetRoasInput);
    if (!cpa.ok || !roas.ok) {
      setTargetFormError("Enter a number greater than zero, or leave the field empty for no target.");
      return;
    }
    void saveTargets({ targetCpa: cpa.value, targetRoas: roas.value });
  };

  useEffect(() => {
    let cancelled = false;
    if (isDemoMode || !accountId) {
      setRecommendationDecisions({});
      return () => {
        cancelled = true;
      };
    }

    void (async () => {
      try {
        const tokenResponse = await axios.get("/api/token");
        const token = tokenResponse.data?.token;
        if (typeof token !== "string" || !token.trim()) return;
        const events = await loadAiDecisionEvents(token, {
          draftId: recommendationDraftId,
          draftType: "MANUAL_CAMPAIGN",
          limit: 100,
        });
        if (cancelled) return;
        const decisions: Record<string, "ACCEPTED" | "REJECTED"> = {};
        for (const event of events) {
          const suggestionId = typeof event.suggestionId === "string" ? event.suggestionId : "";
          if (!suggestionId) continue;
          if (event.eventType === "SUGGESTION_ACCEPTED") decisions[suggestionId] = "ACCEPTED";
          if (event.eventType === "SUGGESTION_REJECTED") decisions[suggestionId] = "REJECTED";
        }
        setRecommendationDecisions(decisions);
      } catch {
        // Decision history is supplemental; report loading remains available.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [accountId, isDemoMode, recommendationDraftId]);

  useEffect(() => {
    if (!isDemoMode) return;
    requestSequence.current += 1;
    setLoading(false);
    setAnalyzing(false);
    setError(null);
    setNarrative(null);
    setReport(validDates ? demoReport : null);
  }, [demoReport, isDemoMode, validDates]);

  const toggleDemoMode = () => {
    requestSequence.current += 1;
    setLoading(false);
    setAnalyzing(false);
    setError(null);
    setNarrative(null);
    if (isDemoMode) {
      setReport(null);
      setIsDemoMode(false);
      return;
    }
    setIsDemoMode(true);
    setReport(validDates ? demoReport : null);
  };

  const explainWithAi = async () => {
    if (!validDates || analyzing || analyzingRef.current || (isDemoMode && !demoReport)) return;
    analyzingRef.current = true;
    const requestId = ++requestSequence.current;
    setAnalyzing(true);
    setError(null);
    setNarrative(null);
    try {
      const tokenResponse = await axios.get("/api/token");
      const token = tokenResponse.data?.token;
      if (typeof token !== "string" || !token.trim()) throw new Error("Your session has expired. Please sign in again.");

      const endpoint = isDemoMode
        ? `${backendUrl}/api/campaign-insights/demo/analyze`
        : `${backendUrl}/api/campaign-insights/${provider}/${encodeURIComponent(campaignId)}/analyze`;
      const requestBody = isDemoMode
        ? {
            provider,
            range: "custom",
            ...dates,
            currentMetrics: demoReport!.current.metrics,
            previousMetrics: demoReport!.previous.metrics,
          }
        : { ...dates, range };
      const response = await axios.post(
        endpoint,
        requestBody,
        { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } },
      );
      if (requestId !== requestSequence.current) return;
      if (!response.data?.success || !response.data.analysis || !response.data.narrative) {
        throw new Error(response.data?.message || "AI explanation could not be generated.");
      }

      if (isDemoMode) {
        const analyzed = response.data.analysis as Pick<Report, "findings" | "recommendations" | "coverage" | "hierarchy" | "segments">;
        setReport(demoReport ? {
          ...demoReport,
          findings: analyzed.findings,
          recommendations: [
            ...demoReport.recommendations,
            ...analyzed.recommendations.filter((recommendation) =>
              !demoReport.recommendations.some((sample) => sample.id === recommendation.id),
            ),
          ],
          coverage: analyzed.coverage,
          hierarchy: analyzed.hierarchy,
          segments: analyzed.segments,
        } : null);
      } else {
        setReport(response.data.analysis as Report);
      }
      setNarrative(response.data.narrative as Narrative);
    } catch (requestError) {
      if (requestId !== requestSequence.current) return;
      setError(axios.isAxiosError(requestError)
        ? String(requestError.response?.data?.message || requestError.message)
        : requestError instanceof Error ? requestError.message : "AI explanation could not be generated.");
    } finally {
      analyzingRef.current = false;
      if (requestId === requestSequence.current) setAnalyzing(false);
    }
  };

  const runBudgetApplyPreview = async (change: { currentAmount: number; proposedAmount: number; currency: string | null }) => {
    setBudgetApplyLoading(true);
    setBudgetApplyPreview(null);
    setBudgetApplyError(null);
    setBudgetApplyApproved(false);
    setBudgetApplyComplete(false);
    try {
      const tokenResponse = await axios.get("/api/token");
      const token = tokenResponse.data?.token;
      if (typeof token !== "string" || !token.trim()) throw new Error("Your session has expired. Please sign in again.");
      const response = await axios.post(
        `${backendUrl}/api/campaign-insights/googleAds/${encodeURIComponent(campaignId)}/apply-budget`,
        {
          mode: "preview",
          range,
          ...dates,
          budgetAmount: change.proposedAmount,
          expectedCurrentDailyAmount: change.currentAmount,
        },
        { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } },
      );
      if (!response.data?.success || response.data?.providerValidated !== true) {
        throw new Error(response.data?.message || "Google Ads could not validate this budget change.");
      }
      setBudgetApplyPreview({
        providerValidated: true,
        message: String(response.data.message || "Google Ads validated this change. No budget has been modified."),
      });
    } catch (requestError) {
      setBudgetApplyError(axios.isAxiosError(requestError)
        ? String(requestError.response?.data?.message || requestError.message)
        : requestError instanceof Error ? requestError.message : "Budget validation failed.");
    } finally {
      setBudgetApplyLoading(false);
    }
  };

  const openBudgetApplyDialog = () => {
    const guidance = report?.budgetGuidance;
    if (
      isDemoMode
      || provider !== "googleAds"
      || guidance?.status !== "recommended"
      || guidance.source !== "google_ads_recommendation"
      || typeof guidance.currentDailyAmount !== "number"
      || typeof guidance.recommendedDailyAmount !== "number"
    ) return;
    const change = {
      currentAmount: guidance.currentDailyAmount,
      proposedAmount: guidance.recommendedDailyAmount,
      currency: guidance.currency ?? currency,
    };
    budgetIdempotencyKeyRef.current = globalThis.crypto.randomUUID();
    setBudgetApplyChange(change);
    setBudgetApplyDialogOpen(true);
    void runBudgetApplyPreview(change);
  };

  const applyBudgetRecommendation = async () => {
    if (
      !budgetApplyChange ||
      !budgetApplyPreview?.providerValidated ||
      !budgetApplyApproved ||
      budgetApplyApplying ||
      budgetApplySubmittingRef.current
    ) return;
    budgetApplySubmittingRef.current = true;
    setBudgetApplyApplying(true);
    setBudgetApplyError(null);
    const idempotencyKey =
      budgetIdempotencyKeyRef.current ?? (budgetIdempotencyKeyRef.current = globalThis.crypto.randomUUID());
    try {
      const tokenResponse = await axios.get("/api/token");
      const token = tokenResponse.data?.token;
      if (typeof token !== "string" || !token.trim()) throw new Error("Your session has expired. Please sign in again.");
      const response = await axios.post(
        `${backendUrl}/api/campaign-insights/googleAds/${encodeURIComponent(campaignId)}/apply-budget`,
        {
          mode: "apply",
          confirm: true,
          range,
          ...dates,
          budgetAmount: budgetApplyChange.proposedAmount,
          expectedCurrentDailyAmount: budgetApplyChange.currentAmount,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
        },
      );
      if (!response.data?.success || response.data?.applied !== true) {
        throw new Error(response.data?.message || "Google Ads did not confirm the budget update.");
      }
      budgetIdempotencyKeyRef.current = null;
      setBudgetApplyComplete(true);
      setBudgetApplyApproved(false);
      setBudgetApplyPreview({
        providerValidated: true,
        message: response.data.auditRecorded
          ? "Budget applied successfully and recorded in campaign history."
          : "Budget applied successfully. The provider update succeeded, but no matching AdSyntra campaign history record was available.",
      });
      void requestReport();
    } catch (requestError) {
      setBudgetApplyError(axios.isAxiosError(requestError)
        ? String(requestError.response?.data?.message || requestError.message)
        : requestError instanceof Error ? requestError.message : "The approved budget change could not be applied.");
    } finally {
      budgetApplySubmittingRef.current = false;
      setBudgetApplyApplying(false);
    }
  };

  const runEnableCampaignPreview = async () => {
    setEnableCampaignLoading(true);
    setEnableCampaignPreview(null);
    setEnableCampaignError(null);
    setEnableCampaignApproved(false);
    setEnableCampaignComplete(false);
    try {
      const tokenResponse = await axios.get("/api/token");
      const token = tokenResponse.data?.token;
      if (typeof token !== "string" || !token.trim()) throw new Error("Your session has expired. Please sign in again.");
      const response = await axios.post(
        `${backendUrl}/api/campaign-insights/googleAds/${encodeURIComponent(campaignId)}/enable-paused`,
        { mode: "preview" },
        { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } },
      );
      if (!response.data?.success || response.data?.providerValidated !== true) {
        throw new Error(response.data?.message || "Google Ads could not validate enabling this campaign.");
      }
      setEnableCampaignPreview({
        providerValidated: true,
        message: String(response.data.message || "Google Ads validated the enable action. The campaign remains paused."),
      });
    } catch (requestError) {
      setEnableCampaignError(axios.isAxiosError(requestError)
        ? String(requestError.response?.data?.message || requestError.message)
        : requestError instanceof Error ? requestError.message : "Campaign enable validation failed.");
    } finally {
      setEnableCampaignLoading(false);
    }
  };

  const openEnableCampaignDialog = () => {
    if (isDemoMode || provider !== "googleAds" || campaignStatus?.toUpperCase() !== "PAUSED") return;
    enableIdempotencyKeyRef.current = globalThis.crypto.randomUUID();
    setEnableCampaignDialogOpen(true);
    void runEnableCampaignPreview();
  };

  const confirmEnableCampaign = async () => {
    if (
      !enableCampaignPreview?.providerValidated ||
      !enableCampaignApproved ||
      enableCampaignApplying ||
      enableCampaignSubmittingRef.current
    ) return;
    enableCampaignSubmittingRef.current = true;
    setEnableCampaignApplying(true);
    setEnableCampaignError(null);
    const idempotencyKey =
      enableIdempotencyKeyRef.current ?? (enableIdempotencyKeyRef.current = globalThis.crypto.randomUUID());
    try {
      const tokenResponse = await axios.get("/api/token");
      const token = tokenResponse.data?.token;
      if (typeof token !== "string" || !token.trim()) throw new Error("Your session has expired. Please sign in again.");
      const response = await axios.post(
        `${backendUrl}/api/campaign-insights/googleAds/${encodeURIComponent(campaignId)}/enable-paused`,
        { mode: "apply", confirm: true },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
        },
      );
      if (!response.data?.success || response.data?.applied !== true) {
        throw new Error(response.data?.message || "Google Ads did not confirm enabling this campaign.");
      }
      enableIdempotencyKeyRef.current = null;
      setEnableCampaignComplete(true);
      setEnableCampaignApproved(false);
      setEnableCampaignPreview({
        providerValidated: true,
        message: response.data.auditRecorded
          ? "Campaign enabled successfully and recorded in campaign history."
          : "Campaign enabled successfully. No matching AdSyntra campaign history record was available.",
      });
      void Promise.resolve(onCampaignUpdated?.()).catch(() => {});
      void requestReport();
    } catch (requestError) {
      setEnableCampaignError(axios.isAxiosError(requestError)
        ? String(requestError.response?.data?.message || requestError.message)
        : requestError instanceof Error ? requestError.message : "The campaign could not be enabled.");
    } finally {
      enableCampaignSubmittingRef.current = false;
      setEnableCampaignApplying(false);
    }
  };

  const openProviderRecommendationDialog = async (recommendation: ProviderNativeRecommendation) => {
    if (isDemoMode || provider !== "googleAds" || !accountId) return;
    recommendationIdempotencyKeyRef.current =
      "campaign-insight-recommendation:" + globalThis.crypto.randomUUID();
    setSelectedProviderRecommendation(recommendation);
    setProviderRecommendationDialogOpen(true);
    setProviderRecommendationPreview(null);
    setProviderRecommendationApproved(false);
    setProviderRecommendationComplete(false);
    setProviderRecommendationError(null);
    setProviderRecommendationLoading(true);
    try {
      const tokenResponse = await axios.get("/api/token");
      const token = tokenResponse.data?.token;
      if (typeof token !== "string" || !token.trim()) throw new Error("Your session has expired. Please sign in again.");
      const response = await axios.post(
        `${backendUrl}/api/campaign-insights/googleAds/${encodeURIComponent(campaignId)}/apply-provider-recommendation`,
        { mode: "preview", recommendationResourceName: recommendation.resourceName },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!response.data?.success || response.data.previewValidated !== true) {
        throw new Error(response.data?.message || "The Google Ads recommendation could not be rechecked.");
      }
      const verifiedPreview = response.data.preview && typeof response.data.preview === "object"
        ? response.data.preview as Record<string, unknown>
        : {};
      setSelectedProviderRecommendation((current) => current ? {
        ...current,
        details: Array.isArray(verifiedPreview.details)
          ? verifiedPreview.details.filter((item): item is string => typeof item === "string")
          : current.details,
        impactEstimate: Array.isArray(verifiedPreview.impactEstimate)
          ? verifiedPreview.impactEstimate.filter((item): item is { metric: string; baseline: number; potential: number } =>
              Boolean(item)
              && typeof item === "object"
              && typeof (item as { metric?: unknown }).metric === "string"
              && typeof (item as { baseline?: unknown }).baseline === "number"
              && typeof (item as { potential?: unknown }).potential === "number")
          : current.impactEstimate,
        impactEstimateNote: typeof verifiedPreview.impactEstimateNote === "string"
          ? verifiedPreview.impactEstimateNote
          : current.impactEstimateNote,
      } : current);
      setProviderRecommendationPreview({
        previewValidated: true,
        message: response.data.message || "Google Ads confirms the recommendation is still active.",
      });
    } catch (requestError) {
      setProviderRecommendationError(
        axios.isAxiosError(requestError)
          ? String(requestError.response?.data?.message || requestError.message)
          : requestError instanceof Error
            ? requestError.message
            : "The Google Ads recommendation could not be rechecked.",
      );
    } finally {
      setProviderRecommendationLoading(false);
    }
  };

  const confirmApplyProviderRecommendation = async () => {
    if (
      !selectedProviderRecommendation
      || !providerRecommendationPreview?.previewValidated
      || !providerRecommendationApproved
      || providerRecommendationApplying
      || providerRecommendationSubmittingRef.current
    ) return;
    providerRecommendationSubmittingRef.current = true;
    setProviderRecommendationApplying(true);
    setProviderRecommendationError(null);
    const idempotencyKey =
      recommendationIdempotencyKeyRef.current ??
      (recommendationIdempotencyKeyRef.current =
        "campaign-insight-recommendation:" + globalThis.crypto.randomUUID());
    try {
      const tokenResponse = await axios.get("/api/token");
      const token = tokenResponse.data?.token;
      if (typeof token !== "string" || !token.trim()) throw new Error("Your session has expired. Please sign in again.");
      const response = await axios.post(
        `${backendUrl}/api/campaign-insights/googleAds/${encodeURIComponent(campaignId)}/apply-provider-recommendation`,
        {
          mode: "apply",
          confirm: true,
          recommendationResourceName: selectedProviderRecommendation.resourceName,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Idempotency-Key": idempotencyKey,
          },
        },
      );
      if (!response.data?.success || response.data.applied !== true) {
        throw new Error(response.data?.message || "Google Ads did not confirm applying this recommendation.");
      }
      recommendationIdempotencyKeyRef.current = null;
      setProviderRecommendationComplete(true);
      setProviderRecommendationApproved(false);
      setProviderRecommendationPreview({
        previewValidated: true,
        message: response.data.auditRecorded
          ? "Google Ads applied the recommendation and AdSyntra recorded the campaign history event."
          : "Google Ads applied the recommendation. No matching AdSyntra campaign history record was available.",
      });
      void Promise.resolve(onCampaignUpdated?.()).catch(() => {});
      void requestReport();
    } catch (requestError) {
      setProviderRecommendationError(
        axios.isAxiosError(requestError)
          ? String(requestError.response?.data?.message || requestError.message)
          : requestError instanceof Error
            ? requestError.message
            : "The Google Ads recommendation could not be applied.",
      );
    } finally {
      providerRecommendationSubmittingRef.current = false;
      setProviderRecommendationApplying(false);
    }
  };

  const saveRecommendationDecision = async (
    recommendationId: string,
    decision: "ACCEPTED" | "REJECTED",
    evidenceRefs: string[] = [],
  ) => {
    const suggestionId = insightSuggestionEventId(recommendationId);
    if (!accountId || isDemoMode || recommendationDecisionSaving[suggestionId]) return;
    if (recommendationDecisions[suggestionId] === decision) return;

    setRecommendationDecisionSaving((current) => ({ ...current, [suggestionId]: true }));
    setRecommendationDecisionError(null);
    try {
      const tokenResponse = await axios.get("/api/token");
      const token = tokenResponse.data?.token;
      if (typeof token !== "string" || !token.trim()) {
        throw new Error("Your session has expired. Please sign in again.");
      }
      const recorded = await recordAiDecisionEvent(token, {
        draftId: recommendationDraftId,
        draftType: "MANUAL_CAMPAIGN",
        eventType: decision === "ACCEPTED" ? "SUGGESTION_ACCEPTED" : "SUGGESTION_REJECTED",
        source: "AI",
        idempotencyKey: "campaign-insights:" + Date.now() + ":" + Math.random().toString(36).slice(2, 14),
        suggestionId,
        decision,
        evidenceRefs: evidenceRefs.filter((item) => typeof item === "string" && item.trim()).slice(0, 20),
      });
      if (!recorded) throw new Error("Your recommendation decision could not be saved. Please retry.");
      setRecommendationDecisions((current) => ({ ...current, [suggestionId]: decision }));
    } catch (decisionError) {
      setRecommendationDecisionError(
        axios.isAxiosError(decisionError)
          ? String(decisionError.response?.data?.message || decisionError.message)
          : decisionError instanceof Error
            ? decisionError.message
            : "Your recommendation decision could not be saved.",
      );
    } finally {
      setRecommendationDecisionSaving((current) => ({ ...current, [suggestionId]: false }));
    }
  };

  const renderRecommendationDecisionControls = (
    recommendationId: string,
    evidenceRefs: string[] = [],
  ) => {
    if (isDemoMode || !accountId) return null;
    const suggestionId = insightSuggestionEventId(recommendationId);
    const decision = recommendationDecisions[suggestionId];
    const saving = recommendationDecisionSaving[suggestionId] === true;
    return (
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", mt: 1.25 }}>
        <Button
          size="small"
          variant={decision === "ACCEPTED" ? "contained" : "outlined"}
          color="success"
          onClick={() => void saveRecommendationDecision(recommendationId, "ACCEPTED", evidenceRefs)}
          disabled={saving || decision === "ACCEPTED"}
          sx={{ textTransform: "none" }}
        >
          {decision === "ACCEPTED" ? "Accepted for review" : "Accept for review"}
        </Button>
        <Button
          size="small"
          variant={decision === "REJECTED" ? "contained" : "outlined"}
          color="inherit"
          onClick={() => void saveRecommendationDecision(recommendationId, "REJECTED", evidenceRefs)}
          disabled={saving || decision === "REJECTED"}
          sx={{ textTransform: "none" }}
        >
          {decision === "REJECTED" ? "Rejected" : "Reject"}
        </Button>
        {saving && <CircularProgress size={16} />}
      </Stack>
    );
  };

  const hierarchy = report?.hierarchy;
  const segmentOutliers = report?.segments ? Object.values(report.segments).flatMap((segment) => segment.outliers ?? []) : [];
  const seenRecommendationTokens: string[][] = [];
  function collectUniqueRecommendations<T extends { title: string }>(items: T[]): T[] {
    return items.filter((item) => {
      const tokens = item.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/)
        .filter((token) => token.length > 2 && !["the", "and", "for", "with", "from", "into", "your"].includes(token));
      if (tokens.length === 0) return false;
      const tokenSet = new Set(tokens);
      const duplicate = seenRecommendationTokens.some((existing) => {
        const shared = existing.filter((token) => tokenSet.has(token)).length;
        const union = new Set([...existing, ...tokenSet]).size;
        return shared >= 2 && union > 0 && shared / union >= 0.7;
      });
      if (duplicate) return false;
      seenRecommendationTokens.push([...tokenSet]);
      return true;
    });
  }
  const uniqueNarrativeRecommendations = collectUniqueRecommendations(narrative?.recommendations ?? []);
  const uniqueCampaignRecommendations = collectUniqueRecommendations(report?.recommendations ?? []);
  const uniqueHierarchyRecommendations = collectUniqueRecommendations(hierarchy?.recommendations ?? []);
  const uniqueSegmentOutliers = collectUniqueRecommendations(segmentOutliers);
  const providerNativeRecommendations = !isDemoMode && provider === "googleAds"
    ? report?.providerRecommendations ?? []
    : [];
  const recommendationCount = providerNativeRecommendations.length
    + uniqueNarrativeRecommendations.length
    + uniqueCampaignRecommendations.length
    + uniqueHierarchyRecommendations.length
    + uniqueSegmentOutliers.length
    + (report?.budgetGuidance?.status === "recommended"
      && report.budgetGuidance.source === "google_ads_recommendation"
      && typeof report.budgetGuidance.currentDailyAmount === "number"
      && typeof report.budgetGuidance.recommendedDailyAmount === "number" ? 1 : 0);
  const targetChecks: TargetCheckItem[] = report && !isDemoMode
    ? evaluateTargets(targets, report.current.metrics, report.current.period.currency ?? null)
    : [];
  const summary = report
    ? buildInsightsSummary({
        targetChecks,
        currentMetrics: report.current.metrics,
        findings: report.findings,
        coverageComplete: report.coverage.complete,
        currentPartial: report.current.partial,
      })
    : null;
  const topActions = pickTopActions([
    ...uniqueNarrativeRecommendations.map((item) => ({ title: item.title, priority: item.priority, detail: item.rationale, action: item.actionSteps?.[0] })),
    ...uniqueCampaignRecommendations.map((item) => ({ title: item.title, priority: item.priority, detail: item.rationale, action: item.proposedAction.description })),
    ...uniqueHierarchyRecommendations.map((item) => ({ title: `${item.entityName}: ${item.title}`, priority: item.priority, detail: item.rationale, action: item.proposedAction.description })),
    ...uniqueSegmentOutliers.map((item) => ({ title: item.title, priority: item.priority, detail: item.rationale, action: item.proposedAction.description })),
    ...providerNativeRecommendations.map((item) => ({ title: item.title, priority: "medium" as const, detail: undefined, action: undefined })),
  ], 3);
  const changeEntries = report ? buildChangeEntries(report.findings) : [];
  const changeNotes = report ? explainChanges(report.current.metrics, report.previous.metrics) : [];
  // One readable line for an evidence id that a finding measured, e.g. "Cost per conversion: ₹121.49 → ₹155.76 (+28.2%)".
  const describeEvidenceLine = (evidenceId: string): string | null => {
    for (const finding of report?.findings ?? []) {
      for (const evidence of finding.evidence ?? []) {
        if (evidence.id !== evidenceId) continue;
        const key = evidence.metric as keyof Metrics;
        const label = metrics.find((metric) => metric.key === key)?.label ?? evidence.metric;
        const change = typeof evidence.changePercent === "number" ? ` (${evidence.changePercent > 0 ? "+" : ""}${evidence.changePercent.toFixed(1)}%)` : "";
        return `${label}: ${formatMetricAmount(key, evidence.previousValue, currency)} → ${formatMetricAmount(key, evidence.currentValue, currency)}${change}`;
      }
    }
    return null;
  };
  const renderKeepInMind = (limitations: string[]) => limitations.length > 0 && (
    <Box sx={{ mt: 1 }}>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 700 }}>Keep in mind</Typography>
      <Box component="ul" sx={{ m: 0, pl: 2.25 }}>
        {limitations.map((limitation) => (
          <li key={limitation}><Typography variant="caption" color="text.secondary">{limitation}</Typography></li>
        ))}
      </Box>
    </Box>
  );
  const adSetLabel = provider === "googleAds" ? "Ad groups" : "Ad sets";
  const googleHasNoDelivery = provider === "googleAds"
    && report?.current.metrics.spend === 0
    && report.current.metrics.impressions === 0
    && report.current.metrics.clicks === 0;
  const renderSegmentRows = (rows: SegmentPerformanceRow[], breakdown: SegmentBreakdown) => (
    <Stack spacing={1} sx={{ mt: 1 }}>
      {rows.slice(0, 10).map((row) => (
        <Box key={row.id} sx={{ border: 1, borderColor: row.isBest ? "primary.main" : "divider", borderRadius: 2, p: 1.25 }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={0.75} sx={{ alignItems: { xs: "stretch", sm: "center" }, justifyContent: "space-between" }}>
            <Box sx={{ minWidth: 0 }}>
              <Stack direction="row" spacing={0.75} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                <Typography variant="body2" fontWeight={800}>{row.label}</Typography>
                {row.isBest && <Chip size="small" color="primary" label={isDemoMode ? "Top sample" : "Highest measured"} />}
                <Chip size="small" variant="outlined" label={isDemoMode ? "Illustrative sample" : row.sampleStatus === "sufficient" ? "Sample threshold met" : row.sampleStatus === "low" ? "Low sample" : "Sample unavailable"} />
              </Stack>
              <Typography variant="caption" color="text.secondary">
                {breakdown.rankingLabel}: {metricValue(breakdown.rankingMetric, row.metrics, currency)} · {formatChange(row.changes[breakdown.rankingMetric] ?? null)}
              </Typography>
            </Box>
            <Typography variant="caption" color="text.secondary">
              Spend {formatMoney(row.metrics.spend, currency)} · CTR {metricValue("ctr", row.metrics, currency)} · Conversions {formatNumber(row.metrics.conversions)}
            </Typography>
          </Stack>
          <Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: "wrap", mt: 0.75 }}>
            <Typography variant="caption" color="text.secondary">Spend share: {formatShare(row.contribution.spend)}</Typography>
            <Typography variant="caption" color="text.secondary">Impression share: {formatShare(row.contribution.impressions)}</Typography>
            <Typography variant="caption" color="text.secondary">Click share: {formatShare(row.contribution.clicks)}</Typography>
            <Typography variant="caption" color="text.secondary">Conversion share: {formatShare(row.contribution.conversions)}</Typography>
            <Typography variant="caption" color="text.secondary">CPA: {formatMoney(row.metrics.cpa, currency)} · ROAS: {row.metrics.roas === null ? "—" : row.metrics.roas.toFixed(2) + "x"}</Typography>
          </Stack>
        </Box>
      ))}
    </Stack>
  );

  const renderSegmentBreakdown = (title: string, breakdown: SegmentBreakdown) => (
    <Box sx={{ mt: 1.5 }}>
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
        <Typography variant="subtitle2" fontWeight={800}>{title}</Typography>
        <Chip size="small" variant="outlined" label={isDemoMode
          ? breakdown.status === "available" ? "Sample rows" : breakdown.status === "partial" ? "Partial sample" : breakdown.status === "unsupported" ? "Not supported" : breakdown.status === "not_applicable" ? "Not applicable" : breakdown.status === "unavailable" || breakdown.status === "error" ? "Unavailable" : googleHasNoDelivery ? "No delivery" : "No sample rows"
          : breakdown.status === "available" ? "Provider data available" : breakdown.status === "partial" ? "Partial data" : breakdown.status === "unsupported" ? "Not supported" : breakdown.status === "not_applicable" ? "Not applicable" : breakdown.status === "unavailable" || breakdown.status === "error" ? "Unavailable" : googleHasNoDelivery ? "No delivery" : "No rows returned"} />
      </Stack>
      {breakdown.rows.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
          {breakdown.status === "unsupported"
            ? "This breakdown is not exposed by the selected provider."
            : breakdown.status === "not_applicable"
              ? "This breakdown does not apply to the selected campaign type."
              : breakdown.status === "unavailable" || breakdown.status === "error"
                ? "The provider data for this applicable breakdown could not be retrieved for the selected period."
                : isDemoMode
                ? "The selected zero-delivery demo scenario intentionally has no illustrative rows for this dimension."
                : googleHasNoDelivery
                  ? "Campaign totals confirm 0 spend, 0 impressions and 0 clicks. Google Ads omits all-zero rows from segmented reports, so no delivery is recorded for this segment in the selected period."
                  : "No segment rows were returned for this reporting period. This is not treated as zero performance."}
        </Typography>
      ) : breakdown.category === "audience" ? (
        <Box sx={{ mt: 1 }}>
          {(["age", "gender"] as const).map((dimension) => {
            const rows = breakdown.rows.filter((row) => row.dimension === dimension);
            if (rows.length === 0) return null;
            return (
              <Box key={dimension} sx={{ mt: 1.25 }}>
                <Typography variant="caption" color="text.secondary" fontWeight={800}>
                  {dimension === "age" ? "Age groups" : "Gender"}
                </Typography>
                {renderSegmentRows(rows, breakdown)}
              </Box>
            );
          })}
        </Box>
      ) : renderSegmentRows(breakdown.rows, breakdown)}
      {breakdown.limitations.length > 0 && (
        <Box sx={{ mt: 0.75 }}>
          {breakdown.limitations.map((limitation) => (
            <Typography key={limitation} variant="caption" color="text.secondary" display="block">• {limitation}</Typography>
          ))}
        </Box>
      )}
      {breakdown.partial && <Typography variant="caption" color="warning.main" display="block" sx={{ mt: 0.5 }}>Some segment pages or dimensions are incomplete. Treat this ranking as provisional.</Typography>}
    </Box>
  );

  const renderEntityRows = (title: string, entityLabel: string, rows: EntityPerformanceRow[]) => (
    <Box sx={{ mt: 1.5 }}>
      <Typography variant="subtitle2" fontWeight={800}>{title}</Typography>
      {rows.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>{isDemoMode ? "This demo scenario has no illustrative " + entityLabel.toLowerCase() + " rows for the selected period." : "No " + entityLabel.toLowerCase() + " performance rows were returned by the provider for this period."}</Typography>
      ) : (
        <Stack spacing={1} sx={{ mt: 1 }}>
          {rows.slice(0, 8).map((row) => (
            <Box key={row.id} sx={{ border: 1, borderColor: row.isBest ? "success.main" : "divider", borderRadius: 2, p: 1.25 }}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={0.75} sx={{ alignItems: { xs: "stretch", sm: "center" }, justifyContent: "space-between" }}>
                <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                  {row.rank !== null && <Chip size="small" label={"#" + row.rank} variant="outlined" />}
                  <Typography variant="body2" fontWeight={800}>{row.name}</Typography>
                  {row.isBest && <Chip size="small" color="success" label="Top performer" />}
                </Stack>
                <Typography variant="caption" color="text.secondary">{hierarchy?.rankingLabel ?? "Performance"}: {metricValue(hierarchy?.rankingMetric ?? "clicks", row.metrics, currency)}</Typography>
              </Stack>
              <Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: "wrap", mt: 0.75 }}>
                <Typography variant="caption" color="text.secondary">Spend: {formatMoney(row.metrics.spend, currency)}</Typography>
                <Typography variant="caption" color="text.secondary">Impressions: {formatNumber(row.metrics.impressions)}</Typography>
                <Typography variant="caption" color="text.secondary">Reach: {formatNumber(row.metrics.reach)}</Typography>
                <Typography variant="caption" color="text.secondary">Frequency: {formatNumber(row.metrics.frequency)}</Typography>
                <Typography variant="caption" color="text.secondary">Clicks: {formatNumber(row.metrics.clicks)}</Typography>
                <Typography variant="caption" color="text.secondary">Link clicks: {formatNumber(row.metrics.linkClicks)}</Typography>
                <Typography variant="caption" color="text.secondary">CTR: {row.metrics.ctr === null ? "—" : formatNumber(row.metrics.ctr) + "%"}</Typography>
                <Typography variant="caption" color="text.secondary">CPC: {formatMoney(row.metrics.cpc, currency)}</Typography>
                <Typography variant="caption" color="text.secondary">CPM: {formatMoney(row.metrics.cpm, currency)}</Typography>
                <Typography variant="caption" color="text.secondary">Conversions: {formatNumber(row.metrics.conversions)}</Typography>
                <Typography variant="caption" color="text.secondary">Conversion value: {formatMoney(row.metrics.conversionValue, currency)}</Typography>
                <Typography variant="caption" color="text.secondary">CPA: {formatMoney(row.metrics.cpa, currency)}</Typography>
                <Typography variant="caption" color="text.secondary">ROAS: {row.metrics.roas === null ? "—" : formatNumber(row.metrics.roas) + "x"}</Typography>
                <Typography variant="caption" color="text.secondary">CTR change: {formatChange(row.changes.ctr ?? null)}</Typography>
              </Stack>
            </Box>
          ))}
          {rows.length > 8 && <Typography variant="caption" color="text.secondary">Showing the top 8 of {rows.length} returned {entityLabel.toLowerCase()}.</Typography>}
        </Stack>
      )}
    </Box>
  );

  const reportingNotes = Array.from(new Set((report?.coverage.reasons ?? []).filter((reason) =>
    !isDemoMode || !/synthetic|customer[- ]simulation|demo fixture/i.test(reason),
  )));
  const currency = report?.current.period.currency ?? null;
  const current = report?.current.metrics;
  const previous = report?.previous.metrics;
  const metrics: Array<{ key: keyof Metrics; label: string }> = [
    { key: "spend", label: "Spend" },
    { key: "impressions", label: "Impressions" },
    { key: "reach", label: "Reach" },
    { key: "frequency", label: "Frequency" },
    { key: "clicks", label: "Clicks" },
    { key: "linkClicks", label: "Link clicks" },
    { key: "ctr", label: "CTR" },
    { key: "cpm", label: "CPM" },
    { key: "cpc", label: "CPC" },
    { key: "conversions", label: "Conversions" },
    { key: "cpa", label: "Cost per conversion" },
    { key: "conversionValue", label: "Conversion value" },
    { key: "roas", label: "ROAS" },
  ];

  return (
    <Card variant="outlined" sx={{ borderRadius: 3 }}>
      <CardContent sx={{ p: { xs: 2, md: 2.75 } }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ justifyContent: "space-between", alignItems: { xs: "stretch", md: "center" } }}>
          <Box>
            <Typography variant="h6" fontWeight={800}>Campaign performance & AI insights</Typography>
            <Typography variant="body2" color="text.secondary">{isDemoMode ? `${provider === "googleAds" ? "Google Ads" : "Meta Ads"} · illustrative demo report` : `${campaignName} · Provider-reported data and an equal-length previous-period comparison.`}</Typography>
          </Box>
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
            <Button size="small" variant={isDemoMode ? "contained" : "outlined"} color={isDemoMode ? "info" : "primary"} onClick={toggleDemoMode} disabled={!isDemoMode && !validDates} sx={{ textTransform: "none" }}>{isDemoMode ? "Exit demo" : "Preview demo data"}</Button>
            <Button size="small" variant="outlined" startIcon={loading ? <CircularProgress size={14} /> : <RefreshRoundedIcon />} onClick={() => void requestReport()} disabled={loading || !validDates || isDemoMode} sx={{ textTransform: "none" }}>Refresh</Button>
            <Button size="small" variant="contained" disableElevation startIcon={analyzing ? <CircularProgress size={14} color="inherit" /> : <AutoAwesomeRoundedIcon />} onClick={() => void explainWithAi()} disabled={loading || analyzing || !report || (isDemoMode && !demoReport)} sx={{ textTransform: "none" }}>{analyzing ? "Analyzing…" : "Generate full analysis"}</Button>
          </Stack>
        </Stack>

        <Box sx={{ mt: 1.5 }}>
          <AiProcessingDisclosure compact />
        </Box>

        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} sx={{ mt: 2, alignItems: { xs: "stretch", sm: "center" } }}>
          <TextField select size="small" label="Reporting period" value={range} onChange={(event) => setRange(event.target.value as RangeKey)} sx={{ minWidth: 170 }}>
            {RANGE_OPTIONS.map((option) => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
          </TextField>
          {isDemoMode && (
            <TextField select size="small" label="Demo scenario" value={demoScenario} onChange={(event) => setDemoScenario(event.target.value as DemoScenario)} sx={{ minWidth: 190 }}>
              <MenuItem value="performance">Performance activity</MenuItem>
              <MenuItem value="zeroDelivery">Zero delivery</MenuItem>
            </TextField>
          )}
          {range === "custom" && (
            <>
              <TextField size="small" type="date" label="From" value={customSince} onChange={(event) => setCustomSince(event.target.value)} InputLabelProps={{ shrink: true }} />
              <TextField size="small" type="date" label="To" value={customUntil} onChange={(event) => setCustomUntil(event.target.value)} InputLabelProps={{ shrink: true }} />
            </>
          )}
          <Typography variant="caption" color="text.secondary">{report?.current.period.since ?? dates.since} – {report?.current.period.until ?? dates.until}</Typography>
        </Stack>

        {isDemoMode && (
          <>
            <Alert severity="info" sx={{ mt: 2 }}>
              <strong>Illustrative demo data.</strong> This {demoScenario === "zeroDelivery" ? "zero-delivery" : "performance"} preview demonstrates the campaign analysis experience using sample metrics. It is not connected to an advertising account, and no campaign settings are changed.
            </Alert>
            {!narrative && (
              <Alert severity="success" icon={<AutoAwesomeRoundedIcon />} sx={{ mt: 1 }}>
                <Typography variant="subtitle2" fontWeight={800}>Demo metrics loaded · AI analysis not generated yet</Typography>
                <Typography variant="body2">
                  The sample KPIs, trends, hierarchy, segment breakdowns and demo-only recommendations are ready below. Select “Generate full analysis” to add AI findings, explanations and any further recommendations.
                </Typography>
              </Alert>
            )}
          </>
        )}
        {isDemoMode && !narrative && topActions.length > 0 && (
          <Box sx={{ mt: 1.5, border: 1, borderColor: "divider", borderRadius: 2, p: 1.5 }}>
            <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
              <Typography variant="subtitle2" fontWeight={800}>Sample next steps</Typography>
              <Chip size="small" color="info" variant="outlined" label={recommendationCount + " demo-only recommendations"} />
            </Stack>
            <Stack spacing={0.75} sx={{ mt: 1 }}>
              {topActions.map((action) => (
                <Stack key={action.title} direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                  <Chip size="small" color="info" variant="outlined" label="Demo sample" />
                  <Chip size="small" label={action.priority} />
                  <Typography variant="body2">{action.title}</Typography>
                </Stack>
              ))}
            </Stack>
            <Button size="small" onClick={() => setActiveReportTab("recommendations")} sx={{ textTransform: "none", mt: 0.75 }}>
              View sample recommendations
            </Button>
          </Box>
        )}
        {!validDates && <Alert severity="warning" sx={{ mt: 2 }}>Choose a valid custom date range.</Alert>}
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
        {loading && !report && <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}><CircularProgress size={26} /></Box>}

        {report && current && previous && (
          <>
            <Divider sx={{ my: 2 }} />
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", alignItems: "center", mb: 1.5 }}>
              {isDemoMode ? (
                <Chip size="small" color="info" label="Illustrative demo" />
              ) : (
                <>
                  <Chip size="small" color={report.coverage.complete ? "success" : "warning"} label={report.coverage.complete ? "Reporting coverage complete" : "Reporting limitations"} />
                  {report.current.partial && <Chip size="small" color="warning" label="Current data partial" />}
                </>
              )}
            </Stack>
            <Button
              size="small"
              onClick={() => setShowDataDetails((value) => !value)}
              endIcon={<ExpandMoreRoundedIcon sx={{ transform: showDataDetails ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} />}
              sx={{ textTransform: "none", mb: 0.5 }}
              aria-expanded={showDataDetails}
            >
              Data details
            </Button>
            <Collapse in={showDataDetails} unmountOnExit>
              <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", alignItems: "center", mb: 1 }}>
                <Chip size="small" label={report.current.period.currency ?? "Currency unavailable"} variant="outlined" />
                <Chip size="small" label={report.current.period.timezone ?? "Timezone unavailable"} variant="outlined" />
                {!isDemoMode && <Chip size="small" variant="outlined" label={report.current.period.freshness === "fresh" ? "Freshly fetched" : "Partial provider data"} />}
              </Stack>
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1.5 }}>
              {isDemoMode
                ? "Illustrative sample metrics for product preview"
                : `Fetched ${new Date(report.current.period.fetchedAt).toLocaleString()} · Attribution ${report.current.attributionContext?.status === "current_configuration_resolved" ? "current action settings identified; history unknown" : report.current.period.attributionSetting ?? "not resolved"}${report.current.period.source.attributionReportTime ? ` · Report time: ${report.current.period.source.attributionReportTime}` : ""}`}
            </Typography>
            </Collapse>

            {summary && (!isDemoMode || narrative) && (
              <Box sx={{ mb: 2 }}>
                <Alert severity={SUMMARY_SEVERITY[summary.verdict]} sx={{ alignItems: "flex-start" }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>{summary.headline}</Typography>
                  <Typography variant="body2">{summary.detail}</Typography>
                </Alert>
                {changeEntries.length > 0 && (
                  <Box sx={{ mt: 1.5 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>What changed vs the previous period</Typography>
                    <Stack spacing={0.75} sx={{ mt: 0.75 }}>
                      {changeEntries.map((entry) => {
                        const key = entry.metric as keyof Metrics;
                        const change = entry.changePercent === null ? "n/a" : `${entry.changePercent > 0 ? "+" : ""}${entry.changePercent.toFixed(1)}%`;
                        return (
                          <Stack key={entry.metric} direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                            <Chip size="small" variant="outlined" label={change} color={entry.tone === "good" ? "success" : entry.tone === "bad" ? "error" : "default"} sx={{ minWidth: 72 }} />
                            <Typography variant="body2">
                              <strong>{entry.label}:</strong> {formatMetricAmount(key, entry.previousValue, currency)} → {formatMetricAmount(key, entry.currentValue, currency)}
                            </Typography>
                          </Stack>
                        );
                      })}
                    </Stack>
                    {changeNotes.map((note) => (
                      <Typography key={note} variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>{note}</Typography>
                    ))}
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                      These are measured changes between two periods, not proof of what caused them.
                    </Typography>
                  </Box>
                )}
                <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 170px), 1fr))", gap: 1.25, mt: 1.5 }}>
                  {summary.kpiKeys.map((key: SummaryMetricKey) => (
                    <Box key={key} sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.5, minWidth: 0 }}>
                      <Typography variant="caption" color="text.secondary">{metrics.find((metric) => metric.key === key)?.label ?? key}</Typography>
                      <Typography variant="h6" sx={{ mt: 0.4, overflowWrap: "anywhere", fontWeight: 800 }}>{metricValue(key, current, currency)}</Typography>
                      <Typography variant="caption" color="text.secondary">{delta(current[key], previous[key])}</Typography>
                    </Box>
                  ))}
                </Box>
                {summary.efficiencyWithheld && (
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
                    Cost per conversion and ROAS are withheld until conversion attribution is verified. See the reporting notes.
                  </Typography>
                )}
                {!isDemoMode && (
                  <Box sx={{ mt: 1.5 }}>
                    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>Your targets</Typography>
                      <Button size="small" onClick={openTargetEditor} disabled={targetEditorOpen} sx={{ textTransform: "none" }}>
                        {targets ? "Edit targets" : "Set targets"}
                      </Button>
                    </Stack>
                    {targetChecks.length === 0 && !targetEditorOpen && !targetsError && (
                      <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                        Enter a target cost per conversion or ROAS to see whether this campaign meets it. Only numbers you enter are used.
                      </Typography>
                    )}
                    {targetsError && (
                      <Typography variant="caption" color="error" sx={{ display: "block" }}>{targetsError}</Typography>
                    )}
                    <Stack spacing={0.75} sx={{ mt: 0.75 }}>
                      {targetChecks.map((item) => {
                        const targetCurrency = currency ?? targets?.currency ?? null;
                        const gap = item.gapPercent === null ? "" : item.gapPercent < 1 ? "less than 1%" : `${Math.round(item.gapPercent)}%`;
                        const chip = item.status === "meets"
                          ? { label: "Meets target", color: "success" as const }
                          : item.status === "misses"
                            ? { label: `${item.metric === "cpa" ? "Above" : "Below"} target by ${gap}`, color: (item.gapPercent ?? 0) > 10 ? "error" as const : "warning" as const }
                            : item.status === "withheld"
                              ? { label: "Can't be checked", color: "default" as const }
                              : { label: "No data", color: "default" as const };
                        return (
                          <Box key={item.metric}>
                            <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                              <Chip size="small" label={chip.label} color={chip.color} />
                              <Typography variant="body2">
                                {item.label}: {formatMetricAmount(item.metric, item.actual, targetCurrency)} (target {formatMetricAmount(item.metric, item.target, targetCurrency)})
                              </Typography>
                            </Stack>
                            {item.reason && (
                              <Typography variant="caption" color="text.secondary" sx={{ display: "block", ml: 0.5 }}>{item.reason}</Typography>
                            )}
                          </Box>
                        );
                      })}
                    </Stack>
                    <Collapse in={targetEditorOpen} unmountOnExit>
                      <Box sx={{ mt: 1.25, p: 1.5, border: 1, borderColor: "divider", borderRadius: 2 }}>
                        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25}>
                          <TextField
                            size="small"
                            label={`Target cost per conversion (${currency ?? targets?.currency ?? "account currency"})`}
                            value={targetCpaInput}
                            onChange={(event) => setTargetCpaInput(event.target.value)}
                            slotProps={{ htmlInput: { inputMode: "decimal" } }}
                            disabled={targetSaving}
                            fullWidth
                          />
                          <TextField
                            size="small"
                            label="Target ROAS (3 means 3x)"
                            value={targetRoasInput}
                            onChange={(event) => setTargetRoasInput(event.target.value)}
                            slotProps={{ htmlInput: { inputMode: "decimal" } }}
                            disabled={targetSaving}
                            fullWidth
                          />
                        </Stack>
                        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
                          Leave a field empty for no target. Targets are saved for this campaign only.
                        </Typography>
                        {targetFormError && (
                          <Typography variant="caption" color="error" sx={{ display: "block", mt: 0.5 }}>{targetFormError}</Typography>
                        )}
                        <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                          <Button size="small" variant="contained" onClick={submitTargetForm} disabled={targetSaving} sx={{ textTransform: "none" }}>
                            {targetSaving ? "Saving…" : "Save targets"}
                          </Button>
                          <Button size="small" onClick={() => setTargetEditorOpen(false)} disabled={targetSaving} sx={{ textTransform: "none" }}>Cancel</Button>
                        </Stack>
                      </Box>
                    </Collapse>
                  </Box>
                )}
                {topActions.length > 0 && (
                  <Box sx={{ mt: 1.5 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>Top next steps</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>Advisory only — nothing is changed in your ad account.</Typography>
                    <Stack spacing={1} sx={{ mt: 0.75 }}>
                      {topActions.map((action) => (
                        <Box key={action.title} sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.25 }}>
                          <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                            <Chip size="small" label={action.priority} color={action.priority === "high" ? "error" : action.priority === "medium" ? "warning" : "default"} />
                            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{action.title}</Typography>
                          </Stack>
                          {action.detail && (
                            <Typography variant="body2" sx={{ mt: 0.5 }}><strong>Why it matters:</strong> {action.detail}</Typography>
                          )}
                          {action.action && (
                            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}><strong>What to check first:</strong> {action.action}</Typography>
                          )}
                        </Box>
                      ))}
                    </Stack>
                    <Button size="small" onClick={() => setActiveReportTab("recommendations")} sx={{ textTransform: "none", mt: 0.5 }}>
                      See all recommendations{recommendationCount > 0 ? ` (${recommendationCount})` : ""}
                    </Button>
                  </Box>
                )}
              </Box>
            )}

            {!isDemoMode && provider === "googleAds" && report.current.attributionContext && (
              <Alert
                severity={report.current.attributionContext.status === "no_conversion_activity" ? "info" : "warning"}
                sx={{ mb: 1.5 }}
              >
                <Typography variant="subtitle2" fontWeight={800}>
                  {report.current.attributionContext.status === "current_configuration_resolved"
                    ? `Current attribution settings found for ${report.current.attributionContext.actionCount} conversion action(s)`
                    : report.current.attributionContext.status === "no_conversion_activity"
                      ? "No conversion activity in this period"
                      : "Google Ads attribution could not be fully verified"}
                </Typography>
                {report.current.attributionContext.status === "current_configuration_resolved" ? (
                  <>
                    <Typography variant="body2" sx={{ mt: 0.5 }}>
                      These are the settings Google reports now. Conversion-window edits apply to conversions going forward, so current settings cannot prove which windows applied to historical conversions. CPA and ROAS remain withheld.
                    </Typography>
                    <Stack spacing={0.75} sx={{ mt: 1 }}>
                      {report.current.attributionContext.actions.map((action) => (
                        <Box key={action.id}>
                          <Typography variant="body2" fontWeight={700}>
                            {action.name || `Conversion action ${action.id}`}
                          </Typography>
                          <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap", mt: 0.35 }}>
                            <Chip size="small" variant="outlined" label={(action.status ?? "Action status unknown").replace(/_/g, " ")} />
                            <Chip size="small" variant="outlined" label={(action.type ?? "Action type unavailable").replace(/_/g, " ")} />
                            {action.category && <Chip size="small" variant="outlined" label={action.category.replace(/_/g, " ")} />}
                            {action.origin && <Chip size="small" variant="outlined" label={action.origin.replace(/_/g, " ")} />}
                            <Chip size="small" variant="outlined" label={(action.attributionModel ?? "Model unavailable").replace(/_/g, " ")} />
                            <Chip size="small" variant="outlined" label={action.clickThroughLookbackDays === null ? "Click window unavailable" : `Click window · ${action.clickThroughLookbackDays}d`} />
                            <Chip size="small" variant="outlined" label={action.viewThroughLookbackDays === null ? (action.type === "AD_CALL" || action.type === "WEBSITE_CALL" ? "View window · not applicable" : "View window unavailable") : `View window · ${action.viewThroughLookbackDays}d`} />
                            <Chip size="small" variant="outlined" label={action.countingType ? `Counting · ${action.countingType.replace(/_/g, " ")}` : "Counting type unavailable"} />
                            <Chip size="small" variant="outlined" label={action.primaryForGoal === true ? "Primary for standard goals" : action.primaryForGoal === false ? "Not primary for standard goals" : "Standard-goal status unknown"} />
                            <Chip size="small" variant="outlined" label={action.includeInConversionsMetric === true ? "Included in Conversions" : action.includeInConversionsMetric === false ? "Not included in Conversions" : "Conversions inclusion unknown"} />
                          </Stack>
                        </Box>
                      ))}
                    </Stack>
                    <Box sx={{ mt: 1 }}>
                      <Typography variant="body2" fontWeight={700}>
                        Campaign optimization goals
                      </Typography>
                      {report.current.attributionContext.goalConfiguration.status === "resolved" ? (
                        <>
                          <Typography variant="body2" color="text.secondary">
                            Goal source: {report.current.attributionContext.goalConfiguration.goalConfigLevel === "CAMPAIGN" ? "Campaign-specific" : "Account-default"}
                            {report.current.attributionContext.goalConfiguration.customGoalName
                              ? ` · Custom goal: ${report.current.attributionContext.goalConfiguration.customGoalName} (${report.current.attributionContext.goalConfiguration.customGoalStatus ?? "status unknown"})`
                              : " · No campaign custom goal attached"}
                          </Typography>
                          <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap", mt: 0.5 }}>
                            {report.current.attributionContext.goalConfiguration.campaignGoals.map((goal) => (
                              <Chip
                                key={goal.category + ":" + goal.origin}
                                size="small"
                                variant="outlined"
                                label={`${goal.category.replace(/_/g, " ")} / ${goal.origin.replace(/_/g, " ")} · ${goal.biddable ? "Biddable" : "Not biddable"}`}
                              />
                            ))}
                          </Stack>
                          {report.current.attributionContext.goalConfiguration.customGoalActionResourceNames.length > 0 && (
                            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                              Custom-goal conversion actions: {report.current.attributionContext.goalConfiguration.customGoalActionResourceNames.map((resource) => resource.split("/").pop()).join(", ")}
                            </Typography>
                          )}
                        </>
                      ) : (
                        <Typography variant="body2" color="text.secondary">
                          {report.current.attributionContext.goalConfiguration.limitations.join(" ")}
                        </Typography>
                      )}
                    </Box>
                    <Typography variant="caption" color="text.secondary" sx={{ mt: 0.75 }}>
                      Standard-goal primary flags and campaign optimization goals are separate settings. Custom campaign goals can include an action independently of its standard-goal primary flag.
                    </Typography>
                  </>
                ) : (
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    {report.current.attributionContext.limitations.join(" ")}
                  </Typography>
                )}
              </Alert>
            )}

            <Tabs
              value={activeReportTab}
              onChange={(_, nextValue: "analysis" | "recommendations") => setActiveReportTab(nextValue)}
              variant="scrollable"
              allowScrollButtonsMobile
              sx={{ mt: 1, borderBottom: 1, borderColor: "divider" }}
            >
              <Tab value="analysis" label="Performance analysis" />
              <Tab value="recommendations" label={recommendationCount > 0 ? "Recommendations (" + recommendationCount + ")" : "Recommendations"} />
            </Tabs>
            {!isDemoMode && provider === "googleAds" && campaignStatus?.toUpperCase() === "PAUSED" && (
              <Alert severity="warning" variant="outlined">
                <Typography variant="subtitle2" fontWeight={800}>Campaign is paused — no delivery can occur</Typography>
                <Typography variant="body2" sx={{ mt: 0.5 }}>
                  This explains the zero-impression period. You can validate and review enabling the campaign without changing its budget, targeting, bidding or creative settings.
                </Typography>
                {campaignDailyBudgetAmount !== null && campaignDailyBudgetPeriod?.toUpperCase() === "DAILY" && (
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    Existing daily budget: <strong>{formatMoney(campaignDailyBudgetAmount, currency)}</strong>. Enabling may start delivery and spend against this existing budget.
                  </Typography>
                )}
                <Button
                  size="small"
                  variant="contained"
                  color="warning"
                  disableElevation
                  sx={{ mt: 1, textTransform: "none" }}
                  onClick={openEnableCampaignDialog}
                >
                  Review &amp; enable campaign
                </Button>
              </Alert>
            )}
            {activeReportTab === "analysis" && (
              <>
            <Typography variant="subtitle1" sx={{ mt: 2, mb: 1, fontWeight: 800 }}>All metrics</Typography>
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))", gap: 1.25 }}>
              {metrics.map((metric) => (
                <Box key={metric.key} sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.5, minWidth: 0 }}>
                  <Typography variant="caption" color="text.secondary">{metric.label}</Typography>
                  <Typography variant="h6" fontWeight={800} sx={{ mt: 0.4, overflowWrap: "anywhere" }}>{metricValue(metric.key, current, currency)}</Typography>
                  <Typography variant="caption" color="text.secondary">{delta(current[metric.key], previous[metric.key])}</Typography>
                </Box>
              ))}
            </Box>

            <Divider sx={{ my: 2 }} />
            <Typography variant="subtitle1" fontWeight={800}>Daily performance trends</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 1.25 }}>
              Daily provider values are aligned by day index against the equal-length previous period. Missing provider days are shown as gaps, not zeroes.
            </Typography>
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 230px), 1fr))", gap: 1.25 }}>
              <DailyTrendChart title="Spend" metric="spend" current={report.current.trend} previous={report.previous.trend} currency={currency} />
              <DailyTrendChart title="Impressions" metric="impressions" current={report.current.trend} previous={report.previous.trend} currency={currency} />
              <DailyTrendChart title="Clicks" metric="clicks" current={report.current.trend} previous={report.previous.trend} currency={currency} />
              <DailyTrendChart title="Conversions" metric="conversions" current={report.current.trend} previous={report.previous.trend} currency={currency} />
            </Box>

            {hierarchy && (
              <>
                <Divider sx={{ my: 2 }} />
                <Typography variant="subtitle1" fontWeight={800}>Best-performing ad and {provider === "googleAds" ? "ad group" : "ad set"}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  Ranked within this campaign by {hierarchy.rankingLabel.toLowerCase()}. When conversion data is unavailable or the conversion sample is too small, clicks or impressions are used as leading indicators—not proof of sales or leads.
                </Typography>
                <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 1.25, mt: 1.25 }}>
                  <Box sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.5 }}>
                    <Typography variant="caption" color="text.secondary">Top {provider === "googleAds" ? "ad group" : "ad set"}</Typography>
                    <Typography variant="subtitle1" fontWeight={800}>{hierarchy.bestAdSet?.name ?? "Not enough data"}</Typography>
                    <Typography variant="body2" color="text.secondary">{hierarchy.bestAdSet ? hierarchy.rankingLabel + ": " + metricValue(hierarchy.rankingMetric, hierarchy.bestAdSet.metrics, currency) : "No entity has a measurable result for the selected ranking metric."}</Typography>
                  </Box>
                  <Box sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.5 }}>
                    <Typography variant="caption" color="text.secondary">Top ad</Typography>
                    <Typography variant="subtitle1" fontWeight={800}>{hierarchy.bestAd?.name ?? "Not enough data"}</Typography>
                    <Typography variant="body2" color="text.secondary">{hierarchy.bestAd ? hierarchy.rankingLabel + ": " + metricValue(hierarchy.rankingMetric, hierarchy.bestAd.metrics, currency) : "No individual ad has a measurable result for the selected ranking metric."}</Typography>
                  </Box>
                </Box>
                {renderEntityRows(adSetLabel + " performance", adSetLabel, hierarchy.adSets)}
                {renderEntityRows("Individual ad performance", "Ads", hierarchy.ads)}
                {provider === "googleAds" && hierarchy.assetGroups.length > 0 && (
                  <>
                    <Box sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.5, mt: 1.5 }}>
                      <Typography variant="caption" color="text.secondary">Top Performance Max asset group</Typography>
                      <Typography variant="subtitle1" fontWeight={800}>{hierarchy.bestAssetGroup?.name ?? "Not enough data"}</Typography>
                      <Typography variant="body2" color="text.secondary">{hierarchy.bestAssetGroup ? hierarchy.rankingLabel + ": " + metricValue(hierarchy.rankingMetric, hierarchy.bestAssetGroup.metrics, currency) : "No asset group has a measurable result for this period."}</Typography>
                    </Box>
                    {renderEntityRows("Performance Max asset groups", "Asset groups", hierarchy.assetGroups)}
                  </>
                )}
                {hierarchy.limitations.length > 0 && (
                  <Alert severity="info" sx={{ mt: 1.5 }}>
                    <Typography variant="subtitle2" fontWeight={800}>Ad-level reporting notes</Typography>
                    {hierarchy.limitations.map((reason) => <Typography key={reason} variant="body2">• {reason}</Typography>)}
                  </Alert>
                )}
              </>
            )}

            {report.segments && (
              <>
                <Divider sx={{ my: 2 }} />
                <Typography variant="subtitle1" fontWeight={800}>Placement, audience, device & keyword breakdowns</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  {isDemoMode
                    ? "Illustrative segment allocations exercise the same ranking and evidence calculations used by live reports; age and gender are ranked separately."
                    : "Segment shares show where measured spend, delivery and conversions were recorded. They indicate association, not proof that a segment caused the result. Rows are ranked by " + report.segments.placement.rankingLabel.toLowerCase() + " where available."}
                </Typography>
                {renderSegmentBreakdown("Placement / network breakdown", report.segments.placement)}
                {renderSegmentBreakdown("Audience breakdown (age and gender)", report.segments.audience)}
                {renderSegmentBreakdown("Device breakdown", report.segments.device)}
                {renderSegmentBreakdown("Keyword breakdown", report.segments.keyword)}
                <Alert severity="info" sx={{ mt: 1.5 }}>
                  <Typography variant="body2">
{provider === "googleAds"
                      ? "Low-sample or unavailable breakdowns are inconclusive. Google keyword rows show targeted keywords, not the exact search queries people entered. Search campaign placement is reported by network."
                      : "Low-sample or unavailable breakdowns are inconclusive. Meta Ads does not provide a standard keyword-performance breakdown."}
                  </Typography>
                </Alert>
              </>
            )}

            {reportingNotes.length > 0 && (
              <Alert severity="info" sx={{ mt: 2 }}>
                <Typography variant="subtitle2" fontWeight={800}>Reporting notes</Typography>
                {reportingNotes.map((reason) => <Typography key={reason} variant="body2">• {reason}</Typography>)}
              </Alert>
            )}

            <Divider sx={{ my: 2 }} />
            <Typography variant="subtitle1" fontWeight={800}>Performance findings</Typography>
            {report.findings.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {isDemoMode && !narrative
                  ? "Sample metrics are ready. Generate the full analysis to see the performance findings and recommendations."
                  : "No material changes met the evidence and sample thresholds for this comparison."}
              </Typography>
            ) : (
              <Stack spacing={1.25} sx={{ mt: 1 }}>
                {report.findings.map((finding) => {
                  const explanation = narrative?.explanations?.find((item) => item.findingId === finding.id);
                  return (
                    <Box key={finding.id} sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.5 }}>
                      <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                        <Typography variant="subtitle2" fontWeight={800}>{finding.title}</Typography>
                        <Chip size="small" label={finding.priority} color={finding.priority === "high" ? "error" : finding.priority === "medium" ? "warning" : "default"} />
                        <Chip size="small" variant="outlined" label={finding.confidence} />
                      </Stack>
                      <Typography variant="body2" sx={{ mt: 0.75 }}>{finding.summary}</Typography>
                      {explanation && <Typography variant="body2" sx={{ mt: 1 }}>{explanation.explanation}</Typography>}
                      {(finding.limitation || explanation?.uncertainty) && <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.75 }}>Limitations: {[finding.limitation, explanation?.uncertainty].filter(Boolean).join(" ")}</Typography>}
                    </Box>
                  );
                })}
              </Stack>
            )}


            {narrative && (
              <>
                <Alert severity="info" icon={<AutoAwesomeRoundedIcon />} sx={{ mt: 2 }}>
                  <Typography variant="subtitle2" fontWeight={800}>AI-assisted performance analysis</Typography>
                  <Typography variant="body2">{narrative.executiveSummary}</Typography>
                </Alert>
                {narrative.deepAnalysis && (
                  <>
                    <Divider sx={{ my: 2 }} />
                    <Typography variant="subtitle1" fontWeight={800}>Deeper diagnostic analysis</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>The AI connects campaign trends, entity performance, segment comparisons and available provider evidence. Possible causes are hypotheses, not confirmed facts.</Typography>
                    <Typography variant="body2" sx={{ mt: 1 }}>{narrative.deepAnalysis.overallAssessment}</Typography>
                    {narrative.deepAnalysis.keyDrivers.map((driver, index) => (
                      <Box key={driver.title + index} sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.25, mt: 1 }}>
                        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                          <Typography variant="subtitle2" fontWeight={800}>{driver.title}</Typography>
                          <Chip size="small" variant="outlined" label={driver.direction} />
                          <Chip size="small" variant="outlined" label={driver.confidence + " confidence"} />
                        </Stack>
                        <Typography variant="body2" sx={{ mt: 0.75 }}>{driver.interpretation}</Typography>
                        {driver.evidence.map((item) => <Typography key={item.id} variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>{item.label}: {item.detail} · {provider === "googleAds" ? "Google Ads reporting" : "Meta Ads reporting"}</Typography>)}
                      </Box>
                    ))}
                    {narrative.deepAnalysis.hypotheses.length > 0 && (
                      <>
                        <Typography variant="subtitle2" fontWeight={800} sx={{ mt: 2 }}>Possible explanations to verify</Typography>
                        {narrative.deepAnalysis.hypotheses.map((item, index) => (
                          <Box key={item.title + index} sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.25, mt: 1 }}>
                            <Typography variant="subtitle2" fontWeight={800}>{item.title} · {item.confidence} confidence hypothesis</Typography>
                            <Typography variant="body2" sx={{ mt: 0.75 }}>{item.hypothesis}</Typography>
                            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.75 }}>Alternative explanations: {item.alternativeExplanations.join(" · ")}</Typography>
                            <Typography variant="body2" sx={{ mt: 0.75 }}><strong>How to verify:</strong> {item.verificationSteps.join(" · ")}</Typography>
                            {item.evidence.map((evidence) => <Typography key={evidence.id} variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>Evidence: {evidence.label} — {evidence.detail}</Typography>)}
                          </Box>
                        ))}
                      </>
                    )}
                    {narrative.deepAnalysis.researchPlan.length > 0 && (
                      <>
                        <Typography variant="subtitle2" fontWeight={800} sx={{ mt: 2 }}>Additional research needed</Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>These are data sources to collect next, not research that has already been completed.</Typography>
                        {narrative.deepAnalysis.researchPlan.map((item) => (
                          <Box key={item.sourceKey} sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.25, mt: 1 }}>
                            <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                              <Typography variant="subtitle2" fontWeight={800}>{item.area}</Typography>
                              <Chip size="small" variant="outlined" label={item.status.replace(/_/g, " ")} />
                            </Stack>
                            <Typography variant="body2" sx={{ mt: 0.75 }}>{item.whyItMatters}</Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>Next data to collect: {item.nextDataToCollect}</Typography>
                            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                              {safeExternalHref(item.sourceUrl) ? <a href={safeExternalHref(item.sourceUrl)!} target="_blank" rel="noreferrer">{item.sourceLabel}</a> : item.sourceLabel}
                            </Typography>
                          </Box>
                        ))}
                      </>
                    )}
                  </>
                )}
              </>
            )}
              </>
            )}
            {activeReportTab === "recommendations" && (
              <Stack spacing={2} sx={{ pt: 2 }}>
                <Box>
                  <Typography variant="subtitle1" fontWeight={800}>Recommendations and next actions</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                    Suggestions are advisory. Nothing is applied automatically.
                    {isDemoMode ? " Demo recommendations are illustrative and cannot be applied to a live account." : " Google Ads provider-native recommendations can be applied after a fresh active-recommendation check and explicit approval. Text-only AI creative, audience and placement advice remains review-only until it contains a verified typed change. Meta does not currently expose this Google-style recommendation-apply flow."}
                  </Typography>
                  {!isDemoMode && (
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
                      Accept for review or reject a suggestion to save your decision. These controls do not change live campaign settings.
                    </Typography>
                  )}
                </Box>
                {recommendationDecisionError && <Alert severity="error">{recommendationDecisionError}</Alert>}
                {report.providerRecommendationLimitations?.map((limitation) => (
                  <Alert key={limitation} severity="warning">{limitation}</Alert>
                ))}
                {recommendationCount === 0 ? (
                  <Alert severity="info">No actionable recommendation is supported by the current evidence. Review additional research needed before deciding what to investigate next.</Alert>
                ) : (
                  <>
                    {providerNativeRecommendations.length > 0 && (
                      <>
                        <Typography variant="subtitle2" fontWeight={800}>Google Ads provider-native recommendations</Typography>
                        <Typography variant="body2" color="text.secondary">
                          These are current recommendations returned by Google Ads for this exact campaign. They are separate from AdSyntra's AI analysis and are re-fetched before approval.
                        </Typography>
                        {providerNativeRecommendations.map((item) => (
                          <Box key={item.resourceName} sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.5 }}>
                            <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                              <Typography variant="subtitle2" fontWeight={800}>{item.title}</Typography>
                              <Chip size="small" color="success" variant="outlined" label="Active in Google Ads" />
                              <Chip size="small" variant="outlined" label={item.type.replace(/_/g, " ")} />
                              {item.adGroupResourceName && <Chip size="small" variant="outlined" label="Ad-group scoped" />}
                            </Stack>
                            <Typography variant="body2" sx={{ mt: 0.75 }}>{item.description}</Typography>
                            {item.details.length > 0 && (
                              <Box sx={{ mt: 1 }}>
                                <Typography variant="caption" color="text.secondary" fontWeight={700}>What Google proposes</Typography>
                                {item.details.map((detail, index) => (
                                  <Typography key={index} variant="body2" sx={{ mt: 0.35, overflowWrap: "anywhere" }}>{detail}</Typography>
                                ))}
                              </Box>
                            )}
                            {item.impactEstimate.length > 0 && (
                              <Box sx={{ mt: 1 }}>
                                <Typography variant="caption" color="text.secondary" fontWeight={700}>Google's estimated impact</Typography>
                                {item.impactEstimate.map((estimate) => (
                                  <Typography key={estimate.metric} variant="body2" sx={{ mt: 0.35 }}>
                                    {estimate.metric}: {new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(estimate.baseline)}
                                    {" → "}
                                    {new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(estimate.potential)}
                                  </Typography>
                                ))}
                                {item.impactEstimateNote && (
                                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.4 }}>{item.impactEstimateNote}</Typography>
                                )}
                              </Box>
                            )}
                            {process.env.NODE_ENV !== "production" && (
                              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.75 }}>
                                Resource: {item.resourceName}
                              </Typography>
                            )}
                            <Button
                              size="small"
                              variant="contained"
                              disableElevation
                              sx={{ mt: 1, textTransform: "none" }}
                              onClick={() => void openProviderRecommendationDialog(item)}
                            >
                              Review &amp; apply in Google Ads
                            </Button>
                          </Box>
                        ))}
                      </>
                    )}
                    {uniqueNarrativeRecommendations.length > 0 && (
                      <>
                        <Typography variant="subtitle2" fontWeight={800}>AI-generated recommendations</Typography>
                        {uniqueNarrativeRecommendations.map((recommendation) => (
                          <Box key={recommendation.id} sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.5 }}>
                            <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                              <Typography variant="subtitle2" fontWeight={800}>{recommendation.title}</Typography>
                              <Chip size="small" variant="outlined" label={recommendation.category.replace(/_/g, " ")} />
                              <Chip size="small" label={recommendation.priority} />
                              <Chip size="small" variant="outlined" label={recommendation.confidence + " confidence"} />
                              <Chip size="small" variant="outlined" label={"Risk: " + recommendation.risk} />
                              <Chip size="small" color="info" variant="outlined" label="Advisory only" />
                            </Stack>
                            <Typography variant="body2" sx={{ mt: 0.75 }}>{recommendation.rationale}</Typography>
                            <Typography variant="body2" fontWeight={700} sx={{ mt: 1 }}>Recommended action plan</Typography>
                            <Stack component="ol" spacing={0.5} sx={{ pl: 2.5, mt: 0.5, mb: 0 }}>
                              {recommendation.actionSteps.map((step, index) => <li key={index}><Typography variant="body2">{step}</Typography></li>)}
                            </Stack>
                            <Typography variant="body2" sx={{ mt: 1 }}><strong>Expected outcome:</strong> {recommendation.expectedOutcome}</Typography>
                            <Typography variant="body2" sx={{ mt: 0.75 }}><strong>How to validate:</strong> {recommendation.validationPlan.join(" · ")}</Typography>
                            {recommendation.prerequisites.length > 0 && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}><strong>Prerequisites:</strong> {recommendation.prerequisites.join(" · ")}</Typography>}
                            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.75 }}>Evidence references</Typography>
                            {recommendation.evidence.map((evidence) => <Typography key={evidence.id} variant="caption" color="text.secondary" display="block" sx={{ mt: 0.35 }}>{evidence.label}: {evidence.detail} · {provider === "googleAds" ? "Google Ads reporting" : "Meta Ads reporting"}</Typography>)}
                            {renderRecommendationDecisionControls(recommendation.id, recommendation.evidence.map((evidence) => evidence.id))}
                          </Box>
                        ))}
                      </>
                    )}
                    {uniqueCampaignRecommendations.length > 0 && (
                      <>
                        <Typography variant="subtitle2" fontWeight={800}>Campaign-level recommendations</Typography>
                        {sortByPriority(uniqueCampaignRecommendations).map((item) => (
                          <Box key={item.id} sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.5 }}>
                            <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                              <Chip size="small" label={`${item.priority} priority`} color={item.priority === "high" ? "error" : item.priority === "medium" ? "warning" : "default"} />
                              <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>{item.title}</Typography>
                              {item.demoOnly && <Chip size="small" color="info" variant="outlined" label="Illustrative demo sample" />}
                            </Stack>
                            <Typography variant="body2" sx={{ mt: 0.75 }}><strong>Why this matters:</strong> {item.rationale}</Typography>
                            {item.evidenceIds.map(describeEvidenceLine).filter((line): line is string => line !== null).map((line) => (
                              <Typography key={line} variant="body2" color="text.secondary" sx={{ mt: 0.5 }}><strong>Evidence:</strong> {line}</Typography>
                            ))}
                            <Typography variant="body2" sx={{ mt: 0.75 }}><strong>What to check:</strong> {item.proposedAction.description}</Typography>
                            {renderKeepInMind(item.limitations)}
                            {renderRecommendationDecisionControls(item.id, item.evidenceIds)}
                          </Box>
                        ))}
                      </>
                    )}
                    {uniqueHierarchyRecommendations.length > 0 && (
                      <>
                        <Typography variant="subtitle2" fontWeight={800}>Ad and {provider === "googleAds" ? "ad-group" : "ad-set"} recommendations</Typography>
                        {sortByPriority(uniqueHierarchyRecommendations).map((item) => (
                          <Box key={item.id} sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.5 }}>
                            <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                              <Chip size="small" label={`${item.priority} priority`} color={item.priority === "high" ? "error" : item.priority === "medium" ? "warning" : "default"} />
                              <Chip size="small" variant="outlined" label={item.level === "ad" ? "Ad" : adSetLabel.replace(/s$/, "")} />
                              <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>{item.entityName}: {item.title}</Typography>
                            </Stack>
                            <Typography variant="body2" sx={{ mt: 0.75 }}><strong>Why this matters:</strong> {item.rationale}</Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                              <strong>Evidence:</strong> {metrics.find((metric) => metric.key === item.metric)?.label ?? item.metric} {formatMetricAmount(item.metric, item.currentValue, currency)}
                              {item.comparisonValue !== null ? ` vs ${formatMetricAmount(item.metric, item.comparisonValue, currency)}` : ""}
                              {typeof item.evidence?.[0]?.changePercent === "number" ? ` (${item.evidence[0].changePercent > 0 ? "+" : ""}${item.evidence[0].changePercent.toFixed(1)}%)` : ""}
                            </Typography>
                            <Typography variant="body2" sx={{ mt: 0.75 }}><strong>What to check:</strong> {item.proposedAction.description}</Typography>
                            {renderKeepInMind(item.limitations)}
                            {renderRecommendationDecisionControls(item.id)}
                          </Box>
                        ))}
                      </>
                    )}
                    {uniqueSegmentOutliers.length > 0 && (
                      <>
                        <Typography variant="subtitle2" fontWeight={800}>Segment-level opportunities and outliers</Typography>
                        {sortByPriority(uniqueSegmentOutliers).map((outlier) => (
                          <Box key={outlier.id} sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.25 }}>
                            <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                              <Chip size="small" label={`${outlier.priority} priority`} color={outlier.priority === "high" ? "error" : outlier.priority === "medium" ? "warning" : "default"} />
                              <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>{outlier.segmentLabel}: {outlier.title}</Typography>
                            </Stack>
                            <Typography variant="body2" sx={{ mt: 0.75 }}><strong>Why this matters:</strong> {outlier.rationale}</Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                              <strong>Evidence:</strong> {metrics.find((metric) => metric.key === outlier.metric)?.label ?? outlier.metric} {formatMetricAmount(outlier.metric, outlier.currentValue, currency)} vs campaign {formatMetricAmount(outlier.metric, outlier.campaignValue, currency)}
                            </Typography>
                            <Typography variant="body2" sx={{ mt: 0.75 }}><strong>What to check:</strong> {outlier.proposedAction.description}</Typography>
                            {renderKeepInMind(outlier.limitations)}
                            {renderRecommendationDecisionControls(outlier.id, [outlier.segmentId])}
                          </Box>
                        ))}
                      </>
                    )}
                  </>
                )}
                {report.budgetGuidance && (
                  <>
                    <Typography variant="subtitle2" fontWeight={800}>{isDemoMode ? "Budget planning context" : "Budget guidance"}</Typography>
                    <Alert severity="info">
                      <Typography variant="subtitle2" fontWeight={800}>{isDemoMode ? "Illustrative budget context" : report.budgetGuidance.status === "recommended" ? report.budgetGuidance.range ? "Provider-native daily budget range" : "Provider-native daily budget recommendation" : "Budget recommendation unavailable"}</Typography>
                      {isDemoMode ? (
                        <Typography variant="body2">
                          Average daily sample spend: {formatMoney((report.current.metrics.spend ?? 0) / Math.max(1, demoDayCount(report.current.period.since, report.current.period.until)), currency)}. This is an illustrative baseline from the sample data, not a recommended budget.
                        </Typography>
                      ) : report.budgetGuidance.status === "recommended" && typeof report.budgetGuidance.recommendedDailyAmount === "number" ? (
                        <Typography variant="body2">
                          {report.budgetGuidance.range
                            ? "Google Ads returned a daily budget range of " + formatMoney(report.budgetGuidance.range.minDailyAmount, report.budgetGuidance.currency ?? currency) + " – " + formatMoney(report.budgetGuidance.range.maxDailyAmount, report.budgetGuidance.currency ?? currency) + "."
                            : "Google Ads returned this exact recommended daily budget: " + formatMoney(report.budgetGuidance.recommendedDailyAmount, report.budgetGuidance.currency ?? currency) + "."}
                        </Typography>
                      ) : <Typography variant="body2">{report.budgetGuidance.reason}</Typography>}
                      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>{isDemoMode ? "Demo preview only. Demo recommendations cannot be applied to a live advertising account." : "No change is made until Google validates the proposal and you explicitly confirm it."}</Typography>
                      {!isDemoMode && provider === "googleAds" && report.budgetGuidance.status === "recommended" && report.budgetGuidance.source === "google_ads_recommendation" && typeof report.budgetGuidance.currentDailyAmount === "number" && typeof report.budgetGuidance.recommendedDailyAmount === "number" && (
                        <Box sx={{ mt: 1.25 }}>
                          <Typography variant="body2">
                            Current daily budget: <strong>{formatMoney(report.budgetGuidance.currentDailyAmount, report.budgetGuidance.currency ?? currency)}</strong>
                            {" · "}
                            Google-recommended: <strong>{formatMoney(report.budgetGuidance.recommendedDailyAmount, report.budgetGuidance.currency ?? currency)}</strong>
                          </Typography>
                          <Button size="small" variant="contained" disableElevation sx={{ mt: 1, textTransform: "none" }} onClick={openBudgetApplyDialog}>
                            Review &amp; apply budget
                          </Button>
                        </Box>
                      )}
                      {(report.budgetGuidance.limitations ?? []).map((limitation) => <Typography key={limitation} variant="caption" color="text.secondary" display="block">{limitation}</Typography>)}
                    </Alert>
                  </>
                )}
              </Stack>
            )}
          </>
        )}
      </CardContent>
      <Dialog
        open={budgetApplyDialogOpen}
        onClose={() => {
          if (budgetApplyLoading || budgetApplyApplying) return;
          setBudgetApplyDialogOpen(false);
        }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Review Google Ads budget change</DialogTitle>
        <DialogContent dividers>
          {budgetApplyChange && (
            <Stack spacing={1.5}>
              <Alert severity="warning">
                This will increase the campaign's daily budget. The change is available only for a fresh Google Ads provider-native recommendation on a paused campaign with a verified, non-shared daily budget.
              </Alert>
              <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5 }}>
                <Box>
                  <Typography variant="caption" color="text.secondary">Current daily budget</Typography>
                  <Typography fontWeight={800}>{formatMoney(budgetApplyChange.currentAmount, budgetApplyChange.currency)}</Typography>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">Proposed daily budget</Typography>
                  <Typography fontWeight={800}>{formatMoney(budgetApplyChange.proposedAmount, budgetApplyChange.currency)}</Typography>
                </Box>
              </Box>
              {budgetApplyLoading && <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}><CircularProgress size={18} /><Typography variant="body2">Rechecking the latest recommendation and validating with Google Ads…</Typography></Stack>}
              {budgetApplyPreview && <Alert severity={budgetApplyComplete ? "success" : "info"}>{budgetApplyPreview.message}</Alert>}
              {budgetApplyError && <Alert severity="error">{budgetApplyError}</Alert>}
              {!budgetApplyComplete && budgetApplyPreview?.providerValidated && (
                <FormControlLabel
                  control={<Checkbox checked={budgetApplyApproved} onChange={(event) => setBudgetApplyApproved(event.target.checked)} />}
                  label="I approve this exact daily budget increase for the selected Google Ads campaign."
                />
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button
            onClick={() => setBudgetApplyDialogOpen(false)}
            disabled={budgetApplyLoading || budgetApplyApplying}
          >
            {budgetApplyComplete ? "Close" : "Cancel"}
          </Button>
          {!budgetApplyComplete && (
            <Button
              variant="contained"
              disableElevation
              onClick={() => void applyBudgetRecommendation()}
              disabled={!budgetApplyPreview?.providerValidated || !budgetApplyApproved || budgetApplyLoading || budgetApplyApplying}
            >
              {budgetApplyApplying ? <CircularProgress size={16} color="inherit" /> : "Confirm & apply to Google Ads"}
            </Button>
          )}
        </DialogActions>
      </Dialog>
      <Dialog
        open={providerRecommendationDialogOpen}
        onClose={() => {
          if (providerRecommendationLoading || providerRecommendationApplying) return;
          setProviderRecommendationDialogOpen(false);
        }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Review Google Ads recommendation</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={1.5}>
            {selectedProviderRecommendation && (
              <>
                {selectedProviderRecommendation.type === "RAISE_BUDGET_PERFORMANCE_TOO_LOW"
                  || selectedProviderRecommendation.type === "MAXIMIZE_CLICKS_OPT_IN"
                  || selectedProviderRecommendation.type === "MAXIMIZE_CONVERSIONS_OPT_IN"
                  || selectedProviderRecommendation.type === "MAXIMIZE_CONVERSION_VALUE_OPT_IN"
                  || (selectedProviderRecommendation.type === "USE_BROAD_MATCH_KEYWORD"
                    && selectedProviderRecommendation.details.some((detail) => /budget/i.test(detail))) ? (
                  <Alert severity="warning">
                    This recommendation may change the campaign's budget and increase or otherwise change spend. Review the current and recommended budget amounts below before confirming.
                  </Alert>
                ) : (
                  <Alert severity="warning">
                    This action asks Google Ads to apply its own provider-native recommendation. It may change campaign bidding, keyword matching, ads or assets depending on the recommendation type.
                  </Alert>
                )}
                <Box>
                  <Typography variant="caption" color="text.secondary">Recommendation</Typography>
                  <Typography fontWeight={800}>{selectedProviderRecommendation.title}</Typography>
                  <Typography variant="body2" sx={{ mt: 0.5 }}>{selectedProviderRecommendation.description}</Typography>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">Recommendation type</Typography>
                  <Typography fontWeight={700}>{selectedProviderRecommendation.type.replace(/_/g, " ")}</Typography>
                </Box>
                {selectedProviderRecommendation.adGroupResourceName && (
                  <Box>
                    <Typography variant="caption" color="text.secondary">Affected ad group</Typography>
                    <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>{selectedProviderRecommendation.adGroupResourceName}</Typography>
                  </Box>
                )}
                {selectedProviderRecommendation.details.length > 0 && (
                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>What Google proposes</Typography>
                    {selectedProviderRecommendation.details.map((detail, index) => (
                      <Typography key={index} variant="body2" sx={{ mt: 0.35, overflowWrap: "anywhere" }}>{detail}</Typography>
                    ))}
                  </Box>
                )}
                {selectedProviderRecommendation.impactEstimate.length > 0 && (
                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>Google's estimated impact</Typography>
                    {selectedProviderRecommendation.impactEstimate.map((estimate) => (
                      <Typography key={estimate.metric} variant="body2" sx={{ mt: 0.35 }}>
                        {estimate.metric}: {new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(estimate.baseline)}
                        {" → "}
                        {new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(estimate.potential)}
                      </Typography>
                    ))}
                    {selectedProviderRecommendation.impactEstimateNote && (
                      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.4 }}>
                        {selectedProviderRecommendation.impactEstimateNote}
                      </Typography>
                    )}
                  </Box>
                )}
                {process.env.NODE_ENV !== "production" && (
                  <Box>
                    <Typography variant="caption" color="text.secondary">Provider resource</Typography>
                    <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>{selectedProviderRecommendation.resourceName}</Typography>
                  </Box>
                )}
              </>
            )}
            {providerRecommendationLoading && (
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <CircularProgress size={18} />
                <Typography variant="body2">Rechecking that this recommendation is still active for the selected account and campaign…</Typography>
              </Stack>
            )}
            {providerRecommendationPreview && (
              <Alert severity={providerRecommendationComplete ? "success" : "info"}>
                {providerRecommendationPreview.message}
              </Alert>
            )}
            {providerRecommendationError && <Alert severity="error">{providerRecommendationError}</Alert>}
            {!providerRecommendationComplete && providerRecommendationPreview?.previewValidated && (
              <>
                <Alert severity="info">
                  Google Ads' ApplyRecommendation endpoint does not provide validateOnly. This preview verifies the recommendation's current status and scope; Google may still reject it if it becomes invalid before application.
                </Alert>
                <FormControlLabel
                  control={<Checkbox checked={providerRecommendationApproved} onChange={(event) => setProviderRecommendationApproved(event.target.checked)} />}
                  label="I approve applying this exact Google Ads provider recommendation to the selected campaign."
                />
              </>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button
            onClick={() => setProviderRecommendationDialogOpen(false)}
            disabled={providerRecommendationLoading || providerRecommendationApplying}
          >
            {providerRecommendationComplete ? "Close" : "Cancel"}
          </Button>
          {!providerRecommendationComplete && (
            <Button
              variant="contained"
              disableElevation
              onClick={() => void confirmApplyProviderRecommendation()}
              disabled={!providerRecommendationPreview?.previewValidated || !providerRecommendationApproved || providerRecommendationLoading || providerRecommendationApplying}
            >
              {providerRecommendationApplying ? <CircularProgress size={16} color="inherit" /> : "Confirm & apply recommendation"}
            </Button>
          )}
        </DialogActions>
      </Dialog>
      <Dialog
        open={enableCampaignDialogOpen}
        onClose={() => {
          if (enableCampaignLoading || enableCampaignApplying) return;
          setEnableCampaignDialogOpen(false);
        }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Review enabling this Google Ads campaign</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={1.5}>
            <Alert severity="warning">
              The campaign is currently paused. Enabling it may restart ad delivery and spend against the existing budget. No budget, targeting, bidding, creative or schedule values are changed by this action.
            </Alert>
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5 }}>
              <Box>
                <Typography variant="caption" color="text.secondary">Current status</Typography>
                <Typography fontWeight={800}>PAUSED</Typography>
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary">Requested status</Typography>
                <Typography fontWeight={800}>ENABLED</Typography>
              </Box>
              {campaignDailyBudgetAmount !== null && campaignDailyBudgetPeriod?.toUpperCase() === "DAILY" && (
                <Box sx={{ gridColumn: "1 / -1" }}>
                  <Typography variant="caption" color="text.secondary">Existing daily budget (unchanged)</Typography>
                  <Typography fontWeight={800}>{formatMoney(campaignDailyBudgetAmount, currency)}</Typography>
                </Box>
              )}
            </Box>
            {enableCampaignLoading && (
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <CircularProgress size={18} />
                <Typography variant="body2">Validating the enable request with Google Ads…</Typography>
              </Stack>
            )}
            {enableCampaignPreview && <Alert severity={enableCampaignComplete ? "success" : "info"}>{enableCampaignPreview.message}</Alert>}
            {enableCampaignError && <Alert severity="error">{enableCampaignError}</Alert>}
            {!enableCampaignComplete && enableCampaignPreview?.providerValidated && (
              <FormControlLabel
                control={<Checkbox checked={enableCampaignApproved} onChange={(event) => setEnableCampaignApproved(event.target.checked)} />}
                label="I understand this may restart ad delivery and authorize enabling this paused campaign with its existing settings."
              />
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button
            onClick={() => setEnableCampaignDialogOpen(false)}
            disabled={enableCampaignLoading || enableCampaignApplying}
          >
            {enableCampaignComplete ? "Close" : "Cancel"}
          </Button>
          {!enableCampaignComplete && (
            <Button
              variant="contained"
              color="warning"
              disableElevation
              onClick={() => void confirmEnableCampaign()}
              disabled={!enableCampaignPreview?.providerValidated || !enableCampaignApproved || enableCampaignLoading || enableCampaignApplying}
            >
              {enableCampaignApplying ? <CircularProgress size={16} color="inherit" /> : "Confirm & enable campaign"}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </Card>
  );
}
