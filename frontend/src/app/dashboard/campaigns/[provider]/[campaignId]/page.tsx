"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import AccountTreeRoundedIcon from "@mui/icons-material/AccountTreeRounded";
import PaidRoundedIcon from "@mui/icons-material/PaidRounded";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";
import TouchAppRoundedIcon from "@mui/icons-material/TouchAppRounded";
import TrendingUpRoundedIcon from "@mui/icons-material/TrendingUpRounded";
import ShoppingCartRoundedIcon from "@mui/icons-material/ShoppingCartRounded";
import SavingsRoundedIcon from "@mui/icons-material/SavingsRounded";
import SpeedRoundedIcon from "@mui/icons-material/SpeedRounded";
import CampaignRoundedIcon from "@mui/icons-material/CampaignRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import InsightsRoundedIcon from "@mui/icons-material/InsightsRounded";
import ImageRoundedIcon from "@mui/icons-material/ImageRounded";
import VideocamRoundedIcon from "@mui/icons-material/VideocamRounded";
import TextFieldsRoundedIcon from "@mui/icons-material/TextFieldsRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import InboxRoundedIcon from "@mui/icons-material/InboxRounded";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Divider,
  GlobalStyles,
  IconButton,
  Paper,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";

import { getCampaigns } from "@/lib/campaign-api";
import CampaignInsightsPanel from "@/components/campaign-insights/CampaignInsightsPanel";
import { NativeProviderPreview, ProviderAdPreview } from "@/features/campaign-builder/provider-ad-preview";
import {
  CampaignRecord,
  CampaignApiResponse,
  CreativeMediaItem,
  CreativeVideoItem,
  CreativeAssetItem,
  RecordValue,
  ProviderKey,
  ChildRecord,
} from "@/interfaces/campaign-view.interface";

/* ========================================================================== */
/*  Animations                                                                */
/* ========================================================================== */

const GLOBAL_ANIMATIONS = {
  "@keyframes cdFadeUp": {
    from: { opacity: 0, transform: "translateY(8px)" },
    to: { opacity: 1, transform: "translateY(0)" },
  },
  "@keyframes cdFadeIn": {
    from: { opacity: 0 },
    to: { opacity: 1 },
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
  animation: "cdFadeUp 0.45s cubic-bezier(0.16, 1, 0.3, 1) both",
  animationDelay: `${delay}ms`,
});

/* ========================================================================== */
/*  Helpers                                                                   */
/* ========================================================================== */

function asRecord(value: unknown): RecordValue {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordValue)
    : {};
}

function stringValue(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

function numberValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function formatNumber(value: unknown): string {
  const number = numberValue(value);
  return number === null
    ? "—"
    : new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(number);
}

function formatCurrency(value: unknown, currency: string | null): string {
  const number = numberValue(value);
  if (number === null) return "—";
  if (!currency) return formatNumber(number);
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(number);
  } catch {
    return `${formatNumber(number)} ${currency}`;
  }
}

type PillTone = "success" | "warning" | "danger" | "neutral" | "info";

function statusTone(status: string | null): { tone: PillTone; label: string } {
  const normalized = (status ?? "").toUpperCase();
  if (["ACTIVE", "ENABLED", "DELIVERING", "ELIGIBLE"].includes(normalized))
    return { tone: "success", label: normalized.replace(/_/g, " ") };
  if (["PAUSED", "PENDING", "IN_PROCESS", "LIMITED"].includes(normalized))
    return { tone: "warning", label: normalized.replace(/_/g, " ") };
  if (["REMOVED", "DELETED", "DISAPPROVED", "FAILED"].includes(normalized))
    return { tone: "danger", label: normalized.replace(/_/g, " ") };
  return { tone: "neutral", label: normalized ? normalized.replace(/_/g, " ") : "Unknown" };
}

function normalizeCampaign(
  rawValue: RecordValue,
  provider: ProviderKey,
  fallbackAccountId?: string | null
): CampaignRecord {
  const raw = asRecord(rawValue);
  const source = Object.keys(asRecord(raw.source)).length ? asRecord(raw.source) : raw;
  const nested = asRecord(source.campaign ?? asRecord(source.raw).campaign);
  const id = stringValue(raw.id, raw.resourceName, raw.resource_name) ?? "";
  return {
    ...raw,
    id,
    provider,
    name: stringValue(raw.name) ?? "Untitled campaign",
    accountId: stringValue(raw.accountId, raw.account_id, fallbackAccountId),
    status: stringValue(raw.status),
    effectiveStatus: stringValue(raw.effectiveStatus, raw.effective_status, raw.status),
    objective: stringValue(raw.objective, source.objective, nested.objective),
    campaignType: stringValue(
      raw.campaignType,
      raw.channelType,
      raw.advertisingChannelType,
      source.channelType,
      source.advertising_channel_type,
      nested.advertising_channel_type
    ),
    bidStrategy: stringValue(
      raw.bidStrategy,
      raw.bid_strategy,
      asRecord(source.bidding).strategy,
      nested.biddingStrategyType
    ),
    source,
  };
}

function getCampaignRows(payload: CampaignApiResponse, provider: ProviderKey): RecordValue[] {
  if (Array.isArray(payload.campaigns)) {
    const matching = payload.campaigns.filter((item) => asRecord(item).provider === provider);
    if (matching.length) return matching;
  }
  const result = asRecord(payload.providers?.[provider]);
  if (Array.isArray(result.campaigns)) return result.campaigns;
  const data = asRecord(result.data);
  if (Array.isArray(result.data)) return result.data as RecordValue[];
  if (Array.isArray(data.campaigns)) return data.campaigns;
  return [];
}

function getCurrency(campaign: CampaignRecord): string | null {
  const source = campaign.source;
  const budget = asRecord(source.budget ?? source.campaignBudget);
  const customer = asRecord(source.customer);
  return stringValue(
    customer.currencyCode,
    budget.currencyCode,
    source.currencyCode,
    source.currency,
    campaign.currency
  );
}

function getBudget(campaign: CampaignRecord): { amount: number | null; period: string | null } {
  const source = campaign.source;
  const normalized = asRecord(source.budget);
  const apiBudget = asRecord(source.campaignBudget);
  const googleAmount = numberValue(normalized.amount);
  if (googleAmount !== null)
    return { amount: googleAmount, period: stringValue(normalized.period, normalized.type) };
  const micros = numberValue(normalized.amountMicros ?? apiBudget.amountMicros ?? apiBudget.amount_micros);
  if (micros !== null)
    return { amount: micros / 1_000_000, period: stringValue(normalized.period, normalized.type) };
  const daily = numberValue(source.daily_budget);
  if (daily !== null) return { amount: daily / 100, period: "Daily" };
  const lifetime = numberValue(source.lifetime_budget);
  if (lifetime !== null) return { amount: lifetime / 100, period: "Lifetime" };
  return { amount: null, period: null };
}

function getSpend(campaign: CampaignRecord): number | null {
  const metrics = asRecord(campaign.source.metrics ?? campaign.metrics);
  const spend = numberValue(metrics.spend);
  if (spend !== null) return spend;
  const micros = numberValue(metrics.costMicros ?? metrics.cost_micros);
  return micros === null ? null : micros / 1_000_000;
}

function textValues(value: unknown): string[] {
  if (typeof value === "string" || typeof value === "number") {
    const text = String(value).trim();
    return text ? [text] : [];
  }
  if (Array.isArray(value)) return value.flatMap(textValues);
  const record = asRecord(value);
  for (const key of ["text", "title", "body", "headline", "name", "description", "message"]) {
    const candidate = record[key];
    if (typeof candidate === "string" && candidate.trim()) return [candidate.trim()];
  }
  return [];
}

