"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  listAssets,
  type LibraryAsset,
} from "../../../lib/asset-library-api";
import { NativeProviderPreview, ProviderAdPreview } from "@/features/campaign-builder/provider-ad-preview";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";
const ASSET_PAGE_SIZE = 100;

type Filter = "ALL" | Provider;
type GoogleAdMetrics = {
  impressions: number;
  clicks: number;
  ctr: number;
  costMicros: string;
  conversions: number;
  conversionsValue: number;
};
type GoogleAd = {
  provider: "googleAds";
  accountId: string;
  id: string;
  name: string | null;
  type: string | null;
  campaignId: string | null;
  campaignName: string | null;
  campaignChannelType?: string | null;
  campaignStatus?: string | null;
  campaignPrimaryStatus?: string | null;
  campaignPrimaryStatusReasons?: string[];
  adGroupId: string | null;
  adGroupName: string | null;
  adGroupStatus?: string | null;
  adGroupPrimaryStatus?: string | null;
  adGroupPrimaryStatusReasons?: string[];
  status: string | null;
  primaryStatus: string | null;
  primaryStatusReasons?: string[];
  actionItems?: string[];
  reviewStatus?: string | null;
  policyTopics?: Array<{ topic: string | null; type: string | null; evidences?: unknown[]; constraints?: unknown[] }>;
  adStrength: string | null;
  approvalStatus: string | null;
  finalUrls: string[];
  headlines: string[];
  longHeadlines: string[];
  descriptions: string[];
  callToActions: string[];
  businessNames: string[];
  assetResourceNames: string[];
  /** Resolved by the Google Ads API backend from linked IMAGE assets. */
  imageUrls?: string[];
  creativeDetails: Record<string, unknown>;
  metrics: GoogleAdMetrics;
};
type MetaAd = {
  id: string;
  name?: string;
  status?: string;
  effective_status?: string;
  issues_info?: Array<Record<string, unknown>>;
  failed_delivery_checks?: Array<Record<string, unknown>>;
  adset_id?: string;
  campaign_id?: string;
  creative?: {
    id?: string;
    name?: string;
    title?: string;
    body?: string;
    call_to_action_type?: string;
    image_url?: string;
    thumbnail_url?: string;
    video_id?: string;
    link_url?: string;
    link_destination_display_url?: string;
    object_story_spec?: Record<string, unknown>;
    asset_feed_spec?: Record<string, unknown>;
    [key: string]: unknown;
  };
  [key: string]: unknown;
};
type GoogleAdsPage = {
  ads: GoogleAd[];
  count: number;
  nextPageToken: string | null;
  metricsDateRange: string;
};
type MetaAdsPage = {
  ads: MetaAd[];
  count: number;
  pagination: {
    hasNextPage: boolean;
    nextCursor: string | null;
    previousCursor: string | null;
  };
};
type MetaPreviewPlacement =
  | "MOBILE_FEED_STANDARD"
  | "DESKTOP_FEED_STANDARD"
  | "INSTAGRAM_STANDARD"
  | "INSTAGRAM_STORY"
  | "INSTAGRAM_REELS";
type MetaPreviewResponse = {
  previewType: "OFFICIAL_META_PREVIEW";
  previews: Array<{ body?: string; html?: string; [key: string]: unknown }>;
};
type GoogleMetricsDateRange =
  | "TODAY"
  | "YESTERDAY"
  | "LAST_7_DAYS"
  | "LAST_14_DAYS"
  | "LAST_30_DAYS"
  | "THIS_MONTH"
  | "LAST_MONTH";
type MetaInsightsDatePreset =
  | "today"
  | "yesterday"
  | "last_7d"
  | "last_14d"
  | "last_30d"
  | "this_month"
  | "last_month";
type MetaInsightsResponse = {
  currency?: string | null;
  timezone?: string | null;
  impressions: number | null;
  reach: number | null;
  frequency: number | null;
  clicks: number | null;
  inlineLinkClicks: number | null;
  ctr: number | null;
  spend: number | null;
  cpm: number | null;
  cpc: number | null;
  purchases: number | null;
  purchaseValue: number | null;
  purchaseRoas: number | null;
  datePreset: string;
};
type AdsMutationResponse = {
  message?: string;
  verifiedStatus?: string | null;
};
type CreateAdForm = {
  provider: Provider;
  campaignId: string;
  parentResourceId: string;
  name: string;
  pageId: string;
  metaFormat: "SINGLE_IMAGE" | "SINGLE_VIDEO";
  primaryText: string;
  headline: string;
  description: string;
  imageUrl: string;
  imageHash: string;
  videoId: string;
  videoThumbnailUrl: string;
  destinationUrl: string;
  callToAction: string;
  googleHeadlines: string;
  googleDescriptions: string;
  googleFinalUrl: string;
  googlePath1: string;
  googlePath2: string;
};
type CreateAdResponse = {
  success?: boolean;
  validateOnly?: boolean;
  partial?: boolean;
  idempotentReplay?: boolean;
  adId?: string;
  creativeId?: string;
  message?: string;
};
type CreateCampaignOption = { id: string; name: string };
type CreateParentOption = { id: string; name: string };
type CreateMetaPageOption = { id: string; name: string; tasks?: string[] };
type CachedAssets = { accountId: string; assets: LibraryAsset[] } | null;

function emptyCreateAdForm(provider: Provider): CreateAdForm {
  return {
    provider,
    campaignId: "",
    parentResourceId: "",
    name: "",
    pageId: "",
    metaFormat: "SINGLE_IMAGE",
    primaryText: "",
    headline: "",
    description: "",
    imageUrl: "",
    imageHash: "",
    videoId: "",
    videoThumbnailUrl: "",
    destinationUrl: "",
    callToAction: "LEARN_MORE",
    googleHeadlines: "",
    googleDescriptions: "",
    googleFinalUrl: "",
    googlePath1: "",
    googlePath2: "",
  };
}

type GooglePMaxCampaign = {
  id: string;
  name: string;
};

type GooglePMaxAssetGroup = {
  id: string;
  resourceName: string | null;
  name: string | null;
  status: string | null;
  primaryStatus: string | null;
  primaryStatusReasons: string[];
  adStrength: string | null;
  finalUrls: string[];
  path1: string | null;
  path2: string | null;
  campaignId: string;
  campaignName: string | null;
  campaignChannelType?: string | null;
  campaignStatus?: string | null;
  campaignPrimaryStatus?: string | null;
  campaignPrimaryStatusReasons?: string[];
};

type GooglePMaxAsset = {
  id: string | null;
  resourceName: string | null;
  assetGroupId: string;
  campaignId: string;
  fieldType: string | null;
  status: string | null;
  primaryStatus: string | null;
  primaryStatusReasons: string[];
  primaryStatusDetails: Array<{
    status: string | null;
    reason: string | null;
    offlineEvaluationErrorReasons: string[];
  }>;
  approvalStatus: string | null;
  reviewStatus: string | null;
  policyTopics: Array<{ topic: string | null; type: string | null; evidences?: unknown[]; constraints?: unknown[] }>;
  source: string | null;
  name: string | null;
  type: string | null;
  mediaUrl: string | null;
  thumbnailUrl: string | null;
  videoId: string | null;
  videoTitle: string | null;
  textContent: string | null;
  callToAction: string | null;
  mimeType: string | null;
  width: number | null;
  height: number | null;
  finalUrls: string[];
  details: Record<string, unknown>;
};

type GooglePMaxAssetGroupAssetsPage = {
  success?: boolean;
  assets: GooglePMaxAsset[];
  nextPageToken: string | null;
  message?: string;
};

type GooglePMaxAssetGroupsPage = {
  success?: boolean;
  assetGroups: GooglePMaxAssetGroup[];
  nextPageToken: string | null;
  message?: string;
};

type CampaignsApiResponse = {
  success?: boolean;
  message?: string;
  providers?: {
    googleAds?: {
      data?: unknown;
      campaigns?: unknown[];
      accountId?: string | null;
      success?: boolean;
    };
    metaAds?: {
      data?: unknown;
      campaigns?: unknown[];
      accountId?: string | null;
      success?: boolean;
    };
  };
  campaigns?: unknown[];
};

type GooglePMaxRaw = {
  campaign: GooglePMaxCampaign;
  assetGroup: GooglePMaxAssetGroup;
  asset: GooglePMaxAsset;
};
type ProviderConnection = {
  connected: boolean;
  accounts: unknown[];
  selectedAccountId: string | null;
};
type ConnectionsResponse = {
  providers?: {
    googleAds?: Partial<ProviderConnection>;
    metaAds?: Partial<ProviderConnection>;
  };
  message?: string;
};
type Cursors = { googleAds: string | null; metaAds: string | null };
type AdRecord = {
  provider: Provider;
  /** PMax rows are linked asset records, not provider-generated ad instances. */
  recordKind: "STANDARD_AD" | "PMAX_ASSET";
  id: string;
  name: string;
  status: string;
  primaryStatus?: string;
  campaign: string;
  hierarchy?: string;
  type: string;
  text: string[];
  urls: string[];
  imageUrls: string[];
  videoId?: string;
  assetGroupName?: string;
  assetGroupId?: string;
  assetFieldType?: string;
  cta?: string;
  raw: GoogleAd | MetaAd | GooglePMaxRaw;
};

const emptyConnection = (): ProviderConnection => ({
  connected: false,
  accounts: [],
  selectedAccountId: null,
});

const asText = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    const text = asText(value);
    if (text) return text;
  }
  return "";
}

function googleCampaignId(value: Record<string, unknown>): string {
  const directId = firstText(value.id, value.campaignId, value.campaign_id);
  if (/^\d+$/.test(directId)) return directId;

  const resourceName = firstText(value.resourceName, value.resource_name);
  const match = resourceName.match(/(?:^|\/)campaigns\/(\d+)$/);
  return match?.[1] || "";
}

const unique = (values: string[]): string[] =>
  [...new Set(values.map((value) => value.trim()).filter(Boolean))];

function providerName(provider: Provider): string {
  return provider === "googleAds" ? "Google Ads" : "Meta Ads";
}

function formatNumber(value?: number): string {
  return new Intl.NumberFormat().format(value || 0);
}

function moneyFromMicros(value?: string): string {
  const amount = Number(value || 0) / 1_000_000;
  return Number.isFinite(amount)
    ? amount.toLocaleString(undefined, {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 2,
      })
    : "—";
}

function validMediaUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

async function adsRequest<T>(path: string, token: string): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const payload = (await response.json().catch(() => ({}))) as T & {
    message?: string;
  };
  if (!response.ok) {
    throw new Error(payload.message || `Ads request failed (${response.status}).`);
  }
  return payload;
}

async function adsMutationRequest<T>(
  path: string,
  token: string,
  body: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const payload = (await response.json().catch(() => ({}))) as T & { message?: string };
  if (!response.ok) {
    throw new Error(payload.message || `Ad action failed (${response.status}).`);
  }
  return payload;
}

function fetchGoogleAds(
  token: string,
  accountId: string,
  pageToken?: string | null,
  metricsDateRange: GoogleMetricsDateRange = "LAST_30_DAYS",
): Promise<GoogleAdsPage> {
  const params = new URLSearchParams({
    accountId,
    metricsDateRange,
  });
  if (pageToken) params.set("pageToken", pageToken);
  return adsRequest(`/api/ads/google/ads?${params.toString()}`, token);
}

function fetchMetaAds(
  token: string,
  accountId: string,
  after?: string | null,
): Promise<MetaAdsPage> {
  const params = new URLSearchParams({ accountId, limit: "25" });
  if (after) params.set("after", after);
  return adsRequest(`/api/ads/meta/ads?${params.toString()}`, token);
}

/**
 * Read the selected Google account's campaigns and identify Performance Max.
 * The standard /google/ads endpoint is based on ad_group_ad and intentionally
 * cannot return PMax asset groups, so those are fetched through their own API.
 */
async function fetchGooglePMaxCampaigns(token: string): Promise<GooglePMaxCampaign[]> {
  const payload = await adsRequest<CampaignsApiResponse>("/api/campaigns", token);
  if (payload.success === false) {
    throw new Error(payload.message || "Unable to load Google Ads campaigns for Performance Max discovery.");
  }

  const provider = asRecord(payload.providers?.googleAds);
  const providerData = asRecord(provider.data);
  const rows = Array.isArray(providerData.campaigns)
    ? providerData.campaigns
    : Array.isArray(provider.campaigns)
      ? provider.campaigns
      : Array.isArray(payload.campaigns)
        ? payload.campaigns.filter((item) => firstText(asRecord(item).provider, asRecord(item).platform) === "googleAds")
        : [];

  const campaigns = rows.map((item) => {
    const raw = asRecord(item);
    const source = asRecord(raw.raw);
    const nestedCampaign = asRecord(source.campaign ?? raw.campaign);
    const id = googleCampaignId(raw) || googleCampaignId(nestedCampaign);
    const channelType = firstText(
      raw.channelType,
      raw.campaignType,
      raw.advertisingChannelType,
      raw.advertising_channel_type,
      nestedCampaign.advertisingChannelType,
      nestedCampaign.advertising_channel_type,
    ).toUpperCase();
    const name = firstText(raw.name, nestedCampaign.name) || `Performance Max campaign ${id}`;
    return { id, name, channelType };
  }).filter((item) => item.id && item.channelType.includes("PERFORMANCE_MAX"));

  return campaigns.map(({ id, name }) => ({ id, name }));
}

