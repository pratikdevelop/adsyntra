"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type SyntheticEvent,
} from "react";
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
  Divider,
  GlobalStyles,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";

import MoreVertRoundedIcon from "@mui/icons-material/MoreVertRounded";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";
import PauseCircleOutlineRoundedIcon from "@mui/icons-material/PauseCircleOutlineRounded";
import PlayCircleOutlineRoundedIcon from "@mui/icons-material/PlayCircleOutlineRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import InsightsRoundedIcon from "@mui/icons-material/InsightsRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import PriorityHighRoundedIcon from "@mui/icons-material/PriorityHighRounded";
import LightbulbOutlineRoundedIcon from "@mui/icons-material/LightbulbOutlineRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import ErrorOutlineRoundedIcon from "@mui/icons-material/ErrorOutlineRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import ExpandLessRoundedIcon from "@mui/icons-material/ExpandLessRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import AddRoundedIcon from "@mui/icons-material/AddRounded";

import { getCampaigns } from "@/lib/campaign-api";

/* ========================================================================== */
/*  Types                                                                     */
/* ========================================================================== */

type ProviderKey = "googleAds" | "metaAds";
type JsonRecord = Record<string, unknown>;
type ChildRecord = Record<string, any>;

interface GlobalCampaign {
  id: string;
  provider: ProviderKey | string;
  accountId?: string | null;
  name: string;
  status?: string | null;
  effectiveStatus?: string | null;
  objective?: string | null;
  campaignType?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  source?: JsonRecord | null;
  applicationCampaignId?: string | null;
  providerCreationStatus?: string | null;
  providerLastError?: string | null;
  providerResources?: unknown[];
  providerDeliveryStatus?: string | null;
  savedOnly?: boolean;
  bidStrategy?: string | null;
  biddingSystemStatus?: string | null;
}

interface ProviderPagination {
  hasMore?: boolean;
  nextToken?: string | null;
  totalResults?: number | null;
}

interface ProviderResult {
  success?: boolean;
  connected?: boolean;
  status?: string;
  accountId?: string | null;
  data?: unknown;
  error?: unknown;
  campaigns?: GlobalCampaign[];
  pagination?: ProviderPagination;
  account?: {
    id?: string;
    name?: string;
    currency?: string | null;
    timezone?: string | null;
  } | null;
}

interface GlobalCampaignsApiResponse {
  success: boolean;
  message?: string;
  providers?: Partial<Record<ProviderKey, ProviderResult>>;
  campaigns?: GlobalCampaign[];
  savedCampaigns?: Array<{
    _id?: string;
    id?: string;
    name?: string;
    businessName?: string;
    websiteUrl?: string | null;
    description?: string | null;
    objective?: string;
    createdAt?: string;
    updatedAt?: string;
    providers?: Partial<Record<ProviderKey, {
      accountId?: string;
      providerCampaignId?: string | null;
      creationStatus?: string;
      deliveryStatus?: string;
      providerObjective?: string;
      providerCampaignType?: string;
      lastError?: string | null;
      resources?: unknown[];
      configuration?: JsonRecord;
    }>>;
  }>;
  stats?: {
    total?: number;
    providersSucceeded?: number;
    providersFailed?: number;
  };
}

interface CampaignsPageProps {
  pageTitle?: string;
  pageDescription?: string;
  initialStatusFilter?: string;
}

const DEFAULT_DESCRIPTION =
  "View Google Ads and Meta Ads campaigns together in one table.";

/* ========================================================================== */
/*  Helpers — preserved from original                                         */
/* ========================================================================== */

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === "object"
    ? (value as JsonRecord)
    : null;
}

