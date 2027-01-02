import { Router, type Request, type Response } from "express";
import { readFile } from "node:fs/promises";
import sharp, { type Metadata, type Sharp } from "sharp";
import { Types, type UpdateQuery } from "mongoose";
import { getAuth } from "@clerk/express";
import { rateLimit } from "express-rate-limit";
import { createPerUserAiLimiter } from "../utils/ai-usage-limits.js";
import {
  checkAiDraftDailyQuota,
} from "../ai-campaign-setup/ai-draft-quota.js";

import BusinessProfileModel, { type BusinessProfile } from "../models/business-profile.model.js";
import { getLatestCurrencyExchangeRate } from "../services/onboarding/currency-exchange-rate.service.js";
import AdAccountModel from "../models/ad-account.model.js";
import CampaignModel from "../models/campaign.model.js";
import {
  resolveOnboardingGateStatus,
  type OnboardingGateDependencies,
} from "../services/onboarding/onboarding-gate-status.service.js";
import OnboardingRunModel from "../models/onboarding-run.model.js";
import {
  AI_CAMPAIGN_DRAFT_PROVIDER_CLAIM_STALE_AFTER_MS,
  classifyStaleAiCampaignDraftProviderOutcome,
  isAiCampaignDraftProviderClaimStale,
} from "../services/onboarding/ai-campaign-draft-consumption.service.js";
import { createGoogleAdsImageAsset, getGoogleAdsCreationContext } from "../googleadsAPI/services/campaign-creation.js";
import { getMetaAdsCreationContext, getMetaAdsBillingCapabilities } from "../metaadsAPI/services/campaign-creation.js";
import { uploadMetaAdsImageAsset } from "../metaadsAPI/services/meta-ads-image-upload.service.js";
import {
  uploadMetaAdsVideoAsset,
  waitForMetaAdsVideoReady,
} from "../metaadsAPI/services/meta-ads-video-upload.service.js";
import { discoverMetaAssetReadiness } from "../services/meta-asset-discovery.service.js";
import { getGoogleAdsAudiences, getGoogleAdsLanguages, searchGoogleAdsLocations } from "../googleadsAPI/services/google-ads-lookups.service.js";
import { listGoogleAdsAssets } from "../googleadsAPI/services/asset-library.js";
import { searchMetaDetailedTargeting, searchMetaLocales, searchMetaLocations } from "../metaadsAPI/services/targeting.js";
import { listMetaAdsAssets } from "../metaadsAPI/services/asset-library.js";
import { getAssetContent, syncProviderAsset } from "../services/asset-library.service.js";
import { getUserConnection } from "../utils/connection-storage.utils.js";
import { getProviderAccessToken } from "../utils/provider-token.utils.js";
import { computeExistingConnectionsProgress } from "../services/onboarding/onboarding-account-discovery.service.js";
import {
  parseBusinessProfile,
  type BusinessProfileInput,
} from "../services/onboarding/business-profile.validation.js";
import {
  parseCreateOnboardingRun,
  parseUpdateOnboardingRun,
} from "../services/onboarding/onboarding-run.validation.js";
import onboardingProviderRoutes from "./onboarding-provider.routes.js";
import onboardingCreationEligibilityRoutes from "./onboarding-creation-eligibility.routes.js";
import { upgradeAiCampaignBlueprint } from "../ai-campaign-setup/ai-campaign-setup.validation.js";
import onboardingProvisioningRoutes from "./onboarding-provisioning.routes.js";
import {
  aiCampaignSectionContextFingerprint,
  type AiCampaignGeographicLookupResult,
  AiCampaignDraftGenerationError,
  generateOnboardingAiCampaignDraft,
} from "../ai-campaign-setup/blueprint-generation.service.js";
import {
  applyProviderDraftLookupOptions,
  applyProviderDraftRecommendations,
  bindSelectedAccountToProviderDraft,
  buildAiProviderCampaignDrafts,
  ProviderDraftFieldUpdateError,
  recommendDailyBudget,
  updateProviderDraftField,
} from "../ai-campaign-setup/mapping/provider-draft.builder.js";
import {
  getReviewableLanguageCandidates,
  prioritizeLocationSuggestions,
  selectUniqueExactCityResourceValues,
  suggestedLanguageOptionValues,
} from "../ai-campaign-setup/mapping/provider-draft-recovery.js";
import type {
  AiCampaignBlueprint,
  AiCampaignCapabilityResolution,
  AiCampaignSetupProvider,
} from "../ai-campaign-setup/ai-campaign-setup.types.js";
import type { AiProviderCampaignDrafts } from "../ai-campaign-setup/mapping/provider-draft.builder.js";
import { buildProviderDraftValidationRequest, normalizeOnboardingProviderSelection, ProviderDraftHandoffError } from "../ai-campaign-setup/mapping/provider-draft.handoff.js";
import {
  AI_CAMPAIGN_DRAFT_GENERATION_LEASE_MS,
  isAiCampaignDraftGenerationLeaseExpired,
} from "../ai-campaign-setup/ai-campaign-draft-generation.js";
import type {
  AiCampaignDraftProvider,
  OnboardingAiCampaignDraftConsumption,
  OnboardingAiCampaignDraftGeneration,
  OnboardingAiCampaignDraftRetry,
} from "../services/onboarding/onboarding-run.types.js";

import {
  applyBlueprintSectionToProviderDraft,
  decideAiCampaignDraftRetry,
  mergeAiCampaignDraftRetry,
} from "../ai-campaign-setup/ai-campaign-draft-retry.js";

class ProviderAssetUploadError extends Error {
  readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = "ProviderAssetUploadError";
  }
}

const router = Router();

type DraftRouteRecord = Record<string, any>;

function asDraftRouteRecord(value: unknown): DraftRouteRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as DraftRouteRecord
    : null;
}

/**
 * Reconcile expired initial provider claims against the durable campaign row.
 * The old request must still pass attachAiCampaignIdToDraftConsumption before
 * any provider API mutation, so releasing a claim with no campaign row makes
 * that old request fail its attachment guard before it can call a provider.
 */
async function reconcileStaleAiCampaignDraftProviderClaims(
  run: DraftRouteRecord,
  clerkUserId: string,
): Promise<void> {
  const consumption = asDraftRouteRecord(run.aiCampaignDraftConsumption);
  const providerStates = asDraftRouteRecord(consumption?.providers);
  if (!providerStates) return;

  const now = new Date();
  const staleBefore = new Date(
    now.getTime() - AI_CAMPAIGN_DRAFT_PROVIDER_CLAIM_STALE_AFTER_MS,
  );

  for (const provider of ["googleAds", "metaAds"] as const) {
    const state = asDraftRouteRecord(providerStates[provider]);
    if (state?.status !== "IN_PROGRESS") continue;
    if (!isAiCampaignDraftProviderClaimStale(state.startedAt, now)) continue;

    const requestId = typeof state.requestId === "string" ? state.requestId.trim() : "";
    const accountId = typeof state.accountId === "string" ? state.accountId.trim() : "";
    const attachedCampaignId = typeof state.campaignId === "string" && state.campaignId.trim()
      ? state.campaignId.trim()
      : null;
    const campaign = requestId && accountId
      ? await CampaignModel.findOne({
          ownerUserId: clerkUserId,
          onboardingRunId: run._id,
          idempotencyKey: requestId,
        })
          .select("_id providers")
          .lean()
          .exec()
      : null;

    let nextStatus: "AVAILABLE" | "SUCCEEDED" | "NEEDS_ATTENTION";
    let nextCampaignId: string | null = campaign ? String(campaign._id) : null;
    let lastError: string | null = null;

    if (!requestId || !accountId) {
      nextStatus = "NEEDS_ATTENTION";
      lastError = "The stale provider claim is missing its request or account binding. Reconcile it manually; automatic replay is blocked.";
    } else if (!campaign && attachedCampaignId) {
      nextStatus = "NEEDS_ATTENTION";
      lastError = "The stale claim references a campaign record that could not be found. External resources may exist; automatic replay is blocked.";
    } else if (!campaign) {
      // Provider calls happen only after the campaign row is created and the
      // claim is attached. The attachment update is conditional on IN_PROGRESS,
      // so this transition prevents a delayed original request from proceeding.
      nextStatus = "AVAILABLE";
      lastError = "The previous request expired before a campaign record was attached. Its provider mutation could not have started; safe continuation is available.";
    } else if (!attachedCampaignId) {
      // The campaign row exists, but the claim attachment never committed.
      // The original request cannot pass the conditional attachment guard.
      nextStatus = "AVAILABLE";
      nextCampaignId = null;
      lastError = "The campaign record was saved, but the provider claim was never attached. Provider execution could not have started; safe continuation is available.";
    } else if (attachedCampaignId !== String(campaign._id)) {
      nextStatus = "NEEDS_ATTENTION";
      lastError = "The stale provider claim references a different campaign than its idempotency record. Automatic replay is blocked.";
    } else {
      const providerData = asDraftRouteRecord(
        asDraftRouteRecord(campaign.providers)?.[provider],
      );
      if (!providerData || String(providerData.accountId ?? "").trim() !== accountId) {
        nextStatus = "NEEDS_ATTENTION";
        lastError = "The saved campaign record does not match the provider account bound to this draft. Automatic replay is blocked.";
      } else {
        const providerCreationStatus = String(
          providerData.creationStatus ?? "unknown",
        ).trim().toLowerCase();
        nextStatus = classifyStaleAiCampaignDraftProviderOutcome({
          accountId,
          success: providerCreationStatus === "created",
          creationStatus: providerCreationStatus,
          providerCampaignId: typeof providerData.providerCampaignId === "string"
            ? providerData.providerCampaignId
            : null,
          providerCampaignResourceName: typeof providerData.providerCampaignResourceName === "string"
            ? providerData.providerCampaignResourceName
            : null,
          resources: Array.isArray(providerData.resources) ? providerData.resources : [],
          lastError: typeof providerData.lastError === "string" ? providerData.lastError : null,
          lastErrorStatusCode: typeof providerData.lastErrorStatusCode === "number"
            ? providerData.lastErrorStatusCode
            : null,
        });
        lastError = nextStatus === "SUCCEEDED"
          ? null
          : typeof providerData.lastError === "string" && providerData.lastError.trim()
            ? providerData.lastError.trim().slice(0, 500)
            : "The previous provider operation exceeded its claim lease. Its saved outcome requires reconciliation before any replay.";
      }
    }

    const providerPath = `aiCampaignDraftConsumption.providers.${provider}`;
    const claimFilter: Record<string, unknown> = {
      _id: run._id,
      clerkUserId,
      [`${providerPath}.status`]: "IN_PROGRESS",
      [`${providerPath}.startedAt`]: { $lte: staleBefore },
      [`${providerPath}.campaignId`]: attachedCampaignId,
    };
    if (requestId) claimFilter[`${providerPath}.requestId`] = requestId;
    if (accountId) claimFilter[`${providerPath}.accountId`] = accountId;

    await OnboardingRunModel.updateOne(
      claimFilter,
      {
        $set: {
          [`${providerPath}.status`]: nextStatus,
          [`${providerPath}.campaignId`]: nextCampaignId,
          [`${providerPath}.completedAt`]: now,
          [`${providerPath}.lastError`]: lastError,
        },
      },
      { runValidators: true },
    ).exec();
  }
}

// Keyed by Clerk user id so a shared office/NAT address is not one shared bucket.
const aiCampaignDraftLimiter = createPerUserAiLimiter({
  limit: 5,
  message: "Too many AI campaign draft requests. Please wait a moment and try again.",
});

const providerDraftAssetUploadLimiter = createPerUserAiLimiter({
  limit: 8,
  message: "Too many provider asset uploads. Please wait before trying again.",
});

function getAuthenticatedUserId(req: Request): string | null {
  const auth = getAuth(req);
  return auth.isAuthenticated && auth.userId ? auth.userId : null;
}

type OnboardingDraftMutationState = {
  status: string;
  aiCampaignDraftGeneration?: OnboardingAiCampaignDraftGeneration;
  aiCampaignDraftRetry?: OnboardingAiCampaignDraftRetry;
  aiCampaignDraftConsumption?: OnboardingAiCampaignDraftConsumption;
};

/**
 * Provider draft edits and account/resource resolution are only valid while
 * the onboarding draft is still available. A consumed provider remains locked
 * without preventing work on another provider that is still AVAILABLE.
 */
function getProviderDraftMutationConflict(
  run: OnboardingDraftMutationState,
  provider?: AiCampaignDraftProvider,
): string | null {
  if (["completed", "failed", "blocked"].includes(run.status)) {
    return "This onboarding session is no longer editable. Open the saved campaign or start a new onboarding draft.";
  }

  if (
    run.aiCampaignDraftGeneration?.status === "GENERATING" &&
    !isAiCampaignDraftGenerationLeaseExpired(run.aiCampaignDraftGeneration)
  ) {
    return "The AI campaign draft is still being generated. Wait for it to finish before changing provider settings.";
  }

  if (
    run.aiCampaignDraftRetry?.status === "GENERATING" &&
    !isAiCampaignDraftGenerationLeaseExpired(run.aiCampaignDraftRetry)
  ) {
    return "Alternative AI suggestions are still being generated. Wait for the retry to finish before changing provider settings.";
  }

  const consumption = run.aiCampaignDraftConsumption?.providers;
  if (provider) {
    const status = consumption?.[provider]?.status;
    if (status === "IN_PROGRESS") {
      return "This provider campaign is already being created from the saved draft. Its configuration is locked until creation settles.";
    }
    if (status === "SUCCEEDED" || status === "NEEDS_ATTENTION") {
      return "This provider draft has already been consumed. Continue from the saved campaign or guided recovery instead of editing the onboarding draft.";
    }
    return null;
  }

  if (consumption && Object.values(consumption).some((item) => item?.status === "IN_PROGRESS")) {
    return "A provider campaign is currently being created from this draft. Wait for that operation to settle before resolving account resources.";
  }
  return null;
}

function sendError(res: Response, status: number, message: string, code?: string) {
  return res.status(status).json({
    success: false,
    ...(code ? { code } : {}),
    message,
  });
}

function getSingleRouteParam(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

type DraftResourceOption = { value: string; label: string };

function draftFieldValue(draft: { fields: Array<{ path: string; value: unknown }> }, path: string): unknown {
  return draft.fields.find((item) => item.path === path)?.value ?? null;
}

function soleOption(options: DraftResourceOption[]): string | undefined {
  return options.length === 1 ? options[0]?.value : undefined;
}

function recommendMetaCallToAction(blueprint: AiCampaignBlueprint): string {
  const suggestions = blueprint.messaging.callToActionSuggestions.map((value) => value.toLowerCase()).join(" ");
  if (/shop|buy|purchase|order/.test(suggestions)) return "SHOP_NOW";
  if (/sign.?up|register|trial|subscribe/.test(suggestions)) return "SIGN_UP";
  if (/contact|call|quote|enquir/.test(suggestions)) return "CONTACT_US";
  if (/download|install/.test(suggestions)) return "DOWNLOAD";
  return blueprint.strategy.primaryGoal === "SALES" ? "SHOP_NOW"
    : blueprint.strategy.primaryGoal === "LEADS" ? "CONTACT_US" : "LEARN_MORE";
}

type OnboardingGoogleImageField =
  | "DISPLAY_LANDSCAPE"
  | "DISPLAY_SQUARE"
  | "MARKETING_IMAGE"
  | "SQUARE_MARKETING_IMAGE"
  | "LOGO"
  | "LANDSCAPE_LOGO";

const ONBOARDING_GOOGLE_IMAGE_FIELDS: Record<string, OnboardingGoogleImageField> = {
  "adCreativeDraft.imageAssets.marketingImageAssetResourceNames": "DISPLAY_LANDSCAPE",
  "adCreativeDraft.imageAssets.squareMarketingImageAssetResourceNames": "DISPLAY_SQUARE",
  "assetGroups[0].landscapeMarketingImages": "MARKETING_IMAGE",
  "assetGroups[0].squareMarketingImages": "SQUARE_MARKETING_IMAGE",
  "assetGroups[0].mediaAssets.logoAssetResourceNames": "LOGO",
  "assetGroups[0].mediaAssets.landscapeLogoAssetResourceNames": "LANDSCAPE_LOGO",
  "campaign.branding.logoAssetResourceNames": "LOGO",
  "campaign.branding.landscapeLogoAssetResourceNames": "LANDSCAPE_LOGO",
};

async function normalizeOnboardingGoogleImage(
  buffer: Buffer,
  fileName: string,
  fieldType: OnboardingGoogleImageField,
) {
  const targetByType: Record<OnboardingGoogleImageField, {
    width: number;
    height: number;
    minWidth: number;
    minHeight: number;
    brandMark: boolean;
  }> = {
    DISPLAY_LANDSCAPE: { width: 1200, height: 628, minWidth: 600, minHeight: 314, brandMark: false },
    DISPLAY_SQUARE: { width: 1200, height: 1200, minWidth: 300, minHeight: 300, brandMark: false },
    MARKETING_IMAGE: { width: 1200, height: 628, minWidth: 600, minHeight: 314, brandMark: false },
    SQUARE_MARKETING_IMAGE: { width: 1200, height: 1200, minWidth: 300, minHeight: 300, brandMark: false },
    LOGO: { width: 1200, height: 1200, minWidth: 128, minHeight: 128, brandMark: true },
    LANDSCAPE_LOGO: { width: 1200, height: 300, minWidth: 512, minHeight: 128, brandMark: true },
  };
  const target = targetByType[fieldType];
  let metadata: Metadata;
  try {
    metadata = await sharp(buffer, { animated: false, failOn: "error", limitInputPixels: 80_000_000 }).metadata();
  } catch {
    throw new ProviderAssetUploadError("The selected Asset Library file is not a valid readable image.");
  }
  if (!metadata.width || !metadata.height || !["jpeg", "png", "webp", "gif"].includes(metadata.format ?? "")) {
    throw new ProviderAssetUploadError("Provider image upload supports valid JPEG, PNG, WebP or GIF source images.");
  }
  const swaps = [5, 6, 7, 8].includes(metadata.orientation ?? 1);
  const sourceWidth = swaps ? metadata.height! : metadata.width;
  const sourceHeight = swaps ? metadata.width! : metadata.height;
  if (target.brandMark) {
    if (sourceWidth < target.minWidth || sourceHeight < target.minHeight) {
      throw new ProviderAssetUploadError(`The selected ${fieldType} is too small. At least ${target.minWidth}×${target.minHeight} source pixels are required.`);
    }
  } else {
    const ratio = target.width / target.height;
    const cropWidth = Math.min(sourceWidth, sourceHeight * ratio);
    const cropHeight = Math.min(sourceHeight, sourceWidth / ratio);
    if (cropWidth < target.minWidth || cropHeight < target.minHeight) {
      throw new ProviderAssetUploadError(`The selected ${fieldType} is too small after cropping. At least ${target.minWidth}×${target.minHeight} retained pixels are required.`);
    }
  }
  const baseName = fileName.replace(/\.[^/.]+$/, "") || "campaign-image";
  const extension = target.brandMark ? "png" : "jpg";
  const normalizedFileName = `${baseName}-${fieldType.toLowerCase()}-google.${extension}`;
  const pipeline = sharp(buffer, { animated: false, failOn: "error", limitInputPixels: 80_000_000 })
    .rotate()
    .resize(target.width, target.height, {
      fit: target.brandMark ? "contain" : "cover",
      position: target.brandMark ? "centre" : sharp.strategy.attention,
      ...(target.brandMark ? { background: { r: 0, g: 0, b: 0, alpha: 0 } } : {}),
    });
  let normalized: Buffer;
  try {
    normalized = target.brandMark
      ? await pipeline.png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer()
      : await pipeline.jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  } catch {
    throw new ProviderAssetUploadError("The selected Asset Library image could not be normalized for Google Ads.");
  }
  if (!normalized.length || normalized.length > 5 * 1024 * 1024) {
    throw new ProviderAssetUploadError("The normalized Google Ads image must not exceed 5 MB.");
  }
  return {
    buffer: normalized,
    fileName: normalizedFileName,
    mimeType: target.brandMark ? "image/png" : "image/jpeg",
    width: target.width,
    height: target.height,
    sizeBytes: normalized.length,
  };
}

async function normalizeOnboardingMetaImage(buffer: Buffer, fileName: string) {
  let pipeline: Sharp;
  try {
    pipeline = sharp(buffer, { animated: false, failOn: "error", limitInputPixels: 80_000_000 }).rotate();
    const metadata = await pipeline.metadata();
    if (!metadata.width || !metadata.height || !["jpeg", "png", "webp", "gif"].includes(metadata.format ?? "")) {
      throw new ProviderAssetUploadError("The selected Asset Library file is not a supported image.");
    }
  } catch (error) {
    if (error instanceof ProviderAssetUploadError) throw error;
    throw new ProviderAssetUploadError(error instanceof Error ? error.message : "The selected Asset Library image is invalid.");
  }
  let normalized: Buffer;
  try {
    normalized = await pipeline.jpeg({ quality: 90, mozjpeg: true }).toBuffer();
  } catch {
    throw new ProviderAssetUploadError("The selected Asset Library image could not be normalized for Meta Ads.");
  }
  if (!normalized.length || normalized.length > 20 * 1024 * 1024) {
    throw new ProviderAssetUploadError("The normalized Meta Ads image must not exceed 20 MB.");
  }
  return {
    buffer: normalized,
    fileName: (fileName.replace(/\.[^/.]+$/, "") || "campaign-image") + "-meta.jpg",
    mimeType: "image/jpeg",
    sizeBytes: normalized.length,
  };
}

function appendUploadedAssetOption(
  draft: import("../ai-campaign-setup/mapping/provider-draft.builder.js").ProviderCampaignDraft,
  fieldPath: string,
  option: { value: string; label: string; metadata?: { thumbnailUrl?: string } },
) {
  const field = draft.fields.find((item) => item.path === fieldPath);
  if (!field || field.resource !== "ASSET" || field.requirement !== "ACCOUNT_LOOKUP_REQUIRED") {
    throw new Error("The selected provider draft field does not accept uploaded media.");
  }
  const options = [
    ...(field.options ?? []).filter((item) => item.value !== option.value),
    option,
  ];
  const withOption = applyProviderDraftLookupOptions(draft, [{
    fieldPath,
    options,
    defaultValue: field.value,
    autoSelectSingle: false,
    note: [field.note, "This asset was uploaded from your private AdSyntra Asset Library to the currently selected provider account after your confirmation."].filter(Boolean).join(" "),
  }]);
  const refreshedField = withOption.fields.find((item) => item.path === fieldPath);
  const nextValue = Array.isArray(refreshedField?.value)
    ? [...new Set([...(refreshedField.value as string[]), option.value])]
    : option.value;
  return updateProviderDraftField(withOption, fieldPath, nextValue);
}

async function googleLookupRows(
  context: Awaited<ReturnType<typeof getGoogleAdsCreationContext>>,
  query: string,
): Promise<Record<string, any>[]> {
  const url = `https://googleads.googleapis.com/${context.apiVersion}/customers/${context.customerId}/googleAds:search`;
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${context.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(25_000),
  });
  const payload = await response.json().catch(() => ({})) as { results?: Record<string, any>[]; error?: { message?: string } };
  if (!response.ok) throw new Error(payload.error?.message ?? `Google Ads lookup failed (HTTP ${response.status}).`);
  return Array.isArray(payload.results) ? payload.results : [];
}

