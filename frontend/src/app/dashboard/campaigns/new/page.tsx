"use client";

import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import {
  CAMPAIGNS_STORAGE_KEY,
  ManagedCampaignRecord,
  readManagedCampaigns,
  writeManagedCampaigns,
} from "../../../../interfaces/campaigns.interface";
import { ClickAwayListener, Collapse } from "@mui/material";
import { InputAdornment } from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import CloseIcon from "@mui/icons-material/Close";
import {
  googlePerformanceGoalsByType,
  googleAppGoalOptionsBySubtype,
  metaOptimizationOptions,
  metaBillingOptionsByGoal,
  googleCampaignTypes,
  metaObjectiveMap,
  objectives,
  googleObjectiveFromShared,
  googleMarketingObjectiveOptions,
  googleAppSubtypeOptions,
  metaBuyingTypes,
  metaBidStrategies,
} from "@/constants/campaign-creation.constant";
import {
  ProviderConnection,
  LibraryAsset,
  CreativeVariation,
  DemoCreationJob,
  ConnectionResponse,
  GoogleCreativePack,
  GenerateCreativeResponse,
  GenerateCreativeRequest,
  GeneratedCreativeAsset,
  CreativeAssetGenerationError,
  CreativeTemplateAdContext,
} from "@/interfaces/campaign-creation.interface";
import {
  ProviderName,
  Objective,
  GoogleMarketingObjective,
  GoogleEuPoliticalStatus,
  GoogleBiddingMode,
  GooglePerformanceGoal,
  GoogleBudgetMode,
  GoogleBiddingScope,
  GoogleHotelBidStrategy,
  GoogleAppSubtype,
  GoogleAppGoalType,
  MetaBudgetLevel,
  MetaBidStrategy,
  WorkspaceView,
  CampaignPlatformFilter,
  CampaignLifecycleStatus,
  AssetKind,
  CreativeAspectRatio,
  ManagedStatus,
  CampaignExecutionMode,
  PlatformMode,
  CampaignExecutionPayload,
  MetaBuyingType,
} from "@/types/campaign-creation.type";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Paper,
  Step,
  StepButton,
  Stepper,
  Tab,
  Tabs,
  IconButton,
  MenuItem,
  TextField,
  Stack,
  Typography,
  Checkbox,
  Autocomplete,
} from "@mui/material";

import { googleAdsLookups } from "@/lib/googleAdsLookups";
import { fetchCampaignCapabilityRegistry } from "@/lib/campaign-capabilities-api";
import {
  formatCapabilityStatus,
  type CampaignCapabilityRegistry,
} from "@/interfaces/campaign-capability.interface";
import Popper from "@mui/material/Popper";
import Fade from "@mui/material/Fade";
import { useRef, useState } from "react";
import { fetchCampaignTemplates } from "@/lib/campaign-template-api";
import * as personalizers from "@/features/campaign-template-picker/campaign-template-personalization";
import CampaignTemplateBuilderGuidance from "@/features/campaign-template-picker/CampaignTemplateBuilderGuidance";
import CampaignTemplatePersonalizationProvenance from "@/features/campaign-template-picker/CampaignTemplatePersonalizationProvenance";
import { isOnboardingAiDraftStart, prepareTemplateHandoff, saveTemplateHandoff, resolveCampaignTemplate, type CampaignStart } from "@/features/campaign-template-picker/campaign-template-handoff";
import {
  readOnboardingCampaignAssetReferences,
  resolveDefaultCampaignAssetReferences,
  resolveOnboardingCampaignAssets,
  shouldRunDefaultCampaignAssetSelection,
} from "@/features/campaign-builder/onboarding-asset-handoff";
import { alternativeStarters, availablePlatforms, selectTemplatePlatforms, templatePrefill } from "@/features/campaign-builder/template-platform-selection";
import { EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS } from "@/features/campaign-builder/campaign-builder-defaults";
import { getGoogleAdsKeywordTextError, inspectGoogleAdsKeywordLines } from "@/features/campaign-builder/google-ads-keyword-validation";
import type {
  CampaignStarterTemplate,
  CampaignTemplateProvider,
  CampaignAudiencePersonaSuggestion,
  CampaignLocationTargetingSuggestion,
  CampaignDemographicTargetingSuggestion,
  CampaignTargetingSuggestions,
} from "@/features/campaign-template-picker/campaign-template-picker.types";
import AddIcon from "@mui/icons-material/Add";
import LanguageIcon from "@mui/icons-material/Language";


const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";

const GOOGLE_ADS_IMAGE_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

type NormalizedGoogleImage = {
  blob: Blob;
  mimeType: "image/jpeg" | "image/png";
  extension: "jpg" | "png";
  width: number;
  height: number;
};

type GoogleAdsProximityTargetInput = {
  address: {
    streetAddress?: string;
    cityName: string;
    provinceName?: string;
    postalCode?: string;
    countryCode: string;
  };
  radius: number;
  radiusUnits: "KILOMETERS" | "MILES";
};

type GoogleAdsProximityDraft = {
  streetAddress: string;
  cityName: string;
  provinceName: string;
  postalCode: string;
  countryCode: string;
  radius: string;
  radiusUnits: "KILOMETERS" | "MILES";
};

function getGoogleProximityTargetIdentity(target: GoogleAdsProximityTargetInput): string {
  const address = target.address;
  const radiusInKilometers = target.radiusUnits === "MILES"
    ? target.radius * 1.609344
    : target.radius;
  return JSON.stringify({
    streetAddress: address.streetAddress?.trim().toLowerCase() ?? "",
    cityName: address.cityName.trim().toLowerCase(),
    provinceName: address.provinceName?.trim().toLowerCase() ?? "",
    postalCode: address.postalCode?.trim().toLowerCase() ?? "",
    countryCode: address.countryCode.trim().toUpperCase(),
    radiusKilometers: Math.round(radiusInKilometers * 1_000_000) / 1_000_000,
  });
}

/**
 * Google Ads Image Assets currently accept JPEG and PNG only and have a 5 MB
 * upload limit. Convert WebP/GIF (and oversized JPEG/PNG) before they are
 * attached to the Google Display campaign. The original library asset remains
 * untouched; a normalized copy is saved as a regular Asset Library item.
 */
async function normalizeImageBlobForGoogleAds(
  sourceBlob: Blob,
): Promise<NormalizedGoogleImage> {
  if (!sourceBlob || sourceBlob.size === 0) {
    throw new Error("The selected image file is empty.");
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(sourceBlob);
  } catch {
    throw new Error(
      "This image format cannot be decoded by the browser for Google Ads upload.",
    );
  }

  try {
    const width = bitmap.width;
    const height = bitmap.height;
    const sourceMimeType = sourceBlob.type.toLowerCase();
    const alreadySupported =
      sourceMimeType === "image/jpeg" || sourceMimeType === "image/png";

    if (
      alreadySupported &&
      sourceBlob.size <= GOOGLE_ADS_IMAGE_UPLOAD_MAX_BYTES
    ) {
      return {
        blob: sourceBlob,
        mimeType: sourceMimeType as "image/jpeg" | "image/png",
        extension: sourceMimeType === "image/jpeg" ? "jpg" : "png",
        width,
        height,
      };
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: true });
    if (!context) {
      throw new Error("Unable to prepare this image for Google Ads upload.");
    }
    context.drawImage(bitmap, 0, 0, width, height);

    const toBlob = (type: string, quality?: number) =>
      new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, type, quality);
      });

    // Prefer PNG to preserve transparency when converting WebP/GIF.
    const pngBlob = await toBlob("image/png");
    if (!pngBlob) {
      throw new Error("Unable to convert this image to PNG.");
    }
    if (pngBlob.size <= GOOGLE_ADS_IMAGE_UPLOAD_MAX_BYTES) {
      return {
        blob: pngBlob,
        mimeType: "image/png",
        extension: "png",
        width,
        height,
      };
    }

    // If PNG exceeds Google's size limit, flatten onto white and compress to JPEG.
    context.clearRect(0, 0, width, height);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);

    for (const quality of [0.9, 0.82, 0.74, 0.66]) {
      const jpegBlob = await toBlob("image/jpeg", quality);
      if (jpegBlob && jpegBlob.size <= GOOGLE_ADS_IMAGE_UPLOAD_MAX_BYTES) {
        return {
          blob: jpegBlob,
          mimeType: "image/jpeg",
          extension: "jpg",
          width,
          height,
        };
      }
    }

    throw new Error(
      "This image is still larger than Google Ads' 5 MB image limit after conversion. Choose a smaller image.",
    );
  } finally {
    bitmap.close();
  }
}
function getLibraryAssetAspectRatio(asset: LibraryAsset): number | null {
  const storedRatio = asset.aspectRatio?.trim();
  if (storedRatio) {
    const ratioMatch = /^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/.exec(
      storedRatio,
    );
    if (ratioMatch) {
      const numerator = Number(ratioMatch[1]);
      const denominator = Number(ratioMatch[2]);
      if (numerator > 0 && denominator > 0) return numerator / denominator;
    }
    const numericRatio = Number(storedRatio);
    if (Number.isFinite(numericRatio) && numericRatio > 0) return numericRatio;
  }

  if (asset.width && asset.height && asset.width > 0 && asset.height > 0) {
    return asset.width / asset.height;
  }
  return null;
}

type LiveCampaignResource = {
  resourceType?: string;
  resourceId?: string;
};

type LiveProviderErrorDetails = {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    is_transient?: boolean;
    error_user_title?: string;
    error_user_msg?: string;
    fbtrace_id?: string;
  };
};

type MetaInstantFormResource = {
  id: string;
  pageId: string;
  name: string;
  status: string | null;
  createdTime: string | null;
  locale: string | null;
  isArchived: boolean;
  isUnavailable: boolean;
};

type MetaInstantFormLookupResponse = {
  success: boolean;
  message?: string;
  pageId?: string;
  forms?: MetaInstantFormResource[];
  pagination?: {
    hasNextPage?: boolean;
    nextCursor?: string | null;
  };
};

type MetaMessagingDestinationType =
  | "MESSENGER"
  | "INSTAGRAM_DIRECT"
  | "WHATSAPP";

type MetaMessagingDestinationResource = {
  type: MetaMessagingDestinationType;
  id: string;
  pageId: string;
  name: string;
  isAvailable: boolean;
  unavailableReason: string | null;
  whatsappNumber?: string | null;
};

type MetaMessagingDestinationLookupResponse = {
  success: boolean;
  message?: string;
  pageId?: string;
  pageName?: string | null;
  count?: number;
  destinations?: MetaMessagingDestinationResource[];
};

type MetaAdvertisableApplicationResource = {
  id: string;
  name: string;
  advertisableAppEvents: string[];
};

type MetaAdvertisableApplicationsLookupResponse = {
  success: boolean;
  message?: string;
  adAccountId?: string;
  count?: number;
  applications?: MetaAdvertisableApplicationResource[];
  pagination?: {
    hasNextPage?: boolean;
    nextCursor?: string | null;
  };
};

type MetaAdsBillingCapabilitiesResponse = {
  success: boolean;
  provider?: "metaAds";
  apiVersion: string;
  adAccountId: string;
  campaignObjective: string;
  optimizationGoal: string;
  supportedBillingEvents: string[];
  accountEligibility: "META_CHECKS_ON_AD_SET_CREATE";
  note?: string;
  message?: string;
};

type MetaBillingLookupState = {
  lookupKey: string;
  status: "loading" | "success" | "error";
  apiVersion?: string;
  supportedBillingEvents?: string[];
  note?: string;
  message?: string;
};

const META_BILLING_EVENT_LABELS: Record<string, string> = {
  IMPRESSIONS: "Impressions",
  LINK_CLICKS: "Link clicks",
  APP_INSTALLS: "App installs",
  POST_ENGAGEMENT: "Post engagement",
  PAGE_LIKES: "Page likes",
  THRUPLAY: "ThruPlay",
  OFFSITE_CONVERSIONS: "Offsite conversions",
};

function formatMetaBillingEventLabel(value: string): string {
  const normalized = value.trim().toUpperCase();
  if (META_BILLING_EVENT_LABELS[normalized]) {
    return META_BILLING_EVENT_LABELS[normalized];
  }

  return normalized
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
async function requestMetaMessagingDestinations(
  getToken: () => Promise<string | null>,
  pageId: string,
): Promise<MetaMessagingDestinationLookupResponse> {
  const token = await getToken();

  if (!token) {
    throw new Error("Unable to retrieve your authentication token.");
  }

  const url = new URL(
    `${API_BASE_URL}/api/campaigns/lookups/meta/pages/${encodeURIComponent(pageId)}/messaging-destinations`,
  );

  const response = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  const payload =
    (await response.json().catch(() => null)) as
    | MetaMessagingDestinationLookupResponse
    | null;

  if (!response.ok || payload?.success !== true) {
    throw new Error(
      payload?.message ||
      `Meta messaging destination lookup failed (${response.status}).`,
    );
  }

  return payload;
}

async function requestMetaAdvertisableApplications(
  getToken: () => Promise<string | null>,
  adAccountId: string,
  after?: string,
): Promise<MetaAdvertisableApplicationsLookupResponse> {
  const token = await getToken();

  if (!token) {
    throw new Error("Unable to retrieve your authentication token.");
  }

  const normalizedAccountId = adAccountId.trim();
  if (!/^act_?\d+$/i.test(normalizedAccountId)) {
    throw new Error("Select a valid Meta Ad Account before loading applications.");
  }

  const url = new URL(
    `${API_BASE_URL}/api/campaigns/lookups/meta/applications`,
  );
  url.searchParams.set("accountId", normalizedAccountId);

  if (after) {
    url.searchParams.set("after", after);
  }

  const response = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  const payload =
    (await response.json().catch(() => null)) as
    | MetaAdvertisableApplicationsLookupResponse
    | null;

  if (!response.ok || payload?.success !== true) {
    throw new Error(
      payload?.message ||
      `Meta application lookup failed (${response.status}).`,
    );
  }

  return payload;
}



type LiveProviderResult = {
  success?: boolean;
  accountId?: string;
  creationStatus?: string;
  deliveryStatus?: string;
  providerCampaignId?: string;
  failedStep?: string;
  error?: string;
  partialResources?: LiveCampaignResource[];
  // Successful provider operations return a keyed object; array-valued keys
  // represent multiple created resources (for example keywords/criteria).
  createdResources?: Record<string, string | string[] | undefined>;
  providerStatusCode?: number;
  providerErrorDetails?: LiveProviderErrorDetails;
};

type LiveCampaignApiResponse = {
  success?: boolean;
  partialSuccess?: boolean;
  message?: string;
  failedProviders?: string[];
  successfulProviders?: string[];
  campaign?: {
    id?: string;
    name?: string;
    createdAt?: string;
    providers?: Record<
      string,
      {
        providerCampaignId?: string;
        creationStatus?: string;
        deliveryStatus?: string;
      }
    >;
  };
  providers?: Record<string, LiveProviderResult>;
};

type CampaignCreativeTargetReference = {
  generationId: string;
  capabilityId: string;
  targetId?: string;
  templateAd?: CreativeTemplateAdContext;
  requirementId: string;
  role: GeneratedCreativeAsset["role"];
  assetIndex: number;
  platform: "googleAds" | "metaAds";
};


type MetaPageResource = {
  id: string;
  name?: string;
  tasks?: string[];
  instagram_business_account?: { id: string; username?: string } | null;
};

type MetaPageLookupResponse = {
  success: boolean;
  message?: string;
  pages?: MetaPageResource[];
  pagination?: {
    hasNextPage?: boolean;
    nextCursor?: string | null;
  };
};

async function requestMetaPageLookup(
  getToken: () => Promise<string | null>,
  after?: string,
): Promise<MetaPageLookupResponse> {
  const token = await getToken();
  if (!token) throw new Error("Unable to retrieve your authentication token.");

  const url = new URL(`${API_BASE_URL}/api/campaigns/lookups/meta/pages`);
  if (after) url.searchParams.set("after", after);

  const response = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });
  const payload = (await response.json().catch(() => null)) as
    | MetaPageLookupResponse
    | null;

  if (!response.ok || payload?.success !== true) {
    throw new Error(
      payload?.message || `Facebook Page lookup failed (${response.status}).`,
    );
  }

  return payload;
}

async function requestMetaInstantForms(
  getToken: () => Promise<string | null>,
  pageId: string,
  after?: string,
): Promise<MetaInstantFormLookupResponse> {
  const token = await getToken();

  if (!token) {
    throw new Error(
      "Unable to retrieve your authentication token.",
    );
  }

  const url = new URL(
    `${API_BASE_URL}/api/campaigns/lookups/meta/pages/${encodeURIComponent(pageId)}/instant-forms`,
  );

  if (after) {
    url.searchParams.set("after", after);
  }

  const response = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  const payload =
    (await response.json().catch(() => null)) as
    | MetaInstantFormLookupResponse
    | null;

  if (!response.ok || payload?.success !== true) {
    throw new Error(
      payload?.message ||
      `Meta Instant Form lookup failed (${response.status}).`,
    );
  }

  return payload;
}

function formatLiveResourceName(resourceType: string): string {
  const normalized = resourceType.replace(/[\s_-]/g, "").toLowerCase();
  const labels: Record<string, string> = {
    budget: "Campaign Budget",
    campaignbudget: "Campaign Budget",
    campaign: "Campaign",
    adset: "Ad Set",
    adgroup: "Ad Group",
    assetgroup: "Asset Group",
    creative: "Ad Creative",
    adcreative: "Ad Creative",
    locationcriteria: "Location Targeting",
    positivekeywords: "Positive Keywords",
    negativekeywords: "Negative Keywords",
    responsivesearchad: "Responsive Search Ad",
    ad: "Ad",
  };

  return (
    labels[normalized] ||
    resourceType.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ")
  );
}

export type AssetReviewStatus =
  | "DRAFT"
  | "APPROVED"
  | "REJECTED";

type CampaignLibraryAsset = LibraryAsset & {
  reviewStatus?: AssetReviewStatus;
  reviewedAt?: string | null;
  reviewedByUserId?: string | null;
};

function normalizeConnection(
  provider?: Partial<ProviderConnection>,
): ProviderConnection {
  return {
    connected: Boolean(provider?.connected),
    accounts: Array.isArray(provider?.accounts) ? provider.accounts : [],
    selectedAccountId:
      typeof provider?.selectedAccountId === "string"
        ? provider.selectedAccountId
        : null,
  };
}

function getAccountRecord(account: unknown): Record<string, unknown> | null {
  return account && typeof account === "object"
    ? (account as Record<string, unknown>)
    : null;
}

function getAccountId(account: unknown): string | null {
  if (typeof account === "string" && account.trim()) return account.trim();
  const item = getAccountRecord(account);
  if (!item) return null;

  const id =
    item.resourceName ??
    item.resource_name ??
    item.customerId ??
    item.customer_id ??
    item.accountId ??
    item.account_id ??
    item.id;

  return id === undefined || id === null || String(id).trim() === ""
    ? null
    : String(id).trim();
}

function getAccountName(account: unknown): string {
  if (typeof account === "string") return account;
  const item = getAccountRecord(account);
  if (!item) return "Advertising account";

  const name =
    item.descriptiveName ??
    item.descriptive_name ??
    item.accountName ??
    item.account_name ??
    item.business_name ??
    item.name;

  return typeof name === "string" && name.trim()
    ? name.trim()
    : getAccountId(account) || "Advertising account";
}

function getAccountCurrency(account: unknown): string | null {
  const item = getAccountRecord(account);
  if (!item) return null;
  const currency = item.currencyCode ?? item.currency_code ?? item.currency;
  return typeof currency === "string" && currency.trim()
    ? currency.trim().toUpperCase()
    : null;
}

function selectedAccount(connection: any): unknown | null {
  return (
    connection.accounts?.find(
      (account: any) => getAccountId(account) === connection.selectedAccountId,
    ) ?? null
  );
}

function selectedAccountLabel(connection: any): string {
  const account = selectedAccount(connection);
  return account
    ? getAccountName(account)
    : connection.selectedAccountId || "No account selected";
}

function selectedCurrency(connection: any): string {
  const account = selectedAccount(connection);
  return getAccountCurrency(account) || "account currency";
}

function asObject(value: unknown): Record<string, any> {
  return value && typeof value === "object"
    ? (value as Record<string, any>)
    : {};
}

function normalizeProviderCampaignStatus(
  provider: ProviderName,
  row: Record<string, any>,
): CampaignLifecycleStatus {
  const rawStatus = String(row.status ?? "").toUpperCase();
  const effectiveStatus = String(row.effective_status ?? "").toUpperCase();

  if (
    ["REMOVED", "ARCHIVED", "DELETED"].includes(rawStatus) ||
    ["REMOVED", "ARCHIVED", "DELETED"].includes(effectiveStatus)
  ) {
    return "ARCHIVED";
  }

  if (
    rawStatus === "PAUSED" ||
    (provider === "metaAds" &&
      ["PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED"].includes(effectiveStatus))
  ) {
    return "PAUSED";
  }

  if (["ENABLED", "ACTIVE"].includes(rawStatus)) return "ACTIVE";
  return "DRAFT";
}

function formatCurrencyAmount(amount: number, currencyCode: string): string {
  if (!Number.isFinite(amount)) return "Not reported";
  if (!/^[A-Z]{3}$/.test(currencyCode)) return String(amount);

  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currencyCode,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currencyCode} ${amount.toFixed(2)}`;
  }
}

// Meta campaign budget fields are expressed in the currency's smallest unit.
function formatMetaBudgetAmount(
  value: unknown,
  currencyCode: string,
): string | null {
  if (value === undefined || value === null || value === "") return null;
  const minorUnits = Number(value);
  if (!Number.isFinite(minorUnits)) return null;
  if (!/^[A-Z]{3}$/.test(currencyCode)) {
    return `${minorUnits} minor units`;
  }

  try {
    const fractionDigits = new Intl.NumberFormat("en", {
      style: "currency",
      currency: currencyCode,
    }).resolvedOptions().maximumFractionDigits;
    return formatCurrencyAmount(
      minorUnits / 10 ** fractionDigits,
      currencyCode,
    );
  } catch {
    return `${minorUnits} minor units`;
  }
}

function formatCampaignDate(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function mapCampaignListResponse(
  responseData: unknown,
  connections: { googleAds: ProviderConnection; metaAds: ProviderConnection },
): ManagedCampaignRecord[] {
  const response = asObject(responseData);
  const providerResults = asObject(response.providers);
  const savedCampaigns = Array.isArray(response.savedCampaigns)
    ? response.savedCampaigns.map(asObject)
    : [];

  const providers: any = ["googleAds", "metaAds"];
  const records: any[] = [];

  for (const provider of providers) {
    const providerResult = asObject(providerResults[provider]);
    if (providerResult.success !== true) continue;

    const campaigns = asObject(providerResult.data).campaigns;
    if (!Array.isArray(campaigns)) continue;

    const currencyCode = selectedCurrency(connections[provider]);
    const accountLabel = selectedAccountLabel(connections[provider]);

    for (const item of campaigns) {
      const row = asObject(item);
      const providerCampaignId = String(
        row.id ?? row.campaign?.id ?? "",
      ).trim();
      if (!providerCampaignId) continue;

      const savedCampaign = savedCampaigns.find((saved) => {
        const savedProvider = asObject(asObject(saved.providers)[provider]);
        const savedId = String(
          savedProvider.providerCampaignId ?? savedProvider.campaignId ?? "",
        );
        const savedAccountId = String(savedProvider.accountId ?? "");
        const responseAccountId = String(providerResult.accountId ?? "");
        return (
          savedId === providerCampaignId &&
          (!savedAccountId ||
            !responseAccountId ||
            savedAccountId === responseAccountId)
        );
      });

      const savedProvider = savedCampaign
        ? asObject(asObject(savedCampaign.providers)[provider])
        : {};
      const campaignName = String(
        savedCampaign?.name ??
        row.name ??
        row.campaign?.name ??
        "Unnamed campaign",
      );

      let budgetLabel = "Not reported";
      if (provider === "googleAds") {
        const budget = asObject(row.budget);
        const amount = Number(budget.amount);
        if (
          budget.amount !== null &&
          budget.amount !== undefined &&
          Number.isFinite(amount)
        ) {
          const currency = String(budget.currencyCode ?? currencyCode);
          const rendered = formatCurrencyAmount(amount, currency);
          budgetLabel = `${rendered}${budget.type === "daily" ? " / day" : budget.type === "lifetime" ? " total" : ""}`;
        }
      } else {
        const daily = formatMetaBudgetAmount(row.daily_budget, currencyCode);
        const lifetime = formatMetaBudgetAmount(
          row.lifetime_budget,
          currencyCode,
        );
        if (daily) budgetLabel = `${daily} / day`;
        else if (lifetime) budgetLabel = `${lifetime} lifetime`;
        else budgetLabel = "Budget managed at Ad Set level or not reported";
      }

      const objective =
        savedCampaign?.objective ?? row.objective ?? row.channelType ?? "—";
      const campaignType =
        provider === "googleAds"
          ? `Google ${String(row.channelType ?? "Campaign").replaceAll("_", " ")}`
          : `Meta ${String(row.buying_type ?? "Campaign").replaceAll("_", " ")}`;
      const creationStatusRaw = String(
        savedProvider.creationStatus ?? "created",
      ).toLowerCase();
      const creationStatus =
        creationStatusRaw === "partial" ||
          creationStatusRaw === "partial_success"
          ? "PARTIAL_SUCCESS"
          : creationStatusRaw === "failed"
            ? "FAILED"
            : "SUCCESS";

      records.push({
        id: `${provider}:${providerCampaignId}`,
        groupId: String(
          savedCampaign?._id ??
          savedCampaign?.id ??
          `${provider}:${providerCampaignId}`,
        ),
        name: campaignName,
        provider,
        campaignType,
        googleCampaignType:
          provider === "googleAds" ? (row.channelType ?? undefined) : undefined,
        objective,
        budgetLabel,
        status: normalizeProviderCampaignStatus(provider, row),
        creationStatus,
        accountLabel:
          accountLabel === "No account selected"
            ? String(providerResult.accountId ?? accountLabel)
            : accountLabel,
        createdAt: formatCampaignDate(
          savedCampaign?.createdAt ?? row.created_time ?? row.createdAt,
        ),
        updatedAt: formatCampaignDate(
          row.updated_time ??
          savedCampaign?.updatedAt ??
          savedCampaign?.createdAt,
        ),
        source: "LIVE",
        providerCampaignId,
        providerAccountId: providerResult.accountId ?? row.account_id ?? null,
        providerStatus: row.status ?? null,
        effectiveStatus:
          row.effective_status ??
          row.primaryStatus ??
          row.servingStatus ??
          null,
        objectiveRaw: row.objective ?? null,
        metrics: row.metrics ?? null,
      });
    }
  }

  return records as unknown as ManagedCampaignRecord[];
}

function isPositiveAmount(value: string): boolean {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0;
}

type MetaAppStorePlatform = "ANDROID" | "IOS";

type MetaAppStoreListingResolution =
  | {
    valid: true;
    platform: MetaAppStorePlatform;
    url: string;
    storeListingId: string;
  }
  | {
    valid: false;
    message: string;
  };

/**
 * Resolve a platform-specific public store listing for a Meta App.
 * The Meta Application ID is a separate identifier; it must not be compared
 * with the Android package name or Apple numeric store listing ID.
 */
function resolveMetaAppStoreListing(
  value: string,
  platform: string,
): MetaAppStoreListingResolution {
  const rawValue = value.trim();

  if (platform !== "ANDROID" && platform !== "IOS") {
    return {
      valid: false,
      message: "Choose whether the promoted app is published on Google Play (Android) or Apple App Store (iOS).",
    };
  }

  if (!rawValue) {
    return {
      valid: false,
      message: "Enter the public store listing URL for the selected Meta application.",
    };
  }

  let url: URL;
  try {
    url = new URL(rawValue);
  } catch {
    return {
      valid: false,
      message: "Enter a valid Google Play or Apple App Store listing URL.",
    };
  }

  if (url.protocol !== "https:" || url.username || url.password) {
    return {
      valid: false,
      message: "Use a public HTTPS store listing URL without embedded credentials.",
    };
  }

  const hostname = url.hostname.toLowerCase();
  let storeListingId = "";

  if (platform === "ANDROID") {
    if (hostname !== "play.google.com" && hostname !== "www.play.google.com") {
      return {
        valid: false,
        message: "Android apps require a Google Play listing URL from play.google.com.",
      };
    }

    if (url.pathname.replace(/\/$/, "") !== "/store/apps/details") {
      return {
        valid: false,
        message: "Use the Google Play app details URL, not a search, category or publisher URL.",
      };
    }

    storeListingId = url.searchParams.get("id")?.trim() ?? "";
    if (!/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(storeListingId)) {
      return {
        valid: false,
        message: "The Google Play URL must contain a valid Android package name in its id parameter.",
      };
    }
  } else {
    if (
      hostname !== "apps.apple.com" &&
      hostname !== "www.apps.apple.com" &&
      hostname !== "itunes.apple.com"
    ) {
      return {
        valid: false,
        message: "iOS apps require an Apple App Store listing URL from apps.apple.com.",
      };
    }

    const match = url.pathname.match(/(?:^|\/)id(\d+)(?:\/|$)/i);
    storeListingId = match?.[1] ?? "";
    if (!/^\d{6,}$/.test(storeListingId)) {
      return {
        valid: false,
        message: "The Apple App Store URL must contain the numeric app ID, for example /id1234567890.",
      };
    }
  }

  url.hash = "";

  return {
    valid: true,
    platform,
    url: url.toString(),
    storeListingId,
  };
}

type GoogleAppStore = "GOOGLE_APP_STORE" | "APPLE_APP_STORE";

type GoogleAppIdentityResolution =
  | {
    valid: true;
    normalizedAppId: string;
    source: "NATIVE_ID" | "STORE_URL";
  }
  | {
    valid: false;
    message: string;
  };

/**
 * Google Ads AppCampaignSetting.app_id accepts the native store identifier:
 * - Google Play: the Android application/package ID (for example com.example.app)
 * - Apple App Store: the numeric App Store ID
 *
 * Users may enter either the native ID or the canonical store listing URL.
 * This validates format and extracts the ID; it does not prove that the app
 * is published, available in the target country, or eligible for App campaigns.
 */
function resolveGoogleAppIdentity(
  value: string,
  appStore: string,
): GoogleAppIdentityResolution {
  const rawValue = value.trim();

  if (!rawValue) {
    return {
      valid: false,
      message: "Enter the app's Google Play package name or Apple App Store numeric ID.",
    };
  }

  if (appStore !== "GOOGLE_APP_STORE" && appStore !== "APPLE_APP_STORE") {
    return {
      valid: false,
      message: "Select Google Play or Apple App Store.",
    };
  }

  let normalizedAppId = rawValue;
  let source: "NATIVE_ID" | "STORE_URL" = "NATIVE_ID";
  const looksLikeUrl = /^[a-z][a-z0-9+.-]*:\/\//i.test(rawValue);

  if (looksLikeUrl) {
    let url: URL;

    try {
      url = new URL(rawValue);
    } catch {
      return {
        valid: false,
        message: "Enter a valid Google Play or Apple App Store listing URL.",
      };
    }

    if (url.protocol !== "https:") {
      return {
        valid: false,
        message: "Use the HTTPS URL from the official app store listing.",
      };
    }

    const hostname = url.hostname.toLowerCase();

    if (appStore === "GOOGLE_APP_STORE") {
      if (
        hostname !== "play.google.com" &&
        hostname !== "www.play.google.com"
      ) {
        return {
          valid: false,
          message: "The selected store is Google Play. Paste a play.google.com listing URL or enter the Android package name.",
        };
      }

      if (!/^\/store\/apps\/details\/?$/.test(url.pathname)) {
        return {
          valid: false,
          message: "Use a Google Play app details URL, not a search or category URL.",
        };
      }

      normalizedAppId = url.searchParams.get("id")?.trim() ?? "";
      if (!normalizedAppId) {
        return {
          valid: false,
          message: "The Google Play URL is missing its app package ID (the id query parameter).",
        };
      }
    } else {
      if (
        hostname !== "apps.apple.com" &&
        hostname !== "www.apps.apple.com" &&
        hostname !== "itunes.apple.com"
      ) {
        return {
          valid: false,
          message: "The selected store is Apple App Store. Paste an apps.apple.com listing URL or enter its numeric App Store ID.",
        };
      }

      const appStoreIdMatch = url.pathname.match(/(?:^|\/)id(\d+)(?:\/|$)/i);
      if (!appStoreIdMatch?.[1]) {
        return {
          valid: false,
          message: "The Apple App Store URL must contain its numeric ID segment, such as /id1234567890.",
        };
      }

      normalizedAppId = appStoreIdMatch[1];
    }

    source = "STORE_URL";
  }

  if (appStore === "GOOGLE_APP_STORE") {
    // Android application IDs have at least two dot-separated segments.
    // Each segment starts with a letter and contains letters, digits or _.
    const packageNamePattern =
      /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/;

    if (!packageNamePattern.test(normalizedAppId)) {
      return {
        valid: false,
        message: "Enter a valid Android application ID (for example com.example.app) or a Google Play details URL.",
      };
    }
  } else if (!/^\d+$/.test(normalizedAppId)) {
    return {
      valid: false,
      message: "Enter the numeric Apple App Store ID (for example 1234567890) or an Apple App Store listing URL.",
    };
  }

  return {
    valid: true,
    normalizedAppId,
    source,
  };
}

type GoogleAdsLookupOption = {
  id?: string | number;
  name?: string;
  canonicalName?: string;
  canonical_name?: string;
  descriptiveName?: string;
  descriptive_name?: string;
  resourceName?: string;
  resource_name?: string;
  countryCode?: string;
  country_code?: string;
  targetType?: string;
  target_type?: string;
  type?: string;
  status?: string;
  membershipStatus?: string;
  accessReason?: string;
  description?: string;
  category?: string;
  primaryForGoal?: boolean;
  currencyCode?: string;
  attachedCampaignCount?: number;
  merchantCenterId?: string | number;
  productLinkId?: string | number;
  code?: string;
  targetable?: boolean;
};

type MetaCampaignLookupOption = {
  id?: string | number;
  key?: string | number;
  name?: string;
  label?: string;
  description?: string;
  type?: string;
  country_code?: string;
  countryCode?: string;
  country_name?: string;
  region?: string;
  region_name?: string;
  city?: string;
  radius?: number;
  distance_unit?: string;
  path?: string[];
  targeting?: Record<string, any>;
  targeting_spec?: Record<string, any>;
  approximate_count_lower_bound?: number;
  approximate_count_upper_bound?: number;
  subtype?: string;
  [key: string]: unknown;
};

type MetaPixelResource = {
  id: string;
  name: string;
  lastFiredTime: string | null;
  creationTime: string | null;
  isUnavailable: boolean;
};

type MetaPixelLookupResponse = {
  success: boolean;
  message?: string;
  adAccountId?: string;
  pixels?: MetaPixelResource[];
  pagination?: {
    hasNextPage?: boolean;
    nextCursor?: string | null;
  };
};

type MetaPixelEventOption = {
  eventName: string;
  customEventType: string;
  isObserved: boolean;
  eventCount: number;
  lastSeenAt: string | null;
};

type MetaPixelEventsResponse = {
  success: boolean;
  message?: string;
  pixelId?: string;
  eventOptions?: MetaPixelEventOption[];
  observedEvents?: Array<{
    eventName: string;
    count: number;
    customEventType: string | null;
    isStandardConversionEvent: boolean;
  }>;
};

type MetaCustomConversionResource = {
  id: string;
  name: string;
  accountId?: string;
  customEventType?: string;
  description?: string;
  creationTime?: string;
  firstFiredTime?: string;
  lastFiredTime?: string;
  eventSourceType?: string;
  sourcePixelId: string;
  sourcePixelIds: string[];
  isArchived: boolean;
  isUnavailable: boolean;
  rule?: string;
};

type MetaCustomConversionLookupResponse = {
  success: boolean;
  message?: string;
  customConversions?: MetaCustomConversionResource[];
  pagination?: {
    hasNextPage?: boolean;
    nextCursor?: string | null;
  };
};

type MetaProductCatalogResource = {
  id: string;
  name: string;
  vertical?: string | null;
  productCount?: number;
  feedCount?: number;
  isCatalogSegment?: boolean;
  isLocalCatalog?: boolean;
  sources?: string[];
  businesses?: Array<{
    id: string;
    name?: string | null;
    relationship?: string;
  }>;
};

type MetaProductSetResource = {
  id: string;
  name: string;
  productCount?: number;
  filter?: unknown;
};

type MetaCatalogLookupResponse = {
  success: boolean;
  message?: string;
  adAccountId?: string;
  count?: number;
  catalogs?: MetaProductCatalogResource[];
  truncated?: boolean;
  warnings?: string[];
};

type MetaProductSetLookupResponse = {
  success: boolean;
  message?: string;
  adAccountId?: string;
  catalog?: MetaProductCatalogResource;
  count?: number;
  productSets?: MetaProductSetResource[];
  truncated?: boolean;
};

async function requestMetaCustomConversions(
  getToken: () => Promise<string | null>,
  pixelId: string,
  after?: string,
): Promise<MetaCustomConversionLookupResponse> {
  const token = await getToken();

  if (!token) {
    throw new Error(
      "Unable to retrieve your authentication token.",
    );
  }

  const url = new URL(
    `${API_BASE_URL}/api/campaigns/lookups/meta/custom-conversions`,
  );

  url.searchParams.set("pixelId", pixelId);

  if (after) {
    url.searchParams.set("after", after);
  }

  const response = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  const payload =
    (await response.json().catch(() => null)) as
    | MetaCustomConversionLookupResponse
    | null;

  if (!response.ok || payload?.success !== true) {
    throw new Error(
      payload?.message ||
      `Meta Custom Conversion lookup failed (${response.status}).`,
    );
  }

  return payload;
}
async function requestMetaPixels(
  getToken: () => Promise<string | null>,
): Promise<MetaPixelLookupResponse> {
  const token = await getToken();

  if (!token) {
    throw new Error("Unable to retrieve your authentication token.");
  }

  const response = await fetch(
    `${API_BASE_URL}/api/campaigns/lookups/meta/pixels`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      cache: "no-store",
    },
  );

  const payload = (await response.json().catch(() => null)) as
    | MetaPixelLookupResponse
    | null;

  if (!response.ok || payload?.success !== true) {
    throw new Error(
      payload?.message ||
      `Meta Pixel lookup failed (${response.status}).`,
    );
  }

  return payload;
}

async function requestMetaPixelEvents(
  getToken: () => Promise<string | null>,
  pixelId: string,
): Promise<MetaPixelEventsResponse> {
  const token = await getToken();

  if (!token) {
    throw new Error("Unable to retrieve your authentication token.");
  }

  const response = await fetch(
    `${API_BASE_URL}/api/campaigns/lookups/meta/pixels/${encodeURIComponent(pixelId)}/events?days=7`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      cache: "no-store",
    },
  );

  const payload = (await response.json().catch(() => null)) as
    | MetaPixelEventsResponse
    | null;

  if (!response.ok || payload?.success !== true) {
    throw new Error(
      payload?.message ||
      `Meta Pixel event lookup failed (${response.status}).`,
    );
  }

  return payload;
}

function getMetaLookupRows(payload: unknown): MetaCampaignLookupOption[] {
  const root = asObject(payload);
  const data = asObject(root.data);
  const nested = asObject(data.data);
  const candidates = [
    root.results,
    root.audiences,
    root.locations,
    Array.isArray(root.data) ? root.data : null,
    data.results,
    data.audiences,
    data.locations,
    Array.isArray(data.data) ? data.data : null,
    nested.results,
    nested.audiences,
    nested.locations,
    nested.data,
  ];
  const rows = candidates.find(Array.isArray);
  return (rows ?? []) as MetaCampaignLookupOption[];
}

function getMetaLookupId(option: MetaCampaignLookupOption): string {
  const value = option.id ?? option.key ?? option.resourceName ?? option.resource_name;
  return value === undefined || value === null ? "" : String(value).trim();
}

function getMetaLookupLabel(option: MetaCampaignLookupOption): string {
  const path = Array.isArray(option.path) ? option.path.join(" / ") : "";
  const label = option.name ?? option.label ?? path;
  return String(label || getMetaLookupId(option));
}

function appendUniqueValues(current: string, values: string[], separator = "\n") {
  const existing = current
    .split(/[\n,]/)
    .map((value) => value.trim())
    .filter(Boolean);
  const next = new Set(existing);
  values.map((value) => value.trim()).filter(Boolean).forEach((value) => next.add(value));
  return [...next].join(separator);
}

type MetaCityDistanceUnit = "kilometer" | "mile";

function normalizeMetaCountryCodes(value: string): string[] {
  return [...new Set(
    value
      .split(/[\n,]+/)
      .map((item) => item.trim().toUpperCase())
      .filter(Boolean),
  )];
}

function buildMetaGeoLocationPayload(input: {
  countries: string;
  regionKeys: string[];
  cityKeys: string[];
  zipKeys: string[];
  cityRadius: string;
  cityDistanceUnit: MetaCityDistanceUnit;
}): Record<string, unknown> {
  const splitValues = (value: string) =>
    value
      .split(/[\n,]+/)
      .map((item) => item.trim())
      .filter(Boolean);

  const normalized: Record<string, unknown> = {};
  const countries = splitValues(input.countries).map((code) => code.toUpperCase());
  const regions = [...new Set(input.regionKeys.map((key) => key.trim()).filter(Boolean))];
  const cities = [...new Set(input.cityKeys.map((key) => key.trim()).filter(Boolean))];
  const zips = [...new Set(input.zipKeys.map((key) => key.trim()).filter(Boolean))];

  // Meta supports several included/excluded location categories together.
  // Do not choose only one category based on a priority chain.
  if (countries.length) normalized.countries = [...new Set(countries)];
  if (regions.length) normalized.regions = regions.map((key) => ({ key }));
  if (cities.length) {
    const radius = Number(input.cityRadius);
    if (!Number.isFinite(radius) || radius <= 0) {
      throw new Error("City radius must be a number greater than zero.");
    }
    normalized.cities = cities.map((key) => ({
      key,
      radius,
      distance_unit: input.cityDistanceUnit,
    }));
  }
  if (zips.length) {
    normalized.zips = zips.map((key) => ({ key: key.toUpperCase() }));
  }

  return normalized;
}

async function fetchMetaCampaignLookupOptions(
  apiBaseUrl: string,
  token: string,
  endpoint: string,
  params: Record<string, string> = {},
): Promise<MetaCampaignLookupOption[]> {
  const url = new URL(`${apiBaseUrl.replace(/\/$/, "")}/api/campaigns/${endpoint}`);
  Object.entries(params).forEach(([key, value]) => {
    if (value) url.searchParams.set(key, value);
  });

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => null);
  const root = asObject(payload);
  if (!response.ok || root.success === false) {
    throw new Error(
      String(root.message ?? root.error ?? `Meta ${endpoint} lookup failed (${response.status}).`),
    );
  }
  return getMetaLookupRows(payload).filter((item) => Boolean(getMetaLookupId(item)));
}

async function fetchMetaCommerceLookup<T>(
  apiBaseUrl: string,
  token: string,
  endpoint: string,
): Promise<T> {
  const url = `${apiBaseUrl.replace(/\/$/, "")}/api/campaigns/lookups/meta/${endpoint.replace(/^\/+/, "")}`;
  const response = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => null);
  const root = asObject(payload);
  if (!response.ok || root.success !== true) {
    throw new Error(
      String(root.message ?? root.error ?? `Meta commerce lookup failed (${response.status}).`),
    );
  }
  return payload as T;
}

async function fetchMetaAdsBillingCapabilities(
  apiBaseUrl: string,
  token: string,
  input: {
    accountId: string;
    objective: string;
    optimizationGoal: string;
  },
  signal?: AbortSignal,
): Promise<MetaAdsBillingCapabilitiesResponse> {
  const url = new URL(
    `${apiBaseUrl.replace(/\/$/, "")}/api/campaigns/lookups/meta/billing-events`,
  );
  url.searchParams.set("accountId", input.accountId.trim());
  url.searchParams.set("objective", input.objective.trim().toUpperCase());
  url.searchParams.set("optimizationGoal", input.optimizationGoal.trim().toUpperCase());

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
    cache: "no-store",
    signal,
  });
  const payload = (await response.json().catch(() => null)) as
    | MetaAdsBillingCapabilitiesResponse
    | null;

  if (!response.ok || payload?.success !== true) {
    throw new Error(
      payload?.message ||
      `Meta billing-event lookup failed (${response.status}).`,
    );
  }

  const supportedBillingEvents = Array.isArray(payload.supportedBillingEvents)
    ? [...new Set(
      payload.supportedBillingEvents
        .filter((event): event is string => typeof event === "string")
        .map((event) => event.trim().toUpperCase())
        .filter(Boolean),
    )]
    : [];

  if (supportedBillingEvents.length === 0) {
    throw new Error(
      "AdSyntra did not return any billing events for this Meta campaign setup. Review the campaign objective and optimization goal.",
    );
  }

  return {
    ...payload,
    supportedBillingEvents,
  };
}

function normalizeGoogleCustomerId(value: string): string {
  return value
    .trim()
    .replace(/^customers\//i, "")
    .replace(/-/g, "");
}

function getGoogleLookupRows(
  payload: unknown,
  keys: string[],
): GoogleAdsLookupOption[] {
  const root = asObject(payload);
  const data = asObject(root.data);
  const nested = asObject(data.data);

  const candidates = [
    root.items,
    root.results,
    Array.isArray(root.data) ? root.data : null,
    data.items,
    data.results,
    ...keys.map((key) => root[key]),
    ...keys.map((key) => data[key]),
    ...keys.map((key) => nested[key]),
  ];

  const rows = candidates.find(Array.isArray);

  return (rows ?? []) as GoogleAdsLookupOption[];
}

function getGoogleLookupResourceName(
  option: GoogleAdsLookupOption,
  prefix?: string,
): string {
  const resourceName = option.resourceName ?? option.resource_name;

  if (typeof resourceName === "string" && resourceName.trim()) {
    return resourceName.trim();
  }

  const id = String(option.id ?? "").trim();

  if (!id) return "";
  if (id.includes("/")) return id;

  return prefix && /^\d+$/.test(id) ? `${prefix}/${id}` : "";
}

function getGoogleLookupLabel(option: GoogleAdsLookupOption): string {
  return String(
    option.canonicalName ??
    option.canonical_name ??
    option.name ??
    option.descriptiveName ??
    option.descriptive_name ??
    option.resourceName ??
    option.resource_name ??
    "",
  );
}

function getGoogleMerchantCenterId(option: GoogleAdsLookupOption): string {
  const id = String(option.merchantCenterId ?? option.id ?? "").trim();
  return /^\d+$/.test(id) ? id : "";
}

function hasSelectedGoogleMerchantCenter(
  options: GoogleAdsLookupOption[],
  selectedId: string,
): boolean {
  const normalizedSelectedId = selectedId.trim();
  return Boolean(
    normalizedSelectedId &&
    options.some(
      (option) => getGoogleMerchantCenterId(option) === normalizedSelectedId,
    ),
  );
}

function toggleGoogleResourceName(
  current: string,
  resourceName: string,
  checked: boolean,
): string {
  const values = current
    .split(/[\n,]+/)
    .map((value) => value.trim())
    .filter(Boolean);

  const next = new Set(values);

  if (checked) {
    next.add(resourceName);
  } else {
    next.delete(resourceName);
  }

  return [...next].join("\n");
}
async function fetchGoogleLookupOptions(

  apiBaseUrl: string,
  token: string,
  customerId: string,
  endpoint: string,
  responseKeys: string[],
  resourcePrefix?: string,
  params: Record<string, string> = {},
): Promise<GoogleAdsLookupOption[]> {
  const url = new URL(
    `${apiBaseUrl.replace(/\/+$/, "")}/api/campaigns/lookups/google/${endpoint}`,
  );

  url.searchParams.set("customerId", customerId);

  Object.entries(params).forEach(([key, value]) => {
    if (value) url.searchParams.set(key, value);
  });

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  const payload = await response.json().catch(() => null);
  const root = asObject(payload);
  const data = asObject(root.data);

  if (!response.ok || root.success === false) {
    const message =
      root.message ??
      (typeof root.error === "string" ? root.error : "") ??
      asObject(root.error).message;

    throw new Error(
      String(
        message || `Google Ads ${endpoint} lookup failed (${response.status}).`,
      ),
    );
  }

  const returnedAccountId = root.accountId ?? data.accountId ?? data.customerId;

  if (
    returnedAccountId &&
    normalizeGoogleCustomerId(String(returnedAccountId)) !== customerId
  ) {
    throw new Error(
      "Google Ads lookup returned data for a different customer account.",
    );
  }

  return getGoogleLookupRows(payload, responseKeys).filter((item) =>
    Boolean(getGoogleLookupResourceName(item, resourcePrefix)),
  );
}

type GoogleMerchantCenterLink = {
  id?: string;
  name?: string;
  merchantCenterId?: string;
  productLinkId?: string;
  resourceName?: string;
  type?: string;
};

type GoogleHotelCenterLink = {
  id?: string;
  name?: string;
  hotelCenterId?: string;
  productLinkInvitationId?: string;
  resourceName?: string;
  type?: string;
  status?: string;
};

type GoogleHotelCenterLookupResponse = {
  count?: number;
  hotelCenterLinks?: GoogleHotelCenterLink[];
  pendingInvitations?: GoogleHotelCenterLink[];
  invitations?: GoogleHotelCenterLink[];
};

type GoogleMerchantCenterDataSource = {
  dataSourceId?: string;
  name?: string;
  resourceName?: string;
  displayName?: string;
  type?: string;
  feedLabel?: string | null;
  contentLanguage?: string | null;
  countries?: string[];
  primaryProductDataSource?: {
    feedLabel?: string | null;
    contentLanguage?: string | null;
    countries?: string[];
  };
};

type GoogleMerchantCenterFeedLabelOption = {
  feedLabel: string;
  contentLanguage: string;
  countries?: string[];
};

type GoogleMerchantCenterProduct = {
  id?: string;
  offerId?: string;
  title?: string;
  brand?: string;
  availability?: string;
  thumbnailLink?: string;
};

async function fetchGoogleMerchantCenterLookup<T>(
  apiBaseUrl: string,
  token: string,
  endpoint: string,
  params: Record<string, string> = {},
): Promise<T> {
  const url = new URL(
    `${apiBaseUrl.replace(/\/+$/, "")}/api/campaigns/lookups/google/${endpoint}`,
  );
  Object.entries(params).forEach(([key, value]) => {
    if (value) url.searchParams.set(key, value);
  });

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  const payload = await response.json().catch(() => null);
  const root = asObject(payload);
  const apiError = asObject(root.error);

  const message =
    typeof root.error === "string"
      ? root.error
      : apiError.message ?? root.message;

  if (!response.ok || root.success !== true) {
    throw new Error(
      String(
        message ||
        `Merchant Center ${endpoint} lookup failed (${response.status}).`,
      ),
    );
  }

  if (!root.data || typeof root.data !== "object") {
    throw new Error(
      `Merchant Center ${endpoint} returned an invalid response.`,
    );
  }

  return root.data as T;
}

function getMerchantCenterLinkId(
  link: GoogleMerchantCenterLink,
): string {
  return String(link.merchantCenterId ?? link.id ?? "").trim();
}

function getHotelCenterLinkId(link: GoogleHotelCenterLink): string {
  const id = String(link.hotelCenterId ?? link.id ?? "").trim();
  return /^\d+$/.test(id) ? id : "";
}

type MetaPlacementOption = { value: string; label: string };

const META_MANUAL_PLACEMENT_OPTIONS: Record<string, MetaPlacementOption[]> = {
  facebook: [
    { value: "feed", label: "Facebook Feed" },
    { value: "story", label: "Facebook Stories" },
    { value: "video_feeds", label: "Facebook Video Feeds" },
    { value: "right_hand_column", label: "Right Column" },
    { value: "marketplace", label: "Marketplace" },
    { value: "instream_video", label: "In-stream Video" },
    { value: "facebook_reels", label: "Facebook Reels" },
  ],
  instagram: [
    { value: "stream", label: "Instagram Feed" },
    { value: "story", label: "Instagram Stories" },
    { value: "reels", label: "Instagram Reels" },
    { value: "ig_search", label: "Instagram Search" },
  ],
  messenger: [
    { value: "messenger_home", label: "Messenger Inbox" },
    { value: "sponsored_messages", label: "Sponsored Messages" },
  ],
  audience_network: [
    { value: "classic", label: "Native, Banner and Interstitial" },
    { value: "instream_video", label: "In-stream Video" },
    { value: "rewarded_video", label: "Rewarded Video" },
  ],
};

type MetaManualPlacementPolicy = {
  allowedPlatforms?: string[];
  allowedPositionsByPlatform?: Record<string, string[]>;
  message?: string;
};

/**
 * Conservative placement rules sourced from Meta's objective/placement
 * compatibility reference. Keep this aligned with the backend validator and
 * the configured Meta Graph API v26.0 placement catalogue.
 */
function getMetaManualPlacementPolicy(
  objective: string,
  optimizationGoal: string,
  destinationType: string,
  messagingType: string,
): MetaManualPlacementPolicy {
  if (objective === "OUTCOME_AWARENESS") {
    return {
      allowedPlatforms: ["facebook", "instagram", "audience_network"],
      allowedPositionsByPlatform: {
        facebook: ["feed", "video_feeds", "instream_video", "story"],
        instagram: ["stream"],
        audience_network: ["classic", "instream_video"],
      },
      message: "Meta Awareness manual placements are limited here to the documented Facebook, Instagram Feed and Audience Network inventory. Messenger, Instagram Reels/Search/Explore and other positions are hidden for this objective.",
    };
  }

  if (
    objective === "OUTCOME_LEADS" &&
    optimizationGoal === "LEAD_GENERATION" &&
    destinationType === "INSTANT_FORM"
  ) {
    return {
      allowedPlatforms: ["facebook", "instagram"],
      allowedPositionsByPlatform: {
        facebook: ["feed", "story"],
        instagram: ["stream"],
      },
      message: "For Meta Instant Form lead generation, AdSyntra limits manual placements to the documented Facebook Feed/Stories and Instagram Feed combinations. Messenger and Audience Network are unavailable in this configuration.",
    };
  }

  if (
    objective === "OUTCOME_APP_PROMOTION" &&
    optimizationGoal === "APP_INSTALLS" &&
    destinationType === "APP"
  ) {
    return {
      allowedPlatforms: ["facebook", "instagram", "audience_network"],
      message: "Meta App Install placements in this flow are limited to Facebook, Instagram and Audience Network. Messenger placements are not offered for this app-install configuration.",
    };
  }

  if (objective === "OUTCOME_TRAFFIC" && destinationType === "MESSAGING") {
    const allowedPositionsByPlatform: Record<string, string[]> = {};
    if (messagingType === "MESSENGER") {
      allowedPositionsByPlatform.facebook = META_MANUAL_PLACEMENT_OPTIONS.facebook
        .map((item) => item.value)
        .filter((value) => value !== "story");
    }
    if (["MESSENGER", "WHATSAPP"].includes(messagingType)) {
      allowedPositionsByPlatform.instagram = META_MANUAL_PLACEMENT_OPTIONS.instagram
        .map((item) => item.value)
        .filter((value) => !["ig_search", "explore_home"].includes(value));
    }
    return {
      allowedPositionsByPlatform,
      message: "Meta filters placements that do not support the selected Traffic messaging destination.",
    };
  }

  return {};
}

function MetaPlacementSelector({
  title,
  options,
  selected,
  onChange,
}: {
  title: string;
  options: MetaPlacementOption[];
  selected: string[];
  onChange: (values: string[]) => void;
}) {
  return (
    <div className="mt-3 rounded-lg border border-slate-200 p-3">
      <p className="text-sm font-medium text-slate-700">{title}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <label key={option.value} className="flex items-center gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={selected.includes(option.value)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...selected, option.value]
                    : selected.filter((value) => value !== option.value),
                )
              }
            />
            {option.label}
          </label>
        ))}
      </div>
    </div>
  );
}

type TemplateTargetingDraft = {
  audiencePersonas: CampaignAudiencePersonaSuggestion[];
  location: CampaignLocationTargetingSuggestion;
  demographics: CampaignDemographicTargetingSuggestion;
  placements: string[];
  reviewed: boolean;
};

function TemplateTargetingSuggestionsEditor({
  title,
  draft,
  onChange,
}: {
  title: string;
  draft: TemplateTargetingDraft;
  onChange: (next: TemplateTargetingDraft) => void;
}) {
  const updatePersona = (id: string, changes: Partial<CampaignAudiencePersonaSuggestion>) => {
    onChange({
      ...draft,
      audiencePersonas: draft.audiencePersonas.map((persona) =>
        persona.id === id ? { ...persona, ...changes } : persona,
      ),
    });
  };
  const updateLocations = (value: string) => {
    onChange({
      ...draft,
      location: {
        ...draft.location,
        source: "CAMPAIGN_INPUT",
        mode: "ADVERTISER_DEFINED",
        values: value.split("\\n").map((item) => item.trim()).filter(Boolean),
      },
    });
  };
  const updateDemographics = (field: "ageRanges" | "genders", value: string) => {
    onChange({
      ...draft,
      demographics: {
        ...draft.demographics,
        [field]: value.split(",").map((item) => item.trim()).filter(Boolean),
        source: "ADVERTISER_INPUT_ONLY",
        recommendationOnly: true,
      },
    });
  };
  const sourceLabel = draft.location.source === "SAVED_BUSINESS_PROFILE"
    ? "Saved onboarding profile"
    : draft.location.source === "CAMPAIGN_INPUT"
      ? "Campaign input"
      : "Needs advertiser input";

  return (
    <section className="space-y-3 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3">
      <div>
        <h4 className="text-sm font-bold text-slate-900">{title} · Audience & targeting suggestions</h4>
        <p className="mt-1 text-[11px] leading-5 text-slate-600">
          Editable planning recommendations at this ad group / ad set level. They are not provider audience IDs and are not automatically applied to targeting.
        </p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-800">Audience personas</p>
          {draft.audiencePersonas.map((persona) => (
            <div key={persona.id} className="rounded-md border border-slate-200 bg-white p-2.5">
              <label className="block text-[11px] font-semibold text-slate-600">
                {persona.title}
                <textarea rows={2} value={persona.persona}
                  onChange={(event) => updatePersona(persona.id, { persona: event.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-200 p-2 text-xs font-normal text-slate-800" />
              </label>
              <p className="mt-1 text-[10px] leading-4 text-slate-500">{persona.rationale}</p>
              <label className="mt-2 block text-[10px] font-semibold text-slate-500">
                Interest / topic themes (not provider IDs)
                <input value={persona.interestThemes.join(", ")}
                  onChange={(event) => updatePersona(persona.id, {
                    interestThemes: event.target.value.split(",").map((item) => item.trim()).filter(Boolean),
                  })}
                  className="mt-1 w-full rounded-md border border-slate-200 p-2 text-xs font-normal text-slate-800" />
              </label>
            </div>
          ))}
        </div>
        <div className="space-y-2">
          <div className="rounded-md border border-slate-200 bg-white p-2.5">
            <label className="block text-xs font-semibold text-slate-700">
              Location suggestions · {sourceLabel}
              <textarea rows={3} value={draft.location.values.join("\\n")}
                onChange={(event) => updateLocations(event.target.value)}
                placeholder="Add locations or service areas supplied by the advertiser"
                className="mt-1 w-full rounded-md border border-slate-200 p-2 text-xs font-normal text-slate-800" />
            </label>
            <p className="mt-1 text-[10px] text-slate-500">
              {draft.location.source === "NEEDS_ADVERTISER_INPUT"
                ? "No location was inferred. Enter only campaign locations confirmed by the advertiser."
                : "Values came from the saved profile or campaign override. Edit for this ad group / ad set."}
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-white p-2.5">
            <p className="text-xs font-semibold text-slate-700">Demographic suggestions</p>
            <p className="mt-1 text-[10px] leading-4 text-slate-500">
              No age or gender defaults are inferred. Add values only when the advertiser has evidence to support them.
            </p>
            <label className="mt-2 block text-[11px] font-medium text-slate-600">
              Age ranges (comma separated)
              <input value={draft.demographics.ageRanges.join(", ")}
                onChange={(event) => updateDemographics("ageRanges", event.target.value)}
                placeholder="Not specified"
                className="mt-1 w-full rounded-md border border-slate-200 p-2 text-xs font-normal text-slate-800" />
            </label>
            <label className="mt-2 block text-[11px] font-medium text-slate-600">
              Gender suggestions (comma separated)
              <input value={draft.demographics.genders.join(", ")}
                onChange={(event) => updateDemographics("genders", event.target.value)}
                placeholder="Not specified"
                className="mt-1 w-full rounded-md border border-slate-200 p-2 text-xs font-normal text-slate-800" />
            </label>
          </div>
        </div>
      </div>
      <div className="rounded-md border border-slate-200 bg-white p-2.5">
        <label className="block text-xs font-semibold text-slate-700">
          Platform placement suggestions
          <textarea rows={2} value={draft.placements.join("\\n")}
            onChange={(event) => onChange({
              ...draft,
              placements: event.target.value.split("\\n").map((item) => item.trim()).filter(Boolean),
            })}
            className="mt-1 w-full rounded-md border border-slate-200 p-2 text-xs font-normal text-slate-800" />
        </label>
        <p className="mt-1 text-[10px] text-slate-500">Review available inventory and account eligibility before selecting placements in provider settings.</p>
      </div>
      <label className="flex items-start gap-2 text-xs text-slate-700">
        <input type="checkbox" checked={draft.reviewed}
          onChange={(event) => onChange({ ...draft, reviewed: event.target.checked })}
          className="mt-0.5 h-4 w-4 accent-indigo-600" />
        I have reviewed these suggestions for this ad group / ad set.
      </label>
      <p className="text-[10px] font-medium text-indigo-900">
        Recommendations only — this editor does not change live targeting, selected audiences, placements or provider launch payloads.
      </p>
    </section>
  );
}

export default function CreateCampaignPage() {
  return <Suspense fallback={<CircularProgress />}><CampaignNavigation /></Suspense>;
}

function CampaignNavigation() {
  const search = useSearchParams().toString();
  return <CampaignEntry key={search} search={search} />;
}

type Connections = Record<CampaignTemplateProvider, ProviderConnection>;


type SavedAiDraftField = { path: string; value: unknown };
type SavedAiProviderDraft = { status?: string; fields?: SavedAiDraftField[] };
type SavedAiDraftRun = {
  selectedProviders?: string[];
  aiCampaignDraft?: {
    blueprint?: Record<string, any>;
    aiCreative?: {
      campaignImageAssets?: unknown;
    };
    providerDrafts?: {
      providers?: Partial<Record<"googleAds" | "metaAds", SavedAiProviderDraft>>;
    };
  };
};
type OnboardingRunResponse = { success?: boolean; message?: string; run?: SavedAiDraftRun };

function readSavedAiField(run: SavedAiDraftRun, provider: "googleAds" | "metaAds", path: string): unknown {
  return run.aiCampaignDraft?.providerDrafts?.providers?.[provider]?.fields?.find((item) => item.path === path)?.value;
}

function appendAiDraftParam(params: URLSearchParams, key: string, value: unknown): void {
  if (typeof value === "string" && value.trim()) params.set(key, value.trim());
  else if (typeof value === "number" && Number.isFinite(value)) params.set(key, String(value));
  else if (typeof value === "boolean") params.set(key, String(value));
  else if (Array.isArray(value) && value.every((item) => typeof item === "string") && value.length) {
    params.set(key, value.join("\n"));
  }
}

function campaignStartFromSavedAiDraft(run: SavedAiDraftRun): CampaignStart {
  const blueprint = run.aiCampaignDraft?.blueprint ?? {};
  const params = new URLSearchParams();
  params.set("fromTemplate", "1");
  params.set("templateId", "saved-ai-campaign-draft");
  const campaignName = String(blueprint.campaignDefaults?.campaignName ?? "").trim();
  appendAiDraftParam(params, "templateName", campaignName || "AI campaign draft");
  appendAiDraftParam(params, "campaignName", campaignName);
  appendAiDraftParam(params, "businessName", blueprint.businessProfile?.businessName);
  appendAiDraftParam(params, "websiteUrl", blueprint.businessProfile?.websiteUrl);
  appendAiDraftParam(params, "businessDescription",
    blueprint.businessProfile?.businessDescription ?? blueprint.businessProfile?.description ?? blueprint.businessProfile?.valueProposition);
  appendAiDraftParam(params, "objective", blueprint.strategy?.primaryGoal);
  appendAiDraftParam(params, "creativePrompt", blueprint.messaging?.primaryTexts?.[0] ?? blueprint.messaging?.angles?.[0]);

  const requestedProviders = (run.selectedProviders ?? []).map((provider) =>
    provider === "google" ? "googleAds" : provider === "meta" ? "metaAds" : provider,
  ).filter((provider): provider is "googleAds" | "metaAds" => provider === "googleAds" || provider === "metaAds");
  const providerDrafts = run.aiCampaignDraft?.providerDrafts?.providers ?? {};
  const selectedProviders = requestedProviders.length
    ? requestedProviders
    : (["googleAds", "metaAds"] as const).filter((provider) => {
        const status = providerDrafts[provider]?.status;
        return Boolean(status && !["NOT_SELECTED", "NOT_RECOMMENDED", "BLOCKED"].includes(status));
      });
  params.set("providers", selectedProviders.join(","));

  const g = (fieldPath: string) => readSavedAiField(run, "googleAds", fieldPath);
  const m = (fieldPath: string) => readSavedAiField(run, "metaAds", fieldPath);

  appendAiDraftParam(params, "googleCampaignType", g("campaign.channelType"));
  appendAiDraftParam(params, "googlePerformanceGoal", g("campaign.optimizationIntent"));
  const googleBudgetPeriod = String(g("campaign.budget.period") ?? "DAILY");
  const usesCustomGoogleBudget = googleBudgetPeriod === "CUSTOM_PERIOD";
  appendAiDraftParam(params, "googleBudgetMode", usesCustomGoogleBudget ? "CAMPAIGN_TOTAL" : "DAILY");
  const googleBiddingStrategy = String(g("campaign.biddingStrategy") ?? "");
  appendAiDraftParam(params, "googleBiddingMode", googleBiddingStrategy === "MANUAL_CPC" ? "MANUAL_CPC" : googleBiddingStrategy === "MANUAL_CPM" ? "MANUAL_CPM" : "AUTOMATED");
  appendAiDraftParam(params, "googleDefaultCpcBid", g("campaign.biddingOptions.cpcBidCeiling") ?? g("adGroup.defaultCpcBidAmount"));
  appendAiDraftParam(params, "googleSearchPartners", g("campaign.networkSettings.targetSearchNetwork"));
  appendAiDraftParam(params, "googleDisplayExpansion", g("campaign.networkSettings.targetContentNetwork"));
  appendAiDraftParam(params, "googleDailyBudget", usesCustomGoogleBudget ? null : g("budget.amount"));
  appendAiDraftParam(params, "googleCampaignTotalBudget", usesCustomGoogleBudget ? g("budget.amount") : null);
  appendAiDraftParam(params, "googleStartDate", g("campaign.schedule.startDate"));
  appendAiDraftParam(params, "googleEndDate", g("campaign.schedule.endDate"));
  appendAiDraftParam(params, "googleTargetCpa", g("campaign.biddingOptions.targetCpa"));
  appendAiDraftParam(params, "googleTargetRoas", g("campaign.biddingOptions.targetRoas"));
  appendAiDraftParam(params, "googleKeywordLines", g("keywords.positive"));
  appendAiDraftParam(params, "googleNegativeKeywordLines", g("keywords.negative"));
  appendAiDraftParam(params, "googleKeywordMatchType", g("keywords.matchType"));
  appendAiDraftParam(params, "googleAdGroupName", g("adGroup.name"));
  appendAiDraftParam(params, "googleAdGroupUserLists", g("adGroup.audienceCriteria"));
  appendAiDraftParam(params, "googleFinalUrl", g("ad.finalUrl"));
  appendAiDraftParam(params, "pmaxAssetGroupName", g("assetGroups[0].name"));
  appendAiDraftParam(params, "pmaxFinalUrl", g("assetGroups[0].finalUrls"));
  appendAiDraftParam(params, "pmaxBusinessName", g("assetGroups[0].businessName"));
  appendAiDraftParam(params, "googleHeadlines",
    g("ad.headlines") ?? g("adCreativeDraft.headlines") ?? g("assetGroups[0].headlines"));
  appendAiDraftParam(params, "googleDescriptions",
    g("ad.descriptions") ?? g("adCreativeDraft.descriptions") ?? g("assetGroups[0].descriptions"));
  appendAiDraftParam(params, "googleBusinessName",
    g("adCreativeDraft.businessName") ?? g("assetGroups[0].businessName"));
  appendAiDraftParam(params, "pmaxHeadlines", g("assetGroups[0].headlines"));
  appendAiDraftParam(params, "pmaxLongHeadline", g("assetGroups[0].longHeadlines"));
  appendAiDraftParam(params, "pmaxDescriptions", g("assetGroups[0].descriptions"));
  appendAiDraftParam(params, "pmaxSearchThemes", g("assetGroups[0].searchThemes"));

  const budgetMode = String(m("campaign.budgetMode") ?? "");
  appendAiDraftParam(params, "metaOptimizationGoal", m("adSets[0].optimizationGoal"));
  appendAiDraftParam(params, "metaBillingEvent", m("adSets[0].billingEvent"));
  appendAiDraftParam(params, "metaBidStrategy", m("adSets[0].bidStrategy"));
  appendAiDraftParam(params, "metaBidAmount", m("adSets[0].bidAmountInput"));
  appendAiDraftParam(params, "metaMinimumRoas", m("adSets[0].bidConstraints.roasAverageFloor"));
  appendAiDraftParam(params, "metaStartTime", m("adSets[0].schedule.startTime"));
  appendAiDraftParam(params, "metaEndTime", m("adSets[0].schedule.endTime"));
  appendAiDraftParam(params, "metaBudgetLevel", budgetMode.startsWith("AD_SET_") ? "AD_SET" : "CAMPAIGN");
  appendAiDraftParam(params, "metaBudgetMode", budgetMode.endsWith("LIFETIME") ? "LIFETIME" : "DAILY");
  appendAiDraftParam(params, "metaDailyBudget", m("campaign.dailyBudgetAmount") ?? m("adSets[0].dailyBudgetAmount"));
  appendAiDraftParam(params, "metaLifetimeBudget", m("campaign.lifetimeBudgetAmount") ?? m("adSets[0].lifetimeBudgetAmount"));
  appendAiDraftParam(params, "metaDestinationType", m("adSets[0].destinationType"));
  appendAiDraftParam(params, "metaCreativeFormat", m("ads[0].creative.format"));
  appendAiDraftParam(params, "metaCallToAction", m("ads[0].creative.callToAction"));
  appendAiDraftParam(params, "metaPrimaryText", m("ads[0].creative.primaryText"));
  appendAiDraftParam(params, "metaHeadline", m("ads[0].creative.headline"));
  appendAiDraftParam(params, "metaDescription", m("ads[0].creative.description"));
  appendAiDraftParam(params, "metaUrl", m("ads[0].destination.url"));
  appendAiDraftParam(params, "metaAdSetName", m("adSets[0].name"));
  appendAiDraftParam(params, "metaPageId", m("ads[0].identity.pageId"));
  appendAiDraftParam(params, "metaInstagramActorId", m("ads[0].identity.instagramActorId"));
  appendAiDraftParam(params, "metaPixelId", m("ads[0].measurement.pixelOrDatasetId"));
  appendAiDraftParam(params, "metaConversionEvent", m("ads[0].measurement.conversionEvent"));
  appendAiDraftParam(params, "metaInstantFormId", m("ads[0].destination.instantFormId"));
  appendAiDraftParam(params, "metaIncludedCustomAudienceIds", m("adSets[0].targeting.includedCustomAudiences"));
  appendAiDraftParam(params, "metaExcludedCustomAudienceIds", m("adSets[0].targeting.excludedCustomAudiences"));
  appendAiDraftParam(params, "metaPlacementMode", m("adSets[0].placements.mode"));
  appendAiDraftParam(params, "metaPublisherPlatforms", m("adSets[0].placements.publisherPlatforms"));
  appendAiDraftParam(params, "metaFacebookPositions", m("adSets[0].placements.facebookPositions"));
  appendAiDraftParam(params, "metaInstagramPositions", m("adSets[0].placements.instagramPositions"));
  appendAiDraftParam(params, "metaAudienceNetworkPositions", m("adSets[0].placements.audienceNetworkPositions"));
  appendAiDraftParam(params, "metaMessengerPositions", m("adSets[0].placements.messengerPositions"));
  return {
    kind: "legacy",
    params,
    creativeFormats: [],
    onboardingAiDraft: true,
    onboardingAssets: readOnboardingCampaignAssetReferences(
      run.aiCampaignDraft?.aiCreative?.campaignImageAssets,
    ),
  };
}

function CampaignEntry({ search }: { search: string }) {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [start, setStart] = useState<CampaignStart | null>(null);
  const [connections, setConnections] = useState<Connections | null>(null);
  const [explicit, setExplicit] = useState<CampaignTemplateProvider[] | null>(null);
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const loadCampaignStart = async () => {
      const params = new URLSearchParams(search);
      const aiDraftRunId = params.get("aiDraftRunId")?.trim();
      if (!aiDraftRunId) {
        queueMicrotask(() => {
          if (active) setStart(resolveCampaignTemplate(search, key => window.sessionStorage.getItem(key)));
        });
        return;
      }
      if (!isLoaded) return;
      if (!isSignedIn) {
        setStart({ kind: "invalid", message: "Sign in to continue with your saved AI campaign draft." });
        return;
      }
      try {
        const token = await getToken();
        if (!token) throw new Error("Unable to retrieve your authentication token.");
        const response = await fetch(API_BASE_URL + "/api/onboarding/runs/" + encodeURIComponent(aiDraftRunId), {
          headers: { Authorization: "Bearer " + token, Accept: "application/json" },
          cache: "no-store",
        });
        const payload = await response.json().catch(() => ({})) as OnboardingRunResponse;
        if (!response.ok || !payload.run?.aiCampaignDraft?.blueprint || !payload.run.aiCampaignDraft.providerDrafts?.providers) {
          throw new Error(payload.message || "The saved AI campaign draft is unavailable. Start a new campaign instead.");
        }
        if (active) setStart(campaignStartFromSavedAiDraft(payload.run));
      } catch (error) {
        if (active) setStart({ kind: "invalid", message: error instanceof Error ? error.message : "Unable to load your saved AI campaign draft." });
      }
    };
    void loadCampaignStart();
    return () => { active = false; };
  }, [getToken, isLoaded, isSignedIn, search]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function loadConnections() {
      try {
        const token = await getToken();
        if (signal.aborted) return;
        if (!token) throw new Error("Unable to get authentication token.");
        const response = await fetch(`${API_BASE_URL}/api/connections/me`, {
          headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal,
        });
        const data: ConnectionResponse = await response.json();
        if (signal.aborted) return;
        if (!response.ok) throw new Error(data.message || "Failed to load advertising accounts.");
        const next = {
          googleAds: normalizeConnection(data.providers?.googleAds),
          metaAds: normalizeConnection(data.providers?.metaAds),
        };
        const available = availablePlatforms(next);
        setExplicit(current => current?.filter(key => available.includes(key)) ?? null);
        setConnections(next);
        setError("");
      } catch (err) {
        if (!signal.aborted) setError(err instanceof Error ? err.message : "Unable to load connections.");
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void loadConnections();
    return () => controller.abort();
  }, [getToken, isLoaded, isSignedIn, retry]);

  const refresh = () => {
    setLoading(true);
    setError("");
    setRetry(count => count + 1);
  };

  if (start?.kind === "invalid") {
    return (
      <Alert severity="error">
        <strong>Campaign Basics</strong> — {start.message}
        <div className="mt-2 flex gap-4 font-semibold underline">
          <Link href="/dashboard/campaigns/template-picker">Choose another template</Link>
          <Link href="/dashboard/campaigns/new">Build from scratch</Link>
        </div>
      </Alert>
    );
  }
  if (isLoaded && !isSignedIn) return <Alert severity="error">Please sign in to continue.</Alert>;
  if (!connections && error) {
    return (
      <Alert severity="error">
        {error} <Button onClick={refresh}>Retry</Button>
        <Link href="/dashboard/provider" className="underline">Manage account connections</Link>
      </Alert>
    );
  }
  if (!start || !connections) return <Alert severity="info">Loading your advertising accounts…</Alert>;
  return (
    <CampaignBuilder start={start} connections={connections} explicit={explicit}
      onSelect={setExplicit} loadingConnections={loading} connectionError={error} refresh={refresh} />
  );
}

const platformLabels = { googleAds: "Google Ads", metaAds: "Meta Ads" };
const platformNames = (providers: CampaignTemplateProvider[]) =>
  providers.map(key => platformLabels[key]).join(" and ");

function StarterAlternatives({ start, platform }: {
  start: Extract<CampaignStart, { kind: "restored" }>;
  platform: CampaignTemplateProvider;
}) {
  const [items, setItems] = useState<CampaignStarterTemplate[]>([]);
  const [error, setError] = useState("");
  const description = start.params.get("businessDescription")?.trim() ?? "";
  const current = start.params.get("templateId") ?? "";

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // Older sessions can lack context. Use a neutral query to browse the general catalog.
    fetchCampaignTemplates({
      businessDescription: description.length >= 20 ? description : "Browse all campaign starters",
      provider: platform,
    }, signal).then(result => {
      if (!signal.aborted) setItems(alternativeStarters(result.templates, current, [platform]));
    }).catch(() => {
      if (!signal.aborted) setError("Could not load alternative templates. Try Template Finder.");
    });
    return () => controller.abort();
  }, [current, description, platform]);

  function openStarter(item: CampaignStarterTemplate) {
    try {
      const handoff = prepareTemplateHandoff(item, start.personalization ?? {}, {
        businessName: start.params.get("businessName") ?? "",
        websiteUrl: start.params.get("websiteUrl") ?? "",
        businessDescription: description,
      }, personalizers);
      saveTemplateHandoff(handoff);
      window.location.assign(new URL(handoff.url, window.location.origin).href);
    } catch {
      setError("Could not open this starter. Check browser storage or choose another template.");
    }
  }

  return (
    <>
      {items.length > 0 && (
        <div className="mt-2">
          Start a new campaign on {platformLabels[platform]} instead. This replaces the current draft.
          <div className="flex flex-wrap gap-2">
            {items.map(item => (
              <Button key={item.id} size="small" variant="outlined" onClick={() => openStarter(item)}>
                {item.name}
              </Button>
            ))}
          </div>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}

function CampaignBuilder({
  start, connections, explicit, onSelect, loadingConnections, connectionError, refresh,
}: {
  start: Exclude<CampaignStart, { kind: "invalid" }>;
  connections: Connections;
  explicit: CampaignTemplateProvider[] | null;
  onSelect: (providers: CampaignTemplateProvider[]) => void;
  loadingConnections: boolean;
  connectionError: string;
  refresh: () => void;
}) {
  const [prefill] = useState(() => templatePrefill(start));
  const isOnboardingAiDraft = isOnboardingAiDraftStart(start);
  const templateMetaLaunchPlan = start.kind === "restored"
    ? start.marketingPlaybook?.providerPlans.metaAds
    : undefined;
  const templateMetaLaunchEnabled = templateMetaLaunchPlan?.availability === "SUPPORTED";
  const templateMetaFormatLocked =
    templateMetaLaunchEnabled &&
    prefill.metaSupportedCreativeFormats.length > 0;
  // Refresh availability without silently adding a new platform to a draft.
  const [defaults] = useState(() => selectTemplatePlatforms(start, connections).selected);
  const selection = useMemo(() => selectTemplatePlatforms(start, connections, explicit ?? defaults),
    [start, connections, explicit, defaults]);
  const selectedPlatforms: ProviderName[] = selection.selected;

  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [campaignCapabilityRegistry, setCampaignCapabilityRegistry] =
    useState<CampaignCapabilityRegistry | null>(null);
  const [campaignCapabilityRegistryError, setCampaignCapabilityRegistryError] =
    useState("");
  const [campaignCapabilityRegistryLoading, setCampaignCapabilityRegistryLoading] =
    useState(false);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;

    const controller = new AbortController();
    setCampaignCapabilityRegistryLoading(true);
    setCampaignCapabilityRegistryError("");

    fetchCampaignCapabilityRegistry(controller.signal)
      .then((registry) => {
        setCampaignCapabilityRegistry(registry);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setCampaignCapabilityRegistryError(
          error instanceof Error
            ? error.message
            : "Unable to load campaign capability information.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setCampaignCapabilityRegistryLoading(false);
        }
      });

    return () => controller.abort();
  }, [isLoaded, isSignedIn]);
  const [googleLocationOptionsOpen, setGoogleLocationOptionsOpen] =
    useState(false);
  const [googleMerchantCenterId, setGoogleMerchantCenterId] =
    useState("");

  const [googleShoppingPriority, setGoogleShoppingPriority] =
    useState("0");

  const [googleShoppingFeedLabel, setGoogleShoppingFeedLabel] =
    useState("");

  const [googleShoppingContentLanguage, setGoogleShoppingContentLanguage] =
    useState("");

  const [googleShoppingProductGroupType, setGoogleShoppingProductGroupType] =
    useState("ALL_PRODUCTS");

  const [googleShoppingProductGroupValue, setGoogleShoppingProductGroupValue] =
    useState("");
  // inside your Locations <Box sx={{ flex: 1 }}>
  const locationAnchorRef = useRef(null);
  const [locationOpen, setLocationOpen] = useState(false);

  // open the panel whenever options exist and the user is interacting
  const showLocationPanel =
    locationOpen &&
    googleLocationOptionsOpen;

  const [error, setError] = useState("");
  const [step, setStep] = useState(1);
  // Tracks the furthest wizard step reached so completed steps can be reopened directly.
  const [furthestStep, setFurthestStep] = useState(1);
  // Shared campaign brief.
  const [campaignName, setCampaignName] = useState(prefill.campaignName);
  const [businessName, setBusinessName] = useState(prefill.businessName);
  const [websiteUrl, setWebsiteUrl] = useState(prefill.websiteUrl);
  const [description, setDescription] = useState(prefill.templateName);
  const [objective, setObjective] = useState<Objective | "">(prefill.objective);


  // Google Ads settings.
  const [googleCampaignType, setGoogleCampaignType] = useState<string>(prefill.googleCampaignType);
  const [googleMarketingObjective, setGoogleMarketingObjective] =
    useState<GoogleMarketingObjective>(prefill.googleObjective ? googleObjectiveFromShared[prefill.googleObjective] : "SALES");
  const [googleEuPoliticalStatus, setGoogleEuPoliticalStatus] =
    useState<GoogleEuPoliticalStatus>("");
  const [googleBiddingMode, setGoogleBiddingMode] =
    useState<GoogleBiddingMode>(prefill.googleBiddingMode);
  const [googlePerformanceGoal, setGooglePerformanceGoal] =
    useState<GooglePerformanceGoal>(prefill.googlePerformanceGoal);
  const [googleBudgetMode, setGoogleBudgetMode] =
    useState<GoogleBudgetMode>(prefill.googleBudgetMode);
  const [googleDailyBudget, setGoogleDailyBudget] = useState(prefill.googleDailyBudget || EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleDailyBudget);
  const [googleCampaignTotalBudget, setGoogleCampaignTotalBudget] =
    useState(prefill.googleCampaignTotalBudget || EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleCampaignTotalBudget);
  const [googleBiddingScope, setGoogleBiddingScope] =
    useState<GoogleBiddingScope>("STANDARD");
  const [
    googlePortfolioStrategyResourceName,
    setGooglePortfolioStrategyResourceName,
  ] = useState("");
  const [googleStartDate, setGoogleStartDate] = useState(prefill.googleStartDate || EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleStartDate);
  const [googleEndDate, setGoogleEndDate] = useState(prefill.googleEndDate || EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleEndDate);
  const [googleGeoTargetResources, setGoogleGeoTargetResources] = useState("");
  const [googleExcludedGeoTargetResources, setGoogleExcludedGeoTargetResources] = useState("");
  const [googleLocationTargetMode, setGoogleLocationTargetMode] =
    useState<"INCLUDE" | "EXCLUDE">("INCLUDE");
  const [googleProximityTargets, setGoogleProximityTargets] = useState<GoogleAdsProximityTargetInput[]>([]);
  const [googleProximityDraft, setGoogleProximityDraft] = useState<GoogleAdsProximityDraft>({
    streetAddress: "",
    cityName: "",
    provinceName: "",
    postalCode: "",
    countryCode: "",
    radius: "",
    radiusUnits: "KILOMETERS",
  });
  const [googleProximityError, setGoogleProximityError] = useState("");
  const [
    metaCustomConversionOptions,
    setMetaCustomConversionOptions,
  ] = useState<MetaCustomConversionResource[]>([]);

  const [
    metaCustomConversionId,
    setMetaCustomConversionId,
  ] = useState("");

  const [
    metaCustomConversionsLoading,
    setMetaCustomConversionsLoading,
  ] = useState(false);

  const [
    metaCustomConversionsError,
    setMetaCustomConversionsError,
  ] = useState("");
  const [
    googleCustomConversionGoalResourceName,
    setGoogleCustomConversionGoalResourceName,
  ] = useState("");
  const [googleLanguageResources, setGoogleLanguageResources] = useState<GoogleAdsLookupOption[]>([]);
  const [googleTargetCpa, setGoogleTargetCpa] = useState(prefill.googleTargetCpa);
  const [googleTargetRoas, setGoogleTargetRoas] = useState(prefill.googleTargetRoas);
  const [googleAdGroupUserLists, setGoogleAdGroupUserLists] = useState(prefill.googleAdGroupUserLists);
  const [googleImpressionSharePercent, setGoogleImpressionSharePercent] =
    useState(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleImpressionSharePercent);
  const [googleImpressionShareLocation, setGoogleImpressionShareLocation] =
    useState("TOP_OF_PAGE");
  const [googleImpressionShareMaxCpc, setGoogleImpressionShareMaxCpc] =
    useState(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleImpressionShareMaxCpc);
  const [googleSearchPartners, setGoogleSearchPartners] = useState(prefill.googleSearchPartners);
  const [googleDisplayExpansion, setGoogleDisplayExpansion] = useState(prefill.googleDisplayExpansion);
  const [googleHotelCenterId, setGoogleHotelCenterId] = useState("");
  const [googleHotelBidStrategy, setGoogleHotelBidStrategy] =
    useState<GoogleHotelBidStrategy>("PERCENT_CPC");
  const [googleHotelBidCeiling, setGoogleHotelBidCeiling] = useState(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleHotelBidCeiling);
  const [googleHotelAdGroupName, setGoogleHotelAdGroupName] =
    useState(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleHotelAdGroupName);
  const [googleHotelTargetCountry, setGoogleHotelTargetCountry] =
    useState(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleHotelTargetCountry);
  const [googleHotelLanguage, setGoogleHotelLanguage] = useState(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleHotelLanguage);
  const [googleHotelListingMode, setGoogleHotelListingMode] = useState<
    "ALL_HOTELS" | "SELECTED_HOTELS"
  >("ALL_HOTELS");
  const [googleHotelPropertyIds, setGoogleHotelPropertyIds] =
    useState("");

  const [demandGenChannels, setDemandGenChannels] = useState({
    youtube_in_feed: true,
    youtube_in_stream: true,
    youtube_shorts: true,
    discover: true,
    gmail: true,
    display: false,
    maps: false,
  });
  const [googleAppSubtype, setGoogleAppSubtype] =
    useState<GoogleAppSubtype>("APP_CAMPAIGN");
  const [googleAppGoalType, setGoogleAppGoalType] = useState<GoogleAppGoalType>(
    "OPTIMIZE_INSTALLS_WITHOUT_TARGET_INSTALL_COST",
  );
  const [googleAppId, setGoogleAppId] = useState("");
  const [googleAppStore, setGoogleAppStore] =
    useState<GoogleAppStore>("GOOGLE_APP_STORE");
  const googleAppIdentityValidation = resolveGoogleAppIdentity(
    googleAppId,
    googleAppStore,
  );
  const [googleAppTargetCost, setGoogleAppTargetCost] = useState(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleAppTargetCost);
  const [googleAppTargetRoas, setGoogleAppTargetRoas] = useState(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleAppTargetRoas);
  const [googleAppHeadlines, setGoogleAppHeadlines] = useState(prefill.googleHeadlines);
  const [googleAppDescriptions, setGoogleAppDescriptions] = useState(prefill.googleDescriptions);
  const [googleAppImageUrls, setGoogleAppImageUrls] = useState<string>(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleAppImageUrls);
  const [googleAppYoutubeVideoIds, setGoogleAppYoutubeVideoIds] =
    useState(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleAppYoutubeVideoIds);
  const [
    googleAppEngagementAudienceResource,
    setGoogleAppEngagementAudienceResource,
  ] = useState("");
  const [
    googleAppSelectiveConversionActions,
    setGoogleAppSelectiveConversionActions,
  ] = useState("");

  // Meta Ads settings.
  const [metaBuyingType, setMetaBuyingType] =
    useState<MetaBuyingType>("AUCTION");
  const [metaBudgetLevel, setMetaBudgetLevel] =
    useState<MetaBudgetLevel>(prefill.metaBudgetLevel);
  // Meta requires an explicit boolean when the Campaign does not own the budget.
  // Keep this opt-in and default it to false.
  const [metaIsAdsetBudgetSharingEnabled, setMetaIsAdsetBudgetSharingEnabled] =
    useState(false);
  const [metaBudgetMode, setMetaBudgetMode] = useState<"DAILY" | "LIFETIME">(prefill.metaBudgetMode);
  const [metaDailyBudget, setMetaDailyBudget] = useState(prefill.metaDailyBudget || EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.metaDailyBudget);
  const [metaLifetimeBudget, setMetaLifetimeBudget] = useState(prefill.metaLifetimeBudget || EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.metaLifetimeBudget);
  const [metaStartTime, setMetaStartTime] = useState(prefill.metaStartTime || EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.metaStartTime);
  const [metaEndTime, setMetaEndTime] = useState(prefill.metaEndTime || EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.metaEndTime);
  const [metaOptimizationGoal, setMetaOptimizationGoal] = useState(prefill.metaOptimizationGoal);
  const [metaBillingEvent, setMetaBillingEvent] = useState(prefill.metaBillingEvent);
  const [metaBillingLookupState, setMetaBillingLookupState] =
    useState<MetaBillingLookupState | null>(null);
  const [metaBillingLookupRetry, setMetaBillingLookupRetry] = useState(0);
  const [metaBidStrategy, setMetaBidStrategy] = useState<MetaBidStrategy>(
    prefill?.metaBidStrategy,
  );
  const [metaBidAmount, setMetaBidAmount] = useState(prefill.metaBidAmount || EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.metaBidAmount);
  const [metaMinimumRoas, setMetaMinimumRoas] = useState(prefill.metaMinimumRoas || EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.metaMinimumRoas);
  const [metaCountries, setMetaCountries] = useState("");
  const [metaRegionKeys, setMetaRegionKeys] = useState("");
  const [metaCityKeys, setMetaCityKeys] = useState("");
  const [metaZipKeys, setMetaZipKeys] = useState("");
  const [metaCityRadius, setMetaCityRadius] = useState(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.metaCityRadius);
  const [metaCityDistanceUnit, setMetaCityDistanceUnit] = useState<
    "kilometer" | "mile"
  >("kilometer");
  const [metaExcludedCountries, setMetaExcludedCountries] = useState("");
  const [metaExcludedRegionKeys, setMetaExcludedRegionKeys] = useState("");
  const [metaExcludedCityKeys, setMetaExcludedCityKeys] = useState("");
  const [metaExcludedZipKeys, setMetaExcludedZipKeys] = useState("");
  const [metaExcludedCityRadius, setMetaExcludedCityRadius] = useState(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.metaExcludedCityRadius);
  const [metaExcludedCityDistanceUnit, setMetaExcludedCityDistanceUnit] =
    useState<"kilometer" | "mile">("kilometer");
  const [metaAgeMin, setMetaAgeMin] = useState("18");
  const [metaAgeMax, setMetaAgeMax] = useState("65");
  const [metaGender, setMetaGender] = useState<"ALL" | "MEN" | "WOMEN">("ALL");
  const [metaSpecialAdCategories, setMetaSpecialAdCategories] = useState<
    string[]
  >([]);
  const metaHasRestrictedAudienceSpecialCategory = metaSpecialAdCategories.some(
    (category) => [
      "HOUSING",
      "EMPLOYMENT",
      "CREDIT",
      "FINANCIAL_PRODUCTS_SERVICES",
    ].includes(category),
  );
  const [metaPlacementMode, setMetaPlacementMode] = useState<
    "AUTOMATIC" | "MANUAL"
  >(prefill.metaPlacementMode);
  const [metaPublisherPlatforms, setMetaPublisherPlatforms] = useState<
    string[]
  >(prefill.metaPublisherPlatforms.length ? prefill.metaPublisherPlatforms : ["facebook", "instagram", "messenger", "audience_network"]);
  const [metaFacebookPositions, setMetaFacebookPositions] = useState<string[]>(
    prefill.metaFacebookPositions.length ? prefill.metaFacebookPositions : ["feed", "story", "facebook_reels"],
  );
  const [metaInstagramPositions, setMetaInstagramPositions] = useState<
    string[]
  >(prefill.metaInstagramPositions.length ? prefill.metaInstagramPositions : ["stream", "story", "reels"]);
  const [metaMessengerPositions, setMetaMessengerPositions] = useState<
    string[]
  >(prefill.metaMessengerPositions.length ? prefill.metaMessengerPositions : ["messenger_home", "sponsored_messages"]);
  const [metaAudienceNetworkPositions, setMetaAudienceNetworkPositions] =
    useState<string[]>(prefill.metaAudienceNetworkPositions.length ? prefill.metaAudienceNetworkPositions : ["classic", "rewarded_video"]);
  const [metaAudienceInterestIds, setMetaAudienceInterestIds] =
    useState("");
  const [metaIncludedCustomAudienceIds, setMetaIncludedCustomAudienceIds] =
    useState(prefill.metaIncludedCustomAudienceIds);
  const [metaExcludedCustomAudienceIds, setMetaExcludedCustomAudienceIds] =
    useState(prefill.metaExcludedCustomAudienceIds);

  // Google child structure: standard Ad Group or Performance Max Asset Group.
  const [googleAdGroupName, setGoogleAdGroupName] = useState(prefill.googleAdGroupName);
  const [googleKeywordLines, setGoogleKeywordLines] = useState(prefill.googleKeywordLines || EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleKeywordLines);
  const [googleNegativeKeywordLines, setGoogleNegativeKeywordLines] = useState(prefill.googleNegativeKeywordLines || EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleNegativeKeywordLines);
  const [googleKeywordMatchType, setGoogleKeywordMatchType] =
    useState(prefill.googleKeywordMatchType || "PHRASE");
  const [keywordAiSuggestions, setKeywordAiSuggestions] = useState<Array<{
    keyword: string;
    reason: string;
    sourceKeyword?: string;
  }>>([]);
  const [keywordAiMode, setKeywordAiMode] = useState<"REFINE_TEMPLATE_KEYWORDS" | "SUGGEST_MORE_KEYWORDS" | null>(null);
  const [keywordAiLoading, setKeywordAiLoading] = useState(false);
  const [keywordAiError, setKeywordAiError] = useState("");
  const [keywordAiNotice, setKeywordAiNotice] = useState("");
  const [googleDefaultCpcBid, setGoogleDefaultCpcBid] = useState(prefill.googleDefaultCpcBid || EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleDefaultCpcBid);
  const [pmaxAssetGroupName, setPmaxAssetGroupName] =
    useState(prefill.pmaxAssetGroupName || prefill.pmax?.name || "");
  const [pmaxFinalUrl, setPmaxFinalUrl] = useState(prefill.pmaxFinalUrl || prefill.googleUrl);
  const [pmaxHeadlines, setPmaxHeadlines] = useState(prefill.pmaxHeadlines || prefill.pmax?.headlines.join("\n") || "");
  const [pmaxLongHeadline, setPmaxLongHeadline] = useState(prefill.pmaxLongHeadline || prefill.pmax?.longHeadlines.join("\n") || "");
  const [pmaxDescriptions, setPmaxDescriptions] = useState(prefill.pmaxDescriptions || prefill.pmax?.descriptions.join("\n") || "");
  const [pmaxBusinessName, setPmaxBusinessName] = useState(prefill.pmaxBusinessName || prefill.pmax?.businessName || prefill.businessName);
  // Google locks this setting when the PMax campaign is created. Default to enabled.
  const [pmaxBrandGuidelinesEnabled, setPmaxBrandGuidelinesEnabled] =
    useState(true);
  const [pmaxPortraitImageUrl, setPmaxPortraitImageUrl] = useState<string>("");
  const [pmaxYoutubeVideoIds, setPmaxYoutubeVideoIds] = useState("");
  const [pmaxLogoUrl, setPmaxLogoUrl] = useState<string>("");
  const [pmaxLandscapeImageUrl, setPmaxLandscapeImageUrl] = useState<string>("");
  const [pmaxSquareImageUrl, setPmaxSquareImageUrl] = useState<string>("");
  const [pmaxSearchThemes, setPmaxSearchThemes] = useState(prefill.pmaxSearchThemes || prefill.pmax?.searchThemes.join("\n") || "");
  const [pmaxAudienceResourceNames, setPmaxAudienceResourceNames] =
    useState("");
  const [
    googleDemandGenAudienceResources,
    setGoogleDemandGenAudienceResources,
  ] = useState("");

  // Meta child structure: Ad Set and a starter link-ad creative draft.
  const [metaAdSetName, setMetaAdSetName] = useState(prefill.metaAdSetName);
  const [metaPageOptions, setMetaPageOptions] = useState<MetaPageResource[]>([]);
  const [metaPagesLoading, setMetaPagesLoading] = useState(false);
  const [metaPagesError, setMetaPagesError] = useState("");
  const [metaPagesNextCursor, setMetaPagesNextCursor] = useState<string | null>(null);
  const [metaPageId, setMetaPageId] = useState(prefill.metaPageId);
  const [metaInstagramActorId, setMetaInstagramActorId] = useState(prefill.metaInstagramActorId);
  const [metaPixelId, setMetaPixelId] = useState(prefill.metaPixelId);
  const [metaConversionEvent, setMetaConversionEvent] = useState(prefill.metaConversionEvent || EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.metaConversionEvent);

  const [metaPixelOptions, setMetaPixelOptions] = useState<
    MetaPixelResource[]
  >([]);

  const [metaPixelEvents, setMetaPixelEvents] = useState<
    MetaPixelEventOption[]
  >([]);

  const [metaPixelsLoading, setMetaPixelsLoading] = useState(false);
  const [metaPixelEventsLoading, setMetaPixelEventsLoading] = useState(false);

  const [metaPixelsError, setMetaPixelsError] = useState("");
  const [metaPixelEventsError, setMetaPixelEventsError] = useState("");

  const [metaPrimaryText, setMetaPrimaryText] = useState(prefill.metaPrimaryText);
  const [metaAdHeadline, setMetaAdHeadline] = useState(prefill.metaHeadline);
  const [metaAdDescription, setMetaAdDescription] = useState(prefill.metaDescription);
  // No sample media URL is preselected. A Meta Single Image creative can use
  // either an advertiser-owned HTTPS URL or a private Asset Library image ID.
  const [metaCreativeImageUrl, setMetaCreativeImageUrl] = useState("");
  const [metaCreativeImageAssetId, setMetaCreativeImageAssetId] = useState<string | null>(null);
  const [metaCreativeVideoAssetId, setMetaCreativeVideoAssetId] = useState<string | null>(null);
  const [metaCreativeFormat, setMetaCreativeFormat] = useState<
    "SINGLE_IMAGE" | "SINGLE_VIDEO" | "CAROUSEL"
  >(prefill.metaCreativeFormat);
  const [metaCarouselCardAssets, setMetaCarouselCardAssets] = useState<Array<{
    assetId: string;
    headline: string;
  }>>([]);
  const [metaDestinationType, setMetaDestinationType] = useState<
    "WEBSITE" | "INSTANT_FORM" | "MESSAGING" | "APP"
  >(prefill.metaDestinationType);
  const [metaInstantFormId, setMetaInstantFormId] =
    useState(prefill.metaInstantFormId);

  const [metaInstantFormOptions, setMetaInstantFormOptions] =
    useState<MetaInstantFormResource[]>([]);
  const [metaMessagingDestinationId, setMetaMessagingDestinationId] =
    useState("");

  const [
    metaMessagingDestinationOptions,
    setMetaMessagingDestinationOptions,
  ] = useState<MetaMessagingDestinationResource[]>([]);

  const [
    metaMessagingDestinationsLoading,
    setMetaMessagingDestinationsLoading,
  ] = useState(false);

  const [
    metaMessagingDestinationsError,
    setMetaMessagingDestinationsError,
  ] = useState("");

  const [metaAppId, setMetaAppId] = useState("");

  const [metaAppStorePlatform, setMetaAppStorePlatform] = useState<
    MetaAppStorePlatform | ""
  >("");
  const [metaAppStoreUrl, setMetaAppStoreUrl] = useState("");
  const metaAppStoreIdentity = resolveMetaAppStoreListing(
    metaAppStoreUrl,
    metaAppStorePlatform,
  );

  const [
    metaAdvertisableApps,
    setMetaAdvertisableApps,
  ] = useState<MetaAdvertisableApplicationResource[]>([]);

  const [metaAdvertisableAppsLoading, setMetaAdvertisableAppsLoading] =
    useState(false);

  const [metaAdvertisableAppsError, setMetaAdvertisableAppsError] =
    useState("");

  const [metaAdvertisableAppsNextCursor, setMetaAdvertisableAppsNextCursor] =
    useState<string | null>(null);
  const metaAdvertisableAppsAccountIdRef = useRef<string | null>(null);

  const [metaInstantFormsLoading, setMetaInstantFormsLoading] =
    useState(false);

  const [metaInstantFormsError, setMetaInstantFormsError] =
    useState("");

  const [metaInstantFormsNextCursor, setMetaInstantFormsNextCursor] =
    useState<string | null>(null);

  const [metaMessagingType, setMetaMessagingType] = useState<
    "MESSENGER" | "INSTAGRAM_DIRECT" | "WHATSAPP"
  >("MESSENGER");
  const [metaDestinationUrl, setMetaDestinationUrl] = useState(prefill.metaUrl);
  const [metaCallToAction, setMetaCallToAction] = useState<string>(prefill.metaCallToAction);

  // Google ad drafts are collected after the campaign's Ad Group / Asset Group.
  const [googleSearchFinalUrl, setGoogleSearchFinalUrl] = useState(prefill.googleFinalUrl || prefill.googleUrl);
  const [googleSearchHeadlines, setGoogleSearchHeadlines] = useState(prefill.googleHeadlines);
  const [googleSearchDescriptions, setGoogleSearchDescriptions] = useState(prefill.googleDescriptions);
  const [googleSearchPath1, setGoogleSearchPath1] = useState(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleSearchPath1);
  const [googleSearchPath2, setGoogleSearchPath2] = useState(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleSearchPath2);
  const [googleDisplayFinalUrl, setGoogleDisplayFinalUrl] = useState(prefill.googleFinalUrl || prefill.googleUrl);
  const [googleDisplayHeadlines, setGoogleDisplayHeadlines] = useState(prefill.googleHeadlines);
  const [googleDisplayDescriptions, setGoogleDisplayDescriptions] = useState(prefill.googleDescriptions);
  const [googleDisplayImageUrl, setGoogleDisplayImageUrl] = useState<string>(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleDisplayImageUrl);
  const [googleDisplaySquareImageUrl, setGoogleDisplaySquareImageUrl] = useState<string>(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleDisplaySquareImageUrl);
  const [googleDisplayLongHeadline, setGoogleDisplayLongHeadline] = useState(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleDisplayLongHeadline);
  const [googleDisplayBusinessName, setGoogleDisplayBusinessName] = useState(prefill.googleBusinessName);
  const [googleDemandGenFormat, setGoogleDemandGenFormat] = useState<
    "MULTI_ASSET" | "VIDEO_RESPONSIVE" | "CAROUSEL" | "PRODUCT_FEED"
  >("MULTI_ASSET");
  const [googleDemandGenProductHeadline, setGoogleDemandGenProductHeadline] =
    useState(prefill.googleHeadlines.split("\n")[0]?.trim() ?? "");
  const [
    googleDemandGenProductDescription,
    setGoogleDemandGenProductDescription,
  ] = useState(prefill.googleDescriptions.split("\n")[0]?.trim() ?? "");
  const [googleDemandGenProductLogoUrl, setGoogleDemandGenProductLogoUrl] =
    useState<string>(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleDemandGenProductLogoUrl);
  const [googleDemandGenProductGroupMode, setGoogleDemandGenProductGroupMode] =
    useState<"ALL_PRODUCTS" | "SELECTED_PRODUCTS">("ALL_PRODUCTS");
  const [googleDemandGenLogoUrl, setGoogleDemandGenLogoUrl] = useState<string>(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleDemandGenLogoUrl);
  const [googleDemandGenVideoIds, setGoogleDemandGenVideoIds] = useState(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleDemandGenVideoIds);
  const [googleDemandGenCarouselCards, setGoogleDemandGenCarouselCards] =
    useState<string>(EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS.googleDemandGenCarouselCards);

  // Prototype workspace modules. These remain local mock data until backend APIs exist.
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>("builder");
  const [campaignRecords, setCampaignRecords] = useState<
    ManagedCampaignRecord[]
  >([]);
  const [campaignRecordsLoaded, setCampaignRecordsLoaded] = useState(false);
  const [campaignListLoading, setCampaignListLoading] = useState(false);
  const [campaignListError, setCampaignListError] = useState("");
  const [campaignListRefresh, setCampaignListRefresh] = useState(0);
  const [googleLocationQuery, setGoogleLocationQuery] = useState("");
  const [googleLocationOptions, setGoogleLocationOptions] = useState<
    GoogleAdsLookupOption[]
  >([]);
  const [googleLocationLoading, setGoogleLocationLoading] = useState(false);
  const [googleLocationError, setGoogleLocationError] = useState("");

  const [googleLanguageOptions, setGoogleLanguageOptions] = useState<
    GoogleAdsLookupOption[]
  >([]);
  const [googleLanguageSearch, setGoogleLanguageSearch] = useState("");
  const [googleLanguageLoading, setGoogleLanguageLoading] = useState(false);
  const [googleLanguageError, setGoogleLanguageError] = useState("");

  const [googleUserListOptions, setGoogleUserListOptions] = useState<
    GoogleAdsLookupOption[]
  >([]);
  const [googleUserListSearch, setGoogleUserListSearch] = useState("");
  const [googleUserListLoading, setGoogleUserListLoading] = useState(false);
  const [googleUserListError, setGoogleUserListError] = useState("");

  const [googleConversionGoalOptions, setGoogleConversionGoalOptions] =
    useState<GoogleAdsLookupOption[]>([]);
  const [googleConversionGoalLoading, setGoogleConversionGoalLoading] =
    useState(false);
  const [googleConversionGoalError, setGoogleConversionGoalError] =
    useState("");
  const [googleAudienceOptions, setGoogleAudienceOptions] = useState<GoogleAdsLookupOption[]>([]);
  const [googleAudienceLoading, setGoogleAudienceLoading] = useState(false);
  const [googleAudienceError, setGoogleAudienceError] = useState("");
  const [googleConversionActionOptions, setGoogleConversionActionOptions] = useState<GoogleAdsLookupOption[]>([]);
  const [googleConversionActionLoading, setGoogleConversionActionLoading] = useState(false);
  const [googleConversionActionError, setGoogleConversionActionError] = useState("");
  const [googlePortfolioStrategyOptions, setGooglePortfolioStrategyOptions] = useState<GoogleAdsLookupOption[]>([]);
  const [googlePortfolioStrategyLoading, setGooglePortfolioStrategyLoading] = useState(false);
  const [googlePortfolioStrategyError, setGooglePortfolioStrategyError] = useState("");
  const [googleMerchantCenterOptions, setGoogleMerchantCenterOptions] = useState<GoogleAdsLookupOption[]>([]);
  const [googleMerchantCenterLoading, setGoogleMerchantCenterLoading] = useState(false);
  const [googleMerchantCenterError, setGoogleMerchantCenterError] = useState("");

  const [googleMerchantCenterLinks, setGoogleMerchantCenterLinks] =
    useState<GoogleMerchantCenterLink[]>([]);
  const [googleMerchantCenterLinksLoading, setGoogleMerchantCenterLinksLoading] =
    useState(false);
  const [googleMerchantCenterLinksError, setGoogleMerchantCenterLinksError] =
    useState("");

  const [googleHotelCenterLinks, setGoogleHotelCenterLinks] =
    useState<GoogleHotelCenterLink[]>([]);
  const [googleHotelCenterPendingInvitations, setGoogleHotelCenterPendingInvitations] =
    useState<GoogleHotelCenterLink[]>([]);
  const [googleHotelCenterLoading, setGoogleHotelCenterLoading] =
    useState(false);
  const [googleHotelCenterError, setGoogleHotelCenterError] = useState("");

  const [googleMerchantCenterDataSources, setGoogleMerchantCenterDataSources] =
    useState<GoogleMerchantCenterDataSource[]>([]);
  const [googleMerchantCenterDataSourcesLoading, setGoogleMerchantCenterDataSourcesLoading] =
    useState(false);
  const [googleMerchantCenterDataSourcesError, setGoogleMerchantCenterDataSourcesError] =
    useState("");

  const [googleMerchantCenterFeedLabels, setGoogleMerchantCenterFeedLabels] =
    useState<GoogleMerchantCenterFeedLabelOption[]>([]);
  const [googleMerchantCenterFeedLabelsLoading, setGoogleMerchantCenterFeedLabelsLoading] =
    useState(false);
  const [googleMerchantCenterFeedLabelsError, setGoogleMerchantCenterFeedLabelsError] =
    useState("");

  const [googleMerchantCenterProducts, setGoogleMerchantCenterProducts] =
    useState<GoogleMerchantCenterProduct[]>([]);
  const [googleMerchantCenterProductsLoading, setGoogleMerchantCenterProductsLoading] =
    useState(false);
  const [googleMerchantCenterProductsError, setGoogleMerchantCenterProductsError] =
    useState("");


  const [
    googleMerchantDeveloperEmail,
    setGoogleMerchantDeveloperEmail,
  ] = useState("");

  const [
    googleMerchantRegistrationLoading,
    setGoogleMerchantRegistrationLoading,
  ] = useState(false);

  const [
    googleMerchantRegistrationError,
    setGoogleMerchantRegistrationError,
  ] = useState("");

  const [
    googleMerchantRegistrationSuccess,
    setGoogleMerchantRegistrationSuccess,
  ] = useState("");



  // Meta audience and location resource discovery is scoped to the selected
  // Meta account wherever the provider API exposes account-owned resources.
  const [metaCustomAudienceOptions, setMetaCustomAudienceOptions] = useState<MetaCampaignLookupOption[]>([]);
  const [metaSavedAudienceOptions, setMetaSavedAudienceOptions] = useState<MetaCampaignLookupOption[]>([]);
  const [metaSelectedSavedAudience, setMetaSelectedSavedAudience] = useState<MetaCampaignLookupOption | null>(null);
  const [metaAudienceLoading, setMetaAudienceLoading] = useState(false);
  const [metaAudienceError, setMetaAudienceError] = useState("");
  const [metaCatalogCreativeEnabled, setMetaCatalogCreativeEnabled] = useState(false);
  const [metaCatalogOptions, setMetaCatalogOptions] = useState<MetaProductCatalogResource[]>([]);
  const [metaCatalogId, setMetaCatalogId] = useState("");
  const [metaCatalogLoading, setMetaCatalogLoading] = useState(false);
  const [metaCatalogError, setMetaCatalogError] = useState("");
  const [metaCatalogWarnings, setMetaCatalogWarnings] = useState<string[]>([]);
  const [metaCatalogLookupTruncated, setMetaCatalogLookupTruncated] = useState(false);
  const [metaProductSetOptions, setMetaProductSetOptions] = useState<MetaProductSetResource[]>([]);
  const [metaProductSetId, setMetaProductSetId] = useState("");
  const [metaProductSetsLoading, setMetaProductSetsLoading] = useState(false);
  const [metaProductSetsError, setMetaProductSetsError] = useState("");
  const [metaProductSetLookupTruncated, setMetaProductSetLookupTruncated] = useState(false);
  const [metaSelectedInterestOptions, setMetaSelectedInterestOptions] = useState<MetaCampaignLookupOption[]>([]);
  const [metaTargetingQuery, setMetaTargetingQuery] = useState("");
  const [metaTargetingOptions, setMetaTargetingOptions] = useState<MetaCampaignLookupOption[]>([]);
  const [metaTargetingLoading, setMetaTargetingLoading] = useState(false);
  const [metaTargetingError, setMetaTargetingError] = useState("");
  const [metaLocationKind, setMetaLocationKind] = useState<"country" | "region" | "city" | "zip">("country");
  const [metaLocationTargetMode, setMetaLocationTargetMode] = useState<"INCLUDE" | "EXCLUDE">("INCLUDE");
  const [metaLocationQuery, setMetaLocationQuery] = useState("");
  const [metaLocationOptions, setMetaLocationOptions] = useState<MetaCampaignLookupOption[]>([]);
  const [metaLocationLoading, setMetaLocationLoading] = useState(false);
  const [metaLocationError, setMetaLocationError] = useState("");
  const [metaSelectedLocationOptions, setMetaSelectedLocationOptions] = useState<MetaCampaignLookupOption[]>([]);

  const [campaignSearch, setCampaignSearch] = useState("");
  const [campaignPlatformFilter, setCampaignPlatformFilter] =
    useState<CampaignPlatformFilter>("ALL");
  const [campaignStatusFilter, setCampaignStatusFilter] = useState<
    CampaignLifecycleStatus | "ALL"
  >("ALL");
  const [selectedCampaignId, setSelectedCampaignId] = useState("");
  const [campaignNotice, setCampaignNotice] = useState("");
  // Shared, authenticated Asset Library data; no seeded demo assets.
  const [assetLibrary, setAssetLibrary] = useState<CampaignLibraryAsset[]>([]);
  const [assetLibraryLoading, setAssetLibraryLoading] = useState(false);
  const [assetLibraryLoadComplete, setAssetLibraryLoadComplete] = useState(false);
  const [assetLibraryError, setAssetLibraryError] = useState("");
  const [onboardingAssetAttachmentDone, setOnboardingAssetAttachmentDone] = useState(false);
  const [assetLibraryPreviewUrls, setAssetLibraryPreviewUrls] = useState<Record<string, string>>({});
  const [assetLibraryPreviewFailures, setAssetLibraryPreviewFailures] = useState<Record<string, boolean>>({});
  const [assetLibraryOpen, setAssetLibraryOpen] = useState(false);
  const [assetNotice, setAssetNotice] = useState("");
  const [campaignAssetSelectionNotice, setCampaignAssetSelectionNotice] = useState("");
  const [campaignAssetSelectionWarning, setCampaignAssetSelectionWarning] = useState(false);
  const [defaultAssetSelectionDone, setDefaultAssetSelectionDone] = useState(false);
  const [reviewingAssetIds, setReviewingAssetIds] = useState<string[]>([]);
  const [assetLibraryFilter, setAssetLibraryFilter] = useState<
    "ALL" | "IMAGE" | "VIDEO" | "LOGO" | "TEXT"
  >("ALL");
  const [assetLibrarySearch, setAssetLibrarySearch] = useState("");

  const [googleCreativeAspectRatio, setGoogleCreativeAspectRatio] =
    useState<CreativeAspectRatio>(prefill.googleCreativeAspectRatio);
  const campaignTemplateName = prefill.templateName;
  const creativeBriefFromTemplate = Boolean(prefill.creativePrompt);
  const templateCreativeFormats = start.kind === "manual" ? [] : start.creativeFormats;
  const templateCampaignHierarchy = start.kind === "restored" ? start.hierarchy : null;
  const templatePersonalization = start.kind === "restored" ? start.personalization : null;
  const templateMarketingPlaybook = start.kind === "restored" ? start.marketingPlaybook : undefined;
  const templateKeywordRequirements =
    templateCampaignHierarchy?.campaign.googleAds?.campaignType === "SEARCH"
      ? templateCampaignHierarchy.campaign.googleAds.adGroups.flatMap(
          (group) => group.keywordRequirements ?? [],
        )
      : [];
  const templatePositiveKeywordThemes = [...new Set(
    templateKeywordRequirements.flatMap((requirement) => requirement.positiveThemes)
      .map((value) => value.trim())
      .filter(Boolean),
  )].filter((value, index, values) =>
    values.findIndex((item) => item.toLocaleLowerCase() === value.toLocaleLowerCase()) === index,
  ).slice(0, 30);
  const templateNegativeKeywordThemes = templateKeywordRequirements
    .flatMap((requirement) => requirement.negativeThemes ?? [])
    .map((value) => value.trim())
    .filter(Boolean)
    .filter((value, index, values) =>
      values.findIndex((item) => item.toLocaleLowerCase() === value.toLocaleLowerCase()) === index,
    )
    .slice(0, 30);
  const googlePositiveKeywordValidation = inspectGoogleAdsKeywordLines(googleKeywordLines);
  const googleNegativeKeywordValidation = inspectGoogleAdsKeywordLines(
    googleNegativeKeywordLines,
    { negative: true },
  );

  const addTemplateKeywordSuggestions = () => {
    const mergeLines = (current: string, suggestions: string[]) => {
      const existing = current.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
      const seen = new Set(existing.map((value) => value.toLocaleLowerCase()));
      const merged = [...existing];
      for (const suggestion of suggestions) {
        const value = suggestion.trim();
        const key = value.toLocaleLowerCase();
        if (value && !seen.has(key) && merged.length < 1_000) {
          merged.push(value);
          seen.add(key);
        }
      }
      return merged.join("\n");
    };
    const validPositive = templatePositiveKeywordThemes.filter(
      (value) => !getGoogleAdsKeywordTextError(value),
    );
    const validNegative = templateNegativeKeywordThemes.filter(
      (value) => !getGoogleAdsKeywordTextError(value, { negative: true }),
    );
    const skipped = templatePositiveKeywordThemes.length - validPositive.length +
      templateNegativeKeywordThemes.length - validNegative.length;
    setGoogleKeywordLines((current) => mergeLines(current, validPositive));
    setGoogleNegativeKeywordLines((current) => mergeLines(current, validNegative));
    const suggestedMatchType = templateKeywordRequirements[0]?.suggestedMatchType;
    if (suggestedMatchType) setGoogleKeywordMatchType(suggestedMatchType);
    setKeywordAiNotice(
      skipped > 0
        ? skipped + " template keyword theme(s) were not added because they exceed Google Ads text rules. Use AI refine to create shorter alternatives."
        : "Valid template keyword themes were added to the editable fields.",
    );
    setKeywordAiError("");
    clearPreview();
  };

  const requestAiKeywordAssistance = async (
    mode: "REFINE_TEMPLATE_KEYWORDS" | "SUGGEST_MORE_KEYWORDS",
  ) => {
    if (keywordAiLoading) return;
    setKeywordAiLoading(true);
    setKeywordAiMode(mode);
    setKeywordAiError("");
    setKeywordAiNotice("");
    setKeywordAiSuggestions([]);
    try {
      const campaignPersonalization = templatePersonalization?.campaign;
      const profilePersonalization = templatePersonalization?.profile;
      const businessContext = [
        businessName.trim() ? "Business name: " + businessName.trim() : "",
        profilePersonalization?.industry ? "Industry: " + profilePersonalization.industry : "",
        campaignPersonalization?.businessContext || profilePersonalization?.description
          ? "Business description: " + (campaignPersonalization?.businessContext || profilePersonalization?.description)
          : "",
        campaignPersonalization?.productOrService ? "Product or service: " + campaignPersonalization.productOrService : "",
        campaignPersonalization?.targetCustomer ? "Target customer: " + campaignPersonalization.targetCustomer : "",
        campaignPersonalization?.differentiator ? "Differentiator: " + campaignPersonalization.differentiator : "",
        campaignPersonalization?.workflow ? "Workflow: " + campaignPersonalization.workflow : "",
        campaignPersonalization?.offer ? "Offer: " + campaignPersonalization.offer : "",
        campaignPersonalization?.locationOverride ? "Campaign location: " + campaignPersonalization.locationOverride : "",
      ].filter(Boolean).join("\n").slice(0, 2_000);
      const campaignContext = [
        campaignName.trim() ? "Campaign name: " + campaignName.trim() : "",
        objective ? "Campaign objective: " + objective : "",
        googleCampaignType ? "Google campaign type: " + googleCampaignType : "",
        campaignTemplateName ? "Selected template: " + campaignTemplateName : "",
        templateMarketingPlaybook?.useCaseLabel ? "Use case: " + templateMarketingPlaybook.useCaseLabel : "",
        templateMarketingPlaybook?.strategy.businessProblem || "",
        templateMarketingPlaybook?.strategy.whyThisFits || "",
        templateKeywordRequirements.map((requirement) => requirement.rationale).join(" "),
      ].filter(Boolean).join("\n").slice(0, 2_000);
      const seenExistingKeywords = new Set<string>();
      const existingKeywords = googleKeywordLines
        .split(/\r?\n/)
        .map((value) => value.trim())
        .filter(Boolean)
        .filter((value) => {
          const identity = value.toLocaleLowerCase();
          if (seenExistingKeywords.has(identity)) return false;
          seenExistingKeywords.add(identity);
          return true;
        })
        .slice(0, 100);
      const response = await fetch("/api/campaign-templates/keywords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          mode,
          businessContext,
          campaignContext,
          sourceKeywords: templatePositiveKeywordThemes,
          existingKeywords,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || payload?.success !== true || !Array.isArray(payload?.data?.suggestions)) {
        throw new Error(payload?.message || "Unable to generate AI keyword suggestions.");
      }
      setKeywordAiSuggestions(payload.data.suggestions);
      const omitted = Number(payload.data.omittedInvalidOrDuplicateCount || 0);
      if (omitted > 0) {
        setKeywordAiNotice(omitted + " invalid or duplicate AI suggestion(s) were removed before display.");
      } else {
        setKeywordAiNotice("Review the AI suggestions and add only the keywords you want to use.");
      }
    } catch (assistError) {
      setKeywordAiError(
        assistError instanceof Error
          ? assistError.message
          : "Unable to generate AI keyword suggestions right now.",
      );
    } finally {
      setKeywordAiLoading(false);
    }
  };

  const addAiKeywordSuggestion = (keyword: string) => {
    const value = keyword.trim();
    const validationError = getGoogleAdsKeywordTextError(value);
    if (validationError) {
      setKeywordAiError(validationError);
      return;
    }
    const existing = googleKeywordLines
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (existing.some((item) => item.toLocaleLowerCase() === value.toLocaleLowerCase())) {
      setKeywordAiNotice("This keyword is already in your Search keyword list.");
      return;
    }
    if (existing.length >= 1_000) {
      setKeywordAiError("AdSyntra accepts up to 1,000 keywords in one Google Ads request.");
      return;
    }
    setGoogleKeywordLines([...existing, value].join("\n"));
    setKeywordAiNotice('Added "' + value + '" to the editable Search keyword field.');
    setKeywordAiError("");
    clearPreview();
  };
  const [aiCreativePrompt, setAiCreativePrompt] = useState(prefill.creativePrompt);
  const [aiCreativeStyle, setAiCreativeStyle] = useState<string>(prefill.creativeStyle);
  const [aiCreativeAspectRatio, setAiCreativeAspectRatio] =
    useState<CreativeAspectRatio>(prefill.creativeAspectRatio);
  const [aiCreativeTextOnly, setAiCreativeTextOnly] = useState(false);
  const [aiCreativeGeneratePmaxLogoConcepts, setAiCreativeGeneratePmaxLogoConcepts] = useState(false);
  const [aiCreativeVariationCount, setAiCreativeVariationCount] = useState<
    1 | 2 | 3
  >(2);
  const [aiCreativeGenerating, setAiCreativeGenerating] = useState(false);
  const [aiCreativeSaving, setAiCreativeSaving] = useState(false);
  const [aiCreativeError, setAiCreativeError] = useState("");
  const [aiCreativeNotice, setAiCreativeNotice] = useState("");
  const [aiCreativeMeta, setAiCreativeMeta] = useState<{
    model?: string;
    imageProvider?: string;
    generatedCount?: number;
    failedCount?: number;
    requestedAssetCount?: number;
    generatedAssetCount?: number;
    failedAssetCount?: number;
    generationId?: string;
  } | null>(null);
  const [creativeVariations, setCreativeVariations] = useState<
    CreativeVariation[]
  >([]);
  const [campaignGeneratedAssets, setCampaignGeneratedAssets] = useState<
    GeneratedCreativeAsset[]
  >([]);
  const [campaignAssetErrors, setCampaignAssetErrors] = useState<
    CreativeAssetGenerationError[]
  >([]);
  const [generatedCapabilityCopies, setGeneratedCapabilityCopies] = useState<
    NonNullable<GenerateCreativeResponse["generatedCapabilityCopies"]>
  >([]);
  type TemplateAdCopyDraft = {
    primaryTexts: string[];
    headlines: string[];
    longHeadlines: string[];
    descriptions: string[];
    callToAction: string;
  };
  const [templateAdCopyDrafts, setTemplateAdCopyDrafts] = useState<Record<string, TemplateAdCopyDraft>>({});
  const [templateTargetingDrafts, setTemplateTargetingDrafts] = useState<Record<string, TemplateTargetingDraft>>({});
  useEffect(() => {
    if (!templateCampaignHierarchy) {
      setTemplateTargetingDrafts({});
      return;
    }
    const nextDrafts: Record<string, TemplateTargetingDraft> = {};
    const addTargetingDraft = (key: string, suggestions: CampaignTargetingSuggestions | undefined) => {
      if (!suggestions || !Array.isArray(suggestions.audiencePersonas) ||
          !suggestions.location || !suggestions.demographics || !Array.isArray(suggestions.placements)) return;
      nextDrafts[key] = {
        audiencePersonas: suggestions.audiencePersonas.map((persona) => ({
          ...persona, interestThemes: [...persona.interestThemes],
        })),
        location: { ...suggestions.location, values: [...suggestions.location.values] },
        demographics: {
          ...suggestions.demographics,
          ageRanges: [...suggestions.demographics.ageRanges],
          genders: [...suggestions.demographics.genders],
        },
        placements: [...suggestions.placements],
        reviewed: false,
      };
    };
    templateCampaignHierarchy.campaign.googleAds?.adGroups.forEach((group) =>
      addTargetingDraft("GOOGLE_AD_GROUP:" + group.id, group.targetingSuggestions),
    );
    templateCampaignHierarchy.campaign.googleAds?.assetGroups?.forEach((group) =>
      addTargetingDraft("GOOGLE_ASSET_GROUP:" + group.id, group.targetingSuggestions),
    );
    templateCampaignHierarchy.campaign.metaAds?.adSets.forEach((adSet) =>
      addTargetingDraft("META_AD_SET:" + adSet.id, adSet.targetingSuggestions),
    );
    setTemplateTargetingDrafts(nextDrafts);
  }, [templateCampaignHierarchy]);


  useEffect(() => {
    if (!templateCampaignHierarchy) {
      setTemplateAdCopyDrafts({});
      return;
    }
    const nextDrafts: Record<string, TemplateAdCopyDraft> = {};
    const addDraft = (targetId: string, seed: TemplateAdCopyDraft) => {
      const copy = generatedCapabilityCopies.find((item) => item.targetId === targetId);
      const values = (field: string) => (copy?.texts ?? []).filter((item) => item.field === field).map((item) => item.text);
      const primaryTexts = values("PRIMARY_TEXT");
      const headlines = values("HEADLINE");
      const longHeadlines = values("LONG_HEADLINE");
      const descriptions = values("DESCRIPTION");
      const callToAction = values("CALL_TO_ACTION");
      nextDrafts[targetId] = {
        primaryTexts: primaryTexts.length ? primaryTexts : seed.primaryTexts,
        headlines: headlines.length ? headlines : seed.headlines,
        longHeadlines: longHeadlines.length ? longHeadlines : seed.longHeadlines,
        descriptions: descriptions.length ? descriptions : seed.descriptions,
        callToAction: callToAction[0] ?? seed.callToAction,
      };
    };
    templateCampaignHierarchy.campaign.googleAds?.assetGroups?.forEach((assetGroup) => {
      const targetId = "GOOGLE_ASSET_GROUP:" + assetGroup.id + ":" + assetGroup.id;
      addDraft(targetId, {
        primaryTexts: [],
        headlines: assetGroup.headlines,
        longHeadlines: assetGroup.longHeadlines,
        descriptions: assetGroup.descriptions,
        callToAction: "",
      });
    });
    templateCampaignHierarchy.campaign.googleAds?.adGroups.forEach((group) => {
      group.ads.forEach((ad) => addDraft("GOOGLE_AD_GROUP:" + group.id + ":" + ad.id, {
        primaryTexts: [], headlines: ad.headlines, longHeadlines: [], descriptions: ad.descriptions, callToAction: "",
      }));
    });
    templateCampaignHierarchy.campaign.metaAds?.adSets.forEach((adSet) => {
      adSet.ads.forEach((ad) => addDraft("META_AD_SET:" + adSet.id + ":" + ad.id, {
        primaryTexts: ad.primaryText ? [ad.primaryText] : [],
        headlines: ad.headline ? [ad.headline] : [],
        longHeadlines: [],
        descriptions: ad.description ? [ad.description] : [],
        callToAction: ad.callToAction,
      }));
    });
    setTemplateAdCopyDrafts(nextDrafts);
  }, [templateCampaignHierarchy, generatedCapabilityCopies]);
  const [appliedCapabilityCopyKeys, setAppliedCapabilityCopyKeys] = useState<
    Record<string, true>
  >({});
  const [creativeBrandIdentity, setCreativeBrandIdentity] = useState<
    GenerateCreativeResponse["brandIdentity"] | null
  >(null);
  const [selectedCreativeId, setSelectedCreativeId] = useState<string | null>(
    null,
  );
  const [attachedCreativeAssetIds, setAttachedCreativeAssetIds] = useState<
    string[]
  >([]);
  const [savingCampaignAssetIds, setSavingCampaignAssetIds] = useState<
    string[]
  >([]);
  // Keys are generated-asset IDs; values point to the permanent Asset Library ID.
  const [savedCampaignAssetIds, setSavedCampaignAssetIds] = useState<
    Record<string, string>
  >({});
  // Keys are permanent Asset Library IDs so campaign requests can retain the
  // exact campaign capability/requirement that each generated image fulfils.
  const [campaignAssetAssignments, setCampaignAssetAssignments] = useState<
    Record<string, CampaignCreativeTargetReference>
  >({});
  const selectedMetaPrivateImageAsset = useMemo(() => {
    if (!metaCreativeImageAssetId || !attachedCreativeAssetIds.includes(metaCreativeImageAssetId)) {
      return null;
    }
    return assetLibrary.find((asset) =>
      asset.id === metaCreativeImageAssetId &&
      asset.kind === "IMAGE" &&
      Boolean(asset.contentUrl),
    ) ?? null;
  }, [assetLibrary, attachedCreativeAssetIds, metaCreativeImageAssetId]);
  const selectedMetaPrivateVideoAsset = useMemo(() => {
    if (!metaCreativeVideoAssetId || !attachedCreativeAssetIds.includes(metaCreativeVideoAssetId)) {
      return null;
    }
    return assetLibrary.find((asset) =>
      asset.id === metaCreativeVideoAssetId &&
      asset.kind === "VIDEO" &&
      Boolean(asset.contentUrl) &&
      (!asset.platformTargets?.length || asset.platformTargets.includes("metaAds")),
    ) ?? null;
  }, [assetLibrary, attachedCreativeAssetIds, metaCreativeVideoAssetId]);

  // A Meta Single Image creative uses exactly the explicitly selected private
  // image. Other attached images remain available to their other provider
  // targets but are not accidentally uploaded as additional Meta creatives.
  const getCampaignAssetIntendedPlatforms = (asset: CampaignLibraryAsset) => {
    const configuredPlatforms = asset.platformTargets?.length
      ? asset.platformTargets
      : selectedPlatforms;
    const platforms = new Set([
      ...configuredPlatforms.filter((platform) => selectedPlatforms.includes(platform)),
      ...(campaignAssetAssignments[asset.id]?.platform
        ? [campaignAssetAssignments[asset.id].platform]
        : []),
    ]);

    if (selectedPlatforms.includes("metaAds") && asset.kind === "IMAGE") {
      platforms.delete("metaAds");
      if (
        metaCreativeFormat === "SINGLE_IMAGE" &&
        asset.id === metaCreativeImageAssetId &&
        selectedMetaPrivateImageAsset
      ) {
        platforms.add("metaAds");
      }
      if (
        metaCreativeFormat === "CAROUSEL" &&
        metaCarouselCardAssets.some((card) => card.assetId === asset.id)
      ) {
        platforms.add("metaAds");
      }
      // Each Meta format uses explicit media assignments.
    }

    if (selectedPlatforms.includes("metaAds") && asset.kind === "VIDEO") {
      platforms.delete("metaAds");
      if (
        metaCreativeFormat === "SINGLE_VIDEO" &&
        asset.id === metaCreativeVideoAssetId &&
        selectedMetaPrivateVideoAsset
      ) {
        platforms.add("metaAds");
      }
    }

    return Array.from(platforms);
  };
  const [creativeStudioNotice, setCreativeStudioNotice] = useState("");
  const [managedStatuses, setManagedStatuses] = useState<
    Record<string, ManagedStatus>
  >({});
  const [duplicatedDrafts, setDuplicatedDrafts] = useState<string[]>([]);
  const [savedDraft, setSavedDraft] = useState<{
    name: string;
    savedAt: string;
    step: number;
  } | null>(null);

  const [preparedPayload, setPreparedPayload] = useState("");
  const [copyNotice, setCopyNotice] = useState("");
  const [demoJob, setDemoJob] = useState<DemoCreationJob | null>(null);
  const [executionMode, setExecutionMode] =
    useState<CampaignExecutionMode>("VALIDATE_ONLY");
  const [campaignSubmitting, setCampaignSubmitting] = useState(false);

  const [campaignApiResponse, setCampaignApiResponse] = useState<unknown>(null);

  const [campaignApiError, setCampaignApiError] = useState("");
  const [campaignPreflightResponse, setCampaignPreflightResponse] = useState<any>(null);
  const [campaignPreflightError, setCampaignPreflightError] = useState("");
  const [campaignPreflightLoading, setCampaignPreflightLoading] = useState(false);
  const [retryingMetaAction, setRetryingMetaAction] = useState<"ad-set" | "creative" | null>(null);
  const [metaRetryResult, setMetaRetryResult] = useState<{
    action: "ad-set" | "creative";
    message: string;
    resourceId?: string;
  } | null>(null);
  const [metaRetryNeedsAttention, setMetaRetryNeedsAttention] = useState(false);

  const [apiPayloadPreview, setApiPayloadPreview] = useState("");
  const preflight = useRef<AbortController | null>(null);
  const accountKey = JSON.stringify(selection.selected.map(key => [key, connections[key].selectedAccountId]));
  const [previousAccounts, setPreviousAccounts] = useState(accountKey);
  // Discard prepared data before rendering a refreshed account selection.
  if (previousAccounts !== accountKey) {
    setPreviousAccounts(accountKey);
    setPreparedPayload("");
    setApiPayloadPreview("");
    setCampaignPreflightResponse(null);
    setCampaignPreflightError("");
    setCampaignPreflightLoading(false);
  }
  useLayoutEffect(() => () => preflight.current?.abort(), [accountKey]);
  const [googleDisplayLandscapeFile, setGoogleDisplayLandscapeFile] =
    useState<File | null>(null);

  const [googleDisplaySquareFile, setGoogleDisplaySquareFile] =
    useState<File | null>(null);

  const [
    googleDisplayLandscapeAssetResourceName,
    setGoogleDisplayLandscapeAssetResourceName,
  ] = useState("");

  const [
    googleDisplaySquareAssetResourceName,
    setGoogleDisplaySquareAssetResourceName,
  ] = useState("");

  const [googleDisplayAssetUploading, setGoogleDisplayAssetUploading] =
    useState<"LANDSCAPE" | "SQUARE" | null>(null);

  const [googleDisplayAssetUploadError, setGoogleDisplayAssetUploadError] =
    useState("");

  useEffect(() => {
    if (!isLoaded) return;

    let cancelled = false;

    const loadMetaPixels = async () => {
      setMetaPixelOptions([]);
      setMetaPixelEvents([]);
      setMetaPixelsError("");
      setMetaPixelEventsError("");

      if (
        !isSignedIn ||
        !connections.metaAds.connected ||
        !connections.metaAds.selectedAccountId
      ) {
        setMetaPixelsLoading(false);
        return;
      }

      try {
        setMetaPixelsLoading(true);

        const payload = await requestMetaPixels(getToken);

        if (cancelled) return;

        const pixels = Array.isArray(payload.pixels)
          ? payload.pixels
          : [];

        setMetaPixelOptions(pixels);
        setMetaPixelId((current) => pixels.some((pixel) => pixel.id === current && !pixel.isUnavailable) ? current : "");
      } catch (err) {
        if (!cancelled) {
          setMetaPixelsError(
            err instanceof Error
              ? err.message
              : "Unable to load Meta Pixels/Datasets.",
          );
        }
      } finally {
        if (!cancelled) {
          setMetaPixelsLoading(false);
        }
      }
    };

    void loadMetaPixels();

    return () => {
      cancelled = true;
    };
  }, [
    getToken,
    isLoaded,
    isSignedIn,
    connections.metaAds.connected,
    connections.metaAds.selectedAccountId,
  ]);
  useEffect(() => {
    if (!metaPixelId || !metaPixelOptions.some((pixel) => pixel.id === metaPixelId) || !isSignedIn) {
      setMetaPixelEvents([]);
      setMetaPixelEventsError("");
      setMetaPixelEventsLoading(false);
      return;
    }

    let cancelled = false;

    const loadEvents = async () => {
      try {
        setMetaPixelEvents([]);
        setMetaPixelEventsError("");
        setMetaPixelEventsLoading(true);

        const payload = await requestMetaPixelEvents(
          getToken,
          metaPixelId,
        );

        if (cancelled) return;

        const events = Array.isArray(payload.eventOptions)
          ? payload.eventOptions
          : [];

        setMetaPixelEvents(events);

        // Preserve the existing event if it is still supported.
        const currentEventExists = events.some(
          (event) => event.customEventType === metaConversionEvent,
        );

        if (!currentEventExists && events.length > 0) {
          setMetaConversionEvent("PURCHASE");
        }
      } catch (err) {
        if (!cancelled) {
          setMetaPixelEventsError(
            err instanceof Error
              ? err.message
              : "Unable to load Pixel conversion events.",
          );
        }
      } finally {
        if (!cancelled) {
          setMetaPixelEventsLoading(false);
        }
      }
    };

    void loadEvents();

    return () => {
      cancelled = true;
    };
  }, [getToken, isSignedIn, metaPixelId, metaPixelOptions]);

  useEffect(() => {
    let cancelled = false;

    // A Custom Conversion is tied to its source Pixel.
    // Clear the previous selection whenever the Pixel changes.
    setMetaCustomConversionId("");
    setMetaCustomConversionOptions([]);
    setMetaCustomConversionsError("");

    if (
      !isLoaded ||
      !isSignedIn ||
      !connections.metaAds.connected ||
      !connections.metaAds.selectedAccountId ||
      !metaPixelId.trim() ||
      !metaPixelOptions.some((pixel) => pixel.id === metaPixelId.trim())
    ) {
      setMetaCustomConversionsLoading(false);
      return;
    }

    const loadCustomConversions = async () => {
      setMetaCustomConversionsLoading(true);

      try {
        const result = await requestMetaCustomConversions(
          getToken,
          metaPixelId.trim(),
        );

        if (cancelled) return;

        setMetaCustomConversionOptions(
          result.customConversions ?? [],
        );
      } catch (error) {
        if (cancelled) return;

        setMetaCustomConversionOptions([]);
        setMetaCustomConversionsError(
          error instanceof Error
            ? error.message
            : "Unable to load Meta Custom Conversions.",
        );
      } finally {
        if (!cancelled) {
          setMetaCustomConversionsLoading(false);
        }
      }
    };

    void loadCustomConversions();

    return () => {
      cancelled = true;
    };
  }, [
    metaPixelId,
    metaPixelOptions,
    connections.metaAds.connected,
    connections.metaAds.selectedAccountId,
    isLoaded,
    isSignedIn,
    getToken,
  ]);
  // Only local drafts remain in browser storage. Live campaign rows always
  // come from the authenticated backend listing endpoint.
  useEffect(() => {
    const savedDrafts = readManagedCampaigns().filter(
      (record: any) => record.source === "LOCAL",
    );
    setCampaignRecords(savedDrafts as ManagedCampaignRecord[]);
    setCampaignRecordsLoaded(true);

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== CAMPAIGNS_STORAGE_KEY) return;
      const nextDrafts = readManagedCampaigns().filter(
        (record: any) => record.source === "LOCAL",
      );
      setCampaignRecords((current) => [
        ...current.filter((record: any) => record.source === "LIVE"),
        ...(nextDrafts as ManagedCampaignRecord[]),
      ]);
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  useEffect(() => {
    setGoogleDisplayLandscapeAssetResourceName("");
    setGoogleDisplaySquareAssetResourceName("");

    setGoogleDisplayLandscapeFile(null);
    setGoogleDisplaySquareFile(null);

    setGoogleDisplayAssetUploadError("");
    clearPreview();
  }, [connections.googleAds.selectedAccountId]);

  useEffect(() => {
    if (!campaignRecordsLoaded) return;
    const localDrafts = campaignRecords.filter(
      (record: any) => record.source === "LOCAL",
    );
    writeManagedCampaigns(localDrafts);
  }, [campaignRecords, campaignRecordsLoaded]);

  useEffect(() => {
    let cancelled = false;

    // A form belongs to a specific Page. Clear the previous
    // selection whenever the Page or destination changes.
    setMetaInstantFormOptions([]);
    setMetaInstantFormsNextCursor(null);
    setMetaInstantFormsError("");

    if (
      !isLoaded ||
      !isSignedIn ||
      metaDestinationType !== "INSTANT_FORM" ||
      !metaPageId.trim() ||
      !metaPageOptions.some((page) => page.id === metaPageId.trim())
    ) {
      setMetaInstantFormsLoading(false);
      return;
    }

    const loadInstantForms = async () => {
      setMetaInstantFormsLoading(true);

      try {
        const result = await requestMetaInstantForms(
          getToken,
          metaPageId.trim(),
        );

        if (cancelled) return;

        const forms = result.forms ?? [];
        setMetaInstantFormOptions(forms);
        setMetaInstantFormsNextCursor(result.pagination?.nextCursor ?? null);
        setMetaInstantFormId((current) => forms.some((form) => form.id === current) ? current : "");
      } catch (error) {
        if (cancelled) return;

        setMetaInstantFormOptions([]);
        setMetaInstantFormsError(
          error instanceof Error
            ? error.message
            : "Unable to load Meta Instant Forms.",
        );
      } finally {
        if (!cancelled) {
          setMetaInstantFormsLoading(false);
        }
      }
    };



    void loadInstantForms();

    return () => {
      cancelled = true;
    };
  }, [
    getToken,
    isLoaded,
    isSignedIn,
    metaDestinationType,
    metaPageId,
    metaPageOptions,
  ]);

  useEffect(() => {
    let cancelled = false;

    // A messaging identity belongs to the selected Page.
    // Clear old choices whenever the Page or destination changes.
    setMetaMessagingDestinationId("");
    setMetaMessagingDestinationOptions([]);
    setMetaMessagingDestinationsError("");

    if (
      !isLoaded ||
      !isSignedIn ||
      !connections.metaAds.connected ||
      !connections.metaAds.selectedAccountId ||
      metaDestinationType !== "MESSAGING" ||
      !metaPageId.trim()
    ) {
      setMetaMessagingDestinationsLoading(false);
      return;
    }

    const loadMessagingDestinations = async () => {
      setMetaMessagingDestinationsLoading(true);

      try {
        const result = await requestMetaMessagingDestinations(
          getToken,
          metaPageId.trim(),
        );

        if (cancelled) return;

        setMetaMessagingDestinationOptions(
          result.destinations ?? [],
        );
      } catch (error) {
        if (cancelled) return;

        setMetaMessagingDestinationOptions([]);
        setMetaMessagingDestinationsError(
          error instanceof Error
            ? error.message
            : "Unable to load Meta messaging destinations.",
        );
      } finally {
        if (!cancelled) {
          setMetaMessagingDestinationsLoading(false);
        }
      }
    };

    void loadMessagingDestinations();

    return () => {
      cancelled = true;
    };
  }, [
    getToken,
    isLoaded,
    isSignedIn,
    connections.metaAds.connected,
    connections.metaAds.selectedAccountId,
    metaDestinationType,
    metaPageId,
  ]);

  useEffect(() => {
    let cancelled = false;
    const selectedMetaAccountId =
      connections.metaAds.selectedAccountId as string | null;

    // App identity belongs to the selected Ad Account. Keep the request scope
    // explicit instead of relying only on the backend's current-selected flag.
    metaAdvertisableAppsAccountIdRef.current = selectedMetaAccountId;
    setMetaAppId("");
    setMetaAppStorePlatform("");
    setMetaAppStoreUrl("");
    setMetaAdvertisableApps([]);
    setMetaAdvertisableAppsNextCursor(null);
    setMetaAdvertisableAppsError("");

    if (
      !isLoaded ||
      !isSignedIn ||
      !connections.metaAds.connected ||
      !selectedMetaAccountId
    ) {
      setMetaAdvertisableAppsLoading(false);
      return;
    }

    const loadAdvertisableApplications = async () => {
      setMetaAdvertisableAppsLoading(true);

      try {
        const result = await requestMetaAdvertisableApplications(
          getToken,
          selectedMetaAccountId,
        );

        if (
          cancelled ||
          metaAdvertisableAppsAccountIdRef.current !== selectedMetaAccountId
        ) return;

        setMetaAdvertisableApps(
          result.applications ?? [],
        );

        setMetaAdvertisableAppsNextCursor(
          result.pagination?.nextCursor ?? null,
        );
      } catch (error) {
        if (cancelled) return;

        setMetaAdvertisableApps([]);
        setMetaAdvertisableAppsError(
          error instanceof Error
            ? error.message
            : "Unable to load advertisable Meta applications.",
        );
      } finally {
        if (
          !cancelled &&
          metaAdvertisableAppsAccountIdRef.current === selectedMetaAccountId
        ) {
          setMetaAdvertisableAppsLoading(false);
        }
      }
    };

    void loadAdvertisableApplications();

    return () => {
      cancelled = true;
    };
  }, [
    getToken,
    isLoaded,
    isSignedIn,
    connections.metaAds.connected,
    connections.metaAds.selectedAccountId,
  ]);

  useEffect(() => {
    if (!isLoaded) return;

    let cancelled = false;
    const selectedAccountId = connections.googleAds.selectedAccountId;

    const resetHotelCenter = () => {
      setGoogleHotelCenterId("");
      setGoogleHotelCenterLinks([]);
      setGoogleHotelCenterPendingInvitations([]);
      setGoogleHotelCenterError("");
      setGoogleHotelCenterLoading(false);
    };

    if (
      !isSignedIn ||
      !connections.googleAds.connected ||
      !selectedAccountId
    ) {
      resetHotelCenter();
      return () => {
        cancelled = true;
      };
    }

    const loadHotelCenterLinks = async () => {
      try {
        setGoogleHotelCenterLoading(true);
        setGoogleHotelCenterError("");
        setGoogleHotelCenterId("");

        const token = await getToken();
        if (!token) {
          throw new Error(
            "Unable to retrieve your Clerk authentication token.",
          );
        }

        const data = await fetchGoogleMerchantCenterLookup<GoogleHotelCenterLookupResponse>(
          API_BASE_URL,
          token,
          "hotel-center-links",
        );

        if (cancelled) return;

        const acceptedLinks = (data.hotelCenterLinks ?? [])
          .filter((link) =>
            link.status?.toUpperCase() === "ACCEPTED" &&
            Boolean(getHotelCenterLinkId(link)),
          );

        const pendingInvitations = (data.pendingInvitations ?? [])
          .filter((invitation) =>
            ["PENDING_APPROVAL", "REQUESTED"].includes(
              String(invitation.status ?? "").toUpperCase(),
            ),
          );

        setGoogleHotelCenterLinks(acceptedLinks);
        setGoogleHotelCenterPendingInvitations(pendingInvitations);

        const currentSelectionExists = acceptedLinks.some(
          (link) => getHotelCenterLinkId(link) === googleHotelCenterId,
        );
        const nextSelection = currentSelectionExists
          ? googleHotelCenterId
          : getHotelCenterLinkId(acceptedLinks[0] ?? {});

        setGoogleHotelCenterId(nextSelection);

        if (acceptedLinks.length === 0 && pendingInvitations.length === 0) {
          setGoogleHotelCenterError(
            "No accepted Hotel Center link was found for the selected Google Ads customer.",
          );
        }
      } catch (error) {
        if (!cancelled) {
          setGoogleHotelCenterLinks([]);
          setGoogleHotelCenterPendingInvitations([]);
          setGoogleHotelCenterId("");
          setGoogleHotelCenterError(
            error instanceof Error
              ? error.message
              : "Unable to load Hotel Center links.",
          );
        }
      } finally {
        if (!cancelled) setGoogleHotelCenterLoading(false);
      }
    };

    void loadHotelCenterLinks();

    return () => {
      cancelled = true;
    };
  }, [
    getToken,
    isLoaded,
    isSignedIn,
    connections.googleAds.connected,
    connections.googleAds.selectedAccountId,
  ]);

  useEffect(() => {
    if (!isLoaded) return;

    let cancelled = false;

    const selectedAccountId = connections.googleAds.selectedAccountId;
    const needsMerchantCenter =
      googleCampaignType === "SHOPPING" ||
      (
        googleCampaignType === "DEMAND_GEN" &&
        googleDemandGenFormat === "PRODUCT_FEED"
      );

    const resetMerchantCenter = () => {
      setGoogleMerchantCenterId("");
      setGoogleMerchantCenterLinks([]);
      setGoogleMerchantCenterLinksError("");
      setGoogleMerchantCenterLinksLoading(false);

      setGoogleMerchantCenterDataSources([]);
      setGoogleMerchantCenterFeedLabels([]);
      setGoogleMerchantCenterProducts([]);
    };

    if (
      !isSignedIn ||
      !connections.googleAds.connected ||
      !selectedAccountId ||
      !needsMerchantCenter
    ) {
      resetMerchantCenter();

      return () => {
        cancelled = true;
      };
    }

    const loadMerchantCenterLinks = async () => {
      try {
        setGoogleMerchantCenterLinksLoading(true);
        setGoogleMerchantCenterLinksError("");
        setGoogleMerchantCenterId("");

        const token = await getToken();

        if (!token) {
          throw new Error(
            "Unable to retrieve your Clerk authentication token.",
          );
        }

        const data =
          await fetchGoogleMerchantCenterLookup<{
            count?: number;
            merchantCenterLinks?: GoogleMerchantCenterLink[];
          }>(
            API_BASE_URL,
            token,
            "merchant-center-links",
          );

        if (cancelled) return;

        const links = (data.merchantCenterLinks ?? []).filter(
          (link) => Boolean(getMerchantCenterLinkId(link)),
        );

        setGoogleMerchantCenterLinks(links);

        if (links.length === 0) {
          setGoogleMerchantCenterLinksError(
            "No Merchant Center account is linked to the selected Google Ads customer.",
          );
          return;
        }

        // Automatically select the first real linked Merchant Center.
        setGoogleMerchantCenterId(
          getMerchantCenterLinkId(links[0]),
        );
      } catch (err) {
        if (!cancelled) {
          setGoogleMerchantCenterLinks([]);
          setGoogleMerchantCenterId("");

          setGoogleMerchantCenterLinksError(
            err instanceof Error
              ? err.message
              : "Unable to load linked Merchant Center accounts.",
          );
        }
      } finally {
        if (!cancelled) {
          setGoogleMerchantCenterLinksLoading(false);
        }
      }
    };

    void loadMerchantCenterLinks();

    return () => {
      cancelled = true;
    };
  }, [
    getToken,
    isLoaded,
    isSignedIn,
    connections.googleAds.connected,
    connections.googleAds.selectedAccountId,
  ]);


  useEffect(() => {
    const needsMerchantCenter =
      googleCampaignType === "SHOPPING" ||
      (
        googleCampaignType === "DEMAND_GEN" &&
        googleDemandGenFormat === "PRODUCT_FEED"
      );
    if (
      !isLoaded ||
      !isSignedIn ||
      !connections.googleAds.selectedAccountId ||
      !googleMerchantCenterId ||
      !needsMerchantCenter
    ) {
      setGoogleMerchantCenterDataSources([]);
      setGoogleMerchantCenterFeedLabels([]);
      setGoogleShoppingFeedLabel("");
      setGoogleShoppingContentLanguage("");

      setGoogleMerchantCenterDataSourcesLoading(false);
      setGoogleMerchantCenterFeedLabelsLoading(false);

      return;
    }

    let cancelled = false;

    const loadMerchantCenterResources = async () => {
      setGoogleMerchantCenterDataSourcesLoading(true);
      setGoogleMerchantCenterFeedLabelsLoading(true);

      setGoogleMerchantCenterDataSourcesError("");
      setGoogleMerchantCenterFeedLabelsError("");

      try {
        const token = await getToken();

        if (!token) {
          throw new Error("Unable to retrieve your Clerk authentication token.");
        }

        const [sourcesResult, labelsResult] = await Promise.allSettled([
          fetchGoogleMerchantCenterLookup<{
            count?: number;
            dataSources?: GoogleMerchantCenterDataSource[];
          }>(
            API_BASE_URL,
            token,
            "merchant-center-data-sources",
            { merchantCenterId: googleMerchantCenterId },
          ),

          fetchGoogleMerchantCenterLookup<{
            count?: number;
            feedLabels?: GoogleMerchantCenterFeedLabelOption[];
          }>(
            API_BASE_URL,
            token,
            "merchant-center-feed-labels",
            { merchantCenterId: googleMerchantCenterId },
          ),
        ]);

        if (cancelled) return;

        let sources: GoogleMerchantCenterDataSource[] = [];

        if (sourcesResult.status === "fulfilled") {
          sources = sourcesResult.value.dataSources ?? [];
          setGoogleMerchantCenterDataSources(sources);
        } else {
          setGoogleMerchantCenterDataSources([]);
          setGoogleMerchantCenterDataSourcesError(
            sourcesResult.reason instanceof Error
              ? sourcesResult.reason.message
              : "Unable to load Merchant Center data sources.",
          );
        }

        let reportFeedLabels: GoogleMerchantCenterFeedLabelOption[] = [];

        if (labelsResult.status === "fulfilled") {
          reportFeedLabels = labelsResult.value.feedLabels ?? [];
        } else {
          setGoogleMerchantCenterFeedLabelsError(
            labelsResult.reason instanceof Error
              ? labelsResult.reason.message
              : "Unable to load Merchant Center feed labels.",
          );
        }

        // Use real primary product data sources as a fallback when the
        // Reports API does not return feed labels.
        const sourceFeedLabels = sources
          .filter(
            (source) =>
              source.type === "PRIMARY_PRODUCT" ||
              Boolean(source.primaryProductDataSource),
          )
          .map((source) => ({
            feedLabel: String(
              source.feedLabel ??
              source.primaryProductDataSource?.feedLabel ??
              "",
            ).trim(),
            contentLanguage: String(
              source.contentLanguage ??
              source.primaryProductDataSource?.contentLanguage ??
              "",
            ).trim(),
            countries: source.countries ??
              source.primaryProductDataSource?.countries ??
              [],
          }));

        const uniqueLabels = new Map<
          string,
          GoogleMerchantCenterFeedLabelOption
        >();

        for (const item of [...sourceFeedLabels, ...reportFeedLabels]) {
          const feedLabel = String(item.feedLabel ?? "").trim();
          const contentLanguage = String(item.contentLanguage ?? "").trim();

          if (!feedLabel || !contentLanguage) continue;

          const key = `${feedLabel}|||${contentLanguage}`;

          uniqueLabels.set(key, {
            feedLabel,
            contentLanguage,
            countries: item.countries ?? [],
          });
        }

        const options = [...uniqueLabels.values()];

        setGoogleMerchantCenterFeedLabels(options);

        const current = options.find(
          (item) =>
            item.feedLabel === googleShoppingFeedLabel &&
            item.contentLanguage === googleShoppingContentLanguage,
        );

        const next = current ?? options[0];

        setGoogleShoppingFeedLabel(next?.feedLabel ?? "");
        setGoogleShoppingContentLanguage(next?.contentLanguage ?? "");
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof Error
              ? err.message
              : "Unable to load Merchant Center resources.";

          setGoogleMerchantCenterDataSourcesError(message);
          setGoogleMerchantCenterFeedLabelsError(message);
        }
      } finally {
        if (!cancelled) {
          setGoogleMerchantCenterDataSourcesLoading(false);
          setGoogleMerchantCenterFeedLabelsLoading(false);
        }
      }
    };

    void loadMerchantCenterResources();

    return () => {
      cancelled = true;
    };
  }, [
    getToken,
    isLoaded,
    isSignedIn,
    connections.googleAds.selectedAccountId,
    googleMerchantCenterId,
  ]);


  useEffect(() => {
    const needsMerchantProducts =
      googleCampaignType === "SHOPPING" ||
      (
        googleCampaignType === "DEMAND_GEN" &&
        googleDemandGenFormat === "PRODUCT_FEED"
      );

    if (
      !isLoaded ||
      !isSignedIn ||
      !connections.googleAds.selectedAccountId ||
      !needsMerchantProducts ||
      !googleMerchantCenterId ||
      !googleShoppingFeedLabel ||
      !googleShoppingContentLanguage
    ) {
      setGoogleMerchantCenterProducts([]);
      setGoogleMerchantCenterProductsLoading(false);
      setGoogleMerchantCenterProductsError("");
      return;
    }

    let cancelled = false;

    const loadMerchantProducts = async () => {
      try {
        setGoogleMerchantCenterProductsLoading(true);
        setGoogleMerchantCenterProductsError("");

        const token = await getToken();

        if (!token) {
          throw new Error("Unable to retrieve your Clerk authentication token.");
        }

        const data =
          await fetchGoogleMerchantCenterLookup<{
            count?: number;
            products?: GoogleMerchantCenterProduct[];
            nextPageToken?: string | null;
          }>(
            API_BASE_URL,
            token,
            "merchant-center-products",
            {
              merchantCenterId: googleMerchantCenterId,
              feedLabel: googleShoppingFeedLabel,
              contentLanguage: googleShoppingContentLanguage,
              pageSize: "50",
            },
          );

        if (cancelled) return;

        setGoogleMerchantCenterProducts(data.products ?? []);
      } catch (err) {
        if (!cancelled) {
          setGoogleMerchantCenterProducts([]);

          setGoogleMerchantCenterProductsError(
            err instanceof Error
              ? err.message
              : "Unable to load Merchant Center products.",
          );
        }
      } finally {
        if (!cancelled) {
          setGoogleMerchantCenterProductsLoading(false);
        }
      }
    };

    void loadMerchantProducts();

    return () => {
      cancelled = true;
    };
  }, [
    getToken,
    isLoaded,
    isSignedIn,
    connections.googleAds.selectedAccountId,
    googleCampaignType,
    googleDemandGenFormat,
    googleMerchantCenterId,
    googleShoppingFeedLabel,
    googleShoppingContentLanguage,
  ]);


  // Campaign results are derived from the real POST /api/campaigns response.
  const liveApiResponse =
    campaignApiResponse && typeof campaignApiResponse === "object"
      ? (campaignApiResponse as LiveCampaignApiResponse)
      : null;
  const liveProviderEntries = (() => {
    const providerEntries = Object.entries(liveApiResponse?.providers ?? {});
    if (providerEntries.length > 0) return providerEntries;

    // Some route-level failures return { message, details } instead of a
    // providers map. Infer a provider only when the response identifies one,
    // or when this request selected exactly one provider.
    const responseEnvelope = asObject(campaignApiResponse);
    const responseDetails = asObject(responseEnvelope.details);
    const originalErrorDetails = asObject(responseDetails.originalErrorDetails);
    const graphError = asObject(
      responseDetails.error ??
      originalErrorDetails.error ??
      responseEnvelope.error,
    );
    const failedProviders = Array.isArray(liveApiResponse?.failedProviders)
      ? liveApiResponse.failedProviders
      : [];
    const explicitFailedProvider = String(
      responseEnvelope.failedProvider ?? responseEnvelope.provider ?? "",
    );
    const inferredProvider =
      failedProviders.length === 1
        ? failedProviders[0]
        : explicitFailedProvider === "googleAds" || explicitFailedProvider === "metaAds"
          ? explicitFailedProvider
          : selectedPlatforms.length === 1
            ? selectedPlatforms[0]
            : null;

    if (!inferredProvider || (!Object.keys(graphError).length && !campaignApiError)) {
      return [] as Array<[string, LiveProviderResult]>;
    }

    return [[
      inferredProvider,
      {
        success: false,
        failedStep: String(responseDetails.failedStep ?? responseEnvelope.failedStep ?? "campaign"),
        error: String(
          graphError.error_user_msg ??
          graphError.message ??
          responseEnvelope.message ??
          campaignApiError,
        ),
        providerStatusCode: Number(
          responseEnvelope.statusCode ?? responseDetails.statusCode,
        ) || undefined,
        providerErrorDetails: Object.keys(graphError).length
          ? { error: graphError }
          : undefined,
      },
    ],
    ] as Array<[string, LiveProviderResult]>;
  })();
  const handleGoogleLocationSearch = async () => {
    setGoogleLocationOptionsOpen(true);
    await searchGoogleLocations();
  };
  const updateGoogleLocationSelection = (resourceName: string, checked: boolean) => {
    if (googleLocationTargetMode === "INCLUDE") {
      setGoogleGeoTargetResources((current) =>
        toggleGoogleResourceName(current, resourceName, checked),
      );
      if (checked) {
        setGoogleExcludedGeoTargetResources((current) =>
          toggleGoogleResourceName(current, resourceName, false),
        );
      }
    } else {
      setGoogleExcludedGeoTargetResources((current) =>
        toggleGoogleResourceName(current, resourceName, checked),
      );
      if (checked) {
        setGoogleGeoTargetResources((current) =>
          toggleGoogleResourceName(current, resourceName, false),
        );
      }
    }
    clearPreview();
  };

  const handleAddGoogleProximityTarget = () => {
    const countryCode = googleProximityDraft.countryCode.trim().toUpperCase();
    const streetAddress = googleProximityDraft.streetAddress.trim();
    const cityName = googleProximityDraft.cityName.trim();
    const provinceName = googleProximityDraft.provinceName.trim();
    const postalCode = googleProximityDraft.postalCode.trim();
    const radius = Number(googleProximityDraft.radius);
    const radiusUnits = googleProximityDraft.radiusUnits;

    if (!cityName || !/^[A-Z]{2}$/.test(countryCode) || (!streetAddress && !postalCode)) {
      setGoogleProximityError(
        "Enter a street address or postal code, city, and a valid two-letter country code (for example, IN).",
      );
      return;
    }

    const isBelowMinimumRadius = radiusUnits === "MILES"
      ? radius < 1 / 1.609344
      : radius < 1;
    if (!Number.isFinite(radius) || radius <= 0 || isBelowMinimumRadius) {
      setGoogleProximityError(
        "Google Ads radius targeting requires a radius of at least 1 km (or the equivalent in miles).",
      );
      return;
    }

    const target: GoogleAdsProximityTargetInput = {
      address: {
        ...(streetAddress ? { streetAddress } : {}),
        cityName,
        ...(provinceName ? { provinceName } : {}),
        ...(postalCode ? { postalCode } : {}),
        countryCode,
      },
      radius,
      radiusUnits,
    };

    if (googleLocationTargets.length + googleProximityTargets.length >= 1000) {
      setGoogleProximityError(
        "You can add up to 1000 combined Google Ads location and radius targets.",
      );
      return;
    }

    const identity = getGoogleProximityTargetIdentity(target);
    if (googleProximityTargets.some((existing) => getGoogleProximityTargetIdentity(existing) === identity)) {
      setGoogleProximityError("This radius target has already been added.");
      return;
    }

    setGoogleProximityTargets((current) => [...current, target]);
    setGoogleProximityDraft((current) => ({
      ...current,
      streetAddress: "",
      cityName: "",
      provinceName: "",
      postalCode: "",
      countryCode,
    }));
    setGoogleProximityError("");
    clearPreview();
  };
  const hasLiveCreatedResources = liveProviderEntries.some(
    ([providerKey, providerResult]) => {
      const campaignProvider =
        liveApiResponse?.campaign?.providers?.[providerKey];
      const hasCreatedResources = Object.values(
        providerResult.createdResources ?? {},
      ).some((value) =>
        Array.isArray(value)
          ? value.length > 0
          : typeof value === "string" && value.trim().length > 0,
      );

      return (
        (providerResult.partialResources?.length ?? 0) > 0 ||
        hasCreatedResources ||
        Boolean(campaignProvider?.providerCampaignId)
      );
    },
  );
  const liveOverallStatus =
    liveApiResponse?.success === true
      ? "Success"
      : liveApiResponse?.partialSuccess || hasLiveCreatedResources
        ? "Partially created"
        : "Failed";

  const googleReady = selection.available.includes("googleAds");
  const metaReady = selection.available.includes("metaAds");
  const selectedMetaPage =
    metaPageOptions.find((page) => page.id === metaPageId) ?? null;
  const selectedMetaInstagram =
    selectedMetaPage?.instagram_business_account ?? null;
  const bothReady = googleReady && metaReady;

  const platformMode: PlatformMode | "none" = useMemo(() => {
    if (selectedPlatforms.length === 2) return "both";
    if (selectedPlatforms[0]) return selectedPlatforms[0];
    return "none";
  }, [selectedPlatforms]);

  const googleSupportsCampaignTotalBudget = [
    "SEARCH",
    "PERFORMANCE_MAX",
    "DEMAND_GEN",
    "SHOPPING",
  ].includes(googleCampaignType);
  const effectiveGoogleBudgetMode: GoogleBudgetMode =
    googleSupportsCampaignTotalBudget && googleBudgetMode === "CAMPAIGN_TOTAL"
      ? "CAMPAIGN_TOTAL"
      : "DAILY";
  const googlePortfolioStrategyEligible = ["SEARCH", "SHOPPING"].includes(
    googleCampaignType,
  );
  const effectiveGoogleBiddingScope: GoogleBiddingScope =
    googlePortfolioStrategyEligible && googleBiddingScope === "PORTFOLIO"
      ? "PORTFOLIO"
      : "STANDARD";

  const configuredGooglePerformanceGoals =
    googleCampaignType === "APP"
      ? []
      : googleCampaignType === "PERFORMANCE_MAX"
        ? googlePerformanceGoalsByType.PERFORMANCE_MAX.filter((item) =>
          ["CONVERSIONS", "CONVERSION_VALUE"].includes(item.value),
        )
        : googlePerformanceGoalsByType[googleCampaignType] ||
        googlePerformanceGoalsByType.SEARCH;
  const selectedGoogleCampaignCapability =
    campaignCapabilityRegistry?.providers
      .find((provider) => provider.provider === "googleAds")
      ?.campaignTypes.find(
        (capability) => capability.builderCampaignType === googleCampaignType,
      ) ?? null;
  const availableGooglePerformanceGoals = configuredGooglePerformanceGoals.filter((item) => {
    const registryGoals = selectedGoogleCampaignCapability?.options?.performanceGoals;
    return !registryGoals || registryGoals.some((option) => option.value === item.value);
  });
  const effectiveGooglePerformanceGoal = availableGooglePerformanceGoals.some(
    (item) => item.value === googlePerformanceGoal,
  )
    ? googlePerformanceGoal
    : availableGooglePerformanceGoals[0]?.value || "CONVERSIONS";
  const selectedGooglePerformanceConfig =
    availableGooglePerformanceGoals.find(
      (item) => item.value === effectiveGooglePerformanceGoal,
    ) || null;
  const selectedMetaCampaignCapability =
    campaignCapabilityRegistry?.providers
      .find((provider) => provider.provider === "metaAds")
      ?.campaignTypes.find(
        (capability) => capability.builderCampaignType === "CAMPAIGN",
      ) ?? null;
  const selectedMetaProviderObjective = objective
    ? metaObjectiveMap[objective]
    : "";
  const configuredMetaOptimizationOptions = objective
    ? metaOptimizationOptions[objective].filter((item) => {
      const registryGoals = selectedMetaCampaignCapability?.options
        ?.optimizationGoalsByObjective?.[selectedMetaProviderObjective];
      return !registryGoals || registryGoals.some((option) => option.value === item.value);
    })
    : [];
  // Catalog Sales is a destination-specific Sales workflow using Meta's
  // documented OUTCOME_SALES + WEBSITE + LINK_CLICKS mapping.
  const availableMetaOptimizationOptions = metaCatalogCreativeEnabled && objective === "SALES"
    ? [
      ...configuredMetaOptimizationOptions,
      ...(!configuredMetaOptimizationOptions.some((item) => item.value === "LINK_CLICKS")
        ? [{ value: "LINK_CLICKS", label: "Link Clicks (Catalog Dynamic Ads)" }]
        : []),
    ]
    : configuredMetaOptimizationOptions;
  const availableMetaBuyingTypes = metaBuyingTypes.filter((item) => {
    const registryOptions = selectedMetaCampaignCapability?.options?.buyingTypes;
    return !registryOptions || registryOptions.some((option) =>
      option.value === item.value &&
      (!option.implementationStatus || option.implementationStatus === "IMPLEMENTED_IN_SOURCE"),
    );
  });
  const effectiveMetaBuyingType = availableMetaBuyingTypes.some(
    (item) => item.value === metaBuyingType,
  )
    ? metaBuyingType
    : (availableMetaBuyingTypes[0]?.value as MetaBuyingType | undefined) ?? "AUCTION";
  const availableMetaBidStrategies = metaBidStrategies.filter((item) => {
    const registryOptions = selectedMetaCampaignCapability?.options?.biddingStrategies;
    return !registryOptions || registryOptions.some((option) =>
      option.value === item.value &&
      (!option.implementationStatus || option.implementationStatus === "IMPLEMENTED_IN_SOURCE"),
    );
  });
  const isMetaCatalogLiveTest =
    metaCatalogCreativeEnabled &&
    selectedPlatforms.length === 1 &&
    selectedPlatforms[0] === "metaAds";
  const metaCatalogLiveUiEnabled =
    process.env.NEXT_PUBLIC_META_CATALOG_LIVE_CREATION_ENABLED === "true";

  const availableGoogleBiddingModes: GoogleBiddingMode[] =
    googleCampaignType === "SEARCH"
      ? ["AUTOMATED", "MANUAL_CPC"]
      : googleCampaignType === "DISPLAY"
        ? ["AUTOMATED", "MANUAL_CPC", "MANUAL_CPM"]
        : ["AUTOMATED"];
  const effectiveGoogleBiddingMode = availableGoogleBiddingModes.includes(
    googleBiddingMode,
  )
    ? googleBiddingMode
    : "AUTOMATED";
  const effectiveGoogleBiddingStrategy =
    effectiveGoogleBiddingMode === "MANUAL_CPC"
      ? "MANUAL_CPC"
      : effectiveGoogleBiddingMode === "MANUAL_CPM"
        ? "MANUAL_CPM"
        : selectedGooglePerformanceConfig?.biddingStrategy ||
        "MAXIMIZE_CONVERSIONS";
  const availableGoogleAppGoals =
    googleAppGoalOptionsBySubtype[googleAppSubtype];
  const effectiveGoogleAppGoal = availableGoogleAppGoals.some(
    (item) => item.value === googleAppGoalType,
  )
    ? googleAppGoalType
    : availableGoogleAppGoals[0].value;
  const selectedGoogleAppGoal = availableGoogleAppGoals.find(
    (item) => item.value === effectiveGoogleAppGoal,
  )!;

  const effectiveMetaOptimizationGoal = metaCatalogCreativeEnabled
    ? "LINK_CLICKS"
    : availableMetaOptimizationOptions.some(
      (item) => item.value === metaOptimizationGoal,
    )
      ? metaOptimizationGoal
      : availableMetaOptimizationOptions[0]?.value || "";
  const metaCampaignObjective = metaObjectiveMap[objective] || "";
  const guardedMetaLiveCombination =
    !metaCatalogCreativeEnabled &&
    effectiveMetaBuyingType === "AUCTION" &&
    metaCreativeFormat === "SINGLE_IMAGE" &&
    (
      (
        metaDestinationType === "WEBSITE" &&
        (
          (metaCampaignObjective === "OUTCOME_SALES" && effectiveMetaOptimizationGoal === "OFFSITE_CONVERSIONS") ||
          (metaCampaignObjective === "OUTCOME_TRAFFIC" && ["LINK_CLICKS", "LANDING_PAGE_VIEWS"].includes(effectiveMetaOptimizationGoal)) ||
          (metaCampaignObjective === "OUTCOME_LEADS" && effectiveMetaOptimizationGoal === "OFFSITE_CONVERSIONS")
        )
      ) ||
      (
        metaDestinationType === "INSTANT_FORM" &&
        metaCampaignObjective === "OUTCOME_LEADS" &&
        effectiveMetaOptimizationGoal === "LEAD_GENERATION"
      )
    );
  const selectedLiveProviderStates = [
    ...(selectedPlatforms.includes("googleAds")
      ? [{ provider: "Google Ads", capability: selectedGoogleCampaignCapability }]
      : []),
    ...(selectedPlatforms.includes("metaAds")
      ? [{ provider: "Meta Ads", capability: selectedMetaCampaignCapability }]
      : []),
  ];
  const liveExecutionReadyProviders = selectedLiveProviderStates
    .filter(({ provider, capability }) =>
      (provider === "Meta Ads" && templateMetaLaunchEnabled) ||
      (provider === "Meta Ads" && isMetaCatalogLiveTest && metaCatalogLiveUiEnabled) ||
      (provider === "Meta Ads" && guardedMetaLiveCombination && capability?.operations.create?.status === "PARTIAL") ||
      capability?.operations.create?.status === "IMPLEMENTED_IN_SOURCE",
    )
    .map(({ provider }) => provider);
  const liveExecutionBlockedProviderReasons = selectedLiveProviderStates
    .filter(({ provider, capability }) =>
      !(provider === "Meta Ads" && templateMetaLaunchEnabled) &&
      !(provider === "Meta Ads" && isMetaCatalogLiveTest && metaCatalogLiveUiEnabled) &&
      !(provider === "Meta Ads" && guardedMetaLiveCombination && capability?.operations.create?.status === "PARTIAL") &&
      capability?.operations.create?.status !== "IMPLEMENTED_IN_SOURCE",
    )
    .map(({ provider, capability }) => {
      if (provider === "Meta Ads" && isMetaCatalogLiveTest && !metaCatalogLiveUiEnabled) {
        return "Meta Catalog live testing is disabled in the frontend. Set NEXT_PUBLIC_META_CATALOG_LIVE_CREATION_ENABLED=true and restart the frontend.";
      }
      if (!capability) return `${provider} campaign type is not registered for creation.`;
      const detail = capability.operations.create;
      return `${provider} ${capability.label}: ${detail?.summary ?? "Creation is not enabled."}`;
    });
  const liveExecutionBlockReason = !campaignCapabilityRegistry && selectedPlatforms.length
    ? "The Campaign Capability Registry is loading or unavailable. Live execution stays disabled until capability status is available."
    : liveExecutionReadyProviders.length === 0
      ? liveExecutionBlockedProviderReasons.join(" ")
      : "";
  const liveExecutionWarning = liveExecutionReadyProviders.length > 0 &&
    liveExecutionBlockedProviderReasons.length > 0
    ? `Live execution will proceed only for ${liveExecutionReadyProviders.join(" and ")}. The following provider branch(es) will be rejected independently: ${liveExecutionBlockedProviderReasons.join(" ")}`
    : "";

  useEffect(() => {
    if (executionMode === "LIVE" && liveExecutionBlockReason) {
      setExecutionMode("VALIDATE_ONLY");
      setApiPayloadPreview("");
    }
  }, [executionMode, liveExecutionBlockReason]);

  const metaBillingLookupKey = JSON.stringify([
    connections.metaAds.selectedAccountId || "",
    metaCampaignObjective,
    effectiveMetaOptimizationGoal,
  ]);
  const currentMetaBillingLookup =
    metaBillingLookupState?.lookupKey === metaBillingLookupKey
      ? metaBillingLookupState
      : null;
  const metaBillingLookupContextAvailable = Boolean(
    isLoaded &&
    isSignedIn &&
    connections.metaAds.selectedAccountId &&
    metaCampaignObjective &&
    effectiveMetaOptimizationGoal,
  );
  const metaBillingLookupLoading = Boolean(
    metaBillingLookupContextAvailable &&
    (!currentMetaBillingLookup || currentMetaBillingLookup.status === "loading"),
  );
  const metaBillingLookupError =
    currentMetaBillingLookup?.status === "error"
      ? currentMetaBillingLookup.message || "Unable to load Meta billing events."
      : "";
  const availableMetaBillingOptions =
    currentMetaBillingLookup?.status === "success"
      ? (currentMetaBillingLookup.supportedBillingEvents ?? []).map((value) => ({
        value,
        label: formatMetaBillingEventLabel(value),
      }))
      : [];
  const intendedMetaBillingEvent = metaCatalogCreativeEnabled
    ? "LINK_CLICKS"
    : metaBillingEvent.trim().toUpperCase();
  // Preserve the user's current choice. When the objective/account changes and
  // that choice is no longer supported, require an explicit new selection.
  const effectiveMetaBillingEvent = availableMetaBillingOptions.some(
    (item) => item.value === intendedMetaBillingEvent,
  )
    ? intendedMetaBillingEvent
    : "";

  useEffect(() => {
    const selectedAccountId = String(
      connections.metaAds.selectedAccountId ?? "",
    ).trim();

    if (
      !isLoaded ||
      !isSignedIn ||
      !selectedAccountId ||
      !metaCampaignObjective ||
      !effectiveMetaOptimizationGoal
    ) {
      setMetaBillingLookupState(null);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const lookupKey = metaBillingLookupKey;

    setMetaBillingLookupState({ lookupKey, status: "loading" });

    const loadMetaBillingCapabilities = async () => {
      try {
        const token = await getToken();
        if (!token) {
          throw new Error("Unable to retrieve your Clerk authentication token.");
        }

        const result = await fetchMetaAdsBillingCapabilities(
          API_BASE_URL,
          token,
          {
            accountId: selectedAccountId,
            objective: metaCampaignObjective,
            optimizationGoal: effectiveMetaOptimizationGoal,
          },
          controller.signal,
        );

        if (cancelled) return;
        setMetaBillingLookupState({
          lookupKey,
          status: "success",
          apiVersion: result.apiVersion,
          supportedBillingEvents: result.supportedBillingEvents,
          note: result.note,
        });
      } catch (lookupError) {
        if (cancelled || controller.signal.aborted) return;
        setMetaBillingLookupState({
          lookupKey,
          status: "error",
          message:
            lookupError instanceof Error
              ? lookupError.message
              : "Unable to load Meta billing events for the selected setup.",
        });
      }
    };

    void loadMetaBillingCapabilities();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    getToken,
    isLoaded,
    isSignedIn,
    connections.metaAds.selectedAccountId,
    metaCampaignObjective,
    effectiveMetaOptimizationGoal,
    metaBillingLookupKey,
    metaBillingLookupRetry,
  ]);

  useEffect(() => {
    if (!metaCatalogCreativeEnabled) return;
    if (objective !== "SALES") setObjective("SALES");
    if (metaDestinationType !== "WEBSITE") setMetaDestinationType("WEBSITE");
    if (metaOptimizationGoal !== "LINK_CLICKS") setMetaOptimizationGoal("LINK_CLICKS");
    if (metaBillingEvent !== "LINK_CLICKS") setMetaBillingEvent("LINK_CLICKS");
    if (metaPlacementMode !== "AUTOMATIC") setMetaPlacementMode("AUTOMATIC");
    if (metaCallToAction !== "SHOP_NOW") setMetaCallToAction("SHOP_NOW");
  }, [
    metaCatalogCreativeEnabled,
    objective,
    metaDestinationType,
    metaOptimizationGoal,
    metaBillingEvent,
    metaPlacementMode,
    metaCallToAction,
  ]);

  useEffect(() => {
    if (metaDestinationType !== "INSTANT_FORM") return;

    // Instant Forms are on-Meta lead destinations: use the Leads objective's
    // native optimization goal and impression billing, not website conversions.
    if (objective === "LEADS" && metaOptimizationGoal !== "LEAD_GENERATION") {
      setMetaOptimizationGoal("LEAD_GENERATION");
    }
    if (metaBillingEvent !== "IMPRESSIONS") {
      setMetaBillingEvent("IMPRESSIONS");
    }

    const instantFormCtas = [
      "APPLY_NOW",
      "DOWNLOAD",
      "GET_QUOTE",
      "LEARN_MORE",
      "SIGN_UP",
      "SUBSCRIBE",
    ];
    if (!instantFormCtas.includes(metaCallToAction)) {
      setMetaCallToAction("LEARN_MORE");
    }
  }, [
    metaDestinationType,
    objective,
    metaOptimizationGoal,
    metaBillingEvent,
    metaCallToAction,
  ]);

  useEffect(() => {
    if (metaDestinationType !== "APP") return;
    if (objective !== "APP_PROMOTION") {
      setObjective("APP_PROMOTION");
      setGoogleMarketingObjective(googleObjectiveFromShared["APP_PROMOTION"]);
    }
    if (metaOptimizationGoal !== "APP_INSTALLS") setMetaOptimizationGoal("APP_INSTALLS");
    if (metaBillingEvent !== "IMPRESSIONS") setMetaBillingEvent("IMPRESSIONS");
    if (metaPlacementMode !== "AUTOMATIC") setMetaPlacementMode("AUTOMATIC");
    if (metaCallToAction !== "INSTALL_MOBILE_APP") setMetaCallToAction("INSTALL_MOBILE_APP");
  }, [
    metaDestinationType,
    objective,
    metaOptimizationGoal,
    metaBillingEvent,
    metaPlacementMode,
    metaCallToAction,
  ]);
  const metaManualPlacementPolicy = getMetaManualPlacementPolicy(
    metaObjectiveMap[objective],
    effectiveMetaOptimizationGoal,
    metaDestinationType,
    metaMessagingType,
  );
  const metaPlacementPlatformOptions = [
    ["facebook", "Facebook"],
    ["instagram", "Instagram"],
    ["messenger", "Messenger"],
    ["audience_network", "Audience Network"],
  ].filter(([value]) =>
    !metaManualPlacementPolicy.allowedPlatforms ||
    metaManualPlacementPolicy.allowedPlatforms.includes(value),
  );
  const getAllowedMetaPlacementOptions = (platform: string) => {
    const allowed = metaManualPlacementPolicy.allowedPositionsByPlatform?.[platform];
    const options = META_MANUAL_PLACEMENT_OPTIONS[platform] || [];
    return allowed
      ? options.filter((option) => allowed.includes(option.value))
      : options;
  };

  useEffect(() => {
    const allowedPlatforms = metaManualPlacementPolicy.allowedPlatforms;
    if (allowedPlatforms) {
      setMetaPublisherPlatforms((current) =>
        current.filter((platform) => allowedPlatforms.includes(platform)),
      );
    }

    const constrainPositions = (current: string[], platform: string) => {
      const allowed = metaManualPlacementPolicy.allowedPositionsByPlatform?.[platform];
      if (!allowed) return current;
      const retained = current.filter((position) => allowed.includes(position));
      return retained.length > 0 ? retained : allowed.slice(0, 1);
    };
    setMetaFacebookPositions((current) => constrainPositions(current, "facebook"));
    setMetaInstagramPositions((current) => constrainPositions(current, "instagram"));
    setMetaMessengerPositions((current) => constrainPositions(current, "messenger"));
    setMetaAudienceNetworkPositions((current) => constrainPositions(current, "audience_network"));
  }, [
    metaObjectiveMap[objective],
    effectiveMetaOptimizationGoal,
    metaDestinationType,
    metaMessagingType,
  ]);

  const geoResources = [...new Set(googleGeoTargetResources
    .split(/[\n,]+/)
    .map((v) => v.trim())
    .filter(Boolean))];
  const excludedGeoResources = [...new Set(googleExcludedGeoTargetResources
    .split(/[\n,]+/)
    .map((v) => v.trim())
    .filter(Boolean))];
  const activeGoogleGeoResources =
    googleLocationTargetMode === "INCLUDE" ? geoResources : excludedGeoResources;
  const googleLocationTargets = [
    ...geoResources.map((geoTargetConstantResourceName) => ({
      geoTargetConstantResourceName,
      negative: false,
    })),
    ...excludedGeoResources.map((geoTargetConstantResourceName) => ({
      geoTargetConstantResourceName,
      negative: true,
    })),
  ];
  const supportsGoogleProximityTargeting = [
    "SEARCH",
    "DISPLAY",
    "PERFORMANCE_MAX",
  ].includes(googleCampaignType);

  const languageResources = googleLanguageResources
    .map((option) => getGoogleLookupResourceName(option, "languageConstants"))
    .filter((resourceName): resourceName is string => Boolean(resourceName));
  const supportsGoogleLanguageTargeting = ["DISPLAY", "PERFORMANCE_MAX"].includes(
    googleCampaignType,
  );

  useEffect(() => {
    if (!isLoaded) return;

    let cancelled = false;

    const loadMetaPages = async () => {
      setMetaPageOptions([]);
      setMetaPagesNextCursor(null);
      setMetaPagesError("");

      if (
        !isSignedIn ||
        !connections.metaAds.connected ||
        !connections.metaAds.selectedAccountId
      ) {
        setMetaPagesLoading(false);
        return;
      }

      try {
        setMetaPagesLoading(true);
        const payload = await requestMetaPageLookup(getToken);
        if (cancelled) return;

        const pages = Array.isArray(payload.pages) ? payload.pages : [];
        setMetaPageOptions(pages);
        setMetaPagesNextCursor(payload.pagination?.nextCursor ?? null);
        setMetaPageId((current) => pages.some((page) => page.id === current) ? current : "");
        setMetaInstagramActorId((current) => {
          const selectedPage = pages.find((page) => page.id === metaPageId);
          const linkedInstagramId = selectedPage?.instagram_business_account?.id ?? "";
          return current && current === linkedInstagramId ? current : linkedInstagramId;
        });
      } catch (err) {
        if (!cancelled) {
          setMetaPagesError(
            err instanceof Error
              ? err.message
              : "Unable to load Facebook Pages.",
          );
        }
      } finally {
        if (!cancelled) setMetaPagesLoading(false);
      }
    };

    void loadMetaPages();
    return () => {
      cancelled = true;
    };
  }, [
    getToken,
    isLoaded,
    isSignedIn,
    connections.metaAds.connected,
    connections.metaAds.selectedAccountId,
  ]);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      setAssetLibrary([]);
      setAssetLibraryLoadComplete(true);
      return;
    }

    let cancelled = false;
    const loadAssets = async () => {
      try {
        setAssetLibraryLoading(true);
        setAssetLibraryLoadComplete(false);
        setAssetLibraryError("");
        const token = await getToken();
        if (!token)
          throw new Error("Unable to retrieve your authentication token.");

        const response = await fetch(
          `${API_BASE_URL}/api/assets?page=1&pageSize=100`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: "application/json",
            },
            cache: "no-store",
          },
        );
        const payload = await response.json().catch(() => null);
        if (!response.ok || payload?.success === false) {
          throw new Error(
            payload?.message ||
            `Asset Library request failed (${response.status}).`,
          );
        }
        let rows = Array.isArray(payload?.assets)
          ? payload.assets
          : Array.isArray(payload?.data?.assets)
            ? payload.data.assets
            : [];
        const onboardingAssetIds = new Set(
          start.kind === "legacy"
            ? (start.onboardingAssets ?? []).map((reference) => reference.assetId)
            : [],
        );
        let totalPages = Number(
          payload?.pagination?.totalPages ?? payload?.data?.pagination?.totalPages ?? 1,
        );
        for (
          let page = 2;
          !cancelled &&
          page <= totalPages &&
          [...onboardingAssetIds].some(
            (assetId) => !rows.some((row: any) => row?.id === assetId),
          );
          page += 1
        ) {
          const pageResponse = await fetch(
            `${API_BASE_URL}/api/assets?page=${page}&pageSize=100`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
                Accept: "application/json",
              },
              cache: "no-store",
            },
          );
          const pagePayload = await pageResponse.json().catch(() => null);
          if (!pageResponse.ok || pagePayload?.success === false) {
            throw new Error(
              pagePayload?.message ||
              `Asset Library request failed (${pageResponse.status}).`,
            );
          }
          const pageRows = Array.isArray(pagePayload?.assets)
            ? pagePayload.assets
            : Array.isArray(pagePayload?.data?.assets)
              ? pagePayload.data.assets
              : [];
          rows = [
            ...rows,
            ...pageRows.filter(
              (row: any) =>
                onboardingAssetIds.has(row?.id) &&
                !rows.some((existing: any) => existing?.id === row?.id),
            ),
          ];
          totalPages = Number(
            pagePayload?.pagination?.totalPages ??
              pagePayload?.data?.pagination?.totalPages ??
              totalPages,
          );
        }
        if (cancelled) return;
        const mapped: CampaignLibraryAsset[] = rows
          .filter((row: any) => row && typeof row.id === "string")
          .map((row: any) => ({
            id: row.id,
            name: String(row.name || "Untitled asset"),
            kind: row.kind as AssetKind,
            // Private AdSyntra storage is deliberately not exposed as a provider URL.
            url:
              typeof row.mediaUrl === "string"
                ? row.mediaUrl
                : typeof row.url === "string"
                  ? row.url
                  : "",
            addedAt: row.createdAt
              ? new Date(row.createdAt).toLocaleString()
              : "Saved asset",
            origin: row.origin,
            reviewStatus:
              row.reviewStatus === "APPROVED" ||
                row.reviewStatus === "REJECTED" ||
                row.reviewStatus === "DRAFT"
                ? row.reviewStatus
                : row.kind === "LOGO" && row.origin === "AI_STUDIO"
                  ? "DRAFT"
                  : "APPROVED",
            reviewedAt: row.reviewedAt ?? null,
            reviewedByUserId: row.reviewedByUserId ?? null,
            prompt: row.prompt ?? undefined,
            aspectRatio: row.aspectRatio ?? undefined,
            platformTargets: Array.isArray(row.platformTargets)
              ? row.platformTargets
              : [],
            googlePack: row.googlePack ?? undefined,
            textContent: row.textContent ?? null,
            contentUrl: row.contentUrl ?? null,
            originalFileName: row.originalFileName ?? null,
            mimeType: row.mimeType ?? null,
            sizeBytes: row.sizeBytes ?? null,
            width: row.width ?? null,
            height: row.height ?? null,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            provider: row.provider ?? row.providerAsset?.provider ?? null,
            providerAccountId:
              row.providerAccountId ?? row.providerAsset?.accountId ?? null,
            providerAssetId:
              row.providerAssetId ?? row.providerAsset?.assetId ?? null,
          }));
        if (!cancelled) setAssetLibrary(mapped);
      } catch (loadError) {
        if (!cancelled)
          setAssetLibraryError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load the Asset Library.",
          );
      } finally {
        if (!cancelled) {
          setAssetLibraryLoading(false);
          setAssetLibraryLoadComplete(true);
        }
      }
    };
    void loadAssets();
    return () => {
      cancelled = true;
    };
  }, [getToken, isLoaded, isSignedIn, start]);

  useEffect(() => {
    if (
      !isOnboardingAiDraftStart(start) ||
      onboardingAssetAttachmentDone ||
      !assetLibraryLoadComplete
    ) {
      return;
    }

    const references = start.kind === "legacy" ? start.onboardingAssets ?? [] : [];
    if (references.length === 0) {
      setOnboardingAssetAttachmentDone(true);
      return;
    }
    if (assetLibraryError) {
      setCampaignAssetSelectionWarning(true);
      setCampaignAssetSelectionNotice(
        `The onboarding draft's generated images could not be attached because the Asset Library failed to load: ${assetLibraryError} Reload Campaign Builder to retry.`,
      );
      setOnboardingAssetAttachmentDone(true);
      return;
    }

    const resolved = resolveOnboardingCampaignAssets(
      references,
      assetLibrary,
      metaCreativeFormat,
    );
    const assignmentUpdates: Record<string, CampaignCreativeTargetReference> = {};
    for (const { reference, asset } of resolved.accepted) {
      assignmentUpdates[asset.id] = {
        generationId: `asset-library-${asset.id}`,
        capabilityId: reference.capabilityId,
        ...(reference.targetId ? { targetId: reference.targetId } : {}),
        requirementId: reference.requirementId,
        role: reference.role,
        assetIndex: reference.assetIndex,
        platform: reference.platform,
      };
    }
    const attachedAssetIds = resolved.accepted.map(({ asset }) => asset.id);
    setCampaignAssetAssignments((current) => ({
      ...current,
      ...assignmentUpdates,
    }));
    setAttachedCreativeAssetIds((current) => [
      ...new Set([...current, ...attachedAssetIds]),
    ]);
    if (resolved.metaSingleImage) {
      setMetaCreativeImageAssetId(resolved.metaSingleImage);
      setMetaCreativeImageUrl("");
    }
    if (resolved.metaCarouselCards.length > 0) {
      setMetaCarouselCardAssets(
        resolved.metaCarouselCards.map(({ assetId, headline }) => ({
          assetId,
          headline,
        })),
      );
    }

    const attachedCount = new Set(attachedAssetIds).size;
    const rejectedCount = resolved.rejected.length;
    setCampaignAssetSelectionWarning(rejectedCount > 0);
    setCampaignAssetSelectionNotice(
      rejectedCount
        ? `${attachedCount} onboarding-generated image(s) were attached. ${rejectedCount} saved image reference(s) could not be matched to a valid, compatible Asset Library item; open the Asset Library to review or replace them.`
        : `${attachedCount} onboarding-generated image(s) were attached from your Asset Library. They remain private AdSyntra assets and will be uploaded to the selected provider account during campaign execution.`,
    );
    if (rejectedCount) {
      setAssetLibraryOpen(true);
      setAssetNotice(
        `${rejectedCount} onboarding-generated image(s) could not be attached because they are missing, incompatible, or no longer enabled for the campaign platform.`,
      );
    }
    setOnboardingAssetAttachmentDone(true);
  }, [
    assetLibrary,
    assetLibraryError,
    assetLibraryLoadComplete,
    metaCreativeFormat,
    onboardingAssetAttachmentDone,
    start,
  ]);

  useEffect(() => {
    if (
      !shouldRunDefaultCampaignAssetSelection(
        isOnboardingAiDraft,
        onboardingAssetAttachmentDone,
      ) ||
      !assetLibraryLoadComplete ||
      step !== 4 ||
      defaultAssetSelectionDone
    ) {
      return;
    }

    setDefaultAssetSelectionDone(true);
    if (assetLibraryError) {
      setCampaignAssetSelectionWarning(true);
      setCampaignAssetSelectionNotice(
        `Default asset selection could not run because the Asset Library failed to load: ${assetLibraryError} Reload Campaign Builder to retry.`,
      );
      return;
    }

    const proposedReferences = resolveDefaultCampaignAssetReferences(
      assetLibrary,
      {
        platforms: selectedPlatforms.filter(
          (platform): platform is "googleAds" | "metaAds" =>
            platform === "googleAds" || platform === "metaAds",
        ),
        googleCampaignType,
        googleDemandGenFormat,
        metaCreativeFormat,
        metaDestinationType,
      },
    );
    const references = proposedReferences.filter((reference) => {
      const hasAttachedRequirement = Object.entries(campaignAssetAssignments).some(
        ([assetId, assignment]) =>
          attachedCreativeAssetIds.includes(assetId) &&
          assignment.platform === reference.platform &&
          assignment.capabilityId === reference.capabilityId &&
          assignment.requirementId === reference.requirementId,
      );
      if (hasAttachedRequirement) return false;
      if (
        reference.capabilityId === "meta-single-image" &&
        (metaCreativeImageAssetId || metaCreativeImageUrl.trim())
      ) {
        return false;
      }
      if (
        reference.capabilityId === "meta-carousel" &&
        metaCarouselCardAssets.length > 0
      ) {
        return false;
      }
      if (
        reference.capabilityId === "google-display-responsive-display" &&
        ((reference.requirementId === "google-display-landscape-images" &&
          googleDisplayImageUrl.trim()) ||
          (reference.requirementId === "google-display-square-images" &&
            googleDisplaySquareImageUrl.trim()))
      ) {
        return false;
      }
      if (
        reference.capabilityId === "google-demand-gen-carousel" &&
        googleDemandGenCarouselCards.trim()
      ) {
        return false;
      }
      return true;
    });
    const resolved = resolveOnboardingCampaignAssets(
      references,
      assetLibrary,
      metaCreativeFormat,
    );
    const assignmentUpdates: Record<string, CampaignCreativeTargetReference> = {};
    for (const { reference, asset } of resolved.accepted) {
      assignmentUpdates[asset.id] = {
        generationId: `asset-library-${asset.id}`,
        capabilityId: reference.capabilityId,
        requirementId: reference.requirementId,
        role: reference.role,
        assetIndex: reference.assetIndex,
        platform: reference.platform,
      };
    }
    const attachedAssetIds = resolved.accepted.map(({ asset }) => asset.id);
    setCampaignAssetAssignments((current) => ({
      ...current,
      ...assignmentUpdates,
    }));
    setAttachedCreativeAssetIds((current) => [
      ...new Set([...current, ...attachedAssetIds]),
    ]);
    if (!metaCreativeImageAssetId && resolved.metaSingleImage) {
      setMetaCreativeImageAssetId(resolved.metaSingleImage);
      setMetaCreativeImageUrl("");
    }
    if (
      metaCarouselCardAssets.length === 0 &&
      resolved.metaCarouselCards.length > 0
    ) {
      setMetaCarouselCardAssets(
        resolved.metaCarouselCards.map(({ assetId, headline }) => ({
          assetId,
          headline,
        })),
      );
    }
    if (attachedAssetIds.length > 0) {
      setCampaignAssetSelectionWarning((current) =>
        isOnboardingAiDraft ? current : false,
      );
      setCampaignAssetSelectionNotice((current) =>
        isOnboardingAiDraft && current
          ? current
          : `${new Set(attachedAssetIds).size} compatible image asset(s) were selected by default from your Asset Library. Review the selections or remove any with the × control.`,
      );
    } else if (!(isOnboardingAiDraft && attachedCreativeAssetIds.length > 0)) {
      setCampaignAssetSelectionWarning(true);
      setCampaignAssetSelectionNotice(
        "No compatible saved assets were found for this campaign draft. Add private images to the Asset Library with the required aspect ratios and enable them for the selected platform.",
      );
    }
  }, [
    assetLibrary,
    assetLibraryError,
    assetLibraryLoadComplete,
    attachedCreativeAssetIds,
    campaignAssetAssignments,
    defaultAssetSelectionDone,
    googleCampaignType,
    googleDemandGenCarouselCards,
    googleDemandGenFormat,
    googleDisplayImageUrl,
    googleDisplaySquareImageUrl,
    isOnboardingAiDraft,
    metaCarouselCardAssets.length,
    metaCreativeFormat,
    metaCreativeImageAssetId,
    metaCreativeImageUrl,
    metaDestinationType,
    onboardingAssetAttachmentDone,
    selectedPlatforms,
    step,
  ]);

  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];

    const loadPrivatePreviews = async () => {
      setAssetLibraryPreviewUrls({});
      setAssetLibraryPreviewFailures({});
      const previewAssets = assetLibrary.filter(
        (asset) => asset.kind === "IMAGE" || asset.kind === "LOGO",
      );
      if (!previewAssets.length || !isLoaded || !isSignedIn) return;

      try {
        const token = await getToken();
        if (!token) return;

        const entries = await Promise.all(
          previewAssets.map(async (asset): Promise<[string, string] | null> => {
            const privatePath = asset.contentUrl?.trim() ||
              (asset.url && !/^https?:\/\//i.test(asset.url) ? asset.url : "");

            if (!privatePath) {
              const directUrl = asset.url?.trim();
              return directUrl ? [asset.id, directUrl] : null;
            }

            const previewRequestUrl = /^https?:\/\//i.test(privatePath)
              ? privatePath
              : `${API_BASE_URL.replace(/\/$/, "")}${privatePath.startsWith("/") ? "" : "/"}${privatePath}`;

            try {
              const response = await fetch(previewRequestUrl, {
                headers: { Authorization: `Bearer ${token}` },
                cache: "no-store",
              });
              if (!response.ok) {
                const fallbackUrl = asset.url?.trim();
                return fallbackUrl && /^https?:\/\//i.test(fallbackUrl)
                  ? [asset.id, fallbackUrl]
                  : null;
              }

              const blob = await response.blob();
              if (!blob.size) return null;
              const objectUrl = URL.createObjectURL(blob);
              objectUrls.push(objectUrl);
              return [asset.id, objectUrl];
            } catch {
              const fallbackUrl = asset.url?.trim();
              return fallbackUrl && /^https?:\/\//i.test(fallbackUrl)
                ? [asset.id, fallbackUrl]
                : null;
            }
          }),
        );

        if (!cancelled) {
          const resolvedEntries = entries.filter(
            (entry): entry is [string, string] => Boolean(entry),
          );
          const resolvedIds = new Set(resolvedEntries.map(([assetId]) => assetId));
          setAssetLibraryPreviewUrls(Object.fromEntries(resolvedEntries));
          setAssetLibraryPreviewFailures(
            Object.fromEntries(
              previewAssets
                .filter((asset) => !resolvedIds.has(asset.id))
                .map((asset) => [asset.id, true]),
            ),
          );
        } else {
          objectUrls.forEach((url) => URL.revokeObjectURL(url));
        }
      } catch {
        // Preview failures are non-blocking; the asset remains selectable by ID.
      }
    };

    void loadPrivatePreviews();
    return () => {
      cancelled = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [assetLibrary, getToken, isLoaded, isSignedIn]);

  useEffect(() => {
    const selectedAccountId = connections.googleAds.selectedAccountId;

    if (!isLoaded || !isSignedIn || !selectedAccountId) {
      setGoogleLanguageResources([]);
      setGoogleLanguageOptions([]);
      setGoogleUserListOptions([]);
      setGoogleConversionGoalOptions([]);
      setGoogleAudienceOptions([]);
      setGoogleConversionActionOptions([]);
      setGooglePortfolioStrategyOptions([]);
      setGoogleMerchantCenterOptions([]);
      setGoogleMerchantCenterId("");
      setGoogleAdGroupUserLists("");
      setGoogleCustomConversionGoalResourceName("");
      setGooglePortfolioStrategyResourceName("");
      setGoogleAppEngagementAudienceResource("");
      setGoogleAppSelectiveConversionActions("");
      setGoogleDemandGenAudienceResources("");
      setPmaxAudienceResourceNames("");
      setGoogleLanguageLoading(false);
      setGoogleUserListLoading(false);
      setGoogleConversionGoalLoading(false);
      setGoogleAudienceLoading(false);
      setGoogleConversionActionLoading(false);
      setGooglePortfolioStrategyLoading(false);
      setGoogleMerchantCenterLoading(false);
      setGoogleLanguageError("");
      setGoogleUserListError("");
      setGoogleConversionGoalError("");
      setGoogleAudienceError("");
      setGoogleConversionActionError("");
      setGooglePortfolioStrategyError("");
      setGoogleMerchantCenterError("");
      return;
    }

    const customerId = normalizeGoogleCustomerId(selectedAccountId);

    if (!/^\d+$/.test(customerId)) {
      const message = "Invalid selected Google Ads customer ID.";

      setGoogleLanguageResources([]);
      setGoogleLanguageOptions([]);
      setGoogleUserListOptions([]);
      setGoogleConversionGoalOptions([]);
      setGoogleAudienceOptions([]);
      setGoogleConversionActionOptions([]);
      setGooglePortfolioStrategyOptions([]);
      setGoogleMerchantCenterOptions([]);
      setGoogleMerchantCenterId("");
      setGoogleAdGroupUserLists("");
      setGoogleCustomConversionGoalResourceName("");
      setGooglePortfolioStrategyResourceName("");
      setGoogleAppEngagementAudienceResource("");
      setGoogleAppSelectiveConversionActions("");
      setGoogleDemandGenAudienceResources("");
      setPmaxAudienceResourceNames("");
      setGoogleLanguageLoading(false);
      setGoogleUserListLoading(false);
      setGoogleConversionGoalLoading(false);
      setGoogleAudienceLoading(false);
      setGoogleConversionActionLoading(false);
      setGooglePortfolioStrategyLoading(false);
      setGoogleMerchantCenterLoading(false);
      setGoogleLanguageError(message);
      setGoogleUserListError(message);
      setGoogleConversionGoalError(message);
      setGoogleAudienceError(message);
      setGoogleConversionActionError(message);
      setGooglePortfolioStrategyError(message);
      setGoogleMerchantCenterError(message);
      return;
    }

    let cancelled = false;

    // Never carry account-specific selections into another Google account.
    setGoogleLanguageResources([]);
    setGoogleLanguageOptions([]);
    setGoogleMerchantCenterOptions([]);
    setGoogleMerchantCenterId("");
    setGoogleMerchantCenterLoading(true);
    setGoogleMerchantCenterError("");
    setGoogleAdGroupUserLists("");
    setGoogleCustomConversionGoalResourceName("");
    setGooglePortfolioStrategyResourceName("");
    setGoogleAppEngagementAudienceResource("");
    setGoogleAppSelectiveConversionActions("");
    setGoogleDemandGenAudienceResources("");
    setPmaxAudienceResourceNames("");
    setGoogleAudienceLoading(true);
    setGoogleConversionActionLoading(true);
    setGooglePortfolioStrategyLoading(true);

    setGoogleLanguageLoading(true);
    setGoogleUserListLoading(true);
    setGoogleConversionGoalLoading(true);

    setGoogleLanguageError("");
    setGoogleUserListError("");
    setGoogleConversionGoalError("");
    setGoogleConversionGoalError("");
    setGoogleAudienceError("");
    setGoogleConversionActionError("");
    setGooglePortfolioStrategyError("");

    const loadGoogleLookups = async () => {
      try {
        const token = await getToken();

        if (!token) {
          throw new Error(
            "Unable to retrieve your Clerk authentication token.",
          );
        }

        const results = await Promise.allSettled([
          fetchGoogleLookupOptions(
            API_BASE_URL,
            token,
            customerId,
            "languages",
            ["languages"],
            "languageConstants",
          ),
          fetchGoogleLookupOptions(
            API_BASE_URL,
            token,
            customerId,
            "user-lists",
            ["userLists", "user_lists"],
          ),
          fetchGoogleLookupOptions(
            API_BASE_URL,
            token,
            customerId,
            "conversion-goals",
            ["goals", "conversionGoals", "customConversionGoals"],
          ),
          fetchGoogleLookupOptions(
            API_BASE_URL,
            token,
            customerId,
            "audiences",
            ["audiences"],
          ),
          fetchGoogleLookupOptions(
            API_BASE_URL,
            token,
            customerId,
            "conversion-actions",
            ["conversionActions", "conversion_actions"],
          ),
          fetchGoogleLookupOptions(
            API_BASE_URL,
            token,
            customerId,
            "portfolio-strategies",
            ["biddingStrategies", "portfolioStrategies", "strategies"],
          ),
          fetchGoogleLookupOptions(
            API_BASE_URL,
            token,
            customerId,
            "merchant-center-links",
            ["merchantCenterLinks"],
          ),
        ]);

        if (cancelled) return;

        const [languages, userLists, goals, audiences, actions, strategies, merchantCenters] = results;

        if (languages.status === "fulfilled") {
          setGoogleLanguageOptions(languages.value);
        } else {
          setGoogleLanguageOptions([]);
          setGoogleLanguageError(
            languages.reason instanceof Error
              ? languages.reason.message
              : "Unable to load Google Ads languages.",
          );
        }

        if (audiences.status === "fulfilled") {
          setGoogleAudienceOptions(audiences.value);
        } else {
          setGoogleAudienceOptions([]);
          setGoogleAudienceError(audiences.reason instanceof Error ? audiences.reason.message : "Unable to load Google Ads Audiences.");
        }
        if (actions.status === "fulfilled") {
          setGoogleConversionActionOptions(actions.value);
        } else {
          setGoogleConversionActionOptions([]);
          setGoogleConversionActionError(actions.reason instanceof Error ? actions.reason.message : "Unable to load Google Ads Conversion Actions.");
        }
        if (strategies.status === "fulfilled") {
          setGooglePortfolioStrategyOptions(strategies.value);
        } else {
          setGooglePortfolioStrategyOptions([]);
          setGooglePortfolioStrategyError(strategies.reason instanceof Error ? strategies.reason.message : "Unable to load Google Ads portfolio strategies.");
        }

        if (merchantCenters.status === "fulfilled") {
          setGoogleMerchantCenterOptions(merchantCenters.value);
        } else {
          setGoogleMerchantCenterOptions([]);
          setGoogleMerchantCenterError(
            merchantCenters.reason instanceof Error
              ? merchantCenters.reason.message
              : "Unable to load linked Merchant Center accounts.",
          );
        }

        if (userLists.status === "fulfilled") {
          setGoogleUserListOptions(userLists.value);
        } else {
          setGoogleUserListOptions([]);
          setGoogleUserListError(
            userLists.reason instanceof Error
              ? userLists.reason.message
              : "Unable to load Google Ads user lists.",
          );
        }

        if (goals.status === "fulfilled") {
          setGoogleConversionGoalOptions(goals.value);
        } else {
          setGoogleConversionGoalOptions([]);
          setGoogleConversionGoalError(
            goals.reason instanceof Error
              ? goals.reason.message
              : "Unable to load Google Ads conversion goals.",
          );
        }
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof Error
              ? err.message
              : "Unable to load Google Ads lookup data.";

          setGoogleLanguageError(message);
          setGoogleUserListError(message);
          setGoogleConversionGoalError(message);
          setGoogleAudienceError(message);
          setGoogleConversionActionError(message);
          setGooglePortfolioStrategyError(message);
          setGoogleMerchantCenterOptions([]);
          setGoogleMerchantCenterError(message);
        }
      } finally {
        if (!cancelled) {
          setGoogleLanguageLoading(false);
          setGoogleUserListLoading(false);
          setGoogleConversionGoalLoading(false);
          setGoogleAudienceLoading(false);
          setGoogleConversionActionLoading(false);
          setGooglePortfolioStrategyLoading(false);
          setGoogleMerchantCenterLoading(false);
        }
      }
    };

    void loadGoogleLookups();

    return () => {
      cancelled = true;
    };
  }, [getToken, isLoaded, isSignedIn, connections.googleAds.selectedAccountId]);

  useEffect(() => {
    const selectedAccountId = connections.metaAds.selectedAccountId;
    if (!isLoaded || !isSignedIn || !selectedAccountId) {
      setMetaCustomAudienceOptions([]);
      setMetaSavedAudienceOptions([]);
      setMetaSelectedSavedAudience(null);
      setMetaIncludedCustomAudienceIds("");
      setMetaExcludedCustomAudienceIds("");
      setMetaSelectedInterestOptions([]);
      setMetaAudienceLoading(false);
      setMetaAudienceError("");
      return;
    }

    let cancelled = false;
    setMetaCustomAudienceOptions([]);
    setMetaSavedAudienceOptions([]);
    setMetaSelectedSavedAudience(null);
    setMetaIncludedCustomAudienceIds("");
    setMetaExcludedCustomAudienceIds("");
    setMetaSelectedInterestOptions([]);
    setMetaAudienceLoading(true);
    setMetaAudienceError("");

    const loadMetaAudiences = async () => {
      try {
        const token = await getToken();
        if (!token) throw new Error("Unable to retrieve your Clerk authentication token.");
        const results = await Promise.allSettled([
          fetchMetaCampaignLookupOptions(API_BASE_URL, token, "meta/audiences/custom", { limit: "100" }),
          fetchMetaCampaignLookupOptions(API_BASE_URL, token, "meta/audiences/saved", { limit: "100" }),
        ]);
        if (cancelled) return;
        const [custom, saved] = results;
        if (custom.status === "fulfilled") setMetaCustomAudienceOptions(custom.value);
        else setMetaAudienceError(custom.reason instanceof Error ? custom.reason.message : "Unable to load Meta Custom Audiences.");
        if (saved.status === "fulfilled") setMetaSavedAudienceOptions(saved.value);
        else setMetaAudienceError((current) => current || (saved.reason instanceof Error ? saved.reason.message : "Unable to load Meta Saved Audiences."));
      } catch (lookupError) {
        if (!cancelled) setMetaAudienceError(lookupError instanceof Error ? lookupError.message : "Unable to load Meta audience resources.");
      } finally {
        if (!cancelled) setMetaAudienceLoading(false);
      }
    };
    void loadMetaAudiences();
    return () => { cancelled = true; };
  }, [getToken, isLoaded, isSignedIn, connections.metaAds.selectedAccountId]);

  useEffect(() => {
    const selectedAccountId = connections.metaAds.selectedAccountId;
    let cancelled = false;

    setMetaCatalogCreativeEnabled(false);
    setMetaCatalogOptions([]);
    setMetaCatalogId("");
    setMetaCatalogWarnings([]);
    setMetaCatalogLookupTruncated(false);
    setMetaCatalogError("");
    setMetaProductSetOptions([]);
    setMetaProductSetId("");
    setMetaProductSetsError("");
    setMetaProductSetLookupTruncated(false);

    if (!isLoaded || !isSignedIn || !selectedAccountId) {
      setMetaCatalogLoading(false);
      return () => {
        cancelled = true;
      };
    }

    const loadMetaCatalogs = async () => {
      try {
        setMetaCatalogLoading(true);
        const token = await getToken();
        if (!token) {
          throw new Error("Unable to retrieve your Clerk authentication token.");
        }
        const result = await fetchMetaCommerceLookup<MetaCatalogLookupResponse>(
          API_BASE_URL,
          token,
          "catalogs",
        );
        if (cancelled) return;
        const catalogs = (result.catalogs ?? []).filter(
          (catalog) =>
            /^\d+$/.test(String(catalog.id ?? "")) &&
            catalog.isCatalogSegment !== true &&
            catalog.isLocalCatalog !== true,
        );
        setMetaCatalogOptions(catalogs);
        setMetaCatalogWarnings(result.warnings ?? []);
        setMetaCatalogLookupTruncated(result.truncated === true);
      } catch (lookupError) {
        if (!cancelled) {
          setMetaCatalogOptions([]);
          setMetaCatalogError(
            lookupError instanceof Error
              ? lookupError.message
              : "Unable to load Meta product catalogs.",
          );
        }
      } finally {
        if (!cancelled) setMetaCatalogLoading(false);
      }
    };

    void loadMetaCatalogs();
    return () => {
      cancelled = true;
    };
  }, [getToken, isLoaded, isSignedIn, connections.metaAds.selectedAccountId]);

  useEffect(() => {
    let cancelled = false;
    setMetaProductSetOptions([]);
    setMetaProductSetId("");
    setMetaProductSetsError("");
    setMetaProductSetLookupTruncated(false);

    if (
      !isLoaded ||
      !isSignedIn ||
      !connections.metaAds.selectedAccountId ||
      !metaCatalogId
    ) {
      setMetaProductSetsLoading(false);
      return () => {
        cancelled = true;
      };
    }

    const loadMetaProductSets = async () => {
      try {
        setMetaProductSetsLoading(true);
        const token = await getToken();
        if (!token) {
          throw new Error("Unable to retrieve your Clerk authentication token.");
        }
        const result = await fetchMetaCommerceLookup<MetaProductSetLookupResponse>(
          API_BASE_URL,
          token,
          `catalogs/${encodeURIComponent(metaCatalogId)}/product-sets`,
        );
        if (cancelled) return;
        setMetaProductSetOptions(
          (result.productSets ?? []).filter((productSet) =>
            /^\d+$/.test(String(productSet.id ?? "")) &&
            !(typeof productSet.productCount === "number" && productSet.productCount <= 0),
          ),
        );
        setMetaProductSetLookupTruncated(result.truncated === true);
      } catch (lookupError) {
        if (!cancelled) {
          setMetaProductSetOptions([]);
          setMetaProductSetsError(
            lookupError instanceof Error
              ? lookupError.message
              : "Unable to load Product Sets for this catalog.",
          );
        }
      } finally {
        if (!cancelled) setMetaProductSetsLoading(false);
      }
    };

    void loadMetaProductSets();
    return () => {
      cancelled = true;
    };
  }, [getToken, isLoaded, isSignedIn, connections.metaAds.selectedAccountId, metaCatalogId]);

  useEffect(() => {
    if (
      !isLoaded ||
      !isSignedIn ||
      loadingConnections ||
      !campaignRecordsLoaded
    ) {
      return;
    }

    const hasGoogleAccount = Boolean(connections.googleAds.selectedAccountId);
    const hasMetaAccount = Boolean(connections.metaAds.selectedAccountId);

    if (!hasGoogleAccount && !hasMetaAccount) {
      setCampaignListLoading(false);
      setCampaignListError(
        "Connect and select a Google Ads or Meta Ads account to load campaigns.",
      );
      setCampaignRecords((current) =>
        current.filter((record: any) => record.source !== "LIVE"),
      );
      return;
    }

    let cancelled = false;
    const loadCampaignList = async () => {
      try {
        setCampaignListLoading(true);
        setCampaignListError("");
        const token = await getToken();
        if (!token)
          throw new Error(
            "Unable to retrieve your authentication token. Please sign in again.",
          );

        const response = await fetch(`${API_BASE_URL}/api/campaigns`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
          },
          cache: "no-store",
        });
        const responseData = await response.json().catch(() => null);
        if (!response.ok || responseData?.success === false) {
          const failedProviderDetails = (
            [
              ["Google Ads", "googleAds"],
              ["Meta Ads", "metaAds"],
            ] as const
          )
            .map(([label, key]) => {
              const providerResult = asObject(
                asObject(responseData?.providers)[key],
              );
              if (providerResult.success === true) return null;
              const detail =
                providerResult.message ??
                providerResult.error ??
                providerResult.errorMessage;
              return detail ? `${label}: ${String(detail)}` : null;
            })
            .filter(Boolean);
          throw new Error(
            [
              responseData?.message ||
              `Campaign listing failed with HTTP ${response.status}.`,
              ...failedProviderDetails,
            ].join(" "),
          );
        }

        const liveRecords = mapCampaignListResponse(responseData, connections);
        const providerResults = asObject(responseData?.providers);
        const providerErrors = (
          [
            ["Google Ads", "googleAds", hasGoogleAccount],
            ["Meta Ads", "metaAds", hasMetaAccount],
          ] as const
        )
          .filter(
            ([, key, selected]) =>
              selected && asObject(providerResults[key]).success !== true,
          )
          .map(([label, key]) => {
            const providerResult = asObject(providerResults[key]);
            return `${label}: ${String(providerResult.message ?? providerResult.error ?? "Unable to retrieve campaigns.")}`;
          });

        if (cancelled) return;
        setCampaignRecords((current) => [
          ...liveRecords,
          ...current.filter((record: any) => record.source !== "LIVE"),
        ]);
        if (liveRecords.length > 0) setSelectedCampaignId(liveRecords[0].id);
        setCampaignListError(providerErrors.join(" "));
      } catch (err) {
        if (!cancelled) {
          setCampaignListError(
            err instanceof Error ? err.message : "Unable to load campaigns.",
          );
          setCampaignRecords((current) =>
            current.filter((record: any) => record.source !== "LIVE"),
          );
        }
      } finally {
        if (!cancelled) setCampaignListLoading(false);
      }
    };

    void loadCampaignList();
    return () => {
      cancelled = true;
    };
  }, [
    getToken,
    isLoaded,
    isSignedIn,
    loadingConnections,
    campaignRecordsLoaded,
    campaignListRefresh,
    connections.googleAds.selectedAccountId,
    connections.metaAds.selectedAccountId,
  ]);

  const loadMoreMetaPages = async () => {
    if (!metaPagesNextCursor || metaPagesLoading) return;

    try {
      setMetaPagesLoading(true);
      setMetaPagesError("");
      const payload = await requestMetaPageLookup(getToken, metaPagesNextCursor);
      const incomingPages = Array.isArray(payload.pages) ? payload.pages : [];
      setMetaPageOptions((current) => {
        const existingIds = new Set(current.map((page) => page.id));
        return [
          ...current,
          ...incomingPages.filter((page) => !existingIds.has(page.id)),
        ];
      });
      setMetaPagesNextCursor(payload.pagination?.nextCursor ?? null);
    } catch (err) {
      setMetaPagesError(
        err instanceof Error ? err.message : "Unable to load more Facebook Pages.",
      );
    } finally {
      setMetaPagesLoading(false);
    }
  };

  const refreshMetaPages = async () => {
    if (metaPagesLoading) return;

    try {
      setMetaPagesLoading(true);
      setMetaPagesError("");
      const payload = await requestMetaPageLookup(getToken);
      const refreshedPages = Array.isArray(payload.pages) ? payload.pages : [];
      setMetaPageOptions(refreshedPages);
      setMetaPagesNextCursor(payload.pagination?.nextCursor ?? null);

      if (metaPageId && !refreshedPages.some((page) => page.id === metaPageId)) {
        setMetaPageId("");
        setMetaInstagramActorId("");
        clearPreview();
      } else if (metaPageId) {
        const refreshedSelection = refreshedPages.find(
          (page) => page.id === metaPageId,
        );
        const linkedInstagramId =
          refreshedSelection?.instagram_business_account?.id ?? "";
        if (metaInstagramActorId && metaInstagramActorId !== linkedInstagramId) {
          setMetaInstagramActorId(linkedInstagramId);
          clearPreview();
        }
      }
    } catch (err) {
      setMetaPagesError(
        err instanceof Error ? err.message : "Unable to refresh Facebook Pages.",
      );
    } finally {
      setMetaPagesLoading(false);
    }
  };

  const loadMoreMetaInstantForms = async () => {
    if (
      !metaPageId ||
      !metaInstantFormsNextCursor ||
      metaInstantFormsLoading
    ) {
      return;
    }

    try {
      setMetaInstantFormsLoading(true);
      setMetaInstantFormsError("");

      const result = await requestMetaInstantForms(
        getToken,
        metaPageId,
        metaInstantFormsNextCursor,
      );

      const incomingForms = result.forms ?? [];

      setMetaInstantFormOptions((current) => {
        const existingIds = new Set(
          current.map((form) => form.id),
        );

        return [
          ...current,
          ...incomingForms.filter(
            (form) => !existingIds.has(form.id),
          ),
        ];
      });

      setMetaInstantFormsNextCursor(
        result.pagination?.nextCursor ?? null,
      );
    } catch (error) {
      setMetaInstantFormsError(
        error instanceof Error
          ? error.message
          : "Unable to load more Meta Instant Forms.",
      );
    } finally {
      setMetaInstantFormsLoading(false);
    }
  };

  const loadMoreMetaAdvertisableApps = async () => {
    const selectedMetaAccountId = connections.metaAds.selectedAccountId;
    if (
      !selectedMetaAccountId ||
      metaAdvertisableAppsAccountIdRef.current !== selectedMetaAccountId ||
      !metaAdvertisableAppsNextCursor ||
      metaAdvertisableAppsLoading
    ) {
      return;
    }

    try {
      setMetaAdvertisableAppsLoading(true);
      setMetaAdvertisableAppsError("");

      const result = await requestMetaAdvertisableApplications(
        getToken,
        selectedMetaAccountId,
        metaAdvertisableAppsNextCursor,
      );

      if (
        metaAdvertisableAppsAccountIdRef.current !== selectedMetaAccountId
      ) return;

      const incomingApps = result.applications ?? [];

      setMetaAdvertisableApps((current) => {
        const existingIds = new Set(
          current.map((app) => app.id),
        );

        return [
          ...current,
          ...incomingApps.filter(
            (app) => !existingIds.has(app.id),
          ),
        ];
      });

      setMetaAdvertisableAppsNextCursor(
        result.pagination?.nextCursor ?? null,
      );
    } catch (error) {
      if (metaAdvertisableAppsAccountIdRef.current === selectedMetaAccountId) {
        setMetaAdvertisableAppsError(
          error instanceof Error
            ? error.message
            : "Unable to load more Meta applications.",
        );
      }
    } finally {
      if (metaAdvertisableAppsAccountIdRef.current === selectedMetaAccountId) {
        setMetaAdvertisableAppsLoading(false);
      }
    }
  };

  const resetPreflight = () => {
    preflight.current?.abort();
    setCampaignPreflightResponse(null);
    setCampaignPreflightError("");
    setCampaignPreflightLoading(false);
  };

  const clearPreview = () => {
    setPreparedPayload("");
    setApiPayloadPreview("");
    setCopyNotice("");

    setCampaignApiResponse(null);
    setCampaignApiError("");
    setMetaRetryResult(null);
    setMetaRetryNeedsAttention(false);
  };

  const searchMetaDetailedTargetingOptions = async () => {
    const query = metaTargetingQuery.trim();
    if (query.length < 2) {
      setMetaTargetingError("Enter at least two characters to search Meta interests.");
      return;
    }
    try {
      setMetaTargetingLoading(true);
      setMetaTargetingError("");
      const token = await getToken();
      if (!token) throw new Error("Unable to retrieve your Clerk authentication token.");
      const options = await fetchMetaCampaignLookupOptions(
        API_BASE_URL,
        token,
        "meta/targeting/detailed",
        { kind: "interest", query, limit: "25" },
      );
      setMetaTargetingOptions(options);
      if (!options.length) setMetaTargetingError("No matching Meta interests were found.");
    } catch (lookupError) {
      setMetaTargetingOptions([]);
      setMetaTargetingError(lookupError instanceof Error ? lookupError.message : "Unable to search Meta interests.");
    } finally {
      setMetaTargetingLoading(false);
    }
  };

  const searchMetaLocationOptions = async () => {
    const query = metaLocationQuery.trim();
    if (query.length < 2) {
      setMetaLocationError("Enter at least two characters to search Meta locations.");
      return;
    }
    try {
      setMetaLocationLoading(true);
      setMetaLocationError("");
      const token = await getToken();
      if (!token) throw new Error("Unable to retrieve your Clerk authentication token.");
      const options = await fetchMetaCampaignLookupOptions(
        API_BASE_URL,
        token,
        "meta/targeting/locations",
        { query, type: metaLocationKind, limit: "25" },
      );
      setMetaLocationOptions(options);
      setMetaSelectedLocationOptions([]);
      if (!options.length) setMetaLocationError("No matching Meta locations were found.");
    } catch (lookupError) {
      setMetaLocationOptions([]);
      setMetaLocationError(lookupError instanceof Error ? lookupError.message : "Unable to search Meta locations.");
    } finally {
      setMetaLocationLoading(false);
    }
  };

  const addSelectedMetaLocations = () => {
    const values = metaSelectedLocationOptions
      .map((option) => {
        if (metaLocationKind === "country") return String(option.country_code ?? option.countryCode ?? option.key ?? "").trim().toUpperCase();
        return String(option.key ?? option.id ?? "").trim();
      })
      .filter(Boolean);
    if (!values.length) return;

    const excluded = metaLocationTargetMode === "EXCLUDE";
    if (metaLocationKind === "country") {
      (excluded ? setMetaExcludedCountries : setMetaCountries)(
        (current) => appendUniqueValues(current, values, ", "),
      );
    }
    if (metaLocationKind === "region") {
      (excluded ? setMetaExcludedRegionKeys : setMetaRegionKeys)(
        (current) => appendUniqueValues(current, values),
      );
    }
    if (metaLocationKind === "city") {
      (excluded ? setMetaExcludedCityKeys : setMetaCityKeys)(
        (current) => appendUniqueValues(current, values),
      );
    }
    if (metaLocationKind === "zip") {
      (excluded ? setMetaExcludedZipKeys : setMetaZipKeys)(
        (current) => appendUniqueValues(current, values),
      );
    }

    setMetaSelectedLocationOptions([]);
    clearPreview();
  };

  const applyMetaSavedAudience = (option: MetaCampaignLookupOption | null) => {
    if (!option) return;
    const rawTargeting = option.targeting ?? option.targeting_spec;
    let parsedTargeting: unknown = rawTargeting;
    if (typeof rawTargeting === "string") {
      try { parsedTargeting = JSON.parse(rawTargeting); } catch { parsedTargeting = {}; }
    }
    const targeting = asObject(parsedTargeting);
    const geo = asObject(targeting.geo_locations);
    const countries = Array.isArray(geo.countries) ? geo.countries.map(String) : [];
    const regions = Array.isArray(geo.regions) ? geo.regions.map((item: any) => String(item?.key ?? "")).filter(Boolean) : [];
    const cities = Array.isArray(geo.cities) ? geo.cities.map((item: any) => String(item?.key ?? "")).filter(Boolean) : [];
    const zips = Array.isArray(geo.zips) ? geo.zips.map((item: any) => String(item?.key ?? "")).filter(Boolean) : [];
    if (countries.length) setMetaCountries(countries.join(", "));
    if (regions.length) setMetaRegionKeys(regions.join("\n"));
    if (cities.length) setMetaCityKeys(cities.join("\n"));
    if (zips.length) setMetaZipKeys(zips.join("\n"));

    const excludedGeo = asObject(targeting.excluded_geo_locations);
    const excludedCountries = Array.isArray(excludedGeo.countries) ? excludedGeo.countries.map(String) : [];
    const excludedRegions = Array.isArray(excludedGeo.regions) ? excludedGeo.regions.map((item: any) => String(item?.key ?? "")).filter(Boolean) : [];
    const excludedCities = Array.isArray(excludedGeo.cities) ? excludedGeo.cities.map((item: any) => String(item?.key ?? "")).filter(Boolean) : [];
    const excludedZips = Array.isArray(excludedGeo.zips) ? excludedGeo.zips.map((item: any) => String(item?.key ?? "")).filter(Boolean) : [];
    if (excludedCountries.length) setMetaExcludedCountries(excludedCountries.join(", "));
    if (excludedRegions.length) setMetaExcludedRegionKeys(excludedRegions.join("\n"));
    if (excludedCities.length) setMetaExcludedCityKeys(excludedCities.join("\n"));
    if (excludedZips.length) setMetaExcludedZipKeys(excludedZips.join("\n"));
    if (Number.isFinite(Number(targeting.age_min))) setMetaAgeMin(String(targeting.age_min));
    if (Number.isFinite(Number(targeting.age_max))) setMetaAgeMax(String(targeting.age_max));
    if (Array.isArray(targeting.genders) && targeting.genders.length === 1) {
      setMetaGender(Number(targeting.genders[0]) === 1 ? "MEN" : "WOMEN");
    } else {
      setMetaGender("ALL");
    }
    const flexible = Array.isArray(targeting.flexible_spec) ? targeting.flexible_spec : [];
    const interestIds = flexible.flatMap((item: any) => Array.isArray(item?.interests) ? item.interests.map((entry: any) => String(entry?.id ?? "")).filter(Boolean) : []);
    if (interestIds.length) {
      setMetaAudienceInterestIds(interestIds.join("\n"));
      const savedOptions = interestIds.map((id: string) => ({ id, name: `Saved interest ${id}` }));
      setMetaSelectedInterestOptions(savedOptions);
      setMetaTargetingOptions((current) => {
        const byId = new Map(current.map((item) => [getMetaLookupId(item), item]));
        savedOptions.forEach((item) => { if (!byId.has(getMetaLookupId(item))) byId.set(getMetaLookupId(item), item); });
        return [...byId.values()];
      });
    }
    clearPreview();
  };

  const searchGoogleLocations = async () => {
    const query = googleLocationQuery.trim();

    if (query.length < 2) {
      setGoogleLocationError(
        "Enter at least two characters to search locations.",
      );
      return;
    }

    const customerId = normalizeGoogleCustomerId(
      connections.googleAds.selectedAccountId || "",
    );

    if (!/^\d+$/.test(customerId)) {
      setGoogleLocationError("Select a valid Google Ads account first.");
      return;
    }

    try {
      setGoogleLocationLoading(true);
      setGoogleLocationError("");

      const token = await getToken();

      if (!token) {
        throw new Error("Unable to retrieve your Clerk authentication token.");
      }

      const locations = await fetchGoogleLookupOptions(
        API_BASE_URL,
        token,
        customerId,
        "locations",
        ["locations"],
        "geoTargetConstants",
        {
          q: query,
          locale: "en",
        },
      );

      setGoogleLocationOptions(locations);

      if (!locations.length) {
        setGoogleLocationError("No matching Google Ads locations were found.");
      }
    } catch (err) {
      setGoogleLocationOptions([]);
      setGoogleLocationError(
        err instanceof Error
          ? err.message
          : "Unable to search Google Ads locations.",
      );
    } finally {
      setGoogleLocationLoading(false);
    }
  };

  const choosePlatformMode = (mode: PlatformMode) => {
    setError("");
    clearPreview();
    resetPreflight();
    onSelect(selection.available.filter(key => mode === "both" || mode === key));
  };

  const uploadGoogleDisplayImage = async (
    role: "LANDSCAPE" | "SQUARE",
    file: File | null,
  ) => {
    if (!file) {
      setGoogleDisplayAssetUploadError(
        `Select a ${role.toLowerCase()} image first.`,
      );
      return;
    }

    const accountId = connections.googleAds.selectedAccountId;

    if (!accountId) {
      setGoogleDisplayAssetUploadError("Select a Google Ads account first.");
      return;
    }

    try {
      setGoogleDisplayAssetUploading(role);
      setGoogleDisplayAssetUploadError("");

      const token = await getToken();

      if (!token) {
        throw new Error("Please sign in again.");
      }

      const formData = new FormData();

      formData.append("image", file);
      formData.append("accountId", accountId);
      formData.append("role", role);
      formData.append("name", file.name.replace(/\.[^/.]+$/, ""));
      formData.append("confirm", "true");

      const response = await fetch(
        `${API_BASE_URL}/api/campaigns/google/display/assets/upload`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
          cache: "no-store",
        },
      );

      const responseData: any = await response.json().catch(() => null);

      if (!response.ok || responseData?.success !== true) {
        throw new Error(
          responseData?.message || "Google Ads image upload failed.",
        );
      }

      const resourceName = responseData?.asset?.resourceName;

      if (typeof resourceName !== "string" || !resourceName.trim()) {
        throw new Error(
          "Google Ads did not return an image asset resource name.",
        );
      }

      if (role === "LANDSCAPE") {
        setGoogleDisplayLandscapeAssetResourceName(resourceName);
      } else {
        setGoogleDisplaySquareAssetResourceName(resourceName);
      }

      setAssetNotice(
        `${role === "LANDSCAPE" ? "Landscape" : "Square"} image uploaded to Google Ads successfully.`,
      );

      clearPreview();
    } catch (error) {
      setGoogleDisplayAssetUploadError(
        error instanceof Error
          ? error.message
          : "Unable to upload Google Display image.",
      );
    } finally {
      setGoogleDisplayAssetUploading(null);
    }
  };

  const validateBasics = () => {
    if (!selectedPlatforms.length) {
      setError("Select Google Ads, Meta Ads, or both connected platforms.");
      return false;
    }
    if (
      selectedPlatforms.some(
        (provider) => !connections[provider].selectedAccountId,
      )
    ) {
      setError(
        "Select an active advertising account for every chosen platform.",
      );
      return false;
    }
    if (!campaignName.trim()) {
      setError("Enter a campaign name.");
      return false;
    }
    if (!businessName.trim()) {
      setError("Enter your business name.");
      return false;
    }
    if (!objective) {
      setError("Select a campaign objective.");
      return false;
    }
    if (websiteUrl.trim()) {
      try {
        const parsed = new URL(websiteUrl);
        if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
      } catch {
        setError("Enter a valid website URL, including https://.");
        return false;
      }
    }
    setError("");
    return true;
  };

  const validateMetaPageIdentityStep = (): boolean => {
    if (!selectedPlatforms.includes("metaAds")) {
      return true;
    }

    const pageId = metaPageId.trim();

    // Check that the user selected a real Facebook Page.
    if (
      !isRealMetaId(pageId) ||
      !selectedPage ||
      selectedPage.id !== pageId
    ) {
      setError(
        "Select a Facebook Page returned by your connected Meta account.",
      );
      return false;
    }

    // Check that the selected Page has advertising permission.
    if (
      selectedPage.tasks?.length &&
      !selectedPage.tasks.includes("ADVERTISE")
    ) {
      setError(
        "The selected Facebook Page does not include the ADVERTISE task. Choose a Page with advertising access.",
      );
      return false;
    }

    setError("");
    return true;
  };

  const validatePlatformSettings = () => {
    if (
      selectedPlatforms.includes("googleAds") &&
      effectiveGoogleBudgetMode === "DAILY" &&
      !isPositiveAmount(googleDailyBudget)
    ) {
      setError("Enter a Google Ads average daily budget greater than zero.");
      return false;
    }
    if (
      selectedPlatforms.includes("googleAds") &&
      effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL"
    ) {
      if (!isPositiveAmount(googleCampaignTotalBudget)) {
        setError("Enter a Google Ads campaign total budget greater than zero.");
        return false;
      }
      if (
        !googleStartDate ||
        !googleEndDate ||
        googleEndDate <= googleStartDate
      ) {
        setError(
          "Google campaign total budgets require a start date and an end date later than the start date.",
        );
        return false;
      }
    }
    if (
      selectedPlatforms.includes("googleAds") &&
      googleBiddingScope === "PORTFOLIO" &&
      googlePortfolioStrategyEligible
    ) {
      if (effectiveGoogleBiddingMode !== "AUTOMATED") {
        setError(
          "Portfolio bidding is available only for automated Search and Shopping campaigns. Use standard bidding for this campaign type.",
        );
        return false;
      }
      if (
        !/^customers\/\d+\/biddingStrategies\/\d+$/.test(
          googlePortfolioStrategyResourceName.trim(),
        )
      ) {
        setError(
          "Enter an existing Google portfolio bidding strategy resource name, such as customers/123456/biddingStrategies/789.",
        );
        return false;
      }
    }
    if (selectedPlatforms.includes("googleAds") && !googleEuPoliticalStatus) {
      setError(
        "Declare whether the Google campaign contains EU political advertising.",
      );
      return false;
    }
    if (
      selectedPlatforms.includes("googleAds") &&
      googleCustomConversionGoalResourceName.trim() &&
      !/^customers\/\d+\/customConversionGoals\/\d+$/.test(
        googleCustomConversionGoalResourceName.trim(),
      )
    ) {
      setError(
        "Enter a valid Google Custom Conversion Goal resource name, such as customers/123456/customConversionGoals/789.",
      );
      return false;
    }
    if (
      selectedPlatforms.includes("googleAds") &&
      googleStartDate &&
      googleEndDate &&
      googleEndDate <= googleStartDate
    ) {
      setError("Google campaign end date must be later than its start date.");
      return false;
    }
    if (
      selectedPlatforms.includes("googleAds") &&
      (googleLocationTargets.length + googleProximityTargets.length > 1000 ||
        googleProximityTargets.some((target) =>
          !target.address.cityName.trim() ||
          !/^[A-Z]{2}$/.test(target.address.countryCode) ||
          (!target.address.streetAddress?.trim() && !target.address.postalCode?.trim()) ||
          !Number.isFinite(target.radius) ||
          target.radius <= 0 ||
          (target.radiusUnits === "KILOMETERS"
            ? target.radius < 1
            : target.radius < 1 / 1.609344)
        ) ||
        geoResources.some((v) => !/^geoTargetConstants\/\d+$/.test(v)) ||
        excludedGeoResources.some((v) => !/^geoTargetConstants\/\d+$/.test(v)) ||
        geoResources.some((resourceName) => excludedGeoResources.includes(resourceName)) ||
        languageResources.some((v) => !/^languageConstants\/\d+$/.test(v)) ||
        languageResources.length !== googleLanguageResources.length ||
        new Set(languageResources).size !== languageResources.length ||
        languageResources.some((resourceName) =>
          !googleLanguageOptions.some(
            (option) =>
              getGoogleLookupResourceName(option, "languageConstants") === resourceName,
          ),
        ))
    ) {
      setError(
        "One or more Google location or language selections are invalid or no longer belong to the selected Google Ads account. Reload the lookup results and select the resources again.",
      );
      return false;
    }
    const adGroupUserLists = googleAdGroupUserLists
      .split(/[\n,]+/)
      .map((v) => v.trim())
      .filter(Boolean);
    const pmaxAudienceNames = pmaxAudienceResourceNames
      .split(/[\n,]+/)
      .map((v) => v.trim())
      .filter(Boolean);
    const demandGenAudienceNames = googleDemandGenAudienceResources
      .split(/[\n,]+/)
      .map((v) => v.trim())
      .filter(Boolean);
    if (
      selectedPlatforms.includes("googleAds") &&
      adGroupUserLists.some(
        (v) =>
          !/^customers\/\d+\/userLists\/\d+$/.test(v) &&
          !/^userLists\/\d+$/.test(v),
      )
    ) {
      setError(
        "Google remarketing lists must use user-list resource names such as customers/123/userLists/456.",
      );
      return false;
    }
    if (
      selectedPlatforms.includes("googleAds") &&
      [...pmaxAudienceNames, ...demandGenAudienceNames].some(
        (v) => !/^customers\/\d+\/audiences\/\d+$/.test(v),
      )
    ) {
      setError(
        "Performance Max and Demand Gen audience signals must use Audience resource names such as customers/123/audiences/456.",
      );
      return false;
    }
    if (
      selectedPlatforms.includes("googleAds") &&
      googleMarketingObjective === "LOCAL_STORES_VISITS" &&
      googleCampaignType !== "PERFORMANCE_MAX"
    ) {
      setError(
        "Google local store visit goals should use Performance Max in this builder. Select Performance Max and ensure eligible store/location assets and conversion goals are configured.",
      );
      return false;
    }
    if (
      selectedPlatforms.includes("googleAds") &&
      googleCampaignType === "SHOPPING"
    ) {
      if (
        !hasSelectedGoogleMerchantCenter(
          googleMerchantCenterOptions,
          googleMerchantCenterId,
        )
      ) {
        setError(
          "Select a Merchant Center account linked to the selected Google Ads customer.",
        );
        return false;
      }
    }
    if (
      selectedPlatforms.includes("googleAds") &&
      googleCampaignType === "DEMAND_GEN" &&
      !Object.values(demandGenChannels).some(Boolean)
    ) {
      setError("Select at least one Demand Gen channel.");
      return false;
    }
    if (
      selectedPlatforms.includes("googleAds") &&
      googleCampaignType === "HOTEL"
    ) {
      const selectedHotelCenterLink = googleHotelCenterLinks.find(
        (link) => getHotelCenterLinkId(link) === googleHotelCenterId.trim(),
      );
      if (!selectedHotelCenterLink) {
        setError(
          "Select an accepted Hotel Center account linked to the selected Google Ads customer.",
        );
        return false;
      }
      if (!isPositiveAmount(googleHotelBidCeiling)) {
        setError("Enter a positive Hotel CPC bid ceiling.");
        return false;
      }
      if (!googleHotelAdGroupName.trim()) {
        setError("Enter a Hotel Ad Group name.");
        return false;
      }
      if (!googleHotelTargetCountry.trim() || !googleHotelLanguage.trim()) {
        setError(
          "Choose a target country and language for the Hotel campaign.",
        );
        return false;
      }
      if (
        googleHotelListingMode === "SELECTED_HOTELS" &&
        !googleHotelPropertyIds
          .split(/[\n,]+/)
          .map((v) => v.trim())
          .filter(Boolean).length
      ) {
        setError(
          "Enter at least one Hotel Center property ID, or choose All hotels.",
        );
        return false;
      }
    } else if (
      selectedPlatforms.includes("googleAds") &&
      googleCampaignType === "APP"
    ) {
      const appIdentity = resolveGoogleAppIdentity(
        googleAppId,
        googleAppStore,
      );

      if (!appIdentity.valid) {
        setError(appIdentity.message);
        return false;
      }
      if (
        googleAppSubtype === "APP_CAMPAIGN_FOR_PRE_REGISTRATION" &&
        googleAppStore !== "GOOGLE_APP_STORE"
      ) {
        setError(
          "App pre-registration is available for Google Play apps; select Google Play Store.",
        );
        return false;
      }
      if (googleAppSubtype === "APP_CAMPAIGN_FOR_ENGAGEMENT") {
        if (
          !/^customers\/\d+\/audiences\/\d+$/.test(
            googleAppEngagementAudienceResource.trim(),
          )
        ) {
          setError(
            "App engagement requires an existing Google Audience resource name, such as customers/123456/audiences/789. Include the app-user list segment in that Audience.",
          );
          return false;
        }
        const actionNames = googleAppSelectiveConversionActions
          .split(/[\n,]+/)
          .map((v) => v.trim())
          .filter(Boolean);
        if (
          !actionNames.length ||
          actionNames.some(
            (v) => !/^customers\/\d+\/conversionActions\/\d+$/.test(v),
          )
        ) {
          setError(
            "Add at least one eligible conversion action resource, such as customers/123456/conversionActions/789.",
          );
          return false;
        }
      }
      if (
        selectedGoogleAppGoal?.targetKind === "CPA" &&
        !isPositiveAmount(googleAppTargetCost)
      ) {
        setError(
          "Enter the target CPA / CPI required by the selected App campaign goal.",
        );
        return false;
      }
      if (
        selectedGoogleAppGoal?.targetKind === "ROAS" &&
        !isPositiveAmount(googleAppTargetRoas)
      ) {
        setError("Enter a positive target ROAS (for example, 3.0 for 300%).");
        return false;
      }
    } else if (
      selectedPlatforms.includes("googleAds") &&
      !selectedGooglePerformanceConfig
    ) {
      setError(
        "Choose a performance goal supported by the selected Google campaign type.",
      );
      return false;
    }
    if (
      selectedPlatforms.includes("googleAds") &&
      googleCampaignType === "SEARCH" &&
      effectiveGooglePerformanceGoal === "IMPRESSION_SHARE" &&
      effectiveGoogleBiddingMode === "AUTOMATED"
    ) {
      const share = Number(googleImpressionSharePercent);
      if (
        !Number.isFinite(share) ||
        share < 1 ||
        share > 100 ||
        !isPositiveAmount(googleImpressionShareMaxCpc)
      ) {
        setError(
          "For Target Impression Share, enter a target between 1 and 100 and a positive maximum CPC bid ceiling.",
        );
        return false;
      }
    }
    if (
      selectedPlatforms.includes("googleAds") &&
      ["SEARCH", "PERFORMANCE_MAX"].includes(googleCampaignType) &&
      effectiveGooglePerformanceGoal === "CONVERSIONS" &&
      effectiveGoogleBiddingMode === "AUTOMATED" &&
      googleTargetCpa &&
      !isPositiveAmount(googleTargetCpa)
    ) {
      setError("Target CPA must be a positive amount.");
      return false;
    }

    // Display image requirements are checked in validateAdCreation(), after
    // the user has reached the creative step and can select AI-generated or
    // existing Asset Library images. Do not block navigation through provider
    // settings before those creative assets can be attached.
    if (
      selectedPlatforms.includes("googleAds") &&
      googleCampaignType !== "APP" &&
      googleCampaignType !== "HOTEL" &&
      effectiveGooglePerformanceGoal === "CONVERSION_VALUE" &&
      googleTargetRoas &&
      !isPositiveAmount(googleTargetRoas)
    ) {
      setError(
        "Target ROAS must be greater than zero (for example, 3.0 for 300%).",
      );
      return false;
    }
    if (
      selectedPlatforms.includes("metaAds") &&
      metaBudgetMode === "DAILY" &&
      !isPositiveAmount(metaDailyBudget)
    ) {
      setError("Enter a Meta daily budget greater than zero.");
      return false;
    }
    if (
      selectedPlatforms.includes("metaAds") &&
      metaBudgetMode === "LIFETIME"
    ) {
      if (!isPositiveAmount(metaLifetimeBudget)) {
        setError("Enter a Meta lifetime budget greater than zero.");
        return false;
      }
      if (
        !metaStartTime ||
        !metaEndTime ||
        new Date(metaEndTime) <= new Date(metaStartTime)
      ) {
        setError(
          "Lifetime budgets require a valid start time and an end time later than the start time.",
        );
        return false;
      }
    }
    if (
      selectedPlatforms.includes("metaAds") &&
      metaBudgetMode === "DAILY" &&
      ((metaStartTime && !metaEndTime) ||
        (!metaStartTime && metaEndTime) ||
        (metaStartTime &&
          metaEndTime &&
          new Date(metaEndTime) <= new Date(metaStartTime)))
    ) {
      setError(
        "For a daily budget schedule, provide both start and end times and make the end later than the start.",
      );
      return false;
    }
    if (
      selectedPlatforms.includes("metaAds") &&
      effectiveMetaBuyingType === "RESERVED"
    ) {
      setError(
        "Meta Reserved buying requires a separate Reach & Frequency reservation workflow. This form currently prepares Auction campaigns only; choose Auction until reservation predictions, booking and Ad Set assignment are implemented.",
      );
      return false;
    }
    if (
      selectedPlatforms.includes("metaAds") &&
      metaPlacementMode === "MANUAL" &&
      (!metaPublisherPlatforms.length ||
        (metaPublisherPlatforms.includes("facebook") &&
          !metaFacebookPositions.length) ||
        (metaPublisherPlatforms.includes("instagram") &&
          !metaInstagramPositions.length) ||
        (metaPublisherPlatforms.includes("messenger") &&
          !metaMessengerPositions.length) ||
        (metaPublisherPlatforms.includes("audience_network") &&
          !metaAudienceNetworkPositions.length))
    ) {
      setError(
        "Select at least one placement position for every selected Meta publisher platform.",
      );
      return false;
    }
    if (
      selectedPlatforms.includes("metaAds") &&
      !effectiveMetaOptimizationGoal
    ) {
      setError("Choose a Meta optimization goal for the selected objective.");
      return false;
    }
    if (selectedPlatforms.includes("metaAds")) {
      if (metaBillingLookupLoading) {
        setError("Wait for Meta billing-event compatibility options to finish loading.");
        return false;
      }
      if (metaBillingLookupError) {
        setError(`Unable to load Meta billing-event options: ${metaBillingLookupError}`);
        return false;
      }
      if (currentMetaBillingLookup?.status !== "success") {
        setError("Meta billing-event compatibility has not been verified for the selected account, objective and optimization goal.");
        return false;
      }
      if (!effectiveMetaBillingEvent) {
        setError("The current Meta billing event is not supported for this setup. Select one of the billing events returned by AdSyntra.");
        return false;
      }
    }
    if (selectedPlatforms.includes("metaAds")) {
      const splitMetaLocations = (value: string) =>
        value
          .split(/[\n,]+/)
          .map((item) => item.trim())
          .filter(Boolean);

      const countryCodes = normalizeMetaCountryCodes(metaCountries);
      const excludedCountryCodes = splitMetaLocations(metaExcludedCountries).map((code) =>
        code.toUpperCase(),
      );

      const regionKeys = splitMetaLocations(metaRegionKeys);
      const cityKeys = splitMetaLocations(metaCityKeys);
      const zipKeys = splitMetaLocations(metaZipKeys);
      const excludedCityKeys = splitMetaLocations(metaExcludedCityKeys);

      const minAge = Number(metaAgeMin);
      const maxAge = Number(metaAgeMax);
      if (
        !metaHasRestrictedAudienceSpecialCategory &&
        (!Number.isFinite(minAge) || !Number.isFinite(maxAge) || minAge > maxAge)
      ) {
        setError("Enter a valid Meta age range, with minimum age no greater than maximum age.");
        return false;
      }

      const hasAnyLocation =
        countryCodes.length > 0 ||
        regionKeys.length > 0 ||
        cityKeys.length > 0 ||
        zipKeys.length > 0;

      if (
        !hasAnyLocation ||
        [...countryCodes, ...excludedCountryCodes].some((code) => !/^[A-Z]{2}$/.test(code))
      ) {
        setError(
          "Select at least one valid Meta country, region, city or ZIP location.",
        );
        return false;
      }
      if (metaSpecialAdCategories.length > 0 && countryCodes.length === 0) {
        setError(
          "Meta Special Ad Category campaigns require at least one included country code. Add the country or countries where the ad will run (for example, IN or US).",
        );
        return false;
      }
      if (
        (cityKeys.length > 0 && (!Number.isFinite(Number(metaCityRadius)) || Number(metaCityRadius) <= 0)) ||
        (excludedCityKeys.length > 0 && (!Number.isFinite(Number(metaExcludedCityRadius)) || Number(metaExcludedCityRadius) <= 0))
      ) {
        setError("Included and excluded city radius values must be greater than zero.");
        return false;
      }
      // Account currency belongs to Platform Settings (Step 2).
      // Meta Pixel / conversion validation is handled in Ad Set setup (Step 3).
      // Page identity and creative media validation are handled in Ad Creation (Step 4).
      const metaCurrency = selectedCurrency(connections.metaAds);
      if (!/^[A-Z]{3}$/.test(metaCurrency)) {
        setError(
          "Unable to determine a valid three-letter currency for the selected Meta account.",
        );
        return false;
      }

      // Creative image/video and destination URL checks are intentionally
      // deferred to validateAdCreation() (Step 4).
      const metaBudgetAmount =
        metaBudgetMode === "DAILY"
          ? Number(metaDailyBudget)
          : Number(metaLifetimeBudget);

      if (!Number.isFinite(metaBudgetAmount) || metaBudgetAmount <= 0) {
        setError("Enter a valid positive Meta budget.");
        return false;
      }

      // Current backend Campaign-level bidding input does not expose
      // bid amount or minimum-ROAS constraints.
      if (
        metaBudgetLevel === "CAMPAIGN" &&
        metaBidStrategy !== "LOWEST_COST_WITHOUT_CAP"
      ) {
        setError(
          "The current Campaign-level Meta budget flow supports LOWEST_COST_WITHOUT_CAP only. Select Ad Set-level budgeting to use Bid Cap, Cost Cap or Minimum ROAS.",
        );
        return false;
      }

      if (
        metaBidStrategy === "LOWEST_COST_WITH_MIN_ROAS" &&
        effectiveMetaOptimizationGoal !== "VALUE"
      ) {
        setError("Meta Minimum ROAS requires VALUE optimization.");
        return false;
      }
    }
    if (
      selectedPlatforms.includes("metaAds") &&
      ["LOWEST_COST_WITH_BID_CAP", "COST_CAP"].includes(metaBidStrategy) &&
      !isPositiveAmount(metaBidAmount)
    ) {
      setError(
        "Enter a positive bid amount for the selected Meta bid strategy.",
      );
      return false;
    }
    if (
      selectedPlatforms.includes("metaAds") &&
      metaBidStrategy === "LOWEST_COST_WITH_MIN_ROAS"
    ) {
      if (
        effectiveMetaOptimizationGoal !== "VALUE" ||
        !isPositiveAmount(metaMinimumRoas)
      ) {
        setError(
          "Meta Minimum ROAS requires the VALUE optimization goal and a positive ROAS floor.",
        );
        return false;
      }
    }
    setError("");
    return true;
  };

  const validateAdStructure = () => {
    if (selectedPlatforms.includes("googleAds")) {
      if (googleCampaignType === "PERFORMANCE_MAX") {
        if (!pmaxAssetGroupName.trim()) {
          setError("Enter a name for the Performance Max Asset Group.");
          return false;
        }
      } else {
        if (!googleAdGroupName.trim() && googleCampaignType !== "HOTEL") {
          setError("Enter a Google Ads Ad Group name.");
          return false;
        }
        if (googleCampaignType === "SEARCH") {
          const keywords = googleKeywordLines
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean);
          if (!keywords.length) {
            setError("Add at least one keyword for this Search Ad Group.");
            return false;
          }
          const positiveIssue = googlePositiveKeywordValidation.issues[0];
          if (positiveIssue) {
            setError(
              positiveIssue.message.startsWith("AdSyntra")
                ? positiveIssue.message
                : "Google Ads keyword line " + positiveIssue.line + ": " + positiveIssue.message,
            );
            return false;
          }
          const negativeIssue = googleNegativeKeywordValidation.issues[0];
          if (negativeIssue) {
            setError(
              negativeIssue.message.startsWith("AdSyntra")
                ? negativeIssue.message
                : "Google Ads negative keyword line " + negativeIssue.line + ": " + negativeIssue.message,
            );
            return false;
          }
          if (
            googleCampaignType === "SEARCH" &&
            effectiveGoogleBiddingMode === "MANUAL_CPC" &&
            !isPositiveAmount(googleDefaultCpcBid)
          ) {
            setError(
              "Enter a positive default CPC bid for the Manual CPC Search Ad Group.",
            );
            return false;
          }
        }
        if (
          googleCampaignType === "DISPLAY" &&
          ["MANUAL_CPC", "MANUAL_CPM"].includes(effectiveGoogleBiddingMode) &&
          !isPositiveAmount(googleDefaultCpcBid)
        ) {
          setError(
            "Enter a positive Ad Group-level bid for the selected manual Display bidding method.",
          );
          return false;
        }
        if (googleCampaignType === "HOTEL" && !googleHotelAdGroupName.trim()) {
          setError("Enter a Hotel Ad Group name.");
          return false;
        }
      }
    }

    if (selectedPlatforms.includes("metaAds")) {
      if (!metaAdSetName.trim()) {
        setError("Enter a Meta Ad Set name.");
        return false;
      }

      const metaPixel = metaPixelId.trim();
      const metaConversionEventValue = metaConversionEvent.trim();
      const selectedMetaCustomConversion =
        metaCustomConversionOptions.find(
          (conversion) => conversion.id === metaCustomConversionId,
        );
      const hasValidMetaCustomConversion = Boolean(
        selectedMetaCustomConversion &&
        !selectedMetaCustomConversion.isArchived &&
        !selectedMetaCustomConversion.isUnavailable &&
        selectedMetaCustomConversion.sourcePixelId === metaPixel,
      );

      if (metaCustomConversionId && !hasValidMetaCustomConversion) {
        setError(
          "The selected Meta Custom Conversion is unavailable or does not belong to the selected Pixel. Select another conversion.",
        );
        return false;
      }

      const requiresWebsiteConversionPixel = [
        "OFFSITE_CONVERSIONS",
        "VALUE",
      ].includes(effectiveMetaOptimizationGoal);

      if (
        metaDestinationType === "WEBSITE" &&
        requiresWebsiteConversionPixel &&
        !hasValidMetaCustomConversion &&
        (!isRealMetaId(metaPixel) || !metaConversionEventValue)
      ) {
        setError(
          "Website conversion optimization requires either a valid Pixel with a standard conversion event or an available Custom Conversion.",
        );
        return false;
      }
    }

    setError("");
    return true;
  };

  const isValidHttpUrl = (value: string) => {
    try {
      const parsed = new URL(value.trim());
      return ["http:", "https:"].includes(parsed.protocol);
    } catch {
      return false;
    }
  };

  const getAttachedGoogleDisplayAsset = (requirementId: string) =>
    assetLibrary.find((asset) => {
      const assignment = campaignAssetAssignments[asset.id];
      return (
        asset.kind === "IMAGE" &&
        attachedCreativeAssetIds.includes(asset.id) &&
        assignment?.platform === "googleAds" &&
        assignment.capabilityId === "google-display-responsive-display" &&
        assignment.requirementId === requirementId
      );
    });

  const isAiStudioLogo = (asset: LibraryAsset) =>
    asset.kind === "LOGO" && asset.origin === "AI_STUDIO";

  const isAiGeneratedLogoDraft = (asset: CampaignLibraryAsset) => {
    return isAiStudioLogo(asset) && asset.reviewStatus !== "APPROVED";
  }

  const getAttachedGooglePmaxAssets = (requirementId: string) =>
    assetLibrary.filter((asset) => {
      const assignment = campaignAssetAssignments[asset.id];
      const requiresApprovedLogo =
        requirementId === GOOGLE_PMAX_REQUIREMENTS.LOGO ||
        requirementId === GOOGLE_PMAX_REQUIREMENTS.LANDSCAPE_LOGO;

      return (
        attachedCreativeAssetIds.includes(asset.id) &&
        assignment?.platform === "googleAds" &&
        assignment.capabilityId === GOOGLE_PMAX_CAPABILITY_ID &&
        assignment.requirementId === requirementId &&
        !(requiresApprovedLogo && isAiGeneratedLogoDraft(asset))
      );
    });

  const validateAdCreation = () => {
    if (selectedPlatforms.includes("googleAds")) {
      if (googleCampaignType === "SEARCH") {
        const headlines = googleSearchHeadlines
          .split("\n")
          .map((item) => item.trim())
          .filter(Boolean);
        const descriptions = googleSearchDescriptions
          .split("\n")
          .map((item) => item.trim())
          .filter(Boolean);
        if (!isValidHttpUrl(googleSearchFinalUrl.trim() || websiteUrl.trim())) {
          setError("Enter a valid final URL for the Google Search ad.");
          return false;
        }
        if (
          headlines.length < 3 ||
          headlines.length > 15 ||
          headlines.some((item) => item.length > 30)
        ) {
          setError(
            "Add 3–15 Google Search headlines, with no headline longer than 30 characters.",
          );
          return false;
        }
        if (
          descriptions.length < 2 ||
          descriptions.length > 4 ||
          descriptions.some((item) => item.length > 90)
        ) {
          setError(
            "Add 2–4 Google Search descriptions, with no description longer than 90 characters.",
          );
          return false;
        }
      } else if (googleCampaignType === "PERFORMANCE_MAX") {
        const headlines = pmaxHeadlines
          .split("\n")
          .map((item) => item.trim())
          .filter(Boolean);
        const descriptions = pmaxDescriptions
          .split("\n")
          .map((item) => item.trim())
          .filter(Boolean);
        if (!isValidHttpUrl(pmaxFinalUrl.trim() || websiteUrl.trim())) {
          setError(
            "Enter a valid final URL for the Performance Max Asset Group.",
          );
          return false;
        }
        const longHeadlines = pmaxLongHeadline
          .split("\n")
          .map((item) => item.trim())
          .filter(Boolean);
        if (
          headlines.length < 3 ||
          headlines.length > 15 ||
          headlines.some((item) => item.length > 30)
        ) {
          setError(
            "Performance Max needs 3–15 headlines, each no longer than 30 characters.",
          );
          return false;
        }
        if (
          longHeadlines.length < 1 ||
          longHeadlines.length > 5 ||
          longHeadlines.some((item) => item.length > 90)
        ) {
          setError(
            "Add 1–5 Performance Max long headlines, each no longer than 90 characters.",
          );
          return false;
        }
        if (
          descriptions.length < 2 ||
          descriptions.length > 5 ||
          descriptions.some((item) => item.length > 90)
        ) {
          setError(
            "Performance Max needs 2–5 descriptions, each no longer than 90 characters.",
          );
          return false;
        }
        if (!descriptions.some((item) => item.length <= 60)) {
          setError(
            "At least one Performance Max description must be 60 characters or fewer.",
          );
          return false;
        }
        if (!pmaxBusinessName.trim() || pmaxBusinessName.trim().length > 25) {
          setError(
            "Enter a Performance Max business name (maximum 25 characters).",
          );
          return false;
        }
        const pmaxLogoAssets = getAttachedGooglePmaxAssets(
          GOOGLE_PMAX_REQUIREMENTS.LOGO,
        );
        const pmaxLandscapeAssets = getAttachedGooglePmaxAssets(
          GOOGLE_PMAX_REQUIREMENTS.LANDSCAPE,
        );
        const pmaxSquareAssets = getAttachedGooglePmaxAssets(
          GOOGLE_PMAX_REQUIREMENTS.SQUARE,
        );

        if (!pmaxLogoAssets.length) {
          setError(
            "Attach at least one approved logo from the Asset Library for Performance Max.",
          );
          return false;
        }
        if (!pmaxLandscapeAssets.length) {
          setError(
            "Attach at least one Landscape image from the Asset Library for Performance Max.",
          );
          return false;
        }
        if (!pmaxSquareAssets.length) {
          setError(
            "Attach at least one Square image from the Asset Library for Performance Max.",
          );
          return false;
        }
        const pmaxPortraitAssets = getAttachedGooglePmaxAssets(
          GOOGLE_PMAX_REQUIREMENTS.PORTRAIT,
        );
        const pmaxLandscapeLogoAssets = getAttachedGooglePmaxAssets(
          GOOGLE_PMAX_REQUIREMENTS.LANDSCAPE_LOGO,
        );
        const invalidPmaxLogoCounts = pmaxBrandGuidelinesEnabled
          ? pmaxLogoAssets.length + pmaxLandscapeLogoAssets.length > 5
          : pmaxLandscapeLogoAssets.length > 20;
        if (
          pmaxLogoAssets.length > 5 ||
          pmaxLandscapeAssets.length > 20 ||
          pmaxSquareAssets.length > 20 ||
          pmaxPortraitAssets.length > 20 ||
          invalidPmaxLogoCounts
        ) {
          setError(
            pmaxBrandGuidelinesEnabled
              ? "With brand guidelines enabled, provide at least one square logo and no more than five total campaign logo assets (including up to four additional LOGO or Landscape Logo assets)."
              : "Performance Max allows up to 5 square logos, 20 landscape images, 20 square images, 20 portrait images and 20 landscape logos per Asset Group.",
          );
          return false;
        }
        const pmaxVideoIds = pmaxYoutubeVideoIds
          .split(/[\n,]+/)
          .map((item) => item.trim())
          .filter(Boolean);
        if (pmaxVideoIds.length > 15) {
          setError(
            "Performance Max supports up to 15 YouTube video assets per Asset Group.",
          );
          return false;
        }
        if (
          pmaxVideoIds.some((videoId) => !/^[A-Za-z0-9_-]{11}$/.test(videoId))
        ) {
          setError(
            "Each YouTube video ID must be an 11-character YouTube ID. Leave the field empty when no video is being added.",
          );
          return false;
        }
      } else if (googleCampaignType === "DISPLAY") {
        const headlines = googleDisplayHeadlines
          .split("\n")
          .map((item) => item.trim())
          .filter(Boolean);
        const descriptions = googleDisplayDescriptions
          .split("\n")
          .map((item) => item.trim())
          .filter(Boolean);
        if (
          !isValidHttpUrl(googleDisplayFinalUrl.trim() || websiteUrl.trim())
        ) {
          setError("Enter a valid final URL for the responsive Display ad.");
          return false;
        }
        if (
          headlines.length < 1 ||
          headlines.length > 5 ||
          headlines.some((item) => item.length > 30)
        ) {
          setError(
            "Responsive Display requires 1–5 headlines, each no longer than 30 characters.",
          );
          return false;
        }
        if (
          !googleDisplayLongHeadline.trim() ||
          googleDisplayLongHeadline.trim().length > 90
        ) {
          setError("Enter one Display long headline (maximum 90 characters).");
          return false;
        }
        if (
          descriptions.length < 1 ||
          descriptions.length > 5 ||
          descriptions.some((item) => item.length > 90)
        ) {
          setError(
            "Responsive Display requires 1–5 descriptions, each no longer than 90 characters.",
          );
          return false;
        }
        if (
          !googleDisplayBusinessName.trim() ||
          googleDisplayBusinessName.trim().length > 25
        ) {
          setError("Enter a Display business name (maximum 25 characters).");
          return false;
        }
        const hasLandscapeLibraryAsset = Boolean(
          getAttachedGoogleDisplayAsset("google-display-landscape-images"),
        );
        const hasSquareLibraryAsset = Boolean(
          getAttachedGoogleDisplayAsset("google-display-square-images"),
        );
        const hasLandscapeImage =
          hasLandscapeLibraryAsset ||
          Boolean(googleDisplayLandscapeAssetResourceName.trim()) ||
          (executionMode !== "LIVE" && isValidHttpUrl(googleDisplayImageUrl));
        const hasSquareImage =
          hasSquareLibraryAsset ||
          Boolean(googleDisplaySquareAssetResourceName.trim()) ||
          (executionMode !== "LIVE" &&
            isValidHttpUrl(googleDisplaySquareImageUrl));

        if (!hasLandscapeImage || !hasSquareImage) {
          setError(
            executionMode === "LIVE"
              ? "Attach both a Landscape and a Square image from the Asset Library, or upload both images to Google Ads first."
              : "Responsive Display requires an attached Landscape image and an attached Square image, or valid image URLs for validation.",
          );
          return false;
        }
      } else if (googleCampaignType === "DEMAND_GEN") {
        if (
          !isValidHttpUrl(googleDisplayFinalUrl.trim() || websiteUrl.trim())
        ) {
          setError("Enter a valid final URL for the Demand Gen ad.");
          return false;
        }
        if (!googleDisplayBusinessName.trim()) {
          setError("Enter the Demand Gen business name.");
          return false;
        }
        if (googleDemandGenFormat === "MULTI_ASSET") {
          const headlines = googleDisplayHeadlines
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean);
          const descriptions = googleDisplayDescriptions
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean);
          if (
            !headlines.length ||
            !descriptions.length ||
            !isValidHttpUrl(googleDisplayImageUrl)
          ) {
            setError(
              "Demand Gen multi-asset ads need headlines, descriptions and at least one valid image URL.",
            );
            return false;
          }
        } else if (googleDemandGenFormat === "PRODUCT_FEED") {
          if (
            !hasSelectedGoogleMerchantCenter(
              googleMerchantCenterOptions,
              googleMerchantCenterId,
            ) ||
            !googleDemandGenProductHeadline.trim() ||
            !googleDemandGenProductDescription.trim() ||
            !isValidHttpUrl(googleDemandGenProductLogoUrl)
          ) {
            setError(
              "Demand Gen product ads require a linked Merchant Center ID, headline, description and valid square logo URL.",
            );
            return false;
          }
        } else if (googleDemandGenFormat === "VIDEO_RESPONSIVE") {
          const headlines = googleDisplayHeadlines
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean);
          const descriptions = googleDisplayDescriptions
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean);
          if (
            !googleDemandGenVideoIds.trim() ||
            !isValidHttpUrl(googleDemandGenLogoUrl) ||
            !headlines.length ||
            !descriptions.length
          ) {
            setError(
              "Demand Gen video ads require at least one YouTube video ID, a valid logo image URL and headline/description assets.",
            );
            return false;
          }
        } else {
          const carouselHeadline = googleDisplayHeadlines
            .split("\n")
            .map((item) => item.trim())
            .find(Boolean);
          const carouselDescription = googleDisplayDescriptions
            .split("\n")
            .map((item) => item.trim())
            .find(Boolean);
          const cards = googleDemandGenCarouselCards
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean);
          if (
            !carouselHeadline ||
            !carouselDescription ||
            cards.length < 2 ||
            cards.length > 10 ||
            cards.some(
              (item) =>
                item.split("|").length < 3 ||
                !isValidHttpUrl(item.split("|")[1]?.trim() || "") ||
                !isValidHttpUrl(item.split("|")[2]?.trim() || ""),
            )
          ) {
            setError(
              "Demand Gen Carousel requires a headline, description and 2–10 cards in the format: headline | image URL | final URL.",
            );
            return false;
          }
        }
      } else if (googleCampaignType === "APP") {
        const headlines = googleAppHeadlines
          .split("\n")
          .map((item) => item.trim())
          .filter(Boolean);
        const descriptions = googleAppDescriptions
          .split("\n")
          .map((item) => item.trim())
          .filter(Boolean);
        if (headlines.length < 2 || !descriptions.length) {
          setError(
            "App campaigns need at least two text headlines and one description for the selected App Ad draft.",
          );
          return false;
        }
        const imageUrls = googleAppImageUrls
          .split(/[\n,]+/)
          .map((v) => v.trim())
          .filter(Boolean);
        if (
          !imageUrls.every(isValidHttpUrl) ||
          imageUrls.length +
          googleAppYoutubeVideoIds
            .split(/[\n,]+/)
            .map((v) => v.trim())
            .filter(Boolean).length ===
          0
        ) {
          setError(
            "Add at least one valid image asset URL or YouTube video ID for the App Ad.",
          );
          return false;
        }
      }
    }

    if (selectedPlatforms.includes("metaAds")) {
      const selectedPageForCreative = metaPageOptions.find(
        (page) => page.id === metaPageId.trim(),
      );
      if (!metaPageId.trim() || !selectedPageForCreative) {
        setError("Select a Facebook Page available to your connected Meta account.");
        return false;
      }
      if (
        selectedPageForCreative.tasks?.length &&
        !selectedPageForCreative.tasks.includes("ADVERTISE")
      ) {
        setError(
          "The selected Facebook Page does not include the ADVERTISE task. Choose a Page with advertising access.",
        );
        return false;
      }
      const instagramActorId = metaInstagramActorId.trim();
      if (
        instagramActorId &&
        (!isRealMetaId(instagramActorId) ||
          instagramActorId !== selectedPageForCreative.instagram_business_account?.id)
      ) {
        setError(
          "Choose the Instagram professional account linked to the selected Facebook Page.",
        );
        return false;
      }
      if (metaDestinationType === "APP" && objective !== "APP_PROMOTION") {
        setError(
          "Choose the App Promotion objective when using a Meta App destination.",
        );
        return false;
      }
      if (metaDestinationType === "APP" && selectedPlatforms.some((platform) => platform !== "metaAds")) {
        setError("The initial App Install execution slice is Meta-only. Deselect other providers; Google App campaigns will be handled as a separate provider workflow.");
        return false;
      }
      if (metaDestinationType === "INSTANT_FORM" && objective !== "LEADS") {
        setError("Instant Form destination requires the Leads objective.");
        return false;
      }
      if (
        metaDestinationType === "INSTANT_FORM" &&
        effectiveMetaOptimizationGoal !== "LEAD_GENERATION"
      ) {
        setError("Instant Form ads require the Lead Generation performance goal.");
        return false;
      }
      if (
        metaDestinationType === "INSTANT_FORM" &&
        !["APPLY_NOW", "DOWNLOAD", "GET_QUOTE", "LEARN_MORE", "SIGN_UP", "SUBSCRIBE"].includes(metaCallToAction)
      ) {
        setError("Choose a call-to-action supported by Meta Instant Forms.");
        return false;
      }
      // Pixel / conversion selection is validated in Step 3 with the Ad Set fields.
      if (metaCatalogCreativeEnabled) {
        if (selectedPlatforms.length !== 1 || selectedPlatforms[0] !== "metaAds") {
          setError("Meta Catalog Dynamic Product Ads currently require a Meta-only campaign. Deselect Google Ads before continuing.");
          return false;
        }
        const selectedCatalog = metaCatalogOptions.find((catalog) => catalog.id === metaCatalogId);
        const selectedProductSet = metaProductSetOptions.find((productSet) => productSet.id === metaProductSetId);
        if (objective !== "SALES" || metaDestinationType !== "WEBSITE") {
          setError("Meta Catalog Dynamic Product Ads require the Sales objective and Website destination.");
          return false;
        }
        if (!selectedCatalog || selectedCatalog.isCatalogSegment === true || selectedCatalog.isLocalCatalog === true || !/^\d+$/.test(selectedCatalog.id)) {
          setError("Select an accessible Meta Product Catalog that is not a catalog segment.");
          return false;
        }
        if (typeof selectedCatalog.productCount === "number" && selectedCatalog.productCount <= 0) {
          setError("The selected Meta Product Catalog does not contain products.");
          return false;
        }
        if (!selectedProductSet || !/^\d+$/.test(selectedProductSet.id)) {
          setError("Select a Product Set belonging to the selected Meta Product Catalog.");
          return false;
        }
        if (typeof selectedProductSet.productCount === "number" && selectedProductSet.productCount <= 0) {
          setError("The selected Meta Product Set is empty. Choose a Product Set containing products.");
          return false;
        }
        if (effectiveMetaOptimizationGoal !== "LINK_CLICKS" || effectiveMetaBillingEvent !== "LINK_CLICKS") {
          setError("Meta Catalog Dynamic Product Ads require Link Clicks optimization and Link Clicks billing.");
          return false;
        }
        if (metaPlacementMode !== "AUTOMATIC") {
          setError("The initial Meta Catalog Dynamic Product Ad workflow requires Automatic placements.");
          return false;
        }
      }
      if (!metaPrimaryText.trim() || !metaAdHeadline.trim()) {
        setError("Enter the Meta ad primary text and headline.");
        return false;
      }
      if (
        templateMetaLaunchEnabled &&
        (
          objective !== templateMetaLaunchPlan?.objective ||
          effectiveMetaOptimizationGoal !== templateMetaLaunchPlan?.optimizationGoal ||
          metaDestinationType !== templateMetaLaunchPlan?.destinationType ||
          !prefill.metaSupportedCreativeFormats.includes(metaCreativeFormat)
        )
      ) {
        setError("The selected Meta template requires its declared objective, optimization goal, destination and supported creative format. Choose a different template to change this provider setup.");
        return false;
      }
      if (
        !metaCatalogCreativeEnabled &&
        metaCreativeFormat === "SINGLE_IMAGE" &&
        !selectedMetaPrivateImageAsset &&
        !isValidHttpUrl(metaCreativeImageUrl)
      ) {
        setError("Choose an image from the Asset Library or enter a valid HTTPS image URL for the Meta single-image creative.");
        return false;
      }
      if (!metaCatalogCreativeEnabled && metaCreativeFormat === "SINGLE_VIDEO" && !selectedMetaPrivateVideoAsset) {
        setError(
          "Choose one private video from the AdSyntra Asset Library for the Meta Single Video creative.",
        );
        return false;
      }
      if (!metaCatalogCreativeEnabled && metaCreativeFormat === "CAROUSEL") {
        if (metaDestinationType !== "WEBSITE") {
          setError("Meta Carousel currently requires a Website destination.");
          return false;
        }
        const selectedCardIds = metaCarouselCardAssets.map((card) => card.assetId);
        if (selectedCardIds.length < 2 || selectedCardIds.length > 5 || new Set(selectedCardIds).size !== selectedCardIds.length) {
          setError("Meta Carousel requires 2–5 different ordered image cards from the Asset Library.");
          return false;
        }
        const invalidCard = metaCarouselCardAssets.find((card) => {
          const asset = assetLibrary.find((item) => item.id === card.assetId);
          return !card.headline.trim() || card.headline.trim().length > 100 ||
            !asset || asset.kind !== "IMAGE" || !asset.contentUrl ||
            !["image/jpeg", "image/png"].includes(String(asset.mimeType || "").toLowerCase()) ||
            Boolean(asset.platformTargets?.length && !asset.platformTargets.includes("metaAds"));
        });
        if (invalidCard) {
          setError("Every Meta Carousel card needs a headline and a private Meta-compatible JPEG or PNG Asset Library image.");
          return false;
        }
      }
      if (
        metaDestinationType === "WEBSITE" &&
        !isValidHttpUrl(metaDestinationUrl.trim() || websiteUrl.trim())
      ) {
        setError("Enter a valid Meta website destination URL.");
        return false;
      }
      const selectedMetaInstantForm =
        metaInstantFormOptions.find(
          (form) => form.id === metaInstantFormId,
        );

      const hasValidMetaInstantForm = Boolean(
        selectedMetaInstantForm &&
        selectedMetaInstantForm.pageId === metaPageId &&
        !selectedMetaInstantForm.isArchived &&
        !selectedMetaInstantForm.isUnavailable,
      );

      if (
        metaDestinationType === "INSTANT_FORM" &&
        !hasValidMetaInstantForm
      ) {
        setError(
          "Select an available Instant Form belonging to the selected Facebook Page.",
        );
        return false;
      }
      const selectedMetaMessagingDestination =
        metaMessagingDestinationOptions.find(
          (destination) =>
            destination.type === metaMessagingType &&
            destination.id === metaMessagingDestinationId &&
            destination.pageId === metaPageId &&
            destination.isAvailable,
        );

      if (
        metaDestinationType === "MESSAGING" &&
        !selectedMetaMessagingDestination
      ) {
        setError(
          "Select an available messaging identity belonging to the selected Facebook Page.",
        );
        return false;
      }

      const selectedMetaApplication =
        metaAdvertisableApps.find(
          (app) => app.id === metaAppId,
        );

      if (metaDestinationType === "APP") {
        if (!selectedMetaApplication || !/^\d+$/.test(selectedMetaApplication.id)) {
          setError(
            "Select an application returned by the advertisable applications lookup for the currently selected Meta Ad Account.",
          );
          return false;
        }

        if (!metaAppStoreIdentity.valid) {
          setError(metaAppStoreIdentity.message);
          return false;
        }

        if (effectiveMetaOptimizationGoal !== "APP_INSTALLS") {
          setError(
            "The initial Meta App workflow supports App Install campaigns. Select APP_INSTALLS as the Ad Set optimization goal.",
          );
          return false;
        }

        if (effectiveMetaBillingEvent !== "IMPRESSIONS") {
          setError(
            "The initial Meta App Install workflow uses Impressions billing. Select IMPRESSIONS before continuing.",
          );
          return false;
        }

        if (metaPlacementMode !== "AUTOMATIC") {
          setError(
            "The initial Meta App Install workflow uses Automatic placements. Select Automatic placements before continuing.",
          );
          return false;
        }
      }
      if (metaDestinationType === "MESSAGING") {
        if (objective !== "ENGAGEMENT") {
          setError("Meta messaging ads in this workflow require the Engagement objective.");
          return false;
        }
        if (effectiveMetaOptimizationGoal !== "CONVERSATIONS") {
          setError("Meta messaging ads require the Conversations performance goal.");
          return false;
        }
        if (effectiveMetaBillingEvent !== "IMPRESSIONS") {
          setError("Meta messaging ads in this workflow require Impressions billing.");
          return false;
        }
        if (metaPlacementMode !== "AUTOMATIC") {
          setError("Use Automatic placements for this first Meta messaging workflow. Destination-specific manual placement rules will be added separately.");
          return false;
        }
      }
      if (websiteUrl.trim() && !isValidHttpUrl(websiteUrl)) {
        setError(
          "Enter a valid website URL before using it as the Meta ad destination.",
        );
        return false;
      }
    }

    setError("");
    return true;
  };

  const markStepReached = (targetStep: number) => {
    const nextStep = Math.min(5, Math.max(1, targetStep));
    setStep(nextStep);
    setFurthestStep((current) => Math.max(current, nextStep));
  };

  const handleStepClick = (targetStep: number) => {
    if (targetStep < 1 || targetStep > furthestStep || targetStep > 5) return;

    if (targetStep > step) {
      for (
        let stepToValidate = step;
        stepToValidate < targetStep;
        stepToValidate += 1
      ) {
        let isValid = true;
        if (stepToValidate === 1) isValid = validateBasics();
        if (stepToValidate === 2) isValid = validatePlatformSettings();
        if (stepToValidate === 3) isValid = validateAdStructure();
        if (stepToValidate === 4) isValid = validateAdCreation();
        if (!isValid) return;
      }
    }

    setStep(targetStep);
    setError("");
    clearPreview();
  };

  const goNext = () => {
    if (step === 1 && !validateBasics()) return;
    if (step === 2 && !validatePlatformSettings()) return;
    if (step === 3 && !validateAdStructure()) return;
    if (step === 4 && !validateAdCreation()) return;
    clearPreview();
    setError("");
    markStepReached(step + 1);
  };

  const goBack = () => {
    setError("");
    clearPreview();
    setStep((current) => Math.max(current - 1, 1));
  };

  const prepareCampaign = () => {
    try {
      if (
        !validateBasics() ||
        !validatePlatformSettings() ||
        !validateAdStructure() ||
        !validateAdCreation() ||
        !objective
      ) {
        return;
      }
    } catch (validationError) {
      setError(
        validationError instanceof Error
          ? validationError.message
          : "Campaign validation failed. Review the highlighted settings and try again.",
      );
      return;
    }

    let executionPayload: CampaignExecutionPayload;

    try {
      executionPayload = buildExecutionPayload();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to build the backend campaign request.",
      );
      return;
    }

    const splitMetaLocations = (value: string) =>
      value
        .split(/[\n,]+/)
        .map((item) => item.trim())
        .filter(Boolean);

    const executionGeoLocations = buildMetaGeoLocationPayload({
      countries: metaCountries,
      regionKeys: splitMetaLocations(metaRegionKeys),
      cityKeys: splitMetaLocations(metaCityKeys),
      zipKeys: splitMetaLocations(metaZipKeys),
      cityRadius: metaCityRadius,
      cityDistanceUnit: metaCityDistanceUnit,
    });
    const executionExcludedGeoLocations = buildMetaGeoLocationPayload({
      countries: metaExcludedCountries,
      regionKeys: splitMetaLocations(metaExcludedRegionKeys),
      cityKeys: splitMetaLocations(metaExcludedCityKeys),
      zipKeys: splitMetaLocations(metaExcludedZipKeys),
      cityRadius: metaExcludedCityRadius,
      cityDistanceUnit: metaExcludedCityDistanceUnit,
    });

    const interests = metaTargetingOptions.filter((option: any) => {
      return metaAudienceInterestIds.includes(option.id)
    })

    const payload = {
      contractVersion: "campaign-builder.v1",
      providerApiTargets: { googleAds: "v26", metaMarketingApi: "v26.0" },
      contractType: "NORMALIZED_PROVIDER_INTENT_NOT_RAW_API_BODY",
      common: {
        name: campaignName.trim(),
        businessName: businessName.trim(),
        websiteUrl: websiteUrl.trim() || null,
        description: description.trim() || null,
        objective,
      },
      platforms: selectedPlatforms,
      creativeAssetReferences: metaCatalogCreativeEnabled ? [] : assetLibrary
        .filter((asset) => attachedCreativeAssetIds.includes(asset.id))
        .map((asset) => {
          const intendedPlatforms = getCampaignAssetIntendedPlatforms(asset);
          const campaignCreativeTarget = campaignAssetAssignments[asset.id];
          return {
            assetId: asset.id,
            name: asset.name,
            kind: asset.kind,
            sourceUrl: asset.url || null,
            contentUrl: asset.contentUrl || null,
            storageReference: asset.contentUrl
              ? "ADSYNTRA_PRIVATE_STORAGE"
              : "EXTERNAL_OR_PROVIDER_MEDIA",
            source: asset.origin || "MANUAL",
            prompt: asset.prompt || null,
            textContent: asset.textContent || null,
            aspectRatio: asset.aspectRatio || null,
            intendedPlatforms,
            approvalStatus: "APPROVED_DEMO_ASSET",
            providerUploadRequired:
              asset.kind !== "TEXT" && Boolean(asset.contentUrl),
            ...(campaignCreativeTarget &&
              intendedPlatforms.includes(campaignCreativeTarget.platform)
              ? { campaignCreativeTarget }
              : {}),
            note:
              asset.kind === "TEXT"
                ? "Copy is stored for reuse; the selected provider copy fields are included in the campaign configuration."
                : asset.contentUrl
                  ? "This media is in private AdSyntra storage. Resolve the asset ID, upload it to the selected provider, and use the returned provider media ID before creating the ad."
                  : "Verify this external/provider media reference and account ownership before provider mutation.",
          };
        })
        .filter((assetReference) => assetReference.intendedPlatforms.length > 0),
      providerConfigurations: {
        ...(selectedPlatforms.includes("googleAds") && {
          googleAds: {
            accountId: connections.googleAds.selectedAccountId,
            campaign: {
              name: campaignName.trim(),
              campaignType: googleCampaignType,
              advertising_channel_type: googleCampaignTypes.find(
                (item) => item.value === googleCampaignType,
              )?.channelType,
              marketingObjective: googleMarketingObjective,
              conversionGoalConfiguration:
                googleCustomConversionGoalResourceName.trim()
                  ? {
                    mode: "CUSTOM_CONVERSION_GOAL",
                    customConversionGoalResourceName:
                      googleCustomConversionGoalResourceName.trim(),
                    apiMapping:
                      "After campaign creation, update ConversionGoalCampaignConfig.custom_conversion_goal using ConversionGoalCampaignConfigService. The custom goal must already exist in the effective conversion customer.",
                  }
                  : {
                    mode: "ACCOUNT_DEFAULT",
                    apiMapping:
                      "Keep account-level CustomerConversionGoal settings; do not invent a Campaign objective field.",
                  },
              ...(googleCampaignType === "APP" &&
                googleAppSubtype === "APP_CAMPAIGN_FOR_ENGAGEMENT" && {
                selectiveOptimizationConversionActionResourceNames:
                  googleAppSelectiveConversionActions
                    .split(/[\n,]+/)
                    .map((v) => v.trim())
                    .filter(Boolean),
              }),
              ...(googleCampaignType === "APP" && {
                advertising_channel_sub_type: googleAppSubtype,
                app_campaign_setting: {
                  app_id: googleAppIdentityValidation.valid
                    ? googleAppIdentityValidation.normalizedAppId
                    : "",
                  app_store: googleAppStore,
                  bidding_strategy_goal_type: effectiveGoogleAppGoal,
                },
                biddingStrategy:
                  selectedGoogleAppGoal.targetKind === "CPA"
                    ? "TARGET_CPA"
                    : selectedGoogleAppGoal.targetKind === "ROAS"
                      ? "TARGET_ROAS"
                      : effectiveGoogleAppGoal ===
                        "OPTIMIZE_TOTAL_VALUE_WITHOUT_TARGET_ROAS"
                        ? "MAXIMIZE_CONVERSION_VALUE"
                        : "MAXIMIZE_CONVERSIONS",
                ...(selectedGoogleAppGoal.targetKind === "CPA" && {
                  targetCpaAmount: Number(googleAppTargetCost),
                }),
                ...(selectedGoogleAppGoal.targetKind === "ROAS" && {
                  targetRoas: Number(googleAppTargetRoas),
                }),
              }),
              ...(googleCampaignType === "SHOPPING" && {
                shopping_setting: {
                  merchant_id: googleMerchantCenterId.trim(),
                  campaign_priority: Number(googleShoppingPriority),
                  ...(googleShoppingFeedLabel.trim() && {
                    feed_label: googleShoppingFeedLabel.trim(),
                  }),
                },
              }),
              ...(googleCampaignType === "DEMAND_GEN" &&
                googleDemandGenFormat === "PRODUCT_FEED" && {
                shopping_setting: {
                  merchant_id: googleMerchantCenterId.trim(),
                  ...(googleShoppingFeedLabel.trim() && {
                    feed_label: googleShoppingFeedLabel.trim(),
                  }),
                },
              }),
              ...(googleCampaignType === "HOTEL" && {
                hotel_setting: { hotel_center_id: googleHotelCenterId.trim() },
                network_settings: { target_google_search: true },
                biddingStrategy: googleHotelBidStrategy,
                hotelCpcBidCeilingAmount: Number(googleHotelBidCeiling),
                hotelTargeting: {
                  country: googleHotelTargetCountry.trim().toUpperCase(),
                  language: googleHotelLanguage.trim().toLowerCase(),
                },
              }),
              ...(googleCampaignType !== "APP" &&
                googleCampaignType !== "HOTEL" && {
                performanceGoalPreset: effectiveGooglePerformanceGoal,
                biddingMode: effectiveGoogleBiddingMode,
                ...(effectiveGoogleBiddingScope === "STANDARD" && {
                  biddingStrategy: effectiveGoogleBiddingStrategy,
                }),
                ...(effectiveGoogleBiddingScope === "PORTFOLIO" && {
                  portfolioBiddingStrategyResourceName:
                    googlePortfolioStrategyResourceName.trim(),
                }),
                ...(googleCampaignType === "DEMAND_GEN" &&
                  effectiveGooglePerformanceGoal === "CLICKS" && {
                  biddingApiMapping:
                    "Map Website clicks to the Google Maximize Clicks strategy only where supported by the selected campaign type. The TargetSpend scheme remains documented, but target_spend.target_spend_micros is deprecated; do not populate that deprecated amount field or send a generic Target CPC field.",
                }),
                ...(effectiveGoogleBiddingMode === "MANUAL_CPC" && {
                  manualCpc: { enhancedCpcEnabled: false },
                  adGroupBidSetupRequired: true,
                }),
                ...(effectiveGoogleBiddingMode === "MANUAL_CPM" && {
                  manualCpm: {},
                  adGroupBidSetupRequired: true,
                }),
                ...(["SEARCH", "PERFORMANCE_MAX"].includes(
                  googleCampaignType,
                ) &&
                  effectiveGoogleBiddingMode === "AUTOMATED" &&
                  effectiveGooglePerformanceGoal === "CONVERSIONS" &&
                  googleTargetCpa && {
                  targetCpaAmount: Number(googleTargetCpa),
                }),
                ...(effectiveGoogleBiddingMode === "AUTOMATED" &&
                  effectiveGooglePerformanceGoal === "CONVERSION_VALUE" &&
                  googleTargetRoas && {
                  targetRoas: Number(googleTargetRoas),
                }),
                ...(effectiveGooglePerformanceGoal === "IMPRESSION_SHARE" &&
                  effectiveGoogleBiddingMode === "AUTOMATED" && {
                  targetImpressionShare: {
                    location: googleImpressionShareLocation,
                    locationFraction:
                      Number(googleImpressionSharePercent) / 100,
                    maxCpcBidCeilingAmount: Number(
                      googleImpressionShareMaxCpc,
                    ),
                  },
                }),
              }),
              ...(googleCampaignType === "SEARCH" && {
                network_settings: {
                  target_google_search: true,
                  target_search_network: googleSearchPartners,
                  target_content_network: googleDisplayExpansion,
                },
              }),
              campaignBudget:
                effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL"
                  ? {
                    period: "CUSTOM_PERIOD",
                    totalAmount: Number(googleCampaignTotalBudget),
                    explicitlyShared: false,
                    amountField: "total_amount_micros",
                  }
                  : {
                    period: "DAILY",
                    averageDailyAmount: Number(googleDailyBudget),
                    explicitlyShared: false,
                    amountField: "amount_micros",
                  },
              budgetApiMapping: {
                service: "CampaignBudgetService.MutateCampaignBudgets",
                resource: "CampaignBudget",
                apiAmountField:
                  effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL"
                    ? "total_amount_micros"
                    : "amount_micros",
                apiPeriod:
                  effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL"
                    ? "CUSTOM_PERIOD"
                    : "DAILY",
                amountConversion:
                  "Google Ads account currency × 1,000,000 micros per currency unit.",
                explicitly_shared: false,
                attachToCampaign:
                  "Campaign.campaign_budget = CampaignBudget.resource_name",
                totalBudgetSchedule:
                  effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL"
                    ? "Set Campaign.start_date_time and Campaign.end_date_time in the Google Ads customer time zone; end_date_time is required for CUSTOM_PERIOD."
                    : null,
                atomicOption:
                  "Prefer one GoogleAdsService.Mutate request with temporary resource IDs for CampaignBudget + Campaign to avoid an orphaned budget; otherwise create budget first and clean up/reuse it if Campaign creation fails.",
              },
              biddingApiMapping: {
                scope: effectiveGoogleBiddingScope,
                ...(effectiveGoogleBiddingScope === "PORTFOLIO"
                  ? {
                    service: "BiddingStrategyService / CampaignService",
                    resource: "BiddingStrategy",
                    strategyResourceName:
                      googlePortfolioStrategyResourceName.trim(),
                    campaignField: "Campaign.bidding_strategy",
                    instruction:
                      "Verify customer ownership and campaign/bidding-scheme compatibility, then reference the existing portfolio strategy. If creating a new strategy, use BiddingStrategyService.MutateBiddingStrategies first.",
                  }
                  : {
                    service:
                      "CampaignService.MutateCampaigns or GoogleAdsService.Mutate",
                    resource: "Campaign.campaign_bidding_strategy union",
                    strategy: effectiveGoogleBiddingStrategy,
                    instruction:
                      "Map the strategy to the matching typed union field (for example maximize_conversions, maximize_conversion_value, target_spend, target_impression_share, manual_cpc, manual_cpm, target_cpm or percent_cpc); do not send the builder label as a literal API field.",
                  }),
                ...(["SEARCH", "PERFORMANCE_MAX"].includes(
                  googleCampaignType,
                ) &&
                  effectiveGooglePerformanceGoal === "CONVERSIONS" &&
                  googleTargetCpa && {
                  targetCpaAmount: Number(googleTargetCpa),
                  apiField: "maximize_conversions.target_cpa_micros",
                }),
                ...(effectiveGooglePerformanceGoal === "CONVERSION_VALUE" &&
                  googleTargetRoas && {
                  targetRoas: Number(googleTargetRoas),
                  apiField: "maximize_conversion_value.target_roas",
                }),
                manualBidPlacement:
                  effectiveGoogleBiddingMode === "MANUAL_CPC" ||
                    effectiveGoogleBiddingMode === "MANUAL_CPM"
                    ? "AdGroup.cpc_bid_micros or AdGroup.cpm_bid_micros, as supported by the selected campaign type"
                    : null,
              },
              ...(googleStartDate && {
                startDate: googleStartDate.replaceAll("-", ""),
              }),
              ...(googleEndDate && {
                endDate: googleEndDate.replaceAll("-", ""),
              }),
              ...(googleCampaignType === "DEMAND_GEN"
                ? {
                  campaignCriteria: {
                    locationResourceNames: [],
                    languageResourceNames: [],
                  },
                  adGroupCriteria: {
                    locationResourceNames: geoResources,
                    languageResourceNames: [],
                    apiMapping:
                      "Demand Gen language criteria belong at Ad Group level by default; they remain unconfigured until the Demand Gen execution flow is connected.",
                  },
                }
                : {
                  campaignCriteria: {
                    locationResourceNames: geoResources,
                    locationTargets: googleLocationTargets,
                    proximities: googleProximityTargets,
                    ...(supportsGoogleLanguageTargeting
                      ? { languageResourceNames: languageResources }
                      : {}),
                  },
                }),
              budgetCurrency: selectedCurrency(connections.googleAds),
              ...(["PERFORMANCE_MAX", "DEMAND_GEN", "APP"].includes(
                googleCampaignType,
              ) && {
                campaignBudgetSettings: {
                  explicitlyShared: false,
                  note: "Create a dedicated CampaignBudget; these campaign workflows do not use a shared campaign budget.",
                },
              }),
              contains_eu_political_advertising: googleEuPoliticalStatus,
              status: "PAUSED",
            },
            ...(googleCampaignType === "PERFORMANCE_MAX"
              ? {
                brandGuidelinesEnabled: pmaxBrandGuidelinesEnabled,
                assetGroup: {
                  name: pmaxAssetGroupName.trim(),
                  final_urls: [pmaxFinalUrl.trim() || websiteUrl.trim()],
                  textAssets: {
                    headlines: pmaxHeadlines
                      .split("\n")
                      .map((item) => item.trim())
                      .filter(Boolean),
                    longHeadlines: pmaxLongHeadline
                      .split("\n")
                      .map((item) => item.trim())
                      .filter(Boolean),
                    descriptions: pmaxDescriptions
                      .split("\n")
                      .map((item) => item.trim())
                      .filter(Boolean),
                    businessName: pmaxBusinessName.trim(),
                  },
                  assetAssignments: assetLibrary
                    .filter((asset) =>
                      attachedCreativeAssetIds.includes(asset.id),
                    )
                    .map((asset) => ({
                      assetId: asset.id,
                      assignment: campaignAssetAssignments[asset.id],
                    }))
                    .filter(
                      (entry) =>
                        entry.assignment?.platform === "googleAds" &&
                        entry.assignment.capabilityId ===
                        "google-performance-max-asset-group",
                    ),
                  youtubeVideoIds: pmaxYoutubeVideoIds
                    .split(/[\n,]+/)
                    .map((item) => item.trim())
                    .filter(Boolean),
                  ...(pmaxSearchThemes.trim() && {
                    searchThemes: pmaxSearchThemes
                      .split("\n")
                      .map((item) => item.trim())
                      .filter(Boolean),
                  }),
                  ...(pmaxAudienceResourceNames.trim() && {
                    audienceSignals: {
                      audienceResourceNames: pmaxAudienceResourceNames
                        .split(/[\n,]+/)
                        .map((item) => item.trim())
                        .filter(Boolean),
                      apiMapping:
                        "Create one AssetGroupSignal.audience operation per Audience resource name. A Google Audience can contain user-list segments and other dimensions.",
                    },
                  }),
                  status: "PAUSED",
                  note: "Resolve owner-scoped Asset Library IDs, prepare role-specific derivatives, upload them to the selected Google Ads customer, then atomically create the Asset Group and its required AssetGroupAsset links. When brand guidelines are enabled, link Business Name and Logo at campaign creation instead of the Asset Group.",
                },
              }
              : {
                adGroup: {
                  name:
                    googleCampaignType === "HOTEL"
                      ? googleHotelAdGroupName.trim()
                      : googleAdGroupName.trim(),
                  status: "PAUSED",
                  ...(googleCampaignType === "APP" &&
                    googleAppSubtype === "APP_CAMPAIGN_FOR_ENGAGEMENT" && {
                    audienceSetting: { useAudienceGrouped: true },
                    audienceCriteria: [
                      {
                        type: "AUDIENCE",
                        audienceResourceName:
                          googleAppEngagementAudienceResource.trim(),
                        apiMapping:
                          "Create AdGroupCriterion.audience.audience with AudienceInfo; enable AdGroup.audience_setting.use_audience_grouped=true. The Audience should include eligible app-user segments.",
                      },
                    ],
                  }),
                  ...(googleCampaignType === "SHOPPING" && {
                    type: "SHOPPING_PRODUCT_ADS",
                    productListingGroup: {
                      partitionType: googleShoppingProductGroupType,
                      value: googleShoppingProductGroupValue.trim() || null,
                      note: "Build a root listing group and valid subdivision/unit tree with AdGroupCriterion resources before creating the product ad.",
                    },
                  }),
                  ...(googleCampaignType === "HOTEL" && {
                    ad_group_type: "HOTEL_ADS",
                    hotelListingGroups: {
                      selection: googleHotelListingMode,
                      propertyIds:
                        googleHotelListingMode === "SELECTED_HOTELS"
                          ? googleHotelPropertyIds
                            .split(/[\n,]+/)
                            .map((item) => item.trim())
                            .filter(Boolean)
                          : [],
                    },
                  }),
                  ...(["SEARCH", "DISPLAY", "SHOPPING"].includes(
                    googleCampaignType,
                  ) &&
                    googleAdGroupUserLists.trim() && {
                    audienceCriteria: googleAdGroupUserLists
                      .split(/[\n,]+/)
                      .map((item) => item.trim())
                      .filter(Boolean)
                      .map((resourceName) => ({
                        type: "USER_LIST",
                        userListResourceName: resourceName,
                        apiMapping:
                          "Create AdGroupCriterion.user_list.user_list for each selected audience.",
                      })),
                  }),
                  ...(googleCampaignType === "DEMAND_GEN" &&
                    googleDemandGenAudienceResources.trim() && {
                    audienceCriteria: googleDemandGenAudienceResources
                      .split(/[\n,]+/)
                      .map((item) => item.trim())
                      .filter(Boolean)
                      .map((resourceName) => ({
                        type: "AUDIENCE",
                        audienceResourceName: resourceName,
                        apiMapping:
                          "Create AdGroupCriterion.audience.audience with AudienceInfo; set AdGroup.audience_setting.use_audience_grouped=true before adding criteria.",
                      })),
                  }),
                  ...(googleCampaignType === "SEARCH" && {
                    keywords: googleKeywordLines
                      .split("\n")
                      .map((item) => item.trim())
                      .filter(Boolean)
                      .map((text) => ({
                        text,
                        matchType: googleKeywordMatchType,
                        negative: false,
                      })),
                    negativeKeywords: googleNegativeKeywordLines
                      .split("\n")
                      .map((item) => item.trim())
                      .filter(Boolean)
                      .map((text) => ({
                        text,
                        matchType: googleKeywordMatchType,
                        negative: true,
                      })),
                    keywordApiMapping:
                      "Create positive and negative AdGroupCriterion resources separately; use keyword.match_type and negative=true on the criterion.",
                    ...(effectiveGoogleBiddingMode === "MANUAL_CPC" && {
                      defaultCpcBidAmount: Number(googleDefaultCpcBid),
                    }),
                  }),
                  ...(googleCampaignType === "DISPLAY" &&
                    effectiveGoogleBiddingMode === "MANUAL_CPC" && {
                    defaultCpcBidAmount: Number(googleDefaultCpcBid),
                  }),
                  ...(googleCampaignType === "DISPLAY" &&
                    effectiveGoogleBiddingMode === "MANUAL_CPM" && {
                    defaultCpmBidAmount: Number(googleDefaultCpcBid),
                  }),
                  ...(googleCampaignType === "DEMAND_GEN" && {
                    ...(googleDemandGenAudienceResources.trim() && {
                      audienceSetting: { useAudienceGrouped: true },
                    }),
                    demand_gen_ad_group_settings: {
                      channel_controls: {
                        selected_channels: demandGenChannels,
                      },
                    },
                    ...(googleDemandGenFormat === "PRODUCT_FEED" && {
                      productListingGroup: {
                        selection: googleDemandGenProductGroupMode,
                        note: "Create a ListingGroupInfo root UNIT or SUBDIVISION tree through AdGroupCriterionService; start with all-products root when no split is requested.",
                      },
                    }),
                  }),
                },
              }),
            ...(googleCampaignType === "SHOPPING" && {
              ad: {
                name: `${googleAdGroupName.trim()} - Shopping Product Ad`,
                type: "SHOPPING_PRODUCT_AD",
                status: "PAUSED",
                apiResourceMapping:
                  "Create AdGroupAd.ad.shopping_product_ad after creating the Shopping Ad Group and its product listing group criteria.",
              },
            }),
            ...(googleCampaignType === "HOTEL" && {
              ad: {
                name: `${googleHotelAdGroupName.trim()} - Hotel Ad`,
                type: "HOTEL_AD",
                status: "PAUSED",
                apiResourceMapping:
                  "Create AdGroupAd.ad.hotel_ad with HotelAdInfo; Hotel listing group criteria are separate AdGroupCriterion resources.",
              },
            }),
            ...(googleCampaignType === "SEARCH" && {
              ad: {
                name: `${googleAdGroupName.trim()} - Responsive Search Ad`,
                type: "RESPONSIVE_SEARCH_AD",
                finalUrls: [googleSearchFinalUrl.trim() || websiteUrl.trim()],
                responsiveSearchAd: {
                  headlines: googleSearchHeadlines
                    .split("\n")
                    .map((item) => item.trim())
                    .filter(Boolean)
                    .map((text) => ({ text })),
                  descriptions: googleSearchDescriptions
                    .split("\n")
                    .map((item) => item.trim())
                    .filter(Boolean)
                    .map((text) => ({ text })),
                  ...(googleSearchPath1.trim() && {
                    path1: googleSearchPath1.trim(),
                  }),
                  ...(googleSearchPath2.trim() && {
                    path2: googleSearchPath2.trim(),
                  }),
                },
                status: "PAUSED",
                note: "Normalized responsive-search-ad draft; backend maps this to AdGroupAd and Ad.responsive_search_ad.",
              },
            }),
            ...(googleCampaignType === "DISPLAY" && {
              adCreativeDraft: {
                format: "RESPONSIVE_DISPLAY_AD",
                finalUrl: googleDisplayFinalUrl.trim() || websiteUrl.trim(),
                headlines: googleDisplayHeadlines
                  .split("\n")
                  .map((item) => item.trim())
                  .filter(Boolean),
                longHeadline: googleDisplayLongHeadline.trim(),
                descriptions: googleDisplayDescriptions
                  .split("\n")
                  .map((item) => item.trim())
                  .filter(Boolean),
                businessName: googleDisplayBusinessName.trim(),
                imageAssets: {
                  landscapeImageUrl: googleDisplayImageUrl.trim(),
                  squareImageUrl: googleDisplaySquareImageUrl.trim(),
                },
                status: "PAUSED",
                apiResourceMapping:
                  "AdGroupAd.ad.responsive_display_ad; upload and reference Google Asset resources.",
              },
            }),
            ...(googleCampaignType === "DEMAND_GEN" && {
              adCreativeDraft: {
                format: googleDemandGenFormat,
                finalUrl: googleDisplayFinalUrl.trim() || websiteUrl.trim(),
                businessName: googleDisplayBusinessName.trim(),
                ...(googleDemandGenFormat === "MULTI_ASSET" && {
                  headlines: googleDisplayHeadlines
                    .split("\n")
                    .map((item) => item.trim())
                    .filter(Boolean),
                  descriptions: googleDisplayDescriptions
                    .split("\n")
                    .map((item) => item.trim())
                    .filter(Boolean),
                  imageUrl: googleDisplayImageUrl.trim(),
                }),
                ...(googleDemandGenFormat === "PRODUCT_FEED" && {
                  productAd: {
                    headline: googleDemandGenProductHeadline.trim(),
                    description: googleDemandGenProductDescription.trim(),
                    logoImageUrl: googleDemandGenProductLogoUrl.trim(),
                  },
                  merchantCenterId: googleMerchantCenterId.trim(),
                  feedLabel: googleShoppingFeedLabel.trim() || null,
                  productListingSelection: googleDemandGenProductGroupMode,
                }),
                ...(googleDemandGenFormat === "VIDEO_RESPONSIVE" && {
                  youtubeVideoIds: googleDemandGenVideoIds
                    .split(/[\n,]+/)
                    .map((item) => item.trim())
                    .filter(Boolean),
                  logoImageUrl: googleDemandGenLogoUrl.trim(),
                  headlines: googleDisplayHeadlines
                    .split("\n")
                    .map((item) => item.trim())
                    .filter(Boolean),
                  descriptions: googleDisplayDescriptions
                    .split("\n")
                    .map((item) => item.trim())
                    .filter(Boolean),
                }),
                ...(googleDemandGenFormat === "CAROUSEL" && {
                  cards: googleDemandGenCarouselCards
                    .split("\n")
                    .map((row) => row.trim())
                    .filter(Boolean)
                    .map((row) => {
                      const [headline, imageUrl, finalUrl] = row
                        .split("|")
                        .map((v) => v.trim());
                      return { headline, imageUrl, finalUrl };
                    }),
                  headline: googleDisplayHeadlines
                    .split("\n")
                    .map((item) => item.trim())
                    .find(Boolean) ?? "",
                  description: googleDisplayDescriptions
                    .split("\n")
                    .map((item) => item.trim())
                    .find(Boolean) ?? "",
                }),
                status: "PAUSED",
                apiResourceMapping:
                  "Create DemandGenMultiAssetAdInfo, DemandGenVideoResponsiveAdInfo, DemandGenCarouselAdInfo, or DemandGenProductAdInfo. Product-feed campaigns also require linked ShoppingSetting and AdGroupCriterion listing groups. Upload/link Google Asset resources before AdGroupAd creation.",
              },
            }),
            ...(googleCampaignType === "APP" && {
              ad: {
                type:
                  googleAppSubtype === "APP_CAMPAIGN_FOR_ENGAGEMENT"
                    ? "APP_ENGAGEMENT_AD"
                    : googleAppSubtype === "APP_CAMPAIGN_FOR_PRE_REGISTRATION"
                      ? "APP_PRE_REGISTRATION_AD"
                      : "APP_AD",
                headlines: googleAppHeadlines
                  .split("\n")
                  .map((item) => item.trim())
                  .filter(Boolean),
                descriptions: googleAppDescriptions
                  .split("\n")
                  .map((item) => item.trim())
                  .filter(Boolean),
                imageUrls: googleAppImageUrls
                  .split(/[\n,]+/)
                  .map((item) => item.trim())
                  .filter(Boolean),
                youtubeVideoIds: googleAppYoutubeVideoIds
                  .split(/[\n,]+/)
                  .map((item) => item.trim())
                  .filter(Boolean),
                status: "PAUSED",
                apiResourceMapping:
                  "Map subtype to AppAdInfo, AppEngagementAdInfo or AppPreRegistrationAdInfo. Non-text media must already exist as Google Asset resources.",
              },
            }),
          },
        }),
        ...(selectedPlatforms.includes("metaAds") && {
          metaAds: {
            accountId: connections.metaAds.selectedAccountId,
            // AdSyntra-only measurement metadata lets the backend verify that
            // a selected Custom Conversion belongs to the chosen Pixel and
            // Meta Ad Account. It is not sent as a raw Graph API field.
            conversionMeasurement: {
              pixelId: metaPixelId.trim() || null,
              standardEvent: metaConversionEvent.trim() || null,
              customConversionId: metaCustomConversionId.trim() || null,
              mode: metaCustomConversionId.trim()
                ? "CUSTOM_CONVERSION"
                : metaPixelId.trim()
                  ? "PIXEL_EVENT"
                  : "NONE",
            },
            campaign: {
              name: campaignName.trim(),
              status: "PAUSED",
              objective: metaObjectiveMap[objective],
              buying_type: effectiveMetaBuyingType,
              special_ad_categories: metaSpecialAdCategories,
              ...(metaSpecialAdCategories.length > 0 && {
                special_ad_category_country: normalizeMetaCountryCodes(metaCountries),
              }),
              budgetLevel: metaBudgetLevel,
              ...(metaBudgetLevel === "AD_SET" && {
                is_adset_budget_sharing_enabled:
                  metaIsAdsetBudgetSharingEnabled,
              }),
              ...(metaBudgetLevel === "CAMPAIGN" &&
                metaBudgetMode === "DAILY" && {
                dailyBudgetAmount: Number(metaDailyBudget),
                bid_strategy: metaBidStrategy,
              }),
              ...(metaBudgetLevel === "CAMPAIGN" &&
                metaBudgetMode === "LIFETIME" && {
                lifetimeBudgetAmount: Number(metaLifetimeBudget),
                bid_strategy: metaBidStrategy,
              }),
              budgetCurrency: selectedCurrency(connections.metaAds),
              budgetApiMapping: {
                resourceOwner:
                  metaBudgetLevel === "CAMPAIGN"
                    ? "Campaign (CBO)"
                    : "Ad Set (ABO)",
                apiField:
                  metaBudgetMode === "DAILY"
                    ? "daily_budget"
                    : "lifetime_budget",
                amountConversion:
                  "Convert the entered account-currency amount to the currency's smallest unit using currency metadata; do not hardcode a ×100 conversion for every currency.",
                mutualExclusion:
                  "Campaign-level and Ad Set-level budgets must never be sent together for this setup.",
                campaignCreate:
                  metaBudgetLevel === "CAMPAIGN"
                    ? "Include budget field on Campaign create."
                    : "Omit budget fields from Campaign create.",
                adSetCreate:
                  metaBudgetLevel === "AD_SET"
                    ? "Include budget field on Ad Set create."
                    : "Omit budget fields from Ad Set create.",
              },
              biddingApiMapping: {
                strategy: metaBidStrategy,
                strategyOwner:
                  metaBudgetLevel === "CAMPAIGN"
                    ? "Campaign (CBO)"
                    : "Ad Set (ABO)",
                apiField: "bid_strategy",
                bidAmountField: [
                  "LOWEST_COST_WITH_BID_CAP",
                  "COST_CAP",
                ].includes(metaBidStrategy)
                  ? "bid_amount"
                  : null,
                roasConstraintField:
                  metaBidStrategy === "LOWEST_COST_WITH_MIN_ROAS"
                    ? "bid_constraints.roas_average_floor"
                    : null,
                bidAmountConversion:
                  "Convert bid_amount to the ad account currency smallest unit using currency metadata.",
                alwaysOnAdSetFields: ["optimization_goal", "billing_event"],
                note: "The adapter must confirm bid strategy and bid/ROAS constraint support for the selected objective, budget owner and Graph API version.",
              },
            },
            adSet: {
              name: metaAdSetName.trim(),
              campaignLink:
                "Backend supplies the newly created campaign_id returned by the Campaign create call.",
              status: "PAUSED",
              optimization_goal: effectiveMetaOptimizationGoal,
              billing_event: effectiveMetaBillingEvent,
              bidStrategyPlacement:
                metaBudgetLevel === "CAMPAIGN" ? "CAMPAIGN" : "AD_SET",
              scheduleMapping:
                "Meta start_time and end_time belong to the Ad Set, including when the budget is at Campaign level.",
              targeting: {
                ...(metaDestinationType === "APP" && metaAppStoreIdentity.valid && {
                  device_platforms: ["mobile"],
                  user_os: [metaAppStoreIdentity.platform],
                }),
                geo_locations: executionGeoLocations,
                ...(Object.keys(executionExcludedGeoLocations).length > 0 && {
                  excluded_geo_locations: executionExcludedGeoLocations,
                }),
                ...(!metaHasRestrictedAudienceSpecialCategory && {
                  age_min: Number(metaAgeMin),
                  age_max: Number(metaAgeMax),
                  ...(metaGender !== "ALL" && {
                    genders: [metaGender === "MEN" ? 1 : 2],
                  }),
                }),
                ...(!metaHasRestrictedAudienceSpecialCategory && metaAudienceInterestIds.trim() && {
                  flexible_spec: [
                    {
                      interests: interests
                        .map((int) => ({ id: int.id, name: int.name })),
                    },
                  ],
                }),
                ...(metaIncludedCustomAudienceIds.trim() && {
                  custom_audiences: metaIncludedCustomAudienceIds
                    .split(/[\n,]+/)
                    .map((id) => ({ id: id.trim() })),
                }),
                ...(metaExcludedCustomAudienceIds.trim() && {
                  excluded_custom_audiences: metaExcludedCustomAudienceIds
                    .split(/[\n,]+/)
                    .map((id) => ({ id: id.trim() })),
                }),
                ...(metaPlacementMode === "MANUAL"
                  ? {
                    publisher_platforms: metaPublisherPlatforms,
                    ...(metaPublisherPlatforms.includes("facebook") && {
                      facebook_positions: metaFacebookPositions,
                    }),
                    ...(metaPublisherPlatforms.includes("instagram") && {
                      instagram_positions: metaInstagramPositions,
                    }),
                    ...(metaPublisherPlatforms.includes("messenger") && {
                      messenger_positions: metaMessengerPositions,
                    }),
                    ...(metaPublisherPlatforms.includes(
                      "audience_network",
                    ) && {
                      audience_network_positions:
                        metaAudienceNetworkPositions,
                    }),
                  }
                  : {
                    placementMode: "AUTOMATIC",
                    adapterInstruction:
                      "Omit publisher_platforms and all placement position arrays for automatic placements. Advantage+ Audience is a separate feature and is not enabled by this selection.",
                  }),
              },
              ...(metaBudgetLevel === "AD_SET" &&
                metaBudgetMode === "DAILY" && {
                dailyBudgetAmount: Number(metaDailyBudget),
                bid_strategy: metaBidStrategy,
              }),
              ...(metaBudgetLevel === "AD_SET" &&
                metaBudgetMode === "LIFETIME" && {
                lifetimeBudgetAmount: Number(metaLifetimeBudget),
                bid_strategy: metaBidStrategy,
              }),
              ...(metaStartTime &&
                metaEndTime && {
                start_time: new Date(metaStartTime).toISOString(),
                end_time: new Date(metaEndTime).toISOString(),
              }),
              ...(["LOWEST_COST_WITH_BID_CAP", "COST_CAP"].includes(
                metaBidStrategy,
              ) && {
                bidAmountInput: Number(metaBidAmount),
              }),
              ...(metaBidStrategy === "LOWEST_COST_WITH_MIN_ROAS" && {
                bid_constraints: {
                  roas_average_floor: Math.round(
                    Number(metaMinimumRoas) * 10000,
                  ),
                },
              }),
              ...(metaDestinationType === "APP" && metaAppStoreIdentity.valid && {
                promoted_object: {
                  application_id: metaAppId.trim(),
                  object_store_url: metaAppStoreIdentity.url,
                },
              }),
              ...(metaDestinationType === "INSTANT_FORM" && {
                promoted_object: {
                  page_id: metaPageId.trim(),
                },
              }),
              ...(metaDestinationType === "WEBSITE" &&
                (metaCustomConversionId.trim() ||
                  metaPixelId.trim()) && {
                promoted_object: metaCustomConversionId.trim()
                  ? {
                    custom_conversion_id:
                      metaCustomConversionId.trim(),
                  }
                  : {
                    pixel_id: metaPixelId.trim(),
                    ...(metaConversionEvent.trim() && {
                      custom_event_type: metaConversionEvent.trim(),
                    }),
                  },
              }),
            },
            ad: {
              name: `${metaAdSetName.trim()} - Ad`,
              status: "PAUSED",
              creativeDraft: {
                format: metaCreativeFormat,
                pageId: metaPageId.trim(),
                ...(metaInstagramActorId.trim() && {
                  instagramActorId: metaInstagramActorId.trim(),
                }),
                primaryText: metaPrimaryText.trim(),
                headline: metaAdHeadline.trim(),
                description: metaAdDescription.trim() || null,
                ...(metaCreativeFormat === "SINGLE_IMAGE" && {
                  imageUrl: metaCreativeImageUrl.trim(),
                }),
                ...(metaCreativeFormat === "CAROUSEL" && {
                  cards: metaCarouselCardAssets.map((card, index) => ({
                    assetId: card.assetId,
                    headline: card.headline.trim(),
                    position: index + 1,
                    destinationUrl: metaDestinationUrl.trim() || websiteUrl.trim(),
                  })),
                }),
                destination: {
                  type: metaDestinationType,
                  ...(metaDestinationType === "WEBSITE" && {
                    url: metaDestinationUrl.trim() || websiteUrl.trim(),
                  }),
                  ...(metaDestinationType === "INSTANT_FORM" && {
                    instantFormId: metaInstantFormId.trim(),
                  }),
                  ...(metaDestinationType === "MESSAGING" && {
                    messagingType: metaMessagingType,
                    messagingDestinationId: metaMessagingDestinationId.trim(),
                  }),
                  ...(metaDestinationType === "APP" && metaAppStoreIdentity.valid && {
                    appId: metaAppId.trim(),
                    appStorePlatform: metaAppStoreIdentity.platform,
                    appStoreUrl: metaAppStoreIdentity.url,
                    storeListingId: metaAppStoreIdentity.storeListingId,
                  }),
                },
                callToAction: metaDestinationType === "APP"
                  ? "INSTALL_MOBILE_APP"
                  : metaCallToAction,
                apiResourceMapping:
                  "Upload image/video assets first; create AdCreative with object_story_spec or video_data and then create Ad using creative_id. For lead forms, resolve the Page-owned lead_gen_form_id; for messaging, build the eligible Messenger/Instagram/WhatsApp destination spec; for App Install, use the selected App ID, matching store URL, APP_STORE destination, mobile OS targeting and INSTALL_MOBILE_APP CTA.",
              },
              note: "creativeDraft is a normalized builder object, not a direct Meta Graph API field. Backend sequence: upload media to the Ad Account; create AdCreative with object_story_spec/link_data, video_data or carousel child attachments as appropriate; then create Ad using the returned creative_id and Ad Set ID.",
            },
          },
        }),
      },
      apiExecutionPlan: {
        googleAds: selectedPlatforms.includes("googleAds")
          ? {
            budget: {
              create:
                "CampaignBudgetService.MutateCampaignBudgets (or GoogleAdsService.Mutate with temporary resource IDs for an atomic budget + campaign create)",
              update:
                "CampaignBudgetService.MutateCampaignBudgets using the existing campaign_budget resource name; update the budget rather than replacing it where possible.",
              read: "GAQL campaign_budget query through GoogleAdsService.Search / SearchStream; join campaigns by campaign_budget resource name.",
              currentConfiguration:
                effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL"
                  ? "CUSTOM_PERIOD + total_amount_micros"
                  : "DAILY + amount_micros",
            },
            bidding: {
              standard:
                "CampaignService.MutateCampaigns: set the Campaign.campaign_bidding_strategy union with one supported typed scheme.",
              portfolio:
                "BiddingStrategyService.MutateBiddingStrategies to create/update portfolio resources; Campaign.bidding_strategy references the portfolio resource name.",
              validation:
                "Check campaign type, strategy scheme, conversion tracking, target values, account currency and any campaign-specific restrictions before mutation.",
            },
            dependencyOrder: [
              "Validate account customer ID, currency, campaign type and bidding compatibility",
              "Create or resolve CampaignBudget resource",
              "Create Campaign with campaign_budget and campaign_bidding_strategy",
              "Create campaign-specific Ad Group / Asset Group and child resources",
              "Read back resource IDs and budget/bidding configuration",
            ],
            failureHandling:
              "For tightly dependent resources, use GoogleAdsService.Mutate with temporary resource names and atomic execution; do not enable partial_failure for dependent operations that reference temporary IDs. Use partial_failure only for independent operations and only where the specific method supports it. If a separate budget call succeeds but campaign creation fails, retain and reconcile/reuse or clean up the orphaned budget.",
          }
          : null,
        metaAds: selectedPlatforms.includes("metaAds")
          ? {
            budgetOwner:
              metaBudgetLevel === "CAMPAIGN"
                ? "Campaign (CBO)"
                : "Ad Set (ABO)",
            create: [
              metaBudgetLevel === "CAMPAIGN"
                ? "POST /act_{ad_account_id}/campaigns with daily_budget or lifetime_budget plus bid_strategy when supported"
                : "POST /act_{ad_account_id}/campaigns without budget fields",
              metaBudgetLevel === "AD_SET"
                ? "POST /act_{ad_account_id}/adsets with daily_budget or lifetime_budget plus bid_strategy"
                : "POST /act_{ad_account_id}/adsets with optimization_goal, billing_event, targeting and schedule; omit Ad Set budget and campaign-level bid strategy stays on Campaign",
            ],
            update:
              metaBudgetLevel === "CAMPAIGN"
                ? "PATCH /{campaign_id} for campaign-level daily_budget / lifetime_budget and applicable bid strategy"
                : "PATCH /{adset_id} for Ad Set daily_budget / lifetime_budget and applicable bid strategy",
            read: "Read Campaign / Ad Set budget_remaining and budget fields; use Insights for spend and delivery metrics.",
            amountConversion:
              "Convert human amounts to the ad account currency's smallest unit using currency metadata; do not assume every currency has two decimal places.",
            alwaysAdSetFields: [
              "optimization_goal",
              "billing_event",
              "targeting",
              "start_time / end_time when supplied",
            ],
            validation:
              "Never send campaign-level and Ad Set-level budgets together. Enforce lifetime-budget schedule rules, objective/optimization/billing compatibility, bid strategy requirements and bid amount / ROAS constraints.",
            dependencyOrder: [
              "Validate account currency and objective",
              "Create Campaign (include budget and bid strategy only for CBO)",
              "Create Ad Set (include budget and bid strategy only for ABO; always include optimization_goal and billing_event)",
              "Create AdCreative and Ad",
              "Read back campaign/ad set budget and delivery status",
            ],
          }
          : null,
      },
      launch: {
        initialStatus: "PAUSED",
      },
    };

    setDemoJob(null);
    setSavedDraft(null);
    const campaignAssetReferences = assetLibrary
      .filter((asset) => attachedCreativeAssetIds.includes(asset.id))
      .map((asset) => {
        const intendedPlatforms = getCampaignAssetIntendedPlatforms(asset);
        const campaignCreativeTarget = campaignAssetAssignments[asset.id];
        return {
          assetId: asset.id,
          name: asset.name,
          kind: asset.kind,
          sourceUrl: asset.url || null,
          contentUrl: asset.contentUrl || null,
          storageReference: asset.contentUrl
            ? "ADSYNTRA_PRIVATE_STORAGE"
            : "EXTERNAL_OR_PROVIDER_MEDIA",
          source: asset.origin || "MANUAL",
          prompt: asset.prompt || null,
          textContent: asset.textContent || null,
          aspectRatio: asset.aspectRatio || null,
          intendedPlatforms,
          approvalStatus: "APPROVED_BY_CAMPAIGN_USER",
          providerUploadRequired:
            asset.kind !== "TEXT" && Boolean(asset.contentUrl),
          ...(campaignCreativeTarget &&
            intendedPlatforms.includes(campaignCreativeTarget.platform)
            ? { campaignCreativeTarget }
            : {}),
          note: asset.contentUrl
            ? "Private AdSyntra media must be uploaded to the selected provider before ad creation."
            : "Verify the external/provider media reference before ad creation.",
        };
      })
      .filter((assetReference) => assetReference.intendedPlatforms.length > 0);
    const campaignRequestProviders = { ...executionPayload.providers };
    if (templateCampaignHierarchy?.campaign.googleAds && campaignRequestProviders.googleAds) {
      campaignRequestProviders.googleAds = {
        ...campaignRequestProviders.googleAds,
        configuration: {
          ...campaignRequestProviders.googleAds.configuration,
          templateCreativeDrafts: {
            schemaVersion: "campaign-template-creative-drafts.v1",
            campaignName: templateCampaignHierarchy.campaign.name,
            hierarchy: templateCampaignHierarchy.campaign.googleAds,
            generatedCopies: generatedCapabilityCopies.filter((copy) => copy.platform === "googleAds"),
            adCopyDrafts: Object.fromEntries(Object.entries(templateAdCopyDrafts).filter(([targetId]) =>
              targetId.startsWith("GOOGLE_AD_GROUP:") || targetId.startsWith("GOOGLE_ASSET_GROUP:"),
            )),
            assetReferences: campaignAssetReferences.filter((asset) => asset.intendedPlatforms.includes("googleAds")),
          },
        },
      };
    }
    if (templateCampaignHierarchy?.campaign.metaAds && campaignRequestProviders.metaAds) {
      campaignRequestProviders.metaAds = {
        ...campaignRequestProviders.metaAds,
        configuration: {
          ...campaignRequestProviders.metaAds.configuration,
          templateCreativeDrafts: {
            schemaVersion: "campaign-template-creative-drafts.v1",
            campaignName: templateCampaignHierarchy.campaign.name,
            hierarchy: templateCampaignHierarchy.campaign.metaAds,
            generatedCopies: generatedCapabilityCopies.filter((copy) => copy.platform === "metaAds"),
            adCopyDrafts: Object.fromEntries(Object.entries(templateAdCopyDrafts).filter(([targetId]) => targetId.startsWith("META_AD_SET:"))),
            assetReferences: campaignAssetReferences.filter((asset) => asset.intendedPlatforms.includes("metaAds")),
          },
        },
      };
    }
    const campaignRequestPayload = {
      ...executionPayload,
      providers: campaignRequestProviders,
      creativeAssetReferences: campaignAssetReferences,
    };

    setPreparedPayload(JSON.stringify(payload, null, 2));
    setApiPayloadPreview(JSON.stringify(campaignRequestPayload, null, 2));
    resetPreflight();
    setCopyNotice("");
    setError("");
  };
  const runCampaignPreflight = async () => {
    if (!apiPayloadPreview) {
      setCampaignPreflightError("Prepare the unified campaign request before running preflight.");
      return;
    }
    if (!isLoaded || !isSignedIn) {
      setCampaignPreflightError("Please sign in before checking provider readiness.");
      return;
    }

    preflight.current?.abort();
    const controller = new AbortController();
    preflight.current = controller;
    const { signal } = controller;
    try {
      setCampaignPreflightLoading(true);
      setCampaignPreflightError("");
      setCampaignPreflightResponse(null);
      const token = await getToken();
      if (signal.aborted) return;
      if (!token) throw new Error("Unable to retrieve your authentication token. Please sign in again.");

      const response = await fetch(`${API_BASE_URL}/api/campaign-capabilities/preflight`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        signal,
        body: apiPayloadPreview,
        cache: "no-store",
      });
      const payload = await response.json().catch(() => null);
      if (signal.aborted) return;
      if (!response.ok || payload?.success !== true) {
        throw new Error(payload?.message || `Campaign preflight failed (${response.status}).`);
      }
      setCampaignPreflightResponse(payload);
    } catch (error) {
      if (signal.aborted) return;
      setCampaignPreflightError(
        error instanceof Error ? error.message : "Unable to verify provider compatibility and account readiness.",
      );
    } finally {
      if (!signal.aborted) setCampaignPreflightLoading(false);
    }
  };

  const submitCampaignRequest = async () => {
    if (!apiPayloadPreview) {
      setCampaignApiError(
        "Prepare the unified campaign request before submitting.",
      );
      return;
    }

    if (!isLoaded || !isSignedIn) {
      setCampaignApiError(
        "Please sign in before submitting the campaign request.",
      );
      return;
    }

    // Live Meta template execution requires a current, read-only preflight.
    // The API still repeats all account/Page/resource checks immediately before mutation.
    if (executionMode === "LIVE" && selectedPlatforms.includes("metaAds") && templateMetaLaunchEnabled) {
      const preflightProviders = Array.isArray(campaignPreflightResponse?.providers)
        ? campaignPreflightResponse.providers
        : [];
      const metaPreflight = preflightProviders.find((item: any) => item.provider === "metaAds");
      if (
        !metaPreflight ||
        ["blocked", "unverified"].includes(metaPreflight.status) ||
        metaPreflight.liveCreationAllowedByRegistry !== true
      ) {
        setCampaignApiError(
          "Run the read-only Meta preflight and resolve every blocked or unverified account, Page, permission, destination and Pixel/Form check before creating this campaign.",
        );
        return;
      }
    }

    // Explicit confirmation is required before any live provider mutation.
    if (executionMode === "LIVE") {
      const confirmed = window.confirm(
        [
          "You are about to create real advertising resources.",
          "",
          ...(isMetaCatalogLiveTest
            ? [
              "This controlled test creates a Meta Catalog Dynamic Product Ads Campaign, Ad Set, Creative and Ad in the selected Meta Ad Account.",
              "No Google Ads branch will be submitted.",
            ]
            : [`Selected provider branches: ${selectedPlatforms.map((provider) => provider === "googleAds" ? "Google Ads" : "Meta Ads").join(", ")}.`]),
          "All successfully created resources are intended to start PAUSED.",
          "",
          "A provider failure may happen after some parent resources have already been created.",
          "Inspect the result and provider accounts before retrying.",
          "",
          "Do you want to continue?",
        ].join("\n"),
      );

      if (!confirmed) return;
    }

    try {
      setCampaignSubmitting(true);
      setCampaignApiError("");
      setCampaignApiResponse(null);
      setMetaRetryResult(null);
      setMetaRetryNeedsAttention(false);

      const token = await getToken();

      if (!token) {
        throw new Error(
          "Unable to retrieve your authentication token. Please sign in again.",
        );
      }

      const response = await fetch(`${API_BASE_URL}/api/campaigns`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: apiPayloadPreview,
        cache: "no-store",
      });

      const responseData = await response.json().catch(() => null);

      setCampaignApiResponse(responseData);
      // Refresh the listing because the request may have created parent
      // resources even when a later provider step failed.
      if (responseData) setCampaignListRefresh((value) => value + 1);

      if (!response.ok || responseData?.success === false) {
        throw new Error(
          responseData?.message ||
          `Campaign API request failed with status ${response.status}.`,
        );
      }
    } catch (err) {
      setCampaignApiError(
        err instanceof Error
          ? err.message
          : "Unable to submit the campaign request.",
      );
    } finally {
      setCampaignSubmitting(false);
    }
  };
  const retryMetaCampaignStep = async (action: "ad-set" | "creative") => {
    const applicationCampaignId = String(liveApiResponse?.campaign?.id ?? "").trim();

    if (
      executionMode !== "LIVE" ||
      !/^[a-fA-F0-9]{24}$/.test(applicationCampaignId)
    ) {
      setCampaignApiError(
        "A saved AdSyntra campaign record is required to retry a partially created Meta campaign. Campaign-level rejections cannot use the resource retry endpoint.",
      );
      return;
    }

    const label = action === "ad-set" ? "Meta Ad Set" : "Meta Ad Creative";
    const confirmed = window.confirm(
      [
        `Retry the failed ${label} step?`,
        "",
        "This uses the existing saved Meta Campaign and reuses already-created resources. It does not submit Google Ads or create another Meta Campaign.",
        "",
        "Continue only after reviewing the failed step and confirming that the Meta account is still correct.",
      ].join("\n"),
    );
    if (!confirmed) return;

    const retryBody: Record<string, unknown> = {
      confirm: true,
      ...(action === "ad-set" && effectiveMetaOptimizationGoal === "LINK_CLICKS"
        ? { billing_event: "IMPRESSIONS" }
        : {}),
    };

    try {
      setCampaignSubmitting(true);
      setRetryingMetaAction(action);
      setCampaignApiError("");
      setMetaRetryResult(null);
      setMetaRetryNeedsAttention(false);

      const response = await fetch(
        `/api/campaigns/${encodeURIComponent(applicationCampaignId)}/meta/${action}/retry`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(retryBody),
          cache: "no-store",
        },
      );
      const responseData = await response.json().catch(() => null);
      const responseRoot = asObject(responseData);

      if (!response.ok || responseRoot.success !== true) {
        if (String(responseRoot.creationStatus ?? "").toLowerCase() === "needs_attention") {
          setMetaRetryNeedsAttention(true);
        }
        throw new Error(
          String(
            responseRoot.message ||
            `${label} retry failed with HTTP ${response.status}.`,
          ),
        );
      }

      const returnedProvider = asObject(responseRoot.provider);
      const resourceId = String(
        action === "ad-set"
          ? returnedProvider.adSetId ?? asObject(responseRoot.adSet).adSetId ?? ""
          : returnedProvider.creativeId ?? asObject(responseRoot.creative).creativeId ?? "",
      ).trim();
      if (!/^\d+$/.test(resourceId)) {
        throw new Error(
          `${label} retry returned success without a valid resource ID. Check the Meta account before retrying again.`,
        );
      }

      const resourceType = action === "ad-set" ? "adSet" : "creative";
      setCampaignApiResponse((current) => {
        const root = asObject(current);
        const providerResults = asObject(root.providers);
        const previousMetaResult = asObject(providerResults.metaAds);
        const previousResources = Array.isArray(previousMetaResult.partialResources)
          ? previousMetaResult.partialResources
          : [];
        const mergedResources = [
          ...previousResources.filter((item: unknown) => {
            const resource = asObject(item);
            const type = String(resource.resourceType ?? "").replace(/[\s_-]/g, "").toLowerCase();
            return !(type === resourceType.toLowerCase() && String(resource.resourceId ?? resource.id ?? "") === resourceId);
          }),
          { resourceType, resourceId, status: "created" },
        ];

        return {
          ...root,
          success: false,
          partialSuccess: true,
          providers: {
            ...providerResults,
            metaAds: {
              ...previousMetaResult,
              success: false,
              creationStatus: "partial",
              failedStep: null,
              error: null,
              partialResources: mergedResources,
              providerStatusCode: undefined,
              providerErrorDetails: undefined,
            },
          },
        } as LiveCampaignApiResponse;
      });

      setMetaRetryResult({
        action,
        message: String(
          responseRoot.message || `${label} was created under the existing Meta Campaign.`,
        ),
        resourceId,
      });
      setCampaignListRefresh((value) => value + 1);
    } catch (retryError) {
      setCampaignApiError(
        retryError instanceof Error
          ? retryError.message
          : `${label} retry failed.`,
      );
    } finally {
      setCampaignSubmitting(false);
      setRetryingMetaAction(null);
    }
  };

  const isRealMetaId = (value: string) => {
    const id = value.trim();
    return /^\d+$/.test(id) && !placeholderMetaIds.has(id);
  };

  const buildExecutionPayload = (): CampaignExecutionPayload => {
    if (!objective) {
      throw new Error("Select a campaign objective.");
    }

    const splitValues = (value: string) =>
      value
        .split(/[\n,]+/)
        .map((item) => item.trim())
        .filter(Boolean);

    const usesExampleDomain = (value: string) => {
      try {
        const hostname = new URL(value).hostname.toLowerCase();
        return hostname === "example.com" || hostname.endsWith(".example.com");
      } catch {
        return true;
      }
    };

    const realMetaIds = (value: string) =>
      splitValues(value).filter(isRealMetaId);

    const providers: CampaignExecutionPayload["providers"] = {};
    const buildGoogleDisplayProvider = () => {
      if (effectiveGoogleBudgetMode !== "DAILY") {
        throw new Error(
          "Google Display currently supports a daily budget in this campaign creation flow.",
        );
      }

      const accountId = connections.googleAds.selectedAccountId;

      if (!accountId) {
        throw new Error("Connect and select a Google Ads account.");
      }

      const displayFinalUrl = googleDisplayFinalUrl.trim() || websiteUrl.trim();

      // Validate final URL.
      try {
        const url = new URL(displayFinalUrl);

        if (!["https:", "http:"].includes(url.protocol)) {
          throw new Error();
        }
      } catch {
        throw new Error("Enter a valid Google Display final URL.");
      }

      // Validate creative text.
      const headlines = splitValues(googleDisplayHeadlines);
      const descriptions = splitValues(googleDisplayDescriptions);
      const longHeadline = googleDisplayLongHeadline.trim();
      const displayBusinessName = googleDisplayBusinessName.trim();

      if (
        headlines.length < 1 ||
        headlines.length > 5 ||
        !headlines.every((value) => value.length <= 30)
      ) {
        throw new Error(
          "Google Responsive Display Ads require 1–5 headlines, each up to 30 characters.",
        );
      }

      if (!longHeadline || longHeadline.length > 90) {
        throw new Error(
          "Google Display long headline is required and must not exceed 90 characters.",
        );
      }

      if (
        descriptions.length < 1 ||
        descriptions.length > 5 ||
        !descriptions.every((value) => value.length <= 90)
      ) {
        throw new Error(
          "Google Display requires 1–5 descriptions, each up to 90 characters.",
        );
      }

      if (!displayBusinessName || displayBusinessName.length > 25) {
        throw new Error(
          "Google Display business name is required and must not exceed 25 characters.",
        );
      }

      // A campaign-attached private Asset Library image is a valid image input
      // even though its content URL is authenticated and not a public HTTPS URL.
      // The backend resolves its Asset ID and uploads it to Google Ads during LIVE.
      const googleDisplayCapabilityId = "google-display-responsive-display";
      const landscapeRequirementId = "google-display-landscape-images";
      const squareRequirementId = "google-display-square-images";
      const isAttachedForRequirement = (
        asset: LibraryAsset,
        requirementId: string,
      ) =>
        attachedCreativeAssetIds.includes(asset.id) &&
        campaignAssetAssignments[asset.id]?.platform === "googleAds" &&
        campaignAssetAssignments[asset.id]?.capabilityId ===
        googleDisplayCapabilityId &&
        campaignAssetAssignments[asset.id]?.requirementId === requirementId;

      const landscapeAsset =
        assetLibrary.find((asset) =>
          isAttachedForRequirement(asset, landscapeRequirementId),
        ) ||
        assetLibrary.find(
          (asset) =>
            asset.url === googleDisplayImageUrl.trim() ||
            asset.contentUrl === googleDisplayImageUrl.trim(),
        );
      const squareAsset =
        assetLibrary.find((asset) =>
          isAttachedForRequirement(asset, squareRequirementId),
        ) ||
        assetLibrary.find(
          (asset) =>
            asset.url === googleDisplaySquareImageUrl.trim() ||
            asset.contentUrl === googleDisplaySquareImageUrl.trim(),
        );

      const landscapeImageUrl =
        googleDisplayImageUrl.trim() || landscapeAsset?.contentUrl || "";
      const squareImageUrl =
        googleDisplaySquareImageUrl.trim() || squareAsset?.contentUrl || "";

      const validateImageUrl = (value: string, label: string) => {
        try {
          const url = new URL(value);
          if (url.protocol !== "https:") throw new Error();
        } catch {
          throw new Error(`A valid HTTPS ${label} image URL is required.`);
        }
      };

      const hasUploadedLandscapeAsset = Boolean(googleDisplayLandscapeAssetResourceName.trim());
      const hasUploadedSquareAsset = Boolean(googleDisplaySquareAssetResourceName.trim());

      if (!landscapeAsset?.contentUrl && !hasUploadedLandscapeAsset) {
        validateImageUrl(landscapeImageUrl, "landscape");
      }
      if (!squareAsset?.contentUrl && !hasUploadedSquareAsset) {
        validateImageUrl(squareImageUrl, "square");
      }

      if (!landscapeImageUrl && !landscapeAsset?.contentUrl && !hasUploadedLandscapeAsset) {
        throw new Error(
          "Select a landscape image from the Asset Library or provide an HTTPS image URL.",
        );
      }
      if (!squareImageUrl && !squareAsset?.contentUrl && !hasUploadedSquareAsset) {
        throw new Error(
          "Select a square image from the Asset Library or provide an HTTPS image URL.",
        );
      }

      // Validate dimensions consistently with the server-side provider upload.
      const landscapeRatio = landscapeAsset
        ? getLibraryAssetAspectRatio(landscapeAsset)
        : null;
      const squareRatio = squareAsset
        ? getLibraryAssetAspectRatio(squareAsset)
        : null;

      if (landscapeRatio !== null && landscapeRatio < 1.2) {
        throw new Error(
          "Google Display landscape images must use a landscape aspect ratio (at least 1.2:1).",
        );
      }

      if (squareRatio !== null && (squareRatio < 0.9 || squareRatio > 1.1)) {
        throw new Error(
          "Google Display square images must use an approximately 1:1 aspect ratio.",
        );
      }

      // Normalize bidding strategy.
      const biddingStrategy =
        effectiveGoogleBiddingMode === "MANUAL_CPC" ||
          effectiveGoogleBiddingMode === "MANUAL_CPM"
          ? effectiveGoogleBiddingMode
          : effectiveGoogleBiddingStrategy === "TARGET_SPEND"
            ? "MAXIMIZE_CLICKS"
            : effectiveGoogleBiddingStrategy;

      const supportedStrategies = [
        "MANUAL_CPC",
        "MANUAL_CPM",
        "MAXIMIZE_CLICKS",
        "MAXIMIZE_CONVERSIONS",
        "MAXIMIZE_CONVERSION_VALUE",
        "TARGET_CPA",
        "TARGET_ROAS",
      ];

      if (!supportedStrategies.includes(biddingStrategy)) {
        throw new Error(
          `Bidding strategy ${biddingStrategy} is not supported for Google Display.`,
        );
      }

      if (effectiveGoogleBiddingScope === "PORTFOLIO") {
        throw new Error(
          "Portfolio bidding is not yet connected to the Google Display creation flow.",
        );
      }

      if (effectiveGooglePerformanceGoal === "IMPRESSION_SHARE") {
        throw new Error(
          "Impression Share bidding is not currently supported by the Google Display creation flow.",
        );
      }

      const biddingOptions = {
        ...(isPositiveAmount(googleTargetCpa) &&
          biddingStrategy === "TARGET_CPA" && {
          targetCpa: Number(googleTargetCpa),
        }),

        ...(isPositiveAmount(googleTargetRoas) &&
          biddingStrategy === "TARGET_ROAS" && {
          targetRoas: Number(googleTargetRoas),
        }),
      };

      // Validate manual bids.
      const adGroupBids: Record<string, number> = {};

      if (
        effectiveGoogleBiddingMode === "MANUAL_CPC" ||
        effectiveGoogleBiddingMode === "MANUAL_CPM"
      ) {
        if (!isPositiveAmount(googleDefaultCpcBid)) {
          throw new Error("Enter a valid positive manual Display bid amount.");
        }

        if (effectiveGoogleBiddingMode === "MANUAL_CPC") {
          adGroupBids.defaultCpcBidAmount = Number(googleDefaultCpcBid);
        }

        if (effectiveGoogleBiddingMode === "MANUAL_CPM") {
          adGroupBids.defaultCpmBidAmount = Number(googleDefaultCpcBid);
        }
      }

      // Normalize Google campaign dates.
      const normalizeGoogleDate = (
        value: string,
        label: string,
      ): string | undefined => {
        if (!value.trim()) return undefined;

        const normalized = value.trim().replaceAll("-", "");

        if (!/^\d{8}$/.test(normalized)) {
          throw new Error(`Invalid Google campaign ${label}.`);
        }

        const year = Number(normalized.slice(0, 4));
        const month = Number(normalized.slice(4, 6));
        const day = Number(normalized.slice(6, 8));

        const date = new Date(Date.UTC(year, month - 1, day));

        if (
          date.getUTCFullYear() !== year ||
          date.getUTCMonth() !== month - 1 ||
          date.getUTCDate() !== day
        ) {
          throw new Error(`Invalid Google campaign ${label}.`);
        }

        return normalized;
      };

      const startDate = normalizeGoogleDate(googleStartDate, "start date");

      const endDate = normalizeGoogleDate(googleEndDate, "end date");

      if (startDate && endDate && endDate <= startDate) {
        throw new Error(
          "Google campaign end date must be later than its start date.",
        );
      }

      // Prepare audience resource names.
      const audienceResources = splitValues(googleAdGroupUserLists);

      const customerId = accountId
        .trim()
        .replace(/^customers\//i, "")
        .replace(/-/g, "");

      if (!/^\d+$/.test(customerId)) {
        throw new Error("Invalid selected Google Ads customer ID.");
      }

      const availableUserListResourceNames = new Set(
        googleUserListOptions
          .map((option) => getGoogleLookupResourceName(option))
          .filter(Boolean),
      );

      for (const resourceName of audienceResources) {
        if (!availableUserListResourceNames.has(resourceName)) {
          throw new Error(
            `User list ${resourceName} is not available in the current Google Ads account lookup results. Reload the audience lists and select an available list.`,
          );
        }
      }

      // A saved Asset Library image can be uploaded by the backend during LIVE.
      // A pre-uploaded Google Asset resource name is still accepted as before.
      const hasAttachedLandscapeLibraryAsset = assetLibrary.some((asset) =>
        isAttachedForRequirement(asset, landscapeRequirementId),
      );
      const hasAttachedSquareLibraryAsset = assetLibrary.some((asset) =>
        isAttachedForRequirement(asset, squareRequirementId),
      );

      if (
        executionMode === "LIVE" &&
        ((!googleDisplayLandscapeAssetResourceName &&
          !hasAttachedLandscapeLibraryAsset) ||
          (!googleDisplaySquareAssetResourceName &&
            !hasAttachedSquareLibraryAsset))
      ) {
        throw new Error(
          "Attach both a landscape and a square image from the Asset Library, or upload both images to Google Ads before creating a live Display campaign.",
        );
      }

      return {
        accountId,
        providerObjective: googleMarketingObjective,
        providerCampaignType: "DISPLAY",
        containsEuPoliticalAdvertising: googleEuPoliticalStatus,

        configuration: {
          budget: {
            name: `${campaignName.trim()} - Budget`,
            amount: Number(googleDailyBudget),
          },

          campaign: {
            name: campaignName.trim(),
            campaignType: "DISPLAY",
            biddingStrategy,
            biddingOptions:
              Object.keys(biddingOptions).length > 0
                ? biddingOptions
                : undefined,
            performanceGoalPreset: effectiveGooglePerformanceGoal,
            biddingMode: effectiveGoogleBiddingMode,
            marketingObjective: googleMarketingObjective,
            startDate,
            endDate,
            containsEuPoliticalAdvertising: googleEuPoliticalStatus as Exclude<GoogleEuPoliticalStatus, "">,
          },

          adGroup: {
            name: googleAdGroupName.trim(),
            status: "PAUSED",
            ...adGroupBids,

            audienceCriteria: audienceResources.map((userListResourceName) => ({
              type: "USER_LIST",
              userListResourceName,
              targetingMode: "TARGETING",
            })),
          },

          locations: googleLocationTargets,
          proximities: googleProximityTargets,

          languages: languageResources.map((languageConstantResourceName) => ({
            languageConstantResourceName,
          })),

          adCreativeDraft: {
            format: "RESPONSIVE_DISPLAY_AD",
            finalUrl: displayFinalUrl,
            headlines,
            longHeadline,
            descriptions,
            businessName: displayBusinessName,

            imageAssets: {
              landscapeImageUrl,
              squareImageUrl,

              marketingImageAssetResourceNames:
                googleDisplayLandscapeAssetResourceName
                  ? [googleDisplayLandscapeAssetResourceName]
                  : [],

              squareMarketingImageAssetResourceNames:
                googleDisplaySquareAssetResourceName
                  ? [googleDisplaySquareAssetResourceName]
                  : [],
            },

            providerUploadRequired: true,
            status: "PAUSED",
          },
        },
      };
    };
    const buildGooglePerformanceMaxProvider = () => {
      const accountId = connections.googleAds.selectedAccountId;
      if (!accountId) {
        throw new Error("Connect and select a Google Ads account.");
      }

      const finalUrl = pmaxFinalUrl.trim() || websiteUrl.trim();
      if (!isValidHttpUrl(finalUrl)) {
        throw new Error("Enter a valid final URL for the Performance Max Asset Group.");
      }
      if (executionMode === "LIVE" && usesExampleDomain(finalUrl)) {
        throw new Error("Replace the example.com Performance Max final URL before live execution.");
      }

      // Build only the two standard PMax bidding strategies supported by the
      // backend flow. PMax portfolio bidding is intentionally not enabled.
      if (effectiveGoogleBiddingScope !== "STANDARD") {
        throw new Error("Standard Performance Max currently supports standard bidding only; portfolio bidding is not available in this flow.");
      }

      const biddingStrategy = effectiveGoogleBiddingStrategy;
      if (!["MAXIMIZE_CONVERSIONS", "MAXIMIZE_CONVERSION_VALUE"].includes(biddingStrategy)) {
        throw new Error(`Google bidding strategy "${biddingStrategy}" is not supported for Standard Performance Max.`);
      }
      if (
        (effectiveGooglePerformanceGoal === "CONVERSIONS" && biddingStrategy !== "MAXIMIZE_CONVERSIONS") ||
        (effectiveGooglePerformanceGoal === "CONVERSION_VALUE" && biddingStrategy !== "MAXIMIZE_CONVERSION_VALUE")
      ) {
        throw new Error("The Performance Max bidding strategy does not match the selected performance goal.");
      }

      const budget = effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL"
        ? {
          period: "CUSTOM_PERIOD",
          totalAmount: Number(googleCampaignTotalBudget),
          explicitlyShared: false,
        }
        : {
          period: "DAILY",
          averageDailyAmount: Number(googleDailyBudget),
          explicitlyShared: false,
        };

      if (!Number.isFinite(
        effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL"
          ? Number(googleCampaignTotalBudget)
          : Number(googleDailyBudget),
      ) || (
        effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL"
          ? Number(googleCampaignTotalBudget)
          : Number(googleDailyBudget)
      ) <= 0) {
        throw new Error("Enter a Performance Max budget amount greater than zero.");
      }

      const startDate = googleStartDate.trim().replaceAll("-", "");
      const endDate = googleEndDate.trim().replaceAll("-", "");
      if (effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL" && (!startDate || !endDate)) {
        throw new Error("A Performance Max campaign-total budget requires both a start date and an end date.");
      }
      if (startDate && endDate && endDate <= startDate) {
        throw new Error("Performance Max end date must be later than its start date.");
      }

      // Ad copy is one item per line: commas belong to the sentence.
      const splitLines = (value: string) =>
        value.split(/\n+/).map((item) => item.trim()).filter(Boolean);
      const headlines = splitLines(pmaxHeadlines);
      const longHeadlines = splitLines(pmaxLongHeadline);
      const descriptions = splitLines(pmaxDescriptions);
      if (!googleLocationTargets.length && !googleProximityTargets.length) {
        throw new Error("Select at least one target location, otherwise ads can run worldwide.");
      }
      const videoIds = splitValues(pmaxYoutubeVideoIds);
      const searchThemes = splitValues(pmaxSearchThemes);
      const audienceResourceNames = splitValues(pmaxAudienceResourceNames);

      // These checks mirror validateAdCreation so the payload builder cannot
      // silently emit an incomplete PMax asset group if called independently.
      if (headlines.length < 3 || headlines.length > 15 || headlines.some((value) => value.length > 30)) {
        throw new Error("Performance Max requires 3–15 headlines, each no longer than 30 characters.");
      }
      if (longHeadlines.length < 1 || longHeadlines.length > 5 || longHeadlines.some((value) => value.length > 90)) {
        throw new Error("Performance Max requires 1–5 long headlines, each no longer than 90 characters.");
      }
      if (
        descriptions.length < 2 ||
        descriptions.length > 5 ||
        descriptions.some((value) => value.length > 90) ||
        !descriptions.some((value) => value.length <= 60)
      ) {
        throw new Error("Performance Max requires 2–5 descriptions (maximum 90 characters) and at least one description of 60 characters or fewer.");
      }
      if (!pmaxBusinessName.trim() || pmaxBusinessName.trim().length > 25) {
        throw new Error("Enter a Performance Max business name (maximum 25 characters).");
      }
      if (videoIds.length > 15 || videoIds.some((videoId) => !/^[A-Za-z0-9_-]{11}$/.test(videoId))) {
        throw new Error("Performance Max accepts up to 15 valid 11-character YouTube video IDs.");
      }
      if (audienceResourceNames.some((value) => !/^customers\/\d+\/audiences\/\d+$/.test(value))) {
        throw new Error("Performance Max audience signals must be Google Audience resource names, such as customers/123/audiences/456.");
      }

      const logoAssets = getAttachedGooglePmaxAssets(GOOGLE_PMAX_REQUIREMENTS.LOGO);
      const landscapeAssets = getAttachedGooglePmaxAssets(GOOGLE_PMAX_REQUIREMENTS.LANDSCAPE);
      const squareAssets = getAttachedGooglePmaxAssets(GOOGLE_PMAX_REQUIREMENTS.SQUARE);
      const portraitAssets = getAttachedGooglePmaxAssets(GOOGLE_PMAX_REQUIREMENTS.PORTRAIT);
      const landscapeLogoAssets = getAttachedGooglePmaxAssets(GOOGLE_PMAX_REQUIREMENTS.LANDSCAPE_LOGO);

      if (!logoAssets.length || !landscapeAssets.length || !squareAssets.length) {
        throw new Error("Attach at least one PMax logo, one landscape image and one square image from the Asset Library.");
      }
      if (
        logoAssets.length > 5 ||
        landscapeAssets.length > 20 ||
        squareAssets.length > 20 ||
        portraitAssets.length > 20 ||
        landscapeLogoAssets.length > (pmaxBrandGuidelinesEnabled ? 4 : 20) ||
        (pmaxBrandGuidelinesEnabled && logoAssets.length + landscapeLogoAssets.length > 5)
      ) {
        throw new Error("The selected Performance Max image assignments exceed the supported asset limits.");
      }

      const targetCpaAmount =
        effectiveGooglePerformanceGoal === "CONVERSIONS" &&
          biddingStrategy === "MAXIMIZE_CONVERSIONS" &&
          isPositiveAmount(googleTargetCpa)
          ? Number(googleTargetCpa)
          : undefined;
      const targetRoas =
        effectiveGooglePerformanceGoal === "CONVERSION_VALUE" &&
          biddingStrategy === "MAXIMIZE_CONVERSION_VALUE" &&
          isPositiveAmount(googleTargetRoas)
          ? Number(googleTargetRoas)
          : undefined;

      const negativeMatchType = googleKeywordMatchType as
        | "BROAD"
        | "PHRASE"
        | "EXACT";
      const negativeKeywords = splitValues(googleNegativeKeywordLines).map((text) => ({
        text,
        matchType: negativeMatchType,
      }));

      return {
        accountId,
        providerObjective: googleMarketingObjective,
        providerCampaignType: "PERFORMANCE_MAX",
        configuration: {
          // The backend uses this root-level switch when linking campaign-level
          // brand assets versus Asset Group-level brand assets.
          brandGuidelinesEnabled: pmaxBrandGuidelinesEnabled,
          campaign: {
            name: campaignName.trim(),
            biddingStrategy,
            biddingMode: effectiveGoogleBiddingMode,
            biddingScope: "STANDARD",
            performanceGoalPreset: effectiveGooglePerformanceGoal,
            marketingObjective: googleMarketingObjective,
            ...(startDate ? { startDate } : {}),
            ...(endDate ? { endDate } : {}),
            contains_eu_political_advertising: googleEuPoliticalStatus,
            ...(targetCpaAmount !== undefined ? { targetCpaAmount } : {}),
            ...(targetRoas !== undefined ? { targetRoas } : {}),
            campaignBudget: budget,
            campaignCriteria: {
              locationResourceNames: geoResources,
              locationTargets: googleLocationTargets,
              proximities: googleProximityTargets,
              languageResourceNames: languageResources,
            },
          },
          assetGroup: {
            name: pmaxAssetGroupName.trim(),
            final_urls: [finalUrl],
            textAssets: {
              headlines,
              longHeadlines,
              descriptions,
              businessName: pmaxBusinessName.trim(),
            },
            youtubeVideoIds: videoIds,
            ...(searchThemes.length > 0 ? { searchThemes } : {}),
            ...(audienceResourceNames.length > 0
              ? { audienceSignals: { audienceResourceNames } }
              : {}),
            status: "PAUSED",
          },
          ...(negativeKeywords.length > 0 ? { negativeKeywords } : {}),
        },
      };
    };

    // --------------------------------------------------
    // GOOGLE ADS — SEARCH, DISPLAY AND STANDARD PERFORMANCE MAX
    // --------------------------------------------------
    if (selectedPlatforms.includes("googleAds")) {
      if (googleCampaignType === "DISPLAY") {
        providers.googleAds = buildGoogleDisplayProvider();
      } else if (googleCampaignType === "PERFORMANCE_MAX") {
        providers.googleAds = buildGooglePerformanceMaxProvider();
      } else if (googleCampaignType === "SEARCH") {
        if (effectiveGoogleBudgetMode !== "DAILY") {
          throw new Error(
            "The current Google Search creation flow supports a daily budget. Campaign-total budgets need a separate backend implementation.",
          );
        }

        const googleFinalUrl = googleSearchFinalUrl.trim() || websiteUrl.trim();

        if (
          effectiveGooglePerformanceGoal === "IMPRESSION_SHARE" ||
          effectiveGoogleBiddingStrategy === "TARGET_IMPRESSION_SHARE"
        ) {
          throw new Error(
            "The current Google Search campaign flow does not yet support the Impression Share bidding configuration.",
          );
        }

        // The UI uses Google's older Target Spend label for Maximize Clicks.
        const biddingStrategy =
          effectiveGoogleBiddingStrategy === "TARGET_SPEND"
            ? "MAXIMIZE_CLICKS"
            : effectiveGoogleBiddingStrategy;

        const supportedStrategies = [
          "MANUAL_CPC",
          "MAXIMIZE_CLICKS",
          "MAXIMIZE_CONVERSIONS",
          "MAXIMIZE_CONVERSION_VALUE",
        ];

        if (!supportedStrategies.includes(biddingStrategy)) {
          throw new Error(
            `Google bidding strategy "${biddingStrategy}" is not supported by the current Search creation flow.`,
          );
        }

        const biddingOptions = {
          ...(effectiveGooglePerformanceGoal === "CONVERSIONS" &&
            isPositiveAmount(googleTargetCpa) && {
            targetCpa: Number(googleTargetCpa),
          }),
          ...(effectiveGooglePerformanceGoal === "CONVERSION_VALUE" &&
            isPositiveAmount(googleTargetRoas) && {
            targetRoas: Number(googleTargetRoas),
          }),
        };

        const matchType = googleKeywordMatchType as
          | "BROAD"
          | "PHRASE"
          | "EXACT";

        const positiveKeywords = splitValues(googleKeywordLines).map(
          (text) => ({
            text,
            matchType,
          }),
        );

        const negativeKeywords = splitValues(googleNegativeKeywordLines).map(
          (text) => ({
            text,
            matchType,
          }),
        );

        if (executionMode === "LIVE" && usesExampleDomain(googleFinalUrl)) {
          throw new Error(
            "Replace the example.com Google final URL before live execution.",
          );
        }

        providers.googleAds = {
          accountId: connections.googleAds.selectedAccountId!,
          providerObjective: googleMarketingObjective,
          providerCampaignType: "SEARCH",

          configuration: {
            budget: {
              name: `${campaignName.trim()} - Budget`,
              amount: Number(googleDailyBudget),
            },

            campaign: {
              name: campaignName.trim(),
              biddingStrategy,
              containsEuPoliticalAdvertising: googleEuPoliticalStatus as Exclude<GoogleEuPoliticalStatus, "">,
              ...(googleStartDate ? { startDate: googleStartDate } : {}),
              ...(googleEndDate ? { endDate: googleEndDate } : {}),
              networkSettings: {
                targetSearchNetwork: googleSearchPartners,
                targetContentNetwork: googleDisplayExpansion,
              },
              ...(Object.keys(biddingOptions).length > 0 && {
                biddingOptions,
              }),
            },

            adGroup: {
              name: googleAdGroupName.trim(),
            },

            keywords: {
              positive: positiveKeywords,
              negative: negativeKeywords,
            },

            locations: googleLocationTargets,
            proximities: googleProximityTargets,

            ad: {
              finalUrl: googleFinalUrl,
              headlines: splitValues(googleSearchHeadlines),
              descriptions: splitValues(googleSearchDescriptions),
              ...(googleSearchPath1.trim() && {
                path1: googleSearchPath1.trim(),
              }),
              ...(googleSearchPath2.trim() && {
                path2: googleSearchPath2.trim(),
              }),
            },
          },
        };
      } else {
        throw new Error(
          "The current global Google Ads creation flow supports SEARCH, DISPLAY and PERFORMANCE_MAX campaigns only.",
        );
      }
    }

    // --------------------------------------------------
    // META ADS — current prepared global creation flow:
    // Single Image / Single Video with Website, Instant Form, Messaging or App Install
    // --------------------------------------------------
    if (selectedPlatforms.includes("metaAds")) {
      if (
        !["SINGLE_IMAGE", "SINGLE_VIDEO", "CAROUSEL"].includes(metaCreativeFormat) ||
        !["WEBSITE", "INSTANT_FORM", "MESSAGING", "APP"].includes(metaDestinationType) ||
        (metaCreativeFormat === "CAROUSEL" && metaDestinationType !== "WEBSITE")
      ) {
        throw new Error(
          "Meta supports Single Image and Single Video for configured destinations, and ordered Carousel cards for Website destinations.",
        );
      }

      const metaObjective = metaObjectiveMap[objective];
      if (
        metaDestinationType === "INSTANT_FORM" &&
        (objective !== "LEADS" || effectiveMetaOptimizationGoal !== "LEAD_GENERATION")
      ) {
        throw new Error(
          "Meta Instant Form requires the shared Leads objective and LEAD_GENERATION optimization goal. Update the campaign objective and Ad Set performance goal before continuing.",
        );
      }
      if (
        metaDestinationType === "INSTANT_FORM" &&
        !metaInstantFormOptions.some((form) =>
          form.id === metaInstantFormId &&
          form.pageId === metaPageId &&
          !form.isArchived &&
          !form.isUnavailable
        )
      ) {
        throw new Error(
          "Select an available Instant Form belonging to the selected Facebook Page.",
        );
      }
      const metaCurrency = selectedCurrency(connections.metaAds);
      const pageId = metaPageId.trim();
      const instagramActorId = metaInstagramActorId.trim();
      // const hasRealInstagramActorId = isRealMetaId(instagramActorId);
      const selectedPage = metaPageOptions.find((page) => page.id === pageId);
      const hasRealInstagramActorId = Boolean(
        instagramActorId &&
        selectedPage?.instagram_business_account?.id === instagramActorId,
      );
      const metaDestination = metaDestinationType === "INSTANT_FORM"
        ? "https://fb.me/"
        : metaDestinationType === "MESSAGING"
          ? ""
          : metaDestinationType === "APP" && metaAppStoreIdentity.valid
            ? metaAppStoreIdentity.url
            : metaDestinationUrl.trim() || websiteUrl.trim();

      if (!selectedPage) {
        throw new Error(
          "Select a Facebook Page returned by your connected Meta account before preparing the campaign.",
        );
      }
      if (selectedPage.tasks?.length && !selectedPage.tasks.includes("ADVERTISE")) {
        throw new Error(
          "The selected Facebook Page does not include the ADVERTISE task. Choose a Page with advertising access.",
        );
      }
      const selectedMetaMessagingIdentity = metaDestinationType === "MESSAGING"
        ? metaMessagingDestinationOptions.find((destination) =>
          destination.type === metaMessagingType &&
          destination.id === metaMessagingDestinationId &&
          destination.pageId === pageId &&
          destination.isAvailable,
        )
        : undefined;
      if (metaDestinationType === "APP") {
        if (selectedPlatforms.some((platform) => platform !== "metaAds")) {
          throw new Error("The initial App Install execution slice is Meta-only. Deselect other providers; Google App campaigns will be handled as a separate provider workflow.");
        }
        const selectedMetaApplication = metaAdvertisableApps.find((app) => app.id === metaAppId);
        if (!selectedMetaApplication || !/^\d+$/.test(selectedMetaApplication.id)) {
          throw new Error("Select an advertisable Meta App returned for the currently selected Ad Account.");
        }
        if (!metaAppStoreIdentity.valid) {
          throw new Error(metaAppStoreIdentity.message);
        }
        if (
          objective !== "APP_PROMOTION" ||
          effectiveMetaOptimizationGoal !== "APP_INSTALLS" ||
          effectiveMetaBillingEvent !== "IMPRESSIONS"
        ) {
          throw new Error("Meta App Install requires App Promotion → APP_INSTALLS with Impressions billing.");
        }
        if (metaPlacementMode !== "AUTOMATIC") {
          throw new Error("Meta App Install currently requires Automatic placements.");
        }
      }
      if (metaCatalogCreativeEnabled) {
        const selectedCatalog = metaCatalogOptions.find((item) => item.id === metaCatalogId);
        const selectedProductSet = metaProductSetOptions.find((item) => item.id === metaProductSetId);
        if (selectedPlatforms.length !== 1 || selectedPlatforms[0] !== "metaAds") {
          throw new Error("Meta Catalog Dynamic Product Ads currently require a Meta-only campaign.");
        }
        if (objective !== "SALES" || metaDestinationType !== "WEBSITE") {
          throw new Error("Meta Catalog Dynamic Product Ads require Sales and Website.");
        }
        if (!selectedCatalog || selectedCatalog.isCatalogSegment === true || selectedCatalog.isLocalCatalog === true || !/^\d+$/.test(selectedCatalog.id) || (typeof selectedCatalog.productCount === "number" && selectedCatalog.productCount <= 0)) {
          throw new Error("Select an accessible, non-empty Meta Product Catalog.");
        }
        if (!selectedProductSet || !/^\d+$/.test(selectedProductSet.id) || (typeof selectedProductSet.productCount === "number" && selectedProductSet.productCount <= 0)) {
          throw new Error("Select a non-empty Product Set belonging to the selected Meta Catalog.");
        }
        if (effectiveMetaOptimizationGoal !== "LINK_CLICKS" || effectiveMetaBillingEvent !== "LINK_CLICKS" || metaPlacementMode !== "AUTOMATIC") {
          throw new Error("The initial Meta Catalog flow requires Link Clicks optimization/billing and Automatic placements.");
        }
      }
      if (metaDestinationType === "MESSAGING") {
        if (!selectedMetaMessagingIdentity) {
          throw new Error("Select an available messaging identity belonging to the selected Facebook Page.");
        }
        if (
          objective !== "ENGAGEMENT" ||
          effectiveMetaOptimizationGoal !== "CONVERSATIONS" ||
          effectiveMetaBillingEvent !== "IMPRESSIONS"
        ) {
          throw new Error("Meta messaging ads currently require Engagement → Conversations with Impressions billing.");
        }
        if (metaPlacementMode !== "AUTOMATIC") {
          throw new Error("Use Automatic placements for this Meta messaging workflow. Manual placement support will be added separately.");
        }
        if (
          metaMessagingType === "INSTAGRAM_DIRECT" &&
          (!hasRealInstagramActorId || instagramActorId !== selectedMetaMessagingIdentity.id)
        ) {
          throw new Error("Instagram Direct requires the Instagram professional account returned for the selected Facebook Page.");
        }
      }
      if (instagramActorId && !hasRealInstagramActorId) {
        throw new Error(
          "The Instagram professional account must be linked to the selected Facebook Page.",
        );
      }
      const metaImageUrl = metaCreativeImageUrl.trim();
      const isHttpsUrl = (value: string) => {
        try {
          return new URL(value).protocol === "https:";
        } catch {
          return false;
        }
      };

      if (
        !metaCatalogCreativeEnabled &&
        metaCreativeFormat === "SINGLE_IMAGE" &&
        !selectedMetaPrivateImageAsset &&
        !isHttpsUrl(metaImageUrl)
      ) {
        throw new Error("Choose an image from the Asset Library or enter a valid HTTPS image URL for the Meta creative.");
      }
      if (!metaCatalogCreativeEnabled && metaCreativeFormat === "SINGLE_VIDEO" && !selectedMetaPrivateVideoAsset) {
        throw new Error("Choose one private Asset Library video for the Meta Single Video creative.");
      }

      if (
        metaDestinationType === "WEBSITE" &&
        !isHttpsUrl(metaDestination)
      ) {
        throw new Error(
          "Enter a valid HTTPS URL for the Meta website destination.",
        );
      }

      const metaPixel = metaPixelId.trim();
      const metaConversionEventValue = metaConversionEvent.trim();

      const hasRealPixel = isRealMetaId(metaPixel);
      const prepareCustomConversion =
        metaCustomConversionOptions.find(
          (conversion) =>
            conversion.id === metaCustomConversionId,
        );

      const hasValidPrepareCustomConversion = Boolean(
        prepareCustomConversion &&
        !prepareCustomConversion.isArchived &&
        !prepareCustomConversion.isUnavailable &&
        prepareCustomConversion.sourcePixelId === metaPixel,
      );
      const requiresWebsiteConversionPixel = [
        "OFFSITE_CONVERSIONS",
        "VALUE",
      ].includes(effectiveMetaOptimizationGoal);

      // Meta website conversion validation also runs in VALIDATE_ONLY mode.
      if (
        metaDestinationType === "WEBSITE" &&
        requiresWebsiteConversionPixel &&
        !hasValidPrepareCustomConversion &&
        (!hasRealPixel || !metaConversionEventValue)
      ) {
        throw new Error(
          "Meta website conversion optimization requires either a valid Pixel with a standard event or an available Custom Conversion.",
        );
      }

      if (executionMode === "LIVE" && pageId === "123456789012345") {
        throw new Error(
          "Replace the placeholder Meta Page ID with a Page ID available to your connected Meta account.",
        );
      }
      if (
        executionMode === "LIVE" &&
        metaDestinationType === "WEBSITE" &&
        requiresWebsiteConversionPixel &&
        !hasRealPixel &&
        !hasValidPrepareCustomConversion
      ) {
        throw new Error(
          "A valid Meta Pixel or Custom Conversion is required for the selected website conversion optimization goal.",
        );
      }

      if (
        executionMode === "LIVE" &&
        ((metaDestinationType === "WEBSITE" && usesExampleDomain(metaDestination)) ||
          (metaCreativeFormat === "SINGLE_IMAGE" &&
            !selectedMetaPrivateImageAsset &&
            usesExampleDomain(metaImageUrl)))
      ) {
        throw new Error(
          "Replace the example.com Meta creative and destination URLs before live execution.",
        );
      }

      const regionKeys = realMetaIds(metaRegionKeys);
      const cityKeys = realMetaIds(metaCityKeys);
      const interestIds = realMetaIds(metaAudienceInterestIds);
      const includedAudienceIds = realMetaIds(metaIncludedCustomAudienceIds);
      const excludedAudienceIds = realMetaIds(metaExcludedCustomAudienceIds);

      const metaStartDate = metaStartTime ? new Date(metaStartTime) : null;

      const metaEndDate = metaEndTime ? new Date(metaEndTime) : null;

      if (metaStartDate && Number.isNaN(metaStartDate.getTime())) {
        throw new Error("Enter a valid Meta start date.");
      }

      if (metaEndDate && Number.isNaN(metaEndDate.getTime())) {
        throw new Error("Enter a valid Meta end date.");
      }

      if (metaStartDate && metaStartDate.getTime() <= Date.now()) {
        throw new Error("Meta campaign start date must be in the future.");
      }

      if (
        metaStartDate &&
        metaEndDate &&
        metaEndDate.getTime() <= metaStartDate.getTime()
      ) {
        throw new Error("Meta end date must be later than the start date.");
      }

      if (metaBudgetMode === "LIFETIME" && !metaEndDate) {
        throw new Error(
          "A Meta Ad Set end date is required for a lifetime budget.",
        );
      }

      const zipKeys = splitValues(metaZipKeys);
      const geoLocations = buildMetaGeoLocationPayload({
        countries: metaCountries,
        regionKeys,
        cityKeys,
        zipKeys,
        cityRadius: metaCityRadius,
        cityDistanceUnit: metaCityDistanceUnit,
      });
      const excludedGeoLocations = buildMetaGeoLocationPayload({
        countries: metaExcludedCountries,
        regionKeys: realMetaIds(metaExcludedRegionKeys),
        cityKeys: realMetaIds(metaExcludedCityKeys),
        zipKeys: splitValues(metaExcludedZipKeys),
        cityRadius: metaExcludedCityRadius,
        cityDistanceUnit: metaExcludedCityDistanceUnit,
      });

      const targeting = {
        ...(metaDestinationType === "APP" && metaAppStoreIdentity.valid && {
          device_platforms: ["mobile"],
          user_os: [metaAppStoreIdentity.platform],
        }),
        geo_locations: geoLocations,
        ...(Object.keys(excludedGeoLocations).length > 0 && {
          excluded_geo_locations: excludedGeoLocations,
        }),

        ...(!metaHasRestrictedAudienceSpecialCategory && {
          age_min: Number(metaAgeMin),
          age_max: Number(metaAgeMax),
          ...(metaGender !== "ALL" && {
            genders: [metaGender === "MEN" ? 1 : 2],
          }),
        }),

        ...(!metaHasRestrictedAudienceSpecialCategory && interestIds.length > 0 && {
          flexible_spec: [
            {
              interests: interestIds.map((id) => ({ id })),
            },
          ],
        }),

        ...(includedAudienceIds.length > 0 && {
          custom_audiences: includedAudienceIds.map((id) => ({ id })),
        }),

        ...(excludedAudienceIds.length > 0 && {
          excluded_custom_audiences: excludedAudienceIds.map((id) => ({
            id,
          })),
        }),
      };

      const placements = {
        mode: metaPlacementMode,
        ...(metaPlacementMode === "MANUAL" && {
          publisherPlatforms: metaPublisherPlatforms,
          ...(metaPublisherPlatforms.includes("facebook") && {
            facebookPositions: metaFacebookPositions,
          }),
          ...(metaPublisherPlatforms.includes("instagram") && {
            instagramPositions: metaInstagramPositions,
          }),
          ...(metaPublisherPlatforms.includes("messenger") && {
            messengerPositions: metaMessengerPositions,
          }),
          ...(metaPublisherPlatforms.includes("audience_network") && {
            audienceNetworkPositions: metaAudienceNetworkPositions,
          }),
        }),
      };

      providers.metaAds = {
        accountId: connections.metaAds.selectedAccountId!,
        providerObjective: metaObjective,
        providerCampaignType: "CAMPAIGN",

        configuration: {
          ...(metaCatalogCreativeEnabled && {
            catalog: {
              enabled: true,
              catalogId: metaCatalogId,
              productSetId: metaProductSetId,
            },
          }),
          campaign: {
            name: campaignName.trim(),
            objective: metaObjective,
            buyingType: effectiveMetaBuyingType,
            specialAdCategories: metaSpecialAdCategories,
            ...(metaSpecialAdCategories.length > 0 && {
              specialAdCategoryCountries: normalizeMetaCountryCodes(metaCountries),
            }),
            budgetLevel: metaBudgetLevel,
            budgetCurrency: metaCurrency,
            ...(metaCatalogCreativeEnabled && {
              promoted_object: { product_catalog_id: metaCatalogId },
            }),
            ...(metaBudgetLevel === "AD_SET" && {
              isAdsetBudgetSharingEnabled:
                metaIsAdsetBudgetSharingEnabled,
            }),

            ...(metaBudgetLevel === "CAMPAIGN" &&
              metaBudgetMode === "DAILY" && {
              dailyBudgetAmount: Number(metaDailyBudget),
            }),

            ...(metaBudgetLevel === "CAMPAIGN" &&
              metaBudgetMode === "LIFETIME" && {
              lifetimeBudgetAmount: Number(metaLifetimeBudget),
            }),

            ...(metaBudgetLevel === "CAMPAIGN" && {
              bidStrategy: metaBidStrategy,
            }),
          },

          adSet: {
            name: metaAdSetName.trim(),
            campaignObjective: metaObjective,
            optimization_goal: effectiveMetaOptimizationGoal,
            billing_event: effectiveMetaBillingEvent,
            targeting,
            placements,
            budgetLevel: metaBudgetLevel,
            budgetCurrency: metaCurrency,

            ...(metaBudgetLevel === "AD_SET" &&
              metaBudgetMode === "DAILY" && {
              dailyBudgetAmount: Number(metaDailyBudget),
            }),

            ...(metaBudgetLevel === "AD_SET" &&
              metaBudgetMode === "LIFETIME" && {
              lifetimeBudgetAmount: Number(metaLifetimeBudget),
            }),

            ...(metaBudgetLevel === "AD_SET" && {
              bid_strategy: metaBidStrategy,
            }),

            ...(metaBudgetLevel === "AD_SET" &&
              ["LOWEST_COST_WITH_BID_CAP", "COST_CAP"].includes(
                metaBidStrategy,
              ) && {
              bidAmountInput: Number(metaBidAmount),
            }),

            ...(metaBudgetLevel === "AD_SET" &&
              metaBidStrategy === "LOWEST_COST_WITH_MIN_ROAS" && {
              bid_constraints: {
                roas_average_floor: Math.round(
                  Number(metaMinimumRoas) * 10000,
                ),
              },
            }),
            ...(metaStartTime && {
              startTime: new Date(metaStartTime).toISOString(),
            }),

            ...(metaEndTime && {
              endTime: new Date(metaEndTime).toISOString(),
            }),

            destinationType: metaDestinationType === "INSTANT_FORM"
              ? "ON_AD"
              : metaDestinationType === "MESSAGING"
                ? metaMessagingType
                : metaDestinationType === "APP"
                  ? "APP_STORE"
                  : "WEBSITE",
            ...(metaCatalogCreativeEnabled
              ? {
                promoted_object: {
                  product_set_id: metaProductSetId,
                  custom_event_type: "PURCHASE",
                },
              }
              : metaDestinationType === "INSTANT_FORM" || metaDestinationType === "MESSAGING"
                ? {
                  promoted_object: {
                    page_id: pageId,
                  },
                }
                : metaDestinationType === "APP" && metaAppStoreIdentity.valid
                  ? {
                    promoted_object: {
                      application_id: metaAppId.trim(),
                      object_store_url: metaAppStoreIdentity.url,
                    },
                  }
                  : metaCustomConversionId.trim()
                    ? {
                      promoted_object: {
                        custom_conversion_id: metaCustomConversionId.trim(),
                      },
                    }
                    : hasRealPixel
                      ? {
                        promoted_object: {
                          pixel_id: metaPixel,
                          ...(metaConversionEventValue && {
                            custom_event_type: metaConversionEventValue,
                          }),
                        },
                      }
                      : {}),
          },

          ad: {
            name: `${metaAdSetName.trim()} - Ad`,
            creativeDraft: {
              format: metaCatalogCreativeEnabled ? "CATALOG_TEMPLATE" : metaCreativeFormat,
              ...(metaCatalogCreativeEnabled && { productSetId: metaProductSetId }),
              pageId,
              ...(hasRealInstagramActorId && {
                instagramActorId,
              }),
              primaryText: metaPrimaryText.trim(),
              headline: metaAdHeadline.trim(),
              description: metaAdDescription.trim() || null,
              ...(!metaCatalogCreativeEnabled && metaCreativeFormat === "SINGLE_IMAGE" && {
                imageUrl: metaImageUrl,
              }),
              destination: {
                type: metaDestinationType,
                ...(metaDestinationType === "WEBSITE" && { url: metaDestination }),
                ...(metaDestinationType === "INSTANT_FORM" && {
                  instantFormId: metaInstantFormId.trim(),
                }),
                ...(metaDestinationType === "MESSAGING" && selectedMetaMessagingIdentity && {
                  messagingType: selectedMetaMessagingIdentity.type,
                  messagingDestinationId: selectedMetaMessagingIdentity.id,
                }),
                ...(metaDestinationType === "APP" && metaAppStoreIdentity.valid && {
                  appId: metaAppId.trim(),
                  appStorePlatform: metaAppStoreIdentity.platform,
                  appStoreUrl: metaAppStoreIdentity.url,
                  storeListingId: metaAppStoreIdentity.storeListingId,
                }),
              },
              ...(metaDestinationType !== "MESSAGING" && {
                destinationUrl: metaDestination,
              }),
              callToAction: metaCatalogCreativeEnabled
                ? "SHOP_NOW"
                : metaDestinationType === "APP"
                  ? "INSTALL_MOBILE_APP"
                  : metaCallToAction,
            },
          },
        },
      };
    }

    return {
      name: campaignName.trim(),
      businessName: businessName.trim(),
      websiteUrl: websiteUrl.trim() || null,
      description: description.trim() || null,
      objective,
      platforms: selectedPlatforms,
      providers,
      execution: {
        validateOnly: executionMode === "VALIDATE_ONLY",
        confirm: executionMode === "LIVE",
        // Catalog DPA Validate Only performs Meta's native Campaign validate_only
        // request. Ad Set, Creative and Ad validation remains local-only.
        metaValidateCampaign: executionMode === "VALIDATE_ONLY" && isMetaCatalogLiveTest,
      },
    };
  };

  const saveCurrentDraft = () => {
    if (!validateBasics() || !validatePlatformSettings()) return;
    const savedAt = new Date().toLocaleString();
    const recordId = `LOCAL-DRAFT-${String(Date.now()).slice(-7)}`;
    const groupId = recordId;
    const draftRecords: any = selectedPlatforms.map((platform) => ({
      id: `${recordId}-${platform === "googleAds" ? "GOOGLE" : "META"}`,
      groupId,
      name: campaignName.trim() || "Untitled campaign",
      provider: platform,
      campaignType:
        platform === "googleAds"
          ? `Google ${googleCampaignType}`
          : `Meta ${effectiveMetaBuyingType}`,
      googleCampaignType:
        platform === "googleAds" ? googleCampaignType : undefined,
      objective: (objective || "SALES") as Objective,
      budgetLabel:
        platform === "googleAds"
          ? `Google ${effectiveGoogleBudgetMode === "DAILY" ? googleDailyBudget + "/day" : googleCampaignTotalBudget + " total"}`
          : `Meta ${metaBudgetMode === "DAILY" ? metaDailyBudget + "/day" : metaLifetimeBudget + " lifetime"}`,
      status: "DRAFT",
      creationStatus: "DRAFT",
      accountLabel: selectedAccountLabel(connections[platform]),
      createdAt: savedAt,
      updatedAt: savedAt,
      source: "LOCAL",
    }));
    setSavedDraft({
      name: draftRecords[0]?.name ?? "Untitled campaign",
      savedAt,
      step,
    });
    setCampaignRecords((current) => [...draftRecords, ...current]);
    setSelectedCampaignId(draftRecords[0]?.id ?? recordId);
    setCampaignNotice(
      `${draftRecords.length} provider-specific draft record(s) were saved under one shared initiative.`,
    );
    setError("");
    setWorkspaceView("campaign");
  };

  const ensureGoogleDisplayCompatibleAsset = async (
    asset: LibraryAsset,
  ): Promise<LibraryAsset> => {
    if (!asset.contentUrl) {
      throw new Error(
        "This image is not stored in private AdSyntra Asset Library storage. Upload it to the Asset Library first, then select it for Google Display.",
      );
    }

    const currentMimeType = (asset.mimeType || "").toLowerCase();
    if (
      (currentMimeType === "image/jpeg" || currentMimeType === "image/png") &&
      (asset.sizeBytes ?? 0) > 0 &&
      (asset.sizeBytes ?? 0) <= GOOGLE_ADS_IMAGE_UPLOAD_MAX_BYTES
    ) {
      return asset;
    }

    const token = await getToken();
    if (!token)
      throw new Error("Unable to retrieve your authentication token.");

    const contentUrl = /^https?:\/\//i.test(asset.contentUrl)
      ? asset.contentUrl
      : `${API_BASE_URL.replace(/\/$/, "")}${asset.contentUrl.startsWith("/") ? "" : "/"}${asset.contentUrl}`;
    const imageResponse = await fetch(contentUrl, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!imageResponse.ok) {
      throw new Error(
        `Unable to read the selected Asset Library image (${imageResponse.status}).`,
      );
    }

    const sourceBlob = await imageResponse.blob();
    const normalized = await normalizeImageBlobForGoogleAds(sourceBlob);
    const safeName =
      asset.name
        .replace(/[^a-z0-9-_]+/gi, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 110) || "google-display-image";
    const file = new File(
      [normalized.blob],
      `${safeName}-google-ads.${normalized.extension}`,
      { type: normalized.mimeType },
    );
    const form = new FormData();
    form.append("file", file);
    form.append("name", `${asset.name} · Google Ads compatible`.slice(0, 150));
    form.append("kind", "IMAGE");
    form.append(
      "origin",
      asset.origin === "AI_STUDIO" ? "AI_STUDIO" : "MANUAL",
    );
    form.append("prompt", asset.prompt || "");
    form.append(
      "platformTargets",
      JSON.stringify(
        Array.from(
          new Set([
            ...(asset.platformTargets || []).filter((platform) =>
              selectedPlatforms.includes(platform),
            ),
            "googleAds",
          ]),
        ),
      ),
    );

    const uploadResponse = await fetch(`${API_BASE_URL}/api/assets/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
      cache: "no-store",
    });
    const uploadPayload = await uploadResponse.json().catch(() => null);
    if (
      !uploadResponse.ok ||
      uploadPayload?.success === false ||
      typeof uploadPayload?.asset?.id !== "string"
    ) {
      throw new Error(
        uploadPayload?.message ||
        `Unable to save the Google-compatible image copy (${uploadResponse.status}).`,
      );
    }

    const row = uploadPayload.asset;
    const normalizedAsset: LibraryAsset = {
      id: row.id,
      name: String(row.name || `${asset.name} · Google Ads compatible`),
      kind: "IMAGE",
      url:
        typeof row.mediaUrl === "string"
          ? row.mediaUrl
          : typeof row.url === "string"
            ? row.url
            : "",
      addedAt: row.createdAt
        ? new Date(row.createdAt).toLocaleString()
        : new Date().toLocaleString(),
      origin:
        row.origin || (asset.origin === "AI_STUDIO" ? "AI_STUDIO" : "MANUAL"),
      prompt: row.prompt || asset.prompt,
      aspectRatio: row.aspectRatio || asset.aspectRatio,
      platformTargets: Array.isArray(row.platformTargets)
        ? row.platformTargets
        : ["googleAds"],
      contentUrl: row.contentUrl || null,
      originalFileName: row.originalFileName || file.name,
      mimeType: row.mimeType || normalized.mimeType,
      sizeBytes: row.sizeBytes ?? normalized.blob.size,
      width: row.width ?? normalized.width,
      height: row.height ?? normalized.height,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };

    setAssetLibrary((current) => [
      normalizedAsset,
      ...current.filter((item) => item.id !== normalizedAsset.id),
    ]);
    return normalizedAsset;
  };

  const useLibraryAsset = async (
    asset: CampaignLibraryAsset,
    target:
      | "meta"
      | "pmax-logo"
      | "pmax-landscape"
      | "pmax-square"
      | "pmax-portrait"
      | "pmax-landscape-logo"
      | "google-display"
      | "google-display-square"
      | "demand-gen"
      | "app-image",
  ) => {
    const isGoogleDisplayTarget =
      target === "google-display" || target === "google-display-square";

    if (isGoogleDisplayTarget) {
      if (!selectedPlatforms.includes("googleAds")) {
        setAssetNotice(
          "Select Google Ads as a campaign platform before assigning a Google Display image.",
        );
        return;
      }

      if (asset.kind !== "IMAGE") {
        setAssetNotice("Google Display requires an IMAGE asset.");
        return;
      }

      const expectedRole = target === "google-display" ? "LANDSCAPE" : "SQUARE";
      const actualRatio = getLibraryAssetAspectRatio(asset);
      const actualRole =
        actualRatio === null
          ? null
          : actualRatio >= 1.2
            ? "LANDSCAPE"
            : actualRatio >= 0.9 && actualRatio <= 1.1
              ? "SQUARE"
              : null;

      if (actualRole && actualRole !== expectedRole) {
        setAssetNotice(
          `${asset.name} is ${actualRole.toLowerCase()} and cannot be assigned to the ${expectedRole.toLowerCase()} requirement. Choose an image with the matching aspect ratio.`,
        );
        return;
      }

      try {
        const compatibleAsset = await ensureGoogleDisplayCompatibleAsset(asset);
        const capabilityId = "google-display-responsive-display";
        const requirementId =
          expectedRole === "LANDSCAPE"
            ? "google-display-landscape-images"
            : "google-display-square-images";

        // Assign a unique index within the selected requirement. This metadata
        // travels with the campaign request and is persisted in the provider's
        // Mixed configuration by POST /api/campaigns.
        setCampaignAssetAssignments((current) => {
          const existing = current[compatibleAsset.id];
          if (
            existing?.capabilityId === capabilityId &&
            existing.requirementId === requirementId &&
            existing.platform === "googleAds"
          ) {
            return current;
          }

          const usedIndexes = new Set(
            Object.entries(current)
              .filter(
                ([assetId, assignment]) =>
                  assetId !== compatibleAsset.id &&
                  assignment.platform === "googleAds" &&
                  assignment.capabilityId === capabilityId &&
                  assignment.requirementId === requirementId,
              )
              .map(([, assignment]) => assignment.assetIndex),
          );
          let assetIndex = 0;
          while (usedIndexes.has(assetIndex)) assetIndex += 1;

          return {
            ...current,
            [compatibleAsset.id]: {
              generationId: `asset-library-${compatibleAsset.id}`,
              capabilityId,
              requirementId,
              role: expectedRole as GeneratedCreativeAsset["role"],
              assetIndex,
              platform: "googleAds",
            },
          };
        });

        setAttachedCreativeAssetIds((current) =>
          current.includes(compatibleAsset.id)
            ? current
            : [...current, compatibleAsset.id],
        );
        if (expectedRole === "LANDSCAPE") {
          setGoogleDisplayImageUrl(
            compatibleAsset.url || compatibleAsset.contentUrl || "",
          );
        } else {
          setGoogleDisplaySquareImageUrl(
            compatibleAsset.url || compatibleAsset.contentUrl || "",
          );
        }
        setAssetNotice(
          `${compatibleAsset.name} is attached as Google Display ${expectedRole.toLowerCase()}. The assignment will be saved with this campaign and the private image will be uploaded to Google Ads during LIVE execution.`,
        );
        setWorkspaceView("builder");
        markStepReached(4);
        clearPreview();
      } catch (selectionError) {
        setAssetNotice(
          selectionError instanceof Error
            ? selectionError.message
            : "Unable to prepare this image for Google Display.",
        );
      }
      return;
    }

    const pmaxTargetConfig = {
      "pmax-logo": {
        requirementId: GOOGLE_PMAX_REQUIREMENTS.LOGO,
        role: "LOGO",
        allowedKinds: ["IMAGE", "LOGO"],
        label: "logo",
      },
      "pmax-landscape": {
        requirementId: GOOGLE_PMAX_REQUIREMENTS.LANDSCAPE,
        role: "LANDSCAPE",
        allowedKinds: ["IMAGE"],
        label: "landscape image",
      },
      "pmax-square": {
        requirementId: GOOGLE_PMAX_REQUIREMENTS.SQUARE,
        role: "SQUARE",
        allowedKinds: ["IMAGE"],
        label: "square image",
      },
      "pmax-portrait": {
        requirementId: GOOGLE_PMAX_REQUIREMENTS.PORTRAIT,
        role: "PORTRAIT",
        allowedKinds: ["IMAGE"],
        label: "portrait image",
      },
      "pmax-landscape-logo": {
        requirementId: GOOGLE_PMAX_REQUIREMENTS.LANDSCAPE_LOGO,
        role: "LANDSCAPE_LOGO",
        allowedKinds: ["IMAGE", "LOGO"],
        label: "landscape logo",
      },
    } as const;

    if (target in pmaxTargetConfig) {
      if (
        !selectedPlatforms.includes("googleAds") ||
        googleCampaignType !== "PERFORMANCE_MAX"
      ) {
        setAssetNotice(
          "Select Google Ads and Performance Max before assigning a PMax asset.",
        );
        return;
      }

      const config = pmaxTargetConfig[target as keyof typeof pmaxTargetConfig];

      const isPmaxLogoSlot =
        config.requirementId === GOOGLE_PMAX_REQUIREMENTS.LOGO ||
        config.requirementId === GOOGLE_PMAX_REQUIREMENTS.LANDSCAPE_LOGO;
      if (isPmaxLogoSlot && isAiGeneratedLogoDraft(asset)) {
        setAssetNotice(
          asset.reviewStatus === "REJECTED"
            ? "This AI-generated logo was rejected. Approve it in the Asset Library before assigning it to Performance Max."
            : "This AI-generated logo is still a draft. Review and approve it in the Asset Library before assigning it to Performance Max.",
        );
        return;
      }
      if (!(config.allowedKinds as readonly string[]).includes(asset.kind)) {
        setAssetNotice(
          `Performance Max ${config.label} requires an IMAGE or LOGO Asset Library item of the supported type.`,
        );
        return;
      }


      if (!asset.id?.trim()) {
        setAssetNotice(
          "The selected Asset Library item has no stable asset ID.",
        );
        return;
      }

      setCampaignAssetAssignments((current) => {
        const existing = current[asset.id];
        if (
          existing?.platform === "googleAds" &&
          existing.capabilityId === "google-performance-max-asset-group" &&
          existing.requirementId === config.requirementId
        ) {
          return current;
        }

        const usedIndexes = new Set(
          Object.entries(current)
            .filter(
              ([assetId, assignment]) =>
                assetId !== asset.id &&
                assignment.platform === "googleAds" &&
                assignment.capabilityId ===
                "google-performance-max-asset-group" &&
                assignment.requirementId === config.requirementId,
            )
            .map(([, assignment]) => assignment.assetIndex),
        );
        let assetIndex = 0;
        while (usedIndexes.has(assetIndex)) assetIndex += 1;

        return {
          ...current,
          [asset.id]: {
            generationId: `asset-library-${asset.id}`,
            capabilityId: "google-performance-max-asset-group",
            requirementId: config.requirementId,
            role: config.role as GeneratedCreativeAsset["role"],
            assetIndex,
            platform: "googleAds",
          },
        };
      });

      setAttachedCreativeAssetIds((current) =>
        current.includes(asset.id) ? current : [...current, asset.id],
      );
      setAssetNotice(
        `${asset.name} is attached as a Performance Max ${config.label}. The backend will prepare a provider-compatible derivative and upload it to the selected Google Ads account during LIVE execution.`,
      );
      setWorkspaceView("builder");
      markStepReached(4);
      clearPreview();
      return;
    }

    // contentUrl identifies an Asset Library item backed by private AdSyntra
    // storage, even when a legacy/public URL field is also populated.
    const isPrivateAdSyntraAsset = Boolean(asset.contentUrl);
    if (isPrivateAdSyntraAsset) {
      if (!["IMAGE", "LOGO", "VIDEO"].includes(asset.kind)) {
        setAssetNotice(
          `${asset.name} is a text asset and cannot be used in this media slot.`,
        );
        return;
      }
      if (target === "meta") {
        if (asset.kind !== "IMAGE") {
          setAssetNotice("Meta Single Image requires an IMAGE asset from the Asset Library.");
          return;
        }
        setMetaCreativeImageAssetId(asset.id);
        setMetaCreativeImageUrl("");
      }
      setAttachedCreativeAssetIds((current) =>
        current.includes(asset.id) ? current : [...current, asset.id],
      );
      setAssetNotice(
        target === "meta"
          ? `${asset.name} is selected for the Meta Single Image creative. AdSyntra will upload the private image to the selected Meta Ad Account during LIVE execution.`
          : `${asset.name} is attached by its saved asset ID. It remains in private AdSyntra storage and needs the provider-specific upload step before a live ad can use it.`,
      );
      clearPreview();
      return;
    }

    let applied = false;

    const isImage = asset.kind === "IMAGE";
    const isImageOrLogo = asset.kind === "IMAGE" || asset.kind === "LOGO";

    const validRatio = (allowed: string[]) =>
      !asset.aspectRatio || allowed.includes(asset.aspectRatio);

    switch (target) {
      case "meta":
        if (isImage) {
          setMetaCreativeImageAssetId(null);
          setMetaCreativeImageUrl(asset.url);
          applied = true;
        }
        break;

      case "pmax-logo":
        if (isImageOrLogo && validRatio(["1:1"])) {
          setPmaxLogoUrl(asset.url);
          applied = true;
        }
        break;

      case "pmax-landscape":
        if (isImage && validRatio(["1.91:1"])) {
          setPmaxLandscapeImageUrl(asset.url);
          applied = true;
        }
        break;

      case "pmax-square":
        if (isImage && validRatio(["1:1"])) {
          setPmaxSquareImageUrl(asset.url);
          applied = true;
        }
        break;

      case "pmax-portrait":
        if (isImage && validRatio(["4:5"])) {
          setPmaxPortraitImageUrl(asset.url);
          applied = true;
        }
        break;

      case "demand-gen":
        if (!isImage) break;

        if (googleDemandGenFormat === "CAROUSEL") {
          setGoogleDemandGenCarouselCards((current) => {
            const card = `${asset.name} | ${asset.url} | ${websiteUrl.trim()}`;

            return current ? `${current}\n${card}` : card;
          });

          applied = true;
        } else if (googleDemandGenFormat === "MULTI_ASSET") {
          setGoogleDisplayImageUrl(asset.url);
          applied = true;
        } else if (googleDemandGenFormat === "PRODUCT_FEED") {
          setGoogleDemandGenProductLogoUrl(asset.url);
          applied = true;
        }
        break;

      case "app-image":
        if (isImage) {
          setGoogleAppImageUrls((current) =>
            [
              asset.url,
              ...current
                .split(/[\n,]+/)
                .map((value) => value.trim())
                .filter(Boolean),
            ]
              .filter((value, index, values) => values.indexOf(value) === index)
              .slice(0, 20)
              .join("\n"),
          );

          applied = true;
        }
        break;
    }

    if (!applied) {
      setAssetNotice(
        `${asset.name} cannot be used for ${target.replace("pmax-", "Performance Max ")}. Check its asset type, aspect ratio and selected campaign format.`,
      );
      return;
    }

    // Track the selected asset in the campaign draft.
    setAttachedCreativeAssetIds((current) =>
      current.includes(asset.id) ? current : [...current, asset.id],
    );

    setAssetNotice(
      `${asset.name} selected for ${target.replace("pmax-", "Performance Max ").replaceAll("-", " ")}. Check the required crop and asset rules before publishing.`,
    );

    setWorkspaceView("builder");
    markStepReached(4);
    clearPreview();
  };

  const removeAttachedLibraryAsset = (asset: CampaignLibraryAsset) => {
    const assetUrls = new Set(
      [asset.url, asset.contentUrl].filter(
        (value): value is string => Boolean(value),
      ),
    );
    const clearMatchingUrl = (
      setter: Dispatch<SetStateAction<string>>,
    ) => setter((current) => assetUrls.has(current) ? "" : current);

    setAttachedCreativeAssetIds((current) =>
      current.filter((assetId) => assetId !== asset.id),
    );
    setCampaignAssetAssignments((current) => {
      const remaining = { ...current };
      delete remaining[asset.id];
      return remaining;
    });
    setMetaCreativeImageAssetId((current) =>
      current === asset.id ? null : current,
    );
    setMetaCreativeImageUrl((current) =>
      assetUrls.has(current) ? "" : current,
    );
    setMetaCarouselCardAssets((current) =>
      current.filter((card) => card.assetId !== asset.id),
    );
    clearMatchingUrl(setPmaxLogoUrl);
    clearMatchingUrl(setPmaxLandscapeImageUrl);
    clearMatchingUrl(setPmaxSquareImageUrl);
    clearMatchingUrl(setPmaxPortraitImageUrl);
    clearMatchingUrl(setGoogleDisplayImageUrl);
    clearMatchingUrl(setGoogleDisplaySquareImageUrl);
    clearMatchingUrl(setGoogleDemandGenLogoUrl);
    clearMatchingUrl(setGoogleDemandGenProductLogoUrl);
    setGoogleDemandGenCarouselCards((current) =>
      current
        .split(/\r?\n/)
        .filter((line) => !assetUrls.has(line.split("|")[1]?.trim() ?? ""))
        .join("\n"),
    );
    setGoogleAppImageUrls((current) =>
      current
        .split(/[\n,]+/)
        .map((value) => value.trim())
        .filter((value) => value && !assetUrls.has(value))
        .join("\n"),
    );
    setAssetNotice(
      `${asset.name} was detached from this campaign. It remains in your Asset Library.`,
    );
    clearPreview();
  };

  const selectMetaVideoAsset = (asset: CampaignLibraryAsset) => {
    if (!selectedPlatforms.includes("metaAds")) {
      setAssetNotice("Select Meta Ads as a campaign platform before choosing a Meta video.");
      return;
    }
    if (
      metaCreativeFormat !== "SINGLE_VIDEO" ||
      !["WEBSITE", "INSTANT_FORM"].includes(metaDestinationType)
    ) {
      setAssetNotice("Choose the Meta Single Video format with Website or Instant Form before selecting a video.");
      return;
    }
    if (asset.kind !== "VIDEO" || !asset.contentUrl) {
      setAssetNotice("Meta Single Video requires a private video stored in the AdSyntra Asset Library.");
      return;
    }
    if (asset.platformTargets?.length && !asset.platformTargets.includes("metaAds")) {
      setAssetNotice("This video is not assigned to Meta Ads. Choose a Meta-compatible Asset Library video.");
      return;
    }

    const mimeType = String(asset.mimeType || "").trim().toLowerCase();
    const supportedVideoMimeTypes = new Set([
      "video/mp4",
      "video/quicktime",
      "video/webm",
    ]);
    if (mimeType && !supportedVideoMimeTypes.has(mimeType)) {
      setAssetNotice("Meta Single Video supports MP4, MOV and WebM files only.");
      return;
    }
    if (typeof asset.sizeBytes === "number" && asset.sizeBytes > 100 * 1024 * 1024) {
      setAssetNotice("The selected Meta video must be 100 MB or smaller.");
      return;
    }

    setMetaCreativeVideoAssetId(asset.id);
    setAttachedCreativeAssetIds((current) =>
      current.includes(asset.id) ? current : [...current, asset.id],
    );
    setAssetNotice(
      `${asset.name} is selected for the Meta Single Video creative. AdSyntra will upload the private file to the selected Meta Ad Account during LIVE execution.`,
    );
    setWorkspaceView("builder");
    markStepReached(4);
    clearPreview();
  };

  const addMetaCarouselAsset = (asset: CampaignLibraryAsset) => {

    if (!selectedPlatforms.includes("metaAds") || metaCreativeFormat !== "CAROUSEL") {
      setAssetNotice("Choose Meta Ads and the Carousel format before adding a card.");
      return;
    }
    if (metaDestinationType !== "WEBSITE") {
      setAssetNotice("Meta Carousel currently supports Website destinations only.");
      return;
    }
    if (asset.kind !== "IMAGE" || !asset.contentUrl) {
      setAssetNotice("Meta Carousel requires a private IMAGE stored in the AdSyntra Asset Library.");
      return;
    }
    const mimeType = String(asset.mimeType || "").trim().toLowerCase();
    if (!["image/jpeg", "image/png"].includes(mimeType)) {
      setAssetNotice("Meta Carousel currently accepts JPEG and PNG images only.");
      return;
    }
    if (metaCarouselCardAssets.some((card) => card.assetId === asset.id)) {
      setAssetNotice("This image is already in the Meta Carousel.");
      return;
    }
    if (metaCarouselCardAssets.length >= 5) {
      setAssetNotice("Meta Carousel supports 2–5 ordered cards in this workflow.");
      return;
    }
    if (asset.platformTargets?.length && !asset.platformTargets.includes("metaAds")) {
      setAssetNotice("This image is not enabled for Meta Ads. Update its platform targets in the Asset Library.");
      return;
    }

    setMetaCarouselCardAssets((current) => [...current, {
      assetId: asset.id,
      headline: asset.name.slice(0, 100),
    }]);
    setAttachedCreativeAssetIds((current) => current.includes(asset.id) ? current : [...current, asset.id]);
    setAssetNotice(`${asset.name} was added as Meta Carousel card ${metaCarouselCardAssets.length + 1}. Card order is preserved.`);
    setAssetLibraryOpen(false);
    setWorkspaceView("builder");
    markStepReached(4);
    clearPreview();
  };

  const moveMetaCarouselCard = (assetId: string, direction: -1 | 1) => {
    setMetaCarouselCardAssets((current) => {
      const index = current.findIndex((card) => card.assetId === assetId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return current;
      const next = [...current];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      return next;
    });
    clearPreview();
  };

  const removeMetaCarouselCard = (assetId: string) => {
    // Keep the campaign-level attachment record: the same image may also
    // be assigned to Google. getCampaignAssetIntendedPlatforms removes Meta
    // automatically when this ID is no longer in the Carousel card list.
    setMetaCarouselCardAssets((current) => current.filter((card) => card.assetId !== assetId));
    clearPreview();
  };

  const updateMetaCarouselCardHeadline = (assetId: string, headline: string) => {
    setMetaCarouselCardAssets((current) => current.map((card) =>
      card.assetId === assetId ? { ...card, headline } : card,
    ));
    clearPreview();
  };
  
  const saveCampaignGeneratedLogoDraft = async (


    generatedAsset: GeneratedCreativeAsset,
  ) => {
    const isLogoDraft =
      generatedAsset.role === "SQUARE_LOGO" ||
      generatedAsset.role === "LANDSCAPE_LOGO";

    if (!isLogoDraft) {
      setAiCreativeError("Only generated logo concepts can be saved as logo drafts.");
      return;
    }

    if (savedCampaignAssetIds[generatedAsset.id]) {
      setAssetNotice("This logo concept is already saved in the Asset Library as a draft.");
      setAssetLibraryOpen(true);
      return;
    }

    if (generatedAsset.media?.isPlaceholder || !generatedAsset.media?.url) {
      setAiCreativeError("This logo concept is a development placeholder or has no media URL, so it cannot be saved.");
      return;
    }

    setSavingCampaignAssetIds((current) =>
      current.includes(generatedAsset.id)
        ? current
        : [...current, generatedAsset.id],
    );
    setAiCreativeError("");
    setAssetNotice("");

    try {
      const token = await getToken();
      if (!token) {
        throw new Error("Unable to retrieve your authentication token.");
      }

      const imageResponse = await fetch(generatedAsset.media.url, {
        cache: "no-store",
      });
      if (!imageResponse.ok) {
        throw new Error(`Unable to download generated logo (${imageResponse.status}).`);
      }

      const blob = await imageResponse.blob();
      const mimeType = (
        blob.type || generatedAsset.media.mimeType || ""
      ).toLowerCase();
      if (!mimeType.startsWith("image/") || blob.size === 0) {
        throw new Error("The generated logo output is not a valid image file.");
      }

      const allowedLogoMimeTypes = new Set([
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
      ]);
      if (!allowedLogoMimeTypes.has(mimeType)) {
        throw new Error("The generated logo must be JPG, PNG, WebP or GIF before it can be saved.");
      }

      const extension = mimeType === "image/webp"
        ? "webp"
        : mimeType === "image/gif"
          ? "gif"
          : mimeType === "image/jpeg"
            ? "jpg"
            : "png";
      const safeName =
        generatedAsset.name
          .replace(/[^a-z0-9-_]/gi, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 110) || "ai-logo-concept";
      const file = new File(
        [blob],
        `${safeName}-${generatedAsset.assetIndex}.${extension}`,
        { type: mimeType },
      );

      const form = new FormData();
      form.append("file", file);
      form.append("name", `${generatedAsset.name} · AI logo draft`.slice(0, 150));
      form.append("kind", "LOGO");
      form.append("origin", "AI_STUDIO");
      form.append(
        "prompt",
        `AI_LOGO_CONCEPT_DRAFT | ${generatedAsset.role} | ${generatedAsset.prompt || aiCreativePrompt}`.slice(0, 5000),
      );
      form.append("platformTargets", JSON.stringify(["googleAds"]));

      const uploadResponse = await fetch(`${API_BASE_URL}/api/assets/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
        cache: "no-store",
      });
      const uploadPayload = await uploadResponse.json().catch(() => null);
      if (
        !uploadResponse.ok ||
        uploadPayload?.success === false ||
        typeof uploadPayload?.asset?.id !== "string"
      ) {
        throw new Error(
          uploadPayload?.message ||
          `Logo draft upload failed (HTTP ${uploadResponse.status}).`,
        );
      }

      const row = uploadPayload.asset;
      const savedAsset: CampaignLibraryAsset = {
        id: row.id,
        name: String(row.name || `${generatedAsset.name} · AI logo draft`),
        kind: "LOGO",
        url:
          typeof row.mediaUrl === "string"
            ? row.mediaUrl
            : typeof row.url === "string"
              ? row.url
              : "",
        addedAt: row.createdAt
          ? new Date(row.createdAt).toLocaleString()
          : new Date().toLocaleString(),
        origin: "AI_STUDIO",
        reviewStatus:
          row.reviewStatus === "APPROVED" || row.reviewStatus === "REJECTED"
            ? row.reviewStatus
            : "DRAFT",
        reviewedAt: row.reviewedAt ?? null,
        reviewedByUserId: row.reviewedByUserId ?? null,
        prompt: row.prompt || `AI_LOGO_CONCEPT_DRAFT | ${generatedAsset.role}`,
        aspectRatio: row.aspectRatio || generatedAsset.media.aspectRatio,
        platformTargets: Array.isArray(row.platformTargets)
          ? row.platformTargets
          : ["googleAds"],
        contentUrl: row.contentUrl || null,
        originalFileName: row.originalFileName || file.name,
        mimeType: row.mimeType || mimeType,
        sizeBytes: row.sizeBytes ?? blob.size,
        width: row.width ?? generatedAsset.media.width,
        height: row.height ?? generatedAsset.media.height,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };

      // Store the logo in the reusable library only. It is not attached to
      // the campaign's official brand-logo requirement while still a draft.
      setAssetLibrary((current) => [
        savedAsset,
        ...current.filter((asset) => asset.id !== savedAsset.id),
      ]);
      setSavedCampaignAssetIds((current) => ({
        ...current,
        [generatedAsset.id]: savedAsset.id,
      }));
      setAssetNotice(
        `${savedAsset.name} was saved to the Asset Library as an AI-generated draft. It has not been attached to the campaign.`,
      );
      setAiCreativeNotice(
        `Saved ${generatedAsset.name} to the Asset Library as a draft logo concept. Review it before using an approved brand logo in a live campaign.`,
      );
      setAssetLibraryOpen(true);
    } catch (saveError) {
      setAiCreativeError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save the generated logo draft.",
      );
    } finally {
      setSavingCampaignAssetIds((current) =>
        current.filter((id) => id !== generatedAsset.id),
      );
    }
  };

  const reviewAiLogoAsset = async (
    asset: CampaignLibraryAsset,
    status: Exclude<AssetReviewStatus, "DRAFT">,
  ) => {
    if (!isAiStudioLogo(asset)) {
      setAssetNotice("Only AI-generated logo concepts can be reviewed here.");
      return;
    }

    if (reviewingAssetIds.includes(asset.id)) return;

    setReviewingAssetIds((current) => [...current, asset.id]);
    setAssetNotice("");
    setAssetLibraryError("");

    try {
      const token = await getToken();
      if (!token) {
        throw new Error("Unable to retrieve your authentication token.");
      }

      const response = await fetch(
        `${API_BASE_URL}/api/assets/${encodeURIComponent(asset.id)}/review`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ status }),
          cache: "no-store",
        },
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok || payload?.success === false || !payload?.asset) {
        throw new Error(
          payload?.message || `Logo review update failed (${response.status}).`,
        );
      }

      const row = payload.asset;
      const updatedAsset: CampaignLibraryAsset = {
        ...asset,
        reviewStatus: row.reviewStatus ?? status,
        reviewedAt: row.reviewedAt ?? new Date().toISOString(),
        reviewedByUserId: row.reviewedByUserId ?? null,
        name: String(row.name || asset.name),
      };

      setAssetLibrary((current) =>
        current.map((item) =>
          item.id === updatedAsset.id ? updatedAsset : item,
        ),
      );

      if (status === "REJECTED") {
        // A logo rejected after selection must not remain in the campaign draft.
        setAttachedCreativeAssetIds((current) =>
          current.filter((id) => id !== asset.id),
        );
        setCampaignAssetAssignments((current) => {
          const next = { ...current };
          delete next[asset.id];
          return next;
        });
        setAssetNotice(
          `${asset.name} was rejected and removed from this campaign's PMax logo assignments.`,
        );
      } else {
        setAssetNotice(
          `${asset.name} is approved. Select PMax logo or PMax landscape logo to attach it to this campaign.`,
        );
      }
    } catch (reviewError) {
      setAssetLibraryError(
        reviewError instanceof Error
          ? reviewError.message
          : "Unable to update the logo review status.",
      );
    } finally {
      setReviewingAssetIds((current) =>
        current.filter((id) => id !== asset.id),
      );
    }
  };

  const getLibraryTextParts = (asset: CampaignLibraryAsset) => {
    const raw = String(asset.textContent || "").trim();
    const blocks = raw
      .split(/\n\s*\n/)
      .map((part) => part.trim())
      .filter(Boolean);
    const ctaBlock = blocks.find((part) => /^CTA\s*:/i.test(part)) || "";
    const contentBlocks = blocks.filter((part) => !/^CTA\s*:/i.test(part));
    const headline = (contentBlocks[0] || raw).replace(/^Headline\s*:\s*/i, "").trim();
    const body = (contentBlocks[1] || contentBlocks[0] || raw)
      .replace(/^(Primary text|Description|Body)\s*:\s*/i, "")
      .trim();
    const callToAction = ctaBlock.replace(/^CTA\s*:\s*/i, "").trim();

    return { raw, headline, body, callToAction };
  };

  const appendLibraryText = (current: string, value: string) => {
    const additions = value
      .split(/\n+/)
      .map((part) => part.trim())
      .filter(Boolean);
    const existing = current
      .split(/\n+/)
      .map((part) => part.trim())
      .filter(Boolean);
    const next = [...existing];

    for (const item of additions) {
      if (!next.some((existingItem) => existingItem.toLowerCase() === item.toLowerCase())) {
        next.push(item);
      }
    }

    return next.join("\n");
  };

  const applyTextLibraryAsset = (
    asset: CampaignLibraryAsset,
    target:
      | "google-headline"
      | "google-long-headline"
      | "google-description"
      | "meta-primary-text"
      | "meta-headline"
      | "meta-description"
      | "meta-cta",
  ) => {
    const parts = getLibraryTextParts(asset);
    let appliedLabel = "";

    switch (target) {
      case "google-headline": {
        if (!selectedPlatforms.includes("googleAds")) return;
        const value = parts.headline || parts.raw;
        if (googleCampaignType === "SEARCH") {
          setGoogleSearchHeadlines((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "PERFORMANCE_MAX") {
          setPmaxHeadlines((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "DISPLAY") {
          setGoogleDisplayHeadlines((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "DEMAND_GEN" && googleDemandGenFormat === "MULTI_ASSET") {
          setGoogleDisplayHeadlines((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "APP") {
          setGoogleAppHeadlines((current) => appendLibraryText(current, value));
        } else {
          setAssetNotice("This Google campaign format does not use a reusable headline field here.");
          return;
        }
        appliedLabel = "Google headline";
        break;
      }
      case "google-long-headline": {
        if (!selectedPlatforms.includes("googleAds")) return;
        const value = parts.headline || parts.raw;
        if (googleCampaignType === "PERFORMANCE_MAX") {
          setPmaxLongHeadline((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "DISPLAY") {
          setGoogleDisplayLongHeadline((current) => appendLibraryText(current, value));
        } else {
          setAssetNotice("Long headlines are not used by the currently selected Google campaign format.");
          return;
        }
        appliedLabel = "Google long headline";
        break;
      }
      case "google-description": {
        if (!selectedPlatforms.includes("googleAds")) return;
        const value = parts.body || parts.raw;
        if (googleCampaignType === "SEARCH") {
          setGoogleSearchDescriptions((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "PERFORMANCE_MAX") {
          setPmaxDescriptions((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "DISPLAY") {
          setGoogleDisplayDescriptions((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "DEMAND_GEN" && googleDemandGenFormat === "MULTI_ASSET") {
          setGoogleDisplayDescriptions((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "APP") {
          setGoogleAppDescriptions((current) => appendLibraryText(current, value));
        } else {
          setAssetNotice("This Google campaign format does not use a reusable description field here.");
          return;
        }
        appliedLabel = "Google description";
        break;
      }
      case "meta-primary-text": {
        if (!selectedPlatforms.includes("metaAds")) return;
        setMetaPrimaryText(parts.body || parts.raw);
        appliedLabel = "Meta primary text";
        break;
      }
      case "meta-headline": {
        if (!selectedPlatforms.includes("metaAds")) return;
        setMetaAdHeadline(parts.headline || parts.raw);
        appliedLabel = "Meta headline";
        break;
      }
      case "meta-description": {
        if (!selectedPlatforms.includes("metaAds")) return;
        setMetaAdDescription(parts.body || parts.raw);
        appliedLabel = "Meta description";
        break;
      }
      case "meta-cta": {
        if (!selectedPlatforms.includes("metaAds") || !parts.callToAction) return;
        setMetaCallToAction(parts.callToAction.replace(/\s+/g, "_").toUpperCase());
        appliedLabel = "Meta call to action";
        break;
      }
    }

    if (appliedLabel) {
      setAttachedCreativeAssetIds((current) =>
        current.includes(asset.id) ? current : [...current, asset.id],
      );
      setAssetNotice(`${asset.name} applied to ${appliedLabel}. Existing campaign text was preserved and duplicate lines were skipped.`);
    }
  };

  const getCapabilityCopyKey = (
    copy: NonNullable<GenerateCreativeResponse["generatedCapabilityCopies"]>[number],
    item: NonNullable<GenerateCreativeResponse["generatedCapabilityCopies"]>[number]["texts"][number],
  ) => `${copy.targetId ?? copy.capabilityId}:${item.requirementId}:${item.textIndex}`;

  const getCapabilityCopyActionLabel = (
    copy: NonNullable<GenerateCreativeResponse["generatedCapabilityCopies"]>[number],
    item: NonNullable<GenerateCreativeResponse["generatedCapabilityCopies"]>[number]["texts"][number],
  ) => {
    if (copy.platform === "metaAds") {
      if (!selectedPlatforms.includes("metaAds")) return null;
      if (["PRIMARY_TEXT", "HEADLINE", "DESCRIPTION", "CALL_TO_ACTION"].includes(item.field)) {
        return "Use in Meta ad";
      }
      return null;
    }

    if (!selectedPlatforms.includes("googleAds")) return null;
    if (item.field === "HEADLINE") return "Use as Google headline";
    if (item.field === "LONG_HEADLINE") return "Use as Google long headline";
    if (item.field === "DESCRIPTION") return "Use as Google description";
    if (item.field === "BUSINESS_NAME" && googleCampaignType === "DISPLAY") {
      return "Use as business name";
    }
    return null;
  };

  const applyCapabilitySpecificCopy = (
    copy: NonNullable<GenerateCreativeResponse["generatedCapabilityCopies"]>[number],
    item: NonNullable<GenerateCreativeResponse["generatedCapabilityCopies"]>[number]["texts"][number],
  ) => {
    const key = getCapabilityCopyKey(copy, item);
    const value = item.text.trim();
    if (!value) return;

    if (copy.platform === "metaAds") {
      if (!selectedPlatforms.includes("metaAds")) {
        setAiCreativeError("Select Meta Ads in Campaign Basics before applying this copy.");
        return;
      }

      switch (item.field) {
        case "PRIMARY_TEXT":
          setMetaPrimaryText(value);
          break;
        case "HEADLINE":
          setMetaAdHeadline(value);
          break;
        case "DESCRIPTION":
          setMetaAdDescription(value);
          break;
        case "CALL_TO_ACTION": {
          const nativeCta = value.toUpperCase().replace(/[\s-]+/g, "_");
          const supportedCtas = [
            "APPLY_NOW",
            "DOWNLOAD",
            "GET_QUOTE",
            "LEARN_MORE",
            "SIGN_UP",
            "SUBSCRIBE",
            "SHOP_NOW",
            "CONTACT_US",
          ];
          if (!supportedCtas.includes(nativeCta)) {
            setAiCreativeError(
              `“${value}” is not a supported selectable Meta call to action. Choose one of the available CTA options in Ad Creation.`,
            );
            return;
          }
          if (metaDestinationType === "APP" || metaDestinationType === "MESSAGING" || metaCatalogCreativeEnabled) {
            setAiCreativeError(
              "The selected Meta destination uses a fixed call to action. The generated CTA cannot override it.",
            );
            return;
          }
          setMetaCallToAction(nativeCta);
          break;
        }
        default:
          setAiCreativeError("This generated text field is not editable in the current Meta ad form.");
          return;
      }

      setAiCreativeError("");
      setAiCreativeNotice(
        `${item.field.replaceAll("_", " ")} applied to the Meta Ad Creation fields. Review or edit it before preparing the campaign.`,
      );
      setAppliedCapabilityCopyKeys((current) => ({ ...current, [key]: true }));
      return;
    }

    if (!selectedPlatforms.includes("googleAds")) {
      setAiCreativeError("Select Google Ads in Campaign Basics before applying this copy.");
      return;
    }
    if (copy.campaignType !== googleCampaignType) {
      setAiCreativeError(
        `This copy was generated for Google ${copy.campaignType.replaceAll("_", " ")}. Switch the Google campaign type to match before applying it.`,
      );
      return;
    }

    let appliedLabel = "";
    switch (item.field) {
      case "HEADLINE":
        if (googleCampaignType === "SEARCH") {
          setGoogleSearchHeadlines((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "PERFORMANCE_MAX") {
          setPmaxHeadlines((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "DISPLAY" ||
          (googleCampaignType === "DEMAND_GEN" && googleDemandGenFormat === "MULTI_ASSET")) {
          setGoogleDisplayHeadlines((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "APP") {
          setGoogleAppHeadlines((current) => appendLibraryText(current, value));
        } else {
          setAiCreativeError("The selected Google format has no headline field in this builder step.");
          return;
        }
        appliedLabel = "Google headlines";
        break;
      case "LONG_HEADLINE":
        if (googleCampaignType === "PERFORMANCE_MAX") {
          setPmaxLongHeadline((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "DISPLAY") {
          setGoogleDisplayLongHeadline(value);
        } else {
          setAiCreativeError("Long headlines are not available for the selected Google campaign type in this builder.");
          return;
        }
        appliedLabel = "Google long headline";
        break;
      case "DESCRIPTION":
        if (googleCampaignType === "SEARCH") {
          setGoogleSearchDescriptions((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "PERFORMANCE_MAX") {
          setPmaxDescriptions((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "DISPLAY" ||
          (googleCampaignType === "DEMAND_GEN" && googleDemandGenFormat === "MULTI_ASSET")) {
          setGoogleDisplayDescriptions((current) => appendLibraryText(current, value));
        } else if (googleCampaignType === "APP") {
          setGoogleAppDescriptions((current) => appendLibraryText(current, value));
        } else {
          setAiCreativeError("The selected Google format has no description field in this builder step.");
          return;
        }
        appliedLabel = "Google descriptions";
        break;
      case "BUSINESS_NAME":
        if (googleCampaignType !== "DISPLAY") {
          setAiCreativeError("Business name copy can only be applied to the current Google Display form.");
          return;
        }
        setGoogleDisplayBusinessName(value);
        appliedLabel = "Google Display business name";
        break;
      default:
        setAiCreativeError(
          `${item.field.replaceAll("_", " ")} cannot currently be applied to a Google field in this builder.`,
        );
        return;
    }

    setAiCreativeError("");
    setAiCreativeNotice(
      `${item.field.replaceAll("_", " ")} added to ${appliedLabel}. Existing Google text was preserved and duplicate lines were skipped. Review or edit it before preparing the campaign.`,
    );
    setAppliedCapabilityCopyKeys((current) => ({ ...current, [key]: true }));
  };

  const GOOGLE_PMAX_CAPABILITY_ID = "google-performance-max-asset-group";
  const GOOGLE_PMAX_REQUIREMENTS = {
    LOGO: "google-pmax-logo-images",
    LANDSCAPE: "google-pmax-landscape-images",
    SQUARE: "google-pmax-square-images",
    PORTRAIT: "google-pmax-portrait-images",
    LANDSCAPE_LOGO: "google-pmax-landscape-logo-images",
  } as const;

  const placeholderMetaIds = new Set([
    "123456789012345",
    "123456789",
    "987654321",
    "600000000000001",
    "600000000000002",
    "600000000000003",
  ]);

  const inputClass =
    "mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
  const labelClass = "text-sm font-semibold text-slate-700";
  const muiFieldSx = {
    mt: 1,
    "& .MuiOutlinedInput-root": {
      borderRadius: "12px",
      backgroundColor: "#fff",
    },
    "& .MuiInputBase-input": { fontSize: "0.875rem" },
    "& .MuiInputLabel-root": { fontSize: "0.875rem" },
  };
  const selectedObjective = objectives.find((item) => item.value === objective);

  const filteredCampaignRecords = useMemo(() => {
    const query = campaignSearch.trim().toLowerCase();
    return campaignRecords.filter((record: any) => {
      const matchesQuery =
        !query ||
        [
          record.name,
          record.id,
          record.campaignType,
          record.objective,
          record.accountLabel,
        ].some((value) =>
          String(value ?? "")
            .toLowerCase()
            .includes(query),
        );
      const matchesPlatform =
        campaignPlatformFilter === "ALL" ||
        (campaignPlatformFilter === "GOOGLE" &&
          record.provider === "googleAds") ||
        (campaignPlatformFilter === "META" && record.provider === "metaAds") ||
        (campaignPlatformFilter === "BOTH" &&
          (record.provider === "both" ||
            campaignRecords.some(
              (candidate: any) =>
                candidate.groupId === record.groupId &&
                candidate.provider !== record.provider,
            )));
      const matchesStatus =
        campaignStatusFilter === "ALL" ||
        record.status === campaignStatusFilter;
      return matchesQuery && matchesPlatform && matchesStatus;
    });
  }, [
    campaignRecords,
    campaignSearch,
    campaignPlatformFilter,
    campaignStatusFilter,
  ]);

  const selectedCampaign =
    campaignRecords.find((record) => record.id === selectedCampaignId) ??
    campaignRecords[0] ??
    null;

  const campaignMetrics = useMemo(
    () => ({
      total: campaignRecords.filter((record) => record.status !== "ARCHIVED")
        .length,
      active: campaignRecords.filter((record) => record.status === "ACTIVE")
        .length,
      paused: campaignRecords.filter((record) => record.status === "PAUSED")
        .length,
      drafts: campaignRecords.filter((record) => record.status === "DRAFT")
        .length,
      attention: campaignRecords.filter((record) => record.status === "FAILED")
        .length,
    }),
    [campaignRecords],
  );

  const filteredAssetLibrary = useMemo(() => {
    const query = assetLibrarySearch.trim().toLowerCase();
    return assetLibrary.filter((asset) => {
      const matchesType =
        assetLibraryFilter === "ALL" || asset.kind === assetLibraryFilter;
      if (!matchesType) return false;
      if (!query) return true;
      return [asset.name, asset.kind, asset.origin, asset.prompt, asset.textContent, asset.googlePack?.formatLabel]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [assetLibrary, assetLibraryFilter, assetLibrarySearch]);

  const applyGoogleCopyPack = (pack: GoogleCreativePack) => {
    if (!selectedPlatforms.includes("googleAds")) {
      setCreativeStudioNotice(
        "Select Google Ads in Campaign Basics before applying Google ad assets.",
      );
      return false;
    }
    if (
      pack.campaignType !== googleCampaignType ||
      (pack.campaignType === "DEMAND_GEN" &&
        pack.subFormat !== googleDemandGenFormat)
    ) {
      setCreativeStudioNotice(
        `This pack was created for Google ${pack.campaignType}${pack.subFormat ? ` / ${pack.subFormat}` : ""}. Match the current campaign type and ad format before reusing it.`,
      );
      return false;
    }

    const headlines = pack.headlines.join("\n");
    const descriptions = pack.descriptions.join("\n");
    if (googleCampaignType === "SEARCH") {
      setGoogleSearchHeadlines(headlines);
      setGoogleSearchDescriptions(descriptions);
    } else if (googleCampaignType === "PERFORMANCE_MAX") {
      setPmaxHeadlines(headlines);
      setPmaxLongHeadline(pack.longHeadlines[0] || "");
      setPmaxDescriptions(descriptions);
    } else if (googleCampaignType === "DISPLAY") {
      setGoogleDisplayHeadlines(pack.headlines.slice(0, 5).join("\n"));
      setGoogleDisplayLongHeadline(pack.longHeadlines[0] || "");
      setGoogleDisplayDescriptions(descriptions);
    } else if (googleCampaignType === "DEMAND_GEN") {
      if (googleDemandGenFormat === "MULTI_ASSET") {
        setGoogleDisplayHeadlines(pack.headlines.slice(0, 5).join("\n"));
        setGoogleDisplayDescriptions(descriptions);
      } else if (googleDemandGenFormat === "CAROUSEL" && pack.imageUrl) {
        setGoogleDemandGenCarouselCards(
          `${pack.headlines[0]} | ${pack.imageUrl} | ${pack.finalUrl}`,
        );
      }
    } else if (googleCampaignType === "APP") {
      setGoogleAppHeadlines(pack.headlines.slice(0, 5).join("\n"));
      setGoogleAppDescriptions(descriptions);
    }

    if (pack.businessName?.trim()) {
      if (googleCampaignType === "PERFORMANCE_MAX") {
        setPmaxBusinessName(pack.businessName.trim());
      } else if (googleCampaignType === "DISPLAY") {
        setGoogleDisplayBusinessName(pack.businessName.trim());
      }
    }

    return true;
  };

  const applyGoogleCreativeVariation = (variation: CreativeVariation) => {
    if (!variation.googlePack || !applyGoogleCopyPack(variation.googlePack))
      return;
    const ratio = variation.googleAspectRatio;
    let mediaNote = "";

    if (variation.kind === "IMAGE") {
      if (googleCampaignType === "PERFORMANCE_MAX") {
        if (ratio === "1.91:1")
          setPmaxLandscapeImageUrl(variation.googleMediaUrl);
        else if (ratio === "1:1")
          setPmaxSquareImageUrl(variation.googleMediaUrl);
        else if (ratio === "4:5")
          setPmaxPortraitImageUrl(variation.googleMediaUrl);
        else
          mediaNote =
            "The image ratio does not match a Performance Max image slot. Choose 1.91:1, 1:1 or 4:5; no automatic crop was created.";
      } else if (googleCampaignType === "DISPLAY") {
        if (ratio === "1:1")
          setGoogleDisplaySquareImageUrl(variation.googleMediaUrl);
        else if (ratio === "1.91:1" || ratio === "16:9")
          setGoogleDisplayImageUrl(variation.googleMediaUrl);
        else
          mediaNote =
            "Responsive Display uses landscape and square image slots. This image needs a compatible crop before it can be used.";
      } else if (googleCampaignType === "DEMAND_GEN") {
        if (googleDemandGenFormat === "CAROUSEL") {
          setGoogleDemandGenCarouselCards(
            `${variation.headline} | ${variation.googleMediaUrl} | ${variation.googlePack.finalUrl}`,
          );
        } else if (googleDemandGenFormat === "MULTI_ASSET") {
          if (ratio === "1:1")
            setGoogleDisplaySquareImageUrl(variation.googleMediaUrl);
          else if (ratio === "1.91:1" || ratio === "16:9")
            setGoogleDisplayImageUrl(variation.googleMediaUrl);
          else
            mediaNote =
              "Choose a square or landscape image for this Demand Gen multi-asset concept.";
        } else {
          mediaNote =
            "This Demand Gen format is not a social-post image slot. Choose a compatible image format or use the video/product-feed inputs.";
        }
      } else if (googleCampaignType === "APP") {
        setGoogleAppImageUrls((current) =>
          [
            variation.googleMediaUrl,
            ...current
              .split(/[\n,]+/)
              .map((value) => value.trim())
              .filter(Boolean),
          ]
            .filter((value, index, values) => values.indexOf(value) === index)
            .slice(0, 20)
            .join("\n"),
        );
      } else if (googleCampaignType === "SEARCH") {
        mediaNote =
          "Google Search Responsive Search Ads are text-based. The image was saved to the Asset Library but was not attached to the Search ad.";
      } else if (["SHOPPING", "HOTEL"].includes(googleCampaignType)) {
        mediaNote =
          googleCampaignType === "SHOPPING"
            ? "Shopping ad imagery comes from the linked Merchant Center product feed; this generic image was not attached to the feed."
            : "Hotel ads use eligible Hotel Center property/listing data; this social-style image was not attached to a Hotel ad.";
      }
    } else {
      mediaNote =
        ["PERFORMANCE_MAX", "DISPLAY", "APP"].includes(googleCampaignType) ||
          (googleCampaignType === "DEMAND_GEN" &&
            googleDemandGenFormat === "VIDEO_RESPONSIVE")
          ? "The video concept is only a demo reference. This Google format requires an uploaded / YouTube-hosted video asset ID; an example MP4 URL cannot be used as that ID."
          : googleCampaignType === "SEARCH"
            ? "Google Search Responsive Search Ads are text-based. This video was saved as a reusable library concept, not attached to the Search ad."
            : googleCampaignType === "SHOPPING"
              ? "Shopping product visuals come from the Merchant Center feed; this video concept was not attached to the product feed."
              : googleCampaignType === "HOTEL"
                ? "Hotel ads use Hotel Center property and price data; this video concept was not attached to the listing."
                : "This selected Google ad format does not take a standalone video post. Choose the video-responsive format and provide a hosted video ID if supported.";
    }

    const googleVisualCanMap =
      variation.kind === "IMAGE" &&
      ((googleCampaignType === "PERFORMANCE_MAX" &&
        ["1.91:1", "1:1", "4:5"].includes(ratio)) ||
        (googleCampaignType === "DISPLAY" &&
          ["1.91:1", "1:1", "16:9"].includes(ratio)) ||
        (googleCampaignType === "APP" &&
          ["1:1", "4:5", "9:16", "16:9"].includes(ratio)) ||
        (googleCampaignType === "DEMAND_GEN" &&
          ["MULTI_ASSET", "CAROUSEL"].includes(googleDemandGenFormat) &&
          ["1.91:1", "1:1", "4:5"].includes(ratio)));
    const googleCopyCanMap =
      ["SEARCH", "PERFORMANCE_MAX", "DISPLAY", "APP"].includes(
        googleCampaignType,
      ) ||
      (googleCampaignType === "DEMAND_GEN" &&
        ["MULTI_ASSET", "CAROUSEL"].includes(googleDemandGenFormat) &&
        variation.kind === "IMAGE");

    if (variation.kind === "IMAGE" && googleVisualCanMap) {
      const googleMediaAssetId = `${variation.id}-GOOGLE-MEDIA`;
      const googleMediaAsset: LibraryAsset = {
        id: googleMediaAssetId,
        name: `${variation.name} · Google ${googleCampaignType} · ${variation.googleAspectRatio}`,
        kind: "IMAGE",
        url: variation.googleMediaUrl,
        addedAt: new Date().toLocaleString(),
        origin: "AI_STUDIO",
        prompt: variation.prompt,
        aspectRatio: variation.googleAspectRatio,
        platformTargets: ["googleAds"],
      };
      setAssetLibrary((current) =>
        current.some((asset) => asset.id === googleMediaAssetId)
          ? current
          : [googleMediaAsset, ...current],
      );
      if (googleVisualCanMap) {
        setAttachedCreativeAssetIds((current) =>
          current.includes(googleMediaAssetId)
            ? current
            : [...current, googleMediaAssetId],
        );
      }
    }

    const copyAssetId = `${variation.id}-GOOGLE-COPY`;
    const copyAsset: LibraryAsset = {
      id: copyAssetId,
      name: `${variation.name} · Google ${variation.googlePack.formatLabel}`,
      kind: "TEXT",
      url: "",
      addedAt: new Date().toLocaleString(),
      origin: "AI_STUDIO",
      platformTargets: ["googleAds"],
      googlePack: variation.googlePack,
    };
    setAssetLibrary((current) =>
      current.some((asset) => asset.id === copyAssetId)
        ? current
        : [copyAsset, ...current],
    );
    if (googleCopyCanMap) {
      setAttachedCreativeAssetIds((current) =>
        current.includes(copyAssetId) ? current : [...current, copyAssetId],
      );
    }

    setCreativeStudioNotice(
      `${googleCopyCanMap ? `Google ${variation.googlePack.formatLabel} assets applied to the ${googleCampaignType} draft.` : `This ${variation.googlePack.formatLabel} concept was saved to the Asset Library; this format is driven by feed / listing data or a separately hosted video, so the demo text pack was not applied to campaign fields.`}${mediaNote ? ` ${mediaNote}` : ""}`,
    );
    setWorkspaceView("builder");
    markStepReached(4);
    clearPreview();
  };

  const generateCampaignCreatives = async () => {
    setAiCreativeError("");
    setAiCreativeNotice("");
    setCampaignAssetErrors([]);
    setCampaignGeneratedAssets([]);
    setGeneratedCapabilityCopies([]);
    setAppliedCapabilityCopyKeys({});
    setCreativeBrandIdentity(null);
    setCreativeVariations([]);
    setSelectedCreativeId(null);
    setAiCreativeMeta(null);

    const brief = aiCreativePrompt.trim();
    if (brief.length < 8) {
      setAiCreativeError("Enter a creative brief with at least 8 characters.");
      return;
    }
    if (brief.length > 2000) {
      setAiCreativeError("The creative brief must not exceed 2000 characters.");
      return;
    }
    if (selectedPlatforms.length === 0) {
      setAiCreativeError(
        "Select Google Ads, Meta Ads, or both in Campaign Basics first.",
      );
      return;
    }
    if (websiteUrl.trim()) {
      try {
        const parsed = new URL(websiteUrl.trim());
        if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
      } catch {
        setAiCreativeError(
          "Enter a valid HTTP or HTTPS website URL in Campaign Basics.",
        );
        return;
      }
    }

    try {
      setAiCreativeGenerating(true);
      const token = await getToken();
      if (!token)
        throw new Error("Unable to retrieve your authentication token.");

      const googleNeedsVisual =
        selectedPlatforms.includes("googleAds") &&
        !["SEARCH", "SHOPPING", "HOTEL"].includes(googleCampaignType) &&
        !(
          googleCampaignType === "DEMAND_GEN" &&
          ["VIDEO_RESPONSIVE", "PRODUCT_FEED"].includes(googleDemandGenFormat)
        );

      const templateProfile = templatePersonalization?.profile;
      const templateCampaignDetails = templatePersonalization?.campaign;
      const locationOverride = templateCampaignDetails?.locationOverride?.trim() ?? "";
      const personalizationContextLines = [
        templateProfile?.industry ? `Industry from saved profile: ${templateProfile.industry}` : "",
        templateProfile?.businessModel ? `Business model from saved profile: ${templateProfile.businessModel}` : "",
        locationOverride
          ? `Campaign location override (use instead of saved locations): ${locationOverride}`
          : templateProfile?.location ? `Business location from saved profile: ${templateProfile.location}` : "",
        !locationOverride && templateProfile?.serviceAreas?.length
          ? `Service areas from saved profile: ${templateProfile.serviceAreas.join(", ")}`
          : "",
        templateCampaignDetails?.businessContext ? `Business context supplied in Template Finder: ${templateCampaignDetails.businessContext}` : "",
        templateCampaignDetails?.productOrService ? `Product or service: ${templateCampaignDetails.productOrService}` : "",
        templateCampaignDetails?.targetCustomer ? `Target customer: ${templateCampaignDetails.targetCustomer}` : "",
        templateCampaignDetails?.differentiator ? `Differentiator: ${templateCampaignDetails.differentiator}` : "",
        templateCampaignDetails?.workflow ? `Workflow or use case: ${templateCampaignDetails.workflow}` : "",
        templateCampaignDetails?.offer ? `Confirmed offer: ${templateCampaignDetails.offer}` : "",
      ].filter(Boolean);
      const contextualPrompt = [
        brief,
        `Business: ${businessName.trim() || "Advertiser"}`,
        ...(creativeBriefFromTemplate
          ? [
              `Campaign: ${campaignName.trim() || "Advertising campaign"}`,
              ...personalizationContextLines,
              "Use the supplied saved-profile values and campaign-specific details as the only source for business facts. Use the selected template's group and ad descriptions as the ad-level intent.",
              ...(locationOverride
                ? ["The campaign location override is authoritative and supersedes all saved profile location and service-area references."]
                : []),
              "Do not infer missing products, services, target customers, differentiators, use cases, locations, prices, offers, discounts, guarantees, awards, testimonials or performance claims.",
            ]
          : [
              `Product or service: ${description.trim() || "Use the exact product or service described in the creative brief"}`,
              `Campaign: ${campaignName.trim() || "Advertising campaign"}`,
            ]),
        "The visual must directly represent the product or service described in the brief. Do not introduce unrelated products, objects, industries, locations or stock-photo subjects.",
        "Create a polished commercial advertising image. Do not render text, logos, fake UI, watermarks, or unrelated objects inside the image.",
      ].join(". ");

      const creativeTargets: GenerateCreativeRequest["creativeTargets"] = [];
      const assetRequests: GenerateCreativeRequest["assetRequests"] = [];
      const templateGenerationNotes: string[] = [];

      const addTarget = (
        capabilityId: string,
        platform: "googleAds" | "metaAds",
        campaignType: string,
        adFormat: string,
        providerObjective?: string,
        templateAd?: CreativeTemplateAdContext,
      ) => {
        const targetId = templateAd
          ? `${templateAd.groupType}:${templateAd.groupId}:${templateAd.adId}`
          : undefined;
        creativeTargets.push({
          capabilityId,
          ...(targetId ? { targetId } : {}),
          ...(templateAd ? { templateAd } : {}),
          platform,
          campaignType,
          adFormat,
          ...(providerObjective ? { providerObjective } : {}),
        });
      };

      const addImageRequest = (
        capabilityId: string,
        requirementId: string,
        requestedCount: number,
        aspectRatio: CreativeAspectRatio,
        targetId?: string,
      ) => {
        assetRequests.push({
          capabilityId,
          ...(targetId ? { targetId } : {}),
          requirementId,
          requestedCount,
          mediaType: "IMAGE",
          aspectRatio,
        });
      };

      if (templateCampaignHierarchy) {
        const templateCampaign = templateCampaignHierarchy.campaign;

        if (selectedPlatforms.includes("googleAds") && templateCampaign.googleAds) {
          if (templateCampaign.googleAds.campaignType === "PERFORMANCE_MAX") {
            const assetGroups = templateCampaign.googleAds.assetGroups ?? [];
            if (assetGroups.length === 0) {
              templateGenerationNotes.push("The selected Performance Max template has no Asset Groups to generate creatives for.");
            }
            for (const assetGroup of assetGroups) {
              const templateAd: CreativeTemplateAdContext = {
                campaignName: templateCampaign.name,
                groupType: "GOOGLE_ASSET_GROUP",
                groupId: assetGroup.id,
                groupName: assetGroup.name,
                adId: assetGroup.id,
                adName: assetGroup.name,
                adDescription: "Performance Max Asset Group creative for " + assetGroup.name,
                seedCopy: [
                  ...assetGroup.headlines,
                  ...assetGroup.longHeadlines,
                  ...assetGroup.descriptions,
                ].slice(0, 12),
              };
              const capabilityId = "google-performance-max-asset-group";
              const targetId = "GOOGLE_ASSET_GROUP:" + assetGroup.id + ":" + assetGroup.id;
              addTarget(
                capabilityId,
                "googleAds",
                "PERFORMANCE_MAX",
                "ASSET_GROUP",
                googleMarketingObjective,
                templateAd,
              );
              if (!aiCreativeTextOnly) {
                addImageRequest(capabilityId, "google-pmax-landscape-images", 1, "1.91:1", targetId);
                addImageRequest(capabilityId, "google-pmax-square-images", 1, "1:1", targetId);
                addImageRequest(capabilityId, "google-pmax-portrait-images", 1, "4:5", targetId);
                if (aiCreativeGeneratePmaxLogoConcepts && businessName.trim()) {
                  addImageRequest(capabilityId, "google-pmax-square-logo", 1, "1:1", targetId);
                  addImageRequest(capabilityId, "google-pmax-landscape-logo", 1, "4:1" as CreativeAspectRatio, targetId);
                }
              }
            }
          } else {
          for (const group of templateCampaign.googleAds.adGroups) {
            for (const ad of group.ads) {
              const templateAd: CreativeTemplateAdContext = {
                campaignName: templateCampaign.name,
                groupType: "GOOGLE_AD_GROUP",
                groupId: group.id,
                groupName: group.name,
                adId: ad.id,
                adName: ad.name,
                adDescription: [group.description, ...ad.descriptions.slice(0, 1)].filter(Boolean).join(" "),
                seedCopy: [...ad.headlines, ...ad.descriptions].slice(0, 12),
              };
              const targetId = `GOOGLE_AD_GROUP:${group.id}:${ad.id}`;

              if (ad.format === "RESPONSIVE_SEARCH_AD") {
                addTarget("google-search-responsive-search", "googleAds", "SEARCH", "RESPONSIVE_SEARCH", googleMarketingObjective, templateAd);
              } else if (ad.format === "RESPONSIVE_DISPLAY_AD") {
                const capabilityId = "google-display-responsive-display";
                addTarget(capabilityId, "googleAds", "DISPLAY", "RESPONSIVE_DISPLAY", googleMarketingObjective, templateAd);
                if (!aiCreativeTextOnly) {
                  addImageRequest(capabilityId, "google-display-landscape-images", 1, "1.91:1", targetId);
                  addImageRequest(capabilityId, "google-display-square-images", 1, "1:1", targetId);
                }
              } else if (ad.format === "DEMAND_GEN_AD") {
                if (googleDemandGenFormat === "CAROUSEL") {
                  const capabilityId = "google-demand-gen-carousel";
                  addTarget(capabilityId, "googleAds", "DEMAND_GEN", "CAROUSEL", googleMarketingObjective, templateAd);
                  if (!aiCreativeTextOnly) {
                    addImageRequest(capabilityId, "google-demand-gen-carousel-card-images", Math.max(2, Math.min(5, aiCreativeVariationCount)), "1:1", targetId);
                  }
                } else if (googleDemandGenFormat === "MULTI_ASSET") {
                  const capabilityId = "google-demand-gen-single-image";
                  addTarget(capabilityId, "googleAds", "DEMAND_GEN", "SINGLE_IMAGE", googleMarketingObjective, templateAd);
                  if (!aiCreativeTextOnly) {
                    addImageRequest(capabilityId, "google-demand-gen-landscape-images", 1, "1.91:1", targetId);
                    addImageRequest(capabilityId, "google-demand-gen-square-images", 1, "1:1", targetId);
                    addImageRequest(capabilityId, "google-demand-gen-portrait-images", 1, "4:5", targetId);
                  }
                } else {
                  templateGenerationNotes.push(`Google ad “${ad.name}” requires the ${googleDemandGenFormat} format, which does not have an image-generation capability enabled yet.`);
                }
              } else {
                templateGenerationNotes.push(`Google ad “${ad.name}” uses ${ad.format}; AI generation for this format is not available yet.`);
              }
            }
          }
          }
        }

        if (selectedPlatforms.includes("metaAds") && templateCampaign.metaAds) {
          const metaObjective = objective ? metaObjectiveMap[objective] : undefined;
          for (const adSet of templateCampaign.metaAds.adSets) {
            for (const ad of adSet.ads) {
              const templateAd: CreativeTemplateAdContext = {
                campaignName: templateCampaign.name,
                groupType: "META_AD_SET",
                groupId: adSet.id,
                groupName: adSet.name,
                adId: ad.id,
                adName: ad.name,
                adDescription: [adSet.description, ad.description].filter(Boolean).join(" "),
                seedCopy: [ad.primaryText, ad.headline, ad.description, ad.callToAction].filter(Boolean),
              };
              const targetId = `META_AD_SET:${adSet.id}:${ad.id}`;

              if (ad.format === "SINGLE_IMAGE") {
                const capabilityId = "meta-single-image";
                addTarget(capabilityId, "metaAds", "OBJECTIVE_BASED", "SINGLE_IMAGE", metaObjective, templateAd);
                if (!aiCreativeTextOnly) {
                  const ratios: CreativeAspectRatio[] = ["1:1", "4:5", "1.91:1", "9:16"];
                  const ratio = ratios.includes(aiCreativeAspectRatio) ? aiCreativeAspectRatio : "1:1";
                  addImageRequest(capabilityId, "meta-single-primary-image", 1, ratio, targetId);
                }
              } else if (ad.format === "CAROUSEL") {
                const capabilityId = "meta-carousel";
                addTarget(capabilityId, "metaAds", "OBJECTIVE_BASED", "CAROUSEL", metaObjective, templateAd);
                if (!aiCreativeTextOnly) {
                  addImageRequest(capabilityId, "meta-carousel-card-images", Math.max(2, Math.min(5, aiCreativeVariationCount)), "1:1", targetId);
                }
              } else {
                templateGenerationNotes.push(`Meta ad “${ad.name}” uses ${ad.format}; video generation is not available in AI Creative Studio yet.`);
              }
            }
          }
        }

        if (creativeTargets.length === 0) {
          throw new Error(
            templateGenerationNotes.length
              ? templateGenerationNotes.join(" ")
              : "No selected template ads have a supported AI generation format.",
          );
        }
      } else {
      // Capability targets are always sent so text-only requests still receive
      // copy that matches the selected ad format. Only media requests are gated
      // by text-only mode.
      if (selectedPlatforms.includes("googleAds")) {
        if (googleCampaignType === "SEARCH") {
          addTarget(
            "google-search-responsive-search",
            "googleAds",
            "SEARCH",
            "RESPONSIVE_SEARCH",
          );
        } else if (googleCampaignType === "DISPLAY") {
          const capabilityId = "google-display-responsive-display";
          addTarget(
            capabilityId,
            "googleAds",
            "DISPLAY",
            "RESPONSIVE_DISPLAY",
          );
          if (!aiCreativeTextOnly) {
            addImageRequest(
              capabilityId,
              "google-display-landscape-images",
              1,
              "1.91:1",
            );
            addImageRequest(
              capabilityId,
              "google-display-square-images",
              1,
              "1:1",
            );
          }
        } else if (googleCampaignType === "PERFORMANCE_MAX") {
          const capabilityId = "google-performance-max-asset-group";
          addTarget(
            capabilityId,
            "googleAds",
            "PERFORMANCE_MAX",
            "ASSET_GROUP",
          );
          if (!aiCreativeTextOnly) {
            addImageRequest(
              capabilityId,
              "google-pmax-landscape-images",
              1,
              "1.91:1",
            );
            addImageRequest(
              capabilityId,
              "google-pmax-square-images",
              1,
              "1:1",
            );
            addImageRequest(
              capabilityId,
              "google-pmax-portrait-images",
              1,
              "4:5",
            );
            if (aiCreativeGeneratePmaxLogoConcepts && businessName.trim()) {
              addImageRequest(
                capabilityId,
                "google-pmax-square-logo",
                1,
                "1:1",
              );
              addImageRequest(
                capabilityId,
                "google-pmax-landscape-logo",
                1,
                "4:1" as CreativeAspectRatio,
              );
            }
          }
        } else if (googleCampaignType === "DEMAND_GEN") {
          if (googleDemandGenFormat === "CAROUSEL") {
            const capabilityId = "google-demand-gen-carousel";
            addTarget(capabilityId, "googleAds", "DEMAND_GEN", "CAROUSEL");
            if (!aiCreativeTextOnly) {
              addImageRequest(
                capabilityId,
                "google-demand-gen-carousel-card-images",
                Math.max(2, aiCreativeVariationCount),
                "1:1",
              );
            }
          } else if (googleDemandGenFormat === "MULTI_ASSET") {
            const capabilityId = "google-demand-gen-single-image";
            addTarget(
              capabilityId,
              "googleAds",
              "DEMAND_GEN",
              "SINGLE_IMAGE",
            );
            if (!aiCreativeTextOnly) {
              addImageRequest(
                capabilityId,
                "google-demand-gen-landscape-images",
                1,
                "1.91:1",
              );
              addImageRequest(
                capabilityId,
                "google-demand-gen-square-images",
                1,
                "1:1",
              );
              addImageRequest(
                capabilityId,
                "google-demand-gen-portrait-images",
                1,
                "4:5",
              );
            }
          }
          // VIDEO_RESPONSIVE and PRODUCT_FEED remain copy-only/unmapped here.
        }
      }

      // Meta Ads: capability text is generated in both modes; images only in image mode.
      if (selectedPlatforms.includes("metaAds")) {
        const metaObjective = objective
          ? metaObjectiveMap[objective]
          : undefined;

        if (metaCreativeFormat === "SINGLE_IMAGE") {
          const capabilityId = "meta-single-image";
          const allowedMetaRatios: CreativeAspectRatio[] = [
            "1:1",
            "4:5",
            "1.91:1",
            "9:16",
          ];
          const ratio = allowedMetaRatios.includes(aiCreativeAspectRatio)
            ? aiCreativeAspectRatio
            : "1:1";

          addTarget(
            capabilityId,
            "metaAds",
            "OBJECTIVE_BASED",
            "SINGLE_IMAGE",
            metaObjective,
          );
          if (!aiCreativeTextOnly) {
            addImageRequest(
              capabilityId,
              "meta-single-primary-image",
              1,
              ratio,
            );
          }
        } else if (metaCreativeFormat === "CAROUSEL") {
          const capabilityId = "meta-carousel";
          const ratio: CreativeAspectRatio = ["1:1", "4:5"].includes(
            aiCreativeAspectRatio,
          )
            ? aiCreativeAspectRatio
            : "1:1";

          addTarget(
            capabilityId,
            "metaAds",
            "OBJECTIVE_BASED",
            "CAROUSEL",
            metaObjective,
          );
          if (!aiCreativeTextOnly) {
            addImageRequest(
              capabilityId,
              "meta-carousel-card-images",
              Math.max(2, aiCreativeVariationCount),
              ratio,
            );
          }
        }
        // SINGLE_VIDEO is intentionally excluded until a real video provider exists.
      }
      }

      const requestBody: GenerateCreativeRequest = {
        prompt: contextualPrompt,
        creativeKind: "IMAGE",
        creativeStyle: aiCreativeStyle,
        aspectRatio: aiCreativeAspectRatio,
        googleAspectRatio: googleNeedsVisual
          ? googleCreativeAspectRatio
          : aiCreativeAspectRatio,
        campaignType: googleCampaignType,
        demandGenFormat: googleDemandGenFormat,
        platforms: selectedPlatforms.filter(
          (platform): platform is "googleAds" | "metaAds" =>
            platform === "googleAds" || platform === "metaAds",
        ),
        numberOfVariations: aiCreativeVariationCount,
        textOnly: aiCreativeTextOnly,
        brandContext: {
          businessName: businessName.trim() || undefined,
          productHint: templatePersonalization?.campaign?.productOrService?.trim()
            || (creativeBriefFromTemplate ? undefined : description.trim() || undefined),
          websiteUrl: websiteUrl.trim() || undefined,
        },
        creativeTargets,
        assetRequests,
      };

      const response = await fetch(`${API_BASE_URL}/api/ai-creative/generate`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(requestBody),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => null);
      if (!payload || typeof payload !== "object") {
        throw new Error(
          `AI generation returned an invalid response (HTTP ${response.status}).`,
        );
      }
      if (!response.ok || payload.success !== true) {
        throw new Error(
          typeof payload.message === "string"
            ? payload.message
            : `AI generation failed (HTTP ${response.status}).`,
        );
      }

      const data = payload as GenerateCreativeResponse;
      if (!Array.isArray(data.variations)) {
        throw new Error(
          "AI generation returned an invalid variations collection.",
        );
      }
      if (!Array.isArray(data.generatedAssets)) {
        throw new Error(
          "AI generation returned an invalid campaign assets collection.",
        );
      }

      const validVariations = data.variations.filter(
        (item) =>
          item &&
          typeof item.id === "string" &&
          typeof item.name === "string" &&
          typeof item.headline === "string" &&
          typeof item.primaryText === "string" &&
          typeof item.url === "string",
      );
      const validAssets = data.generatedAssets.filter(
        (asset) =>
          asset &&
          typeof asset.id === "string" &&
          typeof asset.capabilityId === "string" &&
          typeof asset.requirementId === "string" &&
          typeof asset.name === "string" &&
          asset.media &&
          typeof asset.media.url === "string" &&
          typeof asset.media.aspectRatio === "string",
      );

      const validCapabilityCopies = Array.isArray(data.generatedCapabilityCopies)
        ? data.generatedCapabilityCopies.filter(
          (item) =>
            item &&
            typeof item.capabilityId === "string" &&
            typeof item.platform === "string" &&
            Array.isArray(item.texts),
        )
        : [];

      if (
        validVariations.length === 0 &&
        validAssets.length === 0 &&
        validCapabilityCopies.length === 0
      ) {
        throw new Error(
          "AI generation completed without any creative variations, campaign assets, or capability-specific copy.",
        );
      }

      setCreativeVariations(validVariations);
      setSelectedCreativeId(validVariations[0]?.id ?? null);
      setCampaignGeneratedAssets(validAssets);
      setGeneratedCapabilityCopies(validCapabilityCopies);
      setCreativeBrandIdentity(data.brandIdentity ?? null);

      const assetErrors = Array.isArray(data.assetErrors)
        ? data.assetErrors
        : [];
      setCampaignAssetErrors(assetErrors);

      setAiCreativeMeta({
        model: data.model,
        imageProvider: data.imageProvider,
        generatedCount: data.generatedCount ?? validVariations.length,
        failedCount: data.failedCount ?? 0,
        requestedAssetCount:
          data.requestedAssetCount ??
          assetRequests.reduce(
            (total, request) => total + request.requestedCount,
            0,
          ),
        generatedAssetCount: data.generatedAssetCount ?? validAssets.length,
        failedAssetCount: data.failedAssetCount ?? assetErrors.length,
        generationId: data.generationId,
      });

      setAiCreativeNotice([
        data.message || `Generated ${validVariations.length} creative variation(s) and ${validAssets.length} campaign asset(s).`,
        ...templateGenerationNotes,
      ].filter(Boolean).join(" "));

      const variationErrors = (
        Array.isArray(data.errors) ? data.errors : []
      ).map((item) => {
        const details = item as typeof item & { platform?: string; capabilityId?: string };
        const targetLabel = details.platform
          ? `${details.platform === "googleAds" ? "Google Ads" : "Meta Ads"}${details.capabilityId ? ` · ${details.capabilityId}` : ""}`
          : details.capabilityId || "";
        const attemptLabel = details.variationIndex ? `Attempt ${details.variationIndex}` : "";
        return [targetLabel, attemptLabel, details.message].filter(Boolean).join(" — ");
      });
      if (variationErrors.length > 0) {
        setAiCreativeError(variationErrors.join("\n"));
      }
    } catch (generationError) {
      setAiCreativeError(
        generationError instanceof Error
          ? generationError.message
          : "AI creative generation failed.",
      );
    } finally {
      setAiCreativeGenerating(false);
    }
  };

  const saveAndAttachCampaignGeneratedAsset = async (
    generatedAsset: GeneratedCreativeAsset,
  ) => {
    if (
      generatedAsset.role === "SQUARE_LOGO" ||
      generatedAsset.role === "LANDSCAPE_LOGO"
    ) {
      setAiCreativeError(
        "AI-generated logo concepts must be saved as drafts, not attached as approved campaign logos.",
      );
      return;
    }
    if (savedCampaignAssetIds[generatedAsset.id]) {
      setAssetNotice(
        "This generated image is already saved and attached to the campaign.",
      );
      setAssetLibraryOpen(true);
      return;
    }


    if (generatedAsset.media?.isPlaceholder || !generatedAsset.media?.url) {
      setAiCreativeError(
        "This generated image is a development placeholder or has no media URL, so it cannot be saved as a campaign asset.",
      );
      return;
    }

    const platform = generatedAsset.capabilityId.startsWith("google-")
      ? "googleAds"
      : generatedAsset.capabilityId.startsWith("meta-")
        ? "metaAds"
        : null;

    if (!platform) {
      setAiCreativeError(
        `Unsupported campaign capability: ${generatedAsset.capabilityId}.`,
      );
      return;
    }

    if (!selectedPlatforms.includes(platform)) {
      setAiCreativeError(
        `The generated asset targets ${platform === "googleAds" ? "Google Ads" : "Meta Ads"}, but that platform is not selected for this campaign.`,
      );
      return;
    }

    setSavingCampaignAssetIds((current) =>
      current.includes(generatedAsset.id)
        ? current
        : [...current, generatedAsset.id],
    );
    setAiCreativeError("");
    setAssetNotice("");

    try {
      const token = await getToken();
      if (!token) {
        throw new Error("Unable to retrieve your authentication token.");
      }

      const imageResponse = await fetch(generatedAsset.media.url, {
        cache: "no-store",
      });
      if (!imageResponse.ok) {
        throw new Error(
          `Unable to download generated image (${imageResponse.status}).`,
        );
      }

      const blob = await imageResponse.blob();
      const sourceMimeType = (
        blob.type ||
        generatedAsset.media.mimeType ||
        ""
      ).toLowerCase();
      if (!sourceMimeType.startsWith("image/") || blob.size === 0) {
        throw new Error("The generated output is not a valid image file.");
      }
      const normalizedImage = await normalizeImageBlobForGoogleAds(blob);
      const mimeType = normalizedImage.mimeType;
      const extension = normalizedImage.extension;

      const safeName =
        generatedAsset.name
          .replace(/[^a-z0-9-_]+/gi, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 110) || "campaign-ai-creative";
      const file = new File(
        [normalizedImage.blob],
        `${safeName}-${generatedAsset.assetIndex}.${extension}`,
        { type: mimeType },
      );
      const form = new FormData();
      form.append("file", file);
      form.append("name", generatedAsset.name.slice(0, 150));
      form.append("kind", "IMAGE");
      form.append("origin", "AI_STUDIO");
      form.append("prompt", generatedAsset.prompt || aiCreativePrompt);
      form.append("platformTargets", JSON.stringify([platform]));

      const uploadResponse = await fetch(`${API_BASE_URL}/api/assets/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
        cache: "no-store",
      });
      const uploadPayload = await uploadResponse.json().catch(() => null);
      if (
        !uploadResponse.ok ||
        uploadPayload?.success === false ||
        typeof uploadPayload?.asset?.id !== "string"
      ) {
        throw new Error(
          uploadPayload?.message ||
          `Asset Library upload failed (HTTP ${uploadResponse.status}).`,
        );
      }

      const row = uploadPayload.asset;
      const savedAsset: LibraryAsset = {
        id: row.id,
        name: String(row.name || generatedAsset.name),
        kind: "IMAGE",
        // Private Asset Library media is referenced by asset ID/contentUrl,
        // never treated as a public Google/Meta media URL.
        url:
          typeof row.mediaUrl === "string"
            ? row.mediaUrl
            : typeof row.url === "string"
              ? row.url
              : "",
        addedAt: row.createdAt
          ? new Date(row.createdAt).toLocaleString()
          : new Date().toLocaleString(),
        origin: "AI_STUDIO",
        prompt: row.prompt || generatedAsset.prompt,
        aspectRatio: row.aspectRatio || generatedAsset.media.aspectRatio,
        platformTargets: Array.isArray(row.platformTargets)
          ? row.platformTargets
          : [platform],
        contentUrl: row.contentUrl || null,
        originalFileName: row.originalFileName || file.name,
        mimeType: row.mimeType || mimeType,
        sizeBytes: row.sizeBytes ?? normalizedImage.blob.size,
        width: row.width ?? normalizedImage.width,
        height: row.height ?? normalizedImage.height,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };

      const assignment: CampaignCreativeTargetReference = {
        generationId: generatedAsset.generationId,
        capabilityId: generatedAsset.capabilityId,
        ...(generatedAsset.targetId ? { targetId: generatedAsset.targetId } : {}),
        ...(generatedAsset.templateAd ? { templateAd: generatedAsset.templateAd } : {}),
        requirementId: generatedAsset.requirementId,
        role: generatedAsset.role,
        assetIndex: generatedAsset.assetIndex,
        platform,
      };

      setAssetLibrary((current) => [
        savedAsset,
        ...current.filter((asset) => asset.id !== savedAsset.id),
      ]);
      setAttachedCreativeAssetIds((current) =>
        current.includes(savedAsset.id) ? current : [...current, savedAsset.id],
      );
      setSavedCampaignAssetIds((current) => ({
        ...current,
        [generatedAsset.id]: savedAsset.id,
      }));
      setCampaignAssetAssignments((current) => ({
        ...current,
        [savedAsset.id]: assignment,
      }));

      const templateAdLabel = generatedAsset.templateAd
        ? ` · ${generatedAsset.templateAd.groupName} → ${generatedAsset.templateAd.adName}`
        : "";
      setAssetNotice(
        `${savedAsset.name} was saved to the Asset Library and attached to ${platform === "googleAds" ? "Google Ads" : "Meta Ads"} · ${generatedAsset.requirementId}${templateAdLabel}.`,
      );
      setAiCreativeNotice(
        generatedAsset.templateAd
          ? `Saved ${generatedAsset.name} to the Asset Library and recorded its campaign-draft target ${generatedAsset.templateAd.groupName} → ${generatedAsset.templateAd.adName} (${generatedAsset.requirementId}). Provider upload and creation of the separate live ad are still required.`
          : `Saved and attached ${generatedAsset.name} to the ${platform === "googleAds" ? "Google Ads" : "Meta Ads"} campaign requirement ${generatedAsset.requirementId}. The private media must still be uploaded to the provider before LIVE ad creation.`,
      );
    } catch (saveError) {
      setAiCreativeError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save the generated campaign asset.",
      );
    } finally {
      setSavingCampaignAssetIds((current) =>
        current.filter((id) => id !== generatedAsset.id),
      );
    }
  };

  const saveAndApplyCreativeVariation = async () => {
    const variation = creativeVariations.find(
      (item) => item.id === selectedCreativeId,
    );
    if (!variation) {
      setAiCreativeError("Select a generated creative first.");
      return;
    }
    if (selectedPlatforms.length === 0) {
      setAiCreativeError("Select at least one advertising platform first.");
      return;
    }

    setAiCreativeSaving(true);
    setAiCreativeError("");
    setAiCreativeNotice("");
    const token = await getToken();
    if (!token) {
      setAiCreativeSaving(false);
      setAiCreativeError("Unable to retrieve your authentication token.");
      return;
    }

    const saved: LibraryAsset[] = [];
    const errors: string[] = [];
    if (!aiCreativeTextOnly && variation.kind === "IMAGE" && variation.url) {
      try {
        if (
          variation.media?.isPlaceholder ||
          variation.url.includes("placehold.co")
        ) {
          throw new Error(
            "The generated image is a placeholder and was not saved as a campaign asset.",
          );
        }
        const imageResponse = await fetch(variation.url);
        if (!imageResponse.ok)
          throw new Error(
            `Unable to read generated image (${imageResponse.status}).`,
          );
        const blob = await imageResponse.blob();
        if (!blob.type.toLowerCase().startsWith("image/") || blob.size === 0) {
          throw new Error("AI output was not a valid image file.");
        }
        const extension = blob.type.toLowerCase().includes("webp")
          ? "webp"
          : blob.type.toLowerCase().includes("jpeg")
            ? "jpg"
            : "png";
        const safeName =
          variation.name.replace(/[^a-z0-9-_]+/gi, "-").replace(/^-|-$/g, "") ||
          "ai-creative";
        const file = new File([blob], `${safeName}.${extension}`, {
          type: blob.type,
        });
        const form = new FormData();
        form.append("file", file);
        form.append("name", `${variation.name} · AI image`);
        form.append("kind", "IMAGE");
        form.append("origin", "AI_STUDIO");
        form.append("prompt", variation.prompt || aiCreativePrompt);
        form.append("platformTargets", JSON.stringify(selectedPlatforms));
        const uploadResponse = await fetch(
          `${API_BASE_URL}/api/assets/upload`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            body: form,
            cache: "no-store",
          },
        );
        const uploadPayload = await uploadResponse.json().catch(() => null);
        if (
          !uploadResponse.ok ||
          uploadPayload?.success === false ||
          !uploadPayload?.asset?.id
        ) {
          throw new Error(
            uploadPayload?.message ||
            `Asset upload failed (HTTP ${uploadResponse.status}).`,
          );
        }
        const row = uploadPayload.asset;
        saved.push({
          id: String(row.id),
          name: String(row.name || `${variation.name} · AI image`),
          kind: "IMAGE",
          url:
            typeof row.mediaUrl === "string"
              ? row.mediaUrl
              : typeof row.url === "string"
                ? row.url
                : "",
          addedAt: row.createdAt
            ? new Date(row.createdAt).toLocaleString()
            : new Date().toLocaleString(),
          origin: "AI_STUDIO",
          prompt: row.prompt || variation.prompt,
          aspectRatio: row.aspectRatio || variation.aspectRatio,
          platformTargets: Array.isArray(row.platformTargets)
            ? row.platformTargets
            : selectedPlatforms,
          contentUrl: row.contentUrl || null,
          originalFileName: row.originalFileName || file.name,
          mimeType: row.mimeType || blob.type,
          sizeBytes: row.sizeBytes ?? blob.size,
          width: row.width ?? null,
          height: row.height ?? null,
        });
      } catch (mediaError) {
        errors.push(
          mediaError instanceof Error
            ? mediaError.message
            : "Unable to save generated image.",
        );
      }
    }

    const copyText = [
      variation.headline,
      variation.primaryText,
      `CTA: ${variation.callToAction}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    // /api/assets/text stores ad copy, not image binaries. The AI service
    // currently puts generated Base64 image data in googlePack.imageUrl and
    // googlePack.imageUrls. Keep only the compact text fields here; the image
    // has already been uploaded separately through /api/assets/upload.
    const sourceGooglePack = variation.googlePack;
    const googlePackForTextAsset = sourceGooglePack
      ? {
        campaignType: sourceGooglePack.campaignType,
        ...(sourceGooglePack.subFormat
          ? { subFormat: sourceGooglePack.subFormat }
          : {}),
        formatLabel: sourceGooglePack.formatLabel,
        headlines: [...sourceGooglePack.headlines],
        longHeadlines: [...sourceGooglePack.longHeadlines],
        descriptions: [...sourceGooglePack.descriptions],
        finalUrl: sourceGooglePack.finalUrl,
        ...(typeof sourceGooglePack.imageUrl === "string" &&
          /^https?:\/\//i.test(sourceGooglePack.imageUrl) &&
          sourceGooglePack.imageUrl.length <= 2048
          ? { imageUrl: sourceGooglePack.imageUrl }
          : {}),
      }
      : null;


    if (copyText.trim()) {
      try {
        const textResponse = await fetch(`${API_BASE_URL}/api/assets/text`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: `${variation.name} · AI copy`,
            textContent: copyText,
            origin: "AI_STUDIO",
            prompt: variation.prompt || aiCreativePrompt,
            platformTargets: selectedPlatforms,
            googlePack: googlePackForTextAsset
          }),
          cache: "no-store",
        });
        const textPayload = await textResponse.json().catch(() => null);
        if (
          !textResponse.ok ||
          textPayload?.success === false ||
          !textPayload?.asset?.id
        ) {
          throw new Error(
            textPayload?.message ||
            `Copy asset save failed (HTTP ${textResponse.status}).`,
          );
        }
        const row = textPayload.asset;
        saved.push({
          id: String(row.id),
          name: String(row.name || `${variation.name} · AI copy`),
          kind: "TEXT",
          url: "",
          addedAt: row.createdAt
            ? new Date(row.createdAt).toLocaleString()
            : new Date().toLocaleString(),
          origin: "AI_STUDIO",
          prompt: row.prompt || variation.prompt,
          platformTargets: Array.isArray(row.platformTargets)
            ? row.platformTargets
            : selectedPlatforms,
          googlePack: row.googlePack ?? googlePackForTextAsset ?? undefined,
          textContent: row.textContent ?? copyText,
        });
      } catch (copyError) {
        errors.push(
          copyError instanceof Error
            ? copyError.message
            : "Unable to save generated copy.",
        );
      }
    }
    setAiCreativeSaving(false);
    if (saved.length === 0) {
      setAiCreativeError(
        errors[0] || "No creative content could be saved to the Asset Library.",
      );
      return;
    }

    setAssetLibrary((current) => {
      const ids = new Set(saved.map((asset) => asset.id));
      return [...saved, ...current.filter((asset) => !ids.has(asset.id))];
    });
    setAttachedCreativeAssetIds((current) => [
      ...new Set([...current, ...saved.map((asset) => asset.id)]),
    ]);

    const googleCopyApplied =
      selectedPlatforms.includes("googleAds") && variation.googlePack
        ? applyGoogleCopyPack(variation.googlePack)
        : false;
    let metaCopyApplied = false;
    if (selectedPlatforms.includes("metaAds")) {
      const pack = variation.metaPack;
      setMetaPrimaryText(pack?.primaryTexts?.[0] || variation.primaryText);
      setMetaAdHeadline(pack?.headlines?.[0] || variation.headline);
      setMetaAdDescription(pack?.descriptions?.[0] || "");
      if (pack?.callToActionType || pack?.callToAction)
        setMetaCallToAction(pack.callToActionType || pack.callToAction);
      else if (variation.callToAction)
        setMetaCallToAction(variation.callToAction);
      if (pack?.format === "CAROUSEL" && pack.carouselCards?.length) {
        setMetaCreativeFormat("CAROUSEL");
        setMetaCarouselCardAssets(
          pack.carouselCards
            .map(
              (card) =>
                `${card.headline} | ${card.imageUrl || ""} | ${card.destinationUrl || websiteUrl.trim()}`,
            )
            .join("\n"),
        );
      }
      metaCopyApplied = true;
    }
    const imageAsset = saved.find((asset) => asset.kind === "IMAGE");
    setCreativeVariations((current) =>
      current.map((item) =>
        item.id === variation.id
          ? {
            ...item,
            status: "SAVED",
            savedAssetId: imageAsset?.id || saved[0].id,
          }
          : item,
      ),
    );
    setAssetLibraryOpen(true);
    setAssetNotice(
      `${saved.length} AI asset(s) saved and attached to this campaign draft.`,
    );
    setAiCreativeNotice(
      `Saved ${saved.length} asset(s) to the Asset Library and attached them to this campaign. ${googleCopyApplied ? "Google ad copy was applied. " : ""}${metaCopyApplied ? "Meta ad copy was applied. " : ""}Private media still needs the provider-specific upload step before a live ad can use it.${errors.length ? ` Partial save: ${errors.join(" ")}` : ""}`,
    );
    clearPreview();
  };

  const copyPayload = async () => {
    try {
      await navigator.clipboard.writeText(preparedPayload);
      setCopyNotice("Request JSON copied.");
      setError("");
    } catch {
      setError("Unable to copy the request. Please copy it manually.");
    }
  };

  const handleRegisterGoogleMerchantCenter = async () => {
    if (!googleMerchantCenterId) {
      setGoogleMerchantRegistrationError(
        "Select a linked Merchant Center account first.",
      );
      return;
    }

    setGoogleMerchantRegistrationLoading(true);
    setGoogleMerchantRegistrationError("");
    setGoogleMerchantRegistrationSuccess("");

    try {
      const token = await getToken();

      if (!token) {
        throw new Error(
          "Unable to retrieve your Clerk authentication token.",
        );
      }

      const response = await fetch(
        `${API_BASE_URL}/api/campaigns/lookups/google/merchant-center/register-gcp`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            merchantCenterId: googleMerchantCenterId,
            developerEmail:
              googleMerchantDeveloperEmail.trim() || undefined,
          }),
          cache: "no-store",
        },
      );

      const payload = await response.json().catch(() => null);

      if (!response.ok || payload?.success !== true) {
        throw new Error(
          payload?.message ||
          `Merchant Center registration failed (${response.status}).`,
        );
      }

      const registration = payload.data?.registration;
      const gcpIds = Array.isArray(registration?.gcpIds)
        ? registration.gcpIds
        : [];

      setGoogleMerchantRegistrationSuccess(
        `Google Cloud project registered successfully.${gcpIds.length ? ` GCP ID: ${gcpIds.join(", ")}` : ""
        }`,
      );
    } catch (error) {
      setGoogleMerchantRegistrationError(
        error instanceof Error
          ? error.message
          : "Unable to register the Google Cloud project.",
      );
    } finally {
      setGoogleMerchantRegistrationLoading(false);
    }
  };

  return (
    <div className="flex flex-col p-2">
      <Paper
        elevation={0}
        variant="outlined"
        sx={{ p: { xs: 2, sm: 3 }, borderRadius: 3, borderColor: "divider" }}
      >
        <div>
          <p className="text-sm font-semibold text-blue-600">
            Campaign Creation
          </p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900">
            Unified Campaign Builder
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Create one campaign brief and configure Google Ads, Meta Ads, or
            both from the same workflow.
          </p>
        </div>
      </Paper>

      {campaignAssetSelectionNotice && (
        <Alert
          severity={campaignAssetSelectionWarning ? "warning" : "success"}
          sx={{ mt: 2, borderRadius: 2 }}
        >
          {campaignAssetSelectionNotice}
        </Alert>
      )}

      {templateMarketingPlaybook && (
        <CampaignTemplateBuilderGuidance playbook={templateMarketingPlaybook} />
      )}

      {start.kind === "restored" && (
        <CampaignTemplatePersonalizationProvenance personalization={start.personalization} />
      )}

      {
        <div className="mt-8  pb-2">
          <Stepper
            activeStep={step - 1}
            nonLinear
            alternativeLabel
            sx={{
              minWidth: { xs: 680, sm: "100%" },
              "& .MuiStepLabel-label": {
                mt: 1,
                fontSize: { xs: "0.7rem", sm: "0.8rem" },
                fontWeight: 600,
                whiteSpace: "normal",
              },
              "& .MuiStepIcon-root.Mui-active": { color: "primary.main" },
              "& .MuiStepIcon-root.Mui-completed": { color: "success.main" },
              "& .MuiStepConnector-line": { borderTopWidth: 2 },
            }}
          >
            {[
              { number: 1, label: "Campaign Basics" },
              { number: 2, label: "Platform Settings" },
              { number: 3, label: "Ad Groups / Ad Sets" },
              { number: 4, label: "Ad Creation & Assets" },
              { number: 5, label: "Review & Create" },
            ].map((item) => (
              <Step key={item.number} completed={item.number < furthestStep}>
                <StepButton
                  onClick={() => handleStepClick(item.number)}
                  disabled={item.number > furthestStep}
                  aria-label={`Open ${item.label}`}
                >
                  {item.label}
                </StepButton>
              </Step>
            ))}
          </Stepper>
          <p className="mt-3 text-center text-xs text-slate-500">
            Click a completed step to jump back and edit it. Use Continue to
            unlock the next step after validation.
          </p>
        </div>
      }

      {loadingConnections && (
        <Alert
          severity="info"
          icon={<CircularProgress size={18} />}
          sx={{ mt: 3, borderRadius: 2, alignItems: "center" }}
        >
          Loading your advertising accounts...
        </Alert>
      )}

      {connectionError && (
        <Alert severity="error" sx={{ mt: 3, borderRadius: 2 }}>
          {connectionError} <Button onClick={refresh}>Retry</Button>
          <div className="mt-2">
            <Link
              href="/dashboard/provider"
              className="font-semibold underline"
            >
              Manage account connections
            </Link>
          </div>
        </Alert>
      )}

      {error && (
        <Alert severity="error" sx={{ mt: 3, borderRadius: 2 }}>
          {error}
        </Alert>
      )}

      {step === 1 && (
        <section className="mt-8 space-y-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-bold">1. Choose where to advertise</h2>
            <p className="mt-1 text-sm text-slate-500">
              Choose one platform or select Both to prepare campaigns for Google
              and Meta together.
            </p>

            <Button size="small" onClick={refresh} disabled={loadingConnections || campaignSubmitting}>
              Refresh accounts
            </Button>
            {start.kind !== "manual" && (
              <div className="mt-2 space-y-2">
                {selection.missing.length > 0 && (
                  <Alert severity="warning">
                    <p>
                      “{start.kind === "restored" ? start.hierarchy.campaign.name : prefill.templateName}”
                      {" "}is unavailable on {platformNames(selection.missing)} until you connect and select
                      {selection.missing.length === 1 ? " an account." : " an account for each platform."}
                      {selection.selected.length === 0 && " No matching platform is selected."}
                    </p>
                    {start.kind === "restored" && selection.available.length === 1 && (
                      <StarterAlternatives key={selection.available[0]} start={start} platform={selection.available[0]} />
                    )}
                    <div className="mt-2 flex gap-4 underline">
                      <Link href="/dashboard/provider">Manage account connections</Link>
                      <Link href="/dashboard/campaigns/template-picker">Choose another template</Link>
                    </div>
                  </Alert>
                )}
                {(selection.emptyRestriction || selection.unsupported.length > 0) && (
                  <Alert severity="warning">
                    {selection.emptyRestriction
                      ? "The template link has an empty platform list."
                      : "The template cannot preselect these platforms — " + selection.unsupported.join(", ") + "."}
                    {" "}Choose a platform below or <Link className="underline" href="/dashboard/campaigns/template-picker">choose another template</Link>.
                  </Alert>
                )}
                {!selectedPlatforms.length && !selection.missing.length && !selection.emptyRestriction &&
                  !selection.unsupported.length && (
                    <Alert severity="info">Select a platform below to continue or <Link className="underline" href="/dashboard/provider">manage accounts</Link>.</Alert>
                  )}
              </div>
            )}

            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {(
                [
                  {
                    mode: "googleAds",
                    title: "Google Ads",
                    description:
                      "Search, Display, Demand Gen, Performance Max, Shopping, Hotel and App",
                    ready: googleReady,
                    connection: connections.googleAds,
                  },
                  {
                    mode: "metaAds",
                    title: "Meta Ads",
                    description: "Facebook and Instagram",
                    ready: metaReady,
                    connection: connections.metaAds,
                  },
                  {
                    mode: "both",
                    title: "Both Platforms",
                    description: "One brief, separate provider settings",
                    ready: bothReady,
                    connection: [],
                  },
                ] as const
              ).map((option) => {
                const active = platformMode === option.mode;
                const manual = selection.available.filter(key =>
                  !selection.supported.includes(key) && (option.mode === "both" || key === option.mode));
                return (
                  <button
                    key={option.mode}
                    type="button"
                    disabled={!option.ready || loadingConnections}
                    onClick={() => choosePlatformMode(option.mode)}
                    className={`rounded-xl border p-4 text-left transition ${active
                      ? "border-blue-500 bg-blue-50 ring-2 ring-blue-100"
                      : "border-slate-200 hover:border-blue-300"
                      } disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {option.title}
                      </span>
                      <Chip
                        size="small"
                        color={
                          active
                            ? "primary"
                            : option.ready
                              ? "success"
                              : "default"
                        }
                        variant={active ? "filled" : "outlined"}
                        label={
                          active
                            ? "Selected"
                            : option.ready
                              ? "Connected"
                              : "Unavailable"
                        }
                        sx={{ height: 24, fontSize: "0.7rem", fontWeight: 700 }}
                      />
                    </div>
                    <p className="mt-2 text-xs leading-5 text-slate-500">
                      {option.description}
                    </p>
                    {manual.length > 0 && (
                      <p className="mt-1 text-xs font-semibold text-amber-800">
                        Manual setup for {platformNames(manual)}. This template has no settings for that platform.
                      </p>
                    )}
                    {option.mode !== "both" ? (
                      <>
                        <p className="mt-1 break-words text-xs text-slate-500">
                          {option.ready
                            ? selectedAccountLabel(option.connection)
                            : "Connect and select an account first."}
                        </p>
                        {option.ready && (
                          <p className="mt-1 text-xs text-slate-500">
                            Currency: {selectedCurrency(option.connection)}
                          </p>
                        )}
                      </>
                    ) : (
                      <></>
                    )}
                  </button>
                );
              })}
            </div>

            {/* <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {(
                [
                  {
                    key: "googleAds",
                    title: "Google Ads",
                    ready: googleReady,
                    ,
                  },
                  {
                    key: "metaAds",
                    title: "Meta Ads",
                    ready: metaReady,
                    
                  },
                ] as const
              ).map((platform) => (
                <div
                  key={platform.key}
                  className="rounded-xl bg-slate-50 p-3 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      {platform.title}
                    </span>
                    <span
                      className={
                        platform.ready ? "text-green-700" : "text-slate-500"
                      }
                    >
                      {platform.ready ? "Account ready" : "Account not ready"}
                    </span>
                  </div>
                  
                </div>
              ))}
            </div> */}

            {!loadingConnections && (
              <Link
                href="/dashboard/provider"
                className="mt-4 inline-block text-sm font-semibold text-blue-600 hover:text-blue-800"
              >
                Manage advertising accounts →
              </Link>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-bold">2. Shared campaign brief</h2>
            <p className="mt-1 text-sm text-slate-500">
              These details are reused across the platforms you selected.
            </p>
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <div>
                <TextField
                  label="Business Name *"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. ABC Technologies"
                  size="small"
                  fullWidth
                  sx={muiFieldSx}
                />
              </div>
              <div>
                <TextField
                  label="Campaign Name *"
                  value={campaignName}
                  onChange={(e) => setCampaignName(e.target.value)}
                  placeholder="e.g. October Product Launch"
                  size="small"
                  fullWidth
                  sx={muiFieldSx}
                />
              </div>
              <div className="sm:col-span-2">
                <TextField
                  type="url"
                  label="Website URL"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://www.example.com"
                  size="small"
                  fullWidth
                  sx={muiFieldSx}
                />
              </div>
              <div className="sm:col-span-2">
                <TextField
                  label="Campaign Description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe your product, offer or campaign..."
                  multiline
                  minRows={3}
                  size="small"
                  fullWidth
                  sx={muiFieldSx}
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-bold">
              3. What is your campaign objective?
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Choose the business outcome. The selected objective is mapped to
              each provider's own campaign model.
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {templateMetaLaunchEnabled && (
                <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800 sm:col-span-2 lg:col-span-3">
                  The objective is fixed by this template so the Google and Meta provider configurations remain compatible. Choose a different template to start with another objective.
                </p>
              )}
              {objectives.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  disabled={templateMetaLaunchEnabled}
                  onClick={() => {
                    if (templateMetaLaunchEnabled) return;
                    setObjective(item.value);
                    setGoogleMarketingObjective(
                      googleObjectiveFromShared[item.value],
                    );
                    clearPreview();
                  }}
                  className={`rounded-xl border p-4 text-left transition ${objective === item.value ? "border-blue-500 bg-blue-50" : "border-slate-200 hover:border-blue-300"} ${templateMetaLaunchEnabled ? "cursor-not-allowed opacity-70" : ""}`}
                >
                  <span className="block text-sm font-bold">{item.label}</span>
                  <span className="mt-2 block text-xs leading-5 text-slate-500">
                    {item.description}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="mt-8 space-y-6">
          <div>
            <h2 className="text-xl font-bold">Provider-specific settings</h2>
            <p className="mt-1 text-sm text-slate-500">
              Each platform has its own campaign structure, bidding and budget
              configuration.
            </p>
          </div>

          {selectedPlatforms.includes("googleAds") && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-xl font-bold text-blue-700">
                  G
                </div>
                <div>
                  <h3 className="font-bold">Google Ads</h3>
                  <p className="text-xs text-slate-500">
                    {selectedAccountLabel(connections.googleAds)} ·{" "}
                    {selectedCurrency(connections.googleAds)}
                  </p>
                </div>
              </div>
              <div className="mt-6 grid gap-5 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>
                    Google Marketing Objective *
                  </label>
                  <select
                    value={googleMarketingObjective}
                    onChange={(e) => {
                      setGoogleMarketingObjective(
                        e.target.value as GoogleMarketingObjective,
                      );
                      clearPreview();
                    }}
                    className={inputClass}
                  >
                    {googleMarketingObjectiveOptions.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-2 text-xs text-slate-500">
                    This is a builder-level goal preset used to guide campaign
                    setup; Google Ads does not have one universal campaign
                    objective field.
                  </p>
                  {googleMarketingObjective === "LOCAL_STORES_VISITS" && (
                    <p className="mt-2 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-800">
                      Local store goals require an eligible Performance Max
                      setup, linked location assets and suitable store
                      conversion goals.
                    </p>
                  )}
                </div>
                <div>
                  <label className={labelClass}>
                    EU Political Advertising Declaration *
                  </label>
                  <select
                    value={googleEuPoliticalStatus}
                    onChange={(e) => {
                      setGoogleEuPoliticalStatus(
                        e.target.value as GoogleEuPoliticalStatus,
                      );
                      clearPreview();
                    }}
                    className={inputClass}
                  >
                    <option value="">Select a declaration</option>
                    <option value="DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING">
                      Does not contain EU political advertising
                    </option>
                    <option value="CONTAINS_EU_POLITICAL_ADVERTISING">
                      Contains EU political advertising
                    </option>
                  </select>
                  <p className="mt-2 text-xs text-slate-500">
                    Google Ads API v26 requires this declaration when creating a
                    campaign. Select the answer that accurately describes the
                    campaign.
                  </p>
                </div>
                <div>
                  <label className={labelClass}>Google Campaign Type *</label>
                  <select
                    value={googleCampaignType}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      const nextGoals =
                        googlePerformanceGoalsByType[nextType] ||
                        googlePerformanceGoalsByType.SEARCH;
                      setGoogleCampaignType(nextType);
                      setGoogleCreativeAspectRatio(
                        ["PERFORMANCE_MAX", "DISPLAY"].includes(nextType)
                          ? "1.91:1"
                          : "1:1",
                      );
                      if (
                        ![
                          "SEARCH",
                          "PERFORMANCE_MAX",
                          "DEMAND_GEN",
                          "SHOPPING",
                        ].includes(nextType)
                      )
                        setGoogleBudgetMode("DAILY");
                      if (!["SEARCH", "SHOPPING"].includes(nextType))
                        setGoogleBiddingScope("STANDARD");
                      if (
                        !nextGoals.some(
                          (item) => item.value === googlePerformanceGoal,
                        )
                      ) {
                        setGooglePerformanceGoal(nextGoals[0].value);
                      }
                      if (nextType !== "SEARCH" && nextType !== "DISPLAY") {
                        setGoogleBiddingMode("AUTOMATED");
                      }
                      clearPreview();
                    }}
                    className={inputClass}
                  >
                    {googleCampaignTypes.map((item) => {
                      const capability = campaignCapabilityRegistry?.providers
                        .find((provider) => provider.provider === "googleAds")
                        ?.campaignTypes.find(
                          (entry) => entry.builderCampaignType === item.value,
                        );
                      const createStatus = capability?.operations.create?.status;
                      const blockedByRegistry = Boolean(
                        campaignCapabilityRegistry &&
                        createStatus !== "IMPLEMENTED_IN_SOURCE",
                      );
                      return (
                        <option
                          key={item.value}
                          value={item.value}
                          disabled={Boolean(item.disabled) || blockedByRegistry}
                          title={capability?.operations.create?.summary}
                        >
                          {item.label}{blockedByRegistry ? " — not enabled for creation" : ""}
                        </option>
                      );
                    })}
                  </select>
                  {campaignCapabilityRegistryLoading && (
                    <p className="mt-2 text-xs text-slate-500">
                      Loading campaign capability status...
                    </p>
                  )}
                  {selectedGoogleCampaignCapability && (
                    <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-700">
                      <p className="font-semibold">
                        Registry status: {formatCapabilityStatus(
                          selectedGoogleCampaignCapability.operations.create?.status,
                        )}
                      </p>
                      <p className="mt-1">
                        {selectedGoogleCampaignCapability.operations.create?.summary}
                      </p>
                      {selectedGoogleCampaignCapability.operations.create?.limitations?.map(
                        (limitation) => (
                          <p key={limitation} className="mt-1 text-amber-800">
                            • {limitation}
                          </p>
                        ),
                      )}
                      {selectedGoogleCampaignCapability.migration?.message && (
                        <p className="mt-2 border-t border-slate-200 pt-2 text-slate-600">
                          {selectedGoogleCampaignCapability.migration.message}
                        </p>
                      )}
                    </div>
                  )}
                  {campaignCapabilityRegistryError && (
                    <p className="mt-2 text-xs text-amber-700">
                      Capability status could not be loaded: {campaignCapabilityRegistryError}
                    </p>
                  )}
                </div>
                {googleCampaignType !== "APP" &&
                  googleCampaignType !== "HOTEL" && (
                    <div>
                      <label className={labelClass}>Performance Goal *</label>
                      <select
                        value={effectiveGooglePerformanceGoal}
                        onChange={(e) => {
                          setGooglePerformanceGoal(
                            e.target.value as GooglePerformanceGoal,
                          );
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        {availableGooglePerformanceGoals.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                      <p className="mt-2 text-xs text-slate-500">
                        A builder-level goal mapped to a valid Google bidding
                        scheme. Google Ads has no universal
                        campaign.performance_goal field.
                      </p>
                      {selectedGooglePerformanceConfig && (
                        <p className="mt-1 text-xs font-medium text-slate-600">
                          Recommended API bidding strategy:{" "}
                          {effectiveGoogleBiddingStrategy}
                        </p>
                      )}
                    </div>
                  )}

                {(googleCampaignType === "SEARCH" ||
                  googleCampaignType === "DISPLAY") && (
                    <div>
                      <label className={labelClass}>Bidding Method *</label>
                      <select
                        value={effectiveGoogleBiddingMode}
                        onChange={(e) => {
                          const nextMode = e.target.value as GoogleBiddingMode;
                          setGoogleBiddingMode(nextMode);
                          if (nextMode !== "AUTOMATED")
                            setGoogleBiddingScope("STANDARD");
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        <option value="AUTOMATED">
                          Automated (based on Performance Goal)
                        </option>
                        <option value="MANUAL_CPC">Manual CPC</option>
                        {googleCampaignType === "DISPLAY" && (
                          <option value="MANUAL_CPM">Manual CPM</option>
                        )}
                      </select>
                      <p className="mt-2 text-xs text-slate-500">
                        Manual CPC/CPM uses an Ad Group-level bid in the Google
                        Ads API. Manual CPM is only shown for Display. Manual CPV
                        is not offered because new Video campaign creation is not
                        supported through this API workflow.
                      </p>
                    </div>
                  )}
                {googlePortfolioStrategyEligible &&
                  effectiveGoogleBiddingMode === "AUTOMATED" && (
                    <div className="sm:col-span-2 rounded-xl border border-slate-200 p-4">
                      <label className={labelClass}>
                        Google Bidding Strategy Scope *
                      </label>
                      <select
                        value={effectiveGoogleBiddingScope}
                        onChange={(e) => {
                          setGoogleBiddingScope(
                            e.target.value as GoogleBiddingScope,
                          );
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        <option value="STANDARD">
                          Standard strategy (configured on this Campaign)
                        </option>
                        <option value="PORTFOLIO">
                          Use an existing portfolio strategy
                        </option>
                      </select>
                      {effectiveGoogleBiddingScope === "PORTFOLIO" ? (
                        <div className="mt-3">
                          <label className={labelClass}>
                            Portfolio Bidding Strategy Resource Name *
                          </label>
                          <Autocomplete
                            options={googlePortfolioStrategyOptions}
                            value={googlePortfolioStrategyOptions.find((option) => getGoogleLookupResourceName(option) === googlePortfolioStrategyResourceName) ?? null}
                            loading={googlePortfolioStrategyLoading}
                            getOptionLabel={(option) => `${getGoogleLookupLabel(option)}${option.type ? ` · ${option.type}` : ""}`}
                            isOptionEqualToValue={(option, value) => getGoogleLookupResourceName(option) === getGoogleLookupResourceName(value)}
                            onChange={(_, option) => {
                              setGooglePortfolioStrategyResourceName(option ? getGoogleLookupResourceName(option) : "");
                              clearPreview();
                            }}
                            renderInput={(params) => <TextField {...params} size="small" placeholder="Search account portfolio strategies" />}
                          />
                          {googlePortfolioStrategyLoading && <p className="mt-2 text-xs text-slate-500">Loading portfolio strategies for the selected Google account...</p>}
                          {googlePortfolioStrategyError && <p className="mt-2 text-xs text-red-600">{googlePortfolioStrategyError}</p>}
                          {!googlePortfolioStrategyLoading && !googlePortfolioStrategyError && googlePortfolioStrategyOptions.length === 0 && <p className="mt-2 text-xs text-slate-500">No eligible portfolio strategies were returned for this account.</p>}
                          <p className="mt-2 text-xs text-slate-500">
                            The referenced portfolio strategy must already exist
                            in this Google Ads customer. The backend must verify
                            its bidding scheme and campaign-type compatibility
                            before linking Campaign.bidding_strategy.
                          </p>
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-slate-500">
                          Standard strategies are sent through the Campaign
                          campaign_bidding_strategy union. Portfolio strategies
                          are separate BiddingStrategy resources and are
                          referenced by resource name.
                        </p>
                      )}
                    </div>
                  )}

                {["SEARCH", "PERFORMANCE_MAX"].includes(googleCampaignType) &&
                  effectiveGooglePerformanceGoal === "CONVERSIONS" &&
                  effectiveGoogleBiddingMode === "AUTOMATED" && (
                    <div>
                      <label className={labelClass}>
                        Optional Target CPA (
                        {selectedCurrency(connections.googleAds)})
                      </label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={googleTargetCpa}
                        onChange={(e) => {
                          setGoogleTargetCpa(e.target.value);
                          clearPreview();
                        }}
                        placeholder="Leave blank to maximize conversions"
                        className={inputClass}
                      />
                      <p className="mt-2 text-xs text-slate-500">
                        Available for Search and Performance Max. The backend
                        maps this to the optional target CPA on Maximize
                        Conversions.
                      </p>
                    </div>
                  )}
                {effectiveGooglePerformanceGoal === "CONVERSION_VALUE" &&
                  googleCampaignType !== "APP" &&
                  googleCampaignType !== "HOTEL" &&
                  effectiveGoogleBiddingMode === "AUTOMATED" && (
                    <div>
                      <label className={labelClass}>Optional Target ROAS</label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.1"
                        value={googleTargetRoas}
                        onChange={(e) => {
                          setGoogleTargetRoas(e.target.value);
                          clearPreview();
                        }}
                        placeholder="e.g. 3.0 = 300%"
                        className={inputClass}
                      />
                      <p className="mt-2 text-xs text-slate-500">
                        Enter a ratio (3.0 means 300%). The backend passes this
                        as the target ROAS parameter.
                      </p>
                    </div>
                  )}
                {effectiveGooglePerformanceGoal === "IMPRESSION_SHARE" &&
                  googleCampaignType === "SEARCH" &&
                  effectiveGoogleBiddingMode === "AUTOMATED" && (
                    <>
                      <div>
                        <label className={labelClass}>
                          Target Search Placement
                        </label>
                        <select
                          value={googleImpressionShareLocation}
                          onChange={(e) => {
                            setGoogleImpressionShareLocation(e.target.value);
                            clearPreview();
                          }}
                          className={inputClass}
                        >
                          <option value="ANYWHERE_ON_PAGE">
                            Anywhere on results page
                          </option>
                          <option value="TOP_OF_PAGE">
                            Top of results page
                          </option>
                          <option value="ABSOLUTE_TOP_OF_PAGE">
                            Absolute top of results page
                          </option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>
                          Target Impression Share (%)
                        </label>
                        <input
                          type="number"
                          min="1"
                          max="100"
                          value={googleImpressionSharePercent}
                          onChange={(e) => {
                            setGoogleImpressionSharePercent(e.target.value);
                            clearPreview();
                          }}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>
                          Maximum CPC Bid Ceiling (
                          {selectedCurrency(connections.googleAds)})
                        </label>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={googleImpressionShareMaxCpc}
                          onChange={(e) => {
                            setGoogleImpressionShareMaxCpc(e.target.value);
                            clearPreview();
                          }}
                          className={inputClass}
                        />
                      </div>
                    </>
                  )}

                {googleCampaignType === "SHOPPING" && (
                  <>
                    <div>
                      <label className={labelClass}>
                        Linked Merchant Center Account *
                      </label>
                      <select
                        value={googleMerchantCenterId}
                        onChange={(e) => {
                          setGoogleMerchantCenterId(e.target.value);
                          clearPreview();
                        }}
                        disabled={
                          googleMerchantCenterLoading ||
                          googleMerchantCenterOptions.length === 0
                        }
                        className={inputClass}
                      >
                        <option value="">
                          {googleMerchantCenterLoading
                            ? "Loading linked accounts..."
                            : googleMerchantCenterOptions.length > 0
                              ? "Select a linked Merchant Center account"
                              : "No linked Merchant Center accounts"}
                        </option>
                        {googleMerchantCenterOptions.map((option) => {
                          const merchantCenterId = getGoogleMerchantCenterId(option);
                          if (!merchantCenterId) return null;
                          return (
                            <option key={merchantCenterId} value={merchantCenterId}>
                              {getGoogleLookupLabel(option) || `Merchant Center ${merchantCenterId}`} ({merchantCenterId})
                            </option>
                          );
                        })}
                      </select>
                      {googleMerchantCenterLoading && (
                        <p className="mt-2 text-xs text-slate-500">
                          Loading Merchant Center accounts linked to the selected Google Ads customer...
                        </p>
                      )}
                      {googleMerchantCenterError && (
                        <p className="mt-2 text-xs text-red-600">
                          {googleMerchantCenterError}
                        </p>
                      )}
                      {!googleMerchantCenterLoading &&
                        !googleMerchantCenterError &&
                        googleMerchantCenterOptions.length === 0 && (
                          <p className="mt-2 text-xs text-slate-500">
                            No Merchant Center account is linked to this Google Ads customer. Link a Merchant Center account before creating this campaign type.
                          </p>
                        )}
                    </div>
                    <div>
                      <label className={labelClass}>
                        Shopping Campaign Priority *
                      </label>
                      <select
                        value={googleShoppingPriority}
                        onChange={(e) => {
                          setGoogleShoppingPriority(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        <option value="0">Low (0)</option>
                        <option value="1">Medium (1)</option>
                        <option value="2">High (2)</option>
                      </select>
                    </div>

                    <div>
                      <label className={labelClass}>
                        Feed Label and Language
                      </label>

                      <select
                        value={
                          googleShoppingFeedLabel && googleShoppingContentLanguage
                            ? `${googleShoppingFeedLabel}|||${googleShoppingContentLanguage}`
                            : ""
                        }
                        onChange={(e) => {
                          const [feedLabel, contentLanguage] =
                            e.target.value.split("|||", 2);

                          setGoogleShoppingFeedLabel(feedLabel ?? "");
                          setGoogleShoppingContentLanguage(contentLanguage ?? "");
                          clearPreview();
                        }}
                        className={inputClass}
                        disabled={
                          googleMerchantCenterFeedLabelsLoading ||
                          googleMerchantCenterFeedLabels.length === 0
                        }
                      >
                        <option value="">
                          {googleMerchantCenterFeedLabelsLoading
                            ? "Loading feed labels..."
                            : "No feed label selected"}
                        </option>

                        {googleMerchantCenterFeedLabels.map((item) => (
                          <option
                            key={`${item.feedLabel}-${item.contentLanguage}`}
                            value={`${item.feedLabel}|||${item.contentLanguage}`}
                          >
                            {item.feedLabel} · {item.contentLanguage.toUpperCase()}
                          </option>
                        ))}
                      </select>

                      {googleMerchantCenterFeedLabelsError && (
                        <p className="mt-1 text-xs text-amber-700">
                          {googleMerchantCenterFeedLabelsError}
                        </p>
                      )}
                    </div>

                    <div className="sm:col-span-2 rounded-lg border border-slate-200 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-800">
                          Merchant Center Data Sources
                        </p>
                        <span className="text-xs text-slate-500">
                          {googleMerchantCenterDataSourcesLoading
                            ? "Loading..."
                            : `${googleMerchantCenterDataSources.length} found`}
                        </span>
                      </div>

                      {googleMerchantCenterDataSourcesError ? (
                        <p className="mt-2 text-xs text-red-600">
                          {googleMerchantCenterDataSourcesError}
                        </p>
                      ) : (
                        <div className="mt-2 space-y-2">
                          {googleMerchantCenterDataSources.map((source, index) => (
                            <div
                              key={source.dataSourceId ?? source.name ?? index}
                              className="rounded-md bg-slate-50 p-2 text-xs"
                            >
                              <p className="font-medium text-slate-800">
                                {source.displayName || source.dataSourceId || source.name}
                              </p>
                              <p className="text-slate-500">
                                {source.type || "Data source"}
                                {source.feedLabel ? ` · ${source.feedLabel}` : ""}
                                {source.contentLanguage
                                  ? ` · ${source.contentLanguage.toUpperCase()}`
                                  : ""}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="mt-4 border-t border-slate-200 pt-3">
                        <div className="flex justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-800">
                            Merchant Center Products
                          </p>
                          <span className="text-xs text-slate-500">
                            {googleMerchantCenterProductsLoading
                              ? "Loading..."
                              : `${googleMerchantCenterProducts.length} loaded`}
                          </span>
                        </div>

                        {googleMerchantCenterProductsError ? (
                          <p className="mt-2 text-xs text-amber-700">
                            {googleMerchantCenterProductsError}
                          </p>
                        ) : googleMerchantCenterProducts.length > 0 ? (
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            {googleMerchantCenterProducts.slice(0, 6).map((product, index) => (
                              <div
                                key={product.id ?? product.offerId ?? index}
                                className="rounded-md border border-slate-100 p-2"
                              >
                                <p className="text-xs font-medium text-slate-800">
                                  {product.title || product.offerId || product.id}
                                </p>
                                <p className="mt-1 text-xs text-slate-500">
                                  {[product.brand, product.offerId, product.availability]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-2 text-xs text-slate-500">
                            {googleMerchantCenterProductsLoading
                              ? "Retrieving products..."
                              : "No products returned for the selected feed label and language."}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 rounded-lg border border-slate-200 p-4 space-y-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-800">
                          Merchant API Developer Registration
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          One-time setup to register the AdSyntra Google Cloud project
                          with the selected Merchant Center account.
                        </p>
                      </div>

                      <div>
                        <label className={labelClass}>
                          Developer Contact Email (Google Account)
                        </label>
                        <input
                          type="email"
                          value={googleMerchantDeveloperEmail}
                          onChange={(e) =>
                            setGoogleMerchantDeveloperEmail(e.target.value)
                          }
                          placeholder="developer@example.com"
                          className={inputClass}
                        />
                        <p className="mt-1 text-xs text-slate-500">
                          Optional in Google's API. Recommended for technical notifications.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={handleRegisterGoogleMerchantCenter}
                        disabled={
                          googleMerchantRegistrationLoading ||
                          !googleMerchantCenterId
                        }
                        className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                      >
                        {googleMerchantRegistrationLoading
                          ? "Registering..."
                          : "Register Google Cloud Project"}
                      </button>

                      {googleMerchantRegistrationError && (
                        <p className="text-xs text-red-600">
                          {googleMerchantRegistrationError}
                        </p>
                      )}

                      {googleMerchantRegistrationSuccess && (
                        <p className="text-xs text-emerald-700">
                          {googleMerchantRegistrationSuccess}
                        </p>
                      )}
                    </div>


                    <div>
                      <label className={labelClass}>
                        Product Listing Group
                      </label>
                      <select
                        value={googleShoppingProductGroupType}
                        onChange={(e) => {
                          setGoogleShoppingProductGroupType(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        <option value="ALL_PRODUCTS">All products</option>
                        <option value="BRAND">Brand</option>
                        <option value="PRODUCT_TYPE">Product type</option>
                        <option value="CUSTOM_LABEL_0">Custom label 0</option>
                        <option value="ITEM_ID">Item ID</option>
                      </select>
                    </div>
                    {/* googleShoppingProductGroupType !== "ALL_PRODUCTS" && (
                      <div>
                        <label className={labelClass}>
                          Product group value *
                        </label>
                        <input
                          value={googleShoppingProductGroupValue}
                          onChange={(e) => {
                            setGoogleShoppingProductGroupValue(e.target.value);
                            clearPreview();
                          }}
                          className={inputClass}
                        />
                      </div> */}

                    {googleShoppingProductGroupType === "ITEM_ID" &&
                      googleMerchantCenterProducts.length > 0 ? (
                      <select
                        value={googleShoppingProductGroupValue}
                        onChange={(e) => {
                          setGoogleShoppingProductGroupValue(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        <option value="">Select a Merchant Center product</option>
                        {googleMerchantCenterProducts
                          .filter((product) => product.offerId)
                          .map((product) => (
                            <option key={product.id ?? product.offerId} value={product.offerId}>
                              {product.title || product.offerId} · {product.offerId}
                            </option>
                          ))}
                      </select>
                    ) : (
                      <input
                        value={googleShoppingProductGroupValue}
                        onChange={(e) => {
                          setGoogleShoppingProductGroupValue(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      />
                    )}
                    <p className="sm:col-span-2 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-800">
                      Standard Shopping requires a linked Merchant Center
                      account and shopping_setting. The API adapter must create
                      the product listing-group tree under the Ad Group. Smart
                      Shopping is not offered; use Performance Max instead.
                    </p>
                  </>
                )}

                {googleCampaignType === "DEMAND_GEN" && (
                  <div className="sm:col-span-2 rounded-xl border border-slate-200 p-4">
                    <p className="text-sm font-semibold text-slate-800">
                      Demand Gen channel controls
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      These controls belong to the Ad Group, not
                      campaign.network_settings.
                    </p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {(
                        [
                          ["youtube_in_feed", "YouTube In-Feed"],
                          ["youtube_in_stream", "YouTube In-Stream"],
                          ["youtube_shorts", "YouTube Shorts"],
                          ["discover", "Discover"],
                          ["gmail", "Gmail"],
                          ["display", "Display"],
                          ["maps", "Maps"],
                        ] as const
                      ).map(([key, label]) => (
                        <label
                          key={key}
                          className="flex items-center gap-2 text-sm text-slate-700"
                        >
                          <input
                            type="checkbox"
                            checked={demandGenChannels[key]}
                            onChange={(e) => {
                              setDemandGenChannels((current) => ({
                                ...current,
                                [key]: e.target.checked,
                              }));
                              clearPreview();
                            }}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {googleCampaignType === "HOTEL" && (
                  <>
                    <div>
                      <label className={labelClass}>
                        Linked Hotel Center Account *
                      </label>
                      <select
                        value={googleHotelCenterId}
                        onChange={(e) => {
                          setGoogleHotelCenterId(e.target.value);
                          clearPreview();
                        }}
                        disabled={
                          googleHotelCenterLoading ||
                          googleHotelCenterLinks.length === 0
                        }
                        className={inputClass}
                      >
                        <option value="">
                          {googleHotelCenterLoading
                            ? "Loading linked Hotel Center accounts..."
                            : googleHotelCenterLinks.length > 0
                              ? "Select a linked Hotel Center account"
                              : "No accepted Hotel Center account link"}
                        </option>
                        {googleHotelCenterLinks.map((link) => {
                          const hotelCenterId = getHotelCenterLinkId(link);
                          return (
                            <option key={hotelCenterId} value={hotelCenterId}>
                              {link.name || `Hotel Center ${hotelCenterId}`} ({hotelCenterId})
                            </option>
                          );
                        })}
                      </select>
                      {googleHotelCenterLoading && (
                        <p className="mt-2 text-xs text-slate-500">
                          Loading Hotel Center links for the selected Google Ads account...
                        </p>
                      )}
                      {googleHotelCenterError && (
                        <p className="mt-2 text-xs text-amber-700">
                          {googleHotelCenterError}
                        </p>
                      )}
                      {googleHotelCenterPendingInvitations.length > 0 && (
                        <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                          <p className="font-semibold">
                            Hotel Center link invitation awaiting acceptance
                          </p>
                          {googleHotelCenterPendingInvitations.map((invitation) => (
                            <p key={invitation.resourceName || invitation.productLinkInvitationId}>
                              Hotel Center {getHotelCenterLinkId(invitation) || "account"}: {invitation.status}
                            </p>
                          ))}
                          <p className="mt-1">
                            The Hotel Center account administrator must accept the invitation before it can be selected here.
                          </p>
                        </div>
                      )}
                      {!googleHotelCenterLoading &&
                        googleHotelCenterLinks.length === 0 &&
                        googleHotelCenterPendingInvitations.length === 0 &&
                        !googleHotelCenterError && (
                          <p className="mt-2 text-xs text-slate-500">
                            Link Hotel Center to this Google Ads account, then refresh this page. Only accepted links can be selected.
                          </p>
                        )}
                    </div>
                    <div>
                      <label className={labelClass}>
                        Hotel Bidding Strategy *
                      </label>
                      <select
                        value={googleHotelBidStrategy}
                        onChange={(e) => {
                          setGoogleHotelBidStrategy(
                            e.target.value as GoogleHotelBidStrategy,
                          );
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        <option value="PERCENT_CPC">Percent CPC</option>
                        <option value="MANUAL_CPC">Manual CPC</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>
                        CPC Bid Ceiling (
                        {selectedCurrency(connections.googleAds)}) *
                      </label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={googleHotelBidCeiling}
                        onChange={(e) => {
                          setGoogleHotelBidCeiling(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      />
                    </div>
                    <p className="sm:col-span-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                      A linked Hotel Center account does not prove Hotel Ads API
                      access: Google's Hotel Ads API feature is available to
                      allowlisted accounts only. Google also says Hotel campaigns
                      begin migrating to Search campaigns for Travel in Q4 2026.
                      Keep this legacy campaign path gated until Google confirms
                      API access and the supported travel workflow is implemented.
                    </p>
                  </>
                )}

                {googleCampaignType === "APP" && (
                  <>
                    <div>
                      <label className={labelClass}>
                        App Campaign Subtype *
                      </label>
                      <select
                        value={googleAppSubtype}
                        onChange={(e) => {
                          const next = e.target.value as GoogleAppSubtype;
                          setGoogleAppSubtype(next);
                          const first = googleAppGoalOptionsBySubtype[next][0];
                          setGoogleAppGoalType(first.value);
                          if (
                            next === "APP_CAMPAIGN_FOR_PRE_REGISTRATION" &&
                            googleAppStore !== "GOOGLE_APP_STORE"
                          ) {
                            setGoogleAppStore("GOOGLE_APP_STORE");
                            setGoogleAppId("");
                          }
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        {googleAppSubtypeOptions.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>App Store *</label>
                      <select
                        value={googleAppStore}
                        onChange={(e) => {
                          const nextStore = e.target.value as GoogleAppStore;
                          setGoogleAppStore(nextStore);
                          setGoogleAppId("");
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        <option value="GOOGLE_APP_STORE">Google Play</option>
                        <option
                          value="APPLE_APP_STORE"
                          disabled={
                            googleAppSubtype === "APP_CAMPAIGN_FOR_PRE_REGISTRATION"
                          }
                        >
                          Apple App Store
                        </option>
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>
                        App ID / Package Name *
                      </label>
                      <input
                        value={googleAppId}
                        onChange={(e) => {
                          setGoogleAppId(e.target.value);
                          clearPreview();
                        }}
                        placeholder={
                          googleAppStore === "GOOGLE_APP_STORE"
                            ? "com.example.app or Google Play URL"
                            : "1234567890 or Apple App Store URL"
                        }
                        autoComplete="off"
                        className={inputClass}
                      />
                      {googleAppId.trim() && (
                        <p
                          className={`mt-2 text-xs ${googleAppIdentityValidation.valid
                            ? "text-emerald-700"
                            : "text-red-600"
                            }`}
                        >
                          {googleAppIdentityValidation.valid
                            ? `Identifier format is valid. Google Ads app ID: ${googleAppIdentityValidation.normalizedAppId}`
                            : googleAppIdentityValidation.message}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-slate-500">
                        Enter the native store ID or paste the official store listing URL. AdSyntra extracts the ID Google Ads expects. This checks format only; it does not confirm that the listing is live or eligible for App campaigns.
                      </p>
                    </div>
                    <div>
                      <label className={labelClass}>
                        App Performance Goal *
                      </label>
                      <select
                        value={effectiveGoogleAppGoal}
                        onChange={(e) => {
                          setGoogleAppGoalType(
                            e.target.value as GoogleAppGoalType,
                          );
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        {availableGoogleAppGoals.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    {selectedGoogleAppGoal.targetKind === "CPA" && (
                      <div>
                        <label className={labelClass}>
                          Target CPA / CPI (
                          {selectedCurrency(connections.googleAds)}) *
                        </label>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={googleAppTargetCost}
                          onChange={(e) => {
                            setGoogleAppTargetCost(e.target.value);
                            clearPreview();
                          }}
                          className={inputClass}
                        />
                      </div>
                    )}
                    {selectedGoogleAppGoal.targetKind === "ROAS" && (
                      <div>
                        <label className={labelClass}>Target ROAS *</label>
                        <input
                          type="number"
                          min="0.01"
                          step="0.1"
                          value={googleAppTargetRoas}
                          onChange={(e) => {
                            setGoogleAppTargetRoas(e.target.value);
                            clearPreview();
                          }}
                          placeholder="e.g. 3.0 = 300%"
                          className={inputClass}
                        />
                      </div>
                    )}
                    <p className="sm:col-span-2 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-800">
                      Google App campaigns use advertising_channel_type
                      MULTI_CHANNEL plus a subtype. App engagement requires an
                      eligible Audience criterion containing an app-user
                      segment. The API maps each subtype to its own App Ad
                      resource. This step validates the app identifier only;
                      the current global execution route does not yet create
                      Google APP campaigns. Live App campaign execution will
                      need its own complete backend workflow.
                    </p>
                  </>
                )}
                <div className="sm:col-span-2 rounded-xl border border-slate-200 p-4">
                  <p className="text-sm font-semibold text-slate-800">
                    Campaign schedule & targeting
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>
                        Start Date{" "}
                        {effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL"
                          ? "*"
                          : "(optional)"}
                      </label>
                      <input
                        type="date"
                        value={googleStartDate}
                        onChange={(e) => {
                          setGoogleStartDate(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        End Date{" "}
                        {effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL"
                          ? "*"
                          : "(optional)"}
                      </label>
                      <input
                        type="date"
                        value={googleEndDate}
                        onChange={(e) => {
                          setGoogleEndDate(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      />
                    </div>

                    <Stack
                      spacing={3}
                      className="col-span-2"
                      direction={{ xs: "column", md: "row" }}
                      alignItems={{ xs: "stretch", md: "flex-start" }}
                      sx={{ width: "100%" }}
                    >
                      {/* ================= LOCATIONS ================= */}
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="subtitle2" fontWeight={600} sx={{ mb: 1 }}>
                          Locations
                        </Typography>
                        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                          <Typography variant="caption" color="text.secondary">Targeting mode</Typography>
                          <Button
                            size="small"
                            variant={googleLocationTargetMode === "INCLUDE" ? "contained" : "outlined"}
                            color="primary"
                            onClick={() => setGoogleLocationTargetMode("INCLUDE")}
                            sx={{ textTransform: "none", borderRadius: 1.5, minWidth: 86 }}
                          >
                            Include
                          </Button>
                          <Button
                            size="small"
                            variant={googleLocationTargetMode === "EXCLUDE" ? "contained" : "outlined"}
                            color="error"
                            onClick={() => setGoogleLocationTargetMode("EXCLUDE")}
                            sx={{ textTransform: "none", borderRadius: 1.5, minWidth: 86 }}
                          >
                            Exclude
                          </Button>
                        </Stack>
                        <Box ref={locationAnchorRef}>
                          <TextField
                            fullWidth
                            size="small"
                            value={googleLocationQuery}
                            onChange={(e) => {
                              setGoogleLocationQuery(e.target.value);
                              setLocationOpen(true);
                              setGoogleLocationOptionsOpen(true);
                            }}
                            onFocus={() => {
                              setLocationOpen(true);
                              setGoogleLocationOptionsOpen(true);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void handleGoogleLocationSearch();
                              }
                            }}
                            placeholder={geoResources.length + excludedGeoResources.length === 0 ? "Search city, state or country" : ""}
                            InputProps={{
                              startAdornment: geoResources.length + excludedGeoResources.length > 0 ? (
                                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                                  {geoResources.map((resourceName) => {
                                    const matchingOption = googleLocationOptions.find(
                                      (opt) => getGoogleLookupResourceName(opt, "geoTargetConstants") === resourceName
                                    );
                                    const label = matchingOption ? getGoogleLookupLabel(matchingOption) : resourceName;

                                    return (
                                      <Chip
                                        key={`included-${resourceName}`}
                                        label={`Include: ${label}`}
                                        size="small"
                                        color="primary"
                                        variant="outlined"
                                        onDelete={() => {
                                          setGoogleGeoTargetResources((current) =>
                                            toggleGoogleResourceName(current, resourceName, false)
                                          );
                                          clearPreview();
                                        }}
                                      />
                                    );
                                  })}
                                  {excludedGeoResources.map((resourceName) => {
                                    const matchingOption = googleLocationOptions.find(
                                      (opt) => getGoogleLookupResourceName(opt, "geoTargetConstants") === resourceName
                                    );
                                    const label = matchingOption ? getGoogleLookupLabel(matchingOption) : resourceName;

                                    return (
                                      <Chip
                                        key={`excluded-${resourceName}`}
                                        label={`Exclude: ${label}`}
                                        size="small"
                                        color="error"
                                        variant="outlined"
                                        onDelete={() => {
                                          setGoogleExcludedGeoTargetResources((current) =>
                                            toggleGoogleResourceName(current, resourceName, false)
                                          );
                                          clearPreview();
                                        }}
                                      />
                                    );
                                  })}
                                </Box>
                              ) : null,
                              endAdornment: (
                                <InputAdornment position="end">
                                  <IconButton
                                    onClick={() => {
                                      setLocationOpen(true);
                                      setGoogleLocationOptionsOpen(true);
                                      void handleGoogleLocationSearch();
                                    }}
                                    disabled={googleLocationLoading}
                                    edge="end"
                                    aria-label="Search locations"
                                    size="small"
                                  >
                                    {googleLocationLoading ? (
                                      <CircularProgress size={19} />
                                    ) : (
                                      <SearchIcon />
                                    )}
                                  </IconButton>
                                </InputAdornment>
                              ),
                            }}
                            sx={{
                              "& .MuiOutlinedInput-root": {
                                borderRadius: 2,
                                backgroundColor: "background.paper",
                                flexWrap: "wrap", // Allows the box to grow downwards
                                paddingY: geoResources.length + excludedGeoResources.length > 0 ? "6px" : undefined,
                              },
                              "& .MuiOutlinedInput-input": {
                                flex: 1, // Input takes remaining space on the line
                                minWidth: "100px", // Prevents input from being squished
                                padding: geoResources.length + excludedGeoResources.length > 0 ? "4px 0" : undefined,
                              },
                            }}
                          />
                        </Box>
                        {googleLocationError && (
                          <Typography
                            color="error"
                            variant="caption"
                            sx={{ display: "block", mt: 1 }}
                          >
                            {googleLocationError}
                          </Typography>
                        )}

                        {/* Anchored popover — no layout shift */}
                        <Popper
                          open={showLocationPanel}
                          anchorEl={locationAnchorRef.current}
                          placement="bottom-start"
                          transition
                          style={{
                            zIndex: 1300,
                            width: locationAnchorRef.current?.clientWidth,
                          }}
                          modifiers={[{ name: "offset", options: { offset: [0, 8] } }]}
                        >
                          {({ TransitionProps }) => (
                            <Fade {...TransitionProps} timeout={150}>
                              <Paper
                                variant="outlined"
                                sx={{
                                  p: 1,
                                  maxHeight: 260,
                                  overflowY: "auto",
                                  borderRadius: 2,
                                  borderColor: "divider",
                                  boxShadow: 4,
                                  width: "100%",
                                }}
                              >
                                <ClickAwayListener
                                  onClickAway={() => {
                                    setLocationOpen(false);
                                    setGoogleLocationOptionsOpen(false);
                                  }}
                                >
                                  <Box>
                                    {googleLocationLoading && (
                                      <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
                                        <CircularProgress size={22} />
                                      </Box>
                                    )}

                                    {!googleLocationLoading &&
                                      googleLocationOptions.length === 0 && (
                                        <Typography
                                          variant="body2"
                                          color="text.secondary"
                                          sx={{ p: 2, textAlign: "center" }}
                                        >
                                          No locations found
                                        </Typography>
                                      )}

                                    <Stack spacing={0.5}>
                                      {googleLocationOptions.map((option) => {
                                        const resourceName = getGoogleLookupResourceName(
                                          option,
                                          "geoTargetConstants"
                                        );
                                        if (!resourceName) return null;

                                        const selected = activeGoogleGeoResources.includes(resourceName);

                                        return (
                                          <Box
                                            component="label"
                                            key={resourceName}
                                            sx={{
                                              display: "flex",
                                              alignItems: "flex-start",
                                              gap: 1,
                                              p: 1,
                                              width: "100%",
                                              minWidth: 0,
                                              borderRadius: 1.5,
                                              cursor: "pointer",
                                              bgcolor: selected
                                                ? "action.selected"
                                                : "transparent",
                                              "&:hover": { bgcolor: "action.hover" },
                                            }}
                                          >
                                            <Checkbox
                                              size="small"
                                              checked={selected}
                                              onChange={(e) => {
                                                updateGoogleLocationSelection(
                                                  resourceName,
                                                  e.target.checked,
                                                );
                                              }}
                                              sx={{ p: 0.5, mt: 0.1 }}
                                            />

                                            <Box sx={{ minWidth: 0, flex: 1 }}>
                                              <Typography variant="body2" fontWeight={500}>
                                                {getGoogleLookupLabel(option)}
                                              </Typography>
                                              <Typography
                                                variant="caption"
                                                color="text.secondary"
                                                sx={{
                                                  display: "block",
                                                  overflowWrap: "anywhere",
                                                }}
                                              >
                                                {resourceName}
                                              </Typography>
                                            </Box>
                                          </Box>
                                        );
                                      })}
                                    </Stack>

                                    {googleLocationOptions.length > 0 && (
                                      <Box
                                        sx={{
                                          display: "flex",
                                          justifyContent: "flex-end",
                                          mt: 1,
                                          pt: 1,
                                          borderTop: 1,
                                          borderColor: "divider",
                                        }}
                                      >
                                        <Button
                                          size="small"
                                          variant="contained"
                                          onClick={() => {
                                            setLocationOpen(false);
                                            setGoogleLocationOptionsOpen(false);
                                          }}
                                          sx={{ textTransform: "none", borderRadius: 1.5 }}
                                        >
                                          Done
                                        </Button>
                                      </Box>
                                    )}
                                  </Box>
                                </ClickAwayListener>
                              </Paper>
                            </Fade>
                          )}
                        </Popper>

                        <Stack
                          direction="row"
                          alignItems="center"
                          justifyContent="space-between"
                          spacing={1}
                          sx={{ mt: 1.5 }}
                        >
                          <Typography variant="caption" color="text.secondary" sx={{ minWidth: 0 }}>
                            Choose locations to include or exclude from campaign delivery.
                          </Typography>
                          <Stack direction="row" spacing={0.75} sx={{ flexShrink: 0 }}>
                            <Chip size="small" variant="outlined" color="primary" label={`${geoResources.length} included`} />
                            <Chip size="small" variant="outlined" color="error" label={`${excludedGeoResources.length} excluded`} />
                          </Stack>
                        </Stack>

                        {supportsGoogleProximityTargeting && (
                          <Box sx={{ mt: 2, p: 2, border: 1, borderColor: "divider", borderRadius: 2, bgcolor: "background.paper", width: "100%" }} >
                            <Typography variant="subtitle2" fontWeight={600}>
                              Radius targeting
                            </Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                              Add an address-based radius around a shop or service area. Google resolves the address to a centre point. Radius targets are inclusion-only; use the location selector above for exclusions.
                            </Typography>

                            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <div className="sm:col-span-2">
                                <label className={labelClass}>Street address</label>
                                <input
                                  value={googleProximityDraft.streetAddress}
                                  onChange={(e) => {
                                    setGoogleProximityDraft((current) => ({ ...current, streetAddress: e.target.value }));
                                    setGoogleProximityError("");
                                    clearPreview();
                                  }}
                                  placeholder="e.g. 12 MG Road"
                                  className={inputClass}
                                />
                              </div>
                              <div>
                                <label className={labelClass}>City *</label>
                                <input
                                  value={googleProximityDraft.cityName}
                                  onChange={(e) => {
                                    setGoogleProximityDraft((current) => ({ ...current, cityName: e.target.value }));
                                    setGoogleProximityError("");
                                    clearPreview();
                                  }}
                                  placeholder="e.g. Indore"
                                  className={inputClass}
                                />
                              </div>
                              <div>
                                <label className={labelClass}>State / Province</label>
                                <input
                                  value={googleProximityDraft.provinceName}
                                  onChange={(e) => {
                                    setGoogleProximityDraft((current) => ({ ...current, provinceName: e.target.value }));
                                    clearPreview();
                                  }}
                                  placeholder="e.g. Madhya Pradesh"
                                  className={inputClass}
                                />
                              </div>
                              <div>
                                <label className={labelClass}>Postal code</label>
                                <input
                                  value={googleProximityDraft.postalCode}
                                  onChange={(e) => {
                                    setGoogleProximityDraft((current) => ({ ...current, postalCode: e.target.value }));
                                    setGoogleProximityError("");
                                    clearPreview();
                                  }}
                                  placeholder="e.g. 452001"
                                  className={inputClass}
                                />
                              </div>
                              <div>
                                <label className={labelClass}>Country code (ISO 2-letter) *</label>
                                <input
                                  value={googleProximityDraft.countryCode}
                                  maxLength={2}
                                  onChange={(e) => {
                                    setGoogleProximityDraft((current) => ({ ...current, countryCode: e.target.value.toUpperCase() }));
                                    setGoogleProximityError("");
                                    clearPreview();
                                  }}
                                  placeholder="IN"
                                  className={inputClass}
                                />
                              </div>
                              <div>
                                <label className={labelClass}>Radius *</label>
                                <input
                                  type="number"
                                  min={googleProximityDraft.radiusUnits === "KILOMETERS" ? "1" : String(1 / 1.609344)}
                                  step="0.1"
                                  value={googleProximityDraft.radius}
                                  onChange={(e) => {
                                    setGoogleProximityDraft((current) => ({ ...current, radius: e.target.value }));
                                    setGoogleProximityError("");
                                    clearPreview();
                                  }}
                                  className={inputClass}
                                />
                              </div>
                              <div>
                                <label className={labelClass}>Radius unit</label>
                                <select
                                  value={googleProximityDraft.radiusUnits}
                                  onChange={(e) => {
                                    setGoogleProximityDraft((current) => ({ ...current, radiusUnits: e.target.value as "KILOMETERS" | "MILES" }));
                                    setGoogleProximityError("");
                                    clearPreview();
                                  }}
                                  className={inputClass}
                                >
                                  <option value="KILOMETERS">Kilometers</option>
                                  <option value="MILES">Miles</option>
                                </select>
                              </div>
                            </div>

                            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                              Enter a street address or postal code, together with the city and country. Minimum radius: 1 km (0.62 miles).
                            </Typography>
                            {googleProximityError && (
                              <Typography color="error" variant="caption" sx={{ display: "block", mt: 1 }}>
                                {googleProximityError}
                              </Typography>
                            )}
                            <Button
                              size="small"
                              variant="outlined"
                              onClick={handleAddGoogleProximityTarget}
                              sx={{ mt: 1.5, textTransform: "none", borderRadius: 1.5 }}
                            >
                              Add radius target
                            </Button>

                            {googleProximityTargets.length > 0 && (
                              <Stack spacing={1} sx={{ mt: 1.5 }}>
                                {googleProximityTargets.map((target, index) => (
                                  <Box
                                    key={getGoogleProximityTargetIdentity(target)}
                                    sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, p: 1.25, border: 1, borderColor: "divider", borderRadius: 1.5 }}
                                  >
                                    <Box sx={{ minWidth: 0 }}>
                                      <Typography variant="body2" fontWeight={600}>
                                        {target.address.streetAddress || target.address.postalCode}, {target.address.cityName}
                                      </Typography>
                                      <Typography variant="caption" color="text.secondary">
                                        {[target.address.provinceName, target.address.countryCode].filter(Boolean).join(", ")} · {target.radius} {target.radiusUnits === "KILOMETERS" ? "km" : "mi"} radius
                                      </Typography>
                                    </Box>
                                    <Button
                                      size="small"
                                      color="error"
                                      onClick={() => {
                                        setGoogleProximityTargets((current) => current.filter((_, itemIndex) => itemIndex !== index));
                                        clearPreview();
                                      }}
                                      sx={{ flexShrink: 0, textTransform: "none" }}
                                    >
                                      Remove
                                    </Button>
                                  </Box>
                                ))}
                              </Stack>
                            )}
                          </Box>
                        )}
                        {googleProximityTargets.length > 0 && !supportsGoogleProximityTargeting && (
                          <Typography color="warning.main" variant="caption" sx={{ display: "block", mt: 1.5 }}>
                            You have radius targets saved in this draft, but the current Google campaign type does not apply them in this creation flow. Switch to Search, Display or Performance Max to use them, or remove them before continuing.
                          </Typography>
                        )}
                      </Box>

                      {supportsGoogleLanguageTargeting ? (
                        <>
                          {/* ================= LANGUAGES ================= */}
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography variant="subtitle2" fontWeight={600} sx={{ mb: 1 }}>
                              Languages
                            </Typography>

                            <Autocomplete
                              multiple
                              openOnFocus
                              disableCloseOnSelect
                              options={googleLanguageOptions}
                              loading={googleLanguageLoading}
                              value={googleLanguageResources.filter((selectedOption) => {
                                const selectedResourceName = getGoogleLookupResourceName(
                                  selectedOption,
                                  "languageConstants",
                                );
                                return Boolean(
                                  selectedResourceName &&
                                  googleLanguageOptions.some(
                                    (option) =>
                                      getGoogleLookupResourceName(option, "languageConstants") ===
                                      selectedResourceName,
                                  ),
                                );
                              })}
                              inputValue={googleLanguageSearch}
                              onInputChange={(_, value) => setGoogleLanguageSearch(value)}
                              onChange={(_, selectedOptions) => {
                                setGoogleLanguageResources(selectedOptions);
                                clearPreview();
                              }}
                              getOptionLabel={(option) => getGoogleLookupLabel(option)}
                              isOptionEqualToValue={(option, value) =>
                                getGoogleLookupResourceName(option, "languageConstants") ===
                                getGoogleLookupResourceName(value, "languageConstants")
                              }
                              filterOptions={(options, { inputValue }) => {
                                const search = inputValue.trim().toLowerCase();
                                return options.filter((option) => {
                                  const searchText = [
                                    getGoogleLookupLabel(option),
                                    option.id,
                                    option.resourceName,
                                    option.resource_name,
                                  ]
                                    .join(" ")
                                    .toLowerCase();
                                  return searchText.includes(search);
                                });
                              }}
                              noOptionsText="No languages found"
                              loadingText="Loading Google Ads languages..."
                              ListboxProps={{ style: { maxHeight: 240 } }}
                              renderOption={(props, option, { selected }) => {
                                const resourceName = getGoogleLookupResourceName(
                                  option,
                                  "languageConstants"
                                );
                                return (
                                  <Box
                                    component="li"
                                    {...props}
                                    key={resourceName || getGoogleLookupLabel(option)}
                                    sx={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 1,
                                      py: 1,
                                    }}
                                  >
                                    <Checkbox size="small" checked={selected} sx={{ p: 0.5 }} />
                                    <Box sx={{ minWidth: 0 }}>
                                      <Typography variant="body2" fontWeight={500}>
                                        {getGoogleLookupLabel(option)}
                                      </Typography>
                                      <Typography
                                        variant="caption"
                                        color="text.secondary"
                                        sx={{ overflowWrap: "anywhere" }}
                                      >
                                        {resourceName}
                                      </Typography>
                                    </Box>
                                  </Box>
                                );
                              }}
                              renderInput={(params) => (
                                <TextField
                                  {...params}
                                  size="small"
                                  placeholder={
                                    languageResources.length > 0
                                      ? "Search or add languages"
                                      : "Click to select languages"
                                  }
                                  error={Boolean(googleLanguageError)}
                                  helperText={googleLanguageError || undefined}
                                  InputProps={{
                                    ...params.InputProps,
                                    endAdornment: (
                                      <>
                                        {googleLanguageLoading && (
                                          <CircularProgress color="inherit" size={18} />
                                        )}
                                        {params?.InputProps?.endAdornment}
                                      </>
                                    ),
                                  }}
                                />
                              )}
                              sx={{
                                "& .MuiAutocomplete-tag": { maxWidth: "calc(100% - 16px)" },
                                "& .MuiOutlinedInput-root": { borderRadius: 2 },
                              }}
                            />

                            <Stack
                              direction="row"
                              alignItems="center"
                              justifyContent="space-between"
                              spacing={1}
                              sx={{ mt: 1.5 }}
                            >
                              <Typography variant="caption" color="text.secondary" sx={{ minWidth: 0 }}>
                                Select the languages you want to target.
                              </Typography>
                              <Chip
                                size="small"
                                color="primary"
                                variant="outlined"
                                label={`${languageResources.length} selected`}
                                sx={{ flexShrink: 0 }}
                              />
                            </Stack>
                          </Box>
                        </>
                      ) : googleCampaignType === "SEARCH" ? (
                        <Alert severity="info" sx={{ mt: 1 , flex: 1, minWidth: 0, marginY:"auto" }}>
                          Manual language targeting is no longer available for new Google Search campaigns. Google matches Search ads using ad and landing-page language signals.
                        </Alert>
                      ) : null}
                    </Stack>
                    {/* Google Ads Custom Conversion Goal Lookup */}
                    <div className="sm:col-span-2">
                      <label className={labelClass}>
                        Custom Conversion Goal (optional)
                      </label>

                      <select
                        value={googleCustomConversionGoalResourceName}
                        onChange={(e) => {
                          setGoogleCustomConversionGoalResourceName(
                            e.target.value,
                          );
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        <option value="">
                          Use account-level conversion goals
                        </option>

                        {googleConversionGoalOptions.map((option) => {
                          const resourceName =
                            getGoogleLookupResourceName(option);

                          if (!resourceName) return null;

                          return (
                            <option key={resourceName} value={resourceName}>
                              {getGoogleLookupLabel(option)} — {resourceName}
                            </option>
                          );
                        })}
                      </select>

                      {googleConversionGoalLoading && (
                        <p className="mt-2 text-xs text-slate-500">
                          Loading conversion goals...
                        </p>
                      )}

                      {googleConversionGoalError && (
                        <p className="mt-2 text-xs text-red-600">
                          {googleConversionGoalError}
                        </p>
                      )}

                      <p className="mt-1 text-xs text-slate-500">
                        Leave blank to use account-level conversion goals.
                        Custom goals must exist in the effective conversion
                        customer.
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    The backend must resolve supported geo/language resource
                    names and create CampaignCriterion resources. These are not
                    free-text location names. Google conversion goals are
                    configured with ConversionGoalCampaignConfig /
                    CampaignConversionGoal resources—not a generic Campaign
                    objective field.
                  </p>
                </div>
                {googleCampaignType === "SEARCH" && (
                  <div className="sm:col-span-2 rounded-xl border border-slate-200 p-4">
                    <p className="text-sm font-semibold text-slate-800">
                      Search Network Settings
                    </p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <label className="flex items-start gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked
                          readOnly
                          className="mt-1"
                        />
                        <span>
                          <strong>Google Search</strong>
                          <span className="block text-xs text-slate-500">
                            Primary Search Network (required for this Search
                            setup)
                          </span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={googleSearchPartners}
                          onChange={(e) => {
                            setGoogleSearchPartners(e.target.checked);
                            clearPreview();
                          }}
                          className="mt-1"
                        />
                        <span>
                          <strong>Search Partners</strong>
                          <span className="block text-xs text-slate-500">
                            Maps to network_settings.target_search_network
                          </span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={googleDisplayExpansion}
                          onChange={(e) => {
                            setGoogleDisplayExpansion(e.target.checked);
                            clearPreview();
                          }}
                          className="mt-1"
                        />
                        <span>
                          <strong>Display Network expansion</strong>
                          <span className="block text-xs text-slate-500">
                            Maps to network_settings.target_content_network
                          </span>
                        </span>
                      </label>
                    </div>
                    <p className="mt-3 text-xs text-slate-500">
                      Google Search is enabled separately. Search Partners are
                      controlled through target_search_network in the API.
                    </p>
                  </div>
                )}
                <div className="sm:col-span-2 rounded-xl border border-slate-200 p-4">
                  <p className="text-sm font-semibold text-slate-800">
                    Google Campaign Budget API
                  </p>
                  {googleSupportsCampaignTotalBudget && (
                    <div className="mt-3">
                      <label className={labelClass}>Budget Period *</label>
                      <select
                        value={effectiveGoogleBudgetMode}
                        onChange={(e) => {
                          setGoogleBudgetMode(
                            e.target.value as GoogleBudgetMode,
                          );
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        <option value="DAILY">Average daily budget</option>
                        <option value="CAMPAIGN_TOTAL">
                          Campaign total budget
                        </option>
                      </select>
                    </div>
                  )}
                  {effectiveGoogleBudgetMode === "DAILY" ? (
                    <div className="mt-3">
                      <label className={labelClass}>
                        Average Daily Budget (
                        {selectedCurrency(connections.googleAds)}) *
                      </label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={googleDailyBudget}
                        onChange={(e) => {
                          setGoogleDailyBudget(e.target.value);
                          clearPreview();
                        }}
                        placeholder="e.g. 500"
                        className={inputClass}
                      />
                      {googleCampaignType === "DEMAND_GEN" && (
                        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                          Google Ads API enforces a minimum Demand Gen daily
                          budget of USD 5 (or account-currency equivalent) for
                          new and modified campaigns from April 1, 2026. In API
                          v26, the backend can query
                          currency_constant.demand_gen_info.minimum_budget_per_day_micros
                          before submission.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="mt-3">
                      <label className={labelClass}>
                        Campaign Total Budget (
                        {selectedCurrency(connections.googleAds)}) *
                      </label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={googleCampaignTotalBudget}
                        onChange={(e) => {
                          setGoogleCampaignTotalBudget(e.target.value);
                          clearPreview();
                        }}
                        placeholder="Total amount for the full campaign period"
                        className={inputClass}
                      />
                      <p className="mt-2 text-xs text-amber-700">
                        Campaign total budgets require start and end dates, use
                        period=CUSTOM_PERIOD and total_amount_micros, and cannot
                        be shared. Supported here for Search, Performance Max,
                        Demand Gen and Standard Shopping.
                      </p>
                    </div>
                  )}
                  <p className="mt-2 text-xs text-slate-500">
                    Create a separate CampaignBudget resource with
                    CampaignBudgetService.MutateCampaignBudgets, then attach its
                    resource name to Campaign.campaign_budget. Convert
                    account-currency amounts to micros (× 1,000,000).
                  </p>
                </div>
              </div>
            </div>
          )}

          {selectedPlatforms.includes("metaAds") && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-xl font-bold text-blue-700">
                  M
                </div>
                <div>
                  <h3 className="font-bold">Meta Ads</h3>
                  <p className="text-xs text-slate-500">
                    {selectedAccountLabel(connections.metaAds)} ·{" "}
                    {selectedCurrency(connections.metaAds)}
                  </p>
                </div>
              </div>
              {selectedMetaCampaignCapability && (
                <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                  <p className="font-semibold">
                    Registry status: {formatCapabilityStatus(
                      selectedMetaCampaignCapability.operations.create?.status,
                    )}
                  </p>
                  <p className="mt-1">
                    {selectedMetaCampaignCapability.operations.create?.summary}
                  </p>
                  {selectedMetaCampaignCapability.operations.create?.limitations?.map(
                    (limitation) => (
                      <p key={limitation} className="mt-1">• {limitation}</p>
                    ),
                  )}
                </div>
              )}
              {!objective ? (
                <p className="mt-5 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                  Choose a shared campaign objective in Campaign Basics first.
                </p>
              ) : (
                <div className="mt-6 grid gap-5 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>
                      Meta Campaign Objective
                    </label>
                    <input
                      readOnly
                      value={metaObjectiveMap[objective]}
                      className={`${inputClass} bg-slate-50 text-slate-600`}
                    />
                    <p className="mt-2 text-xs text-slate-500">
                      Mapped from your shared business objective.
                    </p>
                  </div>
                  <div>
                    <label className={labelClass}>Buying Type *</label>
                    <select
                      value={effectiveMetaBuyingType}
                      disabled={templateMetaLaunchEnabled}
                      onChange={(e) => {
                        setMetaBuyingType(e.target.value as MetaBuyingType);
                        clearPreview();
                      }}
                      className={inputClass}
                    >
                      {availableMetaBuyingTypes.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <p className="mt-2 text-xs text-slate-500">
                      Sent as Meta campaign-level <code>buying_type</code>.
                      Reservation buying requires the Reach &amp; Frequency
                      reservation workflow and may depend on account
                      eligibility.
                    </p>
                    {effectiveMetaBuyingType === "RESERVED" && (
                      <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                        Reservation buying is not enabled in this version because
                        the current AdSyntra flow does not collect reservation
                        predictions or assign a reservation to an Ad Set. Auction
                        is the enabled buying type.
                      </p>
                    )}
                  </div>
                  <div>
                    <label className={labelClass}>Budget Level *</label>
                    <select
                      value={metaBudgetLevel}
                      onChange={(e) => {
                        setMetaBudgetLevel(e.target.value as MetaBudgetLevel);
                        clearPreview();
                      }}
                      className={inputClass}
                    >
                      <option value="CAMPAIGN">Campaign-level budget</option>
                      <option value="AD_SET">Ad set-level budget</option>
                    </select>
                  </div>
                  {metaBudgetLevel === "AD_SET" && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:col-span-2">
                      <label className="flex cursor-pointer items-start gap-3">
                        <input
                          type="checkbox"
                          checked={metaIsAdsetBudgetSharingEnabled}
                          onChange={(event) => {
                            setMetaIsAdsetBudgetSharingEnabled(event.target.checked);
                            clearPreview();
                          }}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span>
                          <span className="block text-sm font-semibold text-slate-900">
                            Allow ad sets to share budget
                          </span>
                          <span className="mt-1 block text-xs leading-5 text-slate-600">
                            Optional Meta budget-sharing optimization. When enabled, Meta may move up to 20% of an ad set's budget to other ad sets in the same campaign. Disabled by default.
                          </span>
                        </span>
                      </label>
                    </div>
                  )}
                  <div>
                    <label className={labelClass}>Budget Type *</label>
                    <select
                      value={metaBudgetMode}
                      onChange={(e) => {
                        setMetaBudgetMode(
                          e.target.value as "DAILY" | "LIFETIME",
                        );
                        clearPreview();
                      }}
                      className={inputClass}
                    >
                      <option value="DAILY">Daily budget</option>
                      <option value="LIFETIME">Lifetime budget</option>
                    </select>
                  </div>
                  {metaBudgetMode === "DAILY" ? (
                    <div>
                      <label className={labelClass}>
                        {metaBudgetLevel === "CAMPAIGN"
                          ? "Daily Campaign Budget"
                          : "Daily Ad Set Budget"}{" "}
                        ({selectedCurrency(connections.metaAds)}) *
                      </label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={metaDailyBudget}
                        onChange={(e) => {
                          setMetaDailyBudget(e.target.value);
                          clearPreview();
                        }}
                        placeholder="e.g. 500"
                        className={inputClass}
                      />
                      <p className="mt-2 text-xs text-slate-500">
                        Only one budget level is used: Campaign (CBO) or Ad Set
                        (ABO). Converted to the account currency's minor units.
                      </p>
                    </div>
                  ) : (
                    <div>
                      <label className={labelClass}>
                        {metaBudgetLevel === "CAMPAIGN"
                          ? "Lifetime Campaign Budget"
                          : "Lifetime Ad Set Budget"}{" "}
                        ({selectedCurrency(connections.metaAds)}) *
                      </label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={metaLifetimeBudget}
                        onChange={(e) => {
                          setMetaLifetimeBudget(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      />
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <div>
                          <label className={labelClass}>Start Time *</label>
                          <input
                            type="datetime-local"
                            value={metaStartTime}
                            onChange={(e) => {
                              setMetaStartTime(e.target.value);
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>End Time *</label>
                          <input
                            type="datetime-local"
                            value={metaEndTime}
                            onChange={(e) => {
                              setMetaEndTime(e.target.value);
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                        </div>
                      </div>
                      <p className="mt-2 text-xs text-slate-500">
                        Meta requires an end_time with lifetime_budget. The
                        backend converts the amount to minor units.
                      </p>
                    </div>
                  )}
                  {metaBudgetMode === "DAILY" && (
                    <div className="sm:col-span-2 rounded-xl border border-slate-200 p-3">
                      <p className="text-sm font-semibold text-slate-800">
                        Optional Ad Set schedule
                      </p>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <div>
                          <label className={labelClass}>
                            Start Time (optional)
                          </label>
                          <input
                            type="datetime-local"
                            value={metaStartTime}
                            onChange={(e) => {
                              setMetaStartTime(e.target.value);
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>
                            End Time (optional)
                          </label>
                          <input
                            type="datetime-local"
                            value={metaEndTime}
                            onChange={(e) => {
                              setMetaEndTime(e.target.value);
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        For daily budgets, both values may be omitted. If
                        provided, the backend sends them on the Ad Set.
                      </p>
                    </div>
                  )}
                  <div>
                    <label className={labelClass}>
                      Performance Goal (Meta optimization_goal) *
                    </label>
                    <select
                      value={effectiveMetaOptimizationGoal}
                      disabled={templateMetaLaunchEnabled}
                      onChange={(e) => {
                        setMetaOptimizationGoal(e.target.value);
                        clearPreview();
                      }}
                      className={inputClass}
                    >
                      {availableMetaOptimizationOptions.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <p className="mt-2 text-xs text-slate-500">
                      This is an Ad Set setting in Meta, not a Campaign field.
                      Options are filtered using the selected campaign
                      objective.
                    </p>
                  </div>
                  <div>
                    <label className={labelClass}>Billing Event *</label>
                    <select
                      value={effectiveMetaBillingEvent}
                      disabled={
                        metaBillingLookupLoading ||
                        !connections.metaAds.selectedAccountId ||
                        availableMetaBillingOptions.length === 0 ||
                        metaCatalogCreativeEnabled
                      }
                      aria-busy={metaBillingLookupLoading}
                      onChange={(e) => {
                        setMetaBillingEvent(e.target.value);
                        clearPreview();
                      }}
                      className={inputClass}
                    >
                      {!effectiveMetaBillingEvent && (
                        <option value="" disabled>
                          {metaBillingLookupLoading
                            ? "Loading compatible billing events..."
                            : "Select a supported billing event"}
                        </option>
                      )}
                      {availableMetaBillingOptions.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    {metaBillingLookupLoading && (
                      <p className="mt-2 text-xs text-slate-500">
                        Loading billing events for this Meta Ad Account, campaign objective and performance goal...
                      </p>
                    )}
                    {metaBillingLookupError && (
                      <div className="mt-2" role="alert">
                        <p className="text-xs text-red-600">
                          {metaBillingLookupError}
                        </p>
                        <button
                          type="button"
                          onClick={() => setMetaBillingLookupRetry((current) => current + 1)}
                          className="mt-1 text-xs font-medium text-blue-700 underline underline-offset-2"
                        >
                          Retry billing-event lookup
                        </button>
                      </div>
                    )}
                    {currentMetaBillingLookup?.status === "success" && (
                      <p className="mt-2 text-xs text-slate-500">
                        {currentMetaBillingLookup.note ||
                          `Options are allowlisted for Meta Graph API ${currentMetaBillingLookup.apiVersion || "the configured version"}. Meta still checks account-specific billing eligibility when the Ad Set is created.`}
                      </p>
                    )}
                    {metaCatalogCreativeEnabled && (
                      <p className="mt-2 text-xs text-slate-500">
                        Catalog Dynamic Product Ads use Link Clicks billing in this workflow.
                      </p>
                    )}
                  </div>
                  <div>
                    <label className={labelClass}>Bid Strategy *</label>
                    <select
                      value={metaBidStrategy}
                      onChange={(e) => {
                        setMetaBidStrategy(e.target.value as MetaBidStrategy);
                        clearPreview();
                      }}
                      className={inputClass}
                    >
                      {availableMetaBidStrategies.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <p className="mt-2 text-xs text-slate-500">
                      Applied at Campaign level for campaign budgets or Ad Set
                      level for ad set budgets.
                    </p>
                  </div>
                  {["LOWEST_COST_WITH_BID_CAP", "COST_CAP"].includes(
                    metaBidStrategy,
                  ) && (
                      <div>
                        <label className={labelClass}>
                          Bid Amount ({selectedCurrency(connections.metaAds)}) *
                        </label>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={metaBidAmount}
                          onChange={(e) => {
                            setMetaBidAmount(e.target.value);
                            clearPreview();
                          }}
                          className={inputClass}
                        />
                        <p className="mt-2 text-xs text-slate-500">
                          The backend converts this amount to the currency's minor
                          units before sending bid_amount.
                        </p>
                      </div>
                    )}
                  {metaBidStrategy === "LOWEST_COST_WITH_MIN_ROAS" && (
                    <div>
                      <label className={labelClass}>Minimum ROAS Floor *</label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.1"
                        value={metaMinimumRoas}
                        onChange={(e) => {
                          setMetaMinimumRoas(e.target.value);
                          clearPreview();
                        }}
                        placeholder="e.g. 2.0"
                        className={inputClass}
                      />
                      <p className="mt-2 text-xs text-slate-500">
                        Requires Meta's VALUE optimization goal. The backend
                        converts this ratio to
                        bid_constraints.roas_average_floor.
                      </p>
                    </div>
                  )}
                  <div className="sm:col-span-2 rounded-xl border border-slate-200 p-4">
                    <p className="text-sm font-semibold text-slate-800">
                      Audience targeting (Ad Set)
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Search Meta's location and audience catalogues below. Selected country codes and geo keys are inserted into the provider targeting fields; the API resource IDs are never invented.
                    </p>
                    <div className="mt-4 space-y-4">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <label className={labelClass}>Saved Audience template (optional)</label>
                        <Autocomplete
                          options={metaSavedAudienceOptions}
                          value={metaSelectedSavedAudience}
                          loading={metaAudienceLoading}
                          getOptionLabel={getMetaLookupLabel}
                          isOptionEqualToValue={(option, value) => getMetaLookupId(option) === getMetaLookupId(value)}
                          onChange={(_, option) => { setMetaSelectedSavedAudience(option); applyMetaSavedAudience(option); }}
                          renderInput={(params) => <TextField {...params} size="small" placeholder="Choose a saved Meta audience to prefill targeting" />}
                        />
                        {metaAudienceLoading && <p className="mt-2 text-xs text-slate-500">Loading account audiences...</p>}
                        {metaAudienceError && <p className="mt-2 text-xs text-red-600">{metaAudienceError}</p>}
                        <p className="mt-1 text-xs text-slate-500">Selecting a saved audience copies supported location, age, gender and interest criteria into this draft. Review the values before publishing.</p>
                      </div>

                      <Box
                        sx={{
                          border: 1,
                          borderColor: "divider",
                          borderRadius: 2,
                          p: 2.5,
                          bgcolor: "background.paper",
                          boxShadow: 1,
                        }}
                      >
                        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
                          <LanguageIcon color="primary" fontSize="small" />
                          <Typography variant="subtitle2" fontWeight={600}>
                            Target Meta Locations
                          </Typography>
                        </Stack>

                        <div className="mb-3 flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-slate-600">Apply searched locations as:</span>
                          <button
                            type="button"
                            onClick={() => { setMetaSelectedLocationOptions([]); setMetaLocationTargetMode("INCLUDE"); }}
                            className={`rounded-lg border px-3 py-2 text-xs font-semibold ${metaLocationTargetMode === "INCLUDE"
                              ? "border-blue-600 bg-blue-50 text-blue-700"
                              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                              }`}
                          >
                            Include locations
                          </button>
                          <button
                            type="button"
                            onClick={() => { setMetaSelectedLocationOptions([]); setMetaLocationTargetMode("EXCLUDE"); }}
                            className={`rounded-lg border px-3 py-2 text-xs font-semibold ${metaLocationTargetMode === "EXCLUDE"
                              ? "border-rose-600 bg-rose-50 text-rose-700"
                              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                              }`}
                          >
                            Exclude locations
                          </button>
                        </div>

                        <p className="mb-3 text-xs text-slate-500">
                          Search results are added to the selected include or exclude list. Included and excluded locations can contain countries, regions, cities and ZIP codes together.
                        </p>

                        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                          {/* 1. Location Type Select */}
                          <TextField
                            select
                            size="small"
                            value={metaLocationKind}
                            onChange={(event) => {
                              setMetaLocationKind(event.target.value as "country" | "region" | "city" | "zip");
                              setMetaLocationOptions([]);
                              setMetaSelectedLocationOptions([]);
                              setMetaLocationError("");
                            }}
                            sx={{ minWidth: 140 }}
                          >
                            <MenuItem value="country">Country</MenuItem>
                            <MenuItem value="region">Region</MenuItem>
                            <MenuItem value="city">City</MenuItem>
                            <MenuItem value="zip">ZIP / Postal</MenuItem>
                          </TextField>

                          {/* 2. Search Input */}
                          <TextField
                            fullWidth
                            size="small"
                            placeholder="Search country, region, city or postal code"
                            value={metaLocationQuery}
                            onChange={(event) => setMetaLocationQuery(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault();
                                void searchMetaLocationOptions();
                              }
                            }}
                            InputProps={{
                              endAdornment: (
                                <InputAdornment position="end">
                                  <IconButton
                                    size="small"
                                    onClick={searchMetaLocationOptions}
                                    disabled={metaLocationLoading}
                                    edge="end"
                                  >
                                    {metaLocationLoading ? (
                                      <CircularProgress size={20} />
                                    ) : (
                                      <SearchIcon />
                                    )}
                                  </IconButton>
                                </InputAdornment>
                              ),
                            }}
                          />
                        </Stack>

                        {/* Error Message */}
                        {metaLocationError && (
                          <Typography color="error" variant="caption" sx={{ display: "block", mt: 1 }}>
                            {metaLocationError}
                          </Typography>
                        )}

                        {/* 3. Search Results & Selection */}
                        {metaLocationOptions.length > 0 && (
                          <Box
                            sx={{
                              mt: 2,
                              p: 2,
                              bgcolor: "action.hover",
                              borderRadius: 2,
                              border: 1,
                              borderColor: "divider",
                            }}
                          >
                            <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems="flex-start">
                              <Autocomplete
                                multiple
                                size="small"
                                fullWidth
                                options={metaLocationOptions}
                                value={metaSelectedLocationOptions}
                                getOptionLabel={getMetaLookupLabel}
                                isOptionEqualToValue={(option, value) =>
                                  getMetaLookupId(option) === getMetaLookupId(value)
                                }
                                onChange={(_, values) => setMetaSelectedLocationOptions(values)}
                                renderInput={(params) => (
                                  <TextField
                                    {...params}
                                    placeholder="Select matching locations..."
                                    sx={{
                                      "& .MuiOutlinedInput-root": {
                                        backgroundColor: "background.paper",
                                        borderRadius: 2,
                                      },
                                    }}
                                  />
                                )}
                              />
                              <Button
                                variant="contained"
                                size="small"
                                startIcon={<AddIcon />}
                                onClick={addSelectedMetaLocations}
                                disabled={!metaSelectedLocationOptions.length || metaLocationLoading}
                                sx={{
                                  textTransform: "none",
                                  borderRadius: 2,
                                  whiteSpace: "nowrap",
                                  height: 40, // Matches standard small TextField height
                                  minWidth: 130,
                                }}
                              >
                                {metaLocationTargetMode === "EXCLUDE" ? "Add Exclusions" : "Add Included"}
                              </Button>
                            </Stack>
                          </Box>
                        )}
                      </Box>
                    </div>
                    <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/40 p-3">
                      <p className="text-sm font-semibold text-slate-800">Included locations *</p>
                      <p className="mt-1 text-xs text-slate-500">People in at least one of these selected areas can be eligible for delivery.</p>
                    </div>
                    <div className="mt-3 grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className={labelClass}>Included Countries *</label>
                        <input
                          value={metaCountries}
                          onChange={(e) => {
                            setMetaCountries(e.target.value);
                            clearPreview();
                          }}
                          placeholder="IN, US"
                          className={inputClass}
                        />
                        {metaSpecialAdCategories.length > 0 && (
                          <p className="mt-1 text-xs text-amber-700">
                            These included country codes are also sent as Meta's special_ad_category_country values. Use Meta API country codes such as IN, US or GB (not UK). Add each applicable country even when the rest of your targeting uses only regions, cities or ZIP codes.
                          </p>
                        )}
                      </div>
                      <div>
                        <label className={labelClass}>
                          Included Region Keys (optional; one per line)
                        </label>
                        <textarea
                          rows={2}
                          value={metaRegionKeys}
                          onChange={(e) => {
                            setMetaRegionKeys(e.target.value);
                            clearPreview();
                          }}
                          placeholder="Meta geo-location region key"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>
                          Included City Keys (optional; one per line)
                        </label>
                        <textarea
                          rows={2}
                          value={metaCityKeys}
                          onChange={(e) => {
                            setMetaCityKeys(e.target.value);
                            clearPreview();
                          }}
                          placeholder="Meta geo-location city key"
                          className={inputClass}
                        />
                      </div>
                      {metaCityKeys.trim() && (
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className={labelClass}>Included city radius</label>
                            <input
                              type="number"
                              min="1"
                              max="80"
                              value={metaCityRadius}
                              onChange={(e) => {
                                setMetaCityRadius(e.target.value);
                                clearPreview();
                              }}
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>Distance unit</label>
                            <select
                              value={metaCityDistanceUnit}
                              onChange={(e) => {
                                setMetaCityDistanceUnit(
                                  e.target.value as "kilometer" | "mile",
                                );
                                clearPreview();
                              }}
                              className={inputClass}
                            >
                              <option value="kilometer">Kilometers</option>
                              <option value="mile">Miles</option>
                            </select>
                          </div>
                        </div>
                      )}
                      <div>
                        <label className={labelClass}>
                          Included ZIP Keys (optional; e.g. US:94103)
                        </label>
                        <textarea
                          rows={2}
                          value={metaZipKeys}
                          onChange={(e) => {
                            setMetaZipKeys(e.target.value);
                            clearPreview();
                          }}
                          placeholder="US:94103"
                          className={inputClass}
                        />
                      </div>
                    </div>
                    <div className="mt-5 rounded-xl border border-rose-100 bg-rose-50/40 p-3">
                      <p className="text-sm font-semibold text-slate-800">Excluded locations (optional)</p>
                      <p className="mt-1 text-xs text-slate-500">These areas are excluded from delivery, even when they fall inside a broader included area. Use the Include / Exclude selector above to add searched locations here.</p>
                    </div>
                    <div className="mt-3 grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className={labelClass}>Excluded Countries</label>
                        <input
                          value={metaExcludedCountries}
                          onChange={(e) => {
                            setMetaExcludedCountries(e.target.value);
                            clearPreview();
                          }}
                          placeholder="IN, US"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Excluded Region Keys</label>
                        <textarea
                          rows={2}
                          value={metaExcludedRegionKeys}
                          onChange={(e) => {
                            setMetaExcludedRegionKeys(e.target.value);
                            clearPreview();
                          }}
                          placeholder="Meta geo-location region keys"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Excluded City Keys</label>
                        <textarea
                          rows={2}
                          value={metaExcludedCityKeys}
                          onChange={(e) => {
                            setMetaExcludedCityKeys(e.target.value);
                            clearPreview();
                          }}
                          placeholder="Meta geo-location city keys"
                          className={inputClass}
                        />
                      </div>
                      {metaExcludedCityKeys.trim() && (
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className={labelClass}>Excluded city radius</label>
                            <input
                              type="number"
                              min="1"
                              max="80"
                              value={metaExcludedCityRadius}
                              onChange={(e) => {
                                setMetaExcludedCityRadius(e.target.value);
                                clearPreview();
                              }}
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>Distance unit</label>
                            <select
                              value={metaExcludedCityDistanceUnit}
                              onChange={(e) => {
                                setMetaExcludedCityDistanceUnit(e.target.value as "kilometer" | "mile");
                                clearPreview();
                              }}
                              className={inputClass}
                            >
                              <option value="kilometer">Kilometers</option>
                              <option value="mile">Miles</option>
                            </select>
                          </div>
                        </div>
                      )}
                      <div>
                        <label className={labelClass}>Excluded ZIP Keys</label>
                        <textarea
                          rows={2}
                          value={metaExcludedZipKeys}
                          onChange={(e) => {
                            setMetaExcludedZipKeys(e.target.value);
                            clearPreview();
                          }}
                          placeholder="US:94103"
                          className={inputClass}
                        />
                      </div>
                    </div>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      {metaHasRestrictedAudienceSpecialCategory ? (
                        <div className="sm:col-span-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                          Housing, Employment, Credit and Financial Products & Services campaigns use restricted audience rules. AdSyntra will not send age, gender or detailed-interest targeting for this campaign. Review the allowed location and audience restrictions for the countries where the ad will run.
                        </div>
                      ) : (
                        <>
                          <div>
                            <label className={labelClass}>Gender</label>
                            <select
                              value={metaGender}
                              onChange={(e) => {
                                setMetaGender(e.target.value as "ALL" | "MEN" | "WOMEN");
                                clearPreview();
                              }}
                              className={inputClass}
                            >
                              <option value="ALL">All genders</option>
                              <option value="MEN">Men</option>
                              <option value="WOMEN">Women</option>
                            </select>
                          </div>
                          <div>
                            <label className={labelClass}>Minimum Age *</label>
                            <input type="number" min="18" max="65" value={metaAgeMin} onChange={(e) => { setMetaAgeMin(e.target.value); clearPreview(); }} className={inputClass} />
                          </div>
                          <div>
                            <label className={labelClass}>Maximum Age *</label>
                            <input type="number" min="18" max="65" value={metaAgeMax} onChange={(e) => { setMetaAgeMax(e.target.value); clearPreview(); }} className={inputClass} />
                          </div>
                          <div className="sm:col-span-2 rounded-lg border border-slate-200 p-3">
                            <label className={labelClass}>Search Meta interests</label>
                            <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                              <input value={metaTargetingQuery} onChange={(event) => setMetaTargetingQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void searchMetaDetailedTargetingOptions(); } }} placeholder="e.g. online shopping, fitness, travel" className={inputClass} />
                              <Button variant="contained" size="small" onClick={searchMetaDetailedTargetingOptions} disabled={metaTargetingLoading} sx={{ borderRadius: "8px", textTransform: "none", minWidth: 110 }}>{metaTargetingLoading ? "Searching..." : "Search"}</Button>
                            </div>
                            {metaTargetingOptions.length > 0 && <div className="mt-3">
                              <Autocomplete multiple size="small" options={metaTargetingOptions} value={metaSelectedInterestOptions} getOptionLabel={getMetaLookupLabel} isOptionEqualToValue={(option, value) => getMetaLookupId(option) === getMetaLookupId(value)} onChange={(_, options) => { setMetaSelectedInterestOptions(options); setMetaAudienceInterestIds(options.map(getMetaLookupId).filter(Boolean).join("\n")); clearPreview(); }} renderInput={(params) => <TextField {...params} label="Selected interests" placeholder="Select Meta interests" />} />
                              <p className="mt-1 text-xs text-slate-500">Selected interest IDs: {metaAudienceInterestIds.split(/[\n,]+/).filter(Boolean).length}</p>
                            </div>}
                            {metaTargetingError && <p className="mt-2 text-xs text-red-600">{metaTargetingError}</p>}
                          </div>
                        </>
                      )}
                      <div>
                        <Autocomplete multiple size="small" options={metaCustomAudienceOptions} loading={metaAudienceLoading} value={metaCustomAudienceOptions.filter((option) => metaIncludedCustomAudienceIds.split(/[\n,]+/).map((value) => value.trim()).includes(getMetaLookupId(option)))} getOptionLabel={getMetaLookupLabel} isOptionEqualToValue={(option, value) => getMetaLookupId(option) === getMetaLookupId(value)} onChange={(_, options) => { setMetaIncludedCustomAudienceIds(options.map(getMetaLookupId).filter(Boolean).join("\n")); clearPreview(); }} renderInput={(params) => <TextField {...params} label="Include Custom Audiences" placeholder="Search account audiences" />} />
                      </div>
                      <div>
                        <Autocomplete multiple size="small" options={metaCustomAudienceOptions} loading={metaAudienceLoading} value={metaCustomAudienceOptions.filter((option) => metaExcludedCustomAudienceIds.split(/[\n,]+/).map((value) => value.trim()).includes(getMetaLookupId(option)))} getOptionLabel={getMetaLookupLabel} isOptionEqualToValue={(option, value) => getMetaLookupId(option) === getMetaLookupId(value)} onChange={(_, options) => { setMetaExcludedCustomAudienceIds(options.map(getMetaLookupId).filter(Boolean).join("\n")); clearPreview(); }} renderInput={(params) => <TextField {...params} label="Exclude Custom Audiences" placeholder="Search account audiences" />} />
                      </div>
                      <div className="sm:col-span-2 rounded-lg border border-slate-200 p-3">
                        <label className={labelClass}>Placements *</label>
                        <select
                          value={metaPlacementMode}
                          onChange={(e) => {
                            setMetaPlacementMode(
                              e.target.value as "AUTOMATIC" | "MANUAL",
                            );
                            clearPreview();
                          }}
                          className={inputClass}
                        >
                          <option value="AUTOMATIC">
                            Automatic placements (Advantage+ placements)
                          </option>
                          <option value="MANUAL" disabled={metaDestinationType === "MESSAGING"}>Manual placements</option>
                        </select>
                        {metaDestinationType === "MESSAGING" && (
                          <p className="mt-2 text-xs text-slate-600">
                            Messaging ads currently use Automatic placements. Destination-specific manual placement support is not enabled in this workflow.
                          </p>
                        )}
                        {metaPlacementMode === "MANUAL" && (
                          <>
                            <div className="mt-3 grid gap-2 sm:grid-cols-2">
                              {metaPlacementPlatformOptions.map(([value, label]) => (
                                <label
                                  key={value}
                                  className="flex items-center gap-2 text-sm"
                                >
                                  <input
                                    type="checkbox"
                                    checked={metaPublisherPlatforms.includes(
                                      value,
                                    )}
                                    onChange={(e) =>
                                      setMetaPublisherPlatforms((current) =>
                                        e.target.checked
                                          ? [...current, value]
                                          : current.filter((v) => v !== value),
                                      )
                                    }
                                  />
                                  {label}
                                </label>
                              ))}
                            </div>
                            {metaPublisherPlatforms.includes("facebook") && (
                              <MetaPlacementSelector
                                title="Facebook placements"
                                options={getAllowedMetaPlacementOptions("facebook")}
                                selected={metaFacebookPositions}
                                onChange={(values) => { setMetaFacebookPositions(values); clearPreview(); }}
                              />
                            )}
                            {metaPublisherPlatforms.includes("instagram") && (
                              <MetaPlacementSelector
                                title="Instagram placements"
                                options={getAllowedMetaPlacementOptions("instagram")}
                                selected={metaInstagramPositions}
                                onChange={(values) => { setMetaInstagramPositions(values); clearPreview(); }}
                              />
                            )}
                            {metaPublisherPlatforms.includes("messenger") && (
                              <MetaPlacementSelector
                                title="Messenger placements"
                                options={getAllowedMetaPlacementOptions("messenger")}
                                selected={metaMessengerPositions}
                                onChange={(values) => { setMetaMessengerPositions(values); clearPreview(); }}
                              />
                            )}
                            {metaPublisherPlatforms.includes("audience_network") && (
                              <MetaPlacementSelector
                                title="Audience Network placements"
                                options={getAllowedMetaPlacementOptions("audience_network")}
                                selected={metaAudienceNetworkPositions}
                                onChange={(values) => { setMetaAudienceNetworkPositions(values); clearPreview(); }}
                              />
                            )}
                          </>
                        )}
                        {metaPlacementMode === "MANUAL" && (
                          <>
                            <p className="mt-3 text-xs text-slate-500">
                              Instagram Explore Feed and Messenger Stories are omitted from the Meta Graph API v26.0 placement choices. WhatsApp Status is not exposed until its WhatsApp identity and creative specification are implemented.
                            </p>
                            {metaManualPlacementPolicy.message && (
                              <p className="mt-2 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs text-blue-800">
                                {metaManualPlacementPolicy.message}
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                    {metaSpecialAdCategories.length > 0 && (
                      <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
                        {metaHasRestrictedAudienceSpecialCategory
                          ? "Housing, Employment, Credit and Financial Products & Services selections trigger restricted-audience handling. Age, gender and detailed-interest targeting are omitted. Location eligibility can still vary by market and must follow Meta policy."
                          : "A special category is selected. AdSyntra does not automatically apply Housing, Employment and Credit audience restrictions to the other category types; Meta may apply additional category-specific eligibility and review rules."}
                      </p>
                    )}
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelClass}>
                      Special Ad Categories (select every applicable category)
                    </label>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {[
                        ["CREDIT", "Credit"],
                        [
                          "FINANCIAL_PRODUCTS_SERVICES",
                          "Financial Products & Services",
                        ],
                        ["EMPLOYMENT", "Employment"],
                        ["HOUSING", "Housing"],
                        [
                          "ISSUES_ELECTIONS_POLITICS",
                          "Social issues, elections or politics",
                        ],
                        [
                          "ONLINE_GAMBLING_AND_GAMING",
                          "Online gambling and gaming",
                        ],
                      ].map(([value, label]) => (
                        <label
                          key={value}
                          className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 text-sm text-slate-700"
                        >
                          <input
                            type="checkbox"
                            checked={metaSpecialAdCategories.includes(value)}
                            onChange={(e) => {
                              setMetaSpecialAdCategories((current) =>
                                e.target.checked
                                  ? [...current, value]
                                  : current.filter((item) => item !== value),
                              );
                              clearPreview();
                            }}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      Select every category that accurately describes the ad. Leave all unchecked only when none apply. AdSyntra applies age, gender and detailed-interest restrictions to Housing, Employment, Credit and Financial Products & Services. Other category types may have separate eligibility rules and are still subject to Meta review.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-semibold text-amber-900">
              Provider validation
            </p>
            <p className="mt-1 text-sm leading-6 text-amber-800">
              Google's channel type, sub-type, network settings and bidding
              fields differ by campaign type. Meta's buying_type and
              special_ad_categories belong to the Campaign; optimization_goal,
              billing_event, targeting and creatives belong to the Ad Set / Ad
              layers. The backend must validate every provider combination and
              account eligibility before creating anything.
            </p>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="mt-8 space-y-6">
          <div>
            <h2 className="text-xl font-bold">
              Ad Group, Asset Group & Ad Set setup
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Configure the next resource layer for each selected provider.
              These are separate provider-specific structures.
            </p>
          </div>

          {selectedPlatforms.includes("googleAds") && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h3 className="font-bold text-slate-900">Google Ads</h3>
              {googleCampaignType === "PERFORMANCE_MAX" ? (
                <div className="mt-5">
                  <div className="max-w-xl">
                    <label className={labelClass}>Asset Group Name *</label>
                    <input
                      value={pmaxAssetGroupName}
                      onChange={(e) => {
                        setPmaxAssetGroupName(e.target.value);
                        clearPreview();
                      }}
                      className={inputClass}
                    />
                  </div>
                  <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                    Performance Max uses an Asset Group rather than a standard
                    Ad Group. We will configure its headlines, descriptions,
                    images and logo in the next step.
                  </p>
                </div>
              ) : googleCampaignType === "HOTEL" ? (
                <div className="mt-5 space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>
                        Hotel Ad Group Name *
                      </label>
                      <input
                        value={googleHotelAdGroupName}
                        onChange={(e) => {
                          setGoogleHotelAdGroupName(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        Target Country Code *
                      </label>
                      <input
                        value={googleHotelTargetCountry}
                        onChange={(e) => {
                          setGoogleHotelTargetCountry(
                            e.target.value.toUpperCase(),
                          );
                          clearPreview();
                        }}
                        placeholder="US"
                        maxLength={2}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Language Code *</label>
                      <input
                        value={googleHotelLanguage}
                        onChange={(e) => {
                          setGoogleHotelLanguage(e.target.value.toLowerCase());
                          clearPreview();
                        }}
                        placeholder="en"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        Hotel Listing Selection *
                      </label>
                      <select
                        value={googleHotelListingMode}
                        onChange={(e) => {
                          setGoogleHotelListingMode(
                            e.target.value as "ALL_HOTELS" | "SELECTED_HOTELS",
                          );
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        <option value="ALL_HOTELS">
                          All hotels in linked feed
                        </option>
                        <option value="SELECTED_HOTELS">
                          Selected hotel properties
                        </option>
                      </select>
                    </div>
                    {googleHotelListingMode === "SELECTED_HOTELS" && (
                      <div className="sm:col-span-2">
                        <label className={labelClass}>
                          Hotel Center Property IDs *
                        </label>
                        <textarea
                          rows={3}
                          value={googleHotelPropertyIds}
                          onChange={(e) => {
                            setGoogleHotelPropertyIds(e.target.value);
                            clearPreview();
                          }}
                          placeholder="Enter one Hotel Center property ID per line"
                          className={inputClass}
                        />
                      </div>
                    )}
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                    Hotel campaigns use hotel listings and pricing from Hotel
                    Center; they do not use ordinary text/image ad creatives.
                    This prototype collects the account, targeting and listing
                    choices. Actual listing-group tree operations and Hotel
                    Center feed management require backend/API work and an
                    allowlisted linked account.
                  </div>
                </div>
              ) : (
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>Ad Group Name *</label>
                    <input
                      value={googleAdGroupName}
                      onChange={(e) => {
                        setGoogleAdGroupName(e.target.value);
                        clearPreview();
                      }}
                      className={inputClass}
                    />
                  </div>

                  {["SEARCH", "DISPLAY", "SHOPPING"].includes(googleCampaignType) && (
                    <Box sx={{ gridColumn: "1 / -1", width: "100%" }}>
                      <Typography
                        variant="subtitle2"
                        fontWeight={600}
                        sx={{ mb: 1, display: "flex", alignItems: "center", gap: 1 }}
                      >
                        Audience User Lists
                        <Typography component="span" variant="caption" color="text.secondary" fontWeight={400}>
                          (Optional)
                        </Typography>
                      </Typography>

                      <Autocomplete
                        multiple
                        openOnFocus
                        disableCloseOnSelect
                        options={googleUserListOptions}
                        loading={googleUserListLoading}
                        // Parse the string state into selected option objects for the Autocomplete
                        value={googleUserListOptions.filter((option) => {
                          const resourceName = getGoogleLookupResourceName(option);
                          const selectedResources = googleAdGroupUserLists
                            .split(/[\n,]+/)
                            .map((v) => v.trim())
                            .filter(Boolean);
                          return !!resourceName && selectedResources.includes(resourceName);
                        })}
                        // Convert the selected options back into the newline-separated string
                        onChange={(_, selectedOptions) => {
                          const selectedResources = selectedOptions
                            .map((option) => getGoogleLookupResourceName(option))
                            .filter((resourceName): resourceName is string => Boolean(resourceName));

                          setGoogleAdGroupUserLists(selectedResources.join("\n"));
                          clearPreview();
                        }}
                        getOptionLabel={(option) => getGoogleLookupLabel(option) || "Unknown List"}
                        isOptionEqualToValue={(option, value) =>
                          getGoogleLookupResourceName(option) === getGoogleLookupResourceName(value)
                        }
                        noOptionsText="No accessible user lists found"
                        loadingText="Loading audience user lists..."
                        ListboxProps={{ style: { maxHeight: 240 } }}
                        renderOption={(props, option, { selected }) => {
                          const resourceName = getGoogleLookupResourceName(option);
                          return (
                            <Box
                              component="li"
                              {...props}
                              key={resourceName || getGoogleLookupLabel(option)}
                              sx={{ display: "flex", alignItems: "center", gap: 1, py: 1 }}
                            >
                              <Checkbox size="small" checked={selected} sx={{ p: 0.5 }} />
                              <Box sx={{ minWidth: 0 }}>
                                <Typography variant="body2" fontWeight={500}>
                                  {getGoogleLookupLabel(option)}
                                </Typography>
                                <Typography
                                  variant="caption"
                                  color="text.secondary"
                                  sx={{ display: "block", overflowWrap: "anywhere" }}
                                >
                                  {resourceName}
                                </Typography>
                              </Box>
                            </Box>
                          );
                        }}
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            size="small"
                            placeholder={
                              googleAdGroupUserLists.length > 0
                                ? "Search or add user lists"
                                : "Click to select audience user lists"
                            }
                            error={Boolean(googleUserListError)}
                            helperText={googleUserListError || undefined}
                            InputProps={{
                              ...params.InputProps,
                              endAdornment: (
                                <>
                                  {googleUserListLoading && <CircularProgress color="inherit" size={18} />}
                                  {params?.InputProps?.endAdornment}
                                </>
                              ),
                            }}
                            sx={{
                              "& .MuiOutlinedInput-root": { borderRadius: 2 },
                            }}
                          />
                        )}
                      />

                      <Box
                        sx={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          mt: 1.5,
                          gap: 1,
                        }}
                      >
                        <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
                          Only lists returned by the account lookup can be selected here.
                        </Typography>
                        <Chip
                          size="small"
                          color="primary"
                          variant="outlined"
                          label={`${googleAdGroupUserLists.split(/[\n,]+/).map((v) => v.trim()).filter(Boolean).length
                            } selected`}
                          sx={{ flexShrink: 0 }}
                        />
                      </Box>
                    </Box>
                  )}
                  {googleCampaignType === "DEMAND_GEN" && (
                    <div className="sm:col-span-2">
                      <label className={labelClass}>
                        Demand Gen Audience Resource Names (optional; one per
                        line)
                      </label>
                      <Autocomplete
                        multiple
                        options={googleAudienceOptions}
                        value={googleAudienceOptions.filter((option) => googleDemandGenAudienceResources.split(/[\n,]+/).map((value) => value.trim()).includes(getGoogleLookupResourceName(option)))}
                        loading={googleAudienceLoading}
                        getOptionLabel={(option) => getGoogleLookupLabel(option)}
                        isOptionEqualToValue={(option, value) => getGoogleLookupResourceName(option) === getGoogleLookupResourceName(value)}
                        onChange={(_, options) => {
                          setGoogleDemandGenAudienceResources(options.map((option) => getGoogleLookupResourceName(option)).filter(Boolean).join("\n"));
                          clearPreview();
                        }}
                        renderInput={(params) => <TextField {...params} size="small" placeholder="Search customer Audiences" />}
                      />
                      {googleAudienceError && <p className="mt-2 text-xs text-red-600">{googleAudienceError}</p>}
                      <p className="mt-1 text-xs text-slate-500">
                        Demand Gen uses AudienceInfo criteria, not direct
                        UserListInfo criteria. Create or select a reusable
                        Google Audience first.
                      </p>
                    </div>
                  )}
                  {googleCampaignType === "SEARCH" && (
                    <>
                      <div>
                        <label className={labelClass}>Keyword Match Type</label>
                        <select
                          value={googleKeywordMatchType}
                          onChange={(e) => {
                            setGoogleKeywordMatchType(e.target.value);
                            clearPreview();
                          }}
                          className={inputClass}
                        >
                          <option value="BROAD">Broad match</option>
                          <option value="PHRASE">Phrase match</option>
                          <option value="EXACT">Exact match</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className={labelClass}>
                          Keywords * (one keyword per line)
                        </label>
                        <textarea
                          rows={5}
                          value={googleKeywordLines}
                          onChange={(e) => {
                            setGoogleKeywordLines(e.target.value);
                            clearPreview();
                          }}
                          placeholder={
                            "project management software\nteam collaboration tool\nworkflow automation"
                          }
                          className={inputClass}
                        />
                        <p className="mt-1 text-xs text-slate-500">
                          {googlePositiveKeywordValidation.count} / 1,000 keywords · Each keyword: up to 80 characters, 10 words and 255 UTF-8 bytes.
                        </p>
                        {googlePositiveKeywordValidation.issues.length > 0 && (
                          <Alert severity="error" className="mt-2">
                            {googlePositiveKeywordValidation.issues.slice(0, 3).map((issue, index) => (
                              <p key={issue.line + ":" + index}>
                                {issue.line > 0 ? "Line " + issue.line + ": " : ""}{issue.message}
                              </p>
                            ))}
                          </Alert>
                        )}
                        <div className="mt-2 rounded-lg border border-violet-200 bg-violet-50 p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-violet-950">
                                AI keyword suggestions
                              </p>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => void requestAiKeywordAssistance("REFINE_TEMPLATE_KEYWORDS")}
                                  disabled={keywordAiLoading || templatePositiveKeywordThemes.length === 0}
                                  className="rounded-md border border-violet-300 bg-white px-3 py-1.5 text-xs font-semibold text-violet-900 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {keywordAiLoading && keywordAiMode === "REFINE_TEMPLATE_KEYWORDS" ? "Refining…" : "Refine with AI"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void requestAiKeywordAssistance("SUGGEST_MORE_KEYWORDS")}
                                  disabled={keywordAiLoading || (templatePositiveKeywordThemes.length === 0 && googlePositiveKeywordValidation.count === 0)}
                                  className="rounded-md bg-violet-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {keywordAiLoading && keywordAiMode === "SUGGEST_MORE_KEYWORDS" ? "Generating…" : "Suggest more keywords with AI"}
                                </button>
                                {templatePositiveKeywordThemes.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={addTemplateKeywordSuggestions}
                                    disabled={keywordAiLoading}
                                    className="rounded-md border border-violet-300 bg-white px-3 py-1.5 text-xs font-semibold text-violet-900 hover:bg-violet-100 disabled:opacity-50"
                                  >
                                    Add valid template themes
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="mt-1 text-xs text-violet-900">
                              Refine selected template themes or request additional ideas based on your business and the keywords already entered. AI suggestions are never added automatically.
                            </p>
                            {templatePositiveKeywordThemes.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-1">
                                {templatePositiveKeywordThemes.map((theme, index) => {
                                  const issue = getGoogleAdsKeywordTextError(theme);
                                  return (
                                    <span
                                      key={theme + index}
                                      title={issue || "Template keyword idea"}
                                      className={"rounded-md border px-2 py-1 text-[11px] " + (issue ? "border-amber-300 bg-amber-100 text-amber-900" : "border-violet-200 bg-white text-violet-950")}
                                    >
                                      {theme}{issue ? " · refine" : ""}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                            {keywordAiLoading && (
                              <div className="mt-3 flex items-center gap-2 text-xs text-violet-900" aria-live="polite">
                                <CircularProgress size={14} /> Preparing Google Ads-compliant keyword suggestions…
                              </div>
                            )}
                            {keywordAiError && (
                              <p className="mt-2 text-xs font-medium text-red-700" role="alert">{keywordAiError}</p>
                            )}
                            {keywordAiNotice && (
                              <p className="mt-2 text-xs text-violet-900" aria-live="polite">{keywordAiNotice}</p>
                            )}
                            {keywordAiSuggestions.length > 0 && (
                              <div className="mt-3 space-y-2 rounded-lg border border-violet-200 bg-white p-3">
                                <p className="text-xs font-semibold text-violet-950">
                                  {keywordAiMode === "REFINE_TEMPLATE_KEYWORDS" ? "AI-refined template keywords" : "Additional AI keyword ideas"}
                                </p>
                                {keywordAiSuggestions.map((suggestion, index) => {
                                  const alreadyAdded = googleKeywordLines
                                    .split(/\r?\n/)
                                    .map((item) => item.trim().toLocaleLowerCase())
                                    .includes(suggestion.keyword.toLocaleLowerCase());
                                  return (
                                    <div key={suggestion.keyword + index} className="flex flex-col gap-2 rounded-md border border-violet-100 p-2 sm:flex-row sm:items-center sm:justify-between">
                                      <div className="min-w-0">
                                        {suggestion.sourceKeyword && (
                                          <p className="text-[10px] text-slate-500">
                                            Rephrased from: {suggestion.sourceKeyword}
                                          </p>
                                        )}
                                        <p className="break-words text-xs font-semibold text-slate-900">{suggestion.keyword}</p>
                                        <p className="text-[11px] text-slate-500">{suggestion.reason}</p>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => addAiKeywordSuggestion(suggestion.keyword)}
                                        disabled={alreadyAdded || googlePositiveKeywordValidation.count >= 1_000}
                                        className="shrink-0 rounded-md border border-violet-300 px-3 py-1.5 text-xs font-semibold text-violet-900 hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-50"
                                      >
                                        {alreadyAdded ? "Added" : "Add keyword"}
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <label className={labelClass}>
                          Negative Keywords (optional; one per line)
                        </label>
                        <textarea
                          rows={3}
                          value={googleNegativeKeywordLines}
                          onChange={(e) => {
                            setGoogleNegativeKeywordLines(e.target.value);
                            clearPreview();
                          }}
                          placeholder={"free\njobs\nused"}
                          className={inputClass}
                        />
                        <p className="mt-1 text-xs text-slate-500">
                          {googleNegativeKeywordValidation.count} / 1,000 negative keywords.
                        </p>
                        {googleNegativeKeywordValidation.issues.length > 0 && (
                          <Alert severity="error" className="mt-2">
                            {googleNegativeKeywordValidation.issues.slice(0, 3).map((issue, index) => (
                              <p key={issue.line + ":" + index}>
                                {issue.line > 0 ? "Line " + issue.line + ": " : ""}{issue.message}
                              </p>
                            ))}
                          </Alert>
                        )}
                        <p className="mt-1 text-xs text-slate-500">
                          These become separate negative AdGroupCriterion
                          resources; they do not share the positive keyword
                          resource.
                        </p>
                      </div>
                      {effectiveGoogleBiddingMode === "MANUAL_CPC" && (
                        <div>
                          <label className={labelClass}>
                            Default CPC Bid (
                            {selectedCurrency(connections.googleAds)}) *
                          </label>
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={googleDefaultCpcBid}
                            onChange={(e) => {
                              setGoogleDefaultCpcBid(e.target.value);
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                          <p className="mt-1 text-xs text-slate-500">
                            The backend converts this amount to micros for the
                            Ad Group bid field.
                          </p>
                        </div>
                      )}
                    </>
                  )}
                  {googleCampaignType === "DISPLAY" &&
                    ["MANUAL_CPC", "MANUAL_CPM"].includes(
                      effectiveGoogleBiddingMode,
                    ) && (
                      <div>
                        <label className={labelClass}>
                          Default{" "}
                          {effectiveGoogleBiddingMode === "MANUAL_CPC"
                            ? "CPC"
                            : "CPM"}{" "}
                          Bid ({selectedCurrency(connections.googleAds)}) *
                        </label>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={googleDefaultCpcBid}
                          onChange={(e) => {
                            setGoogleDefaultCpcBid(e.target.value);
                            clearPreview();
                          }}
                          className={inputClass}
                        />
                        <p className="mt-1 text-xs text-slate-500">
                          The backend converts this amount to micros and maps it
                          to the matching Ad Group bid field.
                        </p>
                      </div>
                    )}
                  <p className="sm:col-span-2 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                    The Ad Group belongs to the selected Google campaign.
                    Responsive Search Ad copy is configured in the next step.
                    Demand Gen channel selections remain in Platform Settings
                    because they are Ad Group settings.
                  </p>
                </div>
              )}
            </div>
          )}

          {selectedPlatforms.includes("metaAds") && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h3 className="font-bold text-slate-900">
                Meta Ads — Ad Set configuration
              </h3>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>Ad Set Name *</label>
                  <input
                    value={metaAdSetName}
                    onChange={(e) => {
                      setMetaAdSetName(e.target.value);
                      clearPreview();
                    }}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    Meta Pixel / Dataset *
                  </label>

                  <select
                    value={metaPixelId}
                    onChange={(e) => {
                      setMetaPixelId(e.target.value);
                      setMetaPixelEvents([]);
                      setMetaPixelEventsError("");
                      setMetaConversionEvent("PURCHASE");
                      clearPreview();
                    }}
                    disabled={metaPixelsLoading || metaPixelOptions.length === 0}
                    className={inputClass}
                  >
                    <option value="">
                      {metaPixelsLoading
                        ? "Loading Pixels/Datasets..."
                        : metaPixelOptions.length > 0
                          ? "Select a Pixel/Dataset"
                          : "No Pixels/Datasets available"}
                    </option>

                    {metaPixelOptions
                      .filter((pixel) => !pixel.isUnavailable)
                      .map((pixel) => (
                        <option key={pixel.id} value={pixel.id}>
                          {pixel.name} · {pixel.id}
                        </option>
                      ))}
                  </select>

                  <p className="mt-1 text-xs text-slate-500">
                    Select a Pixel/Dataset belonging to your currently connected Meta Ad Account.
                  </p>

                  {metaPixelsError && (
                    <p className="mt-2 text-xs text-red-600">
                      {metaPixelsError}
                    </p>
                  )}

                  {!metaPixelsLoading &&
                    !metaPixelsError &&
                    metaPixelOptions.length === 0 &&
                    connections.metaAds.selectedAccountId && (
                      <p className="mt-2 text-xs text-amber-700">
                        No Pixels/Datasets were returned for this Ad Account.
                        Check your Meta account access and permissions.
                      </p>
                    )}
                </div>
                <div>
                  <label className={labelClass}>
                    Conversion Event *
                  </label>

                  <select
                    value={metaConversionEvent}
                    disabled={Boolean(metaCustomConversionId)}
                    onChange={(e) => {
                      setMetaCustomConversionId("");
                      setMetaConversionEvent(e.target.value);
                      clearPreview();
                    }}
                    className={inputClass}
                  >
                    {metaPixelEventsLoading ? (
                      <option value="">Loading conversion events...</option>
                    ) : (
                      <>
                        <option value="">Select Conversion Event</option>

                        {metaPixelEvents.map((event) => (
                          <option
                            key={event.customEventType}
                            value={event.customEventType}
                          >
                            {event.eventName}
                            {event.isObserved
                              ? ` · ${event.eventCount} recent events`
                              : " · No recent activity"}
                          </option>
                        ))}
                      </>
                    )}
                  </select>

                  {metaPixelEventsError && (
                    <p className="mt-2 text-xs text-red-600">
                      {metaPixelEventsError}
                    </p>
                  )}

                  {metaPixelId && !metaPixelEventsLoading && (
                    <p className="mt-1 text-xs text-slate-500">
                      Events are based on the selected Pixel's recent activity.
                      Standard conversion events are also available when no activity is reported.
                    </p>
                  )}
                </div>
                <div>
                  <label className={labelClass}>
                    Custom Conversion (optional)
                  </label>

                  <select
                    value={metaCustomConversionId}
                    disabled={
                      !metaPixelId ||
                      metaCustomConversionsLoading ||
                      metaCustomConversionOptions.length === 0
                    }
                    onChange={(e) => {
                      setMetaCustomConversionId(e.target.value);
                      clearPreview();
                    }}
                    className={inputClass}
                  >
                    <option value="">
                      Use standard conversion event
                    </option>

                    {metaCustomConversionOptions.map((conversion) => {
                      const unavailable =
                        conversion.isArchived ||
                        conversion.isUnavailable;

                      return (
                        <option
                          key={conversion.id}
                          value={conversion.id}
                          disabled={unavailable}
                        >
                          {conversion.name}
                          {conversion.customEventType
                            ? ` — ${conversion.customEventType}`
                            : ""}
                          {conversion.isArchived
                            ? " (Archived)"
                            : conversion.isUnavailable
                              ? " (Unavailable)"
                              : ""}
                        </option>
                      );
                    })}
                  </select>

                  {metaCustomConversionsLoading && (
                    <p className="mt-1 text-xs text-slate-500">
                      Loading Custom Conversions…
                    </p>
                  )}

                  {metaCustomConversionsError && (
                    <p className="mt-1 text-xs text-red-600">
                      {metaCustomConversionsError}
                    </p>
                  )}

                  {!metaCustomConversionsLoading &&
                    !metaCustomConversionsError &&
                    metaPixelId &&
                    metaCustomConversionOptions.filter(
                      (conversion) =>
                        !conversion.isArchived &&
                        !conversion.isUnavailable,
                    ).length === 0 && (
                      <p className="mt-1 text-xs text-slate-500">
                        No available Custom Conversions were found for
                        this Pixel.
                      </p>
                    )}

                  <p className="mt-1 text-xs text-slate-500">
                    Select a Custom Conversion instead of a standard
                    event when your campaign should optimize for a
                    defined conversion rule.
                  </p>
                </div>
              </div>
              <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                Audience, budget, optimization and billing settings are
                configured in Platform Settings. Page identity, ad copy, media
                and call-to-action are configured in the next Ad Creation step.
              </p>
            </div>
          )}
        </section>
      )}

      {step === 4 && (
        <>
          {!isOnboardingAiDraft && (
            <section
              id="ai-creative-panel"
              className="mt-6 space-y-5 rounded-2xl border border-violet-200 bg-white p-6"
            >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-violet-700">
                  AI Creative Studio · Step 4
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">
                  Generate campaign-ready creative
                </h2>
                <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500">
                  Generate advertising copy variations and correctly sized image
                  assets for this campaign's selected Google Ads and Meta Ads
                  formats.
                </p>
              </div>
              {creativeBriefFromTemplate && (
                <div className="w-full rounded-xl border border-violet-200 bg-violet-50 p-4 text-sm leading-6 text-violet-950">
                  <p className="font-bold">
                    “{campaignTemplateName}” creative direction loaded
                  </p>
                  <p className="mt-1 text-xs text-violet-800">
                    The template has prefilled the visual brief, style and image ratio. Generate image variations below, then save and attach the version you want, or choose your own media from Asset Library. The preview in Template Finder is a layout concept—not a ready-to-publish image.
                  </p>
                  {templateCampaignHierarchy && (
                    <div className="mt-3 rounded-xl border border-violet-200 bg-white/80 p-3">
                      <p className="text-xs font-bold text-violet-900">Template campaign structure received</p>
                      <p className="mt-1 text-xs text-violet-800">
                        {templateCampaignHierarchy.campaign.name} · {templateCampaignHierarchy.campaign.objective.replace(/_/g, " ")}
                      </p>
                      {templateCampaignHierarchy.campaign.googleAds && (
                        <div className="mt-3">
                          <p className="text-xs font-semibold text-slate-800">
                            Google Ads · {templateCampaignHierarchy.campaign.googleAds.campaignType.replace(/_/g, " ")}
                          </p>
                          <div className="mt-1 space-y-2">
                            {templateCampaignHierarchy.campaign.googleAds.assetGroups?.map((assetGroup) => (
                              <div key={assetGroup.id} className="rounded-lg bg-slate-50 p-2">
                                <p className="text-xs font-semibold text-slate-800">{assetGroup.name} · Asset Group</p>
                                <div className="mt-1 flex flex-wrap gap-1">
                                  <span className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-700">
                                    {assetGroup.headlines.length} headlines
                                  </span>
                                  <span className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-700">
                                    {assetGroup.longHeadlines.length} long headlines
                                  </span>
                                  <span className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-700">
                                    {assetGroup.descriptions.length} descriptions
                                  </span>
                                  <span className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-700">
                                    {assetGroup.mediaRequirements.length} media requirements
                                  </span>
                                </div>
                              </div>
                            ))}
                            {templateCampaignHierarchy.campaign.googleAds.adGroups.map((group) => (
                              <div key={group.id} className="rounded-lg bg-slate-50 p-2">
                                <p className="text-xs font-semibold text-slate-800">{group.name}</p>
                                <p className="text-[11px] text-slate-600">{group.description}</p>
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {group.ads.map((ad) => (
                                    <span key={ad.id} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-700">
                                      {ad.name} · {ad.format.replace(/_/g, " ")}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {templateCampaignHierarchy.campaign.metaAds && (
                        <div className="mt-3">
                          <p className="text-xs font-semibold text-slate-800">
                            Meta Ads · {templateCampaignHierarchy.campaign.metaAds.optimizationGoal.replace(/_/g, " ")}
                          </p>
                          <div className="mt-1 space-y-2">
                            {templateCampaignHierarchy.campaign.metaAds.adSets.map((adSet) => (
                              <div key={adSet.id} className="rounded-lg bg-slate-50 p-2">
                                <p className="text-xs font-semibold text-slate-800">{adSet.name}</p>
                                <p className="text-[11px] text-slate-600">{adSet.description}</p>
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {adSet.ads.map((ad) => (
                                    <span key={ad.id} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-700">
                                      {ad.name} · {ad.format.replace(/_/g, " ")}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      <p className="mt-2 text-[11px] text-slate-500">
                        This is the complete template blueprint. Budgets, selected accounts, targeting, schedules and live media remain editable campaign-builder inputs.
                      </p>
                    </div>
                  )}
                  {templateCreativeFormats.length > 0 && (
                    <div className="mt-3 border-t border-violet-200 pt-3">
                      <p className="text-xs font-bold text-violet-900">Available template creative formats</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {templateCreativeFormats.map((format, index) => (
                          <span key={`${format.provider}-${format.format}-${index}`} className="rounded-md border border-violet-200 bg-white px-2 py-1 text-[11px] font-semibold text-violet-800">
                            {format.provider === "googleAds" ? "Google" : "Meta"} · {format.format.replace(/_/g, " ")}
                          </span>
                        ))}
                      </div>
                      {templateCreativeFormats.map((format, index) => (
                        <div key={`${format.provider}-${format.format}-details-${index}`} className="mt-2 rounded-lg bg-white/80 p-2">
                          <p className="text-xs font-semibold text-violet-900">
                            {format.provider === "googleAds" ? "Google" : "Meta"} {format.format.replace(/_/g, " ")}
                            {format.deliveryModel === "ASSET_INPUT" ? " · asset input" : ""}
                            {format.recommendedDurationSeconds ? ` · recommended ${format.recommendedDurationSeconds.min}–${format.recommendedDurationSeconds.max}s` : ""}
                            {format.carouselCards ? ` · ${format.carouselCards.min}–${format.carouselCards.max} cards` : ""}
                            {format.carouselCards?.maxWithMultiShareOptimization ? ` · up to ${format.carouselCards.maxWithMultiShareOptimization} with optimization` : ""}
                          </p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {format.placementRequirements.map((requirement) => (
                              <span key={requirement.placement} className="rounded-md border border-violet-100 bg-white px-2 py-1 text-[10px] text-violet-800">
                                {requirement.placement.replace(/_/g, " ")}: {requirement.aspectRatios.join(", ")}
                                {requirement.minAssets !== undefined ? ` · min ${requirement.minAssets} assets` : ""}
                              </span>
                            ))}
                          </div>
                          <p className="mt-2 text-[10px] leading-5 text-slate-600">
                            Copy fields: {[
                              `Primary text ${format.copyRequirements.primaryTextRequired ? "required" : "optional"}`,
                              `Headline ${format.copyRequirements.headlineRequired ? "required" : "optional"}`,
                              `Description ${format.copyRequirements.descriptionRequired ? "required" : "optional"}`,
                              `Call to action ${format.copyRequirements.callToActionRequired ? "required" : "optional"}`,
                              `Destination URL ${format.copyRequirements.destinationUrlRequired ? "required" : "optional"}`,
                            ].join(" · ")}
                          </p>
                        </div>
                      ))}
                      <p className="mt-2 text-[11px] text-violet-700">These are template recommendations. They do not attach media or bypass provider and account capability checks.</p>
                    </div>
                  )}
                </div>
              )}
              <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700">
                {selectedPlatforms
                  .map((p) => (p === "googleAds" ? "Google Ads" : "Meta Ads"))
                  .join(" + ") || "No platform selected"}
              </span>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <div className="space-y-4">
                <div>
                  <label className={labelClass}>Creative brief *</label>
                  <textarea
                    rows={5}
                    maxLength={2000}
                    value={aiCreativePrompt}
                    onChange={(e) => setAiCreativePrompt(e.target.value)}
                    placeholder="Describe exactly what the business sells or offers, the audience, key benefit, message, mood and visual direction. Avoid broad instructions such as 'advertise my website'."
                    className={inputClass}
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    {aiCreativePrompt.length}/2000 characters. The campaign
                    description is also included as product/service context.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>Visual style</label>
                    <select
                      value={aiCreativeStyle}
                      onChange={(e) => setAiCreativeStyle(e.target.value)}
                      className={inputClass}
                    >
                      <option>Premium lifestyle</option>
                      <option>Minimal product focus</option>
                      <option>Bold promotional</option>
                      <option>Editorial / magazine</option>
                      <option>Playful and energetic</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Number of variations</label>
                    <select
                      value={aiCreativeVariationCount}
                      onChange={(e) =>
                        setAiCreativeVariationCount(
                          Number(e.target.value) as 1 | 2 | 3,
                        )
                      }
                      className={inputClass}
                    >
                      <option value={1}>1 variation</option>
                      <option value={2}>2 variations</option>
                      <option value={3}>3 variations</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Image aspect ratio</label>
                    <select
                      value={aiCreativeAspectRatio}
                      onChange={(e) =>
                        setAiCreativeAspectRatio(
                          e.target.value as CreativeAspectRatio,
                        )
                      }
                      disabled={aiCreativeTextOnly}
                      className={inputClass}
                    >
                      <option value="1:1">Square · 1:1</option>
                      <option value="4:5">Portrait feed · 4:5</option>
                      <option value="9:16">Stories / Reels · 9:16</option>
                      <option value="16:9">Landscape · 16:9</option>
                      <option value="1.91:1">Landscape · 1.91:1</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Generation mode</label>
                    <select
                      value={aiCreativeTextOnly ? "TEXT" : "IMAGE"}
                      onChange={(e) =>
                        setAiCreativeTextOnly(e.target.value === "TEXT")
                      }
                      className={inputClass}
                    >
                      <option value="IMAGE">Copy + image</option>
                      <option value="TEXT">Copy only</option>
                    </select>
                  </div>
                </div>
                {selectedPlatforms.includes("googleAds") &&
                  !aiCreativeTextOnly &&
                  !["SEARCH", "SHOPPING", "HOTEL"].includes(
                    googleCampaignType,
                  ) &&
                  !(
                    googleCampaignType === "DEMAND_GEN" &&
                    ["VIDEO_RESPONSIVE", "PRODUCT_FEED"].includes(
                      googleDemandGenFormat,
                    )
                  ) && (
                    <div>
                      <label className={labelClass}>
                        Google image aspect ratio
                      </label>
                      <select
                        value={googleCreativeAspectRatio}
                        onChange={(e) =>
                          setGoogleCreativeAspectRatio(
                            e.target.value as CreativeAspectRatio,
                          )
                        }
                        className={inputClass}
                      >
                        <option value="1.91:1">Landscape · 1.91:1</option>
                        <option value="1:1">Square · 1:1</option>
                        <option value="4:5">Portrait · 4:5</option>
                        <option value="16:9">Landscape · 16:9</option>
                      </select>
                    </div>
                  )}
                {selectedPlatforms.includes("googleAds") &&
                  googleCampaignType === "PERFORMANCE_MAX" &&
                  Boolean(businessName.trim()) &&
                  !aiCreativeTextOnly && (
                    <label className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                      <input
                        type="checkbox"
                        checked={aiCreativeGeneratePmaxLogoConcepts}
                        onChange={(event) =>
                          setAiCreativeGeneratePmaxLogoConcepts(event.target.checked)
                        }
                        className="mt-0.5 h-4 w-4 accent-violet-700"
                      />
                      <span>
                        <span className="block text-xs font-semibold text-amber-900">
                          Generate optional PMax logo concepts
                        </span>
                        <span className="mt-1 block text-[10px] leading-4 text-amber-800">
                          Generates square and landscape draft concepts. Save them to the Asset Library for review; they remain ineligible for official campaign logo slots until approved.

                        </span>
                      </span>
                    </label>
                  )}
                <div className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                  <strong>Campaign context:</strong>{" "}
                  {businessName || "Business not set"} ·{" "}
                  {description || "Product/service not set"} · {campaignName}
                  <p className="mt-1">
                    Website: {websiteUrl || "Not provided"}
                  </p>
                  <p className="mt-1">
                    Google format: {googleCampaignType}
                    {googleCampaignType === "DEMAND_GEN"
                      ? ` / ${googleDemandGenFormat}`
                      : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void generateCampaignCreatives()}
                  disabled={
                    aiCreativeGenerating ||
                    loadingConnections ||
                    selectedPlatforms.length === 0
                  }
                  className="rounded-xl bg-violet-700 px-5 py-3 text-sm font-semibold text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {aiCreativeGenerating
                    ? "Generating campaign creatives…"
                    : "Generate campaign creatives"}
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-slate-900">
                      Generated concepts
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Select a variation to review its image and provider copy.
                    </p>
                  </div>
                  {creativeVariations.length > 0 && (
                    <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600">
                      {creativeVariations.length} generated
                    </span>
                  )}
                </div>
                {creativeVariations.length === 0 ? (
                  <div className="mt-4 flex min-h-48 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                    Your generated concepts will appear here.
                  </div>
                ) : (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {creativeVariations.map((variation) => {
                      const active = selectedCreativeId === variation.id;
                      return (
                        <button
                          key={variation.id}
                          type="button"
                          onClick={() => setSelectedCreativeId(variation.id)}
                          className={`overflow-hidden rounded-xl border bg-white text-left transition ${active ? "border-violet-600 ring-2 ring-violet-200" : "border-slate-200 hover:border-violet-300"}`}
                        >
                          <div className="flex aspect-square items-center justify-center overflow-hidden bg-slate-100">
                            {variation.url ? (
                              <img
                                src={variation.url}
                                alt={variation.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="p-4 text-center text-xs text-slate-500">
                                Copy-only concept
                              </span>
                            )}
                          </div>
                          <div className="p-3">
                            <p className="text-xs font-bold text-slate-900">
                              {variation.name}
                            </p>
                            <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                              {variation.headline}
                            </p>
                            <p
                              className={`mt-2 text-[10px] font-bold ${active ? "text-violet-700" : "text-slate-400"}`}
                            >
                              {variation.status ||
                                (active
                                  ? "Selected for review"
                                  : "Select concept")}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
                {aiCreativeMeta && (
                  <div className="mt-4 grid gap-2 rounded-lg bg-white p-3 text-[11px] text-slate-600 sm:grid-cols-2">
                    <p>
                      <strong>Text model:</strong>{" "}
                      {aiCreativeMeta.model || "Not reported"}
                    </p>
                    <p>
                      <strong>Image provider:</strong>{" "}
                      {aiCreativeMeta.imageProvider || "Not reported"}
                    </p>
                    <p>
                      <strong>Copy variations generated:</strong>{" "}
                      {aiCreativeMeta.generatedCount ??
                        creativeVariations.length}
                    </p>
                    <p>
                      <strong>Failed copy attempts:</strong>{" "}
                      {aiCreativeMeta.failedCount ?? 0}
                    </p>
                    <p>
                      <strong>Campaign assets:</strong>{" "}
                      {aiCreativeMeta.generatedAssetCount ?? 0} /{" "}
                      {aiCreativeMeta.requestedAssetCount ?? 0}
                    </p>
                    <p>
                      <strong>Failed assets:</strong>{" "}
                      {aiCreativeMeta.failedAssetCount ?? 0}
                    </p>
                    {aiCreativeMeta.generationId && (
                      <p className="break-all sm:col-span-2">
                        <strong>Generation ID:</strong>{" "}
                        {aiCreativeMeta.generationId}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {campaignGeneratedAssets.length > 0 && (
              <div className="rounded-xl border border-violet-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-slate-900">
                      Campaign-ready generated assets
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Images are grouped by the selected provider campaign
                      format and asset requirement.
                    </p>
                  </div>
                  <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700">
                    {campaignGeneratedAssets.length} image(s)
                  </span>
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {campaignGeneratedAssets.map((asset) => (
                    <div
                      key={asset.id}
                      className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                    >
                      <div className="flex aspect-[4/3] items-center justify-center bg-slate-100">
                        {asset.media.url ? (
                          <img
                            src={asset.media.url}
                            alt={asset.name}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <span className="text-xs text-slate-500">
                            Preview unavailable
                          </span>
                        )}
                      </div>
                      <div className="space-y-1 p-3">
                        <p className="text-sm font-semibold text-slate-900">
                          {asset.name}
                        </p>
                        {asset.templateAd && (
                          <p className="text-[11px] font-medium text-blue-800">
                            {asset.templateAd.groupName} → {asset.templateAd.adName}
                          </p>
                        )}
                        <p className="text-xs text-slate-600">
                          {asset.role.replaceAll("_", " ")} ·{" "}
                          {asset.media.aspectRatio}
                        </p>
                        {(asset.role === "SQUARE_LOGO" || asset.role === "LANDSCAPE_LOGO") && (
                          <p className="rounded-lg bg-amber-50 p-2 text-[10px] leading-4 text-amber-800">
                            AI logo concept — draft only. Save it to the Asset Library for review; do not assign it as an official campaign logo until approved.

                          </p>
                        )}
                        <p className="break-all text-[10px] text-slate-400">
                          {asset.capabilityId} / {asset.requirementId}
                        </p>
                        {asset.media.isPlaceholder && (
                          <p className="text-[10px] font-semibold text-amber-700">
                            Development placeholder — not for publishing
                          </p>
                        )}
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          {(() => {
                            const isLogoDraft =
                              asset.role === "SQUARE_LOGO" ||
                              asset.role === "LANDSCAPE_LOGO";
                            const isSaving = savingCampaignAssetIds.includes(asset.id);
                            const isSaved = Boolean(savedCampaignAssetIds[asset.id]);

                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  void (isLogoDraft
                                    ? saveCampaignGeneratedLogoDraft(asset)
                                    : saveAndAttachCampaignGeneratedAsset(asset))
                                }
                                disabled={
                                  asset.media.isPlaceholder ||
                                  isSaving ||
                                  isSaved
                                }
                                className="rounded-lg bg-violet-700 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {isSaving
                                  ? "Saving…"
                                  : isSaved
                                    ? isLogoDraft
                                      ? "Saved as draft"
                                      : "Saved & attached"
                                    : isLogoDraft
                                      ? "Save logo draft to Asset Library"
                                      : "Save to Library & attach"}
                              </button>
                            );
                          })()}
                          {asset.role === "SQUARE_LOGO" ||
                            asset.role === "LANDSCAPE_LOGO" ? (
                            <span className="text-[10px] text-amber-700">
                              Saving creates a draft; approve it in the Asset Library before campaign use.
                            </span>
                          ) : null}
                          {savedCampaignAssetIds[asset.id] && (
                            <span className="text-[10px] font-semibold text-emerald-700">
                              Asset Library ID:{" "}
                              {savedCampaignAssetIds[asset.id]}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {campaignAssetErrors.length > 0 && (
              <Alert
                severity="warning"
                sx={{ borderRadius: 2, whiteSpace: "pre-line" }}
              >
                {campaignAssetErrors
                  .map(
                    (item) =>
                      `${item.requirementId} · asset ${item.assetIndex}: ${item.message}`,
                  )
                  .join("\n")}
              </Alert>
            )}

            {aiCreativeError && (
              <Alert
                severity="error"
                sx={{ borderRadius: 2, whiteSpace: "pre-line" }}
              >
                {aiCreativeError}
              </Alert>
            )}
            {aiCreativeNotice && (
              <Alert
                severity="success"
                sx={{ borderRadius: 2, whiteSpace: "pre-line" }}
              >
                {aiCreativeNotice}
              </Alert>
            )}

            {(generatedCapabilityCopies.length > 0 || creativeBrandIdentity) && (
              <div className="space-y-4 rounded-xl border border-blue-200 bg-white p-4">
                <div>
                  <h3 className="font-bold text-slate-900">Capability-specific ad copy</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Each result belongs to its matching template ad. Edit the text here to keep it specific to that ad. “Copy to shared editor” is a convenience for the legacy provider-level fields; the per-ad copy below is also carried in the template draft request. Nothing is published automatically.
                  </p>
                </div>
                {creativeBrandIdentity && (
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Brand identity supplied to AI</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{creativeBrandIdentity.businessName}</p>
                    {creativeBrandIdentity.websiteUrl && (
                      <p className="mt-1 break-all text-xs text-slate-500">{creativeBrandIdentity.websiteUrl}</p>
                    )}
                    <p className="mt-1 text-[10px] text-slate-400">User-provided context; not independently verified.</p>
                  </div>
                )}
                {generatedCapabilityCopies.map((copy) => (
                  <div key={copy.targetId ?? copy.capabilityId} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900">
                        {copy.platform === "googleAds" ? "Google Ads" : "Meta Ads"} · {copy.campaignType.replaceAll("_", " ")} · {copy.adFormat.replaceAll("_", " ")}
                      </p>
                      <span className="text-[10px] text-slate-400">{copy.capabilityId}</span>
                    </div>
                    {copy.templateAd && (
                      <div className="mt-2 rounded-md bg-blue-50 px-3 py-2">
                        <p className="text-xs font-semibold text-blue-900">
                          {copy.templateAd.groupName} → {copy.templateAd.adName}
                        </p>
                        {copy.templateAd.adDescription && (
                          <p className="mt-1 text-[11px] text-blue-800">{copy.templateAd.adDescription}</p>
                        )}
                      </div>
                    )}
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {copy.texts.map((item) => {
                        const copyKey = getCapabilityCopyKey(copy, item);
                        const actionLabel = getCapabilityCopyActionLabel(copy, item);
                        const isApplied = Boolean(appliedCapabilityCopyKeys[copyKey]);
                        return (
                          <div key={copyKey} className="rounded-lg bg-slate-50 p-3">
                            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{item.field.replaceAll("_", " ")} · {item.textIndex}</p>
                            <textarea rows={2} value={item.text} onChange={(event) => { setGeneratedCapabilityCopies((current) => current.map((currentCopy) => (currentCopy.targetId ?? currentCopy.capabilityId) === (copy.targetId ?? copy.capabilityId) ? { ...currentCopy, texts: currentCopy.texts.map((currentItem) => currentItem.requirementId === item.requirementId && currentItem.textIndex === item.textIndex ? { ...currentItem, text: event.target.value } : currentItem) } : currentCopy)); }} className="mt-1 w-full rounded-md border border-slate-200 bg-white p-2 text-xs leading-5 text-slate-800" />
                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                              <p className="text-[10px] text-slate-400">{item.text.length} characters</p>
                              {actionLabel && (
                                <Button
                                  size="small"
                                  variant={isApplied ? "contained" : "outlined"}
                                  color={isApplied ? "success" : "primary"}
                                  onClick={() => applyCapabilitySpecificCopy(copy, item)}
                                >
                                  {isApplied ? "Applied to ad" : actionLabel}
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {templateCampaignHierarchy && (
              <div className="space-y-4 rounded-xl border border-emerald-200 bg-white p-4">
                <div>
                  <h3 className="font-bold text-slate-900">Template ad copy drafts</h3>
                  <p className="mt-1 text-xs text-slate-500">Every template ad has its own editable draft. Generated copy fills the matching ad when available; otherwise the template seed copy remains editable. These drafts are included in the prepared provider request, but live provider ad creation still needs its own execution support.</p>
                </div>
                {templateCampaignHierarchy.campaign.googleAds?.assetGroups?.map((assetGroup) => {
                  const targetId = "GOOGLE_ASSET_GROUP:" + assetGroup.id + ":" + assetGroup.id;
                  const fallback: TemplateAdCopyDraft = {
                    primaryTexts: [],
                    headlines: assetGroup.headlines,
                    longHeadlines: assetGroup.longHeadlines,
                    descriptions: assetGroup.descriptions,
                    callToAction: "",
                  };
                  const draft = templateAdCopyDrafts[targetId] ?? fallback;
                  return (
                    <div key={assetGroup.id} className="space-y-3 rounded-lg border border-slate-200 p-3">
                      <p className="text-sm font-semibold text-slate-900">Google Performance Max · {assetGroup.name}</p>
                      {templateTargetingDrafts["GOOGLE_ASSET_GROUP:" + assetGroup.id] && (
                        <TemplateTargetingSuggestionsEditor title={assetGroup.name}
                          draft={templateTargetingDrafts["GOOGLE_ASSET_GROUP:" + assetGroup.id]}
                          onChange={(next) => setTemplateTargetingDrafts((current) => ({ ...current, ["GOOGLE_ASSET_GROUP:" + assetGroup.id]: next }))} />
                      )}
                      <label className="block text-xs font-medium text-slate-600">Headlines
                        <textarea rows={3} value={draft.headlines.join("\n")} onChange={(event) => setTemplateAdCopyDrafts((current) => ({ ...current, [targetId]: { ...draft, headlines: event.target.value.split("\n") } }))} className="mt-1 w-full rounded-md border border-slate-200 bg-white p-2 text-xs" />
                      </label>
                      <label className="block text-xs font-medium text-slate-600">Long headlines
                        <textarea rows={2} value={draft.longHeadlines.join("\n")} onChange={(event) => setTemplateAdCopyDrafts((current) => ({ ...current, [targetId]: { ...draft, longHeadlines: event.target.value.split("\n") } }))} className="mt-1 w-full rounded-md border border-slate-200 bg-white p-2 text-xs" />
                      </label>
                      <label className="block text-xs font-medium text-slate-600">Descriptions
                        <textarea rows={2} value={draft.descriptions.join("\n")} onChange={(event) => setTemplateAdCopyDrafts((current) => ({ ...current, [targetId]: { ...draft, descriptions: event.target.value.split("\n") } }))} className="mt-1 w-full rounded-md border border-slate-200 bg-white p-2 text-xs" />
                      </label>
                    </div>
                  );
                })}
                {templateCampaignHierarchy.campaign.googleAds?.adGroups.map((group) => (
                  <div key={group.id} className="space-y-3 rounded-lg border border-slate-200 p-3">
                    <p className="text-sm font-semibold text-slate-900">Google Ads · {group.name}</p>
                    {templateTargetingDrafts["GOOGLE_AD_GROUP:" + group.id] && (
                      <TemplateTargetingSuggestionsEditor title={group.name}
                        draft={templateTargetingDrafts["GOOGLE_AD_GROUP:" + group.id]}
                        onChange={(next) => setTemplateTargetingDrafts((current) => ({ ...current, ["GOOGLE_AD_GROUP:" + group.id]: next }))} />
                    )}
                    {group.ads.map((ad) => {
                      const targetId = "GOOGLE_AD_GROUP:" + group.id + ":" + ad.id;
                      const fallback: TemplateAdCopyDraft = { primaryTexts: [], headlines: ad.headlines, longHeadlines: [], descriptions: ad.descriptions, callToAction: "" };
                      const draft = templateAdCopyDrafts[targetId] ?? fallback;
                      return (
                        <div key={ad.id} className="space-y-2 rounded-md bg-slate-50 p-3">
                          <p className="text-xs font-semibold text-slate-800">{ad.name} · {ad.format.replace(/_/g, " ")}</p>
                          <label className="block text-xs font-medium text-slate-600">Headlines
                            <textarea rows={3} value={draft.headlines.join("\n")} onChange={(event) => setTemplateAdCopyDrafts((current) => ({ ...current, [targetId]: { ...draft, headlines: event.target.value.split("\n") } }))} className="mt-1 w-full rounded-md border border-slate-200 bg-white p-2 text-xs" />
                          </label>
                          <label className="block text-xs font-medium text-slate-600">Descriptions
                            <textarea rows={2} value={draft.descriptions.join("\n")} onChange={(event) => setTemplateAdCopyDrafts((current) => ({ ...current, [targetId]: { ...draft, descriptions: event.target.value.split("\n") } }))} className="mt-1 w-full rounded-md border border-slate-200 bg-white p-2 text-xs" />
                          </label>
                        </div>
                      );
                    })}
                  </div>
                ))}
                {templateCampaignHierarchy.campaign.metaAds?.adSets.map((adSet) => (
                  <div key={adSet.id} className="space-y-3 rounded-lg border border-slate-200 p-3">
                    <p className="text-sm font-semibold text-slate-900">Meta Ads · {adSet.name}</p>
                    {templateTargetingDrafts["META_AD_SET:" + adSet.id] && (
                      <TemplateTargetingSuggestionsEditor title={adSet.name}
                        draft={templateTargetingDrafts["META_AD_SET:" + adSet.id]}
                        onChange={(next) => setTemplateTargetingDrafts((current) => ({ ...current, ["META_AD_SET:" + adSet.id]: next }))} />
                    )}
                    {adSet.ads.map((ad) => {
                      const targetId = "META_AD_SET:" + adSet.id + ":" + ad.id;
                      const fallback: TemplateAdCopyDraft = { primaryTexts: ad.primaryText ? [ad.primaryText] : [], headlines: ad.headline ? [ad.headline] : [], longHeadlines: [], descriptions: ad.description ? [ad.description] : [], callToAction: ad.callToAction };
                      const draft = templateAdCopyDrafts[targetId] ?? fallback;
                      return (
                        <div key={ad.id} className="space-y-2 rounded-md bg-slate-50 p-3">
                          <p className="text-xs font-semibold text-slate-800">{ad.name} · {ad.format.replace(/_/g, " ")}</p>
                          <label className="block text-xs font-medium text-slate-600">Primary text
                            <textarea rows={3} value={draft.primaryTexts.join("\n")} onChange={(event) => setTemplateAdCopyDrafts((current) => ({ ...current, [targetId]: { ...draft, primaryTexts: event.target.value.split("\n") } }))} className="mt-1 w-full rounded-md border border-slate-200 bg-white p-2 text-xs" />
                          </label>
                          <label className="block text-xs font-medium text-slate-600">Headline
                            <input value={draft.headlines.join("\n")} onChange={(event) => setTemplateAdCopyDrafts((current) => ({ ...current, [targetId]: { ...draft, headlines: [event.target.value] } }))} className="mt-1 w-full rounded-md border border-slate-200 bg-white p-2 text-xs" />
                          </label>
                          <label className="block text-xs font-medium text-slate-600">Description
                            <textarea rows={2} value={draft.descriptions.join("\n")} onChange={(event) => setTemplateAdCopyDrafts((current) => ({ ...current, [targetId]: { ...draft, descriptions: event.target.value.split("\n") } }))} className="mt-1 w-full rounded-md border border-slate-200 bg-white p-2 text-xs" />
                          </label>
                          <label className="block text-xs font-medium text-slate-600">Call to action
                            <input value={draft.callToAction} onChange={(event) => setTemplateAdCopyDrafts((current) => ({ ...current, [targetId]: { ...draft, callToAction: event.target.value } }))} className="mt-1 w-full rounded-md border border-slate-200 bg-white p-2 text-xs" />
                          </label>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}

            {creativeVariations.some((v) => v.id === selectedCreativeId) &&
              (() => {
                const variation = creativeVariations.find(
                  (v) => v.id === selectedCreativeId,
                )!;
                return (
                  <div className="rounded-xl border border-violet-100 bg-violet-50/40 p-4">
                    <div className="grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
                      <div>
                        {variation.url ? (
                          <img
                            src={variation.url}
                            alt={variation.name}
                            className="max-h-80 w-full rounded-lg bg-white object-contain"
                          />
                        ) : (
                          <div className="flex min-h-48 items-center justify-center rounded-lg bg-white p-5 text-sm text-slate-500">
                            No image generated for this copy-only variation.
                          </div>
                        )}
                      </div>
                      <div className="space-y-3">
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-500">
                            Headline
                          </p>
                          <p className="mt-1 font-bold text-slate-900">
                            {variation.headline}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-500">
                            Primary text
                          </p>
                          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                            {variation.primaryText}
                          </p>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="rounded-lg bg-white p-3">
                            <p className="text-[10px] font-bold uppercase text-slate-500">
                              CTA
                            </p>
                            <p className="mt-1 text-sm font-semibold text-slate-800">
                              {String(
                                variation.callToAction || "LEARN_MORE",
                              ).replaceAll("_", " ")}
                            </p>
                          </div>
                          <div className="rounded-lg bg-white p-3">
                            <p className="text-[10px] font-bold uppercase text-slate-500">
                              Aspect ratio
                            </p>
                            <p className="mt-1 text-sm font-semibold text-slate-800">
                              {variation.aspectRatio}
                            </p>
                          </div>
                        </div>
                        {variation.googlePack && (
                          <div className="space-y-2 text-xs text-blue-800">
                            <p>
                              Google pack: {variation.googlePack.formatLabel} ·{" "}
                              {variation.googlePack.headlines.length} headline(s)
                            </p>
                            {variation.googlePack.businessName && (
                              <p>Business name: {variation.googlePack.businessName}</p>
                            )}
                            {((variation.googlePack.squareLogoUrls?.length ?? 0) > 0 ||
                              (variation.googlePack.landscapeLogoUrls?.length ?? 0) > 0) && (
                                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                                  <p className="font-semibold text-amber-900">AI logo concepts · draft only</p>
                                  <p className="mt-1 text-[10px] leading-4 text-amber-800">These concepts can be saved to the Asset Library for review, but must be approved before use as official campaign logos.</p>

                                  <div className="mt-2 flex flex-wrap gap-2">
                                    {(variation.googlePack.squareLogoUrls ?? []).map((url, index) => (
                                      <img key={`sq-${index}`} src={url} alt={`Square logo draft ${index + 1}`} className="h-16 w-16 rounded bg-white object-contain p-1" />
                                    ))}
                                    {(variation.googlePack.landscapeLogoUrls ?? []).map((url, index) => (
                                      <img key={`land-${index}`} src={url} alt={`Landscape logo draft ${index + 1}`} className="h-16 w-32 rounded bg-white object-contain p-1" />
                                    ))}
                                  </div>
                                </div>
                              )}
                          </div>
                        )}
                        {variation.metaPack && (
                          <p className="text-xs text-fuchsia-800">
                            Meta pack:{" "}
                            {variation.metaPack.format.replaceAll("_", " ")}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <p className="max-w-3xl text-xs leading-5 text-slate-500">
                        Save & attach stores media and copy in the Asset
                        Library, adds stable asset IDs to this campaign draft,
                        and fills supported ad-copy fields. Private media still
                        requires provider-specific upload before publishing.
                      </p>
                      <button
                        type="button"
                        onClick={() => void saveAndApplyCreativeVariation()}
                        disabled={aiCreativeSaving}
                        className="rounded-xl bg-violet-700 px-5 py-3 text-sm font-semibold text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {aiCreativeSaving
                          ? "Saving & applying…"
                          : "Save & attach to campaign"}
                      </button>
                    </div>
                  </div>
                );
              })()}
            </section>
          )}

          <Dialog
            open={assetLibraryOpen}
            onClose={() => setAssetLibraryOpen(false)}
            fullWidth
            maxWidth="lg"
            scroll="paper"
            aria-labelledby="campaign-asset-library-title"
            PaperProps={{
              sx: {
                borderRadius: "16px",
                minHeight: { xs: "70vh", md: "60vh" },
                maxHeight: "88vh",
                overflow: "hidden",
                boxShadow: "0 24px 70px rgba(15, 23, 42, 0.20)",
                "& .MuiButton-root": {
                  borderRadius: "8px",
                  minHeight: 36,
                  px: 1.5,
                  py: 0.75,
                  fontSize: "0.78rem",
                  fontWeight: 650,
                  letterSpacing: 0,
                  textTransform: "none",
                  boxShadow: "none",
                  whiteSpace: "nowrap",
                },
                "& .MuiButton-sizeSmall": {
                  minHeight: 32,
                  px: 1.25,
                  py: 0.5,
                  fontSize: "0.72rem",
                },
                "& .MuiButton-contained:hover": { boxShadow: "none" },
                "& .MuiButton-outlined": { borderColor: "#cbd5e1" },
                "& .MuiOutlinedInput-root": { borderRadius: "10px" },
              },
            }}
          >
            <DialogTitle
              id="campaign-asset-library-title"
              sx={{ px: { xs: 2, sm: 3 }, pt: 2.5, pb: 2, borderBottom: "1px solid #e2e8f0" }}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-lg font-bold text-slate-900">
                    Campaign Assets & Copy Library
                  </p>
                  <p className="mt-1 text-xs font-normal text-slate-500">
                    Browse reusable media and copy. Only compatible actions for the selected campaign are enabled.
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                  {assetLibrary.length} saved asset(s)
                </span>
              </div>
            </DialogTitle>
            <DialogContent
              dividers
              sx={{
                px: { xs: 2, sm: 3 },
                py: { xs: 2, sm: 3 },
                bgcolor: "#f8fafc",
                borderTop: 0,
                borderBottom: 0,
              }}
            >
              <div className="mb-5 space-y-4">
                <TextField
                  fullWidth
                  size="small"
                  value={assetLibrarySearch}
                  onChange={(event) => setAssetLibrarySearch(event.target.value)}
                  placeholder="Search by asset name, copy, prompt or format"
                  InputProps={{
                    startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
                  }}
                />
                <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2">
                  {([
                    ["ALL", "All", assetLibrary.length],
                    ["IMAGE", "Images", assetLibrary.filter((item) => item.kind === "IMAGE").length],
                    ["VIDEO", "Videos", assetLibrary.filter((item) => item.kind === "VIDEO").length],
                    ["LOGO", "Logos", assetLibrary.filter((item) => item.kind === "LOGO").length],
                    ["TEXT", "Copy & text", assetLibrary.filter((item) => item.kind === "TEXT").length],
                  ] as const).map(([value, label, count]) => (
                    <Button
                      key={value}
                      size="small"
                      variant={assetLibraryFilter === value ? "contained" : "outlined"}
                      color={assetLibraryFilter === value ? "primary" : "inherit"}
                      sx={{
                        borderColor: assetLibraryFilter === value ? "primary.main" : "#e2e8f0",
                        bgcolor: assetLibraryFilter === value ? "primary.main" : "#fff",
                        color: assetLibraryFilter === value ? "#fff" : "#475569",
                        "&:hover": {
                          bgcolor: assetLibraryFilter === value ? "primary.dark" : "#f1f5f9",
                          borderColor: assetLibraryFilter === value ? "primary.dark" : "#cbd5e1",
                        },
                      }}
                      onClick={() => setAssetLibraryFilter(value)}
                    >
                      {label} ({count})
                    </Button>
                  ))}
                </div>
              </div>
              {assetLibraryLoading && (
                <div className="flex min-h-32 items-center justify-center">
                  <CircularProgress size={28} />
                  <span className="ml-3 text-sm text-slate-500">
                    Loading saved assets…
                  </span>
                </div>
              )}
              {assetLibraryError && (
                <Alert severity="error" sx={{ mb: 2, borderRadius: "10px" }}>
                  {assetLibraryError}
                </Alert>
              )}
              {assetNotice && (
                <Alert severity="info" sx={{ mb: 2, borderRadius: "10px" }}>
                  {assetNotice}
                </Alert>
              )}
              {!assetLibraryLoading && assetLibrary.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                  <p className="text-sm font-semibold text-slate-700">
                    No saved assets yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Generate a creative or upload media in the full Asset
                    Library.
                  </p>
                </div>
              )}
              {!assetLibraryLoading && assetLibrary.length > 0 && filteredAssetLibrary.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                  <p className="text-sm font-semibold text-slate-700">No matching assets</p>
                  <p className="mt-1 text-xs text-slate-500">Try another category or search term.</p>
                </div>
              )}
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {filteredAssetLibrary.map((asset) => {
                  const textParts = asset.kind === "TEXT" ? getLibraryTextParts(asset) : null;
                  const previewUrl = assetLibraryPreviewUrls[asset.id] ||
                    (!asset.contentUrl ? asset.url : "");
                  const isImageAsset = asset.kind === "IMAGE" || asset.kind === "LOGO";
                  return (
                    <div
                      key={asset.id}
                      className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
                    >
                      {isImageAsset ? (
                        <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden border-b border-slate-100 bg-gradient-to-br from-slate-100 to-slate-200 p-3">
                          {previewUrl && !assetLibraryPreviewFailures[asset.id] ? (
                            <img
                              src={previewUrl}
                              alt={asset.name}
                              loading="lazy"
                              onError={() =>
                                setAssetLibraryPreviewFailures((current) => ({
                                  ...current,
                                  [asset.id]: true,
                                }))
                              }
                              className="h-full w-full rounded-lg object-contain transition-transform duration-200 group-hover:scale-[1.02]"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white/70 px-4 text-center">
                              <span className="text-xs font-semibold text-slate-500">
                                {assetLibraryPreviewFailures[asset.id] ? "Image preview could not be loaded" : asset.contentUrl ? "Loading private preview…" : "Preview unavailable"}
                              </span>
                              <span className="text-[10px] leading-4 text-slate-400">
                                {assetLibraryPreviewFailures[asset.id] ? "The saved asset remains available for campaign selection" : asset.contentUrl ? "Retrieving image from your private library" : "The original file is still available for campaign selection"}
                              </span>
                            </div>
                          )}
                          <span className="absolute left-3 top-3 rounded-full border border-white/70 bg-white/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-600 shadow-sm">
                            {asset.kind === "LOGO" ? "Logo" : "Image"}
                          </span>
                          {attachedCreativeAssetIds.includes(asset.id) && (
                            <IconButton
                              size="small"
                              aria-label={`Remove ${asset.name} from this campaign`}
                              title="Remove from campaign"
                              onClick={(event) => {
                                event.stopPropagation();
                                removeAttachedLibraryAsset(asset);
                              }}
                              sx={{
                                position: "absolute",
                                top: 8,
                                right: 8,
                                bgcolor: "rgba(255,255,255,0.94)",
                                color: "error.main",
                                boxShadow: 1,
                                "&:hover": { bgcolor: "#fff1f2" },
                              }}
                            >
                              <CloseIcon fontSize="small" />
                            </IconButton>
                          )}
                        </div>
                      ) : (
                        <div className="flex aspect-[4/3] items-center justify-center border-b border-slate-100 bg-gradient-to-br from-slate-50 to-slate-100 text-sm font-semibold text-slate-500">
                          {asset.kind === "VIDEO" ? "Video asset" : asset.kind === "TEXT" ? "Copy & text asset" : `${asset.kind} asset`}
                        </div>
                      )}
                      <div className="flex flex-1 flex-col p-4">
                        <p className="break-words text-sm font-semibold leading-5 text-slate-900">
                          {asset.name}
                        </p>
                        <p className="mt-1.5 text-[11px] leading-4 text-slate-500">
                          {asset.kind} <span className="px-1 text-slate-300">·</span> {asset.origin || "MANUAL"} <span className="px-1 text-slate-300">·</span> {asset.addedAt}
                        </p>
                        {isAiStudioLogo(asset) && (
                          <div className={`mt-2 rounded-lg border p-2 text-[10px] leading-4 ${asset.reviewStatus === "APPROVED" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : asset.reviewStatus === "REJECTED" ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
                            <p className="font-semibold">AI logo · {asset.reviewStatus || "DRAFT"}</p>
                            <p>
                              {asset.reviewStatus === "APPROVED"
                                ? "Approved by you and available for Performance Max logo slots."
                                : asset.reviewStatus === "REJECTED"
                                  ? "Rejected. It cannot be assigned until you approve it."
                                  : "Draft concept. Review it and approve it before campaign use."}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-2">
                              <Button
                                size="small"
                                variant="contained"
                                color="success"
                                disabled={reviewingAssetIds.includes(asset.id) || asset.reviewStatus === "APPROVED"}
                                onClick={() => void reviewAiLogoAsset(asset, "APPROVED")}
                              >
                                {reviewingAssetIds.includes(asset.id) ? "Saving…" : "Approve logo"}
                              </Button>
                              <Button
                                size="small"
                                variant="outlined"
                                color="error"
                                disabled={reviewingAssetIds.includes(asset.id) || asset.reviewStatus === "REJECTED"}
                                onClick={() => void reviewAiLogoAsset(asset, "REJECTED")}
                              >
                                Reject
                              </Button>
                            </div>
                          </div>
                        )}
                        {asset.aspectRatio && (
                          <p className="mt-1 text-[10px] text-slate-400">
                            Aspect ratio: {asset.aspectRatio}
                          </p>
                        )}
                        {asset.textContent && (
                          <p className="mt-3 line-clamp-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                            {asset.textContent}
                          </p>
                        )}
                        {asset.kind === "TEXT" && asset.googlePack && (
                          <div className="mt-2 rounded-lg border border-blue-100 bg-blue-50/60 p-2 text-[10px] leading-4 text-blue-900">
                            <p className="font-semibold">Google copy pack · {asset.googlePack.formatLabel}</p>
                            <p className="mt-1">{asset.googlePack.headlines.length} headline(s) · {asset.googlePack.descriptions.length} description(s)</p>
                            {asset.googlePack.headlines.slice(0, 2).map((headline, index) => (
                              <p key={`saved-copy-headline-${index}`} className="mt-1 line-clamp-1">Headline: {headline}</p>
                            ))}
                            {asset.googlePack.descriptions.slice(0, 1).map((description, index) => (
                              <p key={`saved-copy-description-${index}`} className="mt-1 line-clamp-2">Description: {description}</p>
                            ))}
                            {asset.googlePack.businessName && <p>Business name: {asset.googlePack.businessName}</p>}
                          </div>
                        )}
                        {asset.kind === "VIDEO" && (
                          <div className="mt-2 rounded-lg border border-blue-100 bg-blue-50/70 p-2 text-[10px] leading-4 text-blue-900">
                            <p>
                              Private videos can be attached to Meta Single Video campaigns with a Website or Page-owned Instant Form destination. Supported formats: MP4, MOV and WebM; maximum size: 100 MB.
                            </p>
                            {selectedPlatforms.includes("metaAds") &&
                              metaCreativeFormat === "SINGLE_VIDEO" &&
                              ["WEBSITE", "INSTANT_FORM"].includes(metaDestinationType) && (
                                <Button
                                  size="small"
                                  variant={metaCreativeVideoAssetId === asset.id ? "contained" : "outlined"}
                                  disabled={
                                    !asset.contentUrl ||
                                    Boolean(asset.platformTargets?.length && !asset.platformTargets.includes("metaAds")) ||
                                    Boolean(asset.mimeType && !["video/mp4", "video/quicktime", "video/webm"].includes(asset.mimeType.toLowerCase())) ||
                                    Boolean(typeof asset.sizeBytes === "number" && asset.sizeBytes > 100 * 1024 * 1024)
                                  }
                                  onClick={() => selectMetaVideoAsset(asset)}
                                  sx={{ mt: 1, textTransform: "none" }}
                                >
                                  {metaCreativeVideoAssetId === asset.id ? "Selected for Meta Video" : "Select for Meta Video"}
                                </Button>
                              )}
                            {!asset.contentUrl && (
                              <p className="mt-1 text-amber-800">
                                This item has no private AdSyntra video file attached, so it cannot be uploaded to Meta through this workflow.
                              </p>
                            )}
                          </div>
                        )}
                        <p className="mt-2 break-all text-[10px] text-slate-400">
                          Asset ID: {asset.id}
                        </p>
                        <div className="mt-auto flex flex-wrap gap-2 pt-4">
                          {asset.kind === "TEXT" && asset.googlePack && selectedPlatforms.includes("googleAds") &&
                            (["SEARCH", "PERFORMANCE_MAX", "DISPLAY", "APP"].includes(googleCampaignType) ||
                              (googleCampaignType === "DEMAND_GEN" && ["MULTI_ASSET", "CAROUSEL"].includes(googleDemandGenFormat))) && (
                              <Button
                                size="small"
                                variant="contained"
                                onClick={() => {
                                  if (!applyGoogleCopyPack(asset.googlePack!)) return;
                                  setAttachedCreativeAssetIds((current) => current.includes(asset.id) ? current : [...current, asset.id]);
                                  setAssetNotice(`${asset.name} copy pack applied to the current Google ${googleCampaignType.replaceAll("_", " ")} draft.`);
                                }}
                              >
                                Apply Google copy pack
                              </Button>
                            )}
                          {asset.kind === "TEXT" && asset.textContent && (
                            <div className="w-full space-y-2">
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Use this copy in</p>
                              {selectedPlatforms.includes("googleAds") && ["SEARCH", "PERFORMANCE_MAX", "DISPLAY", "APP"].includes(googleCampaignType) && (
                                <div className="flex flex-wrap gap-2">
                                  <Button size="small" variant="outlined" onClick={() => applyTextLibraryAsset(asset, "google-headline")}>Google headline</Button>
                                  <Button size="small" variant="outlined" onClick={() => applyTextLibraryAsset(asset, "google-description")}>Google description</Button>
                                  {(["PERFORMANCE_MAX", "DISPLAY"].includes(googleCampaignType)) && (
                                    <Button size="small" variant="outlined" onClick={() => applyTextLibraryAsset(asset, "google-long-headline")}>Google long headline</Button>
                                  )}
                                </div>
                              )}
                              {selectedPlatforms.includes("metaAds") && (
                                <div className="flex flex-wrap gap-2">
                                  <Button size="small" variant="outlined" onClick={() => applyTextLibraryAsset(asset, "meta-primary-text")}>Meta primary text</Button>
                                  <Button size="small" variant="outlined" onClick={() => applyTextLibraryAsset(asset, "meta-headline")}>Meta headline</Button>
                                  <Button size="small" variant="outlined" onClick={() => applyTextLibraryAsset(asset, "meta-description")}>Meta description</Button>
                                  {textParts?.callToAction && (
                                    <Button size="small" variant="outlined" onClick={() => applyTextLibraryAsset(asset, "meta-cta")}>Use CTA: {textParts.callToAction}</Button>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                          {asset.kind === "IMAGE" &&
                            selectedPlatforms.includes("metaAds") &&
                            metaCreativeFormat === "SINGLE_IMAGE" && (
                              <Button
                                size="small"
                                variant="outlined"
                                onClick={() => useLibraryAsset(asset, "meta")}
                              >
                                Select for Meta
                              </Button>
                            )}
                          {asset.kind === "IMAGE" &&
                            selectedPlatforms.includes("metaAds") &&
                            metaCreativeFormat === "CAROUSEL" && (
                              <Button
                                size="small"
                                variant={metaCarouselCardAssets.some((card) => card.assetId === asset.id) ? "contained" : "outlined"}
                                disabled={!asset.contentUrl || !["image/jpeg", "image/png"].includes(String(asset.mimeType || "").toLowerCase()) || (metaCarouselCardAssets.length >= 5 && !metaCarouselCardAssets.some((card) => card.assetId === asset.id))}
                                onClick={() => addMetaCarouselAsset(asset)}
                              >
                                {metaCarouselCardAssets.some((card) => card.assetId === asset.id) ? "Added to Carousel" : "Add Carousel Card"}
                              </Button>
                            )}
                          {(asset.kind === "IMAGE" || asset.kind === "LOGO") &&
                            googleCampaignType === "PERFORMANCE_MAX" && (
                              <>
                                <Button
                                  size="small"
                                  variant="outlined"
                                  disabled={isAiGeneratedLogoDraft(asset)}

                                  onClick={() =>
                                    useLibraryAsset(asset, "pmax-logo")
                                  }
                                >
                                  PMax logo
                                </Button>
                                <Button
                                  size="small"
                                  variant="outlined"
                                  disabled={isAiGeneratedLogoDraft(asset)}
                                  onClick={() =>
                                    useLibraryAsset(
                                      asset,
                                      "pmax-landscape-logo",
                                    )
                                  }
                                >
                                  PMax landscape logo
                                </Button>
                                {isAiGeneratedLogoDraft(asset) && (
                                  <p className="w-full text-[10px] text-amber-700">
                                    Approve this AI logo above before assigning it to PMax.
                                  </p>
                                )}
                              </>
                            )}
                          {asset.kind === "IMAGE" &&
                            googleCampaignType === "PERFORMANCE_MAX" && (
                              <>
                                <Button
                                  size="small"
                                  variant="outlined"
                                  onClick={() =>
                                    useLibraryAsset(asset, "pmax-landscape")
                                  }
                                >
                                  PMax landscape
                                </Button>
                                <Button
                                  size="small"
                                  variant="outlined"
                                  onClick={() =>
                                    useLibraryAsset(asset, "pmax-square")
                                  }
                                >
                                  PMax square
                                </Button>
                                <Button
                                  size="small"
                                  variant="outlined"
                                  onClick={() =>
                                    useLibraryAsset(asset, "pmax-portrait")
                                  }
                                >
                                  PMax portrait
                                </Button>
                              </>
                            )}
                          {asset.kind === "IMAGE" &&
                            googleCampaignType === "DISPLAY" && (
                              <>
                                <Button
                                  size="small"
                                  variant="outlined"
                                  onClick={() =>
                                    useLibraryAsset(asset, "google-display")
                                  }
                                >
                                  Display landscape
                                </Button>
                                <Button
                                  size="small"
                                  variant="outlined"
                                  onClick={() =>
                                    useLibraryAsset(
                                      asset,
                                      "google-display-square",
                                    )
                                  }
                                >
                                  Display square
                                </Button>
                              </>
                            )}
                          {asset.kind === "IMAGE" &&
                            googleCampaignType === "DEMAND_GEN" &&
                            ["MULTI_ASSET", "CAROUSEL"].includes(
                              googleDemandGenFormat,
                            ) && (
                              <Button
                                size="small"
                                variant="outlined"
                                onClick={() =>
                                  useLibraryAsset(asset, "demand-gen")
                                }
                              >
                                Select for Demand Gen
                              </Button>
                            )}
                          {asset.kind === "IMAGE" &&
                            googleCampaignType === "APP" && (
                              <Button
                                size="small"
                                variant="outlined"
                                onClick={() =>
                                  useLibraryAsset(asset, "app-image")
                                }
                              >
                                Select app image
                              </Button>
                            )}
                        </div>
                        {campaignAssetAssignments[asset.id]?.platform ===
                          "googleAds" &&
                          campaignAssetAssignments[asset.id]?.capabilityId ===
                          "google-display-responsive-display" && (
                            <p className="mt-2 text-[10px] font-bold text-blue-700">
                              Google Display ·{" "}
                              {campaignAssetAssignments[asset.id].role} · slot{" "}
                              {campaignAssetAssignments[asset.id].assetIndex +
                                1}
                            </p>
                          )}
                        {campaignAssetAssignments[asset.id]?.platform ===
                          "googleAds" &&
                          campaignAssetAssignments[asset.id]?.capabilityId ===
                          "google-performance-max-asset-group" && (
                            <p className="mt-2 text-[10px] font-bold text-blue-700">
                              Google Performance Max ·{" "}
                              {campaignAssetAssignments[asset.id].role} · slot{" "}
                              {campaignAssetAssignments[asset.id].assetIndex +
                                1}
                            </p>
                          )}
                        {attachedCreativeAssetIds.includes(asset.id) && (
                          <p className="mt-1 text-[10px] font-bold text-emerald-700">
                            Attached to this campaign
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </DialogContent>
            <DialogActions
              sx={{
                px: { xs: 2, sm: 3 },
                py: 2,
                gap: 1.5,
                justifyContent: "space-between",
                borderTop: "1px solid #e2e8f0",
                bgcolor: "#fff",
              }}
            >
              <Button component={Link} href="/dashboard/assets" variant="text" color="inherit">
                Open full Asset Library
              </Button>
              <Button
                onClick={() => setAssetLibraryOpen(false)}
                variant="contained"
                sx={{ minWidth: 104, bgcolor: "#0f172a", "&:hover": { bgcolor: "#1e293b" } }}
              >
                Done
              </Button>
            </DialogActions>
          </Dialog>

          <section className="mt-8 space-y-6">
            <div>
              <h2 className="text-xl font-bold">Ad Creation & Assets</h2>
              <p className="mt-1 text-sm text-slate-500">
                Create the ad content that belongs to the groups and ad sets
                configured in the previous step. Each provider keeps its native
                format.
              </p>
            </div>

            {selectedPlatforms.includes("googleAds") && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-slate-900">
                      Google Ads creative
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Format depends on the selected campaign type: Search ad,
                      responsive display / Demand Gen draft, or Performance Max
                      asset group.
                    </p>
                  </div>
                  <Button
                    variant="outlined"

                    type="button"
                    onClick={() => {
                      setAssetLibraryOpen(true);
                      setAssetNotice("");
                    }}
                    className="rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                  >
                    Open Asset Library
                  </Button>
                </div>

                {googleCampaignType === "SEARCH" && (
                  <div className="mt-5 space-y-4">
                    <div>
                      <label className={labelClass}>Final URL *</label>
                      <input
                        type="url"
                        value={googleSearchFinalUrl}
                        onChange={(e) => {
                          setGoogleSearchFinalUrl(e.target.value);
                          clearPreview();
                        }}
                        placeholder={
                          websiteUrl || "https://www.example.com/landing-page"
                        }
                        className={inputClass}
                      />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className={labelClass}>
                          Display path 1 (optional)
                        </label>
                        <input
                          value={googleSearchPath1}
                          onChange={(e) => {
                            setGoogleSearchPath1(e.target.value);
                            clearPreview();
                          }}
                          maxLength={15}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>
                          Display path 2 (optional)
                        </label>
                        <input
                          value={googleSearchPath2}
                          onChange={(e) => {
                            setGoogleSearchPath2(e.target.value);
                            clearPreview();
                          }}
                          maxLength={15}
                          className={inputClass}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={labelClass}>
                        Responsive Search Ad headlines * (3–15; one per line;
                        maximum 30 characters each)
                      </label>
                      <textarea
                        rows={5}
                        value={googleSearchHeadlines}
                        onChange={(e) => {
                          setGoogleSearchHeadlines(e.target.value);
                          clearPreview();
                        }}
                        placeholder={
                          "Build better workflows\nManage projects in one place\nStart your free trial"
                        }
                        className={inputClass}
                      />
                      <p className="mt-1 text-xs text-slate-500">
                        {
                          googleSearchHeadlines
                            .split("\n")
                            .filter((item) => item.trim()).length
                        }{" "}
                        headline(s)
                      </p>
                    </div>
                    <div>
                      <label className={labelClass}>
                        Descriptions * (2–4; one per line; maximum 90 characters
                        each)
                      </label>
                      <textarea
                        rows={4}
                        value={googleSearchDescriptions}
                        onChange={(e) => {
                          setGoogleSearchDescriptions(e.target.value);
                          clearPreview();
                        }}
                        placeholder={
                          "Plan work, collaborate and deliver projects faster.\nTry the workspace built for growing teams."
                        }
                        className={inputClass}
                      />
                      <p className="mt-1 text-xs text-slate-500">
                        {
                          googleSearchDescriptions
                            .split("\n")
                            .filter((item) => item.trim()).length
                        }{" "}
                        description(s)
                      </p>
                    </div>
                    <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-800">
                      This creates a Responsive Search Ad draft under the Search
                      Ad Group. In the real integration, the backend maps the
                      headlines, descriptions and final URL into Google's
                      `AdGroupAd` / `ResponsiveSearchAd` resources.
                    </div>
                  </div>
                )}

                {googleCampaignType === "PERFORMANCE_MAX" && (
                  <div className="mt-5 space-y-4">
                    <div>
                      <label className={labelClass}>Final URL *</label>
                      <input
                        type="url"
                        value={pmaxFinalUrl}
                        onChange={(e) => {
                          setPmaxFinalUrl(e.target.value);
                          clearPreview();
                        }}
                        placeholder={
                          websiteUrl || "https://www.example.com/landing-page"
                        }
                        className={inputClass}
                      />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className={labelClass}>Business Name *</label>
                        <input
                          value={pmaxBusinessName}
                          onChange={(e) => {
                            setPmaxBusinessName(e.target.value);
                            clearPreview();
                          }}
                          maxLength={25}
                          placeholder="Your business name (max 25 characters)"
                          className={inputClass}
                        />
                      </div>
                      <div className="rounded-xl border border-slate-200 p-4">
                        <label className="flex items-start gap-3 text-sm font-semibold text-slate-800">
                          <input
                            type="checkbox"
                            checked={pmaxBrandGuidelinesEnabled}
                            onChange={(e) => {
                              setPmaxBrandGuidelinesEnabled(e.target.checked);
                              clearPreview();
                            }}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300"
                          />
                          Enable Google brand guidelines
                        </label>
                        <p className="mt-2 text-xs leading-5 text-slate-500">
                          {pmaxBrandGuidelinesEnabled
                            ? "Business Name and Logo are linked to the campaign. This setting is locked when the campaign is created."
                            : "Business Name and Logo are linked to each custom Asset Group. This setting is locked when the campaign is created."}
                        </p>
                      </div>
                    </div>
                    <div>
                      <label className={labelClass}>
                        Headlines * (minimum 3; one per line; maximum 30
                        characters each)
                      </label>
                      <textarea
                        rows={4}
                        value={pmaxHeadlines}
                        onChange={(e) => {
                          setPmaxHeadlines(e.target.value);
                          clearPreview();
                        }}
                        placeholder={
                          "Your first headline\nYour second headline\nYour third headline"
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        Long Headlines * (1–5; one per line; maximum 90
                        characters each)
                      </label>
                      <textarea
                        rows={2}
                        value={pmaxLongHeadline}
                        onChange={(e) => {
                          setPmaxLongHeadline(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        Descriptions * (2–5; at least one must be 60 characters
                        or fewer; maximum 90 characters each)
                      </label>
                      <textarea
                        rows={4}
                        value={pmaxDescriptions}
                        onChange={(e) => {
                          setPmaxDescriptions(e.target.value);
                          clearPreview();
                        }}
                        placeholder={"First description\nSecond description"}
                        className={inputClass}
                      />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className={labelClass}>
                          {pmaxBrandGuidelinesEnabled
                            ? "Campaign Logo *"
                            : "Asset Group Logo *"}
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setAssetLibraryOpen(true);
                            setAssetNotice(
                              "Choose a square brand logo and select PMax logo in the Asset Library.",
                            );
                          }}
                          className="mt-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-blue-700"
                        >
                          Choose Logo from Asset Library
                        </button>
                        <p className="mt-2 text-xs text-slate-500">
                          {
                            getAttachedGooglePmaxAssets(
                              GOOGLE_PMAX_REQUIREMENTS.LOGO,
                            ).length
                          }{" "}
                          logo asset(s) attached.{" "}
                          {pmaxBrandGuidelinesEnabled
                            ? "This logo will be linked at campaign level."
                            : "This logo will be linked to the Asset Group."}{" "}
                          Use an approved brand logo; AI image generation must
                          not invent your logo.
                        </p>
                      </div>
                      <div>
                        <label className={labelClass}>Landscape Image *</label>
                        <button
                          type="button"
                          onClick={() => {
                            setAssetLibraryOpen(true);
                            setAssetNotice(
                              "Choose an image and select PMax landscape in the Asset Library.",
                            );
                          }}
                          className="mt-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-blue-700"
                        >
                          Choose Landscape Image
                        </button>
                        <p className="mt-2 text-xs text-slate-500">
                          {
                            getAttachedGooglePmaxAssets(
                              GOOGLE_PMAX_REQUIREMENTS.LANDSCAPE,
                            ).length
                          }{" "}
                          landscape image(s) attached. Target ratio: 1.91:1.
                        </p>
                      </div>
                      <div>
                        <label className={labelClass}>Square Image *</label>
                        <button
                          type="button"
                          onClick={() => {
                            setAssetLibraryOpen(true);
                            setAssetNotice(
                              "Choose an image and select PMax square in the Asset Library.",
                            );
                          }}
                          className="mt-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-blue-700"
                        >
                          Choose Square Image
                        </button>
                        <p className="mt-2 text-xs text-slate-500">
                          {
                            getAttachedGooglePmaxAssets(
                              GOOGLE_PMAX_REQUIREMENTS.SQUARE,
                            ).length
                          }{" "}
                          square image(s) attached. Target ratio: 1:1.
                        </p>
                      </div>
                      <div>
                        <label className={labelClass}>
                          Portrait Image (optional)
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setAssetLibraryOpen(true);
                            setAssetNotice(
                              "Choose an image and select PMax portrait in the Asset Library.",
                            );
                          }}
                          className="mt-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-blue-700"
                        >
                          Choose Portrait Image
                        </button>
                        <p className="mt-2 text-xs text-slate-500">
                          {
                            getAttachedGooglePmaxAssets(
                              GOOGLE_PMAX_REQUIREMENTS.PORTRAIT,
                            ).length
                          }{" "}
                          portrait image(s) attached. Target ratio: 4:5.
                        </p>
                      </div>
                      <div>
                        <label className={labelClass}>
                          Landscape Logo (optional)
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setAssetLibraryOpen(true);
                            setAssetNotice(
                              "Choose a landscape logo and select PMax landscape logo in the Asset Library.",
                            );
                          }}
                          className="mt-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-blue-700"
                        >
                          Choose Landscape Logo
                        </button>
                        <p className="mt-2 text-xs text-slate-500">
                          {
                            getAttachedGooglePmaxAssets(
                              GOOGLE_PMAX_REQUIREMENTS.LANDSCAPE_LOGO,
                            ).length
                          }{" "}
                          landscape logo(s) attached. Target ratio: 4:1.{" "}
                          {pmaxBrandGuidelinesEnabled
                            ? "These are additional campaign-level brand assets (maximum four additional assets across logo types)."
                            : "These are optional Asset Group assets."}
                        </p>
                      </div>
                      <div>
                        <label className={labelClass}>
                          YouTube Video IDs (optional; one per line)
                        </label>
                        <textarea
                          rows={2}
                          value={pmaxYoutubeVideoIds}
                          onChange={(e) => {
                            setPmaxYoutubeVideoIds(e.target.value);
                            clearPreview();
                          }}
                          placeholder="YouTube video ID"
                          className={inputClass}
                        />
                        <p className="mt-1 text-xs text-slate-500">
                          Use an existing YouTube-hosted video of at least 10
                          seconds. A private Asset Library MP4 is not a YouTube
                          video asset.
                        </p>
                      </div>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className={labelClass}>
                          Search Themes (optional; one per line)
                        </label>
                        <textarea
                          rows={3}
                          value={pmaxSearchThemes}
                          onChange={(e) => {
                            setPmaxSearchThemes(e.target.value);
                            clearPreview();
                          }}
                          placeholder={
                            "running shoes\ncomfortable walking shoes"
                          }
                          className={inputClass}
                        />
                        <p className="mt-1 text-xs text-slate-500">
                          Maps to AssetGroupSignal.search_theme. These are
                          signals, not keyword targeting.
                        </p>
                      </div>
                      <div>
                        <label className={labelClass}>
                          Audience Resource Names (optional)
                        </label>
                        <Autocomplete
                          multiple
                          options={googleAudienceOptions}
                          value={googleAudienceOptions.filter((option) => pmaxAudienceResourceNames.split(/[\n,]+/).map((value) => value.trim()).includes(getGoogleLookupResourceName(option)))}
                          loading={googleAudienceLoading}
                          getOptionLabel={(option) => `${getGoogleLookupLabel(option)}${option.description ? ` — ${option.description}` : ""}`}
                          isOptionEqualToValue={(option, value) => getGoogleLookupResourceName(option) === getGoogleLookupResourceName(value)}
                          onChange={(_, options) => {
                            setPmaxAudienceResourceNames(options.map((option) => getGoogleLookupResourceName(option)).filter(Boolean).join("\n"));
                            clearPreview();
                          }}
                          renderInput={(params) => <TextField {...params} size="small" placeholder="Search customer Audiences" />}
                        />
                        {googleAudienceError && <p className="mt-2 text-xs text-red-600">{googleAudienceError}</p>}
                        {googleAudienceLoading && <p className="mt-2 text-xs text-slate-500">Loading Google Audiences...</p>}
                        <p className="mt-1 text-xs text-slate-500">
                          Maps to AssetGroupSignal.audience. Use a customers /
                          audiences resource name; create the reusable Audience
                          resource first.
                        </p>
                      </div>
                    </div>
                    <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-800">
                      A non-retail Performance Max Asset Group uses linked
                      assets. In production, upload assets first and link the
                      required asset types to the Asset Group in the appropriate
                      mutate workflow. Search themes and audience signals are
                      optional signals, not hard targeting restrictions.
                    </div>
                  </div>
                )}

                {googleCampaignType === "DISPLAY" && (
                  <div className="mt-5 space-y-4">
                    <div>
                      <label className={labelClass}>Final URL *</label>
                      <input
                        type="url"
                        value={googleDisplayFinalUrl}
                        onChange={(e) => {
                          setGoogleDisplayFinalUrl(e.target.value);
                          clearPreview();
                        }}
                        placeholder={
                          websiteUrl || "https://www.example.com/landing-page"
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        Headlines * (1–5; max 30 characters each)
                      </label>
                      <textarea
                        rows={3}
                        value={googleDisplayHeadlines}
                        onChange={(e) => {
                          setGoogleDisplayHeadlines(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        Long Headline * (max 90 characters)
                      </label>
                      <input
                        value={googleDisplayLongHeadline}
                        onChange={(e) => {
                          setGoogleDisplayLongHeadline(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        Descriptions * (1–5; max 90 characters each)
                      </label>
                      <textarea
                        rows={3}
                        value={googleDisplayDescriptions}
                        onChange={(e) => {
                          setGoogleDisplayDescriptions(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        Business Name * (max 25 characters)
                      </label>
                      <input
                        value={googleDisplayBusinessName}
                        onChange={(e) => {
                          setGoogleDisplayBusinessName(e.target.value);
                          clearPreview();
                        }}
                        placeholder={businessName}
                        className={inputClass}
                      />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {/* <div>
                        <label className={labelClass}>
                          Landscape Image URL * (1.91:1; min 600×314)
                        </label>
                        <input
                          type="url"
                          value={googleDisplayImageUrl}
                          onChange={(e) => {
                            setGoogleDisplayImageUrl(e.target.value);
                            clearPreview();
                          }}
                          className={inputClass}
                        />
                      </div> */}
                      <div className="mt-3 space-y-2">
                        <label className={labelClass}>
                          Upload Landscape Image to Google Ads
                        </label>

                        <input
                          type="file"
                          accept="image/jpeg,image/png"
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            setGoogleDisplayLandscapeFile(file);
                            setGoogleDisplayLandscapeAssetResourceName("");
                            clearPreview();
                          }}
                          className={inputClass}
                        />

                        <button
                          type="button"
                          disabled={
                            !googleDisplayLandscapeFile ||
                            googleDisplayAssetUploading !== null
                          }
                          onClick={() =>
                            void uploadGoogleDisplayImage(
                              "LANDSCAPE",
                              googleDisplayLandscapeFile,
                            )
                          }
                          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          {googleDisplayAssetUploading === "LANDSCAPE"
                            ? "Uploading..."
                            : "Upload Landscape Image"}
                        </button>

                        {googleDisplayLandscapeAssetResourceName && (
                          <p className="break-all text-xs text-green-700">
                            Uploaded: {googleDisplayLandscapeAssetResourceName}
                          </p>
                        )}
                      </div>
                      {/* <div>
                        <label className={labelClass}>
                          Square Image URL * (1:1; min 300×300)
                        </label>
                        <input
                          type="url"
                          value={googleDisplaySquareImageUrl}
                          onChange={(e) => {
                            setGoogleDisplaySquareImageUrl(e.target.value);
                            clearPreview();
                          }}
                          className={inputClass}
                        />
                      </div> */}
                      <div className="mt-3 space-y-2">
                        <label className={labelClass}>
                          Upload Square Image to Google Ads
                        </label>

                        <input
                          type="file"
                          accept="image/jpeg,image/png"
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            setGoogleDisplaySquareFile(file);
                            setGoogleDisplaySquareAssetResourceName("");
                            clearPreview();
                          }}
                          className={inputClass}
                        />

                        <button
                          type="button"
                          disabled={
                            !googleDisplaySquareFile ||
                            googleDisplayAssetUploading !== null
                          }
                          onClick={() =>
                            void uploadGoogleDisplayImage(
                              "SQUARE",
                              googleDisplaySquareFile,
                            )
                          }
                          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          {googleDisplayAssetUploading === "SQUARE"
                            ? "Uploading..."
                            : "Upload Square Image"}
                        </button>

                        {googleDisplaySquareAssetResourceName && (
                          <p className="break-all text-xs text-green-700">
                            Uploaded: {googleDisplaySquareAssetResourceName}
                          </p>
                        )}
                      </div>

                      {googleDisplayAssetUploadError && (
                        <p className="text-xs text-red-600">
                          {googleDisplayAssetUploadError}
                        </p>
                      )}
                    </div>
                    <p className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-800">
                      Responsive Display Ad requirements: landscape + square
                      image, short headlines, long headline, descriptions and
                      business name. Image dimensions/ratios must be verified
                      from uploaded media metadata by the production backend.
                    </p>
                  </div>
                )}

                {googleCampaignType === "DEMAND_GEN" && (
                  <div className="mt-5 space-y-4">
                    <div>
                      <label className={labelClass}>
                        Demand Gen Ad Format *
                      </label>
                      <select
                        value={googleDemandGenFormat}
                        onChange={(e) => {
                          setGoogleDemandGenFormat(
                            e.target.value as typeof googleDemandGenFormat,
                          );
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        <option value="MULTI_ASSET">
                          Multi-asset image ad
                        </option>
                        <option value="VIDEO_RESPONSIVE">
                          Responsive video ad
                        </option>
                        <option value="CAROUSEL">Carousel ad</option>
                        <option value="PRODUCT_FEED">Product feed ad</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Final URL *</label>
                      <input
                        type="url"
                        value={googleDisplayFinalUrl}
                        onChange={(e) => {
                          setGoogleDisplayFinalUrl(e.target.value);
                          clearPreview();
                        }}
                        placeholder={
                          websiteUrl || "https://www.example.com/landing-page"
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Business Name *</label>
                      <input
                        value={googleDisplayBusinessName}
                        onChange={(e) => {
                          setGoogleDisplayBusinessName(e.target.value);
                          clearPreview();
                        }}
                        placeholder={businessName}
                        className={inputClass}
                      />
                    </div>
                    {googleDemandGenFormat === "MULTI_ASSET" && (
                      <>
                        <div>
                          <label className={labelClass}>Headlines *</label>
                          <textarea
                            rows={3}
                            value={googleDisplayHeadlines}
                            onChange={(e) => {
                              setGoogleDisplayHeadlines(e.target.value);
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Descriptions *</label>
                          <textarea
                            rows={3}
                            value={googleDisplayDescriptions}
                            onChange={(e) => {
                              setGoogleDisplayDescriptions(e.target.value);
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Image URL *</label>
                          <input
                            type="url"
                            value={googleDisplayImageUrl}
                            onChange={(e) => {
                              setGoogleDisplayImageUrl(e.target.value);
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                        </div>
                      </>
                    )}
                    {googleDemandGenFormat === "VIDEO_RESPONSIVE" && (
                      <>
                        <div>
                          <label className={labelClass}>
                            YouTube Video IDs * (one per line)
                          </label>
                          <textarea
                            rows={2}
                            value={googleDemandGenVideoIds}
                            onChange={(e) => {
                              setGoogleDemandGenVideoIds(e.target.value);
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>
                            Logo Image URL * (v24+)
                          </label>
                          <input
                            type="url"
                            value={googleDemandGenLogoUrl}
                            onChange={(e) => {
                              setGoogleDemandGenLogoUrl(e.target.value);
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Video Headlines *</label>
                          <textarea
                            rows={3}
                            value={googleDisplayHeadlines}
                            onChange={(e) => {
                              setGoogleDisplayHeadlines(e.target.value);
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Video Descriptions *</label>
                          <textarea
                            rows={3}
                            value={googleDisplayDescriptions}
                            onChange={(e) => {
                              setGoogleDisplayDescriptions(e.target.value);
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                        </div>
                      </>
                    )}
                    {googleDemandGenFormat === "PRODUCT_FEED" && (
                      <>
                        <div>
                          <label className={labelClass}>
                            Linked Merchant Center Account *
                          </label>
                          <select
                            value={googleMerchantCenterId}
                            onChange={(e) => {
                              setGoogleMerchantCenterId(e.target.value);
                              clearPreview();
                            }}
                            disabled={
                              googleMerchantCenterLoading ||
                              googleMerchantCenterOptions.length === 0
                            }
                            className={inputClass}
                          >
                            <option value="">
                              {googleMerchantCenterLoading
                                ? "Loading linked accounts..."
                                : googleMerchantCenterOptions.length > 0
                                  ? "Select a linked Merchant Center account"
                                  : "No linked Merchant Center accounts"}
                            </option>
                            {googleMerchantCenterOptions.map((option) => {
                              const merchantCenterId = getGoogleMerchantCenterId(option);
                              if (!merchantCenterId) return null;
                              return (
                                <option key={merchantCenterId} value={merchantCenterId}>
                                  {getGoogleLookupLabel(option) || `Merchant Center ${merchantCenterId}`} ({merchantCenterId})
                                </option>
                              );
                            })}
                          </select>
                          {googleMerchantCenterLoading && (
                            <p className="mt-2 text-xs text-slate-500">
                              Loading Merchant Center accounts linked to the selected Google Ads customer...
                            </p>
                          )}
                          {googleMerchantCenterError && (
                            <p className="mt-2 text-xs text-red-600">
                              {googleMerchantCenterError}
                            </p>
                          )}
                          {!googleMerchantCenterLoading &&
                            !googleMerchantCenterError &&
                            googleMerchantCenterOptions.length === 0 && (
                              <p className="mt-2 text-xs text-slate-500">
                                No Merchant Center account is linked to this Google Ads customer. Link a Merchant Center account before creating this campaign type.
                              </p>
                            )}
                        </div>
                        <div>
                          <label className={labelClass}>
                            Feed Label (optional)
                          </label>
                          <input
                            value={googleShoppingFeedLabel}
                            onChange={(e) => {
                              setGoogleShoppingFeedLabel(e.target.value);
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>
                            Product Ad Headline *
                          </label>
                          <input
                            value={googleDemandGenProductHeadline}
                            onChange={(e) => {
                              setGoogleDemandGenProductHeadline(e.target.value);
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>
                            Product Ad Description *
                          </label>
                          <input
                            value={googleDemandGenProductDescription}
                            onChange={(e) => {
                              setGoogleDemandGenProductDescription(
                                e.target.value,
                              );
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>
                            Square Logo URL * (min 128×128)
                          </label>
                          <input
                            type="url"
                            value={googleDemandGenProductLogoUrl}
                            onChange={(e) => {
                              setGoogleDemandGenProductLogoUrl(e.target.value);
                              clearPreview();
                            }}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>
                            Product Listing Selection
                          </label>
                          <select
                            value={googleDemandGenProductGroupMode}
                            onChange={(e) => {
                              setGoogleDemandGenProductGroupMode(
                                e.target.value as
                                | "ALL_PRODUCTS"
                                | "SELECTED_PRODUCTS",
                              );
                              clearPreview();
                            }}
                            className={inputClass}
                          >
                            <option value="ALL_PRODUCTS">All products</option>
                            <option value="SELECTED_PRODUCTS">
                              Selected product groups (backend listing tree
                              required)
                            </option>
                          </select>
                        </div>
                        <p className="sm:col-span-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                          Requires Merchant Center linked to Google Ads. Product
                          feed and listing-group criteria are managed separately
                          from the creative.
                        </p>
                      </>
                    )}
                    {googleDemandGenFormat === "CAROUSEL" && (
                      <>
                        <div>
                          <label className={labelClass}>Carousel Headline *</label>
                          <input
                            value={googleDisplayHeadlines
                              .split("\n")
                              .map((item) => item.trim())
                              .find(Boolean) ?? ""}
                            onChange={(e) => setGoogleDisplayHeadlines(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Carousel Description *</label>
                          <input
                            value={googleDisplayDescriptions
                              .split("\n")
                              .map((item) => item.trim())
                              .find(Boolean) ?? ""}
                            onChange={(e) => setGoogleDisplayDescriptions(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>
                            Carousel Cards * (2–10; one per line: headline | image
                            URL | final URL)
                          </label>
                          <textarea
                            rows={5}
                            value={googleDemandGenCarouselCards}
                            onChange={(e) => {
                              setGoogleDemandGenCarouselCards(e.target.value);
                              clearPreview();
                            }}
                            placeholder={
                              "Explore products | https://cdn.example.com/card1.jpg | https://example.com/product1"
                            }
                            className={inputClass}
                          />
                        </div>
                      </>
                    )}
                    <p className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-800">
                      Demand Gen uses dedicated API ad resources:
                      DemandGenMultiAssetAdInfo, DemandGenVideoResponsiveAdInfo
                      or DemandGenCarouselAdInfo. These are not Responsive
                      Display Ads. Video ad assets and logos must be
                      uploaded/linked as Google Asset resources.
                    </p>
                  </div>
                )}

                {googleCampaignType === "APP" && (
                  <div className="mt-5 space-y-4">
                    <div>
                      <label className={labelClass}>
                        App Ad Headlines * (one per line)
                      </label>
                      <textarea
                        rows={3}
                        value={googleAppHeadlines}
                        onChange={(e) => {
                          setGoogleAppHeadlines(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        App Ad Descriptions * (one per line)
                      </label>
                      <textarea
                        rows={3}
                        value={googleAppDescriptions}
                        onChange={(e) => {
                          setGoogleAppDescriptions(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        Image Asset URLs (one per line)
                      </label>
                      <textarea
                        rows={3}
                        value={googleAppImageUrls}
                        onChange={(e) => {
                          setGoogleAppImageUrls(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        YouTube Video IDs (optional; one per line)
                      </label>
                      <textarea
                        rows={2}
                        value={googleAppYoutubeVideoIds}
                        onChange={(e) => {
                          setGoogleAppYoutubeVideoIds(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      />
                    </div>
                    {googleAppSubtype === "APP_CAMPAIGN_FOR_ENGAGEMENT" && (
                      <>
                        <div>
                          <label className={labelClass}>
                            Eligible App-User Audience Resource *
                          </label>
                          <Autocomplete
                            options={googleAudienceOptions}
                            value={googleAudienceOptions.find((option) => getGoogleLookupResourceName(option) === googleAppEngagementAudienceResource) ?? null}
                            loading={googleAudienceLoading}
                            getOptionLabel={(option) => getGoogleLookupLabel(option)}
                            isOptionEqualToValue={(option, value) => getGoogleLookupResourceName(option) === getGoogleLookupResourceName(value)}
                            onChange={(_, option) => {
                              setGoogleAppEngagementAudienceResource(option ? getGoogleLookupResourceName(option) : "");
                              clearPreview();
                            }}
                            renderInput={(params) => <TextField {...params} size="small" placeholder="Select an eligible Google Audience" />}
                          />
                          {googleAudienceError && <p className="mt-2 text-xs text-red-600">{googleAudienceError}</p>}
                        </div>
                        <div>
                          <label className={labelClass}>
                            Selective Conversion Action Resources * (one per
                            line)
                          </label>
                          <Autocomplete
                            multiple
                            options={googleConversionActionOptions}
                            value={googleConversionActionOptions.filter((option) => googleAppSelectiveConversionActions.split(/[\n,]+/).map((value) => value.trim()).includes(getGoogleLookupResourceName(option)))}
                            loading={googleConversionActionLoading}
                            getOptionLabel={(option) => `${getGoogleLookupLabel(option)}${option.category ? ` · ${option.category}` : ""}${option.primaryForGoal === false ? " · Secondary" : ""}`}
                            isOptionEqualToValue={(option, value) => getGoogleLookupResourceName(option) === getGoogleLookupResourceName(value)}
                            onChange={(_, options) => {
                              setGoogleAppSelectiveConversionActions(options.map((option) => getGoogleLookupResourceName(option)).filter(Boolean).join("\n"));
                              clearPreview();
                            }}
                            renderInput={(params) => <TextField {...params} size="small" placeholder="Select conversion actions" />}
                          />
                          {googleConversionActionLoading && <p className="mt-2 text-xs text-slate-500">Loading conversion actions...</p>}
                          {googleConversionActionError && <p className="mt-2 text-xs text-red-600">{googleConversionActionError}</p>}
                        </div>
                      </>
                    )}
                    <p className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-800">
                      Google maps the selected subtype to AppAdInfo,
                      AppEngagementAdInfo or AppPreRegistrationAdInfo.
                      Engagement requires an eligible UserList criterion and
                      selective-optimization conversion actions. Media must
                      exist as Google Asset resources before linking. The legacy
                      UI-only App Campaign installs workflow is distinct from
                      API-supported current App campaign subtypes.
                    </p>
                  </div>
                )}

                {["SHOPPING", "HOTEL", "APP"].includes(googleCampaignType) && (
                  <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-600">
                    {googleCampaignType === "SHOPPING" &&
                      "Shopping ads are primarily built from the linked Merchant Center product feed. Product titles, images, prices and landing pages are managed in Merchant Center rather than through a standard manual ad creative form."}
                    {googleCampaignType === "HOTEL" &&
                      "Hotel campaigns use Hotel Center property, availability and price data. They do not use a standard manually authored text/image ad creative in this wizard."}
                    {googleCampaignType === "APP" &&
                      "App campaign creatives use subtype-specific AppAdInfo, AppEngagementAdInfo or AppPreRegistrationAdInfo. Add the text and existing media assets below."}
                  </div>
                )}
              </div>
            )}

            {selectedPlatforms.includes("metaAds") && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-slate-900">
                      Meta Ads — Ad Creative
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      The creative is created separately and then referenced by
                      the Meta Ad resource.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAssetLibraryOpen(true);
                      setAssetNotice("");
                    }}
                    className="rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                  >
                    Open Asset Library
                  </button>
                </div>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>Creative Format *</label>
                    {metaCatalogCreativeEnabled ? (
                      <div className={`${inputClass} flex items-center bg-blue-50 font-semibold text-blue-800`}>
                        Dynamic Product Catalog Template
                      </div>
                    ) : templateMetaFormatLocked ? (
                      <select value={metaCreativeFormat} disabled className={inputClass}>
                        {prefill.metaSupportedCreativeFormats.map((format) => (
                          <option key={format} value={format}>
                            {format === "SINGLE_IMAGE" ? "Single image" : format.replace(/_/g, " ")}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <select
                        value={metaCreativeFormat}
                        onChange={(e) => {
                          setMetaCreativeFormat(
                            e.target.value as typeof metaCreativeFormat,
                          );
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        <option value="SINGLE_IMAGE">Single image</option>
                        <option value="SINGLE_VIDEO">Single video</option>
                        <option value="CAROUSEL">
                          Carousel (2–5 ordered cards)
                        </option>
                      </select>
                    )}
                    {templateMetaFormatLocked && prefill.metaPreviewOnlyCreativeFormats.length > 0 && (
                      <p className="mt-1 text-xs leading-5 text-amber-700">
                        This template is launch-enabled for Single Image only. {prefill.metaPreviewOnlyCreativeFormats.map((format) => format.replace(/_/g, " ")).join(" and ")} remain preview-only.
                      </p>
                    )}
                  </div>
                  <div>
                    <label className={labelClass}>Destination Type *</label>
                    <select
                      value={metaCatalogCreativeEnabled ? "WEBSITE" : metaDestinationType}
                      disabled={metaCatalogCreativeEnabled || templateMetaLaunchEnabled}
                      onChange={(e) => {
                        const nextDestination = e.target.value as typeof metaDestinationType;
                        setMetaDestinationType(nextDestination);
                        if (nextDestination === "MESSAGING") setMetaPlacementMode("AUTOMATIC");
                        if (nextDestination === "APP") {
                          // App Install is a destination-specific Meta flow.
                          setObjective("APP_PROMOTION");
                          setGoogleMarketingObjective(googleObjectiveFromShared["APP_PROMOTION"]);
                          setMetaOptimizationGoal("APP_INSTALLS");
                          setMetaBillingEvent("IMPRESSIONS");
                          setMetaPlacementMode("AUTOMATIC");
                          setMetaCallToAction("INSTALL_MOBILE_APP");
                        } else if (metaCallToAction === "INSTALL_MOBILE_APP") {
                          setMetaCallToAction("LEARN_MORE");
                        }
                        if (nextDestination === "INSTANT_FORM") {
                          setMetaCallToAction((current) =>
                            ["APPLY_NOW", "DOWNLOAD", "GET_QUOTE", "LEARN_MORE", "SIGN_UP", "SUBSCRIBE"].includes(current)
                              ? current
                              : "LEARN_MORE",
                          );
                        }
                        clearPreview();
                      }}
                      className={inputClass}
                    >
                      <option value="WEBSITE">Website</option>
                      <option value="INSTANT_FORM">
                        Instant Form (existing form)
                      </option>
                      <option value="MESSAGING">
                        Messaging (connected destination)
                      </option>
                      <option value="APP">
                        Mobile App (App Install)
                      </option>
                    </select>
                    {templateMetaLaunchEnabled && (
                      <p className="mt-1 text-xs leading-5 text-slate-500">
                        This destination is part of the selected template&apos;s validated Meta launch plan and cannot be changed here.
                      </p>
                    )}
                  </div>
                  {metaCreativeFormat === "CAROUSEL" && (
                    <p className="sm:col-span-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-800">
                      Add 2–5 private JPEG or PNG images from the Asset Library. Use the arrows to set exact card order. Each card keeps its own image and headline; all cards use the Website destination below.
                    </p>
                  )}
                  {metaDestinationType === "APP" && (
                    <p className="sm:col-span-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-800">
                      App Install uses the selected Meta App and its Google Play or Apple App Store listing. AdSyntra sends mobile-only targeting for the selected operating system, uses the native Install Mobile App call to action, and keeps the created resources paused.
                    </p>
                  )}
                  <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold text-slate-900">
                          Product Catalog & Product Set
                        </h4>
                        <p className="mt-1 text-xs leading-5 text-slate-600">
                          Discover catalogs available to the selected Meta Ad Account and the Product Sets inside each catalog.
                        </p>
                      </div>
                      <label className="flex items-center gap-2 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-800">
                        <input
                          type="checkbox"
                          checked={metaCatalogCreativeEnabled}
                          disabled={!metaCatalogId || !metaProductSetId}
                          onChange={(event) => {
                            const enabled = event.target.checked;
                            setMetaCatalogCreativeEnabled(enabled);
                            if (enabled) {
                              setObjective("SALES");
                              setGoogleMarketingObjective(googleObjectiveFromShared["SALES"]);
                              setMetaDestinationType("WEBSITE");
                              setMetaOptimizationGoal("LINK_CLICKS");
                              setMetaBillingEvent("LINK_CLICKS");
                              setMetaPlacementMode("AUTOMATIC");
                              setMetaCallToAction("SHOP_NOW");
                            }
                            clearPreview();
                          }}
                          className="h-4 w-4"
                        />
                        Use for Dynamic Product Ads
                      </label>
                    </div>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className={labelClass}>Meta Product Catalog {metaCatalogCreativeEnabled ? "*" : ""}</label>
                        <select
                          value={metaCatalogId}
                          onChange={(event) => {
                            setMetaCatalogCreativeEnabled(false);
                            setMetaCatalogId(event.target.value);
                            setMetaProductSetId("");
                            clearPreview();
                          }}
                          disabled={!connections.metaAds.selectedAccountId || metaCatalogLoading || metaCatalogOptions.length === 0}
                          className={inputClass}
                        >
                          <option value="">
                            {metaCatalogLoading
                              ? "Loading available catalogs..."
                              : !connections.metaAds.selectedAccountId
                                ? "Select a Meta Ad Account first"
                                : metaCatalogOptions.length > 0
                                  ? "Select a product catalog"
                                  : "No accessible catalogs found"}
                          </option>
                          {metaCatalogOptions.map((catalog) => (
                            <option key={catalog.id} value={catalog.id}>
                              {catalog.name} · {catalog.id}
                              {typeof catalog.productCount === "number" ? ` · ${catalog.productCount} products` : ""}
                            </option>
                          ))}
                        </select>
                        {metaCatalogLoading && (
                          <p className="mt-1 text-xs text-slate-500">Loading catalogs available through the selected account's Business relationships...</p>
                        )}
                        {metaCatalogError && <p className="mt-1 text-xs text-red-600">{metaCatalogError}</p>}
                        {!metaCatalogLoading && !metaCatalogError && connections.metaAds.selectedAccountId && metaCatalogOptions.length === 0 && (
                          <p className="mt-1 text-xs text-amber-700">No accessible catalog was returned. Check Business Manager access and the connected Meta permissions.</p>
                        )}
                      </div>
                      <div>
                        <label className={labelClass}>Product Set {metaCatalogCreativeEnabled ? "*" : ""}</label>
                        <select
                          value={metaProductSetId}
                          onChange={(event) => {
                            setMetaCatalogCreativeEnabled(false);
                            setMetaProductSetId(event.target.value);
                            clearPreview();
                          }}
                          disabled={!metaCatalogId || metaProductSetsLoading || metaProductSetOptions.length === 0}
                          className={inputClass}
                        >
                          <option value="">
                            {metaProductSetsLoading
                              ? "Loading Product Sets..."
                              : !metaCatalogId
                                ? "Select a catalog first"
                                : metaProductSetOptions.length > 0
                                  ? metaCatalogCreativeEnabled ? "Select a Product Set" : "Select a Product Set (optional)"
                                  : "No Product Sets found"}
                          </option>
                          {metaProductSetOptions.map((productSet) => (
                            <option key={productSet.id} value={productSet.id}>
                              {productSet.name} · {productSet.id}
                              {typeof productSet.productCount === "number" ? ` · ${productSet.productCount} products` : ""}
                            </option>
                          ))}
                        </select>
                        {metaProductSetsError && <p className="mt-1 text-xs text-red-600">{metaProductSetsError}</p>}
                        {metaCatalogId && !metaProductSetsLoading && !metaProductSetsError && metaProductSetOptions.length === 0 && (
                          <p className="mt-1 text-xs text-slate-500">This catalog has no Product Sets available to the selected account.</p>
                        )}
                      </div>
                    </div>
                    {metaCatalogWarnings.length > 0 && (
                      <div className="mt-3 space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                        {metaCatalogWarnings.slice(0, 3).map((warning, index) => (
                          <p key={`${index}-${warning}`}>{warning}</p>
                        ))}
                      </div>
                    )}
                    {(metaCatalogLookupTruncated || metaProductSetLookupTruncated) && (
                      <p className="mt-2 text-xs text-amber-700">Meta returned a large resource list. The displayed results are capped; refine access or catalog selection before using these resources.</p>
                    )}
                    {metaCatalogCreativeEnabled ? (
                      <div className="mt-3 space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-800">
                        <p>
                          Dynamic Product Ad is enabled. Meta supplies product images, names, prices and item URLs from the selected Catalog and Product Set. AdSyntra will not upload a manually selected image or video for this creative. The initial workflow uses Sales → Website → Link Clicks, Automatic placements and a fixed Shop Now CTA.
                        </p>
                        <p className="font-semibold">
                          Controlled live test: only this Meta-only Catalog workflow can use Live execution. Set META_CATALOG_LIVE_CREATION_ENABLED=true in the API environment and NEXT_PUBLIC_META_CATALOG_LIVE_CREATION_ENABLED=true in the frontend environment, then restart both servers. Successfully created Campaign, Ad Set, Creative and Ad resources are intended to start PAUSED.
                        </p>
                      </div>
                    ) : (
                      <p className="mt-3 text-xs leading-5 text-slate-500">
                        Catalog and Product Set discovery is account-scoped. Select both resources and enable Dynamic Product Ads to include them in the normalized campaign request.
                      </p>
                    )}
                  </div>
                  <div>
                    <label className={labelClass}>Facebook Page *</label>
                    <select
                      value={metaPageId}
                      onChange={(e) => {
                        const nextPageId = e.target.value;
                        const nextPage = metaPageOptions.find(
                          (page) => page.id === nextPageId,
                        );
                        setMetaPageId(nextPageId);
                        setMetaInstagramActorId(
                          nextPage?.instagram_business_account?.id ?? "",
                        );
                        clearPreview();
                      }}
                      disabled={metaPagesLoading || metaPageOptions.length === 0}
                      className={inputClass}
                    >
                      <option value="">
                        {metaPagesLoading
                          ? "Loading Facebook Pages..."
                          : metaPageOptions.length
                            ? "Select a Facebook Page"
                            : "No Facebook Pages loaded"}
                      </option>
                      {metaPageOptions.map((page) => {
                        const hasAdvertiseTask =
                          !page.tasks?.length || page.tasks.includes("ADVERTISE");
                        return (
                          <option
                            key={page.id}
                            value={page.id}
                            disabled={!hasAdvertiseTask}
                          >
                            {page.name || "Unnamed Facebook Page"} · {page.id}
                            {!hasAdvertiseTask ? " · No ADVERTISE task" : ""}
                          </option>
                        );
                      })}
                    </select>
                    <p className="mt-1 text-xs text-slate-500">
                      Pages are loaded from the connected Meta identity. Page IDs are stored automatically; they are not entered manually.
                    </p>
                    {metaPagesError && (
                      <div className="mt-2 space-y-1">
                        <p className="text-xs text-red-600">{metaPagesError}</p>
                        <button
                          type="button"
                          onClick={() => void refreshMetaPages()}
                          disabled={metaPagesLoading}
                          className="text-xs font-semibold text-blue-700 disabled:opacity-50"
                        >
                          Retry Page lookup
                        </button>
                      </div>
                    )}
                    {selectedMetaPage && (
                      <p className="mt-2 text-xs text-slate-500">
                        Page tasks: {selectedMetaPage.tasks?.length
                          ? selectedMetaPage.tasks.join(", ")
                          : "Not returned by Meta"}
                      </p>
                    )}
                    {!metaPagesLoading &&
                      !metaPagesError &&
                      connections.metaAds.selectedAccountId &&
                      metaPageOptions.length === 0 && (
                        <p className="mt-2 text-xs text-amber-700">
                          No Facebook Pages were returned. Check that the connected Meta identity has access to a Page and the required Page permissions.
                        </p>
                      )}
                    {metaPagesNextCursor && (
                      <button
                        type="button"
                        onClick={() => void loadMoreMetaPages()}
                        disabled={metaPagesLoading}
                        className="mt-2 text-xs font-semibold text-blue-700 disabled:opacity-50"
                      >
                        {metaPagesLoading ? "Loading..." : "Load more Pages"}
                      </button>
                    )}
                  </div>
                  <div>
                    <label className={labelClass}>
                      Linked Instagram Professional Account (optional)
                    </label>
                    <select
                      value={metaInstagramActorId}
                      onChange={(e) => {
                        setMetaInstagramActorId(e.target.value);
                        clearPreview();
                      }}
                      disabled={!selectedMetaInstagram}
                      className={inputClass}
                    >
                      <option value="">Do not use Instagram identity</option>
                      {selectedMetaInstagram && (
                        <option value={selectedMetaInstagram.id}>
                          {selectedMetaInstagram.username
                            ? `@${selectedMetaInstagram.username}`
                            : "Linked Instagram professional account"} · {selectedMetaInstagram.id}
                        </option>
                      )}
                    </select>
                    <p className="mt-1 text-xs text-slate-500">
                      {selectedMetaInstagram
                        ? "This Instagram professional account is linked to the selected Facebook Page."
                        : metaPageId
                          ? "No linked Instagram professional account was returned for this Page."
                          : "Select a Facebook Page to check its linked Instagram account."}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelClass}>Primary Text *</label>
                    <textarea
                      rows={4}
                      value={metaPrimaryText}
                      onChange={(e) => {
                        setMetaPrimaryText(e.target.value);
                        clearPreview();
                      }}
                      placeholder="Write the main message users will see in the ad..."
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>{metaCatalogCreativeEnabled ? "Ad Headline Template *" : "Ad Headline *"}</label>
                    <input
                      value={metaAdHeadline}
                      onChange={(e) => {
                        setMetaAdHeadline(e.target.value);
                        clearPreview();
                      }}
                      placeholder="A short compelling headline"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>
                      Ad Description (optional)
                    </label>
                    <input
                      value={metaAdDescription}
                      onChange={(e) => {
                        setMetaAdDescription(e.target.value);
                        clearPreview();
                      }}
                      className={inputClass}
                    />
                  </div>
                  {metaDestinationType === "MESSAGING" ? (
                    <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-blue-800">
                      AdSyntra selects the native {metaMessagingType === "MESSENGER" ? "Send Message" : metaMessagingType === "INSTAGRAM_DIRECT" ? "Send Instagram Message" : "Send WhatsApp Message"} call to action for this destination.
                    </div>
                  ) : metaDestinationType === "APP" ? (
                    <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-blue-800">
                      Call to action: <strong>Install Mobile App</strong>. This is set by AdSyntra and cannot be changed for App Install campaigns.
                    </div>
                  ) : metaCatalogCreativeEnabled ? (
                    <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-blue-800">
                      Call to action: <strong>Shop Now</strong>. This is fixed for the initial Dynamic Product Ad workflow.
                    </div>
                  ) : (
                    <div>
                      <label className={labelClass}>Call to Action</label>
                      <select
                        value={metaCallToAction}
                        onChange={(e) => {
                          setMetaCallToAction(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        {metaDestinationType === "INSTANT_FORM" ? (
                          <>
                            <option value="APPLY_NOW">Apply Now</option>
                            <option value="DOWNLOAD">Download</option>
                            <option value="GET_QUOTE">Get Quote</option>
                            <option value="LEARN_MORE">Learn More</option>
                            <option value="SIGN_UP">Sign Up</option>
                            <option value="SUBSCRIBE">Subscribe</option>
                          </>
                        ) : (
                          <>
                            <option value="LEARN_MORE">Learn More</option>
                            <option value="SHOP_NOW">Shop Now</option>
                            <option value="SIGN_UP">Sign Up</option>
                            <option value="CONTACT_US">Contact Us</option>
                            <option value="GET_QUOTE">Get Quote</option>
                            <option value="DOWNLOAD">Download</option>
                          </>
                        )}
                      </select>
                    </div>
                  )}
                  {!metaCatalogCreativeEnabled && metaCreativeFormat === "SINGLE_IMAGE" && (
                    <div>
                      <label className={labelClass}>
                        Creative Image (Asset Library or HTTPS URL) *
                      </label>
                      <input
                        type="url"
                        value={metaCreativeImageUrl}
                        onChange={(e) => {
                          setMetaCreativeImageAssetId(null);
                          setMetaCreativeImageUrl(e.target.value);
                          clearPreview();
                        }}
                        placeholder="Optional when an Asset Library image is selected"
                        className={inputClass}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setAssetLibraryOpen(true);
                          setAssetNotice(
                            "Choose an image for the Meta creative.",
                          );
                        }}
                        className="mt-2 text-xs font-semibold text-blue-700"
                      >
                        Choose from Asset Library
                      </button>
                      {selectedMetaPrivateImageAsset && (
                        <p className="mt-2 text-xs font-medium text-emerald-700">
                          Selected Asset Library image: {selectedMetaPrivateImageAsset.name}
                        </p>
                      )}
                    </div>
                  )}
                  {!metaCatalogCreativeEnabled && metaCreativeFormat === "SINGLE_VIDEO" && (
                    <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <label className={labelClass}>AdSyntra Video Asset *</label>
                      <p className="mt-1 text-xs leading-5 text-slate-600">
                        Select one private MP4, MOV or WebM video from the Asset Library. AdSyntra uploads the file to the selected Meta Ad Account, waits for Meta processing, and uses the returned video ID and preferred thumbnail. This supports Website, Page-owned Instant Form, connected Messenger/Instagram Direct/WhatsApp destinations, and App Install. Do not paste a provider video ID or private storage URL here.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setAssetLibraryOpen(true);
                          setAssetNotice("Choose exactly one private video for the Meta Single Video creative.");
                        }}
                        className="mt-3 text-xs font-semibold text-blue-700"
                      >
                        Choose Video from Asset Library
                      </button>
                      <p className="mt-2 text-xs text-slate-500">
                        {selectedMetaPrivateVideoAsset
                          ? `Selected video: ${selectedMetaPrivateVideoAsset.name}`
                          : "No video selected. Choose one private video from the Asset Library."}
                      </p>
                    </div>
                  )}
                  {!metaCatalogCreativeEnabled && metaCreativeFormat === "CAROUSEL" && (
                    <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h4 className="text-sm font-semibold text-slate-900">Ordered Carousel Cards</h4>
                          <p className="mt-1 text-xs text-slate-600">Select 2–5 private images. Move cards to control their order before validation.</p>
                        </div>
                        <button type="button" onClick={() => {
                          setAssetLibraryOpen(true);
                          setAssetNotice("Choose a private JPEG or PNG image to add as a Meta Carousel card.");
                        }} className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50">
                          Add from Asset Library
                        </button>
                      </div>
                      {metaCarouselCardAssets.length === 0 ? (
                        <p className="mt-3 text-xs text-slate-500">No cards selected yet.</p>
                      ) : (
                        <ol className="mt-3 space-y-3">
                          {metaCarouselCardAssets.map((card, index) => {
                            const asset = assetLibrary.find((item) => item.id === card.assetId);
                            return (
                              <li key={card.assetId} className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3">
                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-blue-700">{index + 1}</span>
                                <div className="min-w-[180px] flex-1">
                                  <p className="text-xs font-semibold text-slate-800">{asset?.name ?? "Missing Asset Library image"}</p>
                                  <input value={card.headline} maxLength={100} onChange={(event) => updateMetaCarouselCardHeadline(card.assetId, event.target.value)} aria-label={`Carousel card ${index + 1} headline`} className="mt-1 w-full rounded-md border border-slate-200 px-2 py-1.5 text-xs" placeholder="Card headline" />
                                </div>
                                <div className="flex gap-1">
                                  <button type="button" disabled={index === 0} onClick={() => moveMetaCarouselCard(card.assetId, -1)} aria-label={`Move card ${index + 1} up`} className="rounded-md border border-slate-200 px-2 py-1 text-xs disabled:opacity-40">↑</button>
                                  <button type="button" disabled={index === metaCarouselCardAssets.length - 1} onClick={() => moveMetaCarouselCard(card.assetId, 1)} aria-label={`Move card ${index + 1} down`} className="rounded-md border border-slate-200 px-2 py-1 text-xs disabled:opacity-40">↓</button>
                                  <button type="button" onClick={() => removeMetaCarouselCard(card.assetId)} aria-label={`Remove card ${index + 1}`} className="rounded-md border border-red-200 px-2 py-1 text-xs text-red-700">Remove</button>
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      )}
                      <p className="mt-3 text-[11px] text-slate-500">{metaCarouselCardAssets.length}/5 cards · Card order is sent to Meta without automatic reorder.</p>
                    </div>
                  )}
                  {metaDestinationType === "WEBSITE" && (
                    <div>
                      <label className={labelClass}>
                        Website Destination URL *
                      </label>
                      <input
                        type="url"
                        value={metaDestinationUrl}
                        onChange={(e) => {
                          setMetaDestinationUrl(e.target.value);
                          clearPreview();
                        }}
                        placeholder={
                          websiteUrl || "https://example.com/landing-page"
                        }
                        className={inputClass}
                      />
                    </div>
                  )}
                  {metaDestinationType === "INSTANT_FORM" && (
                    <div>
                      <label className={labelClass}>
                        Facebook Instant Form *
                      </label>
                      <p className="mb-2 text-xs leading-5 text-slate-600">
                        Choose an active form owned by the selected Facebook Page. Instant Form ads open the form on Meta; a website destination URL is not required.
                      </p>

                      <select
                        value={metaInstantFormId}
                        disabled={
                          !metaPageId ||
                          metaInstantFormsLoading ||
                          metaInstantFormOptions.length === 0
                        }
                        onChange={(e) => {
                          setMetaInstantFormId(e.target.value);
                          clearPreview();
                        }}
                        className={inputClass}
                      >
                        <option value="">
                          {metaInstantFormsLoading
                            ? "Loading Instant Forms..."
                            : metaInstantFormOptions.length > 0
                              ? "Select an existing Instant Form"
                              : "No Instant Forms available"}
                        </option>

                        {metaInstantFormOptions.map((form) => (
                          <option
                            key={form.id}
                            value={form.id}
                            disabled={form.isArchived || form.isUnavailable}
                          >
                            {form.name} · {form.id}
                            {form.isArchived
                              ? " (Archived)"
                              : form.isUnavailable
                                ? ` (${form.status ?? "Unavailable"})`
                                : ""}
                          </option>
                        ))}
                      </select>

                      {metaInstantFormsLoading && (
                        <p className="mt-1 text-xs text-slate-500">
                          Loading forms belonging to the selected Facebook Page...
                        </p>
                      )}

                      {metaInstantFormsError && (
                        <p className="mt-1 text-xs text-red-600">
                          {metaInstantFormsError}
                        </p>
                      )}

                      {!metaInstantFormsLoading &&
                        !metaInstantFormsError &&
                        metaPageId &&
                        metaInstantFormOptions.length === 0 && (
                          <p className="mt-1 text-xs text-slate-500">
                            No Instant Forms were returned for this Facebook Page.
                            Check your Page permissions and Meta app access.
                          </p>
                        )}

                      {metaInstantFormsNextCursor && (
                        <Button
                          type="button"
                          size="small"
                          disabled={metaInstantFormsLoading}
                          onClick={loadMoreMetaInstantForms}
                          sx={{ mt: 1, textTransform: "none" }}
                        >
                          {metaInstantFormsLoading
                            ? "Loading..."
                            : "Load more forms"}
                        </Button>
                      )}

                      <p className="mt-1 text-xs text-slate-500">
                        Forms are loaded from the selected Facebook Page.
                        Archived or unavailable forms cannot be selected.
                      </p>
                    </div>
                  )}
                  {metaDestinationType === "MESSAGING" && (
                    <>
                      <div>
                        <label className={labelClass}>
                          Messaging Destination *
                        </label>

                        <select
                          value={metaMessagingType}
                          onChange={(e) => {
                            setMetaMessagingType(
                              e.target.value as MetaMessagingDestinationType,
                            );
                            setMetaMessagingDestinationId("");
                            clearPreview();
                          }}
                          className={inputClass}
                        >
                          <option value="MESSENGER">Messenger</option>
                          <option value="INSTAGRAM_DIRECT">
                            Instagram Direct
                          </option>
                          <option value="WHATSAPP">WhatsApp</option>
                        </select>
                      </div>

                      <div>
                        <label className={labelClass}>
                          Connected Messaging Identity *
                        </label>

                        <select
                          value={metaMessagingDestinationId}
                          disabled={
                            !metaPageId ||
                            metaMessagingDestinationsLoading ||
                            !metaMessagingDestinationOptions.some(
                              (destination) =>
                                destination.type === metaMessagingType &&
                                destination.isAvailable,
                            )
                          }
                          onChange={(e) => {
                            setMetaMessagingDestinationId(e.target.value);
                            clearPreview();
                          }}
                          className={inputClass}
                        >
                          <option value="">
                            {metaMessagingDestinationsLoading
                              ? "Loading messaging identities..."
                              : "Select a connected messaging identity"}
                          </option>

                          {metaMessagingDestinationOptions
                            .filter(
                              (destination) =>
                                destination.type === metaMessagingType,
                            )
                            .map((destination) => (
                              <option
                                key={`${destination.type}-${destination.id || "unavailable"}`}
                                value={destination.id}
                                disabled={!destination.isAvailable}
                              >
                                {destination.isAvailable
                                  ? `${destination.name} (${destination.id})`
                                  : `${destination.name} — unavailable`}
                              </option>
                            ))}
                        </select>

                        {metaMessagingDestinationsLoading && (
                          <p className="mt-1 text-xs text-slate-500">
                            Discovering identities connected to the selected Facebook Page...
                          </p>
                        )}

                        {metaMessagingDestinationsError && (
                          <p className="mt-1 text-xs text-red-600">
                            {metaMessagingDestinationsError}
                          </p>
                        )}

                        {!metaMessagingDestinationsLoading &&
                          !metaMessagingDestinationsError &&
                          !metaMessagingDestinationOptions.some(
                            (destination) =>
                              destination.type === metaMessagingType &&
                              destination.isAvailable,
                          ) && (
                            <p className="mt-1 text-xs text-amber-700">
                              {metaMessagingDestinationOptions.find(
                                (destination) =>
                                  destination.type === metaMessagingType,
                              )?.unavailableReason ||
                                "No eligible identity was returned for this messaging destination."}
                            </p>
                          )}

                        <p className="mt-1 text-xs text-slate-500">
                          Available identities are discovered from the selected Facebook Page.
                          Changing the Page requires selecting its messaging identity again.
                        </p>
                      </div>
                      {(objective !== "ENGAGEMENT" ||
                        effectiveMetaOptimizationGoal !== "CONVERSATIONS" ||
                        effectiveMetaBillingEvent !== "IMPRESSIONS" ||
                        metaPlacementMode !== "AUTOMATIC") && (
                          <p className="sm:col-span-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                            Messaging requires Meta Engagement, Conversations,
                            Impressions billing and Automatic placements. Update
                            the corresponding campaign and Ad Set settings before
                            continuing.
                          </p>
                        )}
                    </>
                  )}

                  {metaDestinationType === "APP" && (
                    <>
                      <div>
                        <label className={labelClass}>
                          Promoted Meta App *
                        </label>

                        <select
                          value={metaAppId}
                          disabled={
                            metaAdvertisableAppsLoading ||
                            metaAdvertisableApps.length === 0
                          }
                          onChange={(e) => {
                            setMetaAppId(e.target.value);
                            setMetaAppStorePlatform("");
                            setMetaAppStoreUrl("");
                            clearPreview();
                          }}
                          className={inputClass}
                        >
                          <option value="">
                            {metaAdvertisableAppsLoading
                              ? "Loading advertisable applications..."
                              : metaAdvertisableApps.length
                                ? "Select an advertisable Meta App"
                                : "No advertisable applications found"}
                          </option>

                          {metaAdvertisableApps.map((app) => (
                            <option key={app.id} value={app.id}>
                              {app.name} (App ID: {app.id})
                            </option>
                          ))}
                        </select>

                        {metaAdvertisableAppsLoading && (
                          <p className="mt-1 text-xs text-slate-500">
                            Loading applications for the selected Meta Ad Account...
                          </p>
                        )}

                        {metaAdvertisableAppsError && (
                          <div className="mt-2 rounded-lg border border-red-200 bg-red-50 p-3">
                            <p className="text-xs leading-5 text-red-700">
                              {metaAdvertisableAppsError}
                            </p>
                            <Button
                              type="button"
                              size="small"
                              onClick={() => {
                                const selectedAccountId = connections.metaAds.selectedAccountId;
                                if (!selectedAccountId) return;
                                setMetaAdvertisableAppsError("");
                                setMetaAdvertisableApps([]);
                                setMetaAdvertisableAppsNextCursor(null);
                                setMetaAdvertisableAppsLoading(true);
                                void requestMetaAdvertisableApplications(
                                  getToken,
                                  selectedAccountId,
                                ).then((result) => {
                                  if (
                                    metaAdvertisableAppsAccountIdRef.current !== selectedAccountId
                                  ) return;
                                  setMetaAdvertisableApps(result.applications ?? []);
                                  setMetaAdvertisableAppsNextCursor(
                                    result.pagination?.nextCursor ?? null,
                                  );
                                }).catch((error) => {
                                  if (
                                    metaAdvertisableAppsAccountIdRef.current === selectedAccountId
                                  ) {
                                    setMetaAdvertisableAppsError(
                                      error instanceof Error
                                        ? error.message
                                        : "Unable to reload Meta applications.",
                                    );
                                  }
                                }).finally(() => {
                                  if (
                                    metaAdvertisableAppsAccountIdRef.current === selectedAccountId
                                  ) {
                                    setMetaAdvertisableAppsLoading(false);
                                  }
                                });
                              }}
                              sx={{ mt: 1, textTransform: "none" }}
                            >
                              Retry application lookup
                            </Button>
                          </div>
                        )}

                        {!metaAdvertisableAppsLoading &&
                          !metaAdvertisableAppsError &&
                          metaAdvertisableApps.length === 0 && (
                            <p className="mt-1 text-xs text-amber-700">
                              No advertisable Apps were returned for this Ad Account.
                              Check your App and Ad Account permissions. Developer-mode
                              Apps require the connected identity to be an App admin.
                            </p>
                          )}

                        {metaAdvertisableAppsNextCursor && (
                          <Button
                            type="button"
                            size="small"
                            disabled={metaAdvertisableAppsLoading}
                            onClick={loadMoreMetaAdvertisableApps}
                            sx={{ mt: 1, textTransform: "none" }}
                          >
                            {metaAdvertisableAppsLoading
                              ? "Loading..."
                              : "Load more apps"}
                          </Button>
                        )}
                      </div>

                      <div>
                        <label className={labelClass}>
                          App Store Platform *
                        </label>
                        <select
                          value={metaAppStorePlatform}
                          onChange={(e) => {
                            setMetaAppStorePlatform(
                              e.target.value as MetaAppStorePlatform | "",
                            );
                            setMetaAppStoreUrl("");
                            clearPreview();
                          }}
                          className={inputClass}
                        >
                          <option value="">Select app platform</option>
                          <option value="ANDROID">Android — Google Play</option>
                          <option value="IOS">iOS — Apple App Store</option>
                        </select>
                        <p className="mt-1 text-xs text-slate-500">
                          Choose the platform where this selected Meta application is published.
                        </p>
                      </div>

                      <div>
                        <label className={labelClass}>
                          App Store / Play Store Listing URL *
                        </label>
                        <input
                          type="url"
                          value={metaAppStoreUrl}
                          disabled={!metaAppStorePlatform}
                          onChange={(e) => {
                            setMetaAppStoreUrl(e.target.value);
                            clearPreview();
                          }}
                          placeholder={
                            metaAppStorePlatform === "ANDROID"
                              ? "https://play.google.com/store/apps/details?id=com.example.app"
                              : metaAppStorePlatform === "IOS"
                                ? "https://apps.apple.com/app/name/id1234567890"
                                : "Select Android or iOS first"
                          }
                          className={inputClass}
                        />
                        {metaAppStoreUrl.trim() && !metaAppStoreIdentity.valid && (
                          <p className="mt-1 text-xs text-red-600">
                            {metaAppStoreIdentity.message}
                          </p>
                        )}
                        {metaAppStoreIdentity.valid && (
                          <p className="mt-1 text-xs text-emerald-700">
                            Store listing format recognized. Store ID: {metaAppStoreIdentity.storeListingId}. This is separate from Meta App ID {metaAppId || "—"}.
                          </p>
                        )}
                        {!metaAppStoreUrl.trim() && (
                          <p className="mt-1 text-xs text-slate-500">
                            {metaAppStorePlatform === "ANDROID"
                              ? "Use the public Google Play app details URL; its id parameter must contain the Android package name."
                              : metaAppStorePlatform === "IOS"
                                ? "Use the public Apple App Store listing URL containing its numeric /id… segment."
                                : "Select the app platform to see the required store URL format."}
                          </p>
                        )}
                      </div>

                      {metaAdvertisableApps.find(
                        (app) => app.id === metaAppId,
                      )?.advertisableAppEvents.length ? (
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <p className="text-xs font-semibold text-slate-700">
                            Available advertising events
                          </p>

                          <p className="mt-1 text-xs leading-5 text-slate-600">
                            {metaAdvertisableApps
                              .find((app) => app.id === metaAppId)
                              ?.advertisableAppEvents.join(", ")}
                          </p>
                        </div>
                      ) : null}
                    </>
                  )}
                </div>
                <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                  <strong className="text-slate-800">Current execution scope:</strong>{" "}
                  Single Image and Single Video with Website, a Page-owned
                  Instant Form, Messenger, Instagram Direct, WhatsApp, or App
                  Install. App Install requires App Promotion, APP_INSTALLS,
                  Impressions billing, a selected advertisable Meta App, a
                  matching Google Play / Apple App Store listing, mobile-only
                  targeting and the native Install Mobile App CTA. Messaging
                  requires Engagement, Conversations and Automatic placements.
                  Carousel remains unavailable. Some identity and destination
                  requirements remain account- and API-version-dependent.
                </p>
              </div>
            )}
          </section>
        </>
      )}

      {step === 5 && (
        <section className="mt-8 space-y-6">
          <div>
            <h2 className="text-xl font-bold">Review your unified campaign</h2>
            <p className="mt-1 text-sm text-slate-500">
              Review each provider independently before preparing the combined
              request.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="font-bold">Shared Campaign Brief</h3>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {[
                ["Business", businessName],
                ["Campaign", campaignName],
                ["Website", websiteUrl || "Not provided"],
                ["Objective", selectedObjective?.label || "Not selected"],
                [
                  "Platforms",
                  selectedPlatforms
                    .map((item) =>
                      item === "googleAds" ? "Google Ads" : "Meta Ads",
                    )
                    .join(" + "),
                ],
                ["Description", description || "Not provided"],
              ].map(([label, value]) => (
                <div key={label}>
                  <p className="text-xs font-medium uppercase text-slate-400">
                    {label}
                  </p>
                  <p className="mt-1 break-words text-sm font-semibold text-slate-800">
                    {value}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-6">
            <h3 className="text-lg font-bold text-slate-900">
              Budget & Bidding API Workflow
            </h3>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              Budget and bidding are first-class API resources/settings—not just
              form values. The following provider-specific operations are
              included in this request plan.
            </p>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              {selectedPlatforms.includes("googleAds") && (
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="font-semibold text-slate-900">Google Ads</p>
                  <p className="mt-2 text-sm text-slate-700">
                    <strong>Budget resource:</strong> CampaignBudget
                  </p>
                  <p className="text-sm text-slate-700">
                    <strong>Operation:</strong>{" "}
                    CampaignBudgetService.MutateCampaignBudgets
                  </p>
                  <p className="text-sm text-slate-700">
                    <strong>Period:</strong>{" "}
                    {effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL"
                      ? "CUSTOM_PERIOD / total_amount_micros"
                      : "DAILY / amount_micros"}
                  </p>
                  <p className="text-sm text-slate-700">
                    <strong>Amount:</strong>{" "}
                    {effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL"
                      ? googleCampaignTotalBudget
                      : googleDailyBudget}{" "}
                    {selectedCurrency(connections.googleAds)}
                  </p>
                  <p className="mt-2 text-sm text-slate-700">
                    <strong>Bidding resource:</strong>{" "}
                    {effectiveGoogleBiddingScope === "PORTFOLIO"
                      ? "BiddingStrategy (portfolio)"
                      : "Campaign.campaign_bidding_strategy (standard)"}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Create/resolve budget → attach its resource name to Campaign
                    → create the remaining child resources. Update the existing
                    CampaignBudget when changing budget amounts; avoid replacing
                    it without considering spend history.
                  </p>
                </div>
              )}
              {selectedPlatforms.includes("metaAds") && (
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="font-semibold text-slate-900">Meta Ads</p>
                  <p className="mt-2 text-sm text-slate-700">
                    <strong>Budget owner:</strong>{" "}
                    {metaBudgetLevel === "CAMPAIGN"
                      ? "Campaign (CBO)"
                      : "Ad Set (ABO)"}
                  </p>
                  <p className="text-sm text-slate-700">
                    <strong>Budget field:</strong>{" "}
                    {metaBudgetMode === "DAILY"
                      ? "daily_budget"
                      : "lifetime_budget"}
                  </p>
                  <p className="text-sm text-slate-700">
                    <strong>Bidding owner:</strong>{" "}
                    {metaBudgetLevel === "CAMPAIGN" ? "Campaign" : "Ad Set"}
                  </p>
                  {metaBudgetLevel === "AD_SET" && (
                    <p className="text-sm text-slate-700">
                      <strong>Ad set budget sharing:</strong>{" "}
                      {metaIsAdsetBudgetSharingEnabled ? "Enabled" : "Disabled"}
                    </p>
                  )}
                  <p className="text-sm text-slate-700">
                    <strong>Ad Set delivery:</strong> optimization_goal +
                    billing_event
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Create Campaign → create Ad Set. Include the budget at one
                    level only; convert to currency minor units based on the
                    account currency.
                  </p>
                </div>
              )}
            </div>
            <div className="mt-4 rounded-lg border border-indigo-100 bg-white p-3 text-xs leading-5 text-slate-600">
              <strong>Budget management after creation:</strong> Google updates
              use CampaignBudgetService; standard bidding updates use
              CampaignService and portfolio strategy updates use
              BiddingStrategyService. Meta updates target the Campaign or Ad Set
              that owns the budget. Read-back should compare configured budget
              with remaining budget and spend metrics.
            </div>
          </div>

          {selectedPlatforms.includes("googleAds") && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h3 className="font-bold">Google Ads Configuration</h3>
              <div className="mt-4 space-y-2 text-sm text-slate-600">
                <p>
                  <strong>Account:</strong>{" "}
                  {selectedAccountLabel(connections.googleAds)}
                </p>
                <p>
                  <strong>Campaign Type:</strong>{" "}
                  {
                    googleCampaignTypes.find(
                      (item) => item.value === googleCampaignType,
                    )?.label
                  }
                </p>
                <p>
                  <strong>Google API Channel:</strong>{" "}
                  {
                    googleCampaignTypes.find(
                      (item) => item.value === googleCampaignType,
                    )?.channelType
                  }
                </p>
                <p>
                  <strong>Google Marketing Objective:</strong>{" "}
                  {googleMarketingObjective}
                </p>
                <p>
                  <strong>EU Political Advertising:</strong>{" "}
                  {googleEuPoliticalStatus || "Not declared"}
                </p>
                {googleCampaignType === "APP" ? (
                  <>
                    <p>
                      <strong>App subtype:</strong> {googleAppSubtype}
                    </p>
                    <p>
                      <strong>App goal:</strong> {effectiveGoogleAppGoal}
                    </p>
                    <p>
                      <strong>App ID:</strong>{" "}
                      {googleAppIdentityValidation.valid
                        ? googleAppIdentityValidation.normalizedAppId
                        : googleAppId}
                    </p>
                  </>
                ) : googleCampaignType === "HOTEL" ? (
                  <>
                    <p>
                      <strong>Hotel Center ID:</strong> {googleHotelCenterId}
                    </p>
                    <p>
                      <strong>Hotel bidding:</strong> {googleHotelBidStrategy}
                    </p>
                  </>
                ) : googleCampaignType === "SHOPPING" ? (
                  <>
                    <p>
                      <strong>Merchant Center ID:</strong>{" "}
                      {googleMerchantCenterId}
                    </p>
                    <p>
                      <strong>Campaign priority:</strong>{" "}
                      {googleShoppingPriority}
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      <strong>Performance Goal:</strong>{" "}
                      {
                        availableGooglePerformanceGoals.find(
                          (item) =>
                            item.value === effectiveGooglePerformanceGoal,
                        )?.label
                      }
                    </p>
                    <p>
                      <strong>Bidding Method:</strong>{" "}
                      {effectiveGoogleBiddingMode}
                    </p>
                    <p>
                      <strong>API Bidding Strategy:</strong>{" "}
                      {effectiveGoogleBiddingStrategy}
                    </p>
                  </>
                )}
                <p>
                  <strong>Budget Type:</strong>{" "}
                  {effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL"
                    ? "Campaign total"
                    : "Average daily"}
                </p>
                <p>
                  <strong>Budget Amount:</strong>{" "}
                  {effectiveGoogleBudgetMode === "CAMPAIGN_TOTAL"
                    ? googleCampaignTotalBudget
                    : googleDailyBudget}{" "}
                  {selectedCurrency(connections.googleAds)}
                </p>
                <p>
                  <strong>Budget API:</strong> CampaignBudgetService →
                  Campaign.campaign_budget
                </p>
                {(geoResources.length > 0 || excludedGeoResources.length > 0 || googleProximityTargets.length > 0) && (
                  <p>
                    <strong>Location targeting:</strong> {geoResources.length} included · {excludedGeoResources.length} excluded · {googleProximityTargets.length} radius targets
                  </p>
                )}
                {googleProximityTargets.length > 0 && (
                  <div className="mt-2 space-y-1">
                    <strong>Radius target details:</strong>
                    <ul className="list-disc space-y-1 pl-5">
                      {googleProximityTargets.map((target, index) => (
                        <li key={`${getGoogleProximityTargetIdentity(target)}-${index}`}>
                          {[target.address.streetAddress || target.address.postalCode, target.address.cityName, target.address.provinceName, target.address.countryCode].filter(Boolean).join(", ")} — {target.radius} {target.radiusUnits === "KILOMETERS" ? "km" : "mi"}
                        </li>
                      ))}
                    </ul>
                    {!supportsGoogleProximityTargeting && (
                      <p className="text-amber-700">
                        These radius targets are saved in the draft but are not applied by the selected Google campaign creation flow.
                      </p>
                    )}
                  </div>
                )}
                <p>
                  <strong>Bidding Scope:</strong> {effectiveGoogleBiddingScope}
                </p>
                {effectiveGoogleBiddingScope === "PORTFOLIO" && (
                  <p>
                    <strong>Portfolio Strategy:</strong>{" "}
                    {googlePortfolioStrategyResourceName}
                  </p>
                )}
                {googleCampaignType === "PERFORMANCE_MAX" ? (
                  <>
                    <p>
                      <strong>Asset Group:</strong> {pmaxAssetGroupName}
                    </p>
                    <p>
                      <strong>Final URL:</strong> {pmaxFinalUrl || websiteUrl}
                    </p>
                    <p>
                      <strong>Headlines / Descriptions:</strong>{" "}
                      {
                        pmaxHeadlines.split("\n").filter((item) => item.trim())
                          .length
                      }{" "}
                      /{" "}
                      {
                        pmaxDescriptions
                          .split("\n")
                          .filter((item) => item.trim()).length
                      }
                    </p>
                    <p>
                      <strong>Business Name:</strong> {pmaxBusinessName}
                    </p>
                    <p>
                      <strong>Google Brand Guidelines:</strong>{" "}
                      {pmaxBrandGuidelinesEnabled
                        ? "Enabled (campaign-level brand assets)"
                        : "Disabled (Asset Group-level brand assets)"}
                    </p>
                    <p>
                      <strong>Search Themes:</strong>{" "}
                      {
                        pmaxSearchThemes
                          .split("\n")
                          .filter((item) => item.trim()).length
                      }
                    </p>
                    <p>
                      <strong>Audience Signals:</strong>{" "}
                      {
                        pmaxAudienceResourceNames
                          .split(/[\n,]+/)
                          .filter((item) => item.trim()).length
                      }
                    </p>
                  </>
                ) : googleCampaignType === "HOTEL" ? (
                  <>
                    <p>
                      <strong>Hotel Ad Group:</strong> {googleHotelAdGroupName}
                    </p>
                    <p>
                      <strong>Targeting:</strong> {googleHotelTargetCountry} ·{" "}
                      {googleHotelLanguage}
                    </p>
                    <p>
                      <strong>Hotel selection:</strong>{" "}
                      {googleHotelListingMode === "ALL_HOTELS"
                        ? "All hotels"
                        : `${googleHotelPropertyIds.split(/[\n,]+/).filter((item) => item.trim()).length} selected properties`}
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      <strong>Ad Group:</strong> {googleAdGroupName}
                    </p>
                    {googleCampaignType === "SEARCH" && (
                      <>
                        <p>
                          <strong>Keywords:</strong>{" "}
                          {
                            googleKeywordLines
                              .split("\n")
                              .filter((item) => item.trim()).length
                          }{" "}
                          ({googleKeywordMatchType})
                        </p>
                        <p>
                          <strong>Responsive Search Ad:</strong>{" "}
                          {
                            googleSearchHeadlines
                              .split("\n")
                              .filter((item) => item.trim()).length
                          }{" "}
                          headlines ·{" "}
                          {
                            googleSearchDescriptions
                              .split("\n")
                              .filter((item) => item.trim()).length
                          }{" "}
                          descriptions
                        </p>
                        <p>
                          <strong>Ad Final URL:</strong>{" "}
                          {googleSearchFinalUrl || websiteUrl}
                        </p>
                      </>
                    )}
                  </>
                )}
                {googleCampaignType === "SEARCH" && (
                  <p>
                    <strong>Search Partners / Display expansion:</strong>{" "}
                    {googleSearchPartners ? "On" : "Off"} /{" "}
                    {googleDisplayExpansion ? "On" : "Off"}
                  </p>
                )}
              </div>
            </div>
          )}

          {selectedPlatforms.includes("metaAds") && objective && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h3 className="font-bold">Meta Ads Configuration</h3>
              <div className="mt-4 space-y-2 text-sm text-slate-600">
                <p>
                  <strong>Account:</strong>{" "}
                  {selectedAccountLabel(connections.metaAds)}
                </p>
                <p>
                  <strong>Objective:</strong> {metaObjectiveMap[objective]}
                </p>
                <p>
                  <strong>Buying Type:</strong> {effectiveMetaBuyingType}
                </p>
                <p>
                  <strong>Budget Level:</strong>{" "}
                  {metaBudgetLevel === "CAMPAIGN"
                    ? "Campaign-level"
                    : "Ad set-level"}
                </p>
                <p>
                  <strong>Budget Type:</strong> {metaBudgetMode}
                </p>
                <p>
                  <strong>Budget Amount:</strong>{" "}
                  {metaBudgetMode === "DAILY"
                    ? metaDailyBudget
                    : metaLifetimeBudget}{" "}
                  {selectedCurrency(connections.metaAds)}
                </p>
                <p>
                  <strong>Budget API Owner:</strong>{" "}
                  {metaBudgetLevel === "CAMPAIGN"
                    ? "Campaign (CBO)"
                    : "Ad Set (ABO)"}
                </p>
                <p>
                  <strong>Performance Goal (Ad Set):</strong>{" "}
                  {effectiveMetaOptimizationGoal}
                </p>
                <p>
                  <strong>Billing Event:</strong> {effectiveMetaBillingEvent}
                </p>
                <p>
                  <strong>Targeting:</strong> {metaCountries.toUpperCase()} ·{" "}
                  {metaHasRestrictedAudienceSpecialCategory
                    ? "Restricted special-category audience rules"
                    : `Ages ${metaAgeMin}–${metaAgeMax} · ${metaGender === "ALL" ? "All genders" : metaGender}`}
                </p>
                {(metaExcludedCountries.trim() ||
                  metaExcludedRegionKeys.trim() ||
                  metaExcludedCityKeys.trim() ||
                  metaExcludedZipKeys.trim()) && (
                    <p>
                      <strong>Excluded locations:</strong>{" "}
                      {[
                        metaExcludedCountries.trim(),
                        metaExcludedRegionKeys.trim() ? "Selected regions" : "",
                        metaExcludedCityKeys.trim() ? "Selected cities" : "",
                        metaExcludedZipKeys.trim() ? "Selected ZIP codes" : "",
                      ].filter(Boolean).join(" · ")}
                    </p>
                  )}
                <p>
                  <strong>Bid Strategy:</strong> {metaBidStrategy}
                </p>
                {metaBidAmount && (
                  <p>
                    <strong>Bid Amount:</strong> {metaBidAmount}{" "}
                    {selectedCurrency(connections.metaAds)}
                  </p>
                )}
                {metaMinimumRoas && (
                  <p>
                    <strong>Minimum ROAS:</strong> {metaMinimumRoas}
                  </p>
                )}
                <p>
                  <strong>Special Ad Category:</strong>{" "}
                  {metaSpecialAdCategories.length
                    ? metaSpecialAdCategories.join(", ")
                    : "None"}
                </p>
                {metaSpecialAdCategories.length > 0 && (
                  <p>
                    <strong>Special Ad Category Countries:</strong>{" "}
                    {normalizeMetaCountryCodes(metaCountries).join(", ")}
                  </p>
                )}
                <p>
                  <strong>Ad Set:</strong> {metaAdSetName}
                </p>
                <p>
                  <strong>Facebook Page:</strong>{" "}
                  {selectedMetaPage?.name || "Not selected"}
                  {metaPageId ? ` (${metaPageId})` : ""}
                </p>
                <p>
                  <strong>Instagram account:</strong>{" "}
                  {selectedMetaInstagram?.username
                    ? `@${selectedMetaInstagram.username}`
                    : metaInstagramActorId || "Not selected"}
                </p>
                <p>
                  <strong>Pixel ID:</strong> {metaPixelId || "Not provided"}
                </p>
                <p>
                  <strong>Creative:</strong> {metaAdHeadline} ·{" "}
                  {metaDestinationType === "APP" ? "Install Mobile App" : metaCallToAction}
                </p>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="font-bold">Campaign structure and ad drafts</h3>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {selectedPlatforms.includes("googleAds") && (
                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-sm font-semibold text-slate-800">
                    Google Ads hierarchy
                  </p>
                  <p className="mt-2 text-sm text-slate-600">
                    {googleCampaignType === "PERFORMANCE_MAX"
                      ? "Campaign → Asset Group → Assets"
                      : googleCampaignType === "APP"
                        ? "Campaign → Ad Group → App Assets / App Ad"
                        : googleCampaignType === "HOTEL"
                          ? "Campaign → Ad Group → Hotel Listing Groups / Hotel Ads"
                          : "Campaign → Ad Group → Ad"}
                  </p>
                </div>
              )}
              {selectedPlatforms.includes("metaAds") && (
                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-sm font-semibold text-slate-800">
                    Meta Ads hierarchy
                  </p>
                  <p className="mt-2 text-sm text-slate-600">
                    Campaign → Ad Set → Ad → Creative
                  </p>
                </div>
              )}
            </div>
            <p className="mt-3 text-xs leading-5 text-slate-500">
              Campaign details, provider-specific groups and ad sets, and
              creative drafts are prepared together in this prototype. In
              production, each provider resource will be created and tracked
              independently.
            </p>
          </div>

          <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
            <p className="text-sm font-semibold text-blue-900">Launch safety</p>
            <p className="mt-1 text-sm leading-6 text-blue-800">
              The request sets the initial status to PAUSED. Google and Meta
              campaign creation results should be tracked separately, so one
              provider's failure does not hide the other provider's result.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <label className="block text-sm font-semibold text-slate-800">
              Backend execution mode
            </label>

            <select
              value={executionMode}
              onChange={(event) => {
                setExecutionMode(event.target.value as CampaignExecutionMode);
                setApiPayloadPreview("");
                setCampaignPreflightResponse(null);
                setCampaignPreflightError("");
              }}
              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="VALIDATE_ONLY">
                Validate only — no provider mutations
              </option>
              <option value="LIVE" disabled={Boolean(liveExecutionBlockReason)}>
                Live execution — create paused provider resources
              </option>
            </select>

            {liveExecutionBlockReason ? (
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                Live execution is currently unavailable for the selected provider configuration. {liveExecutionBlockReason} Validation-only remains available.
              </p>
            ) : liveExecutionWarning ? (
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                {liveExecutionWarning}. Review the provider results after submission; AdSyntra records each provider branch independently.
              </p>
            ) : null}
            <p className="mt-2 text-xs leading-5 text-slate-500">
              This setting controls the backend request preview. Preparing the
              request does not submit it or create campaigns.
            </p>
          </div>
          <button
            type="button"
            onClick={prepareCampaign}
            className="w-full rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700"
          >
            Prepare Unified Campaign Request
          </button>

          {preparedPayload && (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-bold">
                    Unified Campaign Request Preview
                  </h3>
                  <button
                    type="button"
                    onClick={copyPayload}
                    className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold hover:bg-slate-50"
                  >
                    Copy JSON
                  </button>
                </div>
                {copyNotice && (
                  <p className="mt-3 text-sm text-green-700">{copyNotice}</p>
                )}
                <pre className="mt-4 max-h-96 overflow-auto rounded-xl bg-slate-950 p-4 text-xs leading-6 text-green-300">
                  {preparedPayload}
                </pre>
                <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-800">
                  Preparing this preview does not submit the campaign request.
                  The Backend API Request Preview below contains the separate
                  payload submitted to POST /api/campaigns. Validate-only mode
                  creates no provider resources. For Meta Catalog Dynamic
                  Product Ads, AdSyntra sends Meta's native Campaign
                  validate_only request and locally validates the Ad Set,
                  Creative and Ad configuration; other Meta workflows use
                  local validation. Live execution sends real provider API
                  mutations only for the explicitly enabled Meta Catalog test
                  workflow (and any already-supported Google workflow).
                  Successfully created resources are intended to start PAUSED.
                  A provider can partially succeed if a dependent resource
                  fails. Settings not included in the backend request are not
                  applied by this operation.
                </p>
              </div>

              {/*
                MOCK SCENARIO TESTING DISABLED.
                The previous Prototype simulation panel is kept here as a comment
                for reference. The result panel below now reads live backend API
                responses from POST /api/campaigns.

              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">
                      Prototype simulation
                    </p>
                    <h3 className="mt-1 text-lg font-bold text-slate-900">
                      Campaign creation results
                    </h3>
                    <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">
                      Test how the application should report independent
                      provider outcomes. These are mock responses only; no
                      campaign is sent to Google or Meta.
                    </p>
                  </div>
                  <span className="rounded-full border border-indigo-200 bg-white px-3 py-1 text-xs font-semibold text-indigo-700">
                    Mock API mode
                  </span>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      {
                        value: "ALL_SUCCESS",
                        title: "Both platforms succeed",
                        description: "All selected resources are created.",
                      },
                      {
                        value: "PROVIDER_FAILURE",
                        title: "One provider fails",
                        description:
                          "Google succeeds while Meta fails (or the only selected provider fails).",
                      },
                      {
                        value: "ALL_FAILURE",
                        title: "All platforms fail",
                        description:
                          "Each selected provider returns a campaign-level error.",
                      },
                      {
                        value: "RESOURCE_FAILURE",
                        title: "A child resource fails",
                        description:
                          "Campaign succeeds, but an Ad Group or Ad Set fails.",
                      },
                      {
                        value: "TIMEOUT",
                        title: "Request timeout / unknown result",
                        description:
                          "A request times out; dependent steps are blocked pending reconciliation.",
                      },
                    ] as {
                      value: DemoScenario;
                      title: string;
                      description: string;
                    }[]
                  ).map((scenario) => (
                    <button
                      key={scenario.value}
                      type="button"
                      onClick={() => runDemoScenario(scenario.value)}
                      className="rounded-xl border border-indigo-200 bg-white p-4 text-left transition hover:border-indigo-400 hover:shadow-sm"
                    >
                      <span className="block text-sm font-semibold text-slate-900">
                        {scenario.title}
                      </span>
                      <span className="mt-1 block text-xs leading-5 text-slate-500">
                        {scenario.description}
                      </span>
                      <span className="mt-3 inline-block text-xs font-bold text-indigo-700">
                        Run scenario →
                      </span>
                    </button>
                  ))}
                </div>

                {demoJob && (
                  <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Creation job
                        </p>
                        <h4 className="mt-1 font-bold text-slate-900">
                          {demoJob.jobId}
                        </h4>
                        <p className="mt-1 text-xs text-slate-500">
                          {demoJob.createdAt}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${demoJob.overallStatus === "SUCCESS" ? "bg-green-100 text-green-800" : demoJob.overallStatus === "FAILED" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}
                      >
                        {demoJob.overallStatus === "SUCCESS"
                          ? "Success"
                          : demoJob.overallStatus === "FAILED"
                            ? "Failed"
                            : "Partial success"}
                      </span>
                    </div>

                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                      {demoJob.providers.map((provider) => {
                        const providerLabel =
                          provider.provider === "googleAds"
                            ? "Google Ads"
                            : "Meta Ads";
                        const failedResources = provider.resources.filter(
                          (resource) => resource.status === "FAILED",
                        ).length;
                        const timedOutResources = provider.resources.filter(
                          (resource) => resource.status === "TIMED_OUT",
                        ).length;
                        const pendingResources = provider.resources.filter(
                          (resource) =>
                            resource.status === "NOT_STARTED" ||
                            resource.status === "BLOCKED",
                        ).length;
                        return (
                          <div
                            key={provider.provider}
                            className="rounded-xl border border-slate-200 p-4"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h5 className="font-bold text-slate-900">
                                {providerLabel}
                              </h5>
                              <span
                                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${provider.status === "SUCCESS" ? "bg-green-100 text-green-800" : provider.status === "FAILED" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}
                              >
                                {provider.status === "SUCCESS"
                                  ? "Created"
                                  : provider.status === "FAILED"
                                    ? "Failed"
                                    : "Partially created"}
                              </span>
                            </div>
                            <div className="mt-4 space-y-3">
                              {provider.resources.map((resource) => (
                                <div
                                  key={resource.key}
                                  className="flex items-start gap-3"
                                >
                                  <span
                                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${resource.status === "SUCCESS" ? "bg-green-100 text-green-700" : resource.status === "FAILED" ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-500"}`}
                                  >
                                    {resource.status === "SUCCESS"
                                      ? "✓"
                                      : resource.status === "FAILED"
                                        ? "!"
                                        : resource.status === "TIMED_OUT"
                                          ? "?"
                                          : resource.status === "BLOCKED"
                                            ? "Ⅱ"
                                            : "–"}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-sm font-semibold text-slate-800">
                                        {resource.label}
                                      </span>
                                      <span
                                        className={`text-xs font-semibold ${resource.status === "SUCCESS" ? "text-green-700" : resource.status === "FAILED" ? "text-red-700" : "text-slate-500"}`}
                                      >
                                        {resource.status === "SUCCESS"
                                          ? "Success"
                                          : resource.status === "FAILED"
                                            ? "Failed"
                                            : resource.status === "TIMED_OUT"
                                              ? "Timed out — reconcile"
                                              : resource.status === "BLOCKED"
                                                ? "Blocked by dependency"
                                                : "Not started"}
                                      </span>
                                    </div>
                                    {resource.resourceId && (
                                      <p className="mt-1 break-all font-mono text-[11px] text-slate-400">
                                        ID: {resource.resourceId}
                                      </p>
                                    )}
                                    {resource.endpoint && (
                                      <p className="mt-1 break-all font-mono text-[10px] text-slate-400">
                                        {resource.endpoint}
                                      </p>
                                    )}
                                    {resource.requestId && (
                                      <p className="mt-1 font-mono text-[10px] text-slate-400">
                                        Request: {resource.requestId} · Attempt:{" "}
                                        {resource.attemptCount ?? 1}
                                      </p>
                                    )}
                                    {resource.responseSummary && (
                                      <p className="mt-1 text-[11px] text-slate-500">
                                        {resource.responseSummary}
                                      </p>
                                    )}
                                    {resource.errorMessage && (
                                      <div className="mt-2 rounded-lg bg-red-50 p-3">
                                        <p className="text-[11px] font-bold uppercase text-red-700">
                                          {resource.errorCode}
                                        </p>
                                        <p className="mt-1 text-xs leading-5 text-red-700">
                                          {resource.errorMessage}
                                        </p>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                            {(failedResources > 0 ||
                              timedOutResources > 0 ||
                              pendingResources > 0) && (
                              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                                {timedOutResources > 0 && (
                                  <div className="w-full space-y-2">
                                    <p className="text-xs font-medium text-amber-700">
                                      Do not retry timed-out requests yet. First
                                      query the provider account to determine
                                      whether the resource was created.
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        reconcileDemoTimeout(provider.provider)
                                      }
                                      className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                                    >
                                      Simulate reconciliation lookup
                                    </button>
                                  </div>
                                )}
                                {failedResources > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      retryDemoFailedSteps(provider.provider)
                                    }
                                    className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                                  >
                                    Retry failed step
                                    {failedResources > 1 ? "s" : ""}
                                  </button>
                                )}
                                {pendingResources > 0 &&
                                  failedResources === 0 &&
                                  timedOutResources === 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        continueDemoProvider(provider.provider)
                                      }
                                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                    >
                                      Continue remaining steps
                                    </button>
                                  )}
                              </div>
                            )}
                            {failedResources > 0 && pendingResources > 0 && (
                              <p className="mt-2 text-xs text-slate-500">
                                Retry the failed resource first. Then continue
                                the resources that depend on it.
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                      <strong>Demo behavior:</strong> successful resource IDs
                      are retained. Failed steps can be retried; blocked steps
                      wait for their dependency. A timeout is an unknown
                      outcome, not proof of failure: reconcile by querying the
                      provider before retrying to avoid duplicate resources.
                      Endpoint names, IDs and responses are illustrative, not
                      live provider records.
                    </div>
                  </div>
                )}
              </div>
              */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm font-semibold text-slate-800">
                  Live provider execution
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-600">
                  Mock success, failure and timeout scenarios are disabled.
                  Submit this campaign request to see the actual Campaign, Ad
                  Set / Ad Group, Creative and Ad results returned by the
                  backend below.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-slate-900">Compatibility & account readiness</h3>
                    <p className="mt-1 text-xs leading-5 text-slate-600">
                      Run a read-only check of provider capability support, connected account status, permissions and selected Meta resources. No campaign or asset is created.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={runCampaignPreflight}
                    disabled={campaignPreflightLoading || campaignSubmitting || !apiPayloadPreview}
                    className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {campaignPreflightLoading ? "Checking..." : "Run read-only preflight"}
                  </button>
                </div>
                {campaignPreflightError && (
                  <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                    {campaignPreflightError}
                  </p>
                )}
                {campaignPreflightResponse && (
                  <div className="mt-4 space-y-3">
                    <div className="rounded-lg bg-slate-50 p-3">
                      <p className="text-sm font-semibold text-slate-900">
                        Overall result: {String(campaignPreflightResponse.overallStatus || "unknown").replace(/_/g, " ").toUpperCase()}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-slate-600">
                        {campaignPreflightResponse.notice}
                      </p>
                    </div>
                    {(Array.isArray(campaignPreflightResponse.providers) ? campaignPreflightResponse.providers : []).map((providerResult: any) => (
                      <div key={providerResult.provider} className="rounded-lg border border-slate-200 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900">
                            {providerResult.provider === "googleAds" ? "Google Ads" : "Meta Ads"} · {providerResult.capabilityLabel || providerResult.providerCampaignType || "Campaign"}
                          </p>
                          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                            {String(providerResult.status || "unknown").replace(/_/g, " ")}
                          </span>
                        </div>
                        {providerResult.accountName && (
                          <p className="mt-1 text-xs text-slate-500">Account: {providerResult.accountName}</p>
                        )}
                        <p className={`mt-2 rounded-lg px-3 py-2 text-xs font-semibold ${providerResult.liveCreationAllowedByRegistry ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
                          {providerResult.liveCreationAllowedByRegistry
                            ? "Configuration is eligible for the guarded live-create path. Explicit confirmation is still required."
                            : "Configuration is not eligible for live creation. Review the warnings and blocked checks below."}
                        </p>
                        <div className="mt-3 space-y-2">
                          {(Array.isArray(providerResult.checks) ? providerResult.checks : []).map((check: any, index: number) => (
                            <div key={check.id || index} className="flex items-start gap-2 text-xs leading-5">
                              <span className={check.status === "passed" ? "font-bold text-emerald-700" : check.status === "blocked" ? "font-bold text-red-700" : check.status === "unverified" ? "font-bold text-amber-700" : "font-bold text-slate-500"}>
                                {check.status === "passed" ? "✓" : check.status === "blocked" ? "!" : check.status === "unverified" ? "?" : "•"}
                              </span>
                              <div>
                                <p className="font-semibold text-slate-800">{check.label}</p>
                                <p className="text-slate-600">{check.message}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                        <p className="mt-3 text-xs text-slate-500">
                          {providerResult.canRunProviderValidation
                            ? "This provider is ready for its validate-only request. This result alone does not authorize live creation."
                            : "Resolve the blocking or unverified checks before provider validation."}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-5 border-t border-slate-200 pt-5">
                <button
                  type="button"
                  onClick={submitCampaignRequest}
                  disabled={campaignSubmitting || !apiPayloadPreview || (executionMode === "LIVE" && Boolean(liveExecutionBlockReason))}
                  className="w-full rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {campaignSubmitting
                    ? "Submitting campaign request..."
                    : executionMode === "LIVE"
                      ? "Create Paused Campaigns"
                      : "Validate Campaign Request"}
                </button>

                <p className="mt-2 text-xs leading-5 text-slate-500">
                  {executionMode === "VALIDATE_ONLY"
                    ? "This submits the request for backend validation. Google and Meta provider resources will not be created."
                    : "This submits a live request. Successfully created provider resources will start PAUSED."}
                </p>

                {Boolean(campaignApiError || campaignApiResponse) && (
                  <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-blue-700">
                          Live backend response
                        </p>
                        <h3 className="mt-1 text-lg font-bold text-slate-900">
                          Campaign creation results
                        </h3>
                        {liveApiResponse?.campaign?.name && (
                          <p className="mt-1 text-sm text-slate-600">
                            {liveApiResponse.campaign.name}
                          </p>
                        )}
                      </div>
                      {liveApiResponse && (
                        <span
                          className={`rounded-full px-3 py-1.5 text-xs font-bold ${liveApiResponse.success === true
                            ? "bg-green-100 text-green-800"
                            : hasLiveCreatedResources ||
                              liveApiResponse.partialSuccess
                              ? "bg-amber-100 text-amber-800"
                              : "bg-red-100 text-red-800"
                            }`}
                        >
                          {liveOverallStatus}
                        </span>
                      )}
                    </div>

                    {liveApiResponse?.message && (
                      <p className="mt-4 text-sm leading-6 text-slate-700">
                        {liveApiResponse.message}
                      </p>
                    )}

                    {liveApiResponse?.campaign?.id && (
                      <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">
                          Application campaign record:
                        </span>{" "}
                        <span className="break-all font-mono">
                          {liveApiResponse.campaign.id}
                        </span>
                        {liveApiResponse.campaign.createdAt && (
                          <span className="ml-2">
                            ·{" "}
                            {new Date(
                              liveApiResponse.campaign.createdAt,
                            ).toLocaleString()}
                          </span>
                        )}
                      </div>
                    )}

                    {liveProviderEntries.length > 0 ? (
                      <div className="mt-4 grid gap-4 lg:grid-cols-2">
                        {liveProviderEntries.map(
                          ([providerKey, providerResult]) => {
                            const providerLabel =
                              providerKey === "googleAds"
                                ? "Google Ads"
                                : providerKey === "metaAds"
                                  ? "Meta Ads"
                                  : providerKey;
                            const campaignProvider =
                              liveApiResponse?.campaign?.providers?.[
                              providerKey
                              ];
                            // Partial executions use partialResources[]; successful
                            // executions (such as Google Ads mutate) use a keyed
                            // createdResources object with string and string[] IDs.
                            const resourcesFromProvider = Object.entries(
                              providerResult.createdResources ?? {},
                            ).flatMap(([resourceType, value]) => {
                              const ids = Array.isArray(value)
                                ? value
                                : [value];

                              return ids
                                .filter(
                                  (resourceId): resourceId is string =>
                                    typeof resourceId === "string" &&
                                    resourceId.trim().length > 0,
                                )
                                .map((resourceId) => ({
                                  resourceType,
                                  resourceId,
                                }));
                            });

                            const allCreatedResources = [
                              ...(providerResult.partialResources ?? []),
                              ...resourcesFromProvider,
                            ];

                            // Avoid showing the same resource twice if both
                            // response fields contain its ID.
                            const createdResources = Array.from(
                              new Map(
                                allCreatedResources.map((resource) => [
                                  `${resource.resourceType ?? "resource"}:${resource.resourceId ?? ""}`,
                                  resource,
                                ]),
                              ).values(),
                            );

                            if (
                              campaignProvider?.providerCampaignId &&
                              !createdResources.some(
                                (resource) =>
                                  resource.resourceType?.toLowerCase() ===
                                  "campaign",
                              )
                            ) {
                              createdResources.unshift({
                                resourceType: "campaign",
                                resourceId: campaignProvider.providerCampaignId,
                              });
                            }

                            const providerIsPartial =
                              providerResult.success !== true &&
                              (createdResources.length > 0 ||
                                providerResult.creationStatus?.toLowerCase() ===
                                "partial");
                            const providerStatusLabel =
                              providerResult.success === true
                                ? "Created"
                                : providerIsPartial
                                  ? "Partially created"
                                  : "Failed";
                            const providerResultRecord = asObject(providerResult);
                            const providerErrorContainer = asObject(
                              providerResultRecord.providerErrorDetails,
                            );
                            const nestedProviderError = asObject(
                              providerErrorContainer.error,
                            );
                            const providerDetails = asObject(providerResultRecord.details);
                            const directDetailsError = asObject(providerDetails.error);
                            const originalDetailsError = asObject(
                              asObject(providerDetails.originalErrorDetails).error,
                            );
                            const topLevelDetailsError = asObject(
                              asObject(asObject(liveApiResponse).details).error,
                            );
                            const providerErrorDetails =
                              Object.keys(nestedProviderError).length > 0
                                ? nestedProviderError
                                : Object.keys(providerErrorContainer).length > 0
                                  ? providerErrorContainer
                                  : Object.keys(directDetailsError).length > 0
                                    ? directDetailsError
                                    : Object.keys(originalDetailsError).length > 0
                                      ? originalDetailsError
                                      : topLevelDetailsError;
                            const providerError =
                              providerResult.error ||
                              providerErrorDetails.error_user_msg ||
                              providerErrorDetails.message ||
                              (typeof providerDetails.originalError === "string"
                                ? providerDetails.originalError
                                : undefined);
                            const providerStatusCode = Number(
                              providerResult.providerStatusCode ??
                              providerResultRecord.statusCode ??
                              providerDetails.statusCode,
                            );
                            const providerErrorCode = Number(providerErrorDetails.code);
                            const providerErrorSubcode = Number(
                              providerErrorDetails.error_subcode,
                            );
                            const providerHasTimeout = /time.?out|timed out|socket hang up|connection reset|aborted|unknown outcome/i.test(
                              String(providerError || ""),
                            );
                            const failedStepName = String(
                              providerResult.failedStep ?? "",
                            ).trim().toLowerCase();
                            const normalizedResourceTypes = new Set(
                              createdResources.map((resource) =>
                                String(resource.resourceType ?? "")
                                  .replace(/[\s_-]/g, "")
                                  .toLowerCase(),
                              ),
                            );
                            const hasExistingMetaCampaign = Boolean(
                              providerResult.providerCampaignId ||
                              campaignProvider?.providerCampaignId ||
                              normalizedResourceTypes.has("campaign"),
                            );
                            const hasExistingMetaAdSet = normalizedResourceTypes.has("adset");
                            const hasExistingMetaCreative = normalizedResourceTypes.has("creative");
                            const hasExistingMetaAd = normalizedResourceTypes.has("ad");
                            const applicationCampaignId = String(
                              liveApiResponse?.campaign?.id ?? "",
                            ).trim();
                            const canRetryMetaAdSet =
                              providerKey === "metaAds" &&
                              executionMode === "LIVE" &&
                              providerResult.success !== true &&
                              providerResult.creationStatus?.toLowerCase() === "partial" &&
                              failedStepName.includes("ad set") &&
                              hasExistingMetaCampaign &&
                              !hasExistingMetaAdSet &&
                              !providerHasTimeout &&
                              !metaRetryNeedsAttention &&
                              !(metaRetryResult?.action === "ad-set") &&
                              /^[a-fA-F0-9]{24}$/.test(applicationCampaignId);
                            const canRetryMetaCreative =
                              providerKey === "metaAds" &&
                              executionMode === "LIVE" &&
                              providerResult.success !== true &&
                              providerResult.creationStatus?.toLowerCase() === "partial" &&
                              failedStepName.includes("creative") &&
                              hasExistingMetaCampaign &&
                              hasExistingMetaAdSet &&
                              !hasExistingMetaCreative &&
                              !hasExistingMetaAd &&
                              !providerHasTimeout &&
                              !metaRetryNeedsAttention &&
                              !(metaRetryResult?.action === "creative") &&
                              /^[a-fA-F0-9]{24}$/.test(applicationCampaignId);
                            const isMetaCampaignCreateWithoutRemoteId =
                              providerKey === "metaAds" &&
                              providerResult.success !== true &&
                              providerResult.creationStatus?.toLowerCase() === "failed" &&
                              !hasExistingMetaCampaign &&
                              createdResources.length === 0;
                            const metaRetryAction = canRetryMetaAdSet
                              ? "ad-set"
                              : canRetryMetaCreative
                                ? "creative"
                                : null;

                            return (
                              <div
                                key={providerKey}
                                className="rounded-xl border border-slate-200 p-4"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <h4 className="font-bold text-slate-900">
                                    {providerLabel}
                                  </h4>
                                  <span
                                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${providerResult.success === true
                                      ? "bg-green-100 text-green-800"
                                      : providerIsPartial
                                        ? "bg-amber-100 text-amber-800"
                                        : "bg-red-100 text-red-800"
                                      }`}
                                  >
                                    {providerStatusLabel}
                                  </span>
                                </div>

                                <div className="mt-3 space-y-1 text-xs text-slate-500">
                                  {providerResult.accountId && (
                                    <p>
                                      Ad account:{" "}
                                      <span className="font-mono">
                                        {providerResult.accountId}
                                      </span>
                                    </p>
                                  )}
                                  {(campaignProvider?.providerCampaignId ||
                                    providerResult.providerCampaignId) && (
                                      <p>
                                        Campaign ID:{" "}
                                        <span className="break-all font-mono">
                                          {campaignProvider?.providerCampaignId ||
                                            providerResult.providerCampaignId}
                                        </span>
                                      </p>
                                    )}
                                  {(providerResult.deliveryStatus ||
                                    campaignProvider?.deliveryStatus) && (
                                      <p>
                                        Delivery status:{" "}
                                        {providerResult.deliveryStatus ||
                                          campaignProvider?.deliveryStatus}
                                      </p>
                                    )}
                                </div>

                                <div className="mt-4 space-y-3">
                                  {createdResources.map((resource, index) => (
                                    <div
                                      key={`${resource.resourceType ?? "resource"}-${resource.resourceId ?? index}`}
                                      className="flex items-start gap-3"
                                    >
                                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-100 text-xs font-bold text-green-700">
                                        ✓
                                      </span>
                                      <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold text-slate-800">
                                          {formatLiveResourceName(
                                            resource.resourceType || "resource",
                                          )}
                                        </p>
                                        {resource.resourceId && (
                                          <p className="mt-1 break-all font-mono text-[11px] text-slate-500">
                                            ID: {resource.resourceId}
                                          </p>
                                        )}
                                        <p className="mt-1 text-[11px] font-medium text-green-700">
                                          Created by provider API
                                        </p>
                                      </div>
                                    </div>
                                  ))}

                                  {providerResult.failedStep && (
                                    <div className="flex items-start gap-3">
                                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-100 text-xs font-bold text-red-700">
                                        !
                                      </span>
                                      <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold text-slate-800">
                                          {formatLiveResourceName(
                                            providerResult.failedStep,
                                          )}
                                        </p>
                                        <p className="mt-1 text-[11px] font-semibold text-red-700">
                                          Failed at this step
                                        </p>
                                      </div>
                                    </div>
                                  )}

                                  {!createdResources.length &&
                                    !providerResult.failedStep && (
                                      <p className="text-xs text-slate-500">
                                        {providerResult.success === true
                                          ? "Provider completed successfully. No individual resource IDs were returned."
                                          : "No provider resources were confirmed as created."}
                                      </p>
                                    )}
                                </div>

                                {providerError && (
                                  <div className="mt-4 rounded-lg border border-red-100 bg-red-50 p-3">
                                    {providerErrorDetails.error_user_title && (
                                      <p className="text-[11px] font-bold uppercase tracking-wide text-red-800">
                                        {providerErrorDetails.error_user_title}
                                      </p>
                                    )}
                                    <p className="mt-1 text-xs leading-5 text-red-700">
                                      {providerError}
                                    </p>
                                    {providerErrorDetails.error_user_msg &&
                                      providerErrorDetails.error_user_msg !== providerError && (
                                        <p className="mt-1 text-xs leading-5 text-red-700">
                                          {providerErrorDetails.error_user_msg}
                                        </p>
                                      )}
                                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-red-600">
                                      {Number.isFinite(providerStatusCode) && providerStatusCode > 0 && (
                                        <span>HTTP {providerStatusCode}</span>
                                      )}
                                      {providerErrorDetails.code !== undefined && (
                                        <span>API code {String(providerErrorDetails.code)}</span>
                                      )}
                                      {providerErrorDetails.error_subcode !== undefined && (
                                        <span>Subcode {String(providerErrorDetails.error_subcode)}</span>
                                      )}
                                      {providerErrorDetails.fbtrace_id && (
                                        <span className="break-all">
                                          Trace: {String(providerErrorDetails.fbtrace_id)}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                )}

                                {metaRetryAction && (
                                  <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3">
                                    <p className="text-xs leading-5 text-blue-900">
                                      {metaRetryAction === "ad-set"
                                        ? "The Meta Campaign already exists, but Ad Set creation failed. Retry will reuse that Campaign and create only the missing Ad Set."
                                        : "The Meta Campaign and Ad Set already exist, but Creative creation failed. Retry will reuse both and create only the missing Ad Creative."}
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() => void retryMetaCampaignStep(metaRetryAction)}
                                      disabled={campaignSubmitting}
                                      className="mt-3 inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      {retryingMetaAction === metaRetryAction
                                        ? `Retrying ${metaRetryAction === "ad-set" ? "Ad Set" : "Creative"}...`
                                        : `Retry failed ${metaRetryAction === "ad-set" ? "Ad Set" : "Creative"} step`}
                                    </button>
                                  </div>
                                )}

                                {isMetaCampaignCreateWithoutRemoteId && (
                                  <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                                    Meta Campaign creation failed before a remote Campaign ID was saved. The Ad Set / Creative retry endpoints require an existing Campaign and cannot safely retry this stage. Correct the Campaign settings, prepare a fresh request and submit a new live attempt. For Ad Set-level budgets, the updated builder now sends an explicit budget-sharing boolean (false by default).
                                  </p>
                                )}

                                {providerResult.success !== true &&
                                  !metaRetryAction &&
                                  (providerIsPartial || providerHasTimeout) && (
                                    <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                                      A provider resource may already exist or the result is unknown. Do not submit the full campaign again. Reconcile the Meta account first; retry is offered only for a confirmed Ad Set or Creative failure with the required existing parent IDs.
                                    </p>
                                  )}
                              </div>
                            );
                          },
                        )}
                      </div>
                    ) : liveApiResponse ? (
                      <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                        The backend returned a response, but it did not include
                        a provider results object.
                      </p>
                    ) : null}

                    {metaRetryResult && (
                      <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4">
                        <p className="text-sm font-semibold text-blue-900">
                          {metaRetryResult.action === "ad-set"
                            ? "Meta Ad Set retry succeeded"
                            : "Meta Creative retry succeeded"}
                        </p>
                        <p className="mt-1 text-sm leading-6 text-blue-800">
                          {metaRetryResult.message}
                        </p>
                        {metaRetryResult.resourceId && (
                          <p className="mt-2 break-all font-mono text-xs text-blue-700">
                            Resource ID: {metaRetryResult.resourceId}
                          </p>
                        )}
                        <p className="mt-2 text-xs leading-5 text-blue-800">
                          This confirms only the retried resource. The remaining Meta creation steps are not marked complete by this response.
                        </p>
                      </div>
                    )}

                    {campaignApiError &&
                      campaignApiError !== liveApiResponse?.message && (
                        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
                          <p className="text-sm font-semibold text-red-800">
                            Campaign request error
                          </p>
                          <p className="mt-1 text-sm text-red-700">
                            {campaignApiError}
                          </p>
                        </div>
                      )}

                    {liveApiResponse && (
                      <details className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                          View raw backend response
                        </summary>
                        <pre className="mt-3 max-h-[420px] overflow-auto rounded-lg bg-slate-950 p-4 text-[11px] leading-5 text-slate-100">
                          {JSON.stringify(liveApiResponse, null, 2)}
                        </pre>
                      </details>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}

      <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-6">
        {step > 1 ? (
          <Button
            type="button"
            onClick={goBack}
            variant="outlined"
            color="inherit"
            sx={{
              borderRadius: 2.5,
              px: 2.5,
              py: 1.2,
              textTransform: "none",
              fontWeight: 700,
            }}
          >
            ← Back
          </Button>
        ) : (
          <Button
            component={Link}
            href="/dashboard"
            variant="outlined"
            color="inherit"
            sx={{
              borderRadius: 2.5,
              px: 2.5,
              py: 1.2,
              textTransform: "none",
              fontWeight: 700,
            }}
          >
            Cancel
          </Button>
        )}
        {step >= 3 && step < 5 && (
          <Button
            type="button"
            onClick={saveCurrentDraft}
            variant="outlined"
            color="inherit"
            size="small"
            sx={{
              borderRadius: 2.5,
              px: 2,
              py: 1.2,
              textTransform: "none",
              fontWeight: 700,
            }}
          >
            Save draft & finish later
          </Button>
        )}
        {step < 5 && (
          <Button
            type="button"
            onClick={goNext}
            disabled={loadingConnections || Boolean(connectionError)}
            variant="contained"
            disableElevation
            sx={{
              borderRadius: 2.5,
              px: 3,
              py: 1.25,
              textTransform: "none",
              fontWeight: 700,
            }}
          >
            Continue →
          </Button>
        )}
      </div>
    </div>
  );
}