"use client";

import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import { authenticatedApiRequest } from "@/lib/api";

import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  GlobalStyles,
  IconButton,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  type SxProps,
  type Theme,
} from "@mui/material";

import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import TrendingUpRoundedIcon from "@mui/icons-material/TrendingUpRounded";
import TrendingDownRoundedIcon from "@mui/icons-material/TrendingDownRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import ErrorOutlineRoundedIcon from "@mui/icons-material/ErrorOutlineRounded";
import ArrowOutwardRoundedIcon from "@mui/icons-material/ArrowOutwardRounded";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

type RangeOption = "7d" | "30d" | "90d";
type ProviderKey = "googleAds" | "metaAds";
type ProviderStatus = "connected" | "not_connected" | "no_account" | "error";

interface Metrics {
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  conversionValue: number;
  reach: number;
  linkClicks: number;
  ctr: number;
  cpc: number;
  cpa: number;
  roas: number;
}

interface TrendPoint {
  date: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  conversionValue: number;
  reach: number;
  linkClicks: number;
}

interface CampaignRow {
  id: string;
  name: string;
  provider: ProviderKey;
  status: string | null;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  conversionValue: number;
  ctr: number;
  roas: number;
  currency: string | null;
}

interface SearchTermRow {
  term: string;
  campaignName: string;
  adGroupName: string;
  impressions: number;
  clicks: number;
  spend: number;
  conversions: number;
  conversionValue: number;
  ctr: number;
}

interface ConversionActionRow {
  name: string;
  category: string;
  conversions: number;
  conversionValue: number;
  spend: number | null;
  costPerConversion: number | null;
  roas: number | null;
}

interface AdGroupRow {
  id: string;
  name: string;
  campaignName: string;
  status: string | null;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  ctr: number;
  currency: string | null;
}

interface BreakdownRow {
  dimension: string;
  label: string;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  conversions: number;
  ctr: number;
}

interface ActionTypeRow {
  actionType: string;
  value: number;
}

interface ProviderDetails {
  previousPeriod: Metrics;
  searchTerms: SearchTermRow[];
  negativeCandidates: SearchTermRow[];
  conversionActions: ConversionActionRow[];
  adGroups: AdGroupRow[];
  adSets: CampaignRow[];
  ads: CampaignRow[];
  actionTypes: ActionTypeRow[];
  demographics: BreakdownRow[];
  placements: BreakdownRow[];
  countries: BreakdownRow[];
}

interface ProviderReport {
  status: ProviderStatus;
  account: { id: string; name: string; currency: string | null } | null;
  metrics: Metrics;
  campaigns: CampaignRow[];
  trend: TrendPoint[];
  details: ProviderDetails;
  partial: boolean;
  error: string | null;
}

interface OverviewResponse {
  success: boolean;
  range: RangeOption;
  dateRange: { since: string; until: string };
  summary: {
    spend: number | null;
    currency: string | null;
    spendByCurrency: Array<{ currency: string; amount: number }>;
    hasMultipleCurrencies: boolean;
    hasUnknownCurrencySpend: boolean;
    spendWithoutCurrency: number;
    impressions: number;
    clicks: number;
    conversions: number;
    conversionValue: number;
    ctr: number;
    reportingAccounts: number;
  };
  providers: Record<ProviderKey, ProviderReport>;
  trend: TrendPoint[];
  campaigns: CampaignRow[];
  reportingNote: string;
}

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const RANGE_OPTIONS: Array<{ value: RangeOption; label: string }> = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
];

const EMPTY_METRICS: Metrics = {
  spend: 0,
  impressions: 0,
  clicks: 0,
  conversions: 0,
  conversionValue: 0,
  reach: 0,
  linkClicks: 0,
  ctr: 0,
  cpc: 0,
  cpa: 0,
  roas: 0,
};

const EMPTY_DETAILS: ProviderDetails = {
  previousPeriod: EMPTY_METRICS,
  searchTerms: [],
  negativeCandidates: [],
  conversionActions: [],
  adGroups: [],
  adSets: [],
  ads: [],
  actionTypes: [],
  demographics: [],
  placements: [],
  countries: [],
};

const EMPTY_PROVIDER: ProviderReport = {
  status: "not_connected",
  account: null,
  metrics: EMPTY_METRICS,
  campaigns: [],
  trend: [],
  details: EMPTY_DETAILS,
  partial: false,
  error: null,
};

/* -------------------------------------------------------------------------- */
/* Keyframes (injected once via GlobalStyles)                                 */
/* -------------------------------------------------------------------------- */

const GLOBAL_ANIMATIONS = {
  "@keyframes adsyntraFadeUp": {
    from: { opacity: 0, transform: "translateY(10px)" },
    to: { opacity: 1, transform: "translateY(0)" },
  },
  "@keyframes adsyntraFadeIn": {
    from: { opacity: 0 },
    to: { opacity: 1 },
  },
  "@keyframes adsyntraDrawLine": {
    from: { strokeDashoffset: 1 },
    to: { strokeDashoffset: 0 },
  },
  "@keyframes adsyntraBarGrow": {
    from: { transform: "scaleX(0)" },
    to: { transform: "scaleX(1)" },
  },
  "@keyframes adsyntraSpin": {
    to: { transform: "rotate(360deg)" },
  },
  "@media (prefers-reduced-motion: reduce)": {
    "*, *::before, *::after": {
      animationDuration: "0.01ms !important",
      animationIterationCount: "1 !important",
      transitionDuration: "0.01ms !important",
    },
  },
};

const reveal = (delay = 0): SxProps<Theme> => ({
  animation: "adsyntraFadeUp 0.55s cubic-bezier(0.16, 1, 0.3, 1) both",
  animationDelay: `${delay}ms`,
});

const TABULAR: SxProps<Theme> = { fontVariantNumeric: "tabular-nums" };

/* -------------------------------------------------------------------------- */
/* Demo data (unchanged)                                                      */
/* -------------------------------------------------------------------------- */

function demoDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function splitTotal(total: number, days: number, phase: number): number[] {
  const weights = Array.from({ length: days }, (_, index) =>
    Math.max(
      0.35,
      1 + 0.2 * Math.sin((index + phase) * 0.72) + 0.09 * Math.cos((index + phase) * 0.31),
    ),
  );
  const weightTotal = weights.reduce((sum, value) => sum + value, 0);
  let remaining = total;
  return weights.map((weight, index) => {
    if (index === days - 1) return remaining;
    const value = Math.round((total * weight) / weightTotal);
    remaining -= value;
    return value;
  });
}

function makeDemoMetrics(input: {
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  conversionValue: number;
  reach: number;
  linkClicks: number;
}): Metrics {
  return {
    ...input,
    ctr: input.impressions > 0 ? (input.clicks / input.impressions) * 100 : 0,
    cpc: input.clicks > 0 ? input.spend / input.clicks : 0,
    cpa: input.conversions > 0 ? input.spend / input.conversions : 0,
    roas: input.spend > 0 ? input.conversionValue / input.spend : 0,
  };
}