async function metaLookup<T = Record<string, any>>(
  context: Awaited<ReturnType<typeof getMetaAdsCreationContext>>,
  path: string,
  fields: string,
  limit = 100,
): Promise<T[]> {
  const url = new URL(`https://graph.facebook.com/${context.apiVersion}/${path}`);
  url.searchParams.set("fields", fields);
  url.searchParams.set("limit", String(limit));
  const response = await fetch(url, { method: "GET", headers: { Authorization: `Bearer ${context.accessToken}` }, signal: AbortSignal.timeout(25_000) });
  const payload = await response.json().catch(() => ({})) as { data?: T[]; error?: { message?: string } };
  if (!response.ok || payload.error) throw new Error(payload.error?.message ?? `Meta resource lookup failed (HTTP ${response.status}).`);
  return Array.isArray(payload.data) ? payload.data : [];
}

function getProfileTargetLocationSuggestions(profile: BusinessProfile | null): string[] {
  if (!profile) return [];
  const explicitTargets = (profile.targetLocations ?? []).map((value) => value.trim()).filter(Boolean);
  if (explicitTargets.length) return [...new Set(explicitTargets)].slice(0, 12);

  const operationalAreas = (profile.serviceAreas ?? []).map((value) => value.trim()).filter(Boolean);
  if (["SERVICE_AREA", "HYBRID"].includes(profile.businessModel) && operationalAreas.length) {
    return [...new Set(operationalAreas)].slice(0, 12);
  }
  return [];
}

function getProfileLanguageHints(profile: BusinessProfile | null, blueprint: AiCampaignBlueprint): string[] {
  return [...new Set([
    ...(profile?.preferredLanguages ?? []),
    ...blueprint.targeting.languageCodes,
  ].map((value) => value.trim()).filter(Boolean))].slice(0, 12);
}

function applyGoogleDraftRecommendations(
  draft: import("../ai-campaign-setup/mapping/provider-draft.builder.js").ProviderCampaignDraft,
  blueprint: AiCampaignBlueprint,
  profile: BusinessProfile | null,
  dailyBudget?: number,
  onlyMissing = false,
) {
  const defaults: Record<string, string | number | boolean | string[] | null> = {};
  const fieldValue = (path: string) => draft.fields.find((item) => item.path === path)?.value;
  const chosenNames = (path: string) => {
    const field = draft.fields.find((item) => item.path === path);
    if (!field || !Array.isArray(field.value)) return [];
    const selected = new Set(field.value.filter((value): value is string => typeof value === "string"));
    return (field.options ?? [])
      .filter((option) => selected.has(option.value))
      .map((option) => option.label.split(" · ")[0]?.trim() ?? "")
      .filter(Boolean);
  };
  const userLocationValues = fieldValue("campaign.targeting.locations");
  const userLocationNames = draft.fields.find((item) => item.path === "campaign.targeting.locations")?.source === "USER_INPUT" &&
    Array.isArray(userLocationValues)
    ? userLocationValues.filter((value): value is string => typeof value === "string")
    : [];
  const includedLocationProposals = prioritizeLocationSuggestions({
    explicitLocations: profile?.targetLocations ?? [],
    confirmedLocations: [
      ...userLocationNames.filter((value) => !value.toLowerCase().startsWith("exclude:")),
      ...chosenNames("locations.includedGeoTargetConstants"),
    ],
    serviceAreas: profile?.serviceAreas ?? [],
    evidenceLocations: blueprint.targeting.includedLocations.map((item) => item.name),
  });
  const excludedLocationProposals = [
    ...userLocationNames.filter((value) => value.toLowerCase().startsWith("exclude:")),
    ...chosenNames("locations.excludedGeoTargetConstants"),
    ...blueprint.targeting.excludedLocations.map((item) => "Exclude: " + item.name),
  ];
  if (draft.fields.some((item) => item.path === "campaign.targeting.locations")) {
    defaults["campaign.targeting.locations"] = [
      ...includedLocationProposals,
      ...excludedLocationProposals,
    ];
  }
  if (draft.fields.some((item) => item.path === "campaign.budget.period")) {
    defaults["campaign.budget.period"] = "DAILY";
  }
  if (dailyBudget !== undefined) defaults["budget.amount"] = dailyBudget;
  const searchKeywordCandidates = blueprint.strategy.keywordThemes.slice(0, 20);
  if (searchKeywordCandidates.length > 0 && draft.fields.some((item) => item.path === "keywords.positive")) {
    defaults["keywords.positive"] = searchKeywordCandidates;
    defaults["keywords.matchType"] = "PHRASE";
  }
  const audienceThemes = blueprint.targeting.audienceThemes.length
    ? blueprint.targeting.audienceThemes
    : blueprint.strategy.audiences.map((item) => item.name);
  if (draft.fields.some((item) => item.path === "adGroup.audienceThemes")) {
    defaults["adGroup.audienceThemes"] = audienceThemes.length
      ? audienceThemes
      : profile?.marketingContext?.targetCustomer
        ? [profile.marketingContext.targetCustomer]
        : [];
  }
  const longHeadline = (blueprint.businessProfile.valueProposition || blueprint.businessProfile.offerings[0]?.summary || blueprint.messaging.angles[0] || "").trim().slice(0, 90);
  if (longHeadline) {
    defaults["adCreativeDraft.longHeadline"] = longHeadline;
    defaults["assetGroups[0].longHeadlines"] = [longHeadline];
  }
  return applyProviderDraftRecommendations(draft, defaults, { onlyMissing });
}

function applyMetaDraftRecommendations(
  draft: import("../ai-campaign-setup/mapping/provider-draft.builder.js").ProviderCampaignDraft,
  blueprint: AiCampaignBlueprint,
  profile: BusinessProfile | null,
  dailyBudget?: number,
  onlyMissing = false,
) {
  const defaults: Record<string, string | number | boolean | string[] | null> = {
    "adSets[0].placements.mode": "AUTOMATIC",
    "ads[0].creative.callToAction": recommendMetaCallToAction(blueprint),
  };
  const includedLocationField = draft.fields.find((item) => item.path === "adSets[0].targeting.includedGeoLocations");
  const includedLocationValue = includedLocationField?.value;
  const confirmedNames = includedLocationField?.source === "USER_INPUT" && Array.isArray(includedLocationValue)
    ? includedLocationValue.filter((value): value is string => typeof value === "string")
    : [];
  const includedLocations = prioritizeLocationSuggestions({
    explicitLocations: profile?.targetLocations ?? [],
    confirmedLocations: [
      ...confirmedNames,
      ...selectedLookupOptionLabels(draft, "adSets[0].targeting.includedGeoResourceIds"),
    ],
    serviceAreas: profile?.serviceAreas ?? [],
    evidenceLocations: blueprint.targeting.includedLocations.map((item) => item.name),
  });
  const excludedLocationField = draft.fields.find((item) => item.path === "adSets[0].targeting.excludedGeoLocations");
  const excludedLocationValue = excludedLocationField?.value;
  const excludedLocations = [
    ...(excludedLocationField?.source === "USER_INPUT" && Array.isArray(excludedLocationValue)
      ? excludedLocationValue.filter((value): value is string => typeof value === "string")
      : []),
    ...selectedLookupOptionLabels(draft, "adSets[0].targeting.excludedGeoResourceIds"),
    ...blueprint.targeting.excludedLocations.map((item) => item.name),
  ];
  if (draft.fields.some((item) => item.path === "adSets[0].targeting.includedGeoLocations")) {
    defaults["adSets[0].targeting.includedGeoLocations"] = includedLocations;
  }
  if (draft.fields.some((item) => item.path === "adSets[0].targeting.excludedGeoLocations")) {
    defaults["adSets[0].targeting.excludedGeoLocations"] = excludedLocations;
  }
  if (dailyBudget !== undefined) {
    const budgetModeField = draft.fields.find((item) => item.path === "campaign.budgetMode");
    const allowedBudgetModes = budgetModeField?.constraints?.acceptedValues ?? [];
    const existingBudgetMode = budgetModeField?.source === "USER_INPUT" && typeof budgetModeField.value === "string"
      ? budgetModeField.value
      : undefined;
    const budgetMode = existingBudgetMode && allowedBudgetModes.includes(existingBudgetMode)
      ? existingBudgetMode
      : allowedBudgetModes.includes("CAMPAIGN_DAILY")
        ? "CAMPAIGN_DAILY"
        : allowedBudgetModes.includes("AD_SET_DAILY")
          ? "AD_SET_DAILY"
          : undefined;
    if (budgetMode) {
      defaults["campaign.budgetMode"] = budgetMode;
      if (budgetMode === "CAMPAIGN_DAILY") defaults["campaign.dailyBudgetAmount"] = dailyBudget;
      if (budgetMode === "AD_SET_DAILY") defaults["adSets[0].dailyBudgetAmount"] = dailyBudget;
    }
  }
  const bidStrategyField = draft.fields.find((item) => item.path === "adSets[0].bidStrategy");
  const allowedBidStrategies = bidStrategyField?.constraints?.acceptedValues ?? [];
  const bidStrategy = allowedBidStrategies.includes("LOWEST_COST_WITHOUT_CAP")
    ? "LOWEST_COST_WITHOUT_CAP"
    : allowedBidStrategies[0];
  if (bidStrategy) defaults["adSets[0].bidStrategy"] = bidStrategy;
  if (draft.fields.some((item) => item.path === "adSets[0].targeting.audienceThemes")) {
    const audienceThemes = blueprint.targeting.audienceThemes.length
      ? blueprint.targeting.audienceThemes
      : blueprint.strategy.audiences.map((item) => item.name);
    defaults["adSets[0].targeting.audienceThemes"] = audienceThemes.length
      ? audienceThemes
      : profile?.marketingContext?.targetCustomer
        ? [profile.marketingContext.targetCustomer]
        : [];
  }
  return applyProviderDraftRecommendations(draft, defaults, { onlyMissing });
}

function selectedLookupOptionLabels(
  draft: import("../ai-campaign-setup/mapping/provider-draft.builder.js").ProviderCampaignDraft,
  fieldPath: string,
): string[] {
  const field = draft.fields.find((item) => item.path === fieldPath);
  if (!field || !Array.isArray(field.value)) return [];
  const selected = new Set(field.value.filter((value): value is string => typeof value === "string"));
  return (field.options ?? [])
    .filter((option) => selected.has(option.value))
    .map((option) => option.label.split(" · ")[0]?.trim() ?? "")
    .filter(Boolean);
}

function recoverSavedProviderDrafts(
  savedDraft: {
    blueprint?: AiCampaignBlueprint;
    capabilityResolution?: AiCampaignCapabilityResolution;
    providerDrafts?: AiProviderCampaignDrafts;
    metadata?: { generatedAt?: string };
  },
  profile: BusinessProfile | null,
): AiProviderCampaignDrafts | null {
  if (!savedDraft.blueprint || !savedDraft.capabilityResolution) return null;
  const generatedAt = savedDraft.metadata?.generatedAt ?? new Date().toISOString();
  const providerDrafts = savedDraft.providerDrafts ?? buildAiProviderCampaignDrafts(
    savedDraft.blueprint,
    savedDraft.capabilityResolution,
    generatedAt,
  );
  return {
    ...providerDrafts,
    providers: {
      ...providerDrafts.providers,
      googleAds: applyGoogleDraftRecommendations(
        providerDrafts.providers.googleAds,
        savedDraft.blueprint,
        profile,
        undefined,
        true,
      ),
      metaAds: applyMetaDraftRecommendations(
        providerDrafts.providers.metaAds,
        savedDraft.blueprint,
        profile,
        undefined,
        true,
      ),
    },
  };
}