async function fetchAllGooglePMaxAssetGroups(
  token: string,
  campaignId: string,
): Promise<GooglePMaxAssetGroup[]> {
  const rows: GooglePMaxAssetGroup[] = [];
  let pageToken: string | null = null;
  let page = 0;

  do {
    const params = new URLSearchParams();
    if (pageToken) params.set("pageToken", pageToken);
    const queryString = params.toString();
    const query = queryString ? `?${queryString}` : "";
    const result = await adsRequest<GooglePMaxAssetGroupsPage>(
      `/api/ads/google/campaigns/${encodeURIComponent(campaignId)}/asset-groups${query}`,
      token,
    );
    if (result.success === false) {
      throw new Error(result.message || `Unable to load asset groups for Performance Max campaign ${campaignId}.`);
    }
    rows.push(...(Array.isArray(result.assetGroups) ? result.assetGroups : []));
    pageToken = result.nextPageToken || null;
    page += 1;
  } while (pageToken && page < 100);

  if (pageToken) {
    throw new Error(`Performance Max asset-group pagination exceeded the safety limit for campaign ${campaignId}.`);
  }
  return rows;
}

async function fetchAllGooglePMaxAssets(
  token: string,
  campaignId: string,
  assetGroupId: string,
): Promise<GooglePMaxAsset[]> {
  const rows: GooglePMaxAsset[] = [];
  let pageToken: string | null = null;
  let page = 0;

  do {
    const params = new URLSearchParams({ campaignId });
    if (pageToken) params.set("pageToken", pageToken);
    const result = await adsRequest<GooglePMaxAssetGroupAssetsPage>(
      `/api/ads/google/asset-groups/${encodeURIComponent(assetGroupId)}/assets?${params.toString()}`,
      token,
    );
    if (result.success === false) {
      throw new Error(result.message || `Unable to load assets for Performance Max asset group ${assetGroupId}.`);
    }
    rows.push(...(Array.isArray(result.assets) ? result.assets : []));
    pageToken = result.nextPageToken || null;
    page += 1;
  } while (pageToken && page < 100);

  if (pageToken) {
    throw new Error(`Performance Max asset pagination exceeded the safety limit for asset group ${assetGroupId}.`);
  }
  return rows;
}

async function mapInBatches<T, R>(
  items: T[],
  batchSize: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let index = 0; index < items.length; index += batchSize) {
    const batch = await Promise.all(items.slice(index, index + batchSize).map(mapper));
    results.push(...batch);
  }
  return results;
}

function providerReasonLabel(value: string): string {
  return value
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^\w/, (char) => char.toUpperCase());
}

function isUninformativeReason(value: string): boolean {
  return !value.trim() || ["UNKNOWN", "UNSPECIFIED", "UNRECOGNIZED"].includes(value.trim().toUpperCase());
}

function describeProviderValue(value: unknown, depth = 0): string[] {
  if (value === null || value === undefined || depth > 3) return [];
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    const text = String(value).trim();
    return text ? [text] : [];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item) => describeProviderValue(item, depth + 1)).slice(0, 12);
  }
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .flatMap(([key, child]) => {
        const label = providerReasonLabel(key);
        return describeProviderValue(child, depth + 1).map((part) => `${label}: ${part}`);
      })
      .slice(0, 12);
  }
  return [];
}

function googlePolicyTopicMessages(
  topics: Array<{ topic: string | null; type: string | null; evidences?: unknown[]; constraints?: unknown[] }> = [],
): string[] {
  const messages: string[] = [];
  for (const policy of topics) {
    const topic = asText(policy.topic);
    const type = asText(policy.type);
    if (topic || type) {
      messages.push(`Policy finding: ${[topic, type ? providerReasonLabel(type) : ""].filter(Boolean).join(" · ")}`);
    }
    for (const evidence of policy.evidences || []) {
      const details = describeProviderValue(evidence);
      if (details.length) messages.push(`Policy evidence: ${details.join(" · ")}`);
    }
    for (const constraint of policy.constraints || []) {
      const details = describeProviderValue(constraint);
      if (details.length) messages.push(`Serving constraint: ${details.join(" · ")}`);
    }
  }
  return unique(messages);
}

function googleAssetLinkDiagnostics(asset: GooglePMaxAsset, group: GooglePMaxAssetGroup): string[] {
  const messages: string[] = [];
  for (const reason of asset.primaryStatusReasons || []) {
    if (!isUninformativeReason(reason)) messages.push(`Asset: ${providerReasonLabel(reason)}`);
  }
  for (const detail of asset.primaryStatusDetails || []) {
    if (detail.reason && !isUninformativeReason(detail.reason)) messages.push(`Asset detail: ${providerReasonLabel(detail.reason)}`);
    for (const evaluationReason of detail.offlineEvaluationErrorReasons || []) {
      if (!isUninformativeReason(evaluationReason)) messages.push(`Review detail: ${providerReasonLabel(evaluationReason)}`);
    }
  }
  messages.push(...googlePolicyTopicMessages(asset.policyTopics || []));
  for (const reason of group.primaryStatusReasons || []) {
    if (!isUninformativeReason(reason)) messages.push(`Asset group: ${providerReasonLabel(reason)}`);
  }
  for (const reason of group.campaignPrimaryStatusReasons || []) {
    if (!isUninformativeReason(reason)) messages.push(`Campaign: ${providerReasonLabel(reason)}`);
  }
  const uniqueMessages = unique(messages);
  if (uniqueMessages.length) return uniqueMessages;

  const servingStatus = `${asset.primaryStatus || ""} ${group.primaryStatus || ""} ${group.campaignPrimaryStatus || ""}`.toUpperCase();
  if (/NOT_ELIGIBLE|DISAPPROVED|LIMITED|PENDING|WITH_ISSUES/.test(servingStatus)) {
    return ["The provider returned a restricted or pending status but did not include a specific explanation in this response."];
  }
  return [];
}

function metaIssueMessages(ad: MetaAd): string[] {
  const messages: string[] = [];
  const issueGroups: Array<{ label: string; values: unknown[] }> = [
    { label: "Meta issue", values: Array.isArray(ad.issues_info) ? ad.issues_info : [] },
    { label: "Delivery check", values: Array.isArray(ad.failed_delivery_checks) ? ad.failed_delivery_checks : [] },
  ];

  for (const group of issueGroups) {
    for (const value of group.values) {
      const issue = asRecord(value);
      const level = firstText(issue.level, issue.object_level);
      const summary = firstText(issue.error_summary, issue.summary, issue.title, issue.name);
      const message = firstText(issue.error_message, issue.message, issue.description, issue.details);
      const additional = firstText(issue.additional_info, issue.additionalInfo);
      const code = firstText(issue.error_code, issue.code);
      const issueType = firstText(issue.error_type, issue.type);
      const checkName = firstText(issue.check_name);
      const mid = firstText(issue.mid);
      const parts = [
        level ? `${providerReasonLabel(level)} level` : "",
        checkName ? `Check: ${providerReasonLabel(checkName)}` : "",
        issueType ? `Type: ${providerReasonLabel(issueType)}` : "",
        summary,
        message && message !== summary ? message : "",
        code ? `Code ${code}` : "",
        additional,
        mid ? `Reference ${mid}` : "",
      ].filter(Boolean);
      if (parts.length) messages.push(`${group.label}: ${parts.join(" — ")}`);
      else {
        const fallback = describeProviderValue(issue);
        if (fallback.length) messages.push(`${group.label}: ${fallback.join(" · ")}`);
      }
    }
  }

  const status = firstText(ad.effective_status, ad.status).toUpperCase();
  if (!messages.length && /DISAPPROVED|WITH_ISSUES|PENDING_REVIEW|IN_PROCESS|PENDING_BILLING_INFO/.test(status)) {
    messages.push(`Meta reports ${providerReasonLabel(status)} but did not return detailed issue information for this ad.`);
  }
  return unique(messages);
}

function diagnosticsForRecord(record: AdRecord): string[] {
  if (record.recordKind === "PMAX_ASSET") {
    const raw = record.raw as GooglePMaxRaw;
    return googleAssetLinkDiagnostics(raw.asset, raw.assetGroup);
  }

  if (record.provider === "googleAds") {
    const ad = record.raw as GoogleAd;
    const messages: string[] = [];
    for (const reason of ad.primaryStatusReasons || []) {
      if (!isUninformativeReason(reason)) messages.push(`Ad: ${providerReasonLabel(reason)}`);
    }
    for (const reason of ad.adGroupPrimaryStatusReasons || []) {
      if (!isUninformativeReason(reason)) messages.push(`Ad group: ${providerReasonLabel(reason)}`);
    }
    for (const reason of ad.campaignPrimaryStatusReasons || []) {
      if (!isUninformativeReason(reason)) messages.push(`Campaign: ${providerReasonLabel(reason)}`);
    }
    messages.push(...googlePolicyTopicMessages(ad.policyTopics || []));
    if (ad.approvalStatus && /DISAPPROVED|APPROVED_LIMITED|AREA_OF_INTEREST_ONLY/.test(ad.approvalStatus.toUpperCase())) {
      messages.push(`Policy approval: ${providerReasonLabel(ad.approvalStatus)}`);
    }
    if (ad.reviewStatus && /REVIEW_IN_PROGRESS|UNDER_APPEAL/.test(ad.reviewStatus.toUpperCase())) {
      messages.push(`Policy review: ${providerReasonLabel(ad.reviewStatus)}`);
    }

    const parentStatuses = [
      ad.adGroupStatus ? `Ad group status: ${providerReasonLabel(ad.adGroupStatus)}` : "",
      ad.campaignStatus ? `Campaign status: ${providerReasonLabel(ad.campaignStatus)}` : "",
    ].filter((value) => /PAUSED|REMOVED|PENDING|ENDED|SUSPENDED|MISCONFIGURED/.test(value.toUpperCase()));
    messages.push(...parentStatuses);

    const blockedStatus = `${ad.primaryStatus || ""} ${ad.approvalStatus || ""} ${ad.adGroupPrimaryStatus || ""} ${ad.campaignPrimaryStatus || ""}`.toUpperCase();
    if (!messages.length && /NOT_ELIGIBLE|DISAPPROVED|LIMITED|PENDING|WITH_ISSUES/.test(blockedStatus)) {
      messages.push("Google Ads returned a restricted or pending status but did not include a specific explanation in this response.");
    }
    return unique(messages);
  }

  return metaIssueMessages(record.raw as MetaAd);
}

function recordNeedsAttention(record: AdRecord): boolean {
  const status = `${record.status} ${record.primaryStatus || ""}`.toUpperCase();
  return diagnosticsForRecord(record).length > 0 || /NOT_ELIGIBLE|DISAPPROVED|LIMITED|PENDING_REVIEW|WITH_ISSUES|IN_PROCESS|FAILED|BLOCKED/.test(status);
}

function googlePMaxAssetRecord(
  campaign: GooglePMaxCampaign,
  group: GooglePMaxAssetGroup,
  asset: GooglePMaxAsset,
  index: number,
): AdRecord {
  const fieldType = asText(asset.fieldType) || "ASSET";
  const assetType = asText(asset.type) || "UNKNOWN";
  const assetKey = asText(asset.id) || asText(asset.resourceName) || `asset-${index + 1}`;
  const mediaUrl = validMediaUrl(asset.mediaUrl);
  const thumbnailUrl = validMediaUrl(asset.thumbnailUrl);
  const videoId = asText(asset.videoId) || undefined;
  const textContent = asText(asset.textContent);
  const videoTitle = asText(asset.videoTitle);
  const callToAction = asText(asset.callToAction);

  return {
    provider: "googleAds",
    recordKind: "PMAX_ASSET",
    id: `pmax:${campaign.id}:${group.id}:${assetKey}:${index}`,
    name: firstText(asset.name, videoTitle, textContent) || `${fieldType.replace(/_/g, " ")} asset`,
    status: firstText(asset.primaryStatus, asset.status) || "UNKNOWN",
    primaryStatus: asText(asset.primaryStatus) || undefined,
    campaign: campaign.name,
    type: `Performance Max · ${fieldType.replace(/_/g, " ")} · ${assetType.replace(/_/g, " ")}`,
    text: unique([textContent, videoTitle, callToAction]),
    urls: Array.isArray(asset.finalUrls) ? asset.finalUrls.filter((url) => Boolean(validMediaUrl(url))) : [],
    imageUrls: unique([mediaUrl || "", thumbnailUrl || ""]),
    videoId,
    assetGroupName: asText(group.name) || `Asset group ${group.id}`,
    assetGroupId: group.id,
    assetFieldType: fieldType,
    cta: callToAction || undefined,
    raw: { campaign, assetGroup: group, asset },
  };
}

/** Load every linked PMax asset for the connected account, with bounded concurrency. */
async function fetchGooglePMaxRecords(token: string): Promise<AdRecord[]> {
  const campaigns = await fetchGooglePMaxCampaigns(token);
  if (!campaigns.length) return [];

  const groupsByCampaign = await Promise.all(
    campaigns.map(async (campaign) => ({
      campaign,
      groups: await fetchAllGooglePMaxAssetGroups(token, campaign.id),
    })),
  );

  const tasks = groupsByCampaign.flatMap(({ campaign, groups }) =>
    groups.map((group) => ({ campaign, group })),
  );

  const assetsByGroup = await mapInBatches(tasks, 4, async ({ campaign, group }) => ({
    campaign,
    group,
    assets: await fetchAllGooglePMaxAssets(token, campaign.id, group.id),
  }));

  return assetsByGroup.flatMap(({ campaign, group, assets }) =>
    assets.map((asset, index) => googlePMaxAssetRecord(campaign, group, asset, index)),
  );
}