function makeDemoOverview(range: RangeOption): OverviewResponse {
  const days = range === "7d" ? 7 : range === "90d" ? 90 : 30;
  const today = new Date();
  const dates = Array.from({ length: days }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (days - index - 1));
    return demoDateKey(date);
  });

  const makeTrend = (
    totals: {
      spend: number;
      impressions: number;
      clicks: number;
      conversions: number;
      conversionValue: number;
      reach: number;
      linkClicks: number;
    },
    phase: number,
  ): TrendPoint[] => {
    const values = {
      spend: splitTotal(totals.spend, days, phase),
      impressions: splitTotal(totals.impressions, days, phase + 1),
      clicks: splitTotal(totals.clicks, days, phase + 2),
      conversions: splitTotal(totals.conversions, days, phase + 3),
      conversionValue: splitTotal(totals.conversionValue, days, phase + 4),
      reach: splitTotal(totals.reach, days, phase + 5),
      linkClicks: splitTotal(totals.linkClicks, days, phase + 6),
    };
    return dates.map((date, index) => ({
      date,
      spend: values.spend[index] ?? 0,
      impressions: values.impressions[index] ?? 0,
      clicks: values.clicks[index] ?? 0,
      conversions: values.conversions[index] ?? 0,
      conversionValue: values.conversionValue[index] ?? 0,
      reach: values.reach[index] ?? 0,
      linkClicks: values.linkClicks[index] ?? 0,
    }));
  };

  const googleTotals = {
    spend: 84250,
    impressions: 486200,
    clicks: 15840,
    conversions: 612,
    conversionValue: 337000,
    reach: 0,
    linkClicks: 0,
  };
  const metaTotals = {
    spend: 52300,
    impressions: 322800,
    clicks: 12650,
    conversions: 438,
    conversionValue: 214400,
    reach: 198200,
    linkClicks: 11020,
  };
  const googleTrend = makeTrend(googleTotals, 1);
  const metaTrend = makeTrend(metaTotals, 4);
  const googleMetrics = makeDemoMetrics(googleTotals);
  const metaMetrics = makeDemoMetrics(metaTotals);

  const googleCampaigns: CampaignRow[] = [
    { id: "demo-g-1", name: "Search | High-intent keywords", provider: "googleAds", status: "ENABLED", spend: 32600, impressions: 158400, clicks: 5920, conversions: 248, conversionValue: 142000, ctr: 3.74, roas: 4.36, currency: "INR" },
    { id: "demo-g-2", name: "Performance Max | All products", provider: "googleAds", status: "ENABLED", spend: 24800, impressions: 186500, clicks: 5340, conversions: 196, conversionValue: 103500, ctr: 2.86, roas: 4.17, currency: "INR" },
    { id: "demo-g-3", name: "Brand Search | India", provider: "googleAds", status: "ENABLED", spend: 16850, impressions: 82400, clicks: 3380, conversions: 132, conversionValue: 72100, ctr: 4.1, roas: 4.28, currency: "INR" },
    { id: "demo-g-4", name: "Display Remarketing", provider: "googleAds", status: "PAUSED", spend: 10000, impressions: 58900, clicks: 1200, conversions: 36, conversionValue: 19400, ctr: 2.04, roas: 1.94, currency: "INR" },
  ];
  const metaCampaigns: CampaignRow[] = [
    { id: "demo-m-1", name: "Sales | Retargeting | 30 days", provider: "metaAds", status: "ACTIVE", spend: 22400, impressions: 104200, clicks: 4820, conversions: 196, conversionValue: 102500, ctr: 4.63, roas: 4.58, currency: "INR" },
    { id: "demo-m-2", name: "Leads | Lookalike audience", provider: "metaAds", status: "ACTIVE", spend: 17100, impressions: 126800, clicks: 4610, conversions: 158, conversionValue: 76300, ctr: 3.64, roas: 4.46, currency: "INR" },
    { id: "demo-m-3", name: "Traffic | Instagram Reels", provider: "metaAds", status: "ACTIVE", spend: 12800, impressions: 72400, clicks: 2720, conversions: 84, conversionValue: 35600, ctr: 3.76, roas: 2.78, currency: "INR" },
  ];

  const google: ProviderReport = {
    status: "connected",
    account: { id: "demo-google-account", name: "Demo Google Ads Account", currency: "INR" },
    metrics: googleMetrics,
    campaigns: googleCampaigns,
    trend: googleTrend,
    details: {
      previousPeriod: makeDemoMetrics({ spend: 76800, impressions: 451000, clicks: 14700, conversions: 558, conversionValue: 298000, reach: 0, linkClicks: 0 }),
      searchTerms: [
        { term: "buy running shoes online", campaignName: "Search | High-intent keywords", adGroupName: "Running shoes", impressions: 18400, clicks: 1260, spend: 8120, conversions: 86, conversionValue: 46200, ctr: 6.85 },
        { term: "best sports shoes", campaignName: "Search | High-intent keywords", adGroupName: "Sports footwear", impressions: 14200, clicks: 940, spend: 6240, conversions: 61, conversionValue: 32800, ctr: 6.62 },
        { term: "brand store near me", campaignName: "Brand Search | India", adGroupName: "Brand terms", impressions: 8900, clicks: 720, spend: 2180, conversions: 44, conversionValue: 24700, ctr: 8.09 },
        { term: "lightweight gym shoes", campaignName: "Search | High-intent keywords", adGroupName: "Gym shoes", impressions: 7600, clicks: 510, spend: 3740, conversions: 29, conversionValue: 15800, ctr: 6.71 },
        { term: "discount sports footwear", campaignName: "Performance Max | All products", adGroupName: "—", impressions: 12100, clicks: 380, spend: 2960, conversions: 18, conversionValue: 9600, ctr: 3.14 },
      ],
      negativeCandidates: [
        { term: "free shoe samples", campaignName: "Search | High-intent keywords", adGroupName: "Running shoes", impressions: 2400, clicks: 31, spend: 930, conversions: 0, conversionValue: 0, ctr: 1.29 },
        { term: "shoe repair jobs", campaignName: "Search | High-intent keywords", adGroupName: "Sports footwear", impressions: 1800, clicks: 24, spend: 710, conversions: 0, conversionValue: 0, ctr: 1.33 },
      ],
      conversionActions: [
        { name: "Purchase", category: "PURCHASE", conversions: 382, conversionValue: 226400, spend: 84250, costPerConversion: 220.55, roas: 2.69 },
        { name: "Add to cart", category: "ADD_TO_CART", conversions: 146, conversionValue: 72400, spend: 84250, costPerConversion: 576.37, roas: 0.86 },
        { name: "Begin checkout", category: "BEGIN_CHECKOUT", conversions: 62, conversionValue: 38100, spend: 84250, costPerConversion: 1358.87, roas: 0.45 },
        { name: "Lead form submit", category: "SUBMIT_LEAD_FORM", conversions: 22, conversionValue: 0, spend: 84250, costPerConversion: 3829.55, roas: 0 },
      ],
      adGroups: [
        { id: "demo-ag-1", name: "Running shoes", campaignName: "Search | High-intent keywords", status: "ENABLED", spend: 21800, impressions: 102500, clicks: 3820, conversions: 164, ctr: 3.73, currency: "INR" },
        { id: "demo-ag-2", name: "Sports footwear", campaignName: "Search | High-intent keywords", status: "ENABLED", spend: 10800, impressions: 55900, clicks: 2100, conversions: 84, ctr: 3.76, currency: "INR" },
        { id: "demo-ag-3", name: "Brand terms", campaignName: "Brand Search | India", status: "ENABLED", spend: 16850, impressions: 82400, clicks: 3380, conversions: 132, ctr: 4.1, currency: "INR" },
        { id: "demo-ag-4", name: "Remarketing audience", campaignName: "Display Remarketing", status: "PAUSED", spend: 10000, impressions: 58900, clicks: 1200, conversions: 36, ctr: 2.04, currency: "INR" },
      ],
      adSets: [],
      ads: [],
      actionTypes: [],
      demographics: [],
      placements: [],
      countries: [],
    },
    partial: false,
    error: null,
  };

  const meta: ProviderReport = {
    status: "connected",
    account: { id: "demo-meta-account", name: "Demo Meta Ad Account", currency: "INR" },
    metrics: metaMetrics,
    campaigns: metaCampaigns,
    trend: metaTrend,
    details: {
      previousPeriod: makeDemoMetrics({ spend: 47900, impressions: 298000, clicks: 11300, conversions: 392, conversionValue: 187000, reach: 181000, linkClicks: 9860 }),
      searchTerms: [],
      negativeCandidates: [],
      conversionActions: [],
      adGroups: [],
      adSets: [
        { id: "demo-as-1", name: "Website visitors | 30 days", provider: "metaAds", status: "ACTIVE", spend: 16400, impressions: 76800, clicks: 3580, conversions: 148, conversionValue: 78100, ctr: 4.66, roas: 4.76, currency: "INR" },
        { id: "demo-as-2", name: "Lookalike | 1% buyers", provider: "metaAds", status: "ACTIVE", spend: 14200, impressions: 98200, clicks: 3540, conversions: 122, conversionValue: 58900, ctr: 3.6, roas: 4.15, currency: "INR" },
        { id: "demo-as-3", name: "Instagram engaged users", provider: "metaAds", status: "ACTIVE", spend: 11700, impressions: 69400, clicks: 2780, conversions: 96, conversionValue: 46200, ctr: 4.0, roas: 3.95, currency: "INR" },
      ],
      ads: [
        { id: "demo-ad-1", name: "Summer collection | Carousel", provider: "metaAds", status: "ACTIVE", spend: 12800, impressions: 58900, clicks: 2760, conversions: 116, conversionValue: 62400, ctr: 4.69, roas: 4.88, currency: "INR" },
        { id: "demo-ad-2", name: "Customer review | Reel", provider: "metaAds", status: "ACTIVE", spend: 10400, impressions: 63200, clicks: 2390, conversions: 89, conversionValue: 43100, ctr: 3.78, roas: 4.14, currency: "INR" },
        { id: "demo-ad-3", name: "Product benefits | Story", provider: "metaAds", status: "ACTIVE", spend: 9200, impressions: 54200, clicks: 2080, conversions: 72, conversionValue: 34800, ctr: 3.84, roas: 3.78, currency: "INR" },
        { id: "demo-ad-4", name: "Offer creative | Static", provider: "metaAds", status: "ACTIVE", spend: 8100, impressions: 48700, clicks: 1850, conversions: 61, conversionValue: 29800, ctr: 3.8, roas: 3.68, currency: "INR" },
      ],
      actionTypes: [
        { actionType: "purchase", value: 214 },
        { actionType: "lead", value: 126 },
        { actionType: "add_to_cart", value: 288 },
        { actionType: "initiate_checkout", value: 104 },
        { actionType: "landing_page_view", value: 3180 },
      ],
      demographics: [
        { dimension: "age_gender", label: "18–24 · Female", spend: 6800, impressions: 42600, reach: 28600, clicks: 1720, conversions: 52, ctr: 4.04 },
        { dimension: "age_gender", label: "18–24 · Male", spend: 7200, impressions: 46800, reach: 31200, clicks: 1840, conversions: 58, ctr: 3.93 },
        { dimension: "age_gender", label: "25–34 · Female", spend: 12400, impressions: 74600, reach: 48600, clicks: 3120, conversions: 126, ctr: 4.18 },
        { dimension: "age_gender", label: "25–34 · Male", spend: 13600, impressions: 81200, reach: 52600, clicks: 3280, conversions: 118, ctr: 4.04 },
        { dimension: "age_gender", label: "35–44 · Female", spend: 7200, impressions: 44800, reach: 29600, clicks: 1680, conversions: 62, ctr: 3.75 },
        { dimension: "age_gender", label: "35–44 · Male", spend: 5100, impressions: 32800, reach: 17600, clicks: 1010, conversions: 22, ctr: 3.08 },
      ],
      placements: [
        { dimension: "placement", label: "instagram_reels", spend: 16800, impressions: 98400, reach: 62400, clicks: 4260, conversions: 152, ctr: 4.33 },
        { dimension: "placement", label: "instagram_stories", spend: 14200, impressions: 82600, reach: 53800, clicks: 3260, conversions: 118, ctr: 3.95 },
        { dimension: "placement", label: "facebook_feed", spend: 12800, impressions: 78600, reach: 52200, clicks: 2980, conversions: 102, ctr: 3.79 },
        { dimension: "placement", label: "instagram_feed", spend: 8500, impressions: 63200, reach: 39800, clicks: 2150, conversions: 66, ctr: 3.4 },
      ],
      countries: [
        { dimension: "country", label: "India", spend: 39800, impressions: 246000, reach: 153000, clicks: 9620, conversions: 342, ctr: 3.91 },
        { dimension: "country", label: "United Arab Emirates", spend: 5200, impressions: 28400, reach: 18200, clicks: 1140, conversions: 38, ctr: 4.01 },
        { dimension: "country", label: "United States", spend: 4100, impressions: 22600, reach: 14800, clicks: 920, conversions: 31, ctr: 4.07 },
        { dimension: "country", label: "United Kingdom", spend: 1900, impressions: 12800, reach: 8200, clicks: 540, conversions: 18, ctr: 4.22 },
        { dimension: "country", label: "Singapore", spend: 1300, impressions: 9000, reach: 6000, clicks: 430, conversions: 9, ctr: 4.78 },
      ],
    },
    partial: false,
    error: null,
  };

  const spend = googleMetrics.spend + metaMetrics.spend;
  const impressions = googleMetrics.impressions + metaMetrics.impressions;
  const clicks = googleMetrics.clicks + metaMetrics.clicks;
  const conversions = googleMetrics.conversions + metaMetrics.conversions;
  const conversionValue = googleMetrics.conversionValue + metaMetrics.conversionValue;
  const campaigns = [...googleCampaigns, ...metaCampaigns].sort((a, b) => b.spend - a.spend);

  return {
    success: true,
    range,
    dateRange: {
      since: dates[0] ?? demoDateKey(today),
      until: dates[dates.length - 1] ?? demoDateKey(today),
    },
    summary: {
      spend,
      currency: "INR",
      spendByCurrency: [{ currency: "INR", amount: spend }],
      hasMultipleCurrencies: false,
      hasUnknownCurrencySpend: false,
      spendWithoutCurrency: 0,
      impressions,
      clicks,
      conversions,
      conversionValue,
      ctr: impressions > 0 ? (clicks / impressions) * 100 : 0,
      reportingAccounts: 2,
    },
    providers: { googleAds: google, metaAds: meta },
    trend: dates.map((date, index) => {
      const g = googleTrend[index] ?? { date, spend: 0, impressions: 0, clicks: 0, conversions: 0, conversionValue: 0, reach: 0, linkClicks: 0 };
      const m = metaTrend[index] ?? { date, spend: 0, impressions: 0, clicks: 0, conversions: 0, conversionValue: 0, reach: 0, linkClicks: 0 };
      return {
        date,
        spend: g.spend + m.spend,
        impressions: g.impressions + m.impressions,
        clicks: g.clicks + m.clicks,
        conversions: g.conversions + m.conversions,
        conversionValue: g.conversionValue + m.conversionValue,
        reach: m.reach,
        linkClicks: m.linkClicks,
      };
    }),
    campaigns,
    reportingNote:
      "DEMO MODE: all metrics, campaigns, search terms and breakdowns on this page are fictional sample data for UI preview only. They are not fetched from or sent to Google Ads or Meta Ads.",
  };
}

