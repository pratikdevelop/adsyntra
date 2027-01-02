import { campaignAutoFix } from "../utils/campaign-autofix.js";
import { hasUnsupportedAdvertisingClaims } from "../utils/advertising-claims.js";
import { Router, type NextFunction, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";
import { Types } from "mongoose";
import { ProviderHttpError } from "../services/provider-api-resilience.js";
import {
    GoogleAdsLookupError,
    searchGoogleAdsLocations,
    getGoogleAdsLanguages,
    getGoogleAdsUserLists,
    getGoogleAdsCustomConversionGoals,
} from "../googleadsAPI/services/google-ads-lookups.service.js";
import CampaignModel, {
    type CampaignProviders,
    type AdvertisingProvider,
} from "../models/campaign.model.js";
import AdAccountModel from "../models/ad-account.model.js";
import {
    listMetaCustomAudiences,
    listMetaSavedAudiences,
} from "../metaadsAPI/services/targeting.js";
import {
    listMetaCustomConversionsForPixel,
    MetaCustomConversionLookupError,
} from "../metaadsAPI/services/meta-custom-conversion-lookups.service.js";
import {
  listMetaInstantFormsForPage,
  MetaInstantFormLookupError,
} from "../metaadsAPI/services/meta-instant-form-lookups.service.js";
import {
  listMetaPagePostsForPage,
  getMetaPagePostForPage,
  MetaPagePostLookupError,
} from "../metaadsAPI/services/meta-page-post-lookups.service.js";
// import ProviderConnectionModel from "../models/provider-connection.model.js";
import {
    CampaignRequestValidationError,
    parseCreateCampaignRequest,
} from "../services/campaign-validation.service.js";
import {
    AiCampaignDraftConsumptionError,
    attachAiCampaignIdToDraftConsumption,
    claimAiCampaignDraftProviders,
    finalizeAiCampaignDraftProviders,
    getAiCampaignDraftOutcomeFromCampaign,
    isUncertainProviderFailure,
    loadOwnedAiCampaignDraftRun,
    releaseAiCampaignDraftProviders,
    reconcileAiCampaignDraftIdempotencyReplay,
    validateAiCampaignDraftRequest,
} from "../services/onboarding/ai-campaign-draft-consumption.service.js";
import {
    getGoogleAdsCreationContext,
    createGoogleAdsCampaignFlow,
    createGoogleAdsDisplayCampaignFlow,
    createGoogleAdsPerformanceMaxCampaignFlow,
    createGoogleAdsDemandGenCampaignFlow,
    createGoogleAdsDemandGenCarouselCardAsset,
    createGoogleAdsAppCampaignFlow,
    createGoogleAdsYouTubeVideoAsset,
    createGoogleAdsImageAsset,
    GoogleAdsCreationError,
    extractGoogleAdsResourceInventoryFromMutationDetails,
} from "../googleadsAPI/services/campaign-creation.js";
import {
    createMetaAdsCampaignForUser,
    resumeMetaAdsCampaignForUser,
    createMetaAdsAdSet,
    createMetaAdsAdCreative,
    createMetaAdsAd,
    getMetaAdsCreationContext,
    getMetaAdsBillingCapabilities,
    MetaAdsCampaignCreationError,
    type CreateMetaAdsCampaignBundleInput,
    type CreateMetaAdsAdCreativeInput,
    type CreateMetaAdsAdSetInput,
    type MetaAdsCampaignObjective,
} from "../metaadsAPI/services/campaign-creation.js";
import type {
    CreateGoogleAdsDisplayCampaignFlowInput,
    CreateGoogleAdsSearchCampaignFlowInput,
    CreateGoogleAdsPerformanceMaxCampaignFlowInput,
    CreateGoogleAdsDemandGenCampaignFlowInput,
    CreateGoogleAdsAppCampaignFlowInput,
    GoogleAdsProximityTargetInput,
} from "../interfaces/campaign-creation.js";
import {
    searchMetaLocations,
    searchMetaDetailedTargeting,
    searchMetaLocales,
    MetaTargetingSearchError,
} from "../metaadsAPI/services/targeting.js";
import {
    getCampaigns as getGoogleCampaigns,
    renameCampaign as renameGoogleCampaign,
    getGoogleAdsCampaignStatus,
    updateGoogleAdsStatus,
    removeGoogleAdsCampaign
    , updateGoogleAdsCampaignConfiguration
} from "../googleadsAPI/services/campaign.js";
import {
    listMetaAdvertisableApplications,
    MetaAdvertisableApplicationLookupError,
} from "../metaadsAPI/services/meta-advertisable-application-lookups.service.js";

import {
    listMetaMessagingDestinationsForPage,
    MetaMessagingDestinationLookupError,
} from "../metaadsAPI/services/meta-messaging-destination-lookups.service.js";
import {
    getCampaigns as getMetaCampaigns,
    renameCampaign as renameMetaCampaign,
    getMetaAdsCampaignStatus,
    updateMetaAdsStatus,
    deleteMetaAdsCampaign,
    updateMetaAdsCampaignConfiguration,
    MetaCampaignAccountOwnershipError,
} from "../metaadsAPI/services/campaign.js";
import multer from "multer";
import AssetModel from "../models/asset.model.js";
import { readFile } from "node:fs/promises";
import sharp, { type Metadata as SharpMetadata } from "sharp";
import { resolveStoredAssetPath } from "../services/asset-storage.service.js";
import { uploadMetaAdsImageAsset } from "../metaadsAPI/services/meta-ads-image-upload.service.js";
import {
    uploadMetaAdsVideoAsset,
    waitForMetaAdsVideoReady,
} from "../metaadsAPI/services/meta-ads-video-upload.service.js";
import {
 getGoogleAdsAudiences,
    getGoogleAdsConversionActions,
    getGoogleAdsPortfolioStrategies,
    getGoogleAdsMerchantCenterLinks,
    getGoogleAdsHotelCenterLinks,
    getGoogleMerchantCenterDataSources,
    getGoogleShoppingPrerequisiteReadiness,
    getGoogleMerchantCenterFeedLabels,
    getGoogleMerchantCenterProducts,
    registerGoogleMerchantCenterGcp
} from "../googleadsAPI/services/google-ads-resource-lookups.service.js";
import {
    listMetaFacebookPages,
    MetaPageIdentityLookupError,
} from "../metaadsAPI/services/meta-page-identity.service.js";
import {
    listMetaPixelsForAdAccount,
    getMetaPixelEventOptions,
    MetaPixelLookupError,
} from "../metaadsAPI/services/meta-pixel-resource-lookups.service.js";
import {
    evaluateCampaignCreateGate,
    evaluateMetaLiveCreationSupport,
    getCapabilityConfigurationError,
} from "../campaign-capabilities/campaign-capability.enforcement.js";
import {
    MetaCampaignPrerequisiteError,
    validateMetaCampaignPrerequisites,
} from "../metaadsAPI/services/meta-campaign-prerequisites.service.js";
import {
    discoverMetaCampaignAccountReadiness,
} from "../services/meta-asset-discovery.service.js";

const router = Router();

function buildSavedCampaignExecutionResponse(input: {
    campaign: any;
    idempotencyKey: string;
    aiCampaignDraftConsumption?: unknown;
}): Record<string, unknown> {
    const campaign = input.campaign;
    const platforms = Array.isArray(campaign.platforms) ? campaign.platforms as AdvertisingProvider[] : [];
    const providers: Record<string, unknown> = {};
    const successfulProviders: AdvertisingProvider[] = [];
    const failedProviders: AdvertisingProvider[] = [];
    let hasRecordedResources = false;

    for (const provider of platforms) {
        const providerData = campaign.providers?.[provider];
        const creationStatus = String(providerData?.creationStatus ?? "unknown");
        const success = creationStatus.toLowerCase() === "created";
        const resources = Array.isArray(providerData?.resources) ? providerData.resources : [];
        const partialResources = resources.flatMap((item: unknown) => {
            if (!item || typeof item !== "object" || Array.isArray(item)) return [];
            const resource = item as Record<string, unknown>;
            const resourceType = typeof resource.resourceType === "string" ? resource.resourceType : "resource";
            const resourceIdValue = resource.resourceId ?? resource.id ?? resource.resourceName;
            const resourceId = typeof resourceIdValue === "string" ? resourceIdValue.trim() : "";
            if (!resourceId) return [];
            return [{
                resourceType,
                resourceId,
                ...(typeof resource.resourceName === "string" ? { resourceName: resource.resourceName } : {}),
                ...(typeof resource.status === "string" ? { status: resource.status } : {}),
            }];
        });
        const createdResources: Record<string, string[]> = {};
        for (const resource of partialResources) {
            const key = resource.resourceType;
            (createdResources[key] ??= []).push(resource.resourceId);
        }
        const providerCampaignId = typeof providerData?.providerCampaignId === "string"
            ? providerData.providerCampaignId
            : null;
        if (success) successfulProviders.push(provider);
        else failedProviders.push(provider);
        hasRecordedResources ||= Boolean(providerCampaignId || partialResources.length);

        let failedStep: string | undefined;
        const lastError = typeof providerData?.lastError === "string" ? providerData.lastError : "";
        if (/during\s+ad\s+set/i.test(lastError)) failedStep = "Ad Set";
        else if (/during\s+(?:ad\s+)?creative/i.test(lastError)) failedStep = "Ad Creative";
        else if (/during\s+ad\b/i.test(lastError)) failedStep = "Ad";

        providers[provider] = {
            success,
            accountId: providerData?.accountId ?? null,
            creationStatus,
            deliveryStatus: providerData?.deliveryStatus ?? "UNKNOWN",
            ...(providerCampaignId ? { providerCampaignId } : {}),
            ...(failedStep ? { failedStep } : {}),
            ...(lastError ? { error: lastError } : {}),
            ...(typeof providerData?.lastErrorStatusCode === "number"
                ? { providerStatusCode: providerData.lastErrorStatusCode }
                : {}),
            partialResources,
            createdResources,
        };
    }

    const allSucceeded = platforms.length > 0 && successfulProviders.length === platforms.length;
    const hasFailures = failedProviders.length > 0;
    const partialSuccess = hasFailures && (
        successfulProviders.length > 0 || hasRecordedResources
    );
    const message = allSucceeded
        ? "Campaign creation completed successfully on all selected providers."
        : partialSuccess
            ? "Campaign request was saved with partial provider creation. Review the saved resource inventory and continue only the missing provider steps."
            : "Campaign request was saved, but provider creation failed. Review the provider errors before submitting a corrected request.";

    return {
        success: allSucceeded,
        partialSuccess,
        reused: true,
        idempotencyKey: input.idempotencyKey,
        message,
        failedProviders,
        successfulProviders,
        campaign: {
            id: String(campaign._id),
            name: campaign.name,
            businessName: campaign.businessName,
            objective: campaign.objective,
            platforms,
            providers: Object.fromEntries(platforms.map((provider) => {
                const providerData = campaign.providers?.[provider];
                return [provider, {
                    accountId: providerData?.accountId ?? null,
                    creationStatus: providerData?.creationStatus ?? "pending",
                    deliveryStatus: providerData?.deliveryStatus ?? "UNKNOWN",
                    providerCampaignId: providerData?.providerCampaignId ?? null,
                }];
            })),
            createdAt: campaign.createdAt,
        },
        execution: { validateOnly: false, confirm: true },
        providers,
        ...(input.aiCampaignDraftConsumption !== undefined
            ? { aiCampaignDraftConsumption: input.aiCampaignDraftConsumption }
            : {}),
    };
}

function appendCampaignAudit(
    campaign: any,
    entry: {
        actorUserId: string;
        action: "CREATE" | "EDIT" | "PAUSE" | "RESUME" | "DELETE" | "RENAME";
        provider: "googleAds" | "metaAds";
        providerCampaignId?: string | null;
        providerResourceNames?: string[];
        requestId?: string | null;
        outcome: "SUCCEEDED" | "FAILED";
        detail?: string | null;
    },
): void {
    const trail = Array.isArray(campaign.auditTrail) ? campaign.auditTrail : [];
    trail.push({
        at: new Date(),
        providerResourceNames: entry.providerResourceNames ?? [],
        detail: entry.detail ?? null,
        ...entry,
    });
    campaign.auditTrail = trail.slice(-250);
    campaign.markModified("auditTrail");
}

async function finalizeRecoveredAiCampaignDraftProvider(
    campaign: any,
    clerkUserId: string,
    provider: AdvertisingProvider,
): Promise<void> {
    if (
        !campaign.onboardingRunId ||
        !campaign.idempotencyKey ||
        !campaign.providers?.[provider]
    ) {
        return;
    }
    const outcome = getAiCampaignDraftOutcomeFromCampaign(
        campaign.providers[provider],
    );
    if (!outcome?.success) return;
    await reconcileAiCampaignDraftIdempotencyReplay({
        runId: String(campaign.onboardingRunId),
        clerkUserId,
        requestId: String(campaign.idempotencyKey),
        campaignId: campaign._id.toString(),
        platforms: campaign.platforms,
        providers: campaign.providers,
    });
}

const googleDisplayImageUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
    },
    fileFilter: (_req, file, callback) => {
        const allowedTypes = ["image/jpeg", "image/png"];

        if (!allowedTypes.includes(file.mimetype)) {
            return callback(
                new Error("Only JPG and PNG images are supported."),
            );
        }

        callback(null, true);
    },
});

interface ProviderCampaignResult {
    success: boolean;
    accountId: string | null;
    data: unknown | null;
    error: string | null;
    statusCode?: number;
}

function getErrorMessage(error: unknown): string {
    const message = error instanceof Error
        ? error.message
        : typeof error === "string"
            ? error
            : "An unexpected provider error occurred.";

    // Keep provider diagnostics actionable while removing credentials, account
    // identifiers and request URLs before they reach an API response.
    const sanitized = message
        .replace(/(access[_ -]?token|refresh[_ -]?token|client[_ -]?secret)(\s*[:=]\s*)[^\s,;]+/gi, "$1$2[redacted]")
        .replace(/Bearer\s+[^\s,;]+/gi, "Bearer [redacted]")
        .replace(/\bya29\.[A-Za-z0-9._-]+\b/g, "[redacted credential]")
        .replace(/\bEAA[A-Za-z0-9]+\b/g, "[redacted credential]")
        .replace(/customers\/\d+/gi, "customers/[redacted]")
        .replace(/\bact_\d+\b/gi, "act_[redacted]")
        .replace(/https?:\/\/[^\s"'<>]+/gi, "[provider URL]")
        .replace(/fbtrace_id[=: ]+[A-Za-z0-9_-]+/gi, "fbtrace_id=[redacted]")
        .trim();

    if (!sanitized) {
        return "The advertising provider could not complete the request. Check the selected account and permissions, then try again.";
    }

    // Keep useful Google error messages, enum codes and field paths intact.
    return sanitized.length > 1800 ? sanitized.slice(0, 1797) + "..." : sanitized;
}

function safeCampaignErrorMetadata(error: unknown): { errorName: string; message: string } {
    return {
        errorName: error instanceof Error ? error.name : typeof error,
        message: getErrorMessage(error),
    };
}

function isRecord(
    value: unknown,
): value is Record<string, unknown> {
    return (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value)
    );
}

function isMetaCatalogDynamicProductAdsConfiguration(configuration: unknown): boolean {
    if (!isRecord(configuration)) return false;
    const ad = isRecord(configuration.ad) ? configuration.ad : {};
    const creative = isRecord(configuration.creative)
        ? configuration.creative
        : isRecord(ad.creativeDraft)
            ? ad.creativeDraft
            : {};
    const catalog = isRecord(configuration.catalog) ? configuration.catalog : {};
    const format = String(creative.format ?? creative.creativeFormat ?? "").trim().toUpperCase();
    return format === "CATALOG_TEMPLATE" && catalog.enabled === true;
}

function getMetaCatalogLiveCreationBlockReason(configuration: unknown): string | null {
    if (!isMetaCatalogDynamicProductAdsConfiguration(configuration)) {
        return "Meta Catalog Dynamic Product Ads require the Catalog creative and account-verified Catalog/Product Set selection.";
    }
    if (process.env.META_CATALOG_LIVE_CREATION_ENABLED?.trim().toLowerCase() !== "true") {
        return "Live Meta Catalog creation is disabled on the API server. Set META_CATALOG_LIVE_CREATION_ENABLED=true to explicitly enable controlled testing.";
    }
    return null;
}

function getMetaLiveCreationBlockReason(configuration: unknown): string | null {
    if (isMetaCatalogDynamicProductAdsConfiguration(configuration)) {
        return getMetaCatalogLiveCreationBlockReason(configuration);
    }
    const support = evaluateMetaLiveCreationSupport(configuration);
    return support.allowed
        ? null
        : support.reason ?? "This Meta campaign configuration is not enabled for live creation.";
}

type MetaCampaignResourceType = "campaign" | "adSet" | "creative" | "ad";

function normalizeMetaCampaignResourceType(value: unknown): string {
    return String(value ?? "").toLowerCase().replace(/[_-]/g, "");
}

function upsertMetaCampaignResource(
    metaProvider: any,
    resourceType: MetaCampaignResourceType,
    resourceId: string,
): void {
    const resources: any[] = Array.isArray(metaProvider.resources)
        ? [...metaProvider.resources]
        : [];
    const normalizedType = normalizeMetaCampaignResourceType(resourceType);
    const existingIndex = resources.findIndex((resource) =>
        isRecord(resource) &&
        normalizeMetaCampaignResourceType(resource.resourceType) === normalizedType,
    );

    const savedResource = {
        resourceType,
        resourceId,
        status: "created",
        deliveryStatus: "PAUSED",
    };

    if (existingIndex >= 0) {
        resources[existingIndex] = savedResource;
    } else {
        resources.push(savedResource);
    }

    metaProvider.resources = resources;

    if (resourceType === "campaign") {
        metaProvider.providerCampaignId = resourceId;
        metaProvider.providerStatus = "PAUSED";
    }
    metaProvider.deliveryStatus = "PAUSED";
}

interface MetaAdsExistingAdMatch {
    id: string;
    name: string | null;
    creativeId: string | null;
    status: string | null;
    effectiveStatus: string | null;
}

async function findExistingMetaAdForSavedSetup(
    context: Awaited<ReturnType<typeof getMetaAdsCreationContext>>,
    input: {
        campaignId: string;
        adSetId: string;
        creativeId: string;
        adName: string;
    },
): Promise<MetaAdsExistingAdMatch | null> {
    const url = new URL(
        "https://graph.facebook.com/" + context.apiVersion + "/" + input.adSetId + "/ads",
    );
    url.searchParams.set(
        "fields",
        "id,name,adset_id,campaign_id,creative{id},status,effective_status",
    );
    // Meta documents a maximum of 50 non-deleted Ads in one Ad Set.
    // A 100-item page therefore covers the entire current Ad Set inventory.
    url.searchParams.set("limit", "100");

    let response: Response;
    let responseBody: unknown;
    try {
        response = await fetch(url, {
            method: "GET",
            headers: {
                Authorization: "Bearer " + context.accessToken,
                Accept: "application/json",
            },
            signal: AbortSignal.timeout(15_000),
        });
        responseBody = await response.json().catch(() => null);
    } catch (error) {
        throw new MetaAdsCampaignCreationError(
            "AdSyntra could not verify the existing Ads in Meta Ads Manager. No new Ad was created. " +
                getErrorMessage(error),
            502,
        );
    }

    if (!response.ok) {
        throw new MetaAdsCampaignCreationError(
            "AdSyntra could not verify whether this Ad already exists in Meta Ads Manager. " +
                "No new Ad was created. Check the Meta connection and Ads read permissions, then retry the check.",
            response.status >= 400 && response.status < 600 ? response.status : 502,
            responseBody,
        );
    }

    const body = isRecord(responseBody) ? responseBody : {};
    const rawAds = Array.isArray(body.data) ? body.data : [];
    const matches: MetaAdsExistingAdMatch[] = [];

    for (const rawAd of rawAds) {
        if (!isRecord(rawAd) || typeof rawAd.id !== "string" || !/^\d+$/.test(rawAd.id)) {
            continue;
        }

        const adSetId = typeof rawAd.adset_id === "string" ? rawAd.adset_id : "";
        const campaignId = typeof rawAd.campaign_id === "string" ? rawAd.campaign_id : "";
        if (adSetId && adSetId !== input.adSetId) continue;
        if (campaignId && campaignId !== input.campaignId) continue;

        const creative = isRecord(rawAd.creative) ? rawAd.creative : {};
        const creativeId = typeof creative.id === "string" ? creative.id : null;
        const name = typeof rawAd.name === "string" ? rawAd.name.trim() : "";
        const sameCreative = Boolean(creativeId && creativeId === input.creativeId);
        const sameSavedAdName = Boolean(input.adName.trim() && name === input.adName.trim());
        if (!sameCreative && !sameSavedAdName) continue;

        matches.push({
            id: rawAd.id,
            name: name || null,
            creativeId,
            status: typeof rawAd.status === "string" ? rawAd.status : null,
            effectiveStatus: typeof rawAd.effective_status === "string"
                ? rawAd.effective_status
                : null,
        });
    }

    if (matches.length > 1) {
        throw new MetaAdsCampaignCreationError(
            "Meta returned more than one Ad matching this saved Ad Set and Creative/name. " +
                "AdSyntra did not choose one or create another Ad; review the Ads in Meta Ads Manager.",
            409,
            { matchingAdIds: matches.map((item) => item.id) },
        );
    }

    return matches[0] ?? null;
}

async function persistMetaAdReconciliation(
    campaign: any,
    clerkUserId: string,
    ad: MetaAdsExistingAdMatch,
    previousCreativeId: string,
): Promise<void> {
    const metaProvider = campaign?.providers?.metaAds;
    if (!metaProvider) {
        throw new MetaAdsCampaignCreationError(
            "The saved Meta provider configuration is missing.",
            409,
        );
    }

    if (ad.creativeId && /^\d+$/.test(ad.creativeId) && ad.creativeId !== previousCreativeId) {
        upsertMetaCampaignResource(metaProvider, "creative", ad.creativeId);
    }
    upsertMetaCampaignResource(metaProvider, "ad", ad.id);

    const resources = Array.isArray(metaProvider.resources) ? metaProvider.resources : [];
    const adResource = resources.find((item: unknown) =>
        isRecord(item) &&
        normalizeMetaCampaignResourceType(item.resourceType) === "ad" &&
        String(item.resourceId ?? item.id ?? "") === ad.id,
    );
    if (isRecord(adResource)) {
        adResource.status = "created";
        adResource.providerStatus = ad.status ?? "UNKNOWN";
        adResource.deliveryStatus = ad.effectiveStatus ?? ad.status ?? "UNKNOWN";
        adResource.source = "META_ADS_MANAGER";
        adResource.reconciledAt = new Date();
    }

    const configuration = isRecord(metaProvider.configuration)
        ? metaProvider.configuration
        : {};
    metaProvider.configuration = {
        ...configuration,
        adManagerReconciliation: {
            source: "META_ADS_MANAGER",
            adId: ad.id,
            adName: ad.name,
            previousCreativeId,
            matchedCreativeId: ad.creativeId,
            providerStatus: ad.status,
            effectiveStatus: ad.effectiveStatus,
            reconciledAt: new Date(),
        },
    };
    metaProvider.creationStatus = "created";
    metaProvider.lastError = null;
    metaProvider.lastErrorStatusCode = null;
    metaProvider.lastSyncedAt = new Date();
    metaProvider.deliveryStatus = ad.effectiveStatus ?? ad.status ?? metaProvider.deliveryStatus ?? "UNKNOWN";

    campaign.markModified("providers.metaAds");
    await campaign.save();

    try {
        await finalizeRecoveredAiCampaignDraftProvider(campaign, clerkUserId, "metaAds");
    } catch (draftError) {
        console.error(
            "Failed to finalize the AI campaign draft after reconciling the Meta Ad:",
            getErrorMessage(draftError),
        );
    }
}

function getMetaCampaignResourceId(
    resources: unknown,
    acceptedType: MetaCampaignResourceType,
): string | null {
    if (!Array.isArray(resources)) return null;
    const normalizedType = normalizeMetaCampaignResourceType(acceptedType);
    const item = resources.find((resource) =>
        isRecord(resource) &&
        normalizeMetaCampaignResourceType(resource.resourceType) === normalizedType,
    );
    if (!isRecord(item)) return null;
    const id = item.resourceId ?? item.id;
    return typeof id === "string" && /^\d+$/.test(id.trim())
        ? id.trim()
        : null;
}

async function readOwnedCampaignImageAsset(
    userId: string,
    assetId: string,
    options: { allowConvertibleImageFormats?: boolean } = {},
): Promise<{
    buffer: Buffer;
    fileName: string;
    mimeType: string;
    width: number | null;
    height: number | null;
}> {
    const asset = await AssetModel.findOne({
        _id: assetId,
        ownerUserId: userId,
    })
        .select("+storageKey +storageProvider")
        .lean()
        .exec();

    if (!asset || !asset.storageKey) {
        throw new CampaignRequestValidationError(
            "The selected image is not available in your private Asset Library storage.",
        );
    }

    if (asset.storageProvider !== "LOCAL") {
        throw new CampaignRequestValidationError(
            "The selected image uses a storage provider that this campaign upload flow does not support yet.",
        );
    }

    const mimeType = String(asset.mimeType ?? "").trim().toLowerCase();
    const allowedMimeTypes = options.allowConvertibleImageFormats
        ? new Set(["image/jpeg", "image/png", "image/webp", "image/gif"])
        : new Set(["image/jpeg", "image/png"]);

    if (!allowedMimeTypes.has(mimeType)) {
        throw new CampaignRequestValidationError(
            options.allowConvertibleImageFormats
                ? "Google Display accepts JPEG, PNG, WebP or GIF source images for conversion."
                : "Google Ads and Meta campaign image uploads currently support JPEG and PNG assets only.",
        );
    }

    let buffer: Buffer;

    try {
        buffer = await readFile(resolveStoredAssetPath(asset.storageKey));
    } catch {
        throw new CampaignRequestValidationError(
            "The selected image file could not be read from Asset Library storage.",
        );
    }

    if (!buffer.length) {
        throw new CampaignRequestValidationError(
            "The selected Asset Library image is empty.",
        );
    }

    let metadata: SharpMetadata;

    try {
        metadata = await sharp(buffer, { animated: false, failOn: "error" }).metadata();
    } catch {
        throw new CampaignRequestValidationError(
            "The selected Asset Library file is not a valid readable image.",
        );
    }

    const expectedFormatByMime: Record<string, string> = {
        "image/jpeg": "jpeg",
        "image/png": "png",
        "image/webp": "webp",
        "image/gif": "gif",
    };

    if (
        !metadata.width ||
        !metadata.height ||
        metadata.format !== expectedFormatByMime[mimeType]
    ) {
        throw new CampaignRequestValidationError(
            "The selected image content does not match its Asset Library file type.",
        );
    }

    const swapsDimensions = [5, 6, 7, 8].includes(metadata.orientation ?? 1);

    return {
        buffer,
        fileName: asset.originalFileName || asset.name || `asset-${assetId}`,
        mimeType,
        width: swapsDimensions ? metadata.height! : metadata.width,
        height: swapsDimensions ? metadata.width! : metadata.height,
    };
}

const META_CAMPAIGN_VIDEO_MIME_TYPES = new Set([
    "video/mp4",
    "video/quicktime",
    "video/webm",
]);
const MAX_META_CAMPAIGN_VIDEO_BYTES = 100 * 1024 * 1024;

/**
 * Reads an authenticated user's private Asset Library video from local storage.
 * The provider receives the binary upload only; the private storage URL/key is
 * never forwarded to Meta.
 */
async function readOwnedCampaignVideoAsset(
    userId: string,
    assetId: string,
): Promise<{
    buffer: Buffer;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
}> {
    const asset = await AssetModel.findOne({
        _id: assetId,
        ownerUserId: userId,
        kind: "VIDEO",
    })
        .select("+storageKey +storageProvider")
        .lean()
        .exec();

    if (!asset || !asset.storageKey) {
        throw new CampaignRequestValidationError(
            "The selected video is not available in your private Asset Library storage.",
        );
    }
    if (asset.storageProvider !== "LOCAL") {
        throw new CampaignRequestValidationError(
            "The selected video uses a storage provider that this Meta upload flow does not support yet.",
        );
    }

    const mimeType = String(asset.mimeType ?? "").trim().toLowerCase();
    if (!META_CAMPAIGN_VIDEO_MIME_TYPES.has(mimeType)) {
        throw new CampaignRequestValidationError(
            "Meta video uploads currently support MP4, MOV and WebM Asset Library files.",
        );
    }
    if (typeof asset.sizeBytes === "number" && asset.sizeBytes > MAX_META_CAMPAIGN_VIDEO_BYTES) {
        throw new CampaignRequestValidationError(
            "Meta campaign video assets must be 100 MB or smaller.",
        );
    }

    let buffer: Buffer;
    try {
        buffer = await readFile(resolveStoredAssetPath(asset.storageKey));
    } catch {
        throw new CampaignRequestValidationError(
            "The selected Asset Library video could not be read from private storage.",
        );
    }
    if (!buffer.length || buffer.length > MAX_META_CAMPAIGN_VIDEO_BYTES) {
        throw new CampaignRequestValidationError(
            "The selected Meta video must be non-empty and no larger than 100 MB.",
        );
    }

    // Container-signature checks prevent a renamed image or arbitrary binary
    // from being uploaded as a video. Full codec/duration validation remains
    // part of the final media QA stage.
    const hasIsoBmffSignature = buffer.length >= 8 && buffer.toString("ascii", 4, 8) === "ftyp";
    const hasWebmSignature = buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    if ((mimeType === "video/webm" && !hasWebmSignature) ||
        ((mimeType === "video/mp4" || mimeType === "video/quicktime") && !hasIsoBmffSignature)) {
        throw new CampaignRequestValidationError(
            "The selected video content does not match its declared MP4, MOV or WebM file type.",
        );
    }

    return {
        buffer,
        fileName: asset.originalFileName || asset.name || `asset-${assetId}`,
        mimeType,
        sizeBytes: buffer.length,
    };
}

interface GoogleDisplayImageNormalizationResult {
    buffer: Buffer;
    fileName: string;
    mimeType: "image/jpeg";
    width: number;
    height: number;
    sourceWidth: number;
    sourceHeight: number;
}

/**
 * Google Responsive Display Ads require provider-specific image dimensions.
 * Crop/resize the user's selected private image into a derivative; never
 * change the original Asset Library file.
 */
async function normalizeGoogleDisplayImage(
    file: {
        buffer: Buffer;
        fileName: string;
    },
    role: "LANDSCAPE" | "SQUARE",
): Promise<GoogleDisplayImageNormalizationResult> {
    const target = role === "LANDSCAPE"
        ? { width: 1200, height: 628, minWidth: 600, minHeight: 314 }
        : { width: 1200, height: 1200, minWidth: 300, minHeight: 300 };

    let metadata: SharpMetadata;

    try {
        metadata = await sharp(file.buffer, {
            animated: false,
            failOn: "error",
            limitInputPixels: 80_000_000,
        }).metadata();
    } catch {
        throw new CampaignRequestValidationError(
            `The selected ${role.toLowerCase()} image is not a valid supported image.`,
        );
    }

    if (
        !metadata.width ||
        !metadata.height ||
        !["jpeg", "png", "webp", "gif"].includes(metadata.format ?? "")
    ) {
        throw new CampaignRequestValidationError(
            "Google Display image sources must be valid JPEG, PNG, WebP or GIF files.",
        );
    }

    const swapsDimensions = [5, 6, 7, 8].includes(metadata.orientation ?? 1);
    const sourceWidth = swapsDimensions ? metadata.height! : metadata.width;
    const sourceHeight = swapsDimensions ? metadata.width! : metadata.height;
    const targetRatio = target.width / target.height;

    // Calculate the crop area before processing so we never upscale an image
    // whose retained pixels would fall below Google's minimum dimensions.
    const cropWidth = Math.min(sourceWidth, sourceHeight * targetRatio);
    const cropHeight = Math.min(sourceHeight, sourceWidth / targetRatio);

    if (cropWidth < target.minWidth || cropHeight < target.minHeight) {
        throw new CampaignRequestValidationError(
            `The selected ${role.toLowerCase()} image is too small after cropping. Google requires at least ${target.minWidth}x${target.minHeight} pixels in this slot; the selected file is ${sourceWidth}x${sourceHeight}.`,
        );
    }

    const baseName = file.fileName.replace(/\.[^/.]+$/, "") || "display-image";
    const outputFileName = `${baseName}-${role.toLowerCase()}-google.jpg`;

    // Sharp's attention strategy keeps the most visually salient region near
    // the crop center. The original file remains untouched in Asset Library.
    const output = await sharp(file.buffer, {
        animated: false,
        failOn: "error",
        limitInputPixels: 80_000_000,
    })
        .rotate()
        .resize(target.width, target.height, {
            fit: "cover",
            position: sharp.strategy.attention,
        })
        .jpeg({ quality: 88, mozjpeg: true })
        .toBuffer();

    if (!output.length || output.length > 5 * 1024 * 1024) {
        throw new CampaignRequestValidationError(
            `The normalized ${role.toLowerCase()} image exceeds Google's 5 MB image asset upload limit.`,
        );
    }

    const normalizedMetadata = await sharp(output).metadata();
    const width = normalizedMetadata.width ?? 0;
    const height = normalizedMetadata.height ?? 0;
    const normalizedRatio = width / Math.max(height, 1);
    const ratioTolerance = Math.abs(normalizedRatio / targetRatio - 1);

    if (
        width < target.minWidth ||
        height < target.minHeight ||
        ratioTolerance > 0.01
    ) {
        throw new CampaignRequestValidationError(
            `The normalized ${role.toLowerCase()} image does not meet Google's ${target.width}x${target.height} Responsive Display specification.`,
        );
    }

    return {
        buffer: output,
        fileName: outputFileName,
        mimeType: "image/jpeg",
        width,
        height,
        sourceWidth,
        sourceHeight,
    };
}

interface CampaignCreativeTargetReference {
    generationId: string;
    capabilityId: string;
    requirementId: string;
    role: string;
    assetIndex: number;
    platform: AdvertisingProvider;
}

function parseCampaignCreativeTarget(
    value: unknown,
    intendedPlatforms: AdvertisingProvider[],
    assetId: string,
): CampaignCreativeTargetReference | undefined {
    if (value === undefined || value === null) return undefined;

    if (!isRecord(value)) {
        throw new CampaignRequestValidationError(
            `Asset ${assetId} has an invalid campaignCreativeTarget object.`,
        );
    }

    const readRequiredString = (field: string, maxLength = 150): string => {
        const fieldValue = value[field];
        if (
            typeof fieldValue !== "string" ||
            !fieldValue.trim() ||
            fieldValue.trim().length > maxLength
        ) {
            throw new CampaignRequestValidationError(
                `Asset ${assetId} has an invalid campaignCreativeTarget.${field}.`,
            );
        }
        return fieldValue.trim();
    };

    const generationId = readRequiredString("generationId", 200);
    const capabilityId = readRequiredString("capabilityId");
    const requirementId = readRequiredString("requirementId");
    const role = readRequiredString("role", 64);
    const assetIndex = value.assetIndex;
    const platform = value.platform;

    if (
        typeof assetIndex !== "number" ||
        !Number.isSafeInteger(assetIndex) ||
        assetIndex < 0
    ) {
        throw new CampaignRequestValidationError(
            `Asset ${assetId} has an invalid campaignCreativeTarget.assetIndex.`,
        );
    }

    if (platform !== "googleAds" && platform !== "metaAds") {
        throw new CampaignRequestValidationError(
            `Asset ${assetId} has an unsupported campaignCreativeTarget.platform.`,
        );
    }

    if (!intendedPlatforms.includes(platform)) {
        throw new CampaignRequestValidationError(
            `Asset ${assetId} campaignCreativeTarget.platform must match one of its intended platforms.`,
        );
    }

    return {
        generationId,
        capabilityId,
        requirementId,
        role,
        assetIndex,
        platform,
    };
}

interface ResolvedCampaignAssetReference {
    assetId: string;
    name: string;
    kind: string;
    source: string;
    sourceUrl: string | null;
    contentUrl: string | null;
    storageReference: "ADSYNTRA_PRIVATE_STORAGE" | "ASSET_LIBRARY_RECORD";
    prompt: string | null;
    textContent: string | null;
    aspectRatio: string | null;
    intendedPlatforms: AdvertisingProvider[];
    providerUploadRequired: boolean;
    campaignCreativeTarget?: CampaignCreativeTargetReference;
    googlePack: unknown | null;
    providerAsset: Record<string, unknown> | null;
}

async function resolveCampaignAssetReferences(
    userId: string,
    rawReferences: unknown,
    selectedPlatforms: AdvertisingProvider[],
): Promise<ResolvedCampaignAssetReference[]> {
    if (rawReferences === undefined || rawReferences === null) return [];

    if (!Array.isArray(rawReferences) || rawReferences.length > 50) {
        throw new CampaignRequestValidationError(
            "creativeAssetReferences must be an array containing no more than 50 assets.",
        );
    }

    if (rawReferences.length === 0) return [];

    const requestedIds: string[] = [];
    const requestedPlatformsById = new Map<string, AdvertisingProvider[]>();
    const campaignCreativeTargetsById = new Map<
        string,
        CampaignCreativeTargetReference
    >();

    for (const [index, item] of rawReferences.entries()) {
        if (!isRecord(item)) {
            throw new CampaignRequestValidationError(
                `creativeAssetReferences[${index}] must be an object.`,
            );
        }

        const assetId = item.assetId;
        if (typeof assetId !== "string" || !/^[a-fA-F0-9]{24}$/.test(assetId)) {
            throw new CampaignRequestValidationError(
                `creativeAssetReferences[${index}].assetId must be a valid Asset Library ID.`,
            );
        }

        const normalizedId = assetId.toLowerCase();
        if (requestedPlatformsById.has(normalizedId)) {
            throw new CampaignRequestValidationError(
                `Asset ${assetId} was selected more than once.`,
            );
        }

        const rawTargets = item.intendedPlatforms;
        const targets = rawTargets === undefined
            ? selectedPlatforms
            : rawTargets;

        if (!Array.isArray(targets)) {
            throw new CampaignRequestValidationError(
                `creativeAssetReferences[${index}].intendedPlatforms must be an array.`,
            );
        }

        const intendedPlatforms: AdvertisingProvider[] = [];
        for (const target of targets) {
            if (
                target !== "googleAds" &&
                target !== "metaAds"
            ) {
                throw new CampaignRequestValidationError(
                    `creativeAssetReferences[${index}] contains an unsupported platform.`,
                );
            }

            if (!selectedPlatforms.includes(target)) {
                throw new CampaignRequestValidationError(
                    `Asset ${assetId} targets ${target}, but that platform is not selected for this campaign.`,
                );
            }

            if (!intendedPlatforms.includes(target)) intendedPlatforms.push(target);
        }

        const campaignCreativeTarget = parseCampaignCreativeTarget(
            item.campaignCreativeTarget,
            intendedPlatforms,
            assetId,
        );

        if (campaignCreativeTarget) {
            campaignCreativeTargetsById.set(normalizedId, campaignCreativeTarget);
        }

        requestedIds.push(assetId);
        requestedPlatformsById.set(normalizedId, intendedPlatforms);
    }

    const ownedAssets = await AssetModel.find({
        ownerUserId: userId,
        _id: { $in: requestedIds },
    })
        .select("+storageKey")
        .lean()
        .exec();

    const assetsById = new Map(
        ownedAssets.map((asset) => [String(asset._id).toLowerCase(), asset]),
    );

    if (assetsById.size !== requestedIds.length) {
        // Do not disclose whether a missing ID belongs to another user.
        throw new CampaignRequestValidationError(
            "One or more selected assets are unavailable in your Asset Library. Refresh the library and select them again.",
        );
    }

    return requestedIds.map((requestedId) => {
        const asset = assetsById.get(requestedId.toLowerCase())!;
        const assetRecord = asset as unknown as Record<string, unknown>;
        const storageKey = typeof assetRecord.storageKey === "string"
            ? assetRecord.storageKey
            : null;
        const id = String(asset._id);
        const kind = String(assetRecord.kind ?? "");
        const isBinaryMedia = ["IMAGE", "VIDEO", "LOGO"].includes(kind);

        const providerAsset = isRecord(assetRecord.providerAsset)
            ? assetRecord.providerAsset
            : null;

        const providerMediaUrl = providerAsset &&
            typeof providerAsset.mediaUrl === "string"
            ? providerAsset.mediaUrl
            : null;

        return {
            assetId: id,
            name: String(assetRecord.name ?? "Campaign asset"),
            kind,
            source: String(assetRecord.origin ?? "MANUAL"),
            // Never accept a source URL or storage URL supplied by the browser.
            sourceUrl: providerMediaUrl,
            contentUrl: storageKey ? `/api/assets/${id}/content` : null,
            storageReference: storageKey
                ? "ADSYNTRA_PRIVATE_STORAGE"
                : "ASSET_LIBRARY_RECORD",
            prompt: typeof assetRecord.prompt === "string" ? assetRecord.prompt : null,
            textContent: typeof assetRecord.textContent === "string"
                ? assetRecord.textContent
                : null,
            aspectRatio: typeof assetRecord.aspectRatio === "string"
                ? assetRecord.aspectRatio
                : null,
            intendedPlatforms: requestedPlatformsById.get(id.toLowerCase()) ?? selectedPlatforms,
            providerUploadRequired: Boolean(storageKey && isBinaryMedia),
            ...(campaignCreativeTargetsById.has(id.toLowerCase())
                ? {
                    campaignCreativeTarget: campaignCreativeTargetsById.get(
                        id.toLowerCase(),
                    )!,
                }
                : {}),
            googlePack: assetRecord.googlePack ?? null,
            providerAsset,
        };
    });
}

const GOOGLE_DISPLAY_CAMPAIGN_CREATIVE_CAPABILITY =
    "google-display-responsive-display";

const GOOGLE_DISPLAY_IMAGE_REQUIREMENT_ROLES = {
    "google-display-landscape-images": "LANDSCAPE",
    "google-display-square-images": "SQUARE",
} as const;

type GoogleDisplayImageRole = "LANDSCAPE" | "SQUARE";

type GoogleDisplayCampaignImageReference = ResolvedCampaignAssetReference & {
    campaignCreativeTarget: CampaignCreativeTargetReference;
};

function getGoogleDisplayCampaignImageReferences(
    references: ResolvedCampaignAssetReference[],
): {
    landscape: GoogleDisplayCampaignImageReference[];
    square: GoogleDisplayCampaignImageReference[];
} {
    const landscape: GoogleDisplayCampaignImageReference[] = [];
    const square: GoogleDisplayCampaignImageReference[] = [];
    const seenIndexes = new Set<string>();

    const displayReferences = references.filter((reference) => {
        const target = reference.campaignCreativeTarget;
        return (
            target?.platform === "googleAds" &&
            target.capabilityId === GOOGLE_DISPLAY_CAMPAIGN_CREATIVE_CAPABILITY
        );
    });

    for (const reference of displayReferences) {
        const target = reference.campaignCreativeTarget!;
        const expectedRole =
            GOOGLE_DISPLAY_IMAGE_REQUIREMENT_ROLES[
            target.requirementId as keyof typeof GOOGLE_DISPLAY_IMAGE_REQUIREMENT_ROLES
            ];

        if (!expectedRole) {
            throw new CampaignRequestValidationError(
                `Google Display campaign asset ${reference.assetId} has an unsupported image requirement: ${target.requirementId}.`,
            );
        }


        // The requirement ID is the authoritative mapping from the Creative
        // Studio request to the Google Ads landscape/square image field.

        if (reference.kind !== "IMAGE") {
            throw new CampaignRequestValidationError(
                `Google Display requirement ${target.requirementId} only accepts IMAGE assets.`,
            );
        }

        if (
            !reference.providerUploadRequired ||
            reference.storageReference !== "ADSYNTRA_PRIVATE_STORAGE" ||
            !reference.contentUrl
        ) {
            throw new CampaignRequestValidationError(
                `Google Display campaign asset ${reference.assetId} must be stored in the private AdSyntra Asset Library before provider upload.`,
            );
        }

        // Validate pixel dimensions from the actual binary after reading it.
        // Do not trust a stored aspectRatio label here: it is display metadata.

        const indexKey = `${expectedRole}:${target.assetIndex}`;
        if (seenIndexes.has(indexKey)) {
            throw new CampaignRequestValidationError(
                `Google Display ${expectedRole.toLowerCase()} asset index ${target.assetIndex} is duplicated.`,
            );
        }
        seenIndexes.add(indexKey);

        if (expectedRole === "LANDSCAPE") {
            landscape.push({ ...reference, campaignCreativeTarget: target });
        } else {
            square.push({ ...reference, campaignCreativeTarget: target });
        }
    }

    const byAssetIndex = (
        left: GoogleDisplayCampaignImageReference,
        right: GoogleDisplayCampaignImageReference,
    ) =>
        left.campaignCreativeTarget.assetIndex -
        right.campaignCreativeTarget.assetIndex;

    landscape.sort(byAssetIndex);
    square.sort(byAssetIndex);

    return { landscape, square };
}

const GOOGLE_DEMAND_GEN_CREATIVE_CAPABILITY =
    "google-demand-gen-single-image";
const GOOGLE_DEMAND_GEN_CAROUSEL_CAPABILITY =
    "google-demand-gen-carousel";

type GoogleDemandGenImageRole =
    | "LANDSCAPE"
    | "SQUARE"
    | "PORTRAIT"
    | "TALL_PORTRAIT"
    | "CAROUSEL_CARD";

type GoogleDemandGenImageCampaignReference = ResolvedCampaignAssetReference & {
    campaignCreativeTarget: CampaignCreativeTargetReference;
    role: GoogleDemandGenImageRole;
};

function getGoogleDemandGenCampaignImageReferences(
    references: ResolvedCampaignAssetReference[],
): GoogleDemandGenImageCampaignReference[] {
    const demandGenReferences: GoogleDemandGenImageCampaignReference[] = [];
    const seenIndexes = new Set<string>();

    for (const reference of references) {
        const target = reference.campaignCreativeTarget;
        if (
            target?.platform !== "googleAds" ||
            ![
                GOOGLE_DEMAND_GEN_CREATIVE_CAPABILITY,
                GOOGLE_DEMAND_GEN_CAROUSEL_CAPABILITY,
            ].includes(target.capabilityId)
        ) {
            continue;
        }
        let role: GoogleDemandGenImageRole;
        if (target.requirementId === "google-demand-gen-landscape-images") {
            role = "LANDSCAPE";
        } else if (target.requirementId === "google-demand-gen-square-images") {
            role = "SQUARE";
        } else if (target.requirementId === "google-demand-gen-portrait-images") {
            role = "PORTRAIT";
        } else if (target.requirementId === "google-demand-gen-tall-portrait-images") {
            role = "TALL_PORTRAIT";
        } else if (target.requirementId === "google-demand-gen-carousel-card-images") {
            role = "CAROUSEL_CARD";
        } else {
            throw new CampaignRequestValidationError(
                `Google Demand Gen asset ${reference.assetId} has an unsupported image requirement: ${target.requirementId}.`,
            );
        }
        if (reference.kind !== "IMAGE") {
            throw new CampaignRequestValidationError(
                `Google Demand Gen ${role.toLowerCase()} assets must be IMAGE resources.`,
            );
        }
        if (
            !reference.providerUploadRequired ||
            reference.storageReference !== "ADSYNTRA_PRIVATE_STORAGE" ||
            !reference.contentUrl
        ) {
            throw new CampaignRequestValidationError(
                `Google Demand Gen asset ${reference.assetId} must be stored privately in the Asset Library before provider upload.`,
            );
        }
        const indexKey = `${role}:${target.assetIndex}`;
        if (seenIndexes.has(indexKey)) {
            throw new CampaignRequestValidationError(
                `Google Demand Gen ${role.toLowerCase()} asset index ${target.assetIndex} is duplicated.`,
            );
        }
        seenIndexes.add(indexKey);
        demandGenReferences.push({ ...reference, campaignCreativeTarget: target, role });
    }

    return demandGenReferences.sort(
        (left, right) =>
            left.campaignCreativeTarget.assetIndex -
            right.campaignCreativeTarget.assetIndex,
    );
}

const GOOGLE_PMAX_CAMPAIGN_CREATIVE_CAPABILITY =
    "google-performance-max-asset-group";

const GOOGLE_PMAX_IMAGE_REQUIREMENTS = {
    "google-pmax-logo-images": {
        fieldType: "LOGO",
        kind: "LOGO",
    },
    "google-pmax-landscape-images": {
        fieldType: "MARKETING_IMAGE",
        kind: "IMAGE",
    },
    "google-pmax-square-images": {
        fieldType: "SQUARE_MARKETING_IMAGE",
        kind: "IMAGE",
    },
    "google-pmax-portrait-images": {
        fieldType: "PORTRAIT_MARKETING_IMAGE",
        kind: "IMAGE",
    },
    "google-pmax-landscape-logo-images": {
        fieldType: "LANDSCAPE_LOGO",
        kind: "LOGO",
    },
} as const;

type GooglePmaxImageFieldType =
    (typeof GOOGLE_PMAX_IMAGE_REQUIREMENTS)[keyof typeof GOOGLE_PMAX_IMAGE_REQUIREMENTS]["fieldType"];

type GooglePmaxImageCampaignReference = ResolvedCampaignAssetReference & {
    campaignCreativeTarget: CampaignCreativeTargetReference;
    fieldType: GooglePmaxImageFieldType;
};

function getGooglePmaxCampaignImageReferences(
    references: ResolvedCampaignAssetReference[],
): GooglePmaxImageCampaignReference[] {
    const pmaxReferences: GooglePmaxImageCampaignReference[] = [];
    const seenIndexes = new Set<string>();

    for (const reference of references) {
        const target = reference.campaignCreativeTarget;
        if (
            target?.platform !== "googleAds" ||
            target.capabilityId !== GOOGLE_PMAX_CAMPAIGN_CREATIVE_CAPABILITY
        ) {
            continue;
        }

        const requirement =
            GOOGLE_PMAX_IMAGE_REQUIREMENTS[
            target.requirementId as keyof typeof GOOGLE_PMAX_IMAGE_REQUIREMENTS
            ];

        if (!requirement) {
            throw new CampaignRequestValidationError(
                `Google Performance Max asset ${reference.assetId} has an unsupported image requirement: ${target.requirementId}.`,
            );
        }

        const allowedKinds = requirement.kind === "LOGO"
            ? ["IMAGE", "LOGO"]
            : ["IMAGE"];

        if (!allowedKinds.includes(reference.kind)) {
            throw new CampaignRequestValidationError(
                `Google Performance Max requirement ${target.requirementId} does not accept ${reference.kind} assets.`,
            );
        }

        if (
            !reference.providerUploadRequired ||
            reference.storageReference !== "ADSYNTRA_PRIVATE_STORAGE" ||
            !reference.contentUrl
        ) {
            throw new CampaignRequestValidationError(
                `Google Performance Max asset ${reference.assetId} must be stored in the private AdSyntra Asset Library before provider upload.`,
            );
        }

        const indexKey = `${requirement.fieldType}:${target.assetIndex}`;
        if (seenIndexes.has(indexKey)) {
            throw new CampaignRequestValidationError(
                `Google Performance Max ${requirement.fieldType} asset index ${target.assetIndex} is duplicated.`,
            );
        }
        seenIndexes.add(indexKey);
        pmaxReferences.push({
            ...reference,
            fieldType: requirement.fieldType,
        });
    }

    return pmaxReferences.sort(
        (left, right) => left.fieldType.localeCompare(right.fieldType) ||
            left.campaignCreativeTarget.assetIndex - right.campaignCreativeTarget.assetIndex,
    );
}

interface GooglePmaxImageNormalizationResult {
    buffer: Buffer;
    fileName: string;
    mimeType: "image/jpeg" | "image/png";
    width: number;
    height: number;
    sourceWidth: number;
    sourceHeight: number;
}

/**
 * Create a Google-specific derivative without modifying the private Asset Library
 * original. Marketing images use a provider crop; brand marks use contain so the
 * logo itself is not clipped.
 */
async function normalizeGooglePmaxImage(
    file: { buffer: Buffer; fileName: string },
    fieldType: GooglePmaxImageFieldType,
): Promise<GooglePmaxImageNormalizationResult> {
    const targetByFieldType: Record<GooglePmaxImageFieldType, {
        width: number;
        height: number;
        minWidth: number;
        minHeight: number;
        isBrandMark: boolean;
    }> = {
        MARKETING_IMAGE: { width: 1200, height: 628, minWidth: 600, minHeight: 314, isBrandMark: false },
        SQUARE_MARKETING_IMAGE: { width: 1200, height: 1200, minWidth: 300, minHeight: 300, isBrandMark: false },
        PORTRAIT_MARKETING_IMAGE: { width: 960, height: 1200, minWidth: 480, minHeight: 600, isBrandMark: false },
        LOGO: { width: 1200, height: 1200, minWidth: 128, minHeight: 128, isBrandMark: true },
        LANDSCAPE_LOGO: { width: 1200, height: 300, minWidth: 512, minHeight: 128, isBrandMark: true },
    };
    const target = targetByFieldType[fieldType];

    let metadata: SharpMetadata;
    try {
        metadata = await sharp(file.buffer, {
            animated: false,
            failOn: "error",
            limitInputPixels: 80_000_000,
        }).metadata();
    } catch {
        throw new CampaignRequestValidationError(
            `The selected ${fieldType} image is not a valid readable image.`,
        );
    }

    if (
        !metadata.width ||
        !metadata.height ||
        !["jpeg", "png", "webp", "gif"].includes(metadata.format ?? "")
    ) {
        throw new CampaignRequestValidationError(
            `The selected ${fieldType} image must be a valid JPEG, PNG, WebP or GIF file.`,
        );
    }

    const swapsDimensions = [5, 6, 7, 8].includes(metadata.orientation ?? 1);
    const sourceWidth = swapsDimensions ? metadata.height! : metadata.width;
    const sourceHeight = swapsDimensions ? metadata.width! : metadata.height;

    if (target.isBrandMark) {
        if (sourceWidth < target.minWidth || sourceHeight < target.minHeight) {
            throw new CampaignRequestValidationError(
                `The selected ${fieldType} is too small. Google requires at least ${target.minWidth}x${target.minHeight} source pixels; this file is ${sourceWidth}x${sourceHeight}.`,
            );
        }
    } else {
        const targetRatio = target.width / target.height;
        const cropWidth = Math.min(sourceWidth, sourceHeight * targetRatio);
        const cropHeight = Math.min(sourceHeight, sourceWidth / targetRatio);
        if (cropWidth < target.minWidth || cropHeight < target.minHeight) {
            throw new CampaignRequestValidationError(
                `The selected ${fieldType} is too small after cropping. Google requires at least ${target.minWidth}x${target.minHeight} retained pixels; this file is ${sourceWidth}x${sourceHeight}.`,
            );
        }
    }

    const baseName = file.fileName.replace(/\.[^/.]+$/, "") || "pmax-image";
    const extension = target.isBrandMark ? "png" : "jpg";
    const outputFileName = `${baseName}-${fieldType.toLowerCase()}-google.${extension}`;
    const pipeline = sharp(file.buffer, {
        animated: false,
        failOn: "error",
        limitInputPixels: 80_000_000,
    })
        .rotate()
        .resize(target.width, target.height, {
            fit: target.isBrandMark ? "contain" : "cover",
            position: target.isBrandMark ? "centre" : sharp.strategy.attention,
            ...(target.isBrandMark
                ? { background: { r: 0, g: 0, b: 0, alpha: 0 } }
                : {}),
        });

    const output = target.isBrandMark
        ? await pipeline.png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer()
        : await pipeline.jpeg({ quality: 88, mozjpeg: true }).toBuffer();

    if (!output.length || output.length > 5 * 1024 * 1024) {
        throw new CampaignRequestValidationError(
            `The normalized ${fieldType} exceeds Google's 5 MB image asset upload limit.`,
        );
    }

    return {
        buffer: output,
        fileName: outputFileName,
        mimeType: target.isBrandMark ? "image/png" : "image/jpeg",
        width: target.width,
        height: target.height,
        sourceWidth,
        sourceHeight,
    };
}

function readPmaxStringArray(value: unknown, fieldName: string): string[] {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
        throw new CampaignRequestValidationError(`${fieldName} must be an array of strings.`);
    }
    return value.map((item) => item.trim()).filter(Boolean);
}

function readGoogleProximityTargets(value: unknown): GoogleAdsProximityTargetInput[] {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value) || value.length > 1000) {
        throw new CampaignRequestValidationError(
            "Google Ads proximities must be an array containing no more than 1000 entries.",
        );
    }

    return value.map((rawTarget, index) => {
        if (!isRecord(rawTarget)) {
            throw new CampaignRequestValidationError(
                `Google Ads proximities[${index}] must be an object.`,
            );
        }
        if (rawTarget.negative !== undefined) {
            throw new CampaignRequestValidationError(
                "Google Ads proximity targets cannot be excluded. Use a regular location exclusion instead.",
            );
        }
        if (!isRecord(rawTarget.address)) {
            throw new CampaignRequestValidationError(
                `Google Ads proximities[${index}].address must be an object.`,
            );
        }

        const address = rawTarget.address;
        const readAddressField = (field: string, required = false): string | undefined => {
            const fieldValue = address[field];
            if (fieldValue === undefined || fieldValue === null || fieldValue === "") {
                if (required) {
                    throw new CampaignRequestValidationError(
                        `Google Ads proximities[${index}].address.${field} is required.`,
                    );
                }
                return undefined;
            }
            if (typeof fieldValue !== "string" || !fieldValue.trim()) {
                throw new CampaignRequestValidationError(
                    `Google Ads proximities[${index}].address.${field} must be a non-empty string.`,
                );
            }
            return fieldValue.trim();
        };

        const cityName = readAddressField("cityName", true)!;
        const countryCode = readAddressField("countryCode", true)!.toUpperCase();
        const streetAddress = readAddressField("streetAddress");
        const streetAddress2 = readAddressField("streetAddress2");
        const provinceName = readAddressField("provinceName");
        const provinceCode = readAddressField("provinceCode")?.toUpperCase();
        const postalCode = readAddressField("postalCode");

        if (!/^[A-Z]{2}$/.test(countryCode)) {
            throw new CampaignRequestValidationError(
                `Google Ads proximities[${index}].address.countryCode must be a two-letter ISO country code.`,
            );
        }
        if (!streetAddress && !postalCode) {
            throw new CampaignRequestValidationError(
                `Google Ads proximities[${index}] requires a streetAddress or postalCode.`,
            );
        }

        const radius = rawTarget.radius;
        if (typeof radius !== "number" || !Number.isFinite(radius) || radius <= 0) {
            throw new CampaignRequestValidationError(
                `Google Ads proximities[${index}].radius must be a positive number.`,
            );
        }
        const radiusUnits = rawTarget.radiusUnits;
        if (radiusUnits !== "KILOMETERS" && radiusUnits !== "MILES") {
            throw new CampaignRequestValidationError(
                `Google Ads proximities[${index}].radiusUnits must be KILOMETERS or MILES.`,
            );
        }
        const isBelowMinimumRadius = radiusUnits === "MILES"
            ? radius < 1 / 1.609344
            : radius < 1;
        if (isBelowMinimumRadius) {
            throw new CampaignRequestValidationError(
                `Google Ads proximities[${index}].radius must be at least 1 km (or the equivalent in miles).`,
            );
        }

        return {
            address: {
                ...(streetAddress ? { streetAddress } : {}),
                ...(streetAddress2 ? { streetAddress2 } : {}),
                cityName,
                ...(provinceName ? { provinceName } : {}),
                ...(provinceCode ? { provinceCode } : {}),
                ...(postalCode ? { postalCode } : {}),
                countryCode,
            },
            radius,
            radiusUnits,
        };
    });
}

function normalizePmaxDate(value: unknown, fieldName: string): string | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    if (typeof value !== "string") {
        throw new CampaignRequestValidationError(`${fieldName} must be a calendar date string.`);
    }
    const raw = value.trim();
    const normalized = /^\d{8}$/.test(raw)
        ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`
        : /^\d{4}-\d{2}-\d{2}$/.test(raw)
            ? raw
            : null;
    if (!normalized) {
        throw new CampaignRequestValidationError(`${fieldName} must use YYYY-MM-DD or YYYYMMDD format.`);
    }
    const parsed = new Date(`${normalized}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== normalized) {
        throw new CampaignRequestValidationError(`${fieldName} must be a real calendar date.`);
    }
    return normalized;
}

function readPmaxNegativeKeywords(value: unknown): Array<{
    text: string;
    matchType: "BROAD" | "PHRASE" | "EXACT";
}> {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) {
        throw new CampaignRequestValidationError("Performance Max negativeKeywords must be an array.");
    }
    return value.map((entry, index) => {
        if (!isRecord(entry) || typeof entry.text !== "string" || !entry.text.trim()) {
            throw new CampaignRequestValidationError(`Performance Max negative keyword ${index + 1} is invalid.`);
        }
        const matchType = String(entry.matchType ?? "BROAD").toUpperCase();
        if (!["BROAD", "PHRASE", "EXACT"].includes(matchType)) {
            throw new CampaignRequestValidationError(`Performance Max negative keyword ${index + 1} has an unsupported match type.`);
        }
        return {
            text: entry.text.trim(),
            matchType: matchType as "BROAD" | "PHRASE" | "EXACT",
        };
    });
}

function readGoogleAdsImageAssetResourceNames(
    value: unknown,
    fieldName: string,
): string[] {
    if (value === undefined || value === null) return [];

    if (
        !Array.isArray(value) ||
        !value.every(
            (resourceName) =>
                typeof resourceName === "string" && resourceName.trim().length > 0,
        )
    ) {
        throw new CampaignRequestValidationError(
            `${fieldName} must be an array of Google Ads Asset resource names.`,
        );
    }

    return value.map((resourceName: string) => resourceName.trim());
}

function validateGoogleAdsImageAssetResourceNames(
    customerId: string,
    resourceNames: string[],
    fieldName: string,
): void {
    const prefix = `customers/${customerId}/assets/`;

    for (const resourceName of resourceNames) {
        const assetId = resourceName.startsWith(prefix)
            ? resourceName.slice(prefix.length)
            : "";

        if (!/^\d+$/.test(assetId)) {
            throw new CampaignRequestValidationError(
                `${fieldName} contains an invalid Google Ads Asset resource name or an asset from another account.`,
            );
        }
    }
}

function requireConfigObject(
    value: unknown,
    fieldName: string,
): Record<string, unknown> {
    if (!isRecord(value)) {
        throw new CampaignRequestValidationError(
            `${fieldName} must be an object.`,
        );
    }

    return value;
}

function getConfigValue(
    source: Record<string, unknown>,
    ...keys: string[]
): unknown {
    for (const key of keys) {
        if (
            source[key] !== undefined &&
            source[key] !== null
        ) {
            return source[key];
        }
    }

    return undefined;
}

function requireConfigString(
    source: Record<string, unknown>,
    keys: string[],
    fieldName: string,
): string {
    const value = getConfigValue(source, ...keys);

    if (typeof value !== "string" || !value.trim()) {
        throw new CampaignRequestValidationError(
            `${fieldName} is required.`,
        );
    }

    return value.trim();
}

function optionalConfigString(
    source: Record<string, unknown>,
    keys: string[],
    fieldName: string,
): string | undefined {
    const value = getConfigValue(source, ...keys);

    if (value === undefined || value === null || value === "") {
        return undefined;
    }

    if (typeof value !== "string") {
        throw new CampaignRequestValidationError(
            `${fieldName} must be a string.`,
        );
    }

    return value.trim() || undefined;
}

function optionalConfigNumber(
    source: Record<string, unknown>,
    keys: string[],
    fieldName: string,
): number | undefined {
    const value = getConfigValue(source, ...keys);

    if (value === undefined || value === null || value === "") {
        return undefined;
    }

    const numberValue =
        typeof value === "number" ? value : Number(value);

    if (!Number.isFinite(numberValue)) {
        throw new CampaignRequestValidationError(
            `${fieldName} must be a valid number.`,
        );
    }

    return numberValue;
}
type ResolvedMetaMessagingDestination = {
    type: "MESSENGER" | "INSTAGRAM_DIRECT" | "WHATSAPP";
    id: string;
    pageId: string;
    whatsappNumber?: string | null;
};

type MetaAppStorePlatform = "ANDROID" | "IOS";

function resolveMetaAppStoreListingForRequest(
    rawUrl: unknown,
    rawPlatform: unknown,
): { platform: MetaAppStorePlatform; url: string; storeListingId: string } {
    const platform = typeof rawPlatform === "string"
        ? rawPlatform.trim().toUpperCase()
        : "";
    if (platform !== "ANDROID" && platform !== "IOS") {
        throw new CampaignRequestValidationError(
            "Choose Android (Google Play) or iOS (Apple App Store) for the Meta App store listing.",
        );
    }

    if (typeof rawUrl !== "string" || !rawUrl.trim()) {
        throw new CampaignRequestValidationError(
            "A public App Store or Google Play listing URL is required for the selected Meta application.",
        );
    }

    let url: URL;
    try {
        url = new URL(rawUrl.trim());
    } catch {
        throw new CampaignRequestValidationError(
            "Enter a valid public App Store or Google Play listing URL.",
        );
    }

    if (url.protocol !== "https:" || url.username || url.password) {
        throw new CampaignRequestValidationError(
            "The Meta App store listing must be a public HTTPS URL without embedded credentials.",
        );
    }

    const hostname = url.hostname.toLowerCase();
    let storeListingId = "";

    if (platform === "ANDROID") {
        if (
            (hostname !== "play.google.com" && hostname !== "www.play.google.com") ||
            url.pathname.replace(/\/$/, "") !== "/store/apps/details"
        ) {
            throw new CampaignRequestValidationError(
                "Android apps require a Google Play app details URL from play.google.com.",
            );
        }
        storeListingId = url.searchParams.get("id")?.trim() ?? "";
        if (!/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(storeListingId)) {
            throw new CampaignRequestValidationError(
                "The Google Play URL must contain a valid Android package name in its id parameter.",
            );
        }
    } else {
        if (
            hostname !== "apps.apple.com" &&
            hostname !== "www.apps.apple.com" &&
            hostname !== "itunes.apple.com"
        ) {
            throw new CampaignRequestValidationError(
                "iOS apps require an Apple App Store listing URL from apps.apple.com.",
            );
        }
        const match = url.pathname.match(/(?:^|\/)id(\d+)(?:\/|$)/i);
        storeListingId = match?.[1] ?? "";
        if (!/^\d{6,}$/.test(storeListingId)) {
            throw new CampaignRequestValidationError(
                "The Apple App Store URL must contain its numeric app ID, for example /id1234567890.",
            );
        }
    }

    url.hash = "";
    return { platform, url: url.toString(), storeListingId };
}

async function revalidateMetaAdvertisableApplicationForAccount(
    userId: string,
    accountId: string,
    applicationId: string,
): Promise<void> {
    let result: Awaited<ReturnType<typeof listMetaAdvertisableApplications>>;
    try {
        result = await listMetaAdvertisableApplications(
            userId,
            accountId,
            undefined,
            applicationId,
        );
    } catch (error) {
        throw new CampaignRequestValidationError(
            error instanceof Error
                ? `Unable to revalidate the selected Meta application for this Ad Account: ${getErrorMessage(error)}`
                : "Unable to revalidate the selected Meta application for this Ad Account.",
        );
    }

    if (!(result.applications ?? []).some((application) => application.id === applicationId)) {
        throw new CampaignRequestValidationError(
            "The selected Meta application is not advertisable from the currently selected Ad Account. Refresh the application list and select an available app.",
        );
    }
}

async function resolveMetaMessagingDestinationForCreative(
    userId: string,
    creativeConfig: Record<string, unknown>,
): Promise<ResolvedMetaMessagingDestination> {
    const rawDestination = getConfigValue(creativeConfig, "destination");
    const destinationConfig = isRecord(rawDestination) ? rawDestination : {};
    const destinationType = String(getConfigValue(destinationConfig, "type") ?? "").trim().toUpperCase();
    if (destinationType !== "MESSAGING") {
        throw new CampaignRequestValidationError("A Meta messaging destination is required.");
    }

    const messagingType = String(getConfigValue(destinationConfig, "messagingType", "messaging_type") ?? "").trim().toUpperCase();
    if (!["MESSENGER", "INSTAGRAM_DIRECT", "WHATSAPP"].includes(messagingType)) {
        throw new CampaignRequestValidationError("Choose Messenger, Instagram Direct or WhatsApp as the Meta messaging destination.");
    }

    const messagingDestinationId = optionalConfigString(destinationConfig, ["messagingDestinationId", "messaging_destination_id"], "Meta messaging identity");
    const pageId = requireConfigString(creativeConfig, ["pageId", "page_id"], "Meta Facebook Page ID");
    if (!messagingDestinationId) {
        throw new CampaignRequestValidationError("Select an available messaging identity connected to the selected Facebook Page.");
    }

    let discovery: Awaited<ReturnType<typeof listMetaMessagingDestinationsForPage>>;
    try {
        discovery = await listMetaMessagingDestinationsForPage(userId, pageId);
    } catch (error) {
        throw new CampaignRequestValidationError(getErrorMessage(error));
    }

    const selected = discovery.destinations.find((destination) =>
        destination.type === messagingType &&
        destination.id === messagingDestinationId &&
        destination.pageId === pageId &&
        destination.isAvailable,
    );
    if (!selected) {
        throw new CampaignRequestValidationError("The selected messaging identity is no longer available for this Facebook Page. Refresh the identity list and select it again.");
    }

    return {
        type: selected.type,
        id: selected.id,
        pageId: selected.pageId,
        whatsappNumber: selected.whatsappNumber ?? null,
    };
}

function buildMetaCampaignBundleInput(
    campaignName: string,
    websiteUrl: string | null,
    providerObjective: string,
    configuration: any,
    selectedMetaAdAccountId: string,
    execution: {
        validateOnly: boolean;
        confirm: boolean;
        metaValidateCampaign: boolean;
    },
    uploadedMetaImageHash?: string,
    uploadedMetaVideo?: { videoId: string; thumbnailUrl: string },
    uploadedMetaCarouselCards?: Array<{
        imageHash: string;
        linkUrl: string;
        headline: string;
        description?: string;
    }>,
    resolvedMessagingDestination?: ResolvedMetaMessagingDestination,
    resolvedMetaAppDestination?: {
        applicationId: string;
        platform: MetaAppStorePlatform;
        url: string;
        storeListingId: string;
    },
    resolvedMetaCatalogDestination?: {
        catalogId: string;
        productSetId: string;
    },
): any {
    const campaignConfig = requireConfigObject(
        configuration.campaign,
        "Meta Campaign configuration",
    );

    const adSetConfig: any = requireConfigObject(
        configuration.adSet,
        "Meta Ad Set configuration",
    );

    const adConfig: any = requireConfigObject(
        configuration.ad,
        "Meta Ad configuration",
    );

    // Support both a separate creative object and the existing
    // ad.creativeDraft builder structure.
    const rawCreative = getConfigValue(
        configuration,
        "creative",
    ) ?? adConfig.creativeDraft;

    const creativeConfig = requireConfigObject(
        rawCreative,
        "Meta Creative configuration",
    );

    // Current execution supports Single Image and Single Video for Website,
    // Page-owned Instant Form, messaging and App Install destinations.
    const creativeFormat = String(
        getConfigValue(creativeConfig, "format", "creativeFormat") ?? "SINGLE_IMAGE",
    ).trim().toUpperCase();
    if (!["SINGLE_IMAGE", "SINGLE_VIDEO", "CAROUSEL", "CATALOG_TEMPLATE"].includes(creativeFormat)) {
        throw new CampaignRequestValidationError(
            "Meta creative format must be SINGLE_IMAGE, SINGLE_VIDEO, CAROUSEL or CATALOG_TEMPLATE.",
        );
    }
    if (creativeFormat === "CATALOG_TEMPLATE" && !resolvedMetaCatalogDestination) {
        throw new CampaignRequestValidationError("A verified Meta Catalog and Product Set are required for a Catalog Template creative.");
    }
    if (creativeFormat !== "CATALOG_TEMPLATE" && resolvedMetaCatalogDestination) {
        throw new CampaignRequestValidationError("A Meta Catalog destination cannot be combined with a standard image or video creative.");
    }

    const creativeDestination = getConfigValue(creativeConfig, "destination");
    const creativeDestinationConfig = isRecord(creativeDestination)
        ? creativeDestination
        : {};
    const creativeDestinationType = String(
        getConfigValue(creativeDestinationConfig, "type") ?? "WEBSITE",
    ).trim().toUpperCase();
    if (!["WEBSITE", "INSTANT_FORM", "MESSAGING", "APP"].includes(creativeDestinationType)) {
        throw new CampaignRequestValidationError(
            "This Meta execution slice supports WEBSITE, INSTANT_FORM, MESSAGING and APP destinations.",
        );
    }
    if (creativeDestinationType === "APP" && !resolvedMetaAppDestination) {
        throw new CampaignRequestValidationError(
            "Select an advertisable Meta App and validate its Google Play or Apple App Store listing before creating an App Install campaign.",
        );
    }

    const instantFormId = creativeDestinationType === "INSTANT_FORM"
        ? optionalConfigString(
            creativeDestinationConfig,
            ["instantFormId", "instant_form_id"],
            "Meta Instant Form ID",
        )
        : undefined;
    if (
        creativeDestinationType === "INSTANT_FORM" &&
        (!instantFormId || !/^\d+$/.test(instantFormId))
    ) {
        throw new CampaignRequestValidationError(
            "Select a valid existing Instant Form belonging to the selected Facebook Page.",
        );
    }

    const creativePageId = requireConfigString(creativeConfig, ["pageId", "page_id"], "Meta Facebook Page ID");
    const messagingDestinationType = creativeDestinationType === "MESSAGING" ? resolvedMessagingDestination?.type : undefined;
    if (creativeDestinationType === "MESSAGING" && !resolvedMessagingDestination) {
        throw new CampaignRequestValidationError("The selected Meta messaging identity must be revalidated against the selected Page before campaign creation.");
    }

    // Campaign objective
    const objective = (
        getConfigValue(campaignConfig, "objective") ??
        providerObjective
    );

    if (
        typeof objective !== "string" ||
        !objective.trim()
    ) {
        throw new CampaignRequestValidationError(
            "Meta campaign objective is required.",
        );
    }

    if (creativeFormat === "CATALOG_TEMPLATE") {
        const normalizedObjective = objective.trim().toUpperCase();
        const optimizationGoal = String(getConfigValue(adSetConfig, "optimization_goal", "optimizationGoal") ?? "").trim().toUpperCase();
        const billingEvent = String(getConfigValue(adSetConfig, "billing_event", "billingEvent") ?? "").trim().toUpperCase();
        const placementValue = getConfigValue(adSetConfig, "placements");
        const placementConfig = isRecord(placementValue) ? placementValue : {};
        const placementMode = String(getConfigValue(placementConfig, "mode") ?? "").trim().toUpperCase();
        const catalogConfig = isRecord(configuration.catalog) ? configuration.catalog : {};
        const submittedCatalogId = optionalConfigString(catalogConfig, ["catalogId", "catalog_id"], "Meta Product Catalog ID");
        const submittedProductSetId = optionalConfigString(catalogConfig, ["productSetId", "product_set_id"], "Meta Product Set ID");
        const campaignPromotedValue = getConfigValue(campaignConfig, "promoted_object", "promotedObject");
        const campaignPromoted = isRecord(campaignPromotedValue) ? campaignPromotedValue : {};
        const adSetPromotedValue = getConfigValue(adSetConfig, "promoted_object", "promotedObject");
        const adSetPromoted = isRecord(adSetPromotedValue) ? adSetPromotedValue : {};
        const campaignCatalogId = optionalConfigString(campaignPromoted, ["product_catalog_id", "productCatalogId"], "Meta Campaign Product Catalog ID");
        const adSetProductSetId = optionalConfigString(adSetPromoted, ["product_set_id", "productSetId"], "Meta Ad Set Product Set ID");
        const adSetEvent = optionalConfigString(adSetPromoted, ["custom_event_type", "customEventType"], "Meta Catalog custom event");
        const creativeProductSetId = optionalConfigString(creativeConfig, ["productSetId", "product_set_id"], "Meta Creative Product Set ID");
        if (normalizedObjective !== "OUTCOME_SALES" || optimizationGoal !== "LINK_CLICKS") {
            throw new CampaignRequestValidationError("Meta Catalog Dynamic Product Ads require OUTCOME_SALES and LINK_CLICKS optimization.");
        }
        const catalogBillingCapabilities = getMetaAdsBillingCapabilities({
            adAccountId: selectedMetaAdAccountId,
            campaignObjective: normalizedObjective,
            optimizationGoal,
        });
        if (!catalogBillingCapabilities.supportedBillingEvents.includes(billingEvent)) {
            throw new CampaignRequestValidationError(
                `Billing event ${billingEvent} is not supported for ${normalizedObjective} / ${optimizationGoal} on ${catalogBillingCapabilities.apiVersion}. Choose one of: ${catalogBillingCapabilities.supportedBillingEvents.join(", ")}.`,
            );
        }
        if (creativeDestinationType !== "WEBSITE" || placementMode !== "AUTOMATIC") {
            throw new CampaignRequestValidationError("The initial Meta Catalog Dynamic Product Ad workflow requires Website destination and Automatic placements.");
        }
        if (catalogConfig.enabled !== true || !submittedCatalogId || !/^\d+$/.test(submittedCatalogId) || submittedCatalogId !== resolvedMetaCatalogDestination!.catalogId) {
            throw new CampaignRequestValidationError("The submitted Meta Catalog selection is missing, invalid or inconsistent with the account-verified Catalog.");
        }
        if (!submittedProductSetId || !/^\d+$/.test(submittedProductSetId) || submittedProductSetId !== resolvedMetaCatalogDestination!.productSetId || campaignCatalogId !== resolvedMetaCatalogDestination!.catalogId || adSetProductSetId !== resolvedMetaCatalogDestination!.productSetId || creativeProductSetId !== resolvedMetaCatalogDestination!.productSetId || adSetEvent !== "PURCHASE") {
            throw new CampaignRequestValidationError("Campaign, Ad Set and Creative must use the same account-verified Catalog and Product Set, with PURCHASE as the Ad Set custom event.");
        }
    }

    if (creativeDestinationType === "INSTANT_FORM") {
        const optimizationGoal = String(getConfigValue(adSetConfig, "optimization_goal", "optimizationGoal") ?? "").trim().toUpperCase();
        if (objective.trim().toUpperCase() !== "OUTCOME_LEADS" || optimizationGoal !== "LEAD_GENERATION") {
            throw new CampaignRequestValidationError("Meta Instant Form ads require the Leads campaign objective and LEAD_GENERATION optimization goal.");
        }
    }
    if (creativeDestinationType === "MESSAGING") {
        const optimizationGoal = String(getConfigValue(adSetConfig, "optimization_goal", "optimizationGoal") ?? "").trim().toUpperCase();
        const billingEvent = String(getConfigValue(adSetConfig, "billing_event", "billingEvent") ?? "").trim().toUpperCase();
        const placementsValue = getConfigValue(adSetConfig, "placements");
        const placements = isRecord(placementsValue) ? placementsValue : {};
        const placementMode = String(getConfigValue(placements, "mode") ?? "").trim().toUpperCase();
        if (objective.trim().toUpperCase() !== "OUTCOME_ENGAGEMENT" || optimizationGoal !== "CONVERSATIONS" || billingEvent !== "IMPRESSIONS") {
            throw new CampaignRequestValidationError("Meta messaging ads currently require OUTCOME_ENGAGEMENT, CONVERSATIONS optimization and IMPRESSIONS billing.");
        }
        if (placementMode !== "AUTOMATIC") {
            throw new CampaignRequestValidationError("Meta messaging ads currently require Automatic placements. Destination-specific manual placement rules will be added separately.");
        }
        if (messagingDestinationType === "INSTAGRAM_DIRECT" && optionalConfigString(creativeConfig, ["instagramActorId", "instagram_actor_id"], "Meta Instagram Actor ID") !== resolvedMessagingDestination?.id) {
            throw new CampaignRequestValidationError("Instagram Direct requires the Instagram professional account selected for the Facebook Page.");
        }
    }
    if (creativeDestinationType === "APP") {
        const optimizationGoal = String(getConfigValue(adSetConfig, "optimization_goal", "optimizationGoal") ?? "").trim().toUpperCase();
        const billingEvent = String(getConfigValue(adSetConfig, "billing_event", "billingEvent") ?? "").trim().toUpperCase();
        const placementsValue = getConfigValue(adSetConfig, "placements");
        const placements = isRecord(placementsValue) ? placementsValue : {};
        const placementMode = String(getConfigValue(placements, "mode") ?? "AUTOMATIC").trim().toUpperCase();
        if (objective.trim().toUpperCase() !== "OUTCOME_APP_PROMOTION" || optimizationGoal !== "APP_INSTALLS" || billingEvent !== "IMPRESSIONS") {
            throw new CampaignRequestValidationError("Meta App Install campaigns require OUTCOME_APP_PROMOTION, APP_INSTALLS optimization and IMPRESSIONS billing.");
        }
        if (placementMode !== "AUTOMATIC") {
            throw new CampaignRequestValidationError("The initial Meta App Install workflow requires Automatic placements.");
        }
        const submittedPromotedObjectValue = getConfigValue(adSetConfig, "promoted_object", "promotedObject");
        const submittedPromotedObject = isRecord(submittedPromotedObjectValue) ? submittedPromotedObjectValue : {};
        const submittedApplicationId = optionalConfigString(submittedPromotedObject, ["application_id", "applicationId"], "Meta promoted application ID");
        const submittedStoreUrl = optionalConfigString(submittedPromotedObject, ["object_store_url", "objectStoreUrl"], "Meta promoted application store URL");
        if (submittedApplicationId !== resolvedMetaAppDestination!.applicationId || submittedStoreUrl !== resolvedMetaAppDestination!.url) {
            throw new CampaignRequestValidationError("The App Install Ad Set must use the same selected Meta App ID and normalized store listing URL as the creative destination.");
        }
    }

    // Budget level
    const rawBudgetLevel =
        getConfigValue(campaignConfig, "budgetLevel") ??
        "CAMPAIGN";

    if (
        rawBudgetLevel !== "CAMPAIGN" &&
        rawBudgetLevel !== "AD_SET"
    ) {
        throw new CampaignRequestValidationError(
            "Meta budgetLevel must be CAMPAIGN or AD_SET.",
        );
    }

    const budgetLevel = rawBudgetLevel;
    const requestedAdSetBudgetLevel =
        getConfigValue(adSetConfig, "budgetLevel");

    if (
        requestedAdSetBudgetLevel !== undefined &&
        requestedAdSetBudgetLevel !== budgetLevel
    ) {
        throw new CampaignRequestValidationError(
            "Meta Campaign and Ad Set budget levels must match.",
        );
    }

    // Buying type
    const buyingType = (
        getConfigValue(
            campaignConfig,
            "buyingType",
            "buying_type",
        ) ?? "AUCTION"
    );

    // Special Ad Categories
    const rawCategories = getConfigValue(
        campaignConfig,
        "specialAdCategories",
        "special_ad_categories",
    ) ?? [];

    if (!Array.isArray(rawCategories)) {
        throw new CampaignRequestValidationError(
            "Meta specialAdCategories must be an array.",
        );
    }

    const specialAdCategories = rawCategories as string[];

    const rawSpecialAdCategoryCountries = getConfigValue(
        campaignConfig,
        "specialAdCategoryCountries",
        "special_ad_category_country",
    ) ?? [];
    if (
        !Array.isArray(rawSpecialAdCategoryCountries) ||
        !rawSpecialAdCategoryCountries.every((item: unknown) => typeof item === "string")
    ) {
        throw new CampaignRequestValidationError(
            "Meta specialAdCategoryCountries must be an array of ISO country codes.",
        );
    }
    const specialAdCategoryCountries = rawSpecialAdCategoryCountries as string[];

    // Currency is shared by campaign and Ad Set budget settings.
    const budgetCurrency =
        optionalConfigString(
            adSetConfig,
            ["budgetCurrency", "budget_currency"],
            "Meta Ad Set budget currency",
        ) ??
        optionalConfigString(
            campaignConfig,
            ["budgetCurrency", "budget_currency"],
            "Meta Campaign budget currency",
        );

    // Ad name
    const adName =
        optionalConfigString(
            adConfig,
            ["name"],
            "Meta Ad name",
        ) ?? `${campaignName} - Ad`;

    const creativeName =
        optionalConfigString(
            creativeConfig,
            ["name"],
            "Meta Creative name",
        ) ?? `${adName} Creative`;
    const existingPostId = optionalConfigString(
        creativeConfig,
        ["existingPostId", "existing_post_id"],
        "Meta existing Page post ID",
    );
    const existingPostSuffix = existingPostId?.startsWith(creativePageId + "_")
        ? existingPostId.slice(creativePageId.length + 1)
        : "";
    if (existingPostId && (
        creativeFormat !== "SINGLE_IMAGE" ||
        creativeDestinationType !== "WEBSITE" ||
        !/^\d+$/.test(existingPostSuffix)
    )) {
        throw new CampaignRequestValidationError(
            "Choose a published post from the selected Facebook Page. Existing Page posts currently support Single Image format with a Website destination.",
        );
    }

    const destinationUrl = creativeDestinationType === "MESSAGING"
        ? undefined
        : creativeDestinationType === "INSTANT_FORM"
            ? "https://fb.me/"
            : creativeDestinationType === "APP"
                ? resolvedMetaAppDestination!.url
                : optionalConfigString(
                    creativeConfig,
                    ["destinationUrl", "destination_url"],
                    "Meta Creative destination URL",
                ) ?? websiteUrl;

    if (creativeDestinationType === "WEBSITE" && !destinationUrl && !existingPostId) {
        throw new CampaignRequestValidationError(
            "A Meta Creative destination URL is required for a Website ad.",
        );
    }
    if (creativeFormat === "CATALOG_TEMPLATE") {
        try {
            const catalogDestinationUrl = new URL(destinationUrl ?? "");
            if (catalogDestinationUrl.protocol !== "https:" || catalogDestinationUrl.username || catalogDestinationUrl.password) throw new Error("invalid");
        } catch {
            throw new CampaignRequestValidationError("Meta Catalog Dynamic Product Ads require a valid HTTPS website URL.");
        }
    }
    if (creativeDestinationType === "APP" && destinationUrl !== resolvedMetaAppDestination?.url) {
        throw new CampaignRequestValidationError(
            "The App Install creative destination must exactly match the selected app store listing URL.",
        );
    }

    const sharingSetting = getConfigValue(
        campaignConfig,
        "isAdsetBudgetSharingEnabled",
        "is_adset_budget_sharing_enabled",
    );

    if (
        sharingSetting !== undefined &&
        typeof sharingSetting !== "boolean"
    ) {
        throw new CampaignRequestValidationError(
            "Meta Ad Set budget-sharing setting must be a boolean.",
        );
    }

    const submittedTargeting = requireConfigObject(
        adSetConfig.targeting,
        "Meta Ad Set targeting",
    );
    const targeting = creativeDestinationType === "APP"
        ? {
            ...submittedTargeting,
            device_platforms: ["mobile"],
            user_os: [resolvedMetaAppDestination!.platform],
        }
        : submittedTargeting;

    const configuredImageUrl = optionalConfigString(
        creativeConfig,
        ["imageUrl", "image_url"],
        "Meta Creative image URL",
    );

    const configuredImageHash = optionalConfigString(
        creativeConfig,
        ["imageHash", "image_hash"],
        "Meta Creative image hash",
    );

    const creativeImageHash = uploadedMetaImageHash ?? configuredImageHash;

    if (creativeFormat === "SINGLE_IMAGE" &&
        !existingPostId &&
        !creativeImageHash &&
        !configuredImageUrl &&
        !execution.validateOnly) {
        throw new CampaignRequestValidationError(
            "A Meta Creative image is required. Select an Asset Library image or provide an HTTPS image URL.",
        );
    }
    if (creativeFormat === "SINGLE_VIDEO" && !uploadedMetaVideo && !execution.validateOnly) {
        throw new CampaignRequestValidationError(
            "A Meta video must be uploaded and processed before creating a Single Video creative.",
        );
    }
    return {
        campaign: {
            name: campaignName,

            objective: objective as
                CreateMetaAdsCampaignBundleInput["campaign"]["objective"],

            buyingType: buyingType as
                CreateMetaAdsCampaignBundleInput["campaign"]["buyingType"],

            specialAdCategories,
            specialAdCategoryCountries,

            budgetLevel,

            dailyBudgetAmount: optionalConfigNumber(
                campaignConfig,
                ["dailyBudgetAmount", "daily_budget"],
                "Meta Campaign daily budget",
            ),

            lifetimeBudgetAmount: optionalConfigNumber(
                campaignConfig,
                ["lifetimeBudgetAmount", "lifetime_budget"],
                "Meta Campaign lifetime budget",
            ),

            budgetCurrency,

            ...(resolvedMetaCatalogDestination && {
                promotedObject: {
                    product_catalog_id: resolvedMetaCatalogDestination.catalogId,
                },
            }),

            bidStrategy: optionalConfigString(
                campaignConfig,
                ["bidStrategy", "bid_strategy"],
                "Meta Campaign bid strategy",
            ) as CreateMetaAdsCampaignBundleInput["campaign"]["bidStrategy"],

            isAdsetBudgetSharingEnabled:
                sharingSetting as boolean | undefined,

            startTime: optionalConfigString(
                campaignConfig,
                ["startTime", "start_time"],
                "Meta Campaign start time",
            ),

            stopTime: optionalConfigString(
                campaignConfig,
                ["stopTime", "stop_time"],
                "Meta Campaign stop time",
            ),

            validateOnly: execution.validateOnly,
            confirm: execution.confirm,
            metaValidateOnly: execution.metaValidateCampaign,
        },

        adSet: {
            name: requireConfigString(
                adSetConfig,
                ["name"],
                "Meta Ad Set name",
            ),

            campaignObjective: objective as
                CreateMetaAdsCampaignBundleInput["campaign"]["objective"],

            optimization_goal: requireConfigString(
                adSetConfig,
                ["optimization_goal", "optimizationGoal"],
                "Meta optimization goal",
            ),

            billing_event: requireConfigString(
                adSetConfig,
                ["billing_event", "billingEvent"],
                "Meta billing event",
            ),

            targeting: targeting as
                CreateMetaAdsCampaignBundleInput["adSet"]["targeting"],

            budgetLevel,

            budgetCurrency,

            specialAdCategories,

            dailyBudgetAmount: optionalConfigNumber(
                adSetConfig,
                ["dailyBudgetAmount", "daily_budget"],
                "Meta Ad Set daily budget",
            ),

            lifetimeBudgetAmount: optionalConfigNumber(
                adSetConfig,
                ["lifetimeBudgetAmount", "lifetime_budget"],
                "Meta Ad Set lifetime budget",
            ),

            bid_strategy: optionalConfigString(
                adSetConfig,
                ["bid_strategy", "bidStrategy"],
                "Meta Ad Set bid strategy",
            ) as CreateMetaAdsCampaignBundleInput["adSet"]["bid_strategy"],

            bidAmountInput: optionalConfigNumber(
                adSetConfig,
                ["bidAmountInput", "bid_amount"],
                "Meta bid amount",
            ),

            bid_constraints: getConfigValue(
                adSetConfig,
                "bid_constraints",
                "bidConstraints",
            ) as CreateMetaAdsCampaignBundleInput["adSet"]["bid_constraints"],

            destinationType: (creativeDestinationType === "INSTANT_FORM"
                ? "ON_AD"
                : creativeDestinationType === "MESSAGING"
                    ? messagingDestinationType
                    : creativeDestinationType === "APP"
                        ? "APP_STORE"
                        : getConfigValue(adSetConfig, "destinationType", "destination_type")) as CreateMetaAdsCampaignBundleInput["adSet"]["destinationType"],

            promoted_object: (creativeFormat === "CATALOG_TEMPLATE"
                ? {
                    product_set_id: resolvedMetaCatalogDestination!.productSetId,
                    custom_event_type: "PURCHASE",
                }
                : creativeDestinationType === "INSTANT_FORM" || creativeDestinationType === "MESSAGING"
                    ? { page_id: creativePageId }
                    : creativeDestinationType === "APP"
                        ? {
                            application_id: resolvedMetaAppDestination!.applicationId,
                            object_store_url: resolvedMetaAppDestination!.url,
                        }
                        : getConfigValue(adSetConfig, "promoted_object", "promotedObject")) as CreateMetaAdsCampaignBundleInput["adSet"]["promoted_object"],

            placements: (creativeFormat === "CATALOG_TEMPLATE" || creativeDestinationType === "APP"
                ? { mode: "AUTOMATIC" }
                : getConfigValue(adSetConfig, "placements")) as CreateMetaAdsCampaignBundleInput["adSet"]["placements"],

            advantageAudience: getConfigValue(
                adSetConfig,
                "advantageAudience",
            ) as CreateMetaAdsCampaignBundleInput["adSet"]["advantageAudience"],

            attributionSpec: getConfigValue(
                adSetConfig,
                "attributionSpec",
                "attribution_spec",
            ) as CreateMetaAdsCampaignBundleInput["adSet"]["attributionSpec"],

            startTime: optionalConfigString(
                adSetConfig,
                ["startTime", "start_time"],
                "Meta Ad Set start time",
            ),

            endTime: optionalConfigString(
                adSetConfig,
                ["endTime", "end_time"],
                "Meta Ad Set end time",
            ),

            validateOnly: execution.validateOnly,
            confirm: execution.confirm,
        },

        creative: {
            name: creativeName,
            format: creativeFormat,
            destinationType: (creativeDestinationType === "APP" ? "APP_STORE" : creativeDestinationType),
            ...(instantFormId && { instantFormId }),
            ...(resolvedMessagingDestination && {
                messagingDestinationType: resolvedMessagingDestination.type,
                messagingDestinationId: resolvedMessagingDestination.id,
                ...(resolvedMessagingDestination.whatsappNumber && { whatsappNumber: resolvedMessagingDestination.whatsappNumber }),
            }),

            pageId: creativePageId,

            instagramActorId: optionalConfigString(
                creativeConfig,
                ["instagramActorId", "instagram_actor_id"],
                "Meta Instagram Actor ID",
            ),

            existingPostId: existingPostId ?? undefined,

            primaryText: existingPostId
                ? optionalConfigString(creativeConfig, ["primaryText", "message"], "Meta Creative primary text") ?? ""
                : requireConfigString(
                    creativeConfig,
                    ["primaryText", "message"],
                    "Meta Creative primary text",
                ),

            headline: existingPostId
                ? optionalConfigString(creativeConfig, ["headline", "name"], "Meta Creative headline") ?? ""
                : requireConfigString(
                    creativeConfig,
                    ["headline", "name"],
                    "Meta Creative headline",
                ),

            description: optionalConfigString(
                creativeConfig,
                ["description"],
                "Meta Creative description",
            ),

            imageUrl: creativeFormat === "CATALOG_TEMPLATE" ? undefined : configuredImageUrl,
            imageHash: creativeFormat === "CATALOG_TEMPLATE" ? undefined : creativeImageHash,
            videoId: creativeFormat === "CATALOG_TEMPLATE" ? undefined : uploadedMetaVideo?.videoId,
            videoThumbnailUrl: creativeFormat === "CATALOG_TEMPLATE" ? undefined : uploadedMetaVideo?.thumbnailUrl,
            ...(creativeFormat === "CAROUSEL" && {
                carouselCards: uploadedMetaCarouselCards ?? [],
            }),
            ...(creativeFormat === "CATALOG_TEMPLATE" && resolvedMetaCatalogDestination && {
                productSetId: resolvedMetaCatalogDestination.productSetId,
            }),
            ...(destinationUrl && { destinationUrl }),

            callToAction: (creativeFormat === "CATALOG_TEMPLATE"
                ? "SHOP_NOW"
                : creativeDestinationType === "APP"
                ? "INSTALL_MOBILE_APP"
                : creativeDestinationType === "MESSAGING"
                    ? messagingDestinationType === "MESSENGER"
                        ? "MESSAGE_PAGE"
                        : messagingDestinationType === "INSTAGRAM_DIRECT"
                            ? "INSTAGRAM_MESSAGE"
                            : "WHATSAPP_MESSAGE"
                    : requireConfigString(creativeConfig, ["callToAction", "call_to_action"], "Meta Creative call to action")) as CreateMetaAdsCampaignBundleInput["creative"]["callToAction"],

            validateOnly: execution.validateOnly,
            confirm: execution.confirm,
        },

        ad: {
            name: adName,
            ...(creativeDestinationType === "APP" && resolvedMetaAppDestination && {
                trackingSpecs: [{
                    "action.type": ["mobile_app_install"],
                    application: [resolvedMetaAppDestination.applicationId],
                }],
            }),
        },
    };
}
const normalizeGoogleId = (value: unknown): string | null => {
    if (typeof value !== "string" || !value.trim()) {
        return null;
    }

    return value.trim().split("/").pop() || null;
};

const normalizeGoogleAccountId = (value: unknown): string => {
    return String(value ?? "")
        .replace(/^customers\//, "")
        .replace(/\D/g, "");
};

function normalizeMetaAccountId(value: unknown): string {
    return String(value ?? "")
        .trim()
        .replace(/^act_/i, "");
}

async function fetchProviderCampaigns(
    accountId: string | null | undefined,
    fetchCampaigns: (accountId: string) => Promise<unknown>,
): Promise<ProviderCampaignResult> {
    if (!accountId) {
        return {
            success: false,
            accountId: null,
            data: null,
            error: "No account selected for this provider.",
        };
    }

    try {
        const data = await fetchCampaigns(accountId);

        return {
            success: true,
            accountId,
            data,
            error: null,
        };
    } catch (error) {
        const statusCode =
            error && typeof error === "object" &&
            "statusCode" in error &&
            typeof (error as { statusCode?: unknown }).statusCode === "number"
                ? (error as { statusCode: number }).statusCode
                : error && typeof error === "object" &&
                    "httpStatus" in error &&
                    typeof (error as { httpStatus?: unknown }).httpStatus === "number"
                    ? (error as { httpStatus: number }).httpStatus
                    : undefined;
        return {
            success: false,
            accountId,
            data: null,
            error: getErrorMessage(error),
            ...(statusCode !== undefined ? { statusCode } : {}),
        };
    }
}
async function getSelectedMetaAccountId(
    userId: string,
): Promise<string | null> {
    const account = await AdAccountModel.findOne({
        userId,
        provider: "metaAds",
        status: "active",
        isSelected: true,
    })
        .select("externalAccountId")
        .lean();

    return account?.externalAccountId ?? null;
}

const mergeGoogleCampaigns = (
    apiCampaigns: any[],
    savedCampaigns: any[],
    accountId: string
) => {
    const normalizedAccountId =
        normalizeGoogleAccountId(accountId);

    const savedCampaignMap = new Map<string, any>();

    for (const saved of savedCampaigns) {
        const googleProvider = saved.providers?.googleAds;

        if (!googleProvider) continue;

        const savedAccountId = normalizeGoogleAccountId(
            googleProvider.accountId
        );

        if (savedAccountId !== normalizedAccountId) continue;

        const campaignId = normalizeGoogleId(
            googleProvider?.providerCampaignId
        );

        if (campaignId) {
            savedCampaignMap.set(campaignId, saved);
        }
    }

    return apiCampaigns.map((apiCampaign) => {
        const saved = savedCampaignMap.get(
            normalizeGoogleId(apiCampaign.id) ?? ""
        );

        const googleProvider = saved?.providers?.googleAds;

        if (!saved) {
            return {
                ...apiCampaign,
                source: "external",
            };
        }

        return {
            ...apiCampaign,

            // MongoDB metadata
            objective:
                saved.objective ??
                googleProvider?.providerObjective ??
                apiCampaign.objective,

            businessName: saved.businessName ?? null,
            websiteUrl: saved.websiteUrl ?? null,
            description: saved.description ?? null,

            providerCampaignType:
                googleProvider?.providerCampaignType ?? null,
            applicationCampaignId: String(saved._id),
            providerCreationStatus: googleProvider?.creationStatus ?? "created",
            providerLastError: googleProvider?.lastError ?? null,
            providerResources: Array.isArray(googleProvider?.resources) ? googleProvider.resources : [],
            providerDeliveryStatus: googleProvider?.deliveryStatus ?? "UNKNOWN",

            source: "platform",
        };
    });
};

const mergeMetaCampaigns = (
    apiCampaigns: any[],
    savedCampaigns: any[],
    accountId: string,
) => {
    const normalizedAccountId = normalizeMetaAccountId(accountId);
    const savedCampaignMap = new Map<string, any>();

    for (const saved of savedCampaigns) {
        const metaProvider = saved.providers?.metaAds;
        if (!metaProvider) continue;
        if (normalizeMetaAccountId(metaProvider.accountId) !== normalizedAccountId) continue;
        const campaignId = typeof metaProvider.providerCampaignId === "string"
            ? metaProvider.providerCampaignId.trim()
            : "";
        if (campaignId) savedCampaignMap.set(campaignId, saved);
    }

    return apiCampaigns.map((apiCampaign) => {
        const apiCampaignId = typeof apiCampaign?.id === "string"
            ? apiCampaign.id.trim()
            : String(apiCampaign?.id ?? "").trim();
        const saved = savedCampaignMap.get(apiCampaignId);
        const metaProvider = saved?.providers?.metaAds;

        if (!saved) return { ...apiCampaign, source: "external" };

        return {
            ...apiCampaign,
            objective: saved.objective ?? metaProvider?.providerObjective ?? apiCampaign.objective,
            businessName: saved.businessName ?? null,
            websiteUrl: saved.websiteUrl ?? null,
            description: saved.description ?? null,
            providerCampaignType: metaProvider?.providerCampaignType ?? null,
            applicationCampaignId: String(saved._id),
            providerCreationStatus: metaProvider?.creationStatus ?? "created",
            providerLastError: metaProvider?.lastError ?? null,
            providerResources: Array.isArray(metaProvider?.resources) ? metaProvider.resources : [],
            providerDeliveryStatus: metaProvider?.deliveryStatus ?? "UNKNOWN",
            source: "platform",
        };
    });
};

router.get(
    "/meta/targeting/locations",
    async (req: any, res: Response) => {
        // 1. Get authenticated Clerk user
        const { userId } = getAuth(req);

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required.",
            });
        }

        try {
            // 2. Read query parameters safely
            const query =
                typeof req.query.query === "string"
                    ? req.query.query
                    : "";

            const type =
                typeof req.query.type === "string"
                    ? req.query.type
                    : "";

            const countryCode =
                typeof req.query.countryCode === "string"
                    ? req.query.countryCode
                    : undefined;

            const regionId =
                typeof req.query.regionId === "string"
                    ? req.query.regionId
                    : undefined;

            const after =
                typeof req.query.after === "string"
                    ? req.query.after
                    : undefined;

            const limit =
                typeof req.query.limit === "string"
                    ? Number(req.query.limit)
                    : 25;

            // 3. Execute Meta location search
            const result = await searchMetaLocations(
                userId,
                {
                    query,
                    type,
                    countryCode,
                    regionId,
                    limit,
                    after,
                },
            );

            return res.status(200).json({
                success: true,
                data: result,
            });
        } catch (error) {
            const statusCode =
                error instanceof MetaTargetingSearchError
                    ? error.statusCode
                    : 502;

            console.error(
                "Meta targeting location route error:",
                getErrorMessage(error),
            );

            return res.status(statusCode).json({
                success: false,
                message: getErrorMessage(error),
            });
        }
    },
);

// ==========================================
// GOOGLE DISPLAY IMAGE ASSET UPLOAD
// ==========================================

router.post(
    "/google/display/assets/upload",

    // Multipart image upload.
    (req, res, next) => {
        googleDisplayImageUpload.single("image")(
            req,
            res,
            (error) => {
                if (error) {
                    return res.status(400).json({
                        success: false,
                        message: getErrorMessage(error),
                    });
                }

                next();
            },
        );
    },

    async (req: Request, res: Response) => {
        try {
            // 1. Clerk authentication.
            const { userId } = getAuth(req);

            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required.",
                });
            }

            // 2. Validate uploaded image.
            const file = req.file;

            if (!file) {
                return res.status(400).json({
                    success: false,
                    message: 'Upload an image using the "image" field.',
                });
            }

            // 3. Validate account and image role.
            const accountId =
                typeof req.body.accountId === "string"
                    ? req.body.accountId.trim()
                    : "";

            const role =
                typeof req.body.role === "string"
                    ? req.body.role.trim().toUpperCase()
                    : "";

            if (!accountId) {
                return res.status(400).json({
                    success: false,
                    message: "Google Ads account ID is required.",
                });
            }

            if (!["LANDSCAPE", "SQUARE"].includes(role)) {
                return res.status(400).json({
                    success: false,
                    message: "Image role must be LANDSCAPE or SQUARE.",
                });
            }

            // 4. Verify the account belongs to the authenticated user
            // and is the currently selected Google Ads account.
            const selectedAccount = await AdAccountModel.findOne({
                userId,
                provider: "googleAds",
                isSelected: true,
                status: "active",
            })
                .select("externalAccountId")
                .lean();

            if (!selectedAccount?.externalAccountId) {
                return res.status(409).json({
                    success: false,
                    message: "No Google Ads account is currently selected.",
                });
            }

            if (
                normalizeGoogleAccountId(
                    selectedAccount.externalAccountId,
                ) !== normalizeGoogleAccountId(accountId)
            ) {
                return res.status(409).json({
                    success: false,
                    message:
                        "The selected Google Ads account has changed. Refresh the campaign builder and try again.",
                });
            }

            // 5. Get the Google Ads context for this exact account.
            const context = await getGoogleAdsCreationContext(
                userId,
                selectedAccount.externalAccountId,
            );

            // 6. Prepare a descriptive asset name.
            const suppliedName =
                typeof req.body.name === "string"
                    ? req.body.name.trim()
                    : "";

            const originalName = file.originalname.replace(
                /\.[^/.]+$/,
                "",
            );

            const assetName =
                suppliedName ||
                originalName ||
                `Display ${role} Image`;

            // 7. Upload the real image to Google Ads.
            // This is a live external mutation, so require explicit
            // confirmation from the upload action.
            if (
                req.body.confirm !== true &&
                req.body.confirm !== "true"
            ) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Confirm the Google Ads image upload before continuing.",
                });
            }

            const normalizedImage = await normalizeGoogleDisplayImage(
                {
                    buffer: file.buffer,
                    fileName: file.originalname,
                },
                role as GoogleDisplayImageRole,
            );

            const result = await createGoogleAdsImageAsset(
                context,
                {
                    buffer: normalizedImage.buffer,
                    name: `${assetName} - ${role}`,
                    originalName: normalizedImage.fileName,
                    validateOnly: false,
                    confirm: true,
                },
            );

            if (!result.resourceName) {
                throw new Error(
                    "Google Ads did not return an image asset resource name.",
                );
            }

            // 8. Return the exact resource name for campaign creation.
            return res.status(201).json({
                success: true,
                message: `${role} image uploaded to Google Ads successfully.`,
                accountId: selectedAccount.externalAccountId,
                asset: {
                    role,
                    name: assetName,
                    resourceName: result.resourceName,
                    resourceId: result.resourceId,
                    mimeType: normalizedImage.mimeType,
                    fileSize: normalizedImage.buffer.length,
                    width: normalizedImage.width,
                    height: normalizedImage.height,
                },
            });
        } catch (error) {
            console.error(
                "Google Display image upload failed:",
                getErrorMessage(error),
            );

            const statusCode =
                error instanceof GoogleAdsCreationError
                    ? error.statusCode
                    : 502;

            return res.status(statusCode).json({
                success: false,
                message: getErrorMessage(error),
            });
        }
    },
);

function requireCampaignAuthMiddleware(
    req: Request,
    res: Response,
    next: NextFunction,
): void {
    const auth = getAuth(req);
    if (!auth.isAuthenticated || !auth.userId) {
        res.status(401).json({
            success: false,
            message: "Authentication required.",
        });
        return;
    }
    next();
}

/**
 * Create a Campaign
 */
router.post("/", requireCampaignAuthMiddleware, campaignAutoFix, async (req: Request, res: Response) => {
    try {
        const auth = getAuth(req);
        const { userId } = auth;
        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required.",
            });
        }

        const request = parseCreateCampaignRequest(req.body);
        const rawBody: any = isRecord(req.body) ? req.body : {};
        const selectedAssetReferences = await resolveCampaignAssetReferences(
            userId,
            rawBody.creativeAssetReferences,
            request.platforms,
        );

        // Persist provider-specific references inside each provider's existing
        // Mixed configuration object. This keeps the current Campaign schema intact.
        for (const provider of request.platforms as AdvertisingProvider[]) {
            const providerRequest = request.providers[provider];
            if (!providerRequest) continue;

            providerRequest.configuration = {
                ...providerRequest.configuration,
                creativeAssetReferences: selectedAssetReferences.filter((reference) =>
                    reference.intendedPlatforms.includes(provider),
                ),
            };
        }

        const executionConfig: any =
            rawBody.execution === undefined
                ? {}
                : requireConfigObject(
                    rawBody.execution,
                    "execution",
                );

        const validateOnly =
            executionConfig.validateOnly ?? true;

        const confirm =
            executionConfig.confirm ?? false;
        const metaValidateCampaign =
            executionConfig.metaValidateCampaign ?? false;

        if (
            typeof validateOnly !== "boolean" ||
            typeof confirm !== "boolean" ||
            typeof metaValidateCampaign !== "boolean"
        ) {
            throw new CampaignRequestValidationError(
                "execution.validateOnly, execution.confirm and execution.metaValidateCampaign must be booleans.",
            );
        }
        if (metaValidateCampaign && (!validateOnly || confirm)) {
            throw new CampaignRequestValidationError(
                "execution.metaValidateCampaign requires validateOnly:true and confirm:false.",
            );
        }

        const execution = {
            validateOnly,
            confirm,
            metaValidateCampaign,
        };
        const providerDocuments: CampaignProviders = {};

        for (const provider of request.platforms) {
            const providerRequest = request.providers[provider];

            if (!providerRequest) continue;

            providerDocuments[provider as AdvertisingProvider] = {
                accountId: providerRequest.accountId,
                providerObjective: providerRequest.providerObjective,
                providerCampaignType: providerRequest.providerCampaignType,
                requestedProviderApiTarget:
                    providerRequest.requestedProviderApiTarget ?? null,
                configuration: providerRequest.configuration,
                creationStatus: "pending",
                deliveryStatus: "PAUSED",
                resources: [],
                lastError: null,
                lastErrorStatusCode: null,
                lastSyncedAt: null,
            };
        }

        const idempotencyHeader = req.get("Idempotency-Key")?.trim();
        const executionRequestId = request.execution.requestId ?? "";
        if (
            idempotencyHeader &&
            executionRequestId &&
            idempotencyHeader !== executionRequestId
        ) {
            throw new CampaignRequestValidationError(
                "Idempotency-Key must match execution.requestId when both are supplied.",
            );
        }
        const idempotencyKey =
            idempotencyHeader ||
            executionRequestId ||
            null;

        if (request.onboardingRunId) {
            const ownedRun = await loadOwnedAiCampaignDraftRun(
                request.onboardingRunId,
                userId,
            );
            if (!ownedRun) {
                throw new AiCampaignDraftConsumptionError(
                    "Onboarding run not found.",
                    404,
                );
            }
            if (!validateOnly && !idempotencyKey) {
                throw new CampaignRequestValidationError(
                    "Live creation from a saved AI draft requires an execution.requestId or Idempotency-Key.",
                );
            }
        }

        if (idempotencyKey) {
            const existing = await CampaignModel.findOne({
                ownerUserId: userId,
                idempotencyKey,
            }).lean().exec();
            if (existing) {
                if (request.onboardingRunId) {
                    if (existing.onboardingRunId !== request.onboardingRunId) {
                        throw new AiCampaignDraftConsumptionError(
                            "This idempotency key belongs to a different campaign request.",
                            409,
                        );
                    }
                    if (
                        existing.platforms.length !== request.platforms.length ||
                        !request.platforms.every((provider) =>
                            existing.platforms.includes(provider),
                        )
                    ) {
                        throw new AiCampaignDraftConsumptionError(
                            "The replayed request does not match the providers saved for this campaign.",
                            409,
                        );
                    }
                    for (const provider of request.platforms) {
                        if (
                            existing.providers[provider]?.accountId !==
                            request.providers[provider]?.accountId
                        ) {
                            throw new AiCampaignDraftConsumptionError(
                                `The replayed ${provider} account does not match the existing campaign.`,
                                409,
                            );
                        }
                    }
                    const providerWorkPending = existing.platforms.some((provider: AdvertisingProvider) => {
                        const status = String(existing.providers?.[provider]?.creationStatus ?? "").toLowerCase();
                        return status === "pending" || status.endsWith("_in_progress");
                    });
                    if (!providerWorkPending) {
                        await reconcileAiCampaignDraftIdempotencyReplay({
                            runId: request.onboardingRunId,
                            clerkUserId: userId,
                            requestId: idempotencyKey,
                            campaignId: String(existing._id),
                            platforms: existing.platforms,
                            providers: existing.providers,
                        });
                    }
                    const reconciledRun = await loadOwnedAiCampaignDraftRun(
                        request.onboardingRunId,
                        userId,
                    );
                    return res.status(200).json(buildSavedCampaignExecutionResponse({
                        campaign: existing,
                        idempotencyKey,
                        aiCampaignDraftConsumption:
                            reconciledRun?.aiCampaignDraftConsumption ?? null,
                    }));
                }
                return res.status(200).json(buildSavedCampaignExecutionResponse({
                    campaign: existing,
                    idempotencyKey,
                }));
            }
        }

        if (request.onboardingRunId) {
            const accountIds: Partial<Record<AdvertisingProvider, string>> = {};
            for (const provider of request.platforms) {
                accountIds[provider] = request.providers[provider]?.accountId ?? "";
            }
            const consumptionInput = {
                runId: request.onboardingRunId,
                clerkUserId: userId,
                providers: request.platforms,
                accountIds,
            };
            if (validateOnly) {
                await validateAiCampaignDraftRequest(consumptionInput);
            } else {
                await claimAiCampaignDraftProviders({
                    ...consumptionInput,
                    requestId: idempotencyKey!,
                });
            }
        }

        let campaign: any;
        try {
            campaign = await CampaignModel.create({
                ownerUserId: userId,
                ...(idempotencyKey && !execution.validateOnly ? { idempotencyKey } : {}),
                ...(request.onboardingRunId
                    ? { onboardingRunId: request.onboardingRunId }
                    : {}),
                contractVersion: "1.0",
                name: request.name,
                businessName: request.businessName,
                websiteUrl: request.websiteUrl,
                description: request.description,
                objective: request.objective,
                platforms: request.platforms,
                providers: providerDocuments,
            });
        } catch (error) {
            if (request.onboardingRunId && !validateOnly) {
                await releaseAiCampaignDraftProviders({
                    runId: request.onboardingRunId,
                    clerkUserId: userId,
                    providers: request.platforms,
                    requestId: idempotencyKey!,
                    lastError: getErrorMessage(error),
                });
            }
            if (
                error &&
                typeof error === "object" &&
                (error as { code?: unknown }).code === 11000 &&
                idempotencyKey
            ) {
                return res.status(409).json({
                    success: false,
                    message: "A campaign request with this idempotency key is already being processed. Wait a moment and refresh before retrying.",
                });
            }
            throw error;
        }

        if (request.onboardingRunId && !validateOnly) {
            try {
                await attachAiCampaignIdToDraftConsumption({
                    runId: request.onboardingRunId,
                    clerkUserId: userId,
                    providers: request.platforms,
                    requestId: idempotencyKey!,
                    campaignId: campaign._id.toString(),
                });
            } catch (error) {
                await releaseAiCampaignDraftProviders({
                    runId: request.onboardingRunId,
                    clerkUserId: userId,
                    providers: request.platforms,
                    requestId: idempotencyKey!,
                    lastError: getErrorMessage(error),
                });
                throw error;
            }
        }

        // ==========================================
        // GLOBAL PROVIDER CAMPAIGN EXECUTION
        // ==========================================

        const providerResults: Record<string, unknown> = {};
        const providerDiagnostics: Record<string, unknown> = {};

        // ==========================================
        // GOOGLE ADS SEARCH CAMPAIGN EXECUTION
        // ==========================================

        if (request.platforms.includes("googleAds")) {
            const googleRequest = request.providers.googleAds;
            const uploadedGoogleDisplayAssets: Array<{
                assetId: string;
                role: GoogleDisplayImageRole;
                resourceName: string;
                resourceId: string | null;
            }> = [];
            const uploadedGooglePmaxAssets: Array<{
                assetId: string | null;
                fieldType: string;
                resourceName: string;
                resourceId: string | null;
                fileName?: string;
            }> = [];
            const uploadedGoogleDemandGenAssets: Array<{
                assetId: string | null;
                role: string;
                resourceName: string;
                resourceId: string | null;
                fileName?: string;
            }> = [];
            let result: any;

            try {
                if (!googleRequest) {
                    throw new Error("Google Ads provider configuration is missing.");
                }

                const googleCreateGate = evaluateCampaignCreateGate(
                    "googleAds",
                    googleRequest.providerCampaignType,
                    execution.validateOnly,
                    googleRequest.configuration,
                );
                if (!googleCreateGate.allowed) {
                    throw new CampaignRequestValidationError(
                        googleCreateGate.reason ?? "Google Ads campaign creation is not enabled for this campaign type.",
                    );
                }

                const googleCapabilityConfigurationError = getCapabilityConfigurationError(
                    "googleAds",
                    googleRequest.providerCampaignType,
                    googleRequest.providerObjective,
                    googleRequest.configuration,
                );
                if (googleCapabilityConfigurationError) {
                    throw new CampaignRequestValidationError(googleCapabilityConfigurationError);
                }
                if (hasUnsupportedAdvertisingClaims(googleRequest.configuration)) {
                    throw new CampaignRequestValidationError(
                        "The campaign configuration contains unsupported or policy-restricted advertising claims. Remove unverified guarantees, guarantees of outcomes or prohibited offer language, then retry.",
                    );
                }

                // Search, Display and Standard Performance Max have independent execution paths.
                const campaignType =
                    googleRequest.providerCampaignType.trim().toUpperCase();

                // // 1. Verify active Google Ads account ownership and build context.
                const activeGoogleAccounts = await AdAccountModel.find({
                    userId,
                    provider: "googleAds",
                    status: "active",
                })
                    .select("externalAccountId")
                    .lean();
                const requestedGoogleId = normalizeGoogleAccountId(googleRequest.accountId);
                const ownsActiveGoogleAccount = activeGoogleAccounts.some(
                    (acc) => normalizeGoogleAccountId(acc.externalAccountId) === requestedGoogleId,
                );
                if (!ownsActiveGoogleAccount) {
                    throw new CampaignRequestValidationError(
                        "The selected Google Ads account does not belong to this user or is not active.",
                    );
                }

                const context = await getGoogleAdsCreationContext(
                    userId,
                    googleRequest.accountId,
                );

                // The new campaign's own EU declaration is validated by each
                // campaign-type-specific builder. Existing undeclared campaigns
                // are a warning here; Google applies that restriction to edits of
                // their geographic criteria, not to all new campaign creations.

                // 2. Apply global execution controls.
                const flowInput: Record<string, unknown> = {
                    ...(googleRequest.configuration as Record<string, unknown>),
                    validateOnly: execution.validateOnly,
                    confirm: execution.confirm,
                };

                // Normalize legacy snake_case Search form payloads into the current
                // typed service contract. Do not default the advertiser declaration
                // or the Search network choices when the client omits them.
                if (campaignType === "SEARCH") {
                    const campaignConfig = isRecord(flowInput.campaign)
                        ? { ...flowInput.campaign }
                        : {};
                    const networkConfig = isRecord(campaignConfig.networkSettings)
                        ? campaignConfig.networkSettings
                        : isRecord(campaignConfig.network_settings)
                            ? campaignConfig.network_settings
                            : {};
                    const politicalDeclaration =
                        campaignConfig.containsEuPoliticalAdvertising ??
                        campaignConfig.contains_eu_political_advertising;
                    flowInput.campaign = {
                        ...campaignConfig,
                        containsEuPoliticalAdvertising: politicalDeclaration,
                        networkSettings: {
                            targetSearchNetwork:
                                networkConfig.targetSearchNetwork ??
                                networkConfig.target_search_network,
                            targetContentNetwork:
                                networkConfig.targetContentNetwork ??
                                networkConfig.target_content_network,
                        },
                    };
                }

                // Validate Search/Display radius targets before any provider image
                // uploads, so invalid targeting cannot leave avoidable orphan assets.
                if (campaignType === "SEARCH" || campaignType === "DISPLAY") {
                    const proximities = readGoogleProximityTargets(flowInput.proximities);
                    const locationCount = Array.isArray(flowInput.locations)
                        ? flowInput.locations.length
                        : 0;
                    if (locationCount + proximities.length > 1000) {
                        throw new CampaignRequestValidationError(
                            "Google Ads supports no more than 1000 combined location and proximity targets.",
                        );
                    }
                    flowInput.proximities = proximities;
                }

                // Campaign-generated Display images are stored privately in the
                // AdSyntra Asset Library. Upload them to this selected Google Ads
                // account before the Display campaign flow uses their resource names.
                // VALIDATE_ONLY deliberately does not upload assets or mutate Google Ads.
                if (campaignType === "DISPLAY") {
                    const displayDraft = isRecord(flowInput.adCreativeDraft)
                        ? flowInput.adCreativeDraft
                        : null;

                    if (!displayDraft) {
                        throw new CampaignRequestValidationError(
                            "Google Display requires an adCreativeDraft object.",
                        );
                    }

                    const existingImageAssets = isRecord(displayDraft.imageAssets)
                        ? displayDraft.imageAssets
                        : {};

                    const displayCampaignImages =
                        getGoogleDisplayCampaignImageReferences(selectedAssetReferences);

                    const existingLandscapeResourceNames =
                        readGoogleAdsImageAssetResourceNames(
                            existingImageAssets.marketingImageAssetResourceNames,
                            "Display landscape image assets",
                        );
                    const existingSquareResourceNames =
                        readGoogleAdsImageAssetResourceNames(
                            existingImageAssets.squareMarketingImageAssetResourceNames,
                            "Display square image assets",
                        );

                    // Validate pre-uploaded IDs before creating any new Google Ads
                    // assets, so an account mismatch cannot leave avoidable orphan assets.
                    validateGoogleAdsImageAssetResourceNames(
                        context.customerId,
                        existingLandscapeResourceNames,
                        "Display landscape image assets",
                    );
                    validateGoogleAdsImageAssetResourceNames(
                        context.customerId,
                        existingSquareResourceNames,
                        "Display square image assets",
                    );

                    const plannedLandscapeCount =
                        existingLandscapeResourceNames.length +
                        displayCampaignImages.landscape.length;
                    const plannedSquareCount =
                        existingSquareResourceNames.length +
                        displayCampaignImages.square.length;

                    if (
                        plannedLandscapeCount + plannedSquareCount > 15
                    ) {
                        throw new CampaignRequestValidationError(
                            "Responsive Display Ads support a maximum of 15 combined landscape and square marketing images.",
                        );
                    }

                    if (
                        displayCampaignImages.landscape.length > 0 ||
                        displayCampaignImages.square.length > 0
                    ) {
                        if (
                            !execution.validateOnly &&
                            (plannedLandscapeCount === 0 || plannedSquareCount === 0)
                        ) {
                            throw new CampaignRequestValidationError(
                                "Live Google Display creation requires at least one landscape and one square Google Ads Asset. Attach both campaign-generated image requirements or provide an existing uploaded Google Ads asset for the missing role.",
                            );
                        }

                        let uploadedLandscapeResourceNames: string[] = [];
                        let uploadedSquareResourceNames: string[] = [];

                        if (execution.validateOnly) {
                            // The Display flow only checks that both draft references
                            // are present in VALIDATE_ONLY mode; it omits the Responsive
                            // Display Ad mutation until actual Google Asset IDs exist.
                            const landscapeReference = displayCampaignImages.landscape[0];
                            const squareReference = displayCampaignImages.square[0];

                            flowInput.adCreativeDraft = {
                                ...displayDraft,
                                imageAssets: {
                                    ...existingImageAssets,
                                    landscapeImageUrl:
                                        typeof existingImageAssets.landscapeImageUrl === "string" &&
                                            existingImageAssets.landscapeImageUrl.trim()
                                            ? existingImageAssets.landscapeImageUrl.trim()
                                            : landscapeReference?.contentUrl ??
                                            existingLandscapeResourceNames[0] ??
                                            "",
                                    squareImageUrl:
                                        typeof existingImageAssets.squareImageUrl === "string" &&
                                            existingImageAssets.squareImageUrl.trim()
                                            ? existingImageAssets.squareImageUrl.trim()
                                            : squareReference?.contentUrl ??
                                            existingSquareResourceNames[0] ??
                                            "",
                                    // The selected private campaign images have not been
                                    // uploaded in VALIDATE_ONLY mode. Leave both provider
                                    // asset lists empty so the flow accurately reports that
                                    // Responsive Display Ad validation is still pending.
                                    marketingImageAssetResourceNames: [],
                                    squareMarketingImageAssetResourceNames: [],
                                },
                            };
                        } else {
                            if (execution.confirm !== true) {
                                throw new CampaignRequestValidationError(
                                    "Live Google Display image uploads require execution.confirm:true.",
                                );
                            }

                            // Validate the campaign, budget, Ad Group and targeting with
                            // Google before uploading any private media. The Responsive
                            // Display Ad itself remains pending because these private
                            // images do not have Google Asset resource names yet.
                            const preflightLandscapeReference =
                                displayCampaignImages.landscape[0];
                            const preflightSquareReference =
                                displayCampaignImages.square[0];

                            const preflightInput = {
                                ...flowInput,
                                validateOnly: true,
                                confirm: false,
                                adCreativeDraft: {
                                    ...displayDraft,
                                    imageAssets: {
                                        ...existingImageAssets,
                                        landscapeImageUrl:
                                            typeof existingImageAssets.landscapeImageUrl === "string" &&
                                                existingImageAssets.landscapeImageUrl.trim()
                                                ? existingImageAssets.landscapeImageUrl.trim()
                                                : preflightLandscapeReference?.contentUrl ??
                                                existingLandscapeResourceNames[0] ??
                                                "",
                                        squareImageUrl:
                                            typeof existingImageAssets.squareImageUrl === "string" &&
                                                existingImageAssets.squareImageUrl.trim()
                                                ? existingImageAssets.squareImageUrl.trim()
                                                : preflightSquareReference?.contentUrl ??
                                                existingSquareResourceNames[0] ??
                                                "",
                                        marketingImageAssetResourceNames: [],
                                        squareMarketingImageAssetResourceNames: [],
                                    },
                                },
                            };

                            await createGoogleAdsDisplayCampaignFlow(
                                context,
                                preflightInput as unknown as CreateGoogleAdsDisplayCampaignFlowInput,
                            );

                            // Read and validate all private files before performing the
                            // first Google Ads asset mutation, reducing avoidable partial uploads.
                            const pendingUploads: Array<{
                                reference: GoogleDisplayCampaignImageReference;
                                role: GoogleDisplayImageRole;
                                file: Awaited<ReturnType<typeof readOwnedCampaignImageAsset>>;
                            }> = [];

                            for (const [role, referencesForRole] of [
                                ["LANDSCAPE", displayCampaignImages.landscape],
                                ["SQUARE", displayCampaignImages.square],
                            ] as const) {
                                for (const reference of referencesForRole) {
                                    const sourceFile = await readOwnedCampaignImageAsset(
                                        userId,
                                        reference.assetId,
                                        { allowConvertibleImageFormats: true },
                                    );

                                    const normalizedImage = await normalizeGoogleDisplayImage(
                                        {
                                            buffer: sourceFile.buffer,
                                            fileName: sourceFile.fileName,
                                        },
                                        role,
                                    );

                                    pendingUploads.push({
                                        reference,
                                        role,
                                        file: {
                                            ...sourceFile,
                                            buffer: normalizedImage.buffer,
                                            fileName: normalizedImage.fileName,
                                            mimeType: normalizedImage.mimeType,
                                            width: normalizedImage.width,
                                            height: normalizedImage.height,
                                        },
                                    });
                                }
                            }

                            for (const pendingUpload of pendingUploads) {
                                const uploadResult = await createGoogleAdsImageAsset(
                                    context,
                                    {
                                        buffer: pendingUpload.file.buffer,
                                        name: `${request.name} - ${pendingUpload.role} - ${pendingUpload.reference.campaignCreativeTarget.assetIndex + 1}`,
                                        originalName: pendingUpload.file.fileName,
                                        validateOnly: false,
                                        confirm: true,
                                    },
                                );

                                if (!uploadResult.resourceName) {
                                    throw new GoogleAdsCreationError(
                                        `Google Ads did not return the ${pendingUpload.role.toLowerCase()} image asset resource name.`,
                                        502,
                                        uploadResult.googleResponse,
                                    );
                                }

                                const uploadedAsset = {
                                    assetId: pendingUpload.reference.assetId,
                                    role: pendingUpload.role,
                                    resourceName: uploadResult.resourceName,
                                    resourceId: uploadResult.resourceId,
                                };

                                uploadedGoogleDisplayAssets.push(uploadedAsset);

                                if (pendingUpload.role === "LANDSCAPE") {
                                    uploadedLandscapeResourceNames.push(
                                        uploadResult.resourceName,
                                    );
                                } else {
                                    uploadedSquareResourceNames.push(
                                        uploadResult.resourceName,
                                    );
                                }
                            }

                            flowInput.adCreativeDraft = {
                                ...displayDraft,
                                imageAssets: {
                                    ...existingImageAssets,
                                    marketingImageAssetResourceNames: [
                                        ...existingLandscapeResourceNames,
                                        ...uploadedLandscapeResourceNames,
                                    ],
                                    squareMarketingImageAssetResourceNames: [
                                        ...existingSquareResourceNames,
                                        ...uploadedSquareResourceNames,
                                    ],
                                },
                            };
                        }
                    }
                }

                // Google Demand Gen uses a single Ad Group and a format-specific
                // Demand Gen ad. Private image/card assets are uploaded to the
                // selected account after a validate-only campaign preflight.
                if (campaignType === "DEMAND_GEN") {
                    if (
                        process.env.GOOGLE_DEMAND_GEN_LIVE_CREATION_ENABLED?.trim().toLowerCase() !== "true" &&
                        !execution.validateOnly
                    ) {
                        throw new CampaignRequestValidationError(
                            "Live Google Demand Gen creation is disabled for this server. Run validation-only preflight first.",
                        );
                    }

                    const campaignDraft = requireConfigObject(
                        flowInput.campaign,
                        "Google Demand Gen campaign configuration",
                    );
                    const budgetDraft = requireConfigObject(
                        campaignDraft.campaignBudget,
                        "Google Demand Gen campaignBudget",
                    );
                    const adGroupDraft = requireConfigObject(
                        flowInput.adGroup,
                        "Google Demand Gen adGroup",
                    );
                    const demandDraft = requireConfigObject(
                        flowInput.adCreativeDraft,
                        "Google Demand Gen adCreativeDraft",
                    );
                    const format = requireConfigString(
                        demandDraft,
                        ["format"],
                        "Google Demand Gen format",
                    ).toUpperCase();
                    if (!["MULTI_ASSET", "VIDEO_RESPONSIVE", "CAROUSEL"].includes(format)) {
                        throw new CampaignRequestValidationError(
                            "Google Demand Gen format must be MULTI_ASSET, VIDEO_RESPONSIVE or CAROUSEL.",
                        );
                    }

                    const demandName =
                        optionalConfigString(campaignDraft, ["name"], "Demand Gen campaign name") ??
                        request.name;
                    const budgetAmount =
                        optionalConfigNumber(budgetDraft, ["averageDailyAmount", "totalAmount"], "Demand Gen budget") ??
                        0;
                    if (budgetAmount <= 0) {
                        throw new CampaignRequestValidationError(
                            "Google Demand Gen requires a positive campaign budget.",
                        );
                    }
                    const budgetPeriod =
                        optionalConfigString(budgetDraft, ["period"], "Demand Gen budget period") ??
                        "DAILY";
                    const biddingStrategy =
                        requireConfigString(campaignDraft, ["biddingStrategy"], "Demand Gen bidding strategy").toUpperCase();
                    const biddingOptions: Record<string, number> = {};
                    const targetCpa = optionalConfigNumber(campaignDraft, ["targetCpaAmount"], "Demand Gen target CPA");
                    const targetRoas = optionalConfigNumber(campaignDraft, ["targetRoasAmount", "targetRoas"], "Demand Gen target ROAS");
                    if (targetCpa !== undefined && targetCpa !== null) biddingOptions.targetCpa = targetCpa;
                    if (targetRoas !== undefined && targetRoas !== null) biddingOptions.targetRoas = targetRoas;

                    const finalUrl = requireConfigString(
                        demandDraft,
                        ["finalUrl"],
                        "Demand Gen final URL",
                    );
                    let parsedFinalUrl: URL;
                    try {
                        parsedFinalUrl = new URL(finalUrl);
                        if (!["http:", "https:"].includes(parsedFinalUrl.protocol)) throw new Error();
                    } catch {
                        throw new CampaignRequestValidationError(
                            "Google Demand Gen finalUrl must be a valid HTTP or HTTPS URL.",
                        );
                    }

                    const businessName = requireConfigString(
                        demandDraft,
                        ["businessName"],
                        "Demand Gen business name",
                    );
                    const adGroupName =
                        optionalConfigString(adGroupDraft, ["name"], "Demand Gen Ad Group name") ??
                        `${demandName} - Ad Group`;

                    const demandRefs = getGoogleDemandGenCampaignImageReferences(
                        selectedAssetReferences,
                    );
                    const referencesByRole = new Map<GoogleDemandGenImageRole, GoogleDemandGenImageCampaignReference[]>();
                    for (const reference of demandRefs) {
                        const current = referencesByRole.get(reference.role) ?? [];
                        current.push(reference);
                        referencesByRole.set(reference.role, current);
                    }

                    const readResourceNames = (value: unknown, label: string): string[] =>
                        Array.isArray(value)
                            ? value.flatMap((item) => typeof item === "string" && item.trim()
                                ? [item.trim()]
                                : [])
                            : value === undefined
                                ? []
                                : (() => {
                                    throw new CampaignRequestValidationError(`${label} must be an array of Google resource names.`);
                                })();

                    const existingLogoResourceNames = readResourceNames(
                        demandDraft.logoAssetResourceNames,
                        "Demand Gen logo asset resources",
                    );
                    const existingMarketingResourceNames = readResourceNames(
                        demandDraft.marketingImageAssetResourceNames,
                        "Demand Gen marketing image resources",
                    );
                    const existingSquareResourceNames = readResourceNames(
                        demandDraft.squareMarketingImageAssetResourceNames,
                        "Demand Gen square image resources",
                    );
                    const existingPortraitResourceNames = readResourceNames(
                        demandDraft.portraitMarketingImageAssetResourceNames,
                        "Demand Gen portrait image resources",
                    );
                    const existingVideoResourceNames = readResourceNames(
                        demandDraft.youtubeVideoAssetResourceNames,
                        "Demand Gen YouTube video resources",
                    );
                    const existingCarouselCardResourceNames = readResourceNames(
                        demandDraft.carouselCardAssetResourceNames,
                        "Demand Gen carousel card resources",
                    );

                    const marketRefs = referencesByRole.get("LANDSCAPE") ?? [];
                    const squareRefs = referencesByRole.get("SQUARE") ?? [];
                    const portraitRefs = referencesByRole.get("PORTRAIT") ?? [];
                    const tallPortraitRefs = referencesByRole.get("TALL_PORTRAIT") ?? [];
                    const carouselCardRefs = referencesByRole.get("CAROUSEL_CARD") ?? [];

                    if (format === "MULTI_ASSET" &&
                        marketRefs.length + squareRefs.length +
                        existingMarketingResourceNames.length +
                        existingSquareResourceNames.length === 0) {
                        throw new CampaignRequestValidationError(
                            "Google Demand Gen multi-asset ads require at least one landscape or square image.",
                        );
                    }
                    const selectedCarouselCardCount =
                        carouselCardRefs.length + existingCarouselCardResourceNames.length;
                    if (format === "CAROUSEL" && (
                        selectedCarouselCardCount > 10 ||
                        selectedCarouselCardCount === 1 ||
                        (!execution.validateOnly && selectedCarouselCardCount < 2)
                    )) {
                        throw new CampaignRequestValidationError(
                            "Google Demand Gen carousel live creation requires 2–10 cards. Validate-only preflight may omit all cards, but a single card is invalid.",
                        );
                    }

                    let uploadedMarketingResourceNames = existingMarketingResourceNames;
                    let uploadedSquareResourceNames = existingSquareResourceNames;
                    let uploadedPortraitResourceNames = existingPortraitResourceNames;
                    let uploadedTallPortraitResourceNames: string[] = [];
                    let uploadedLogoResourceNames = existingLogoResourceNames;
                    let uploadedVideoResourceNames = existingVideoResourceNames;
                    let uploadedCarouselCardResourceNames = existingCarouselCardResourceNames;

                    if (!execution.validateOnly) {
                        for (const [role, refs] of [
                            ["MARKETING_IMAGE", marketRefs],
                            ["SQUARE_MARKETING_IMAGE", squareRefs],
                            ["PORTRAIT_MARKETING_IMAGE", portraitRefs],
                            ["TALL_PORTRAIT_MARKETING_IMAGE", tallPortraitRefs],
                        ] as const) {
                            for (const reference of refs) {
                                const file = await readOwnedCampaignImageAsset(
                                    userId,
                                    reference.assetId,
                                    { allowConvertibleImageFormats: true },
                                );
                                const upload = await createGoogleAdsImageAsset(
                                    context,
                                    {
                                        buffer: file.buffer,
                                        name: `${demandName} - Demand Gen ${role} - ${reference.campaignCreativeTarget.assetIndex + 1}`,
                                        originalName: file.fileName,
                                        validateOnly: false,
                                        confirm: true,
                                    },
                                );
                                if (!upload.resourceName) {
                                    throw new GoogleAdsCreationError(
                                        "Google Ads did not return a Demand Gen image Asset resource name.",
                                        502,
                                        upload.googleResponse,
                                    );
                                }
                                if (role === "MARKETING_IMAGE") uploadedMarketingResourceNames.push(upload.resourceName);
                                if (role === "SQUARE_MARKETING_IMAGE") uploadedSquareResourceNames.push(upload.resourceName);
                                if (role === "PORTRAIT_MARKETING_IMAGE") uploadedPortraitResourceNames.push(upload.resourceName);
                                if (role === "TALL_PORTRAIT_MARKETING_IMAGE") uploadedTallPortraitResourceNames.push(upload.resourceName);
                                uploadedGoogleDemandGenAssets.push({
                                    assetId: reference.assetId,
                                    role,
                                    resourceName: upload.resourceName,
                                    resourceId: upload.resourceId,
                                    fileName: file.fileName,
                                });
                            }
                        }

                        for (const reference of carouselCardRefs) {
                            const file = await readOwnedCampaignImageAsset(
                                userId,
                                reference.assetId,
                                { allowConvertibleImageFormats: true },
                            );
                            const imageUpload = await createGoogleAdsImageAsset(
                                context,
                                {
                                    buffer: file.buffer,
                                    name: `${demandName} - Demand Gen carousel card - ${reference.campaignCreativeTarget.assetIndex + 1}`,
                                    originalName: file.fileName,
                                    validateOnly: false,
                                    confirm: true,
                                },
                            );
                            if (!imageUpload.resourceName) {
                                throw new GoogleAdsCreationError(
                                    "Google Ads did not return a carousel card image resource name.",
                                    502,
                                    imageUpload.googleResponse,
                                );
                            }
                            const headline =
                                optionalConfigString(demandDraft, ["headline"], "Demand Gen carousel headline") ??
                                `${demandName.slice(0, 40)}`;
                            const card = await createGoogleAdsDemandGenCarouselCardAsset(
                                context,
                                {
                                    headline: headline.slice(0, 40),
                                    ...(reference.role === "CAROUSEL_CARD"
                                        ? { squareMarketingImageAssetResourceName: imageUpload.resourceName }
                                        : {}),
                                    validateOnly: false,
                                    confirm: true,
                                },
                            );
                            if (!card.resourceName) {
                                throw new GoogleAdsCreationError(
                                    "Google Ads did not return a Demand Gen carousel card Asset resource name.",
                                    502,
                                    card.googleResponse,
                                );
                            }
                            uploadedCarouselCardResourceNames.push(card.resourceName);
                            uploadedGoogleDemandGenAssets.push({
                                assetId: reference.assetId,
                                role: "CAROUSEL_CARD",
                                resourceName: card.resourceName,
                                resourceId: card.resourceId,
                                fileName: file.fileName,
                            });
                        }

                        for (const videoId of
                            (Array.isArray(demandDraft.youtubeVideoIds) ? demandDraft.youtubeVideoIds : [])
                                .flatMap((item: unknown) => typeof item === "string" && item.trim() ? [item.trim()] : [])
                        ) {
                            const videoUpload = await createGoogleAdsYouTubeVideoAsset(
                                context,
                                {
                                    videoId,
                                    videoTitle: `${demandName.slice(0, 75)} - Demand Gen video`,
                                    name: `${demandName.slice(0, 75)} - Demand Gen video`,
                                    validateOnly: false,
                                    confirm: true,
                                },
                            );
                            if (!videoUpload.resourceName) {
                                throw new GoogleAdsCreationError(
                                    "Google Ads did not return a Demand Gen YouTube video Asset resource name.",
                                    502,
                                    videoUpload.googleResponse,
                                );
                            }
                            uploadedVideoResourceNames.push(videoUpload.resourceName);
                            uploadedGoogleDemandGenAssets.push({
                                assetId: null,
                                role: "YOUTUBE_VIDEO",
                                resourceName: videoUpload.resourceName,
                                resourceId: videoUpload.resourceId,
                                fileName: videoId,
                            });
                        }
                    }

                    const channelControls = isRecord(adGroupDraft.demand_gen_ad_group_settings)
                        ? adGroupDraft.demand_gen_ad_group_settings
                        : isRecord(adGroupDraft.demandGenAdGroupSettings)
                            ? adGroupDraft.demandGenAdGroupSettings
                            : null;
                    const selectedChannels = isRecord(channelControls?.channel_controls)
                        ? channelControls.channel_controls.selected_channels
                        : isRecord(channelControls?.channelControls)
                            ? channelControls.channelControls.selectedChannels
                            : null;
                    const channelMap = isRecord(selectedChannels)
                        ? selectedChannels
                        : {};

                    const audienceResourceNames =
                        Array.isArray(adGroupDraft.audienceCriteria)
                            ? adGroupDraft.audienceCriteria.flatMap((item: unknown) =>
                                isRecord(item) && typeof item.audienceResourceName === "string"
                                    ? [item.audienceResourceName.trim()]
                                    : [])
                            : [];

                    const demandInput: CreateGoogleAdsDemandGenCampaignFlowInput = {
                        budget: {
                            name: `${demandName} - Demand Gen Budget`,
                            amount: budgetAmount,
                            period: budgetPeriod === "CUSTOM_PERIOD" ? "CUSTOM_PERIOD" : "DAILY",
                        },
                        campaign: {
                            name: demandName,
                            biddingStrategy: biddingStrategy as CreateGoogleAdsDemandGenCampaignFlowInput["campaign"]["biddingStrategy"],
                            ...(Object.keys(biddingOptions).length ? { biddingOptions: biddingOptions as any } : {}),
                            ...(typeof campaignDraft.startDate === "string" ? { startDate: campaignDraft.startDate } : {}),
                            ...(typeof campaignDraft.endDate === "string" ? { endDate: campaignDraft.endDate } : {}),
                            containsEuPoliticalAdvertising:
                                typeof campaignDraft.contains_eu_political_advertising === "string"
                                    ? campaignDraft.contains_eu_political_advertising as any
                                    : typeof campaignDraft.containsEuPoliticalAdvertising === "string"
                                        ? campaignDraft.containsEuPoliticalAdvertising as any
                                        : "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING",
                        },
                        adGroup: {
                            name: adGroupName,
                            audienceResourceNames,
                            channelControls: {
                                youtubeInFeed: channelMap.youtube_in_feed === true,
                                youtubeInStream: channelMap.youtube_in_stream === true,
                                youtubeShorts: channelMap.youtube_shorts === true,
                                discover: channelMap.discover === true,
                                gmail: channelMap.gmail === true,
                                display: channelMap.display === true,
                                maps: channelMap.maps === true,
                            },
                        },
                        ad: {
                            format: format as "MULTI_ASSET" | "VIDEO_RESPONSIVE" | "CAROUSEL",
                            finalUrl: parsedFinalUrl.toString(),
                            businessName,
                            ...(Array.isArray(demandDraft.headlines)
                                ? { headlines: demandDraft.headlines.filter((item: unknown): item is string => typeof item === "string") }
                                : {}),
                            ...(Array.isArray(demandDraft.descriptions)
                                ? { descriptions: demandDraft.descriptions.filter((item: unknown): item is string => typeof item === "string") }
                                : {}),
                            marketingImageAssetResourceNames: uploadedMarketingResourceNames,
                            squareMarketingImageAssetResourceNames: uploadedSquareResourceNames,
                            portraitMarketingImageAssetResourceNames: uploadedPortraitResourceNames,
                            tallPortraitMarketingImageAssetResourceNames: uploadedTallPortraitResourceNames,
                            logoAssetResourceNames: uploadedLogoResourceNames,
                            youtubeVideoAssetResourceNames: uploadedVideoResourceNames,
                            carouselCardAssetResourceNames: uploadedCarouselCardResourceNames,
                            ...(typeof demandDraft.callToActionText === "string"
                                ? { callToActionText: demandDraft.callToActionText }
                                : {}),
                            ...(typeof demandDraft.headline === "string" ? { headline: demandDraft.headline } : {}),
                            ...(typeof demandDraft.description === "string" ? { description: demandDraft.description } : {}),
                        },
                        locations: Array.isArray(flowInput.locations)
                            ? flowInput.locations as CreateGoogleAdsDemandGenCampaignFlowInput["locations"]
                            : [],
                        languageResourceNames: Array.isArray(flowInput.languages)
                            ? flowInput.languages as CreateGoogleAdsDemandGenCampaignFlowInput["languageResourceNames"]
                            : [],
                        validateOnly: execution.validateOnly,
                        confirm: execution.confirm,
                    };

                    result = await createGoogleAdsDemandGenCampaignFlow(
                        context,
                        demandInput,
                    );
                }

                // Google App campaigns use the MULTI_CHANNEL advertising channel.
                if (campaignType === "APP") {
                    if (
                        process.env.GOOGLE_APP_LIVE_CREATION_ENABLED?.trim().toLowerCase() !== "true" &&
                        !execution.validateOnly
                    ) {
                        throw new CampaignRequestValidationError(
                            "Live Google App campaign creation is disabled for this server. Run validation-only preflight first.",
                        );
                    }
                    const campaignDraft = requireConfigObject(flowInput.campaign, "Google App campaign configuration");
                    const budgetDraft = requireConfigObject(campaignDraft.campaignBudget, "Google App campaignBudget");
                    const adDraft = isRecord(flowInput.ad) ? flowInput.ad : {};
                    const appCampaignSetting = isRecord(campaignDraft.app_campaign_setting)
                        ? campaignDraft.app_campaign_setting
                        : null;
                    const appId = appCampaignSetting
                        ? String(appCampaignSetting.app_id ?? "").trim()
                        : "";
                    const appStore = appCampaignSetting
                        ? String(appCampaignSetting.app_store ?? "").trim().toUpperCase()
                        : "";
                    const subtype = String(campaignDraft.advertising_channel_sub_type ?? "APP_CAMPAIGN").toUpperCase();
                    const biddingStrategyGoalType = appCampaignSetting
                        ? String(appCampaignSetting.bidding_strategy_goal_type ?? "").trim().toUpperCase()
                        : "";
                    if (!appId || !["GOOGLE_APP_STORE", "APPLE_APP_STORE"].includes(appStore)) {
                        throw new CampaignRequestValidationError(
                            "Google App campaigns require a valid store-aware app identity.",
                        );
                    }
                    const budgetAmount = optionalConfigNumber(budgetDraft, ["averageDailyAmount", "totalAmount"], "Google App budget") ?? 0;
                    if (budgetAmount <= 0) {
                        throw new CampaignRequestValidationError("Google App campaigns require a positive campaign budget.");
                    }
                    const campaignName =
                        optionalConfigString(campaignDraft, ["name"], "Google App campaign name") ?? request.name;
                    const biddingStrategy =
                        requireConfigString(campaignDraft, ["biddingStrategy"], "Google App bidding strategy").toUpperCase();
                    const targetCpa = optionalConfigNumber(campaignDraft, ["targetCpaAmount"], "Google App target CPA");
                    const targetRoas = optionalConfigNumber(campaignDraft, ["targetRoasAmount", "targetRoas"], "Google App target ROAS");
                    const headlines = Array.isArray(adDraft.headlines)
                        ? adDraft.headlines.flatMap((item: unknown) => typeof item === "string" ? [item.trim()] : [])
                        : [];
                    const descriptions = Array.isArray(adDraft.descriptions)
                        ? adDraft.descriptions.flatMap((item: unknown) => typeof item === "string" ? [item.trim()] : [])
                        : [];
                    if (headlines.length < 2 || descriptions.length < 1) {
                        throw new CampaignRequestValidationError(
                            "Google App campaigns require at least two headlines and one description.",
                        );
                    }
                    const appInput: CreateGoogleAdsAppCampaignFlowInput = {
                        budget: {
                            name: `${campaignName} - App Budget`,
                            amount: budgetAmount,
                            period: String(budgetDraft.period ?? "DAILY").toUpperCase() === "CUSTOM_PERIOD"
                                ? "CUSTOM_PERIOD"
                                : "DAILY",
                        },
                        campaign: {
                            name: campaignName,
                            subtype: subtype as CreateGoogleAdsAppCampaignFlowInput["campaign"]["subtype"],
                            appId,
                            appStore: appStore as "GOOGLE_APP_STORE" | "APPLE_APP_STORE",
                            biddingStrategyGoalType: biddingStrategyGoalType as CreateGoogleAdsAppCampaignFlowInput["campaign"]["biddingStrategyGoalType"],
                            biddingStrategy: biddingStrategy as CreateGoogleAdsAppCampaignFlowInput["campaign"]["biddingStrategy"],
                            ...((targetCpa !== undefined && targetCpa !== null) ||
                            (targetRoas !== undefined && targetRoas !== null)
                                ? {
                                      biddingOptions: {
                                          ...(targetCpa !== undefined && targetCpa !== null ? { targetCpa } : {}),
                                          ...(targetRoas !== undefined && targetRoas !== null ? { targetRoas } : {}),
                                      },
                                  }
                                : {}),
                            ...(typeof campaignDraft.startDate === "string" ? { startDate: campaignDraft.startDate } : {}),
                            ...(typeof campaignDraft.endDate === "string" ? { endDate: campaignDraft.endDate } : {}),
                            containsEuPoliticalAdvertising:
                                typeof campaignDraft.contains_eu_political_advertising === "string"
                                    ? campaignDraft.contains_eu_political_advertising as any
                                    : "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING",
                            selectiveConversionActionResourceNames:
                                Array.isArray(campaignDraft.selectiveConversionActions)
                                    ? campaignDraft.selectiveConversionActions.flatMap((item: unknown) =>
                                        typeof item === "string" ? [item.trim()] : [])
                                    : [],
                        },
                        adGroup: {
                            name:
                                isRecord(flowInput.adGroup) && typeof flowInput.adGroup.name === "string"
                                    ? flowInput.adGroup.name
                                    : `${campaignName} - App Ad Group`,
                            audienceResourceNames: [],
                        },
                        assets: {
                            headlineAssets: headlines,
                            descriptionAssets: descriptions,
                            imageAssetResourceNames: Array.isArray(adDraft.imageAssetResourceNames)
                                ? adDraft.imageAssetResourceNames
                                : [],
                            youtubeVideoAssetResourceNames: Array.isArray(adDraft.youtubeVideoAssetResourceNames)
                                ? adDraft.youtubeVideoAssetResourceNames
                                : [],
                        },
                        locations: Array.isArray(flowInput.locations)
                            ? flowInput.locations as CreateGoogleAdsAppCampaignFlowInput["locations"]
                            : [],
                        languages: Array.isArray(flowInput.languages)
                            ? flowInput.languages as CreateGoogleAdsAppCampaignFlowInput["languages"]
                            : [],
                        validateOnly: execution.validateOnly,
                        confirm: execution.confirm,
                    };
                    result = await createGoogleAdsAppCampaignFlow(context, appInput);
                }

                // Standard Performance Max uses campaign-level brand assets and
                // Asset Group asset links. Its private Asset Library media must be
                // uploaded to this Google Ads customer before the campaign flow runs.
                if (campaignType === "PERFORMANCE_MAX") {
                    const campaignDraft = requireConfigObject(
                        flowInput.campaign,
                        "Google Performance Max campaign configuration",
                    );
                    const budgetDraft = requireConfigObject(
                        campaignDraft.campaignBudget,
                        "Google Performance Max campaignBudget",
                    );
                    const assetGroupDraft = requireConfigObject(
                        flowInput.assetGroup,
                        "Google Performance Max assetGroup",
                    );
                    const textAssets = requireConfigObject(
                        assetGroupDraft.textAssets,
                        "Google Performance Max assetGroup.textAssets",
                    );

                    const pmaxReferences = getGooglePmaxCampaignImageReferences(
                        selectedAssetReferences,
                    );
                    const pmaxImagesByFieldType = new Map<string, GooglePmaxImageCampaignReference[]>();
                    for (const reference of pmaxReferences) {
                        const current = pmaxImagesByFieldType.get(reference.fieldType) ?? [];
                        current.push(reference);
                        pmaxImagesByFieldType.set(reference.fieldType, current);
                    }

                    const logoReferences = pmaxImagesByFieldType.get("LOGO") ?? [];
                    const landscapeLogoReferences = pmaxImagesByFieldType.get("LANDSCAPE_LOGO") ?? [];
                    const marketingImageReferences = pmaxImagesByFieldType.get("MARKETING_IMAGE") ?? [];
                    const squareImageReferences = pmaxImagesByFieldType.get("SQUARE_MARKETING_IMAGE") ?? [];
                    const portraitImageReferences = pmaxImagesByFieldType.get("PORTRAIT_MARKETING_IMAGE") ?? [];

                    if (logoReferences.length === 0) {
                        throw new CampaignRequestValidationError(
                            "Google Performance Max requires at least one Logo asset from the Asset Library.",
                        );
                    }
                    if (marketingImageReferences.length === 0 || squareImageReferences.length === 0) {
                        throw new CampaignRequestValidationError(
                            "Google Performance Max requires at least one landscape image and one square image assigned to the Asset Group.",
                        );
                    }

                    const pmaxName =
                        optionalConfigString(campaignDraft, ["name"], "Performance Max campaign name") ??
                        request.name;
                    const assetGroupName = requireConfigString(
                        assetGroupDraft,
                        ["name"],
                        "Performance Max Asset Group name",
                    );
                    const finalUrls = readPmaxStringArray(
                        assetGroupDraft.final_urls ?? assetGroupDraft.finalUrls,
                        "Performance Max final_urls",
                    );
                    if (finalUrls.length === 0) {
                        throw new CampaignRequestValidationError(
                            "Google Performance Max requires at least one Asset Group final URL.",
                        );
                    }
                    for (const finalUrl of finalUrls) {
                        try {
                            const parsed = new URL(finalUrl);
                            if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
                        } catch {
                            throw new CampaignRequestValidationError(
                                `Invalid Google Performance Max final URL: ${finalUrl}`,
                            );
                        }
                    }

                    const headlines = readPmaxStringArray(textAssets.headlines, "Performance Max headlines");
                    const longHeadlines = readPmaxStringArray(textAssets.longHeadlines, "Performance Max longHeadlines");
                    const descriptions = readPmaxStringArray(textAssets.descriptions, "Performance Max descriptions");
                    const businessName = requireConfigString(
                        textAssets,
                        ["businessName"],
                        "Performance Max business name",
                    );

                    if (headlines.length < 3 || headlines.length > 15 || headlines.some((value) => value.length > 30)) {
                        throw new CampaignRequestValidationError(
                            "Performance Max requires 3–15 headlines, each no longer than 30 characters.",
                        );
                    }
                    if (longHeadlines.length < 1 || longHeadlines.length > 5 || longHeadlines.some((value) => value.length > 90)) {
                        throw new CampaignRequestValidationError(
                            "Performance Max requires 1–5 long headlines, each no longer than 90 characters.",
                        );
                    }
                    if (
                        descriptions.length < 2 ||
                        descriptions.length > 5 ||
                        descriptions.some((value) => value.length > 90) ||
                        !descriptions.some((value) => value.length <= 60)
                    ) {
                        throw new CampaignRequestValidationError(
                            "Performance Max requires 2–5 descriptions (maximum 90 characters) and at least one description of 60 characters or fewer.",
                        );
                    }
                    if (businessName.length > 25) {
                        throw new CampaignRequestValidationError(
                            "Performance Max business name must not exceed 25 characters.",
                        );
                    }

                    const biddingStrategy = optionalConfigString(
                        campaignDraft,
                        ["biddingStrategy"],
                        "Performance Max biddingStrategy",
                    )?.toUpperCase();
                    if (
                        campaignDraft.biddingMode === "PORTFOLIO" ||
                        optionalConfigString(campaignDraft, ["portfolioBiddingStrategyResourceName"], "Performance Max portfolio strategy")
                    ) {
                        throw new CampaignRequestValidationError(
                            "Standard Performance Max currently supports standard Maximize Conversions or Maximize Conversion Value bidding, not portfolio bidding.",
                        );
                    }
                    if (![
                        "MAXIMIZE_CONVERSIONS",
                        "MAXIMIZE_CONVERSION_VALUE",
                    ].includes(biddingStrategy ?? "")) {
                        throw new CampaignRequestValidationError(
                            "Select Maximize Conversions or Maximize Conversion Value for Standard Performance Max bidding.",
                        );
                    }

                    const budgetPeriod = String(budgetDraft.period ?? "DAILY").toUpperCase();
                    if (!["DAILY", "CUSTOM_PERIOD"].includes(budgetPeriod)) {
                        throw new CampaignRequestValidationError(
                            "Performance Max budget period must be DAILY or CUSTOM_PERIOD.",
                        );
                    }
                    const budgetAmount = optionalConfigNumber(
                        budgetDraft,
                        budgetPeriod === "CUSTOM_PERIOD"
                            ? ["totalAmount"]
                            : ["averageDailyAmount"],
                        "Performance Max budget amount",
                    );
                    if (budgetAmount === undefined || budgetAmount <= 0) {
                        throw new CampaignRequestValidationError(
                            "Enter a Performance Max budget amount greater than zero.",
                        );
                    }
                    const startDate = normalizePmaxDate(campaignDraft.startDate, "Performance Max startDate");
                    const endDate = normalizePmaxDate(campaignDraft.endDate, "Performance Max endDate");
                    if (budgetPeriod === "CUSTOM_PERIOD" && (!startDate || !endDate)) {
                        throw new CampaignRequestValidationError(
                            "A Performance Max campaign-total budget requires both start and end dates.",
                        );
                    }
                    if (startDate && endDate && endDate <= startDate) {
                        throw new CampaignRequestValidationError(
                            "Performance Max endDate must be later than startDate.",
                        );
                    }

                    const rawVideoIds = readPmaxStringArray(
                        assetGroupDraft.youtubeVideoIds,
                        "Performance Max youtubeVideoIds",
                    );
                    if (rawVideoIds.length > 15) {
                        throw new CampaignRequestValidationError(
                            "Performance Max supports at most 15 YouTube video assets per Asset Group.",
                        );
                    }
                    const videoTitles = readPmaxStringArray(
                        assetGroupDraft.youtubeVideoTitles,
                        "Performance Max youtubeVideoTitles",
                    );
                    if (videoTitles.length > 0 && videoTitles.length !== rawVideoIds.length) {
                        throw new CampaignRequestValidationError(
                            "youtubeVideoTitles must contain one title for each YouTube video ID.",
                        );
                    }
                    if (videoTitles.some((title) => title.length > 100)) {
                        throw new CampaignRequestValidationError(
                            "Each Performance Max YouTube video title must not exceed 100 characters.",
                        );
                    }
                    const seenVideoIds = new Set<string>();
                    for (const videoId of rawVideoIds) {
                        if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
                            throw new CampaignRequestValidationError(
                                `Invalid YouTube video ID for Performance Max: ${videoId}`,
                            );
                        }
                        if (seenVideoIds.has(videoId)) {
                            throw new CampaignRequestValidationError(
                                `Duplicate Performance Max YouTube video ID: ${videoId}`,
                            );
                        }
                        seenVideoIds.add(videoId);
                    }

                    const brandGuidelinesEnabled = flowInput.brandGuidelinesEnabled !== false;
                    if (
                        flowInput.brandGuidelinesEnabled !== undefined &&
                        typeof flowInput.brandGuidelinesEnabled !== "boolean"
                    ) {
                        throw new CampaignRequestValidationError(
                            "brandGuidelinesEnabled must be a boolean.",
                        );
                    }
                    if (logoReferences.length > 5 || landscapeLogoReferences.length > (brandGuidelinesEnabled ? 4 : 20)) {
                        throw new CampaignRequestValidationError(
                            "Performance Max supports up to five square logos and up to four additional landscape logos when brand guidelines are enabled.",
                        );
                    }
                    if (brandGuidelinesEnabled && logoReferences.length + landscapeLogoReferences.length > 5) {
                        throw new CampaignRequestValidationError(
                            "With brand guidelines enabled, use at most five combined Logo and Landscape Logo assets.",
                        );
                    }
                    if (
                        marketingImageReferences.length > 20 ||
                        squareImageReferences.length > 20 ||
                        portraitImageReferences.length > 20
                    ) {
                        throw new CampaignRequestValidationError(
                            "Each Performance Max marketing image slot supports at most 20 images.",
                        );
                    }

                    const rawCampaignCriteria = isRecord(campaignDraft.campaignCriteria)
                        ? campaignDraft.campaignCriteria
                        : {};
                    const locationResourceNames = readPmaxStringArray(
                        rawCampaignCriteria.locationResourceNames,
                        "Performance Max locationResourceNames",
                    );
                    const rawLocationTargets = rawCampaignCriteria.locationTargets;
                    const locationTargets: Array<{
                        geoTargetConstantResourceName: string;
                        negative: boolean;
                    }> = rawLocationTargets === undefined
                        ? locationResourceNames.map((geoTargetConstantResourceName) => ({
                            geoTargetConstantResourceName,
                            negative: false,
                        }))
                        : (() => {
                            if (!Array.isArray(rawLocationTargets) || rawLocationTargets.length > 1000) {
                                throw new CampaignRequestValidationError(
                                    "Performance Max locationTargets must be an array containing no more than 1000 entries.",
                                );
                            }

                            const seenLocationTargets = new Set<string>();
                            return rawLocationTargets.map((rawTarget, index) => {
                                if (!isRecord(rawTarget)) {
                                    throw new CampaignRequestValidationError(
                                        `Performance Max locationTargets[${index}] must be an object.`,
                                    );
                                }

                                const geoTargetConstantResourceName =
                                    typeof rawTarget.geoTargetConstantResourceName === "string"
                                        ? rawTarget.geoTargetConstantResourceName.trim()
                                        : "";
                                if (!/^geoTargetConstants\/\d+$/.test(geoTargetConstantResourceName)) {
                                    throw new CampaignRequestValidationError(
                                        `Performance Max locationTargets[${index}] has an invalid Geo Target Constant resource name.`,
                                    );
                                }

                                const negative = rawTarget.negative === undefined
                                    ? false
                                    : rawTarget.negative;
                                if (typeof negative !== "boolean") {
                                    throw new CampaignRequestValidationError(
                                        `Performance Max locationTargets[${index}].negative must be a boolean.`,
                                    );
                                }

                                if (seenLocationTargets.has(geoTargetConstantResourceName)) {
                                    throw new CampaignRequestValidationError(
                                        `Performance Max location target ${geoTargetConstantResourceName} is duplicated or both included and excluded.`,
                                    );
                                }
                                seenLocationTargets.add(geoTargetConstantResourceName);

                                return {
                                    geoTargetConstantResourceName,
                                    negative,
                                };
                            });
                        })();
                    const proximities = readGoogleProximityTargets(
                        rawCampaignCriteria.proximities,
                    );
                    if (locationTargets.length + proximities.length > 1000) {
                        throw new CampaignRequestValidationError(
                            "Performance Max supports no more than 1000 combined location and proximity targets.",
                        );
                    }
                    const languageResourceNames = readPmaxStringArray(
                        rawCampaignCriteria.languageResourceNames,
                        "Performance Max languageResourceNames",
                    );
                    const searchThemes = readPmaxStringArray(
                        assetGroupDraft.searchThemes,
                        "Performance Max searchThemes",
                    );
                    const rawAudienceSignals = isRecord(assetGroupDraft.audienceSignals)
                        ? assetGroupDraft.audienceSignals
                        : {};
                    const audienceResourceNames = readPmaxStringArray(
                        rawAudienceSignals.audienceResourceNames,
                        "Performance Max audienceResourceNames",
                    );
                    const negativeKeywords = readPmaxNegativeKeywords(
                        flowInput.negativeKeywords ?? campaignDraft.negativeKeywords,
                    );

                    // Validate and normalize every selected image before the first
                    // Google Ads asset upload. Originals remain untouched.
                    const pendingPmaxUploads: Array<{
                        reference: GooglePmaxImageCampaignReference;
                        file: Awaited<ReturnType<typeof readOwnedCampaignImageAsset>> & {
                            mimeType: "image/jpeg" | "image/png";
                        };
                    }> = [];
                    for (const reference of pmaxReferences) {
                        const sourceFile = await readOwnedCampaignImageAsset(
                            userId,
                            reference.assetId,
                            { allowConvertibleImageFormats: true },
                        );
                        const normalized = await normalizeGooglePmaxImage(
                            {
                                buffer: sourceFile.buffer,
                                fileName: sourceFile.fileName,
                            },
                            reference.fieldType,
                        );
                        pendingPmaxUploads.push({
                            reference,
                            file: {
                                ...sourceFile,
                                buffer: normalized.buffer,
                                fileName: normalized.fileName,
                                mimeType: normalized.mimeType,
                                width: normalized.width,
                                height: normalized.height,
                            },
                        });
                    }

                    // Validate every Asset upload request with Google before any
                    // live upload. validateOnly:true does not create provider assets.
                    const pmaxAssetUploadValidationResponses: unknown[] = [];
                    for (const pendingUpload of pendingPmaxUploads) {
                        const validation = await createGoogleAdsImageAsset(
                            context,
                            {
                                buffer: pendingUpload.file.buffer,
                                name: `${pmaxName} - ${pendingUpload.reference.fieldType} - ${pendingUpload.reference.campaignCreativeTarget.assetIndex + 1}`,
                                originalName: pendingUpload.file.fileName,
                                validateOnly: true,
                                confirm: false,
                            },
                        );
                        pmaxAssetUploadValidationResponses.push(validation.googleResponse);
                    }
                    for (const [index, videoId] of rawVideoIds.entries()) {
                        const videoTitle = videoTitles[index] || `${pmaxName.slice(0, 75)} video ${index + 1}`;
                        const validation = await createGoogleAdsYouTubeVideoAsset(
                            context,
                            {
                                videoId,
                                videoTitle,
                                name: `${pmaxName} - YouTube video ${index + 1}`,
                                validateOnly: true,
                                confirm: false,
                            },
                        );
                        pmaxAssetUploadValidationResponses.push(validation.googleResponse);
                    }

                    if (execution.validateOnly) {
                        // Campaign + Asset Group validation requires real uploaded
                        // Asset resource names. Do not manufacture resource names or
                        // create media just to validate; report this boundary clearly.
                        result = {
                            validateOnly: true,
                            operationCount: pmaxAssetUploadValidationResponses.length,
                            temporaryResourceNames: {
                                budget: "",
                                campaign: "",
                                assetGroups: [],
                            },
                            createdResources: null,
                            googleResponse: pmaxAssetUploadValidationResponses[0] ?? null,
                            relatedGoogleResponses: pmaxAssetUploadValidationResponses.slice(1),
                            assetUploadRequired: true,
                            validationWarnings: [
                                "Local Performance Max configuration and private media checks passed. Google Ads VALIDATE_ONLY accepted each image/YouTube Asset upload request. The Campaign, budget, brand links and Asset Group link mutation is deferred until LIVE execution because the Asset Group must reference real Google Ads Asset resource names.",
                            ],
                        };
                    } else {
                        if (execution.confirm !== true) {
                            throw new CampaignRequestValidationError(
                                "Live Google Performance Max creation requires execution.confirm:true.",
                            );
                        }

                        // Upload all private image derivatives and record each returned
                        // resource name immediately so failures can be reconciled later.
                        for (const pendingUpload of pendingPmaxUploads) {
                            const uploadResult = await createGoogleAdsImageAsset(
                                context,
                                {
                                    buffer: pendingUpload.file.buffer,
                                    name: `${pmaxName} - ${pendingUpload.reference.fieldType} - ${pendingUpload.reference.campaignCreativeTarget.assetIndex + 1}`,
                                    originalName: pendingUpload.file.fileName,
                                    validateOnly: false,
                                    confirm: true,
                                },
                            );
                            if (!uploadResult.resourceName) {
                                throw new GoogleAdsCreationError(
                                    `Google Ads did not return a ${pendingUpload.reference.fieldType} asset resource name.`,
                                    502,
                                    uploadResult.googleResponse,
                                );
                            }
                            uploadedGooglePmaxAssets.push({
                                assetId: pendingUpload.reference.assetId,
                                fieldType: pendingUpload.reference.fieldType,
                                resourceName: uploadResult.resourceName,
                                resourceId: uploadResult.resourceId,
                                fileName: pendingUpload.file.fileName,
                            });
                        }

                        // The frontend currently collects YouTube IDs rather than a
                        // private MP4 file. Only YouTube-hosted IDs can fill this slot.
                        for (const [index, videoId] of rawVideoIds.entries()) {
                            const videoTitle = videoTitles[index] || `${pmaxName.slice(0, 75)} video ${index + 1}`;
                            const uploadResult = await createGoogleAdsYouTubeVideoAsset(
                                context,
                                {
                                    videoId,
                                    videoTitle,
                                    name: `${pmaxName} - YouTube video ${index + 1}`,
                                    validateOnly: false,
                                    confirm: true,
                                },
                            );
                            if (!uploadResult.resourceName) {
                                throw new GoogleAdsCreationError(
                                    `Google Ads did not return a YouTube video asset resource name for video ${index + 1}.`,
                                    502,
                                    uploadResult.googleResponse,
                                );
                            }
                            uploadedGooglePmaxAssets.push({
                                assetId: null,
                                fieldType: "YOUTUBE_VIDEO",
                                resourceName: uploadResult.resourceName,
                                resourceId: uploadResult.resourceId,
                                fileName: videoTitle,
                            });
                        }

                        const getUploadedResources = (fieldType: string) =>
                            uploadedGooglePmaxAssets
                                .filter((asset) => asset.fieldType === fieldType)
                                .map((asset) => asset.resourceName);
                        const pmaxBrandingDraft = isRecord(campaignDraft.branding)
                            ? campaignDraft.branding
                            : {};
                        const targetCpaAmount = optionalConfigNumber(
                            campaignDraft,
                            ["targetCpaAmount"],
                            "Performance Max target CPA",
                        );
                        const targetRoas = optionalConfigNumber(
                            campaignDraft,
                            ["targetRoas"],
                            "Performance Max target ROAS",
                        );
                        const biddingOptions: Record<string, number> = {};
                        if (targetCpaAmount !== undefined) biddingOptions.targetCpa = targetCpaAmount;
                        if (targetRoas !== undefined) biddingOptions.targetRoas = targetRoas;

                        const pmaxInput: CreateGoogleAdsPerformanceMaxCampaignFlowInput = {
                            budget: {
                                name: `${pmaxName} - Performance Max Budget`,
                                amount: budgetAmount,
                                period: budgetPeriod as "DAILY" | "CUSTOM_PERIOD",
                            },
                            campaign: {
                                name: pmaxName,
                                biddingStrategy: biddingStrategy as "MAXIMIZE_CONVERSIONS" | "MAXIMIZE_CONVERSION_VALUE",
                                ...(Object.keys(biddingOptions).length > 0
                                    ? { biddingOptions: biddingOptions as any }
                                    : {}),
                                ...(startDate ? { startDate } : {}),
                                ...(endDate ? { endDate } : {}),
                                ...(typeof campaignDraft.contains_eu_political_advertising === "string"
                                    ? { containsEuPoliticalAdvertising: campaignDraft.contains_eu_political_advertising }
                                    : {}),
                                brandGuidelinesEnabled,
                                branding: {
                                    businessName,
                                    logoAssetResourceNames: getUploadedResources("LOGO"),
                                    landscapeLogoAssetResourceNames: getUploadedResources("LANDSCAPE_LOGO"),
                                    ...(typeof pmaxBrandingDraft.mainColor === "string" && pmaxBrandingDraft.mainColor.trim()
                                        ? { mainColor: pmaxBrandingDraft.mainColor.trim() }
                                        : {}),
                                    ...(typeof pmaxBrandingDraft.accentColor === "string" && pmaxBrandingDraft.accentColor.trim()
                                        ? { accentColor: pmaxBrandingDraft.accentColor.trim() }
                                        : {}),
                                    ...(typeof pmaxBrandingDraft.predefinedFontFamily === "string" && pmaxBrandingDraft.predefinedFontFamily.trim()
                                        ? { predefinedFontFamily: pmaxBrandingDraft.predefinedFontFamily.trim() as any }
                                        : {}),
                                },
                                ...(isRecord(campaignDraft.assetAutomation)
                                    ? { assetAutomation: campaignDraft.assetAutomation as any }
                                    : isRecord(flowInput.assetAutomation)
                                        ? { assetAutomation: flowInput.assetAutomation as any }
                                        : {}),
                            },
                            assetGroups: [
                                {
                                    name: assetGroupName,
                                    finalUrls,
                                    headlines,
                                    longHeadlines,
                                    descriptions,
                                    mediaAssets: [
                                        ...getUploadedResources("MARKETING_IMAGE").map((assetResourceName) => ({
                                            assetResourceName,
                                            fieldType: "MARKETING_IMAGE" as const,
                                        })),
                                        ...getUploadedResources("SQUARE_MARKETING_IMAGE").map((assetResourceName) => ({
                                            assetResourceName,
                                            fieldType: "SQUARE_MARKETING_IMAGE" as const,
                                        })),
                                        ...getUploadedResources("PORTRAIT_MARKETING_IMAGE").map((assetResourceName) => ({
                                            assetResourceName,
                                            fieldType: "PORTRAIT_MARKETING_IMAGE" as const,
                                        })),
                                        ...getUploadedResources("YOUTUBE_VIDEO").map((assetResourceName) => ({
                                            assetResourceName,
                                            fieldType: "YOUTUBE_VIDEO" as const,
                                        })),
                                    ],
                                    ...(typeof assetGroupDraft.callToAction === "string" && assetGroupDraft.callToAction.trim()
                                        ? { callToAction: assetGroupDraft.callToAction.trim() as any }
                                        : {}),
                                    ...(audienceResourceNames.length > 0
                                        ? { audienceSignals: audienceResourceNames.map((audienceResourceName) => ({ audienceResourceName })) }
                                        : {}),
                                    ...(searchThemes.length > 0 ? { searchThemes } : {}),
                                },
                            ],
                            ...(locationTargets.length > 0
                                ? { locations: locationTargets }
                                : {}),
                            ...(proximities.length > 0 ? { proximities } : {}),
                            ...(languageResourceNames.length > 0
                                ? { languages: languageResourceNames.map((languageConstantResourceName) => ({ languageConstantResourceName })) }
                                : {}),
                            ...(negativeKeywords.length > 0 ? { negativeKeywords } : {}),
                            ...(Array.isArray(flowInput.urlExclusions)
                                ? { urlExclusions: flowInput.urlExclusions as CreateGoogleAdsPerformanceMaxCampaignFlowInput["urlExclusions"] }
                                : {}),
                            validateOnly: false,
                            confirm: true,
                        };

                        result = await createGoogleAdsPerformanceMaxCampaignFlow(
                            context,
                            pmaxInput,
                        );
                        result.assetUploadValidationResponses = pmaxAssetUploadValidationResponses;
                    }
                }

                // 3. Dispatch to the correct campaign workflow.
                if (campaignType === "SEARCH") {
                    result = await createGoogleAdsCampaignFlow(
                        context,
                        flowInput as CreateGoogleAdsSearchCampaignFlowInput,
                    );
                } else if (campaignType === "DISPLAY") {
                    result = await createGoogleAdsDisplayCampaignFlow(
                        context,
                        flowInput as CreateGoogleAdsDisplayCampaignFlowInput,
                    );
                } else if (campaignType === "DEMAND_GEN") {
                    // Demand Gen is handled above after private Asset Library media
                    // is uploaded or excluded from validate-only preflight.
                } else if (campaignType === "APP") {
                    // App campaigns are handled above in the App-specific flow.
                } else if (campaignType !== "DISPLAY" && campaignType !== "PERFORMANCE_MAX") {
                    throw new Error(
                        `Google Ads ${campaignType} campaign creation is not yet connected to the global execution route.`,
                    );
                }

                if (!result) {
                    throw new Error(
                        `Google Ads ${campaignType} campaign flow did not return an execution result.`,
                    );
                }



                // 3. Execute the complete Google Search campaign flow.

                // const result = await createGoogleAdsCampaignFlow(context, flowInput);

                const googleProvider = campaign.providers.googleAds;

                if (!googleProvider) {
                    throw new Error("Google Ads campaign data was not initialized.");
                }

                // 4. Update provider creation status.

                googleProvider.creationStatus = result.validateOnly
                    ? "validated"
                    : "created";

                googleProvider.lastError = null;
                googleProvider.lastErrorStatusCode = null;

                // 5. Save real resources only after live creation.

                /*if (!result.validateOnly && result.createdResources) {
                    const resources = result.createdResources;

                    googleProvider.providerCampaignResourceName = resources.campaign;

                    googleProvider.providerCampaignId =
                        resources.campaign.split("/").at(-1) ?? null;

                    googleProvider.providerStatus = "PAUSED";
                    googleProvider.deliveryStatus = "PAUSED";
                    googleProvider.lastSyncedAt = new Date();

                    googleProvider.resources = [
                        {
                            resourceType: "campaignBudget",
                            resourceName: resources.budget,
                        },
                        {
                            resourceType: "campaign",
                            resourceName: resources.campaign,
                        },
                        {
                            resourceType: "adGroup",
                            resourceName: resources.adGroup,
                        },
                        ...resources.locationCriteria.map((resourceName: any) => ({
                            resourceType: "locationCriterion",
                            resourceName,
                        })),
                        ...resources.positiveKeywords.map((resourceName: any) => ({
                            resourceType: "positiveKeyword",
                            resourceName,
                        })),
                        ...resources.negativeKeywords.map((resourceName: any) => ({
                            resourceType: "negativeKeyword",
                            resourceName,
                        })),
                        {
                            resourceType: "responsiveSearchAd",
                            resourceName: resources.responsiveSearchAd,
                        },
                    ];
                }*/

                if (!result.validateOnly && result.createdResources) {
                    const resources = result.createdResources;

                    googleProvider.providerCampaignResourceName =
                        resources.campaign;

                    googleProvider.providerCampaignId =
                        resources.campaign.split("/").at(-1) ?? null;

                    googleProvider.providerStatus = "PAUSED";
                    googleProvider.deliveryStatus = "PAUSED";
                    googleProvider.lastSyncedAt = new Date();

                    const savedResources: Array<{
                        resourceType: string;
                        resourceName: string;
                    }> = [
                            {
                                resourceType: "campaignBudget",
                                resourceName: resources.budget,
                            },
                            {
                                resourceType: "campaign",
                                resourceName: resources.campaign,
                            },
                        ];

                    if (campaignType === "SEARCH") {
                        savedResources.push(
                            {
                                resourceType: "adGroup",
                                resourceName: resources.adGroup,
                            },
                            ...resources.locationCriteria.map(
                                (resourceName: string) => ({
                                    resourceType: "locationCriterion",
                                    resourceName,
                                }),
                            ),
                            ...resources.positiveKeywords.map(
                                (resourceName: string) => ({
                                    resourceType: "positiveKeyword",
                                    resourceName,
                                }),
                            ),
                            ...resources.negativeKeywords.map(
                                (resourceName: string) => ({
                                    resourceType: "negativeKeyword",
                                    resourceName,
                                }),
                            ),
                            {
                                resourceType: "responsiveSearchAd",
                                resourceName: resources.responsiveSearchAd,
                            },
                        );
                    }

                    if (campaignType === "DISPLAY") {
                        savedResources.push(
                            {
                                resourceType: "adGroup",
                                resourceName: resources.adGroup,
                            },
                            ...resources.locationCriteria.map(
                                (resourceName: string) => ({
                                    resourceType: "locationCriterion",
                                    resourceName,
                                }),
                            ),
                            ...resources.proximityCriteria.map((resourceName: string) => ({
                                resourceType: "proximityCriterion",
                                resourceName,
                            })),
                            ...resources.languageCriteria.map(
                                (resourceName: string) => ({
                                    resourceType: "languageCriterion",
                                    resourceName,
                                }),
                            ),
                            ...resources.audienceCriteria.map(
                                (resourceName: string) => ({
                                    resourceType: "audienceCriterion",
                                    resourceName,
                                }),
                            ),
                        );

                        if (resources.responsiveDisplayAd) {
                            savedResources.push({
                                resourceType: "responsiveDisplayAd",
                                resourceName: resources.responsiveDisplayAd,
                            });
                        }
                    }

                    if (campaignType === "DISPLAY") {
                        savedResources.push(
                            ...uploadedGoogleDisplayAssets.map((asset) => ({
                                resourceType: "imageAsset",
                                resourceName: asset.resourceName,
                            })),
                        );
                    }

                    if (campaignType === "PERFORMANCE_MAX") {
                        savedResources.push(
                            ...resources.assets.map((resourceName: string) => ({
                                resourceType: "textAsset",
                                resourceName,
                            })),
                            ...resources.campaignAssets.map((resourceName: string) => ({
                                resourceType: "campaignAsset",
                                resourceName,
                            })),
                            ...resources.assetGroups.flatMap((assetGroup: any) => [
                                {
                                    resourceType: "assetGroup",
                                    resourceName: assetGroup.assetGroup,
                                },
                                ...assetGroup.assetGroupAssets.map((resourceName: string) => ({
                                    resourceType: "assetGroupAsset",
                                    resourceName,
                                })),
                                ...assetGroup.assetGroupSignals.map((resourceName: string) => ({
                                    resourceType: "assetGroupSignal",
                                    resourceName,
                                })),
                            ]),
                            ...resources.locationCriteria.map((resourceName: string) => ({
                                resourceType: "locationCriterion",
                                resourceName,
                            })),
                            ...resources.proximityCriteria.map((resourceName: string) => ({
                                resourceType: "proximityCriterion",
                                resourceName,
                            })),
                            ...resources.languageCriteria.map((resourceName: string) => ({
                                resourceType: "languageCriterion",
                                resourceName,
                            })),
                            ...resources.negativeKeywords.map((resourceName: string) => ({
                                resourceType: "negativeKeyword",
                                resourceName,
                            })),
                            ...resources.urlExclusions.map((resourceName: string) => ({
                                resourceType: "urlExclusion",
                                resourceName,
                            })),
                            ...uploadedGooglePmaxAssets.map((asset) => ({
                                resourceType: asset.fieldType === "YOUTUBE_VIDEO"
                                    ? "youtubeVideoAsset"
                                    : "imageAsset",
                                resourceName: asset.resourceName,
                            })),
                        );
                    }

                    if (campaignType === "DEMAND_GEN") {
                        savedResources.push(
                            {
                                resourceType: "adGroup",
                                resourceName: resources.adGroup,
                            },
                            {
                                resourceType: "demandGenAd",
                                resourceName: resources.ad,
                            },
                            ...resources.locationCriteria.map((resourceName: string) => ({
                                resourceType: "locationCriterion",
                                resourceName,
                            })),
                            ...resources.languageCriteria.map((resourceName: string) => ({
                                resourceType: "languageCriterion",
                                resourceName,
                            })),
                            ...resources.audienceCriteria.map((resourceName: string) => ({
                                resourceType: "audienceCriterion",
                                resourceName,
                            })),
                            ...uploadedGoogleDemandGenAssets.map((asset) => ({
                                resourceType: asset.role === "YOUTUBE_VIDEO"
                                    ? "youtubeVideoAsset"
                                    : "imageAsset",
                                resourceName: asset.resourceName,
                            })),
                        );
                    }

                    googleProvider.resources = savedResources;
                }

                if (campaignType === "DISPLAY") {
                    const existingConfiguration = isRecord(googleProvider.configuration)
                        ? googleProvider.configuration
                        : {};
                    googleProvider.configuration = {
                        ...existingConfiguration,
                        googleDisplayUploadedAssets: uploadedGoogleDisplayAssets,
                    };
                    campaign.markModified("providers.googleAds.configuration");
                }

                if (campaignType === "PERFORMANCE_MAX") {
                    const existingConfiguration = isRecord(googleProvider.configuration)
                        ? googleProvider.configuration
                        : {};
                    googleProvider.configuration = {
                        ...existingConfiguration,
                        googlePmaxUploadedAssets: uploadedGooglePmaxAssets,
                    };
                    campaign.markModified("providers.googleAds.configuration");
                }

                if (campaignType === "DEMAND_GEN") {
                    const existingConfiguration = isRecord(googleProvider.configuration)
                        ? googleProvider.configuration
                        : {};
                    googleProvider.configuration = {
                        ...existingConfiguration,
                        googleDemandGenUploadedAssets: uploadedGoogleDemandGenAssets,
                    };
                    campaign.markModified("providers.googleAds.configuration");
                }

                campaign.markModified("providers.googleAds");

                appendCampaignAudit(campaign, {
                    actorUserId: userId,
                    action: "CREATE",
                    provider: "googleAds",
                    providerCampaignId: googleProvider.providerCampaignId ?? null,
                    providerResourceNames: googleProvider.resources
                        ?.flatMap((resource: any) =>
                            typeof resource.resourceName === "string"
                                ? [resource.resourceName]
                                : [])
                        ?? [],
                    requestId: idempotencyKey,
                    outcome: "SUCCEEDED",
                    detail: result.validateOnly
                        ? "Google Ads validate-only preflight succeeded"
                        : "Google Ads campaign mutation succeeded",
                });
                await campaign.save();

                // 6. Return Google provider result.

                providerResults[`googleAds`] = {
                    success: true,
                    accountId: googleRequest.accountId,
                    creationStatus: googleProvider.creationStatus,
                    validateOnly: result.validateOnly,
                    operationCount: result.operationCount,
                    temporaryResourceNames: result.temporaryResourceNames,
                    createdResources: result.createdResources,
                    googleResponse: result.googleResponse,
                    relatedGoogleResponses: result.relatedGoogleResponses ?? [],
                    assetUploadValidationResponses: result.assetUploadValidationResponses ?? [],
                    assetUploadRequired: result.assetUploadRequired ?? false,
                    uploadedImageAssets: uploadedGoogleDisplayAssets,
                    uploadedPmaxAssets: uploadedGooglePmaxAssets,
                    uploadedDemandGenAssets: uploadedGoogleDemandGenAssets,
                    validationWarnings: result.validationWarnings ?? [],
                };
            } catch (error) {
                const message = getErrorMessage(error);

                const googleError = error as {
                    statusCode?: unknown;
                    details?: unknown;
                    providerErrorClass?: unknown;
                    retryAfterSeconds?: unknown;
                    providerDiagnostics?: unknown;
                };
                const verifiedMutationResources =
                    extractGoogleAdsResourceInventoryFromMutationDetails(
                        googleError.details,
                        googleRequest?.accountId ?? "",
                    );

                const providerStatusCode =
                    typeof googleError.statusCode === "number"
                        ? googleError.statusCode
                        : error instanceof CampaignRequestValidationError
                            ? 400
                            : 502;

                if (isRecord(googleError.providerDiagnostics)) {
                    providerDiagnostics.googleAds = googleError.providerDiagnostics;
                }
                if (typeof googleError.retryAfterSeconds === "number") {
                    res.setHeader("Retry-After", String(Math.ceil(googleError.retryAfterSeconds)));
                }

                const googleProvider = campaign.providers.googleAds;

                if (googleProvider) {
                    if (uploadedGoogleDisplayAssets.length > 0) {
                        const existingConfiguration = isRecord(googleProvider.configuration)
                            ? googleProvider.configuration
                            : {};
                        googleProvider.configuration = {
                            ...existingConfiguration,
                            googleDisplayUploadedAssets: uploadedGoogleDisplayAssets,
                        };
                        campaign.markModified("providers.googleAds.configuration");

                        const existingResources = Array.isArray(googleProvider.resources)
                            ? googleProvider.resources
                            : [];
                        const existingResourceNames = new Set(
                            existingResources.map((resource: any) => resource.resourceName),
                        );

                        googleProvider.resources = [
                            ...existingResources,
                            ...uploadedGoogleDisplayAssets
                                .filter((asset) => !existingResourceNames.has(asset.resourceName))
                                .map((asset) => ({
                                    resourceType: "imageAsset",
                                    resourceName: asset.resourceName,
                                })),
                        ];
                    }

                    if (uploadedGooglePmaxAssets.length > 0) {
                        const existingConfiguration = isRecord(googleProvider.configuration)
                            ? googleProvider.configuration
                            : {};
                        googleProvider.configuration = {
                            ...existingConfiguration,
                            googlePmaxUploadedAssets: uploadedGooglePmaxAssets,
                        };
                        campaign.markModified("providers.googleAds.configuration");

                        const existingResources = Array.isArray(googleProvider.resources)
                            ? googleProvider.resources
                            : [];
                        const existingResourceNames = new Set(
                            existingResources.map((resource: any) => resource.resourceName),
                        );
                        googleProvider.resources = [
                            ...existingResources,
                            ...uploadedGooglePmaxAssets
                                .filter((asset) => !existingResourceNames.has(asset.resourceName))
                                .map((asset) => ({
                                    resourceType: asset.fieldType === "YOUTUBE_VIDEO"
                                        ? "youtubeVideoAsset"
                                        : "imageAsset",
                                    resourceName: asset.resourceName,
                                })),
                        ];
                    }

                    if (uploadedGoogleDemandGenAssets.length > 0) {
                        const existingConfiguration = isRecord(googleProvider.configuration)
                            ? googleProvider.configuration
                            : {};
                        googleProvider.configuration = {
                            ...existingConfiguration,
                            googleDemandGenUploadedAssets: uploadedGoogleDemandGenAssets,
                        };
                        campaign.markModified("providers.googleAds.configuration");

                        const existingResources = Array.isArray(googleProvider.resources)
                            ? googleProvider.resources
                            : [];
                        const existingResourceNames = new Set(
                            existingResources.map((resource: any) => resource.resourceName),
                        );
                        googleProvider.resources = [
                            ...existingResources,
                            ...uploadedGoogleDemandGenAssets
                                .filter((asset) => !existingResourceNames.has(asset.resourceName))
                                .map((asset) => ({
                                    resourceType: asset.role === "YOUTUBE_VIDEO"
                                        ? "youtubeVideoAsset"
                                        : "imageAsset",
                                    resourceName: asset.resourceName,
                                })),
                        ];
                    }

                    // Persist server-assigned resources present in verified mutation
                    // Result objects, even when the overall response is incomplete.
                    const currentGoogleResources = Array.isArray(googleProvider.resources)
                        ? [...googleProvider.resources]
                        : [];
                    const knownMutationResourceNames = new Set(
                        currentGoogleResources
                            .map((resource: any) => resource?.resourceName)
                            .filter((value: unknown): value is string => typeof value === "string"),
                    );
                    for (const resource of verifiedMutationResources) {
                        if (!knownMutationResourceNames.has(resource.resourceName)) {
                            currentGoogleResources.push({
                                resourceType: resource.resourceType,
                                resourceId: resource.resourceId,
                                resourceName: resource.resourceName,
                            });
                            knownMutationResourceNames.add(resource.resourceName);
                        }
                    }
                    googleProvider.resources = currentGoogleResources;

                    const createdCampaignResource = verifiedMutationResources.find(
                        (resource) => resource.resourceType === "campaign",
                    );
                    if (createdCampaignResource) {
                        googleProvider.providerCampaignResourceName =
                            googleProvider.providerCampaignResourceName ?? createdCampaignResource.resourceName;
                        googleProvider.providerCampaignId =
                            googleProvider.providerCampaignId ?? createdCampaignResource.resourceId;
                    }

                    const hasUploadedGoogleResources =
                        uploadedGoogleDisplayAssets.length > 0 ||
                        uploadedGooglePmaxAssets.length > 0 ||
                        uploadedGoogleDemandGenAssets.length > 0 ||
                        verifiedMutationResources.length > 0 ||
                        Boolean(googleProvider.providerCampaignId) ||
                        Boolean(googleProvider.providerCampaignResourceName) ||
                        Boolean(Array.isArray(googleProvider.resources) && googleProvider.resources.length > 0);
                    const knownGooglePreMutationFailure =
                        error instanceof CampaignRequestValidationError;
                    const ambiguousGoogleOutcome =
                        !knownGooglePreMutationFailure &&
                        (isUncertainProviderFailure(providerStatusCode, message) ||
                            typeof googleError.statusCode !== "number");
                    const googleFailureStatus = ambiguousGoogleOutcome
                        ? "needs_attention"
                        : hasUploadedGoogleResources
                            ? "partial"
                            : "failed";

                    googleProvider.creationStatus = googleFailureStatus;
                    googleProvider.lastError = message;
                    googleProvider.lastErrorStatusCode = providerStatusCode;
                    googleProvider.lastSyncedAt =
                        hasUploadedGoogleResources || ambiguousGoogleOutcome
                            ? new Date()
                            : googleProvider.lastSyncedAt ?? null;

                    campaign.markModified("providers.googleAds");

                    await campaign.save();
                }

                const reportedGoogleFailureStatus = googleProvider?.creationStatus
                    ?? (error instanceof CampaignRequestValidationError
                        ? "failed"
                        : isUncertainProviderFailure(providerStatusCode, message) ||
                            typeof googleError.statusCode !== "number"
                            ? "needs_attention"
                            : (uploadedGoogleDisplayAssets.length > 0 ||
                                uploadedGooglePmaxAssets.length > 0 ||
                                uploadedGoogleDemandGenAssets.length > 0)
                                ? "partial"
                                : "failed");

                providerResults[`googleAds`] = {
                    success: false,
                    accountId: googleRequest?.accountId ?? null,
                    creationStatus: reportedGoogleFailureStatus,
                    error: message,
                    providerStatusCode,
                    ...(typeof googleError.providerErrorClass === "string"
                        ? { providerErrorClass: googleError.providerErrorClass }
                        : {}),
                    ...(typeof googleError.retryAfterSeconds === "number"
                        ? { retryAfterSeconds: googleError.retryAfterSeconds }
                        : {}),
                    partialResources: [
                        ...verifiedMutationResources.map((resource) => ({
                            resourceType: resource.resourceType,
                            resourceId: resource.resourceId,
                            resourceName: resource.resourceName,
                        })),
                        ...uploadedGoogleDisplayAssets.map((asset) => ({
                            resourceType: "imageAsset",
                            resourceId: asset.resourceId ?? asset.resourceName,
                            resourceName: asset.resourceName,
                        })),
                        ...uploadedGooglePmaxAssets.map((asset) => ({
                            resourceType: asset.fieldType === "YOUTUBE_VIDEO" ? "youtubeVideoAsset" : "imageAsset",
                            resourceId: asset.resourceId ?? asset.resourceName,
                            resourceName: asset.resourceName,
                        })),
                        ...uploadedGoogleDemandGenAssets.map((asset) => ({
                            resourceType: asset.role === "YOUTUBE_VIDEO" ? "youtubeVideoAsset" : "imageAsset",
                            resourceId: asset.resourceId ?? asset.resourceName,
                            resourceName: asset.resourceName,
                        })),
                    ],
                    uploadedImageAssets: uploadedGoogleDisplayAssets,
                    uploadedPmaxAssets: uploadedGooglePmaxAssets,
                    uploadedDemandGenAssets: uploadedGoogleDemandGenAssets,
                };
            }
        }

        // ==========================================
        // META ADS — CAMPAIGN CREATION EXECUTION
        // ==========================================

        if (request.platforms.includes("metaAds")) {
            const metaRequest = request.providers.metaAds;
            const metaProvider = campaign.providers.metaAds;

            try {
                if (!metaRequest || !metaProvider) {
                    throw new Error(
                        "Meta Ads provider configuration is missing.",
                    );
                }

                const preliminaryMetaConfiguration = isRecord(metaRequest.configuration)
                    ? metaRequest.configuration
                    : {};
                const preliminaryMetaAd = isRecord(preliminaryMetaConfiguration.ad)
                    ? preliminaryMetaConfiguration.ad
                    : {};
                const preliminaryMetaCreative = isRecord(preliminaryMetaConfiguration.creative)
                    ? preliminaryMetaConfiguration.creative
                    : isRecord(preliminaryMetaAd.creativeDraft)
                        ? preliminaryMetaAd.creativeDraft
                        : {};
                const preliminaryMetaCatalog = isRecord(preliminaryMetaConfiguration.catalog)
                    ? preliminaryMetaConfiguration.catalog
                    : {};
                const preliminaryCreativeFormat = String(getConfigValue(preliminaryMetaCreative, "format", "creativeFormat") ?? "").trim().toUpperCase();
                const isPreliminaryMetaCatalogCreative = preliminaryCreativeFormat === "CATALOG_TEMPLATE" && preliminaryMetaCatalog.enabled === true;
                if (hasUnsupportedAdvertisingClaims(metaRequest.configuration)) {
                    throw new CampaignRequestValidationError(
                        "The campaign configuration contains unsupported or policy-restricted advertising claims. Remove unverified guarantees or prohibited offer language, then retry.",
                    );
                }

                if (!execution.validateOnly) {
                    const liveBlockReason = getMetaLiveCreationBlockReason(metaRequest.configuration);
                    if (liveBlockReason) {
                        throw new CampaignRequestValidationError(liveBlockReason);
                    }
                    if (execution.confirm !== true) {
                        throw new CampaignRequestValidationError("Live Meta Ads creation requires execution.confirm:true.");
                    }
                }

                const metaCreateGate = evaluateCampaignCreateGate(
                    "metaAds",
                    metaRequest.providerCampaignType,
                    execution.validateOnly,
                    metaRequest.configuration,
                );
                const optedInCatalogLiveCreation =
                    !execution.validateOnly &&
                    isPreliminaryMetaCatalogCreative &&
                    process.env.META_CATALOG_LIVE_CREATION_ENABLED?.trim().toLowerCase() === "true";
                if (!metaCreateGate.allowed && !optedInCatalogLiveCreation) {
                    throw new CampaignRequestValidationError(
                        metaCreateGate.reason ?? "Meta Ads campaign creation is not enabled for this campaign type.",
                    );
                }

                const metaCapabilityConfigurationError = isPreliminaryMetaCatalogCreative
                    ? null
                    : getCapabilityConfigurationError(
                        "metaAds",
                        metaRequest.providerCampaignType,
                        metaRequest.providerObjective,
                        metaRequest.configuration,
                    );
                if (metaCapabilityConfigurationError) {
                    throw new CampaignRequestValidationError(metaCapabilityConfigurationError);
                }

                // 1. Verify that the submitted account belongs to this user.
                const ownedMetaAccount = await AdAccountModel.findOne({
                    userId,
                    provider: "metaAds",
                    externalAccountId: metaRequest.accountId,
                    status: "active",
                })
                    .select("_id externalAccountId name providerData")
                    .lean();

                if (!ownedMetaAccount) {
                    throw new Error(
                        "The selected Meta Ads account does not belong to this user or is not active.",
                    );
                }

                if (!execution.validateOnly) {
                    const readinessContext = await getMetaAdsCreationContext(
                        userId,
                        metaRequest.accountId,
                    );
                    const accountReadiness = await discoverMetaCampaignAccountReadiness(
                        readinessContext.accessToken,
                        {
                            externalAccountId: metaRequest.accountId,
                            name: typeof ownedMetaAccount.name === "string" ? ownedMetaAccount.name : "",
                            ...(ownedMetaAccount.providerData && typeof ownedMetaAccount.providerData === "object"
                                ? { providerData: ownedMetaAccount.providerData as Record<string, unknown> }
                                : {}),
                        },
                    );
                    const permissionState = (name: string) =>
                        accountReadiness.permissions.find((permission) => permission.name === name)?.state ?? "unknown";

                    if (
                        accountReadiness.account?.readiness !== "ready" ||
                        accountReadiness.account.userAccess.canAdvertise !== true
                    ) {
                        throw new CampaignRequestValidationError(
                            accountReadiness.account?.message ??
                            "Meta could not confirm that the connected identity can advertise on this Ad Account.",
                        );
                    }
                    for (const permission of ["ads_management", "pages_show_list"]) {
                        if (permissionState(permission) !== "granted") {
                            throw new CampaignRequestValidationError(
                                `Meta live creation requires the ${permission} permission to be granted in Login for Business. Reconnect the account after updating the Meta app permission configuration.`,
                            );
                        }
                    }

                    const destinationValue = getConfigValue(preliminaryMetaCreative, "destination");
                    const destination = isRecord(destinationValue) ? destinationValue : {};
                    const destinationType = String(getConfigValue(destination, "type") ?? "WEBSITE").trim().toUpperCase();
                    if (destinationType === "INSTANT_FORM") {
                        for (const permission of ["pages_manage_ads", "pages_read_engagement"]) {
                            if (permissionState(permission) !== "granted") {
                                throw new CampaignRequestValidationError(
                                    `Meta Instant Form Lead Ads require the ${permission} permission. Add it to the Meta Login for Business configuration, complete any required App Review/Advanced Access, then reconnect.`,
                                );
                            }
                        }
                    }
                }

                // Phase 2B: resolve every Page, Pixel, Custom Conversion,
                // Instant Form, messaging identity and app reference against
                // the selected account before any provider resource is created.
                await validateMetaCampaignPrerequisites(
                    userId,
                    metaRequest.accountId,
                    metaRequest.configuration,
                );

                const metaConfiguration = isRecord(metaRequest.configuration)
                    ? metaRequest.configuration
                    : {};
                const metaAdDraft = isRecord(metaConfiguration.ad)
                    ? metaConfiguration.ad
                    : {};
                const metaCreativeDraft = isRecord(metaConfiguration.creative)
                    ? metaConfiguration.creative
                    : isRecord(metaAdDraft.creativeDraft)
                        ? metaAdDraft.creativeDraft
                        : {};
                const requestedMetaCreativeFormat = String(
                    getConfigValue(metaCreativeDraft, "format", "creativeFormat") ?? "SINGLE_IMAGE",
                ).trim().toUpperCase();
                const requestedMetaDestination = getConfigValue(metaCreativeDraft, "destination");
                const requestedMetaDestinationType = isRecord(requestedMetaDestination)
                    ? String(getConfigValue(requestedMetaDestination, "type") ?? "WEBSITE").trim().toUpperCase()
                    : "WEBSITE";
                const requestedMetaExistingPostId = typeof metaCreativeDraft.existingPostId === "string"
                    ? metaCreativeDraft.existingPostId.trim()
                    : "";
                const isMetaExistingPostCreative = Boolean(requestedMetaExistingPostId);
                if (isMetaExistingPostCreative) {
                    const selectedPageId = String(getConfigValue(metaCreativeDraft, "pageId", "page_id") ?? "").trim();
                    const postMatch = /^(\d+)_(\d+)$/.exec(requestedMetaExistingPostId);
                    if (
                        requestedMetaCreativeFormat !== "SINGLE_IMAGE" ||
                        requestedMetaDestinationType !== "WEBSITE" ||
                        !selectedPageId ||
                        !postMatch ||
                        postMatch[1] !== selectedPageId
                    ) {
                        throw new CampaignRequestValidationError(
                            "Select a valid published post belonging to the selected Facebook Page. Existing posts currently support Website Single Image creatives.",
                        );
                    }
                }

                const requestedCatalogConfig = isRecord(metaConfiguration.catalog)
                    ? metaConfiguration.catalog
                    : {};
                const isMetaCatalogCreative = requestedMetaCreativeFormat === "CATALOG_TEMPLATE" && requestedCatalogConfig.enabled === true;
                let resolvedMetaCatalogDestination: { catalogId: string; productSetId: string } | undefined;
                if (requestedMetaCreativeFormat === "CATALOG_TEMPLATE" || requestedCatalogConfig.enabled === true) {
                    if (!isMetaCatalogCreative) {
                        throw new CampaignRequestValidationError("Catalog Dynamic Product Ads require the CATALOG_TEMPLATE creative format and catalog.enabled flag together.");
                    }
                    if (!Array.isArray(request.platforms) || request.platforms.length !== 1 || request.platforms[0] !== "metaAds") {
                        throw new CampaignRequestValidationError("Meta Catalog Dynamic Product Ads currently require a Meta-only campaign.");
                    }
                    if (requestedMetaDestinationType !== "WEBSITE") {
                        throw new CampaignRequestValidationError("Meta Catalog Dynamic Product Ads currently require a Website destination.");
                    }
                }

                if (
                    requestedMetaDestinationType === "APP" &&
                    Array.isArray(request.platforms) &&
                    request.platforms.some((platform: unknown) => platform !== "metaAds")
                ) {
                    throw new CampaignRequestValidationError(
                        "The initial App Install execution slice is Meta-only. Google App campaigns are a separate provider workflow.",
                    );
                }

                let resolvedMetaAppDestination: {
                    applicationId: string;
                    platform: MetaAppStorePlatform;
                    url: string;
                    storeListingId: string;
                } | undefined;

                // Revalidate App identity against the currently selected Ad Account
                // and retain the normalized store listing for the Ad Set and Creative.
                if (requestedMetaDestinationType === "APP") {
                    const appDestination = isRecord(requestedMetaDestination)
                        ? requestedMetaDestination
                        : {};
                    const appId = optionalConfigString(
                        appDestination,
                        ["appId", "app_id"],
                        "Meta Application ID",
                    );
                    if (!appId || !/^\d+$/.test(appId)) {
                        throw new CampaignRequestValidationError(
                            "Select an advertisable Meta Application from the currently selected Ad Account.",
                        );
                    }

                    const appStoreIdentity = resolveMetaAppStoreListingForRequest(
                        getConfigValue(appDestination, "appStoreUrl", "app_store_url"),
                        getConfigValue(appDestination, "appStorePlatform", "app_store_platform"),
                    );

                    const adSetConfiguration = isRecord(metaConfiguration.adSet)
                        ? metaConfiguration.adSet
                        : {};
                    const promotedObjectValue = getConfigValue(
                        adSetConfiguration,
                        "promoted_object",
                        "promotedObject",
                    );
                    const promotedObject = isRecord(promotedObjectValue)
                        ? promotedObjectValue
                        : {};
                    const promotedApplicationId = optionalConfigString(
                        promotedObject,
                        ["application_id", "applicationId"],
                        "Meta promoted application ID",
                    );
                    const promotedStoreUrl = optionalConfigString(
                        promotedObject,
                        ["object_store_url", "objectStoreUrl"],
                        "Meta promoted application store URL",
                    );

                    if (promotedApplicationId !== appId || promotedStoreUrl !== appStoreIdentity.url) {
                        throw new CampaignRequestValidationError(
                            "The Meta Creative destination application and Ad Set promoted_object must use the same selected application ID and normalized store listing URL.",
                        );
                    }

                    const campaignConfiguration = isRecord(metaConfiguration.campaign)
                        ? metaConfiguration.campaign
                        : {};
                    const requestedObjective = String(
                        getConfigValue(campaignConfiguration, "objective") ?? metaRequest.providerObjective ?? "",
                    ).trim().toUpperCase();
                    const requestedOptimizationGoal = String(
                        getConfigValue(adSetConfiguration, "optimization_goal", "optimizationGoal") ?? "",
                    ).trim().toUpperCase();
                    const requestedBillingEvent = String(
                        getConfigValue(adSetConfiguration, "billing_event", "billingEvent") ?? "",
                    ).trim().toUpperCase();
                    if (requestedObjective !== "OUTCOME_APP_PROMOTION" || requestedOptimizationGoal !== "APP_INSTALLS") {
                        throw new CampaignRequestValidationError(
                            "The initial Meta App workflow requires OUTCOME_APP_PROMOTION with APP_INSTALLS optimization.",
                        );
                    }
                    if (requestedBillingEvent !== "IMPRESSIONS") {
                        throw new CampaignRequestValidationError(
                            "The initial Meta App Install workflow requires IMPRESSIONS billing.",
                        );
                    }

                    await revalidateMetaAdvertisableApplicationForAccount(
                        userId,
                        metaRequest.accountId,
                        appId,
                    );
                    resolvedMetaAppDestination = {
                        applicationId: appId,
                        platform: appStoreIdentity.platform,
                        url: appStoreIdentity.url,
                        storeListingId: appStoreIdentity.storeListingId,
                    };
                }


                if (isMetaCatalogCreative) {
                    const campaignConfiguration = isRecord(metaConfiguration.campaign)
                        ? metaConfiguration.campaign
                        : {};
                    const adSetConfiguration = isRecord(metaConfiguration.adSet)
                        ? metaConfiguration.adSet
                        : {};
                    const objective = String(getConfigValue(campaignConfiguration, "objective") ?? metaRequest.providerObjective ?? "").trim().toUpperCase();
                    const buyingType = String(getConfigValue(campaignConfiguration, "buyingType", "buying_type") ?? "AUCTION").trim().toUpperCase();
                    const optimizationGoal = String(getConfigValue(adSetConfiguration, "optimization_goal", "optimizationGoal") ?? "").trim().toUpperCase();
                    const billingEvent = String(getConfigValue(adSetConfiguration, "billing_event", "billingEvent") ?? "").trim().toUpperCase();
                    const placementsValue = getConfigValue(adSetConfiguration, "placements");
                    const placements = isRecord(placementsValue) ? placementsValue : {};
                    const placementMode = String(getConfigValue(placements, "mode") ?? "").trim().toUpperCase();
                    if (objective !== "OUTCOME_SALES" || buyingType !== "AUCTION" || optimizationGoal !== "LINK_CLICKS" || placementMode !== "AUTOMATIC") {
                        throw new CampaignRequestValidationError("Meta Catalog Dynamic Product Ads require OUTCOME_SALES, AUCTION buying, LINK_CLICKS optimization and Automatic placements.");
                    }
                    const catalogBillingCapabilities = getMetaAdsBillingCapabilities({
                        adAccountId: metaRequest.accountId,
                        campaignObjective: objective,
                        optimizationGoal,
                    });
                    if (!catalogBillingCapabilities.supportedBillingEvents.includes(billingEvent)) {
                        throw new CampaignRequestValidationError(
                            `Billing event ${billingEvent} is not supported for ${objective} / ${optimizationGoal} on ${catalogBillingCapabilities.apiVersion}. Choose one of: ${catalogBillingCapabilities.supportedBillingEvents.join(", ")}.`,
                        );
                    }

                    const catalogIdValue = getConfigValue(requestedCatalogConfig, "catalogId", "catalog_id");
                    const productSetIdValue = getConfigValue(requestedCatalogConfig, "productSetId", "product_set_id");
                    const catalogId = typeof catalogIdValue === "string" ? catalogIdValue.trim() : "";
                    const productSetId = typeof productSetIdValue === "string" ? productSetIdValue.trim() : "";
                    if (!/^\d+$/.test(catalogId) || !/^\d+$/.test(productSetId)) {
                        throw new CampaignRequestValidationError("Select a valid Meta Product Catalog and Product Set from the selected Ad Account.");
                    }

                    const campaignPromotedValue = getConfigValue(campaignConfiguration, "promoted_object", "promotedObject");
                    const campaignPromoted = isRecord(campaignPromotedValue) ? campaignPromotedValue : {};
                    const adSetPromotedValue = getConfigValue(adSetConfiguration, "promoted_object", "promotedObject");
                    const adSetPromoted = isRecord(adSetPromotedValue) ? adSetPromotedValue : {};
                    const creativeProductSetValue = getConfigValue(metaCreativeDraft, "productSetId", "product_set_id");
                    const campaignPromotedCatalogId = getConfigValue(campaignPromoted, "product_catalog_id", "productCatalogId");
                    const adSetPromotedProductSetId = getConfigValue(adSetPromoted, "product_set_id", "productSetId");
                    const adSetCustomEvent = String(getConfigValue(adSetPromoted, "custom_event_type", "customEventType") ?? "").trim().toUpperCase();
                    if (String(campaignPromotedCatalogId ?? "").trim() !== catalogId || String(adSetPromotedProductSetId ?? "").trim() !== productSetId || String(creativeProductSetValue ?? "").trim() !== productSetId || adSetCustomEvent !== "PURCHASE") {
                        throw new CampaignRequestValidationError("The Campaign, Ad Set and Creative must reference the same selected Catalog and Product Set, with PURCHASE as the Ad Set custom event.");
                    }

                    const commerceContext = await getMetaAdsCreationContext(userId, metaRequest.accountId);
                    const catalogLookup = await getMetaCatalogsForSelectedAccount(commerceContext);
                    const selectedCatalog = catalogLookup.catalogs.find((item: Record<string, any>) => item.id === catalogId);
                    if (!selectedCatalog || selectedCatalog.isCatalogSegment === true || selectedCatalog.isLocalCatalog === true) {
                        throw new CampaignRequestValidationError("The selected Meta Product Catalog is not accessible to the selected Ad Account, is a Catalog Segment, or is a local catalog outside this website-commerce workflow.");
                    }
                    if (typeof selectedCatalog.productCount === "number" && selectedCatalog.productCount <= 0) {
                        throw new CampaignRequestValidationError("The selected Meta Product Catalog contains no products.");
                    }

                    const productSetLookup = await getMetaProductSetsForSelectedAccount(commerceContext, catalogId);
                    const selectedProductSet = productSetLookup.productSets.find((item: Record<string, any>) => item.id === productSetId);
                    if (!selectedProductSet) {
                        throw new CampaignRequestValidationError("The selected Product Set is not accessible within the selected Meta Product Catalog.");
                    }
                    if (typeof selectedProductSet.productCount === "number" && selectedProductSet.productCount <= 0) {
                        throw new CampaignRequestValidationError("The selected Meta Product Set contains no products.");
                    }
                    resolvedMetaCatalogDestination = { catalogId, productSetId };
                }

                if (
                    (!isMetaCatalogCreative && !["SINGLE_IMAGE", "SINGLE_VIDEO", "CAROUSEL"].includes(requestedMetaCreativeFormat)) ||
                    (isMetaCatalogCreative && requestedMetaCreativeFormat !== "CATALOG_TEMPLATE") ||
                    !["WEBSITE", "INSTANT_FORM", "MESSAGING", "APP"].includes(requestedMetaDestinationType) ||
                    (isMetaCatalogCreative && requestedMetaDestinationType !== "WEBSITE")
                ) {
                    throw new CampaignRequestValidationError("The current Meta execution path supports Single Image, Single Video, Website Carousel and the account-verified Catalog Template Dynamic Product Ad flow.");
                }
                if (requestedMetaCreativeFormat === "CAROUSEL" && requestedMetaDestinationType !== "WEBSITE") {
                    throw new CampaignRequestValidationError("Meta Carousel currently requires a Website destination.");
                }
                let resolvedMetaMessagingDestination: ResolvedMetaMessagingDestination | undefined;
                if (requestedMetaDestinationType === "MESSAGING") {
                    resolvedMetaMessagingDestination = await resolveMetaMessagingDestinationForCreative(userId, metaCreativeDraft);
                }
                if (requestedMetaDestinationType === "INSTANT_FORM") {
                    const creativeDestinationConfig = isRecord(requestedMetaDestination)
                        ? requestedMetaDestination
                        : {};
                    const requestedFormId = getConfigValue(
                        creativeDestinationConfig,
                        "instantFormId",
                        "instant_form_id",
                    );
                    const campaignConfig = isRecord(metaConfiguration.campaign)
                        ? metaConfiguration.campaign
                        : {};
                    const adSetConfig = isRecord(metaConfiguration.adSet)
                        ? metaConfiguration.adSet
                        : {};
                    const requestedObjective = String(
                        getConfigValue(campaignConfig, "objective") ?? metaRequest.providerObjective ?? "",
                    ).trim().toUpperCase();
                    const requestedOptimizationGoal = String(
                        getConfigValue(adSetConfig, "optimization_goal", "optimizationGoal") ?? "",
                    ).trim().toUpperCase();
                    if (typeof requestedFormId !== "string" || !/^\d+$/.test(requestedFormId.trim())) {
                        throw new CampaignRequestValidationError(
                            "Select a valid existing Instant Form belonging to the selected Facebook Page.",
                        );
                    }
                    if (requestedObjective !== "OUTCOME_LEADS" || requestedOptimizationGoal !== "LEAD_GENERATION") {
                        throw new CampaignRequestValidationError(
                            "Meta Instant Form ads require the Leads campaign objective and LEAD_GENERATION optimization goal.",
                        );
                    }
                }

                let uploadedMetaImageHash: string | undefined;
                let uploadedMetaImageRecord: Record<string, unknown> | null = null;
                let uploadedMetaVideo: { videoId: string; thumbnailUrl: string } | undefined;
                let uploadedMetaCarouselCards: Array<{
                    imageHash: string;
                    linkUrl: string;
                    headline: string;
                    description?: string;
                }> = [];

                const selectedMetaMedia = (isMetaCatalogCreative || isMetaExistingPostCreative) ? [] : selectedAssetReferences.filter(
                    (reference) =>
                        reference.intendedPlatforms.includes("metaAds") &&
                        reference.providerUploadRequired &&
                        ["IMAGE", "LOGO", "VIDEO"].includes(reference.kind),
                );

                const selectedMetaVideos = selectedMetaMedia.filter(
                    (reference) => reference.kind === "VIDEO",
                );

                const selectedMetaImages = selectedMetaMedia.filter(
                    (reference) =>
                        reference.kind === "IMAGE" || reference.kind === "LOGO",
                );

                if (requestedMetaCreativeFormat === "SINGLE_IMAGE") {
                    if (selectedMetaVideos.length > 0) {
                        throw new CampaignRequestValidationError(
                            "A Single Image creative cannot use a selected video asset. Choose an image or change the creative format.",
                        );
                    }
                    if (selectedMetaImages.length > 1) {
                        throw new CampaignRequestValidationError(
                            "The current Meta Single Image flow supports one selected Asset Library image per ad.",
                        );
                    }
                } else if (requestedMetaCreativeFormat === "SINGLE_VIDEO") {
                    if (selectedMetaVideos.length !== 1) {
                        throw new CampaignRequestValidationError(
                            "A Single Video creative requires exactly one private VIDEO asset selected from the AdSyntra Asset Library.",
                        );
                    }
                    if (selectedMetaImages.length > 0) {
                        throw new CampaignRequestValidationError(
                            "A Single Video creative cannot include a separate selected image. Choose one video asset only; Meta will use its processed thumbnail.",
                        );
                    }
                    const selectedVideo = selectedMetaVideos[0];
                    // Validate ownership, file type and private storage on both
                    // validation-only and live paths. Validation-only must not
                    // upload media or create provider-side objects.
                    const videoFile = await readOwnedCampaignVideoAsset(
                        userId,
                        selectedVideo.assetId,
                    );

                    if (!execution.validateOnly) {
                        const metaContext = await getMetaAdsCreationContext(
                            userId,
                            metaRequest.accountId,
                        );
                        const currentConfiguration = isRecord(metaProvider.configuration)
                            ? metaProvider.configuration
                            : {};
                        const existingUploads = Array.isArray(currentConfiguration.creativeAssetUploads)
                            ? currentConfiguration.creativeAssetUploads
                            : [];
                        const matchingVideoUpload = existingUploads.find(
                            (item: unknown) =>
                                isRecord(item) &&
                                item.provider === "metaAds" &&
                                item.assetId === selectedVideo.assetId &&
                                typeof item.videoId === "string" &&
                                item.videoId.trim() &&
                                normalizeMetaAccountId(item.adAccountId) === normalizeMetaAccountId(metaRequest.accountId),
                        ) as Record<string, unknown> | undefined;

                        let videoId = typeof matchingVideoUpload?.videoId === "string"
                            ? matchingVideoUpload.videoId.trim()
                            : "";
                        let videoUploadRecord: Record<string, unknown> = matchingVideoUpload ?? {};

                        if (!videoId) {
                            const uploadResult = await uploadMetaAdsVideoAsset(
                                metaContext,
                                {
                                    buffer: videoFile.buffer,
                                    fileName: videoFile.fileName,
                                    mimeType: videoFile.mimeType,
                                    title: videoFile.fileName,
                                },
                            );
                            videoId = uploadResult.videoId;
                            videoUploadRecord = {
                                provider: "metaAds",
                                assetId: selectedVideo.assetId,
                                videoId,
                                adAccountId: uploadResult.adAccountId,
                                fileName: uploadResult.fileName,
                                mimeType: uploadResult.mimeType,
                                fileSizeBytes: uploadResult.fileSizeBytes,
                                processingStatus: "PROCESSING",
                                uploadedAt: new Date(),
                            };
                            const retainedUploads = existingUploads.filter(
                                (item: unknown) =>
                                    !(
                                        isRecord(item) &&
                                        item.provider === "metaAds" &&
                                        item.assetId === selectedVideo.assetId &&
                                        normalizeMetaAccountId(item.adAccountId) === normalizeMetaAccountId(uploadResult.adAccountId)
                                    ),
                            );
                            metaProvider.configuration = {
                                ...currentConfiguration,
                                creativeAssetUploads: [...retainedUploads, videoUploadRecord],
                            };
                            campaign.markModified("providers.metaAds");
                            await campaign.save();
                        }

                        const readyVideo = await waitForMetaAdsVideoReady(metaContext, videoId);
                        uploadedMetaVideo = {
                            videoId: readyVideo.videoId,
                            thumbnailUrl: readyVideo.thumbnailUrl,
                        };
                        const completedVideoRecord = {
                            ...videoUploadRecord,
                            processingStatus: "READY",
                            thumbnailUrl: readyVideo.thumbnailUrl,
                            processedAt: new Date(),
                        };
                        const retainedUploads = existingUploads.filter(
                            (item: unknown) =>
                                !(
                                    isRecord(item) &&
                                    item.provider === "metaAds" &&
                                    item.assetId === selectedVideo.assetId &&
                                    normalizeMetaAccountId(item.adAccountId) === normalizeMetaAccountId(metaRequest.accountId)
                                ),
                        );
                        metaProvider.configuration = {
                            ...currentConfiguration,
                            creativeAssetUploads: [...retainedUploads, completedVideoRecord],
                        };
                        campaign.markModified("providers.metaAds");
                        await campaign.save();
                    }
                }

                if (!execution.validateOnly && requestedMetaCreativeFormat === "SINGLE_IMAGE" && selectedMetaImages.length === 1) {
                    const selectedImage: any = selectedMetaImages[0];
                    const imageFile = await readOwnedCampaignImageAsset(
                        userId,
                        selectedImage.assetId,
                    );

                    const metaContext = await getMetaAdsCreationContext(
                        userId,
                        metaRequest.accountId,
                    );

                    const uploadResult = await uploadMetaAdsImageAsset(
                        metaContext,
                        {
                            buffer: imageFile.buffer,
                            fileName: imageFile.fileName,
                            mimeType: imageFile.mimeType,
                        },
                    );

                    uploadedMetaImageHash = uploadResult.imageHash;
                    uploadedMetaImageRecord = {
                        assetId: selectedImage.assetId,
                        imageHash: uploadResult.imageHash,
                        adAccountId: uploadResult.adAccountId,
                        fileName: uploadResult.fileName,
                        mimeType: uploadResult.mimeType,
                        uploadedAt: new Date(),
                    };

                    // Persist the provider upload result before creating the
                    // Campaign -> Ad Set -> Creative -> Ad resources. If a
                    // later step fails, the upload reference remains available
                    // for reconciliation instead of being lost.
                    const currentConfiguration = isRecord(metaProvider.configuration)
                        ? metaProvider.configuration
                        : {};

                    const existingUploads = Array.isArray(
                        currentConfiguration.creativeAssetUploads,
                    )
                        ? currentConfiguration.creativeAssetUploads.filter(
                            (item: unknown) =>
                                !isRecord(item) ||
                                !(
                                    item.provider === "metaAds" &&
                                    item.assetId === selectedImage.assetId &&
                                    item.adAccountId === uploadResult.adAccountId
                                ),
                        )
                        : [];

                    metaProvider.configuration = {
                        ...currentConfiguration,
                        creativeAssetUploads: [
                            ...existingUploads,
                            {
                                provider: "metaAds",
                                ...uploadedMetaImageRecord,
                            },
                        ],
                    };

                    campaign.markModified("providers.metaAds");
                    await campaign.save();
                }

                // 2. Convert the provider configuration into the
                // Campaign -> Ad Set -> Creative -> Ad service input.
                if (requestedMetaCreativeFormat === "CAROUSEL") {
                    const rawCards = getConfigValue(metaCreativeDraft, "cards");
                    if (!Array.isArray(rawCards) || rawCards.length < 2 || rawCards.length > 5) {
                        throw new CampaignRequestValidationError("Meta Carousel requires 2–5 ordered cards selected from the Asset Library.");
                    }
                    if (selectedMetaVideos.length > 0) {
                        throw new CampaignRequestValidationError("Meta Carousel accepts image cards only; remove any selected Meta video asset.");
                    }

                    const websiteDestination = (
                        optionalConfigString(
                            isRecord(requestedMetaDestination) ? requestedMetaDestination : {},
                            ["url"],
                            "Meta Carousel website destination URL",
                        ) || request.websiteUrl || ""
                    ).trim();

                    const cardDrafts = rawCards.map((value: unknown, index: number) => {
                        if (!isRecord(value)) {
                            throw new CampaignRequestValidationError(`Meta Carousel card ${index + 1} is invalid.`);
                        }
                        const assetId = optionalConfigString(value, ["assetId", "asset_id"], `Meta Carousel card ${index + 1} Asset Library ID`);
                        const headline = optionalConfigString(value, ["headline", "name"], `Meta Carousel card ${index + 1} headline`);
                        const description = optionalConfigString(value, ["description"], `Meta Carousel card ${index + 1} description`);
                        const destination = optionalConfigString(value, ["destinationUrl", "linkUrl", "link_url"], `Meta Carousel card ${index + 1} destination URL`) || websiteDestination;
                        if (!assetId || !/^[a-fA-F0-9]{24}$/.test(assetId)) {
                            throw new CampaignRequestValidationError(`Meta Carousel card ${index + 1} must reference a valid private Asset Library image ID.`);
                        }
                        if (!headline || headline.length > 100) {
                            throw new CampaignRequestValidationError(`Meta Carousel card ${index + 1} needs a headline of at most 100 characters.`);
                        }
                        let parsedDestination: URL;
                        try {
                            parsedDestination = new URL(destination);
                        } catch {
                            throw new CampaignRequestValidationError(`Meta Carousel card ${index + 1} needs a valid HTTPS destination URL.`);
                        }
                        if (parsedDestination.protocol !== "https:" || parsedDestination.username || parsedDestination.password) {
                            throw new CampaignRequestValidationError(`Meta Carousel card ${index + 1} destination must use HTTPS without embedded credentials.`);
                        }
                        return {
                            assetId,
                            headline,
                            ...(description ? { description } : {}),
                            linkUrl: parsedDestination.toString(),
                        };
                    });

                    const cardAssetIds = cardDrafts.map((card: { assetId: string }) => card.assetId);
                    if (new Set(cardAssetIds).size !== cardAssetIds.length) {
                        throw new CampaignRequestValidationError("Each Meta Carousel card must use a different Asset Library image.");
                    }

                    const cardAssetDocuments = await AssetModel.find({
                        _id: { $in: cardAssetIds },
                        ownerUserId: userId,
                    })
                        .select("_id kind platformTargets")
                        .lean()
                        .exec();
                    const cardAssetsById = new Map(
                        cardAssetDocuments.map((asset: any) => [String(asset._id), asset]),
                    );

                    for (const card of cardDrafts) {
                        const asset: any = cardAssetsById.get(card.assetId);
                        if (!asset || asset.kind !== "IMAGE") {
                            throw new CampaignRequestValidationError("Every Meta Carousel card must reference an IMAGE owned by the signed-in advertiser in the Asset Library.");
                        }
                        if (Array.isArray(asset.platformTargets) && asset.platformTargets.length > 0 && !asset.platformTargets.includes("metaAds")) {
                            throw new CampaignRequestValidationError("A selected Carousel image is not enabled for Meta Ads. Update its platform targets in the Asset Library.");
                        }
                    }

                    const attachedMetaImageIds = new Set(selectedMetaImages.map((asset: any) => String(asset.assetId)));
                    if (cardAssetIds.some((assetId: string) => !attachedMetaImageIds.has(assetId))) {
                        throw new CampaignRequestValidationError("Attach every Carousel card image to this campaign from the Asset Library before validating.");
                    }
                    if (selectedMetaImages.some((asset: any) => !cardAssetIds.includes(String(asset.assetId)))) {
                        throw new CampaignRequestValidationError("Only the images assigned to Meta Carousel cards may be attached to this Meta creative. Remove unrelated Meta image attachments.");
                    }

                    let metaCarouselContext: Awaited<ReturnType<typeof getMetaAdsCreationContext>> | null = null;
                    let currentMetaConfiguration = isRecord(metaProvider.configuration) ? metaProvider.configuration : {};
                    let currentCreativeUploads = Array.isArray(currentMetaConfiguration.creativeAssetUploads)
                        ? [...currentMetaConfiguration.creativeAssetUploads]
                        : [];

                    if (!execution.validateOnly) {
                        metaCarouselContext = await getMetaAdsCreationContext(userId, metaRequest.accountId);
                    }

                    uploadedMetaCarouselCards = [];
                    for (const card of cardDrafts) {
                        const imageFile = await readOwnedCampaignImageAsset(userId, card.assetId);
                        let imageHash = "VALIDATION_ONLY";

                        if (!execution.validateOnly && metaCarouselContext) {
                            const matchingUpload = currentCreativeUploads.find((item: unknown) =>
                                isRecord(item) &&
                                item.provider === "metaAds" &&
                                item.assetId === card.assetId &&
                                typeof item.imageHash === "string" &&
                                item.imageHash.trim() &&
                                normalizeMetaAccountId(item.adAccountId) === normalizeMetaAccountId(metaRequest.accountId),
                            ) as Record<string, unknown> | undefined;

                            if (typeof matchingUpload?.imageHash === "string" && matchingUpload.imageHash.trim()) {
                                imageHash = matchingUpload.imageHash.trim();
                            } else {
                                const uploadResult = await uploadMetaAdsImageAsset(metaCarouselContext, {
                                    buffer: imageFile.buffer,
                                    fileName: imageFile.fileName,
                                    mimeType: imageFile.mimeType,
                                });
                                imageHash = uploadResult.imageHash;
                                const uploadRecord = {
                                    provider: "metaAds",
                                    assetId: card.assetId,
                                    imageHash,
                                    adAccountId: uploadResult.adAccountId,
                                    fileName: imageFile.fileName,
                                    mimeType: imageFile.mimeType,
                                    uploadedAt: new Date(),
                                };
                                currentCreativeUploads = currentCreativeUploads.filter((item: unknown) =>
                                    !(isRecord(item) && item.provider === "metaAds" && item.assetId === card.assetId &&
                                        normalizeMetaAccountId(item.adAccountId) === normalizeMetaAccountId(uploadResult.adAccountId)),
                                );
                                currentCreativeUploads.push(uploadRecord);
                                currentMetaConfiguration = {
                                    ...currentMetaConfiguration,
                                    creativeAssetUploads: currentCreativeUploads,
                                };
                                metaProvider.configuration = currentMetaConfiguration;
                                campaign.markModified("providers.metaAds");
                                await campaign.save();
                            }
                        }

                        uploadedMetaCarouselCards.push({
                            imageHash,
                            linkUrl: card.linkUrl,
                            headline: card.headline,
                            ...(card.description ? { description: card.description } : {}),
                        });
                    }
                }

                // 2. Convert the provider configuration into the
                // Campaign -> Ad Set -> Creative -> Ad service input.

                const metaBundleInput = buildMetaCampaignBundleInput(
                    request.name,
                    request.websiteUrl,
                    metaRequest.providerObjective,
                    metaRequest.configuration,
                    metaRequest.accountId,
                    execution,
                    uploadedMetaImageHash,
                    uploadedMetaVideo,
                    uploadedMetaCarouselCards,
                    resolvedMetaMessagingDestination,
                    resolvedMetaAppDestination,
                    resolvedMetaCatalogDestination,
                );

                // Claim this provider execution before the first live Meta mutation.
                // The in-progress value remains set throughout the sequential bundle,
                // so retry endpoints cannot race the initial creation request.
                if (!execution.validateOnly) {
                    metaProvider.creationStatus = "meta_creation_in_progress";
                    metaProvider.lastError = null;
                    metaProvider.lastErrorStatusCode = null;
                    metaProvider.deliveryStatus = "PAUSED";
                    metaProvider.lastSyncedAt = new Date();
                    campaign.markModified("providers.metaAds");
                    await campaign.save();
                }

                // 3. Execute the Campaign -> Ad Set -> Creative -> Ad sequence.
                // Persist every returned Meta ID immediately, not only after the
                // entire four-object bundle has completed.
                const result = await createMetaAdsCampaignForUser(
                    userId,
                    metaRequest.accountId,
                    metaBundleInput,
                    async (checkpoint) => {
                        upsertMetaCampaignResource(
                            metaProvider,
                            checkpoint.resourceType,
                            checkpoint.resourceId,
                        );
                        // Do not release the in-progress lock between provider stages.
                        metaProvider.creationStatus = "meta_creation_in_progress";
                        metaProvider.lastError = null;
                        metaProvider.lastSyncedAt = new Date();
                        campaign.markModified("providers.metaAds");
                        await campaign.save();
                    },
                );

                // 4. Update the MongoDB provider record.
                metaProvider.creationStatus = result.validateOnly
                    ? "validated"
                    : "created";

                metaProvider.lastError = null;

                metaProvider.providerCampaignId =
                    result.campaign.campaignId;

                metaProvider.providerStatus =
                    result.campaign.campaignId ? "PAUSED" : null;

                metaProvider.deliveryStatus = "PAUSED";

                if (result.validateOnly) {
                    // Validation-only mode must not save fake external IDs.
                    metaProvider.resources = [];
                    metaProvider.lastSyncedAt = null;
                } else {
                    if (result.campaign.campaignId) {
                        upsertMetaCampaignResource(metaProvider, "campaign", result.campaign.campaignId);
                    }
                    if (result.adSet.adSetId) {
                        upsertMetaCampaignResource(metaProvider, "adSet", result.adSet.adSetId);
                    }
                    if (result.creative.creativeId) {
                        upsertMetaCampaignResource(metaProvider, "creative", result.creative.creativeId);
                    }
                    if (result.ad.adId) {
                        upsertMetaCampaignResource(metaProvider, "ad", result.ad.adId);
                    }

                    metaProvider.lastSyncedAt = new Date();
                }

                campaign.markModified("providers.metaAds");

                await campaign.save();

                // 5. Return the complete Meta execution result.
                providerResults[`metaAds`] = {
                    success: true,
                    accountId: metaRequest.accountId,
                    creationStatus: metaProvider.creationStatus,
                    validateOnly: result.validateOnly,
                    validationSource: result.validateOnly
                        ? (result.campaign.validationSource ?? "LOCAL")
                        : null,

                    campaign: result.campaign,
                    adSet: result.adSet,
                    creative: result.creative,
                    ad: result.ad,
                };
            } catch (error) {
                const message = getErrorMessage(error);
                // Raw provider payloads are intentionally not logged.
                const errorDetails: any =
                    error instanceof MetaAdsCampaignCreationError &&
                        isRecord(error.details)
                        ? error.details
                        : {};

                const providerErrorDetails =
                    errorDetails.originalErrorDetails ??
                    // A first-step failure is rethrown unwrapped: details is Meta's raw body.
                    (error instanceof MetaAdsCampaignCreationError ? error.details ?? null : null);

                const providerMetaError =
                    isRecord(providerErrorDetails) && isRecord(providerErrorDetails.error)
                        ? providerErrorDetails.error
                        : {};
                const metaErrorSubcode =
                    typeof providerMetaError.error_subcode === "number"
                        ? providerMetaError.error_subcode
                        : null;
                const isMetaBillingOptionUnavailable = metaErrorSubcode === 2446404;

                const providerStatusCode =
                    error instanceof MetaCampaignPrerequisiteError
                        ? error.statusCode
                        : error instanceof MetaAdsCampaignCreationError
                            ? error.statusCode
                            : error instanceof CampaignRequestValidationError
                                ? 400
                            : null;

                const partialResult = isRecord(errorDetails.partialResult)
                    ? errorDetails.partialResult
                    : {};

                const partialCampaign = isRecord(partialResult.campaign)
                    ? partialResult.campaign
                    : {};

                const partialAdSet = isRecord(partialResult.adSet)
                    ? partialResult.adSet
                    : {};

                const partialCreative = isRecord(partialResult.creative)
                    ? partialResult.creative
                    : {};

                const partialAd = isRecord(partialResult.ad)
                    ? partialResult.ad
                    : {};

                const campaignId =
                    typeof partialCampaign.campaignId === "string"
                        ? partialCampaign.campaignId
                        : null;

                const partialResources = [
                    {
                        resourceType: "campaign",
                        resourceId: campaignId,
                    },
                    {
                        resourceType: "adSet",
                        resourceId:
                            typeof partialAdSet.adSetId === "string"
                                ? partialAdSet.adSetId
                                : null,
                    },
                    {
                        resourceType: "creative",
                        resourceId:
                            typeof partialCreative.creativeId === "string"
                                ? partialCreative.creativeId
                                : null,
                    },
                    {
                        resourceType: "ad",
                        resourceId:
                            typeof partialAd.adId === "string"
                                ? partialAd.adId
                                : null,
                    },
                ].filter((resource) => Boolean(resource.resourceId));

                const knownPreMutationFailure =
                    error instanceof MetaCampaignPrerequisiteError ||
                    error instanceof CampaignRequestValidationError;
                const ambiguousMetaOutcome =
                    !knownPreMutationFailure &&
                    (!(error instanceof MetaAdsCampaignCreationError) ||
                        isUncertainProviderFailure(error.statusCode, message));
                if (metaProvider) {
                    for (const resource of partialResources) {
                        if (resource.resourceId) {
                            upsertMetaCampaignResource(
                                metaProvider,
                                resource.resourceType as MetaCampaignResourceType,
                                resource.resourceId,
                            );
                        }
                    }
                }
                const savedMetaResources = metaProvider && Array.isArray(metaProvider.resources)
                    ? metaProvider.resources
                    : partialResources;
                const mergedCampaignResource = savedMetaResources.find((item: unknown) =>
                    isRecord(item) &&
                    normalizeMetaCampaignResourceType(item.resourceType) === "campaign" &&
                    typeof (item.resourceId ?? item.id) === "string" &&
                    String(item.resourceId ?? item.id).trim().length > 0,
                );
                const mergedCampaignId =
                    campaignId ??
                    metaProvider?.providerCampaignId ??
                    (isRecord(mergedCampaignResource)
                        ? String(mergedCampaignResource.resourceId ?? mergedCampaignResource.id).trim()
                        : null) ??
                    null;
                const hasAnyMetaResources = savedMetaResources.length > 0 || Boolean(mergedCampaignId);
                const metaFailureStatus = ambiguousMetaOutcome
                    ? "needs_attention"
                    : hasAnyMetaResources
                        ? "partial"
                        : "failed";

                if (metaProvider) {
                    metaProvider.creationStatus = metaFailureStatus;

                    metaProvider.providerCampaignId = mergedCampaignId;
                    metaProvider.providerStatus = metaProvider.providerCampaignId ? "PAUSED" : null;
                    metaProvider.deliveryStatus = "PAUSED";
                    metaProvider.lastError = message;
                    metaProvider.lastErrorStatusCode = providerStatusCode;

                    metaProvider.lastSyncedAt =
                        hasAnyMetaResources || ambiguousMetaOutcome
                            ? new Date()
                            : metaProvider.lastSyncedAt ?? null;

                    campaign.markModified("providers.metaAds");
                    await campaign.save();
                }

                const reportedPartialResources = savedMetaResources.flatMap((item: unknown) => {
                    if (!isRecord(item)) return [];
                    const resourceType = typeof item.resourceType === "string" ? item.resourceType : "resource";
                    const resourceId = typeof (item.resourceId ?? item.id) === "string"
                        ? String(item.resourceId ?? item.id).trim()
                        : "";
                    return resourceId ? [{ resourceType, resourceId }] : [];
                });

                providerResults.metaAds = {
                    success: false,
                    accountId: metaRequest?.accountId ?? null,
                    creationStatus: metaFailureStatus,
                    failedStep:
                        error instanceof MetaCampaignPrerequisiteError
                            ? "PREREQUISITE_VALIDATION"
                            : typeof errorDetails.failedStep === "string"
                                ? errorDetails.failedStep
                                : null,
                    errorCode: error instanceof MetaCampaignPrerequisiteError
                        ? "META_CAMPAIGN_PREREQUISITE_FAILED"
                        : isMetaBillingOptionUnavailable
                            ? "META_BILLING_OPTION_NOT_AVAILABLE"
                            : null,
                    accountBillingEligibility: isMetaBillingOptionUnavailable
                        ? "REJECTED_BY_META_FOR_SELECTED_BILLING_EVENT"
                        : "NOT_PRECHECKED",
                    metaErrorSubcode,
                    error: message,
                    partialResources: reportedPartialResources,
                    providerStatusCode,
                };
            }
        }

        // ==========================================
        // GLOBAL CAMPAIGN RESPONSE
        // ==========================================
        const selectedProviderResults = request.platforms.map(
            (provider: AdvertisingProvider) => {
                const result: any = providerResults[provider];

                return {
                    provider,
                    success:
                        isRecord(result) &&
                        result[`success`] === true,
                };
            },
        );
        let aiCampaignDraftConsumption: unknown = null;
        if (request.onboardingRunId && !execution.validateOnly && idempotencyKey) {
            const outcomes: Partial<
                Record<
                    AdvertisingProvider,
                    NonNullable<ReturnType<typeof getAiCampaignDraftOutcomeFromCampaign>>
                >
            > = {};
            for (const provider of request.platforms) {
                const outcome = getAiCampaignDraftOutcomeFromCampaign(
                    campaign.providers[provider],
                );
                if (outcome) outcomes[provider] = outcome;
            }
            await finalizeAiCampaignDraftProviders({
                runId: request.onboardingRunId,
                clerkUserId: userId,
                campaignId: campaign._id.toString(),
                requestId: idempotencyKey,
                outcomes,
            });
            const updatedRun = await loadOwnedAiCampaignDraftRun(
                request.onboardingRunId,
                userId,
            );
            aiCampaignDraftConsumption =
                updatedRun?.aiCampaignDraftConsumption ?? null;
        }
        // Provider results are returned to the authenticated caller, not logged.
        const failedProviders = selectedProviderResults
            .filter((item: any) => !item.success)
            .map((item: any) => item.provider);

        const successfulProviders = selectedProviderResults
            .filter((item: any) => item.success)
            .map((item: any) => item.provider);

        const hasFailures = failedProviders.length > 0;

        const allFailed =
            failedProviders.length === request.platforms.length;

        const message = allFailed
            ? "Campaign request was saved, but all selected provider executions failed."
            : hasFailures
                ? "Campaign request was saved with partial provider success."
                : execution.validateOnly
                    ? "Campaign validation completed successfully. No external campaign resources were created."
                    : "Campaign creation completed successfully on all selected providers.";

        const responseStatus = allFailed
            ? 502
            : hasFailures
                ? 207
                : execution.validateOnly
                    ? 200
                    : 201;

        return res.status(responseStatus).json({
            success: !hasFailures,

            partialSuccess:
                hasFailures && successfulProviders.length > 0,

            message,

            failedProviders,
            successfulProviders,

            campaign: {
                id: campaign._id.toString(),
                name: campaign.name,
                businessName: campaign.businessName,
                objective: campaign.objective,
                platforms: campaign.platforms,

                providers: Object.fromEntries(
                    request.platforms.map(
                        (provider: AdvertisingProvider) => {
                            const providerData = campaign.providers[provider];

                            return [
                                provider,
                                {
                                    accountId: providerData?.accountId ?? null,
                                    creationStatus:
                                        providerData?.creationStatus ?? "pending",
                                    deliveryStatus:
                                        providerData?.deliveryStatus ?? "PAUSED",
                                    providerCampaignId:
                                        providerData?.providerCampaignId ?? null,
                                },
                            ];
                        },
                    ),
                ),

                createdAt: campaign.createdAt,
            },

            execution,
            providers: providerResults,
            ...(Object.keys(providerDiagnostics).length > 0 ? { providerDiagnostics } : {}),
            ...(request.onboardingRunId
                ? { aiCampaignDraftConsumption }
                : {}),
        });

    } catch (error) {
        if (error instanceof AiCampaignDraftConsumptionError) {
            return res.status(error.statusCode).json({
                success: false,
                message: getErrorMessage(error),
            });
        }
        if (error instanceof CampaignRequestValidationError) {
            return res.status(400).json({
                success: false,
                message: getErrorMessage(error),
            });
        }

        if (error instanceof MetaCampaignPrerequisiteError) {
            return res.status(error.statusCode).json({
                success: false,
                message: getErrorMessage(error),
                code: "META_CAMPAIGN_PREREQUISITE_FAILED",
            });
        }

        console.error("Create campaign request failed.", safeCampaignErrorMetadata(error));

        return res.status(500).json({
            success: false,
            message: "Failed to save the campaign request.",
        });
    }
});

router.get(
    "/idempotency/:key",
    requireCampaignAuthMiddleware,
    async (req: Request, res: Response) => {
        try {
            const { userId } = getAuth(req);
            if (!userId) return res.status(401).json({ success: false, message: "Authentication required." });
            const idempotencyKey = String(req.params.key ?? "").trim();
            if (!idempotencyKey || idempotencyKey.length > 200) {
                return res.status(400).json({ success: false, message: "Invalid campaign request key." });
            }

            const campaign = await CampaignModel.findOne({
                ownerUserId: userId,
                idempotencyKey,
            }).lean().exec();
            if (!campaign) {
                return res.status(404).json({
                    success: false,
                    code: "CAMPAIGN_IDEMPOTENCY_NOT_FOUND",
                    message: "No saved campaign record exists for this request yet.",
                });
            }

            let aiCampaignDraftConsumption: unknown = undefined;
            const onboardingRunId = typeof campaign.onboardingRunId === "string"
                ? campaign.onboardingRunId
                : campaign.onboardingRunId ? String(campaign.onboardingRunId) : "";
            if (onboardingRunId) {
                let run = await loadOwnedAiCampaignDraftRun(onboardingRunId, userId);
                const providerWorkPending = (campaign.platforms ?? []).some((provider: AdvertisingProvider) => {
                    const status = String(campaign.providers?.[provider]?.creationStatus ?? "").toLowerCase();
                    return status === "pending" || status.endsWith("_in_progress");
                });
                if (run && !providerWorkPending) {
                    await reconcileAiCampaignDraftIdempotencyReplay({
                        runId: onboardingRunId,
                        clerkUserId: userId,
                        requestId: idempotencyKey,
                        campaignId: String(campaign._id),
                        platforms: campaign.platforms,
                        providers: campaign.providers,
                    });
                    run = await loadOwnedAiCampaignDraftRun(onboardingRunId, userId);
                }
                aiCampaignDraftConsumption = run?.aiCampaignDraftConsumption ?? null;
            }

            res.setHeader("Cache-Control", "private, no-store");
            return res.status(200).json(buildSavedCampaignExecutionResponse({
                campaign,
                idempotencyKey,
                ...(aiCampaignDraftConsumption !== undefined ? { aiCampaignDraftConsumption } : {}),
            }));
        } catch (error) {
            if (error instanceof AiCampaignDraftConsumptionError) {
                return res.status(error.statusCode).json({ success: false, message: error.message });
            }
            console.error("Campaign idempotency lookup failed:", getErrorMessage(error));
            return res.status(500).json({
                success: false,
                message: "Unable to check the saved campaign request.",
            });
        }
    },
);

router.get(
    "/:campaignId/recovery",
    async (req: Request, res: Response) => {
        try {
            const { userId } = getAuth(req);
            if (!userId) return res.status(401).json({ success: false, message: "Authentication required." });
            const campaignId = String(req.params.campaignId ?? "");
            if (!/^[a-fA-F0-9]{24}$/.test(campaignId)) {
                return res.status(400).json({ success: false, message: "Invalid campaign reference." });
            }
            const campaign = await CampaignModel.findOne({ _id: campaignId, ownerUserId: userId }).lean();
            if (!campaign) return res.status(404).json({ success: false, message: "Campaign was not found." });

            const onboardingRunId = typeof campaign.onboardingRunId === "string"
                ? campaign.onboardingRunId
                : campaign.onboardingRunId ? String(campaign.onboardingRunId) : "";
            const onboardingRun = onboardingRunId
                ? await OnboardingRunModel.findOne({ _id: onboardingRunId, clerkUserId: userId })
                    .select("aiCampaignDraftConsumption aiCampaignDraft.blueprint")
                    .lean()
                    .exec()
                : null;
            const aiCampaignDraftConsumption = onboardingRun?.aiCampaignDraftConsumption ?? null;
            const summarizeProvider = (provider: string, providerData: any) => {
                const providerResources = Array.isArray(providerData?.resources)
                    ? providerData.resources.flatMap((item: unknown) => {
                        if (!isRecord(item)) return [];
                        const resourceType = typeof item.resourceType === "string" ? item.resourceType : "resource";
                        const resourceIdValue = item.resourceId ?? item.id ?? item.resourceName;
                        if (typeof resourceIdValue !== "string" || !resourceIdValue.trim()) return [];
                        return [{
                            resourceType,
                            resourceId: resourceIdValue.trim(),
                            ...(typeof item.resourceName === "string" ? { resourceName: item.resourceName } : {}),
                            ...(typeof item.status === "string" ? { status: item.status } : {}),
                        }];
                    })
                    : [];
                const creationStatus = String(providerData?.creationStatus ?? "unknown");
                const lastErrorStatusCode = typeof providerData?.lastErrorStatusCode === "number"
                    ? providerData.lastErrorStatusCode
                    : null;
                const consumptionStatus = aiCampaignDraftConsumption?.providers?.[provider]?.status ?? null;
                const providerCampaignId = typeof providerData?.providerCampaignId === "string"
                    ? providerData.providerCampaignId
                    : null;
                const providerCampaignResourceName = typeof providerData?.providerCampaignResourceName === "string"
                    ? providerData.providerCampaignResourceName
                    : null;
                const lastError = typeof providerData?.lastError === "string" ? providerData.lastError : null;
                const hasRemoteResources = Boolean(providerCampaignId || providerCampaignResourceName || providerResources.length);
                const safeToResume = consumptionStatus === "AVAILABLE"
                    && !hasRemoteResources
                    && lastErrorStatusCode !== null
                    && lastErrorStatusCode >= 400
                    && lastErrorStatusCode < 500
                    && !isUncertainProviderFailure(lastErrorStatusCode, lastError);
                const needsAttention = ["pending", "partial", "needs_attention"].includes(creationStatus.toLowerCase())
                    || creationStatus.toLowerCase().endsWith("_in_progress")
                    || (creationStatus.toLowerCase() === "failed" && !safeToResume)
                    || ["meta_creation_in_progress", "meta_resume_in_progress", "adset_retry_in_progress", "creative_retry_in_progress", "ad_retry_in_progress"].includes(creationStatus);
                return {
                    provider,
                    platformLabel: provider === "googleAds" ? "Google Ads" : "Meta Ads",
                    accountId: typeof providerData?.accountId === "string" ? providerData.accountId : null,
                    creationStatus,
                    deliveryStatus: typeof providerData?.deliveryStatus === "string" ? providerData.deliveryStatus : "UNKNOWN",
                    providerCampaignId,
                    providerCampaignResourceName,
                    lastError,
                    lastErrorStatusCode,
                    consumptionStatus,
                    hasRemoteResources,
                    needsAttention,
                    resources: providerResources,
                };
            };
            const providerSummaries = Object.entries(campaign.providers ?? {}).map(([provider, providerData]) =>
                summarizeProvider(provider, providerData),
            );
            const meta = campaign.providers?.metaAds;
            if (!meta) {
                const google = campaign.providers?.googleAds;
                if (!google) {
                    return res.status(409).json({ success: false, message: "This campaign has no provider recovery record." });
                }
                const googleSummary = summarizeProvider("googleAds", google);
                const googleComplete = googleSummary.creationStatus.toLowerCase() === "created";
                const googleValidated = googleSummary.creationStatus.toLowerCase() === "validated";
                const googleSafeToResume = googleSummary.consumptionStatus === "AVAILABLE"
                    && !googleSummary.hasRemoteResources
                    && googleSummary.lastErrorStatusCode !== null
                    && googleSummary.lastErrorStatusCode >= 400
                    && googleSummary.lastErrorStatusCode < 500
                    && !isUncertainProviderFailure(googleSummary.lastErrorStatusCode, googleSummary.lastError);
                const failedStep = googleComplete ? "Complete"
                    : googleValidated ? "Validation complete"
                    : googleSafeToResume ? "Safe to resume"
                    : "Needs reconciliation";
                const message = googleComplete
                    ? "Google Ads campaign creation is recorded as complete. The resources remain in their saved provider state."
                    : googleValidated
                        ? "Google Ads validation completed without creating provider resources. Return to the builder to run a confirmed live request."
                        : googleSafeToResume
                            ? "Google Ads rejected the request before creating provider resources. The saved AI draft remains available; correct the provider settings and continue the Google Ads branch. No existing Google campaign will be replayed."
                            : "Google Ads creation needs review. AdSyntra records the confirmed resources below, but does not have a safe automatic Google Ads retry flow. Check this exact account in Google Ads before attempting any new creation; do not replay the original request while the outcome is uncertain.";
                res.setHeader("Cache-Control", "private, no-store");
                return res.status(200).json({
                    success: true,
                    recovery: {
                        campaignName: campaign.name,
                        provider: "googleAds",
                        platformLabel: "Google Ads",
                        failedStep,
                        status: googleSummary.creationStatus,
                        deliveryStatus: googleSummary.deliveryStatus,
                        message,
                        retryCount: 0,
                        retryLimit: null,
                        retryAllowed: false,
                        providerSummary: googleSummary,
                        onboardingRunId: onboardingRunId || null,
                        hasSavedAiDraft: Boolean(onboardingRun?.aiCampaignDraft?.blueprint),
                        otherProviders: providerSummaries.filter((item) => item.provider !== "googleAds"),
                        aiCampaignDraftConsumption,
                        // Keep the shared response shape safe for the Meta form's
                        // initial state loader; Google recovery itself is read-only.
                        creativeSettings: {
                            name: "",
                            pageId: "",
                            instagramActorId: "",
                            format: "",
                            destinationType: "",
                            existingPostId: "",
                            primaryText: "",
                            headline: "",
                            description: "",
                            imageUrl: "",
                            destinationUrl: "",
                            callToAction: "",
                        },
                        settings: {
                            name: "",
                            budgetLevel: "CAMPAIGN",
                            dailyBudgetAmount: null,
                            lifetimeBudgetAmount: null,
                            startTime: "",
                            endTime: "",
                            optimizationGoal: "",
                            billingEvent: "",
                            targeting: {},
                        },
                        availableBillingEvents: [],
                    },
                });
            }
            const config = isRecord(meta.configuration) ? meta.configuration : {};
            const adSet = isRecord(config.adSet) ? config.adSet : {};
            const campaignConfig = isRecord(config.campaign) ? config.campaign : {};
            const ad = isRecord(config.ad) ? config.ad : {};
            const creative = isRecord(config.creative) ? config.creative
                : isRecord(ad.creativeDraft) ? ad.creativeDraft : {};
            const resources = Array.isArray(meta.resources) ? meta.resources : [];
            const hasResource = (type: string) => resources.some((item: unknown) => {
                if (!isRecord(item)) return false;
                return String(item.resourceType ?? "").replace(/[\s_-]/g, "").toLowerCase() === type.toLowerCase() &&
                    typeof (item.resourceId ?? item.id) === "string" && String(item.resourceId ?? item.id).trim().length > 0;
            });
            const hasAdSet = hasResource("adset");
            const hasCreative = hasResource("creative");
            const hasAd = hasResource("ad");
            const hasCampaignResource = hasResource("campaign");
            const storedCampaignId = typeof meta.providerCampaignId === "string" ? meta.providerCampaignId.trim() : "";
            const hasCampaign = Boolean(storedCampaignId) || hasCampaignResource;
            const campaignResource = resources.find((item: unknown) =>
                isRecord(item) &&
                String(item.resourceType ?? "").replace(/[\s_-]/g, "").toLowerCase() === "campaign",
            );
            const campaignResourceId = isRecord(campaignResource)
                ? String(campaignResource.resourceId ?? campaignResource.id ?? "").trim()
                : "";
            const campaignIdConflict = Boolean(storedCampaignId && campaignResourceId && storedCampaignId !== campaignResourceId);
            const resourceInventoryConsistent = !campaignIdConflict
                && (!hasAdSet || hasCampaign)
                && (!hasCreative || hasAdSet)
                && (!hasAd || hasCreative);
            const failedStep = !resourceInventoryConsistent ? "Needs reconciliation"
                : hasCampaign && hasAdSet && hasCreative && hasAd ? "Complete"
                : hasCampaign && hasAdSet && hasCreative && !hasAd ? "Ad"
                : hasCampaign && hasAdSet && !hasCreative && !hasAd ? "Ad Creative"
                : hasCampaign && !hasAdSet && !hasCreative && !hasAd ? "Ad Set"
                : "Campaign setup";
            const retryCount = Number(meta.recoveryRetryCount ?? 0);
            const metaNeedsReconciliation = ["needs_attention", "pending", "meta_creation_in_progress", "meta_resume_in_progress"].includes(
                String(meta.creationStatus ?? "").toLowerCase(),
            );
            const recoveryCampaignObjective =
                typeof campaignConfig.objective === "string" && campaignConfig.objective.trim()
                    ? campaignConfig.objective.trim()
                    : String(meta.providerObjective ?? "").trim();
            const capabilities = failedStep === "Ad Set" && recoveryCampaignObjective &&
                typeof adSet.optimization_goal === "string"
                ? getMetaAdsBillingCapabilities({
                    adAccountId: meta.accountId,
                    campaignObjective: recoveryCampaignObjective,
                    optimizationGoal: adSet.optimization_goal,
                })
                : null;
            const lastSyncedAtMillis = meta.lastSyncedAt
                ? new Date(String(meta.lastSyncedAt)).getTime()
                : campaign.updatedAt instanceof Date
                    ? campaign.updatedAt.getTime()
                    : Number.NaN;
            // Retry count is telemetry only. Resource inventory determines
            // which missing resource is eligible for another attempt.
            const staleAdSetRetry =
                meta.creationStatus === "adset_retry_in_progress" &&
                hasCampaign && !hasAdSet &&
                Number.isFinite(lastSyncedAtMillis) &&
                Date.now() - lastSyncedAtMillis >= 2 * 60 * 1000;
            const staleCreativeRetry =
                meta.creationStatus === "creative_retry_in_progress" &&
                hasCampaign && hasAdSet && !hasCreative && !hasAd &&
                Number.isFinite(lastSyncedAtMillis) &&
                Date.now() - lastSyncedAtMillis >= 2 * 60 * 1000;
            const staleAdRetry =
                meta.creationStatus === "ad_retry_in_progress" &&
                hasCampaign && hasAdSet && hasCreative && !hasAd &&
                Number.isFinite(lastSyncedAtMillis) &&
                Date.now() - lastSyncedAtMillis >= 2 * 60 * 1000;
            const retryableMissingAdNow =
                !metaNeedsReconciliation &&
                resourceInventoryConsistent && failedStep === "Ad" && hasCampaign && hasAdSet && hasCreative && !hasAd &&
                (meta.creationStatus !== "ad_retry_in_progress" || staleAdRetry);
            const retryableMissingAdSetNow =
                !metaNeedsReconciliation &&
                resourceInventoryConsistent && failedStep === "Ad Set" && hasCampaign && !hasAdSet &&
                (meta.creationStatus !== "adset_retry_in_progress" || staleAdSetRetry);
            const retryableMissingCreativeNow =
                !metaNeedsReconciliation &&
                resourceInventoryConsistent && failedStep === "Ad Creative" && hasCampaign && hasAdSet &&
                !hasCreative && !hasResource("ad") &&
                (meta.creationStatus !== "creative_retry_in_progress" || staleCreativeRetry);
            const otherProviders = providerSummaries.filter((item) => item.provider !== "metaAds");
            const otherProviderNeedsAttention = otherProviders.some((item) => item.needsAttention);
            const adDeliveryStatus = String(meta.deliveryStatus ?? "UNKNOWN");
            const humanMessage = metaNeedsReconciliation
                ? "Meta may have processed the previous request, but AdSyntra could not confirm and save the resulting resource ID. Do not retry this step yet. Verify the selected Meta account and resource inventory in Ads Manager first."
                : failedStep === "Complete"
                    ? otherProviderNeedsAttention
                        ? "The Meta Campaign, Ad Set, Creative and Ad are recorded in AdSyntra (delivery status: " + adDeliveryStatus + "). However, another provider on this campaign still needs attention — review the provider resource inventory below."
                        : "The Meta Campaign, Ad Set, Creative and Ad are recorded in AdSyntra. Current Ad delivery status in Meta: " + adDeliveryStatus + ". AdSyntra did not change the Ad's delivery status."
                : staleCreativeRetry || staleAdSetRetry || staleAdRetry
                    ? "The previous retry appears to have stalled. The already-created Meta resources were preserved. You can retry the missing resource."
                    : failedStep === "Ad Set"
                    ? "Meta created the campaign, but the Ad Set is missing. Review the settings below and retry only the Ad Set."
                    : failedStep === "Ad Creative"
                        ? "The Meta campaign and Ad Set are saved, but the Ad Creative is missing. Review the creative settings below and retry only the Creative."
                        : failedStep === "Ad"
                            ? "The Meta Campaign, Ad Set and Creative are saved. Only the Ad is missing; create it using the saved resources."
                            : failedStep === "Needs reconciliation"
                    ? "The saved Meta resource IDs are inconsistent. Do not retry any resource until the Campaign, Ad Set, Creative and Ad IDs have been checked against Meta Ads Manager."
                    : "This Meta campaign needs attention before its remaining setup can continue.";
            return res.json({
                success: true,
                recovery: {
                    campaignName: campaign.name,
                    provider: "metaAds",
                    platformLabel: "Meta Ads",
                    failedStep,
                    status: meta.creationStatus,
                    deliveryStatus: adDeliveryStatus,
                    message: humanMessage,
                    retryCount,
                    retryLimit: null,
                    // No retry-count or historical-error restriction. The missing
                    // resource and current in-flight state are checked above.
                    retryAllowed: retryableMissingAdSetNow || retryableMissingCreativeNow || retryableMissingAdNow,
                    providerSummary: summarizeProvider("metaAds", meta),
                    onboardingRunId: onboardingRunId || null,
                    hasSavedAiDraft: Boolean(onboardingRun?.aiCampaignDraft?.blueprint),
                    otherProviders: providerSummaries.filter((item) => item.provider !== "metaAds"),
                    aiCampaignDraftConsumption,
                    creativeSettings: {
                        name: typeof creative.name === "string" ? creative.name : "",
                        pageId: typeof creative.pageId === "string" ? creative.pageId : "",
                        instagramActorId: typeof creative.instagramActorId === "string"
                            ? creative.instagramActorId
                            : typeof creative.instagram_actor_id === "string"
                                ? creative.instagram_actor_id
                                : "",
                        format: String(creative.format ?? creative.creativeFormat ?? "SINGLE_IMAGE"),
                        destinationType: isRecord(creative.destination)
                            ? String(creative.destination.type ?? "WEBSITE")
                            : "WEBSITE",
                        existingPostId: typeof creative.existingPostId === "string" ? creative.existingPostId : "",
                        primaryText: typeof creative.primaryText === "string" ? creative.primaryText : "",
                        headline: typeof creative.headline === "string" ? creative.headline : "",
                        description: typeof creative.description === "string" ? creative.description : "",
                        imageUrl: typeof creative.imageUrl === "string" ? creative.imageUrl : "",
                        destinationUrl: typeof creative.destinationUrl === "string" ? creative.destinationUrl : "",
                        callToAction: typeof creative.callToAction === "string" ? creative.callToAction : "",
                    },
                    settings: {
                        name: typeof adSet.name === "string" ? adSet.name : "",
                        budgetLevel: String(campaignConfig.budgetLevel ?? adSet.budgetLevel ?? "CAMPAIGN"),
                        dailyBudgetAmount: typeof adSet.dailyBudgetAmount === "number" ? adSet.dailyBudgetAmount : null,
                        lifetimeBudgetAmount: typeof adSet.lifetimeBudgetAmount === "number" ? adSet.lifetimeBudgetAmount : null,
                        startTime: typeof adSet.startTime === "string" ? adSet.startTime : "",
                        endTime: typeof adSet.endTime === "string" ? adSet.endTime : "",
                        optimizationGoal: typeof adSet.optimization_goal === "string" ? adSet.optimization_goal : "",
                        billingEvent: typeof adSet.billing_event === "string" ? adSet.billing_event : "",
                        targeting: isRecord(adSet.targeting) ? adSet.targeting : {},
                    },
                    availableBillingEvents: capabilities?.supportedBillingEvents ?? [],
                },
            });
        } catch (error) {
            console.error("Campaign recovery lookup failed:", getErrorMessage(error));
            return res.status(500).json({ success: false, message: "Unable to load campaign recovery details." });
        }
    },
);

router.post(
    "/:campaignId/meta/ad-set/retry",
    async (req: Request, res: Response) => {
        try {
            const { userId } = getAuth(req);

            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required.",
                });
            }

            const campaignId: any = req.params[`campaignId`];
            const body: any = isRecord(req.body) ? req.body : {};

            if (!/^[a-fA-F0-9]{24}$/.test(campaignId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid application campaign ID.",
                });
            }

            if (body.confirm !== true) {
                return res.status(400).json({
                    success: false,
                    message: "Ad Set retry requires confirm: true.",
                });
            }

            // Accept an explicit candidate here; the shared server-side
            // capability matrix validates it after the saved objective and
            // optimization goal have been loaded.
            const editableAdSet = isRecord(body.adSet) ? body.adSet : {};
            const billingEventInput = editableAdSet.billing_event ?? body.billing_event;
            const billingEventOverride =
                billingEventInput === undefined
                    ? undefined
                    : typeof billingEventInput === "string" && billingEventInput.trim().length > 0
                        ? billingEventInput.trim().toUpperCase()
                        : null;
            const adSetOverrides: Record<string, unknown> = {};
            if (editableAdSet.name !== undefined) {
                if (typeof editableAdSet.name !== "string" || !editableAdSet.name.trim()) {
                    return res.status(400).json({ success: false, message: "Ad Set name must be a non-empty string." });
                }
                adSetOverrides.name = editableAdSet.name.trim();
            }
            for (const key of ["targeting", "placements"] as const) {
                if (editableAdSet[key] !== undefined) {
                    if (!isRecord(editableAdSet[key])) {
                        return res.status(400).json({ success: false, message: `Ad Set ${key} must be an object.` });
                    }
                    adSetOverrides[key] = editableAdSet[key];
                }
            }
            for (const key of ["dailyBudgetAmount", "lifetimeBudgetAmount"] as const) {
                if (editableAdSet[key] !== undefined) {
                    const value = editableAdSet[key];
                    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
                        return res.status(400).json({ success: false, message: `Ad Set ${key} must be a positive number.` });
                    }
                    adSetOverrides[key] = value;
                }
            }
            for (const key of ["startTime", "endTime"] as const) {
                if (editableAdSet[key] !== undefined) {
                    if (typeof editableAdSet[key] !== "string") {
                        return res.status(400).json({ success: false, message: `Ad Set ${key} must be an ISO date string.` });
                    }
                    adSetOverrides[key] = editableAdSet[key];
                }
            }

            if (billingEventOverride === null) {
                return res.status(400).json({
                    success: false,
                    message: "billing_event override must be a non-empty string.",
                });
            }

            // Always scope the application campaign to its owner.
            const campaign = await CampaignModel.findOne({
                _id: campaignId,
                ownerUserId: userId,
            });

            if (!campaign) {
                return res.status(404).json({
                    success: false,
                    message: "Campaign was not found.",
                });
            }

            if (!campaign.platforms.includes("metaAds")) {
                return res.status(409).json({
                    success: false,
                    message: "This campaign does not include Meta Ads.",
                });
            }

            const metaProvider = campaign.providers.metaAds;

            if (!metaProvider) {
                return res.status(409).json({
                    success: false,
                    message: "Meta provider configuration is missing.",
                });
            }

            const liveCreationBlockReason = getMetaLiveCreationBlockReason(metaProvider.configuration);
            if (liveCreationBlockReason) {
                return res.status(403).json({ success: false, message: liveCreationBlockReason });
            }

            // The original Campaign must already exist remotely.
            const existingCampaignId =
                metaProvider.providerCampaignId?.trim();

            if (
                !existingCampaignId ||
                !/^\d+$/.test(existingCampaignId)
            ) {
                return res.status(409).json({
                    success: false,
                    message:
                        "No valid existing Meta Campaign ID is stored. Ad Set retry is not possible.",
                });
            }

            // Inspect the saved resource inventory before deciding whether this
            // request may create the missing Ad Set.
            const resources = Array.isArray(metaProvider.resources)
                ? metaProvider.resources
                : [];

            const existingAdSet = resources.some((item: any) => {
                if (!isRecord(item)) return false;
                const resourceType = String(item.resourceType ?? "")
                    .replace(/[\s_-]/g, "")
                    .toLowerCase();
                const resourceId = item.resourceId ?? item.id;
                return resourceType === "adset" &&
                    typeof resourceId === "string" &&
                    /^\d+$/.test(resourceId.trim());
            });

            const adSetRetryStartedAt = metaProvider.lastSyncedAt
                ? new Date(String(metaProvider.lastSyncedAt)).getTime()
                : campaign.updatedAt instanceof Date
                    ? campaign.updatedAt.getTime()
                    : Number.NaN;
            const staleAdSetRetryRequest =
                metaProvider.creationStatus === "adset_retry_in_progress" &&
                !existingAdSet &&
                Number.isFinite(adSetRetryStartedAt) &&
                Date.now() - adSetRetryStartedAt >= 2 * 60 * 1000;
            if (staleAdSetRetryRequest) {
                const recoveredAt = new Date();
                const recovered = await CampaignModel.updateOne(
                    {
                        _id: campaignId,
                        ownerUserId: userId,
                        "providers.metaAds.creationStatus": "adset_retry_in_progress",
                        "providers.metaAds.lastSyncedAt": metaProvider.lastSyncedAt ?? null,
                    },
                    { $set: {
                        "providers.metaAds.creationStatus": "partial",
                        "providers.metaAds.lastError": "Previous Ad Set retry lease expired. No Ad Set resource was saved.",
                        "providers.metaAds.lastSyncedAt": recoveredAt,
                    } },
                ).exec();
                if (recovered.matchedCount === 1) {
                    metaProvider.creationStatus = "partial";
                    metaProvider.lastError = "Previous Ad Set retry lease expired. No Ad Set resource was saved.";
                    metaProvider.lastSyncedAt = recoveredAt;
                }
            }
            if (metaProvider.creationStatus === "adset_retry_in_progress") {
                return res.status(409).json({
                    success: false,
                    errorCode: "META_ADSET_RETRY_ALREADY_IN_PROGRESS",
                    message: "An Ad Set retry is still running. Refresh recovery after it finishes.",
                    creationStatus: metaProvider.creationStatus,
                });
            }
            if (["needs_attention", "pending", "meta_creation_in_progress", "meta_resume_in_progress"].includes(
                String(metaProvider.creationStatus ?? "").toLowerCase(),
            )) {
                return res.status(409).json({
                    success: false,
                    errorCode: "META_RESOURCE_RECONCILIATION_REQUIRED",
                    message: "The previous Meta operation has an uncertain outcome. Verify the Ad Set in Meta Ads Manager before retrying; AdSyntra will not risk creating a duplicate.",
                    creationStatus: metaProvider.creationStatus,
                });
            }
            if (existingAdSet) {
                return res.status(409).json({
                    success: false,
                    message: "An Ad Set ID is already stored. Refusing to create another Ad Set.",
                });
            }

            // Verify the ad account still belongs to this user and is active.
            const account = await AdAccountModel.findOne({
                userId,
                provider: "metaAds",
                externalAccountId: metaProvider.accountId,
                status: "active",
            })
                .select("_id externalAccountId")
                .lean();

            if (!account) {
                return res.status(403).json({
                    success: false,
                    message:
                        "The Meta Ad Account is inactive, unavailable, or does not belong to this user.",
                });
            }

            // Read the original provider configuration saved during
            // the initial campaign request.
            const configuration: any = isRecord(
                metaProvider.configuration,
            )
                ? metaProvider.configuration
                : null;

            const campaignConfig = isRecord(
                configuration?.campaign,
            )
                ? configuration.campaign
                : null;

            const adSetConfig = isRecord(
                configuration?.adSet,
            )
                ? configuration.adSet
                : null;

            if (!campaignConfig || !adSetConfig) {
                return res.status(422).json({
                    success: false,
                    message:
                        "Saved Meta Campaign or Ad Set configuration is missing.",
                });
            }

            const campaignObjective =
                typeof campaignConfig.objective === "string" && campaignConfig.objective.trim()
                    ? campaignConfig.objective.trim()
                    : String(metaProvider.providerObjective ?? "").trim();

            if (!campaignObjective) {
                return res.status(422).json({
                    success: false,
                    message:
                        "Saved Meta campaign objective is missing from both the campaign configuration and provider record.",
                });
            }

            const budgetLevel =
                campaignConfig.budgetLevel ??
                adSetConfig.budgetLevel ??
                "CAMPAIGN";

            if (
                budgetLevel !== "CAMPAIGN" &&
                budgetLevel !== "AD_SET"
            ) {
                return res.status(422).json({
                    success: false,
                    message: "Invalid saved Meta budget level.",
                });
            }

            const rawSpecialCategories =
                campaignConfig.specialAdCategories ??
                campaignConfig.special_ad_categories ??
                [];

            if (
                !Array.isArray(rawSpecialCategories) ||
                !rawSpecialCategories.every(
                    (item) => typeof item === "string",
                )
            ) {
                return res.status(422).json({
                    success: false,
                    message:
                        "Saved Meta special ad categories are invalid.",
                });
            }

            const optimizationGoal =
                typeof adSetConfig.optimization_goal === "string"
                    ? adSetConfig.optimization_goal.trim().toUpperCase()
                    : "";
            const effectiveAdSetConfig = {
                ...adSetConfig,
                ...adSetOverrides,
            };

            const storedBillingEvent =
                typeof adSetConfig.billing_event === "string"
                    ? adSetConfig.billing_event.trim().toUpperCase()
                    : "";

            const effectiveBillingEvent =
                billingEventOverride ?? storedBillingEvent;

            if (!optimizationGoal || !effectiveBillingEvent) {
                return res.status(422).json({
                    success: false,
                    message:
                        "Saved Ad Set optimization goal or billing event is missing.",
                });
            }

            // Validate the complete objective / optimization / billing pair
            // against this server's configured Meta Graph API version.
            const billingCapabilities = getMetaAdsBillingCapabilities({
                adAccountId: metaProvider.accountId,
                campaignObjective,
                optimizationGoal,
            });

            if (!billingCapabilities.supportedBillingEvents.includes(effectiveBillingEvent)) {
                return res.status(422).json({
                    success: false,
                    errorCode: "META_BILLING_COMBINATION_UNSUPPORTED",
                    message: `Billing event ${effectiveBillingEvent} is not supported for ${campaignObjective} / ${optimizationGoal} on ${billingCapabilities.apiVersion}.`,
                    apiVersion: billingCapabilities.apiVersion,
                    availableBillingEvents: billingCapabilities.supportedBillingEvents,
                });
            }

            const previousBillingEventWasRejected =
                String(metaProvider.lastError ?? "").includes("2446404");

            if (
                previousBillingEventWasRejected &&
                (!billingEventOverride || effectiveBillingEvent === storedBillingEvent)
            ) {
                return res.status(409).json({
                    success: false,
                    errorCode: "META_BILLING_OPTION_NOT_AVAILABLE",
                    message: "Meta rejected the previous billing event for this ad account. Select a different event from the supported options below; AdSyntra will not change it automatically.",
                    apiVersion: billingCapabilities.apiVersion,
                    rejectedBillingEvent: storedBillingEvent,
                    availableBillingEvents: billingCapabilities.supportedBillingEvents.filter(
                        (event) => event !== storedBillingEvent,
                    ),
                    accountEligibility: "META_CHECKS_ON_AD_SET_CREATE",
                });
            }

            const adSetInput = {
                ...effectiveAdSetConfig,

                campaignId: existingCampaignId,

                campaignObjective:
                    campaignObjective as MetaAdsCampaignObjective,

                specialAdCategories:
                    rawSpecialCategories as string[],

                budgetLevel,

                optimization_goal: optimizationGoal,

                billing_event: effectiveBillingEvent,

                validateOnly: false,
                confirm: true,
            } as unknown as CreateMetaAdsAdSetInput;

            // Claim the retry before contacting Meta.
            // This prevents a second simultaneous request from creating
            // another Ad Set for the same saved Campaign.
            const adSetRetryClaimedAt = new Date();
            const retryClaim = await CampaignModel.updateOne(
                {
                    _id: campaignId,
                    ownerUserId: userId,
                    "providers.metaAds.creationStatus": metaProvider.creationStatus,
                    "providers.metaAds.lastError": metaProvider.lastError ?? null,
                },
                {
                    $inc: { "providers.metaAds.recoveryRetryCount": 1 },
                    $set: {
                        "providers.metaAds.creationStatus": "adset_retry_in_progress",
                        "providers.metaAds.lastSyncedAt": adSetRetryClaimedAt,
                    },
                },
            ).exec();
            if (retryClaim.matchedCount !== 1) {
                return res.status(429).json({
                    success: false,
                    errorCode: "META_RECOVERY_RETRY_ALREADY_IN_PROGRESS",
                    message: "Another recovery attempt is already running. Refresh campaign recovery before continuing.",
                    retryCount,
                    retryLimit: null,
                });
            }
            metaProvider.recoveryRetryCount = retryCount + 1;
            metaProvider.creationStatus = "adset_retry_in_progress";

            // Persist the corrected billing event for subsequent steps.
            metaProvider.configuration = {
                ...configuration,
                campaign: {
                    ...campaignConfig,
                    objective: campaignObjective,
                },
                adSet: {
                    ...effectiveAdSetConfig,
                    billing_event: effectiveBillingEvent,
                },
            };

            campaign.markModified("providers.metaAds");
            await campaign.save();

            let createdAdSetId: string | null = null;

            try {
                const context = await getMetaAdsCreationContext(
                    userId,
                    metaProvider.accountId,
                );

                const result = await createMetaAdsAdSet(
                    context,
                    adSetInput,
                );

                if (!result.adSetId) {
                    throw new MetaAdsCampaignCreationError(
                        "Meta did not return an Ad Set ID.",
                        502,
                        result.metaResponse,
                    );
                }

                createdAdSetId = result.adSetId;

                // Save only the new Ad Set resource.
                metaProvider.resources.push({
                    resourceType: "adSet",
                    resourceId: result.adSetId,
                    status: "created",
                    deliveryStatus: "PAUSED",
                });

                // The complete workflow is still partial because
                // Creative and Ad creation have not happened yet.
                metaProvider.creationStatus = "partial";
                metaProvider.providerStatus = "PAUSED";
                metaProvider.deliveryStatus = "PAUSED";
                metaProvider.lastError = null;
                metaProvider.lastSyncedAt = new Date();

                campaign.markModified("providers.metaAds");
                await campaign.save();

                return res.status(200).json({
                    success: true,
                    message:
                        "Meta Ad Set created successfully under the existing Campaign. Creative and Ad creation are still pending.",

                    campaign: {
                        id: campaign._id.toString(),
                        name: campaign.name,
                    },

                    provider: {
                        provider: "metaAds",
                        accountId: metaProvider.accountId,
                        creationStatus: metaProvider.creationStatus,
                        campaignId: existingCampaignId,
                        adSetId: result.adSetId,
                    },

                    adSet: result,
                });
            } catch (error) {
                const message = getErrorMessage(error);

                const providerErrorDetails =
                    error instanceof MetaAdsCampaignCreationError
                        ? error.details ?? null
                        : null;
                const retryMetaError =
                    isRecord(providerErrorDetails) && isRecord(providerErrorDetails.error)
                        ? providerErrorDetails.error
                        : {};
                const retryMetaErrorSubcode =
                    typeof retryMetaError.error_subcode === "number"
                        ? retryMetaError.error_subcode
                        : null;

                // HTTP 5xx/408/499/timeout/network failures may have an ambiguous result:
                // Meta may have processed the request before the connection
                // failed. Do not allow an automatic duplicate retry.
                const errorStatusCode = error instanceof MetaAdsCampaignCreationError
                    ? error.statusCode
                    : 502;
                const needsAttention =
                    createdAdSetId !== null ||
                    !(error instanceof MetaAdsCampaignCreationError) ||
                    isUncertainProviderFailure(error.statusCode, message);

                metaProvider.creationStatus = needsAttention
                    ? "needs_attention"
                    : "partial";

                metaProvider.lastError = `Meta Ad Set retry failed during Ad Set: ${message}`;
                metaProvider.lastErrorStatusCode = errorStatusCode;
                metaProvider.lastSyncedAt = new Date();

                campaign.markModified("providers.metaAds");

                try {
                    await campaign.save();
                } catch (saveError) {
                    console.error(
                        "Failed to persist Meta Ad Set retry status:",
                        getErrorMessage(saveError),
                    );
                }

                console.error("[META AD SET RETRY FAILED]", {
                    campaignId,
                    providerCampaignId: existingCampaignId,
                    message,
                    errorName: error instanceof Error ? error.name : typeof error,
                    createdAdSetId,
                });

                return res
                    .status(
                        error instanceof MetaAdsCampaignCreationError
                            ? error.statusCode
                            : 502,
                    )
                    .json({
                        success: false,
                        message,
                        errorCode: retryMetaErrorSubcode === 2446404
                            ? "META_BILLING_OPTION_NOT_AVAILABLE"
                            : null,
                        metaErrorSubcode: retryMetaErrorSubcode,
                        accountBillingEligibility: retryMetaErrorSubcode === 2446404
                            ? "REJECTED_BY_META_FOR_SELECTED_BILLING_EVENT"
                            : "NOT_PRECHECKED",
                        failedStep: "Ad Set",
                        creationStatus: metaProvider.creationStatus,
                        campaignId: existingCampaignId,
                        createdAdSetId,
                    });
            }
        } catch (error) {
            console.error(
                "Meta Ad Set retry route error:",
                getErrorMessage(error),
            );

            return res.status(500).json({
                success: false,
                message: getErrorMessage(error),
            });
        }
    },
);

router.post(
    "/:campaignId/meta/creative/retry",
    async (req: any, res: Response) => {
        try {
            const { userId } = getAuth(req);

            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required.",
                });
            }

            const campaignId = req.params.campaignId;
            const body = isRecord(req.body) ? req.body : {};

            if (!/^[a-fA-F0-9]{24}$/.test(campaignId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid application campaign ID.",
                });
            }

            if (body.confirm !== true) {
                return res.status(400).json({
                    success: false,
                    message: "Creative retry requires confirm: true.",
                });
            }

            // Validate optional Creative overrides.
            if (
                body.creative !== undefined &&
                !isRecord(body.creative)
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Creative overrides must be an object.",
                });
            }

            const creativeOverrides: Record<string, unknown> =
                isRecord(body.creative) ? body.creative : {};

            const allowedOverrideFields = new Set([
                "name",
                "pageId",
                "instagramActorId",
                "primaryText",
                "headline",
                "description",
                "imageUrl",
                "destinationUrl",
                "existingPostId",
                "callToAction",
            ]);

            const unsupportedField = Object.keys(
                creativeOverrides,
            ).find((field) => !allowedOverrideFields.has(field));

            if (unsupportedField) {
                return res.status(400).json({
                    success: false,
                    message: `Unsupported Creative override: ${unsupportedField}.`,
                });
            }

            const invalidOverride = Object.entries(
                creativeOverrides,
            ).find(([, value]) => typeof value !== "string");

            if (invalidOverride) {
                return res.status(400).json({
                    success: false,
                    message:
                        `Creative override "${invalidOverride[0]}" must be a string.`,
                });
            }

            // Find the application Campaign owned by this user.
            const campaign = await CampaignModel.findOne({
                _id: campaignId,
                ownerUserId: userId,
            });

            if (!campaign) {
                return res.status(404).json({
                    success: false,
                    message: "Campaign was not found.",
                });
            }

            if (!campaign.platforms.includes("metaAds")) {
                return res.status(409).json({
                    success: false,
                    message: "This campaign does not include Meta Ads.",
                });
            }

            const metaProvider = campaign.providers.metaAds;

            if (!metaProvider) {
                return res.status(409).json({
                    success: false,
                    message: "Meta provider configuration is missing.",
                });
            }

            const liveCreationBlockReason = getMetaLiveCreationBlockReason(metaProvider.configuration);
            if (liveCreationBlockReason) {
                return res.status(403).json({ success: false, message: liveCreationBlockReason });
            }

            const resources = Array.isArray(metaProvider.resources)
                ? metaProvider.resources
                : [];

            const hasStoredResourceType = (acceptedTypes: string[]): boolean =>
                resources.some((item: unknown) => {
                    if (!isRecord(item)) return false;
                    const type = String(item.resourceType ?? "")
                        .replace(/[\s_-]/g, "")
                        .toLowerCase();
                    return acceptedTypes.includes(type);
                });
            const creativeRetryStartMillis = metaProvider.lastSyncedAt
                ? new Date(String(metaProvider.lastSyncedAt)).getTime()
                : campaign.updatedAt instanceof Date
                    ? campaign.updatedAt.getTime()
                    : Number.NaN;
            const storedAdSetExists = resources.some((item: unknown) => {
                if (!isRecord(item)) return false;
                const type = String(item.resourceType ?? "").replace(/[\s_-]/g, "").toLowerCase();
                const id = item.resourceId ?? item.id;
                return type === "adset" && typeof id === "string" && /^\d+$/.test(id.trim());
            });
            const staleCreativeRetryRequest =
                metaProvider.creationStatus === "creative_retry_in_progress" &&
                typeof metaProvider.providerCampaignId === "string" &&
                /^\d+$/.test(metaProvider.providerCampaignId.trim()) &&
                storedAdSetExists &&
                !hasStoredResourceType(["creative"]) &&
                !hasStoredResourceType(["ad"]) &&
                Number.isFinite(creativeRetryStartMillis) &&
                Date.now() - creativeRetryStartMillis >= 2 * 60 * 1000;
            if (staleCreativeRetryRequest) {
                const recoveredAt = new Date();
                const staleRetryMessage = "Previous Creative retry lease expired. No Creative or Ad resource was saved.";
                const recovered = await CampaignModel.updateOne(
                    {
                        _id: campaignId,
                        ownerUserId: userId,
                        "providers.metaAds.creationStatus": "creative_retry_in_progress",
                        "providers.metaAds.lastSyncedAt": metaProvider.lastSyncedAt ?? null,
                    },
                    { $set: {
                        "providers.metaAds.creationStatus": "partial",
                        "providers.metaAds.lastError": staleRetryMessage,
                        "providers.metaAds.lastSyncedAt": recoveredAt,
                    } },
                ).exec();
                if (recovered.matchedCount === 1) {
                    metaProvider.creationStatus = "partial";
                    metaProvider.lastError = staleRetryMessage;
                    metaProvider.lastSyncedAt = recoveredAt;
                }
            }
            if (metaProvider.creationStatus === "creative_retry_in_progress") {
                return res.status(409).json({
                    success: false,
                    errorCode: "META_CREATIVE_RETRY_ALREADY_IN_PROGRESS",
                    message: "A Creative retry is still running. Refresh recovery after it finishes.",
                    creationStatus: metaProvider.creationStatus,
                });
            }
            if (["needs_attention", "pending", "meta_creation_in_progress", "meta_resume_in_progress"].includes(
                String(metaProvider.creationStatus ?? "").toLowerCase(),
            )) {
                return res.status(409).json({
                    success: false,
                    errorCode: "META_RESOURCE_RECONCILIATION_REQUIRED",
                    message: "The previous Meta operation has an uncertain outcome. Verify the Creative in Meta Ads Manager before retrying; AdSyntra will not risk creating a duplicate.",
                    creationStatus: metaProvider.creationStatus,
                });
            }

            // Read previously created Meta resource IDs.
            const getResourceId = (
                acceptedTypes: string[],
            ): string | null => {
                const resource = resources.find((item: any) => {
                    if (!isRecord(item)) return false;

                    const type = String(
                        item.resourceType ?? "",
                    ).toLowerCase();

                    return acceptedTypes.includes(type);
                });

                if (!isRecord(resource)) return null;

                const resourceId =
                    resource.resourceId ?? resource.id;

                return typeof resourceId === "string" &&
                    /^\d+$/.test(resourceId)
                    ? resourceId
                    : null;
            };

            const existingCampaignId =
                metaProvider.providerCampaignId?.trim();

            const existingAdSetId = getResourceId([
                "adset",
                "ad_set",
            ]);

            if (
                !existingCampaignId ||
                !/^\d+$/.test(existingCampaignId) ||
                !existingAdSetId
            ) {
                return res.status(409).json({
                    success: false,
                    message:
                        "Existing Meta Campaign or Ad Set ID is missing. Creative retry cannot proceed.",
                });
            }

            // Prevent duplicate Creative or Ad creation.
            if (
                resources.some((item: any) => {
                    if (!isRecord(item)) return false;

                    const type = String(
                        item.resourceType ?? "",
                    ).toLowerCase();

                    return type === "creative";
                })
            ) {
                return res.status(409).json({
                    success: false,
                    message:
                        "A Creative resource is already stored. Refusing to create a duplicate.",
                });
            }

            if (
                resources.some((item: any) => {
                    if (!isRecord(item)) return false;

                    return (
                        String(item.resourceType ?? "").toLowerCase() ===
                        "ad"
                    );
                })
            ) {
                return res.status(409).json({
                    success: false,
                    message:
                        "An Ad resource already exists. Creative retry is not allowed.",
                });
            }

            // Verify account ownership and active status.
            const account = await AdAccountModel.findOne({
                userId,
                provider: "metaAds",
                externalAccountId: metaProvider.accountId,
                status: "active",
            })
                .select("_id externalAccountId")
                .lean();

            if (!account) {
                return res.status(403).json({
                    success: false,
                    message:
                        "Meta Ad Account is inactive or does not belong to this user.",
                });
            }

            // Read saved provider configuration.
            const configuration: any = isRecord(
                metaProvider.configuration,
            )
                ? metaProvider.configuration
                : null;

            if (!configuration) {
                return res.status(422).json({
                    success: false,
                    message:
                        "Saved Meta provider configuration is missing.",
                });
            }

            const adConfig = isRecord(configuration.ad)
                ? configuration.ad
                : {};

            const savedCreativeConfig = isRecord(
                configuration.creative,
            )
                ? configuration.creative
                : isRecord(adConfig.creativeDraft)
                    ? adConfig.creativeDraft
                    : null;

            if (!savedCreativeConfig) {
                return res.status(422).json({
                    success: false,
                    message:
                        "Saved Meta Creative configuration is missing.",
                });
            }

            // Apply optional corrected Creative values.
            const effectiveCreativeConfig: Record<string, unknown> = {
                ...savedCreativeConfig,
                ...creativeOverrides,
            };
            const effectiveRetryPreflightConfiguration = {
                ...configuration,
                ad: {
                    ...adConfig,
                    creativeDraft: effectiveCreativeConfig,
                },
            };
            await validateMetaCampaignPrerequisites(
                userId,
                metaProvider.accountId,
                effectiveRetryPreflightConfiguration,
            );
            const retryCreativeFormat = String(
                getConfigValue(effectiveCreativeConfig, "format", "creativeFormat") ?? "SINGLE_IMAGE",
            ).trim().toUpperCase();
            const retryDestinationDraft = getConfigValue(effectiveCreativeConfig, "destination");
            const retryDestinationType = isRecord(retryDestinationDraft)
                ? String(getConfigValue(retryDestinationDraft, "type") ?? "WEBSITE").trim().toUpperCase()
                : "WEBSITE";
            const retryExistingPostId = optionalConfigString(
                effectiveCreativeConfig,
                ["existingPostId", "existing_post_id"],
                "Meta existing Page post ID",
            );
            const retryPostSuffix = retryExistingPostId?.startsWith(
                String(getConfigValue(effectiveCreativeConfig, "pageId", "page_id") ?? "").trim() + "_",
            )
                ? retryExistingPostId.slice(String(getConfigValue(effectiveCreativeConfig, "pageId", "page_id") ?? "").trim().length + 1)
                : "";
            if (retryExistingPostId && (
                retryCreativeFormat !== "SINGLE_IMAGE" ||
                retryDestinationType !== "WEBSITE" ||
                !/^\d+$/.test(retryPostSuffix)
            )) {
                return res.status(422).json({
                    success: false,
                    message: "Choose a published post belonging to the saved Facebook Page. Existing Page posts currently support Website Single Image creatives.",
                });
            }
            if (
                !["SINGLE_IMAGE", "SINGLE_VIDEO"].includes(retryCreativeFormat) ||
                !["WEBSITE", "INSTANT_FORM", "MESSAGING", "APP"].includes(retryDestinationType)
            ) {
                return res.status(422).json({success: false, message: "Creative retry supports Single Image and Single Video with Website, Instant Form, Messaging or App Install destinations. Carousel requires a separate child-attachment workflow."});
            }
            const retryMessagingDestination = retryDestinationType === "MESSAGING"
                ? await resolveMetaMessagingDestinationForCreative(userId, effectiveCreativeConfig)
                : undefined;
            let retryAppDestination: {
                applicationId: string;
                platform: MetaAppStorePlatform;
                url: string;
                storeListingId: string;
            } | undefined;
            if (retryDestinationType === "APP") {
                const appDestination = isRecord(retryDestinationDraft) ? retryDestinationDraft : {};
                const appId = optionalConfigString(appDestination, ["appId", "app_id"], "Meta Application ID");
                if (!appId || !/^\d+$/.test(appId)) {
                    return res.status(422).json({ success: false, message: "The saved advertisable Meta App ID is missing or invalid." });
                }
                const storeIdentity = resolveMetaAppStoreListingForRequest(
                    getConfigValue(appDestination, "appStoreUrl", "app_store_url"),
                    getConfigValue(appDestination, "appStorePlatform", "app_store_platform"),
                );
                const savedCampaignConfig = isRecord(configuration.campaign) ? configuration.campaign : {};
                const savedAdSetConfig = isRecord(configuration.adSet) ? configuration.adSet : {};
                const savedPromotedObjectValue = getConfigValue(savedAdSetConfig, "promoted_object", "promotedObject");
                const savedPromotedObject = isRecord(savedPromotedObjectValue) ? savedPromotedObjectValue : {};
                const savedPromotedAppId = optionalConfigString(savedPromotedObject, ["application_id", "applicationId"], "Meta promoted application ID");
                const savedPromotedStoreUrl = optionalConfigString(savedPromotedObject, ["object_store_url", "objectStoreUrl"], "Meta promoted application store URL");
                const savedObjective = String(getConfigValue(savedCampaignConfig, "objective") ?? "").trim().toUpperCase();
                const savedOptimizationGoal = String(getConfigValue(savedAdSetConfig, "optimization_goal", "optimizationGoal") ?? "").trim().toUpperCase();
                const savedBillingEvent = String(getConfigValue(savedAdSetConfig, "billing_event", "billingEvent") ?? "").trim().toUpperCase();
                const savedPlacementsValue = getConfigValue(savedAdSetConfig, "placements");
                const savedPlacements = isRecord(savedPlacementsValue) ? savedPlacementsValue : {};
                if (savedPromotedAppId !== appId || savedPromotedStoreUrl !== storeIdentity.url) {
                    return res.status(422).json({ success: false, message: "The saved App Store destination and Ad Set promoted_object do not match. Rebuild the App Install request before retrying." });
                }
                if (savedObjective !== "OUTCOME_APP_PROMOTION" || savedOptimizationGoal !== "APP_INSTALLS" || savedBillingEvent !== "IMPRESSIONS") {
                    return res.status(422).json({ success: false, message: "App Install creative retry requires App Promotion → APP_INSTALLS with Impressions billing." });
                }
                if (String(getConfigValue(savedPlacements, "mode") ?? "AUTOMATIC").toUpperCase() !== "AUTOMATIC") {
                    return res.status(422).json({ success: false, message: "App Install creative retry requires Automatic placements." });
                }
                await revalidateMetaAdvertisableApplicationForAccount(userId, metaProvider.accountId, appId);
                retryAppDestination = {
                    applicationId: appId,
                    platform: storeIdentity.platform,
                    url: storeIdentity.url,
                    storeListingId: storeIdentity.storeListingId,
                };
            }
            if (retryDestinationType === "MESSAGING") {
                const savedCampaignConfig = isRecord(configuration.campaign) ? configuration.campaign : {};
                const savedAdSetConfig = isRecord(configuration.adSet) ? configuration.adSet : {};
                const savedObjective = String(getConfigValue(savedCampaignConfig, "objective") ?? "").trim().toUpperCase();
                const savedOptimizationGoal = String(getConfigValue(savedAdSetConfig, "optimization_goal", "optimizationGoal") ?? "").trim().toUpperCase();
                const savedBillingEvent = String(getConfigValue(savedAdSetConfig, "billing_event", "billingEvent") ?? "").trim().toUpperCase();
                const savedPlacementsValue = getConfigValue(savedAdSetConfig, "placements");
                const savedPlacements = isRecord(savedPlacementsValue) ? savedPlacementsValue : {};
                if (savedObjective !== "OUTCOME_ENGAGEMENT" || savedOptimizationGoal !== "CONVERSATIONS" || savedBillingEvent !== "IMPRESSIONS") {
                    return res.status(422).json({success: false, message: "Messaging creative retry requires Engagement → Conversations with Impressions billing."});
                }
                if (String(getConfigValue(savedPlacements, "mode") ?? "").toUpperCase() !== "AUTOMATIC") {
                    return res.status(422).json({success: false, message: "Messaging creative retry requires Automatic placements."});
                }
            }
            const retryInstantFormId = retryDestinationType === "INSTANT_FORM" && isRecord(retryDestinationDraft)
                ? optionalConfigString(
                    retryDestinationDraft,
                    ["instantFormId", "instant_form_id"],
                    "Meta Instant Form ID",
                )
                : undefined;
            if (retryDestinationType === "INSTANT_FORM" && (!retryInstantFormId || !/^\d+$/.test(retryInstantFormId))) {
                return res.status(422).json({
                    success: false,
                    message: "The saved Meta Instant Form is missing or invalid. Select an available Page-owned form before retrying.",
                });
            }
            if (retryDestinationType === "INSTANT_FORM") {
                const savedCampaignConfig = isRecord(configuration.campaign)
                    ? configuration.campaign
                    : {};
                const savedAdSetConfig = isRecord(configuration.adSet)
                    ? configuration.adSet
                    : {};
                const savedObjective = String(
                    getConfigValue(savedCampaignConfig, "objective") ?? "",
                ).trim().toUpperCase();
                const savedOptimizationGoal = String(
                    getConfigValue(savedAdSetConfig, "optimization_goal", "optimizationGoal") ?? "",
                ).trim().toUpperCase();
                if (savedObjective !== "OUTCOME_LEADS" || savedOptimizationGoal !== "LEAD_GENERATION") {
                    return res.status(422).json({
                        success: false,
                        message: "Instant Form creative retry requires the saved Leads campaign objective and LEAD_GENERATION Ad Set optimization goal.",
                    });
                }
            }

            const adName =
                optionalConfigString(
                    adConfig,
                    ["name"],
                    "Meta Ad name",
                ) ?? `${campaign.name} - Ad`;

            const creativeName =
                optionalConfigString(
                    effectiveCreativeConfig,
                    ["name"],
                    "Meta Creative name",
                ) ?? `${adName} Creative`;

            const destinationUrl = retryDestinationType === "MESSAGING"
                ? undefined
                : retryDestinationType === "INSTANT_FORM"
                    ? "https://fb.me/"
                    : retryDestinationType === "APP"
                        ? retryAppDestination?.url
                        : optionalConfigString(
                            effectiveCreativeConfig,
                            ["destinationUrl", "destination_url"],
                            "Meta Creative destination URL",
                        ) ??
                        (
                            typeof campaign.websiteUrl === "string"
                                ? campaign.websiteUrl
                                : undefined
                        );

            if (retryDestinationType === "WEBSITE" && !destinationUrl && !retryExistingPostId) {
                return res.status(422).json({
                    success: false,
                    message:
                        "Meta Creative destination URL is missing.",
                });
            }
            // The selected Asset Library references were resolved and saved
            // by the initial campaign route. Never accept a Meta image hash
            // from retry request JSON; only reuse a hash persisted by our API.
            const rawCreativeAssetReferences = Array.isArray(
                configuration.creativeAssetReferences,
            )
                ? configuration.creativeAssetReferences
                : [];

            const selectedPrivateMetaImages = (retryExistingPostId ? [] : rawCreativeAssetReferences).filter(
                (item: unknown) =>
                    isRecord(item) &&
                    item.providerUploadRequired === true &&
                    Array.isArray(item.intendedPlatforms) &&
                    item.intendedPlatforms.includes("metaAds") &&
                    (item.kind === "IMAGE" || item.kind === "LOGO"),
            ) as Array<Record<string, unknown>>;

            const selectedPrivateMetaVideos = (retryExistingPostId ? [] : rawCreativeAssetReferences).filter(
                (item: unknown) =>
                    isRecord(item) &&
                    item.providerUploadRequired === true &&
                    Array.isArray(item.intendedPlatforms) &&
                    item.intendedPlatforms.includes("metaAds") &&
                    item.kind === "VIDEO",
            ) as Array<Record<string, unknown>>;

            if (retryCreativeFormat === "SINGLE_IMAGE") {
                if (selectedPrivateMetaVideos.length > 0) {
                    return res.status(422).json({
                        success: false,
                        message: "A Single Image creative cannot use a selected video asset.",
                    });
                }
                if (selectedPrivateMetaImages.length > 1) {
                    return res.status(422).json({
                        success: false,
                        message: "The current Meta creative retry supports one selected Asset Library image per ad.",
                    });
                }
            } else {
                if (selectedPrivateMetaVideos.length !== 1 || selectedPrivateMetaImages.length > 0) {
                    return res.status(422).json({
                        success: false,
                        message: "A Single Video retry requires exactly one private Meta VIDEO asset and no image asset.",
                    });
                }
            }

            const selectedMetaImage = selectedPrivateMetaImages[0];
            const selectedMetaAssetId = retryCreativeFormat === "SINGLE_IMAGE" && typeof selectedMetaImage?.assetId === "string"
                ? selectedMetaImage.assetId
                : null;
            const selectedMetaVideo = selectedPrivateMetaVideos[0];
            const selectedMetaVideoAssetId = retryCreativeFormat === "SINGLE_VIDEO" && typeof selectedMetaVideo?.assetId === "string"
                ? selectedMetaVideo.assetId
                : null;

            const currentConfiguration = isRecord(metaProvider.configuration)
                ? metaProvider.configuration
                : {};

            const previousUploads = Array.isArray(
                currentConfiguration.creativeAssetUploads,
            )
                ? currentConfiguration.creativeAssetUploads
                : [];

            const matchingSavedVideoUpload = selectedMetaVideoAssetId
                ? previousUploads.find(
                    (item: unknown) =>
                        isRecord(item) &&
                        item.provider === "metaAds" &&
                        item.assetId === selectedMetaVideoAssetId &&
                        typeof item.videoId === "string" &&
                        item.videoId.trim() &&
                        normalizeMetaAccountId(item.adAccountId) === normalizeMetaAccountId(metaProvider.accountId),
                ) as Record<string, unknown> | undefined
                : undefined;

            let retryVideoId = typeof matchingSavedVideoUpload?.videoId === "string"
                ? matchingSavedVideoUpload.videoId.trim()
                : undefined;
            let retryVideoThumbnailUrl = typeof matchingSavedVideoUpload?.thumbnailUrl === "string"
                ? matchingSavedVideoUpload.thumbnailUrl.trim()
                : undefined;

            const matchingSavedUpload = selectedMetaAssetId
                ? previousUploads.find(
                    (item: unknown) =>
                        isRecord(item) &&
                        item.provider === "metaAds" &&
                        item.assetId === selectedMetaAssetId &&
                        typeof item.imageHash === "string" &&
                        item.imageHash.trim() &&
                        normalizeMetaAccountId(item.adAccountId) ===
                        normalizeMetaAccountId(metaProvider.accountId),
                ) as Record<string, unknown> | undefined
                : undefined;

            let retryImageHash =
                typeof matchingSavedUpload?.imageHash === "string"
                    ? matchingSavedUpload.imageHash.trim()
                    : undefined;

            const configuredImageUrl = optionalConfigString(
                effectiveCreativeConfig,
                ["imageUrl", "image_url"],
                "Meta Creative image URL",
            );

            // Get the current account context for account-scoped hash reuse
            // and, when needed, upload the server-owned binary file.
            const metaContext = await getMetaAdsCreationContext(
                userId,
                metaProvider.accountId,
            );

            if (selectedMetaAssetId && !retryImageHash) {
                const imageFile = await readOwnedCampaignImageAsset(
                    userId,
                    selectedMetaAssetId,
                );

                const uploadResult = await uploadMetaAdsImageAsset(
                    metaContext,
                    {
                        buffer: imageFile.buffer,
                        fileName: imageFile.fileName,
                        mimeType: imageFile.mimeType,
                    },
                );

                retryImageHash = uploadResult.imageHash;

                const uploadRecord = {
                    provider: "metaAds",
                    assetId: selectedMetaAssetId,
                    imageHash: uploadResult.imageHash,
                    adAccountId: uploadResult.adAccountId,
                    fileName: uploadResult.fileName,
                    mimeType: uploadResult.mimeType,
                    uploadedAt: new Date(),
                };

                const retainedUploads = previousUploads.filter(
                    (item: unknown) =>
                        !(
                            isRecord(item) &&
                            item.provider === "metaAds" &&
                            item.assetId === selectedMetaAssetId &&
                            normalizeMetaAccountId(item.adAccountId) ===
                            normalizeMetaAccountId(metaContext.adAccountId)
                        ),
                );

                metaProvider.configuration = {
                    ...currentConfiguration,
                    creativeAssetUploads: [
                        ...retainedUploads,
                        uploadRecord,
                    ],
                };

                campaign.markModified("providers.metaAds");
                await campaign.save();
            }

            if (retryCreativeFormat === "SINGLE_IMAGE" && !retryExistingPostId && !retryImageHash && !configuredImageUrl) {
                return res.status(422).json({
                    success: false,
                    message: "Meta Creative image is missing. Select an Asset Library image or configure an HTTPS image URL before retrying.",
                });
            }

            if (retryCreativeFormat === "SINGLE_VIDEO" && selectedMetaVideoAssetId) {
                const videoFile = await readOwnedCampaignVideoAsset(userId, selectedMetaVideoAssetId);
                if (!retryVideoId) {
                    const uploadResult = await uploadMetaAdsVideoAsset(metaContext, {
                        buffer: videoFile.buffer,
                        fileName: videoFile.fileName,
                        mimeType: videoFile.mimeType,
                        title: videoFile.fileName,
                    });
                    retryVideoId = uploadResult.videoId;
                    const uploadRecord = {
                        provider: "metaAds",
                        assetId: selectedMetaVideoAssetId,
                        videoId: uploadResult.videoId,
                        adAccountId: uploadResult.adAccountId,
                        fileName: uploadResult.fileName,
                        mimeType: uploadResult.mimeType,
                        fileSizeBytes: uploadResult.fileSizeBytes,
                        processingStatus: "PROCESSING",
                        uploadedAt: new Date(),
                    };
                    const retainedUploads = previousUploads.filter(
                        (item: unknown) => !(isRecord(item) && item.provider === "metaAds" && item.assetId === selectedMetaVideoAssetId && normalizeMetaAccountId(item.adAccountId) === normalizeMetaAccountId(metaContext.adAccountId)),
                    );
                    metaProvider.configuration = {
                        ...currentConfiguration,
                        creativeAssetUploads: [...retainedUploads, uploadRecord],
                    };
                    campaign.markModified("providers.metaAds");
                    await campaign.save();
                }

                const readyVideo = await waitForMetaAdsVideoReady(metaContext, retryVideoId);
                retryVideoId = readyVideo.videoId;
                retryVideoThumbnailUrl = readyVideo.thumbnailUrl;
                const completedUpload = {
                    provider: "metaAds",
                    assetId: selectedMetaVideoAssetId,
                    videoId: readyVideo.videoId,
                    thumbnailUrl: readyVideo.thumbnailUrl,
                    adAccountId: metaContext.adAccountId,
                    fileName: videoFile.fileName,
                    mimeType: videoFile.mimeType,
                    fileSizeBytes: videoFile.sizeBytes,
                    processingStatus: "READY",
                    uploadedAt: matchingSavedVideoUpload?.uploadedAt ?? new Date(),
                    processedAt: new Date(),
                };
                const retainedUploads = previousUploads.filter(
                    (item: unknown) => !(isRecord(item) && item.provider === "metaAds" && item.assetId === selectedMetaVideoAssetId && normalizeMetaAccountId(item.adAccountId) === normalizeMetaAccountId(metaContext.adAccountId)),
                );
                metaProvider.configuration = {
                    ...currentConfiguration,
                    creativeAssetUploads: [...retainedUploads, completedUpload],
                };
                campaign.markModified("providers.metaAds");
                await campaign.save();
            }

            // Build only the Creative input.
            const creativeInput: CreateMetaAdsAdCreativeInput = {
                name: creativeName,
                format: retryCreativeFormat,
                destinationType: retryDestinationType === "APP" ? "APP_STORE" : retryDestinationType,
                ...(retryInstantFormId && { instantFormId: retryInstantFormId }),
                ...(retryMessagingDestination && {
                    messagingDestinationType: retryMessagingDestination.type,
                    messagingDestinationId: retryMessagingDestination.id,
                    ...(retryMessagingDestination.whatsappNumber && { whatsappNumber: retryMessagingDestination.whatsappNumber }),
                }),

                pageId: requireConfigString(
                    effectiveCreativeConfig,
                    ["pageId", "page_id"],
                    "Meta Facebook Page ID",
                ),

                instagramActorId: optionalConfigString(
                    effectiveCreativeConfig,
                    ["instagramActorId", "instagram_actor_id"],
                    "Meta Instagram Actor ID",
                ),

                existingPostId: retryExistingPostId ?? undefined,

                primaryText: retryExistingPostId
                    ? optionalConfigString(effectiveCreativeConfig, ["primaryText", "message"], "Meta Creative primary text") ?? ""
                    : requireConfigString(
                        effectiveCreativeConfig,
                        ["primaryText", "message"],
                        "Meta Creative primary text",
                    ),

                headline: retryExistingPostId
                    ? optionalConfigString(effectiveCreativeConfig, ["headline", "name"], "Meta Creative headline") ?? ""
                    : requireConfigString(
                        effectiveCreativeConfig,
                        ["headline", "name"],
                        "Meta Creative headline",
                    ),

                description: optionalConfigString(
                    effectiveCreativeConfig,
                    ["description"],
                    "Meta Creative description",
                ),

                ...(retryVideoId && {
                    videoId: retryVideoId,
                    videoThumbnailUrl: retryVideoThumbnailUrl,
                }),
                ...(retryImageHash
                    ? { imageHash: retryImageHash }
                    : { imageUrl: configuredImageUrl }),

                ...(destinationUrl && { destinationUrl }),

                callToAction: (retryDestinationType === "APP"
                    ? "INSTALL_MOBILE_APP"
                    : retryDestinationType === "MESSAGING"
                        ? retryMessagingDestination?.type === "MESSENGER"
                            ? "MESSAGE_PAGE"
                            : retryMessagingDestination?.type === "INSTAGRAM_DIRECT"
                                ? "INSTAGRAM_MESSAGE"
                                : "WHATSAPP_MESSAGE"
                        : retryExistingPostId
                            ? optionalConfigString(effectiveCreativeConfig, ["callToAction", "call_to_action"], "Meta Creative call to action") ?? "LEARN_MORE"
                            : requireConfigString(effectiveCreativeConfig, ["callToAction", "call_to_action"], "Meta Creative call to action")) as CreateMetaAdsAdCreativeInput["callToAction"],

                validateOnly: false,
                confirm: true,
            };

            // Persist the corrected configuration and claim the retry.
            const updatedConfiguration: Record<string, unknown> = {
                ...configuration,
            };

            if (isRecord(configuration.creative)) {
                updatedConfiguration[`creative`] =
                    effectiveCreativeConfig;
            } else {
                updatedConfiguration[`ad`] = {
                    ...adConfig,
                    creativeDraft: effectiveCreativeConfig,
                };
            }

            const recoveryRetryCount = Number(metaProvider.recoveryRetryCount ?? 0);
            const retryStartedAt = new Date();
            const creativeRetryClaim = await CampaignModel.updateOne(
                {
                    _id: campaignId,
                    ownerUserId: userId,
                    "providers.metaAds.creationStatus": metaProvider.creationStatus,
                    "providers.metaAds.lastError": metaProvider.lastError ?? null,
                },
                {
                    $inc: { "providers.metaAds.recoveryRetryCount": 1 },
                    $set: {
                        "providers.metaAds.creationStatus": "creative_retry_in_progress",
                        "providers.metaAds.lastError": null,
                        "providers.metaAds.lastSyncedAt": retryStartedAt,
                    },
                },
            ).exec();
            if (creativeRetryClaim.matchedCount !== 1) {
                return res.status(429).json({
                    success: false,
                    errorCode: "META_RECOVERY_RETRY_ALREADY_IN_PROGRESS",
                    message: "Another recovery attempt is already running. Refresh campaign recovery before continuing.",
                    retryCount: recoveryRetryCount,
                    retryLimit: null,
                });
            }
            metaProvider.configuration = updatedConfiguration;
            metaProvider.recoveryRetryCount = recoveryRetryCount + 1;
            metaProvider.creationStatus = "creative_retry_in_progress";
            metaProvider.lastError = null;
            metaProvider.lastSyncedAt = retryStartedAt;

            campaign.markModified("providers.metaAds");
            await campaign.save();

            let createdCreativeId: string | null = null;

            try {
                // Obtain Meta API context.
                const context = metaContext;

                // Create ONLY the Ad Creative.
                const result = await createMetaAdsAdCreative(
                    context,
                    creativeInput,
                );

                if (!result.creativeId) {
                    throw new MetaAdsCampaignCreationError(
                        "Meta did not return a Creative ID.",
                        502,
                        result.metaResponse,
                    );
                }

                createdCreativeId = result.creativeId;

                // Store the newly created Creative.
                metaProvider.resources.push({
                    resourceType: "creative",
                    resourceId: result.creativeId,
                    status: "created",
                });

                // Ad creation is still pending.
                metaProvider.creationStatus = "partial";
                metaProvider.providerStatus = "PAUSED";
                metaProvider.deliveryStatus = "PAUSED";
                metaProvider.lastError = null;
                metaProvider.lastSyncedAt = new Date();

                campaign.markModified("providers.metaAds");
                await campaign.save();

                return res.status(200).json({
                    success: true,
                    message:
                        "Meta Creative created successfully using the existing Campaign and Ad Set. Ad creation is still pending.",

                    campaign: {
                        id: campaign._id.toString(),
                        name: campaign.name,
                        campaignId: existingCampaignId,
                    },

                    provider: {
                        provider: "metaAds",
                        accountId: metaProvider.accountId,
                        creationStatus: metaProvider.creationStatus,
                        campaignId: existingCampaignId,
                        adSetId: existingAdSetId,
                        creativeId: result.creativeId,
                    },

                    creative: result,
                });
            } catch (error) {
                const originalMessage = getErrorMessage(error);

                const message =
                    `Meta Ads setup partially completed. Creation failed during Creative retry: ${originalMessage}`;

                const providerErrorDetails =
                    error instanceof MetaAdsCampaignCreationError
                        ? error.details ?? null
                        : null;

                // Avoid blind retries when the remote result is ambiguous.
                const errorStatusCode = error instanceof MetaAdsCampaignCreationError
                    ? error.statusCode
                    : 502;
                const needsAttention =
                    createdCreativeId !== null ||
                    !(error instanceof MetaAdsCampaignCreationError) ||
                    isUncertainProviderFailure(error.statusCode, message);

                metaProvider.creationStatus = needsAttention
                    ? "needs_attention"
                    : "partial";

                metaProvider.lastError = `Meta Creative retry failed during Creative: ${message}`;
                metaProvider.lastErrorStatusCode = errorStatusCode;
                metaProvider.lastSyncedAt = new Date();

                campaign.markModified("providers.metaAds");

                try {
                    await campaign.save();
                } catch (saveError) {
                    console.error(
                        "Failed to persist Meta Creative retry status:",
                        getErrorMessage(saveError),
                    );

                    // A failed document save must not leave the provider stuck
                    // at creative_retry_in_progress. Persist the terminal status
                    // with a conditional update as a fallback.
                    try {
                        await CampaignModel.updateOne(
                            {
                                _id: campaignId,
                                ownerUserId: userId,
                                "providers.metaAds.creationStatus": "creative_retry_in_progress",
                            },
                            {
                                $set: {
                                    "providers.metaAds.creationStatus": metaProvider.creationStatus,
                                    "providers.metaAds.lastError": metaProvider.lastError,
                                    "providers.metaAds.lastErrorStatusCode": metaProvider.lastErrorStatusCode,
                                    "providers.metaAds.lastSyncedAt": metaProvider.lastSyncedAt,
                                },
                            },
                        ).exec();
                    } catch (fallbackSaveError) {
                        console.error(
                            "Failed to persist Meta Creative retry status with fallback update:",
                            getErrorMessage(fallbackSaveError),
                        );
                    }
                }

                console.error("[META CREATIVE RETRY FAILED]", {
                    campaignId,
                    providerCampaignId: existingCampaignId,
                    adSetId: existingAdSetId,
                    message,
                    errorName: error instanceof Error ? error.name : typeof error,
                    createdCreativeId,
                });

                return res
                    .status(
                        error instanceof MetaAdsCampaignCreationError
                            ? error.statusCode
                            : 502,
                    )
                    .json({
                        success: false,
                        message,
                        failedStep: "Creative",
                        creationStatus: metaProvider.creationStatus,
                        campaignId: existingCampaignId,
                        adSetId: existingAdSetId,
                        createdCreativeId,
                    });
            }
        } catch (error) {
            console.error(
                "Meta Creative retry route error:",
                getErrorMessage(error),
            );

            return res.status(
                error instanceof CampaignRequestValidationError
                    ? 400
                    : 500,
            ).json({
                success: false,
                message: getErrorMessage(error),
            });
        }
    },
);


router.post(
    "/:campaignId/meta/ad/reconcile",
    async (req: Request, res: Response) => {
        let campaign: any = null;
        let reconciliationClaimed = false;
        let claimedAt: Date | null = null;
        let previousStatus = "";
        let previousError: string | null = null;
        const releaseReconciliationClaim = async () => {
            if (!reconciliationClaimed || !campaign || !claimedAt) return;
            try {
                await CampaignModel.updateOne(
                    {
                        _id: campaign._id,
                        ownerUserId: campaign.ownerUserId,
                        "providers.metaAds.creationStatus": "ad_retry_in_progress",
                        "providers.metaAds.lastSyncedAt": claimedAt,
                    },
                    {
                        $set: {
                            "providers.metaAds.creationStatus": previousStatus,
                            "providers.metaAds.lastError": previousError,
                            "providers.metaAds.lastSyncedAt": new Date(),
                        },
                    },
                ).exec();
            } catch (releaseError) {
                console.error("Failed to release Meta Ad reconciliation claim:", getErrorMessage(releaseError));
            }
        };

        try {
            const { userId } = getAuth(req);
            if (!userId) {
                return res.status(401).json({ success: false, message: "Authentication required." });
            }

            const campaignId = String(req.params.campaignId ?? "");
            const body = isRecord(req.body) ? req.body : {};
            if (!/^[a-fA-F0-9]{24}$/.test(campaignId)) {
                return res.status(400).json({ success: false, message: "Invalid application campaign ID." });
            }
            if (body.confirm !== true) {
                return res.status(400).json({ success: false, message: "Confirm the read-only Meta Ad check before continuing." });
            }

            campaign = await CampaignModel.findOne({ _id: campaignId, ownerUserId: userId });
            if (!campaign) {
                return res.status(404).json({ success: false, message: "Campaign was not found." });
            }
            const metaProvider = campaign.providers?.metaAds;
            if (!metaProvider || !campaign.platforms.includes("metaAds")) {
                return res.status(409).json({ success: false, message: "This campaign has no Meta Ads recovery record." });
            }

            const resources = Array.isArray(metaProvider.resources) ? metaProvider.resources : [];
            const findResourceId = (resourceType: string): string | null => {
                const normalizedType = resourceType.replace(/[\s_-]/g, "").toLowerCase();
                const found = resources.find((item: unknown) => {
                    if (!isRecord(item)) return false;
                    const type = String(item.resourceType ?? "").replace(/[\s_-]/g, "").toLowerCase();
                    const id = item.resourceId ?? item.id;
                    return type === normalizedType && typeof id === "string" && /^\d+$/.test(id.trim());
                });
                if (!isRecord(found)) return null;
                const id = found.resourceId ?? found.id;
                return typeof id === "string" ? id.trim() : null;
            };

            const campaignExternalId = typeof metaProvider.providerCampaignId === "string"
                ? metaProvider.providerCampaignId.trim()
                : findResourceId("campaign") ?? "";
            const adSetId = findResourceId("adset");
            const creativeId = findResourceId("creative");
            const existingAdId = findResourceId("ad");
            if (existingAdId) {
                return res.status(200).json({
                    success: true,
                    matched: true,
                    adId: existingAdId,
                    message: "This Meta Ad is already recorded in AdSyntra. No new Ad was created.",
                });
            }
            if (!/^\d+$/.test(campaignExternalId) || !adSetId || !creativeId) {
                return res.status(409).json({
                    success: false,
                    message: "A saved Meta Campaign, Ad Set and Creative are required before Ad reconciliation.",
                });
            }

            const activeOperationStatuses = new Set([
                "ad_retry_in_progress",
                "adset_retry_in_progress",
                "creative_retry_in_progress",
                "meta_creation_in_progress",
                "meta_resume_in_progress",
            ]);
            if (activeOperationStatuses.has(String(metaProvider.creationStatus ?? ""))) {
                return res.status(409).json({
                    success: false,
                    message: "Another Meta resource operation is in progress. Refresh recovery after it finishes, then check for the existing Ad.",
                });
            }

            previousStatus = String(metaProvider.creationStatus ?? "partial");
            previousError = typeof metaProvider.lastError === "string" ? metaProvider.lastError : null;
            claimedAt = new Date();
            const claim = await CampaignModel.updateOne(
                {
                    _id: campaignId,
                    ownerUserId: userId,
                    "providers.metaAds.creationStatus": previousStatus,
                    "providers.metaAds.lastError": previousError,
                    "providers.metaAds.lastSyncedAt": metaProvider.lastSyncedAt ?? null,
                },
                {
                    $set: {
                        "providers.metaAds.creationStatus": "ad_retry_in_progress",
                        "providers.metaAds.lastSyncedAt": claimedAt,
                    },
                },
            ).exec();
            if (claim.matchedCount !== 1) {
                return res.status(409).json({
                    success: false,
                    message: "The Meta campaign changed while reconciliation was starting. Refresh recovery and try again.",
                });
            }
            reconciliationClaimed = true;

            const account = await AdAccountModel.findOne({
                userId,
                provider: "metaAds",
                externalAccountId: metaProvider.accountId,
                status: "active",
            }).select("_id externalAccountId").lean();
            if (!account) {
                throw new MetaAdsCampaignCreationError(
                    "The Meta Ad Account is inactive, unavailable, or does not belong to this user.",
                    403,
                );
            }

            const context = await getMetaAdsCreationContext(userId, metaProvider.accountId);
            const adConfig = isRecord(metaProvider.configuration) && isRecord(metaProvider.configuration.ad)
                ? metaProvider.configuration.ad
                : {};
            const adName = typeof adConfig.name === "string" && adConfig.name.trim()
                ? adConfig.name.trim()
                : campaign.name + " - Ad";
            const existingAd = await findExistingMetaAdForSavedSetup(context, {
                campaignId: campaignExternalId,
                adSetId,
                creativeId,
                adName,
            });

            if (!existingAd) {
                await releaseReconciliationClaim();
                reconciliationClaimed = false;
                return res.status(200).json({
                    success: true,
                    matched: false,
                    message: "No Ad matching this saved Ad Set and Creative/name was found in Meta Ads Manager. AdSyntra did not create or change any Meta resource.",
                });
            }

            // The external Ad is reused exactly as it exists. Reconciliation
            // never creates, edits, pauses or activates a Meta resource.
            metaProvider.creationStatus = "ad_retry_in_progress";
            metaProvider.lastSyncedAt = claimedAt;
            await persistMetaAdReconciliation(campaign, userId, existingAd, creativeId);
            reconciliationClaimed = false;

            return res.status(200).json({
                success: true,
                matched: true,
                reconciled: true,
                message: "AdSyntra found the existing Ad in Meta Ads Manager and linked it to this campaign. No new Ad was created and its Meta delivery status was not changed.",
                ad: {
                    id: existingAd.id,
                    name: existingAd.name,
                    status: existingAd.status,
                    effectiveStatus: existingAd.effectiveStatus,
                },
            });
        } catch (error) {
            await releaseReconciliationClaim();
            const message = getErrorMessage(error);
            const statusCode = error instanceof MetaAdsCampaignCreationError
                ? error.statusCode
                : 500;
            console.error("[META AD RECONCILIATION FAILED]", {
                campaignId: String(req.params.campaignId ?? ""),
                message,
            });
            return res.status(statusCode).json({
                success: false,
                message,
            });
        }
    },
);

router.post(
    "/:campaignId/meta/ad/retry",
    async (req: Request, res: Response) => {
        let retryClaimed = false;
        let campaign: any = null;
        try {
            const { userId } = getAuth(req);
            if (!userId) {
                return res.status(401).json({ success: false, message: "Authentication required." });
            }

            const campaignId = String(req.params.campaignId ?? "");
            const body = isRecord(req.body) ? req.body : {};
            if (!/^[a-fA-F0-9]{24}$/.test(campaignId)) {
                return res.status(400).json({ success: false, message: "Invalid application campaign ID." });
            }
            if (body.confirm !== true) {
                return res.status(400).json({ success: false, message: "Ad creation requires confirm: true." });
            }

            campaign = await CampaignModel.findOne({ _id: campaignId, ownerUserId: userId });
            if (!campaign) {
                return res.status(404).json({ success: false, message: "Campaign was not found." });
            }
            if (!campaign.platforms.includes("metaAds")) {
                return res.status(409).json({ success: false, message: "This campaign does not include Meta Ads." });
            }

            const metaProvider = campaign.providers.metaAds;
            if (!metaProvider) {
                return res.status(409).json({ success: false, message: "Meta provider configuration is missing." });
            }
            const resources = Array.isArray(metaProvider.resources) ? metaProvider.resources : [];
            const findResourceId = (resourceType: string): string | null => {
                const normalizedType = resourceType.replace(/[\s_-]/g, "").toLowerCase();
                const found = resources.find((item: unknown) => {
                    if (!isRecord(item)) return false;
                    const type = String(item.resourceType ?? "").replace(/[\s_-]/g, "").toLowerCase();
                    const id = item.resourceId ?? item.id;
                    return type === normalizedType && typeof id === "string" && /^\d+$/.test(id.trim());
                });
                if (!isRecord(found)) return null;
                const id = found.resourceId ?? found.id;
                return typeof id === "string" ? id.trim() : null;
            };

            const existingCampaignId = typeof metaProvider.providerCampaignId === "string"
                ? metaProvider.providerCampaignId.trim()
                : "";
            const existingAdSetId = findResourceId("adset");
            const existingCreativeId = findResourceId("creative");
            const existingAdId = findResourceId("ad");

            if (!existingCampaignId || !/^\d+$/.test(existingCampaignId) || !existingAdSetId || !existingCreativeId) {
                return res.status(409).json({
                    success: false,
                    message: "The existing Campaign, Ad Set and Ad Creative IDs must be saved before creating the missing Ad.",
                    existingCampaignId: existingCampaignId || null,
                    existingAdSetId,
                    existingCreativeId,
                });
            }
            if (existingAdId) {
                return res.status(409).json({
                    success: false,
                    message: "An Ad ID is already stored. Refusing to create a duplicate Ad.",
                    adId: existingAdId,
                });
            }

            const account = await AdAccountModel.findOne({
                userId,
                provider: "metaAds",
                externalAccountId: metaProvider.accountId,
                status: "active",
            }).select("_id externalAccountId").lean();
            if (!account) {
                return res.status(403).json({
                    success: false,
                    message: "The Meta Ad Account is inactive, unavailable, or does not belong to this user.",
                });
            }

            const configuration = isRecord(metaProvider.configuration) ? metaProvider.configuration : {};
            const adConfig = isRecord(configuration.ad) ? configuration.ad : {};
            const adName = typeof adConfig.name === "string" && adConfig.name.trim()
                ? adConfig.name.trim()
                : campaign.name + " - Ad";
            const trackingSpecsValue = adConfig.trackingSpecs ?? adConfig.tracking_specs;
            const trackingSpecs = Array.isArray(trackingSpecsValue)
                ? trackingSpecsValue as Array<Record<string, string[]>>
                : undefined;

            // Expire abandoned Ad attempts after two minutes, but do not allow a
            // concurrent request to create a second Ad.
            const retryStartedAtMillis = metaProvider.lastSyncedAt
                ? new Date(String(metaProvider.lastSyncedAt)).getTime()
                : campaign.updatedAt instanceof Date
                    ? campaign.updatedAt.getTime()
                    : Number.NaN;
            if (
                metaProvider.creationStatus === "ad_retry_in_progress" &&
                Number.isFinite(retryStartedAtMillis) &&
                Date.now() - retryStartedAtMillis >= 2 * 60 * 1000
            ) {
                const recoveredAt = new Date();
                const recovered = await CampaignModel.updateOne(
                    {
                        _id: campaignId,
                        ownerUserId: userId,
                        "providers.metaAds.creationStatus": "ad_retry_in_progress",
                        "providers.metaAds.lastSyncedAt": metaProvider.lastSyncedAt ?? null,
                    },
                    {
                        $set: {
                            "providers.metaAds.creationStatus": "partial",
                            "providers.metaAds.lastError": "Previous Ad retry lease expired. No Ad ID was saved.",
                            "providers.metaAds.lastSyncedAt": recoveredAt,
                        },
                    },
                ).exec();
                if (recovered.matchedCount === 1) {
                    metaProvider.creationStatus = "partial";
                    metaProvider.lastError = "Previous Ad retry lease expired. No Ad ID was saved.";
                    metaProvider.lastSyncedAt = recoveredAt;
                }
            }

            if (
                metaProvider.creationStatus === "ad_retry_in_progress" ||
                metaProvider.creationStatus === "meta_creation_in_progress" ||
                metaProvider.creationStatus === "meta_resume_in_progress" ||
                metaProvider.creationStatus === "adset_retry_in_progress" ||
                metaProvider.creationStatus === "creative_retry_in_progress"
            ) {
                return res.status(409).json({
                    success: false,
                    errorCode: "META_AD_RETRY_ALREADY_IN_PROGRESS",
                    message: "Another Meta resource operation is still running. Refresh recovery before retrying the Ad.",
                    creationStatus: metaProvider.creationStatus,
                });
            }
            if (["needs_attention", "pending", "meta_creation_in_progress", "meta_resume_in_progress"].includes(
                String(metaProvider.creationStatus ?? "").toLowerCase(),
            )) {
                return res.status(409).json({
                    success: false,
                    errorCode: "META_RESOURCE_RECONCILIATION_REQUIRED",
                    message: "The previous Meta operation has an uncertain outcome. Search Meta Ads Manager and use the read-only Find and link action before attempting to create another Ad.",
                    creationStatus: metaProvider.creationStatus,
                });
            }

            const context = await getMetaAdsCreationContext(userId, metaProvider.accountId);
            // Always inspect the existing Ad Set before creating an Ad. This
            // prevents a manually-created Ads Manager Ad (or a prior request
            // whose response was lost) from being duplicated by AdSyntra.
            const existingMetaAd = await findExistingMetaAdForSavedSetup(context, {
                campaignId: existingCampaignId,
                adSetId: existingAdSetId,
                creativeId: existingCreativeId,
                adName,
            });
            if (existingMetaAd) {
                await persistMetaAdReconciliation(campaign, userId, existingMetaAd, existingCreativeId);
                return res.status(200).json({
                    success: true,
                    reconciled: true,
                    message: "AdSyntra found the existing Ad in Meta Ads Manager and linked it to this campaign. No new Ad was created and its Meta delivery status was not changed.",
                    campaign: {
                        id: campaign._id.toString(),
                        name: campaign.name,
                        campaignId: existingCampaignId,
                    },
                    provider: {
                        provider: "metaAds",
                        accountId: metaProvider.accountId,
                        creationStatus: metaProvider.creationStatus,
                        campaignId: existingCampaignId,
                        adSetId: existingAdSetId,
                        creativeId: existingMetaAd.creativeId ?? existingCreativeId,
                        adId: existingMetaAd.id,
                        deliveryStatus: existingMetaAd.effectiveStatus ?? existingMetaAd.status ?? "UNKNOWN",
                    },
                });
            }

            const liveCreationBlockReason = getMetaLiveCreationBlockReason(metaProvider.configuration);
            if (liveCreationBlockReason) {
                return res.status(403).json({ success: false, message: liveCreationBlockReason });
            }

            const retryStartedAt = new Date();
            const retryCount = Number(metaProvider.recoveryRetryCount ?? 0);
            const claim = await CampaignModel.updateOne(
                {
                    _id: campaignId,
                    ownerUserId: userId,
                    "providers.metaAds.creationStatus": metaProvider.creationStatus,
                    "providers.metaAds.lastError": metaProvider.lastError ?? null,
                    "providers.metaAds.lastSyncedAt": metaProvider.lastSyncedAt ?? null,
                },
                {
                    $inc: { "providers.metaAds.recoveryRetryCount": 1 },
                    $set: {
                        "providers.metaAds.creationStatus": "ad_retry_in_progress",
                        "providers.metaAds.lastError": null,
                        "providers.metaAds.lastSyncedAt": retryStartedAt,
                    },
                },
            ).exec();

            if (claim.matchedCount !== 1) {
                return res.status(409).json({
                    success: false,
                    errorCode: "META_AD_RETRY_ALREADY_IN_PROGRESS",
                    message: "Another request has already claimed this Ad retry. Refresh recovery.",
                    retryCount,
                    retryLimit: null,
                });
            }
            retryClaimed = true;
            metaProvider.recoveryRetryCount = retryCount + 1;
            metaProvider.creationStatus = "ad_retry_in_progress";
            metaProvider.lastError = null;
            metaProvider.lastSyncedAt = retryStartedAt;
            campaign.markModified("providers.metaAds");
            await campaign.save();

            let result: Awaited<ReturnType<typeof createMetaAdsAd>>;
            let adCreativeIdForAd = existingCreativeId;
            let rebuiltWebsiteCreative = false;

            try {
                result = await createMetaAdsAd(context, {
                    name: adName,
                    adSetId: existingAdSetId,
                    creativeId: existingCreativeId,
                    ...(trackingSpecs ? { trackingSpecs } : {}),
                    validateOnly: false,
                    confirm: true,
                });
            } catch (adError) {
                const metaErrorDetails = adError instanceof MetaAdsCampaignCreationError &&
                    isRecord(adError.details) && isRecord(adError.details.error)
                    ? adError.details.error
                    : {};
                const requiresWebsiteCta =
                    Number(metaErrorDetails.code) === 100 &&
                    Number(metaErrorDetails.error_subcode) === 3858720;

                const existingConfiguration = isRecord(metaProvider.configuration)
                    ? metaProvider.configuration
                    : {};
                const existingAdConfiguration = isRecord(existingConfiguration.ad)
                    ? existingConfiguration.ad
                    : {};
                const savedCreativeConfiguration = isRecord(existingConfiguration.creative)
                    ? existingConfiguration.creative
                    : isRecord(existingAdConfiguration.creativeDraft)
                        ? existingAdConfiguration.creativeDraft
                        : {};
                const priorCreativeRecovery = isRecord(existingConfiguration.creativeRecovery)
                    ? existingConfiguration.creativeRecovery
                    : null;

                if (!requiresWebsiteCta || priorCreativeRecovery?.strategy === "WEBSITE_CTA_FALLBACK") {
                    throw adError;
                }

                const existingPostId = optionalConfigString(
                    savedCreativeConfiguration,
                    ["existingPostId", "existing_post_id"],
                    "Meta existing Page post ID",
                );
                const pageId = optionalConfigString(
                    savedCreativeConfiguration,
                    ["pageId", "page_id"],
                    "Meta Facebook Page ID",
                );
                const destinationUrl = optionalConfigString(
                    savedCreativeConfiguration,
                    ["destinationUrl", "destination_url"],
                    "Meta website destination URL",
                ) ?? (typeof campaign.websiteUrl === "string" ? campaign.websiteUrl.trim() : "");
                const primaryText = optionalConfigString(
                    savedCreativeConfiguration,
                    ["primaryText", "message"],
                    "Meta Creative primary text",
                );
                const headline = optionalConfigString(
                    savedCreativeConfiguration,
                    ["headline", "name"],
                    "Meta Creative headline",
                ) ?? campaign.name;
                const description = optionalConfigString(
                    savedCreativeConfiguration,
                    ["description"],
                    "Meta Creative description",
                );
                const callToAction = optionalConfigString(
                    savedCreativeConfiguration,
                    ["callToAction", "call_to_action"],
                    "Meta Creative call to action",
                ) ?? "SHOP_NOW";

                if (!existingPostId || !pageId || !destinationUrl) {
                    throw new MetaAdsCampaignCreationError(
                        "Meta requires a website URL and call to action for this campaign objective. The saved existing-post Creative does not contain them, and AdSyntra could not find the required saved Page, post or destination details.",
                        422,
                    );
                }

                const post = await getMetaPagePostForPage(userId, pageId, existingPostId);
                if (!post.pictureUrl) {
                    throw new MetaAdsCampaignCreationError(
                        "The selected Facebook Page post does not expose an image URL. Select a post with an image or add an Asset Library image before creating a website-conversion Ad.",
                        422,
                    );
                }
                const effectivePrimaryText = primaryText || post.message;
                if (!effectivePrimaryText) {
                    throw new MetaAdsCampaignCreationError(
                        "The selected Page post has no usable text. Add primary text before creating a website-conversion Ad.",
                        422,
                    );
                }

                const allowedWebsiteCtas = new Set([
                    "LEARN_MORE",
                    "SHOP_NOW",
                    "SIGN_UP",
                    "CONTACT_US",
                    "GET_QUOTE",
                    "DOWNLOAD",
                ]);
                if (!allowedWebsiteCtas.has(callToAction.toUpperCase())) {
                    throw new MetaAdsCampaignCreationError(
                        "The saved call to action is not supported for this website Creative. Choose Learn More, Shop Now, Sign Up, Contact Us, Get Quote or Download.",
                        422,
                    );
                }

                const fallbackCreativeName = optionalConfigString(
                    savedCreativeConfiguration,
                    ["name"],
                    "Meta Creative name",
                ) ?? adName + " Website Creative";
                const fallbackCreative = await createMetaAdsAdCreative(context, {
                    name: fallbackCreativeName,
                    pageId,
                    format: "SINGLE_IMAGE",
                    destinationType: "WEBSITE",
                    primaryText: effectivePrimaryText,
                    headline,
                    ...(description && { description }),
                    imageUrl: post.pictureUrl,
                    destinationUrl,
                    callToAction: callToAction.toUpperCase() as CreateMetaAdsAdCreativeInput["callToAction"],
                    validateOnly: false,
                    confirm: true,
                });

                if (!fallbackCreative.creativeId) {
                    throw new MetaAdsCampaignCreationError(
                        "Meta did not return a Creative ID for the website-ready fallback.",
                        502,
                        fallbackCreative.metaResponse,
                    );
                }

                // Replace the app's canonical Creative ID with the new one.
                // The original published-post Creative remains in Meta, but is
                // no longer used by this Ad. Persist before attempting the Ad.
                const previousCreativeIndex = resources.findIndex((item: unknown) => {
                    if (!isRecord(item)) return false;
                    const type = String(item.resourceType ?? "").replace(/[\s_-]/g, "").toLowerCase();
                    const id = item.resourceId ?? item.id;
                    return type === "creative" && String(id ?? "") === existingCreativeId;
                });
                const replacementResource = {
                    resourceType: "creative",
                    resourceId: fallbackCreative.creativeId,
                    status: "created",
                    replacesResourceId: existingCreativeId,
                };
                if (previousCreativeIndex >= 0) {
                    resources[previousCreativeIndex] = replacementResource;
                } else {
                    resources.push(replacementResource);
                }

                metaProvider.configuration = {
                    ...existingConfiguration,
                    creativeRecovery: {
                        strategy: "WEBSITE_CTA_FALLBACK",
                        sourcePostId: existingPostId,
                        originalCreativeId: existingCreativeId,
                        replacementCreativeId: fallbackCreative.creativeId,
                        destinationUrl,
                        callToAction: callToAction.toUpperCase(),
                        recoveredAt: new Date(),
                    },
                };
                metaProvider.lastSyncedAt = new Date();
                campaign.markModified("providers.metaAds");
                await campaign.save();

                adCreativeIdForAd = fallbackCreative.creativeId;
                rebuiltWebsiteCreative = true;
                result = await createMetaAdsAd(context, {
                    name: adName,
                    adSetId: existingAdSetId,
                    creativeId: adCreativeIdForAd,
                    ...(trackingSpecs ? { trackingSpecs } : {}),
                    validateOnly: false,
                    confirm: true,
                });
            }

            if (!result.adId) {
                throw new MetaAdsCampaignCreationError(
                    "Meta Ads returned no Ad ID.",
                    502,
                    result.metaResponse,
                );
            }

            metaProvider.resources.push({
                resourceType: "ad",
                resourceId: result.adId,
                status: "created",
            });
            metaProvider.creationStatus = "created";
            metaProvider.providerStatus = "PAUSED";
            metaProvider.deliveryStatus = "PAUSED";
            metaProvider.lastError = null;
            metaProvider.lastErrorStatusCode = null;
            metaProvider.lastSyncedAt = new Date();
            campaign.markModified("providers.metaAds");
            await campaign.save();

            try {
                await finalizeRecoveredAiCampaignDraftProvider(campaign, userId, "metaAds");
            } catch (draftError) {
                console.error("Failed to finalize recovered AI campaign draft after Meta Ad creation:", getErrorMessage(draftError));
            }

            return res.status(200).json({
                success: true,
                message: rebuiltWebsiteCreative
                    ? "Meta rejected the selected Page-post Creative because it had no website call to action. AdSyntra created a website-ready Creative from the same post image and saved copy, website URL and call to action, then created the Ad. The Ad remains PAUSED."
                    : "Meta Ad created successfully using the existing Campaign, Ad Set and Creative. The Ad remains PAUSED.",
                campaign: {
                    id: campaign._id.toString(),
                    name: campaign.name,
                    campaignId: existingCampaignId,
                },
                provider: {
                    provider: "metaAds",
                    accountId: metaProvider.accountId,
                    creationStatus: metaProvider.creationStatus,
                    campaignId: existingCampaignId,
                    adSetId: existingAdSetId,
                    creativeId: adCreativeIdForAd,
                    adId: result.adId,
                    deliveryStatus: "PAUSED",
                },
                ad: result,
                resources: metaProvider.resources,
            });
        } catch (error) {
            const message = getErrorMessage(error);
            const errorStatusCode = error instanceof MetaAdsCampaignCreationError || error instanceof MetaPagePostLookupError
                ? error.statusCode
                : 502;
            if (retryClaimed && campaign?.providers?.metaAds) {
                const metaProvider = campaign.providers.metaAds;
                const definitiveProviderFailure =
                    errorStatusCode >= 400 &&
                    errorStatusCode < 500 &&
                    !isUncertainProviderFailure(errorStatusCode, message);
                metaProvider.creationStatus = definitiveProviderFailure ? "partial" : "needs_attention";
                metaProvider.lastError = "Meta Ad retry failed during Ad: " + message;
                metaProvider.lastErrorStatusCode = errorStatusCode;
                metaProvider.lastSyncedAt = new Date();
                campaign.markModified("providers.metaAds");
                try {
                    await campaign.save();
                } catch (saveError) {
                    console.error("Failed to persist Meta Ad retry status:", getErrorMessage(saveError));
                    try {
                        await CampaignModel.updateOne(
                            {
                                _id: campaign._id,
                                ownerUserId: campaign.ownerUserId,
                                "providers.metaAds.creationStatus": "ad_retry_in_progress",
                            },
                            {
                                $set: {
                                    "providers.metaAds.creationStatus": metaProvider.creationStatus,
                                    "providers.metaAds.lastError": metaProvider.lastError,
                                    "providers.metaAds.lastErrorStatusCode": metaProvider.lastErrorStatusCode,
                                    "providers.metaAds.lastSyncedAt": metaProvider.lastSyncedAt,
                                },
                            },
                        ).exec();
                    } catch (fallbackError) {
                        console.error("Failed to persist Meta Ad retry status with fallback update:", getErrorMessage(fallbackError));
                    }
                }
            }
            console.error("[META AD RETRY FAILED]", {
                campaignId: String(req.params.campaignId ?? ""),
                message,
                errorName: error instanceof Error ? error.name : typeof error,
            });
            return res.status(errorStatusCode).json({
                success: false,
                message,
                creationStatus: campaign?.providers?.metaAds?.creationStatus ?? null,
                errorName: error instanceof Error ? error.name : typeof error,
            });
        }
    },
);

router.get("/", async (req: Request, res: Response) => {
    try {
        const { userId } = getAuth(req);

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required.",
            });
        }

        // Get the user's selected account for each provider.
        const [googleAccount, metaAccount] = await Promise.all([
            AdAccountModel.findOne({
                userId,
                provider: "googleAds",
                isSelected: true,
                status: "active",
            })
                .select("externalAccountId")
                .lean(),

            AdAccountModel.findOne({
                userId,
                provider: "metaAds",
                isSelected: true,
                status: "active",
            })
                .select("externalAccountId")
                .lean(),
        ]);
        const savedCampaigns = await CampaignModel.find({
            ownerUserId: userId,
        }).lean();

        const totalDocuments = await CampaignModel.countDocuments({
            ownerUserId: userId,
        });

        const sample = await CampaignModel.findOne({
            ownerUserId: userId,
        }).lean() as any;


        // Fetch both providers independently.
        const [googleResult, metaResult]: any = await Promise.all([
            fetchProviderCampaigns(googleAccount?.externalAccountId, (accountId) =>
                getGoogleCampaigns(userId, accountId),
            ),
            fetchProviderCampaigns(metaAccount?.externalAccountId, (accountId) =>
                getMetaCampaigns(userId, accountId),
            ),
        ]);
        if (googleResult.success && googleResult.data) {
            googleResult.data = {
                ...googleResult.data,
                campaigns: mergeGoogleCampaigns(
                    googleResult.data[`campaigns`],
                    savedCampaigns,
                    googleResult.accountId!,
                ),
            };
        }
        if (metaResult.success && metaResult.data) {
            metaResult.data = {
                ...metaResult.data,
                campaigns: mergeMetaCampaigns(
                    Array.isArray(metaResult.data.campaigns) ? metaResult.data.campaigns : [],
                    savedCampaigns,
                    metaResult.accountId!,
                ),
            };
        }

        const providers = {
            googleAds: googleResult,
            metaAds: metaResult,
        };

        const hasSuccess = googleResult.success || metaResult.success;

        if (!hasSuccess && savedCampaigns.length === 0) {
            const providerRateLimited =
                googleResult.statusCode === 429 || metaResult.statusCode === 429;
            return res.status(providerRateLimited ? 429 : 502).json({
                success: false,
                message: providerRateLimited
                    ? "A provider API quota is temporarily exhausted. See the provider-specific retry message and retry after its cooldown."
                    : "Failed to retrieve campaigns from both providers.",
                providers,
            });
        }



        return res.status(200).json({
            success: true,
            ...(hasSuccess ? {} : {
                message: "Provider campaign lists could not be refreshed. Showing saved AdSyntra campaign records so you can review creation status and recovery.",
            }),
            providers,
            savedCampaigns,
        });
    } catch (error) {
        console.error("Get campaigns request failed.", safeCampaignErrorMetadata(error));

        return res.status(500).json({
            success: false,
            message: "Unable to load campaigns right now.",
        });
    }
});

router.get(
    "/meta/targeting/detailed",
    async (req: any, res: Response) => {
        const { userId } = getAuth(req);

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required.",
            });
        }

        try {
            const kind =
                typeof req.query.kind === "string"
                    ? req.query.kind
                    : "";

            const query =
                typeof req.query.query === "string"
                    ? req.query.query
                    : undefined;

            const after =
                typeof req.query.after === "string"
                    ? req.query.after
                    : undefined;

            const limit =
                typeof req.query.limit === "string"
                    ? Number(req.query.limit)
                    : 25;

            const result = await searchMetaDetailedTargeting(
                userId,
                {
                    kind: kind as
                        | "interest"
                        | "behavior"
                        | "demographic"
                        | "life_event"
                        | "industry"
                        | "family_status"
                        | "income",
                    query,
                    limit,
                    after,
                },
            );

            return res.status(200).json({
                success: true,
                data: result,
            });
        } catch (error) {
            const statusCode =
                error instanceof MetaTargetingSearchError
                    ? error.statusCode
                    : 502;

            return res.status(statusCode).json({
                success: false,
                message: getErrorMessage(error),
            });
        }
    },
);

router.get(
    "/meta/targeting/locales",
    async (req: any, res: Response) => {
        const { userId } = getAuth(req);
        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required.",
            });
        }
        try {
            const limit = typeof req.query.limit === "string"
                ? Number(req.query.limit)
                : 100;
            const result = await searchMetaLocales(userId, { limit });
            return res.status(200).json({
                success: true,
                data: result.locales.map((locale) => ({
                    id: locale.id,
                    name: locale.name,
                    locale: locale.name,
                })),
            });
        } catch (error) {
            const statusCode =
                error instanceof MetaTargetingSearchError
                    ? error.statusCode
                    : 502;
            return res.status(statusCode).json({
                success: false,
                message: getErrorMessage(error),
            });
        }
    },
);

router.get(
    "/meta/audiences/custom",
    async (req: any, res: any) => {
        try {
            const { userId } = getAuth(req);

            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required.",
                });
            }

            const accountId =
                await getSelectedMetaAccountId(userId);

            if (!accountId) {
                return res.status(409).json({
                    success: false,
                    message: "No active Meta Ads account is selected.",
                });
            }

            const limit = Number(req.query.limit ?? 50);
            const after =
                typeof req.query.after === "string"
                    ? req.query.after
                    : undefined;

            const data = await listMetaCustomAudiences(
                userId,
                accountId,
                { limit, after },
            );

            return res.json({
                success: true,
                data,
            });
        } catch (error) {
            const status =
                error instanceof MetaTargetingSearchError
                    ? error.statusCode
                    : 502;

            return res.status(status).json({
                success: false,
                message: getErrorMessage(error),
            });
        }
    },
);

router.get(
    "/meta/audiences/saved",
    async (req: any, res: any) => {
        try {
            const { userId } = getAuth(req);

            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required.",
                });
            }

            const accountId =
                await getSelectedMetaAccountId(userId);

            if (!accountId) {
                return res.status(409).json({
                    success: false,
                    message: "No active Meta Ads account is selected.",
                });
            }

            const limit = Number(req.query.limit ?? 50);
            const after =
                typeof req.query.after === "string"
                    ? req.query.after
                    : undefined;

            const data = await listMetaSavedAudiences(
                userId,
                accountId,
                { limit, after },
            );

            return res.json({
                success: true,
                data,
            });
        } catch (error) {
            const status =
                error instanceof MetaTargetingSearchError
                    ? error.statusCode
                    : 502;

            return res.status(status).json({
                success: false,
                message: getErrorMessage(error),
            });
        }
    },
);

// ==========================================
// META AD SET BILLING CAPABILITY LOOKUP
// ==========================================

router.get("/lookups/meta/billing-events", async (req, res) => {
    const { userId } = getAuth(req);

    if (!userId) {
        return res.status(401).json({ success: false, message: "Authentication required." });
    }

    const adAccountId = typeof req.query.accountId === "string" ? req.query.accountId.trim() : "";
    const campaignObjective = typeof req.query.objective === "string" ? req.query.objective.trim().toUpperCase() : "";
    const optimizationGoal = typeof req.query.optimizationGoal === "string" ? req.query.optimizationGoal.trim().toUpperCase() : "";

    if (!adAccountId || !campaignObjective || !optimizationGoal) {
        return res.status(400).json({
            success: false,
            message: "accountId, objective and optimizationGoal are required.",
        });
    }

    try {
        const account = await AdAccountModel.findOne({
            userId,
            provider: "metaAds",
            externalAccountId: adAccountId,
            status: "active",
        })
            .select("_id externalAccountId")
            .lean();

        if (!account) {
            return res.status(403).json({
                success: false,
                message: "The selected Meta Ad Account is inactive, unavailable, or does not belong to this user.",
            });
        }

        const capabilities = getMetaAdsBillingCapabilities({
            adAccountId,
            campaignObjective,
            optimizationGoal,
        });

        return res.status(200).json({
            success: true,
            provider: "metaAds",
            ...capabilities,
            note: "These options are allowlisted by AdSyntra for the configured Meta API version. Meta still decides account-specific billing eligibility during Ad Set creation.",
        });
    } catch (error) {
        const statusCode = error instanceof MetaAdsCampaignCreationError ? error.statusCode : 500;
        return res.status(statusCode).json({
            success: false,
            message: getErrorMessage(error),
            ...(error instanceof MetaAdsCampaignCreationError && error.details !== undefined
                ? { details: error.details }
                : {}),
        });
    }
});

// ==========================================
// META FACEBOOK PAGE & INSTAGRAM IDENTITY LOOKUP
// ==========================================

router.get("/lookups/meta/pages", async (req, res) => {
    const { userId } = getAuth(req);

    if (!userId) {
        return res.status(401).json({
            success: false,
            message: "Authentication required.",
        });
    }

    const after =
        typeof req.query.after === "string"
            ? req.query.after.trim()
            : undefined;




    if (after && after.length > 2048) {
        return res.status(400).json({
            success: false,
            message: "Invalid Facebook Page pagination cursor.",
        });
    }

    try {
        const result = await listMetaFacebookPages(
            userId,
            after,
        );

        return res.status(200).json({
            success: true,
            provider: "metaAds",
            pages: result.pages,
            pagination: result.pagination,
        });
    } catch (error) {
        const statusCode =
            error instanceof MetaPageIdentityLookupError
                ? error.statusCode
                : 502;

        console.error(
            "Meta Facebook Page lookup failed:",
            getErrorMessage(error),
        );

        return res.status(statusCode).json({
            success: false,
            message: getErrorMessage(error),
            ...(error instanceof MetaPageIdentityLookupError &&
                error.details !== undefined
                ? { details: error.details }
                : {}),
        });
    }
});

router.post(
    "/:campaignId/meta/resume",
    async (req: Request, res: Response) => {
        let claimedCampaign: any = null;
        let retryClaimed = false;

        try {
            const { userId } = getAuth(req);
            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required.",
                });
            }

            const localCampaignId = String(req.params.campaignId ?? "");
            if (!/^[a-fA-F0-9]{24}$/.test(localCampaignId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid application campaign ID.",
                });
            }

            const body = isRecord(req.body) ? req.body : {};
            if (body.confirm !== true) {
                return res.status(400).json({
                    success: false,
                    message: "Meta campaign resume requires confirm: true.",
                });
            }

            const storedCampaign: any = await CampaignModel.findOne({
                _id: localCampaignId,
                ownerUserId: userId,
            });

            if (!storedCampaign) {
                return res.status(404).json({
                    success: false,
                    message: "Campaign was not found.",
                });
            }

            if (!storedCampaign.platforms.includes("metaAds")) {
                return res.status(409).json({
                    success: false,
                    message: "This campaign does not include Meta Ads.",
                });
            }

            const storedMetaProvider = storedCampaign.providers?.metaAds;
            if (!storedMetaProvider) {
                return res.status(409).json({
                    success: false,
                    message: "Meta provider configuration is missing.",
                });
            }

            const priorStatus = String(storedMetaProvider.creationStatus ?? "");
            const allowedResumeStatuses = [
                "partial",
                "needs_attention",
                "meta_creation_in_progress",
                "meta_resume_in_progress",
            ];
            if (!allowedResumeStatuses.includes(priorStatus)) {
                return res.status(409).json({
                    success: false,
                    message: "Meta resume is allowed only for a partially-created, needs-attention, or stale in-progress Catalog campaign.",
                    creationStatus: priorStatus || null,
                });
            }

            const isInProgressStatus = [
                "meta_creation_in_progress",
                "meta_resume_in_progress",
            ].includes(priorStatus);
            const lastProgressAt = storedMetaProvider.lastSyncedAt
                ? new Date(storedMetaProvider.lastSyncedAt).getTime()
                : 0;
            const staleAfterMs = 10 * 60 * 1000;
            const hasProgressTimestamp =
                Number.isFinite(lastProgressAt) && lastProgressAt > 0;
            const isStaleInProgress =
                isInProgressStatus &&
                (!hasProgressTimestamp || Date.now() - lastProgressAt >= staleAfterMs);

            if (isInProgressStatus && !isStaleInProgress) {
                return res.status(409).json({
                    success: false,
                    message: "A Meta creation or resume operation is still marked in progress. Wait for it to finish before retrying.",
                    creationStatus: priorStatus,
                });
            }

            if (isStaleInProgress && body.confirmMissingResources !== true) {
                return res.status(409).json({
                    success: false,
                    message: "The previous Meta operation appears to have stopped without completing. Check Ads Manager for every resource created after the last checkpoint, then send confirmMissingResources: true only after confirming the missing resources do not already exist.",
                    requiresResourceReconciliation: true,
                    creationStatus: priorStatus,
                    lastSyncedAt: storedMetaProvider.lastSyncedAt ?? null,
                });
            }

            const account = await AdAccountModel.findOne({
                userId,
                provider: "metaAds",
                externalAccountId: storedMetaProvider.accountId,
                status: "active",
            })
                .select("_id externalAccountId")
                .lean();

            if (!account) {
                return res.status(403).json({
                    success: false,
                    message: "The Meta Ad Account is inactive, unavailable, or does not belong to this user.",
                });
            }

            const configuration = isRecord(storedMetaProvider.configuration)
                ? storedMetaProvider.configuration
                : null;
            if (!configuration) {
                return res.status(422).json({
                    success: false,
                    message: "Saved Meta campaign configuration is missing.",
                });
            }

            const creativeDraft = isRecord(configuration.creative)
                ? configuration.creative
                : isRecord(configuration.ad) && isRecord(configuration.ad.creativeDraft)
                    ? configuration.ad.creativeDraft
                    : null;
            const catalogConfig = isRecord(configuration.catalog)
                ? configuration.catalog
                : null;
            const creativeFormat = String(
                creativeDraft ? getConfigValue(creativeDraft, "format", "creativeFormat") ?? "" : "",
            ).trim().toUpperCase();

            // This recovery route is intentionally limited to the currently
            // implemented Catalog Dynamic Product Ads workflow.
            if (!creativeDraft || creativeFormat !== "CATALOG_TEMPLATE" || !catalogConfig || catalogConfig.enabled !== true) {
                return res.status(409).json({
                    success: false,
                    message: "This resume endpoint currently supports Meta Catalog Dynamic Product Ads only.",
                });
            }

            const liveCreationBlockReason = getMetaCatalogLiveCreationBlockReason(configuration);
            if (liveCreationBlockReason) {
                return res.status(403).json({ success: false, message: liveCreationBlockReason });
            }

            const catalogId = optionalConfigString(
                catalogConfig,
                ["catalogId", "catalog_id"],
                "Meta Product Catalog ID",
            );
            const productSetId = optionalConfigString(
                catalogConfig,
                ["productSetId", "product_set_id"],
                "Meta Product Set ID",
            );
            if (!catalogId || !/^\d+$/.test(catalogId) || !productSetId || !/^\d+$/.test(productSetId)) {
                return res.status(422).json({
                    success: false,
                    message: "The saved Catalog or Product Set ID is missing or invalid. Re-select the Catalog and Product Set before resuming.",
                });
            }

            const resources = Array.isArray(storedMetaProvider.resources)
                ? storedMetaProvider.resources
                : [];
            const campaignResourceId = getMetaCampaignResourceId(resources, "campaign");
            const storedCampaignId = typeof storedMetaProvider.providerCampaignId === "string"
                ? storedMetaProvider.providerCampaignId.trim()
                : "";
            if (storedCampaignId && campaignResourceId && storedCampaignId !== campaignResourceId) {
                return res.status(409).json({
                    success: false,
                    message: "The stored Meta Campaign ID conflicts with the Campaign resource record. Reconcile the IDs before retrying.",
                });
            }
            const existingCampaignId = storedCampaignId || campaignResourceId;
            if (!existingCampaignId || !/^\d+$/.test(existingCampaignId)) {
                return res.status(409).json({
                    success: false,
                    message: "No verified Meta Campaign ID is stored. Check Ads Manager before attempting another creation; this resume flow will not create a second Campaign.",
                    requiresManualReconciliation: true,
                });
            }

            const existingResourceIds = {
                adSetId: getMetaCampaignResourceId(resources, "adSet"),
                creativeId: getMetaCampaignResourceId(resources, "creative"),
                adId: getMetaCampaignResourceId(resources, "ad"),
            };
            const missingResources = [
                ...(!existingResourceIds.adSetId ? ["Ad Set"] : []),
                ...(!existingResourceIds.creativeId ? ["Ad Creative"] : []),
                ...(!existingResourceIds.adId ? ["Ad"] : []),
            ];
            if (missingResources.length > 0 && body.confirmMissingResources !== true) {
                return res.status(409).json({
                    success: false,
                    message: "One or more Meta child resource IDs are not saved. Check the selected Meta Ad Account in Ads Manager and confirm that these resources do not already exist before resuming.",
                    requiresResourceReconciliation: true,
                    existingCampaignId,
                    missingResources,
                });
            }

            const context = await getMetaAdsCreationContext(
                userId,
                storedMetaProvider.accountId,
            );
            const catalogLookup = await getMetaCatalogsForSelectedAccount(context);
            const selectedCatalog = catalogLookup.catalogs.find(
                (item: Record<string, any>) => item.id === catalogId,
            );
            if (!selectedCatalog || selectedCatalog.isCatalogSegment === true || selectedCatalog.isLocalCatalog === true) {
                return res.status(422).json({
                    success: false,
                    message: "The saved Meta Catalog is no longer accessible to this Ad Account or is not supported for this website-commerce workflow.",
                });
            }
            if (typeof selectedCatalog.productCount === "number" && selectedCatalog.productCount <= 0) {
                return res.status(422).json({
                    success: false,
                    message: "The saved Meta Catalog currently contains no products.",
                });
            }

            const productSetLookup = await getMetaProductSetsForSelectedAccount(context, catalogId);
            const selectedProductSet = productSetLookup.productSets.find(
                (item: Record<string, any>) => item.id === productSetId,
            );
            if (!selectedProductSet || (typeof selectedProductSet.productCount === "number" && selectedProductSet.productCount <= 0)) {
                return res.status(422).json({
                    success: false,
                    message: "The saved Meta Product Set is no longer accessible or contains no products. Select an available Product Set before resuming.",
                });
            }

            await validateMetaCampaignPrerequisites(
                userId,
                storedMetaProvider.accountId,
                configuration,
            );

            const bundleInput = buildMetaCampaignBundleInput(
                storedCampaign.name,
                typeof storedCampaign.websiteUrl === "string" ? storedCampaign.websiteUrl : null,
                String(storedMetaProvider.providerObjective ?? storedCampaign.objective ?? ""),
                configuration,
                storedMetaProvider.accountId,
                {
                    validateOnly: false,
                    confirm: true,
                    metaValidateCampaign: false,
                },
                undefined,
                undefined,
                undefined,
                undefined,
                { catalogId, productSetId },
            );

            // Atomic status transition prevents two resume requests from
            // creating the same missing Ad Set, Creative or Ad concurrently.
            claimedCampaign = await CampaignModel.findOneAndUpdate(
                {
                    _id: localCampaignId,
                    ownerUserId: userId,
                    "providers.metaAds.creationStatus": priorStatus,
                },
                {
                    $set: {
                        "providers.metaAds.creationStatus": "meta_resume_in_progress",
                        // Refresh the lease in the same atomic write as the claim.
                        "providers.metaAds.lastSyncedAt": new Date(),
                    },
                },
                { new: true },
            );

            if (!claimedCampaign) {
                return res.status(409).json({
                    success: false,
                    message: "Another Meta operation has already claimed this campaign, or its status changed. Refresh the campaign before retrying.",
                });
            }
            retryClaimed = true;

            const metaProvider = claimedCampaign.providers.metaAds;
            metaProvider.lastSyncedAt = new Date();
            claimedCampaign.markModified("providers.metaAds");
            await claimedCampaign.save();

            const checkpoint = async (resource: { resourceType: MetaCampaignResourceType; resourceId: string }) => {
                upsertMetaCampaignResource(metaProvider, resource.resourceType, resource.resourceId);
                metaProvider.creationStatus = "meta_resume_in_progress";
                metaProvider.lastError = null;
                metaProvider.lastSyncedAt = new Date();
                claimedCampaign.markModified("providers.metaAds");
                await claimedCampaign.save();
            };

            const result = await resumeMetaAdsCampaignForUser(
                userId,
                metaProvider.accountId,
                bundleInput,
                {
                    campaignId: existingCampaignId,
                    existingResourceIds,
                    confirmMissingResources: body.confirmMissingResources === true,
                },
                checkpoint,
            );

            upsertMetaCampaignResource(metaProvider, "campaign", result.campaign.campaignId!);
            if (result.adSet.adSetId) upsertMetaCampaignResource(metaProvider, "adSet", result.adSet.adSetId);
            if (result.creative.creativeId) upsertMetaCampaignResource(metaProvider, "creative", result.creative.creativeId);
            if (result.ad.adId) upsertMetaCampaignResource(metaProvider, "ad", result.ad.adId);
            metaProvider.creationStatus = "created";
            metaProvider.providerCampaignId = existingCampaignId;
            metaProvider.providerStatus = "PAUSED";
            metaProvider.deliveryStatus = "PAUSED";
            metaProvider.lastError = null;
            metaProvider.lastErrorStatusCode = null;
            metaProvider.lastSyncedAt = new Date();
            claimedCampaign.markModified("providers.metaAds");
            await claimedCampaign.save();
            await finalizeRecoveredAiCampaignDraftProvider(
                claimedCampaign,
                userId,
                "metaAds",
            );

            return res.status(200).json({
                success: true,
                message: "Meta Catalog Dynamic Ads setup resumed successfully. All created objects remain PAUSED.",
                campaign: {
                    id: claimedCampaign._id.toString(),
                    name: claimedCampaign.name,
                },
                provider: {
                    provider: "metaAds",
                    accountId: metaProvider.accountId,
                    creationStatus: metaProvider.creationStatus,
                    campaignId: existingCampaignId,
                    reusedResources: result.reusedResources,
                    adSetId: result.adSet.adSetId,
                    creativeId: result.creative.creativeId,
                    adId: result.ad.adId,
                    deliveryStatus: "PAUSED",
                },
                resources: metaProvider.resources,
            });
        } catch (error) {
            const message = getErrorMessage(error);
            const providerErrorDetails = error instanceof MetaAdsCampaignCreationError
                ? error.details ?? null
                : null;

            if (retryClaimed && claimedCampaign?.providers?.metaAds) {
                const metaProvider = claimedCampaign.providers.metaAds;
                const details = error instanceof MetaAdsCampaignCreationError && isRecord(error.details)
                    ? error.details
                    : {};
                const partial = isRecord(details.partialResult) ? details.partialResult : {};
                const partialCampaign = isRecord(partial.campaign) ? partial.campaign : {};
                const partialAdSet = isRecord(partial.adSet) ? partial.adSet : {};
                const partialCreative = isRecord(partial.creative) ? partial.creative : {};
                const partialAd = isRecord(partial.ad) ? partial.ad : {};

                if (typeof partialCampaign.campaignId === "string") {
                    upsertMetaCampaignResource(metaProvider, "campaign", partialCampaign.campaignId);
                }
                if (typeof partialAdSet.adSetId === "string") {
                    upsertMetaCampaignResource(metaProvider, "adSet", partialAdSet.adSetId);
                }
                if (typeof partialCreative.creativeId === "string") {
                    upsertMetaCampaignResource(metaProvider, "creative", partialCreative.creativeId);
                }
                if (typeof partialAd.adId === "string") {
                    upsertMetaCampaignResource(metaProvider, "ad", partialAd.adId);
                }

                const ambiguousOutcome =
                    !(error instanceof MetaAdsCampaignCreationError) ||
                    error.statusCode >= 500;
                metaProvider.creationStatus = ambiguousOutcome ? "needs_attention" : "partial";
                metaProvider.providerStatus = metaProvider.providerCampaignId ? "PAUSED" : null;
                metaProvider.deliveryStatus = "PAUSED";
                metaProvider.lastError = message;
                metaProvider.lastSyncedAt = new Date();
                claimedCampaign.markModified("providers.metaAds");
                try {
                    await claimedCampaign.save();
                } catch (saveError) {
                    console.error("Failed to persist Meta resume failure state:", getErrorMessage(saveError));
                }
            }

            const statusCode = error instanceof MetaAdsCampaignCreationError
                ? error.statusCode
                : error instanceof MetaCommerceLookupError
                    ? error.statusCode
                    : error instanceof MetaCampaignPrerequisiteError
                        ? error.statusCode
                        : error instanceof CampaignRequestValidationError
                            ? 400
                            : 502;

            return res.status(statusCode).json({
                success: false,
                message,
                ...(retryClaimed && claimedCampaign?.providers?.metaAds
                    ? { creationStatus: claimedCampaign.providers.metaAds.creationStatus }
                    : {}),
            });
        }
    },
);

function parseEditIsoTime(value: unknown): number | null {
    if (typeof value !== "string"
        || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
        return null;
    }
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? timestamp : null;
}

router.post("/edit-configuration", async (req: Request, res: Response) => {
    const { userId } = getAuth(req);
    if (!userId) return res.status(401).json({ success: false, message: "Authentication required." });
    const body = isRecord(req.body) ? req.body : {};
    const campaignId = typeof body.campaignId === "string" ? body.campaignId.trim() : "";
    const provider = body.provider;
    const validateOnly = body.validateOnly === undefined ? true : body.validateOnly;
    const confirm = body.confirm === true;
    const requestId = req.get("x-request-id") ?? req.get("Idempotency-Key") ?? null;
    const idempotencyKey = req.get("Idempotency-Key") ?? undefined;
    if (!Types.ObjectId.isValid(campaignId)) {
        return res.status(400).json({ success: false, message: "A valid campaign ID is required." });
    }
    if (!["googleAds", "metaAds"].includes(String(provider))) {
        return res.status(400).json({ success: false, message: "A supported provider is required." });
    }
    if (typeof validateOnly !== "boolean") {
        return res.status(400).json({ success: false, message: "validateOnly must be a boolean." });
    }
    if (!validateOnly && !confirm) {
        return res.status(400).json({ success: false, message: "Live configuration edits require explicit confirmation." });
    }
    const name = body.name === undefined ? undefined : typeof body.name === "string" ? body.name.trim() : null;
    if (name === null || (name !== undefined && (!name || name.length > 255))) {
        return res.status(400).json({ success: false, message: "Campaign name must contain between 1 and 255 characters." });
    }
    if (provider === "googleAds" && body.budgetResourceName !== undefined) {
        return res.status(400).json({
            success: false,
            message: "Supply budgetAmount to update the campaign's own budget; budget resource names are not accepted.",
        });
    }
    if (provider === "googleAds" && body.budgetAmount !== undefined
        && (typeof body.budgetAmount !== "number" || !Number.isFinite(body.budgetAmount) || body.budgetAmount <= 0)) {
        return res.status(400).json({ success: false, message: "budgetAmount must be a positive number in account currency." });
    }
    if (provider === "metaAds") {
        for (const key of ["dailyBudgetMinor", "lifetimeBudgetMinor"] as const) {
            const value = body[key];
            if (value !== undefined && (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0)) {
                return res.status(400).json({ success: false, message: `${key} must be a positive integer in minor currency units.` });
            }
        }
        if (body.dailyBudgetMinor !== undefined && body.lifetimeBudgetMinor !== undefined) {
            return res.status(400).json({ success: false, message: "Choose either a daily budget or a lifetime budget, not both." });
        }
        for (const key of ["startTime", "endTime"] as const) {
            if (body[key] !== undefined && parseEditIsoTime(body[key]) === null) {
                return res.status(400).json({ success: false, message: `${key} must be a valid ISO 8601 date-time with a timezone.` });
            }
        }
        if (body.startTime !== undefined && body.endTime !== undefined
            && (parseEditIsoTime(body.endTime) as number) <= (parseEditIsoTime(body.startTime) as number)) {
            return res.status(400).json({ success: false, message: "endTime must be later than startTime." });
        }
    }
    if (provider === "googleAds" && body.startDateTime !== undefined && typeof body.startDateTime !== "string") {
        return res.status(400).json({ success: false, message: "startDateTime must be a string." });
    }
    if (provider === "googleAds" && body.endDateTime !== undefined && typeof body.endDateTime !== "string") {
        return res.status(400).json({ success: false, message: "endDateTime must be a string." });
    }
    let campaignForAudit: any = null;
    try {
        const campaign: any = await CampaignModel.findOne({ _id: campaignId, ownerUserId: userId }).exec();
        if (!campaign) return res.status(404).json({ success: false, message: "Campaign not found." });
        campaignForAudit = campaign;
        const providerData = campaign.providers?.[provider];
        if (!providerData || !providerData.providerCampaignId) {
            return res.status(409).json({ success: false, message: "This campaign has no verified provider campaign ID. Resolve partial creation first." });
        }
        if (String(providerData.deliveryStatus ?? "").toUpperCase() !== "PAUSED") {
            return res.status(409).json({ success: false, message: "Configuration edits are allowed only while the campaign remains PAUSED." });
        }
        const resultProvider = String(provider);
        if (!validateOnly) {
            const currentStatus = resultProvider === "googleAds"
                ? await getGoogleAdsCampaignStatus(userId, providerData.providerCampaignId, providerData.accountId)
                : await getMetaAdsCampaignStatus(providerData.providerCampaignId, userId, providerData.accountId);
            if (String(currentStatus ?? "").toUpperCase() !== "PAUSED") {
                return res.status(409).json({
                    success: false,
                    message: "The provider campaign is not currently PAUSED. Refresh its status before editing.",
                });
            }
        }
        if (resultProvider === "googleAds") {
            const result = await updateGoogleAdsCampaignConfiguration(
                userId,
                providerData.providerCampaignId,
                providerData.accountId,
                {
                    ...(name ? { name } : {}),
                    ...(typeof body.budgetAmount === "number" ? { budgetAmount: body.budgetAmount } : {}),
                    ...(typeof body.startDateTime === "string" ? { startDateTime: body.startDateTime } : {}),
                    ...(typeof body.endDateTime === "string" ? { endDateTime: body.endDateTime } : {}),
                    ...(idempotencyKey ? { idempotencyKey } : {}),
                },
                validateOnly,
            );
            if (!validateOnly) {
                if (name) campaign.name = name;
                const configuration = isRecord(providerData.configuration) ? { ...providerData.configuration } : {};
                if (name) configuration.name = name;
                if (typeof body.budgetAmount === "number") configuration.budgetAmount = body.budgetAmount;
                if (typeof body.startDateTime === "string") configuration.startDateTime = body.startDateTime;
                if (typeof body.endDateTime === "string") configuration.endDateTime = body.endDateTime;
                providerData.configuration = configuration;
                providerData.lastSyncedAt = new Date();
            }
            appendCampaignAudit(campaign, {
                actorUserId: userId,
                action: "EDIT",
                provider: "googleAds",
                providerCampaignId: providerData.providerCampaignId,
                requestId,
                outcome: "SUCCEEDED",
                detail: validateOnly ? "Google configuration validation succeeded" : "Supported Google configuration fields updated",
            });
            campaign.markModified("providers.googleAds");
            await campaign.save();
            return res.status(200).json({ success: true, validateOnly, providerValidated: true, data: result.googleResponse });
        }
        if (validateOnly) {
            const hasEditableValue = Boolean(name)
                || body.dailyBudgetMinor !== undefined
                || body.lifetimeBudgetMinor !== undefined
                || body.startTime !== undefined
                || body.endTime !== undefined;
            if (!hasEditableValue) {
                return res.status(400).json({ success: false, message: "Supply at least one supported Meta configuration field." });
            }
            appendCampaignAudit(campaign, {
                actorUserId: userId,
                action: "EDIT",
                provider: "metaAds",
                providerCampaignId: providerData.providerCampaignId,
                requestId,
                outcome: "SUCCEEDED",
                detail: "Meta configuration passed local validation only; Meta does not expose provider-side validateOnly for these fields.",
            });
            campaign.markModified("providers.metaAds");
            await campaign.save();
            return res.status(200).json({
                success: true,
                validateOnly: true,
                providerValidated: false,
                data: { valid: true, providerValidated: false, message: "Values passed local validation only; Meta did not validate or mutate this configuration." },
            });
        }
        const result = await updateMetaAdsCampaignConfiguration(
            providerData.providerCampaignId,
            userId,
            providerData.accountId,
            {
                ...(name ? { name } : {}),
                ...(typeof body.dailyBudgetMinor === "number" ? { dailyBudgetMinor: body.dailyBudgetMinor } : {}),
                ...(typeof body.lifetimeBudgetMinor === "number" ? { lifetimeBudgetMinor: body.lifetimeBudgetMinor } : {}),
                ...(typeof body.startTime === "string" ? { startTime: body.startTime } : {}),
                ...(typeof body.endTime === "string" ? { endTime: body.endTime } : {}),
                ...(idempotencyKey ? { idempotencyKey } : {}),
            },
        );
        appendCampaignAudit(campaign, {
            actorUserId: userId,
            action: "EDIT",
            provider: "metaAds",
            providerCampaignId: providerData.providerCampaignId,
            requestId,
            outcome: "SUCCEEDED",
            detail: "Supported Meta campaign configuration fields updated",
        });
        if (name) campaign.name = name;
        const configuration = isRecord(providerData.configuration) ? { ...providerData.configuration } : {};
        if (name) configuration.name = name;
        if (typeof body.dailyBudgetMinor === "number") {
            configuration.dailyBudgetMinor = body.dailyBudgetMinor;
            delete configuration.lifetimeBudgetMinor;
        }
        if (typeof body.lifetimeBudgetMinor === "number") {
            configuration.lifetimeBudgetMinor = body.lifetimeBudgetMinor;
            delete configuration.dailyBudgetMinor;
        }
        if (typeof body.startTime === "string") configuration.startTime = body.startTime;
        if (typeof body.endTime === "string") configuration.endTime = body.endTime;
        providerData.configuration = configuration;
        providerData.lastSyncedAt = new Date();
        campaign.markModified("providers.metaAds");
        await campaign.save();
        return res.status(200).json({ success: true, validateOnly: false, data: result.data });
    } catch (error) {
        const errorName = error instanceof Error ? error.name : "UnknownError";
        console.error("[Campaign configuration edit failed]", { requestId, provider, campaignId, errorName });
        if (campaignForAudit) {
            appendCampaignAudit(campaignForAudit, {
                actorUserId: userId,
                action: "EDIT",
                provider: provider as "googleAds" | "metaAds",
                providerCampaignId: campaignForAudit.providers?.[provider as "googleAds" | "metaAds"]?.providerCampaignId ?? null,
                requestId,
                outcome: "FAILED",
                detail: "Provider configuration edit failed.",
            });
            try {
                await campaignForAudit.save();
            } catch (auditError) {
                console.error("[Campaign configuration edit audit failed]", {
                    requestId,
                    campaignId,
                    errorName: auditError instanceof Error ? auditError.name : "UnknownError",
                });
            }
        }
        if (error instanceof ProviderHttpError) {
            if (error.retryAfterSeconds !== null) {
                res.setHeader("Retry-After", String(Math.ceil(error.retryAfterSeconds)));
            }
            const statusCode = error.errorClass === "rate_limited"
                ? 429
                : error.errorClass === "retryable"
                    ? 503
                    : error.httpStatus >= 400 && error.httpStatus < 500 ? error.httpStatus : 502;
            return res.status(statusCode).json({
                success: false,
                code: "PROVIDER_CONFIGURATION_EDIT_FAILED",
                provider: error.provider,
                providerErrorClass: error.errorClass,
                retryAfterSeconds: error.retryAfterSeconds,
                message: error.errorClass === "rate_limited"
                    ? "The advertising provider is rate limiting this edit. Wait, then retry."
                    : error.errorClass === "retryable"
                        ? "The advertising provider is temporarily unavailable. Retry shortly."
                        : "The advertising provider rejected the configuration edit.",
            });
        }
        return res.status(500).json({
            success: false,
            code: "CAMPAIGN_CONFIGURATION_EDIT_FAILED",
            message: "The campaign configuration could not be updated. Verify it remains PAUSED and retry.",
        });
    }
});

router.post("/rename", async (req: Request, res: Response) => {
    try {
        // 1. Authenticate the user.
        const { userId } = getAuth(req);

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required.",
            });
        }

        // 2. Validate request body.
        const { provider, campaignId, name }: any = req.body ?? {};

        if (provider !== "googleAds" && provider !== "metaAds") {
            return res.status(400).json({
                success: false,
                message: "Invalid provider. Use googleAds or metaAds.",
            });
        }

        if (
            typeof campaignId !== "string" ||
            !/^\d+$/.test(campaignId.trim())
        ) {
            return res.status(400).json({
                success: false,
                message: "A valid provider campaign ID is required.",
            });
        }

        if (
            typeof name !== "string" ||
            !name.trim() ||
            name.trim().length > 255
        ) {
            return res.status(400).json({
                success: false,
                message: "Campaign name must contain 1–255 characters.",
            });
        }

        const normalizedCampaignId = campaignId.trim();
        const newName = name.trim();

        // 3. Resolve the authenticated user's selected provider account.
        const selectedAccount = await AdAccountModel.findOne({
            userId,
            provider,
            isSelected: true,
            status: "active",
        })
            .select("externalAccountId")
            .lean();

        if (!selectedAccount?.externalAccountId) {
            return res.status(409).json({
                success: false,
                message: `No selected ${provider} account found. Please select an account first.`,
            });
        }

        const accountId = selectedAccount.externalAccountId;


        // 4. Rename the campaign on the actual advertising platform.
        let providerResponse: unknown;

        try {
            if (provider === "googleAds") {
                const customerId = String(accountId)
                    .trim()
                    .replace(/^customers\//i, "")
                    .replace(/-/g, "");
                if (!/^\d+$/.test(customerId)) {
                    return res.status(409).json({
                        success: false,
                        message: "The selected Google Ads customer ID is invalid.",
                    });
                }
                providerResponse = await renameGoogleCampaign(
                    userId,
                    normalizedCampaignId,
                    newName,
                    `customers/${customerId}`,
                    false,
                );
            } else {
                providerResponse = await renameMetaCampaign(
                    normalizedCampaignId,
                    newName,
                    userId,
                    accountId,
                );
            }
        } catch (providerError) {
            console.error(`${provider} campaign rename failed.`, safeCampaignErrorMetadata(providerError));

            return res.status(providerError instanceof MetaCampaignAccountOwnershipError ? providerError.statusCode : 502).json({
                success: false,
                message: getErrorMessage(providerError),
                provider,
                campaignId: normalizedCampaignId,
                providerUpdated: false,
                databaseUpdated: false,
            });
        }

        // 5. Find the matching MongoDB campaign document.
        let databaseUpdated = false;

        try {
            const campaignDocuments = await CampaignModel.find({
                ownerUserId: userId,
                [`providers.${provider}.providerCampaignId`]:
                    normalizedCampaignId,
            });

            const normalizeAccountId = (value: unknown) =>
                provider === "googleAds"
                    ? normalizeGoogleAccountId(value)
                    : normalizeMetaAccountId(value);

            const campaignDocument: any = campaignDocuments.find((document: any) => {
                const providerData: any = document.providers?.[provider] as any;

                return (
                    providerData &&
                    normalizeAccountId(providerData.accountId) ===
                    normalizeAccountId(accountId)
                );
            });

            // 6. Update local provider configuration only after API success.
            if (campaignDocument) {
                const providerData =
                    campaignDocument.providers[provider];

                if (providerData) {
                    const configuration =
                        providerData.configuration ?? {};

                    const existingCampaignConfiguration = isRecord(
                        configuration.campaign,
                    )
                        ? configuration.campaign
                        : {};

                    providerData.configuration = {
                        ...configuration,
                        campaign: {
                            ...existingCampaignConfiguration,
                            name: newName,
                        },
                    };

                    providerData.lastSyncedAt = new Date();

                    // Only update the shared name when there is no
                    // other provider configuration in this document.
                    const otherProvider =
                        provider === "googleAds"
                            ? "metaAds"
                            : "googleAds";

                    if (!campaignDocument.providers[otherProvider]) {
                        campaignDocument.name = newName;
                    }

                    campaignDocument.markModified(
                        `providers.${provider}.configuration`,
                    );

                    await campaignDocument.save();

                    databaseUpdated = true;
                }
            }
        } catch (databaseError) {
            console.error("Campaign renamed on provider, but local synchronization failed.", safeCampaignErrorMetadata(databaseError));

            return res.status(500).json({
                success: false,
                message:
                    "Campaign was renamed on the provider, but the local database update failed.",
                provider,
                campaignId: normalizedCampaignId,
                newName,
                providerUpdated: true,
                databaseUpdated: false,
            });
        }

        // 7. Return final response.
        return res.status(200).json({
            success: true,
            message: `${provider === "googleAds" ? "Google Ads" : "Meta Ads"} campaign renamed successfully.`,
            provider,
            campaignId: normalizedCampaignId,
            newName,
            providerUpdated: true,
            databaseUpdated,
            providerResponse,
        });
    } catch (error) {
        console.error("Global campaign rename failed.", safeCampaignErrorMetadata(error));

        return res.status(500).json({
            success: false,
            message: "Unable to rename campaign right now.",
        });
    }
});

router.post("/status", async (req: Request, res: Response) => {
    try {
        // 1. Authenticate the user.
        const { userId } = getAuth(req);

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required.",
            });
        }

        // 2. Validate the request centrally.
        const {
            provider,
            campaignId,
            status,
            validateOnly: rawValidateOnly,
        } = req.body ?? {};

        if (provider !== "googleAds" && provider !== "metaAds") {
            return res.status(400).json({
                success: false,
                message: "Invalid provider. Use googleAds or metaAds.",
            });
        }

        if (
            typeof campaignId !== "string" ||
            !/^\d+$/.test(campaignId.trim())
        ) {
            return res.status(400).json({
                success: false,
                message: "A valid provider campaign ID is required.",
            });
        }

        if (typeof status !== "string" || !status.trim()) {
            return res.status(400).json({
                success: false,
                message: "Campaign status is required.",
            });
        }

        const normalizedCampaignId = campaignId.trim();
        const newStatus = status.trim().toUpperCase();

        const allowedStatuses =
            provider === "googleAds"
                ? ["ENABLED", "PAUSED"]
                : ["ACTIVE", "PAUSED"];

        if (!allowedStatuses.includes(newStatus)) {
            return res.status(400).json({
                success: false,
                message: `Invalid ${provider} campaign status. Allowed statuses: ${allowedStatuses.join(", ")}.`,
            });
        }

        const validateOnly =
            rawValidateOnly === undefined ? false : rawValidateOnly;

        if (typeof validateOnly !== "boolean") {
            return res.status(400).json({
                success: false,
                message: "validateOnly must be a boolean.",
            });
        }

        // Meta's status mutation does not support Google's validateOnly option.
        if (provider === "metaAds" && validateOnly) {
            return res.status(400).json({
                success: false,
                message: "validateOnly is currently supported only for Google Ads.",
            });
        }

        const providerKey = provider as "googleAds" | "metaAds";

        // 3. Resolve the user's selected provider account.
        const selectedAccount = await AdAccountModel.findOne({
            userId,
            provider: providerKey,
            isSelected: true,
            status: "active",
        })
            .select("externalAccountId")
            .lean();

        if (!selectedAccount?.externalAccountId) {
            return res.status(409).json({
                success: false,
                message: `No selected ${providerKey} account found. Please select an account first.`,
            });
        }

        const accountId = selectedAccount.externalAccountId;

        // 4. Update campaign status on the advertising platform.
        let providerResponse: unknown;

        try {
            if (providerKey === "googleAds") {
                // Google API expects the customer resource name.
                const customerId = String(accountId)
                    .trim()
                    .replace(/^customers\//i, "")
                    .replace(/-/g, "");

                if (!/^\d+$/.test(customerId)) {
                    return res.status(409).json({
                        success: false,
                        message: "The selected Google Ads customer ID is invalid.",
                    });
                }

                providerResponse = await updateGoogleAdsStatus(
                    normalizedCampaignId,
                    newStatus,
                    userId,
                    `customers/${customerId}`,
                    validateOnly,
                );
            } else {
                providerResponse = await updateMetaAdsStatus(
                    normalizedCampaignId,
                    newStatus,
                    userId,
                    accountId,
                );
            }
        } catch (providerError) {
            console.error(`${providerKey} campaign status update failed.`, safeCampaignErrorMetadata(providerError));

            return res.status(providerError instanceof MetaCampaignAccountOwnershipError ? providerError.statusCode : 502).json({
                success: false,
                message: getErrorMessage(providerError),
                provider: providerKey,
                campaignId: normalizedCampaignId,
                requestedStatus: newStatus,
                providerUpdated: false,
                databaseUpdated: false,
            });
        }

        // 5. validateOnly checks the Google request without changing anything.
        if (validateOnly) {
            return res.status(200).json({
                success: true,
                message: "Status validation completed. Campaign was not changed.",
                provider: providerKey,
                campaignId: normalizedCampaignId,
                newStatus,
                validateOnly: true,
                providerUpdated: false,
                databaseUpdated: false,
                providerResponse,
            });
        }

        // 6. Synchronize the provider-specific campaign configuration in MongoDB.
        let databaseUpdated = false;

        try {
            const campaignDocuments = await CampaignModel.find({
                ownerUserId: userId,
                [`providers.${providerKey}.providerCampaignId`]:
                    normalizedCampaignId,
            });

            const normalizeAccountId = (value: unknown) =>
                providerKey === "googleAds"
                    ? normalizeGoogleAccountId(value)
                    : normalizeMetaAccountId(value);

            const campaignDocument = campaignDocuments.find((document) => {
                const providerData = document.providers?.[providerKey];

                return (
                    providerData &&
                    normalizeAccountId(providerData.accountId) ===
                    normalizeAccountId(accountId)
                );
            });

            if (campaignDocument) {
                const providerData =
                    campaignDocument.providers[providerKey];

                if (providerData) {
                    const configuration =
                        providerData.configuration ?? {};

                    const existingCampaignConfiguration = isRecord(
                        configuration.campaign,
                    )
                        ? configuration.campaign
                        : {};

                    providerData.configuration = {
                        ...configuration,
                        campaign: {
                            ...existingCampaignConfiguration,
                            status: newStatus,
                        },
                    };
                    providerData.providerStatus = newStatus;
                    providerData.deliveryStatus = newStatus;

                    providerData.lastSyncedAt = new Date();

                    campaignDocument.markModified(
                        `providers.${providerKey}`,
                    );

                    await campaignDocument.save();

                    databaseUpdated = true;
                }
            }
        } catch (databaseError) {
            console.error("Campaign status updated on provider, but local synchronization failed.", safeCampaignErrorMetadata(databaseError));

            return res.status(500).json({
                success: false,
                message:
                    "Campaign status was updated on the provider, but the local database update failed.",
                provider: providerKey,
                campaignId: normalizedCampaignId,
                newStatus,
                providerUpdated: true,
                databaseUpdated: false,
            });
        }

        // 7. Return the final result.
        return res.status(200).json({
            success: true,
            message: `${providerKey === "googleAds" ? "Google Ads" : "Meta Ads"} campaign status updated to ${newStatus}.`,
            provider: providerKey,
            campaignId: normalizedCampaignId,
            newStatus,
            validateOnly: false,
            providerUpdated: true,
            databaseUpdated,
            providerResponse,
        });
    } catch (error) {
        console.error("Global campaign status update failed.", safeCampaignErrorMetadata(error));

        return res.status(500).json({
            success: false,
            message: "Unable to update campaign status right now.",
        });
    }
});

router.delete(
    "/delete/:provider/:campaignId",
    async (req: Request, res: Response) => {
        try {
            // 1. Authenticate the user.
            const { userId } = getAuth(req);

            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required.",
                });
            }

            // 2. Validate provider and campaign ID.
            const { provider, campaignId }: any = req.params;

            if (provider !== "googleAds" && provider !== "metaAds") {
                return res.status(400).json({
                    success: false,
                    message: "Invalid provider.",
                });
            }

            if (!/^\d+$/.test(campaignId.trim())) {
                return res.status(400).json({
                    success: false,
                    message: "A valid provider campaign ID is required.",
                });
            }

            const providerKey = provider as "googleAds" | "metaAds";
            const normalizedCampaignId = campaignId?.trim();

            // 3. Find the user's selected provider account.
            const selectedAccount = await AdAccountModel.findOne({
                userId,
                provider: providerKey,
                isSelected: true,
                status: "active",
            })
                .select("externalAccountId")
                .lean();

            if (!selectedAccount?.externalAccountId) {
                return res.status(409).json({
                    success: false,
                    message: `No selected ${providerKey} account found.`,
                });
            }

            const accountId = selectedAccount.externalAccountId;

            // 4. Delete/remove the campaign on the advertising platform.
            let providerResponse: unknown;

            try {
                if (providerKey === "googleAds") {
                    const customerId = String(accountId)
                        .trim()
                        .replace(/^customers\//i, "")
                        .replace(/-/g, "");

                    if (!/^\d+$/.test(customerId)) {
                        return res.status(409).json({
                            success: false,
                            message: "Invalid selected Google Ads customer ID.",
                        });
                    }

                    providerResponse = await removeGoogleAdsCampaign(
                        userId,
                        normalizedCampaignId,
                        customerId,
                        false,
                    );
                } else {
                    providerResponse = await deleteMetaAdsCampaign(
                        normalizedCampaignId,
                        userId,
                        accountId,
                    );
                }
            } catch (providerError) {
                console.error(`${providerKey} campaign deletion failed.`, safeCampaignErrorMetadata(providerError));

                return res.status(providerError instanceof MetaCampaignAccountOwnershipError ? providerError.statusCode : 502).json({
                    success: false,
                    message: getErrorMessage(providerError),
                    provider: providerKey,
                    campaignId: normalizedCampaignId,
                    providerUpdated: false,
                    databaseUpdated: false,
                });
            }

            // 5. Find the matching local campaign document.
            let databaseUpdated = false;

            try {
                const campaignDocuments = await CampaignModel.find({
                    ownerUserId: userId,
                    [`providers.${providerKey}.providerCampaignId`]:
                        normalizedCampaignId,
                });

                const normalizeAccountId = (value: unknown) =>
                    providerKey === "googleAds"
                        ? normalizeGoogleAccountId(value)
                        : normalizeMetaAccountId(value);

                const campaignDocument = campaignDocuments.find(
                    (document) => {
                        const providerData =
                            document.providers?.[providerKey];

                        return (
                            providerData &&
                            normalizeAccountId(providerData.accountId) ===
                            normalizeAccountId(accountId)
                        );
                    },
                );

                // 6. Preserve the MongoDB record and update provider state.
                if (campaignDocument) {
                    const providerData =
                        campaignDocument.providers[providerKey];

                    if (providerData) {
                        const configuration =
                            providerData.configuration ?? {};

                        const existingCampaignConfiguration = isRecord(
                            configuration.campaign,
                        )
                            ? configuration.campaign
                            : {};

                        const deletedStatus =
                            providerKey === "googleAds" ? "REMOVED" : "DELETED";
                        providerData.configuration = {
                            ...configuration,
                            campaign: {
                                ...existingCampaignConfiguration,
                                status: deletedStatus,
                            },
                        };
                        providerData.providerStatus = deletedStatus;
                        providerData.deliveryStatus = deletedStatus;

                        providerData.lastSyncedAt = new Date();

                        campaignDocument.markModified(
                            `providers.${providerKey}`,
                        );

                        await campaignDocument.save();

                        databaseUpdated = true;
                    }
                }
            } catch (databaseError) {
                console.error("Provider campaign deleted, but local synchronization failed.", safeCampaignErrorMetadata(databaseError));

                return res.status(500).json({
                    success: false,
                    message:
                        "Campaign was deleted on the provider, but local database synchronization failed.",
                    provider: providerKey,
                    campaignId: normalizedCampaignId,
                    providerUpdated: true,
                    databaseUpdated: false,
                });
            }

            // 7. Send final response.
            return res.status(200).json({
                success: true,
                message:
                    providerKey === "googleAds"
                        ? "Google Ads campaign removed successfully."
                        : "Meta Ads campaign deleted successfully.",
                provider: providerKey,
                campaignId: normalizedCampaignId,
                providerUpdated: true,
                databaseUpdated,
                providerResponse,
            });
        } catch (error) {
            console.error("Global campaign deletion failed.", safeCampaignErrorMetadata(error));

            return res.status(500).json({
                success: false,
                message: "Unable to delete campaign right now.",
            });
        }
    },
);
// ==========================================
// SELECTED GOOGLE ADS ACCOUNT LOOKUP
// ==========================================

async function withGoogleAdsLookup(
    req: Request,
    res: Response,
    lookup: (
        context: Awaited<
            ReturnType<typeof getGoogleAdsCreationContext>
        >,
    ) => Promise<unknown>,
) {
    try {
        // 1. Authenticate user.
        const { userId } = getAuth(req);

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required.",
            });
        }

        // 2. Resolve the selected Google Ads account.
        const selectedAccount = await AdAccountModel.findOne({
            userId,
            provider: "googleAds",
            isSelected: true,
            status: "active",
        })
            .select("externalAccountId")
            .lean();

        if (!selectedAccount?.externalAccountId) {
            return res.status(409).json({
                success: false,
                message:
                    "No selected Google Ads account found. Please select an account first.",
            });
        }

        // 3. Build the authenticated Google Ads context.
        const context = await getGoogleAdsCreationContext(
            userId,
            selectedAccount.externalAccountId,
        );

        // 4. Execute lookup.
        const data = await lookup(context);

        return res.status(200).json({
            success: true,
            provider: "googleAds",
            accountId: `customers/${context.customerId}`,
            data,
        });
    } catch (error) {
        console.error("Google Ads lookup route failed.", safeCampaignErrorMetadata(error));

        const lookupStatusCode =
            error && typeof error === "object" &&
                "statusCode" in error &&
                typeof (error as { statusCode?: unknown }).statusCode === "number"
                ? (error as { statusCode: number }).statusCode
                : undefined;
        const statusCode =
            error instanceof GoogleAdsLookupError
                ? error.statusCode
                : lookupStatusCode ?? 500;
        return res.status(statusCode).json({
            success: false,
            message: getErrorMessage(error),
        })
    }
}



// ==========================================
// GOOGLE ADS AUDIENCE RESOURCE LOOKUPS
// ==========================================

router.get("/lookups/google/audiences", async (req, res) =>
    withGoogleAdsLookup(req, res, (context) =>
        getGoogleAdsAudiences(context),
    ),
);

// ==========================================
// GOOGLE ADS CONVERSION ACTION LOOKUPS
// ==========================================

router.get("/lookups/google/conversion-actions", async (req, res) =>
    withGoogleAdsLookup(req, res, (context) =>
        getGoogleAdsConversionActions(context),
    ),
);

// ==========================================
// GOOGLE ADS PORTFOLIO BIDDING STRATEGY LOOKUPS
// ==========================================

router.get("/lookups/google/portfolio-strategies", async (req, res) =>
    withGoogleAdsLookup(req, res, (context) =>
        getGoogleAdsPortfolioStrategies(context),
    ),
);
// ==========================================
// GOOGLE ADS MERCHANT CENTER LINK LOOKUP
// ==========================================

router.get("/lookups/google/merchant-center-links", async (req, res) =>
    withGoogleAdsLookup(req, res, (context) =>
        getGoogleAdsMerchantCenterLinks(context),
    ),
);

// ==========================================
// GOOGLE ADS HOTEL CENTER LINK LOOKUP
// ==========================================

router.get("/lookups/google/hotel-center-links", async (req, res) =>
    withGoogleAdsLookup(req, res, (context) =>
        getGoogleAdsHotelCenterLinks(context),
    ),
);


async function getSelectedMetaPixelLookupAccount(
    userId: string,
): Promise<string | null> {
    const account = await AdAccountModel.findOne({
        userId,
        provider: "metaAds",
        status: "active",
        isSelected: true,
    })
        .select("externalAccountId")
        .lean();

    return account?.externalAccountId
        ? String(account.externalAccountId)
        : null;
}

function sendMetaPixelLookupError(
    res: Response,
    error: unknown,
    fallbackMessage: string,
) {
    if (error instanceof MetaPixelLookupError) {
        return res.status(error.statusCode).json({
            success: false,
            message: getErrorMessage(error),
            metaError: error.metaError
                ? {
                    type: error.metaError.type ?? null,
                    code: error.metaError.code ?? null,
                    subcode: error.metaError.error_subcode ?? null,
                    fbtraceId: error.metaError.fbtrace_id ?? null,
                }
                : null,
        });
    }

    console.error(fallbackMessage, safeCampaignErrorMetadata(error));

    return res.status(502).json({
        success: false,
        message: fallbackMessage,
    });
}

// -----------------------------------------------------------------------------
// Meta Pixel / Dataset lookup
// GET /api/campaigns/lookups/meta/pixels
// -----------------------------------------------------------------------------
router.get(
    "/lookups/meta/pixels",
    async (req: Request, res: Response) => {
        try {
            const { userId } = getAuth(req);

            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Unauthorized.",
                });
            }

            const afterValue = req.query.after;

            if (
                afterValue !== undefined &&
                typeof afterValue !== "string"
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid pagination cursor.",
                });
            }

            const after =
                typeof afterValue === "string"
                    ? afterValue.trim()
                    : undefined;

            if (after && after.length > 2048) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid pagination cursor.",
                });
            }



            const selectedAccount =
                await getSelectedMetaPixelLookupAccount(userId);

            if (!selectedAccount) {
                return res.status(409).json({
                    success: false,
                    message:
                        "Select an active Meta Ad Account before loading Pixels/Datasets.",
                });
            }

            const result = await listMetaPixelsForAdAccount(
                userId,
                selectedAccount,
                after,
            );

            return res.status(200).json({
                success: true,
                ...result,
            });
        } catch (error) {
            return sendMetaPixelLookupError(
                res,
                error,
                "Unable to retrieve Meta Pixels/Datasets.",
            );
        }
    },
);

// -----------------------------------------------------------------------------
// Meta Pixel event discovery
// GET /api/campaigns/lookups/meta/pixels/:pixelId/events?days=7
// -----------------------------------------------------------------------------
router.get(
    "/lookups/meta/pixels/:pixelId/events",
    async (req: Request, res: Response) => {
        try {
            const { userId } = getAuth(req);

            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Unauthorized.",
                });
            }

            const pixelId = String(req.params.pixelId ?? "").trim();

            if (!/^\d+$/.test(pixelId)) {
                return res.status(400).json({
                    success: false,
                    message: "A valid numeric Meta Pixel ID is required.",
                });
            }

            const rawDays = req.query.days;
            const days =
                rawDays === undefined
                    ? 7
                    : typeof rawDays === "string"
                        ? Number(rawDays)
                        : Number.NaN;

            if (!Number.isInteger(days) || days < 1 || days > 7) {
                return res.status(400).json({
                    success: false,
                    message: "days must be an integer between 1 and 7.",
                });
            }

            const selectedAccount =
                await getSelectedMetaPixelLookupAccount(userId);

            if (!selectedAccount) {
                return res.status(409).json({
                    success: false,
                    message:
                        "Select an active Meta Ad Account before retrieving Pixel events.",
                });
            }

            const result = await getMetaPixelEventOptions(
                userId,
                selectedAccount,
                pixelId,
                days,
            );

            return res.status(200).json({
                success: true,
                ...result,
            });
        } catch (error) {
            return sendMetaPixelLookupError(
                res,
                error,
                "Unable to retrieve Meta Pixel events.",
            );
        }
    },
);

// ==========================================
// 1. SEARCH GOOGLE ADS LOCATIONS
// ==========================================

router.get("/lookups/google/locations", async (req, res) => {
    const query =
        typeof req.query.q === "string"
            ? req.query.q.trim()
            : "";

    const countryCode =
        typeof req.query.countryCode === "string"
            ? req.query.countryCode
            : undefined;

    const locale =
        typeof req.query.locale === "string"
            ? req.query.locale
            : "en";

    return withGoogleAdsLookup(req, res, (context) =>
        searchGoogleAdsLocations(context, {
            query,
            countryCode,
            locale,
        }),
    );
});

// ==========================================
// 2. GET GOOGLE ADS LANGUAGES
// ==========================================

router.get("/lookups/google/languages", async (req, res) => {
    return withGoogleAdsLookup(req, res, (context) =>
        getGoogleAdsLanguages(context),
    );
});

// ==========================================
// 3. GET GOOGLE ADS USER LISTS
// ==========================================

router.get("/lookups/google/user-lists", async (req, res) => {
    const pageToken =
        typeof req.query.pageToken === "string"
            ? req.query.pageToken
            : undefined;

    return withGoogleAdsLookup(req, res, (context) =>
        getGoogleAdsUserLists(context, pageToken),
    );
});

// ==========================================
// 4. GET GOOGLE ADS CUSTOM CONVERSION GOALS
// ==========================================

router.get(
    "/lookups/google/conversion-goals",
    async (req, res) => {
        const pageToken =
            typeof req.query.pageToken === "string"
                ? req.query.pageToken
                : undefined;

        return withGoogleAdsLookup(req, res, (context) =>
            getGoogleAdsCustomConversionGoals(
                context,
                pageToken,
            ),
        );
    },
);
// ==========================================
// META CUSTOM CONVERSION LOOKUP
// GET /lookups/meta/custom-conversions?pixelId=...
// ==========================================

router.get(
    "/lookups/meta/custom-conversions",
    async (req: Request, res: Response) => {
        try {
            const { userId } = getAuth(req);

            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required.",
                });
            }

            const pixelId =
                typeof req.query.pixelId === "string"
                    ? req.query.pixelId.trim()
                    : "";

            const after =
                typeof req.query.after === "string"
                    ? req.query.after.trim()
                    : undefined;

            if (!/^\d+$/.test(pixelId)) {
                return res.status(400).json({
                    success: false,
                    message: "A valid Pixel/Dataset ID is required.",
                });
            }

            if (after && after.length > 2048) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid pagination cursor.",
                });
            }

            const selectedAccount = await AdAccountModel.findOne({
                userId,
                provider: "metaAds",
                status: "active",
                isSelected: true,
            })
                .select("externalAccountId")
                .lean();

            if (!selectedAccount?.externalAccountId) {
                return res.status(409).json({
                    success: false,
                    message:
                        "No active Meta Ads account is selected. Select a Meta Ad Account first.",
                });
            }

            const result =
                await listMetaCustomConversionsForPixel(
                    userId,
                    selectedAccount.externalAccountId,
                    pixelId,
                    after,
                );

            return res.status(200).json({
                success: true,
                ...result,
            });
        } catch (error) {
            console.error("Meta Custom Conversion lookup failed.", safeCampaignErrorMetadata(error));

            const statusCode =
                error instanceof MetaCustomConversionLookupError
                    ? error.statusCode
                    : 500;

            return res.status(statusCode).json({
                success: false,
                message: getErrorMessage(error),
            });
        }
    },
);


/**
 * List published posts owned by an authenticated, advertiser-accessible Page.
 * Page tokens are resolved server-side and never returned to the browser.
 */
router.get(
  "/lookups/meta/pages/:pageId/posts",
  async (req: Request, res: Response) => {
    try {
      const { userId } = getAuth(req);
      if (!userId) {
        return res.status(401).json({ success: false, message: "Authentication required." });
      }
      const pageId = String(req.params.pageId ?? "").trim();
      if (!/^\d+$/.test(pageId)) {
        return res.status(400).json({ success: false, message: "A valid numeric Facebook Page ID is required." });
      }
      const afterValue = req.query.after;
      if (afterValue !== undefined && typeof afterValue !== "string") {
        return res.status(400).json({ success: false, message: "Invalid Page post pagination cursor." });
      }
      const after = typeof afterValue === "string" ? afterValue.trim() : undefined;
      const result = await listMetaPagePostsForPage(userId, pageId, {
        after,
        limit: 25,
      });
      return res.status(200).json({ success: true, provider: "metaAds", ...result });
    } catch (error) {
      const statusCode = error instanceof MetaPagePostLookupError ? error.statusCode : 502;
      console.error("Meta Page post lookup failed:", getErrorMessage(error));
      return res.status(statusCode).json({
        success: false,
        message: getErrorMessage(error),
      });
    }
  },
);

// ==========================================
// META PAGE-OWNED INSTANT FORM LOOKUP
// GET /lookups/meta/pages/:pageId/instant-forms
// ==========================================

router.get(
  "/lookups/meta/pages/:pageId/instant-forms",
  async (req: Request, res: Response) => {
    try {
      const { userId } = getAuth(req);

      if (!userId) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      const pageId = String(req.params.pageId ?? "").trim();

      if (!/^\d+$/.test(pageId)) {
        return res.status(400).json({
          success: false,
          message: "A valid numeric Facebook Page ID is required.",
        });
      }

      const afterValue = req.query.after;

      if (
        afterValue !== undefined &&
        typeof afterValue !== "string"
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid Instant Form pagination cursor.",
        });
      }

      const after =
        typeof afterValue === "string"
          ? afterValue.trim()
          : undefined;

      if (after && after.length > 2048) {
        return res.status(400).json({
          success: false,
          message: "Instant Form pagination cursor is too long.",
        });
      }

      const result = await listMetaInstantFormsForPage(
        userId,
        pageId,
        after,
      );

      return res.status(200).json({
        success: true,
        provider: "metaAds",
        ...result,
      });
    } catch (error) {
      console.error("Meta Instant Form lookup failed.", safeCampaignErrorMetadata(error));

      const statusCode =
        error instanceof MetaInstantFormLookupError
          ? error.statusCode
          : 500;

      return res.status(statusCode).json({
        success: false,
        message: getErrorMessage(error),
      });
    }
  },
);

// ==========================================
// META MESSAGING DESTINATION LOOKUP
// GET /lookups/meta/pages/:pageId/messaging-destinations
// ==========================================

router.get(
    "/lookups/meta/pages/:pageId/messaging-destinations",
    async (req: Request, res: Response) => {
        try {
            const { userId } = getAuth(req);

            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required.",
                });
            }

            const pageId = String(req.params.pageId ?? "").trim();

            if (!/^\d+$/.test(pageId)) {
                return res.status(400).json({
                    success: false,
                    message: "A valid numeric Facebook Page ID is required.",
                });
            }

            const selectedAccount = await AdAccountModel.findOne({
                userId,
                provider: "metaAds",
                status: "active",
                isSelected: true,
            })
                .select("externalAccountId")
                .lean();

            if (!selectedAccount?.externalAccountId) {
                return res.status(409).json({
                    success: false,
                    message:
                        "No active Meta Ads account is selected. Select a Meta Ad Account first.",
                });
            }

            const result =
                await listMetaMessagingDestinationsForPage(
                    userId,
                    pageId,
                );

            return res.status(200).json({
                success: true,
                provider: "metaAds",
                ...result,
            });
        } catch (error) {
            console.error("Meta messaging destination lookup failed.", safeCampaignErrorMetadata(error));

            const statusCode =
                error instanceof MetaMessagingDestinationLookupError
                    ? error.statusCode
                    : 500;

            return res.status(statusCode).json({
                success: false,
                message: getErrorMessage(error),
            });
        }
    },
);

// ==========================================
// META ADVERTISABLE APPLICATION LOOKUP
// GET /lookups/meta/applications
// ==========================================

router.get(
    "/lookups/meta/applications",
    async (req: Request, res: Response) => {
        try {
            const { userId } = getAuth(req);

            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required.",
                });
            }

            const accountIdValue = req.query.accountId;
            if (typeof accountIdValue !== "string" || !accountIdValue.trim()) {
                return res.status(400).json({
                    success: false,
                    message: "A selected Meta Ad Account ID is required.",
                });
            }

            const requestedAccountId = accountIdValue.trim();
            const normalizedRequestedAccountId = requestedAccountId.replace(/^act_/i, "");
            if (!/^\d+$/.test(normalizedRequestedAccountId)) {
                return res.status(400).json({
                    success: false,
                    message: "A valid Meta Ad Account ID is required.",
                });
            }

            const accountIdCandidates = [...new Set([
                requestedAccountId,
                normalizedRequestedAccountId,
                `act_${normalizedRequestedAccountId}`,
            ])];

            const afterValue = req.query.after;

            if (
                afterValue !== undefined &&
                typeof afterValue !== "string"
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid application pagination cursor.",
                });
            }

            const after =
                typeof afterValue === "string"
                    ? afterValue.trim()
                    : undefined;

            if (after && after.length > 2048) {
                return res.status(400).json({
                    success: false,
                    message: "Application pagination cursor is too long.",
                });
            }

            const selectedAccount = await AdAccountModel.findOne({
                userId,
                provider: "metaAds",
                status: "active",
                isSelected: true,
                externalAccountId: { $in: accountIdCandidates },
            })
                .select("externalAccountId")
                .lean();

            if (!selectedAccount?.externalAccountId) {
                return res.status(409).json({
                    success: false,
                    message:
                        "The requested Meta Ad Account is not the currently selected active account for this user. Refresh the account selection and try again.",
                });
            }

            const result = await listMetaAdvertisableApplications(
                userId,
                String(selectedAccount.externalAccountId),
                after,
            );

            return res.status(200).json({
                success: true,
                provider: "metaAds",
                ...result,
            });
        } catch (error) {
            console.error("Meta advertisable application lookup failed.", safeCampaignErrorMetadata(error));

            const statusCode =
                error instanceof MetaAdvertisableApplicationLookupError
                    ? error.statusCode
                    : 500;

            return res.status(statusCode).json({
                success: false,
                message: getErrorMessage(error),
            });
        }
    },
);


// ==========================================
// META CATALOG AND PRODUCT SET DISCOVERY
// Catalogs belong to a Business. Resolve the selected Ad Account's Business,
// then read both Business-owned and client catalogs using the user's Meta token.
// ==========================================

type MetaCommerceGraphResponse = {
    id?: string;
    name?: string;
    business?: { id?: string; name?: string } | null;
    data?: Array<Record<string, any>>;
    paging?: {
        cursors?: { after?: string };
        next?: string;
    };
    error?: {
        message?: string;
        type?: string;
        code?: number;
        error_subcode?: number;
        fbtrace_id?: string;
    };
};

type MetaCommerceContext = Awaited<ReturnType<typeof getMetaAdsCreationContext>>;

class MetaCommerceLookupError extends Error {
    constructor(
        message: string,
        public statusCode = 502,
        public details?: unknown,
    ) {
        super(message);
        this.name = "MetaCommerceLookupError";
    }
}

const META_COMMERCE_LOOKUP_MAX_PAGES = 20;

function normalizeMetaCommerceId(value: unknown): string {
    return String(value ?? "").trim();
}

function getMetaGraphAccountNodeId(value: string): string {
    const digits = value.trim().replace(/^act_/i, "");
    if (!/^\d+$/.test(digits)) {
        throw new MetaCommerceLookupError(
            "The selected Meta Ad Account ID is invalid.",
            400,
        );
    }
    return `act_${digits}`;
}

async function requestMetaCommerceGraph<T extends MetaCommerceGraphResponse = MetaCommerceGraphResponse>(
    context: MetaCommerceContext,
    path: string,
    params: Record<string, string> = {},
): Promise<T> {
    const url = new URL(
        `https://graph.facebook.com/${context.apiVersion}/${path.replace(/^\/+/, "")}`,
    );

    for (const [key, value] of Object.entries(params)) {
        if (value) url.searchParams.set(key, value);
    }

    let response: Response;
    try {
        response = await fetch(url.toString(), {
            method: "GET",
            headers: {
                Authorization: `Bearer ${context.accessToken}`,
                Accept: "application/json",
            },
            signal: AbortSignal.timeout(30_000),
        });
    } catch (error) {
        throw new MetaCommerceLookupError(
            getErrorMessage(error),
            502,
        );
    }

    const payload = (await response.json().catch(() => null)) as T | null;
    if (!response.ok || payload?.error) {
        const metaError = payload?.error;
        const providerMessage =
            metaError?.message ||
            `Meta Catalog lookup failed (${response.status}).`;
        const details = {
            metaError: {
                type: metaError?.type ?? null,
                code: metaError?.code ?? null,
                subcode: metaError?.error_subcode ?? null,
                fbtraceId: metaError?.fbtrace_id ?? null,
            },
        };

        if (response.status === 401 || metaError?.code === 190) {
            throw new MetaCommerceLookupError(
                "The Meta authorization is no longer valid. Reconnect Meta Ads and try again.",
                401,
                details,
            );
        }

        if (response.status === 403 || metaError?.code === 200) {
            throw new MetaCommerceLookupError(
                "Meta denied access to Business or Catalog assets. Check that the connected user has business_management and ads_management permission, that the app has the required Marketing API access, and that the user has MANAGE or ADVERTISE access to the relevant Catalog.",
                403,
                { ...details, providerMessage },
            );
        }

        throw new MetaCommerceLookupError(
            providerMessage,
            response.status >= 400 && response.status < 500
                ? response.status
                : 502,
            details,
        );
    }

    if (!payload || typeof payload !== "object") {
        throw new MetaCommerceLookupError(
            "Meta returned an invalid Catalog lookup response.",
            502,
        );
    }

    return payload;
}

async function readMetaCommerceEdge(
    context: MetaCommerceContext,
    path: string,
    fields: string,
): Promise<{
    items: Array<Record<string, any>>;
    truncated: boolean;
}> {
    const items: Array<Record<string, any>> = [];
    let after: string | undefined;
    let truncated = false;

    for (let page = 0; page < META_COMMERCE_LOOKUP_MAX_PAGES; page += 1) {
        const payload = await requestMetaCommerceGraph(
            context,
            path,
            {
                fields,
                limit: "100",
                ...(after ? { after } : {}),
            },
        );

        if (Array.isArray(payload.data)) {
            items.push(...payload.data);
        }

        const nextAfter = payload.paging?.cursors?.after;
        if (!payload.paging?.next || !nextAfter) {
            return { items, truncated: false };
        }

        after = nextAfter;
    }

    truncated = true;
    return { items, truncated };
}

type MetaCommerceBusiness = {
    id: string;
    name: string | null;
    relationship: "OWNER" | "AGENCY";
};

async function getMetaCatalogBusinesses(
    context: MetaCommerceContext,
): Promise<MetaCommerceBusiness[]> {
    const adAccountNodeId = getMetaGraphAccountNodeId(context.adAccountId);
    const businesses = new Map<string, MetaCommerceBusiness>();
    let directOwnerLookupError: unknown;

    // Prefer the Business that owns the Ad Account when Meta exposes it.
    // A shared/agency Ad Account may not have an owning Business visible
    // through this field, so this is not the only relationship we check.
    try {
        const account = await requestMetaCommerceGraph(
            context,
            adAccountNodeId,
            { fields: "business{id,name}" },
        );

        const ownerId = normalizeMetaCommerceId(account.business?.id);
        if (/^\d+$/.test(ownerId)) {
            businesses.set(ownerId, {
                id: ownerId,
                name: account.business?.name ?? null,
                relationship: "OWNER",
            });
        }
    } catch (error) {
        // Continue to the Business/agency relationship lookup. If that also
        // fails, return its actionable Graph API error rather than masking it.
        directOwnerLookupError = error;
    }

    // `me/businesses` lists Business Managers the connected Meta identity can
    // access. `/act_<id>/agencies` lists Businesses that have agency access to
    // the selected Ad Account. Intersecting the two avoids choosing an
    // unrelated Business simply because the user manages it.
    const [userBusinessesResult, accountAgenciesResult] = await Promise.allSettled([
        readMetaCommerceEdge(context, "me/businesses", "id,name"),
        readMetaCommerceEdge(context, `${adAccountNodeId}/agencies`, "id,name"),
    ]);

    if (
        userBusinessesResult.status === "fulfilled" &&
        accountAgenciesResult.status === "fulfilled"
    ) {
        const agencyBusinessIds = new Set(
            accountAgenciesResult.value.items
                .map((row) => normalizeMetaCommerceId(row.id ?? row.business_id))
                .filter((id) => /^\d+$/.test(id)),
        );

        for (const row of userBusinessesResult.value.items) {
            const id = normalizeMetaCommerceId(row.id);
            if (!/^\d+$/.test(id) || !agencyBusinessIds.has(id)) continue;

            // An owning Business already has priority if the same Business
            // appears in the agency response for any reason.
            if (!businesses.has(id)) {
                businesses.set(id, {
                    id,
                    name: typeof row.name === "string" ? row.name : null,
                    relationship: "AGENCY",
                });
            }
        }
    }

    if (businesses.size > 0) {
        return [...businesses.values()].sort((a, b) => {
            if (a.relationship !== b.relationship) {
                return a.relationship === "OWNER" ? -1 : 1;
            }
            return String(a.name ?? a.id).localeCompare(String(b.name ?? b.id));
        });
    }

    // When no direct owner is visible, both fallback lookups are required to
    // establish whether the signed-in user has an accessible agency Business.
    if (userBusinessesResult.status === "rejected") {
        throw userBusinessesResult.reason;
    }
    if (accountAgenciesResult.status === "rejected") {
        throw accountAgenciesResult.reason;
    }

    throw new MetaCommerceLookupError(
        "The connected Meta user could not resolve an owning or agency Business Manager for the selected Ad Account. Check that the user has business_management permission and that a Business Manager has access to this Ad Account.",
        409,
        {
            adAccountId: adAccountNodeId,
            directOwnerBusinessResolved: false,
            accessibleBusinessCount: userBusinessesResult.value.items.length,
            agencyBusinessCount: accountAgenciesResult.value.items.length,
            directOwnerLookupFailed: Boolean(directOwnerLookupError),
        },
    );
}

async function getMetaCatalogsForSelectedAccount(
    context: MetaCommerceContext,
) {
    const businesses = await getMetaCatalogBusinesses(context);
    const fields = [
        "id",
        "name",
        "vertical",
        "product_count",
        "feed_count",
        "is_catalog_segment",
        "is_local_catalog",
    ].join(",");

    // A selected Ad Account can be owned by one Business and/or shared with
    // one or more agency Businesses. Discover catalogs through every
    // Business relationship verified above, including owned and client lists.
    const businessResults = await Promise.all(
        businesses.map(async (business) => {
            const [ownedResult, clientResult] = await Promise.allSettled([
                readMetaCommerceEdge(
                    context,
                    `${business.id}/owned_product_catalogs`,
                    fields,
                ),
                readMetaCommerceEdge(
                    context,
                    `${business.id}/client_product_catalogs`,
                    fields,
                ),
            ]);

            return { business, ownedResult, clientResult };
        }),
    );

    const hasAnySuccessfulCatalogLookup = businessResults.some(
        ({ ownedResult, clientResult }) =>
            ownedResult.status === "fulfilled" ||
            clientResult.status === "fulfilled",
    );

    if (!hasAnySuccessfulCatalogLookup) {
        const firstFailure = businessResults
            .flatMap(({ ownedResult, clientResult }) => [
                ownedResult.status === "rejected" ? ownedResult.reason : null,
                clientResult.status === "rejected" ? clientResult.reason : null,
            ])
            .find(Boolean);

        throw firstFailure instanceof MetaCommerceLookupError
            ? firstFailure
            : new MetaCommerceLookupError(
                "Unable to retrieve catalogs accessible through the selected Meta Business relationships.",
                502,
            );
    }

    const warnings: string[] = [];
    const catalogMap = new Map<string, Record<string, any>>();

    const addCatalogs = (
        rows: Array<Record<string, any>>,
        source: "OWNED" | "CLIENT",
        business: MetaCommerceBusiness,
    ) => {
        for (const row of rows) {
            const id = normalizeMetaCommerceId(row.id);
            if (!/^\d+$/.test(id)) continue;

            const existing = catalogMap.get(id);
            const sources = new Set<string>(
                Array.isArray(existing?.sources) ? existing.sources : [],
            );
            sources.add(source);

            const catalogBusinesses = Array.isArray(existing?.businesses)
                ? [...existing.businesses]
                : [];
            if (!catalogBusinesses.some((item: any) => item.id === business.id)) {
                catalogBusinesses.push({
                    id: business.id,
                    name: business.name,
                    relationship: business.relationship,
                });
            }

            catalogMap.set(id, {
                id,
                name: String(row.name ?? `Catalog ${id}`),
                vertical: row.vertical ?? null,
                productCount:
                    typeof row.product_count === "number"
                        ? row.product_count
                        : Number(row.product_count ?? 0),
                feedCount:
                    typeof row.feed_count === "number"
                        ? row.feed_count
                        : Number(row.feed_count ?? 0),
                isCatalogSegment: row.is_catalog_segment === true,
                isLocalCatalog: row.is_local_catalog === true,
                sources: [...sources],
                businesses: catalogBusinesses,
            });
        }
    };

    for (const { business, ownedResult, clientResult } of businessResults) {
        const businessLabel = business.name || business.id;

        if (ownedResult.status === "fulfilled") {
            addCatalogs(ownedResult.value.items, "OWNED", business);
        } else {
            warnings.push(
                `Owned catalogs for ${businessLabel} could not be loaded: ${
                    ownedResult.reason instanceof Error
                        ? ownedResult.reason.message
                        : "Unknown Meta API error."
                }`,
            );
        }

        if (clientResult.status === "fulfilled") {
            addCatalogs(clientResult.value.items, "CLIENT", business);
        } else {
            warnings.push(
                `Client catalogs for ${businessLabel} could not be loaded: ${
                    clientResult.reason instanceof Error
                        ? clientResult.reason.message
                        : "Unknown Meta API error."
                }`,
            );
        }
    }

    const catalogs = [...catalogMap.values()].sort((a, b) =>
        String(a.name).localeCompare(String(b.name)),
    );

    return {
        adAccountId: getMetaGraphAccountNodeId(context.adAccountId),
        // Keep the original singular field for clients that expect it, while
        // exposing all verified Business contexts used for catalog discovery.
        business: businesses[0] ?? null,
        businesses,
        count: catalogs.length,
        catalogs,
        truncated: businessResults.some(
            ({ ownedResult, clientResult }) =>
                (ownedResult.status === "fulfilled" && ownedResult.value.truncated) ||
                (clientResult.status === "fulfilled" && clientResult.value.truncated),
        ),
        warnings,
    };
}

async function getMetaProductSetsForSelectedAccount(
    context: MetaCommerceContext,
    catalogIdValue: unknown,
) {
    const catalogId = normalizeMetaCommerceId(catalogIdValue);
    if (!/^\d+$/.test(catalogId)) {
        throw new MetaCommerceLookupError(
            "A valid numeric Meta Catalog ID is required.",
            400,
        );
    }

    // Do not allow the browser to request Product Sets for an arbitrary Catalog.
    const catalogResult = await getMetaCatalogsForSelectedAccount(context);
    const catalog = catalogResult.catalogs.find(
        (item: Record<string, any>) => item.id === catalogId,
    );

    if (!catalog) {
        throw new MetaCommerceLookupError(
            "This Catalog is not accessible through the selected Meta Business and Ad Account.",
            403,
            { catalogId, adAccountId: catalogResult.adAccountId },
        );
    }

    const result = await readMetaCommerceEdge(
        context,
        `${catalogId}/product_sets`,
        "id,name,product_count,filter",
    );

    const productSets = result.items
        .map((row) => {
            const id = normalizeMetaCommerceId(row.id);
            if (!/^\d+$/.test(id)) return null;
            return {
                id,
                name: String(row.name ?? `Product Set ${id}`),
                productCount:
                    typeof row.product_count === "number"
                        ? row.product_count
                        : Number(row.product_count ?? 0),
                filter: row.filter ?? null,
            };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .sort((a, b) => a.name.localeCompare(b.name));

    return {
        adAccountId: catalogResult.adAccountId,
        business: catalogResult.business,
        businesses: catalog.businesses ?? catalogResult.businesses,
        catalog: {
            id: catalog.id,
            name: catalog.name,
            vertical: catalog.vertical,
        },
        count: productSets.length,
        productSets,
        truncated: result.truncated,
    };
}

function sendMetaCommerceLookupError(
    res: Response,
    error: unknown,
    fallbackMessage: string,
) {
    if (error instanceof MetaCommerceLookupError) {
        return res.status(error.statusCode).json({
            success: false,
            provider: "metaAds",
            message: getErrorMessage(error),
        });
    }

    console.error(fallbackMessage, safeCampaignErrorMetadata(error));

    return res.status(502).json({
        success: false,
        provider: "metaAds",
        message: fallbackMessage,
    });
}

// GET /api/campaigns/lookups/meta/catalogs
router.get(
    "/lookups/meta/catalogs",
    async (req: Request, res: Response) => {
        try {
            const { userId } = getAuth(req);
            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required.",
                });
            }

            const selectedAccount = await getSelectedMetaPixelLookupAccount(userId);
            if (!selectedAccount) {
                return res.status(409).json({
                    success: false,
                    provider: "metaAds",
                    message: "Select an active Meta Ad Account before loading catalogs.",
                });
            }

            const context = await getMetaAdsCreationContext(userId, selectedAccount);
            const result = await getMetaCatalogsForSelectedAccount(context);
            return res.status(200).json({ success: true, provider: "metaAds", ...result });
        } catch (error) {
            return sendMetaCommerceLookupError(
                res,
                error,
                "Unable to retrieve Meta product catalogs.",
            );
        }
    },
);

// GET /api/campaigns/lookups/meta/catalogs/:catalogId/product-sets
router.get(
    "/lookups/meta/catalogs/:catalogId/product-sets",
    async (req: Request, res: Response) => {
        try {
            const { userId } = getAuth(req);
            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required.",
                });
            }

            const catalogId = String(req.params.catalogId ?? "").trim();
            if (!/^\d+$/.test(catalogId)) {
                return res.status(400).json({
                    success: false,
                    provider: "metaAds",
                    message: "A valid numeric Meta Catalog ID is required.",
                });
            }

            const selectedAccount = await getSelectedMetaPixelLookupAccount(userId);
            if (!selectedAccount) {
                return res.status(409).json({
                    success: false,
                    provider: "metaAds",
                    message: "Select an active Meta Ad Account before loading Product Sets.",
                });
            }

            const context = await getMetaAdsCreationContext(userId, selectedAccount);
            const result = await getMetaProductSetsForSelectedAccount(
                context,
                catalogId,
            );
            return res.status(200).json({ success: true, provider: "metaAds", ...result });
        } catch (error) {
            return sendMetaCommerceLookupError(
                res,
                error,
                "Unable to retrieve Meta Product Sets.",
            );
        }
    },
);

function readMerchantCenterQuery(
    req: Request,
    key: string,
): string {
    const value = req.query[key];
    return typeof value === "string" ? value.trim() : "";
}

router.get(
    "/lookups/google/shopping-readiness",
    async (req, res) =>
        withGoogleAdsLookup(req, res, (context) =>
            getGoogleShoppingPrerequisiteReadiness(
                context,
                readMerchantCenterQuery(req, "merchantCenterId") || undefined,
            ),
        ),
);

// Merchant Center product data sources
router.get(
    "/lookups/google/merchant-center-data-sources",
    async (req, res) =>
        withGoogleAdsLookup(req, res, (context) =>
            getGoogleMerchantCenterDataSources(
                context,
                readMerchantCenterQuery(req, "merchantCenterId"),
            ),
        ),
);

// Merchant Center feed labels and content languages
router.get(
    "/lookups/google/merchant-center-feed-labels",
    async (req, res) =>
        withGoogleAdsLookup(req, res, (context) =>
            getGoogleMerchantCenterFeedLabels(
                context,
                readMerchantCenterQuery(req, "merchantCenterId"),
                readMerchantCenterQuery(req, "pageToken") || undefined,
            ),
        ),
);

// Products filtered by the selected feed label and language
router.get(
    "/lookups/google/merchant-center-products",
    async (req, res) =>
        withGoogleAdsLookup(req, res, (context) =>
            getGoogleMerchantCenterProducts(context, {
                merchantCenterId: readMerchantCenterQuery(
                    req,
                    "merchantCenterId",
                ),
                feedLabel: readMerchantCenterQuery(req, "feedLabel"),
                contentLanguage: readMerchantCenterQuery(
                    req,
                    "contentLanguage",
                ),
                pageToken:
                    readMerchantCenterQuery(req, "pageToken") ||
                    undefined,
                pageSize: Number(
                    readMerchantCenterQuery(req, "pageSize") || "100",
                ),
            }),
        ),
);

router.post(
  "/lookups/google/merchant-center/register-gcp",
  async (req, res) => {
    const merchantCenterId =
      typeof req.body?.merchantCenterId === "string"
        ? req.body.merchantCenterId.trim()
        : "";

    const developerEmail =
      typeof req.body?.developerEmail === "string"
        ? req.body.developerEmail.trim()
        : "";

    if (!merchantCenterId) {
      return res.status(400).json({
        success: false,
        message: "Merchant Center account ID is required.",
      });
    }

    return withGoogleAdsLookup(req, res, (context) =>
      registerGoogleMerchantCenterGcp(context, {
        merchantCenterId,
        developerEmail: developerEmail || undefined,
      }),
    );
  },
);

export default router;