function collectCreativeUrls(value: unknown): Array<{ url: string; path: string }> {
  const found: Array<{ url: string; path: string }> = [];
  const visited = new Set<object>();
  const isHttpUrl = (candidate: unknown): candidate is string => {
    if (typeof candidate !== "string") return false;
    try {
      const parsed = new URL(candidate);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      return false;
    }
  };
  const visit = (current: unknown, path: string, depth: number): void => {
    if (depth > 12 || current === null || current === undefined) return;
    if (typeof current !== "object") return;
    if (visited.has(current)) return;
    visited.add(current);
    if (Array.isArray(current)) {
      current.forEach((item, index) => visit(item, `${path}[${index}]`, depth + 1));
      return;
    }
    for (const [key, child] of Object.entries(current as RecordValue)) {
      const childPath = path ? `${path}.${key}` : key;
      const normalizedKey = key.toLowerCase().replace(/[_-]/g, "");
      const imageField = ["imageurl", "thumbnailurl", "picture", "previewimageurl", "fullsizeurl"].includes(normalizedKey);
      const urlInImageCollection =
        normalizedKey === "url" && /(^|\.)(images|pictures|photos|thumbnails)(\.|\[)/i.test(path);
      if ((imageField || urlInImageCollection) && isHttpUrl(child)) {
        found.push({ url: child, path: childPath });
      } else {
        visit(child, childPath, depth + 1);
      }
    }
  };
  visit(value, "creative", 0);
  return [...new Map(found.map((item) => [item.url, item])).values()];
}

function collectVideoIds(
  value: unknown
): Array<{ id: string; path: string; title: string | null; thumbnailUrl: string | null }> {
  const found: Array<{ id: string; path: string; title: string | null; thumbnailUrl: string | null }> = [];
  const visited = new Set<object>();
  const visit = (current: unknown, path: string, depth: number): void => {
    if (depth > 12 || current === null || current === undefined || typeof current !== "object") return;
    if (visited.has(current)) return;
    visited.add(current);
    if (Array.isArray(current)) {
      current.forEach((item, index) => visit(item, `${path}[${index}]`, depth + 1));
      return;
    }
    const record = current as RecordValue;
    for (const [key, child] of Object.entries(record)) {
      const nextPath = path ? `${path}.${key}` : key;
      const normalizedKey = key.toLowerCase().replace(/[_-]/g, "");
      if (["videoid", "youtubevideoid"].includes(normalizedKey) && typeof child === "string" && child.trim()) {
        const title = stringValue(record.title, record.name, record.youtubeVideoTitle);
        const thumbnailUrl = stringValue(
          record.thumbnail_url,
          record.thumbnailUrl,
          record.image_url,
          record.imageUrl
        );
        found.push({ id: child.trim(), path: nextPath, title, thumbnailUrl });
      } else {
        visit(child, nextPath, depth + 1);
      }
    }
  };
  visit(value, "creative", 0);
  return [...new Map(found.map((item) => [item.id, item])).values()];
}

function extractCreative(ad: ChildRecord, provider: ProviderKey) {
  const creative = asRecord(ad.creative ?? ad.creativeDetails ?? ad.creative_details ?? ad.adCreative);
  const formatPayload = asRecord(ad.creativeDetails ?? ad.creative_details ?? ad);
  const story = asRecord(creative.object_story_spec ?? creative.objectStorySpec);
  const linkData = asRecord(story.link_data ?? story.linkData);
  const videoData = asRecord(story.video_data ?? story.videoData);
  const feed = asRecord(creative.asset_feed_spec ?? creative.assetFeedSpec);
  const rawLinkedAssets = Array.isArray(ad.linkedAssets)
    ? ad.linkedAssets
    : Array.isArray(ad.resolvedAssets)
      ? ad.resolvedAssets
      : Array.isArray(ad.linked_assets)
        ? ad.linked_assets
        : [];

  const linkedAssets: CreativeAssetItem[] = rawLinkedAssets.map((value, index) => {
    const asset = asRecord(value);
    const type = stringValue(asset.type, asset.assetType, asset.asset_type) ?? "OTHER";
    const resourceName = stringValue(asset.resourceName, asset.resource_name, asset.id) ?? `asset-${index + 1}`;
    const details = asRecord(asset.details ?? asset.raw);
    const sourcePath =
      stringValue(asset.sourcePath, asset.source_path) ??
      (provider === "googleAds"
        ? "ads[].assetResourceNames[] → asset.resource_name"
        : "ads[].creative.asset_feed_spec.images[].hash → adimages");
    return {
      id: resourceName,
      type: type.toUpperCase(),
      name: stringValue(asset.name),
      text: stringValue(
        asset.textContent,
        asset.text_content,
        asset.callToAction,
        asset.call_to_action,
        asset.displayText,
        asset.display_text
      ),
      url: stringValue(asset.mediaUrl, asset.media_url, asset.url, asset.imageUrl, asset.image_url),
      videoId: stringValue(asset.videoId, asset.video_id),
      width: numberValue(asset.width),
      height: numberValue(asset.height),
      thumbnailUrl: stringValue(asset.thumbnailUrl, asset.thumbnail_url),
      mimeType: stringValue(asset.mimeType, asset.mime_type),
      resolutionError: stringValue(asset.resolutionError, asset.resolution_error),
      sourcePath,
      details,
    };
  });

  const directUrls = [...collectCreativeUrls(creative), ...collectCreativeUrls(formatPayload)];
  const images: CreativeMediaItem[] = [
    ...linkedAssets
      .filter((a) => a.type === "IMAGE" && (a.url || a.thumbnailUrl))
      .map((a) => ({
        url: (a.url ?? a.thumbnailUrl) as string,
        label: a.name ?? "Image asset",
        sourcePath: a.sourcePath,
        width: a.width ?? numberValue(asRecord(asRecord(a.details.imageAsset).fullSize).widthPixels),
        height: a.height ?? numberValue(asRecord(asRecord(a.details.imageAsset).fullSize).heightPixels),
        mimeType: a.mimeType ?? stringValue(a.details.mimeType, a.details.mime_type),
      })),
    ...directUrls.map((item) => ({ url: item.url, label: "Creative image", sourcePath: item.path })),
  ];
  const uniqueImages = [...new Map(images.map((item) => [item.url, item])).values()];

  const videoIds = collectVideoIds(creative).concat(collectVideoIds(formatPayload));
  const videos: CreativeVideoItem[] = [
    ...linkedAssets
      .filter((a) => a.type.includes("VIDEO") || a.videoId)
      .map((a) => {
        const id = a.videoId ?? "";
        const youtube = /^[A-Za-z0-9_-]{11}$/.test(id);
        return {
          videoId: id,
          title: a.name ?? "Video asset",
          thumbnailUrl: a.thumbnailUrl ?? stringValue(a.details.thumbnailUrl, a.details.thumbnail_url),
          sourcePath: a.sourcePath,
          embedUrl: youtube ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}` : null,
        };
      }),
    ...videoIds.map((v) => ({
      videoId: v.id,
      title: v.title ?? "Video creative",
      thumbnailUrl: v.thumbnailUrl,
      sourcePath: v.path,
      embedUrl: /^[A-Za-z0-9_-]{11}$/.test(v.id)
        ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.id)}`
        : null,
    })),
  ].filter((item) => item.videoId);
  const uniqueVideos = [...new Map(videos.map((item) => [item.videoId, item])).values()];

  const feedTitles = textValues(feed.titles ?? feed.title);
  const feedBodies = textValues(feed.bodies ?? feed.body);
  const feedDescriptions = textValues(feed.descriptions ?? feed.description);
  const headlines = [
    ...textValues(ad.headlines),
    ...textValues(ad.longHeadlines),
    ...feedTitles,
    ...textValues(creative.title),
    ...textValues(linkData.name),
    ...textValues(videoData.title),
  ];
  const bodies = [
    ...textValues(ad.descriptions),
    ...feedBodies,
    ...textValues(creative.body),
    ...textValues(linkData.message),
    ...textValues(videoData.message),
  ];
  const descriptions = [
    ...feedDescriptions,
    ...textValues(creative.description),
    ...textValues(linkData.description),
  ];
  const ctaObject = asRecord(creative.call_to_action ?? linkData.call_to_action ?? videoData.call_to_action);
  const callToAction = stringValue(
    Array.isArray(ad.callToActions) ? ad.callToActions[0] : null,
    creative.call_to_action_type,
    ctaObject.type,
    ctaObject.value
  );
  const destination = stringValue(
    Array.isArray(ad.finalUrls) ? ad.finalUrls[0] : null,
    creative.link_url,
    linkData.link,
    videoData.link,
    creative.link_destination_display_url,
    feed.link_urls
  );

  const nativeTextAssets = linkedAssets.filter(
    (a) => a.type === "TEXT" || a.type === "CALLOUT" || (a.text && !["IMAGE", "VIDEO"].includes(a.type))
  );
  const textFieldSpecs: Array<[string, unknown, string]> = [
    ["Headline", ad.headlines, "ads[].headlines[]"],
    ["Long headline", ad.longHeadlines, "ads[].longHeadlines[]"],
    ["Description", ad.descriptions, "ads[].descriptions[]"],
    ["Call to action", ad.callToActions, "ads[].callToActions[]"],
    ["Business name", ad.businessNames, "ads[].businessNames[]"],
    ["Dynamic title", feed.titles ?? feed.title, "ad.creative.asset_feed_spec.titles[]"],
    ["Dynamic body", feed.bodies ?? feed.body, "ad.creative.asset_feed_spec.bodies[]"],
    ["Dynamic description", feed.descriptions ?? feed.description, "ad.creative.asset_feed_spec.descriptions[]"],
    ["Dynamic link URL", feed.link_urls ?? feed.linkUrls, "ad.creative.asset_feed_spec.link_urls[]"],
  ];
  const expandedTextAssets = textFieldSpecs.flatMap(([label, value, sourcePath]) =>
    textValues(value).map((text, index) => ({
      id: `copy-${label.toLowerCase().replace(/\s+/g, "-")}-${index}`,
      type: label.toUpperCase().replace(/\s+/g, "_"),
      name: label,
      text,
      url: /^https?:\/\//i.test(text) ? text : null,
      videoId: null as string | null,
      sourcePath,
      details: {} as RecordValue,
    }))
  );
  const textAssets = [...nativeTextAssets, ...expandedTextAssets].filter(
    (asset, index, all) =>
      all.findIndex((i) => i.type === asset.type && (i.text ?? i.url) === (asset.text ?? asset.url)) === index
  );
  const otherAssets = linkedAssets.filter(
    (a) =>
      !["IMAGE", "VIDEO", "YOUTUBE_VIDEO", "TEXT", "CALLOUT"].includes(a.type) ||
      (a.type === "IMAGE" && !a.url && !a.thumbnailUrl)
  );
  const unresolvedAssets = linkedAssets.filter(
    (a) => a.type === "UNRESOLVED" || (a.type === "IMAGE" && !a.url && !a.thumbnailUrl)
  );
  const assetReferences = Array.isArray(ad.assetResourceNames)
    ? ad.assetResourceNames.map(String)
    : Array.isArray(ad.asset_resource_names)
      ? ad.asset_resource_names.map(String)
      : linkedAssets.map((asset) => asset.id);

  const apiPath =
    provider === "googleAds"
      ? "GET /api/ads/google/ad-groups/:adGroupId/ads → ads[].assetResourceNames[] → Asset lookup → ads[].linkedAssets[]"
      : "GET /api/ads/meta/ad-sets/:adSetId/ads → ads[].creative → asset_feed_spec.images[].hash → Ad Account /adimages → ads[].resolvedAssets[]";

  return {
    headline: headlines[0] ?? stringValue(ad.name) ?? "Creative headline not supplied",
    body: bodies[0] ?? "No primary text was returned",
    description: descriptions[0] ?? null,
    destination,
    callToAction,
    images: uniqueImages,
    videos: uniqueVideos,
    textAssets,
    otherAssets,
    unresolvedAssets,
    linkedAssets,
    assetReferences,
    apiPath,
    directPayloadPaths: directUrls.map((item) => item.path),
    creative,
  };
}

/* ========================================================================== */
/*  Shared UI atoms                                                           */
/* ========================================================================== */

const PILL_STYLES: Record<PillTone, { bg: string; color: string; dot: string }> = {
  success: { bg: "#ECFDF5", color: "#047857", dot: "#10B981" },
  warning: { bg: "#FFFBEB", color: "#B45309", dot: "#F59E0B" },
  danger: { bg: "#FEF2F2", color: "#B91C1C", dot: "#EF4444" },
  neutral: { bg: "#F1F5F9", color: "#475569", dot: "#94A3B8" },
  info: { bg: "#EEF2FF", color: "#4338CA", dot: "#6366F1" },
};

function StatusPill({ tone, children }: { tone: PillTone; children: React.ReactNode }) {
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
      <Box component="span" sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: s.dot }} />
      {children}
    </Box>
  );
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
      {isGoogle ? "Google Ads" : "Meta Ads"}
    </Box>
  );
}

function DetailField({ label, value }: { label: string; value: unknown }) {
  const display =
    value === null || value === undefined || value === ""
      ? "—"
      : Array.isArray(value)
        ? value.length
          ? value.join(", ")
          : "None"
        : typeof value === "object"
          ? JSON.stringify(value)
          : String(value);
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography
        sx={{
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: "0.04em",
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
          lineHeight: 1.45,
        }}
      >
        {display}
      </Typography>
    </Box>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* noop */
    }
  };
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography
        sx={{
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: "0.04em",
          textTransform: "uppercase",
          color: "text.secondary",
        }}
      >
        {label}
      </Typography>
      <Stack direction="row" spacing={0.5} sx={{ mt: 0.5, minWidth: 0, alignItems: "center" }}>
        <Typography
          sx={{
            fontSize: 13,
            fontWeight: 600,
            fontFamily: "ui-monospace, monospace",
            color: "text.primary",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            minWidth: 0,
          }}
        >
          {value}
        </Typography>
        <Tooltip title={copied ? "Copied!" : "Copy"} arrow>
          <IconButton size="small" onClick={copy} sx={{ p: 0.4 }}>
            {copied ? (
              <CheckRoundedIcon fontSize="inherit" color="success" />
            ) : (
              <ContentCopyRoundedIcon fontSize="inherit" />
            )}
          </IconButton>
        </Tooltip>
      </Stack>
    </Box>
  );
}

/* ========================================================================== */
/*  Section header                                                            */
/* ========================================================================== */

function SectionHeader({
  icon,
  title,
  subtitle,
  end,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  end?: React.ReactNode;
}) {
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 2,
        mb: 2.5,
      }}
    >
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.5, minWidth: 0 }}>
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
          {icon}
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
            {title}
          </Typography>
          {subtitle && (
            <Typography sx={{ mt: 0.25, fontSize: 13, color: "text.secondary", lineHeight: 1.5 }}>
              {subtitle}
            </Typography>
          )}
        </Box>
      </Box>
      {end && <Box sx={{ flexShrink: 0 }}>{end}</Box>}
    </Box>
  );
}

/* ========================================================================== */
/*  Empty state                                                               */
/* ========================================================================== */

function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <Box
      sx={{
        borderRadius: 2,
        border: "1px dashed #E2E8F0",
        p: 4,
        textAlign: "center",
        bgcolor: "#F8FAFC",
      }}
    >
      <Box
        sx={{
          mx: "auto",
          mb: 1.5,
          width: 44,
          height: 44,
          borderRadius: 2,
          bgcolor: "#FFFFFF",
          display: "grid",
          placeItems: "center",
          color: "text.secondary",
          border: "1px solid #E2E8F0",
        }}
      >
        <InboxRoundedIcon fontSize="small" />
      </Box>
      <Typography sx={{ fontSize: 14, fontWeight: 700, color: "text.primary" }}>
        {title}
      </Typography>
      <Typography sx={{ mt: 0.5, fontSize: 12, color: "text.secondary", maxWidth: 420, mx: "auto", lineHeight: 1.6 }}>
        {description}
      </Typography>
      {action && <Box sx={{ mt: 2 }}>{action}</Box>}
    </Box>
  );
}

/* ========================================================================== */
/*  Skeleton                                                                  */
/* ========================================================================== */

function CampaignSkeleton() {
  return (
    <Box sx={{ maxWidth: 1500, mx: "auto", px: { xs: 1.5, sm: 2.5, lg: 3 }, py: 3 }}>
      <Skeleton width={120} height={20} />
      <Skeleton width="55%" height={36} sx={{ mt: 1 }} />
      <Skeleton width="35%" height={16} sx={{ mt: 1 }} />
      <Skeleton variant="rounded" height={360} sx={{ mt: 4 }} />
      <Skeleton variant="rounded" height={240} sx={{ mt: 3 }} />
      <Skeleton variant="rounded" height={280} sx={{ mt: 3 }} />
    </Box>
  );
}