/* -------------------------------------------------------------------------- */
/* Formatters                                                                 */
/* -------------------------------------------------------------------------- */

function compactNumber(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value || 0);
}

function numberText(value: number, digits = 0): string {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: digits,
  }).format(value || 0);
}

function currencyNumber(value: number, currency: string | null): string {
  if (!currency) return numberText(value, 2);
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(value || 0);
  } catch {
    return `${currency} ${numberText(value, 2)}`;
  }
}

function dateLabel(value: string, withYear = false): string {
  const date = new Date(`${value}T00:00:00`);
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

function providerName(provider: ProviderKey): string {
  return provider === "googleAds" ? "Google Ads" : "Meta Ads";
}

function humanStatus(raw: string | null): "enabled" | "paused" | "draft" | "unknown" {
  if (!raw) return "unknown";
  const value = raw.toUpperCase();
  if (value === "ENABLED" || value === "ACTIVE") return "enabled";
  if (value === "PAUSED") return "paused";
  if (value === "DRAFT") return "draft";
  return "unknown";
}

/* -------------------------------------------------------------------------- */
/* Small primitives                                                           */
/* -------------------------------------------------------------------------- */

type PillTone = "success" | "warning" | "danger" | "neutral" | "info";

const PILL_STYLES: Record<PillTone, { bg: string; color: string; dot: string }> = {
  success: { bg: "#ECFDF5", color: "#047857", dot: "#10B981" },
  warning: { bg: "#FFFBEB", color: "#B45309", dot: "#F59E0B" },
  danger: { bg: "#FEF2F2", color: "#B91C1C", dot: "#EF4444" },
  neutral: { bg: "#F1F5F9", color: "#475569", dot: "#94A3B8" },
  info: { bg: "#EEF2FF", color: "#4338CA", dot: "#6366F1" },
};

function StatusPill({ tone, children }: { tone: PillTone; children: ReactNode }) {
  const s = PILL_STYLES[tone];
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.75,
        px: 1,
        py: 0.25,
        borderRadius: 999,
        bgcolor: s.bg,
        color: s.color,
        fontSize: 11,
        fontWeight: 700,
        lineHeight: 1.5,
        whiteSpace: "nowrap",
      }}
    >
      <Box
        component="span"
        sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: s.dot }}
      />
      {children}
    </Box>
  );
}

function statusTone(status: string | null): { tone: PillTone; label: string } {
  const h = humanStatus(status);
  if (h === "enabled") return { tone: "success", label: "Active" };
  if (h === "paused") return { tone: "warning", label: "Paused" };
  if (h === "draft") return { tone: "neutral", label: "Draft" };
  return { tone: "neutral", label: status ?? "—" };
}

function ProviderBadge({ provider }: { provider: ProviderKey }) {
  const isGoogle = provider === "googleAds";
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.75,
        px: 0.75,
        py: 0.25,
        borderRadius: 1,
        fontSize: 10,
        fontWeight: 700,
        bgcolor: isGoogle ? "#EFF6FF" : "#EEF2FF",
        color: isGoogle ? "#1D4ED8" : "#4338CA",
      }}
    >
      <Box
        component="span"
        sx={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          bgcolor: isGoogle ? "#3B82F6" : "#6366F1",
        }}
      />
      {providerName(provider)}
    </Box>
  );
}

function ProviderStatusPill({
  status,
  demoMode,
}: {
  status: ProviderStatus;
  demoMode?: boolean;
}) {
  if (demoMode) {
    return <StatusPill tone="warning">Demo account</StatusPill>;
  }
  const map: Record<ProviderStatus, { tone: PillTone; label: string }> = {
    connected: { tone: "success", label: "Connected" },
    not_connected: { tone: "neutral", label: "Not connected" },
    no_account: { tone: "warning", label: "Select account" },
    error: { tone: "danger", label: "Needs attention" },
  };
  const m = map[status];
  return <StatusPill tone={m.tone}>{m.label}</StatusPill>;
}

/* -------------------------------------------------------------------------- */
/* KPI card                                                                   */
/* -------------------------------------------------------------------------- */

function MetricCard({
  label,
  value,
  helper,
  icon,
  tone,
  loading,
}: {
  label: string;
  value: string;
  helper: string;
  icon: ReactNode;
  tone: { bg: string; color: string };
  loading: boolean;
}) {
  return (
    <Card
      variant="outlined"
      sx={{
        height: "100%",
        borderRadius: 2,
        borderColor: "#E2E8F0",
        transition: "transform .2s, box-shadow .2s, border-color .2s",
        "&:hover": {
          transform: "translateY(-2px)",
          borderColor: "#CBD5E1",
          boxShadow: "0 6px 20px rgba(15,23,42,.06)",
        },
      }}
    >
      <CardContent sx={{ p: 2, "&:last-child": { pb: 2 } }}>
        <Box sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 1 }}>
          <Typography
            sx={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: "text.secondary",
            }}
          >
            {label}
          </Typography>
          <Box
            sx={{
              width: 32,
              height: 32,
              borderRadius: 1.5,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              bgcolor: tone.bg,
              color: tone.color,
              flexShrink: 0,
            }}
          >
            {icon}
          </Box>
        </Box>

        {loading ? (
          <Skeleton variant="text" width={96} height={36} sx={{ mt: 0.5 }} />
        ) : (
          <Typography
            component="p"
            sx={{
              mt: 0.5,
              fontSize: 24,
              fontWeight: 800,
              letterSpacing: "-0.02em",
              color: "text.primary",
              ...TABULAR,
            }}
          >
            {value}
          </Typography>
        )}

        {loading ? (
          <Skeleton variant="text" width={140} height={14} />
        ) : (
          <Typography sx={{ mt: 0.25, fontSize: 11, color: "text.secondary", lineHeight: 1.5 }}>
            {helper}
          </Typography>
        )}
      </CardContent>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* Provider card                                                              */
/* -------------------------------------------------------------------------- */