async function enrichSelectedAccountDraft(
  userId: string,
  provider: "googleAds" | "metaAds",
  account: { externalAccountId: string; name: string; currency?: string | null; timezone?: string | null; providerData?: Record<string, unknown> },
  draft: import("../ai-campaign-setup/mapping/provider-draft.builder.js").ProviderCampaignDraft,
  blueprint: AiCampaignBlueprint,
  selectedProviders: string[],
  profile: BusinessProfile | null,
) {
  const dailyBudget = recommendDailyBudget(profile, account.currency, selectedProviders);
  const profileLocationSuggestions = getProfileTargetLocationSuggestions(profile);
  const languageHints = getProfileLanguageHints(profile, blueprint);
  if (provider === "googleAds") {
    const context = await getGoogleAdsCreationContext(userId, account.externalAccountId);
    const [userListRows, pmaxAudiences, googleImageAssets, googleVideoAssets, googleCreativeAssets] = await Promise.all([
      googleLookupRows(context, `SELECT user_list.resource_name, user_list.name, user_list.type, user_list.membership_status FROM user_list WHERE user_list.membership_status != 'CLOSED' ORDER BY user_list.name LIMIT 200`).catch(() => []),
      draft.campaignType === "PERFORMANCE_MAX"
        ? getGoogleAdsAudiences(context).then((result) => result.audiences).catch(() => [])
        : Promise.resolve([]),
      ["DISPLAY", "PERFORMANCE_MAX", "DEMAND_GEN"].includes(draft.campaignType)
        ? listGoogleAdsAssets(userId, account.externalAccountId, { kind: "IMAGE", limit: 100 }).then((result) => result.assets).catch(() => [])
        : Promise.resolve([]),
      ["PERFORMANCE_MAX", "DEMAND_GEN"].includes(draft.campaignType)
        ? listGoogleAdsAssets(userId, account.externalAccountId, { kind: "VIDEO", limit: 100 }).then((result) => result.assets).catch(() => [])
        : Promise.resolve([]),
      draft.campaignType === "DEMAND_GEN"
        ? listGoogleAdsAssets(userId, account.externalAccountId, { kind: "CREATIVE", limit: 100 }).then((result) => result.assets).catch(() => [])
        : Promise.resolve([]),
    ]);
    const googleLocationsField = draft.fields.find((item) => item.path === "campaign.targeting.locations");
    const proposedGoogleLocations = googleLocationsField?.value;
    const savedGoogleNames = Array.isArray(proposedGoogleLocations)
      ? proposedGoogleLocations.filter((item): item is string => typeof item === "string")
      : [];
    const explicitlySelectedGoogleNames = googleLocationsField?.source === "USER_INPUT"
      ? savedGoogleNames
        .filter((item) => !item.toLowerCase().startsWith("exclude:"))
        .filter((item) => item.trim())
      : [];
    const explicitlySelectedGoogleExcludedNames = googleLocationsField?.source === "USER_INPUT"
      ? savedGoogleNames.filter((item) => item.toLowerCase().startsWith("exclude:"))
        .map((item) => item.replace(/^exclude:/i, "").trim()).filter(Boolean)
      : [];
    const profileExplicitLocations = (profile?.targetLocations ?? []).map((item) => item.trim()).filter(Boolean);
    const includedGoogleNames = explicitlySelectedGoogleNames.length
      ? explicitlySelectedGoogleNames
      : profileExplicitLocations.length
        ? profileExplicitLocations
        : profileLocationSuggestions.length
          ? profileLocationSuggestions
          : savedGoogleNames.length
            ? savedGoogleNames.filter((item) => !item.toLowerCase().startsWith("exclude:"))
            : blueprint.targeting.includedLocations.map((item) => item.name);
    const excludedGoogleNames = savedGoogleNames.length
      ? savedGoogleNames.filter((item) => item.toLowerCase().startsWith("exclude:")).map((item) => item.slice(8).trim())
      : blueprint.targeting.excludedLocations.map((item) => item.name);
    const googleLocationNames = [
      ...includedGoogleNames,
      ...excludedGoogleNames.map((item) => "Exclude: " + item),
    ];
    const resolveGoogleGeoOptions = async (names: string[]) => {
      const normalized = names.map((item) => item.trim().slice(0, 100)).filter((value, index, all) => value.length >= 2 && all.indexOf(value) === index).slice(0, 12);
      const results = await Promise.all(normalized.map((query) => searchGoogleAdsLocations(context, { query, locale: "en" }).catch(() => null)));
      return results.flatMap((result) => result?.locations ?? []).filter((item) => item.resourceName).map((item) => ({ value: String(item.resourceName), label: [item.canonicalName || item.name, item.countryCode, item.targetType].filter(Boolean).join(" · ") })).filter((item, index, all) => all.findIndex((candidate) => candidate.value === item.value) === index);
    };
    const [includedGeoOptions, excludedGeoOptions, languageOptions] = await Promise.all([
      resolveGoogleGeoOptions(includedGoogleNames),
      resolveGoogleGeoOptions(excludedGoogleNames),
      draft.fields.some((item) => item.path === "languages")
        ? getGoogleAdsLanguages(context).then((result) => result.languages.filter((item) => item.resourceName).map((item) => ({ value: String(item.resourceName), label: [item.name, item.code].filter(Boolean).join(" · ") }))).catch(() => [])
        : Promise.resolve([]),
    ]);
    const preselectedGoogleIncludedResources = selectUniqueExactCityResourceValues(
      [...explicitlySelectedGoogleNames, ...profileExplicitLocations],
      includedGeoOptions,
      profile?.countryCode,
    );
    const preselectedGoogleExcludedResources = selectUniqueExactCityResourceValues(
      explicitlySelectedGoogleExcludedNames,
      excludedGeoOptions,
      profile?.countryCode,
    );
    const suggestedGoogleLanguages = suggestedLanguageOptionValues(languageHints, languageOptions);
    const audienceOptions = userListRows.map((row) => row.userList ?? {}).filter((item) => item.resourceName)
      .map((item) => ({ value: String(item.resourceName), label: String(item.name ?? "Google Ads audience") }));
    const pmaxAudienceSignalOptions = pmaxAudiences
      .filter((item) => item.resourceName && String(item.status ?? "").toUpperCase() === "ENABLED")
      .map((item) => ({ value: String(item.resourceName), label: String(item.name ?? "Google Ads Audience") }))
      .filter((item, index, all) => all.findIndex((candidate) => candidate.value === item.value) === index);
    const googleImageOptions = googleImageAssets
      .filter((item) => item.kind === "IMAGE" && item.resourceName)
      .map((item) => {
        const dimensionsRatio = item.width && item.height ? item.width / item.height : null;
        const ratioParts = typeof item.aspectRatio === "string" ? item.aspectRatio.split(":").map(Number) : [];
        const ratioNumerator = ratioParts[0] ?? 0;
        const ratioDenominator = ratioParts[1] ?? 0;
        const ratio = dimensionsRatio && Number.isFinite(dimensionsRatio)
          ? dimensionsRatio
          : ratioParts.length === 2 && ratioNumerator > 0 && ratioDenominator > 0
            ? ratioNumerator / ratioDenominator
            : null;
        const dimensions = item.width && item.height ? item.width + "×" + item.height : "";
        return {
          value: String(item.resourceName),
          label: [item.name || "Google Ads image", dimensions, item.aspectRatio].filter(Boolean).join(" · "),
          ratio,
          width: item.width,
          height: item.height,
        };
      })
      .filter((item) => item.ratio !== null)
      .filter((item, index, all) => all.findIndex((candidate) => candidate.value === item.value) === index);
    const googleLandscapeImageOptions = googleImageOptions
      .filter((item) => item.ratio !== null && item.ratio >= 1.75 && item.ratio <= 2.1 && (item.width ?? 0) >= 600 && (item.height ?? 0) >= 314)
      .map(({ value, label }) => ({ value, label }));
    const googleSquareImageOptions = googleImageOptions
      .filter((item) => item.ratio !== null && item.ratio >= 0.9 && item.ratio <= 1.1 && (item.width ?? 0) >= 300 && (item.height ?? 0) >= 300)
      .map(({ value, label }) => ({ value, label }));
    const googleLogoOptions = googleImageOptions
      .filter((item) => item.ratio !== null && item.ratio >= 0.9 && item.ratio <= 1.1 && (item.width ?? 0) >= 128 && (item.height ?? 0) >= 128)
      .map(({ value, label }) => ({ value, label }));
    const googleLandscapeLogoOptions = googleImageOptions
      .filter((item) => item.ratio !== null && item.ratio >= 2.5 && item.ratio <= 5 && (item.width ?? 0) >= 512 && (item.height ?? 0) >= 128)
      .map(({ value, label }) => ({ value, label }));
    const googleVideoOptions = googleVideoAssets
      .filter((item) => item.kind === "VIDEO" && item.resourceName && item.videoId)
      .map((item) => ({
        value: String(item.resourceName),
        label: [item.name || item.videoId, item.videoId].filter(Boolean).join(" · "),
      }))
      .filter((item, index, all) => all.findIndex((candidate) => candidate.value === item.value) === index);
    const googleCarouselCardOptions = googleCreativeAssets
      .filter((item) => item.assetType === "DEMAND_GEN_CAROUSEL_CARD" && item.resourceName)
      .map((item) => ({
        value: String(item.resourceName),
        label: [
          item.name,
          item.providerCreative?.headlines?.[0],
          item.providerCreative?.finalUrls?.[0],
        ].filter(Boolean).join(" · "),
      }))
      .filter((item, index, all) => all.findIndex((candidate) => candidate.value === item.value) === index);
    const withResources = applyProviderDraftLookupOptions(draft, [
      { fieldPath: "adGroup.audienceCriteria", options: audienceOptions, defaultValue: [], note: "Account-owned User Lists returned by Google Ads; choose only audiences appropriate to the campaign." },
      { fieldPath: "assetGroups[0].audienceSignals", options: pmaxAudienceSignalOptions, defaultValue: [], autoSelectSingle: false, note: "Reusable Google Ads Audience resources from the selected customer. These differ from User Lists and must be chosen explicitly for Performance Max signals." },
      { fieldPath: "adCreativeDraft.imageAssets.marketingImageAssetResourceNames", options: googleLandscapeImageOptions, defaultValue: [], autoSelectSingle: false, note: "Landscape Image assets owned by this Google Ads customer. Select at least one for a Responsive Display Ad. If none appear, upload the image to this Google Ads customer through the existing campaign asset workflow, then reload the draft." },
      { fieldPath: "adCreativeDraft.imageAssets.squareMarketingImageAssetResourceNames", options: googleSquareImageOptions, defaultValue: [], autoSelectSingle: false, note: "Square Image assets owned by this Google Ads customer. Select at least one for a Responsive Display Ad. If none appear, upload the image to this Google Ads customer through the existing campaign asset workflow, then reload the draft." },
      { fieldPath: "assetGroups[0].landscapeMarketingImages", options: googleLandscapeImageOptions, defaultValue: [], autoSelectSingle: false, note: "Provider-owned landscape MARKETING_IMAGE assets for the selected Google Ads customer. Upload missing media to that customer before returning to this picker." },
      { fieldPath: "assetGroups[0].squareMarketingImages", options: googleSquareImageOptions, defaultValue: [], autoSelectSingle: false, note: "Provider-owned square SQUARE_MARKETING_IMAGE assets for the selected Google Ads customer. Upload missing media to that customer before returning to this picker." },
      { fieldPath: "assetGroups[0].mediaAssets.logoAssetResourceNames", options: googleLogoOptions, defaultValue: [], autoSelectSingle: false, note: "Provider-owned square LOGO image assets. The selected customer and resource type are verified by Google Ads preflight." },
      { fieldPath: "assetGroups[0].mediaAssets.landscapeLogoAssetResourceNames", options: googleLandscapeLogoOptions, defaultValue: [], autoSelectSingle: false, note: "Provider-owned landscape logo assets for the selected Google Ads customer." },
      { fieldPath: "assetGroups[0].videos", options: googleVideoOptions, defaultValue: [], autoSelectSingle: false, note: "YouTube videos available in the selected Google Ads customer. The selected resource name is passed as a YOUTUBE_VIDEO asset group attachment. Add missing videos to the account first, then reload the draft." },
      { fieldPath: "adCreativeDraft.marketingImageAssetResourceNames", options: googleLandscapeImageOptions, defaultValue: [], autoSelectSingle: false, note: "Demand Gen landscape marketing images owned by the selected Google Ads account." },
      { fieldPath: "adCreativeDraft.squareMarketingImageAssetResourceNames", options: googleSquareImageOptions, defaultValue: [], autoSelectSingle: false, note: "Demand Gen square marketing images owned by the selected Google Ads account." },
      { fieldPath: "adCreativeDraft.logoAssetResourceNames", options: googleLogoOptions, defaultValue: [], autoSelectSingle: false, note: "Demand Gen logo images. At least one provider-owned square logo is required for live creation." },
      { fieldPath: "adCreativeDraft.youtubeVideoAssetResourceNames", options: googleVideoOptions, defaultValue: [], autoSelectSingle: false, note: "Demand Gen video-responsive format requires at least one provider-owned YouTube video asset." },
      { fieldPath: "adCreativeDraft.carouselCardAssetResourceNames", options: googleCarouselCardOptions, defaultValue: [], autoSelectSingle: false, note: "Demand Gen carousel cards. Select 2–10 native DEMAND_GEN_CAROUSEL_CARD assets already owned by the selected Google Ads customer." },
      { fieldPath: "campaign.branding.logoAssetResourceNames", options: googleLogoOptions, defaultValue: [], autoSelectSingle: false, note: "Provider-owned square LOGO image assets linked at Campaign level when brand guidelines are enabled." },
      { fieldPath: "campaign.branding.landscapeLogoAssetResourceNames", options: googleLandscapeLogoOptions, defaultValue: [], autoSelectSingle: false, note: "Provider-owned landscape logo assets linked at Campaign level when brand guidelines are enabled." },
      { fieldPath: "locations.includedGeoTargetConstants", options: includedGeoOptions, defaultValue: preselectedGoogleIncludedResources, autoSelectSingle: false, note: "Exact, unique City matches for explicitly selected Business Profile locations in the same country are preselected. Review before creation; ambiguous matches remain unselected." },
      { fieldPath: "locations.excludedGeoTargetConstants", options: excludedGeoOptions, defaultValue: preselectedGoogleExcludedResources, autoSelectSingle: false, note: "Only explicitly selected exclusions with an exact, unique City match in the same country are preselected." },
      { fieldPath: "languages", options: languageOptions, defaultValue: suggestedGoogleLanguages, autoSelectSingle: false, requiresConfirmation: suggestedGoogleLanguages.length > 0, note: `Targetable language constants returned by the selected Google Ads customer. Suggestions come only from explicit Business Profile preferences or website language evidence; country and location are never used to infer a language. ${suggestedGoogleLanguages.length ? "Review and confirm the suggested language before using it." : "No language is selected; English may be considered as a reviewable starting option when available."}` },
    ]);
    return applyGoogleDraftRecommendations(withResources, blueprint, profile, dailyBudget);
  }

  const context = await getMetaAdsCreationContext(userId, account.externalAccountId);
  const accessToken = await getProviderAccessToken(userId, "metaAds");
  const discovery = await discoverMetaAssetReadiness(accessToken, {
    externalAccountId: account.externalAccountId,
    name: account.name,
    providerData: account.providerData,
  });
  const [pixels, customConversions, customAudiences, metaImageAssets, metaVideoAssets] = await Promise.all([
    metaLookup(context, `${context.adAccountId}/adspixels`, "id,name,last_fired_time,creation_time", 200).catch(() => []),
    metaLookup(context, `${context.adAccountId}/customconversions`, "id,name,custom_event_type,event_source_id,event_source_type,is_archived,is_unavailable", 200).catch(() => []),
    metaLookup(context, `${context.adAccountId}/customaudiences`, "id,name,subtype,operation_status,delivery_status", 200).catch(() => []),
    draft.fields.some((item) => item.path === "ads[0].creative.image")
      ? listMetaAdsAssets(userId, account.externalAccountId, { kind: "IMAGE", limit: 100 }).then((result) => result.assets).catch(() => [])
      : Promise.resolve([]),
    draft.fields.some((item) => item.path === "ads[0].creative.video")
      ? listMetaAdsAssets(userId, account.externalAccountId, { kind: "VIDEO", limit: 100 }).then((result) => result.assets).catch(() => [])
      : Promise.resolve([]),
  ]);
  const metaIncludedValue = draftFieldValue(draft, "adSets[0].targeting.includedGeoLocations");
  const metaExcludedValue = draftFieldValue(draft, "adSets[0].targeting.excludedGeoLocations");
  const savedMetaIncludedNames = Array.isArray(metaIncludedValue)
    ? metaIncludedValue.filter((item): item is string => typeof item === "string")
    : [];
  const metaIncludedLocationsField = draft.fields.find((item) => item.path === "adSets[0].targeting.includedGeoLocations");
  const explicitlySelectedMetaNames = metaIncludedLocationsField?.source === "USER_INPUT"
    ? savedMetaIncludedNames
    : [];
  const profileExplicitLocations = (profile?.targetLocations ?? []).map((item) => item.trim()).filter(Boolean);
  const metaIncludedNames = explicitlySelectedMetaNames.length
    ? explicitlySelectedMetaNames
    : profileExplicitLocations.length
      ? profileExplicitLocations
      : profileLocationSuggestions.length
        ? profileLocationSuggestions
        : savedMetaIncludedNames.length
          ? savedMetaIncludedNames
          : blueprint.targeting.includedLocations.map((item) => item.name);
  const metaExcludedLocationsField = draft.fields.find((item) => item.path === "adSets[0].targeting.excludedGeoLocations");
  const explicitlySelectedMetaExcludedNames = metaExcludedLocationsField?.source === "USER_INPUT" && Array.isArray(metaExcludedValue)
    ? metaExcludedValue.filter((item): item is string => typeof item === "string")
    : [];
  const metaExcludedNames = explicitlySelectedMetaExcludedNames.length
    ? explicitlySelectedMetaExcludedNames
    : blueprint.targeting.excludedLocations.map((item) => item.name);
  const searchMetaGeoOptions = async (names: string[]) => {
    const normalized = names.map((item) => item.trim().slice(0, 100)).filter((value, index, all) => value.length >= 2 && all.indexOf(value) === index).slice(0, 12);
    const results = await Promise.all(normalized.map(async (query) => Promise.all(["country", "region", "city", "zip"].map((type) => searchMetaLocations(userId, { query, type, limit: 25 }).catch(() => null)))));
    return results.flat(2).flatMap((result) => result?.locations ?? []).filter((item) => item.key).map((item) => {
      const locationType = String(item.type ?? "").toLowerCase();
      return { value: locationType + ":" + String(item.key), label: [item.name, locationType, item.countryCode].filter(Boolean).join(" · ") };
    }).filter((item, index, all) => all.findIndex((candidate) => candidate.value === item.value) === index);
  };
  const proposedAudienceThemes = draftFieldValue(draft, "adSets[0].targeting.audienceThemes");
  const audienceQueries = (Array.isArray(proposedAudienceThemes)
    ? proposedAudienceThemes.filter((item): item is string => typeof item === "string")
    : blueprint.strategy.audiences.map((item) => item.name))
    .map((item) => item.trim().slice(0, 100))
    .filter((item, index, all) => item.length >= 2 && all.indexOf(item) === index)
    .slice(0, 3);
  const [includedGeoOptions, excludedGeoOptions, localeOptions, detailedTargetingResults] = await Promise.all([
    searchMetaGeoOptions(metaIncludedNames),
    searchMetaGeoOptions(metaExcludedNames),
    draft.fields.some((item) => item.path === "adSets[0].targeting.locales")
      ? searchMetaLocales(userId, { limit: 100 }).then((result) => result.locales.map((item) => ({ value: item.id, label: item.name }))).catch(() => [])
      : Promise.resolve([]),
    Promise.all(audienceQueries.flatMap((query) =>
      (["interest", "behavior"] as const).map((kind) =>
        searchMetaDetailedTargeting(userId, { kind, query, limit: 25 }).catch(() => null),
      ),
    )),
  ]);
  const preselectedMetaIncludedResources = selectUniqueExactCityResourceValues(
    [...explicitlySelectedMetaNames, ...profileExplicitLocations],
    includedGeoOptions,
    profile?.countryCode,
  );
  const preselectedMetaExcludedResources = selectUniqueExactCityResourceValues(
    explicitlySelectedMetaExcludedNames,
    excludedGeoOptions,
    profile?.countryCode,
  );
  const suggestedMetaLanguages = suggestedLanguageOptionValues(languageHints, localeOptions);
  const flexibleSpecOptions = detailedTargetingResults
    .flatMap((result) => result?.results ?? [])
    .filter((item) => ["interests", "behaviors"].includes(item.targetingField) && /^\d+$/.test(item.id))
    .map((item) => ({
      value: item.targetingField + ":" + item.id + ":" + encodeURIComponent(item.name),
      label: item.name + " · " + item.targetingField.replaceAll("_", " "),
    }))
    .filter((item, index, all) => all.findIndex((candidate) => candidate.value === item.value) === index);
  const pixelById = new Map(pixels.filter((item) => item.id).map((item) => [String(item.id), item]));
  const pixelOptions = discovery.pixels.items
    .filter((item) => item.selectedAdAccountAssociation === "available_through_selected_account")
    .map((item) => ({
      value: item.id,
      label: item.name || pixelById.get(item.id)?.name || `Meta Dataset ${item.id}`,
      lastFired: String(pixelById.get(item.id)?.last_fired_time ?? ""),
    }))
    .sort((a, b) => b.lastFired.localeCompare(a.lastFired))
    .map(({ value, label }) => ({ value, label }));
  const metaImageOptions = metaImageAssets
    .filter((item) => item.kind === "IMAGE" && typeof item.imageHash === "string" && item.imageHash.trim())
    .map((item) => {
      const dimensions = item.width && item.height ? item.width + "×" + item.height : "";
      return {
        value: String(item.imageHash),
        label: [item.name || "Meta account image", dimensions, item.aspectRatio].filter(Boolean).join(" · "),
      };
    })
    .filter((item, index, all) => all.findIndex((candidate) => candidate.value === item.value) === index);
  const metaVideoOptions = metaVideoAssets
    .filter((item) => item.kind === "VIDEO" && typeof item.videoId === "string" && /^\d+$/.test(item.videoId) &&
      typeof item.thumbnailUrl === "string" && /^https:\/\//i.test(item.thumbnailUrl))
    .map((item) => ({
      value: String(item.videoId),
      label: [item.name || "Meta account video", item.width && item.height ? item.width + "×" + item.height : "", item.aspectRatio].filter(Boolean).join(" · "),
      metadata: { thumbnailUrl: String(item.thumbnailUrl) },
    }))
    .filter((item, index, all) => all.findIndex((candidate) => candidate.value === item.value) === index);
  const eligiblePages = discovery.pages.items.filter((item) => item.canAdvertise === true);
  const pageOptions = eligiblePages.map((item) => ({ value: item.id, label: `${item.name} · Facebook Page` }));
  const promotedPages = eligiblePages.filter((item) => item.adAccountAssociation === "promoted_under_selected_account");
  const preferredPage = promotedPages.length === 1 ? promotedPages[0]?.id : soleOption(pageOptions);
  const instagramOptions = discovery.instagramAccounts.items
    .map((item) => ({ value: item.id, label: item.username ? `@${item.username}` : item.name || `Instagram ${item.id}` }));
  const customAudienceOptions = customAudiences.filter((item) => item.id && !["DELETED", "ARCHIVED"].includes(String(item.operation_status ?? "").toUpperCase()))
    .map((item) => ({ value: String(item.id), label: String(item.name ?? "Meta Custom Audience") }));
  let next = applyProviderDraftLookupOptions(draft, [
    { fieldPath: "ads[0].identity.pageId", options: pageOptions, defaultValue: preferredPage, note: discovery.pages.message },
    { fieldPath: "ads[0].creative.image", options: metaImageOptions, defaultValue: undefined, autoSelectSingle: false, note: "Image hashes returned by the selected Meta Ad Account. Choose an image already uploaded to this account; no image upload is performed during onboarding preflight. Upload missing media to the account before returning to this picker." },
    { fieldPath: "ads[0].creative.video", options: metaVideoOptions, defaultValue: undefined, autoSelectSingle: false, note: "Processed videos returned by the selected Meta Ad Account. Only videos with an HTTPS thumbnail are selectable; the video ID and thumbnail are kept together for the native creative." },
    { fieldPath: "ads[0].identity.instagramActorId", options: instagramOptions, defaultValue: soleOption(instagramOptions), note: discovery.instagramAccounts.message },
    { fieldPath: "ads[0].measurement.pixelOrDatasetId", options: pixelOptions, defaultValue: pixelOptions[0]?.value, note: discovery.pixels.message + " The most recently active eligible Pixel/Dataset is preselected when Meta returns activity metadata." },
    { fieldPath: "adSets[0].targeting.includedGeoResourceIds", options: includedGeoOptions, defaultValue: preselectedMetaIncludedResources, autoSelectSingle: false, note: "Exact, unique City matches for explicitly selected Business Profile locations in the same country are preselected. Review before creation; ambiguous matches remain unselected." },
    { fieldPath: "adSets[0].targeting.excludedGeoResourceIds", options: excludedGeoOptions, defaultValue: preselectedMetaExcludedResources, autoSelectSingle: false, note: "Only explicitly selected exclusions with an exact, unique City match in the same country are preselected." },
    { fieldPath: "adSets[0].targeting.locales", options: localeOptions, defaultValue: suggestedMetaLanguages, autoSelectSingle: false, requiresConfirmation: suggestedMetaLanguages.length > 0, note: `Locale IDs returned by Meta adlocale targeting search. Suggestions come only from explicit Business Profile preferences or website language evidence; country and location are never used to infer a language. ${suggestedMetaLanguages.length ? "Review and confirm the suggested locale before using it." : "No locale is selected; English may be considered as a reviewable starting option when available."}` },
    { fieldPath: "adSets[0].targeting.flexibleSpec", options: flexibleSpecOptions, defaultValue: [], autoSelectSingle: false, note: "Provider-returned interests and behaviors based on reviewed audience themes. Select only relevant, policy-eligible options; demographic/protected categories are not suggested here." },
    { fieldPath: "adSets[0].targeting.includedCustomAudiences", options: customAudienceOptions, defaultValue: [], note: "Account-owned Custom Audiences available for inclusion." },
    { fieldPath: "adSets[0].targeting.excludedCustomAudiences", options: customAudienceOptions, defaultValue: [], note: "Account-owned Custom Audiences available for exclusion." },
  ]);

  const selectedPageId = String(draftFieldValue(next, "ads[0].identity.pageId") ?? "");
  let formOptions: DraftResourceOption[] = [];
  if (selectedPageId) {
    const forms = await metaLookup(context, `${selectedPageId}/leadgen_forms`, "id,name,status", 100).catch(() => []);
    formOptions = forms.filter((item) => item.id && String(item.status ?? "ACTIVE").toUpperCase() === "ACTIVE")
      .map((item) => ({ value: String(item.id), label: String(item.name ?? "Instant Form") }));
  }
  const selectedPixelId = String(draftFieldValue(next, "ads[0].measurement.pixelOrDatasetId") ?? "");
  const pixelCustomConversions = customConversions.filter((item) => selectedPixelId && String(item.event_source_id ?? "") === selectedPixelId);
  const eventOptions = [
    { value: "PURCHASE", label: "Purchase · Standard event" },
    { value: "LEAD", label: "Lead · Standard event" },
    { value: "ADD_TO_CART", label: "Add to cart · Standard event" },
    { value: "INITIATED_CHECKOUT", label: "Initiate checkout · Standard event" },
    { value: "COMPLETE_REGISTRATION", label: "Complete registration · Standard event" },
    { value: "CONTACT", label: "Contact · Standard event" },
    { value: "SUBSCRIBE", label: "Subscribe · Standard event" },
    { value: "START_TRIAL", label: "Start trial · Standard event" },
  ].filter((item, index, all) => all.findIndex((candidate) => candidate.value === item.value) === index);
  const customConversionOptions = pixelCustomConversions
    .filter((item) => item.id && !item.is_archived && !item.is_unavailable)
    .map((item) => ({ value: String(item.id), label: `${String(item.name ?? "Custom conversion")} · Custom Conversion` }))
    .filter((item, index, all) => all.findIndex((candidate) => candidate.value === item.value) === index);
  const objective = String(draftFieldValue(next, "campaign.objective") ?? "");
  const preferredEvent = objective === "OUTCOME_SALES" ? "PURCHASE" : objective === "OUTCOME_LEADS" ? "LEAD" : undefined;
  let billingOptions: DraftResourceOption[] = [];
  try {
    const billing = getMetaAdsBillingCapabilities({
      adAccountId: context.adAccountId,
      campaignObjective: objective,
      optimizationGoal: String(draftFieldValue(next, "adSets[0].optimizationGoal") ?? ""),
    });
    billingOptions = billing.supportedBillingEvents.map((value) => ({ value, label: value.replaceAll("_", " ") }));
  } catch {
    // Keep unsupported combinations explicitly unresolved.
  }
  next = applyProviderDraftLookupOptions(next, [
    { fieldPath: "ads[0].destination.instantFormId", options: formOptions, defaultValue: soleOption(formOptions), note: "Active lead forms owned by the selected Facebook Page." },
    { fieldPath: "ads[0].measurement.conversionEvent", options: eventOptions, defaultValue: eventOptions.some((item) => item.value === preferredEvent) ? preferredEvent : undefined, note: "Standard Meta conversion events supported by this campaign path. Pixel existence does not prove event delivery or event activity." },
    { fieldPath: "ads[0].measurement.customConversionId", options: customConversionOptions, defaultValue: undefined, autoSelectSingle: false, note: "Active Meta Custom Conversions sourced from the currently selected Pixel/Dataset and returned by the selected Ad Account." },
    { fieldPath: "adSets[0].billingEvent", options: billingOptions, defaultValue: billingOptions.find((item) => item.value === "IMPRESSIONS")?.value ?? billingOptions[0]?.value, note: "Allowed billing events from AdSyntra's server-side objective/optimization/API-version matrix." },
  ]);
  return applyMetaDraftRecommendations(next, blueprint, profile, dailyBudget);
}

async function lookupTargetingLocations(
  userId: string,
  names: string[],
  providerDrafts: AiProviderCampaignDrafts,
): Promise<AiCampaignGeographicLookupResult[]> {
  const queries = [...new Set(names.map((name) => name.trim()).filter((name) => name.length >= 2))].slice(0, 12);
  const results: AiCampaignGeographicLookupResult[] = [];

  const googleDraft = providerDrafts.providers.googleAds;
  const googleAccountId = String(
    googleDraft?.fields.find((item) => item.path === "campaign.providerAccountId")?.value ?? "",
  ).trim();
  let resolvedWithGoogle = false;
  if (googleAccountId) {
    const account = await AdAccountModel.findOne({
      userId,
      provider: "googleAds",
      externalAccountId: googleAccountId,
      status: "active",
    }).select("externalAccountId").lean().exec();
    if (account) {
      resolvedWithGoogle = true;
      const context = await getGoogleAdsCreationContext(userId, account.externalAccountId);
      const matches = await Promise.all(queries.map(async (query) => {
        const response = await searchGoogleAdsLocations(context, { query, locale: "en" });
        return response.locations.flatMap((location) =>
          location.targetType?.toUpperCase() === "CITY" &&
          location.resourceName &&
          location.name
            ? [{
                query,
                name: String(location.name),
                region: Array.isArray(location.parents) && typeof location.parents[0]?.name === "string"
                  ? location.parents[0]?.name ?? null
                  : null,
                countryCode: typeof location.countryCode === "string" ? location.countryCode : null,
                provider: "googleAds" as const,
                resourceId: String(location.resourceName),
              }]
            : [],
        );
      }));
      results.push(...matches.flat());
    }
  }

  const metaDraft = providerDrafts.providers.metaAds;
  const metaAccountId = String(
    metaDraft?.fields.find((item) => item.path === "campaign.providerAccountId")?.value ?? "",
  ).trim();
  if (!resolvedWithGoogle && metaAccountId) {
    const account = await AdAccountModel.findOne({
      userId,
      provider: "metaAds",
      externalAccountId: metaAccountId,
      status: "active",
    }).select("externalAccountId").lean().exec();
    if (account) {
      const matches = await Promise.all(queries.map(async (query) => {
        const response = await searchMetaLocations(userId, { query, type: "city", limit: 25 });
        return response.locations.flatMap((location) =>
          location.type.toLowerCase() === "city"
            ? [{
                query,
                name: location.name,
                region: location.region,
                countryCode: location.countryCode,
                provider: "metaAds" as const,
                resourceId: location.key,
              }]
            : [],
        );
      }));
      results.push(...matches.flat());
    }
  }

  return results;
}

function buildProfileUpdate(
  input: unknown,
  profileInput: BusinessProfileInput,
): UpdateQuery<BusinessProfile> {
  const body = input !== null && typeof input === "object" && !Array.isArray(input)
    ? input as Record<string, unknown>
    : {};
  const clearable = [
    "brandName",
    "websiteUrl",
    "productPriceRange",
    "monthlyAdBudget",
    "landingPageUrl",
    "phoneE164",
    "description",
    "address",
  ] as const;
  const unset: Record<string, 1> = {};

  for (const key of clearable) {
    if (Object.prototype.hasOwnProperty.call(body, key) && (body[key] === null || body[key] === "")) {
      unset[key] = 1;
    }
  }

  if (
    Object.prototype.hasOwnProperty.call(body, "marketingContext") &&
    (body.marketingContext === null || !profileInput.marketingContext)
  ) {
    unset.marketingContext = 1;
  }

  const update: UpdateQuery<BusinessProfile> = { $set: profileInput };
  if (Object.keys(unset).length) update.$unset = unset;
  return update;
}

/* -------------------------------------------------------------------------- */
/* Shared business profile                                                    */
/* -------------------------------------------------------------------------- */

const onboardingGateDependencies: OnboardingGateDependencies = {
  // Set ONBOARDING_ENFORCEMENT_ENABLED=false to switch the dashboard guard off quickly.
  enforcementEnabled: () => process.env.ONBOARDING_ENFORCEMENT_ENABLED?.trim().toLowerCase() !== "false",
  listRuns: async (clerkUserId) => {
    const runs = await OnboardingRunModel.find({ clerkUserId })
      .select("_id mode status currentStep updatedAt")
      .sort({ updatedAt: -1 })
      .limit(25)
      .lean()
      .exec();
    return runs.map((run) => ({
      id: String(run._id),
      mode: run.mode,
      status: run.status,
      currentStep: run.currentStep ?? null,
    }));
  },
  hasCampaigns: async (clerkUserId) => Boolean(await CampaignModel.exists({ ownerUserId: clerkUserId })),
  hasConnectedAccount: async (clerkUserId) => Boolean(await AdAccountModel.exists({ userId: clerkUserId })),
};

/**
 * Tells the frontend whether this advertiser must finish onboarding before using
 * the dashboard (signup done but onboarding failed/abandoned), and where to resume.
 */
router.get("/status", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");

  try {
    const status = await resolveOnboardingGateStatus(clerkUserId, onboardingGateDependencies);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ success: true, ...status });
  } catch (error) {
    console.error("Failed to resolve onboarding status:", error);
    return sendError(res, 500, "Unable to check your onboarding progress right now.");
  }
});