/* ========================================================================== */
/*  Performance analysis — status evaluation & plain-language insight         */
/* ========================================================================== */

type HealthStatus = "good" | "average" | "watch" | "unknown";

const HEALTH_META: Record<
  HealthStatus,
  { label: string; bg: string; color: string; dot: string; border: string }
> = {
  good: { label: "Good", bg: "#ECFDF5", color: "#047857", dot: "#10B981", border: "#A7F3D0" },
  average: { label: "Average", bg: "#F8FAFC", color: "#475569", dot: "#94A3B8", border: "#E2E8F0" },
  watch: { label: "Watch", bg: "#FFFBEB", color: "#B45309", dot: "#F59E0B", border: "#FDE68A" },
  unknown: { label: "No data", bg: "#F8FAFC", color: "#94A3B8", dot: "#CBD5E1", border: "#E2E8F0" },
};

/** Rough industry CTR benchmarks by campaign type (percent). */
function ctrBenchmark(campaignType: string | null): number {
  const t = (campaignType ?? "").toUpperCase();
  if (t.includes("SEARCH")) return 2.5;
  if (t.includes("DISPLAY")) return 0.5;
  if (t.includes("PERFORMANCE_MAX")) return 1.5;
  if (t.includes("VIDEO")) return 0.5;
  return 1.5;
}

function evaluateCtr(ctr: number | null, campaignType: string | null): HealthStatus {
  if (ctr === null) return "unknown";
  const bench = ctrBenchmark(campaignType);
  if (ctr >= bench * 1.2) return "good";
  if (ctr >= bench * 0.8) return "average";
  return "watch";
}

function evaluateRoas(roas: number | null): HealthStatus {
  if (roas === null) return "unknown";
  if (roas >= 3) return "good";
  if (roas >= 2) return "average";
  return "watch";
}

function evaluateConvRate(rate: number | null): HealthStatus {
  if (rate === null) return "unknown";
  if (rate >= 5) return "good";
  if (rate >= 2) return "average";
  return "watch";
}

function AnalysisLegend() {
  return (
    <Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: "wrap" }}>
      {(["good", "average", "watch"] as const).map((s) => {
        const m = HEALTH_META[s];
        return (
          <Box
            key={s}
            component="span"
            sx={{
              display: "inline-flex",
              alignItems: "center",
              gap: 0.5,
              fontSize: 10,
              fontWeight: 700,
              color: m.color,
            }}
          >
            <Box component="span" sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: m.dot }} />
            {m.label}
          </Box>
        );
      })}
    </Stack>
  );
}

function TakeawayCard({
  tone,
  title,
  text,
}: {
  tone: HealthStatus;
  title: string;
  text: string;
}) {
  const meta = HEALTH_META[tone];
  const icon =
    tone === "good" ? (
      <CheckCircleRoundedIcon sx={{ fontSize: 18 }} />
    ) : tone === "watch" ? (
      <WarningAmberRoundedIcon sx={{ fontSize: 18 }} />
    ) : (
      <InfoOutlinedIcon sx={{ fontSize: 18 }} />
    );
  return (
    <Box
      sx={{
        display: "flex",
        gap: 1.25,
        p: 1.75,
        borderRadius: 1.5,
        border: `1px solid ${meta.border}`,
        bgcolor: meta.bg,
        transition: "transform .15s, box-shadow .15s",
        "&:hover": { transform: "translateY(-1px)", boxShadow: "0 4px 12px rgba(15,23,42,.05)" },
      }}
    >
      <Box sx={{ color: meta.color, flexShrink: 0, mt: 0.1 }}>{icon}</Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: 12, fontWeight: 800, color: meta.color, lineHeight: 1.35 }}>
          {title}
        </Typography>
        <Typography sx={{ mt: 0.25, fontSize: 12, color: "#334155", lineHeight: 1.55 }}>
          {text}
        </Typography>
      </Box>
    </Box>
  );
}

function MetricTile({
  label,
  value,
  hint,
  status,
}: {
  label: string;
  value: string;
  hint?: string;
  status?: HealthStatus;
}) {
  const meta = status ? HEALTH_META[status] : null;
  const highlighted = meta && status !== "unknown";
  return (
    <Box
      sx={{
        p: 1.75,
        borderRadius: 1.5,
        border: `1px solid ${highlighted ? meta!.border : "#E2E8F0"}`,
        bgcolor: highlighted ? meta!.bg : "#FFFFFF",
        transition: "transform .15s, box-shadow .15s",
        "&:hover": {
          transform: "translateY(-1px)",
          boxShadow: "0 4px 12px rgba(15,23,42,.05)",
        },
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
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
        {highlighted && (
          <Box
            component="span"
            sx={{
              display: "inline-flex",
              alignItems: "center",
              gap: 0.5,
              fontSize: 10,
              fontWeight: 700,
              color: meta!.color,
              flexShrink: 0,
            }}
          >
            <Box
              component="span"
              sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: meta!.dot }}
            />
            {meta!.label}
          </Box>
        )}
      </Box>
      <Typography
        sx={{
          mt: 0.75,
          fontSize: 20,
          fontWeight: 800,
          letterSpacing: "-0.02em",
          color: "text.primary",
          fontVariantNumeric: "tabular-nums",
          overflowWrap: "anywhere",
        }}
      >
        {value}
      </Typography>
      {hint && (
        <Typography sx={{ mt: 0.5, fontSize: 11, color: "text.secondary", lineHeight: 1.45 }}>
          {hint}
        </Typography>
      )}
    </Box>
  );
}

function CampaignAnalysisSection({
  campaign,
  currency,
}: {
  campaign: CampaignRecord;
  currency: string | null;
}) {
  const metrics = asRecord(campaign.source.metrics ?? campaign.metrics);
  const spend = getSpend(campaign);
  const impressions = numberValue(metrics.impressions);
  const clicks = numberValue(metrics.clicks);
  const conversions = numberValue(metrics.conversions ?? metrics.actions);
  const convValue = numberValue(metrics.conversionValue ?? metrics.conversions_value);
  const ctr =
    numberValue(metrics.ctr) ??
    (clicks !== null && impressions ? (clicks / impressions) * 100 : null);
  // The campaign summary endpoint does not provide verified conversion-action
  // history for this reporting period. Keep efficiency ratios withheld here;
  // the Insights report owns CPA/ROAS once attribution comparability is proven.
  const roas: number | null = null;
  const cpc = spend !== null && clicks ? spend / clicks : null;
  const cpm = spend !== null && impressions ? (spend / impressions) * 1000 : null;
  const cpa: number | null = null;
  const convRate = clicks && conversions !== null ? (conversions / clicks) * 100 : null;

  const ctrStatus = evaluateCtr(ctr, campaign.campaignType);
  const roasStatus = evaluateRoas(roas);
  const convRateStatus = evaluateConvRate(convRate);

  const takeaways: Array<{ tone: HealthStatus; title: string; text: string }> = [];

  if (ctr !== null && ctrStatus !== "unknown") {
    const bench = ctrBenchmark(campaign.campaignType);
    if (ctrStatus === "good")
      takeaways.push({
        tone: "good",
        title: "Strong engagement",
        text: `CTR is ${formatNumber(ctr)}%, above the ${bench}% benchmark for this campaign type.`,
      });
    else if (ctrStatus === "watch")
      takeaways.push({
        tone: "watch",
        title: "Low engagement",
        text: `CTR is ${formatNumber(ctr)}%, below the ${bench}% benchmark. Try refreshing creative or narrowing targeting.`,
      });
    else
      takeaways.push({
        tone: "average",
        title: "Engagement is on track",
        text: `CTR is ${formatNumber(ctr)}%, close to the ${bench}% benchmark.`,
      });
  }

  if (roas !== null) {
    if (roasStatus === "good")
      takeaways.push({
        tone: "good",
        title: "Healthy ROAS",
        text: `Each unit of spend returns ${formatNumber(roas)}× in conversion value.`,
      });
    else if (roasStatus === "watch")
      takeaways.push({
        tone: "watch",
        title: "ROAS needs attention",
        text: `ROAS is ${formatNumber(roas)}×, below the 2× target. Review bids, audiences and landing pages.`,
      });
    else
      takeaways.push({
        tone: "average",
        title: "Moderate ROAS",
        text: `ROAS is ${formatNumber(roas)}×, within the typical 2–3× range.`,
      });
  }

  if (convRate !== null && convRateStatus === "good")
    takeaways.push({
      tone: "good",
      title: "Strong conversion rate",
      text: `${formatNumber(convRate)}% of clicks convert — well above the typical 2–5% range.`,
    });
  else if (convRate !== null && convRateStatus === "watch")
    takeaways.push({
      tone: "watch",
      title: "Low conversion rate",
      text: `Only ${formatNumber(convRate)}% of clicks convert. Review landing-page relevance and offer clarity.`,
    });

  if (takeaways.length === 0) {
    takeaways.push({
      tone: "unknown",
      title: "Live provider data not available yet",
      text: "The live campaign overview has not received delivery metrics yet. Demo preview data is shown separately in Campaign performance & AI insights and does not populate these live metrics.",
    });
  }

  const deliveryMetrics: Array<{
    label: string;
    value: string;
    hint?: string;
    status?: HealthStatus;
  }> = [
    { label: "Spend", value: formatCurrency(spend, currency), hint: "Total cost in the reporting period" },
    { label: "Impressions", value: formatNumber(impressions), hint: "Times ads were shown" },
    { label: "Clicks", value: formatNumber(clicks), hint: "Clicks that led to a visit" },
    { label: "Avg. CPC", value: cpc === null ? "—" : formatCurrency(cpc, currency), hint: "Cost per click" },
    { label: "CPM", value: cpm === null ? "—" : formatCurrency(cpm, currency), hint: "Cost per 1,000 impressions" },
    {
      label: "CTR",
      value: ctr === null ? "—" : `${formatNumber(ctr)}%`,
      hint: `Benchmark: ${ctrBenchmark(campaign.campaignType)}% for this type`,
      status: ctrStatus,
    },
  ];

  const convMetrics: Array<{
    label: string;
    value: string;
    hint?: string;
    status?: HealthStatus;
  }> = [
    { label: "Conversions", value: formatNumber(conversions), hint: "Actions counted as conversions" },
    { label: "Conv. value", value: formatCurrency(convValue, currency), hint: "Total value of conversions" },
    {
      label: "Conv. rate",
      value: convRate === null ? "—" : `${formatNumber(convRate)}%`,
      hint: "Conversions per click",
      status: convRateStatus,
    },
    { label: "CPA", value: cpa === null ? "—" : formatCurrency(cpa, currency), hint: "Withheld until conversion attribution is verified" },
    {
      label: "ROAS",
      value: roas === null ? "—" : `${formatNumber(roas)}×`,
      hint: "Withheld until conversion attribution is verified",
      status: roasStatus,
    },
  ];

  return (
    <Card variant="outlined" sx={{ borderRadius: 2, borderColor: "#E2E8F0" }}>
      <CardContent sx={{ p: { xs: 2, md: 2.75 }, "&:last-child": { pb: { xs: 2, md: 2.75 } } }}>
        <SectionHeader
          icon={<InsightsRoundedIcon fontSize="small" />}
          title="Live campaign overview"
          subtitle="Provider-reported delivery and conversion metrics. Illustrative demo data is shown separately below."
          end={<AnalysisLegend />}
        />

        {/* Plain-language takeaways */}
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "repeat(2, 1fr)", xl: "repeat(3, 1fr)" },
            gap: 1.5,
            mb: 2.5,
          }}
        >
          {takeaways.slice(0, 4).map((t, i) => (
            <TakeawayCard key={i} {...t} />
          ))}
        </Box>

        {/* Grouped metric tiles */}
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" },
            gap: 2.5,
          }}
        >
          <Box>
            <Typography
              sx={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "text.secondary",
                mb: 1.25,
              }}
            >
              Delivery &amp; engagement
            </Typography>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(3, 1fr)" },
                gap: 1.25,
              }}
            >
              {deliveryMetrics.map((m) => (
                <MetricTile key={m.label} {...m} />
              ))}
            </Box>
          </Box>

          <Box>
            <Typography
              sx={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "text.secondary",
                mb: 1.25,
              }}
            >
              Conversions &amp; return
            </Typography>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(3, 1fr)" },
                gap: 1.25,
              }}
            >
              {convMetrics.map((m) => (
                <MetricTile key={m.label} {...m} />
              ))}
            </Box>
          </Box>
        </Box>

        <Typography sx={{ mt: 2, fontSize: 10, color: "text.secondary" }}>
          CPA and ROAS remain withheld in this live overview until conversion-action attribution can be verified. The detailed Insights report shows these ratios only when the reporting periods are comparable.
        </Typography>
        <Typography sx={{ mt: 0.75, fontSize: 10, color: "text.secondary" }}>
          Benchmarks are typical industry ranges for this campaign type, not account-specific targets. Use them as a starting point, not a verdict.
        </Typography>
      </CardContent>
    </Card>
  );
}