function ProviderCard({
  provider,
  report,
  demoMode = false,
}: {
  provider: ProviderKey;
  report: ProviderReport;
  demoMode?: boolean;
}) {
  const isGoogle = provider === "googleAds";
  const connected = report.status === "connected";

  return (
    <Card
      variant="outlined"
      sx={{
        height: "100%",
        borderRadius: 2,
        borderColor: "#E2E8F0",
        transition: "transform .2s, box-shadow .2s, border-color .2s",
        "&:hover": {
          transform: "translateY(-2px)",
          borderColor: "#CBD5E1",
          boxShadow: "0 10px 28px rgba(15,23,42,.06)",
        },
      }}
    >
      <CardContent sx={{ p: 2.5, "&:last-child": { pb: 2.5 } }}>
        <Box sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 1.5 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: 1.5,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 13,
                fontWeight: 800,
                flexShrink: 0,
                bgcolor: isGoogle ? "#EFF6FF" : "#EEF2FF",
                color: isGoogle ? "#1D4ED8" : "#4338CA",
              }}
            >
              {isGoogle ? "G" : "M"}
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontSize: 14, fontWeight: 700, color: "text.primary" }}>
                {providerName(provider)}
              </Typography>
              <Typography
                noWrap
                sx={{ fontSize: 12, color: "text.secondary", maxWidth: 220 }}
              >
                {report.account?.name ?? "No advertising account selected"}
              </Typography>
            </Box>
          </Box>
          <ProviderStatusPill status={report.status} demoMode={demoMode} />
        </Box>

        {connected ? (
          <>
            <Divider sx={{ my: 2 }} />
            <Typography
              sx={{
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: "text.secondary",
              }}
            >
              Spend in selected period
            </Typography>
            <Typography
              component="p"
              sx={{ mt: 0.5, fontSize: 24, fontWeight: 800, color: "text.primary", ...TABULAR }}
            >
              {currencyNumber(report.metrics.spend, report.account?.currency ?? null)}
            </Typography>

            <Box
              sx={{
                mt: 2,
                display: "grid",
                gridTemplateColumns: { xs: "repeat(2, 1fr)", sm: "repeat(4, 1fr)" },
                gap: 1.5,
              }}
            >
              {(
                [
                  ["Impressions", compactNumber(report.metrics.impressions)],
                  ["Clicks", compactNumber(report.metrics.clicks)],
                  ["Conversions", numberText(report.metrics.conversions, 1)],
                  ["CTR", `${numberText(report.metrics.ctr, 2)}%`],
                ] as const
              ).map(([l, v]) => (
                <Box key={l}>
                  <Typography
                    sx={{
                      fontSize: 10,
                      fontWeight: 700,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      color: "text.secondary",
                    }}
                  >
                    {l}
                  </Typography>
                  <Typography
                    sx={{ mt: 0.25, fontSize: 13, fontWeight: 700, color: "text.primary", ...TABULAR }}
                  >
                    {v}
                  </Typography>
                </Box>
              ))}
            </Box>

            <Box sx={{ mt: 2, display: "flex", flexWrap: "wrap", gap: 2, fontSize: 12, color: "text.secondary" }}>
              <span>
                CPC{" "}
                <Box component="b" sx={{ color: "text.primary", ...TABULAR }}>
                  {currencyNumber(report.metrics.cpc, report.account?.currency ?? null)}
                </Box>
              </span>
              <span>
                CPA{" "}
                <Box component="b" sx={{ color: "text.primary", ...TABULAR }}>
                  {currencyNumber(report.metrics.cpa, report.account?.currency ?? null)}
                </Box>
              </span>
              <span>
                ROAS{" "}
                <Box component="b" sx={{ color: "text.primary", ...TABULAR }}>
                  {numberText(report.metrics.roas, 2)}×
                </Box>
              </span>
              {report.metrics.reach > 0 && (
                <span>
                  Reach{" "}
                  <Box component="b" sx={{ color: "text.primary", ...TABULAR }}>
                    {compactNumber(report.metrics.reach)}
                  </Box>
                </span>
              )}
            </Box>

            {report.partial && (
              <Alert
                severity="warning"
                variant="outlined"
                icon={<WarningAmberRoundedIcon fontSize="small" />}
                sx={{ mt: 2, py: 0.25, fontSize: 12, borderRadius: 1.5 }}
              >
                Some detailed reports were unavailable or reached their page limit.
              </Alert>
            )}
          </>
        ) : (
          <Box
            sx={{
              mt: 2,
              p: 1.5,
              borderRadius: 1.5,
              bgcolor: "#F8FAFC",
              border: "1px solid #E2E8F0",
            }}
          >
            <Typography sx={{ fontSize: 12, color: "text.secondary", lineHeight: 1.6 }}>
              {report.error ??
                (report.status === "no_account"
                  ? "Your platform is connected. Select an advertising account to load its performance."
                  : report.status === "error"
                    ? "The provider could not return reporting data."
                    : "Connect this platform to include its performance in your overview.")}
            </Typography>
            <Button
              component={Link}
              href="/dashboard/provider"
              size="small"
              endIcon={<ArrowOutwardRoundedIcon sx={{ fontSize: 13 }} />}
              sx={{
                mt: 1,
                px: 0,
                textTransform: "none",
                fontWeight: 700,
                color: "#4F46E5",
                "&:hover": { bgcolor: "transparent", color: "#4338CA" },
              }}
            >
              Manage account connection
            </Button>
          </Box>
        )}
      </CardContent>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* Line chart                                                                 */
/* -------------------------------------------------------------------------- */

interface ChartSeries {
  name: string;
  color: string;
  values: number[];
}

function LineChart({
  title,
  description,
  dates,
  series,
  valueFormatter,
  gradient = false,
  chartKey,
}: {
  title: string;
  description: string;
  dates: string[];
  series: ChartSeries[];
  valueFormatter: (value: number) => string;
  gradient?: boolean;
  chartKey: string;
}) {
  const width = 680;
  const height = 220;
  const left = 58;
  const right = 16;
  const top = 18;
  const bottom = 32;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;

  const hasData = dates.length > 0 && series.some((item) => item.values.some((v) => v > 0));

  if (!hasData) {
    return (
      <Card variant="outlined" sx={{ borderRadius: 2, borderColor: "#E2E8F0", height: "100%" }}>
        <CardContent sx={{ p: 2.5 }}>
          <Typography sx={{ fontSize: 14, fontWeight: 700, color: "text.primary" }}>
            {title}
          </Typography>
          <Typography sx={{ mt: 0.5, fontSize: 12, color: "text.secondary" }}>
            {description}
          </Typography>
          <Box
            sx={{
              mt: 2,
              height: 176,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 1.5,
              bgcolor: "#F8FAFC",
              color: "text.secondary",
              fontSize: 12,
            }}
          >
            No trend data available.
          </Box>
        </CardContent>
      </Card>
    );
  }

  const allValues = series.flatMap((item) => item.values).filter(Number.isFinite);
  const maximum = Math.max(1, ...allValues);

  const pointsFor = (values: number[]) =>
    values.map((value, index) => {
      const x =
        left + (dates.length <= 1 ? plotWidth / 2 : (index / (dates.length - 1)) * plotWidth);
      const y = top + plotHeight - (Math.max(0, value) / maximum) * plotHeight;
      return { x, y, value };
    });

  const gradientId = `grad-${chartKey}`;

  return (
    <Card
      variant="outlined"
      sx={{
        borderRadius: 2,
        borderColor: "#E2E8F0",
        height: "100%",
        transition: "box-shadow .2s",
        "&:hover": { boxShadow: "0 6px 20px rgba(15,23,42,.05)" },
      }}
    >
      <CardContent sx={{ p: 2.5, "&:last-child": { pb: 2.5 } }}>
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: 1.5 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontSize: 14, fontWeight: 700, color: "text.primary" }}>
              {title}
            </Typography>
            <Typography sx={{ mt: 0.5, fontSize: 12, color: "text.secondary" }}>
              {description}
            </Typography>
          </Box>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5 }}>
            {series.map((item) => (
              <Box
                key={item.name}
                component="span"
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 0.75,
                  fontSize: 11,
                  fontWeight: 500,
                  color: "text.secondary",
                }}
              >
                <Box
                  component="span"
                  sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: item.color }}
                />
                {item.name}
              </Box>
            ))}
          </Box>
        </Box>

        <Box sx={{ mt: 2, overflowX: "auto", animation: "adsyntraFadeIn 0.4s ease-out both" }}>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            style={{ width: "100%", height: "auto", minWidth: 520 }}
            role="img"
            aria-label={title}
          >
            <defs>
              {series.map((item, idx) => (
                <linearGradient key={idx} id={`${gradientId}-${idx}`} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor={item.color} stopOpacity="0.22" />
                  <stop offset="100%" stopColor={item.color} stopOpacity="0" />
                </linearGradient>
              ))}
            </defs>

            {[0, 1, 2, 3].map((tick) => {
              const y = top + (plotHeight / 3) * tick;
              const value = maximum * (1 - tick / 3);
              return (
                <g key={tick}>
                  <line x1={left} x2={width - right} y1={y} y2={y} stroke="#E2E8F0" strokeDasharray="4 5" />
                  <text x={left - 10} y={y + 4} textAnchor="end" fill="#94A3B8" fontSize="10">
                    {valueFormatter(value)}
                  </text>
                </g>
              );
            })}

            {series.map((item, seriesIndex) => {
              const points = pointsFor(item.values);
              const linePath = points
                .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
                .join(" ");
              const areaPath = `${linePath} L ${(points[points.length - 1]?.x ?? left).toFixed(2)} ${(top + plotHeight).toFixed(2)} L ${(points[0]?.x ?? left).toFixed(2)} ${(top + plotHeight).toFixed(2)} Z`;

              return (
                <g key={item.name}>
                  {gradient && (
                    <path
                      d={areaPath}
                      fill={`url(#${gradientId}-${seriesIndex})`}
                      style={{ animation: `adsyntraFadeIn 0.9s ease-out ${0.15 + seriesIndex * 0.08}s both` }}
                    />
                  )}
                  <path
                    d={linePath}
                    fill="none"
                    stroke={item.color}
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    pathLength={1}
                    strokeDasharray={1}
                    strokeDashoffset={1}
                    style={{
                      animation: `adsyntraDrawLine 1.1s cubic-bezier(0.4,0,0.2,1) ${seriesIndex * 0.15}s forwards`,
                    }}
                  />
                  {points.map((point, index) => (
                    <circle
                      key={`${item.name}-${index}`}
                      cx={point.x}
                      cy={point.y}
                      r="3"
                      fill={item.color}
                      stroke="white"
                      strokeWidth="1.5"
                      style={{ animation: `adsyntraFadeIn 0.4s ease-out ${0.6 + index * 0.015}s both` }}
                    >
                      <title>{`${dateLabel(dates[index] ?? "")}: ${item.name} ${valueFormatter(point.value)}`}</title>
                    </circle>
                  ))}
                </g>
              );
            })}

            <text x={left} y={height - 8} fill="#94A3B8" fontSize="10">
              {dateLabel(dates[0] ?? "")}
            </text>
            <text x={width - right} y={height - 8} textAnchor="end" fill="#94A3B8" fontSize="10">
              {dateLabel(dates[dates.length - 1] ?? "")}
            </text>
          </svg>
        </Box>
      </CardContent>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* Comparison card                                                            */
/* -------------------------------------------------------------------------- */