/** Read already-synchronized creative/media records from the Asset Library. */
function normalizeLibraryAccountId(provider: Provider, accountId: string): string {
  if (provider === "googleAds") {
    // Google stores the account reference as customers/{id} in connections,
    // while synchronized Asset Library records use the numeric customer ID.
    return accountId.trim().replace(/^customers\//i, "").replace(/-/g, "");
  }
  const numericId = accountId.trim().replace(/^act_/i, "");
  return `act_${numericId}`;
}

async function getAllProviderAssets(
  token: string,
  provider: Provider,
  accountId: string,
): Promise<LibraryAsset[]> {
  const libraryAccountId = normalizeLibraryAccountId(provider, accountId);
  const first = await listAssets(token, {
    page: 1,
    pageSize: ASSET_PAGE_SIZE,
    provider,
    providerAccountId: libraryAccountId,
  });
  const allAssets = [...first.assets];
  if (first.pagination.totalPages <= 1) return allAssets;

  const remaining = await Promise.all(
    Array.from({ length: first.pagination.totalPages - 1 }, (_, index) =>
      listAssets(token, {
        page: index + 2,
        pageSize: ASSET_PAGE_SIZE,
        provider,
        providerAccountId: libraryAccountId,
      }),
    ),
  );
  for (const page of remaining) allAssets.push(...page.assets);
  return allAssets;
}

function imageUrlsFromLibraryAsset(asset: LibraryAsset): string[] {
  const providerAsset = asset.providerAsset;
  const urls: string[] = [];

  if (asset.kind === "IMAGE" || asset.kind === "LOGO") {
    const imageUrl = validMediaUrl(providerAsset?.mediaUrl);
    const thumbnail = validMediaUrl(providerAsset?.thumbnailUrl);
    if (imageUrl) urls.push(imageUrl);
    if (thumbnail) urls.push(thumbnail);
  }

  for (const media of asset.providerCreative?.media ?? []) {
    if (media.kind !== "IMAGE") continue;
    const mediaUrl = validMediaUrl(media.mediaUrl);
    const thumbnail = validMediaUrl(media.thumbnailUrl);
    if (mediaUrl) urls.push(mediaUrl);
    if (thumbnail) urls.push(thumbnail);
  }

  for (const card of asset.providerCreative?.carouselCards ?? []) {
    const imageUrl = validMediaUrl(card.imageUrl);
    const thumbnail = validMediaUrl(card.thumbnailUrl);
    if (imageUrl) urls.push(imageUrl);
    if (thumbnail) urls.push(thumbnail);
  }

  return unique(urls);
}

function buildGoogleImageMap(assets: LibraryAsset[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const asset of assets) {
    const resourceName = asText(asset.providerAsset?.resourceName);
    if (!resourceName) continue;
    const urls = imageUrlsFromLibraryAsset(asset);
    if (urls.length) map.set(resourceName, urls);
  }
  return map;
}

type MetaAssetIndex = {
  creativesById: Map<string, LibraryAsset>;
  imagesByHash: Map<string, string[]>;
  videoThumbnailsById: Map<string, string[]>;
};

function buildMetaAssetIndex(assets: LibraryAsset[]): MetaAssetIndex {
  const creativesById = new Map<string, LibraryAsset>();
  const imagesByHash = new Map<string, string[]>();
  const videoThumbnailsById = new Map<string, string[]>();

  for (const asset of assets) {
    const providerAsset = asset.providerAsset;
    if (providerAsset?.provider !== "metaAds") continue;

    const creativeId = asText(providerAsset.creativeId) || asText(providerAsset.assetId);
    if (creativeId && (asset.kind === "CREATIVE" || providerAsset.creativeId)) {
      creativesById.set(creativeId, asset);
    }

    const imageHash = asText(providerAsset.imageHash);
    if (imageHash) {
      const urls = imageUrlsFromLibraryAsset(asset);
      if (urls.length) imagesByHash.set(imageHash, urls);
    }

    const videoId = asText(providerAsset.videoId);
    if (videoId) {
      const thumbnails = unique([
        validMediaUrl(providerAsset.thumbnailUrl) || "",
        validMediaUrl(providerAsset.mediaUrl) || "",
      ]);
      if (thumbnails.length) videoThumbnailsById.set(videoId, thumbnails);
    }
  }

  return { creativesById, imagesByHash, videoThumbnailsById };
}

/** Pull image/preview URL fields directly from Google's nested ad-format payload. */
function collectGoogleCreativeImageUrls(value: unknown): string[] {
  const urls: string[] = [];
  const visited = new Set<object>();
  const visit = (current: unknown): void => {
    if (!current || typeof current !== "object") return;
    if (visited.has(current as object)) return;
    visited.add(current as object);
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    for (const [key, child] of Object.entries(current as Record<string, unknown>)) {
      if (
        typeof child === "string" &&
        /(image|thumbnail|preview).*url|url.*(image|thumbnail|preview)/i.test(key)
      ) {
        const url = validMediaUrl(child);
        if (url) urls.push(url);
      } else {
        visit(child);
      }
    }
  };
  visit(value);
  return unique(urls);
}

function googleRecord(ad: GoogleAd, imageMap: Map<string, string[]>): AdRecord {
  const linkedImages = (ad.assetResourceNames || []).flatMap(
    (resourceName) => imageMap.get(resourceName) || [],
  );
  const directImages = collectGoogleCreativeImageUrls(ad.creativeDetails);

  return {
    provider: "googleAds",
    recordKind: "STANDARD_AD",
    id: ad.id,
    name: ad.name || `Google Ad ${ad.id}`,
    // Prefer Google's serving diagnosis over the advertiser-controlled
    // ENABLED/PAUSED flag so an enabled-but-ineligible ad is not shown green.
    status: ad.primaryStatus || ad.status || "UNKNOWN",
    primaryStatus: ad.primaryStatus || undefined,
    campaign: ad.campaignName || ad.campaignId || "Campaign unavailable",
    hierarchy: ad.adGroupName || ad.adGroupId || undefined,
    type: (ad.type || "Ad").replace(/_/g, " "),
    text: unique([
      ...(ad.headlines || []),
      ...(ad.longHeadlines || []),
      ...(ad.descriptions || []),
    ]),
    urls: ad.finalUrls || [],
    imageUrls: unique([
      ...(ad.imageUrls || []).map((url) => validMediaUrl(url) || ""),
      ...linkedImages,
      ...directImages,
    ]),
    cta: ad.callToActions?.[0],
    raw: ad,
  };
}

function collectMetaDirectImageUrls(creative: NonNullable<MetaAd["creative"]>): string[] {
  const urls: string[] = [];
  const add = (value: unknown) => {
    const url = validMediaUrl(value);
    if (url) urls.push(url);
  };

  add(creative.image_url);
  add(creative.thumbnail_url);

  const story = creative.object_story_spec || {};
  const storyRecord = story as Record<string, unknown>;
  for (const key of ["link_data", "photo_data", "video_data", "template_data"]) {
    const section = storyRecord[key];
    if (!section || typeof section !== "object") continue;
    const item = section as Record<string, unknown>;
    add(item.image_url);
    add(item.picture);
    const children = item.child_attachments;
    if (Array.isArray(children)) {
      for (const child of children) {
        if (child && typeof child === "object") {
          const card = child as Record<string, unknown>;
          add(card.picture);
          add(card.image_url);
          add(card.thumbnail_url);
        }
      }
    }
  }

  const feedSpec = (creative.asset_feed_spec || {}) as Record<string, unknown>;
  if (Array.isArray(feedSpec.images)) {
    for (const item of feedSpec.images) {
      if (item && typeof item === "object") {
        const image = item as Record<string, unknown>;
        add(image.url);
        add(image.url_128);
      }
    }
  }
  return unique(urls);
}

function metaRecord(ad: MetaAd, assetIndex: MetaAssetIndex): AdRecord {
  const creative = ad.creative || {};
  const creativeId = asText(creative.id);
  const libraryCreative = creativeId ? assetIndex.creativesById.get(creativeId) : undefined;
  const libraryContent = libraryCreative?.providerCreative;
  const story = (creative.object_story_spec || {}) as Record<string, unknown>;
  const linkData = (story.link_data || {}) as Record<string, unknown>;
  const videoData = (story.video_data || {}) as Record<string, unknown>;

  const text = unique([
    ...(libraryContent?.primaryTexts || []),
    ...(libraryContent?.headlines || []),
    ...(libraryContent?.descriptions || []),
    asText(creative.body),
    asText(creative.title),
    asText(linkData.message),
    asText(linkData.name),
    asText(videoData.message),
    asText(videoData.title),
  ]);

  const linkedImages = libraryCreative
    ? [
        ...imageUrlsFromLibraryAsset(libraryCreative),
        ...(libraryContent?.media || []).flatMap((media) => {
          if (media.kind === "IMAGE" && media.imageHash) {
            return assetIndex.imagesByHash.get(media.imageHash) || [];
          }
          if (media.kind === "VIDEO" && media.videoId) {
            return assetIndex.videoThumbnailsById.get(media.videoId) || [];
          }
          return [];
        }),
      ]
    : [];
  const directImages = collectMetaDirectImageUrls(creative);
  const imageUrls = unique([
    ...linkedImages,
    ...directImages,
    validMediaUrl(libraryCreative?.providerAsset?.thumbnailUrl) || "",
  ]);
  const url =
    asText(creative.link_url) ||
    asText(linkData.link) ||
    asText(creative.link_destination_display_url) ||
    libraryContent?.finalUrls?.[0] ||
    "";

  return {
    provider: "metaAds",
    recordKind: "STANDARD_AD",
    id: ad.id,
    name: ad.name || `Meta Ad ${ad.id}`,
    status: ad.effective_status || ad.status || "UNKNOWN",
    campaign: asText(ad.campaign_name) || ad.campaign_id || "Campaign unavailable",
    hierarchy: asText(ad.adset_name) || asText(ad.adset_id) || undefined,
    type: asText(libraryContent?.creativeType).replace(/_/g, " ") || "Meta creative",
    text,
    urls: url ? [url] : [],
    imageUrls,
    cta: asText(libraryContent?.callToAction) || asText(creative.call_to_action_type) || undefined,
    raw: ad,
  };
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 p-3">
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-1 break-words text-xs text-slate-700">{value}</p>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] text-slate-400">{label}</p>
      <p className="text-xs font-bold text-slate-800">{value}</p>
    </div>
  );
}