/* ========================================================================== */
/*  Performance Max asset group accordion                                     */
/* ========================================================================== */

function PerformanceMaxAssetGroupAccordion({
  group,
  expanded,
  assets,
  loading,
  loaded,
  error,
  nextPageToken,
  onExpand,
  onRetry,
  onLoadMore,
  backendUrl,
  getToken,
}: {
  group: ChildRecord;
  expanded: boolean;
  assets: ChildRecord[];
  loading: boolean;
  loaded: boolean;
  error: string | null;
  nextPageToken: string | null;
  onExpand: (expanded: boolean) => void;
  onRetry: () => void;
  onLoadMore: () => void;
  backendUrl: string;
  getToken: () => Promise<string | null>;
}) {
  const groupId = stringValue(group.id, group.resourceName) ?? "—";
  const groupName = stringValue(group.name) ?? `Asset group ${groupId}`;
  const status = stringValue(group.status, group.primaryStatus) ?? "Unknown";
  const adStrength = stringValue(group.adStrength, group.ad_strength);
  const finalUrls = Array.isArray(group.finalUrls) ? group.finalUrls : [];
  const { tone, label } = statusTone(status);

  return (
    <Accordion
      expanded={expanded}
      onChange={(_event, isExpanded) => onExpand(isExpanded)}
      disableGutters
      elevation={0}
      sx={{
        border: "1px solid #E2E8F0",
        borderRadius: "12px !important",
        overflow: "hidden",
        "&:before": { display: "none" },
        transition: "border-color .2s, box-shadow .2s",
        "&:hover": { borderColor: "#CBD5E1" },
        "&.Mui-expanded": { borderColor: "#C7D2FE", boxShadow: "0 4px 16px rgba(79,70,229,.06)" },
      }}
    >
      <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />} sx={{ px: { xs: 1.5, md: 2 }, py: 1 }}>
        <Box sx={{ minWidth: 0, width: "100%", pr: 1 }}>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1}
            useFlexGap
            sx={{ alignItems: { xs: "flex-start", sm: "center" }, flexWrap: "wrap" }}
          >
            <Typography sx={{ fontSize: 14, fontWeight: 700, color: "text.primary", overflowWrap: "anywhere" }}>
              {groupName}
            </Typography>
            <StatusPill tone={tone}>{label}</StatusPill>
            <Box
              component="span"
              sx={{
                display: "inline-flex",
                px: 0.75,
                py: 0.25,
                borderRadius: 1,
                fontSize: 10,
                fontWeight: 700,
                bgcolor: "#F1F5F9",
                color: "#475569",
              }}
            >
              Asset group
            </Box>
            {adStrength && (
              <Box
                component="span"
                sx={{
                  display: "inline-flex",
                  px: 0.75,
                  py: 0.25,
                  borderRadius: 1,
                  fontSize: 10,
                  fontWeight: 700,
                  bgcolor: adStrength === "EXCELLENT" || adStrength === "GOOD" ? "#ECFDF5" : "#F1F5F9",
                  color: adStrength === "EXCELLENT" || adStrength === "GOOD" ? "#047857" : "#475569",
                }}
              >
                Strength · {adStrength.replace(/_/g, " ")}
              </Box>
            )}
          </Stack>
          <Typography sx={{ mt: 0.5, fontSize: 12, color: "text.secondary" }}>
            ID: {groupId}
            {finalUrls.length ? ` · ${finalUrls.length} final URL${finalUrls.length === 1 ? "" : "s"}` : ""}
          </Typography>
        </Box>
      </AccordionSummary>
      <AccordionDetails sx={{ pt: 0, px: { xs: 1.5, md: 2 }, pb: 2 }}>
        <Divider sx={{ mb: 2, borderColor: "#E2E8F0" }} />
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(5, 1fr)" },
            gap: 2,
            mb: 2,
          }}
        >
          <DetailField label="Asset group ID" value={groupId} />
          <DetailField label="Status" value={status} />
          <DetailField label="Serving status" value={group.primaryStatus} />
          <DetailField label="Ad strength" value={adStrength} />
          <DetailField label="Display path" value={[group.path1, group.path2].filter(Boolean).join(" / ") || null} />
        </Box>
        {Array.isArray(group.primaryStatusReasons) && group.primaryStatusReasons.length > 0 && (
          <Alert severity="warning" variant="outlined" sx={{ mb: 2, borderRadius: 1.5, fontSize: 12 }}>
            Serving diagnostics:{" "}
            {group.primaryStatusReasons.map((reason) => String(reason).replace(/_/g, " ")).join(", ")}
          </Alert>
        )}
        {finalUrls.length > 0 && (
          <Box sx={{ mb: 2 }}>
            <Typography sx={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: "text.secondary", mb: 0.5 }}>
              Final URLs
            </Typography>
            <Stack spacing={0.5}>
              {finalUrls.map((url, index) => (
                <Typography key={`${String(url)}-${index}`} sx={{ fontSize: 12, color: "text.primary", overflowWrap: "anywhere" }}>
                  {String(url)}
                </Typography>
              ))}
            </Stack>
          </Box>
        )}
        {loaded && assets.length > 0 && (
          <Box sx={{ mb: 2.5, maxWidth: 720 }}>
            <NativeProviderPreview
              provider="googleAds"
              backendUrl={backendUrl}
              getToken={getToken}
              resourceId={groupId}
            />
            <Box sx={{ mt: 1.5 }}>
              <ProviderAdPreview
                provider="googleAds"
                format="PERFORMANCE_MAX"
                businessName={groupName}
                finalUrl={finalUrls[0] ? String(finalUrls[0]) : ""}
                headlines={assets
                  .filter((asset) => /HEADLINE|TITLE/i.test(String(asset.fieldType ?? asset.field_type ?? "")))
                  .map((asset) => stringValue(asset.textContent))
                  .filter((value): value is string => Boolean(value))}
                descriptions={assets
                  .filter((asset) => /DESCRIPTION|BODY/i.test(String(asset.fieldType ?? asset.field_type ?? "")))
                  .map((asset) => stringValue(asset.textContent))
                  .filter((value): value is string => Boolean(value))}
                imageUrls={assets
                  .map((asset) => stringValue(asset.mediaUrl, asset.thumbnailUrl))
                  .filter((value): value is string => Boolean(value))}
                callToAction={assets
                  .map((asset) => stringValue(asset.callToAction))
                  .find((value): value is string => Boolean(value))}
              />
            </Box>
          </Box>
        )}
        <Stack direction="row" spacing={1} sx={{ mb: 1.5, alignItems: "center" }}>
          <Typography sx={{ fontSize: 12, fontWeight: 700, color: "text.primary" }}>
            Linked assets
          </Typography>
          <Box
            component="span"
            sx={{
              px: 0.75,
              py: 0.25,
              borderRadius: 1,
              fontSize: 10,
              fontWeight: 700,
              bgcolor: "#F1F5F9",
              color: "#475569",
            }}
          >
            {loaded ? `${assets.length} loaded` : "Not loaded"}
          </Box>
          {loading && <CircularProgress size={14} />}
        </Stack>
        {error && (
          <Alert
            severity="error"
            sx={{ mb: 1.5, borderRadius: 1.5, fontSize: 12 }}
            action={
              <Button color="inherit" size="small" onClick={onRetry}>
                Retry
              </Button>
            }
          >
            {error}
          </Alert>
        )}
        {loaded && assets.length === 0 && !error && (
          <EmptyState
            title="No linked assets returned"
            description="Google did not return custom assets linked to this asset group. Some Merchant Center or automatically created assets may be managed outside this link list."
          />
        )}
        <Stack spacing={1.25}>
          {assets.map((asset, index) => {
            const assetId = stringValue(asset.id, asset.resourceName) ?? `asset-${index}`;
            const fieldType = stringValue(asset.fieldType, asset.field_type) ?? "ASSET";
            const assetType = stringValue(asset.type) ?? "UNKNOWN";
            const assetStatus = stringValue(asset.primaryStatus, asset.status) ?? "Unknown";
            const { tone: assetTone, label: assetLabel } = statusTone(assetStatus);
            const mediaUrl = stringValue(asset.mediaUrl, asset.thumbnailUrl);
            const videoId = stringValue(asset.videoId);
            const textContent = stringValue(asset.textContent);
            const cta = stringValue(asset.callToAction);
            const finalAssetUrls = Array.isArray(asset.finalUrls) ? asset.finalUrls : [];
            const youtubeEmbed =
              videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId)
                ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}`
                : null;

            return (
              <Paper
                key={`${fieldType}:${assetId}`}
                variant="outlined"
                sx={{ p: 1.5, borderRadius: 2, borderColor: "#E2E8F0" }}
              >
                <Stack
                  direction={{ xs: "column", sm: "row" }}
                  spacing={1.5}
                  sx={{ alignItems: { xs: "stretch", sm: "flex-start" } }}
                >
                  {mediaUrl && assetType === "IMAGE" ? (
                    <Box
                      component="img"
                      src={mediaUrl}
                      alt={stringValue(asset.name) ?? fieldType}
                      sx={{
                        width: { xs: "100%", sm: 136 },
                        height: 104,
                        objectFit: "contain",
                        bgcolor: "#F8FAFC",
                        borderRadius: 1.5,
                        border: "1px solid #E2E8F0",
                      }}
                    />
                  ) : youtubeEmbed ? (
                    <Box
                      component="iframe"
                      src={youtubeEmbed}
                      title={stringValue(asset.videoTitle, asset.name) ?? "Performance Max video asset"}
                      sx={{
                        width: { xs: "100%", sm: 180 },
                        height: 104,
                        border: 0,
                        borderRadius: 1.5,
                        bgcolor: "#F8FAFC",
                      }}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  ) : null}
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Stack direction="row" spacing={0.75} useFlexGap sx={{ mb: 0.5, alignItems: "center", flexWrap: "wrap" }}>
                      <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.primary" }}>
                        {stringValue(asset.name, asset.videoTitle) ?? fieldType.replace(/_/g, " ")}
                      </Typography>
                      <Box
                        component="span"
                        sx={{
                          px: 0.75,
                          py: 0.25,
                          borderRadius: 1,
                          fontSize: 10,
                          fontWeight: 700,
                          bgcolor: "#F1F5F9",
                          color: "#475569",
                        }}
                      >
                        {fieldType.replace(/_/g, " ")}
                      </Box>
                      <StatusPill tone={assetTone}>{assetLabel}</StatusPill>
                    </Stack>
                    {textContent && (
                      <Typography sx={{ fontSize: 12, color: "text.primary", whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.6 }}>
                        {textContent}
                      </Typography>
                    )}
                    {cta && (
                      <Typography sx={{ mt: 0.5, fontSize: 11, color: "text.secondary" }}>
                        Call to action: {cta.replace(/_/g, " ")}
                      </Typography>
                    )}
                    {finalAssetUrls.map((url, urlIndex) => (
                      <Typography
                        key={`${String(url)}-${urlIndex}`}
                        sx={{ mt: 0.5, fontSize: 11, color: "text.secondary", overflowWrap: "anywhere" }}
                      >
                        {String(url)}
                      </Typography>
                    ))}
                    <Typography sx={{ mt: 0.5, fontSize: 10, color: "text.secondary", overflowWrap: "anywhere" }}>
                      {assetType}
                      {asset.source ? ` · ${String(asset.source).replace(/_/g, " ")}` : ""} · {assetId}
                    </Typography>
                  </Box>
                </Stack>
              </Paper>
            );
          })}
        </Stack>
        {nextPageToken && (
          <Button
            size="small"
            onClick={onLoadMore}
            disabled={loading}
            sx={{ mt: 1.5, textTransform: "none", fontWeight: 600 }}
          >
            {loading ? "Loading…" : "Load more assets"}
          </Button>
        )}
      </AccordionDetails>
    </Accordion>
  );
}

/* ========================================================================== */
/*  Main page                                                                 */
/* ========================================================================== */

export default function CampaignDetailPage() {
  const params = useParams<{ provider: string; campaignId: string }>();
  const provider =
    params.provider === "metaAds" ? "metaAds" : params.provider === "googleAds" ? "googleAds" : null;
  const campaignId = decodeURIComponent(params.campaignId ?? "");
  const backendUrl = (
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://localhost:5000"
  ).replace(/\/+$/, "");

  const [campaign, setCampaign] = useState<CampaignRecord | null>(null);
  const [campaignLoading, setCampaignLoading] = useState(true);
  const [campaignError, setCampaignError] = useState<string | null>(null);
  const [groups, setGroups] = useState<ChildRecord[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [groupsError, setGroupsError] = useState<string | null>(null);
  const [groupsNext, setGroupsNext] = useState<string | null>(null);
  const [adsByGroup, setAdsByGroup] = useState<Record<string, ChildRecord[]>>({});
  const [adsLoaded, setAdsLoaded] = useState<Record<string, boolean>>({});
  const [adsNext, setAdsNext] = useState<Record<string, string | null>>({});
  const [adsLoading, setAdsLoading] = useState<string | null>(null);
  const [adsErrors, setAdsErrors] = useState<Record<string, string>>({});
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [assetsByGroup, setAssetsByGroup] = useState<Record<string, ChildRecord[]>>({});
  const [assetsLoaded, setAssetsLoaded] = useState<Record<string, boolean>>({});
  const [assetsNext, setAssetsNext] = useState<Record<string, string | null>>({});
  const [assetsLoading, setAssetsLoading] = useState<string | null>(null);
  const [assetsErrors, setAssetsErrors] = useState<Record<string, string>>({});
  const isPerformanceMax = String(campaign?.campaignType ?? "").toUpperCase().includes("PERFORMANCE_MAX");

  const getToken = useCallback(async () => {
    const response = await axios.get("/api/token");
    const token = response.data?.token;
    if (typeof token !== "string" || !token.trim())
      throw new Error("Your session has expired. Please sign in again.");
    return token;
  }, []);

  const loadCampaign = useCallback(async () => {
    if (!provider || !campaignId) {
      setCampaignError("The campaign URL is invalid. Please return to the campaign list.");
      setCampaignLoading(false);
      return;
    }
    setCampaignLoading(true);
    setCampaignError(null);
    try {
      const response = await getCampaigns();
      if (response instanceof Error) throw response;
      const payload = response?.data as CampaignApiResponse | undefined;
      if (!payload?.success) throw new Error(payload?.message ?? "Unable to load campaign details.");
      const providerResult = asRecord(payload.providers?.[provider]);
      const matching = getCampaignRows(payload, provider).map((raw) =>
        normalizeCampaign(raw, provider, stringValue(providerResult.accountId))
      );
      const found = matching.find((item) => item.id === campaignId || item.id.split("/").at(-1) === campaignId);
      if (!found)
        throw new Error(
          "This campaign was not found in the currently selected advertising account. Check the provider and selected account, then return to the campaign list."
        );
      setCampaign(found);
    } catch (error) {
      setCampaignError(error instanceof Error ? error.message : "Unable to load campaign details.");
    } finally {
      setCampaignLoading(false);
    }
  }, [campaignId, provider]);

  const loadGroups = useCallback(
    async (pageToken?: string) => {
      if (!provider || !campaignId) return;
      setGroupsLoading(true);
      setGroupsError(null);
      try {
        const token = await getToken();
        const useAssetGroups = provider === "googleAds" && isPerformanceMax;
        const path =
          provider === "metaAds"
            ? `/api/ads/meta/campaigns/${encodeURIComponent(campaignId)}/ad-sets`
            : useAssetGroups
              ? `/api/ads/google/campaigns/${encodeURIComponent(campaignId)}/asset-groups`
              : `/api/ads/google/campaigns/${encodeURIComponent(campaignId)}/ad-groups`;
        const qp: Record<string, string> = {};
        if (pageToken) qp[provider === "metaAds" ? "after" : "pageToken"] = pageToken;
        const response = await axios.get(`${backendUrl}${path}`, {
          headers: { Authorization: `Bearer ${token}` },
          params: qp,
        });
        if (!response.data?.success)
          throw new Error(response.data?.message ?? "Unable to load campaign groups.");
        const rows: ChildRecord[] =
          provider === "metaAds"
            ? response.data.adSets ?? []
            : useAssetGroups
              ? response.data.assetGroups ?? []
              : response.data.adGroups ?? [];
        setGroups((current) => (pageToken ? [...current, ...rows] : rows));
        setGroupsNext(
          provider === "metaAds"
            ? response.data.pagination?.nextCursor ?? null
            : response.data.nextPageToken ?? null
        );
      } catch (error) {
        setGroupsError(error instanceof Error ? error.message : "Unable to load campaign groups.");
      } finally {
        setGroupsLoading(false);
      }
    },
    [backendUrl, campaignId, getToken, isPerformanceMax, provider]
  );

  const loadAds = useCallback(
    async (group: ChildRecord, nextCursor?: string) => {
      if (!provider || !campaignId) return;
      const groupId = stringValue(group.id, group.resourceName);
      if (!groupId) return;
      const key = `${provider}:${groupId}`;
      setAdsLoading(key);
      setAdsErrors((current) => ({ ...current, [key]: "" }));
      try {
        const token = await getToken();
        const path =
          provider === "metaAds"
            ? `/api/ads/meta/ad-sets/${encodeURIComponent(groupId)}/ads`
            : `/api/ads/google/ad-groups/${encodeURIComponent(groupId)}/ads`;
        const qp: Record<string, string> = {};
        if (provider === "metaAds") {
          qp.campaignId = campaignId;
          if (nextCursor) qp.after = nextCursor;
        } else if (nextCursor) {
          qp.pageToken = nextCursor;
        }
        const response = await axios.get(`${backendUrl}${path}`, {
          headers: { Authorization: `Bearer ${token}` },
          params: qp,
        });
        if (!response.data?.success)
          throw new Error(response.data?.message ?? "Unable to load ads and creative data.");
        const rows: ChildRecord[] = response.data.ads ?? [];
        setAdsByGroup((current) => ({
          ...current,
          [key]: nextCursor ? [...(current[key] ?? []), ...rows] : rows,
        }));
        setAdsLoaded((current) => ({ ...current, [key]: true }));
        setAdsNext((current) => ({
          ...current,
          [key]:
            provider === "metaAds"
              ? response.data.pagination?.nextCursor ?? null
              : response.data.nextPageToken ?? null,
        }));
      } catch (error) {
        setAdsErrors((current) => ({
          ...current,
          [key]: error instanceof Error ? error.message : "Unable to load ads and creative data.",
        }));
      } finally {
        setAdsLoading(null);
      }
    },
    [backendUrl, campaignId, getToken, provider]
  );

  const loadAssetGroupAssets = useCallback(
    async (group: ChildRecord, nextCursor?: string) => {
      if (provider !== "googleAds" || !campaignId) return;
      const assetGroupId = stringValue(group.id);
      if (!assetGroupId) return;
      const key = `googleAds:pmax:${assetGroupId}`;
      setAssetsLoading(key);
      setAssetsErrors((current) => ({ ...current, [key]: "" }));
      try {
        const token = await getToken();
        const path = `/api/ads/google/asset-groups/${encodeURIComponent(assetGroupId)}/assets`;
        const params: Record<string, string> = { campaignId };
        if (nextCursor) params.pageToken = nextCursor;
        const response = await axios.get(`${backendUrl}${path}`, {
          headers: { Authorization: `Bearer ${token}` },
          params,
        });
        if (!response.data?.success) {
          throw new Error(response.data?.message ?? "Unable to load Performance Max assets.");
        }
        const rows: ChildRecord[] = response.data.assets ?? [];
        setAssetsByGroup((current) => ({
          ...current,
          [key]: nextCursor ? [...(current[key] ?? []), ...rows] : rows,
        }));
        setAssetsLoaded((current) => ({ ...current, [key]: true }));
        setAssetsNext((current) => ({ ...current, [key]: response.data.nextPageToken ?? null }));
      } catch (error) {
        setAssetsErrors((current) => ({
          ...current,
          [key]: error instanceof Error ? error.message : "Unable to load Performance Max assets.",
        }));
      } finally {
        setAssetsLoading(null);
      }
    },
    [backendUrl, campaignId, getToken, provider]
  );

  useEffect(() => {
    void loadCampaign();
  }, [loadCampaign]);

  useEffect(() => {
    if (!campaign || campaignLoading) return;
    void loadGroups();
  }, [campaign, campaignLoading, loadGroups]);

  const currency = campaign ? getCurrency(campaign) : null;
  const budget = campaign ? getBudget(campaign) : { amount: null, period: null };
  const totalAdsLoaded = Object.values(adsByGroup).reduce((total, rows) => total + rows.length, 0);
  const hasLoadedAds = Object.values(adsLoaded).some(Boolean);
  const totalAssetsLoaded = groups.reduce((total, group) => {
    const assetGroupId = stringValue(group.id);
    return total + (assetGroupId ? assetsByGroup[`googleAds:pmax:${assetGroupId}`]?.length ?? 0 : 0);
  }, 0);
  const campaignStatus = campaign?.effectiveStatus ?? campaign?.status ?? "Unknown";
  const campaignTone = statusTone(campaignStatus);

  const settingFields = useMemo(() => {
    if (!campaign) return [];
    const source = campaign.source;
    const nestedCampaign = asRecord(source.campaign ?? asRecord(source.raw).campaign);
    const bidding = asRecord(source.bidding);
    const budgetSource = asRecord(source.budget ?? source.campaignBudget);
    const isGoogleAds = campaign.provider === "googleAds";
    const startTime =
      campaign.startDateTime ??
      source.startDateTime ??
      source.startTime ??
      source.start_time ??
      nestedCampaign.startDateTime ??
      nestedCampaign.start_date_time;
    const endTime =
      campaign.endDateTime ??
      source.endDateTime ??
      source.endTime ??
      source.end_time ??
      nestedCampaign.endDateTime ??
      nestedCampaign.end_date_time;
    return [
      ["Ad account", campaign.accountId],
      ["Objective", campaign.objective ?? (isGoogleAds ? "Not exposed by Google Ads; campaign type is shown separately" : null)],
      ["Campaign type", campaign.campaignType ?? source.buying_type],
      ["Bidding strategy", campaign.bidStrategy ?? source.bid_strategy ?? bidding.strategy],
      ["Bidding status", campaign.biddingSystemStatus ?? bidding.systemStatus],
      ["Budget", budget.amount === null ? null : formatCurrency(budget.amount, currency)],
      ["Budget period", budget.period ?? budgetSource.period ?? budgetSource.type],
      ["Budget delivery", budgetSource.deliveryMethod ?? budgetSource.delivery_method],
      ["Buying type", isGoogleAds ? "Not applicable to Google Ads" : source.buying_type ?? source.buyingType],
      ["Start time", startTime ?? (isGoogleAds ? "Not returned for this campaign" : null)],
      ["End time", endTime ?? (isGoogleAds ? "Not returned for this campaign" : null)],
      ["Created", campaign.createdAt ?? source.created_time ?? (isGoogleAds ? "Not provided by the Google Ads campaign resource" : null)],
      ["Last updated", campaign.updatedAt ?? source.updated_time ?? (isGoogleAds ? "Not provided by the Google Ads campaign resource" : null)],
    ] as Array<[string, unknown]>;
  }, [campaign, budget.amount, budget.period, currency]);

  if (campaignLoading) {
    return (
      <>
        <GlobalStyles styles={GLOBAL_ANIMATIONS} />
        <CampaignSkeleton />
      </>
    );
  }

  if (campaignError || !campaign) {
    return (
      <>
        <GlobalStyles styles={GLOBAL_ANIMATIONS} />
        <Box sx={{ maxWidth: 720, mx: "auto", p: { xs: 2, md: 3 } }}>
          <Button
            component={Link}
            href="/dashboard/campaigns"
            startIcon={<ArrowBackRoundedIcon />}
            sx={{ mb: 2, textTransform: "none", fontWeight: 600, color: "text.secondary" }}
          >
            Back to campaigns
          </Button>
          <Card variant="outlined" sx={{ borderRadius: 2, borderColor: "#E2E8F0" }}>
            <CardContent sx={{ p: 3 }}>
              <Alert severity="error" sx={{ mb: 2, borderRadius: 1.5 }}>
                {campaignError ?? "Campaign details are unavailable."}
              </Alert>
              <Button
                onClick={() => void loadCampaign()}
                startIcon={<RefreshRoundedIcon />}
                variant="contained"
                disableElevation
                sx={{
                  textTransform: "none",
                  fontWeight: 600,
                  bgcolor: "#4F46E5",
                  "&:hover": { bgcolor: "#4338CA" },
                }}
              >
                Try again
              </Button>
            </CardContent>
          </Card>
        </Box>
      </>
    );
  }

  return (
    <>
      <GlobalStyles styles={GLOBAL_ANIMATIONS} />
      <Box
        sx={{
          width: "100%",
          maxWidth: 1500,
          mx: "auto",
          px: { xs: 1.5, sm: 2.5, lg: 3 },
          pb: 4,
        }}
      >
        {/* ── Sticky header ─────────────────────────────── */}
        <Box
          sx={{
            position: "sticky",
            top: 0,
            zIndex: 10,
            py: 2,
            mx: { xs: -1.5, sm: -2.5, lg: -3 },
            px: { xs: 1.5, sm: 2.5, lg: 3 },
            bgcolor: "rgba(255,255,255,0.82)",
            backdropFilter: "blur(12px)",
            borderBottom: "1px solid #E2E8F0",
          }}
        >
          <Box
            sx={{
              display: "flex",
              flexDirection: { xs: "column", sm: "row" },
              alignItems: { sm: "center" },
              justifyContent: "space-between",
              gap: 2,
            }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Button
                component={Link}
                href="/dashboard/campaigns"
                size="small"
                startIcon={<ArrowBackRoundedIcon fontSize="small" />}
                sx={{
                  textTransform: "none",
                  fontWeight: 600,
                  color: "text.secondary",
                  px: 0.75,
                  minWidth: 0,
                  "&:hover": { bgcolor: "transparent", color: "text.primary" },
                }}
              >
                All campaigns
              </Button>

              <Stack
                direction="row"
                spacing={1}
                useFlexGap
                sx={{ mt: 0.5, alignItems: "center", flexWrap: "wrap" }}
              >
                <ProviderBadge provider={campaign.provider} />
                <StatusPill tone={campaignTone.tone}>{campaignTone.label}</StatusPill>
                <Typography sx={{ fontSize: 11, color: "text.secondary" }}>
                  ID: {campaign.id}
                </Typography>
              </Stack>

              <Typography
                component="h1"
                sx={{
                  mt: 0.75,
                  fontSize: { xs: 18, sm: 22 },
                  fontWeight: 800,
                  letterSpacing: "-0.02em",
                  color: "text.primary",
                  overflowWrap: "anywhere",
                  lineHeight: 1.25,
                }}
              >
                {campaign.name}
              </Typography>
            </Box>

            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", flexShrink: 0 }}>
              <Tooltip title="Refresh campaign and hierarchy data" arrow>
                <span>
                  <IconButton
                    onClick={() => {
                      void loadCampaign();
                      void loadGroups();
                    }}
                    disabled={groupsLoading}
                    sx={{
                      border: "1px solid #E2E8F0",
                      borderRadius: 1.5,
                      width: 36,
                      height: 36,
                      color: "text.secondary",
                      "&:hover": { bgcolor: "#F8FAFC", borderColor: "#CBD5E1" },
                    }}
                  >
                    <RefreshRoundedIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
              <Button
                component={Link}
                href="/dashboard/assets"
                variant="outlined"
                size="small"
                endIcon={<OpenInNewRoundedIcon sx={{ fontSize: 15 }} />}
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
                Asset library
              </Button>
            </Stack>
          </Box>
        </Box>

        <Stack spacing={3} sx={{ mt: 3 }}>
          {/* ── Campaign insights and demo controls ───── */}
          <Box sx={reveal(0)}>
            <CampaignInsightsPanel
              provider={campaign.provider}
              campaignId={campaign.id}
              accountId={campaign.accountId}
              campaignName={campaign.name}
              backendUrl={backendUrl}
              campaignStatus={campaignStatus}
              campaignDailyBudgetAmount={budget.amount}
              campaignDailyBudgetPeriod={budget.period}
              onCampaignUpdated={loadCampaign}
            />
          </Box>

          {/* ── Live provider campaign overview ───────── */}
          <Box sx={reveal(80)}>
            <CampaignAnalysisSection campaign={campaign} currency={currency} />
          </Box>

          {/* ── Campaign settings ─────────────────────── */}
          <Card
            variant="outlined"
            sx={{ ...reveal(160), borderRadius: 2, borderColor: "#E2E8F0" }}
          >
            <CardContent sx={{ p: { xs: 2, md: 2.75 }, "&:last-child": { pb: { xs: 2, md: 2.75 } } }}>
              <SectionHeader
                icon={<TuneRoundedIcon fontSize="small" />}
                title="Campaign settings"
                subtitle="Provider-specific configuration and campaign metadata"
                end={
                  <Box
                    component="span"
                    sx={{
                      px: 1,
                      py: 0.25,
                      borderRadius: 1,
                      fontSize: 11,
                      fontWeight: 700,
                      bgcolor: "#F1F5F9",
                      color: "#475569",
                    }}
                  >
                    {provider === "googleAds" ? "Google resource" : "Meta campaign"}
                  </Box>
                }
              />
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(3, 1fr)", xl: "repeat(4, 1fr)" },
                  gap: 2.5,
                }}
              >
                <CopyField label="Campaign ID" value={campaign.id} />
                {settingFields.map(([label, value]) => (
                  <DetailField key={label} label={label} value={value} />
                ))}
              </Box>

              <Accordion
                disableGutters
                elevation={0}
                sx={{
                  mt: 2.5,
                  borderTop: "1px solid #E2E8F0",
                  "&:before": { display: "none" },
                  "&.Mui-expanded": { mt: 2.5 },
                }}
              >
                <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />} sx={{ px: 0, minHeight: 44 }}>
                  <Box>
                    <Typography sx={{ fontSize: 12, fontWeight: 700, color: "text.primary" }}>
                      Raw provider payload
                    </Typography>
                    <Typography sx={{ fontSize: 11, color: "text.secondary" }}>
                      Full response returned by {provider === "googleAds" ? "Google Ads" : "Meta Ads"}
                    </Typography>
                  </Box>
                </AccordionSummary>
                <AccordionDetails sx={{ px: 0, pb: 0 }}>
                  <Paper
                    variant="outlined"
                    sx={{
                      p: 1.5,
                      maxHeight: 380,
                      overflow: "auto",
                      bgcolor: "#F8FAFC",
                      borderRadius: 1.5,
                      borderColor: "#E2E8F0",
                    }}
                  >
                    <Box
                      component="pre"
                      sx={{
                        m: 0,
                        fontSize: 11.5,
                        whiteSpace: "pre-wrap",
                        overflowWrap: "anywhere",
                        fontFamily: "ui-monospace, monospace",
                        color: "#334155",
                      }}
                    >
                      {JSON.stringify(campaign.source, null, 2)}
                    </Box>
                  </Paper>
                </AccordionDetails>
              </Accordion>
            </CardContent>
          </Card>

          {/* ── Hierarchy ─────────────────────────────── */}
          <Card
            variant="outlined"
            sx={{ ...reveal(240), borderRadius: 2, borderColor: "#E2E8F0" }}
          >
            <CardContent sx={{ p: { xs: 2, md: 2.75 }, "&:last-child": { pb: { xs: 2, md: 2.75 } } }}>
              <SectionHeader
                icon={<AccountTreeRoundedIcon fontSize="small" />}
                title={
                  provider === "googleAds"
                    ? isPerformanceMax
                      ? "Asset groups & assets"
                      : "Ad groups & ads"
                    : "Ad sets & ads"
                }
                subtitle="Explore the campaign structure, ad content and creative assets"
                end={
                  <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap" }}>
                    <Box
                      component="span"
                      sx={{
                        px: 1,
                        py: 0.25,
                        borderRadius: 1,
                        fontSize: 11,
                        fontWeight: 700,
                        bgcolor: "#F1F5F9",
                        color: "#475569",
                      }}
                    >
                      {groups.length}{" "}
                      {provider === "googleAds"
                        ? isPerformanceMax
                          ? "asset groups"
                          : "ad groups"
                        : "ad sets"}
                    </Box>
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
                      {isPerformanceMax
                        ? `${totalAssetsLoaded} assets loaded`
                        : groups.length === 0
                          ? "No ad groups"
                          : hasLoadedAds
                            ? `${totalAdsLoaded} ads loaded`
                            : "Expand to load ads"}
                    </Box>
                  </Stack>
                }
              />

              {isPerformanceMax && (
                <Alert
                  severity="info"
                  variant="outlined"
                  sx={{ mb: 2, borderRadius: 1.5, fontSize: 12, borderColor: "#C7D2FE", bgcolor: "#F5F7FF" }}
                >
                  Performance Max assembles ads dynamically from each asset group. This view shows the
                  linked assets rather than separate ad-group ads.
                </Alert>
              )}

              {groupsError && (
                <Alert
                  severity="error"
                  sx={{ mb: 2, borderRadius: 1.5, fontSize: 12 }}
                  action={
                    <Button color="inherit" size="small" onClick={() => void loadGroups()}>
                      Retry
                    </Button>
                  }
                >
                  {groupsError}
                </Alert>
              )}

              {groupsLoading && groups.length === 0 && (
                <Stack spacing={1.5}>
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} variant="rounded" height={64} />
                  ))}
                </Stack>
              )}

              {!groupsLoading && !groupsError && groups.length === 0 && (
                <EmptyState
                  title={
                    isPerformanceMax
                      ? "No asset groups returned"
                      : `No ${provider === "googleAds" ? "ad groups" : "ad sets"} returned`
                  }
                  description={
                    isPerformanceMax
                      ? "Google did not return any asset groups for this Performance Max campaign. Check that the selected Google Ads account is the one that owns this campaign."
                      : "The provider did not return any child groups for this campaign."
                  }
                />
              )}

              <Stack spacing={1.5}>
                {groups.map((group, index) => {
                  if (isPerformanceMax && provider === "googleAds") {
                    const assetGroupId = stringValue(group.id) ?? `asset-group-${index}`;
                    const key = `googleAds:pmax:${assetGroupId}`;
                    const expanded = Boolean(expandedGroups[key]);
                    return (
                      <PerformanceMaxAssetGroupAccordion
                        key={key}
                        group={group}
                        expanded={expanded}
                        assets={assetsByGroup[key] ?? []}
                        loading={assetsLoading === key}
                        loaded={Boolean(assetsLoaded[key])}
                        error={assetsErrors[key] || null}
                        nextPageToken={assetsNext[key] ?? null}
                        onExpand={(isOpen) => {
                          setExpandedGroups((current) => ({ ...current, [key]: isOpen }));
                          if (isOpen && !assetsLoaded[key] && assetsLoading !== key) {
                            void loadAssetGroupAssets(group);
                          }
                        }}
                        onRetry={() => void loadAssetGroupAssets(group)}
                        onLoadMore={() =>
                          void loadAssetGroupAssets(group, assetsNext[key] ?? undefined)
                        }
                        backendUrl={backendUrl}
                        getToken={getToken}
                      />
                    );
                  }

                  const groupId = stringValue(group.id, group.resourceName) ?? `group-${index}`;
                  const key = `${provider}:${groupId}`;
                  const expanded = Boolean(expandedGroups[key]);
                  const rows = adsByGroup[key] ?? [];
                  const groupMetrics = asRecord(group.metrics);
                  const groupName =
                    stringValue(group.name) ??
                    `${provider === "googleAds" ? "Ad group" : "Ad set"} ${index + 1}`;
                  const groupStatus = stringValue(group.status, group.effective_status) ?? "Unknown";
                  const groupTone = statusTone(groupStatus);
                  const groupBudget =
                    provider === "metaAds"
                      ? numberValue(group.daily_budget ?? group.lifetime_budget)
                      : null;

                  return (
                    <Accordion
                      key={key}
                      expanded={expanded}
                      onChange={(_e, isOpen) => {
                        setExpandedGroups((current) => ({ ...current, [key]: isOpen }));
                        if (isOpen && !adsLoaded[key] && adsLoading !== key) void loadAds(group);
                      }}
                      disableGutters
                      elevation={0}
                      sx={{
                        border: "1px solid #E2E8F0",
                        borderRadius: "12px !important",
                        overflow: "hidden",
                        "&:before": { display: "none" },
                        transition: "border-color .2s, box-shadow .2s",
                        "&:hover": { borderColor: "#CBD5E1" },
                        "&.Mui-expanded": {
                          borderColor: "#C7D2FE",
                          boxShadow: "0 4px 16px rgba(79,70,229,.06)",
                        },
                      }}
                    >
                      <AccordionSummary
                        expandIcon={<ExpandMoreRoundedIcon />}
                        sx={{ px: { xs: 1.5, md: 2 }, py: 1 }}
                      >
                        <Box sx={{ minWidth: 0, width: "100%", pr: 1 }}>
                          <Stack
                            direction={{ xs: "column", sm: "row" }}
                            spacing={1}
                            useFlexGap
                            sx={{
                              alignItems: { xs: "flex-start", sm: "center" },
                              flexWrap: "wrap",
                            }}
                          >
                            <Typography
                              sx={{
                                fontSize: 14,
                                fontWeight: 700,
                                color: "text.primary",
                                overflowWrap: "anywhere",
                              }}
                            >
                              {groupName}
                            </Typography>
                            <StatusPill tone={groupTone.tone}>{groupTone.label}</StatusPill>
                            <Box
                              component="span"
                              sx={{
                                px: 0.75,
                                py: 0.25,
                                borderRadius: 1,
                                fontSize: 10,
                                fontWeight: 700,
                                bgcolor: "#F1F5F9",
                                color: "#475569",
                              }}
                            >
                              {provider === "googleAds"
                                ? stringValue(group.type) ?? "Ad group"
                                : "Ad set"}
                            </Box>
                          </Stack>
                          <Typography sx={{ mt: 0.5, fontSize: 12, color: "text.secondary" }}>
                            ID: {groupId}
                            {provider === "googleAds" && groupMetrics.impressions != null
                              ? ` · ${formatNumber(groupMetrics.impressions)} impressions · ${formatNumber(groupMetrics.clicks)} clicks`
                              : ""}
                            {provider === "metaAds" && group.optimization_goal
                              ? ` · ${String(group.optimization_goal).replace(/_/g, " ")}`
                              : ""}
                          </Typography>
                        </Box>
                      </AccordionSummary>
                      <AccordionDetails sx={{ pt: 0, px: { xs: 1.5, md: 2 }, pb: 2 }}>
                        <Divider sx={{ mb: 2, borderColor: "#E2E8F0" }} />
                        <Box
                          sx={{
                            display: "grid",
                            gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" },
                            gap: 2,
                            mb: 2,
                          }}
                        >
                          <DetailField label="Group ID" value={groupId} />
                          <DetailField label="Status" value={groupStatus} />
                          <DetailField
                            label="Start time"
                            value={
                              provider === "googleAds"
                                ? "Not exposed on the Google Ads ad-group resource"
                                : group.start_time ?? group.startDate
                            }
                          />
                          <DetailField
                            label="End time"
                            value={
                              provider === "googleAds"
                                ? "Not exposed on the Google Ads ad-group resource"
                                : group.end_time ?? group.endDate
                            }
                          />
                          {provider === "googleAds" ? (
                            <>
                              <DetailField label="Type" value={group.type} />
                              <DetailField
                                label="Impressions · last 30 days"
                                value={formatNumber(groupMetrics.impressions)}
                              />
                              <DetailField
                                label="Clicks · last 30 days"
                                value={formatNumber(groupMetrics.clicks)}
                              />
                              <DetailField
                                label="CTR"
                                value={
                                  numberValue(groupMetrics.ctr) === null
                                    ? null
                                    : `${formatNumber(groupMetrics.ctr)}%`
                                }
                              />
                            </>
                          ) : (
                            <>
                              <DetailField
                                label="Daily budget"
                                value={
                                  group.daily_budget == null
                                    ? null
                                    : formatCurrency((groupBudget ?? 0) / 100, currency)
                                }
                              />
                              <DetailField label="Billing event" value={group.billing_event} />
                              <DetailField label="Optimization goal" value={group.optimization_goal} />
                              <DetailField label="Bid strategy" value={group.bid_strategy} />
                            </>
                          )}
                        </Box>

                        {provider === "metaAds" && group.targeting && (
                          <Accordion
                            disableGutters
                            elevation={0}
                            sx={{
                              mb: 1.5,
                              border: "1px solid #E2E8F0",
                              borderRadius: 1.5,
                              "&:before": { display: "none" },
                            }}
                          >
                            <AccordionSummary
                              expandIcon={<ExpandMoreRoundedIcon />}
                              sx={{ minHeight: 40 }}
                            >
                              <Typography sx={{ fontSize: 12, fontWeight: 700, color: "text.primary" }}>
                                Targeting configuration
                              </Typography>
                            </AccordionSummary>
                            <AccordionDetails>
                              <Box
                                component="pre"
                                sx={{
                                  m: 0,
                                  whiteSpace: "pre-wrap",
                                  overflowWrap: "anywhere",
                                  fontSize: 11.5,
                                  fontFamily: "ui-monospace, monospace",
                                  color: "#334155",
                                }}
                              >
                                {JSON.stringify(group.targeting, null, 2)}
                              </Box>
                            </AccordionDetails>
                          </Accordion>
                        )}

                        <Accordion
                          disableGutters
                          elevation={0}
                          sx={{
                            mb: 2,
                            border: "1px solid #E2E8F0",
                            borderRadius: 1.5,
                            "&:before": { display: "none" },
                          }}
                        >
                          <AccordionSummary
                            expandIcon={<ExpandMoreRoundedIcon />}
                            sx={{ minHeight: 40 }}
                          >
                            <Typography sx={{ fontSize: 12, fontWeight: 700, color: "text.primary" }}>
                              Full {provider === "googleAds" ? "ad group" : "ad set"} payload
                            </Typography>
                          </AccordionSummary>
                          <AccordionDetails>
                            <Box
                              component="pre"
                              sx={{
                                m: 0,
                                whiteSpace: "pre-wrap",
                                overflowWrap: "anywhere",
                                fontSize: 11.5,
                                fontFamily: "ui-monospace, monospace",
                                color: "#334155",
                              }}
                            >
                              {JSON.stringify(group, null, 2)}
                            </Box>
                          </AccordionDetails>
                        </Accordion>

                        <Stack direction="row" spacing={1} sx={{ mb: 1.5, alignItems: "center" }}>
                          <Typography sx={{ fontSize: 12, fontWeight: 700, color: "text.primary" }}>
                            Ads and creative
                          </Typography>
                          <Box
                            component="span"
                            sx={{
                              px: 0.75,
                              py: 0.25,
                              borderRadius: 1,
                              fontSize: 10,
                              fontWeight: 700,
                              bgcolor: "#F1F5F9",
                              color: "#475569",
                            }}
                          >
                            {adsLoaded[key] ? rows.length : "Not loaded"}
                          </Box>
                          {adsLoading === key && <CircularProgress size={14} />}
                        </Stack>

                        {adsErrors[key] && (
                          <Alert
                            severity="error"
                            sx={{ mb: 1.5, borderRadius: 1.5, fontSize: 12 }}
                            action={
                              <Button color="inherit" size="small" onClick={() => void loadAds(group)}>
                                Retry
                              </Button>
                            }
                          >
                            {adsErrors[key]}
                          </Alert>
                        )}

                        {adsLoaded[key] && rows.length === 0 && !adsErrors[key] && (
                          <EmptyState
                            title="No ads returned"
                            description={`No ads were returned for this ${
                              provider === "googleAds" ? "ad group" : "ad set"
                            }.`}
                          />
                        )}

                        <Stack spacing={2}>
                          {rows.map((ad, adIndex) => {
                            const creative = extractCreative(ad, campaign.provider);
                            const adId = stringValue(ad.id, ad.resourceName) ?? `ad-${adIndex}`;
                            const adStatus = stringValue(ad.status, ad.effective_status) ?? "Unknown";
                            const adTone = statusTone(adStatus);
                            const adType = stringValue(ad.type, ad.adType, ad.ad_type) ?? "Ad";
                            const creativeId = stringValue(
                              asRecord(ad.creative).id,
                              ad.creativeId,
                              ad.creative_id
                            );
                            const hasMedia = creative.images.length > 0 || creative.videos.length > 0;

                            return (
                              <Paper
                                key={adId}
                                variant="outlined"
                                sx={{
                                  overflow: "hidden",
                                  borderRadius: 2,
                                  borderColor: "#E2E8F0",
                                  transition: "box-shadow .2s, transform .2s",
                                  "&:hover": {
                                    boxShadow: "0 6px 20px rgba(15,23,42,.06)",
                                    transform: "translateY(-1px)",
                                  },
                                }}
                              >
                                <Box sx={{ p: { xs: 1.5, md: 2.25 } }}>
                                  <Box
                                    sx={{
                                      display: "flex",
                                      flexDirection: { xs: "column", sm: "row" },
                                      alignItems: { sm: "center" },
                                      justifyContent: "space-between",
                                      gap: 1.5,
                                    }}
                                  >
                                    <Box sx={{ minWidth: 0 }}>
                                      <Stack
                                        direction="row"
                                        spacing={1}
                                        useFlexGap
                                        sx={{ alignItems: "center", flexWrap: "wrap" }}
                                      >
                                        <Typography
                                          sx={{
                                            fontSize: 14,
                                            fontWeight: 800,
                                            color: "text.primary",
                                            overflowWrap: "anywhere",
                                          }}
                                        >
                                          {stringValue(ad.name) ?? `Ad ${adId}`}
                                        </Typography>
                                        <StatusPill tone={adTone.tone}>{adTone.label}</StatusPill>
                                        <Box
                                          component="span"
                                          sx={{
                                            px: 0.75,
                                            py: 0.25,
                                            borderRadius: 1,
                                            fontSize: 10,
                                            fontWeight: 700,
                                            bgcolor: "#F1F5F9",
                                            color: "#475569",
                                          }}
                                        >
                                          {adType.replace(/_/g, " ")}
                                        </Box>
                                      </Stack>
                                      <Typography sx={{ mt: 0.5, fontSize: 11, color: "text.secondary" }}>
                                        Ad ID: {adId}
                                        {creativeId ? ` · Creative ID: ${creativeId}` : ""}
                                      </Typography>
                                    </Box>

                                    <Stack
                                      direction="row"
                                      spacing={0.75}
                                      useFlexGap
                                      sx={{ flexWrap: "wrap", flexShrink: 0 }}
                                    >
                                      {creative.images.length > 0 && (
                                        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", px: 0.75, py: 0.25, borderRadius: 1, bgcolor: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                                          <ImageRoundedIcon sx={{ fontSize: 13, color: "#64748B" }} />
                                          <Typography sx={{ fontSize: 11, fontWeight: 600, color: "#475569", fontVariantNumeric: "tabular-nums" }}>
                                            {creative.images.length}
                                          </Typography>
                                        </Stack>
                                      )}
                                      {creative.videos.length > 0 && (
                                        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", px: 0.75, py: 0.25, borderRadius: 1, bgcolor: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                                          <VideocamRoundedIcon sx={{ fontSize: 13, color: "#64748B" }} />
                                          <Typography sx={{ fontSize: 11, fontWeight: 600, color: "#475569", fontVariantNumeric: "tabular-nums" }}>
                                            {creative.videos.length}
                                          </Typography>
                                        </Stack>
                                      )}
                                      {creative.textAssets.length > 0 && (
                                        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", px: 0.75, py: 0.25, borderRadius: 1, bgcolor: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                                          <TextFieldsRoundedIcon sx={{ fontSize: 13, color: "#64748B" }} />
                                          <Typography sx={{ fontSize: 11, fontWeight: 600, color: "#475569", fontVariantNumeric: "tabular-nums" }}>
                                            {creative.textAssets.length}
                                          </Typography>
                                        </Stack>
                                      )}
                                    </Stack>
                                  </Box>

                                  <Box
                                    sx={{
                                      display: "grid",
                                      gridTemplateColumns: {
                                        xs: "1fr",
                                        lg: "minmax(280px, 0.95fr) minmax(0, 1.35fr)",
                                      },
                                      gap: 2.5,
                                      mt: 2.5,
                                    }}
                                  >
                                    {/* Preview */}
                                    <Box
                                      sx={{
                                        minWidth: 0,
                                        p: 1.5,
                                        borderRadius: 2,
                                        bgcolor: "#F8FAFC",
                                        border: "1px solid #E2E8F0",
                                      }}
                                    >
                                      <Stack
                                        direction="row"
                                        sx={{
                                          mb: 1.25,
                                          alignItems: "center",
                                          justifyContent: "space-between",
                                        }}
                                      >
                                        <Typography
                                          sx={{
                                            fontSize: 10,
                                            fontWeight: 800,
                                            letterSpacing: "0.14em",
                                            textTransform: "uppercase",
                                            color: "text.secondary",
                                          }}
                                        >
                                          Creative preview
                                        </Typography>
                                        <Box
                                          component="span"
                                          sx={{
                                            px: 0.75,
                                            py: 0.25,
                                            borderRadius: 1,
                                            fontSize: 10,
                                            fontWeight: 700,
                                            bgcolor: hasMedia ? "#ECFDF5" : "#F1F5F9",
                                            color: hasMedia ? "#047857" : "#475569",
                                          }}
                                        >
                                          {hasMedia ? "Media attached" : "Copy preview"}
                                        </Box>
                                      </Stack>

                                      {campaign.provider === "metaAds" ? (
                                        <>
                                          <NativeProviderPreview
                                            provider="metaAds"
                                            backendUrl={backendUrl}
                                            getToken={getToken}
                                            resourceId={adId}
                                            metaFormat="MOBILE_FEED_STANDARD"
                                          />
                                          <Box sx={{ mt: 1.5 }}>
                                            <ProviderAdPreview
                                              provider="metaAds"
                                              pageName={campaign.name}
                                              primaryText={creative.body}
                                              headline={creative.headline}
                                              description={creative.description || ""}
                                              callToAction={creative.callToAction || ""}
                                              destinationUrl={creative.destination || ""}
                                              imageUrl={creative.images[0]?.url}
                                            />
                                          </Box>
                                        </>
                                      ) : (
                                        <ProviderAdPreview
                                          provider="googleAds"
                                          format={
                                            isPerformanceMax
                                              ? "PERFORMANCE_MAX"
                                              : /SEARCH/i.test(String(campaign.campaignType ?? ""))
                                                ? "SEARCH"
                                                : "DISPLAY"
                                          }
                                          businessName={campaign.name}
                                          finalUrl={creative.destination || ""}
                                          headlines={[creative.headline]}
                                          descriptions={[creative.body, creative.description || ""].filter(Boolean)}
                                          imageUrls={creative.images.map((image) => image.url)}
                                          callToAction={creative.callToAction || ""}
                                        />
                                      )}

                                      {campaign.provider === "googleAds" &&
                                        adType === "RESPONSIVE_SEARCH_AD" &&
                                        !hasMedia && (
                                          <Alert
                                            severity="info"
                                            sx={{
                                              mt: 1.5,
                                              borderRadius: 1.5,
                                              fontSize: 11.5,
                                              py: 0.5,
                                              bgcolor: "#F5F7FF",
                                              borderColor: "#C7D2FE",
                                            }}
                                          >
                                            Responsive Search Ads are text-first. This ad record
                                            returned headlines, descriptions and a final URL but
                                            no linked image/video resources.
                                          </Alert>
                                        )}
                                    </Box>

                                    {/* Copy + destination */}
                                    <Box
                                      sx={{
                                        minWidth: 0,
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: 1.5,
                                      }}
                                    >
                                      <Box>
                                        <Typography
                                          sx={{
                                            fontSize: 10,
                                            fontWeight: 800,
                                            letterSpacing: "0.12em",
                                            textTransform: "uppercase",
                                            color: "#4F46E5",
                                          }}
                                        >
                                          Ad copy
                                        </Typography>
                                        <Typography
                                          sx={{
                                            mt: 0.5,
                                            fontSize: 16,
                                            fontWeight: 800,
                                            letterSpacing: "-0.01em",
                                            color: "text.primary",
                                            overflowWrap: "anywhere",
                                          }}
                                        >
                                          {creative.headline}
                                        </Typography>
                                        <Typography
                                          sx={{
                                            mt: 1,
                                            fontSize: 13,
                                            color: "text.secondary",
                                            whiteSpace: "pre-wrap",
                                            lineHeight: 1.7,
                                          }}
                                        >
                                          {creative.body}
                                        </Typography>
                                        {creative.description && (
                                          <Typography
                                            sx={{
                                              mt: 1,
                                              fontSize: 13,
                                              color: "text.primary",
                                              lineHeight: 1.65,
                                            }}
                                          >
                                            {creative.description}
                                          </Typography>
                                        )}
                                      </Box>

                                      <Stack
                                        direction="row"
                                        spacing={0.75}
                                        useFlexGap
                                        sx={{ flexWrap: "wrap" }}
                                      >
                                        {creative.callToAction && (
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
                                        {creative.otherAssets.length > 0 && (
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
                                            {creative.otherAssets.length} other asset
                                            {creative.otherAssets.length === 1 ? "" : "s"}
                                          </Box>
                                        )}
                                      </Stack>

                                      {creative.destination && (
                                        <Box
                                          sx={{
                                            p: 1.5,
                                            borderRadius: 1.5,
                                            bgcolor: "#F8FAFC",
                                            border: "1px solid #E2E8F0",
                                            minWidth: 0,
                                          }}
                                        >
                                          <Typography
                                            sx={{
                                              fontSize: 10,
                                              fontWeight: 800,
                                              letterSpacing: "0.1em",
                                              textTransform: "uppercase",
                                              color: "text.secondary",
                                            }}
                                          >
                                            Destination URL
                                          </Typography>
                                          <Box
                                            component="a"
                                            href={creative.destination}
                                            target="_blank"
                                            rel="noreferrer"
                                            sx={{
                                              display: "flex",
                                              alignItems: "center",
                                              gap: 0.75,
                                              mt: 0.5,
                                              color: "#4F46E5",
                                              fontSize: 12,
                                              fontWeight: 700,
                                              overflowWrap: "anywhere",
                                              textDecoration: "none",
                                              "&:hover": { textDecoration: "underline" },
                                            }}
                                          >
                                            {creative.destination}
                                            <OpenInNewRoundedIcon
                                              sx={{ fontSize: 14, flexShrink: 0 }}
                                            />
                                          </Box>
                                        </Box>
                                      )}
                                    </Box>
                                  </Box>

                                  {creative.unresolvedAssets.length > 0 && (
                                    <Alert
                                      severity="warning"
                                      icon={<WarningAmberRoundedIcon fontSize="small" />}
                                      sx={{ mt: 2, borderRadius: 1.5, fontSize: 12 }}
                                    >
                                      {creative.unresolvedAssets.length} asset reference
                                      {creative.unresolvedAssets.length === 1 ? "" : "s"} were returned
                                      but could not be rendered as media.
                                    </Alert>
                                  )}

                                  <Accordion
                                    disableGutters
                                    elevation={0}
                                    sx={{
                                      mt: 2,
                                      borderTop: "1px solid #E2E8F0",
                                      "&:before": { display: "none" },
                                    }}
                                  >
                                    <AccordionSummary
                                      expandIcon={<ExpandMoreRoundedIcon />}
                                      sx={{ minHeight: 44 }}
                                    >
                                      <Box>
                                        <Typography
                                          sx={{ fontSize: 12, fontWeight: 700, color: "text.primary" }}
                                        >
                                          Technical details
                                        </Typography>
                                        <Typography sx={{ fontSize: 11, color: "text.secondary" }}>
                                          API path and raw provider payload
                                        </Typography>
                                      </Box>
                                    </AccordionSummary>
                                    <AccordionDetails>
                                      <Paper
                                        variant="outlined"
                                        sx={{
                                          p: 1.5,
                                          borderRadius: 1.5,
                                          bgcolor: "#F8FAFC",
                                          borderColor: "#E2E8F0",
                                        }}
                                      >
                                        <Typography
                                          sx={{
                                            fontSize: 10,
                                            fontWeight: 800,
                                            letterSpacing: "0.1em",
                                            textTransform: "uppercase",
                                            color: "text.secondary",
                                          }}
                                        >
                                          Request path
                                        </Typography>
                                        <Typography
                                          sx={{
                                            mt: 0.5,
                                            fontSize: 12,
                                            fontWeight: 700,
                                            fontFamily: "ui-monospace, monospace",
                                            color: "text.primary",
                                            overflowWrap: "anywhere",
                                          }}
                                        >
                                          {creative.apiPath}
                                        </Typography>
                                      </Paper>
                                      <Paper
                                        variant="outlined"
                                        sx={{
                                          p: 1.25,
                                          mt: 1.5,
                                          maxHeight: 420,
                                          overflow: "auto",
                                          bgcolor: "#F8FAFC",
                                          borderRadius: 1.5,
                                          borderColor: "#E2E8F0",
                                        }}
                                      >
                                        <Typography
                                          sx={{
                                            fontSize: 10,
                                            fontWeight: 800,
                                            letterSpacing: "0.1em",
                                            textTransform: "uppercase",
                                            color: "text.secondary",
                                          }}
                                        >
                                          Raw provider ad + resolved assets
                                        </Typography>
                                        <Box
                                          component="pre"
                                          sx={{
                                            m: 0,
                                            mt: 1,
                                            fontSize: 11,
                                            whiteSpace: "pre-wrap",
                                            overflowWrap: "anywhere",
                                            fontFamily: "ui-monospace, monospace",
                                            color: "#334155",
                                          }}
                                        >
                                          {JSON.stringify(
                                            { ad, resolvedCreativeAssets: creative.linkedAssets },
                                            null,
                                            2
                                          )}
                                        </Box>
                                      </Paper>
                                    </AccordionDetails>
                                  </Accordion>
                                </Box>
                              </Paper>
                            );
                          })}
                        </Stack>

                        {adsNext[key] && (
                          <Button
                            size="small"
                            onClick={() => void loadAds(group, adsNext[key] ?? undefined)}
                            disabled={adsLoading === key}
                            sx={{ mt: 1.5, textTransform: "none", fontWeight: 600 }}
                          >
                            Load more ads
                          </Button>
                        )}
                      </AccordionDetails>
                    </Accordion>
                  );
                })}
              </Stack>

              {groupsNext && (
                <Button
                  onClick={() => void loadGroups(groupsNext)}
                  disabled={groupsLoading}
                  sx={{ mt: 2, textTransform: "none", fontWeight: 600 }}
                >
                  {groupsLoading
                    ? "Loading…"
                    : `Load more ${
                        provider === "googleAds"
                          ? isPerformanceMax
                            ? "asset groups"
                            : "ad groups"
                          : "ad sets"
                      }`}
                </Button>
              )}
              {groupsLoading && groups.length > 0 && (
                <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: "center" }}>
                  <CircularProgress size={14} />
                  <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
                    {isPerformanceMax ? "Loading more asset groups…" : "Loading more groups…"}
                  </Typography>
                </Stack>
              )}
            </CardContent>
          </Card>

          <Typography sx={{ ...reveal(320), fontSize: 11, color: "text.secondary" }}>
            Provider data is read-only on this page. Metrics and available creative fields depend on
            the provider response and selected reporting period.
          </Typography>
        </Stack>
      </Box>
    </>
  );
}