router.get("/business-profile", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");

  try {
    const profile = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
    return res.status(200).json({ success: true, profile });
  } catch (error) {
    console.error("Failed to load onboarding business profile:", error);
    return sendError(res, 500, "Unable to load the business profile right now.");
  }
});

router.get(
  "/business-profile/currency-rate",
  rateLimit({
    windowMs: 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
  }),
  async (req: Request, res: Response) => {
    const clerkUserId = getAuthenticatedUserId(req);
    if (!clerkUserId) return sendError(res, 401, "Authentication required.");

    const fromCurrency = String(req.query.from ?? "").trim().toUpperCase();
    const toCurrency = String(req.query.to ?? "").trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(fromCurrency) || !/^[A-Z]{3}$/.test(toCurrency)) {
      return sendError(res, 400, "Provide valid three-letter source and target currency codes.");
    }

    res.setHeader("Cache-Control", "private, max-age=900");
    try {
      const exchangeRate = await getLatestCurrencyExchangeRate(fromCurrency, toCurrency);
      return res.status(200).json({ success: true, exchangeRate });
    } catch (error) {
      console.error("Unable to retrieve a campaign budget exchange rate:", error);
      return sendError(
        res,
        502,
        "A current exchange rate could not be retrieved. You can still enter the provider account budget manually.",
      );
    }
  },
);

/**
 * Fresh Campaign Builder entry point: return only the evidence-backed business
 * objective from the existing AI blueprint pipeline. This does not create an
 * onboarding run or persist the generated blueprint.
 */
router.post(
  "/business-profile/ai-objective-recommendation",
  aiCampaignDraftLimiter,
  async (req: Request, res: Response) => {
    const clerkUserId = getAuthenticatedUserId(req);
    if (!clerkUserId) return sendError(res, 401, "Authentication required.");

    res.setHeader("Cache-Control", "no-store");
    try {
      const profile = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
      if (!profile) {
        return sendError(res, 409, "Complete and save your Business Profile before requesting an AI objective recommendation.");
      }

      await checkAiDraftDailyQuota("generation", clerkUserId);
      const generated = await generateOnboardingAiCampaignDraft({
        profile: profile as BusinessProfile,
        requestId: new Types.ObjectId().toString(),
      });
      const strategy = generated.blueprint.strategy;
      const objective = strategy.primaryGoal === "APP_INSTALLS"
        ? "APP_PROMOTION"
        : strategy.primaryGoal;
      const evidenceIds = Array.isArray(strategy.primaryGoalEvidenceIds)
        ? strategy.primaryGoalEvidenceIds.filter((id): id is string => typeof id === "string")
        : [];
      const evidence = evidenceIds.slice(0, 3).map((id) => {
        const source = generated.blueprint.research.sources?.find((item) => item.id === id);
        if (typeof source?.title === "string" && source.title.trim()) return source.title.trim();
        return typeof source?.kind === "string"
          ? source.kind.replaceAll("_", " ").toLowerCase()
          : "";
      }).filter(Boolean);
      const supportedObjectives = new Set([
        "SALES",
        "LEADS",
        "WEBSITE_TRAFFIC",
        "BRAND_AWARENESS",
        "ENGAGEMENT",
        "APP_PROMOTION",
      ]);
      const recommended = supportedObjectives.has(objective) && evidenceIds.length > 0;

      return res.status(200).json({
        success: true,
        recommendation: {
          status: recommended ? "RECOMMENDED" : "NEEDS_MORE_INFORMATION",
          objective: recommended ? objective : null,
          rationale: strategy.primaryGoalRationale || "",
          evidence,
          unavailableReason: recommended
            ? null
            : strategy.primaryGoalRationale ||
              "The available Business Profile and website evidence did not support a specific campaign objective. Add your product or service, target customer, and purchase or enquiry workflow, then try again.",
        },
        metadata: {
          model: generated.metadata.model,
          promptVersion: generated.metadata.promptVersion,
          generatedAt: generated.metadata.generatedAt,
          researchStatus: generated.metadata.researchStatus,
        },
      });
    } catch (error) {
      if (error instanceof AiCampaignDraftGenerationError) {
        if (error.retryAfterSeconds && error.retryAfterSeconds > 0) {
          res.setHeader("Retry-After", String(Math.ceil(error.retryAfterSeconds)));
        }
        return sendError(res, error.statusCode, error.message, error.code);
      }
      console.error("Failed to generate a Campaign Builder objective recommendation:", error);
      return sendError(res, 500, "Unable to generate an AI objective recommendation right now.");
    }
  },
);

async function saveBusinessProfile(req: Request, res: Response) {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");

  let existing;
  try {
    existing = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
  } catch (error) {
    console.error("Failed to read onboarding business profile before save:", error);
    return sendError(res, 500, "Unable to save the business profile right now.");
  }

  let profileInput: BusinessProfileInput;
  try {
    profileInput = parseBusinessProfile(req.body, existing ?? undefined);
  } catch (error) {
    return sendError(res, 400, error instanceof Error ? error.message : "Invalid business profile.");
  }

  try {
    const profile = await BusinessProfileModel.findOneAndUpdate(
      { clerkUserId },
      {
        ...buildProfileUpdate(req.body, profileInput),
        $setOnInsert: { clerkUserId },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).exec();

    return res.status(existing ? 200 : 201).json({
      success: true,
      message: existing ? "Business profile updated." : "Business profile saved.",
      profile,
    });
  } catch (error) {
    console.error("Failed to save onboarding business profile:", error);
    return sendError(res, 500, "Unable to save the business profile right now.");
  }
}

router.post("/business-profile", saveBusinessProfile);
router.put("/business-profile", saveBusinessProfile);

router.patch("/business-profile", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");

  let existing;
  try {
    existing = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
  } catch (error) {
    console.error("Failed to read onboarding business profile before update:", error);
    return sendError(res, 500, "Unable to update the business profile right now.");
  }
  if (!existing) return sendError(res, 404, "Save the business profile before updating it.");

  let profileInput: BusinessProfileInput;
  try {
    profileInput = parseBusinessProfile(req.body, existing);
  } catch (error) {
    return sendError(res, 400, error instanceof Error ? error.message : "Invalid business profile.");
  }

  try {
    const profile = await BusinessProfileModel.findOneAndUpdate(
      { clerkUserId },
      buildProfileUpdate(req.body, profileInput),
      { new: true, runValidators: true },
    ).exec();
    return res.status(200).json({ success: true, message: "Business profile updated.", profile });
  } catch (error) {
    console.error("Failed to update onboarding business profile:", error);
    return sendError(res, 500, "Unable to update the business profile right now.");
  }
});

/* -------------------------------------------------------------------------- */
/* Onboarding run: mode and progress                                          */
/* -------------------------------------------------------------------------- */

router.post("/runs", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");

  let input;
  try {
    input = parseCreateOnboardingRun(req.body);
  } catch (error) {
    return sendError(res, 400, error instanceof Error ? error.message : "Invalid onboarding request.");
  }

  try {
    const existing = await OnboardingRunModel.findOne({
      clerkUserId,
      idempotencyKey: input.idempotencyKey,
    }).exec();
    if (existing) return res.status(200).json({ success: true, run: existing, reused: true });

    const run = await OnboardingRunModel.create({
      clerkUserId,
      mode: input.mode,
      selectedProviders: [],
      status: "awaiting_business_profile",
      currentStep: "business_profile",
      idempotencyKey: input.idempotencyKey,
    });
    return res.status(201).json({ success: true, run, reused: false });
  } catch (error) {
    // A concurrent retry with the same idempotency key may win the unique index race.
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      const run = await OnboardingRunModel.findOne({
        clerkUserId,
        idempotencyKey: input.idempotencyKey,
      }).exec();
      if (run) return res.status(200).json({ success: true, run, reused: true });
    }
    console.error("Failed to create onboarding run:", error);
    return sendError(res, 500, "Unable to start onboarding right now.");
  }
});