function extractProviderCampaigns(
  providerResult: ProviderResult | undefined,
): GlobalCampaign[] {
  if (!providerResult) return [];
  const data = providerResult.data;
  if (Array.isArray(data)) return data as GlobalCampaign[];
  const dataRecord = asRecord(data);
  if (Array.isArray(dataRecord?.campaigns)) {
    return dataRecord.campaigns as GlobalCampaign[];
  }
  if (Array.isArray(providerResult.campaigns)) {
    return providerResult.campaigns;
  }
  return [];
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function normalizeProviderCampaign(
  value: GlobalCampaign,
  provider: ProviderKey,
  fallbackAccountId?: string | null,
): GlobalCampaign {
  const raw = asRecord(value) ?? {};
  const rawSource = asRecord(raw.source);
  const source = rawSource ?? raw;
  const nestedRaw = asRecord(raw.raw);
  const nestedCampaign = asRecord(raw.campaign) ?? asRecord(nestedRaw?.campaign);
  const rawBidding = asRecord(raw.bidding);

  const idValue = raw.id ?? raw.resourceName ?? raw.resource_name;
  const id = typeof idValue === "string" ? idValue : String(idValue ?? "");
  const accountIdValue =
    raw.accountId ?? raw.account_id ?? fallbackAccountId ?? null;
  const effectiveStatus =
    raw.effectiveStatus ?? raw.effective_status ?? raw.status ?? null;

  const campaignType = firstString(
    raw.campaignType,
    raw.channelType,
    raw.advertisingChannelType,
    raw.advertising_channel_type,
    nestedCampaign?.advertisingChannelType,
    nestedCampaign?.advertising_channel_type,
    raw.providerCampaignType,
  );

  const bidStrategy = firstString(
    rawBidding?.strategy,
    raw.bid_strategy,
    raw.bidStrategy,
    raw.biddingStrategyType,
    nestedCampaign?.biddingStrategyType,
    nestedCampaign?.bid_strategy,
  );

  const biddingSystemStatus = firstString(
    rawBidding?.systemStatus,
    raw.biddingStrategySystemStatus,
    nestedCampaign?.biddingStrategySystemStatus,
  );

  return {
    ...raw,
    id,
    provider,
    accountId: typeof accountIdValue === "string" ? accountIdValue : null,
    name: typeof raw.name === "string" ? raw.name : "Untitled campaign",
    status: typeof raw.status === "string" ? raw.status : null,
    effectiveStatus:
      typeof effectiveStatus === "string" ? effectiveStatus : null,
    objective: typeof raw.objective === "string" ? raw.objective : null,
    campaignType,
    bidStrategy,
    biddingSystemStatus,
    createdAt:
      typeof (raw.createdAt ?? raw.created_time) === "string"
        ? String(raw.createdAt ?? raw.created_time)
        : null,
    updatedAt:
      typeof (raw.updatedAt ?? raw.updated_time) === "string"
        ? String(raw.updatedAt ?? raw.updated_time)
        : null,
    source,
  };
}

function getProviderPagination(
  providerResult: ProviderResult | undefined,
): ProviderPagination | undefined {
  if (!providerResult) return undefined;
  if (providerResult.pagination) return providerResult.pagination;
  return asRecord(providerResult.data)?.pagination as
    | ProviderPagination
    | undefined;
}

function readNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function getCampaignCurrency(
  campaign: GlobalCampaign,
  providers: Partial<Record<ProviderKey, ProviderResult>>,
): string | null {
  const source = asRecord(campaign.source);
  const customer = asRecord(source?.customer);
  const budget = asRecord(source?.budget);
  const campaignBudget = asRecord(source?.campaignBudget);
  const currency =
    customer?.currencyCode ??
    budget?.currencyCode ??
    campaignBudget?.currencyCode ??
    providers[campaign.provider as ProviderKey]?.account?.currency;
  return typeof currency === "string" && currency.trim()
    ? currency.trim()
    : null;
}

function getCampaignSpend(campaign: GlobalCampaign): number | null {
  const metrics = asRecord(asRecord(campaign.source)?.metrics);
  const spend = readNumber(metrics?.spend);
  if (spend !== null) return spend;
  const costMicros = readNumber(metrics?.costMicros);
  return costMicros !== null ? costMicros / 1_000_000 : null;
}

function getCampaignBudget(campaign: GlobalCampaign): number | null {
  const source = asRecord(campaign.source);
  const normalizedBudget = asRecord(source?.budget);
  const apiBudget = asRecord(source?.campaignBudget);
  const normalizedAmount = readNumber(normalizedBudget?.amount);
  if (normalizedAmount !== null) return normalizedAmount;
  const amountMicros = readNumber(
    normalizedBudget?.amountMicros ?? apiBudget?.amountMicros,
  );
  if (amountMicros !== null) return amountMicros / 1_000_000;
  const metaDailyBudget = readNumber(source?.daily_budget);
  if (metaDailyBudget !== null) return metaDailyBudget / 100;
  const metaLifetimeBudget = readNumber(source?.lifetime_budget);
  if (metaLifetimeBudget !== null) return metaLifetimeBudget / 100;
  return null;
}

function formatCurrency(value: number | null, currency: string | null): string {
  if (value === null) return "—";
  if (!currency) {
    return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(
      value,
    );
  }
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${value.toLocaleString("en-IN")} ${currency}`;
  }
}

function formatMetric(value: unknown): string {
  const parsed = readNumber(value);
  return parsed === null ? "—" : new Intl.NumberFormat("en-IN").format(parsed);
}

function getMetric(campaign: GlobalCampaign, key: string): unknown {
  return asRecord(asRecord(campaign.source)?.metrics)?.[key];
}

function getCampaignType(campaign: GlobalCampaign): string {
  const source = asRecord(campaign.source);
  const nestedRaw = asRecord(source?.raw);
  const rawCampaign =
    asRecord(source?.campaign) ?? asRecord(nestedRaw?.campaign);

  return (
    firstString(
      campaign.campaignType,
      source?.channelType,
      source?.advertisingChannelType,
      source?.advertising_channel_type,
      rawCampaign?.advertisingChannelType,
      rawCampaign?.advertising_channel_type,
    ) ?? (campaign.provider === "metaAds" ? (source?.buying_type as string | null) : null) ?? "—"
  );
}

function getCampaignBidStrategy(campaign: GlobalCampaign): string {
  const source = asRecord(campaign.source);
  const bidding = asRecord(source?.bidding);
  const nestedRaw = asRecord(source?.raw);
  const rawCampaign =
    asRecord(source?.campaign) ?? asRecord(nestedRaw?.campaign);

  return (
    firstString(
      campaign.bidStrategy,
      bidding?.strategy,
      source?.bid_strategy,
      source?.bidStrategy,
      source?.biddingStrategyType,
      rawCampaign?.biddingStrategyType,
      rawCampaign?.bid_strategy,
    ) ?? "—"
  );
}

function getProviderLabel(provider: string): string {
  if (provider === "googleAds") return "Google Ads";
  if (provider === "metaAds") return "Meta Ads";
  return provider;
}

function getProviderColor(
  provider: string,
): "primary" | "secondary" | "default" {
  if (provider === "googleAds") return "primary";
  if (provider === "metaAds") return "secondary";
  return "default";
}

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as
      | { message?: string; error?: string }
      | undefined;
    return (
      data?.message ??
      data?.error ??
      error.message ??
      "Failed to load campaigns."
    );
  }
  return error instanceof Error ? error.message : "Failed to load campaigns.";
}

/* ========================================================================== */
/*  Inline SVG brand icons (preserved from original)                          */
/* ========================================================================== */

const Icon = {
  Search: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  ),
  Plus: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  Refresh: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  ),
  ChevronDown: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="m6 9 6 6 6-6" />
    </svg>
  ),
  ChevronUp: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="m18 15-6-6-6 6" />
    </svg>
  ),
  Layers: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 2 9 5-9 5-9-5 9-5Z" />
      <path d="m3 12 9 5 9-5" />
      <path d="m3 17 9 5 9-5" />
    </svg>
  ),
  Google: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
      <path d="M21.35 11.1H12v2.9h5.35c-.23 1.4-1.65 4.1-5.35 4.1-3.22 0-5.85-2.67-5.85-5.95S8.78 6.2 12 6.2c1.83 0 3.06.78 3.76 1.45l2.57-2.47C16.75 3.66 14.6 2.75 12 2.75 6.9 2.75 2.75 6.9 2.75 12s4.15 9.25 9.25 9.25c5.34 0 8.9-3.75 8.9-9.03 0-.61-.07-1.08-.15-1.12Z" />
    </svg>
  ),
  Meta: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2Zm3.94 12.83c-.65.65-1.42 1.05-2.31 1.18-.13.02-.27.03-.41.03-1.1 0-2.06-.41-2.75-1.21-.72-.85-1.11-1.99-1.11-3.29 0-.55.09-1.09.28-1.55.23-.56.55-1 1.06-1.32.5-.32 1.09-.48 1.73-.48.55 0 1.06.13 1.47.38.41.25.68.6.81.99.11.31.13.63.13.93 0 .24-.01.46-.03.61h-3.55c.06.44.23.79.5 1.04.27.25.63.38 1.06.38.23 0 .45-.05.66-.14.21-.09.36-.22.46-.37l.98.6c-.17.3-.45.56-.82.75-.37.19-.81.29-1.31.29-.55 0-1.05-.13-1.43-.38Z" />
    </svg>
  ),
  Wallet: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
      <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
      <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
    </svg>
  ),
};

/* ========================================================================== */
/*  Creative extraction — preserved from original                             */
/* ========================================================================== */

function findCreativeMediaUrl(value: unknown, depth = 0): string | null {
  if (depth > 7 || value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findCreativeMediaUrl(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  const record = asRecord(value);
  if (!record) return null;
  for (const [key, child] of Object.entries(record)) {
    if (
      typeof child === "string" &&
      /^https?:\/\//i.test(child) &&
      (/(image|thumbnail|picture|preview).*url|url.*(image|thumbnail|picture)/i.test(key) ||
        ["picture", "imageUrl", "thumbnailUrl", "previewImageUrl"].includes(key))
    ) {
      return child;
    }
  }
  for (const child of Object.values(record)) {
    const found = findCreativeMediaUrl(child, depth + 1);
    if (found) return found;
  }
  return null;
}

function getAdCreativeSummary(ad: ChildRecord): {
  headline: string;
  body: string;
  destination: string;
  callToAction: string;
  mediaUrl: string | null;
  assetCount: number;
} {
  const creative = asRecord(ad.creative) ?? asRecord(ad.creativeDetails) ?? {};
  const story = asRecord(creative.object_story_spec) ?? {};
  const linkData = asRecord(story.link_data) ?? {};
  const videoData = asRecord(story.video_data) ?? {};
  const headlines = Array.isArray(ad.headlines) ? ad.headlines : [];
  const descriptions = Array.isArray(ad.descriptions) ? ad.descriptions : [];
  const assetNames = Array.isArray(ad.assetResourceNames)
    ? ad.assetResourceNames
    : [];
  const assetFeed = asRecord(creative.asset_feed_spec) ?? {};
  const feedImages = Array.isArray(assetFeed.images) ? assetFeed.images : [];
  const feedVideos = Array.isArray(assetFeed.videos) ? assetFeed.videos : [];
  const carouselAttachments = Array.isArray(linkData.child_attachments)
    ? linkData.child_attachments
    : [];
  const hasDirectMedia = Boolean(
    creative.image_url ||
      creative.thumbnail_url ||
      creative.video_id ||
      linkData.picture ||
      videoData.image_url,
  );
  const metaMediaCount = [
    feedImages.length,
    feedVideos.length,
    carouselAttachments.length,
  ].reduce((total, count) => total + count, hasDirectMedia ? 1 : 0);

  return {
    headline:
      firstString(
        headlines[0],
        creative.title,
        linkData.name,
        videoData.title,
        ad.name,
      ) ?? "Creative headline not supplied",
    body:
      firstString(
        descriptions[0],
        creative.body,
        linkData.message,
        videoData.message,
      ) ?? "No primary text was returned",
    destination:
      firstString(
        Array.isArray(ad.finalUrls) ? ad.finalUrls[0] : null,
        creative.link_url,
        linkData.link,
        creative.link_destination_display_url,
      ) ?? "No destination URL",
    callToAction:
      firstString(
        Array.isArray(ad.callToActions) ? ad.callToActions[0] : null,
        creative.call_to_action_type,
      ) ?? "Not supplied",
    mediaUrl: findCreativeMediaUrl(creative),
    assetCount: assetNames.length || metaMediaCount,
  };
}

/* ========================================================================== */
/*  Animations                                                                */
/* ========================================================================== */

const GLOBAL_ANIMATIONS = {
  "@keyframes csFadeUp": {
    from: { opacity: 0, transform: "translateY(10px)" },
    to: { opacity: 1, transform: "translateY(0)" },
  },
  "@keyframes csFadeIn": {
    from: { opacity: 0 },
    to: { opacity: 1 },
  },
  "@keyframes csSpin": {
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

const reveal = (delay = 0) => ({
  animation: "csFadeUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) both",
  animationDelay: `${delay}ms`,
});

const TABULAR = { fontVariantNumeric: "tabular-nums" as const };

/* ========================================================================== */
/*  Primitives                                                                */
/* ========================================================================== */

type PillTone = "success" | "warning" | "danger" | "neutral";

const PILL_STYLES: Record<PillTone, { bg: string; color: string; dot: string }> = {
  success: { bg: "#ECFDF5", color: "#047857", dot: "#10B981" },
  warning: { bg: "#FFFBEB", color: "#B45309", dot: "#F59E0B" },
  danger: { bg: "#FEF2F2", color: "#B91C1C", dot: "#EF4444" },
  neutral: { bg: "#F1F5F9", color: "#475569", dot: "#94A3B8" },
};

function humanStatus(
  raw: string | null | undefined,
): "active" | "paused" | "draft" | "removed" | "unknown" {
  const normalized = (raw ?? "").toUpperCase();
  if (["ACTIVE", "ENABLED", "DELIVERING", "ELIGIBLE"].includes(normalized))
    return "active";
  if (["PAUSED", "PENDING", "IN_PROCESS", "LIMITED"].includes(normalized))
    return "paused";
  if (normalized === "DRAFT") return "draft";
  if (["REMOVED", "DELETED", "DISAPPROVED", "FAILED", "ERROR"].includes(normalized))
    return "removed";
  return "unknown";
}

function StatusPill({ status }: { status: string | null | undefined }) {
  const h = humanStatus(status);
  const tone: PillTone =
    h === "active"
      ? "success"
      : h === "paused"
        ? "warning"
        : h === "removed"
          ? "danger"
          : "neutral";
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
      {(status ?? "Unknown").replace(/_/g, " ")}
    </Box>
  );
}

function ProviderBadge({ provider }: { provider: string }) {
  const isGoogle = provider === "googleAds";
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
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
      {isGoogle ? (
        <Box component="span" sx={{ display: "flex", color: "#1D4ED8" }}>
          <Icon.Google />
        </Box>
      ) : (
        <Box component="span" sx={{ display: "flex", color: "#4338CA" }}>
          <Icon.Meta />
        </Box>
      )}
      <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
        {getProviderLabel(provider)}
      </Box>
    </Box>
  );
}

function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

/* ========================================================================== */
/*  Metric card (improved look, same props)                                   */
/* ========================================================================== */

function MetricCard({
  label,
  value,
  detail,
  icon,
  accent,
}: {
  label: string;
  value: string | number;
  detail: string;
  icon: React.ReactNode;
  accent: string;
}) {
  return (
    <Card
      variant="outlined"
      sx={{
        position: "relative",
        height: "100%",
        borderRadius: 2,
        borderColor: "#E2E8F0",
        overflow: "hidden",
        transition: "transform .25s, box-shadow .25s, border-color .25s",
        "&:hover": {
          transform: "translateY(-3px)",
          borderColor: "#CBD5E1",
          boxShadow: "0 12px 28px rgba(15,23,42,.08)",
        },
        "&::before": {
          content: '""',
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: 3,
          bgcolor: accent,
        },
      }}
    >
      <CardContent sx={{ p: 2, pl: 2.25, "&:last-child": { pb: 2 } }}>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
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
              borderRadius: 1.25,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              bgcolor: `${accent}1A`,
              color: accent,
              flexShrink: 0,
              transition: "transform .25s",
              ".MuiCard-root:hover &": { transform: "scale(1.08)" },
            }}
          >
            {icon}
          </Box>
        </Box>
        <Typography
          component="p"
          sx={{
            mt: 1,
            fontSize: 26,
            fontWeight: 800,
            letterSpacing: "-0.025em",
            color: "text.primary",
            ...TABULAR,
            lineHeight: 1.1,
          }}
        >
          {value}
        </Typography>
        <Typography
          sx={{
            mt: 0.5,
            fontSize: 11,
            color: "text.secondary",
            lineHeight: 1.45,
          }}
        >
          {detail}
        </Typography>
      </CardContent>
    </Card>
  );
}

/* ========================================================================== */
/*  Detail item (improved look, same props)                                   */
/* ========================================================================== */

function DetailItem({ label, value }: { label: string; value: unknown }) {
  const display =
    value === null || value === undefined || value === ""
      ? "—"
      : Array.isArray(value)
        ? value.length
          ? value.join(", ")
          : "None"
        : String(value);

  return (
    <Box
      sx={{
        minWidth: 0,
        p: 1.5,
        border: "1px solid #E2E8F0",
        borderRadius: 1.5,
        bgcolor: "#F8FAFC",
        transition: "border-color .15s, background-color .15s",
        "&:hover": { borderColor: "#C7D2FE", bgcolor: "#FFFFFF" },
      }}
    >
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
        sx={{
          mt: 0.5,
          fontSize: 13,
          fontWeight: 600,
          color: "text.primary",
          overflowWrap: "anywhere",
          lineHeight: 1.4,
        }}
      >
        {display}
      </Typography>
    </Box>
  );
}

/* ========================================================================== */
/*  Insight card                                                              */
/* ========================================================================== */

type InsightTone = "good" | "watch" | "opportunity";

const INSIGHT_META: Record<
  InsightTone,
  { bg: string; color: string; border: string; icon: React.ReactNode; label: string }
> = {
  good: {
    bg: "#ECFDF5",
    color: "#047857",
    border: "#A7F3D0",
    icon: <CheckCircleRoundedIcon sx={{ fontSize: 18 }} />,
    label: "Win",
  },
  watch: {
    bg: "#FFFBEB",
    color: "#B45309",
    border: "#FDE68A",
    icon: <PriorityHighRoundedIcon sx={{ fontSize: 18 }} />,
    label: "Watch",
  },
  opportunity: {
    bg: "#EEF2FF",
    color: "#4338CA",
    border: "#C7D2FE",
    icon: <LightbulbOutlineRoundedIcon sx={{ fontSize: 18 }} />,
    label: "Opportunity",
  },
};

function InsightCard({
  tone,
  title,
  text,
}: {
  tone: InsightTone;
  title: string;
  text: string;
}) {
  const meta = INSIGHT_META[tone];
  return (
    <Box
      sx={{
        position: "relative",
        display: "flex",
        gap: 1.5,
        p: 2,
        pl: 2.5,
        borderRadius: 1.75,
        border: `1px solid ${meta.border}`,
        bgcolor: meta.bg,
        transition: "transform .2s, box-shadow .2s",
        "&:hover": {
          transform: "translateY(-2px)",
          boxShadow: "0 8px 20px rgba(15,23,42,.06)",
        },
        "&::before": {
          content: '""',
          position: "absolute",
          left: 0,
          top: 12,
          bottom: 12,
          width: 3,
          bgcolor: meta.color,
          borderRadius: 1,
        },
      }}
    >
      <Box
        sx={{
          flexShrink: 0,
          width: 32,
          height: 32,
          borderRadius: 1.25,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          bgcolor: "rgba(255,255,255,.7)",
          color: meta.color,
        }}
      >
        {meta.icon}
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography
          sx={{
            display: "inline-block",
            fontSize: 9,
            fontWeight: 800,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: meta.color,
            px: 0.75,
            py: 0.25,
            borderRadius: 0.75,
            bgcolor: "rgba(255,255,255,.6)",
            mb: 0.5,
          }}
        >
          {meta.label}
        </Typography>
        <Typography
          sx={{
            fontSize: 13,
            fontWeight: 700,
            color: "#0F172A",
            lineHeight: 1.4,
            overflowWrap: "anywhere",
          }}
        >
          {title}
        </Typography>
        <Typography
          sx={{
            mt: 0.5,
            fontSize: 12,
            color: "#475569",
            lineHeight: 1.55,
            overflowWrap: "anywhere",
          }}
        >
          {text}
        </Typography>
      </Box>
    </Box>
  );
}

/* ========================================================================== */
/*  Main page                                                                 */
/* ========================================================================== */

type ProviderFilter = "all" | ProviderKey;

export default function CampaignsPage({
  pageTitle = "Campaigns",
  pageDescription = DEFAULT_DESCRIPTION,
  initialStatusFilter = "all",
}: CampaignsPageProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [campaigns, setCampaigns] = useState<GlobalCampaign[]>([]);
  const [providers, setProviders] = useState<
    Partial<Record<ProviderKey, ProviderResult>>
  >({});
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter);
  const [providerFilter, setProviderFilter] = useState<ProviderFilter>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [actionMenuAnchor, setActionMenuAnchor] = useState<HTMLElement | null>(null);
  const [actionMenuCampaign, setActionMenuCampaign] = useState<GlobalCampaign | null>(null);
  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: "success" | "error" | "info";
  }>({ open: false, message: "", severity: "success" });

  const notify = (message: string, severity: "success" | "error" | "info" = "success") =>
    setSnackbar({ open: true, message, severity });

  const loadCampaigns = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const response = await getCampaigns();
      if (response instanceof Error) throw response;
      const payload = response?.data as GlobalCampaignsApiResponse | undefined;
      if (!payload?.success) {
        throw new Error(payload?.message ?? "Unable to load campaigns.");
      }
      const providerMap = payload.providers ?? {};
      const googleCamps = extractProviderCampaigns(providerMap.googleAds).map((c) =>
        normalizeProviderCampaign(c, "googleAds", providerMap.googleAds?.accountId),
      );
      const metaCamps = extractProviderCampaigns(providerMap.metaAds).map((c) =>
        normalizeProviderCampaign(c, "metaAds", providerMap.metaAds?.accountId),
      );
      const providerCampaigns = [...googleCamps, ...metaCamps];
      const linkedApplicationBranches = new Set(
        providerCampaigns
          .map((campaign) => campaign.applicationCampaignId
            ? `${campaign.applicationCampaignId}:${campaign.provider}`
            : "")
          .filter(Boolean),
      );
      const savedOnlyCampaigns: GlobalCampaign[] = [];
      for (const saved of payload.savedCampaigns ?? []) {
        const applicationCampaignId = String(saved._id ?? saved.id ?? "").trim();
        if (!applicationCampaignId) continue;
        for (const provider of ["googleAds", "metaAds"] as const) {
          const branch = saved.providers?.[provider];
          if (!branch) continue;
          const branchKey = `${applicationCampaignId}:${provider}`;
          if (linkedApplicationBranches.has(branchKey)) continue;
          const creationStatus = String(branch.creationStatus ?? "unknown");
          const normalizedStatus = creationStatus.toLowerCase();
          if (normalizedStatus === "validated") continue;
          const hasProviderResources = Boolean(
            branch.providerCampaignId
            || (Array.isArray(branch.resources) && branch.resources.length > 0),
          );
          const shouldSurface = hasProviderResources
            || ["created", "failed", "partial", "needs_attention", "pending"].includes(normalizedStatus)
            || normalizedStatus.endsWith("_in_progress");
          if (!shouldSurface) continue;
          savedOnlyCampaigns.push({
            id: `saved:${applicationCampaignId}:${provider}`,
            provider,
            accountId: branch.accountId ?? null,
            name: saved.name?.trim() || saved.businessName?.trim() || "Saved campaign",
            status: branch.providerCampaignId ? (branch.deliveryStatus ?? "PAUSED") : "DRAFT",
            effectiveStatus: branch.providerCampaignId ? (branch.deliveryStatus ?? "PAUSED") : "DRAFT",
            objective: saved.objective ?? branch.providerObjective ?? null,
            campaignType: branch.providerCampaignType ?? null,
            createdAt: saved.createdAt ?? null,
            updatedAt: saved.updatedAt ?? null,
            source: branch.configuration ?? null,
            applicationCampaignId,
            providerCreationStatus: creationStatus,
            providerLastError: branch.lastError ?? null,
            providerResources: Array.isArray(branch.resources) ? branch.resources : [],
            providerDeliveryStatus: branch.deliveryStatus ?? null,
            savedOnly: true,
          });
          linkedApplicationBranches.add(branchKey);
        }
      }
      setCampaigns([...providerCampaigns, ...savedOnlyCampaigns]);
      setProviders(providerMap);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadCampaigns();
  }, [loadCampaigns]);

  useEffect(() => {
    const applySearchQuery = (query: unknown) => {
      if (typeof query !== "string") return;
      setSearch(query.trim().slice(0, 200));
    };

    // The campaigns list is the workspace's searchable campaign index. Read
    // the URL on entry, then also handle searches submitted while this page
    // is already mounted.
    applySearchQuery(new URLSearchParams(window.location.search).get("search"));

    const onGlobalSearch = (event: Event) => {
      const detail = (event as CustomEvent<{ query?: unknown }>).detail;
      applySearchQuery(detail?.query);
    };

    window.addEventListener("adsyntra:global-search", onGlobalSearch);
    return () => window.removeEventListener("adsyntra:global-search", onGlobalSearch);
  }, []);

  /* ── Derived ─────────────────────────────────────── */
  const filtered = useMemo(() => {
    return campaigns.filter((c) => {
      if (providerFilter !== "all" && c.provider !== providerFilter) return false;
      if (statusFilter !== "all") {
        const h = humanStatus(c.effectiveStatus ?? c.status);
        if (h !== statusFilter.toLowerCase()) return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${c.name} ${c.id} ${c.applicationCampaignId ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [campaigns, providerFilter, statusFilter, search]);

  const stats = useMemo(() => {
    const total = campaigns.length;
    const active = campaigns.filter(
      (c) => humanStatus(c.effectiveStatus ?? c.status) === "active",
    ).length;
    const paused = campaigns.filter(
      (c) => humanStatus(c.effectiveStatus ?? c.status) === "paused",
    ).length;
    const totalSpend = campaigns.reduce((sum, c) => sum + (getCampaignSpend(c) ?? 0), 0);
    const totalBudget = campaigns.reduce((sum, c) => sum + (getCampaignBudget(c) ?? 0), 0);
    const totalImpressions = campaigns.reduce(
      (sum, c) => sum + (readNumber(getMetric(c, "impressions")) ?? 0),
      0,
    );
    const totalClicks = campaigns.reduce(
      (sum, c) => sum + (readNumber(getMetric(c, "clicks")) ?? 0),
      0,
    );
    const connectedCount =
      (providers.googleAds?.connected ? 1 : 0) + (providers.metaAds?.connected ? 1 : 0);
    const googleCount = campaigns.filter((c) => c.provider === "googleAds").length;
    const metaCount = campaigns.filter((c) => c.provider === "metaAds").length;
    return {
      total,
      active,
      paused,
      totalSpend,
      totalBudget,
      totalImpressions,
      totalClicks,
      connectedCount,
      googleCount,
      metaCount,
    };
  }, [campaigns, providers]);

  const insights = useMemo<Array<{ tone: InsightTone; title: string; text: string }>>(() => {
    const result: Array<{ tone: InsightTone; title: string; text: string }> = [];
    const sorted = [...campaigns].sort(
      (a, b) => (getCampaignSpend(b) ?? 0) - (getCampaignSpend(a) ?? 0),
    );
    if (sorted[0] && (getCampaignSpend(sorted[0]) ?? 0) > 0) {
      const top = sorted[0];
      result.push({
        tone: "good",
        title: `Top spender: ${top.name}`,
        text: `${formatCurrency(getCampaignSpend(top) ?? 0, getCampaignCurrency(top, providers))} spent in this period.`,
      });
    }
    if (stats.paused > stats.active && stats.total > 0) {
      result.push({
        tone: "watch",
        title: `${stats.paused} of ${stats.total} campaigns are paused`,
        text: "More campaigns are paused than active — reactivate any that should be running.",
      });
    }
    if (
      providers.googleAds?.connected &&
      providers.metaAds?.connected &&
      Math.abs(stats.googleCount - stats.metaCount) > 2
    ) {
      const leader = stats.googleCount > stats.metaCount ? "Google Ads" : "Meta Ads";
      result.push({
        tone: "opportunity",
        title: `Most campaigns are on ${leader}`,
        text: `${Math.max(stats.googleCount, stats.metaCount)} of ${stats.total} campaigns. Consider testing the other channel.`,
      });
    }
    if (result.length === 0 && stats.total > 0) {
      result.push({
        tone: "good",
        title: "All campaigns look healthy",
        text: "No urgent issues detected. Keep monitoring performance.",
      });
    }
    return result;
  }, [campaigns, providers, stats]);

  const pagination = useMemo(
    () => ({
      google: getProviderPagination(providers.googleAds),
      meta: getProviderPagination(providers.metaAds),
    }),
    [providers],
  );

  const hasMoreAnywhere = Boolean(
    pagination.google?.hasMore || pagination.meta?.hasMore,
  );

  /* ── Handlers ────────────────────────────────────── */
  const handleRefresh = () => void loadCampaigns(true);

  const handleRowClick = (campaign: GlobalCampaign) => {
    const creationStatus = String(campaign.providerCreationStatus ?? "").toLowerCase();
    if (
      campaign.applicationCampaignId
      && (campaign.savedOnly || (creationStatus && creationStatus !== "created"))
    ) {
      router.push(`/dashboard/campaigns/recovery?campaignId=${encodeURIComponent(campaign.applicationCampaignId)}`);
      return;
    }
    router.push(
      `/dashboard/campaigns/${campaign.provider}/${encodeURIComponent(campaign.id)}`,
    );
  };

  const toggleExpand = (campaign: GlobalCampaign, event?: SyntheticEvent) => {
    event?.stopPropagation();
    const key = `${campaign.provider}-${campaign.id}`;
    setExpandedId((prev) => (prev === key ? null : key));
  };

  const openActionMenu = (
    event: React.MouseEvent<HTMLElement>,
    campaign: GlobalCampaign,
  ) => {
    event.stopPropagation();
    setActionMenuAnchor(event.currentTarget);
    setActionMenuCampaign(campaign);
  };

  const closeActionMenu = () => {
    setActionMenuAnchor(null);
    setActionMenuCampaign(null);
  };

  const handleCopyId = async (campaign: GlobalCampaign) => {
    try {
      await navigator.clipboard.writeText(campaign.savedOnly && campaign.applicationCampaignId
        ? campaign.applicationCampaignId
        : campaign.id);
      notify("Campaign ID copied to clipboard");
    } catch {
      notify("Could not copy to clipboard", "error");
    }
    closeActionMenu();
  };

  const handleOpenDetails = (campaign: GlobalCampaign) => {
    handleRowClick(campaign);
    closeActionMenu();
  };

const handleToggleStatus = (campaign: GlobalCampaign) => {
  const current = humanStatus(campaign.effectiveStatus ?? campaign.status);
  const isActive = current === "active";
  const newStatus = isActive ? "PAUSED" : "ENABLED";

  // Optimistically update local state so the status pill flips immediately.
  setCampaigns((prev) =>
    prev.map((c) =>
      c.provider === campaign.provider && c.id === campaign.id
        ? {
            ...c,
            status: newStatus,
            effectiveStatus: newStatus,
            updatedAt: new Date().toISOString(),
          }
        : c,
    ),
  );

  notify(
    isActive
      ? `"${campaign.name}" paused`
      : `"${campaign.name}" resumed`,
    "success",
  );

  closeActionMenu();
};

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setProviderFilter("all");
  };

  const hasFilters =
    search.trim().length > 0 || statusFilter !== "all" || providerFilter !== "all";

  /* ── Creative summary for a campaign (first ad if available) ── */
  const getCreativeForCampaign = useCallback(
    (campaign: GlobalCampaign) => {
      const source = asRecord(campaign.source);
      const ads = source?.ads;
      if (Array.isArray(ads) && ads.length > 0) {
        return getAdCreativeSummary(ads[0] as ChildRecord);
      }
      return null;
    },
    [],
  );

  /* ── Loading ─────────────────────────────────────── */
  if (loading) {
    return (
      <>
        <GlobalStyles styles={GLOBAL_ANIMATIONS} />
        <Box
          sx={{
            maxWidth: 1440,
            mx: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 3,
            pb: 5,
          }}
        >
          <Box>
            <Skeleton variant="text" width={160} height={32} />
            <Skeleton variant="text" width={400} height={18} sx={{ mt: 0.5 }} />
          </Box>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "repeat(2, 1fr)",
                md: "repeat(3, 1fr)",
                xl: "repeat(6, 1fr)",
              },
              gap: 1.5,
            }}
          >
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} variant="rounded" height={110} />
            ))}
          </Box>
          <Skeleton variant="rounded" height={56} />
          <Skeleton variant="rounded" height={420} />
        </Box>
      </>
    );
  }

  /* ── Render ──────────────────────────────────────── */
  return (
    <>
      <GlobalStyles styles={GLOBAL_ANIMATIONS} />
      <Box
        sx={{
          mx: "auto",
          maxWidth: 1440,
          display: "flex",
          flexDirection: "column",
          gap: 3,
          pb: 5,
        }}
      >
        {/* Campaign command header */}
        <Box
          component="header"
          sx={{
            ...reveal(0),
            position: "relative",
            isolation: "isolate",
            overflow: "hidden",
            borderRadius: 3,
            px: { xs: 2.25, sm: 3, lg: 3.5 },
            py: { xs: 2.5, sm: 3, lg: 3.5 },
            color: "#FFFFFF",
            background:
              "linear-gradient(118deg, #111827 0%, #25245F 52%, #4338CA 100%)",
            boxShadow: "0 16px 36px rgba(49,46,129,.16)",
            "&::before": {
              content: '""',
              position: "absolute",
              zIndex: -1,
              width: 290,
              height: 290,
              right: { xs: -130, sm: 60 },
              top: -190,
              borderRadius: "50%",
              border: "1px solid rgba(255,255,255,.13)",
              boxShadow:
                "0 0 0 34px rgba(255,255,255,.035), 0 0 0 72px rgba(255,255,255,.025)",
            },
            "&::after": {
              content: '""',
              position: "absolute",
              zIndex: -1,
              width: 190,
              height: 190,
              right: { xs: 20, sm: 250 },
              bottom: -150,
              borderRadius: "50%",
              bgcolor: "rgba(129,140,248,.12)",
              filter: "blur(2px)",
            },
          }}
        >
          <Box
            sx={{
              position: "relative",
              zIndex: 1,
              display: "flex",
              flexDirection: { xs: "column", lg: "row" },
              alignItems: { xs: "stretch", lg: "center" },
              justifyContent: "space-between",
              gap: 2.5,
            }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Box
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 0.75,
                  mb: 1.25,
                  px: 1.1,
                  py: 0.55,
                  border: "1px solid rgba(255,255,255,.2)",
                  borderRadius: 999,
                  bgcolor: "rgba(255,255,255,.09)",
                  color: "#C7D2FE",
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: ".11em",
                  textTransform: "uppercase",
                }}
              >
                <InsightsRoundedIcon sx={{ fontSize: 14 }} />
                Campaign command center
              </Box>
              <Typography
                component="h1"
                sx={{
                  fontSize: { xs: 25, sm: 29, lg: 32 },
                  fontWeight: 800,
                  letterSpacing: "-.035em",
                  lineHeight: 1.12,
                  color: "#FFFFFF",
                }}
              >
                {pageTitle}
              </Typography>
              <Typography
                sx={{
                  mt: 0.9,
                  maxWidth: 590,
                  fontSize: { xs: 12.5, sm: 13.5 },
                  color: "rgba(255,255,255,.74)",
                  lineHeight: 1.65,
                }}
              >
                {pageDescription}
              </Typography>
              <Stack
                direction="row"
                spacing={1}
                useFlexGap
                sx={{ mt: 2, flexWrap: "wrap", alignItems: "center" }}
              >
                <Box
                  component="span"
                  sx={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 0.8,
                    px: 1.15,
                    py: 0.65,
                    borderRadius: 999,
                    border: "1px solid rgba(167,243,208,.22)",
                    bgcolor: "rgba(16,185,129,.13)",
                    color: "#D1FAE5",
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  <Box
                    component="span"
                    sx={{
                      width: 7,
                      height: 7,
                      borderRadius: "50%",
                      bgcolor: stats.connectedCount > 0 ? "#34D399" : "#A1A1AA",
                      boxShadow:
                        stats.connectedCount > 0
                          ? "0 0 0 3px rgba(52,211,153,.14)"
                          : "none",
                    }}
                  />
                  {stats.connectedCount}/2 providers connected
                </Box>
                <Box
                  component="span"
                  sx={{
                    px: 1.15,
                    py: 0.65,
                    borderRadius: 999,
                    border: "1px solid rgba(255,255,255,.16)",
                    bgcolor: "rgba(255,255,255,.08)",
                    color: "rgba(255,255,255,.86)",
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                >
                  {stats.total} campaign{stats.total === 1 ? "" : "s"} in workspace
                </Box>
              </Stack>
            </Box>

            <Stack
              direction={{ xs: "row", sm: "row" }}
              spacing={1}
              useFlexGap
              sx={{ flexWrap: "wrap", flexShrink: 0 }}
            >
              <Tooltip title="Refresh campaigns" arrow>
                <span>
                  <IconButton
                    onClick={handleRefresh}
                    disabled={refreshing}
                    aria-label="Refresh campaigns"
                    sx={{
                      width: 44,
                      height: 44,
                      color: "#FFFFFF",
                      border: "1px solid rgba(255,255,255,.2)",
                      borderRadius: 1.75,
                      bgcolor: "rgba(255,255,255,.09)",
                      "&:hover": {
                        bgcolor: "rgba(255,255,255,.16)",
                        borderColor: "rgba(255,255,255,.34)",
                      },
                      "&.Mui-disabled": { color: "rgba(255,255,255,.45)" },
                    }}
                  >
                    <RefreshRoundedIcon
                      fontSize="small"
                      sx={{
                        animation: refreshing ? "csSpin 1s linear infinite" : "none",
                      }}
                    />
                  </IconButton>
                </span>
              </Tooltip>
              <Button
                component={Link}
                href="/dashboard/campaigns/start"
                variant="contained"
                disableElevation
                startIcon={<AddRoundedIcon sx={{ fontSize: 18 }} />}
                sx={{
                  minHeight: 44,
                  px: 2,
                  textTransform: "none",
                  fontWeight: 750,
                  fontSize: 13,
                  borderRadius: 1.75,
                  color: "#312E81",
                  bgcolor: "#FFFFFF",
                  boxShadow: "0 5px 14px rgba(15,23,42,.16)",
                  whiteSpace: "nowrap",
                  "&:hover": {
                    bgcolor: "#EEF2FF",
                    boxShadow: "0 7px 18px rgba(15,23,42,.2)",
                  },
                }}
              >
                Create campaign
              </Button>
            </Stack>
          </Box>
        </Box>

        {/* KPI strip — 6 cards incl. impressions + clicks */}
        <Box
          component="section"
          aria-label="Key metrics"
          sx={{
            ...reveal(60),
            display: "grid",
            gridTemplateColumns: {
              xs: "repeat(2, 1fr)",
              md: "repeat(3, 1fr)",
              xl: "repeat(6, 1fr)",
            },
            gap: 1.5,
          }}
        >
          <MetricCard
            label="Total"
            value={stats.total}
            detail={`${stats.googleCount} Google · ${stats.metaCount} Meta`}
            icon={<Icon.Layers />}
            accent="#4F46E5"
          />
          <MetricCard
            label="Active"
            value={stats.active}
            detail="Currently delivering"
            icon={<PlayCircleOutlineRoundedIcon sx={{ fontSize: 18 }} />}
            accent="#10B981"
          />
          <MetricCard
            label="Paused"
            value={stats.paused}
            detail="Not currently delivering"
            icon={<PauseCircleOutlineRoundedIcon sx={{ fontSize: 18 }} />}
            accent="#F59E0B"
          />
          <MetricCard
            label="Budget"
            value={formatCurrency(stats.totalBudget, null)}
            detail="Sum of campaign budgets"
            icon={<Icon.Wallet />}
            accent="#6366F1"
          />
          <MetricCard
            label="Spend"
            value={formatCurrency(stats.totalSpend, null)}
            detail="Reported this period"
            icon={<Icon.Wallet />}
            accent="#0891B2"
          />
          <MetricCard
            label="Clicks"
            value={formatMetric(stats.totalClicks)}
            detail={`${formatMetric(stats.totalImpressions)} impressions`}
            icon={<InsightsRoundedIcon sx={{ fontSize: 18 }} />}
            accent="#EC4899"
          />
        </Box>

        {/* Analysis strip (shown only when there are insights) */}
        {insights.length > 0 && (
          <Card
            variant="outlined"
            sx={{ ...reveal(120), borderRadius: 2, borderColor: "#E2E8F0" }}
          >
            <CardContent
              sx={{ p: { xs: 2, md: 2.5 }, "&:last-child": { pb: { xs: 2, md: 2.5 } } }}
            >
              <Box
                sx={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 1.5,
                  mb: 2,
                }}
              >
                <Box
                  sx={{
                    width: 36,
                    height: 36,
                    borderRadius: 1.5,
                    flexShrink: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    bgcolor: "#EEF2FF",
                    color: "#4F46E5",
                  }}
                >
                  <InsightsRoundedIcon fontSize="small" />
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography
                    component="h2"
                    sx={{
                      fontSize: 15,
                      fontWeight: 700,
                      letterSpacing: "-0.01em",
                      color: "text.primary",
                      lineHeight: 1.3,
                    }}
                  >
                    What&apos;s happening
                  </Typography>
                  <Typography
                    sx={{ mt: 0.25, fontSize: 13, color: "text.secondary", lineHeight: 1.5 }}
                  >
                    Quick read of your campaigns
                  </Typography>
                </Box>
              </Box>
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: {
                    xs: "1fr",
                    md: "repeat(2, 1fr)",
                    xl: "repeat(3, 1fr)",
                  },
                  gap: 1.5,
                }}
              >
                {insights.map((insight, i) => (
                  <InsightCard key={i} {...insight} />
                ))}
              </Box>
            </CardContent>
          </Card>
        )}

        {/* Error */}
        {error && (
          <Alert
            severity="error"
            icon={<ErrorOutlineRoundedIcon fontSize="small" />}
            sx={{ ...reveal(180), borderRadius: 2, alignItems: "center" }}
            action={
              <Button
                color="inherit"
                size="small"
                onClick={handleRefresh}
                sx={{
                  textTransform: "none",
                  fontWeight: 700,
                  fontSize: 12,
                  whiteSpace: "nowrap",
                }}
              >
                Try again
              </Button>
            }
          >
            <Typography sx={{ fontSize: 12, lineHeight: 1.6 }}>{error}</Typography>
          </Alert>
        )}

        {/* Toolbar */}
        {!error && (
          <Card
            variant="outlined"
            sx={{ ...reveal(180), borderRadius: 2, borderColor: "#E2E8F0" }}
          >
            <CardContent sx={{ p: 2, "&:last-child": { pb: 2 } }}>
              <Box
                sx={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 1.5,
                }}
              >
                <TextField
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search campaigns or IDs…"
                  size="small"
                  sx={{
                    flex: { xs: "1 1 100%", sm: "1 1 260px" },
                    minWidth: { xs: "100%", sm: 220 },
                    "& .MuiOutlinedInput-root": {
                      borderRadius: 1.5,
                      fontSize: 13,
                      bgcolor: "#F8FAFC",
                      transition: "background-color .15s, border-color .15s",
                      "& fieldset": { borderColor: "#E2E8F0" },
                      "&:hover fieldset": { borderColor: "#CBD5E1" },
                      "&.Mui-focused": { bgcolor: "#FFFFFF" },
                      "&.Mui-focused fieldset": {
                        borderColor: "#4F46E5",
                        borderWidth: 1,
                      },
                    },
                  }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchRoundedIcon sx={{ fontSize: 18, color: "#94A3B8" }} />
                        </InputAdornment>
                      ),
                    },
                  }}
                />

                <Select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  size="small"
                  displayEmpty
                  sx={{
                    minWidth: 140,
                    fontSize: 13,
                    borderRadius: 1.5,
                    bgcolor: "#F8FAFC",
                    "& .MuiOutlinedInput-notchedOutline": { borderColor: "#E2E8F0" },
                    "&:hover .MuiOutlinedInput-notchedOutline": {
                      borderColor: "#CBD5E1",
                    },
                    "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
                      borderColor: "#4F46E5",
                      borderWidth: 1,
                    },
                  }}
                >
                  <MenuItem value="all" sx={{ fontSize: 13 }}>
                    All statuses
                  </MenuItem>
                  <MenuItem value="active" sx={{ fontSize: 13 }}>
                    Active
                  </MenuItem>
                  <MenuItem value="paused" sx={{ fontSize: 13 }}>
                    Paused
                  </MenuItem>
                  <MenuItem value="draft" sx={{ fontSize: 13 }}>
                    Draft
                  </MenuItem>
                </Select>

                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={providerFilter}
                  onChange={(_e, value: ProviderFilter | null) => {
                    if (value) setProviderFilter(value);
                  }}
                  aria-label="Provider filter"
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
                  <ToggleButton value="all">
                    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.65 }}>
                      <Icon.Layers />
                      All
                    </Box>
                  </ToggleButton>
                  <ToggleButton value="googleAds">
                    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.65 }}>
                      <Icon.Google />
                      Google
                    </Box>
                  </ToggleButton>
                  <ToggleButton value="metaAds">
                    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.65 }}>
                      <Icon.Meta />
                      Meta
                    </Box>
                  </ToggleButton>
                </ToggleButtonGroup>

                <Box sx={{ ml: "auto", display: "flex", alignItems: "center", gap: 1.5 }}>
                  <Typography sx={{ fontSize: 12, color: "text.secondary", ...TABULAR }}>
                    {filtered.length} of {campaigns.length} shown
                  </Typography>
                  {hasFilters && (
                    <Button
                      size="small"
                      onClick={clearFilters}
                      sx={{
                        textTransform: "none",
                        fontSize: 12,
                        fontWeight: 600,
                        color: "#4F46E5",
                        minWidth: 0,
                        px: 1,
                        "&:hover": { bgcolor: "#EEF2FF" },
                      }}
                    >
                      Clear filters
                    </Button>
                  )}
                </Box>
              </Box>
            </CardContent>
          </Card>
        )}

        {/* Table */}
        {!error && (
          <Card
            variant="outlined"
            sx={{
              ...reveal(240),
              borderRadius: 2,
              borderColor: "#E2E8F0",
              overflow: "hidden",
            }}
          >
            {filtered.length === 0 && campaigns.length > 0 ? (
              <Box sx={{ px: 4, py: 8, textAlign: "center" }}>
                <Box
                  sx={{
                    mx: "auto",
                    mb: 1.5,
                    width: 44,
                    height: 44,
                    borderRadius: 2,
                    bgcolor: "#F8FAFC",
                    display: "grid",
                    placeItems: "center",
                    color: "text.secondary",
                    border: "1px solid #E2E8F0",
                  }}
                >
                  <SearchRoundedIcon fontSize="small" />
                </Box>
                <Typography
                  sx={{ fontSize: 14, fontWeight: 700, color: "text.primary" }}
                >
                  No campaigns match your filters
                </Typography>
                <Typography
                  sx={{
                    mt: 0.5,
                    fontSize: 12,
                    color: "text.secondary",
                    maxWidth: 380,
                    mx: "auto",
                    lineHeight: 1.6,
                  }}
                >
                  Try adjusting your search or clear the filters.
                </Typography>
                <Button
                  onClick={clearFilters}
                  size="small"
                  variant="outlined"
                  sx={{
                    mt: 2,
                    textTransform: "none",
                    fontWeight: 600,
                    borderRadius: 1.5,
                    borderColor: "#E2E8F0",
                    color: "#334155",
                    "&:hover": { borderColor: "#CBD5E1", bgcolor: "#F8FAFC" },
                  }}
                >
                  Clear filters
                </Button>
              </Box>
            ) : campaigns.length === 0 ? (
              <Box sx={{ px: 4, py: 8, textAlign: "center" }}>
                <Box
                  sx={{
                    mx: "auto",
                    mb: 1.5,
                    width: 48,
                    height: 48,
                    borderRadius: 2,
                    bgcolor: "#EEF2FF",
                    display: "grid",
                    placeItems: "center",
                    color: "#4F46E5",
                  }}
                >
                  <Icon.Layers />
                </Box>
                <Typography
                  sx={{ fontSize: 15, fontWeight: 700, color: "text.primary" }}
                >
                  No campaigns yet
                </Typography>
                <Typography
                  sx={{
                    mt: 0.5,
                    fontSize: 13,
                    color: "text.secondary",
                    maxWidth: 420,
                    mx: "auto",
                    lineHeight: 1.6,
                  }}
                >
                  Create your first campaign on Google Ads or Meta Ads to see it here.
                </Typography>
                <Button
                  component={Link}
                  href="/dashboard/campaigns/start"
                  variant="contained"
                  disableElevation
                  startIcon={<AddRoundedIcon />}
                  sx={{
                    mt: 2.5,
                    textTransform: "none",
                    fontWeight: 600,
                    borderRadius: 1.5,
                    bgcolor: "#4F46E5",
                    "&:hover": { bgcolor: "#4338CA" },
                  }}
                >
                  Create campaign
                </Button>
              </Box>
            ) : (
              <TableContainer>
                <Table stickyHeader size="small" sx={{ minWidth: 900 }}>
                  <TableHead>
                    <TableRow>
                      {[
                        { label: "", width: 44 },
                        { label: "Campaign" },
                        { label: "Status" },
                        { label: "Type" },
                        { label: "Budget", align: "right" as const },
                        { label: "Spend", align: "right" as const },
                        { label: "Impr.", align: "right" as const },
                        { label: "Clicks", align: "right" as const },
                        { label: "", align: "right" as const, width: 56 },
                      ].map((col, i) => (
                        <TableCell
                          key={i}
                          sx={{
                            bgcolor: "#F8FAFC",
                            color: "#64748B",
                            fontSize: 11,
                            fontWeight: 700,
                            letterSpacing: "0.06em",
                            textTransform: "uppercase",
                            py: 1.25,
                            px: 2,
                            borderBottom: "1px solid #E2E8F0",
                            whiteSpace: "nowrap",
                            textAlign: col.align ?? "left",
                            width: col.width,
                          }}
                        >
                          {col.label}
                        </TableCell>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filtered.map((campaign) => {
                      const key = `${campaign.provider}-${campaign.id}`;
                      const expanded = expandedId === key;
                      const currency = getCampaignCurrency(campaign, providers);
                      const budget = getCampaignBudget(campaign);
                      const spend = getCampaignSpend(campaign);
                      const impressions = readNumber(getMetric(campaign, "impressions"));
                      const clicks = readNumber(getMetric(campaign, "clicks"));
                      const creative = getCreativeForCampaign(campaign);
                      const providerKey = campaign.provider as ProviderKey;
                      const h = humanStatus(campaign.effectiveStatus ?? campaign.status);
                      const creationStatus = String(campaign.providerCreationStatus ?? "").toLowerCase();
                      const needsProviderRecovery = Boolean(
                        campaign.applicationCampaignId
                        && (campaign.savedOnly || (creationStatus && creationStatus !== "created")),
                      );

                      return (
                        <Fragment key={key}>
                          <TableRow
                            hover
                            onClick={() => handleRowClick(campaign)}
                            sx={{
                              cursor: "pointer",
                              transition: "background-color .15s",
                              "&:hover": { backgroundColor: "#F8FAFC" },
                              "&:hover .row-action": { opacity: 1 },
                            }}
                          >
                            <TableCell sx={{ px: 1, py: 1.25, width: 44 }}>
                              <IconButton
                                size="small"
                                onClick={(e) => toggleExpand(campaign, e)}
                                aria-label={expanded ? "Collapse details" : "Expand details"}
                                aria-expanded={expanded}
                                sx={{
                                  p: 0.5,
                                  color: "text.secondary",
                                  transition: "background-color .15s, transform .2s",
                                  transform: expanded ? "rotate(180deg)" : "rotate(0deg)",
                                  "&:hover": { bgcolor: "#F1F5F9" },
                                }}
                              >
                                <ExpandMoreRoundedIcon fontSize="small" />
                              </IconButton>
                            </TableCell>

                            <TableCell sx={{ px: 2, py: 1.5 }}>
                              <Box
                                sx={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 1,
                                  minWidth: 0,
                                }}
                              >
                                <ProviderBadge provider={campaign.provider} />
                                <Box sx={{ minWidth: 0, flex: 1 }}>
                                  <Typography
                                    sx={{
                                      fontSize: 13,
                                      fontWeight: 600,
                                      color: "text.primary",
                                      overflow: "hidden",
                                      textOverflow: "ellipsis",
                                      whiteSpace: "nowrap",
                                      maxWidth: 320,
                                    }}
                                  >
                                    {campaign.name}
                                  </Typography>
                                  <Typography
                                    sx={{
                                      fontSize: 11,
                                      color: "text.secondary",
                                      overflow: "hidden",
                                      textOverflow: "ellipsis",
                                      whiteSpace: "nowrap",
                                      maxWidth: 320,
                                      ...TABULAR,
                                    }}
                                  >
                                    {campaign.savedOnly && campaign.applicationCampaignId
                                      ? `AdSyntra campaign · ${campaign.applicationCampaignId}`
                                      : campaign.id}
                                  </Typography>
                                  {campaign.providerCreationStatus && creationStatus !== "created" && (
                                    <Chip
                                      size="small"
                                      color={["failed", "needs_attention", "partial"].includes(creationStatus) ? "warning" : "default"}
                                      label={campaign.providerCreationStatus.replaceAll("_", " ")}
                                      sx={{ mt: 0.5, height: 20, fontSize: 10, fontWeight: 700 }}
                                    />
                                  )}
                                  {campaign.providerLastError && (
                                    <Typography
                                      sx={{ mt: 0.5, fontSize: 10.5, color: "warning.dark", maxWidth: 320 }}
                                      title={campaign.providerLastError}
                                    >
                                      {campaign.providerLastError}
                                    </Typography>
                                  )}
                                </Box>
                              </Box>
                            </TableCell>

                            <TableCell sx={{ px: 2, py: 1.5 }}>
                              <StatusPill
                                status={campaign.effectiveStatus ?? campaign.status}
                              />
                            </TableCell>

                            <TableCell sx={{ px: 2, py: 1.5 }}>
                              <Typography
                                sx={{
                                  fontSize: 12,
                                  color: "text.secondary",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {getCampaignType(campaign)}
                              </Typography>
                            </TableCell>

                            <TableCell sx={{ px: 2, py: 1.5, textAlign: "right" }}>
                              <Typography
                                sx={{
                                  fontSize: 13,
                                  color: "text.primary",
                                  ...TABULAR,
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {formatCurrency(budget, currency)}
                              </Typography>
                            </TableCell>

                            <TableCell sx={{ px: 2, py: 1.5, textAlign: "right" }}>
                              <Typography
                                sx={{
                                  fontSize: 13,
                                  color: "text.primary",
                                  fontWeight: 600,
                                  ...TABULAR,
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {formatCurrency(spend, currency)}
                              </Typography>
                            </TableCell>

                            <TableCell sx={{ px: 2, py: 1.5, textAlign: "right" }}>
                              <Typography
                                sx={{
                                  fontSize: 13,
                                  color: "text.primary",
                                  ...TABULAR,
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {formatMetric(impressions)}
                              </Typography>
                            </TableCell>

                            <TableCell sx={{ px: 2, py: 1.5, textAlign: "right" }}>
                              <Typography
                                sx={{
                                  fontSize: 13,
                                  color: "text.primary",
                                  ...TABULAR,
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {formatMetric(clicks)}
                              </Typography>
                            </TableCell>

                            <TableCell
                              sx={{ px: 1, py: 1.25, textAlign: "right" }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Tooltip title="Actions" arrow>
                                <IconButton
                                  size="small"
                                  className="row-action"
                                  onClick={(e) => openActionMenu(e, campaign)}
                                  aria-label="Campaign actions"
                                  sx={{
                                    p: 0.75,
                                    color: "text.secondary",
                                    opacity: { xs: 1, md: 0.6 },
                                    transition: "background-color .15s, opacity .15s",
                                    "&:hover": { bgcolor: "#F1F5F9", color: "#0F172A" },
                                  }}
                                >
                                  <MoreVertRoundedIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            </TableCell>
                          </TableRow>

                          {/* Expanded content (Collapse for smooth animation) */}
                          <TableRow>
                            <TableCell
                              colSpan={9}
                              sx={{
                                p: 0,
                                borderBottom: expanded ? "1px solid #F1F5F9" : "none",
                              }}
                            >
                              <Collapse in={expanded} timeout={220} unmountOnExit>
                                <Box
                                  sx={{
                                    p: { xs: 2, md: 2.5 },
                                    bgcolor: "#FCFCFD",
                                    animation: "csFadeIn 0.3s ease-out both",
                                  }}
                                >
                                  {/* Creative preview (if available) */}
                                  {creative && (
                                    <Box
                                      sx={{
                                        display: "grid",
                                        gridTemplateColumns: {
                                          xs: "1fr",
                                          md: "minmax(200px, 0.9fr) minmax(0, 1.6fr)",
                                        },
                                        gap: 2,
                                        mb: 2.5,
                                        p: 1.75,
                                        borderRadius: 1.75,
                                        border: "1px solid #E2E8F0",
                                        bgcolor: "#FFFFFF",
                                      }}
                                    >
                                      {creative.mediaUrl && (
                                        <Box
                                          component="img"
                                          src={creative.mediaUrl}
                                          alt={creative.headline}
                                          loading="lazy"
                                          referrerPolicy="no-referrer"
                                          sx={{
                                            width: "100%",
                                            height: 150,
                                            objectFit: "cover",
                                            borderRadius: 1.25,
                                            border: "1px solid #E2E8F0",
                                            bgcolor: "#F8FAFC",
                                          }}
                                        />
                                      )}
                                      <Box sx={{ minWidth: 0 }}>
                                        <Typography
                                          sx={{
                                            fontSize: 10,
                                            fontWeight: 800,
                                            letterSpacing: "0.1em",
                                            textTransform: "uppercase",
                                            color: "#4F46E5",
                                          }}
                                        >
                                          Creative preview
                                        </Typography>
                                        <Typography
                                          sx={{
                                            mt: 0.5,
                                            fontSize: 14,
                                            fontWeight: 700,
                                            color: "text.primary",
                                            overflowWrap: "anywhere",
                                          }}
                                        >
                                          {creative.headline}
                                        </Typography>
                                        <Typography
                                          sx={{
                                            mt: 0.5,
                                            fontSize: 12,
                                            color: "text.secondary",
                                            lineHeight: 1.6,
                                            overflowWrap: "anywhere",
                                          }}
                                        >
                                          {creative.body}
                                        </Typography>
                                        <Stack
                                          direction="row"
                                          spacing={1}
                                          useFlexGap
                                          sx={{ mt: 1.25, flexWrap: "wrap" }}
                                        >
                                          {creative.callToAction !== "Not supplied" && (
                                            <Box
                                              component="span"
                                              sx={{
                                                px: 1,
                                                py: 0.25,
                                                borderRadius: 1,
                                                fontSize: 11,
                                                fontWeight: 700,
                                                bgcolor: "#EEF2FF",
                                                color: "#4338CA",
                                              }}
                                            >
                                              CTA · {creative.callToAction}
                                            </Box>
                                          )}
                                          {creative.assetCount > 0 && (
                                            <Box
                                              component="span"
                                              sx={{
                                                px: 1,
                                                py: 0.25,
                                                borderRadius: 1,
                                                fontSize: 11,
                                                fontWeight: 600,
                                                bgcolor: "#F1F5F9",
                                                color: "#475569",
                                              }}
                                            >
                                              {creative.assetCount} asset
                                              {creative.assetCount === 1 ? "" : "s"}
                                            </Box>
                                          )}
                                        </Stack>
                                        {creative.destination !== "No destination URL" && (
                                          <Box
                                            component="a"
                                            href={creative.destination}
                                            target="_blank"
                                            rel="noreferrer"
                                            onClick={(e: React.MouseEvent) =>
                                              e.stopPropagation()
                                            }
                                            sx={{
                                              display: "inline-flex",
                                              alignItems: "center",
                                              gap: 0.5,
                                              mt: 1.25,
                                              fontSize: 12,
                                              fontWeight: 600,
                                              color: "#4F46E5",
                                              textDecoration: "none",
                                              overflowWrap: "anywhere",
                                              "&:hover": { textDecoration: "underline" },
                                            }}
                                          >
                                            {creative.destination}
                                            <OpenInNewRoundedIcon sx={{ fontSize: 14 }} />
                                          </Box>
                                        )}
                                      </Box>
                                    </Box>
                                  )}

                                  {/* Metadata grid */}
                                  <Box
                                    sx={{
                                      display: "grid",
                                      gridTemplateColumns: {
                                        xs: "1fr 1fr",
                                        md: "repeat(4, 1fr)",
                                      },
                                      gap: 1.5,
                                    }}
                                  >
                                    <DetailItem label="Provider campaign ID" value={campaign.savedOnly ? "Not created / not recorded" : campaign.id} />
                                    {campaign.applicationCampaignId && (
                                      <DetailItem label="AdSyntra campaign ID" value={campaign.applicationCampaignId} />
                                    )}
                                    {campaign.providerCreationStatus && (
                                      <DetailItem label="AdSyntra creation status" value={campaign.providerCreationStatus.replaceAll("_", " ")} />
                                    )}
                                    <DetailItem
                                      label="Provider"
                                      value={getProviderLabel(campaign.provider)}
                                    />
                                    <DetailItem
                                      label="Account ID"
                                      value={
                                        campaign.accountId ??
                                        providers[providerKey]?.accountId ??
                                        providers[providerKey]?.account?.id
                                      }
                                    />
                                    <DetailItem
                                      label="Status"
                                      value={campaign.effectiveStatus ?? campaign.status}
                                    />
                                    <DetailItem
                                      label="Type"
                                      value={getCampaignType(campaign)}
                                    />
                                    <DetailItem
                                      label="Bid strategy"
                                      value={getCampaignBidStrategy(campaign)}
                                    />
                                    <DetailItem
                                      label="Objective"
                                      value={campaign.objective}
                                    />
                                    <DetailItem
                                      label="Created"
                                      value={campaign.createdAt}
                                    />
                                    <DetailItem label="Currency" value={currency} />
                                    <DetailItem
                                      label="Budget"
                                      value={formatCurrency(budget, currency)}
                                    />
                                    <DetailItem
                                      label="Spend"
                                      value={formatCurrency(spend, currency)}
                                    />
                                    <DetailItem
                                      label="Bidding status"
                                      value={campaign.biddingSystemStatus}
                                    />
                                    <DetailItem
                                      label="Impressions"
                                      value={formatMetric(impressions)}
                                    />
                                    <DetailItem
                                      label="Clicks"
                                      value={formatMetric(clicks)}
                                    />
                                    <DetailItem
                                      label="Last updated"
                                      value={campaign.updatedAt}
                                    />
                                    <DetailItem
                                      label="Updated"
                                      value={timeAgo(campaign.updatedAt)}
                                    />
                                  </Box>

                                  {(campaign.providerLastError || (campaign.providerResources?.length ?? 0) > 0) && (
                                    <Alert
                                      severity={["failed", "partial", "needs_attention"].includes(creationStatus) ? "warning" : "info"}
                                      sx={{ mt: 2, borderRadius: 1.5, fontSize: 12 }}
                                    >
                                      {campaign.providerLastError && (
                                        <Typography sx={{ fontSize: 12, lineHeight: 1.6 }}>
                                          {campaign.providerLastError}
                                        </Typography>
                                      )}
                                      {(campaign.providerResources?.length ?? 0) > 0 && (
                                        <Box sx={{ mt: campaign.providerLastError ? 1 : 0 }}>
                                          <Typography sx={{ fontSize: 11, fontWeight: 700, mb: 0.5 }}>
                                            Resources recorded by AdSyntra
                                          </Typography>
                                          {(campaign.providerResources ?? []).map((resource, index) => {
                                            const record = asRecord(resource) ?? {};
                                            const resourceType = firstString(record.resourceType, record.type) ?? "Resource";
                                            const resourceId = firstString(record.resourceId, record.id, record.resourceName) ?? "ID not recorded";
                                            return (
                                              <Typography key={`${resourceType}:${resourceId}:${index}`} sx={{ fontSize: 11, lineHeight: 1.6, overflowWrap: "anywhere" }}>
                                                {resourceType}: {resourceId}
                                              </Typography>
                                            );
                                          })}
                                        </Box>
                                      )}
                                    </Alert>
                                  )}

                                  {/* Quick actions */}
                                  <Stack
                                    direction="row"
                                    spacing={1}
                                    useFlexGap
                                    sx={{ mt: 2, flexWrap: "wrap" }}
                                  >
                                    {needsProviderRecovery && campaign.applicationCampaignId ? (
                                      <Button
                                        component={Link}
                                        href={`/dashboard/campaigns/recovery?campaignId=${encodeURIComponent(campaign.applicationCampaignId)}`}
                                        variant="contained"
                                        disableElevation
                                        size="small"
                                        endIcon={<OpenInNewRoundedIcon sx={{ fontSize: 15 }} />}
                                        onClick={(e) => e.stopPropagation()}
                                        sx={{
                                          textTransform: "none",
                                          fontWeight: 600,
                                          fontSize: 12,
                                          borderRadius: 1.5,
                                          bgcolor: "#B45309",
                                          "&:hover": { bgcolor: "#92400E" },
                                        }}
                                      >
                                        Review provider recovery
                                      </Button>
                                    ) : !campaign.savedOnly ? (
                                      <Button
                                        component={Link}
                                        href={`/dashboard/campaigns/${campaign.provider}/${encodeURIComponent(campaign.id)}`}
                                        variant="contained"
                                        disableElevation
                                        size="small"
                                        endIcon={<OpenInNewRoundedIcon sx={{ fontSize: 15 }} />}
                                        onClick={(e) => e.stopPropagation()}
                                        sx={{
                                          textTransform: "none",
                                          fontWeight: 600,
                                          fontSize: 12,
                                          borderRadius: 1.5,
                                          bgcolor: "#4F46E5",
                                          "&:hover": { bgcolor: "#4338CA" },
                                        }}
                                      >
                                        Open full details
                                      </Button>
                                    ) : null}
                                    {!needsProviderRecovery && !campaign.savedOnly && <Button
                                      variant="outlined"
                                      size="small"
                                      startIcon={
                                        h === "active" ? (
                                          <PauseCircleOutlineRoundedIcon
                                            sx={{ fontSize: 15 }}
                                          />
                                        ) : (
                                          <PlayCircleOutlineRoundedIcon
                                            sx={{ fontSize: 15 }}
                                          />
                                        )
                                      }
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleStatus(campaign);
                                      }}
                                      sx={{
                                        textTransform: "none",
                                        fontWeight: 600,
                                        fontSize: 12,
                                        borderRadius: 1.5,
                                        borderColor: "#E2E8F0",
                                        color: "#334155",
                                        "&:hover": {
                                          borderColor: "#CBD5E1",
                                          bgcolor: "#F8FAFC",
                                        },
                                      }}
                                    >
                                      {h === "active" ? "Pause" : "Resume"}
                                    </Button>}
                                    {!campaign.savedOnly && <Button
                                      variant="outlined"
                                      size="small"
                                      startIcon={<ContentCopyRoundedIcon sx={{ fontSize: 15 }} />}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleCopyId(campaign);
                                      }}
                                      sx={{
                                        textTransform: "none",
                                        fontWeight: 600,
                                        fontSize: 12,
                                        borderRadius: 1.5,
                                        borderColor: "#E2E8F0",
                                        color: "#334155",
                                        "&:hover": {
                                          borderColor: "#CBD5E1",
                                          bgcolor: "#F8FAFC",
                                        },
                                      }}
                                    >
                                      Copy ID
                                    </Button>}
                                  </Stack>
                                </Box>
                              </Collapse>
                            </TableCell>
                          </TableRow>
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            )}

            {/* Pagination — Load more per provider */}
            {hasMoreAnywhere && (
              <Box
                sx={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 1.5,
                  px: 2.5,
                  py: 2,
                  borderTop: "1px solid #F1F5F9",
                  bgcolor: "#FCFCFD",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
                  More campaigns are available from the provider.
                </Typography>
                <Stack direction="row" spacing={1}>
                  {pagination.google?.hasMore && (
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => notify("Load more Google campaigns — request next page", "info")}
                      sx={{
                        textTransform: "none",
                        fontWeight: 600,
                        fontSize: 12,
                        borderRadius: 1.5,
                        borderColor: "#E2E8F0",
                        color: "#334155",
                        "&:hover": { borderColor: "#CBD5E1", bgcolor: "#F8FAFC" },
                      }}
                    >
                      Load more Google
                    </Button>
                  )}
                  {pagination.meta?.hasMore && (
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => notify("Load more Meta campaigns — request next page", "info")}
                      sx={{
                        textTransform: "none",
                        fontWeight: 600,
                        fontSize: 12,
                        borderRadius: 1.5,
                        borderColor: "#E2E8F0",
                        color: "#334155",
                        "&:hover": { borderColor: "#CBD5E1", bgcolor: "#F8FAFC" },
                      }}
                    >
                      Load more Meta
                    </Button>
                  )}
                </Stack>
              </Box>
            )}
          </Card>
        )}

        {/* Footer */}
        {campaigns.length > 0 && (
          <Typography sx={{ ...reveal(300), fontSize: 11, color: "text.secondary" }}>
            Campaign data is read-only on this page. Click a row to open full details, or use the
            chevron to see the creative preview and metadata.
          </Typography>
        )}
      </Box>

      {/* Action menu */}
      <Menu
        anchorEl={actionMenuAnchor}
        open={Boolean(actionMenuAnchor)}
        onClose={closeActionMenu}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{
          paper: {
            elevation: 8,
            sx: {
              mt: 0.5,
              minWidth: 200,
              p: 0.5,
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 2,
              boxShadow: "0 12px 32px rgba(15,23,42,.14)",
            },
          },
        }}
      >
        {actionMenuCampaign?.applicationCampaignId && (
          (() => {
            const status = String(actionMenuCampaign.providerCreationStatus ?? "").toLowerCase();
            const needsRecovery = actionMenuCampaign.savedOnly || (status && status !== "created");
            return needsRecovery ? (
              <MenuItem
                component={Link}
                href={`/dashboard/campaigns/recovery?campaignId=${encodeURIComponent(actionMenuCampaign.applicationCampaignId!)}`}
                onClick={closeActionMenu}
                sx={{ borderRadius: 1.5, py: 0.75, gap: 1 }}
              >
                <WarningAmberRoundedIcon sx={{ fontSize: 16, color: "#B45309" }} />
                <Typography sx={{ fontSize: 13, fontWeight: 600 }}>Review provider recovery</Typography>
              </MenuItem>
            ) : (
              <MenuItem
                onClick={() => handleOpenDetails(actionMenuCampaign)}
                sx={{ borderRadius: 1.5, py: 0.75, gap: 1 }}
              >
                <VisibilityRoundedIcon sx={{ fontSize: 16, color: "#64748B" }} />
                <Typography sx={{ fontSize: 13, fontWeight: 600 }}>View details</Typography>
              </MenuItem>
            );
          })()
        )}
        {(!actionMenuCampaign?.applicationCampaignId || actionMenuCampaign.providerCreationStatus === "created")
          && !actionMenuCampaign?.savedOnly && (
            <>
              {!actionMenuCampaign?.applicationCampaignId && (
                <MenuItem
                  onClick={() => actionMenuCampaign && handleOpenDetails(actionMenuCampaign)}
                  sx={{ borderRadius: 1.5, py: 0.75, gap: 1 }}
                >
                  <VisibilityRoundedIcon sx={{ fontSize: 16, color: "#64748B" }} />
                  <Typography sx={{ fontSize: 13, fontWeight: 600 }}>View details</Typography>
                </MenuItem>
              )}
              <MenuItem
                onClick={() => actionMenuCampaign && handleToggleStatus(actionMenuCampaign)}
                sx={{ borderRadius: 1.5, py: 0.75, gap: 1 }}
              >
                {actionMenuCampaign &&
                humanStatus(actionMenuCampaign.effectiveStatus ?? actionMenuCampaign.status) ===
                  "active" ? (
                  <PauseCircleOutlineRoundedIcon sx={{ fontSize: 16, color: "#64748B" }} />
                ) : (
                  <PlayCircleOutlineRoundedIcon sx={{ fontSize: 16, color: "#64748B" }} />
                )}
                <Typography sx={{ fontSize: 13, fontWeight: 600 }}>
                  {actionMenuCampaign &&
                  humanStatus(actionMenuCampaign.effectiveStatus ?? actionMenuCampaign.status) ===
                    "active"
                    ? "Pause campaign"
                    : "Resume campaign"}
                </Typography>
              </MenuItem>
              <MenuItem
                onClick={() => actionMenuCampaign && void handleCopyId(actionMenuCampaign)}
                sx={{ borderRadius: 1.5, py: 0.75, gap: 1 }}
              >
                <ContentCopyRoundedIcon sx={{ fontSize: 16, color: "#64748B" }} />
                <Typography sx={{ fontSize: 13, fontWeight: 600 }}>Copy campaign ID</Typography>
              </MenuItem>
            </>
          )}
      </Menu>

      {/* Snackbar */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={3000}
        onClose={() => setSnackbar((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert
          severity={snackbar.severity}
          onClose={() => setSnackbar((s) => ({ ...s, open: false }))}
          sx={{ borderRadius: 1.5, fontSize: 12 }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </>
  );
}