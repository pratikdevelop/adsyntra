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
  Divider,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";

type ProviderKey = "googleAds" | "metaAds";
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
  id: string;
  category: string;
  title: string;
  summary: string;
  priority: "low" | "medium" | "high";
  confidence: "high" | "moderate" | "inconclusive";
  limitation: string | null;
}
interface Recommendation {
  id: string;
  title: string;
  rationale: string;
  priority: "low" | "medium" | "high";
  proposedAction: { type: string; description: string };
  limitations: string[];
  advisoryOnly: true;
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
  status: "available" | "empty" | "unsupported" | "partial" | "error";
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
  current: { metrics: Metrics; period: Period; partial: boolean; limitations: string[]; trend?: TrendPoint[] };
  previous: { metrics: Metrics; period: Period; partial: boolean; limitations: string[]; trend?: TrendPoint[] };
  findings: Finding[];
  recommendations: Recommendation[];
  coverage: { complete: boolean; reasons: string[] };
  hierarchy?: HierarchyAnalysis;
  segments?: SegmentAnalysis;
  budgetGuidance?: BudgetGuidance;
}
interface Narrative {
  executiveSummary: string;
  explanations: Array<{ findingId: string; explanation: string; uncertainty: string }>;
  model: string;
  generatedAt: string;
}
interface Props {
  provider: ProviderKey;
  campaignId: string;
  campaignName: string;
  backendUrl: string;
}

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

  // The demo report starts without prewritten conclusions. PRA-17 creates
  // findings and recommendations from these metrics when analysis is requested.
  const findings: Finding[] = [];
  const recommendations: Recommendation[] = [];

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
      reason: "Demo reports never generate a live budget amount. Real budget guidance requires verified account history and provider-native budget evidence.",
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