router.get("/runs/current", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");

  try {
    const run = await OnboardingRunModel.findOne({
      clerkUserId,
      status: { $nin: ["completed", "blocked", "failed"] },
    }).sort({ updatedAt: -1 }).lean().exec();
    return res.status(200).json({ success: true, run });
  } catch (error) {
    console.error("Failed to retrieve current onboarding run:", error);
    return sendError(res, 500, "Unable to load onboarding progress right now.");
  }
});

router.get("/runs/latest-ai-campaign-draft", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");

  try {
    // Only surface a draft when at least one provider that was actually
    // selected/expected is still AVAILABLE. An unselected provider has no
    // consumption row by design and must not make a completed draft resumable.
    let candidates = await OnboardingRunModel.find({
      clerkUserId,
      aiCampaignDraft: { $exists: true, $ne: null },
    })
      .select("_id status currentStep selectedProviders aiCampaignDraft aiCampaignDraftGeneratedAt aiCampaignDraftGeneration aiCampaignDraftConsumption updatedAt")
      .sort({ updatedAt: -1 })
      .lean()
      .exec();

    // A stale IN_PROGRESS provider can hide an otherwise resumable draft from
    // this endpoint. Reconcile its durable outcome before selecting a draft.
    for (const candidate of candidates) {
      await reconcileStaleAiCampaignDraftProviderClaims(
        candidate as unknown as DraftRouteRecord,
        clerkUserId,
      );
    }

    candidates = await OnboardingRunModel.find({
      clerkUserId,
      aiCampaignDraft: { $exists: true, $ne: null },
    })
      .select("_id status currentStep selectedProviders aiCampaignDraft aiCampaignDraftGeneratedAt aiCampaignDraftGeneration aiCampaignDraftConsumption updatedAt")
      .sort({ updatedAt: -1 })
      .lean()
      .exec();

    const run = candidates.find((candidate: any) => {
      if (candidate.aiCampaignDraftConsumption?.completedAt) return false;
      const savedDraft = candidate.aiCampaignDraft && typeof candidate.aiCampaignDraft === "object"
        ? candidate.aiCampaignDraft as Record<string, any>
        : {};
      const providerDrafts = savedDraft.providerDrafts?.providers ?? {};
      const savedExpected = candidate.aiCampaignDraftConsumption?.expectedProviders;
      const normalizeProviderKey = (value: unknown): string | null => {
        if (value === "google" || value === "googleAds") return "googleAds";
        if (value === "meta" || value === "metaAds") return "metaAds";
        return null;
      };
      const expectedProviders: string[] = Array.isArray(savedExpected) && savedExpected.length > 0
        ? savedExpected.map(normalizeProviderKey).filter((provider): provider is string => Boolean(provider))
        : Array.isArray(candidate.selectedProviders) && candidate.selectedProviders.length > 0
          ? candidate.selectedProviders.map(normalizeProviderKey).filter((provider): provider is string => Boolean(provider))
          : Object.keys(providerDrafts).filter((provider) => {
            const status = String(providerDrafts[provider]?.status ?? "").toUpperCase();
            return !["NOT_SELECTED", "NOT_RECOMMENDED", "BLOCKED", "PREVIEW_ONLY"].includes(status);
          }).map(normalizeProviderKey).filter((provider): provider is string => Boolean(provider));

      return expectedProviders.some((provider) => {
        if (provider !== "googleAds" && provider !== "metaAds") return false;
        const providerDraft = providerDrafts[provider];
        if (!providerDraft) return false;
        const draftStatus = String(providerDraft.status ?? "").toUpperCase();
        if (["NOT_SELECTED", "NOT_RECOMMENDED", "BLOCKED", "PREVIEW_ONLY"].includes(draftStatus)) return false;
        const consumptionStatus = candidate.aiCampaignDraftConsumption?.providers?.[provider]?.status;
        return !consumptionStatus || consumptionStatus === "AVAILABLE";
      });
    });

    return res.status(200).json({
      success: true,
      run: run ? { ...run, runId: String(run._id) } : null,
    });
  } catch (error) {
    console.error("Failed to retrieve latest saved AI campaign draft:", error);
    return sendError(res, 500, "Unable to load the saved AI campaign draft right now.");
  }
});

router.post("/runs/:runId/ai-campaign-draft", aiCampaignDraftLimiter, async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(getSingleRouteParam(req.params.runId))) return sendError(res, 400, "Invalid onboarding run ID.");

  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
  // Accept the retired onboarding field so older clients can continue safely;
  // template IDs no longer alter or regenerate the saved AI draft.
  const unexpected = Object.keys(body).find((key) => key !== "templateId");
  if (unexpected) return sendError(res, 400, `Unsupported field: ${unexpected}.`);
  const generationRequestId = new Types.ObjectId().toString();
  const generationStartedAt = new Date();
  let generationClaimed = false;

  try {
    const run = await OnboardingRunModel.findOne({
      _id: req.params.runId,
      clerkUserId,
    }).exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");
    if (!["beginner", "existing_accounts"].includes(run.mode)) {
      return sendError(res, 409, "AI campaign drafts are unavailable for this onboarding mode.");
    }

    // Completing onboarding hands the saved draft off to Campaign Builder.
    // The builder reads the run through GET /runs/:runId and provider-level
    // consumption guards prevent replay. The onboarding preview endpoint must
    // not return/recover the same saved draft after that handoff.
    if (run.status === "completed") {
      return sendError(res, 409, "This onboarding session has already been handed off. Continue from Campaign Builder or start a new campaign from your workspace.");
    }

    if (run.aiCampaignDraft) {
      const savedDraft = run.aiCampaignDraft as {
        blueprint?: AiCampaignBlueprint;
        capabilityResolution?: AiCampaignCapabilityResolution;
        providerDrafts?: unknown;
        metadata?: { generatedAt?: string };
      };
      if (run.aiCampaignDraftRetry?.status === "GENERATING" &&
          !isAiCampaignDraftGenerationLeaseExpired(run.aiCampaignDraftRetry)) {
        return res.status(200).json({
          success: true,
          draft: savedDraft,
          reused: true,
          retryInProgress: true,
          retryAvailable: false,
        });
      }
      const profile = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();

      const upgradedBlueprint = savedDraft.blueprint
        ? upgradeAiCampaignBlueprint(savedDraft.blueprint)
        : undefined;
      const recoveredProviderDrafts = recoverSavedProviderDrafts({
        ...savedDraft,
        ...(upgradedBlueprint ? { blueprint: upgradedBlueprint } : {}),
        providerDrafts: savedDraft.providerDrafts as AiProviderCampaignDrafts | undefined,
      }, profile as BusinessProfile | null);
      const recoveredDraft = {
        ...savedDraft,
        ...(upgradedBlueprint ? { blueprint: upgradedBlueprint } : {}),
        ...(recoveredProviderDrafts ? { providerDrafts: recoveredProviderDrafts } : {}),
        ...(upgradedBlueprint ? {
          metadata: {
            ...(savedDraft.metadata ?? {}),
            schemaVersion: "1.1.0",
            generatedAt: savedDraft.metadata?.generatedAt ?? new Date().toISOString(),
          },
        } : {}),
      };
      const changed = JSON.stringify(recoveredDraft) !== JSON.stringify(run.aiCampaignDraft);
      if (changed) {
        const savedRun = await OnboardingRunModel.findOneAndUpdate(
          { _id: req.params.runId, clerkUserId, updatedAt: run.updatedAt },
          { $set: { aiCampaignDraft: recoveredDraft } },
          { new: true, runValidators: true },
        ).exec();
        if (savedRun) {
          return res.status(200).json({
            success: true,
            draft: savedRun.aiCampaignDraft,
            reused: true,
            recovered: true,
          });
        }

        const latestRun = await OnboardingRunModel.findOne({
          _id: req.params.runId,
          clerkUserId,
        }).select("aiCampaignDraft").lean().exec();
        if (!latestRun?.aiCampaignDraft) {
          return sendError(res, 409, "The campaign draft changed while missing suggestions were being recovered. Reload the onboarding session.");
        }
        return res.status(200).json({
          success: true,
          draft: latestRun.aiCampaignDraft,
          reused: true,
          recoveryConflict: true,
        });
      }

      return res.status(200).json({ success: true, draft: recoveredDraft, reused: true });
    }

    const profile = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
    if (!profile) return sendError(res, 409, "Save your business profile before generating an AI campaign draft.");

    // Claim generation atomically. A second tab/process cannot trigger another
    // model request while a fresh lease is held by the first request.
    const staleBefore = new Date(Date.now() - AI_CAMPAIGN_DRAFT_GENERATION_LEASE_MS);
    const claimedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: req.params.runId,
        clerkUserId,
        mode: { $in: ["beginner", "existing_accounts"] },
        status: { $ne: "completed" },
        $and: [
          {
            $or: [
              { "aiCampaignDraftGeneration.status": { $ne: "GENERATING" } },
              { "aiCampaignDraftGeneration.startedAt": { $lte: staleBefore } },
              { "aiCampaignDraftGeneration.startedAt": { $exists: false } },
            ],
          },
          {
            $or: [
              { "aiCampaignDraftRetry.status": { $ne: "GENERATING" } },
              { "aiCampaignDraftRetry.startedAt": { $lte: staleBefore } },
              { "aiCampaignDraftRetry.startedAt": { $exists: false } },
            ],
          },
        ],
      },
      {
        $set: {
          aiCampaignDraftGeneration: {
            status: "GENERATING",
            requestId: generationRequestId,
            startedAt: generationStartedAt,
            completedAt: null,
            lastError: null,
          },
        },
      },
      { new: true, runValidators: true },
    ).exec();

    if (!claimedRun) {
      const latestRun = await OnboardingRunModel.findOne({
        _id: req.params.runId,
        clerkUserId,
      }).lean().exec();

      if (latestRun?.status === "completed") {
        return sendError(res, 409, "This onboarding session is already complete. Start a new campaign from your workspace.");
      }

      // A concurrent request may have completed after the initial read.
      if (latestRun?.aiCampaignDraft) {
        return res.status(200).json({
          success: true,
          draft: latestRun.aiCampaignDraft,
          reused: true,
        });
      }

      return res.status(409).json({
        success: false,
        code: "AI_CAMPAIGN_DRAFT_GENERATION_IN_PROGRESS",
        message: "An AI campaign draft is already being generated for this onboarding session. Wait for it to finish, then reload the draft.",
      });
    }
    generationClaimed = true;

    await checkAiDraftDailyQuota("generation", clerkUserId);
    const generatedResult = await generateOnboardingAiCampaignDraft({
      profile,
      primaryGoal: claimedRun.primaryGoal,
      selectedProviders: claimedRun.selectedProviders,
      requestId: generationRequestId,
    });
    const recoveredProviderDrafts = recoverSavedProviderDrafts(generatedResult, profile as BusinessProfile | null);
    const generated = recoveredProviderDrafts
      ? { ...generatedResult, providerDrafts: recoveredProviderDrafts }
      : generatedResult;
    const generatedAt = new Date(generated.metadata.generatedAt);
    const safeGeneratedAt = Number.isNaN(generatedAt.getTime()) ? new Date() : generatedAt;
    const completedAt = new Date();

    const savedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: req.params.runId,
        clerkUserId,
        "aiCampaignDraftGeneration.requestId": generationRequestId,
        "aiCampaignDraftGeneration.status": "GENERATING",
        status: { $ne: "completed" },
      },
      {
        $set: {
          businessProfileId: profile._id,
          aiCampaignDraft: generated,
          aiCampaignDraftGeneratedAt: safeGeneratedAt,
          status: claimedRun.status === "awaiting_asset_decisions" ? "awaiting_asset_decisions" : "awaiting_connections",
          currentStep: "ai_campaign_draft",
          aiCampaignDraftGeneration: {
            status: "SUCCEEDED",
            requestId: generationRequestId,
            startedAt: generationStartedAt,
            completedAt,
            lastError: null,
          },
        },
      },
      { new: true, runValidators: true },
    ).exec();

    if (!savedRun) {
      return sendError(res, 409, "This AI campaign generation lease expired or was replaced. Reload the onboarding session before trying again.");
    }

    return res.status(200).json({ success: true, draft: savedRun.aiCampaignDraft, reused: false });
  } catch (error) {
    const safeMessage = error instanceof AiCampaignDraftGenerationError
      ? error.message
      : "Unable to generate your AI campaign draft right now.";

    if (generationClaimed) {
      try {
        await OnboardingRunModel.findOneAndUpdate(
          {
            _id: req.params.runId,
            clerkUserId,
            "aiCampaignDraftGeneration.requestId": generationRequestId,
            "aiCampaignDraftGeneration.status": "GENERATING",
          },
          {
            $set: {
              aiCampaignDraftGeneration: {
                status: "FAILED",
                requestId: generationRequestId,
                startedAt: generationStartedAt,
                completedAt: new Date(),
                lastError: safeMessage.slice(0, 500),
              },
            },
          },
          { new: true, runValidators: true },
        ).exec();
      } catch (stateError) {
        console.error("Failed to persist AI campaign draft generation failure state:", stateError);
      }
    }

    if (error instanceof AiCampaignDraftGenerationError) {
      if (error.retryAfterSeconds && error.retryAfterSeconds > 0) {
        res.setHeader("Retry-After", String(Math.ceil(error.retryAfterSeconds)));
      }
      return sendError(res, error.statusCode, error.message, error.code);
    }
    console.error("Failed to generate onboarding AI campaign draft:", error);
    return sendError(res, 500, safeMessage);
  }
});

router.post("/runs/:runId/ai-campaign-draft/retry", aiCampaignDraftLimiter, async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  const runId = getSingleRouteParam(req.params.runId);
  if (!Types.ObjectId.isValid(runId)) return sendError(res, 400, "Invalid onboarding run ID.");

  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
  const unexpected = Object.keys(body).find((key) => key !== "requestId");
  if (unexpected) return sendError(res, 400, "Unsupported field: " + unexpected + ".");
  if (typeof body.requestId !== "string" || !/^[A-Za-z0-9._:-]{16,64}$/.test(body.requestId)) {
    return sendError(res, 400, "requestId must be a stable request identifier between 16 and 64 characters.");
  }
  const requestId = body.requestId;
  const startedAt = new Date();
  const claimId = new Types.ObjectId().toString();
  let retryClaimed = false;

  try {
    const initialRun = await OnboardingRunModel.findOne({ _id: runId, clerkUserId }).lean().exec();
    if (!initialRun) return sendError(res, 404, "Onboarding run not found.");
    if (!["beginner", "existing_accounts"].includes(initialRun.mode)) {
      return sendError(res, 409, "AI campaign suggestions cannot be retried for this onboarding mode.");
    }
    if (initialRun.status === "completed") {
      return sendError(res, 409, "This onboarding session is already complete.");
    }
    if (!initialRun.aiCampaignDraft) {
      return sendError(res, 409, "Save an AI campaign draft before requesting alternative suggestions.");
    }

    const decision = decideAiCampaignDraftRetry(initialRun.aiCampaignDraftRetry, requestId);
    if (decision === "REPLAY_SUCCESS") {
      res.setHeader("Cache-Control", "private, no-store");
      return res.status(200).json({
        success: true,
        draft: initialRun.aiCampaignDraft,
        retryAvailable: false,
        reused: true,
      });
    }
    if (decision === "ALREADY_USED") {
      return sendError(res, 409, "Your one-time AI suggestions retry has already been used.", "AI_CAMPAIGN_RETRY_USED");
    }
    if (decision === "IN_PROGRESS") {
      return res.status(202).json({
        success: true,
        retryInProgress: true,
        retryAvailable: false,
        requestId: initialRun.aiCampaignDraftRetry?.requestId,
      });
    }
    if (decision === "PREVIOUSLY_FAILED") {
      return sendError(
        res,
        409,
        initialRun.aiCampaignDraftRetry?.lastError || "The previous retry did not complete. Please start a new retry.",
        "AI_CAMPAIGN_RETRY_FAILED",
      );
    }

    if (initialRun.aiCampaignDraftGeneration?.status === "GENERATING" &&
        !isAiCampaignDraftGenerationLeaseExpired(initialRun.aiCampaignDraftGeneration)) {
      return sendError(res, 409, "Another AI campaign draft update is in progress. Wait for it to finish, then retry.");
    }

    const initialDraft = initialRun.aiCampaignDraft as {
      blueprint?: AiCampaignBlueprint;
      providerDrafts?: AiProviderCampaignDrafts;
      metadata?: Record<string, unknown>;
      [key: string]: unknown;
    };
    if (!initialDraft.blueprint || !initialDraft.providerDrafts?.providers) {
      return sendError(res, 409, "The saved draft is incomplete and cannot be safely retried.");
    }
    const profileBeforeClaim = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
    if (!profileBeforeClaim) {
      return sendError(res, 409, "The saved Business Profile is required before retrying suggestions.");
    }

    const staleBefore = new Date(Date.now() - AI_CAMPAIGN_DRAFT_GENERATION_LEASE_MS);
    const claimedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: runId,
        clerkUserId,
        mode: { $in: ["beginner", "existing_accounts"] },
        status: { $ne: "completed" },
        updatedAt: initialRun.updatedAt,
        aiCampaignDraft: { $exists: true, $ne: null },
        $and: [
          {
            $or: [
              { "aiCampaignDraftGeneration.status": { $ne: "GENERATING" } },
              { "aiCampaignDraftGeneration.startedAt": { $lte: staleBefore } },
              { "aiCampaignDraftGeneration.startedAt": { $exists: false } },
            ],
          },
          {
            $or: [
              { "aiCampaignDraftRetry.status": { $ne: "GENERATING" } },
              { "aiCampaignDraftRetry.startedAt": { $lte: staleBefore } },
              { "aiCampaignDraftRetry.startedAt": { $exists: false } },
            ],
          },
        ],
      },
      {
        $set: {
          aiCampaignDraftGeneration: {
            status: "GENERATING",
            requestId: claimId,
            startedAt,
            completedAt: null,
            lastError: null,
          },
          aiCampaignDraftRetry: {
            status: "GENERATING",
            requestId,
            claimId,
            startedAt,
            completedAt: null,
            lastError: null,
          },
        },
      },
      { returnDocument: "after", runValidators: true },
    ).exec();

    if (!claimedRun) {
      const currentRun = await OnboardingRunModel.findOne({ _id: runId, clerkUserId }).lean().exec();
      const currentDecision = decideAiCampaignDraftRetry(currentRun?.aiCampaignDraftRetry, requestId);
      if (currentDecision === "IN_PROGRESS") {
        return res.status(202).json({
          success: true,
          retryInProgress: true,
          retryAvailable: false,
          requestId: currentRun?.aiCampaignDraftRetry?.requestId,
        });
      }
      if (currentDecision === "REPLAY_SUCCESS" && currentRun?.aiCampaignDraft) {
        return res.status(200).json({
          success: true,
          draft: currentRun.aiCampaignDraft,
          retryAvailable: false,
          reused: true,
        });
      }
      if (currentDecision === "ALREADY_USED") {
        return sendError(res, 409, "Your one-time AI suggestions retry has already been used.", "AI_CAMPAIGN_RETRY_USED");
      }
      return sendError(res, 409, "The saved draft changed or another AI update started. Reload it before retrying.");
    }
    retryClaimed = true;

    const savedDraft = claimedRun.aiCampaignDraft as typeof initialDraft;
    if (!savedDraft.blueprint || !savedDraft.providerDrafts?.providers) {
      throw new AiCampaignDraftGenerationError(
        "The saved draft changed before retry started. Reload it before trying again.",
        409,
      );
    }
    const startingBlueprint = upgradeAiCampaignBlueprint(savedDraft.blueprint);
    const upgradedSavedDraft = {
      ...savedDraft,
      blueprint: startingBlueprint,
      metadata: { ...(savedDraft.metadata ?? {}), schemaVersion: "1.1.0" },
    };
    const profile = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
    if (!profile) {
      throw new AiCampaignDraftGenerationError(
        "The saved Business Profile is no longer available. Restore it before retrying suggestions.",
        409,
      );
    }

    const generateSection = async (section: "targeting" | "messaging", blueprint: AiCampaignBlueprint) => {
      await checkAiDraftDailyQuota("refinement", clerkUserId);
      const generated = await generateOnboardingAiCampaignDraft({
        profile: profile as BusinessProfile,
        primaryGoal: claimedRun.primaryGoal,
        selectedProviders: claimedRun.selectedProviders,
        requestId: `${claimId}-${section}`,
        refinement: {
          section,
          instruction: "Create an alternative evidence-backed set of " + section +
            " suggestions for this one-time draft retry. Do not change any confirmed configuration or invent unsupported details.",
          existingBlueprint: blueprint,
        },
      }, section === "targeting" ? {
        resolveTargetingLocations: (names) =>
          lookupTargetingLocations(clerkUserId, names, savedDraft.providerDrafts!),
      } : undefined);

      const latestProfile = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
      if (!latestProfile ||
          latestProfile.businessName.trim() !== profile.businessName.trim() ||
          !generated.metadata.refinementContext ||
          aiCampaignSectionContextFingerprint(latestProfile, section) !== generated.metadata.refinementContext.fingerprint) {
        throw new AiCampaignDraftGenerationError(
          "Business Profile evidence changed while suggestions were being retried. The saved draft was not changed; reload and try again.",
          409,
        );
      }
      return generated;
    };

    const targeting = await generateSection("targeting", startingBlueprint);
    const messaging = await generateSection("messaging", targeting.blueprint);
    const retriedAt = new Date().toISOString();
    const updatedDraft = mergeAiCampaignDraftRetry(upgradedSavedDraft as Parameters<typeof mergeAiCampaignDraftRetry>[0], targeting, messaging, retriedAt);
    const completedAt = new Date();
    const savedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: runId,
        clerkUserId,
        updatedAt: claimedRun.updatedAt,
        status: { $ne: "completed" },
        "aiCampaignDraftGeneration.requestId": claimId,
        "aiCampaignDraftGeneration.status": "GENERATING",
        "aiCampaignDraftRetry.claimId": claimId,
        "aiCampaignDraftRetry.requestId": requestId,
        "aiCampaignDraftRetry.status": "GENERATING",
      },
      {
        $set: {
          aiCampaignDraft: updatedDraft,
          aiCampaignDraftGeneratedAt: completedAt,
          aiCampaignDraftGeneration: {
            status: "SUCCEEDED",
            requestId: claimId,
            startedAt,
            completedAt,
            lastError: null,
          },
          aiCampaignDraftRetry: {
            status: "SUCCEEDED",
            requestId,
            claimId,
            startedAt,
            completedAt,
            lastError: null,
          },
        },
      },
      { returnDocument: "after", runValidators: true },
    ).exec();

    if (!savedRun) {
      throw new AiCampaignDraftGenerationError(
        "The saved draft changed while alternative suggestions were being prepared. Your latest draft was preserved; reload it before retrying.",
        409,
      );
    }

    retryClaimed = false;
    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json({
      success: true,
      draft: savedRun.aiCampaignDraft,
      retryAvailable: false,
      reused: false,
    });
  } catch (error) {
    const safeMessage = error instanceof AiCampaignDraftGenerationError
      ? error.message
      : "Unable to generate alternative AI suggestions right now. Your saved draft is unchanged.";
    if (retryClaimed) {
      try {
        await OnboardingRunModel.findOneAndUpdate(
          {
            _id: runId,
            clerkUserId,
            "aiCampaignDraftRetry.claimId": claimId,
            "aiCampaignDraftRetry.status": "GENERATING",
          },
          {
            $set: {
              aiCampaignDraftRetry: {
                status: "FAILED",
                requestId,
                claimId,
                startedAt,
                completedAt: new Date(),
                lastError: safeMessage.slice(0, 500),
              },
              aiCampaignDraftGeneration: {
                status: "FAILED",
                requestId: claimId,
                startedAt,
                completedAt: new Date(),
                lastError: safeMessage.slice(0, 500),
              },
            },
          },
          { runValidators: true },
        ).exec();
      } catch (stateError) {
        console.error("Failed to persist AI campaign retry failure state:", stateError);
      }
    }
    if (error instanceof AiCampaignDraftGenerationError) {
      if (error.retryAfterSeconds && error.retryAfterSeconds > 0) {
        res.setHeader("Retry-After", String(Math.ceil(error.retryAfterSeconds)));
      }
      return sendError(
        res,
        error.statusCode,
        error.message,
        retryClaimed ? "AI_CAMPAIGN_RETRY_FAILED" : error.code,
      );
    }
    console.error("AI campaign draft retry failed:", error instanceof Error ? error.message : "unknown error");
    return sendError(res, 500, safeMessage, retryClaimed ? "AI_CAMPAIGN_RETRY_FAILED" : undefined);
  }
});