function AdImages({ urls, alt, videoId }: { urls: string[]; alt: string; videoId?: string }) {
  const validVideoId = videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : null;
  if (!urls.length && validVideoId) {
    return (
      <div className="bg-slate-50 p-2">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(validVideoId)}`}
          title={`${alt} video creative`}
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="aspect-video w-full rounded-lg border-0 bg-black"
        />
      </div>
    );
  }
  if (!urls.length) {
    return (
      <div className="flex min-h-36 items-center justify-center bg-slate-50 p-5 text-center">
        <div className="max-w-sm">
          <span className="text-3xl text-slate-300">▧</span>
          <p className="mt-2 text-xs text-slate-500">No linked image or video preview was returned for this creative.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-h-36 grid-cols-2 gap-1 bg-slate-50 p-1">
      {urls.slice(0, 4).map((url, index) => (
        <img
          key={`${index}-${url}`}
          src={url}
          alt={`${alt} creative ${index + 1}`}
          loading="lazy"
          className={`max-h-48 min-h-32 w-full bg-white object-contain ${urls.length === 1 ? "col-span-2" : ""}`}
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      ))}
      {urls.length > 4 && (
        <div className="col-span-2 px-2 py-1 text-center text-[10px] text-slate-500">
          +{urls.length - 4} more creative images
        </div>
      )}
    </div>
  );
}

export default function AdManagementPage() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [connections, setConnections] = useState({
    googleAds: emptyConnection(),
    metaAds: emptyConnection(),
  });
  const [ads, setAds] = useState<AdRecord[]>([]);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [campaignFilter, setCampaignFilter] = useState("ALL");
  const [hierarchyFilter, setHierarchyFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [googleMetricsDateRange, setGoogleMetricsDateRange] = useState<GoogleMetricsDateRange>("LAST_30_DAYS");
  const [metaInsightsDatePreset, setMetaInsightsDatePreset] = useState<MetaInsightsDatePreset>("last_30d");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState<Provider | null>(null);
  const [cursors, setCursors] = useState<Cursors>({ googleAds: null, metaAds: null });
  const [hasMore, setHasMore] = useState({ googleAds: false, metaAds: false });
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdRecord | null>(null);
  const [createAdOpen, setCreateAdOpen] = useState(false);
  const [createAdForm, setCreateAdForm] = useState<CreateAdForm>(() => emptyCreateAdForm("googleAds"));
  const [createAdStage, setCreateAdStage] = useState<"EDIT" | "REVIEW" | "PARTIAL" | "DONE">("EDIT");
  const [createAdBusy, setCreateAdBusy] = useState(false);
  const [createAdFeedback, setCreateAdFeedback] = useState<string | null>(null);
  const [createAdError, setCreateAdError] = useState<string | null>(null);
  const [createAdIdempotencyKey, setCreateAdIdempotencyKey] = useState<string | null>(null);
  const [createCampaignOptionsByProvider, setCreateCampaignOptionsByProvider] = useState<Record<Provider, CreateCampaignOption[]>>({
    googleAds: [],
    metaAds: [],
  });
  const [createCampaignsLoading, setCreateCampaignsLoading] = useState(false);
  const [createParentOptions, setCreateParentOptions] = useState<CreateParentOption[]>([]);
  const [createParentsLoading, setCreateParentsLoading] = useState(false);
  const [createMetaPages, setCreateMetaPages] = useState<CreateMetaPageOption[]>([]);
  const [createMetaPagesLoading, setCreateMetaPagesLoading] = useState(false);
  const [actioningAdId, setActioningAdId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [previewPlacement, setPreviewPlacement] = useState<MetaPreviewPlacement>("MOBILE_FEED_STANDARD");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [metaPreview, setMetaPreview] = useState<MetaPreviewResponse | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [metaInsights, setMetaInsights] = useState<MetaInsightsResponse | null>(null);
  const assetCacheRef = useRef<{ googleAds: CachedAssets; metaAds: CachedAssets }>({
    googleAds: null,
    metaAds: null,
  });
  const requestId = useRef(0);

  const getAccessToken = useCallback(async () => {
    const token = await getToken();
    if (!token) throw new Error("Your session has expired. Please sign in again.");
    return token;
  }, [getToken]);

  const loadInitial = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    setAds([]);
    setCursors({ googleAds: null, metaAds: null });
    setHasMore({ googleAds: false, metaAds: false });
    assetCacheRef.current = { googleAds: null, metaAds: null };
    setMetaPreview(null);
    setMetaInsights(null);

    try {
      const token = await getAccessToken();
      const response = await fetch(`${API_BASE_URL}/api/connections/me`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const connectionData = (await response.json()) as ConnectionsResponse;
      if (!response.ok) {
        throw new Error(connectionData.message || "Unable to load connected advertising accounts.");
      }

      const normalize = (provider?: Partial<ProviderConnection>): ProviderConnection => ({
        connected: Boolean(provider?.connected),
        accounts: Array.isArray(provider?.accounts) ? provider.accounts : [],
        selectedAccountId:
          typeof provider?.selectedAccountId === "string" ? provider.selectedAccountId : null,
      });
      const nextConnections = {
        googleAds: normalize(connectionData.providers?.googleAds),
        metaAds: normalize(connectionData.providers?.metaAds),
      };
      if (id !== requestId.current) return;
      setConnections(nextConnections);

      const [googleAdsResult, metaAdsResult, googleAssetsResult, metaAssetsResult, googlePMaxResult] =
        await Promise.allSettled([
          nextConnections.googleAds.connected && nextConnections.googleAds.selectedAccountId
            ? fetchGoogleAds(token, nextConnections.googleAds.selectedAccountId, null, googleMetricsDateRange)
            : Promise.resolve(null),
          nextConnections.metaAds.connected && nextConnections.metaAds.selectedAccountId
            ? fetchMetaAds(token, nextConnections.metaAds.selectedAccountId)
            : Promise.resolve(null),
          nextConnections.googleAds.connected && nextConnections.googleAds.selectedAccountId
            ? getAllProviderAssets(token, "googleAds", nextConnections.googleAds.selectedAccountId)
            : Promise.resolve([] as LibraryAsset[]),
          nextConnections.metaAds.connected && nextConnections.metaAds.selectedAccountId
            ? getAllProviderAssets(token, "metaAds", nextConnections.metaAds.selectedAccountId)
            : Promise.resolve([] as LibraryAsset[]),
          nextConnections.googleAds.connected && nextConnections.googleAds.selectedAccountId
            ? fetchGooglePMaxRecords(token)
            : Promise.resolve([] as AdRecord[]),
        ]);

      if (id !== requestId.current) return;

      const messages: string[] = [];
      const googleAds = googleAdsResult.status === "fulfilled" ? googleAdsResult.value : null;
      const metaAds = metaAdsResult.status === "fulfilled" ? metaAdsResult.value : null;
      const googleAssets = googleAssetsResult.status === "fulfilled" ? googleAssetsResult.value : [];
      const metaAssets = metaAssetsResult.status === "fulfilled" ? metaAssetsResult.value : [];
      const googlePMaxRecords = googlePMaxResult.status === "fulfilled" ? googlePMaxResult.value : [];

      if (googleAdsResult.status === "rejected") {
        messages.push(`Google Ads: ${googleAdsResult.reason instanceof Error ? googleAdsResult.reason.message : "Unable to load ads."}`);
      }
      if (metaAdsResult.status === "rejected") {
        messages.push(`Meta Ads: ${metaAdsResult.reason instanceof Error ? metaAdsResult.reason.message : "Unable to load ads."}`);
      }
      if (googleAssetsResult.status === "rejected") {
        messages.push(`Google creative images could not be resolved from Asset Library: ${googleAssetsResult.reason instanceof Error ? googleAssetsResult.reason.message : "asset lookup failed."}`);
      }
      if (metaAssetsResult.status === "rejected") {
        messages.push(`Meta creative images could not be resolved from Asset Library: ${metaAssetsResult.reason instanceof Error ? metaAssetsResult.reason.message : "asset lookup failed."}`);
      }
      if (googlePMaxResult.status === "rejected") {
        messages.push(`Google Performance Max assets could not be loaded: ${googlePMaxResult.reason instanceof Error ? googlePMaxResult.reason.message : "asset-group lookup failed."}`);
      }

      assetCacheRef.current = {
        googleAds: nextConnections.googleAds.selectedAccountId
          ? { accountId: nextConnections.googleAds.selectedAccountId, assets: googleAssets }
          : null,
        metaAds: nextConnections.metaAds.selectedAccountId
          ? { accountId: nextConnections.metaAds.selectedAccountId, assets: metaAssets }
          : null,
      };
      const googleImageMap = buildGoogleImageMap(googleAssets);
      const metaAssetIndex = buildMetaAssetIndex(metaAssets);
      const records: AdRecord[] = [
        ...(googleAds?.ads || []).map((ad) => googleRecord(ad, googleImageMap)),
        ...googlePMaxRecords,
        ...(metaAds?.ads || []).map((ad) => metaRecord(ad, metaAssetIndex)),
      ];
      setAds(records);

      setCursors({
        googleAds: googleAds?.nextPageToken ?? null,
        metaAds: metaAds?.pagination.nextCursor ?? null,
      });
      setHasMore({
        googleAds: Boolean(googleAds?.nextPageToken),
        metaAds: Boolean(metaAds?.pagination.hasNextPage),
      });

      if (messages.length) setError(messages.join(" "));
    } catch (err) {
      if (id === requestId.current) {
        setError(err instanceof Error ? err.message : "Unable to load ads.");
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [getAccessToken, googleMetricsDateRange, isLoaded, isSignedIn]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadInitial();
    });
    return () => {
      active = false;
    };
  }, [loadInitial]);

  useEffect(() => {
    if (!selected) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const dialog = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
    dialog?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setSelected(null);
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])',
      )).filter((element) => element.offsetParent !== null);
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [selected]);

  async function loadMore(provider: Provider) {
    if (loadingMore) return;
    const accountId = connections[provider].selectedAccountId;
    if (!accountId) return;
    setLoadingMore(provider);
    setError(null);
    try {
      const token = await getAccessToken();
      if (provider === "googleAds") {
        const [result, assets] = await Promise.all([
          fetchGoogleAds(token, accountId, cursors.googleAds, googleMetricsDateRange),
          (async () => {
            const cached = assetCacheRef.current.googleAds;
            if (cached?.accountId === accountId) return cached.assets;
            const loaded = await getAllProviderAssets(token, "googleAds", accountId);
            assetCacheRef.current.googleAds = { accountId, assets: loaded };
            return loaded;
          })(),
        ]);
        const imageMap = buildGoogleImageMap(assets);
        const incoming = result.ads.map((ad) => googleRecord(ad, imageMap));
        setAds((current) => appendUniqueAdRecords(current, incoming));
        setCursors((current) => ({ ...current, googleAds: result.nextPageToken }));
        setHasMore((current) => ({ ...current, googleAds: Boolean(result.nextPageToken) }));
      } else {
        const [result, assets] = await Promise.all([
          fetchMetaAds(token, accountId, cursors.metaAds),
          (async () => {
            const cached = assetCacheRef.current.metaAds;
            if (cached?.accountId === accountId) return cached.assets;
            const loaded = await getAllProviderAssets(token, "metaAds", accountId);
            assetCacheRef.current.metaAds = { accountId, assets: loaded };
            return loaded;
          })(),
        ]);
        const assetIndex = buildMetaAssetIndex(assets);
        const incoming = result.ads.map((ad) => metaRecord(ad, assetIndex));
        setAds((current) => {
          const existing = new Set(current.map((item) => `${item.provider}:${item.recordKind}:${item.id}`));
          return [...current, ...incoming.filter((item) => !existing.has(`${item.provider}:${item.recordKind}:${item.id}`))];
        });
        setCursors((current) => ({ ...current, metaAds: result.pagination.nextCursor }));
        setHasMore((current) => ({ ...current, metaAds: result.pagination.hasNextPage }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : `Unable to load more ${providerName(provider)}.`);
    } finally {
      setLoadingMore(null);
    }
  }

  async function updateSelectedAdStatus() {
    if (!selected || selected.recordKind !== "STANDARD_AD") return;
    const accountId = connections[selected.provider].selectedAccountId;
    if (!accountId) {
      setActionError("Select a connected advertising account before changing ad status.");
      return;
    }

    const currentStatus = selected.status.toUpperCase();
    if (currentStatus === "REMOVED") {
      setActionError("Removed ads cannot be resumed from this page.");
      return;
    }
    const nextStatus = nextAdProviderStatus(selected.provider, currentStatus);
    if (!nextStatus) return;
    const actionVerb = nextStatus === "PAUSED" ? "pause" : "resume";

    if (!window.confirm(`Are you sure you want to ${actionVerb} "${selected.name}" on ${providerName(selected.provider)}?`)) {
      return;
    }

    setActioningAdId(selected.id);
    setActionError(null);
    setActionMessage(null);
    try {
      const token = await getAccessToken();
      const providerPath = selected.provider === "googleAds" ? "google" : "meta";
      const result = await adsMutationRequest<AdsMutationResponse>(
        `/api/ads/${providerPath}/ads/${encodeURIComponent(selected.id)}/status`,
        token,
        { accountId, status: nextStatus },
      );
      const confirmedStatus = result.verifiedStatus || nextStatus;
      const updateRecord = (record: AdRecord): AdRecord => {
        if (record.provider !== selected.provider || record.id !== selected.id || record.recordKind !== "STANDARD_AD") {
          return record;
        }
        if (record.provider === "googleAds") {
          return {
            ...record,
            status: confirmedStatus,
            raw: { ...(record.raw as GoogleAd), status: confirmedStatus },
          };
        }
        return {
          ...record,
          status: confirmedStatus,
          raw: { ...(record.raw as MetaAd), status: confirmedStatus },
        };
      };
      setAds((current) => current.map(updateRecord));
      setSelected((current) => current ? updateRecord(current) : current);
      setActionMessage(result.message || `Ad status verified as ${confirmedStatus}.`);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to update this ad.");
    } finally {
      setActioningAdId(null);
    }
  }

  async function generateMetaPreview() {
    if (!selected || selected.provider !== "metaAds" || selected.recordKind !== "STANDARD_AD") return;
    const accountId = connections.metaAds.selectedAccountId;
    if (!accountId) {
      setActionError("Select a Meta ad account before generating a preview.");
      return;
    }

    setPreviewLoading(true);
    setActionError(null);
    setMetaPreview(null);
    try {
      const token = await getAccessToken();
      const params = new URLSearchParams({ accountId, adFormat: previewPlacement });
      const result = await adsRequest<MetaPreviewResponse>(
        `/api/ads/meta/ads/${encodeURIComponent(selected.id)}/preview?${params.toString()}`,
        token,
      );
      setMetaPreview(result);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to generate the Meta preview.");
    } finally {
      setPreviewLoading(false);
    }
  }

  async function loadMetaInsights() {
    if (!selected || selected.provider !== "metaAds" || selected.recordKind !== "STANDARD_AD") return;
    const accountId = connections.metaAds.selectedAccountId;
    if (!accountId) {
      setActionError("Select a Meta ad account before loading Insights.");
      return;
    }

    setInsightsLoading(true);
    setActionError(null);
    setMetaInsights(null);
    try {
      const token = await getAccessToken();
      const params = new URLSearchParams({ accountId, datePreset: metaInsightsDatePreset });
      const result = await adsRequest<MetaInsightsResponse>(
        `/api/ads/meta/ads/${encodeURIComponent(selected.id)}/insights?${params.toString()}`,
        token,
      );
      setMetaInsights(result);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to load Meta Insights.");
    } finally {
      setInsightsLoading(false);
    }
  }

  function exportLoadedAdsCsv() {
    const headers = [
      "Platform", "Record type", "Ad / asset ID", "Name", "Campaign", "Format", "Status",
      "Headline / copy", "Destination URLs", "Impressions", "Clicks", "Cost",
    ];
    const rows = filtered.map((ad) => {
      const googleAd = ad.provider === "googleAds" && ad.recordKind === "STANDARD_AD"
        ? ad.raw as GoogleAd
        : null;
      const values = [
        providerName(ad.provider),
        ad.recordKind,
        ad.id,
        ad.name,
        ad.campaign,
        ad.type,
        ad.status,
        ad.text.join(" | "),
        ad.urls.join(" | "),
        googleAd ? googleAd.metrics.impressions : "",
        googleAd ? googleAd.metrics.clicks : "",
        googleAd ? Number(googleAd.metrics.costMicros || 0) / 1_000_000 : "",
      ];
      return values;
    });
    const csv = serializeAdsCsv(headers, rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `adsyntra-ads-loaded-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  const createCampaignOptions = createCampaignOptionsByProvider[createAdForm.provider];

  function updateCreateAdForm<K extends keyof CreateAdForm>(field: K, value: CreateAdForm[K]) {
    setCreateAdForm((current) => ({ ...current, [field]: value }));
    setCreateAdStage("EDIT");
    setCreateAdIdempotencyKey(null);
    setCreateAdFeedback(null);
    setCreateAdError(null);
  }

  async function loadCreateCampaignOptions(provider: Provider) {
    if (!connections[provider].selectedAccountId) {
      setCreateCampaignOptionsByProvider((current) => ({ ...current, [provider]: [] }));
      return;
    }
    setCreateCampaignsLoading(true);
    try {
      const token = await getAccessToken();
      const payload = await adsRequest<CampaignsApiResponse>("/api/campaigns", token);
      const providerPayload = asRecord(payload.providers?.[provider]);
      const data = asRecord(providerPayload.data);
      const rows = Array.isArray(data.campaigns)
        ? data.campaigns
        : Array.isArray(providerPayload.campaigns)
          ? providerPayload.campaigns
          : [];
      const options = new Map<string, string>();
      for (const item of rows) {
        const raw = asRecord(item);
        const id = provider === "googleAds"
          ? googleCampaignId(raw)
          : firstText(raw.id, raw.campaignId, raw.campaign_id);
        if (!id) continue;
        const name = firstText(raw.name, raw.campaignName, raw.campaign_name, id);
        options.set(id, name);
      }
      setCreateCampaignOptionsByProvider((current) => ({
        ...current,
        [provider]: [...options.entries()].map(([id, name]) => ({ id, name }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      }));
    } catch (error) {
      setCreateAdError(error instanceof Error ? error.message : "Unable to load provider campaigns.");
      setCreateCampaignOptionsByProvider((current) => ({ ...current, [provider]: [] }));
    } finally {
      setCreateCampaignsLoading(false);
    }
  }

  async function loadCreateParentOptions(provider: Provider, campaignId: string) {
    setCreateParentOptions([]);
    if (!campaignId || !connections[provider].selectedAccountId) return;
    setCreateParentsLoading(true);
    try {
      const token = await getAccessToken();
      const options = new Map<string, string>();
      if (provider === "googleAds") {
        let pageToken: string | null = null;
        let page = 0;
        do {
          const params = new URLSearchParams();
          if (pageToken) params.set("pageToken", pageToken);
          const query = params.toString();
          const response = await adsRequest<{
            adGroups?: Array<{ id: string; name?: string | null }>;
            nextPageToken?: string | null;
          }>(
            `/api/ads/google/campaigns/${encodeURIComponent(campaignId)}/ad-groups${query ? `?${query}` : ""}`,
            token,
          );
          for (const item of response.adGroups || []) {
            if (item.id) options.set(item.id, item.name || item.id);
          }
          pageToken = response.nextPageToken || null;
          page += 1;
        } while (pageToken && page < 25);
      } else {
        let after: string | null = null;
        let page = 0;
        do {
          const params = new URLSearchParams({ limit: "100" });
          if (after) params.set("after", after);
          const response = await adsRequest<{
            adSets?: Array<{ id: string; name?: string | null }>;
            pagination?: { hasNextPage?: boolean; nextCursor?: string | null };
          }>(
            `/api/ads/meta/campaigns/${encodeURIComponent(campaignId)}/ad-sets?${params.toString()}`,
            token,
          );
          for (const item of response.adSets || []) {
            if (item.id) options.set(item.id, item.name || item.id);
          }
          after = response.pagination?.hasNextPage ? response.pagination.nextCursor || null : null;
          page += 1;
        } while (after && page < 25);
      }
      setCreateParentOptions([...options.entries()]
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name)));
    } catch (error) {
      setCreateAdError(error instanceof Error ? error.message : "Unable to load the existing campaign hierarchy.");
    } finally {
      setCreateParentsLoading(false);
    }
  }

  async function loadCreateMetaPages() {
    if (!connections.metaAds.selectedAccountId) {
      setCreateMetaPages([]);
      setCreateMetaPagesLoading(false);
      return;
    }
    setCreateMetaPagesLoading(true);
    try {
      const token = await getAccessToken();
      let after: string | null = null;
      let page = 0;
      const options = new Map<string, CreateMetaPageOption>();
      do {
        const params = new URLSearchParams();
        if (after) params.set("after", after);
        const query = params.toString();
        const response = await adsRequest<{
          pages?: CreateMetaPageOption[];
          pagination?: { hasNextPage?: boolean; nextCursor?: string | null };
        }>(`/api/campaigns/lookups/meta/pages${query ? `?${query}` : ""}`, token);
        for (const item of response.pages || []) {
          if (item.id && item.name && item.tasks?.includes("ADVERTISE")) options.set(item.id, item);
        }
        after = response.pagination?.hasNextPage ? response.pagination.nextCursor || null : null;
        page += 1;
      } while (after && page < 25);
      setCreateMetaPages([...options.values()].sort((a, b) => a.name.localeCompare(b.name)));
    } catch (error) {
      setCreateAdError(error instanceof Error ? error.message : "Unable to load Facebook Pages.");
      setCreateMetaPages([]);
    } finally {
      setCreateMetaPagesLoading(false);
    }
  }

  function openCreateAd() {
    const preferredProvider: Provider = connections.googleAds.selectedAccountId
      ? "googleAds"
      : "metaAds";
    setCreateAdForm(emptyCreateAdForm(preferredProvider));
    setCreateParentOptions([]);
    setCreateAdStage("EDIT");
    setCreateAdFeedback(null);
    setCreateAdError(null);
    setCreateAdIdempotencyKey(null);
    setCreateAdOpen(true);
    void loadCreateCampaignOptions(preferredProvider);
    if (preferredProvider === "metaAds") void loadCreateMetaPages();
  }

  function buildCreateAdPayload(validateOnly: boolean): { path: string; body: Record<string, unknown> } {
    const accountId = connections[createAdForm.provider].selectedAccountId;
    if (!accountId) throw new Error(`Select an active ${providerName(createAdForm.provider)} account on the Provider page first.`);
    if (!createAdForm.campaignId) throw new Error("Select an existing campaign.");
    if (!createAdForm.parentResourceId) {
      throw new Error(createAdForm.provider === "googleAds" ? "Select an existing Google Ad Group." : "Select an existing Meta Ad Set.");
    }

    const requireHttpsOrHttp = (value: string, label: string, httpsOnly = false) => {
      let url: URL;
      try { url = new URL(value.trim()); } catch { throw new Error(`Enter a valid ${label} URL.`); }
      const allowed = httpsOnly ? ["https:"] : ["http:", "https:"];
      if (!allowed.includes(url.protocol) || !url.hostname) throw new Error(`${label} must use ${httpsOnly ? "HTTPS" : "HTTP or HTTPS"}.`);
      return url.toString();
    };

    if (createAdForm.provider === "googleAds") {
      const headlines = createAdForm.googleHeadlines.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
      const descriptions = createAdForm.googleDescriptions.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
      if (headlines.length < 3 || headlines.length > 15 || headlines.some((item) => item.length > 30)) {
        throw new Error("Google RSA needs 3–15 unique headlines, each 1–30 characters.");
      }
      if (new Set(headlines.map((item) => item.toLowerCase())).size !== headlines.length) {
        throw new Error("Google RSA headlines must be unique.");
      }
      if (descriptions.length < 2 || descriptions.length > 4 || descriptions.some((item) => item.length > 90)) {
        throw new Error("Google RSA needs 2–4 descriptions, each 1–90 characters.");
      }
      if (new Set(descriptions.map((item) => item.toLowerCase())).size !== descriptions.length) {
        throw new Error("Google RSA descriptions must be unique.");
      }
      const body = {
        accountId,
        campaignId: createAdForm.campaignId,
        adGroupId: createAdForm.parentResourceId,
        headlines,
        descriptions,
        finalUrl: requireHttpsOrHttp(createAdForm.googleFinalUrl, "Final"),
        path1: createAdForm.googlePath1.trim() || undefined,
        path2: createAdForm.googlePath2.trim() || undefined,
        validateOnly,
        ...(validateOnly ? {} : { confirm: true }),
      };
      return { path: "/api/ads/google/ads", body };
    }

    if (!createAdForm.name.trim()) throw new Error("Enter an Ad name.");
    if (!/^\d+$/.test(createAdForm.pageId.trim())) throw new Error("Enter a numeric Facebook Page ID.");
    if (!createAdForm.primaryText.trim() || !createAdForm.headline.trim()) {
      throw new Error("Meta Primary Text and Headline are required.");
    }
    const destinationUrl = requireHttpsOrHttp(createAdForm.destinationUrl, "Destination", true);
    const imageUrl = createAdForm.imageUrl.trim()
      ? requireHttpsOrHttp(createAdForm.imageUrl, "Creative image", true)
      : "";
    const videoThumbnailUrl = createAdForm.videoThumbnailUrl.trim()
      ? requireHttpsOrHttp(createAdForm.videoThumbnailUrl, "Video thumbnail", true)
      : "";
    if (createAdForm.metaFormat === "SINGLE_IMAGE" && !imageUrl && !createAdForm.imageHash.trim()) {
      throw new Error("Provide an HTTPS image URL or a Meta image hash.");
    }
    if (createAdForm.metaFormat === "SINGLE_VIDEO" && (!/^\d+$/.test(createAdForm.videoId.trim()) || !videoThumbnailUrl)) {
      throw new Error("Provide a processed Meta Video ID and an HTTPS video thumbnail URL.");
    }
    const body = {
      accountId,
      campaignId: createAdForm.campaignId,
      adSetId: createAdForm.parentResourceId,
      name: createAdForm.name.trim(),
      pageId: createAdForm.pageId.trim(),
      format: createAdForm.metaFormat,
      primaryText: createAdForm.primaryText.trim(),
      headline: createAdForm.headline.trim(),
      description: createAdForm.description.trim() || undefined,
      imageUrl: imageUrl || undefined,
      imageHash: createAdForm.imageHash.trim() || undefined,
      videoId: createAdForm.videoId.trim() || undefined,
      videoThumbnailUrl: videoThumbnailUrl || undefined,
      destinationUrl,
      callToAction: createAdForm.callToAction,
      validateOnly,
      ...(validateOnly ? {} : { confirm: true }),
    };
    return { path: "/api/ads/meta/ads", body };
  }

  async function reviewCreateAd() {
    setCreateAdBusy(true);
    setCreateAdError(null);
    setCreateAdFeedback(null);
    try {
      const payload = buildCreateAdPayload(true);
      const token = await getAccessToken();
      const result = await adsMutationRequest<CreateAdResponse>(payload.path, token, payload.body);
      setCreateAdFeedback(result.message || "Provider validation passed. No live Ad was created.");
      setCreateAdStage("REVIEW");
    } catch (error) {
      setCreateAdError(error instanceof Error ? error.message : "Unable to validate this Ad.");
    } finally {
      setCreateAdBusy(false);
    }
  }

  async function submitCreateAd() {
    setCreateAdBusy(true);
    setCreateAdError(null);
    try {
      const payload = buildCreateAdPayload(false);
      const idempotencyKey = createAdIdempotencyKey || window.crypto.randomUUID();
      setCreateAdIdempotencyKey(idempotencyKey);
      const token = await getAccessToken();
      const result = await adsMutationRequest<CreateAdResponse>(payload.path, token, {
        ...payload.body,
        validateOnly: false,
        confirm: true,
        idempotencyKey,
      });
      if (result.partial) {
        setCreateAdFeedback(result.message || "Meta created a Creative but the Ad needs manual reconciliation.");
        setCreateAdStage("PARTIAL");
        return;
      }
      setCreateAdFeedback(result.message || "Ad created and left paused.");
      setCreateAdStage("DONE");
      await loadInitial();
    } catch (error) {
      setCreateAdError(error instanceof Error ? error.message : "Ad creation could not be completed.");
    } finally {
      setCreateAdBusy(false);
    }
  }

  const campaignOptions = useMemo(
    () => unique(ads.map((ad) => ad.campaign).filter(Boolean)).sort((a, b) => a.localeCompare(b)),
    [ads],
  );
  const hierarchyOptions = useMemo(
    () => unique(ads.map((ad) => ad.hierarchy || "").filter(Boolean)).sort((a, b) => a.localeCompare(b)),
    [ads],
  );
  const typeOptions = useMemo(
    () => unique(ads.map((ad) => ad.type).filter(Boolean)).sort((a, b) => a.localeCompare(b)),
    [ads],
  );

  const filtered = filterAdRecords(
    ads,
    { provider: filter, status: statusFilter, campaign: campaignFilter, hierarchy: hierarchyFilter, type: typeFilter, search },
    {
      diagnosticsForRecord,
      recordNeedsAttention,
      providerStatus: (ad) =>
        ad.provider === "googleAds" && ad.recordKind === "STANDARD_AD"
          ? (ad.raw as GoogleAd).status || ""
          : "",
    },
  );

  const googleCount = ads.filter((ad) => ad.provider === "googleAds" && ad.recordKind === "STANDARD_AD").length;
  const googlePMaxAssetCount = ads.filter((ad) => ad.provider === "googleAds" && ad.recordKind === "PMAX_ASSET").length;
  const metaCount = ads.filter((ad) => ad.provider === "metaAds" && ad.recordKind === "STANDARD_AD").length;
  const attentionCount = ads.filter(recordNeedsAttention).length;

  if (!isLoaded) return <div className="p-8 text-sm text-slate-500">Loading your session…</div>;
  if (!isSignedIn) return <div className="rounded-xl border bg-white p-8 text-sm text-slate-600">Sign in to view your ads.</div>;

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-3 sm:p-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.2em] text-blue-600">Ad Management</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Connected Ads</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">
            Browse the ad formats returned by each connected provider. Eligibility, policy and delivery explanations use provider-reported diagnostics and are shown whenever those details are available.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={openCreateAd}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            + Create Ad
          </button>
          <button
            onClick={exportLoadedAdsCsv}
            disabled={loading || filtered.length === 0}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            title="Export only the records currently loaded and matching the active filters"
          >
            Export loaded CSV
          </button>
          <button
            onClick={() => void loadInitial()}
            disabled={loading}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {loading ? "Refreshing…" : "↻ Refresh ads"}
          </button>
        </div>
      </header>

      {createAdOpen && (
        <div
          className="fixed inset-0 z-[60] overflow-y-auto bg-slate-950/60 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !createAdBusy) setCreateAdOpen(false);
          }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="create-ad-title" className="mx-auto my-5 max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 p-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-blue-600">Existing campaign setup</p>
                <h2 id="create-ad-title" className="mt-1 text-xl font-bold text-slate-900">Create Ad</h2>
                <p className="mt-1 text-xs text-slate-500">Creates a new provider Ad under the selected existing campaign hierarchy. New Ads are created paused.</p>
              </div>
              <button onClick={() => setCreateAdOpen(false)} disabled={createAdBusy} className="rounded-lg border px-3 py-1.5 text-sm disabled:opacity-50">✕</button>
            </div>
            <div className="max-h-[72vh] space-y-4 overflow-y-auto p-5">
              {createAdStage === "EDIT" ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Platform
                      <select
                        value={createAdForm.provider}
                        onChange={(event) => {
                          const provider = event.target.value as Provider;
                          updateCreateAdForm("provider", provider);
                          setCreateAdForm((current) => ({ ...current, campaignId: "", parentResourceId: "" }));
                          setCreateParentOptions([]);
                          void loadCreateCampaignOptions(provider);
                          if (provider === "metaAds") void loadCreateMetaPages();
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      >
                        <option value="googleAds">Google Ads</option>
                        <option value="metaAds">Meta Ads</option>
                      </select>
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      Connected account (active selected account)
                      <input
                        readOnly
                        value={connections[createAdForm.provider].selectedAccountId || "No active account selected"}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      Existing campaign
                      <select
                        value={createAdForm.campaignId}
                        disabled={createCampaignsLoading || createCampaignOptions.length === 0}
                        onChange={(event) => {
                          const campaignId = event.target.value;
                          updateCreateAdForm("campaignId", campaignId);
                          setCreateAdForm((current) => ({ ...current, parentResourceId: "" }));
                          setCreateParentOptions([]);
                          if (campaignId) void loadCreateParentOptions(createAdForm.provider, campaignId);
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      >
                        <option value="">Select campaign</option>
                        {createCampaignOptions.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.id}</option>)}
                      </select>
                      {createCampaignsLoading && <span className="mt-1 block text-[11px] font-normal text-slate-500">Loading campaigns from the selected provider account…</span>}
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      {createAdForm.provider === "googleAds" ? "Existing Google Ad Group" : "Existing Meta Ad Set"}
                      <select
                        value={createAdForm.parentResourceId}
                        onChange={(event) => updateCreateAdForm("parentResourceId", event.target.value)}
                        disabled={!createAdForm.campaignId || createParentsLoading || createParentOptions.length === 0}
                        className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50"
                      >
                        <option value="">Select {createAdForm.provider === "googleAds" ? "Ad Group" : "Ad Set"}</option>
                        {createParentOptions.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.id}</option>)}
                      </select>
                      {createParentsLoading && <span className="mt-1 block text-[11px] font-normal text-slate-500">Loading hierarchy…</span>}
                    </label>
                  </div>
                  {!createCampaignsLoading && createCampaignOptions.length === 0 && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      No campaigns were returned for this selected provider account. Check the account connection and provider access, then refresh.
                    </p>
                  )}
                  {createAdForm.campaignId && !createParentsLoading && createParentOptions.length === 0 && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      No eligible Ad Groups / Ad Sets were returned for this campaign. The API verifies the selected parent again before validation and creation.
                    </p>
                  )}
                  {createAdForm.provider === "googleAds" ? (
                    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                      <h3 className="text-sm font-semibold text-slate-900">Google Responsive Search Ad</h3>
                      <label className="block text-xs font-semibold text-slate-700">
                        Headlines · one per line
                        <textarea
                          rows={5}
                          value={createAdForm.googleHeadlines}
                          onChange={(event) => updateCreateAdForm("googleHeadlines", event.target.value)}
                          placeholder={"Headline 1 (max 30 characters)\nHeadline 2\nHeadline 3"}
                          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                        />
                        <span className="mt-1 block font-normal text-slate-500">{createAdForm.googleHeadlines.split(/\r?\n/).filter((item) => item.trim()).length}/15 headlines · 30 characters each</span>
                        {createAdForm.googleHeadlines.split(/\r?\n/).filter((item) => item.trim().length > 30).length > 0 && <span className="mt-1 block text-[11px] font-medium text-rose-700">One or more headlines exceed 30 characters.</span>}
                      </label>
                      <label className="block text-xs font-semibold text-slate-700">
                        Descriptions · one per line
                        <textarea
                          rows={4}
                          value={createAdForm.googleDescriptions}
                          onChange={(event) => updateCreateAdForm("googleDescriptions", event.target.value)}
                          placeholder={"Description 1 (max 90 characters)\nDescription 2"}
                          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                        />
                        <span className="mt-1 block font-normal text-slate-500">{createAdForm.googleDescriptions.split(/\r?\n/).filter((item) => item.trim()).length}/4 descriptions · 90 characters each</span>
                        {createAdForm.googleDescriptions.split(/\r?\n/).filter((item) => item.trim().length > 90).length > 0 && <span className="mt-1 block text-[11px] font-medium text-rose-700">One or more descriptions exceed 90 characters.</span>}
                      </label>
                      <label className="block text-xs font-semibold text-slate-700">
                        Final URL
                        <input value={createAdForm.googleFinalUrl} onChange={(event) => updateCreateAdForm("googleFinalUrl", event.target.value)} placeholder="https://example.com/product" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                      </label>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs font-semibold text-slate-700">Display path 1 (optional, max 15)<input value={createAdForm.googlePath1} onChange={(event) => updateCreateAdForm("googlePath1", event.target.value)} maxLength={15} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
                        <label className="block text-xs font-semibold text-slate-700">Display path 2 (optional, max 15)<input value={createAdForm.googlePath2} onChange={(event) => updateCreateAdForm("googlePath2", event.target.value)} maxLength={15} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                      <h3 className="text-sm font-semibold text-slate-900">Meta Ad Creative</h3>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs font-semibold text-slate-700">Ad name<input value={createAdForm.name} onChange={(event) => updateCreateAdForm("name", event.target.value)} maxLength={255} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
                        <label className="block text-xs font-semibold text-slate-700">
                          Facebook Page
                          <select
                            value={createAdForm.pageId}
                            onChange={(event) => updateCreateAdForm("pageId", event.target.value)}
                            disabled={createMetaPagesLoading || createMetaPages.length === 0}
                            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50"
                          >
                            <option value="">{createMetaPagesLoading ? "Loading Pages…" : "Select Facebook Page"}</option>
                            {createMetaPages.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.id}</option>)}
                          </select>
                          {!createMetaPagesLoading && createMetaPages.length === 0 && <span className="mt-1 block font-normal text-amber-700">No Facebook Pages with ad-creation access were returned for this Meta identity.</span>}
                        </label>
                      </div>
                      <label className="block text-xs font-semibold text-slate-700">Creative format
                        <select value={createAdForm.metaFormat} onChange={(event) => updateCreateAdForm("metaFormat", event.target.value as CreateAdForm["metaFormat"])} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                          <option value="SINGLE_IMAGE">Single image</option>
                          <option value="SINGLE_VIDEO">Single video</option>
                        </select>
                      </label>
                      <label className="block text-xs font-semibold text-slate-700">Primary text<textarea rows={3} value={createAdForm.primaryText} onChange={(event) => updateCreateAdForm("primaryText", event.target.value)} maxLength={5000} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
                      <label className="block text-xs font-semibold text-slate-700">Headline<input value={createAdForm.headline} onChange={(event) => updateCreateAdForm("headline", event.target.value)} maxLength={255} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
                      <label className="block text-xs font-semibold text-slate-700">Description (optional)<input value={createAdForm.description} onChange={(event) => updateCreateAdForm("description", event.target.value)} maxLength={255} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
                      {createAdForm.metaFormat === "SINGLE_IMAGE" ? (
                        <>
                          <label className="block text-xs font-semibold text-slate-700">Creative image URL (HTTPS)<input value={createAdForm.imageUrl} onChange={(event) => updateCreateAdForm("imageUrl", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" placeholder="https://example.com/image.jpg" /></label>
                          <label className="block text-xs font-semibold text-slate-700">Or existing Meta image hash (optional)<input value={createAdForm.imageHash} onChange={(event) => updateCreateAdForm("imageHash", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
                        </>
                      ) : (
                        <>
                          <label className="block text-xs font-semibold text-slate-700">Processed Meta Video ID<input value={createAdForm.videoId} onChange={(event) => updateCreateAdForm("videoId", event.target.value)} inputMode="numeric" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
                          <label className="block text-xs font-semibold text-slate-700">Video thumbnail URL (HTTPS)<input value={createAdForm.videoThumbnailUrl} onChange={(event) => updateCreateAdForm("videoThumbnailUrl", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
                        </>
                      )}
                      <label className="block text-xs font-semibold text-slate-700">Destination URL (HTTPS)<input value={createAdForm.destinationUrl} onChange={(event) => updateCreateAdForm("destinationUrl", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
                      <label className="block text-xs font-semibold text-slate-700">Call to action
                        <select value={createAdForm.callToAction} onChange={(event) => updateCreateAdForm("callToAction", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                          <option value="LEARN_MORE">Learn More</option>
                          <option value="SHOP_NOW">Shop Now</option>
                          <option value="SIGN_UP">Sign Up</option>
                          <option value="CONTACT_US">Contact Us</option>
                          <option value="GET_QUOTE">Get Quote</option>
                          <option value="DOWNLOAD">Download</option>
                        </select>
                      </label>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-xs font-semibold text-slate-700">Review before provider creation</p>
                    <p className="mt-2 text-sm text-slate-900">{providerName(createAdForm.provider)} · {createCampaignOptions.find((item) => item.id === createAdForm.campaignId)?.name || createAdForm.campaignId} · {createParentOptions.find((item) => item.id === createAdForm.parentResourceId)?.name || createAdForm.parentResourceId}</p>
                    <p className="mt-2 text-xs text-slate-500">The live operation requires a new idempotency key, creates the ad paused, and does not change the campaign or parent group status.</p>
                  </div>
                  {createAdForm.provider === "googleAds" ? (
                    <div className="space-y-2 rounded-xl border border-slate-200 p-4 text-xs text-slate-700">
                      <p><span className="font-semibold">Headlines:</span> {createAdForm.googleHeadlines.split(/\r?\n/).filter((item) => item.trim()).length} RSA headlines</p>
                      <p><span className="font-semibold">Descriptions:</span> {createAdForm.googleDescriptions.split(/\r?\n/).filter((item) => item.trim()).length} RSA descriptions</p>
                      <p className="break-all"><span className="font-semibold">Final URL:</span> {createAdForm.googleFinalUrl}</p>
                    </div>
                  ) : (
                    <div className="space-y-2 rounded-xl border border-slate-200 p-4 text-xs text-slate-700">
                      <p><span className="font-semibold">Ad name:</span> {createAdForm.name}</p>
                      <p><span className="font-semibold">Facebook Page:</span> {createMetaPages.find((item) => item.id === createAdForm.pageId)?.name || createAdForm.pageId}</p>
                      <p><span className="font-semibold">Format / CTA:</span> {createAdForm.metaFormat} / {createAdForm.callToAction}</p>
                      <p><span className="font-semibold">Primary text:</span> {createAdForm.primaryText}</p>
                      <p><span className="font-semibold">Headline:</span> {createAdForm.headline}</p>
                      <p className="break-all"><span className="font-semibold">Destination:</span> {createAdForm.destinationUrl}</p>
                      {createAdForm.metaFormat === "SINGLE_IMAGE"
                        ? <p className="break-all"><span className="font-semibold">Image:</span> {createAdForm.imageUrl || `Meta image hash ${createAdForm.imageHash}`}</p>
                        : <p><span className="font-semibold">Processed video ID:</span> {createAdForm.videoId}</p>}
                    </div>
                  )}
                  {createAdStage === "REVIEW" && <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">Validation passed. Review the selected provider resources and content, then confirm Create paused ad.</p>}
                  {createAdStage === "PARTIAL" && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Partial provider creation detected. Do not retry this form. Reconcile the existing Creative / Ad in Meta Ads Manager.</p>}
                  {createAdStage === "DONE" && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">Provider confirmed the ad creation. The list has been refreshed.</p>}
                </div>
              )}
              {createAdFeedback && <p role="status" className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">{createAdFeedback}</p>}
              {createAdError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{createAdError}</p>}
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 p-4">
              <button onClick={() => setCreateAdOpen(false)} disabled={createAdBusy} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50">
                {createAdStage === "DONE" || createAdStage === "PARTIAL" ? "Close" : "Cancel"}
              </button>
              {createAdStage === "EDIT" && (
                <button onClick={() => void reviewCreateAd()} disabled={createAdBusy} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                  {createAdBusy ? "Validating…" : "Review & Validate"}
                </button>
              )}
              {createAdStage === "REVIEW" && (
                <>
                  <button onClick={() => setCreateAdStage("EDIT")} disabled={createAdBusy} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700">Edit details</button>
                  <button onClick={() => void submitCreateAd()} disabled={createAdBusy} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                    {createAdBusy ? "Creating paused ad…" : "Confirm & Create paused ad"}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {error}
        </div>
      )}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { title: "Google standard ads", count: googleCount, account: connections.googleAds.selectedAccountId || (connections.googleAds.connected ? "No account selected" : "Not connected"), tone: "blue" },
          { title: "Google PMax linked assets", count: googlePMaxAssetCount, account: "Asset-group assets, not standard ads", tone: "violet" },
          { title: "Meta standard ads", count: metaCount, account: connections.metaAds.selectedAccountId || (connections.metaAds.connected ? "No account selected" : "Not connected"), tone: "indigo" },
          { title: "Needs attention", count: attentionCount, account: "Provider-reported issues and restrictions", tone: "violet" },
          { title: "Total records", count: ads.length, account: "Across selected accounts", tone: "slate" },
        ].map((card) => (
          <div key={card.title} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-600">{card.title}</p>
              <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${card.tone === "blue" ? "bg-blue-50 text-blue-700" : card.tone === "indigo" ? "bg-indigo-50 text-indigo-700" : card.tone === "violet" ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-700"}`}>{card.count}</span>
            </div>
            <p className="mt-3 truncate text-xs text-slate-400" title={card.account}>Account: {card.account}</p>
          </div>
        ))}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {([
              { label: "All ads", value: "ALL" },
              { label: "Google Ads", value: "googleAds" },
              { label: "Meta Ads", value: "metaAds" },
            ] as const).map((item) => (
              <button
                key={item.value}
                onClick={() => setFilter(item.value)}
                className={`rounded-lg px-3 py-2 text-xs font-semibold ${filter === item.value ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <select
              value={googleMetricsDateRange}
              onChange={(event) => setGoogleMetricsDateRange(event.target.value as GoogleMetricsDateRange)}
              aria-label="Google Ads reporting date range"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700"
            >
              <option value="TODAY">Google: Today</option>
              <option value="YESTERDAY">Google: Yesterday</option>
              <option value="LAST_7_DAYS">Google: Last 7 days</option>
              <option value="LAST_14_DAYS">Google: Last 14 days</option>
              <option value="LAST_30_DAYS">Google: Last 30 days</option>
              <option value="THIS_MONTH">Google: This month</option>
              <option value="LAST_MONTH">Google: Last month</option>
            </select>
            <select
              value={campaignFilter}
              onChange={(event) => setCampaignFilter(event.target.value)}
              aria-label="Filter by campaign"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700"
            >
              <option value="ALL">All campaigns (loaded)</option>
              {campaignOptions.map((campaign) => <option key={campaign} value={campaign}>{campaign}</option>)}
            </select>
            <select
              value={hierarchyFilter}
              onChange={(event) => setHierarchyFilter(event.target.value)}
              aria-label="Filter by ad group or ad set"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700"
            >
              <option value="ALL">All ad groups / ad sets (loaded)</option>
              {hierarchyOptions.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <select
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
              aria-label="Filter by ad format"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700"
            >
              <option value="ALL">All formats (loaded)</option>
              {typeOptions.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700"
            >
              <option value="ALL">All statuses</option>
              <option value="ENABLED">Enabled</option>
              <option value="ACTIVE">Active (Meta)</option>
              <option value="ELIGIBLE">Eligible</option>
              <option value="LIMITED">Limited</option>
              <option value="NOT_ELIGIBLE">Not eligible</option>
              <option value="DISAPPROVED">Disapproved</option>
              <option value="PENDING">Pending</option>
              <option value="PENDING_REVIEW">Pending review</option>
              <option value="PAUSED">Paused</option>
              <option value="REMOVED">Removed</option>
              <option value="WITH_ISSUES">Needs attention</option>
            </select>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search ads, formats, campaigns or issue details…"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500 sm:w-72"
            />
          </div>
        </div>

        {loading ? (
          <div className="grid min-h-64 place-items-center text-sm text-slate-500">Loading ads and matching creative media…</div>
        ) : filtered.length === 0 ? (
          <div className="grid min-h-64 place-items-center px-6 text-center">
            <div>
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-slate-100 text-2xl">▧</div>
              <h2 className="mt-3 text-base font-semibold text-slate-900">No ads found</h2>
              <p className="mt-1 max-w-lg text-sm text-slate-500">
                {!connections.googleAds.selectedAccountId && !connections.metaAds.selectedAccountId
                  ? "Connect an advertising provider and select an account on the Provider page to see its ads here."
                  : "No ads match these filters, or the selected accounts have no ads available."}
              </p>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3 sm:p-5">
            {filtered.map((ad) => (
              <article key={`${ad.provider}-${ad.id}`} className="overflow-hidden rounded-xl border border-slate-200 transition hover:border-slate-300 hover:shadow-md">
                {ad.recordKind === "STANDARD_AD" ? (
                  ad.provider === "googleAds" ? (
                    <div className="p-3">
                      <ProviderAdPreview
                        provider="googleAds"
                        format={
                          /PERFORMANCE_MAX/i.test(`${(ad.raw as GoogleAd).campaignChannelType || ""} ${(ad.raw as GoogleAd).type || ""}`)
                            ? "PERFORMANCE_MAX"
                            : /SEARCH/i.test(`${(ad.raw as GoogleAd).campaignChannelType || ""}`)
                              ? "SEARCH"
                              : "DISPLAY"
                        }
                        businessName={(ad.raw as GoogleAd).businessNames?.[0] || ad.campaign}
                        finalUrl={(ad.raw as GoogleAd).finalUrls?.[0] || ad.urls[0] || ""}
                        headlines={(ad.raw as GoogleAd).headlines || ad.text}
                        descriptions={(ad.raw as GoogleAd).descriptions || ad.text}
                        imageUrls={ad.imageUrls}
                        callToAction={(ad.raw as GoogleAd).callToActions?.[0]}
                      />
                    </div>
                  ) : (
                    <div className="p-3">
                      <NativeProviderPreview
                        provider="metaAds"
                        backendUrl={API_BASE_URL}
                        getToken={getToken}
                        resourceId={ad.id}
                        metaFormat="MOBILE_FEED_STANDARD"
                      />
                      <div className="mt-3">
                      <ProviderAdPreview
                        provider="metaAds"
                        pageName={ad.name}
                        primaryText={(ad.raw as MetaAd).creative?.body || ad.text[0] || ""}
                        headline={(ad.raw as MetaAd).creative?.title || ad.text.find((text) => text !== (ad.raw as MetaAd).creative?.body) || ad.name}
                        description={ad.text.find((text) => text !== (ad.raw as MetaAd).creative?.body && text !== (ad.raw as MetaAd).creative?.title) || ""}
                        callToAction={ad.cta || ""}
                        destinationUrl={ad.urls[0] || ""}
                        imageUrl={ad.imageUrls[0]}
                      />
                      </div>
                    </div>
                  )
                ) : (
                  <div className="p-3">
                    <NativeProviderPreview
                      provider="googleAds"
                      backendUrl={API_BASE_URL}
                      getToken={getToken}
                      resourceId={(ad.raw as GooglePMaxRaw).assetGroup.id}
                    />
                    <div className="mt-3">
                    <ProviderAdPreview
                      provider="googleAds"
                      format="PERFORMANCE_MAX"
                      businessName={(ad.raw as GooglePMaxRaw).campaign.name || ad.campaign}
                      finalUrl={(ad.raw as GooglePMaxRaw).assetGroup.finalUrls?.[0] || ad.urls[0] || ""}
                      headlines={ad.text.length ? ad.text : [ad.name]}
                      descriptions={[ad.assetGroupName || "", ad.assetFieldType || ""].filter(Boolean)}
                      imageUrls={ad.imageUrls}
                      callToAction={ad.cta}
                    />
                    </div>
                  </div>
                )}
                <div className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold text-slate-900" title={ad.name}>{ad.name}</h3>
                      <p className="mt-1 truncate text-xs text-slate-500">{ad.campaign}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${ad.provider === "googleAds" ? "bg-blue-50 text-blue-700" : "bg-indigo-50 text-indigo-700"}`}>{providerName(ad.provider)}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">{ad.type}</span>
                    <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${/ENABLED|ACTIVE|ELIGIBLE/.test(`${ad.status} ${ad.primaryStatus || ""}`.toUpperCase()) ? "bg-emerald-50 text-emerald-700" : /PAUSED|PENDING|LIMITED|REVIEW|WITH_ISSUES|IN_PROCESS/.test(`${ad.status} ${ad.primaryStatus || ""}`.toUpperCase()) ? "bg-amber-50 text-amber-700" : /REMOVED|DISAPPROVED|NOT_ELIGIBLE|FAILED|BLOCKED/.test(`${ad.status} ${ad.primaryStatus || ""}`.toUpperCase()) ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-600"}`}>{ad.status.replace(/_/g, " ")}</span>
                    {ad.imageUrls.length > 0 && <span className="rounded-full bg-violet-50 px-2 py-1 text-[10px] font-semibold text-violet-700">{ad.imageUrls.length} media</span>}
                    {ad.recordKind === "PMAX_ASSET" && <span className="rounded-full bg-violet-50 px-2 py-1 text-[10px] font-semibold text-violet-700">Linked asset</span>}
                  </div>
                  {ad.assetGroupName && <p className="truncate text-[11px] font-medium text-violet-700" title={ad.assetGroupName}>Asset Group: {ad.assetGroupName}</p>}
                  {(() => {
                    const reasons = diagnosticsForRecord(ad);
                    return reasons.length > 0 ? (
                      <div className="rounded-lg border border-amber-100 bg-amber-50/70 px-3 py-2">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-amber-800">Why this record needs attention</p>
                        <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-amber-900">{reasons[0]}{reasons.length > 1 ? ` +${reasons.length - 1} more details` : ""}</p>
                      </div>
                    ) : null;
                  })()}
                  <p className="line-clamp-3 min-h-12 text-xs leading-relaxed text-slate-600">{ad.text[0] || (ad.videoId ? `YouTube video asset: ${ad.videoId}` : "No ad copy available.")}</p>
                  {ad.provider === "googleAds" && ad.recordKind === "STANDARD_AD" && (
                    <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
                      {(() => {
                        const googleAd = ad.raw as GoogleAd;
                        return <>
                          <Metric label="Impressions" value={formatNumber(googleAd.metrics?.impressions)} />
                          <Metric label="Clicks" value={formatNumber(googleAd.metrics?.clicks)} />
                          <Metric label="Cost" value={moneyFromMicros(googleAd.metrics?.costMicros)} />
                        </>;
                      })()}
                    </div>
                  )}
                  <button
                    onClick={() => {
                      setSelected(ad);
                      setActionMessage(null);
                      setActionError(null);
                      setMetaPreview(null);
                      setMetaInsights(null);
                    }}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    View ad details →
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}

        <footer className="flex flex-col gap-3 border-t border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-400">Showing {filtered.length} of {ads.length} loaded records · Provider formats and hierarchy are preserved; status explanations are shown when returned by Google Ads or Meta.</p>
          <div className="flex flex-wrap gap-2">
            {(filter === "ALL" ? (["googleAds", "metaAds"] as Provider[]) : [filter])
              .filter((provider) => hasMore[provider])
              .map((provider) => (
                <button
                  key={provider}
                  onClick={() => void loadMore(provider)}
                  disabled={loadingMore !== null}
                  className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {loadingMore === provider ? `Loading ${providerName(provider)}…` : `Load more ${providerName(provider)}`}
                </button>
              ))}
          </div>
        </footer>
      </section>

      {selected && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelected(null);
          }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="ad-details-title" tabIndex={-1} className="mx-auto my-8 max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl outline-none">
            <div className="flex items-start justify-between border-b border-slate-100 p-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{providerName(selected.provider)} · {selected.id}</p>
                <h2 id="ad-details-title" className="mt-1 text-lg font-bold text-slate-900">{selected.name}</h2>
              </div>
              <button onClick={() => setSelected(null)} className="rounded-lg border px-3 py-1.5 text-sm">✕</button>
            </div>
            <div className="max-h-[75vh] space-y-5 overflow-y-auto p-5">
              {selected.recordKind === "STANDARD_AD" && (
                <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs font-semibold text-slate-800">Ad delivery status</p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Changes the selected ad only. Campaign and ad-group/ad-set status remain unchanged.
                    </p>
                  </div>
                  <button
                    onClick={() => void updateSelectedAdStatus()}
                    disabled={actioningAdId === selected.id || selected.status.toUpperCase() === "REMOVED"}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {actioningAdId === selected.id
                      ? "Updating provider…"
                      : selected.status.toUpperCase() === "PAUSED" ? "Resume ad" : "Pause ad"}
                  </button>
                </section>
              )}
              {actionMessage && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{actionMessage}</p>}
              {actionError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{actionError}</p>}
              {selected.provider === "metaAds" && selected.recordKind === "STANDARD_AD" && (
                <section className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <h3 className="text-xs font-bold text-indigo-950">Official Meta ad preview</h3>
                      <p className="mt-1 text-[11px] text-slate-600">Generated by Meta for the selected placement; access and availability depend on the ad and account.</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <select
                        aria-label="Meta preview placement"
                        value={previewPlacement}
                        onChange={(event) => {
                          setPreviewPlacement(event.target.value as MetaPreviewPlacement);
                          setMetaPreview(null);
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs"
                      >
                        <option value="MOBILE_FEED_STANDARD">Facebook mobile feed</option>
                        <option value="DESKTOP_FEED_STANDARD">Facebook desktop feed</option>
                        <option value="INSTAGRAM_STANDARD">Instagram feed</option>
                        <option value="INSTAGRAM_STORY">Instagram story</option>
                        <option value="INSTAGRAM_REELS">Instagram Reels</option>
                      </select>
                      <button
                        onClick={() => void generateMetaPreview()}
                        disabled={previewLoading}
                        className="rounded-lg bg-indigo-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        {previewLoading ? "Generating…" : "Generate preview"}
                      </button>
                    </div>
                  </div>
                  {metaPreview?.previews?.[0] && (metaPreview.previews[0].body || metaPreview.previews[0].html) ? (
                    <iframe
                      title="Official Meta advertisement preview"
                      srcDoc={metaPreview.previews[0].body || metaPreview.previews[0].html}
                      sandbox="allow-scripts allow-popups allow-forms allow-presentation"
                      referrerPolicy="no-referrer"
                      className="h-[620px] w-full rounded-lg border border-slate-200 bg-white"
                    />
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      {metaPreview ? "Meta returned no preview markup for this placement." : "No official preview has been generated yet."}
                    </p>
                  )}
                </section>
              )}
              {selected.provider === "metaAds" && selected.recordKind === "STANDARD_AD" && (
                <section className="space-y-3 rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-bold text-slate-800">Meta ad performance</h3>
                      <p className="mt-1 text-[11px] text-slate-500">Official ad-level Insights · {metaInsightsDatePreset.replace(/_/g, " ")}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <select
                        aria-label="Meta Insights date range"
                        value={metaInsightsDatePreset}
                        onChange={(event) => {
                          setMetaInsightsDatePreset(event.target.value as MetaInsightsDatePreset);
                          setMetaInsights(null);
                        }}
                        className="rounded-lg border border-slate-200 px-2 py-2 text-xs"
                      >
                        <option value="today">Today</option>
                        <option value="yesterday">Yesterday</option>
                        <option value="last_7d">Last 7 days</option>
                        <option value="last_14d">Last 14 days</option>
                        <option value="last_30d">Last 30 days</option>
                        <option value="this_month">This month</option>
                        <option value="last_month">Last month</option>
                      </select>
                      <button
                        onClick={() => void loadMetaInsights()}
                        disabled={insightsLoading}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
                      >
                        {insightsLoading ? "Loading…" : "Load Insights"}
                      </button>
                    </div>
                  </div>
                  {metaInsights && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <Info label="Impressions" value={metaInsights.impressions === null ? "Unavailable" : formatNumber(metaInsights.impressions)} />
                      <Info label="Reach" value={metaInsights.reach === null ? "Unavailable" : formatNumber(metaInsights.reach)} />
                      <Info label="Frequency" value={metaInsights.frequency === null ? "Unavailable" : metaInsights.frequency.toFixed(2)} />
                      <Info label="Link clicks" value={metaInsights.inlineLinkClicks === null ? "Unavailable" : formatNumber(metaInsights.inlineLinkClicks)} />
                      <Info label="CTR" value={metaInsights.ctr === null ? "Unavailable" : `${metaInsights.ctr.toFixed(2)}%`} />
                      <Info
                        label={`Spend (${metaInsights.currency || "currency unavailable"})`}
                        value={metaInsights.spend === null ? "Unavailable" : metaInsights.spend.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                      />
                      <Info label="Account timezone" value={metaInsights.timezone || "Not returned"} />
                      <Info label="Purchases" value={metaInsights.purchases === null ? "Unavailable" : formatNumber(metaInsights.purchases)} />
                      <Info label="Purchase value" value={metaInsights.purchaseValue === null ? "Unavailable" : metaInsights.purchaseValue.toLocaleString(undefined, { maximumFractionDigits: 2 })} />
                      <Info label="Purchase ROAS" value={metaInsights.purchaseRoas === null ? "Unavailable" : metaInsights.purchaseRoas.toFixed(2)} />
                    </div>
                  )}
                </section>
              )}
              {selected.videoId && /^[A-Za-z0-9_-]{11}$/.test(selected.videoId) && (
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(selected.videoId)}`}
                  title={`${selected.name} video creative`}
                  loading="lazy"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="aspect-video w-full rounded-xl border-0 bg-black"
                />
              )}
              {selected.imageUrls.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {selected.imageUrls.map((url, index) => (
                    <img
                      key={`${index}-${url}`}
                      src={url}
                      alt={`${selected.name} creative ${index + 1}`}
                      loading="lazy"
                      className="max-h-80 w-full rounded-xl bg-slate-50 object-contain"
                    />
                  ))}
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Info label="Status" value={selected.status} />
                <Info label="Campaign" value={selected.campaign} />
                <Info label="Format" value={selected.type} />
                <Info label="Record ID" value={selected.id} />
                {selected.provider === "googleAds" && selected.recordKind === "STANDARD_AD" && <>
                  <Info label="Campaign channel" value={(selected.raw as GoogleAd).campaignChannelType || "Not returned"} />
                  <Info label="Campaign status" value={(selected.raw as GoogleAd).campaignPrimaryStatus || (selected.raw as GoogleAd).campaignStatus || "Not returned"} />
                  <Info label="Ad group" value={(selected.raw as GoogleAd).adGroupName || (selected.raw as GoogleAd).adGroupId || "—"} />
                  <Info label="Ad group serving status" value={(selected.raw as GoogleAd).adGroupPrimaryStatus || (selected.raw as GoogleAd).adGroupStatus || "Not returned"} />
                  <Info label="Ad serving status" value={(selected.raw as GoogleAd).primaryStatus || "Not returned"} />
                  <Info label="Ad status (configured)" value={(selected.raw as GoogleAd).status || "Not returned"} />
                  <Info label="Ad strength" value={(selected.raw as GoogleAd).adStrength || "—"} />
                  <Info label="Approval" value={(selected.raw as GoogleAd).approvalStatus || "—"} />
                  <Info label="Policy review" value={(selected.raw as GoogleAd).reviewStatus || "Not returned"} />
                  <Info label="Reporting period" value="Last 30 days" />
                </>}
                {selected.recordKind === "PMAX_ASSET" && <>
                  <Info label="Record type" value="Performance Max linked asset" />
                  <Info label="Asset group" value={selected.assetGroupName || "—"} />
                  <Info label="Asset group ID" value={selected.assetGroupId || "—"} />
                  <Info label="Asset ID" value={(selected.raw as GooglePMaxRaw).asset.id || (selected.raw as GooglePMaxRaw).asset.resourceName || "—"} />
                  <Info label="Asset field" value={selected.assetFieldType || "—"} />
                  <Info label="Video ID" value={selected.videoId || "—"} />
                  <Info label="Serving status" value={selected.primaryStatus || selected.status} />
                  <Info label="Asset group serving status" value={(selected.raw as GooglePMaxRaw).assetGroup.primaryStatus || (selected.raw as GooglePMaxRaw).assetGroup.status || "—"} />
                  <Info label="Asset source" value={(selected.raw as GooglePMaxRaw).asset.source || "—"} />
                  <Info label="Asset MIME type" value={(selected.raw as GooglePMaxRaw).asset.mimeType || "—"} />
                  <Info label="Policy approval" value={(selected.raw as GooglePMaxRaw).asset.approvalStatus || "Not returned"} />
                  <Info label="Policy review" value={(selected.raw as GooglePMaxRaw).asset.reviewStatus || "Not returned"} />
                  <Info label="Campaign channel" value={(selected.raw as GooglePMaxRaw).assetGroup.campaignChannelType || "PERFORMANCE_MAX"} />
                  <Info label="Campaign status" value={(selected.raw as GooglePMaxRaw).assetGroup.campaignPrimaryStatus || (selected.raw as GooglePMaxRaw).assetGroup.campaignStatus || "Not returned"} />
                </>}
                {selected.provider === "metaAds" && selected.recordKind === "STANDARD_AD" && <>
                  <Info label="Effective status" value={(selected.raw as MetaAd).effective_status || selected.status} />
                  <Info label="Provider issues" value={String(Array.isArray((selected.raw as MetaAd).issues_info) ? (selected.raw as MetaAd).issues_info!.length : 0)} />
                  <Info label="Failed delivery checks" value={String(Array.isArray((selected.raw as MetaAd).failed_delivery_checks) ? (selected.raw as MetaAd).failed_delivery_checks!.length : 0)} />
                </>}
              </div>
              {selected.provider === "googleAds" && selected.recordKind === "STANDARD_AD" && (selected.raw as GoogleAd).actionItems?.length ? (
                <section className="rounded-xl border border-blue-100 bg-blue-50/50 p-4">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-blue-900">Google Ads suggested improvements</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-slate-700">
                    {(selected.raw as GoogleAd).actionItems!.map((item, index) => <li key={`google-action-${index}`}>{providerReasonLabel(item)}</li>)}
                  </ul>
                </section>
              ) : null}
              {(() => {
                const diagnostics = diagnosticsForRecord(selected);
                const status = `${selected.status} ${selected.primaryStatus || ""}`.toUpperCase();
                const hasAttention = diagnostics.length > 0 || /NOT_ELIGIBLE|DISAPPROVED|LIMITED|PENDING_REVIEW|WITH_ISSUES|IN_PROCESS|FAILED|BLOCKED/.test(status);
                if (!hasAttention) return null;
                return (
                  <section className="rounded-xl border border-amber-100 bg-amber-50/50 p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-amber-900">Eligibility, policy & delivery details</h3>
                    {diagnostics.length > 0 ? (
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-slate-700">
                        {diagnostics.map((reason, index) => <li key={`provider-diagnostic-${index}`}>{reason}</li>)}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs leading-relaxed text-slate-600">
                        The provider returned a status that may affect delivery, but did not include a more specific explanation in this response. This can depend on the campaign, account, creative, destination, review state or market. Check the provider&apos;s account for the latest review details.
                      </p>
                    )}
                  </section>
                );
              })()}
              {selected.text.length > 0 && (
                <section>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">Ad copy</h3>
                  <div className="space-y-2">
                    {selected.text.map((text, index) => <p key={index} className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{text}</p>)}
                  </div>
                </section>
              )}
              {selected.cta && <Info label="Call to action" value={selected.cta} />}
              {selected.urls.length > 0 && (
                <section>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">Destination URLs</h3>
                  {selected.urls.map((url) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer" className="mb-2 block break-all rounded-lg bg-slate-50 p-3 text-xs text-blue-700 hover:underline">{url}</a>
                  ))}
                </section>
              )}
              {selected.provider === "googleAds" && selected.recordKind === "STANDARD_AD" && (
                <section>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">Performance · {googleMetricsDateRange.replace(/_/g, " ").toLowerCase()}</h3>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {(() => {
                      const metrics = (selected.raw as GoogleAd).metrics;
                      return [
                        ["Impressions", formatNumber(metrics.impressions)],
                        ["Clicks", formatNumber(metrics.clicks)],
                        ["CTR", `${(metrics.ctr || 0).toFixed(2)}%`],
                        ["Spend", moneyFromMicros(metrics.costMicros)],
                        ["Conversions", formatNumber(metrics.conversions)],
                        ["Conversion value", formatNumber(metrics.conversionsValue)],
                      ].map(([label, value]) => <Info key={label} label={label} value={value} />);
                    })()}
                  </div>
                </section>
              )}
              <details className="rounded-lg border border-slate-200 p-3">
                <summary className="cursor-pointer text-xs font-semibold text-slate-600">Raw provider response</summary>
                <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-all text-[10px] text-slate-500">{JSON.stringify(selected.raw, null, 2)}</pre>
              </details>
            </div>
            <div className="flex justify-end border-t border-slate-100 p-4">
              <button onClick={() => setSelected(null)} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white">Close</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