function ComparisonCard({ name, report }: { name: string; report: ProviderReport }) {
  if (report.status !== "connected") return null;
  const current = report.metrics;
  const previous = report.details.previousPeriod;
  const values: Array<[string, number, number]> = [
    ["Spend", current.spend, previous.spend],
    ["Clicks", current.clicks, previous.clicks],
    ["Conversions", current.conversions, previous.conversions],
  ];

  return (
    <Card
      variant="outlined"
      sx={{
        borderRadius: 2,
        borderColor: "#E2E8F0",
        height: "100%",
        transition: "box-shadow .2s",
        "&:hover": { boxShadow: "0 6px 20px rgba(15,23,42,.05)" },
      }}
    >
      <CardContent sx={{ p: 2.5, "&:last-child": { pb: 2.5 } }}>
        <Typography sx={{ fontSize: 14, fontWeight: 700, color: "text.primary" }}>
          {name}
        </Typography>
        <Typography sx={{ mt: 0.25, fontSize: 12, color: "text.secondary" }}>
          Selected period vs. previous equal-length period
        </Typography>

        <Box sx={{ mt: 2, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1.5 }}>
          {values.map(([label, now, before]) => {
            const change = before > 0 ? ((now - before) / Math.abs(before)) * 100 : null;
            const positive = change !== null && change >= 0;
            return (
              <Box key={label}>
                <Typography
                  sx={{
                    fontSize: 10,
                    fontWeight: 700,
                    letterSpacing: "0.06em",
                    textTransform: "uppercase",
                    color: "text.secondary",
                  }}
                >
                  {label}
                </Typography>
                <Typography
                  sx={{ mt: 0.25, fontSize: 14, fontWeight: 700, color: "text.primary", ...TABULAR }}
                >
                  {label === "Spend"
                    ? currencyNumber(now, report.account?.currency ?? null)
                    : numberText(now, 1)}
                </Typography>
                <Box
                  sx={{
                    mt: 0.25,
                    display: "flex",
                    alignItems: "center",
                    gap: 0.5,
                    fontSize: 11,
                    fontWeight: 600,
                    color:
                      change === null
                        ? "text.secondary"
                        : positive
                          ? "#059669"
                          : "#E11D48",
                    ...TABULAR,
                  }}
                >
                  {change !== null &&
                    (positive ? (
                      <TrendingUpRoundedIcon sx={{ fontSize: 13 }} />
                    ) : (
                      <TrendingDownRoundedIcon sx={{ fontSize: 13 }} />
                    ))}
                  {change === null
                    ? "No baseline"
                    : `${positive ? "+" : ""}${numberText(change, 1)}%`}
                </Box>
              </Box>
            );
          })}
        </Box>
      </CardContent>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* Report table (MUI Table with sticky header)                                */
/* -------------------------------------------------------------------------- */

function ReportTable({
  headers,
  rows,
  emptyText,
  maxHeight,
}: {
  headers: string[];
  rows: ReactNode[][];
  emptyText: string;
  maxHeight?: number;
}) {
  return (
    <TableContainer
      sx={{
        maxHeight,
        overflowX: "auto",
        animation: "adsyntraFadeIn 0.35s ease-out both",
      }}
    >
      <Table stickyHeader size="small" sx={{ minWidth: 600 }}>
        <TableHead>
          <TableRow>
            {headers.map((header) => (
              <TableCell
                key={header}
                sx={{
                  bgcolor: "#FFFFFF",
                  color: "#64748B",
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  py: 1.25,
                  px: 2,
                  borderBottom: "1px solid #E2E8F0",
                  whiteSpace: "nowrap",
                }}
              >
                {header}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length > 0 ? (
            rows.map((row, index) => (
              <TableRow
                key={index}
                hover
                sx={{
                  transition: "background-color .15s",
                  "&:hover": { backgroundColor: "#F8FAFC" },
                }}
              >
                {row.map((cell, cellIndex) => (
                  <TableCell
                    key={cellIndex}
                    sx={{
                      px: 2,
                      py: 1.25,
                      fontSize: 13,
                      color: "#475569",
                      borderBottom: "1px solid #F1F5F9",
                    }}
                  >
                    {cell}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell
                colSpan={headers.length}
                align="center"
                sx={{ py: 4, fontSize: 12, color: "text.secondary" }}
              >
                {emptyText}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

function ReportCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <Card
      variant="outlined"
      sx={{ borderRadius: 2, borderColor: "#E2E8F0", overflow: "hidden" }}
    >
      <Box sx={{ px: 2.5, py: 1.75, borderBottom: "1px solid #E2E8F0" }}>
        <Typography sx={{ fontSize: 14, fontWeight: 700, color: "text.primary" }}>
          {title}
        </Typography>
        <Typography sx={{ mt: 0.25, fontSize: 12, color: "text.secondary" }}>
          {subtitle}
        </Typography>
      </Box>
      {children}
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* Action types bar list                                                      */
/* -------------------------------------------------------------------------- */

function ActionTypesList({ rows }: { rows: ActionTypeRow[] }) {
  if (!rows.length) {
    return (
      <Box sx={{ px: 2.5, py: 4, textAlign: "center", fontSize: 12, color: "text.secondary" }}>
        No action type data available.
      </Box>
    );
  }
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Box sx={{ p: 2.5, display: "flex", flexDirection: "column", gap: 1.5 }}>
      {rows.map((row, index) => (
        <Box key={row.actionType}>
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 0.5 }}>
            <Typography sx={{ fontSize: 12, fontWeight: 600, color: "text.primary", textTransform: "capitalize" }}>
              {row.actionType.replace(/_/g, " ")}
            </Typography>
            <Typography sx={{ fontSize: 12, color: "text.secondary", ...TABULAR }}>
              {numberText(row.value)}
            </Typography>
          </Box>
          <Box
            sx={{
              height: 6,
              width: "100%",
              borderRadius: 999,
              bgcolor: "#F1F5F9",
              overflow: "hidden",
            }}
          >
            <Box
              sx={{
                height: "100%",
                width: `${(row.value / max) * 100}%`,
                bgcolor: "#4F46E5",
                borderRadius: 999,
                transformOrigin: "left",
                animation: `adsyntraBarGrow 0.7s cubic-bezier(0.16, 1, 0.3, 1) ${index * 60}ms both`,
              }}
            />
          </Box>
        </Box>
      ))}
    </Box>
  );
}

/* -------------------------------------------------------------------------- */
/* Main page                                                                  */
/* -------------------------------------------------------------------------- */

export default function DashboardPage() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [range, setRange] = useState<RangeOption>("30d");
  const [liveOverview, setLiveOverview] = useState<OverviewResponse | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const loadOverview = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      const result = (await authenticatedApiRequest(
        `/api/overview?range=${range}`,
        token,
      )) as OverviewResponse;
      if (!result?.success) throw new Error("The dashboard overview could not be loaded.");
      setLiveOverview(result);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load dashboard overview.",
      );
    } finally {
      setLoading(false);
    }
  }, [getToken, isLoaded, isSignedIn, range]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, refreshKey]);

  const overview = useMemo(
    () => (demoMode ? makeDemoOverview(range) : liveOverview),
    [demoMode, range, liveOverview],
  );

  const google = overview?.providers.googleAds ?? EMPTY_PROVIDER;
  const meta = overview?.providers.metaAds ?? EMPTY_PROVIDER;

  const spendValue = useMemo(() => {
    if (!overview || overview.summary.reportingAccounts === 0) return "—";
    const s = overview.summary;
    if (s.spend !== null && s.currency) return currencyNumber(s.spend, s.currency);
    if (s.hasMultipleCurrencies) return "Multiple currencies";
    if (s.hasUnknownCurrencySpend) return "Currency unavailable";
    return currencyNumber(s.spend ?? 0, s.currency);
  }, [overview]);

  const spendHelper = useMemo(() => {
    if (!overview) return "Combined provider reporting";
    if (overview.summary.spendByCurrency.length > 1) {
      return overview.summary.spendByCurrency
        .map((item) => `${item.currency} ${compactNumber(item.amount)}`)
        .join(" · ");
    }
    if (overview.summary.spendByCurrency.length === 1) {
      return `${overview.summary.spendByCurrency[0]?.currency} reporting currency`;
    }
    if (overview.summary.hasUnknownCurrencySpend) return "Account currency is unavailable";
    return "No spend reported in this period";
  }, [overview]);

  const trendDates = useMemo(() => {
    const set = new Set([...google.trend, ...meta.trend].map((p) => p.date));
    return [...set].sort();
  }, [google.trend, meta.trend]);

  const trendSeries = useMemo(() => {
    const mapSeries = (report: ProviderReport, key: keyof TrendPoint) => {
      const map = new Map(report.trend.map((point) => [point.date, Number(point[key]) || 0]));
      return trendDates.map((date) => map.get(date) ?? 0);
    };
    return {
      googleImpressions: mapSeries(google, "impressions"),
      metaImpressions: mapSeries(meta, "impressions"),
      googleClicks: mapSeries(google, "clicks"),
      metaClicks: mapSeries(meta, "clicks"),
      googleConversions: mapSeries(google, "conversions"),
      metaConversions: mapSeries(meta, "conversions"),
      googleSpend: mapSeries(google, "spend"),
      metaSpend: mapSeries(meta, "spend"),
    };
  }, [google, meta, trendDates]);

  if (!isLoaded) {
    return (
      <>
        <GlobalStyles styles={GLOBAL_ANIMATIONS} />
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            minHeight: 256,
            gap: 1.5,
            fontSize: 14,
            color: "text.secondary",
          }}
        >
          <Box
            sx={{
              width: 22,
              height: 22,
              borderRadius: "50%",
              border: "2px solid #E2E8F0",
              borderTopColor: "#4F46E5",
              animation: "adsyntraSpin 0.8s linear infinite",
            }}
          />
          Loading your workspace…
        </Box>
      </>
    );
  }

  if (!isSignedIn) {
    return (
      <>
        <GlobalStyles styles={GLOBAL_ANIMATIONS} />
        <Card variant="outlined" sx={{ borderRadius: 2, borderColor: "#E2E8F0" }}>
          <CardContent>
            <Typography sx={{ fontSize: 14, color: "text.secondary" }}>
              Sign in to view your AdSyntra workspace overview.
            </Typography>
          </CardContent>
        </Card>
      </>
    );
  }

  const isConnected = (report: ProviderReport) => report.status === "connected";
  const connectedProviderCount = Number(isConnected(google)) + Number(isConnected(meta));
  const topCampaignRows = overview?.campaigns ?? [];

  return (
    <>
      <GlobalStyles styles={GLOBAL_ANIMATIONS} />
      <Box sx={{ mx: "auto", maxWidth: 1440, display: "flex", flexDirection: "column", gap: 3, pb: 5 }}>
        {/* ── Header ─────────────────────────────────────── */}
        <Box
          sx={{
            ...reveal(0),
            display: "flex",
            flexDirection: { xs: "column", lg: "row" },
            alignItems: { lg: "flex-end" },
            justifyContent: "space-between",
            gap: 2,
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography
              component="h1"
              sx={{
                fontSize: { xs: 20, sm: 24 },
                fontWeight: 700,
                letterSpacing: "-0.02em",
                color: "text.primary",
              }}
            >
              Overview
            </Typography>
            <Typography sx={{ mt: 0.5, maxWidth: 560, fontSize: 14, color: "text.secondary", lineHeight: 1.6 }}>
              One clear view of your Google Ads and Meta Ads performance. Track spend,
              spot trends and understand what is driving results.
            </Typography>
            <Box sx={{ mt: 1.5, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
              <StatusPill
                tone={
                  demoMode ? "warning" : connectedProviderCount > 0 ? "success" : "neutral"
                }
              >
                {demoMode
                  ? "Sample data preview"
                  : loading
                    ? "Updating reports"
                    : `${connectedProviderCount}/2 platforms connected`}
              </StatusPill>
              {overview?.dateRange && (
                <Box
                  component="span"
                  sx={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 0.75,
                    px: 1,
                    py: 0.25,
                    borderRadius: 999,
                    border: "1px solid #E2E8F0",
                    bgcolor: "#FFFFFF",
                    fontSize: 11,
                    fontWeight: 500,
                    color: "text.secondary",
                  }}
                >
                  {dateLabel(overview.dateRange.since, true)} –{" "}
                  {dateLabel(overview.dateRange.until, true)}
                </Box>
              )}
            </Box>
          </Box>

          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={range}
              onChange={(_e, value: RangeOption | null) => {
                if (value) setRange(value);
              }}
              aria-label="Reporting date range"
              sx={{
                bgcolor: "#F1F5F9",
                borderRadius: 1.5,
                p: 0.25,
                "& .MuiToggleButton-root": {
                  px: 1.5,
                  py: 0.5,
                  fontSize: 12,
                  fontWeight: 600,
                  textTransform: "none",
                  border: 0,
                  borderRadius: 1,
                  color: "#64748B",
                  transition: "all .2s",
                  "&:hover": { color: "#0F172A" },
                  "&.Mui-selected": {
                    bgcolor: "#FFFFFF",
                    color: "#0F172A",
                    boxShadow: "0 1px 2px rgba(15,23,42,.08)",
                    "&:hover": { bgcolor: "#FFFFFF" },
                  },
                },
              }}
            >
              {RANGE_OPTIONS.map((option) => (
                <ToggleButton key={option.value} value={option.value}>
                  {option.label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>

            <Button
              type="button"
              onClick={() => setDemoMode((v) => !v)}
              variant="outlined"
              size="small"
              startIcon={<AutoAwesomeRoundedIcon sx={{ fontSize: 15 }} />}
              sx={{
                textTransform: "none",
                fontWeight: 600,
                fontSize: 12,
                borderRadius: 1.5,
                py: 0.75,
                px: 1.5,
                borderColor: demoMode ? "#FCD34D" : "#E2E8F0",
                color: demoMode ? "#B45309" : "#334155",
                bgcolor: demoMode ? "#FFFBEB" : "#FFFFFF",
                transition: "all .2s",
                "&:hover": {
                  borderColor: demoMode ? "#F59E0B" : "#CBD5E1",
                  bgcolor: demoMode ? "#FEF3C7" : "#F8FAFC",
                },
              }}
            >
              {demoMode ? "Exit demo" : "Demo preview"}
            </Button>

            <Button
              type="button"
              onClick={() => setRefreshKey((v) => v + 1)}
              disabled={loading}
              variant="contained"
              disableElevation
              size="small"
              startIcon={
                <RefreshRoundedIcon
                  sx={{
                    fontSize: 15,
                    animation: loading ? "adsyntraSpin 1s linear infinite" : "none",
                  }}
                />
              }
              sx={{
                textTransform: "none",
                fontWeight: 600,
                fontSize: 12,
                borderRadius: 1.5,
                py: 0.75,
                px: 1.5,
                bgcolor: "#4F46E5",
                boxShadow: "0 1px 2px rgba(15,23,42,.08)",
                "&:hover": {
                  bgcolor: "#4338CA",
                  boxShadow: "0 2px 8px rgba(79,70,229,.25)",
                },
                "&.Mui-disabled": { bgcolor: "#A5B4FC", color: "#FFFFFF" },
              }}
            >
              {loading ? "Refreshing" : "Refresh"}
            </Button>
          </Box>
        </Box>

        {/* ── Alerts ─────────────────────────────────────── */}
        {demoMode && (
          <Alert
            severity="warning"
            sx={{ ...reveal(0), borderRadius: 2, alignItems: "center" }}
            action={
              <Button
                color="inherit"
                size="small"
                onClick={() => setDemoMode(false)}
                sx={{
                  textTransform: "none",
                  fontWeight: 700,
                  fontSize: 12,
                  whiteSpace: "nowrap",
                }}
              >
                Return to live data
              </Button>
            }
          >
            <AlertTitle sx={{ fontSize: 13, fontWeight: 700, mb: 0.25 }}>
              Demo mode · Sample reporting data
            </AlertTitle>
            <Typography sx={{ fontSize: 12, lineHeight: 1.6 }}>
              These fictional figures are for previewing the dashboard only. They
              are not live account results and will not be sent to either
              advertising platform.
            </Typography>
          </Alert>
        )}

        {error && !demoMode && (
          <Alert
            severity="error"
            icon={<ErrorOutlineRoundedIcon fontSize="small" />}
            sx={{ ...reveal(0), borderRadius: 2, alignItems: "center" }}
            action={
              <Button
                color="inherit"
                size="small"
                onClick={() => setRefreshKey((v) => v + 1)}
                sx={{ textTransform: "none", fontWeight: 700, fontSize: 12, whiteSpace: "nowrap" }}
              >
                Try again
              </Button>
            }
          >
            <Typography sx={{ fontSize: 12, lineHeight: 1.6 }}>{error}</Typography>
          </Alert>
        )}

        {/* ── KPI strip ──────────────────────────────────── */}
        <Box
          component="section"
          aria-label="Key metrics"
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "repeat(2, 1fr)",
              md: "repeat(3, 1fr)",
              xl: "repeat(5, 1fr)",
            },
            gap: 1.5,
          }}
        >
          {[
            {
              label: "Total Spend",
              value: spendValue,
              helper: spendHelper,
              icon: <Box component="span" sx={{ fontSize: 16, fontWeight: 800 }}>¤</Box>,
              tone: { bg: "#EFF6FF", color: "#1D4ED8" },
            },
            {
              label: "Impressions",
              value: overview ? compactNumber(overview.summary.impressions) : "—",
              helper: "Across connected ad accounts",
              icon: <Box component="span" sx={{ fontSize: 16, fontWeight: 800 }}>◉</Box>,
              tone: { bg: "#F5F3FF", color: "#6D28D9" },
            },
            {
              label: "Clicks",
              value: overview ? compactNumber(overview.summary.clicks) : "—",
              helper: "All reported ad clicks",
              icon: <Box component="span" sx={{ fontSize: 16, fontWeight: 800 }}>↗</Box>,
              tone: { bg: "#ECFEFF", color: "#0E7490" },
            },
            {
              label: "Conversions",
              value: overview ? numberText(overview.summary.conversions, 1) : "—",
              helper: "Platform-reported conversion actions",
              icon: <Box component="span" sx={{ fontSize: 16, fontWeight: 800 }}>✓</Box>,
              tone: { bg: "#ECFDF5", color: "#047857" },
            },
            {
              label: "Overall CTR",
              value: overview ? `${numberText(overview.summary.ctr, 2)}%` : "—",
              helper: "Clicks divided by impressions",
              icon: <Box component="span" sx={{ fontSize: 16, fontWeight: 800 }}>%</Box>,
              tone: { bg: "#FFFBEB", color: "#B45309" },
            },
          ].map((kpi, index) => (
            <Box key={kpi.label} sx={reveal(60 + index * 60)}>
              <MetricCard
                label={kpi.label}
                value={kpi.value}
                helper={kpi.helper}
                icon={kpi.icon}
                tone={kpi.tone}
                loading={loading && !overview}
              />
            </Box>
          ))}
        </Box>

        {/* ── Provider cards ─────────────────────────────── */}
        <Box component="section" sx={reveal(180)}>
          <Box
            sx={{
              mb: 2,
              display: "flex",
              flexWrap: "wrap",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 1.5,
            }}
          >
            <Box>
              <Typography sx={{ fontSize: 16, fontWeight: 700, color: "text.primary" }}>
                Advertising platforms
              </Typography>
              <Typography sx={{ mt: 0.25, fontSize: 14, color: "text.secondary" }}>
                Connection status, reporting currency and performance by account.
              </Typography>
            </Box>
            <Button
              component={Link}
              href="/dashboard/provider"
              size="small"
              endIcon={<ArrowOutwardRoundedIcon sx={{ fontSize: 13 }} />}
              sx={{
                textTransform: "none",
                fontWeight: 600,
                fontSize: 12,
                color: "#4F46E5",
                "&:hover": { bgcolor: "transparent", color: "#4338CA" },
              }}
            >
              Manage accounts
            </Button>
          </Box>
          <Box
            sx={{
              display: "grid",
              gap: 2,
              gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" },
            }}
          >
            <ProviderCard provider="googleAds" report={google} demoMode={demoMode} />
            <ProviderCard provider="metaAds" report={meta} demoMode={demoMode} />
          </Box>
        </Box>

        {/* ── Charts ─────────────────────────────────────── */}
        <Box component="section" sx={reveal(240)}>
          <Box sx={{ mb: 2 }}>
            <Typography sx={{ fontSize: 16, fontWeight: 700, color: "text.primary" }}>
              Performance charts
            </Typography>
            <Typography sx={{ mt: 0.25, fontSize: 14, color: "text.secondary" }}>
              Daily reporting trends from each selected advertising account.
            </Typography>
          </Box>
          <Box
            sx={{
              display: "grid",
              gap: 2,
              gridTemplateColumns: { xs: "1fr", xl: "1fr 1fr" },
            }}
          >
            <LineChart
              chartKey={`imp-${range}-${trendDates.length}`}
              title="Impressions by day"
              description="Google and Meta impressions use the same count unit."
              dates={trendDates}
              series={[
                { name: "Google Ads", color: "#2563EB", values: trendSeries.googleImpressions },
                { name: "Meta Ads", color: "#7C3AED", values: trendSeries.metaImpressions },
              ]}
              valueFormatter={compactNumber}
            />
            <LineChart
              chartKey={`clk-${range}-${trendDates.length}`}
              title="Clicks by day"
              description="Daily clicks reported by each platform."
              dates={trendDates}
              series={[
                { name: "Google Ads", color: "#0891B2", values: trendSeries.googleClicks },
                { name: "Meta Ads", color: "#C026D3", values: trendSeries.metaClicks },
              ]}
              valueFormatter={compactNumber}
            />
            <LineChart
              chartKey={`gspend-${range}`}
              title="Google Ads spend trend"
              description={`Daily spend · ${google.account?.currency ?? "currency not supplied"}`}
              dates={google.trend.map((p) => p.date)}
              series={[{ name: "Google Ads", color: "#2563EB", values: trendSeries.googleSpend }]}
              valueFormatter={(v) => compactNumber(v)}
              gradient
            />
            <LineChart
              chartKey={`mspend-${range}`}
              title="Meta Ads spend trend"
              description={`Daily spend · ${meta.account?.currency ?? "currency not supplied"}`}
              dates={meta.trend.map((p) => p.date)}
              series={[{ name: "Meta Ads", color: "#7C3AED", values: trendSeries.metaSpend }]}
              valueFormatter={(v) => compactNumber(v)}
              gradient
            />
            <LineChart
              chartKey={`conv-${range}-${trendDates.length}`}
              title="Conversions by day"
              description="Platform-attributed conversions; definitions may differ."
              dates={trendDates}
              series={[
                { name: "Google Ads", color: "#059669", values: trendSeries.googleConversions },
                { name: "Meta Ads", color: "#D97706", values: trendSeries.metaConversions },
              ]}
              valueFormatter={(v) => numberText(v, 1)}
            />
          </Box>
        </Box>

        {/* ── Comparison ─────────────────────────────────── */}
        <Box component="section" sx={reveal(300)}>
          <Box sx={{ mb: 2 }}>
            <Typography sx={{ fontSize: 16, fontWeight: 700, color: "text.primary" }}>
              Period comparison
            </Typography>
            <Typography sx={{ mt: 0.25, fontSize: 14, color: "text.secondary" }}>
              Current period compared with the immediately preceding period of equal length.
            </Typography>
          </Box>
          <Box
            sx={{
              display: "grid",
              gap: 2,
              gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" },
            }}
          >
            <ComparisonCard name="Google Ads" report={google} />
            <ComparisonCard name="Meta Ads" report={meta} />
          </Box>
        </Box>

        {/* ── Top campaigns ──────────────────────────────── */}
        <Box component="section" sx={reveal(360)}>
          <ReportCard
            title="Top campaigns"
            subtitle="Top campaign rows returned by each platform, ranked within that platform's reporting account."
          >
            <ReportTable
              maxHeight={560}
              headers={[
                "Campaign",
                "Platform",
                "Spend",
                "Impressions",
                "Clicks",
                "Conversions",
                "CTR",
                "ROAS",
              ]}
              rows={topCampaignRows.map((campaign) => {
                const { tone } = statusTone(campaign.status);
                const dotColor =
                  tone === "success" ? "#10B981" : tone === "warning" ? "#F59E0B" : "#94A3B8";
                return [
                  <Box key="name" sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
                    <Box
                      component="span"
                      sx={{
                        width: 6,
                        height: 6,
                        borderRadius: "50%",
                        bgcolor: dotColor,
                        flexShrink: 0,
                      }}
                    />
                    <Box
                      component="span"
                      sx={{
                        display: "block",
                        maxWidth: 220,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        fontWeight: 600,
                        color: "text.primary",
                      }}
                    >
                      {campaign.name}
                    </Box>
                  </Box>,
                  <ProviderBadge key="provider" provider={campaign.provider} />,
                  <Box key="spend" component="span" sx={TABULAR}>
                    {currencyNumber(campaign.spend, campaign.currency)}
                  </Box>,
                  <Box key="impr" component="span" sx={TABULAR}>
                    {compactNumber(campaign.impressions)}
                  </Box>,
                  <Box key="clicks" component="span" sx={TABULAR}>
                    {compactNumber(campaign.clicks)}
                  </Box>,
                  <Box key="conv" component="span" sx={TABULAR}>
                    {numberText(campaign.conversions, 1)}
                  </Box>,
                  <Box key="ctr" component="span" sx={TABULAR}>
                    {numberText(campaign.ctr, 2)}%
                  </Box>,
                  <Box
                    key="roas"
                    component="span"
                    sx={{ ...TABULAR, fontWeight: 600, color: "text.primary" }}
                  >
                    {numberText(campaign.roas, 2)}×
                  </Box>,
                ];
              })}
              emptyText={
                loading ? "Loading campaign performance…" : "No campaign activity in this period."
              }
            />
          </ReportCard>
        </Box>

        {/* ── Google Ads reports ─────────────────────────── */}
        {isConnected(google) && (
          <Box component="section" sx={{ ...reveal(420), display: "flex", flexDirection: "column", gap: 2 }}>
            <Box>
              <Typography sx={{ fontSize: 16, fontWeight: 700, color: "text.primary" }}>
                Google Ads reports
              </Typography>
              <Typography sx={{ mt: 0.25, fontSize: 14, color: "text.secondary" }}>
                Search query performance, conversion tracking and ad-group performance.
              </Typography>
            </Box>

            <Box
              sx={{
                display: "grid",
                gap: 2,
                gridTemplateColumns: { xs: "1fr", xl: "1fr 1fr" },
              }}
            >
              <ReportCard
                title="Top search terms"
                subtitle="Queries triggering your Search ads, ranked by spend."
              >
                <ReportTable
                  headers={["Search term", "Campaign", "Impressions", "Clicks", "Spend", "Conversions", "CTR"]}
                  rows={google.details.searchTerms.map((row) => [
                    <Box
                      key="term"
                      component="span"
                      sx={{
                        display: "block",
                        maxWidth: 200,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        fontWeight: 600,
                        color: "text.primary",
                      }}
                    >
                      {row.term}
                    </Box>,
                    <Box
                      key="camp"
                      component="span"
                      sx={{
                        display: "block",
                        maxWidth: 180,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        fontSize: 12,
                        color: "text.secondary",
                      }}
                    >
                      {row.campaignName}
                    </Box>,
                    <Box key="impr" component="span" sx={TABULAR}>{compactNumber(row.impressions)}</Box>,
                    <Box key="clicks" component="span" sx={TABULAR}>{compactNumber(row.clicks)}</Box>,
                    <Box key="spend" component="span" sx={TABULAR}>{currencyNumber(row.spend, google.account?.currency ?? null)}</Box>,
                    <Box key="conv" component="span" sx={TABULAR}>{numberText(row.conversions, 1)}</Box>,
                    <Box key="ctr" component="span" sx={TABULAR}>{numberText(row.ctr, 2)}%</Box>,
                  ])}
                  emptyText="No search terms returned in this period."
                />
              </ReportCard>

              <ReportCard
                title="Recommended negatives"
                subtitle="Search terms with spend and no conversions — candidates to exclude."
              >
                <ReportTable
                  headers={["Search term", "Campaign", "Impressions", "Clicks", "Spend", "CTR"]}
                  rows={google.details.negativeCandidates.map((row) => [
                    <Box
                      key="term"
                      component="span"
                      sx={{
                        display: "block",
                        maxWidth: 200,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        fontWeight: 600,
                        color: "text.primary",
                      }}
                    >
                      {row.term}
                    </Box>,
                    <Box
                      key="camp"
                      component="span"
                      sx={{
                        display: "block",
                        maxWidth: 180,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        fontSize: 12,
                        color: "text.secondary",
                      }}
                    >
                      {row.campaignName}
                    </Box>,
                    <Box key="impr" component="span" sx={TABULAR}>{compactNumber(row.impressions)}</Box>,
                    <Box key="clicks" component="span" sx={TABULAR}>{compactNumber(row.clicks)}</Box>,
                    <Box key="spend" component="span" sx={TABULAR}>{currencyNumber(row.spend, google.account?.currency ?? null)}</Box>,
                    <Box key="ctr" component="span" sx={TABULAR}>{numberText(row.ctr, 2)}%</Box>,
                  ])}
                  emptyText="No negative candidates detected."
                />
              </ReportCard>

              <ReportCard
                title="Conversion actions"
                subtitle="How each tracked action performed across the Google Ads account."
              >
                <ReportTable
                  headers={["Action", "Category", "Conversions", "Value", "Cost / conv.", "ROAS"]}
                  rows={google.details.conversionActions.map((row) => [
                    <Box key="name" component="span" sx={{ fontWeight: 600, color: "text.primary" }}>
                      {row.name}
                    </Box>,
                    <Box key="cat" component="span" sx={{ fontSize: 12, color: "text.secondary" }}>
                      {row.category}
                    </Box>,
                    <Box key="conv" component="span" sx={TABULAR}>{numberText(row.conversions, 1)}</Box>,
                    <Box key="val" component="span" sx={TABULAR}>{currencyNumber(row.conversionValue, google.account?.currency ?? null)}</Box>,
                    <Box key="cpa" component="span" sx={TABULAR}>
                      {row.costPerConversion === null
                        ? "—"
                        : currencyNumber(row.costPerConversion, google.account?.currency ?? null)}
                    </Box>,
                    <Box key="roas" component="span" sx={TABULAR}>
                      {row.roas === null ? "—" : `${numberText(row.roas, 2)}×`}
                    </Box>,
                  ])}
                  emptyText="No conversion actions returned."
                />
              </ReportCard>

              <ReportCard
                title="Ad groups"
                subtitle="Performance by ad group within your active campaigns."
              >
                <ReportTable
                  headers={["Ad group", "Campaign", "Status", "Spend", "Clicks", "Conversions", "CTR"]}
                  rows={google.details.adGroups.map((row) => {
                    const { tone, label } = statusTone(row.status);
                    return [
                      <Box key="name" component="span" sx={{ fontWeight: 600, color: "text.primary" }}>
                        {row.name}
                      </Box>,
                      <Box
                        key="camp"
                        component="span"
                        sx={{
                          display: "block",
                          maxWidth: 180,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          fontSize: 12,
                          color: "text.secondary",
                        }}
                      >
                        {row.campaignName}
                      </Box>,
                      <StatusPill key="status" tone={tone}>{label}</StatusPill>,
                      <Box key="spend" component="span" sx={TABULAR}>{currencyNumber(row.spend, row.currency)}</Box>,
                      <Box key="clicks" component="span" sx={TABULAR}>{compactNumber(row.clicks)}</Box>,
                      <Box key="conv" component="span" sx={TABULAR}>{numberText(row.conversions, 1)}</Box>,
                      <Box key="ctr" component="span" sx={TABULAR}>{numberText(row.ctr, 2)}%</Box>,
                    ];
                  })}
                  emptyText="No ad groups returned."
                />
              </ReportCard>
            </Box>
          </Box>
        )}

        {/* ── Meta Ads reports ───────────────────────────── */}
        {isConnected(meta) && (
          <Box component="section" sx={{ ...reveal(480), display: "flex", flexDirection: "column", gap: 2 }}>
            <Box>
              <Typography sx={{ fontSize: 16, fontWeight: 700, color: "text.primary" }}>
                Meta Ads reports
              </Typography>
              <Typography sx={{ mt: 0.25, fontSize: 14, color: "text.secondary" }}>
                Ad sets, ads and breakdowns by action type, demographics, placement and country.
              </Typography>
            </Box>

            <Box
              sx={{
                display: "grid",
                gap: 2,
                gridTemplateColumns: { xs: "1fr", xl: "1fr 1fr" },
              }}
            >
              <ReportCard title="Ad sets" subtitle="Delivery and performance grouped by ad set.">
                <ReportTable
                  headers={["Ad set", "Status", "Spend", "Impressions", "Clicks", "Conversions", "CTR", "ROAS"]}
                  rows={meta.details.adSets.map((row) => {
                    const { tone, label } = statusTone(row.status);
                    return [
                      <Box
                        key="name"
                        component="span"
                        sx={{
                          display: "block",
                          maxWidth: 200,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          fontWeight: 600,
                          color: "text.primary",
                        }}
                      >
                        {row.name}
                      </Box>,
                      <StatusPill key="status" tone={tone}>{label}</StatusPill>,
                      <Box key="spend" component="span" sx={TABULAR}>{currencyNumber(row.spend, row.currency)}</Box>,
                      <Box key="impr" component="span" sx={TABULAR}>{compactNumber(row.impressions)}</Box>,
                      <Box key="clicks" component="span" sx={TABULAR}>{compactNumber(row.clicks)}</Box>,
                      <Box key="conv" component="span" sx={TABULAR}>{numberText(row.conversions, 1)}</Box>,
                      <Box key="ctr" component="span" sx={TABULAR}>{numberText(row.ctr, 2)}%</Box>,
                      <Box key="roas" component="span" sx={{ ...TABULAR, fontWeight: 600, color: "text.primary" }}>
                        {numberText(row.roas, 2)}×
                      </Box>,
                    ];
                  })}
                  emptyText="No ad sets returned."
                />
              </ReportCard>

              <ReportCard title="Ads" subtitle="Creative-level performance across active ad sets.">
                <ReportTable
                  headers={["Ad", "Status", "Spend", "Impressions", "Clicks", "Conversions", "CTR", "ROAS"]}
                  rows={meta.details.ads.map((row) => {
                    const { tone, label } = statusTone(row.status);
                    return [
                      <Box
                        key="name"
                        component="span"
                        sx={{
                          display: "block",
                          maxWidth: 200,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          fontWeight: 600,
                          color: "text.primary",
                        }}
                      >
                        {row.name}
                      </Box>,
                      <StatusPill key="status" tone={tone}>{label}</StatusPill>,
                      <Box key="spend" component="span" sx={TABULAR}>{currencyNumber(row.spend, row.currency)}</Box>,
                      <Box key="impr" component="span" sx={TABULAR}>{compactNumber(row.impressions)}</Box>,
                      <Box key="clicks" component="span" sx={TABULAR}>{compactNumber(row.clicks)}</Box>,
                      <Box key="conv" component="span" sx={TABULAR}>{numberText(row.conversions, 1)}</Box>,
                      <Box key="ctr" component="span" sx={TABULAR}>{numberText(row.ctr, 2)}%</Box>,
                      <Box key="roas" component="span" sx={{ ...TABULAR, fontWeight: 600, color: "text.primary" }}>
                        {numberText(row.roas, 2)}×
                      </Box>,
                    ];
                  })}
                  emptyText="No ads returned."
                />
              </ReportCard>

              <ReportCard title="Action types" subtitle="Reported actions across the Meta Ad account.">
                <ActionTypesList rows={meta.details.actionTypes} />
              </ReportCard>

              <ReportCard title="Demographics" subtitle="Age and gender breakdown by spend and conversion.">
                <ReportTable
                  headers={["Segment", "Spend", "Impressions", "Reach", "Clicks", "Conversions", "CTR"]}
                  rows={meta.details.demographics.map((row) => [
                    <Box key="label" component="span" sx={{ fontWeight: 600, color: "text.primary" }}>
                      {row.label}
                    </Box>,
                    <Box key="spend" component="span" sx={TABULAR}>{currencyNumber(row.spend, meta.account?.currency ?? null)}</Box>,
                    <Box key="impr" component="span" sx={TABULAR}>{compactNumber(row.impressions)}</Box>,
                    <Box key="reach" component="span" sx={TABULAR}>{compactNumber(row.reach)}</Box>,
                    <Box key="clicks" component="span" sx={TABULAR}>{compactNumber(row.clicks)}</Box>,
                    <Box key="conv" component="span" sx={TABULAR}>{numberText(row.conversions, 1)}</Box>,
                    <Box key="ctr" component="span" sx={TABULAR}>{numberText(row.ctr, 2)}%</Box>,
                  ])}
                  emptyText="No demographic data."
                />
              </ReportCard>

              <ReportCard title="Placements" subtitle="Where your Meta ads were delivered.">
                <ReportTable
                  headers={["Placement", "Spend", "Impressions", "Reach", "Clicks", "Conversions", "CTR"]}
                  rows={meta.details.placements.map((row) => [
                    <Box key="label" component="span" sx={{ fontWeight: 600, color: "text.primary", textTransform: "capitalize" }}>
                      {row.label.replace(/_/g, " ")}
                    </Box>,
                    <Box key="spend" component="span" sx={TABULAR}>{currencyNumber(row.spend, meta.account?.currency ?? null)}</Box>,
                    <Box key="impr" component="span" sx={TABULAR}>{compactNumber(row.impressions)}</Box>,
                    <Box key="reach" component="span" sx={TABULAR}>{compactNumber(row.reach)}</Box>,
                    <Box key="clicks" component="span" sx={TABULAR}>{compactNumber(row.clicks)}</Box>,
                    <Box key="conv" component="span" sx={TABULAR}>{numberText(row.conversions, 1)}</Box>,
                    <Box key="ctr" component="span" sx={TABULAR}>{numberText(row.ctr, 2)}%</Box>,
                  ])}
                  emptyText="No placement data."
                />
              </ReportCard>

              <ReportCard title="Countries" subtitle="Country-level delivery and conversion performance.">
                <ReportTable
                  headers={["Country", "Spend", "Impressions", "Reach", "Clicks", "Conversions", "CTR"]}
                  rows={meta.details.countries.map((row) => [
                    <Box key="label" component="span" sx={{ fontWeight: 600, color: "text.primary" }}>
                      {row.label}
                    </Box>,
                    <Box key="spend" component="span" sx={TABULAR}>{currencyNumber(row.spend, meta.account?.currency ?? null)}</Box>,
                    <Box key="impr" component="span" sx={TABULAR}>{compactNumber(row.impressions)}</Box>,
                    <Box key="reach" component="span" sx={TABULAR}>{compactNumber(row.reach)}</Box>,
                    <Box key="clicks" component="span" sx={TABULAR}>{compactNumber(row.clicks)}</Box>,
                    <Box key="conv" component="span" sx={TABULAR}>{numberText(row.conversions, 1)}</Box>,
                    <Box key="ctr" component="span" sx={TABULAR}>{numberText(row.ctr, 2)}%</Box>,
                  ])}
                  emptyText="No country data."
                />
              </ReportCard>
            </Box>
          </Box>
        )}
        

        {/* ── Footer note ────────────────────────────────── */}
        {overview?.reportingNote && (
          <Typography sx={{ ...reveal(540), fontSize: 11, color: "text.secondary" }}>
            {overview.reportingNote}
          </Typography>
        )}
      </Box>
    </>
  );
}