router.post("/runs/:runId/ai-campaign-draft/refine-section", aiCampaignDraftLimiter, async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  const runId = req.params.runId;
  if (typeof runId !== "string" || !Types.ObjectId.isValid(runId)) {
    return sendError(res, 400, "Invalid onboarding run ID.");
  }

  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
  const allowedKeys = new Set(["section", "instruction"]);
  const unexpected = Object.keys(body).find((key) => !allowedKeys.has(key));
  if (unexpected) return sendError(res, 400, "Unsupported field: " + unexpected + ".");
  if (body.section !== "targeting" && body.section !== "messaging") {
    return sendError(res, 400, "section must be targeting or messaging.");
  }
  if (typeof body.instruction !== "string") {
    return sendError(res, 400, "instruction must be text.");
  }
  const instruction = body.instruction.trim();
  if (instruction.length < 8 || instruction.length > 500) {
    return sendError(res, 400, "instruction must contain between 8 and 500 characters.");
  }
  const section = body.section;

  const generationRequestId = new Types.ObjectId().toString();
  const generationStartedAt = new Date();
  let generationClaimed = false;

  try {
    const initialRun = await OnboardingRunModel.findOne({
      _id: runId,
      clerkUserId,
    }).lean().exec();
    if (!initialRun) return sendError(res, 404, "Onboarding run not found.");
    if (!["beginner", "existing_accounts"].includes(initialRun.mode)) {
      return sendError(res, 409, "AI section refinement is unavailable for this onboarding mode.");
    }
    if (initialRun.status === "completed") {
      return sendError(res, 409, "This onboarding session is already complete.");
    }
    if (!initialRun.aiCampaignDraft) {
      return sendError(res, 409, "Generate and save the AI campaign draft before refining a section.");
    }
    if (initialRun.aiCampaignDraftGeneration?.status === "GENERATING" &&
        !isAiCampaignDraftGenerationLeaseExpired(initialRun.aiCampaignDraftGeneration)) {
      return sendError(res, 409, "Another AI campaign draft update is in progress. Wait for it to finish, then retry.");
    }

    let profile = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
    if (!profile) return sendError(res, 409, "The saved Business Profile is required before refining a draft section.");

    const staleBefore = new Date(Date.now() - AI_CAMPAIGN_DRAFT_GENERATION_LEASE_MS);
    const claimedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: runId,
        clerkUserId,
        mode: { $in: ["beginner", "existing_accounts"] },
        status: { $ne: "completed" },
        aiCampaignDraft: { $exists: true, $ne: null },
        $or: [
          { "aiCampaignDraftGeneration.status": { $ne: "GENERATING" } },
          { "aiCampaignDraftGeneration.startedAt": { $lte: staleBefore } },
          { "aiCampaignDraftGeneration.startedAt": { $exists: false } },
        ],
      },
      {
        $set: {
          aiCampaignDraftGeneration: {
            status: "GENERATING",
            requestId: generationRequestId,
            startedAt: generationStartedAt,
            completedAt: null,
            lastError: null,
          },
        },
      },
      { returnDocument: "after", runValidators: true },
    ).exec();

    if (!claimedRun) {
      return sendError(res, 409, "The saved draft changed or another AI update started. Reload the draft and try again.");
    }
    generationClaimed = true;

    profile = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
    if (!profile) {
      throw new AiCampaignDraftGenerationError(
        "The saved Business Profile is no longer available. Restore it before refining this section.",
        409,
      );
    }

    const savedDraft = claimedRun.aiCampaignDraft as ({
      blueprint?: AiCampaignBlueprint;
      capabilityResolution?: AiCampaignCapabilityResolution;
      providerDrafts?: AiProviderCampaignDrafts;
      metadata?: Record<string, unknown>;
      [key: string]: unknown;
    } | undefined);
    if (!savedDraft?.blueprint || !savedDraft.providerDrafts?.providers) {
      throw new AiCampaignDraftGenerationError(
        "The saved AI campaign draft is missing its provider configuration and cannot be safely refined.",
        409,
      );
    }

    await checkAiDraftDailyQuota("refinement", clerkUserId);
    const generated = await generateOnboardingAiCampaignDraft({
      profile: profile as BusinessProfile,
      primaryGoal: claimedRun.primaryGoal,
      selectedProviders: claimedRun.selectedProviders,
      requestId: generationRequestId,
      refinement: {
        section,
        instruction,
        existingBlueprint: upgradeAiCampaignBlueprint(savedDraft.blueprint),
      },
    }, section === "targeting" ? {
      resolveTargetingLocations: (names) =>
        lookupTargetingLocations(clerkUserId, names, savedDraft.providerDrafts!),
    } : undefined);

    const providers = { ...savedDraft.providerDrafts.providers };
    for (const provider of ["googleAds", "metaAds"] as const) {
      const currentProviderDraft = providers[provider];
      if (!currentProviderDraft ||
          currentProviderDraft.status === "NOT_SELECTED" ||
          currentProviderDraft.status === "NOT_RECOMMENDED" ||
          currentProviderDraft.status === "BLOCKED") {
        continue;
      }

      let updatedProviderDraft = applyBlueprintSectionToProviderDraft(
        provider,
        currentProviderDraft,
        generated.blueprint,
        section,
      );
      const account = await AdAccountModel.findOne({
        userId: clerkUserId,
        provider,
        isSelected: true,
        status: "active",
      }).select("externalAccountId name currency timezone providerData").lean().exec();
      const boundAccountId = String(
        currentProviderDraft.fields.find((item) => item.path === "campaign.providerAccountId")?.value ?? "",
      );
      if (account && boundAccountId && account.externalAccountId === boundAccountId) {
        updatedProviderDraft = await enrichSelectedAccountDraft(
          clerkUserId,
          provider,
          {
            externalAccountId: account.externalAccountId,
            name: account.name,
            currency: account.currency,
            timezone: account.timezone,
            providerData: account.providerData as Record<string, unknown> | undefined,
          },
          updatedProviderDraft,
          generated.blueprint,
          claimedRun.selectedProviders,
          profile as BusinessProfile | null,
        );
      }
      providers[provider] = updatedProviderDraft;
    }

    const updatedProviderDrafts: AiProviderCampaignDrafts = {
      ...savedDraft.providerDrafts,
      generatedAt: generated.metadata.generatedAt,
      registryVersion: generated.capabilityResolution.registryVersion,
      providers,
    };
    const { refinementContext, ...generatedMetadata } = generated.metadata;
    const priorSectionSnapshots = savedDraft.metadata?.sectionContextSnapshots;
    const sectionContextSnapshots = priorSectionSnapshots &&
      typeof priorSectionSnapshots === "object" &&
      !Array.isArray(priorSectionSnapshots)
      ? priorSectionSnapshots as Record<string, unknown>
      : {};
    const updatedDraft = {
      ...savedDraft,
      blueprint: generated.blueprint,
      capabilityResolution: generated.capabilityResolution,
      providerDrafts: updatedProviderDrafts,
      metadata: {
        ...(savedDraft.metadata ?? {}),
        ...generatedMetadata,
        sectionContextSnapshots: {
          ...sectionContextSnapshots,
          [section]: refinementContext,
        },
      },
    };
    const latestProfile = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
    if (!latestProfile) {
      throw new AiCampaignDraftGenerationError(
        "The saved Business Profile is no longer available. Restore it before refining this section.",
        409,
      );
    }
    if (latestProfile.businessName.trim() !== profile.businessName.trim()) {
      throw new AiCampaignDraftGenerationError(
        "The business name changed while refinement was running. Reconcile the profile and draft, then retry.",
        409,
      );
    }
    if (
      !generated.metadata.refinementContext ||
      aiCampaignSectionContextFingerprint(latestProfile, section) !== generated.metadata.refinementContext.fingerprint
    ) {
      throw new AiCampaignDraftGenerationError(
        "The relevant Business Profile context changed while refinement was running. Retry to use the latest saved details.",
        409,
      );
    }
    const generatedAt = new Date(generated.metadata.generatedAt);
    const safeGeneratedAt = Number.isNaN(generatedAt.getTime()) ? new Date() : generatedAt;
    const completedAt = new Date();
    const savedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: runId,
        clerkUserId,
        updatedAt: claimedRun.updatedAt,
        "aiCampaignDraftGeneration.requestId": generationRequestId,
        "aiCampaignDraftGeneration.status": "GENERATING",
        status: { $ne: "completed" },
      },
      {
        $set: {
          aiCampaignDraft: updatedDraft,
          aiCampaignDraftGeneratedAt: safeGeneratedAt,
          aiCampaignDraftGeneration: {
            status: "SUCCEEDED",
            requestId: generationRequestId,
            startedAt: generationStartedAt,
            completedAt,
            lastError: null,
          },
        },
      },
      { returnDocument: "after", runValidators: true },
    ).exec();

    if (!savedRun) {
      await OnboardingRunModel.findOneAndUpdate(
        {
          _id: runId,
          clerkUserId,
          "aiCampaignDraftGeneration.requestId": generationRequestId,
          "aiCampaignDraftGeneration.status": "GENERATING",
        },
        {
          $set: {
            aiCampaignDraftGeneration: {
              status: "FAILED",
              requestId: generationRequestId,
              startedAt: generationStartedAt,
              completedAt: new Date(),
              lastError: "The saved draft changed during section refinement; no section was overwritten.",
            }
          },
        },
        { returnDocument: "after", runValidators: true },
      ).exec();
      generationClaimed = false;
      return sendError(res, 409, "The draft changed while its section was being refined. Reload the latest saved draft; no section was overwritten.");
    }

    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json({
      success: true,
      section,
      draft: savedRun.aiCampaignDraft,
      notice: "Only the " + section + " section was refined. Other blueprint sections, advertiser-entered provider fields and selected account resources were preserved.",
    });
  } catch (error) {
    const safeMessage = error instanceof AiCampaignDraftGenerationError
      ? error.message
      : "Unable to refine this AI campaign section right now.";
    if (generationClaimed) {
      try {
        await OnboardingRunModel.findOneAndUpdate(
          {
            _id: runId,
            clerkUserId,
            "aiCampaignDraftGeneration.requestId": generationRequestId,
            "aiCampaignDraftGeneration.status": "GENERATING",
          },
          {
            $set: {
              aiCampaignDraftGeneration: {
                status: "FAILED",
                requestId: generationRequestId,
                startedAt: generationStartedAt,
                completedAt: new Date(),
                lastError: safeMessage.slice(0, 500),
              },
            },
          },
          { returnDocument: "after", runValidators: true },
        ).exec();
      } catch (stateError) {
        console.error("Failed to persist AI campaign section-refinement failure state:", stateError);
      }
    }
    if (error instanceof AiCampaignDraftGenerationError) {
      if (error.retryAfterSeconds && error.retryAfterSeconds > 0) {
        res.setHeader("Retry-After", String(Math.ceil(error.retryAfterSeconds)));
      }
      return sendError(res, error.statusCode, error.message, error.code);
    }
    console.error("AI campaign section refinement failed:", error instanceof Error ? error.message : "unknown error");
    return sendError(res, 500, safeMessage);
  }
});

router.post("/runs/:runId/provider-draft/resolve-selected-accounts", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(getSingleRouteParam(req.params.runId))) return sendError(res, 400, "Invalid onboarding run ID.");
  if (req.body && Object.keys(req.body).length > 0) {
    return sendError(res, 400, "This endpoint resolves only the currently selected accounts and does not accept account IDs.");
  }

  try {
    const run = await OnboardingRunModel.findOne({
      _id: req.params.runId,
      clerkUserId,
    }).exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");
    const mutationConflict = getProviderDraftMutationConflict(run);
    if (mutationConflict) return sendError(res, 409, mutationConflict);
    if (!["beginner", "existing_accounts"].includes(run.mode)) {
      return sendError(res, 409, "Selected-account binding is unavailable for this onboarding mode.");
    }

    const savedDraft = run.aiCampaignDraft as ({
      blueprint?: AiCampaignBlueprint;
      providerDrafts?: AiProviderCampaignDrafts;
      metadata?: Record<string, unknown>;
      [key: string]: unknown;
    } | undefined);
    const providerDrafts = savedDraft?.providerDrafts;
    const savedBlueprint = savedDraft?.blueprint
      ? upgradeAiCampaignBlueprint(savedDraft.blueprint)
      : undefined;
    if (!savedBlueprint || !providerDrafts?.providers) {
      return sendError(res, 409, "Generate the AI campaign draft before resolving connected accounts.");
    }

    const resolvedProviders: string[] = [];
    const pendingProviders: Array<{ provider: string; reason: string }> = [];
    const profile = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
    const nextProviders = { ...providerDrafts.providers };

    for (const provider of ["googleAds", "metaAds"] as const) {
      const consumptionStatus = run.aiCampaignDraftConsumption?.providers?.[provider]?.status;
      if (consumptionStatus === "SUCCEEDED" || consumptionStatus === "NEEDS_ATTENTION") {
        continue;
      }
      const providerDraft = nextProviders[provider];
      if (!providerDraft || providerDraft.status === "NOT_SELECTED" ||
          providerDraft.status === "NOT_RECOMMENDED" || providerDraft.status === "BLOCKED") {
        continue;
      }

      const account = await AdAccountModel.findOne({
        userId: clerkUserId,
        provider,
        isSelected: true,
        status: "active",
      })
        .select("externalAccountId name currency timezone status providerData")
        .lean()
        .exec();

      if (!account) {
        pendingProviders.push({
          provider,
          reason: "Connect the provider and select an active advertising account in Provider Setup.",
        });
        continue;
      }

      const accountBoundDraft = bindSelectedAccountToProviderDraft(providerDraft, {
        provider,
        accountId: account.externalAccountId,
        accountName: account.name,
        currency: account.currency,
        timezone: account.timezone,
      });
      const blueprint = savedBlueprint;
      const selectedProviderList = run.selectedProviders ?? [provider];
      const accountDailyBudget = recommendDailyBudget(
        profile as BusinessProfile | null,
        account.currency,
        selectedProviderList,
      );
      const profileLocations = getProfileTargetLocationSuggestions(profile as BusinessProfile | null);
      // Persist safe planning proposals before optional provider-resource lookups.
      // A failed audience/asset/geography lookup must not discard a valid budget suggestion.
      const suggestedAccountDraft = provider === "googleAds"
        ? applyGoogleDraftRecommendations(accountBoundDraft, blueprint, profile as BusinessProfile | null, accountDailyBudget)
        : applyMetaDraftRecommendations(accountBoundDraft, blueprint, profile as BusinessProfile | null, accountDailyBudget);
      try {
        nextProviders[provider] = await enrichSelectedAccountDraft(
          clerkUserId,
          provider,
          {
            externalAccountId: account.externalAccountId,
            name: account.name,
            currency: account.currency,
            timezone: account.timezone,
            providerData: account.providerData as Record<string, unknown> | undefined,
          },
          suggestedAccountDraft,
          blueprint,
          selectedProviderList,
          profile as BusinessProfile | null,
        );
        resolvedProviders.push(provider);
      } catch (lookupError) {
        const lookupMessage = lookupError instanceof Error
          ? lookupError.message
          : "Connected account resources could not be loaded.";
        nextProviders[provider] = {
          ...suggestedAccountDraft,
          reasons: [...new Set([...suggestedAccountDraft.reasons, "Some account-resource lookups remain unresolved: " + lookupMessage])],
        };
        pendingProviders.push({ provider, reason: lookupMessage });
      }
    }

    const updatedDraft = {
      ...savedDraft,
      blueprint: savedBlueprint,
      metadata: { ...(savedDraft?.metadata ?? {}), schemaVersion: "1.1.0" },
      providerDrafts: {
        ...providerDrafts,
        providers: nextProviders,
      },
    };
    run.aiCampaignDraft = updatedDraft;
    run.markModified("aiCampaignDraft");

    const savedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: req.params.runId,
        clerkUserId,
        updatedAt: run.updatedAt,
      },
      { $set: { aiCampaignDraft: updatedDraft } },
      { new: true, runValidators: true },
    ).exec();

    if (!savedRun) {
      return sendError(res, 409, "The campaign draft changed while selected accounts were being resolved. Reload the latest draft and retry.");
    }

    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json({
      success: true,
      resolvedProviders,
      pendingProviders,
      draft: savedRun.aiCampaignDraft,
      notice: "Only the authenticated user's currently selected active AdSyntra accounts were used. Account IDs, currency and time zone are system-derived. Verified account resources are prefilled when unambiguous and selectable from account-scoped options when multiple values exist. AI budget and campaign settings are editable planning recommendations; no provider campaign is created.",
    });
  } catch (error) {
    console.error("Failed to resolve selected provider accounts for onboarding draft:", error);
    return sendError(res, 500, "Unable to resolve the selected advertising accounts for this campaign draft.");
  }
});