export default function CampaignInsightsPanel({ provider, campaignId, campaignName, backendUrl }: Props) {
  const [range, setRange] = useState<RangeKey>("30d");
  const [customSince, setCustomSince] = useState("");
  const [customUntil, setCustomUntil] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [narrative, setNarrative] = useState<Narrative | null>(null);
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoScenario, setDemoScenario] = useState<DemoScenario>("performance");
  const requestSequence = useRef(0);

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
  }, [backendUrl, campaignId, dates, provider, validDates]);

  useEffect(() => {
    if (!isDemoMode) void requestReport();
  }, [requestReport, isDemoMode]);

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
    if (!validDates || analyzing || (isDemoMode && !demoReport)) return;
    const requestId = ++requestSequence.current;
    setAnalyzing(true);
    setError(null);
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
          recommendations: analyzed.recommendations,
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
      if (requestId === requestSequence.current) setAnalyzing(false);
    }
  };

  const hierarchy = report?.hierarchy;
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
                {row.isBest && <Chip size="small" color="primary" label="Highest measured" />}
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
          ? breakdown.status === "available" ? "Sample rows" : breakdown.status === "partial" ? "Partial sample" : breakdown.status === "unsupported" ? "Not supported" : breakdown.status === "error" ? "Unavailable" : googleHasNoDelivery ? "No delivery" : "No sample rows"
          : breakdown.status === "available" ? "Provider data available" : breakdown.status === "partial" ? "Partial data" : breakdown.status === "unsupported" ? "Not supported" : breakdown.status === "error" ? "Unavailable" : googleHasNoDelivery ? "No delivery" : "No rows returned"} />
      </Stack>
      {breakdown.rows.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
          {breakdown.status === "unsupported"
            ? "This breakdown is not exposed by the selected provider or campaign type."
            : breakdown.status === "error"
              ? "The provider could not return this breakdown for the selected period."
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
            <Typography variant="body2" color="text.secondary">{isDemoMode ? `${provider === "googleAds" ? "Google Ads" : "Meta Ads"} sample report · synthetic data` : `${campaignName} · Provider-reported data and an equal-length previous-period comparison.`}</Typography>
          </Box>
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
            <Button size="small" variant={isDemoMode ? "contained" : "outlined"} color={isDemoMode ? "info" : "primary"} onClick={toggleDemoMode} disabled={!isDemoMode && !validDates} sx={{ textTransform: "none" }}>{isDemoMode ? "Exit demo" : "Preview demo data"}</Button>
            <Button size="small" variant="outlined" startIcon={loading ? <CircularProgress size={14} /> : <RefreshRoundedIcon />} onClick={() => void requestReport()} disabled={loading || !validDates || isDemoMode} sx={{ textTransform: "none" }}>Refresh</Button>
            <Button size="small" variant="contained" disableElevation startIcon={analyzing ? <CircularProgress size={14} color="inherit" /> : <AutoAwesomeRoundedIcon />} onClick={() => void explainWithAi()} disabled={loading || analyzing || !report || (isDemoMode && !demoReport)} sx={{ textTransform: "none" }}>{isDemoMode ? "Analyze demo data with AI" : analyzing ? "Analyzing…" : "Generate full analysis"}</Button>
          </Stack>
        </Stack>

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
          <Alert severity="warning" sx={{ mt: 2 }}>
            <strong>DEMO DATA ONLY.</strong> This {demoScenario === "zeroDelivery" ? "zero-delivery" : "performance"} scenario is synthetic. Choosing “Analyze demo data with AI” sends only these sample metrics to the authenticated PRA-17 demo-analysis route. It does not call Google Ads or Meta, read an ad account, or change a campaign. Zero-delivery samples with no qualifying findings return a deterministic no-findings result without calling the AI model.
          </Alert>
        )}
        {!validDates && <Alert severity="warning" sx={{ mt: 2 }}>Choose a valid custom date range.</Alert>}
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
        {loading && !report && <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}><CircularProgress size={26} /></Box>}

        {report && current && previous && (
          <>
            <Divider sx={{ my: 2 }} />
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", alignItems: "center", mb: 1.5 }}>
              <Chip size="small" label={report.current.period.currency ?? "Currency unavailable"} variant="outlined" />
              <Chip size="small" label={report.current.period.timezone ?? "Timezone unavailable"} variant="outlined" />
              {isDemoMode ? (
                <Chip size="small" color="info" label="Demo dataset" />
              ) : (
                <>
                  <Chip size="small" color={report.coverage.complete ? "success" : "warning"} label={report.coverage.complete ? "Reporting coverage complete" : "Reporting limitations"} />
                  {report.current.partial && <Chip size="small" color="warning" label="Current data partial" />}
                  <Chip size="small" variant="outlined" label={report.current.period.freshness === "fresh" ? "Freshly fetched" : "Partial provider data"} />
                  <Chip size="small" color="warning" label="Preliminary — awaiting real-world validation" />
                </>
              )}
            </Stack>
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1.5 }}>
              {isDemoMode ? "Sample data generated locally" : `Fetched ${new Date(report.current.period.fetchedAt).toLocaleString()}`} · {report.current.period.source.endpoint} · API {report.current.period.source.apiVersion} · Attribution {report.current.period.attributionSetting ?? "not resolved"}{report.current.period.source.attributionReportTime ? ` · Report time: ${report.current.period.source.attributionReportTime}` : ""}
            </Typography>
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
                <Divider sx={{ my: 1.5 }} />
                <Typography variant="subtitle2" fontWeight={800}>Deterministic segment outliers</Typography>
                {Object.values(report.segments).flatMap((segment) => segment.outliers ?? []).length === 0 ? (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
                    No segment-level outlier met the complete-data and metric-specific sample thresholds for this reporting window.
                  </Typography>
                ) : (
                  <Stack spacing={1} sx={{ mt: 1 }}>
                    {Object.values(report.segments).flatMap((segment) => segment.outliers ?? []).map((outlier) => (
                      <Box key={outlier.id} sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.25 }}>
                        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                          <Chip size="small" variant="outlined" label={outlier.dimension} />
                          <Typography variant="subtitle2" fontWeight={800}>{outlier.title}</Typography>
                          <Chip size="small" label={outlier.priority} color={outlier.priority === "high" ? "warning" : "default"} />
                          <Chip size="small" variant="outlined" label="Sample sufficient" />
                        </Stack>
                        <Typography variant="body2" fontWeight={700} sx={{ mt: 0.75 }}>{outlier.segmentLabel}</Typography>
                        <Typography variant="body2" sx={{ mt: 0.5 }}>{outlier.rationale}</Typography>
                        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                          Evidence: {outlier.metric} {formatMetricAmount(outlier.metric, outlier.currentValue, currency)}
                          {" · "}Campaign average {formatMetricAmount(outlier.metric, outlier.campaignValue, currency)}
                          {" · "}{(outlier.deviationPercent > 0 ? "+" : "") + formatNumber(outlier.deviationPercent) + "% vs campaign average"}
                        </Typography>
                        <Typography variant="body2" sx={{ mt: 0.75 }}>
                          <strong>Suggested review:</strong> {outlier.proposedAction.description}
                        </Typography>
                        {outlier.limitations.map((limitation) => (
                          <Typography key={limitation} variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>{limitation}</Typography>
                        ))}
                      </Box>
                    ))}
                  </Stack>
                )}
                <Alert severity="info" sx={{ mt: 1.5 }}>
                  <Typography variant="body2">
                    Low-sample, unsupported or missing segments remain inconclusive. Google keyword rows refer to targeted keywords, not the actual search terms people typed; Meta Insights does not provide a standard keyword-performance breakdown. Google Search placement coverage is reported as network performance. Search-term mining remains in PRA-58.
                  </Typography>
                </Alert>
              </>
            )}

            {report.budgetGuidance && (
              <Alert severity="info" sx={{ mt: 2 }}>
                <Typography variant="subtitle2" fontWeight={800}>
                  {report.budgetGuidance.status === "recommended" && report.budgetGuidance.range
                    ? "Provider-native daily budget range"
                    : "Budget guidance withheld"}
                </Typography>
                {report.budgetGuidance.status === "recommended" && report.budgetGuidance.range ? (
                  <>
                    <Typography variant="body2">
                      Google Ads returned a daily budget option range of {formatMoney(report.budgetGuidance.range.minDailyAmount, report.budgetGuidance.currency ?? currency)}
                      {" – "}{formatMoney(report.budgetGuidance.range.maxDailyAmount, report.budgetGuidance.currency ?? currency)}.
                    </Typography>
                    <Typography variant="body2" sx={{ mt: 0.5 }}>
                      Current daily budget: {formatMoney(report.budgetGuidance.currentDailyAmount ?? null, report.budgetGuidance.currency ?? currency)}
                      {" · "}Provider recommended amount: {formatMoney(report.budgetGuidance.recommendedDailyAmount ?? null, report.budgetGuidance.currency ?? currency)}
                    </Typography>
                    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", mt: 1 }}>
                      <Chip size="small" color="info" variant="outlined" label="Suggested only" />
                      <Typography variant="caption" color="text.secondary">
                        Google Ads recommendation type: {report.budgetGuidance.recommendationType ?? "Provider recommendation"}
                      </Typography>
                    </Stack>
                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                      Reporting window: {report.current.period.since}–{report.current.period.until}
                      {" · "}Report freshness: {report.current.period.freshness}
                      {report.budgetGuidance.fetchedAt ? " · Budget data fetched " + new Date(report.budgetGuidance.fetchedAt).toLocaleString() : ""}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                      Source: {report.budgetGuidance.sourceEndpoint ?? "Google Ads recommendation data"}. Google's underlying forecast sample and confidence score are not exposed here; verify the recommendation in Google Ads before acting.
                    </Typography>
                    <Typography variant="body2" sx={{ mt: 0.75 }}>
                      Proposed next step: {report.budgetGuidance.proposedAction?.description ?? "Review the provider recommendation in Google Ads. This report does not apply or prefill a budget change."}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                      Evidence sufficiency: {report.budgetGuidance.sampleSufficiency ?? "provider returned"}
                      {" · "}Confidence: {report.budgetGuidance.confidence === "provider_native" ? "provider-native (no AdSyntra confidence score)" : report.budgetGuidance.confidence ?? "not scored"}
                      {" · "}Freshness: {report.budgetGuidance.freshness ?? "unknown"}
                      {report.budgetGuidance.evidence ? " · " + report.budgetGuidance.evidence.optionCount + " provider budget options" : ""}
                    </Typography>
                    {(report.budgetGuidance.limitations ?? []).map((limitation) => (
                      <Typography key={limitation} variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>{limitation}</Typography>
                    ))}
                  </>
                ) : (
                  <Typography variant="body2">{report.budgetGuidance.reason}</Typography>
                )}
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                  Advisory only. No live budget is changed or prefilled by this report.
                </Typography>
              </Alert>
            )}

            {report.coverage.reasons.length > 0 && (
              <Alert severity="info" sx={{ mt: 2 }}>
                <Typography variant="subtitle2" fontWeight={800}>Reporting notes</Typography>
                {report.coverage.reasons.map((reason) => <Typography key={reason} variant="body2">• {reason}</Typography>)}
              </Alert>
            )}

            <Divider sx={{ my: 2 }} />
            <Typography variant="subtitle1" fontWeight={800}>Performance findings</Typography>
            {report.findings.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {isDemoMode && !narrative
                  ? "Demo metrics are ready. Run “Analyze demo data with AI” to execute the PRA-17 evidence checks and explanation pipeline."
                  : "No material changes met the evidence and sample thresholds for this comparison."}
              </Typography>
            ) : (
              <Stack spacing={1.25} sx={{ mt: 1 }}>
                {report.findings.map((finding) => {
                  const explanation = narrative?.explanations.find((item) => item.findingId === finding.id);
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

            {hierarchy && (
              <>
                <Divider sx={{ my: 2 }} />
                <Typography variant="subtitle1" fontWeight={800}>Ad and {provider === "googleAds" ? "ad-group" : "ad-set"} improvement recommendations</Typography>
                {hierarchy.recommendations.length === 0 ? (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    No entity-level recommendation met the current evidence thresholds. This can occur when conversion volume is low or provider data is incomplete.
                  </Typography>
                ) : (
                  <Stack spacing={1.25} sx={{ mt: 1 }}>
                    {hierarchy.recommendations.map((item) => (
                      <Box key={item.id} sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.5 }}>
                        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                          <Chip size="small" label={item.level === "assetGroup" ? "Asset group" : item.level === "ad" ? "Ad" : provider === "googleAds" ? "Ad group" : "Ad set"} variant="outlined" />
                          <Typography variant="subtitle2" fontWeight={800}>{item.title}</Typography>
                          <Chip size="small" label={item.priority} color={item.priority === "high" ? "error" : item.priority === "medium" ? "warning" : "default"} />
                          <Chip size="small" variant="outlined" label={item.confidence} />
                          <Chip size="small" color="info" variant="outlined" label="Suggested only" />
                          <Chip size="small" variant="outlined" label={item.sampleSufficiency === "sufficient" ? "Sample sufficient" : "Inconclusive sample"} />
                        </Stack>
                        <Typography variant="body2" fontWeight={700} sx={{ mt: 0.75 }}>{item.entityName}</Typography>
                        <Typography variant="body2" sx={{ mt: 0.5 }}>{item.rationale}</Typography>
                        <Typography variant="body2" sx={{ mt: 0.75 }}><strong>Recommended next step:</strong> {item.proposedAction.description}</Typography>
                        {item.evidence[0] && (
                          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                            Evidence: {item.metric} {formatMetricAmount(item.metric, item.evidence[0].currentValue, currency)}
                            {item.evidence[0].comparisonValue !== null ? ` · comparison ${formatMetricAmount(item.metric, item.evidence[0].comparisonValue, currency)}` : ""}
                            {item.evidence[0].changePercent !== null ? ` · ${formatChange(item.evidence[0].changePercent)}` : ""}
                          </Typography>
                        )}
                        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                          Source: {item.sourceEndpoint ?? "Provider entity report"} · {item.reportingPeriod ? `${item.reportingPeriod.since}–${item.reportingPeriod.until}` : "Period unavailable"} · Freshness: {item.freshness}
                        </Typography>
                        {item.limitations.map((limitation) => <Typography key={limitation} variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>{limitation}</Typography>)}
                      </Box>
                    ))}
                  </Stack>
                )}
              </>
            )}

            {narrative && (
              <Alert severity="success" icon={<AutoAwesomeRoundedIcon />} sx={{ mt: 2 }}>
                <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                  <Typography variant="subtitle2" fontWeight={800}>{isDemoMode ? "PRA-17 demo analysis result" : "Evidence-backed report summary"}</Typography>
                  <Chip size="small" variant="outlined" label={narrative.model === "deterministic-no-findings" ? "No qualifying findings · AI call skipped" : `AI model: ${narrative.model}`} />
                </Stack>
                <Typography variant="body2">{narrative.executiveSummary}</Typography>
              </Alert>
            )}

            <Divider sx={{ my: 2 }} />
            <Typography variant="subtitle1" fontWeight={800}>Optimization recommendations</Typography>
            {report.recommendations.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>No actionable recommendation is supported by the current evidence. Recommendations will not be generated from incomplete or low-volume comparisons.</Typography>
            ) : (
              <Stack spacing={1.25} sx={{ mt: 1 }}>
                {report.recommendations.map((recommendation) => (
                  <Box key={recommendation.id} sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 1.5 }}>
                    <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                      <Typography variant="subtitle2" fontWeight={800}>{recommendation.title}</Typography>
                      <Chip size="small" label={recommendation.priority} />
                      <Chip size="small" color="info" variant="outlined" label="Suggestion only" />
                    </Stack>
                    <Typography variant="body2" sx={{ mt: 0.75 }}>{recommendation.rationale}</Typography>
                    <Typography variant="body2" sx={{ mt: 0.75 }}><strong>Suggested review:</strong> {recommendation.proposedAction.description}</Typography>
                    {recommendation.limitations.map((limitation) => <Typography key={limitation} variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>{limitation}</Typography>)}
                  </Box>
                ))}
              </Stack>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