router.patch("/runs/:runId/provider-draft", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(getSingleRouteParam(req.params.runId))) return sendError(res, 400, "Invalid onboarding run ID.");

  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
  const allowedKeys = new Set(["provider", "fieldPath", "value"]);
  const unexpected = Object.keys(body).find((key) => !allowedKeys.has(key));
  if (unexpected) return sendError(res, 400, `Unsupported field: ${unexpected}.`);
  if (body.provider !== "googleAds" && body.provider !== "metaAds") {
    return sendError(res, 400, "provider must be googleAds or metaAds.");
  }
  if (typeof body.fieldPath !== "string" || !body.fieldPath.trim() || body.fieldPath.length > 160) {
    return sendError(res, 400, "fieldPath must be a valid provider draft field path.");
  }
  if (!Object.prototype.hasOwnProperty.call(body, "value")) {
    return sendError(res, 400, "value is required; use null to clear an editable field.");
  }

  try {
    const run = await OnboardingRunModel.findOne({
      _id: req.params.runId,
      clerkUserId,
    }).exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");
    const mutationConflict = getProviderDraftMutationConflict(run, body.provider as AiCampaignDraftProvider);
    if (mutationConflict) return sendError(res, 409, mutationConflict);
    if (!["beginner", "existing_accounts"].includes(run.mode)) {
      return sendError(res, 409, "Provider draft editing is unavailable for this onboarding mode.");
    }

    const savedDraft = run.aiCampaignDraft as ({
      blueprint?: AiCampaignBlueprint;
      providerDrafts?: AiProviderCampaignDrafts;
      metadata?: Record<string, unknown>;
      [key: string]: unknown;
    } | undefined);
    const providerDrafts = savedDraft?.providerDrafts;
    const savedBlueprint = savedDraft?.blueprint
      ? upgradeAiCampaignBlueprint(savedDraft.blueprint)
      : undefined;
    if (!providerDrafts?.providers) {
      return sendError(res, 409, "The provider draft is not available yet. Generate or reload the AI campaign draft first.");
    }

    const provider = body.provider as AiCampaignSetupProvider;
    const currentProviderDraft = providerDrafts.providers[provider];
    if (!currentProviderDraft || currentProviderDraft.status === "NOT_SELECTED" || currentProviderDraft.status === "NOT_RECOMMENDED") {
      return sendError(res, 409, "This provider is not selected for the current campaign draft.");
    }

    const selectedAccount = await AdAccountModel.findOne({
      userId: clerkUserId,
      provider,
      isSelected: true,
      status: "active",
    }).select("externalAccountId name currency timezone providerData").lean().exec();
    const boundAccountId = String(currentProviderDraft.fields.find((item) => item.path === "campaign.providerAccountId")?.value ?? "");
    if (!selectedAccount || selectedAccount.externalAccountId !== boundAccountId) {
      return sendError(res, 409, "The selected advertising account changed. Reload the draft so its account-owned resources can be refreshed before editing.");
    }

    let updatedProviderDraft = updateProviderDraftField(
      currentProviderDraft,
      body.fieldPath.trim(),
      body.value,
    );
    const fieldPath = body.fieldPath.trim();
    const shouldRefreshAccountResources =
      (provider === "googleAds" && fieldPath === "campaign.targeting.locations") ||
      (provider === "metaAds" && [
        "ads[0].identity.pageId",
        "ads[0].measurement.pixelOrDatasetId",
        "campaign.objective",
        "adSets[0].optimizationGoal",
        "adSets[0].destinationType",
        "adSets[0].targeting.includedGeoLocations",
        "adSets[0].targeting.excludedGeoLocations",
        "adSets[0].targeting.audienceThemes",
      ].includes(fieldPath));
    if (shouldRefreshAccountResources) {
      if (!savedBlueprint) {
        throw new ProviderDraftFieldUpdateError("The saved AI campaign blueprint is missing. Reload the campaign draft before refreshing account resources.", 409);
      }
      const profile = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
      updatedProviderDraft = await enrichSelectedAccountDraft(
        clerkUserId,
        provider,
        {
          externalAccountId: selectedAccount.externalAccountId,
          name: selectedAccount.name,
          currency: selectedAccount.currency,
          timezone: selectedAccount.timezone,
          providerData: selectedAccount.providerData as Record<string, unknown> | undefined,
        },
        updatedProviderDraft,
        savedBlueprint,
        run.selectedProviders ?? [provider],
        profile as BusinessProfile | null,
      );
    }
    const updatedDraft = {
      ...savedDraft,
      ...(savedBlueprint ? { blueprint: savedBlueprint } : {}),
      metadata: { ...(savedDraft?.metadata ?? {}), ...(savedBlueprint ? { schemaVersion: "1.1.0" } : {}) },
      providerDrafts: {
        ...providerDrafts,
        providers: {
          ...providerDrafts.providers,
          [provider]: updatedProviderDraft,
        },
      },
    };
    // Compare-and-swap on updatedAt prevents concurrent edits from silently
    // overwriting one another inside the Mixed aiCampaignDraft document.
    const savedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: req.params.runId,
        clerkUserId,
        updatedAt: run.updatedAt,
      },
      { $set: { aiCampaignDraft: updatedDraft } },
      { new: true, runValidators: true },
    ).exec();

    if (!savedRun) {
      return sendError(
        res,
        409,
        "This campaign draft changed while you were editing. Reload the latest draft and apply your change again.",
      );
    }

    return res.status(200).json({ success: true, draft: savedRun.aiCampaignDraft });
  } catch (error) {
    if (error instanceof ProviderDraftFieldUpdateError) {
      return sendError(res, error.statusCode, error.message);
    }
    console.error("Failed to update onboarding provider draft field:", error);
    return sendError(res, 500, "Unable to save this campaign configuration field right now.");
  }
});

router.post("/runs/:runId/provider-draft/assets/upload", providerDraftAssetUploadLimiter, async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  const runId = req.params.runId;
  if (typeof runId !== "string" || !Types.ObjectId.isValid(runId)) return sendError(res, 400, "Invalid onboarding run ID.");

  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
  const allowedKeys = new Set(["provider", "fieldPath", "assetId", "confirm"]);
  const unexpected = Object.keys(body).find((key) => !allowedKeys.has(key));
  if (unexpected) return sendError(res, 400, "Unsupported field: " + unexpected + ".");
  if (body.provider !== "googleAds" && body.provider !== "metaAds") {
    return sendError(res, 400, "provider must be googleAds or metaAds.");
  }
  if (typeof body.fieldPath !== "string" || body.fieldPath.length > 160 || !body.fieldPath.trim()) {
    return sendError(res, 400, "fieldPath must identify a supported provider media field.");
  }
  if (typeof body.assetId !== "string" || !Types.ObjectId.isValid(body.assetId)) {
    return sendError(res, 400, "assetId must be a valid private Asset Library ID.");
  }
  if (body.confirm !== true) {
    return sendError(res, 400, "Explicit confirmation is required before uploading private Asset Library media to a provider account.");
  }

  const provider = body.provider as AiCampaignSetupProvider;
  const fieldPath = body.fieldPath.trim();
  const googleFieldType = provider === "googleAds" ? ONBOARDING_GOOGLE_IMAGE_FIELDS[fieldPath] : undefined;
  if (provider === "googleAds" && !googleFieldType) {
    return sendError(res, 400, "This Google provider draft field does not support private image uploads.");
  }
  const isMetaVideoUpload = provider === "metaAds" && fieldPath === "ads[0].creative.video";
  const isMetaImageUpload = provider === "metaAds" && fieldPath === "ads[0].creative.image";
  if (provider === "metaAds" && !isMetaImageUpload && !isMetaVideoUpload) {
    return sendError(res, 400, "This Meta provider draft field does not support private media uploads.");
  }

  try {
    const run = await OnboardingRunModel.findOne({ _id: runId, clerkUserId }).exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");
    const mutationConflict = getProviderDraftMutationConflict(run, provider);
    if (mutationConflict) return sendError(res, 409, mutationConflict);
    if (!["beginner", "existing_accounts"].includes(run.mode)) {
      return sendError(res, 409, "Provider draft asset uploads are unavailable for this onboarding mode.");
    }

    const savedDraft = run.aiCampaignDraft as ({
      blueprint?: AiCampaignBlueprint;
      providerDrafts?: AiProviderCampaignDrafts;
      [key: string]: unknown;
    } | undefined);
    if (!savedDraft?.blueprint || !savedDraft.providerDrafts?.providers) {
      return sendError(res, 409, "Generate and save the AI campaign draft before uploading provider assets.");
    }
    const currentProviderDraft = savedDraft.providerDrafts.providers[provider];
    if (!currentProviderDraft || currentProviderDraft.status === "NOT_SELECTED" || currentProviderDraft.status === "NOT_RECOMMENDED") {
      return sendError(res, 409, "This provider is not selected for the current campaign draft.");
    }
    if (provider === "googleAds" && ["PREVIEW_ONLY", "BLOCKED"].includes(currentProviderDraft.status)) {
      return sendError(res, 409, "Provider media upload is unavailable for a preview-only or blocked Google campaign draft.");
    }
    if (isMetaVideoUpload && process.env.META_VIDEO_LIVE_CREATION_ENABLED?.trim().toLowerCase() !== "true") {
      return sendError(res, 409, "Meta Single Video asset uploads are disabled until META_VIDEO_LIVE_CREATION_ENABLED=true is intentionally enabled for controlled testing.");
    }
    if (provider === "metaAds") {
      const metaCreativeFormat = String(currentProviderDraft.fields.find((item) => item.path === "ads[0].creative.format")?.value ?? "").toUpperCase();
      const expectedFormat = isMetaVideoUpload ? "SINGLE_VIDEO" : "SINGLE_IMAGE";
      const supportedScope = isMetaVideoUpload
        ? currentProviderDraft.liveCreateScope === "GUARDED_META_FORMAT"
        : currentProviderDraft.liveCreateScope === "GUARDED_META_SINGLE_IMAGE" ||
          currentProviderDraft.liveCreateScope === "GUARDED_META_FORMAT";
      if (!supportedScope || metaCreativeFormat !== expectedFormat) {
        return sendError(res, 409, isMetaVideoUpload
          ? "Private video upload is enabled only for a guarded Meta Single Video campaign path. Check the server's META_VIDEO_LIVE_CREATION_ENABLED gate."
          : "Private image upload is enabled only for the guarded Meta Single Image campaign path.");
      }
    }
    if (provider === "googleAds" && googleFieldType &&
        !((currentProviderDraft.campaignType === "DISPLAY" && googleFieldType.startsWith("DISPLAY_")) ||
          (currentProviderDraft.campaignType === "PERFORMANCE_MAX" && !googleFieldType.startsWith("DISPLAY_")))) {
      return sendError(res, 409, "This image slot is not supported by the current Google campaign type.");
    }

    const targetField = currentProviderDraft.fields.find((item) => item.path === fieldPath);
    if (!targetField || targetField.resource !== "ASSET" || targetField.requirement !== "ACCOUNT_LOOKUP_REQUIRED") {
      return sendError(res, 409, "The selected field is not an account-owned media slot in the current provider draft.");
    }
    if (targetField.state === "CONDITIONAL" || targetField.state === "NOT_APPLICABLE") {
      return sendError(res, 409, "Resolve the dependent campaign choice before uploading an asset to this slot.");
    }

    const selectedAccount = await AdAccountModel.findOne({
      userId: clerkUserId,
      provider,
      isSelected: true,
      status: "active",
    }).select("externalAccountId name currency timezone providerData").lean().exec();
    const boundAccountId = String(currentProviderDraft.fields.find((item) => item.path === "campaign.providerAccountId")?.value ?? "");
    if (!selectedAccount || selectedAccount.externalAccountId !== boundAccountId) {
      return sendError(res, 409, "The selected advertising account changed. Reload the draft before uploading provider media.");
    }

    const storedAsset = await getAssetContent(clerkUserId, body.assetId);
    const sourceAsset = storedAsset.asset;
    const expectsLogo = googleFieldType === "LOGO" || googleFieldType === "LANDSCAPE_LOGO";
    if (isMetaVideoUpload) {
      if (sourceAsset.kind !== "VIDEO" || !storedAsset.mimeType.toLowerCase().startsWith("video/")) {
        return sendError(res, 400, "Choose a VIDEO asset stored in your private Asset Library for a Meta Single Video creative.");
      }
      if (sourceAsset.origin === "AI_STUDIO" && sourceAsset.reviewStatus !== "APPROVED") {
        return sendError(res, 409, "Approve this AI-generated video in the Asset Library before uploading it to an advertising account.");
      }
    } else {
      if (!["IMAGE", "LOGO"].includes(sourceAsset.kind) || !storedAsset.mimeType.toLowerCase().startsWith("image/")) {
        return sendError(res, 400, "Choose an image or logo stored in your private Asset Library.");
      }
      if (sourceAsset.kind === "LOGO" && sourceAsset.origin === "AI_STUDIO" && sourceAsset.reviewStatus !== "APPROVED") {
        return sendError(res, 409, "Approve this AI-generated logo in the Asset Library before uploading it to an advertising account.");
      }
      if (provider === "googleAds" && expectsLogo !== (sourceAsset.kind === "LOGO")) {
        return sendError(res, 400, expectsLogo ? "Choose a LOGO asset for this provider slot." : "Choose an IMAGE asset for this provider slot.");
      }
    }

    const originalBuffer = await readFile(storedAsset.absolutePath);
    if (!originalBuffer.length) return sendError(res, 400, "The selected Asset Library media file is empty.");

    let option: { value: string; label: string; metadata?: { thumbnailUrl?: string } };
    let syncWarning: string | null = null;

    if (isMetaVideoUpload) {
      const context = await getMetaAdsCreationContext(clerkUserId, selectedAccount.externalAccountId);
      const uploaded = await uploadMetaAdsVideoAsset(context, {
        buffer: originalBuffer,
        fileName: sourceAsset.originalFileName || sourceAsset.name,
        mimeType: storedAsset.mimeType,
        title: sourceAsset.name,
      });
      const ready = await waitForMetaAdsVideoReady(context, uploaded.videoId);
      option = {
        value: ready.videoId,
        label: [sourceAsset.name, "Meta video", "processed"].join(" · "),
        metadata: { thumbnailUrl: ready.thumbnailUrl },
      };
      try {
        await syncProviderAsset({
          ownerUserId: clerkUserId,
          name: sourceAsset.name,
          kind: "VIDEO",
          provider: "metaAds",
          accountId: selectedAccount.externalAccountId,
          accountName: selectedAccount.name,
          assetId: ready.videoId,
          assetType: "VIDEO",
          resourceName: null,
          mimeType: storedAsset.mimeType,
          sizeBytes: storedAsset.sizeBytes,
          width: sourceAsset.width ?? null,
          height: sourceAsset.height ?? null,
          aspectRatio: sourceAsset.aspectRatio ?? null,
          imageHash: null,
          videoId: ready.videoId,
          mediaUrl: null,
          thumbnailUrl: ready.thumbnailUrl,
          textContent: null,
          providerCreative: null,
          providerExtension: null,
          platformTargets: ["metaAds"],
        });
      } catch (error) {
        syncWarning = error instanceof Error ? error.message : "The Meta video was uploaded but could not be synchronized into the Asset Library.";
      }
    } else if (provider === "googleAds" && googleFieldType) {
      const normalized = await normalizeOnboardingGoogleImage(
        originalBuffer,
        sourceAsset.originalFileName || sourceAsset.name,
        googleFieldType,
      );
      const context = await getGoogleAdsCreationContext(clerkUserId, selectedAccount.externalAccountId);
      const uploaded = await createGoogleAdsImageAsset(context, {
        buffer: normalized.buffer,
        name: sourceAsset.name + " - " + googleFieldType,
        originalName: normalized.fileName,
        validateOnly: false,
        confirm: true,
      });
      if (!uploaded.resourceName) {
        throw new Error("Google Ads accepted the image upload but did not return an Asset resource name.");
      }
      option = {
        value: uploaded.resourceName,
        label: [sourceAsset.name, normalized.width + "×" + normalized.height, googleFieldType].join(" · "),
      };
      try {
        await syncProviderAsset({
          ownerUserId: clerkUserId,
          name: sourceAsset.name,
          kind: expectsLogo ? "LOGO" : "IMAGE",
          provider: "googleAds",
          accountId: selectedAccount.externalAccountId,
          accountName: selectedAccount.name,
          assetId: uploaded.resourceId || uploaded.resourceName.split("/").pop() || uploaded.resourceName,
          assetType: "IMAGE",
          resourceName: uploaded.resourceName,
          mimeType: normalized.mimeType,
          sizeBytes: normalized.sizeBytes,
          width: normalized.width,
          height: normalized.height,
          aspectRatio: (normalized.width / normalized.height).toFixed(3),
          imageHash: null,
          videoId: null,
          mediaUrl: null,
          thumbnailUrl: null,
          textContent: null,
          providerCreative: null,
          providerExtension: null,
          platformTargets: ["googleAds"],
        });
      } catch (error) {
        syncWarning = error instanceof Error ? error.message : "The provider asset was uploaded but could not be synchronized into the Asset Library.";
      }
    } else {
      const normalized = await normalizeOnboardingMetaImage(originalBuffer, sourceAsset.originalFileName || sourceAsset.name);
      const context = await getMetaAdsCreationContext(clerkUserId, selectedAccount.externalAccountId);
      const uploaded = await uploadMetaAdsImageAsset(context, {
        buffer: normalized.buffer,
        fileName: normalized.fileName,
        mimeType: normalized.mimeType,
      });
      option = {
        value: uploaded.imageHash,
        label: [sourceAsset.name, "Meta image", normalized.mimeType].join(" · "),
      };
      try {
        await syncProviderAsset({
          ownerUserId: clerkUserId,
          name: sourceAsset.name,
          kind: "IMAGE",
          provider: "metaAds",
          accountId: selectedAccount.externalAccountId,
          accountName: selectedAccount.name,
          assetId: uploaded.imageHash,
          assetType: "IMAGE",
          resourceName: null,
          imageHash: uploaded.imageHash,
          videoId: null,
          mediaUrl: uploaded.imageUrl,
          thumbnailUrl: uploaded.thumbnailUrl,
          mimeType: normalized.mimeType,
          sizeBytes: normalized.sizeBytes,
          width: null,
          height: null,
          aspectRatio: null,
          textContent: null,
          providerCreative: null,
          providerExtension: null,
          platformTargets: ["metaAds"],
        });
      } catch (error) {
        syncWarning = error instanceof Error ? error.message : "The Meta image was uploaded but could not be synchronized into the Asset Library.";
      }
    }

    const latestSelectedAccount = await AdAccountModel.findOne({
      userId: clerkUserId,
      provider,
      isSelected: true,
      status: "active",
    }).select("externalAccountId").lean().exec();
    if (!latestSelectedAccount || latestSelectedAccount.externalAccountId !== selectedAccount.externalAccountId) {
      return sendError(res, 409, "The provider media was uploaded to the originally selected account, but the active account changed during upload. Reload the draft and refresh its account resources before attaching the asset.");
    }

    // Provider media upload is an external side effect. Re-check onboarding
    // ownership/state after it completes so a concurrent campaign handoff
    // cannot attach newly uploaded media to an already-consumed draft.
    const latestRunState = await OnboardingRunModel.findOne({
      _id: runId,
      clerkUserId,
    })
      .select("status aiCampaignDraftGeneration aiCampaignDraftRetry aiCampaignDraftConsumption updatedAt")
      .lean()
      .exec();
    if (!latestRunState) {
      return sendError(res, 404, "The onboarding draft was not found after the provider media upload. The uploaded media was not attached.");
    }
    const latestMutationConflict = getProviderDraftMutationConflict(latestRunState, provider);
    if (latestMutationConflict) {
      return sendError(res, 409, "The provider media was uploaded but the onboarding draft changed before it could be attached. " + latestMutationConflict);
    }
    if (String(latestRunState.updatedAt) !== String(run.updatedAt)) {
      return sendError(res, 409, "The provider media was uploaded, but the onboarding draft changed during upload. Reload the latest draft before attaching the media.");
    }

    const updatedProviderDraft = appendUploadedAssetOption(currentProviderDraft, fieldPath, option);
    const updatedDraft = {
      ...savedDraft,
      providerDrafts: {
        ...savedDraft.providerDrafts,
        providers: {
          ...savedDraft.providerDrafts.providers,
          [provider]: updatedProviderDraft,
        },
      },
    };
    const savedRun = await OnboardingRunModel.findOneAndUpdate(
      { _id: runId, clerkUserId, updatedAt: run.updatedAt },
      { $set: { aiCampaignDraft: updatedDraft } },
      { new: true, runValidators: true },
    ).exec();
    if (!savedRun) {
      return sendError(res, 409, "The provider asset was uploaded, but the campaign draft changed before it could be saved. Reload the draft and refresh the selected account assets.");
    }

    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json({
      success: true,
      provider,
      fieldPath,
      uploadedResource: option,
      draft: savedRun.aiCampaignDraft,
      warning: syncWarning,
      notice: "The selected private media asset was uploaded to the currently selected provider account and attached to this draft. No campaign, ad group, Ad Set, creative or ad was created.",
    });
  } catch (error) {
    const statusCode = error && typeof error === "object" && typeof (error as Record<string, unknown>).statusCode === "number"
      ? (error as { statusCode: number }).statusCode
      : 500;
    console.error("AI campaign provider asset upload failed:", error instanceof Error ? error.message : "unknown error");
    return sendError(
      res,
      statusCode,
      statusCode >= 500
        ? "Unable to upload this Asset Library media asset to the selected provider account."
        : error instanceof Error
          ? error.message
          : "Unable to upload this Asset Library media asset to the selected provider account.",
    );
  }
});

router.post("/runs/:runId/provider-draft/validation-request", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  const runId = req.params.runId;
  if (typeof runId !== "string" || !Types.ObjectId.isValid(runId)) return sendError(res, 400, "Invalid onboarding run ID.");
  if (req.body && Object.keys(req.body).length > 0) {
    return sendError(res, 400, "This endpoint uses the saved provider draft and does not accept configuration overrides.");
  }

  try {
    const run = await OnboardingRunModel.findOne({
      _id: runId,
      clerkUserId,
    }).lean().exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");
    const mutationConflict = getProviderDraftMutationConflict(run);
    if (mutationConflict) return sendError(res, 409, mutationConflict);
    if (!["beginner", "existing_accounts"].includes(run.mode)) {
      return sendError(res, 409, "AI provider-draft validation is unavailable for this onboarding mode.");
    }

    const savedDraft = run.aiCampaignDraft as ({
      blueprint?: AiCampaignBlueprint;
      providerDrafts?: AiProviderCampaignDrafts;
    } | undefined);
    if (!savedDraft?.blueprint || !savedDraft.providerDrafts) {
      return sendError(res, 409, "Generate and save the AI campaign draft before requesting provider validation.");
    }

    const selectedProviders = normalizeOnboardingProviderSelection(run.selectedProviders ?? []);
    const providers = selectedProviders.filter((provider) => {
      const status = run.aiCampaignDraftConsumption?.providers?.[provider]?.status;
      return status !== "SUCCEEDED" && status !== "NEEDS_ATTENTION";
    });
    if (!providers.length) {
      return sendError(res, 409, "All selected provider drafts have already been consumed. Continue from the saved campaign or guided recovery.");
    }
    for (const provider of providers) {
      const providerDraft = savedDraft.providerDrafts.providers[provider];
      const boundAccountId = String(
        providerDraft?.fields.find((field) => field.path === "campaign.providerAccountId")?.value ?? "",
      );
      const selectedAccount = await AdAccountModel.findOne({
        userId: clerkUserId,
        provider,
        isSelected: true,
        status: "active",
      }).select("externalAccountId").lean().exec();
      if (!selectedAccount || !boundAccountId) {
        return sendError(
          res,
          409,
          "Connect and select an active " + (provider === "googleAds" ? "Google Ads" : "Meta Ads") +
            " account before running provider preflight.",
        );
      }
      if (selectedAccount.externalAccountId !== boundAccountId) {
        return sendError(
          res,
          409,
          "The selected " + (provider === "googleAds" ? "Google Ads" : "Meta Ads") +
            " account changed after this draft was generated. Reload the provider draft and resolve its account resources before preflight.",
        );
      }
    }
    const validationRequest = buildProviderDraftValidationRequest({
      blueprint: upgradeAiCampaignBlueprint(savedDraft.blueprint),
      providerDrafts: savedDraft.providerDrafts,
      providers,
    });

    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json({
      success: true,
      validationOnly: true,
      request: validationRequest,
      notice: "This request is prepared from the saved, account-bound provider draft and is forced to validateOnly=true and confirm=false. Send it only to the read-only campaign capability preflight endpoint; it cannot authorise live campaign creation.",
    });
  } catch (error) {
    if (error instanceof ProviderDraftHandoffError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
        fieldPaths: error.fieldPaths,
      });
    }
    console.error("Failed to prepare AI provider draft validation request:", error);
    return sendError(res, 500, "Unable to prepare provider validation from this AI campaign draft.");
  }
});

router.post("/runs/:runId/advance-to-connections", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(getSingleRouteParam(req.params.runId))) return sendError(res, 400, "Invalid onboarding run ID.");

  let input;
  const hasNonEmptyBody = req.body !== undefined && (
    typeof req.body !== "object" ||
    req.body === null ||
    Array.isArray(req.body) ||
    Object.keys(req.body).length > 0
  );
  try {
    input = parseUpdateOnboardingRun(req.body ?? {});
  } catch (error) {
    // An empty body is valid when the user is continuing with the saved platform choices.
    if (hasNonEmptyBody) {
      return sendError(res, 400, error instanceof Error ? error.message : "Invalid provider selection.");
    }
    input = {};
  }

  try {
    const run = await OnboardingRunModel.findOne({ _id: req.params.runId, clerkUserId }).exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");
    const mutationConflict = getProviderDraftMutationConflict(run);
    if (mutationConflict) return sendError(res, 409, mutationConflict);
    if (!["beginner", "existing_accounts"].includes(run.mode)) {
      return sendError(res, 409, "Unsupported onboarding mode.");
    }
    if (["completed", "failed", "blocked"].includes(run.status)) {
      return sendError(res, 409, `Onboarding run cannot return to provider connections from status "${run.status}".`);
    }
    const profile = await BusinessProfileModel.findOne({ clerkUserId }).select("_id").lean().exec();
    if (!profile) return sendError(res, 409, "Save your business profile before continuing.");
    if (input.primaryGoal) run.primaryGoal = input.primaryGoal;
    if (input.selectedProviders) run.selectedProviders = input.selectedProviders;
    run.businessProfileId = profile._id;
    if (run.mode === "existing_accounts" && (run.selectedProviders ?? []).length > 0) {
      const existingProgress = await computeExistingConnectionsProgress(
        clerkUserId,
        run.selectedProviders,
        run.discoveredProviders ?? [],
      );
      run.connectedProviders = existingProgress.connectedProviders;
      run.discoveredProviders = existingProgress.discoveredProviders;
      run.status = existingProgress.progress.status;
      run.currentStep = existingProgress.progress.currentStep;
    } else {
      run.status = "awaiting_connections";
      run.currentStep = "provider_connection";
    }
    await run.save();
    return res.status(200).json({ success: true, run });
  } catch (error) {
    console.error("Failed to advance onboarding to provider connections:", error);
    return sendError(res, 500, "Unable to continue to provider connections right now.");
  }
});

router.post("/runs/:runId/complete", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(getSingleRouteParam(req.params.runId))) return sendError(res, 400, "Invalid onboarding run ID.");
  if (
    req.body !== undefined &&
    (
      typeof req.body !== "object" ||
      req.body === null ||
      Array.isArray(req.body) ||
      Object.keys(req.body).length > 0
    )
  ) {
    return sendError(res, 400, "This completion endpoint does not accept a request body.");
  }

  try {
    const run = await OnboardingRunModel.findOne({ _id: req.params.runId, clerkUserId }).exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");
    if (["failed", "blocked"].includes(run.status)) {
      return sendError(res, 409, `Onboarding run cannot be completed from status "${run.status}".`);
    }

    const profile = await BusinessProfileModel.findOne({ clerkUserId }).select("_id").lean().exec();
    if (!profile) return sendError(res, 409, "Save the business profile before completing onboarding.");

    if (!["beginner", "existing_accounts"].includes(run.mode)) {
      return sendError(res, 409, "Unsupported onboarding mode.");
    }
    if (
      run.aiCampaignDraftGeneration?.status === "GENERATING" &&
      !isAiCampaignDraftGenerationLeaseExpired(run.aiCampaignDraftGeneration)
    ) {
      return sendError(res, 409, "Your AI campaign draft is still being generated. Wait for it to finish before completing onboarding.");
    }
    if (
      run.aiCampaignDraftRetry?.status === "GENERATING" &&
      !isAiCampaignDraftGenerationLeaseExpired(run.aiCampaignDraftRetry)
    ) {
      return sendError(res, 409, "Alternative AI suggestions are still being generated. Wait for the retry to finish before completing onboarding.");
    }

    const generationToInvalidate = run.aiCampaignDraftGeneration?.status === "GENERATING"
      ? {
          requestId: run.aiCampaignDraftGeneration.requestId,
          startedAt: run.aiCampaignDraftGeneration.startedAt,
        }
      : null;
    const retryToInvalidate = run.aiCampaignDraftRetry?.status === "GENERATING"
      ? {
          requestId: run.aiCampaignDraftRetry.requestId,
          claimId: run.aiCampaignDraftRetry.claimId,
          startedAt: run.aiCampaignDraftRetry.startedAt,
        }
      : null;
    const staleBefore = new Date(Date.now() - AI_CAMPAIGN_DRAFT_GENERATION_LEASE_MS);

    // The completion CAS succeeds only if neither the default generation nor
    // the one-time retry holds a fresh lease. If either lease was reclaimed
    // after the read above, this update fails and the user can retry.
    const completedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: req.params.runId,
        clerkUserId,
        mode: { $in: ["beginner", "existing_accounts"] },
        status: { $nin: ["failed", "blocked"] },
        $and: [
          {
            $or: [
              { "aiCampaignDraftGeneration.status": { $ne: "GENERATING" } },
              { "aiCampaignDraftGeneration.startedAt": { $lte: staleBefore } },
              { "aiCampaignDraftGeneration.startedAt": { $exists: false } },
            ],
          },
          {
            $or: [
              { "aiCampaignDraftRetry.status": { $ne: "GENERATING" } },
              { "aiCampaignDraftRetry.startedAt": { $lte: staleBefore } },
              { "aiCampaignDraftRetry.startedAt": { $exists: false } },
            ],
          },
        ],
      },
      {
        $set: {
          businessProfileId: profile._id,
          status: "completed",
          currentStep: "workspace",
        },
      },
      { new: true, runValidators: true },
    ).exec();

    if (!completedRun) {
      return sendError(res, 409, "Your AI campaign draft is being generated or the onboarding session changed. Reload the session and try again.");
    }

    // Invalidate only the exact expired lease observed above. The requestId guard
    // prevents this cleanup from clobbering a newer or already-succeeded generation.
    if (generationToInvalidate) {
      await OnboardingRunModel.updateOne(
        {
          _id: req.params.runId,
          clerkUserId,
          status: "completed",
          "aiCampaignDraftGeneration.requestId": generationToInvalidate.requestId,
          "aiCampaignDraftGeneration.status": "GENERATING",
        },
        {
          $set: {
            "aiCampaignDraftGeneration.status": "FAILED",
            "aiCampaignDraftGeneration.completedAt": new Date(),
            "aiCampaignDraftGeneration.lastError": "Generation lease expired before onboarding was completed.",
          },
        },
      ).exec();
    }
    if (retryToInvalidate) {
      await OnboardingRunModel.updateOne(
        {
          _id: req.params.runId,
          clerkUserId,
          status: "completed",
          "aiCampaignDraftRetry.requestId": retryToInvalidate.requestId,
          "aiCampaignDraftRetry.claimId": retryToInvalidate.claimId,
          "aiCampaignDraftRetry.status": "GENERATING",
        },
        {
          $set: {
            "aiCampaignDraftRetry.status": "FAILED",
            "aiCampaignDraftRetry.completedAt": new Date(),
            "aiCampaignDraftRetry.lastError": "Retry lease expired before onboarding was completed.",
          },
        },
      ).exec();
    }

    const finalRun = await OnboardingRunModel.findOne({ _id: req.params.runId, clerkUserId }).lean().exec();
    const resolvedRun = finalRun ?? completedRun;
    const selected = resolvedRun.selectedProviders ?? [];
    let connectionsDeferred = true;
    if (selected.length > 0) {
      const connection = await getUserConnection(clerkUserId, { includeTokens: false });
      const allReady = selected.every((provider) => {
        const providerConn = provider === "google"
          ? connection?.providers.googleAds
          : connection?.providers.metaAds;
        return Boolean(
          resolvedRun.connectedProviders?.includes(provider) &&
          resolvedRun.discoveredProviders?.includes(provider) &&
          providerConn?.connected &&
          providerConn.selectedAccountId,
        );
      });
      connectionsDeferred = !allReady;
    }
    return res.status(200).json({ success: true, run: resolvedRun, connectionsDeferred });
  } catch (error) {
    console.error("Failed to complete beginner onboarding:", error);
    return sendError(res, 500, "Unable to complete onboarding right now.");
  }
});

router.get("/runs/:runId", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(getSingleRouteParam(req.params.runId))) return sendError(res, 400, "Invalid onboarding run ID.");

  try {
    const initialRun = await OnboardingRunModel.findOne({
      _id: req.params.runId,
      clerkUserId,
    }).lean().exec();
    if (!initialRun) return sendError(res, 404, "Onboarding run not found.");

    await reconcileStaleAiCampaignDraftProviderClaims(
      initialRun as unknown as DraftRouteRecord,
      clerkUserId,
    );

    const run = await OnboardingRunModel.findOne({
      _id: req.params.runId,
      clerkUserId,
    }).lean().exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");
    return res.status(200).json({ success: true, run });
  } catch (error) {
    console.error("Failed to retrieve onboarding run:", error);
    return sendError(res, 500, "Unable to load onboarding progress right now.");
  }
});

router.patch("/runs/:runId", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(getSingleRouteParam(req.params.runId))) return sendError(res, 400, "Invalid onboarding run ID.");

  let input;
  try {
    input = parseUpdateOnboardingRun(req.body);
  } catch (error) {
    return sendError(res, 400, error instanceof Error ? error.message : "Invalid onboarding update.");
  }

  try {
    const run = await OnboardingRunModel.findOne({ _id: req.params.runId, clerkUserId }).exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");

    const mutationConflict = getProviderDraftMutationConflict(run);
    if (mutationConflict) return sendError(res, 409, mutationConflict);

    const profile = await BusinessProfileModel.findOne({ clerkUserId }).select("_id").lean().exec();
    if (!profile) return sendError(res, 409, "Save your business profile before continuing.");
    run.businessProfileId = profile._id;
    if (input.primaryGoal) run.primaryGoal = input.primaryGoal;
    if (input.selectedProviders) run.selectedProviders = input.selectedProviders;

    if (run.mode === "beginner") {
      run.status = "awaiting_connections";
      run.currentStep = "provider_connection";
    } else {
      if ((run.selectedProviders ?? []).length === 0) {
        return sendError(res, 400, "Choose Google Ads, Meta Ads, or both.");
      }
      const existingProgress = await computeExistingConnectionsProgress(
        clerkUserId,
        run.selectedProviders,
        run.discoveredProviders ?? [],
      );
      run.connectedProviders = existingProgress.connectedProviders;
      run.discoveredProviders = existingProgress.discoveredProviders;
      run.status = existingProgress.progress.status;
      run.currentStep = existingProgress.progress.currentStep;
    }

    await run.save();
    return res.status(200).json({ success: true, run });
  } catch (error) {
    console.error("Failed to update onboarding run:", error);
    return sendError(res, 500, "Unable to update onboarding progress right now.");
  }
});

router.use(onboardingProviderRoutes);
router.use(onboardingCreationEligibilityRoutes);
router.use(onboardingProvisioningRoutes);

export default router;
