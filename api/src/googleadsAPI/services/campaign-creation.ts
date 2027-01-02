import { fixAdTextList } from "../../utils/ad-text.js";
import { getProviderAccessToken } from "../../utils/provider-token.utils.js";
import type {
    BuildGoogleAdsSearchAdGroupOperationInput,
    BuildGoogleAdsSearchCampaignOperationInput,
    BuildGoogleAdsSearchKeywordOperationsInput,
    BuildGoogleAdsSearchRSAOperationInput,
    CreateDemandGenAdInput,
    CreateGoogleAdsAdGroupInput,
    CreateGoogleAdsAssetGroupInput,
    CreateGoogleAdsBudgetInput,
    CreateGoogleAdsCampaignInput,
    CreateGoogleAdsCampaignLocationTargetsInput,
    CreateGoogleAdsCampaignNegativeKeywordsInput,
    CreateGoogleAdsDemandGenCarouselAdInput,
    CreateGoogleAdsDemandGenCarouselCardInput,
    CreateGoogleAdsDemandGenMultiAssetAdInput,
    CreateGoogleAdsImageAssetInput,
    CreateGoogleAdsKeywordCriteriaInput,
    CreateGoogleAdsResponsiveDisplayAdInput,
    CreateGoogleAdsResponsiveSearchAdInput,
    CreateGoogleAdsSearchCampaignFlowInput,
    CreateGoogleAdsTextAssetInput,
    CreateGoogleAdsYouTubeVideoAssetInput,
    GoogleAdsBuiltOperation,
    GoogleAdsBulkMutateResponse,
    GoogleAdsCampaignConfig,
    GoogleAdsCreatedResource,
    GoogleAdsCreationContext,
    GoogleEuPoliticalAdvertisingStatus,
    GoogleAdsKeywordCreationResult,
    GoogleAdsKeywordInput,
    GoogleAdsProximityTargetInput,
    GoogleAdsMutateResponse,
    GoogleAdsSearchCampaignFlowResult,
    CreateGoogleAdsDisplayCampaignFlowInput,
    GoogleAdsDisplayCampaignFlowResult,
    CreateGoogleAdsPerformanceMaxCampaignFlowInput,
    GoogleAdsPerformanceMaxCampaignFlowResult,
    CreateGoogleAdsDemandGenCampaignFlowInput,
    GoogleAdsDemandGenCampaignFlowResult,
    CreateGoogleAdsAppCampaignFlowInput,
    GoogleAdsAppCampaignFlowResult,
} from "../../interfaces/campaign-creation.js";


import { buildBiddingConfig } from "../../utils/bidding.js";
import {
    ProviderHttpError,
    requestProviderResponse,
    type ProviderErrorClass,
    type GoogleAdsProviderDiagnostics,
} from "../../services/provider-api-resilience.js";
import { getGoogleAdsKeywordTextError } from "../../utils/google-ads-keyword.validation.js";
import { imageSize } from "image-size";
import { randomUUID } from "node:crypto";
import type { GoogleAdsCampaignType, GoogleAdsMutateOperation, PerformanceMaxAssetFieldType } from "../../types/campaign-creation.types.js";
// ==========================================
// 1. GOOGLE ADS CONFIGURATION
// ==========================================

const DEFAULT_API_VERSION = "v26";

// ==========================================
// 3. GET GOOGLE ADS CREATION CONTEXT
// ==========================================

export async function getGoogleAdsCreationContext(
    userId: string,
    selectedAccountId: string,
): Promise<GoogleAdsCreationContext> {
    if (!userId?.trim()) {
        throw new Error("Authenticated user ID is required.");
    }

    const customerId = normalizeCustomerId(selectedAccountId);

    const apiVersion =
        process.env[`GOOGLE_ADS_API_VERSION`]?.trim() || DEFAULT_API_VERSION;

    if (!/^v\d+$/.test(apiVersion)) {
        throw new Error("Invalid Google Ads API version.");
    }

    const accessToken = await getProviderAccessToken(userId, "googleAds");

    return {
        customerId,
        accessToken,
        apiVersion,
    };
}

// ==========================================
// GOOGLE ADS API MUTATION HELPER
// ==========================================

export class GoogleAdsCreationError extends Error {
    constructor(
        message: string,
        public statusCode = 500,
        public details?: unknown,
        public providerErrorClass?: ProviderErrorClass,
        public retryAfterSeconds?: number | null,
        public providerDiagnostics?: GoogleAdsProviderDiagnostics | null,
    ) {
        super(message);
        this.name = "GoogleAdsCreationError";
    }
}

export function validateGoogleEuPoliticalAdvertisingStatus(
    value: unknown,
    campaignTypeLabel = "Google Ads",
): GoogleEuPoliticalAdvertisingStatus {
    if (
        value !== "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING" &&
        value !== "CONTAINS_EU_POLITICAL_ADVERTISING"
    ) {
        throw new GoogleAdsCreationError(
            `A valid EU political advertising declaration is required for ${campaignTypeLabel} campaigns.`,
            400,
        );
    }
    return value;
}


const GOOGLE_ADS_CAMPAIGN_CONFIG: Record<
    GoogleAdsCampaignType,
    GoogleAdsCampaignConfig
> = {
    SEARCH: {
        apiChannelType: "SEARCH",
        biddingStrategies: [
            "MANUAL_CPC",
            "MAXIMIZE_CLICKS",
            "MAXIMIZE_CONVERSIONS",
            "MAXIMIZE_CONVERSION_VALUE",
            "TARGET_CPA",
            "TARGET_ROAS",
        ],
    },

    DISPLAY: {
        apiChannelType: "DISPLAY",
        biddingStrategies: [
            "MANUAL_CPC",
            "MANUAL_CPM",
            "MAXIMIZE_CLICKS",
            "MAXIMIZE_CONVERSIONS",
            "MAXIMIZE_CONVERSION_VALUE",
            "TARGET_CPA",
            "TARGET_ROAS",
        ],
    },

    SHOPPING: {
        apiChannelType: "SHOPPING",
        biddingStrategies: [
            "MANUAL_CPC",
            "MAXIMIZE_CLICKS",
            "MAXIMIZE_CONVERSIONS",
            "MAXIMIZE_CONVERSION_VALUE",
            "TARGET_CPA",
            "TARGET_ROAS",
        ],
    },

    DEMAND_GEN: {
        apiChannelType: "DEMAND_GEN",
        biddingStrategies: [
            "MAXIMIZE_CLICKS",
            "TARGET_CPA",
            "MAXIMIZE_CONVERSIONS",
            "TARGET_ROAS",
        ],
    },

    PERFORMANCE_MAX: {
        apiChannelType: "PERFORMANCE_MAX",
        biddingStrategies: ["MAXIMIZE_CONVERSIONS", "MAXIMIZE_CONVERSION_VALUE"],
    },
};

// ==========================================
// GOOGLE ADS AD GROUP CONFIGURATION
// ==========================================

const GOOGLE_AD_GROUP_TYPES: Partial<Record<GoogleAdsCampaignType, string>> = {
    SEARCH: "SEARCH_STANDARD",
    DISPLAY: "DISPLAY_STANDARD",
    SHOPPING: "SHOPPING_PRODUCT_ADS",

    // Demand Gen does not require an explicit AdGroup type.
};

// ==========================================
// BUILD SEARCH AD GROUP KEYWORD OPERATIONS
// ==========================================

function buildGoogleAdsSearchAdGroupKeywordOperations(
    context: GoogleAdsCreationContext,
    input: BuildGoogleAdsSearchKeywordOperationsInput,
    negative: boolean,
): GoogleAdsMutateOperation[] {
    // 1. Validate Ad Group resource name.
    // Supports existing IDs and temporary negative IDs.

    const adGroupPrefix = `customers/${context.customerId}/adGroups/`;

    const adGroupId = input.adGroupResourceName?.startsWith(adGroupPrefix)
        ? input.adGroupResourceName.slice(adGroupPrefix.length)
        : "";

    if (!/^(?:[1-9]\d*|-[1-9]\d*)$/.test(adGroupId)) {
        throw new GoogleAdsCreationError(
            "Invalid Ad Group resource name or account mismatch.",
            400,
        );
    }

    // 2. Reuse the existing keyword validator.

    const keywords = validateGoogleAdsKeywords(input.keywords, negative);

    // 3. Build one operation for each keyword.

    return keywords.map((keyword) => ({
        adGroupCriterionOperation: {
            create: {
                adGroup: input.adGroupResourceName,

                status: keyword.status,

                negative,

                keyword: {
                    text: keyword.text,
                    matchType: keyword.matchType,
                },
            },
        },
    }));
}
// ==========================================
// BUILD SEARCH POSITIVE KEYWORD OPERATIONS
// ==========================================

export function buildGoogleAdsSearchPositiveKeywordOperations(
    context: GoogleAdsCreationContext,
    input: BuildGoogleAdsSearchKeywordOperationsInput,
): GoogleAdsMutateOperation[] {
    return buildGoogleAdsSearchAdGroupKeywordOperations(context, input, false);
}

// ==========================================
// BUILD SEARCH NEGATIVE KEYWORD OPERATIONS
// ==========================================

export function buildGoogleAdsSearchNegativeKeywordOperations(
    context: GoogleAdsCreationContext,
    input: BuildGoogleAdsSearchKeywordOperationsInput,
): GoogleAdsMutateOperation[] {
    return buildGoogleAdsSearchAdGroupKeywordOperations(context, input, true);
}

// ==========================================
// BUILD SEARCH CAMPAIGN LOCATION OPERATIONS
// ==========================================

export function buildGoogleAdsSearchLocationTargetOperations(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsCampaignLocationTargetsInput,
): GoogleAdsMutateOperation[] {
    // 1. Validate Campaign resource name.
    // Supports existing and temporary Campaign IDs.

    const campaignPrefix = `customers/${context.customerId}/campaigns/`;

    const campaignId = input.campaignResourceName?.startsWith(campaignPrefix)
        ? input.campaignResourceName.slice(campaignPrefix.length)
        : "";

    if (!/^(?:[1-9]\d*|-[1-9]\d*)$/.test(campaignId)) {
        throw new GoogleAdsCreationError(
            "Invalid Campaign resource name or account mismatch.",
            400,
        );
    }

    // 2. Validate location list.

    if (
        !Array.isArray(input.locations) ||
        input.locations.length === 0 ||
        input.locations.length > 1000
    ) {
        throw new GoogleAdsCreationError(
            "Provide between 1 and 1000 location targets.",
            400,
        );
    }

    // 3. Validate location resource names and duplicates.

    const seen = new Set<string>();

    const locations = input.locations.map((location) => {
        const resourceName = location.geoTargetConstantResourceName?.trim();

        if (!resourceName || !/^geoTargetConstants\/\d+$/.test(resourceName)) {
            throw new GoogleAdsCreationError(
                `Invalid Geo Target Constant resource name: ${resourceName}`,
                400,
            );
        }

        if (
            location.negative !== undefined &&
            typeof location.negative !== "boolean"
        ) {
            throw new GoogleAdsCreationError(
                `Invalid negative targeting value for ${resourceName}.`,
                400,
            );
        }

        if (seen.has(resourceName)) {
            throw new GoogleAdsCreationError(
                `Duplicate location target: ${resourceName}`,
                400,
            );
        }

        seen.add(resourceName);

        return {
            resourceName,
            negative: location.negative === true,
        };
    });

    // 4. Build Campaign Criterion operations.

    return locations.map((location) => ({
        campaignCriterionOperation: {
            create: {
                campaign: input.campaignResourceName,

                negative: location.negative,

                location: {
                    geoTargetConstant: location.resourceName,
                },
            },
        },
    }));
}

// ==========================================
// 2. NORMALIZE GOOGLE CUSTOMER ID
// ==========================================

function normalizeCustomerId(accountId: string): string {
    const customerId = accountId
        .trim()
        .replace(/^customers\//i, "")
        .replace(/-/g, "");

    if (!/^\d+$/.test(customerId)) {
        throw new Error("Invalid Google Ads customer ID.");
    }

    return customerId;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

type NormalizedGoogleAdsProximityTarget = {
    address: GoogleAdsProximityTargetInput["address"];
    radius: number;
    radiusUnits: GoogleAdsProximityTargetInput["radiusUnits"];
};

/**
 * Normalize address-based radius targets before any Google Ads mutation.
 * Google requires a geocodable address and a radius of at least 1 km.
 */
function normalizeGoogleAdsProximityTargets(
    value: unknown,
): NormalizedGoogleAdsProximityTarget[] {
    if (value === undefined || value === null) return [];

    if (!Array.isArray(value) || value.length > 1000) {
        throw new GoogleAdsCreationError(
            "Provide no more than 1000 Google Ads proximity targets.",
            400,
        );
    }

    const seen = new Set<string>();

    return value.map((target, index) => {
        if (!isRecord(target)) {
            throw new GoogleAdsCreationError(
                `Proximity target ${index + 1} must be an object.`,
                400,
            );
        }

        if (target.negative !== undefined) {
            throw new GoogleAdsCreationError(
                "Google Ads proximity targets cannot be excluded. Use a regular location exclusion instead.",
                400,
            );
        }

        const addressInput = target.address;
        if (!isRecord(addressInput)) {
            throw new GoogleAdsCreationError(
                `Proximity target ${index + 1} requires an address object.`,
                400,
            );
        }

        const readOptionalAddressField = (field: string): string | undefined => {
            const fieldValue = addressInput[field];
            if (fieldValue === undefined || fieldValue === null || fieldValue === "") {
                return undefined;
            }
            if (typeof fieldValue !== "string") {
                throw new GoogleAdsCreationError(
                    `Proximity target ${index + 1} address.${field} must be a string.`,
                    400,
                );
            }
            const normalized = fieldValue.trim();
            return normalized || undefined;
        };

        const cityName = readOptionalAddressField("cityName");
        const countryCode = readOptionalAddressField("countryCode")?.toUpperCase();
        const streetAddress = readOptionalAddressField("streetAddress");
        const streetAddress2 = readOptionalAddressField("streetAddress2");
        const provinceName = readOptionalAddressField("provinceName");
        const provinceCode = readOptionalAddressField("provinceCode")?.toUpperCase();
        const postalCode = readOptionalAddressField("postalCode");

        if (!cityName || !countryCode || !/^[A-Z]{2}$/.test(countryCode)) {
            throw new GoogleAdsCreationError(
                `Proximity target ${index + 1} requires a city and a valid two-letter ISO country code.`,
                400,
            );
        }

        if (!streetAddress && !postalCode) {
            throw new GoogleAdsCreationError(
                `Proximity target ${index + 1} requires a street address or postal code so Google can resolve its centre point.`,
                400,
            );
        }

        const radiusUnits = target.radiusUnits;
        if (radiusUnits !== "KILOMETERS" && radiusUnits !== "MILES") {
            throw new GoogleAdsCreationError(
                `Proximity target ${index + 1} radiusUnits must be KILOMETERS or MILES.`,
                400,
            );
        }

        const radius = target.radius;
        if (typeof radius !== "number" || !Number.isFinite(radius) || radius <= 0) {
            throw new GoogleAdsCreationError(
                `Proximity target ${index + 1} radius must be a positive number.`,
                400,
            );
        }

        const isBelowMinimumRadius = radiusUnits === "MILES"
            ? radius < 1 / 1.609344
            : radius < 1;
        if (isBelowMinimumRadius) {
            throw new GoogleAdsCreationError(
                `Proximity target ${index + 1} radius must be at least 1 km (or the equivalent in miles).`,
                400,
            );
        }
        const radiusInKilometers = radiusUnits === "MILES"
            ? radius * 1.609344
            : radius;

        const address: GoogleAdsProximityTargetInput["address"] = {
            ...(streetAddress ? { streetAddress } : {}),
            ...(streetAddress2 ? { streetAddress2 } : {}),
            cityName,
            ...(provinceName ? { provinceName } : {}),
            ...(provinceCode ? { provinceCode } : {}),
            ...(postalCode ? { postalCode } : {}),
            countryCode,
        };

        const identity = JSON.stringify({
            streetAddress: streetAddress?.toLowerCase() ?? "",
            streetAddress2: streetAddress2?.toLowerCase() ?? "",
            cityName: cityName.toLowerCase(),
            provinceName: provinceName?.toLowerCase() ?? "",
            provinceCode: provinceCode ?? "",
            postalCode: postalCode?.toLowerCase() ?? "",
            countryCode,
            radiusKilometers: Math.round(radiusInKilometers * 1_000_000) / 1_000_000,
        });

        if (seen.has(identity)) {
            throw new GoogleAdsCreationError(
                `Duplicate Google Ads proximity target: ${streetAddress ?? postalCode}, ${cityName}, ${countryCode}.`,
                400,
            );
        }
        seen.add(identity);

        return { address, radius, radiusUnits };
    });
}

/** Build campaign-level inclusion criteria for Google Ads radius targets. */
function buildGoogleAdsProximityTargetOperations(
    context: GoogleAdsCreationContext,
    campaignResourceName: string,
    proximities: GoogleAdsProximityTargetInput[],
): GoogleAdsMutateOperation[] {
    const campaignPrefix = `customers/${context.customerId}/campaigns/`;
    const campaignId = campaignResourceName?.startsWith(campaignPrefix)
        ? campaignResourceName.slice(campaignPrefix.length)
        : "";

    if (!/^(?:[1-9]\d*|-[1-9]\d*)$/.test(campaignId)) {
        throw new GoogleAdsCreationError(
            "Invalid Campaign resource name or account mismatch for proximity targeting.",
            400,
        );
    }

    const normalized = normalizeGoogleAdsProximityTargets(proximities);
    return normalized.map((target) => ({
        campaignCriterionOperation: {
            create: {
                campaign: campaignResourceName,
                proximity: {
                    address: target.address,
                    radius: target.radius,
                    radiusUnits: target.radiusUnits,
                },
            },
        },
    }));
}

// ==========================================
// BUILD GOOGLE ADS SEARCH CAMPAIGN OPERATION
// ==========================================

export function buildGoogleAdsSearchCampaignOperation(
    context: GoogleAdsCreationContext,
    input: BuildGoogleAdsSearchCampaignOperationInput,
    temporaryId: number,
): GoogleAdsBuiltOperation {
    // 1. Validate campaign name

    const campaignName = input.campaignName?.trim();

    if (!campaignName || campaignName.length > 255) {
        throw new GoogleAdsCreationError("A valid campaign name is required.", 400);
    }

    // 2. Validate budget resource name
    // Supports both existing and temporary budget resources.

    const budgetPrefix = `customers/${context.customerId}/campaignBudgets/`;

    const budgetResourceName = input.budgetResourceName?.trim();

    const budgetId = budgetResourceName?.startsWith(budgetPrefix)
        ? budgetResourceName.slice(budgetPrefix.length)
        : "";

    if (!/^(?:[1-9]\d*|-[1-9]\d*)$/.test(budgetId)) {
        throw new GoogleAdsCreationError(
            "Invalid budget resource name or account mismatch.",
            400,
        );
    }

    // 3. Validate Search bidding strategy

    const politicalStatus = validateGoogleEuPoliticalAdvertisingStatus(
        input.containsEuPoliticalAdvertising,
        "Google Search",
    );

    if (
        !input.networkSettings ||
        typeof input.networkSettings.targetSearchNetwork !== "boolean" ||
        typeof input.networkSettings.targetContentNetwork !== "boolean"
    ) {
        throw new GoogleAdsCreationError("Google Search network settings must explicitly declare Search Partners and Display expansion.", 400);
    }

    const startDate = normalizePmaxCampaignDate(input.startDate, "Search campaign start date", false);
    const endDate = normalizePmaxCampaignDate(input.endDate, "Search campaign end date", true);
    if (startDate && endDate && endDate.date <= startDate.date) {
        throw new GoogleAdsCreationError("Search campaign end date must be later than its start date.", 400);
    }

    const biddingStrategy = input.biddingStrategy?.trim().toUpperCase();

    const supportedStrategies =
        GOOGLE_ADS_CAMPAIGN_CONFIG.SEARCH.biddingStrategies;

    if (!biddingStrategy || !supportedStrategies.includes(biddingStrategy)) {
        throw new GoogleAdsCreationError(
            `Unsupported Search campaign bidding strategy: ${input.biddingStrategy}`,
            400,
        );
    }

    // 4. Build provider-specific bidding configuration

    const biddingConfig = buildBiddingConfig(
        biddingStrategy,
        input.biddingOptions ?? {},
        "SEARCH",
    );

    // 5. Generate temporary Campaign resource name

    const campaignResourceName = createGoogleAdsTemporaryResourceName(
        context,
        "campaigns",
        temporaryId,
    );

    // 6. Build Campaign operation

    const operation: GoogleAdsMutateOperation = {
        campaignOperation: {
            create: {
                resourceName: campaignResourceName,

                name: campaignName,

                advertisingChannelType: "SEARCH",

                status: "PAUSED",

                campaignBudget: budgetResourceName,

                containsEuPoliticalAdvertising: politicalStatus,

                networkSettings: {
                    targetGoogleSearch: true,
                    targetSearchNetwork: input.networkSettings.targetSearchNetwork,
                    targetContentNetwork: input.networkSettings.targetContentNetwork,
                },

                ...biddingConfig,
            },
        },
    };

    if (startDate) {
        operation.campaignOperation!.create!.startDateTime = startDate.dateTime;
    }
    if (endDate) {
        operation.campaignOperation!.create!.endDateTime = endDate.dateTime;
    }

    // 7. Return operation and temporary resource name

    return {
        operation,
        resourceName: campaignResourceName,
    };
}

// ==========================================
// BUILD GOOGLE ADS SEARCH AD GROUP OPERATION
// ==========================================

export function buildGoogleAdsSearchAdGroupOperation(
    context: GoogleAdsCreationContext,
    input: BuildGoogleAdsSearchAdGroupOperationInput,
    temporaryId: number,
): GoogleAdsBuiltOperation {
    // 1. Validate Ad Group name

    const name = input.name?.trim();

    if (!name || name.length > 255 || /[\0\r\n]/.test(name)) {
        throw new GoogleAdsCreationError(
            "Provide a valid Search Ad Group name.",
            400,
        );
    }

    // 2. Validate parent Campaign resource name
    // Supports both existing and temporary Campaign resources.

    const campaignPrefix = `customers/${context.customerId}/campaigns/`;

    const campaignId = input.campaignResourceName?.startsWith(campaignPrefix)
        ? input.campaignResourceName.slice(campaignPrefix.length)
        : "";

    if (!/^(?:[1-9]\d*|-[1-9]\d*)$/.test(campaignId)) {
        throw new GoogleAdsCreationError(
            "Invalid Campaign resource name or account mismatch.",
            400,
        );
    }

    // 3. Generate temporary Ad Group resource name

    const adGroupResourceName = createGoogleAdsTemporaryResourceName(
        context,
        "adGroups",
        temporaryId,
    );

    // 4. Build Search Ad Group configuration

    const adGroupPayload: Record<string, unknown> = {
        resourceName: adGroupResourceName,

        name,

        campaign: input.campaignResourceName,

        type: "SEARCH_STANDARD",

        status: "PAUSED",
    };

    // 5. Build Google Ads mutation operation

    const operation: GoogleAdsMutateOperation = {
        adGroupOperation: {
            create: adGroupPayload,
        },
    };

    // 6. Return operation and temporary resource name

    return {
        operation,
        resourceName: adGroupResourceName,
    };
}
// ==========================================
// DEMAND GEN VALIDATION HELPERS
// ==========================================

function validateGoogleAdsAssetReference(
    context: GoogleAdsCreationContext,
    resourceName: string,
    fieldName: string,
): string {
    const prefix = `customers/${context.customerId}/assets/`;

    const assetId = resourceName?.startsWith(prefix)
        ? resourceName.slice(prefix.length)
        : "";

    if (!/^\d+$/.test(assetId)) {
        throw new GoogleAdsCreationError(
            `Invalid ${fieldName} asset resource name or account mismatch.`,
            400,
        );
    }

    return resourceName;
}

function validateGoogleAdsAssetList(
    context: GoogleAdsCreationContext,
    resources: string[],
    fieldName: string,
    min: number,
    max: number,
): string[] {
    if (
        !Array.isArray(resources) ||
        resources.length < min ||
        resources.length > max
    ) {
        throw new GoogleAdsCreationError(
            `${fieldName} requires ${min}–${max} assets.`,
            400,
        );
    }

    return resources.map((resourceName) =>
        validateGoogleAdsAssetReference(context, resourceName, fieldName),
    );
}

function validateDemandGenTextList(
    values: string[],
    fieldName: string,
    min: number,
    max: number,
    maxLength: number,
): string[] {
    if (
        !Array.isArray(values) ||
        values.length < min ||
        values.length > max ||
        !values.every(
            (value) =>
                typeof value === "string" &&
                value.trim().length > 0 &&
                value.trim().length <= maxLength,
        )
    ) {
        throw new GoogleAdsCreationError(
            `${fieldName} requires ${min}–${max} entries, each up to ${maxLength} characters.`,
            400,
        );
    }

    return values.map((value) => value.trim());
}

function validateDemandGenFinalUrl(value: string): string {
    if (
        typeof value !== "string" ||
        value.trim().length === 0 ||
        value.trim().length > 2048
    ) {
        throw new GoogleAdsCreationError("A valid final URL is required.", 400);
    }

    try {
        const url = new URL(value.trim());

        if (!["http:", "https:"].includes(url.protocol)) {
            throw new Error("Invalid protocol");
        }

        return url.toString();
    } catch {
        throw new GoogleAdsCreationError(
            "Final URL must be a valid HTTP or HTTPS URL.",
            400,
        );
    }
}

function validateGoogleAdsAdGroupReference(
    context: GoogleAdsCreationContext,
    resourceName: string,
): string {
    const prefix = `customers/${context.customerId}/adGroups/`;

    const adGroupId = resourceName?.startsWith(prefix)
        ? resourceName.slice(prefix.length)
        : "";

    if (!/^\d+$/.test(adGroupId)) {
        throw new GoogleAdsCreationError(
            "Invalid Ad Group resource name or account mismatch.",
            400,
        );
    }

    return resourceName;
}

// ==========================================
// DEMAND GEN AD MUTATION HELPER
// ==========================================

async function createDemandGenAd(
    context: GoogleAdsCreationContext,
    input: CreateDemandGenAdInput,
): Promise<GoogleAdsCreatedResource> {
    const adGroupResourceName = validateGoogleAdsAdGroupReference(
        context,
        input.adGroupResourceName,
    );

    const finalUrl = validateDemandGenFinalUrl(input.finalUrl);

    const ad: Record<string, unknown> = {
        finalUrls: [finalUrl],
        [input.adField]: input.adConfiguration,
    };

    if (input.adName) {
        ad[`name`] = input.adName.trim();
    }

    const googleResponse = await googleAdsMutate(context, "adGroupAds:mutate", {
        operations: [
            {
                create: {
                    adGroup: adGroupResourceName,
                    status: "PAUSED",
                    ad,
                },
            },
        ],
        validateOnly: input.validateOnly,
    });

    const resourceName = googleResponse.results?.[0]?.resourceName ?? null;

    if (!input.validateOnly && !resourceName) {
        throw new GoogleAdsCreationError(
            "Google Ads did not return the Demand Gen Ad resource name.",
            502,
            googleResponse,
        );
    }

    return {
        resourceName,
        resourceId: resourceName?.split("/").at(-1) ?? null,
        validateOnly: input.validateOnly,
        googleResponse,
    };
}

export async function createGoogleAdsDemandGenMultiAssetAd(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsDemandGenMultiAssetAdInput,
): Promise<GoogleAdsCreatedResource> {
    // 1. Validate business name

    const businessName = input.businessName?.trim();

    if (!businessName || businessName.length > 25) {
        throw new GoogleAdsCreationError(
            "Business name is required and must not exceed 25 characters.",
            400,
        );
    }

    // 2. Validate text assets

    const headlines = validateDemandGenTextList(
        input.headlines,
        "Demand Gen headlines",
        1,
        5,
        30,
    );

    const descriptions = validateDemandGenTextList(
        input.descriptions,
        "Demand Gen descriptions",
        1,
        5,
        90,
    );

    // 3. Validate marketing images

    const marketingImages = validateGoogleAdsAssetList(
        context,
        input.marketingImageAssetResourceNames ?? [],
        "Marketing images",
        0,
        20,
    );

    const squareImages = validateGoogleAdsAssetList(
        context,
        input.squareMarketingImageAssetResourceNames ?? [],
        "Square marketing images",
        0,
        20,
    );

    const portraitImages = validateGoogleAdsAssetList(
        context,
        input.portraitMarketingImageAssetResourceNames ?? [],
        "Portrait marketing images",
        0,
        20,
    );

    const tallPortraitImages = validateGoogleAdsAssetList(
        context,
        input.tallPortraitMarketingImageAssetResourceNames ?? [],
        "Tall portrait marketing images",
        0,
        20,
    );

    const totalMarketingImages =
        marketingImages.length +
        squareImages.length +
        portraitImages.length +
        tallPortraitImages.length;

    if (marketingImages.length === 0 && squareImages.length === 0) {
        throw new GoogleAdsCreationError(
            "At least one landscape or square marketing image is required.",
            400,
        );
    }

    if (totalMarketingImages > 20) {
        throw new GoogleAdsCreationError(
            "A maximum of 20 combined marketing images is supported.",
            400,
        );
    }

    // 4. Validate mutation mode before applying mode-specific asset requirements.

    const validateOnly = resolveAssetValidateOnly(input);

    // Live creation requires a provider-owned logo. Validate-only preflight may omit it.

    const logoImages = validateGoogleAdsAssetList(
        context,
        input.logoAssetResourceNames ?? [],
        "Logo images",
        validateOnly ? 0 : 1,
        5,
    );

    // 5. Validate optional classic display images

    const classicDisplayImages = validateGoogleAdsAssetList(
        context,
        input.classicDisplayImageAssetResourceNames ?? [],
        "Classic display images",
        0,
        20,
    );

    // 6. Validate optional CTA

    const callToActionText = input.callToActionText?.trim();

    if (callToActionText && callToActionText.length > 30) {
        throw new GoogleAdsCreationError(
            "Call to action text must not exceed 30 characters.",
            400,
        );
    }

    // 7. Prepare API configuration

    const adConfiguration: Record<string, unknown> = {
        businessName,

        headlines: headlines.map((text) => ({ text })),

        descriptions: descriptions.map((text) => ({ text })),

        marketingImages: marketingImages.map((asset) => ({
            asset,
        })),

        squareMarketingImages: squareImages.map((asset) => ({
            asset,
        })),

        portraitMarketingImages: portraitImages.map((asset) => ({
            asset,
        })),

        tallPortraitMarketingImages: tallPortraitImages.map((asset) => ({
            asset,
        })),

    };

    if (logoImages.length > 0) {
        adConfiguration.logoImages = logoImages.map((asset) => ({ asset }));
    }

    if (classicDisplayImages.length > 0) {
        adConfiguration[`classicDisplayImages`] = classicDisplayImages.map(
            (asset) => ({ asset }),
        );
    }

    if (callToActionText) {
        adConfiguration[`callToActionText`] = callToActionText;
    }

    // 9. Create Demand Gen Multi Asset Ad

    return createDemandGenAd(context, {
        adGroupResourceName: input.adGroupResourceName,
        finalUrl: input.finalUrl,
        adName: input.adName,
        adField: "demandGenMultiAssetAd",
        adConfiguration,
        validateOnly,
    });
}
// ============
// ==============================
// ASSET MUTATION VALIDATION
// ==========================================

function resolveAssetValidateOnly(input: {
    validateOnly?: boolean;
    confirm?: boolean;
}): boolean {
    const validateOnly = input.validateOnly !== false;

    if (!validateOnly && input.confirm !== true) {
        throw new GoogleAdsCreationError(
            "Live asset creation requires validateOnly:false and confirm:true.",
            400,
        );
    }

    return validateOnly;
}

export async function createGoogleAdsDemandGenCarouselAd(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsDemandGenCarouselAdInput,
): Promise<GoogleAdsCreatedResource> {
    // 1. Validate business name

    const businessName = input.businessName?.trim();

    if (!businessName || businessName.length > 25) {
        throw new GoogleAdsCreationError(
            "Business name is required and must not exceed 25 characters.",
            400,
        );
    }

    // 2. Validate ad headline

    const headline = input.headline?.trim();

    if (!headline || headline.length > 40) {
        throw new GoogleAdsCreationError(
            "Carousel headline is required and must not exceed 40 characters.",
            400,
        );
    }

    // 3. Validate description

    const description = input.description?.trim();

    if (!description || description.length > 40) {
        throw new GoogleAdsCreationError(
            "Carousel description is required and must not exceed 40 characters.",
            400,
        );
    }

    // 4. Validate mutation mode before applying mode-specific asset requirements.

    const validateOnly = resolveAssetValidateOnly(input);

    // Live creation requires a provider-owned logo and 2–10 cards.
    // Validate-only preflight may omit both so the rest of the draft can be checked.

    const logoResourceName = input.logoAssetResourceName?.trim();
    const logoImage = logoResourceName
        ? validateGoogleAdsAssetReference(context, logoResourceName, "Carousel logo")
        : null;

    if (!validateOnly && !logoImage) {
        throw new GoogleAdsCreationError(
            "Live Demand Gen carousel creation requires a provider-owned logo asset.",
            400,
        );
    }

    const carouselCards = validateGoogleAdsAssetList(
        context,
        input.carouselCardAssetResourceNames ?? [],
        "Carousel cards",
        validateOnly ? 0 : 2,
        10,
    );
    if (validateOnly && carouselCards.length === 1) {
        throw new GoogleAdsCreationError(
            "Demand Gen carousel preflight may omit cards or include 2–10 cards; a single card is not a valid carousel.",
            400,
        );
    }

    // 7. Prepare carousel configuration

    const adConfiguration: any = {
        businessName,

        ...(logoImage ? { logoImage: { asset: logoImage } } : {}),

        headline: {
            text: headline,
        },

        description: {
            text: description,
        },

        carouselCards: carouselCards.map((asset) => ({
            asset,
        })),
    };

    if (input.callToActionText?.trim()) {
        adConfiguration[`callToActionText`] = input.callToActionText.trim();
    }

    // 8. Create Demand Gen Carousel Ad

    return createDemandGenAd(context, {
        adGroupResourceName: input.adGroupResourceName,
        finalUrl: input.finalUrl,
        adName: input.adName,
        adField: "demandGenCarouselAd",
        adConfiguration,
        validateOnly,
    });
}
export async function createGoogleAdsDemandGenCarouselCardAsset(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsDemandGenCarouselCardInput,
): Promise<GoogleAdsCreatedResource> {
    // 1. Validate headline

    const headline = input.headline?.trim();

    if (!headline || headline.length > 40) {
        throw new GoogleAdsCreationError(
            "Carousel card headline is required and must not exceed 40 characters.",
            400,
        );
    }

    // 2. Validate images

    const marketingImage = input.marketingImageAssetResourceName
        ? validateGoogleAdsAssetReference(
            context,
            input[`marketingImageAssetResourceName`],
            "Carousel marketing image",
        )
        : undefined;

    const squareImage = input[`squareMarketingImageAssetResourceName`]
        ? validateGoogleAdsAssetReference(
            context,
            input.squareMarketingImageAssetResourceName,
            "Carousel square image",
        )
        : undefined;

    const portraitImage = input.portraitMarketingImageAssetResourceName
        ? validateGoogleAdsAssetReference(
            context,
            input.portraitMarketingImageAssetResourceName,
            "Carousel portrait image",
        )
        : undefined;

    if (!marketingImage && !squareImage) {
        throw new GoogleAdsCreationError(
            "Each carousel card requires a landscape or square marketing image.",
            400,
        );
    }

    // 3. Validate optional CTA

    const callToActionText = input.callToActionText?.trim();

    // 4. Validate mutation mode

    const validateOnly = resolveAssetValidateOnly(input);

    // 5. Prepare specialized card asset

    const cardConfiguration: Record<string, string> = {
        headline,
    };

    if (marketingImage) {
        cardConfiguration[`marketingImageAsset`] = marketingImage;
    }

    if (squareImage) {
        cardConfiguration[`squareMarketingImageAsset`] = squareImage;
    }

    if (portraitImage) {
        cardConfiguration[`portraitMarketingImageAsset`] = portraitImage;
    }

    if (callToActionText) {
        cardConfiguration[`callToActionText`] = callToActionText;
    }

    // 6. Create Demand Gen Carousel Card Asset

    const googleResponse = await googleAdsMutate(context, "assets:mutate", {
        operations: [
            {
                create: {
                    name: createUniqueAssetName(headline),

                    demandGenCarouselCardAsset: cardConfiguration,
                },
            },
        ],
        validateOnly,
    });

    const resourceName = googleResponse.results?.[0]?.resourceName ?? null;

    if (!validateOnly && !resourceName) {
        throw new GoogleAdsCreationError(
            "Google Ads did not return the Carousel Card Asset resource name.",
            502,
            googleResponse,
        );
    }

    return {
        resourceName,
        resourceId: resourceName?.split("/").at(-1) ?? null,
        validateOnly,
        googleResponse,
    };
}

const GOOGLE_ADS_TEXT_LIMITS: Record<string, number> = {
    HEADLINE: 30,
    LONG_HEADLINE: 90,
    DESCRIPTION: 90,
    BUSINESS_NAME: 25,
};

export async function createGoogleAdsTextAsset(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsTextAssetInput,
): Promise<GoogleAdsCreatedResource> {
    const text = input.text?.trim();
    const maxLength = GOOGLE_ADS_TEXT_LIMITS[input.fieldType];

    if (!maxLength || !text || text.length > maxLength) {
        throw new GoogleAdsCreationError(
            `Invalid ${input.fieldType} text. Maximum length is ${maxLength ?? "unsupported"}.`,
            400,
        );
    }

    const validateOnly = resolveAssetValidateOnly(input);

    const googleResponse = await googleAdsMutate(context, "assets:mutate", {
        operations: [
            {
                create: {
                    name: createUniqueAssetName(input.name || text),
                    textAsset: { text },
                },
            },
        ],
        validateOnly,
    });

    const resourceName = googleResponse.results?.[0]?.resourceName ?? null;

    if (!validateOnly && !resourceName) {
        throw new GoogleAdsCreationError(
            "Google Ads did not return the Text Asset resource name.",
            502,
            googleResponse,
        );
    }

    return {
        resourceName,
        resourceId: resourceName?.split("/").at(-1) ?? null,
        validateOnly,
        googleResponse,
    };
}

// ==========================================
// STANDARD PERFORMANCE MAX CAMPAIGN FLOW
// ==========================================

const GOOGLE_ADS_PMAX_CALL_TO_ACTIONS = [
    "APPLY_NOW",
    "BOOK_NOW",
    "CONTACT_US",
    "DOWNLOAD",
    "GET_QUOTE",
    "LEARN_MORE",
    "SHOP_NOW",
    "SIGN_UP",
    "SUBSCRIBE",
] as const;

function normalizePmaxCampaignDate(
    value: string | undefined,
    fieldName: string,
    endOfDay: boolean,
): { date: string; dateTime: string } | null {
    if (value === undefined || value === null || value === "") {
        return null;
    }

    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new GoogleAdsCreationError(
            `${fieldName} must use YYYY-MM-DD format.`,
            400,
        );
    }

    const [year, month, day] = value.split("-").map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));

    if (
        parsed.getUTCFullYear() !== year ||
        parsed.getUTCMonth() !== month - 1 ||
        parsed.getUTCDate() !== day
    ) {
        throw new GoogleAdsCreationError(`${fieldName} is not a valid date.`, 400);
    }

    return {
        date: value,
        dateTime: `${value} ${endOfDay ? "23:59:59" : "00:00:00"}`,
    };
}

function buildGoogleAdsPerformanceMaxAssetAutomationSettings(
    settings: CreateGoogleAdsPerformanceMaxCampaignFlowInput["campaign"]["assetAutomation"],
): Record<string, unknown>[] {
    if (!settings) {
        return [];
    }

    const result: Record<string, unknown>[] = [];
    const addStatus = (type: string, enabled: boolean) => {
        result.push({
            assetAutomationType: type,
            assetAutomationStatus: enabled ? "OPTED_IN" : "OPTED_OUT",
        });
    };

    const finalUrlExpansionEnabled = settings.finalUrlExpansionEnabled;
    const textCustomizationEnabled = settings.textAssetCustomizationEnabled;

    if (
        finalUrlExpansionEnabled === true &&
        textCustomizationEnabled === false
    ) {
        throw new GoogleAdsCreationError(
            "Text asset customization cannot be disabled while Final URL expansion is enabled.",
            400,
        );
    }

    if (finalUrlExpansionEnabled !== undefined) {
        addStatus(
            "FINAL_URL_EXPANSION_TEXT_ASSET_AUTOMATION",
            finalUrlExpansionEnabled,
        );
    }

    if (finalUrlExpansionEnabled === true) {
        // Google requires text automation to remain enabled while URL expansion is on.
        addStatus("TEXT_ASSET_AUTOMATION", true);
    } else if (textCustomizationEnabled !== undefined) {
        addStatus("TEXT_ASSET_AUTOMATION", textCustomizationEnabled);
    }

    if (settings.generateEnhancedYoutubeVideos !== undefined) {
        addStatus(
            "GENERATE_ENHANCED_YOUTUBE_VIDEOS",
            settings.generateEnhancedYoutubeVideos,
        );
    }

    if (settings.generateImageEnhancement !== undefined) {
        addStatus(
            "GENERATE_IMAGE_ENHANCEMENT",
            settings.generateImageEnhancement,
        );
    }

    const crawlSources = settings.automatedVideoCrawlSources ?? [];

    if (settings.automatedVideoCrawlEnabled === true) {
        if (crawlSources.length === 0) {
            throw new GoogleAdsCreationError(
                "Automated video crawl requires at least one approved source URL.",
                400,
            );
        }

        if (settings.automatedVideoCrawlRightsConfirmed !== true) {
            throw new GoogleAdsCreationError(
                "Confirm that you own or have permission to use every approved video source before enabling automated video crawl.",
                400,
            );
        }

        if (crawlSources.length > 20) {
            throw new GoogleAdsCreationError(
                "Automated video crawl supports at most 20 source URLs in this flow.",
                400,
            );
        }

        const seenSources = new Set<string>();
        const automatedVideoCrawlInfos = crawlSources.map((source) => {
            let url: URL;

            try {
                url = new URL(source.url);
            } catch {
                throw new GoogleAdsCreationError(
                    `Invalid automated video crawl source URL: ${source.url}`,
                    400,
                );
            }

            if (![
                "http:",
                "https:",
            ].includes(url.protocol)) {
                throw new GoogleAdsCreationError(
                    "Automated video crawl source URLs must use HTTP or HTTPS.",
                    400,
                );
            }

            if (!["LANDING_PAGE", "SOCIAL", "YOUTUBE"].includes(source.sourcePlatform)) {
                throw new GoogleAdsCreationError(
                    `Unsupported automated video crawl source platform: ${source.sourcePlatform}`,
                    400,
                );
            }

            const normalizedUrl = url.toString();
            const identity = `${source.sourcePlatform}:${normalizedUrl.toLowerCase()}`;

            if (seenSources.has(identity)) {
                throw new GoogleAdsCreationError(
                    `Duplicate automated video crawl source: ${normalizedUrl}`,
                    400,
                );
            }

            seenSources.add(identity);

            return {
                url: normalizedUrl,
                sourcePlatform: source.sourcePlatform,
                enabled: true,
            };
        });

        result.push({
            assetAutomationType: "AUTOMATED_VIDEO_CRAWL",
            assetAutomationStatus: "OPTED_IN",
            automatedVideoCrawlSetting: {
                automatedVideoCrawlInfos,
            },
        });
    } else if (settings.automatedVideoCrawlEnabled === false) {
        if (crawlSources.length > 0) {
            throw new GoogleAdsCreationError(
                "Remove automated video crawl source URLs when the feature is disabled.",
                400,
            );
        }

        addStatus("AUTOMATED_VIDEO_CRAWL", false);
    } else if (crawlSources.length > 0 || settings.automatedVideoCrawlRightsConfirmed) {
        throw new GoogleAdsCreationError(
            "Set automatedVideoCrawlEnabled:true to submit approved video crawl sources.",
            400,
        );
    }

    return result;
}

export async function createGoogleAdsPerformanceMaxCampaignFlow(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsPerformanceMaxCampaignFlowInput,
): Promise<GoogleAdsPerformanceMaxCampaignFlowResult> {
    // 1. Validate the execution mode.
    const validateOnly = input.validateOnly !== false;

    if (!validateOnly && input.confirm !== true) {
        throw new GoogleAdsCreationError(
            "Live Performance Max creation requires validateOnly:false and confirm:true.",
            400,
        );
    }

    // 2. Validate campaign and budget basics.
    const campaignName = input.campaign?.name?.trim();
    const budgetName = input.budget?.name?.trim();

    if (!campaignName || campaignName.length > 255 || /[\0\r\n]/.test(campaignName)) {
        throw new GoogleAdsCreationError("A valid Performance Max campaign name is required.", 400);
    }

    if (!budgetName || budgetName.length > 255) {
        throw new GoogleAdsCreationError("A valid Performance Max budget name is required.", 400);
    }

    if (!Number.isFinite(input.budget.amount) || input.budget.amount <= 0) {
        throw new GoogleAdsCreationError("Performance Max budget amount must be greater than zero.", 400);
    }

    const budgetAmountMicros = Math.round(input.budget.amount * 1_000_000);

    if (!Number.isSafeInteger(budgetAmountMicros) || budgetAmountMicros <= 0) {
        throw new GoogleAdsCreationError("Performance Max budget amount is outside the supported range.", 400);
    }

    const budgetPeriod = input.budget.period ?? "DAILY";

    if (!["DAILY", "CUSTOM_PERIOD"].includes(budgetPeriod)) {
        throw new GoogleAdsCreationError("Unsupported Performance Max budget period.", 400);
    }

    const startDate = normalizePmaxCampaignDate(
        input.campaign.startDate,
        "Campaign start date",
        false,
    );
    const endDate = normalizePmaxCampaignDate(
        input.campaign.endDate,
        "Campaign end date",
        true,
    );

    if (startDate && endDate && endDate.date <= startDate.date) {
        throw new GoogleAdsCreationError(
            "Campaign end date must be later than the start date.",
            400,
        );
    }

    if (budgetPeriod === "CUSTOM_PERIOD" && (!startDate || !endDate)) {
        throw new GoogleAdsCreationError(
            "A campaign total budget requires both start and end dates.",
            400,
        );
    }

    // 3. Validate the supported PMax bidding strategy.
    const biddingStrategy = input.campaign.biddingStrategy;

    if (![
        "MAXIMIZE_CONVERSIONS",
        "MAXIMIZE_CONVERSION_VALUE",
    ].includes(biddingStrategy)) {
        throw new GoogleAdsCreationError(
            "Standard Performance Max supports MAXIMIZE_CONVERSIONS or MAXIMIZE_CONVERSION_VALUE only.",
            400,
        );
    }

    const biddingConfig = buildBiddingConfig(
        biddingStrategy,
        input.campaign.biddingOptions ?? {},
        "PERFORMANCE_MAX",
    );

    // 4. Validate brand settings and account-owned brand assets.
    const branding = input.campaign.branding;
    const businessName = branding?.businessName?.trim();

    if (!businessName || businessName.length > 25) {
        throw new GoogleAdsCreationError(
            "Performance Max business name is required and must not exceed 25 characters.",
            400,
        );
    }

    const brandGuidelinesEnabled = input.campaign.brandGuidelinesEnabled !== false;

    if (
        input.campaign.brandGuidelinesEnabled !== undefined &&
        typeof input.campaign.brandGuidelinesEnabled !== "boolean"
    ) {
        throw new GoogleAdsCreationError("brandGuidelinesEnabled must be a boolean.", 400);
    }

    const logoAssetResourceNames = validateGoogleAdsAssetList(
        context,
        branding.logoAssetResourceNames,
        "Performance Max logo",
        1,
        5,
    );

    const landscapeLogoAssetResourceNames = validateGoogleAdsAssetList(
        context,
        branding.landscapeLogoAssetResourceNames ?? [],
        "Performance Max landscape logo",
        0,
        brandGuidelinesEnabled ? 4 : 20,
    );

    if (
        brandGuidelinesEnabled &&
        logoAssetResourceNames.length + landscapeLogoAssetResourceNames.length > 5
    ) {
        throw new GoogleAdsCreationError(
            "With brand guidelines enabled, use at most five combined LOGO and LANDSCAPE_LOGO assets.",
            400,
        );
    }

    const mainColor = branding.mainColor?.trim();
    const accentColor = branding.accentColor?.trim();

    if (Boolean(mainColor) !== Boolean(accentColor)) {
        throw new GoogleAdsCreationError(
            "Provide both mainColor and accentColor, or leave both empty.",
            400,
        );
    }

    if (
        (mainColor && !/^#[0-9a-fA-F]{6}$/.test(mainColor)) ||
        (accentColor && !/^#[0-9a-fA-F]{6}$/.test(accentColor))
    ) {
        throw new GoogleAdsCreationError(
            "Brand colors must be six-digit hexadecimal values such as #112233.",
            400,
        );
    }

    if (!brandGuidelinesEnabled && (mainColor || accentColor || branding.predefinedFontFamily)) {
        throw new GoogleAdsCreationError(
            "Brand colors and font can only be configured when brand guidelines are enabled.",
            400,
        );
    }

    const supportedFonts = [
        "Open Sans",
        "Roboto",
        "Montserrat",
        "Poppins",
        "Lato",
        "Oswald",
        "Playfair Display",
        "Roboto Slab",
    ];

    if (
        branding.predefinedFontFamily &&
        !supportedFonts.includes(branding.predefinedFontFamily)
    ) {
        throw new GoogleAdsCreationError("Unsupported Performance Max brand font.", 400);
    }

    // 5. Validate campaign-level automation settings.
    const assetAutomationSettings = buildGoogleAdsPerformanceMaxAssetAutomationSettings(
        input.campaign.assetAutomation,
    );

    // 6. Validate asset groups, their creative text, media, and signals.
    if (
        !Array.isArray(input.assetGroups) ||
        input.assetGroups.length === 0 ||
        input.assetGroups.length > 100
    ) {
        throw new GoogleAdsCreationError(
            "Provide between 1 and 100 Standard Performance Max asset groups.",
            400,
        );
    }

    const seenAssetGroupNames = new Set<string>();
    const validatedGroups = input.assetGroups.map((group, index) => {
        const name = group?.name?.trim();

        if (!name || name.length > 128 || /[\0\r\n]/.test(name)) {
            throw new GoogleAdsCreationError(
                `Asset Group ${index + 1} must have a valid name of at most 128 characters.`,
                400,
            );
        }

        const nameIdentity = name.toLowerCase();

        if (seenAssetGroupNames.has(nameIdentity)) {
            throw new GoogleAdsCreationError(`Duplicate Asset Group name: ${name}`, 400);
        }

        seenAssetGroupNames.add(nameIdentity);

        if (!Array.isArray(group.finalUrls) || group.finalUrls.length === 0 || group.finalUrls.length > 20) {
            throw new GoogleAdsCreationError(
                `Asset Group "${name}" requires between 1 and 20 final URLs.`,
                400,
            );
        }

        const finalUrls = group.finalUrls.map((url) => validateDemandGenFinalUrl(url));
        const uniqueFinalUrls = [...new Set(finalUrls)];

        if (uniqueFinalUrls.length !== finalUrls.length) {
            throw new GoogleAdsCreationError(`Asset Group "${name}" contains duplicate final URLs.`, 400);
        }

        const headlines = validateDemandGenTextList(
            fixAdTextList(group.headlines, 30, 15),
            `Asset Group "${name}" headlines`,
            3,
            15,
            30,
        );
        const longHeadlines = validateDemandGenTextList(
            fixAdTextList(group.longHeadlines, 90, 5),
            `Asset Group "${name}" long headlines`,
            1,
            5,
            90,
        );
        const descriptions = validateDemandGenTextList(
            fixAdTextList(group.descriptions, 90, 5),
            `Asset Group "${name}" descriptions`,
            2,
            5,
            90,
        );

        if (!descriptions.some((description) => description.length <= 60)) {
            throw new GoogleAdsCreationError(
                `Asset Group "${name}" must include at least one description of 60 characters or fewer.`,
                400,
            );
        }

        if (!Array.isArray(group.mediaAssets)) {
            throw new GoogleAdsCreationError(`Asset Group "${name}" media assets are required.`, 400);
        }

        const allowedMediaTypes: PerformanceMaxAssetFieldType[] = [
            "MARKETING_IMAGE",
            "SQUARE_MARKETING_IMAGE",
            "PORTRAIT_MARKETING_IMAGE",
            "YOUTUBE_VIDEO",
        ];
        const mediaCounts: Record<string, number> = {};
        const seenMedia = new Set<string>();

        const mediaAssets = group.mediaAssets.map((asset) => {
            if (!asset || !allowedMediaTypes.includes(asset.fieldType)) {
                throw new GoogleAdsCreationError(
                    `Asset Group "${name}" contains an unsupported media field type. Use MARKETING_IMAGE, SQUARE_MARKETING_IMAGE, PORTRAIT_MARKETING_IMAGE, or YOUTUBE_VIDEO.`,
                    400,
                );
            }

            const assetResourceName = validateGoogleAdsAssetReference(
                context,
                asset.assetResourceName,
                `Asset Group "${name}" ${asset.fieldType}`,
            );
            const identity = `${assetResourceName}:${asset.fieldType}`;

            if (seenMedia.has(identity)) {
                throw new GoogleAdsCreationError(
                    `Asset Group "${name}" contains a duplicate ${asset.fieldType} asset.`,
                    400,
                );
            }

            seenMedia.add(identity);
            mediaCounts[asset.fieldType] = (mediaCounts[asset.fieldType] ?? 0) + 1;

            return {
                assetResourceName,
                fieldType: asset.fieldType,
            };
        });

        const mediaRequirements: Record<string, { min: number; max: number }> = {
            MARKETING_IMAGE: { min: 1, max: 20 },
            SQUARE_MARKETING_IMAGE: { min: 1, max: 20 },
            PORTRAIT_MARKETING_IMAGE: { min: 0, max: 20 },
            YOUTUBE_VIDEO: { min: 0, max: 15 },
        };

        for (const [fieldType, requirement] of Object.entries(mediaRequirements)) {
            const count = mediaCounts[fieldType] ?? 0;

            if (count < requirement.min || count > requirement.max) {
                throw new GoogleAdsCreationError(
                    `Asset Group "${name}" requires ${requirement.min}–${requirement.max} ${fieldType} assets. Received ${count}.`,
                    400,
                );
            }
        }

        if (
            group.callToAction !== undefined &&
            !GOOGLE_ADS_PMAX_CALL_TO_ACTIONS.includes(group.callToAction as (typeof GOOGLE_ADS_PMAX_CALL_TO_ACTIONS)[number])
        ) {
            throw new GoogleAdsCreationError(
                `Unsupported Performance Max call to action: ${group.callToAction}`,
                400,
            );
        }

        const searchThemes = group.searchThemes ?? [];

        if (!Array.isArray(searchThemes) || searchThemes.length > 25) {
            throw new GoogleAdsCreationError(
                `Asset Group "${name}" supports at most 25 search themes.`,
                400,
            );
        }

        const seenSearchThemes = new Set<string>();
        const normalizedSearchThemes = searchThemes.map((theme) => {
            const text = theme?.trim();

            if (!text || text.length > 80 || text.split(/\s+/).length > 10) {
                throw new GoogleAdsCreationError(
                    `Each search theme for Asset Group "${name}" must be 1–80 characters and no more than 10 words.`,
                    400,
                );
            }

            const identity = text.toLowerCase();

            if (seenSearchThemes.has(identity)) {
                throw new GoogleAdsCreationError(
                    `Asset Group "${name}" contains duplicate search theme "${text}".`,
                    400,
                );
            }

            seenSearchThemes.add(identity);
            return text;
        });

        const audienceSignals = group.audienceSignals ?? [];

        if (!Array.isArray(audienceSignals) || audienceSignals.length > 50) {
            throw new GoogleAdsCreationError(
                `Asset Group "${name}" supports at most 50 audience signals in this flow.`,
                400,
            );
        }

        const seenAudiences = new Set<string>();
        const normalizedAudienceSignals = audienceSignals.map((signal) => {
            const resourceName = signal?.audienceResourceName?.trim();

            if (!new RegExp(`^customers/${context.customerId}/audiences/\\d+$`).test(resourceName)) {
                throw new GoogleAdsCreationError(
                    `Invalid audience resource name or account mismatch: ${resourceName}`,
                    400,
                );
            }

            if (seenAudiences.has(resourceName)) {
                throw new GoogleAdsCreationError(
                    `Asset Group "${name}" contains a duplicate audience signal.`,
                    400,
                );
            }

            seenAudiences.add(resourceName);
            return resourceName;
        });

        return {
            name,
            finalUrls: uniqueFinalUrls,
            headlines,
            longHeadlines,
            descriptions,
            mediaAssets,
            searchThemes: normalizedSearchThemes,
            audienceSignals: normalizedAudienceSignals,
            callToAction: group.callToAction,
        };
    });

    // 7. Validate campaign-level targeting and exclusions.
    const locations = input.locations ?? [];

    if (!Array.isArray(locations) || locations.length > 1000) {
        throw new GoogleAdsCreationError("Provide no more than 1000 location targets.", 400);
    }

    const proximities = normalizeGoogleAdsProximityTargets(input.proximities);
    if (locations.length + proximities.length > 1000) {
        throw new GoogleAdsCreationError(
            "Provide no more than 1000 combined Google Ads location and proximity targets.",
            400,
        );
    }

    const seenLocations = new Set<string>();
    const normalizedLocations = locations.map((location) => {
        const resourceName = location?.geoTargetConstantResourceName?.trim();

        if (!/^geoTargetConstants\/\d+$/.test(resourceName)) {
            throw new GoogleAdsCreationError(
                `Invalid Google Ads location resource: ${resourceName}`,
                400,
            );
        }

        if (seenLocations.has(resourceName)) {
            throw new GoogleAdsCreationError(`Duplicate Google Ads location: ${resourceName}`, 400);
        }

        if (location.negative !== undefined && typeof location.negative !== "boolean") {
            throw new GoogleAdsCreationError("Location negative must be a boolean.", 400);
        }

        seenLocations.add(resourceName);
        return {
            resourceName,
            negative: location.negative === true,
        };
    });

    const languages = input.languages ?? [];

    if (!Array.isArray(languages) || languages.length > 1000) {
        throw new GoogleAdsCreationError("Provide no more than 1000 language targets.", 400);
    }

    const seenLanguages = new Set<string>();
    const normalizedLanguages = languages.map((language) => {
        const resourceName = language?.languageConstantResourceName?.trim();

        if (!/^languageConstants\/\d+$/.test(resourceName)) {
            throw new GoogleAdsCreationError(
                `Invalid Google Ads language resource: ${resourceName}`,
                400,
            );
        }

        if (seenLanguages.has(resourceName)) {
            throw new GoogleAdsCreationError(`Duplicate Google Ads language: ${resourceName}`, 400);
        }

        seenLanguages.add(resourceName);
        return resourceName;
    });

    const negativeKeywords = input.negativeKeywords?.length
        ? validateGoogleAdsKeywords(input.negativeKeywords)
        : [];

    const urlExclusionsInput = input.urlExclusions ?? [];

    if (!Array.isArray(urlExclusionsInput) || urlExclusionsInput.length > 1000) {
        throw new GoogleAdsCreationError(
            "Provide no more than 1000 Performance Max URL exclusions.",
            400,
        );
    }

    const seenUrlExclusions = new Set<string>();
    const urlExclusions = urlExclusionsInput.map((item) => {
        const value = item?.value?.trim();
        const matchType = item?.matchType;

        if (!value || value.length > 2048 || /[\r\n\0]/.test(value)) {
            throw new GoogleAdsCreationError(
                "Each Performance Max URL exclusion must contain 1–2048 valid characters.",
                400,
            );
        }

        if (matchType !== "EXACT" && matchType !== "CONTAINS") {
            throw new GoogleAdsCreationError(
                `Unsupported URL exclusion match type: ${String(matchType)}. Use EXACT or CONTAINS.`,
                400,
            );
        }

        if (matchType === "EXACT") {
            let url: URL;

            try {
                url = new URL(value);
            } catch {
                throw new GoogleAdsCreationError(
                    `Exact URL exclusion must be a complete HTTP or HTTPS URL: ${value}`,
                    400,
                );
            }

            if (!["http:", "https:"].includes(url.protocol)) {
                throw new GoogleAdsCreationError(
                    "Exact URL exclusions must use HTTP or HTTPS.",
                    400,
                );
            }
        }

        const identity = `${matchType}:${value.toLowerCase()}`;

        if (seenUrlExclusions.has(identity)) {
            throw new GoogleAdsCreationError(
                `Duplicate Performance Max URL exclusion: ${value}`,
                400,
            );
        }

        seenUrlExclusions.add(identity);
        return { value, matchType };
    });

    // 8. Allocate temporary resource names.
    const budgetResourceName = createGoogleAdsTemporaryResourceName(
        context,
        "campaignBudgets",
        -1,
    );
    const campaignResourceName = createGoogleAdsTemporaryResourceName(
        context,
        "campaigns",
        -2,
    );
    const assetGroupResourceNames = validatedGroups.map((_, index) =>
        createGoogleAdsTemporaryResourceName(context, "assetGroups", -3 - index),
    );

    let temporaryAssetId = -100;
    const nextTemporaryAssetResourceName = () =>
        createGoogleAdsTemporaryResourceName(context, "assets", temporaryAssetId--);

    // 9. Build operation arrays in Google's required dependency order.
    const operations: GoogleAdsMutateOperation[] = [];
    const operationIndexes = {
        budget: -1,
        campaign: -1,
        assets: [] as number[],
        campaignAssets: [] as number[],
        assetGroups: [] as number[],
        assetGroupAssets: validatedGroups.map(() => [] as number[]),
        assetGroupSignals: validatedGroups.map(() => [] as number[]),
        locations: [] as number[],
        proximities: [] as number[],
        languages: [] as number[],
        negativeKeywords: [] as number[],
        urlExclusions: [] as number[],
    };

    // Campaign Budget must precede the Campaign that references it.
    const budgetPayload: Record<string, unknown> = {
        resourceName: budgetResourceName,
        name: budgetName,
        deliveryMethod: "STANDARD",
        explicitlyShared: false,
        period: budgetPeriod,
    };

    if (budgetPeriod === "CUSTOM_PERIOD") {
        budgetPayload.totalAmountMicros = String(budgetAmountMicros);
    } else {
        budgetPayload.amountMicros = String(budgetAmountMicros);
    }

    operationIndexes.budget = operations.length;
    operations.push({
        campaignBudgetOperation: {
            create: budgetPayload,
        },
    });

    // All new Assets must be created before their CampaignAsset/AssetGroupAsset links.
    const businessNameAssetResourceName = nextTemporaryAssetResourceName();
    operationIndexes.assets.push(operations.length);
    operations.push({
        assetOperation: {
            create: {
                resourceName: businessNameAssetResourceName,
                name: createUniqueAssetName(`${campaignName} Business Name`),
                textAsset: {
                    text: businessName,
                },
            },
        },
    });

    const groupAssetResources = validatedGroups.map(() => ({
        headlines: [] as string[],
        longHeadlines: [] as string[],
        descriptions: [] as string[],
        callToAction: null as string | null,
    }));

    validatedGroups.forEach((group, groupIndex) => {
        const createTextAssets = (values: string[], field: "headlines" | "longHeadlines" | "descriptions", textPrefix: string) => {
            for (const text of values) {
                const resourceName = nextTemporaryAssetResourceName();
                operationIndexes.assets.push(operations.length);
                operations.push({
                    assetOperation: {
                        create: {
                            resourceName,
                            name: createUniqueAssetName(`${campaignName} ${group.name} ${textPrefix}`),
                            textAsset: { text },
                        },
                    },
                });
                groupAssetResources[groupIndex][field].push(resourceName);
            }
        };

        createTextAssets(group.headlines, "headlines", "Headline");
        createTextAssets(group.longHeadlines, "longHeadlines", "Long Headline");
        createTextAssets(group.descriptions, "descriptions", "Description");

        if (group.callToAction) {
            const resourceName = nextTemporaryAssetResourceName();
            operationIndexes.assets.push(operations.length);
            operations.push({
                assetOperation: {
                    create: {
                        resourceName,
                        name: createUniqueAssetName(`${campaignName} ${group.name} CTA`),
                        callToActionAsset: {
                            callToAction: group.callToAction,
                        },
                    },
                },
            });
            groupAssetResources[groupIndex].callToAction = resourceName;
        }
    });

    // Campaign and mandatory CampaignAsset resources must be in the same request.
    const politicalStatus = validateGoogleEuPoliticalAdvertisingStatus(
        input.campaign.containsEuPoliticalAdvertising,
        "Performance Max",
    );

    const campaignPayload: Record<string, unknown> = {
        resourceName: campaignResourceName,
        name: campaignName,
        advertisingChannelType: "PERFORMANCE_MAX",
        status: "PAUSED",
        campaignBudget: budgetResourceName,
        containsEuPoliticalAdvertising: politicalStatus,
        brandGuidelinesEnabled,
        ...biddingConfig,
    };

    if (startDate) {
        campaignPayload.startDateTime = startDate.dateTime;
    }

    if (endDate) {
        campaignPayload.endDateTime = endDate.dateTime;
    }

    if (brandGuidelinesEnabled && (mainColor || accentColor || branding.predefinedFontFamily)) {
        campaignPayload.brandGuidelines = {
            ...(mainColor ? { mainColor } : {}),
            ...(accentColor ? { accentColor } : {}),
            ...(branding.predefinedFontFamily
                ? { predefinedFontFamily: branding.predefinedFontFamily }
                : {}),
        };
    }

    if (assetAutomationSettings.length > 0) {
        campaignPayload.assetAutomationSettings = assetAutomationSettings;
    }

    operationIndexes.campaign = operations.length;
    operations.push({
        campaignOperation: {
            create: campaignPayload,
        },
    });

    if (brandGuidelinesEnabled) {
        const campaignBrandAssets: Array<{
            assetResourceName: string;
            fieldType: "BUSINESS_NAME" | "LOGO" | "LANDSCAPE_LOGO";
        }> = [
            {
                assetResourceName: businessNameAssetResourceName,
                fieldType: "BUSINESS_NAME",
            },
            ...logoAssetResourceNames.map((assetResourceName) => ({
                assetResourceName,
                fieldType: "LOGO" as const,
            })),
            ...landscapeLogoAssetResourceNames.map((assetResourceName) => ({
                assetResourceName,
                fieldType: "LANDSCAPE_LOGO" as const,
            })),
        ];

        for (const brandAsset of campaignBrandAssets) {
            operationIndexes.campaignAssets.push(operations.length);
            operations.push({
                campaignAssetOperation: {
                    create: {
                        campaign: campaignResourceName,
                        asset: brandAsset.assetResourceName,
                        fieldType: brandAsset.fieldType,
                    },
                },
            });
        }
    }

    // Optional campaign criteria reference the temporary Campaign created above.
    for (const location of normalizedLocations) {
        operationIndexes.locations.push(operations.length);
        operations.push({
            campaignCriterionOperation: {
                create: {
                    campaign: campaignResourceName,
                    negative: location.negative,
                    location: {
                        geoTargetConstant: location.resourceName,
                    },
                },
            },
        });
    }

    for (const proximity of proximities) {
        operationIndexes.proximities.push(operations.length);
        operations.push({
            campaignCriterionOperation: {
                create: {
                    campaign: campaignResourceName,
                    proximity: {
                        address: proximity.address,
                        radius: proximity.radius,
                        radiusUnits: proximity.radiusUnits,
                    },
                },
            },
        });
    }

    for (const languageResourceName of normalizedLanguages) {
        operationIndexes.languages.push(operations.length);
        operations.push({
            campaignCriterionOperation: {
                create: {
                    campaign: campaignResourceName,
                    language: {
                        languageConstant: languageResourceName,
                    },
                },
            },
        });
    }

    for (const keyword of negativeKeywords) {
        operationIndexes.negativeKeywords.push(operations.length);
        operations.push({
            campaignCriterionOperation: {
                create: {
                    campaign: campaignResourceName,
                    negative: true,
                    keyword: {
                        text: keyword.text,
                        matchType: keyword.matchType,
                    },
                },
            },
        });
    }

    // Negative WEBPAGE criteria control which pages Final URL expansion may use.
    for (const exclusion of urlExclusions) {
        operationIndexes.urlExclusions.push(operations.length);
        operations.push({
            campaignCriterionOperation: {
                create: {
                    campaign: campaignResourceName,
                    negative: true,
                    webpage: {
                        conditions: [
                            {
                                operand: "URL",
                                operator: exclusion.matchType === "EXACT" ? "EQUALS" : "CONTAINS",
                                argument: exclusion.value,
                            },
                        ],
                    },
                },
            },
        });
    }

    // Create every AssetGroup before the consecutive block of AssetGroupAsset links.
    validatedGroups.forEach((group, index) => {
        operationIndexes.assetGroups.push(operations.length);
        operations.push({
            assetGroupOperation: {
                create: {
                    resourceName: assetGroupResourceNames[index],
                    name: group.name,
                    campaign: campaignResourceName,
                    finalUrls: group.finalUrls,
                    status: "PAUSED",
                },
            },
        });
    });

    // Keep all AssetGroupAsset operations consecutive so Google validates each group
    // only after its complete required asset set has been included.
    validatedGroups.forEach((group, groupIndex) => {
        const assetGroupResourceName = assetGroupResourceNames[groupIndex];
        const addAssetGroupAsset = (
            assetResourceName: string,
            fieldType: PerformanceMaxAssetFieldType,
        ) => {
            operationIndexes.assetGroupAssets[groupIndex].push(operations.length);
            operations.push({
                assetGroupAssetOperation: {
                    create: {
                        assetGroup: assetGroupResourceName,
                        asset: assetResourceName,
                        fieldType,
                    },
                },
            });
        };

        for (const assetResourceName of groupAssetResources[groupIndex].headlines) {
            addAssetGroupAsset(assetResourceName, "HEADLINE");
        }
        for (const assetResourceName of groupAssetResources[groupIndex].longHeadlines) {
            addAssetGroupAsset(assetResourceName, "LONG_HEADLINE");
        }
        for (const assetResourceName of groupAssetResources[groupIndex].descriptions) {
            addAssetGroupAsset(assetResourceName, "DESCRIPTION");
        }

        for (const mediaAsset of group.mediaAssets) {
            addAssetGroupAsset(mediaAsset.assetResourceName, mediaAsset.fieldType);
        }

        if (!brandGuidelinesEnabled) {
            addAssetGroupAsset(businessNameAssetResourceName, "BUSINESS_NAME");
            for (const assetResourceName of logoAssetResourceNames) {
                addAssetGroupAsset(assetResourceName, "LOGO");
            }
            for (const assetResourceName of landscapeLogoAssetResourceNames) {
                addAssetGroupAsset(assetResourceName, "LANDSCAPE_LOGO");
            }
        }

        const callToActionAsset = groupAssetResources[groupIndex].callToAction;
        if (callToActionAsset) {
            addAssetGroupAsset(callToActionAsset, "CALL_TO_ACTION_SELECTION");
        }
    });

    // Optional audience and search theme signals are individual AssetGroupSignal operations.
    validatedGroups.forEach((group, groupIndex) => {
        const assetGroupResourceName = assetGroupResourceNames[groupIndex];

        for (const audienceResourceName of group.audienceSignals) {
            operationIndexes.assetGroupSignals[groupIndex].push(operations.length);
            operations.push({
                assetGroupSignalOperation: {
                    create: {
                        assetGroup: assetGroupResourceName,
                        audience: {
                            audience: audienceResourceName,
                        },
                    },
                },
            });
        }

        for (const searchTheme of group.searchThemes) {
            operationIndexes.assetGroupSignals[groupIndex].push(operations.length);
            operations.push({
                assetGroupSignalOperation: {
                    create: {
                        assetGroup: assetGroupResourceName,
                        searchTheme: {
                            text: searchTheme,
                        },
                    },
                },
            });
        }
    });

    // 10. Submit all resources in one atomic request (partialFailure:false).
    const googleResponse = await googleAdsBulkMutate(context, {
        operations,
        validateOnly,
        confirm: input.confirm,
    });

    const temporaryResourceNames = {
        budget: budgetResourceName,
        campaign: campaignResourceName,
        assetGroups: assetGroupResourceNames,
    };

    if (validateOnly) {
        return {
            validateOnly: true,
            operationCount: operations.length,
            validationWarnings: [],
            temporaryResourceNames,
            createdResources: null,
            googleResponse,
            relatedGoogleResponses: [],
        };
    }

    // 11. Extract the resource names returned for each operation after a live mutation.
    const extractRequiredResource = (index: number, label: string): string => {
        const resourceName = getGoogleAdsBulkMutationResourceName(googleResponse, index);

        if (!resourceName) {
            throw new GoogleAdsCreationError(
                `Google Ads did not return the ${label} resource name.`,
                502,
                googleResponse,
            );
        }

        return resourceName;
    };

    const extractMultipleResources = (indexes: number[], label: string): string[] =>
        indexes.map((index) => extractRequiredResource(index, label));

    const createdResources = {
        budget: extractRequiredResource(operationIndexes.budget, "Performance Max Campaign Budget"),
        campaign: extractRequiredResource(operationIndexes.campaign, "Performance Max Campaign"),
        assets: extractMultipleResources(operationIndexes.assets, "Performance Max Asset"),
        campaignAssets: extractMultipleResources(operationIndexes.campaignAssets, "Performance Max Campaign Asset"),
        assetGroups: validatedGroups.map((group, index) => ({
            name: group.name,
            assetGroup: extractRequiredResource(operationIndexes.assetGroups[index], "Performance Max Asset Group"),
            assetGroupAssets: extractMultipleResources(
                operationIndexes.assetGroupAssets[index],
                `Performance Max Asset Group Asset (${group.name})`,
            ),
            assetGroupSignals: extractMultipleResources(
                operationIndexes.assetGroupSignals[index],
                `Performance Max Asset Group Signal (${group.name})`,
            ),
        })),
        locationCriteria: extractMultipleResources(operationIndexes.locations, "Performance Max Location Criterion"),
        proximityCriteria: extractMultipleResources(operationIndexes.proximities, "Performance Max Proximity Criterion"),
        languageCriteria: extractMultipleResources(operationIndexes.languages, "Performance Max Language Criterion"),
        negativeKeywords: extractMultipleResources(operationIndexes.negativeKeywords, "Performance Max Negative Keyword Criterion"),
        urlExclusions: extractMultipleResources(operationIndexes.urlExclusions, "Performance Max URL Exclusion Criterion"),
    };

    return {
        validateOnly: false,
        operationCount: operations.length,
        validationWarnings: [],
        temporaryResourceNames,
        createdResources,
        googleResponse,
        relatedGoogleResponses: [],
    };
}


// ==========================================
// PERFORMANCE MAX ASSET GROUP CREATION
// ==========================================

export async function createGoogleAdsPerformanceMaxAssetGroup(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsAssetGroupInput,
): Promise<GoogleAdsCreatedResource> {
    // 1. Validate Asset Group name

    const name = input.name?.trim();

    if (!name || name.length > 128) {
        throw new GoogleAdsCreationError(
            "Asset Group name must contain 1–128 characters.",
            400,
        );
    }

    // 2. Validate parent Campaign

    const campaignPrefix = `customers/${context.customerId}/campaigns/`;

    const campaignId = input.campaignResourceName?.startsWith(campaignPrefix)
        ? input.campaignResourceName.slice(campaignPrefix.length)
        : "";

    if (!/^\d+$/.test(campaignId)) {
        throw new GoogleAdsCreationError(
            "Invalid Performance Max Campaign resource name.",
            400,
        );
    }

    // 3. Validate final URLs

    if (!Array.isArray(input.finalUrls) || input.finalUrls.length === 0) {
        throw new GoogleAdsCreationError(
            "At least one final URL is required.",
            400,
        );
    }

    const finalUrls = input.finalUrls.map((value) => {
        let url: URL;

        try {
            url = new URL(value);
        } catch {
            throw new GoogleAdsCreationError(`Invalid final URL: ${value}`, 400);
        }

        if (!["http:", "https:"].includes(url.protocol)) {
            throw new GoogleAdsCreationError(
                "Final URLs must use HTTP or HTTPS.",
                400,
            );
        }

        return url.toString();
    });

    // 4. Validate asset list

    if (!Array.isArray(input.assets)) {
        throw new GoogleAdsCreationError("Asset list is required.", 400);
    }

    const allowedTypes: PerformanceMaxAssetFieldType[] = [
        "HEADLINE",
        "LONG_HEADLINE",
        "DESCRIPTION",
        "MARKETING_IMAGE",
        "SQUARE_MARKETING_IMAGE",
        "PORTRAIT_MARKETING_IMAGE",
        "BUSINESS_NAME",
        "LOGO",
        "LANDSCAPE_LOGO",
        "YOUTUBE_VIDEO",
        "CALL_TO_ACTION_SELECTION",
    ];

    const assetCounts: Record<string, number> = {};

    for (const asset of input.assets) {
        if (!allowedTypes.includes(asset.fieldType)) {
            throw new GoogleAdsCreationError(
                `Unsupported PMax asset field type: ${asset.fieldType}`,
                400,
            );
        }

        // Every Asset must belong to the selected account.

        const assetPrefix = `customers/${context.customerId}/assets/`;

        const assetId = asset.assetResourceName?.startsWith(assetPrefix)
            ? asset.assetResourceName.slice(assetPrefix.length)
            : "";

        if (!/^\d+$/.test(assetId)) {
            throw new GoogleAdsCreationError(
                "Invalid Asset resource name or account mismatch.",
                400,
            );
        }

        assetCounts[asset.fieldType] = (assetCounts[asset.fieldType] ?? 0) + 1;
    }

    // 5. Check mandatory PMax assets

    const requirements: Record<
        PerformanceMaxAssetFieldType,
        { min: number; max: number }
    > = {
        HEADLINE: { min: 3, max: 15 },
        LONG_HEADLINE: { min: 1, max: 5 },
        DESCRIPTION: { min: 2, max: 5 },
        MARKETING_IMAGE: { min: 1, max: 20 },
        SQUARE_MARKETING_IMAGE: { min: 1, max: 20 },
        PORTRAIT_MARKETING_IMAGE: { min: 0, max: 20 },
        BUSINESS_NAME: { min: 1, max: 1 },
        LOGO: { min: 1, max: 5 },
        LANDSCAPE_LOGO: { min: 0, max: 20 },
        YOUTUBE_VIDEO: { min: 0, max: 15 },
        CALL_TO_ACTION_SELECTION: { min: 0, max: 1 },
    };

    for (const [fieldType, requirement] of Object.entries(requirements)) {
        const count = assetCounts[fieldType] ?? 0;

        if (count < requirement.min || count > requirement.max) {
            throw new GoogleAdsCreationError(
                `${fieldType} requires ${requirement.min}–${requirement.max} assets. Received ${count}.`,
                400,
            );
        }
    }

    // 6. Validate mutation mode

    const validateOnly = resolveAssetValidateOnly(input);

    // 7. Create a temporary Asset Group resource name

    const assetGroupResourceName = `customers/${context.customerId}/assetGroups/-1`;

    // 8. First operation: create the Asset Group

    const mutateOperations: Record<string, unknown>[] = [
        {
            assetGroupOperation: {
                create: {
                    resourceName: assetGroupResourceName,
                    name,
                    campaign: input.campaignResourceName,
                    finalUrls,
                    status: "PAUSED",
                },
            },
        },
    ];

    // 9. Add Asset Group Asset operations

    for (const asset of input.assets) {
        mutateOperations.push({
            assetGroupAssetOperation: {
                create: {
                    assetGroup: assetGroupResourceName,
                    asset: asset.assetResourceName,
                    fieldType: asset.fieldType,
                },
            },
        });
    }

    // 10. Submit everything in ONE atomic mutation request

    const googleResponse = await googleAdsMutate(context, "googleAds:mutate", {
        mutateOperations,
        partialFailure: false,
        validateOnly,
    });

    // 11. Extract Asset Group resource name

    const responses = googleResponse["mutateOperationResponses"];

    const firstResponse = Array.isArray(responses) ? responses[0] : undefined;

    const assetGroupResult = isRecord(firstResponse)
        ? firstResponse["assetGroupResult"]
        : undefined;

    const resourceName =
        isRecord(assetGroupResult) &&
            typeof assetGroupResult["resourceName"] === "string"
            ? assetGroupResult["resourceName"]
            : null;

    if (!validateOnly && !resourceName) {
        throw new GoogleAdsCreationError(
            "Google Ads did not return the Asset Group resource name.",
            502,
            googleResponse,
        );
    }

    return {
        resourceName,
        resourceId: resourceName?.split("/").at(-1) ?? null,
        validateOnly,
        googleResponse,
    };
}
function createUniqueAssetName(inputName?: string): string {
    const cleanName = (inputName || "Google Ads Asset")
        .replace(/\.[^/.]+$/, "")
        .replace(/[^a-zA-Z0-9 _-]/g, "")
        .trim()
        // Google asset names are limited to 128 characters; keep room for " <uuid>".
        .slice(0, 91)
        .trim();

    return `${cleanName || "Google Ads Asset"} ${randomUUID()}`;
}

export async function createGoogleAdsImageAsset(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsImageAssetInput,
): Promise<GoogleAdsCreatedResource> {
    // 1. Validate image buffer

    if (!Buffer.isBuffer(input.buffer) || input.buffer.length === 0) {
        throw new GoogleAdsCreationError("A valid image file is required.", 400);
    }

    // Keep the same 5 MB limit as the existing upload route.

    if (input.buffer.length > 5 * 1024 * 1024) {
        throw new GoogleAdsCreationError("Image size must not exceed 5 MB.", 400);
    }

    // 2. Read actual image dimensions and format

    let dimensions: ReturnType<typeof imageSize>;

    try {
        dimensions = imageSize(input.buffer);
    } catch {
        throw new GoogleAdsCreationError(
            "The uploaded file is not a valid image.",
            400,
        );
    }

    const { width, height, type } = dimensions;

    if (!width || !height || !["jpg", "png"].includes(type ?? "")) {
        throw new GoogleAdsCreationError(
            "Only valid JPG and PNG images are supported.",
            400,
        );
    }

    // 3. Determine Google Ads MIME type

    const mimeType = type === "jpg" ? "IMAGE_JPEG" : "IMAGE_PNG";

    // 4. Prepare asset name

    const assetName = createUniqueAssetName(input.name || input.originalName);

    // 5. Validate mutation mode

    const validateOnly = resolveAssetValidateOnly(input);

    // 6. Create Google Ads Image Asset

    const googleResponse = await googleAdsMutate(context, "assets:mutate", {
        operations: [
            {
                create: {
                    name: assetName,
                    imageAsset: {
                        data: input.buffer.toString("base64"),
                        fileSize: String(input.buffer.length),
                        mimeType,
                        fullSize: {
                            widthPixels: String(width),
                            heightPixels: String(height),
                        },
                    },
                },
            },
        ],
        validateOnly,
    });

    // 7. Extract resource name

    const resourceName = googleResponse.results?.[0]?.resourceName ?? null;

    if (!validateOnly && !resourceName) {
        throw new GoogleAdsCreationError(
            "Google Ads did not return the Image Asset resource name.",
            502,
            googleResponse,
        );
    }

    return {
        resourceName,
        resourceId: resourceName?.split("/").at(-1) ?? null,
        validateOnly,
        googleResponse,
    };
}

export async function createGoogleAdsYouTubeVideoAsset(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsYouTubeVideoAssetInput,
): Promise<GoogleAdsCreatedResource> {
    // 1. Validate YouTube video ID

    if (!/^[A-Za-z0-9_-]{11}$/.test(input.videoId)) {
        throw new GoogleAdsCreationError("Invalid YouTube video ID.", 400);
    }

    // 2. Validate video title

    const videoTitle = input.videoTitle.trim();

    if (!videoTitle || videoTitle.length > 100) {
        throw new GoogleAdsCreationError(
            "Video title must contain 1–100 characters.",
            400,
        );
    }

    // 3. Validate mutation mode

    const validateOnly = resolveAssetValidateOnly(input);

    // 4. Create YouTube Video Asset

    const googleResponse = await googleAdsMutate(context, "assets:mutate", {
        operations: [
            {
                create: {
                    name: createUniqueAssetName(input.name || videoTitle),
                    youtubeVideoAsset: {
                        youtubeVideoId: input.videoId,
                        youtubeVideoTitle: videoTitle,
                    },
                },
            },
        ],
        validateOnly,
    });

    // 5. Extract resource name

    const resourceName = googleResponse.results?.[0]?.resourceName ?? null;

    if (!validateOnly && !resourceName) {
        throw new GoogleAdsCreationError(
            "Google Ads did not return the YouTube Video Asset resource name.",
            502,
            googleResponse,
        );
    }

    return {
        resourceName,
        resourceId: resourceName?.split("/").at(-1) ?? null,
        validateOnly,
        googleResponse,
    };
}

async function googleAdsMutate(
    context: GoogleAdsCreationContext,
    resource: string,
    body: Record<string, unknown>,
): Promise<GoogleAdsMutateResponse> {
    let response: Response;
    try {
        response = await requestProviderResponse(
            "googleAds",
            `https://googleads.googleapis.com/${context.apiVersion}/customers/${context.customerId}/${resource}`,
            {
            method: "POST",
            headers: {
                Authorization: `Bearer ${context.accessToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(30_000),
            },
            { retrySafe: body.validateOnly === true },
        );
    } catch (error) {
        if (error instanceof ProviderHttpError) {
            throw new GoogleAdsCreationError(
                error.message,
                error.httpStatus,
                undefined,
                error.errorClass,
                error.retryAfterSeconds,
                error.providerDiagnostics,
            );
        }
        throw error;
    }

    const responseText = await response.text();

    let responseData: any = {};

    if (responseText) {
        try {
            responseData = JSON.parse(responseText);
        } catch {
            responseData = { rawResponse: responseText };
        }
    }

    if (!response.ok) {
        const errorObject: any = isRecord(responseData)
            ? responseData[`error`]
            : undefined;

        const message =
            isRecord(errorObject) && typeof errorObject[`message`] === "string"
                ? errorObject[`message`]
                : `Google Ads API failed: ${response.status}`;

        throw new GoogleAdsCreationError(message, response.status, responseData);
    }

    if (!isRecord(responseData)) {
        throw new GoogleAdsCreationError(
            "Unexpected response from Google Ads API.",
            502,
            responseData,
        );
    }

    return responseData as GoogleAdsMutateResponse;
}

// ==========================================
// ASSET MUTATION VALIDATION
// ==========================================

export async function createGoogleAdsBudget(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsBudgetInput,
): Promise<GoogleAdsCreatedResource> {
    const name = input.name.trim();

    if (!name || name.length > 255) {
        throw new GoogleAdsCreationError("A valid budget name is required.", 400);
    }

    if (!Number.isFinite(input.amount) || input.amount <= 0) {
        throw new GoogleAdsCreationError(
            "Budget amount must be greater than zero.",
            400,
        );
    }

    // Live creation requires explicit confirmation.
    const validateOnly = input.validateOnly !== false;

    if (!validateOnly && input.confirm !== true) {
        throw new GoogleAdsCreationError(
            "Live creation requires validateOnly:false and confirm:true.",
            400,
        );
    }

    // Google Ads uses micros for monetary values.
    const amountMicrosNumber = Math.round(input.amount * 1_000_000);

    if (!Number.isSafeInteger(amountMicrosNumber)) {
        throw new GoogleAdsCreationError(
            "Budget amount is outside the supported range.",
            400,
        );
    }

    const amountMicros = String(amountMicrosNumber);

    const googleResponse = await googleAdsMutate(
        context,
        "campaignBudgets:mutate",
        {
            operations: [
                {
                    create: {
                        name,
                        amountMicros,
                        deliveryMethod: "STANDARD",
                        explicitlyShared: false,
                    },
                },
            ],
            validateOnly,
        },
    );

    const resourceName = googleResponse.results?.[0]?.resourceName ?? null;

    if (!validateOnly && !resourceName) {
        throw new GoogleAdsCreationError(
            "Budget creation succeeded without returning a resource name.",
            502,
            googleResponse,
        );
    }

    return {
        resourceName,
        resourceId: resourceName?.split("/").at(-1) ?? null,
        validateOnly,
        googleResponse,
    };
}

// ==========================================
// GOOGLE ADS CAMPAIGN CREATION
// ==========================================

export async function createGoogleAdsCampaign(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsCampaignInput,
): Promise<GoogleAdsCreatedResource> {
    // 1. Validate campaign name

    if (
        typeof input.campaignName !== "string" ||
        !input.campaignName.trim() ||
        input.campaignName.trim().length > 255
    ) {
        throw new GoogleAdsCreationError("A valid campaign name is required.", 400);
    }

    const campaignName = input.campaignName.trim();

    // 2. Validate campaign type

    const campaignType = input.campaignType
        ?.trim()
        .toUpperCase() as GoogleAdsCampaignType;

    const setup = GOOGLE_ADS_CAMPAIGN_CONFIG[campaignType];

    if (!setup) {
        throw new GoogleAdsCreationError(
            `Unsupported Google Ads campaign type: ${input.campaignType}`,
            400,
        );
    }

    const politicalStatus = validateGoogleEuPoliticalAdvertisingStatus(
        input.containsEuPoliticalAdvertising,
        campaignType,
    );

    // 3. Validate budget resource name

    const budgetPrefix = `customers/${context.customerId}/campaignBudgets/`;

    const budgetResourceName = input.budgetResourceName;

    if (
        typeof budgetResourceName !== "string" ||
        !budgetResourceName.startsWith(budgetPrefix) ||
        !/^\d+$/.test(budgetResourceName.slice(budgetPrefix.length))
    ) {
        throw new GoogleAdsCreationError(
            "Invalid budget resource name for the selected Google Ads account.",
            400,
        );
    }

    // 4. Validate bidding strategy

    if (
        typeof input.biddingStrategy !== "string" ||
        !input.biddingStrategy.trim()
    ) {
        throw new GoogleAdsCreationError("A bidding strategy is required.", 400);
    }

    const biddingStrategy = input.biddingStrategy.trim().toUpperCase();

    if (!setup.biddingStrategies.includes(biddingStrategy)) {
        throw new GoogleAdsCreationError(
            `${biddingStrategy} is not supported for ${campaignType} campaigns.`,
            400,
        );
    }

    // 5. Generate provider-specific bidding configuration

    const biddingConfig = buildBiddingConfig(
        biddingStrategy,
        input.biddingOptions ?? {},
        campaignType,
    );

    // 6. Validate mutation mode

    const validateOnly = input.validateOnly !== false;

    if (!validateOnly && input.confirm !== true) {
        throw new GoogleAdsCreationError(
            "Live campaign creation requires validateOnly:false and confirm:true.",
            400,
        );
    }

    // 7. Build Google Ads campaign request

    const campaignPayload = {
        name: campaignName,

        advertisingChannelType: setup.apiChannelType,

        status: "PAUSED",

        campaignBudget: budgetResourceName,

        containsEuPoliticalAdvertising: politicalStatus,
        brandGuidelinesEnabled:
            campaignType === "PERFORMANCE_MAX" ? false : undefined,
        ...biddingConfig,
    };

    // 8. Create campaign through shared API helper

    const googleResponse = await googleAdsMutate(context, "campaigns:mutate", {
        operations: [
            {
                create: campaignPayload,
            },
        ],
        validateOnly,
    });

    const resourceName = googleResponse.results?.[0]?.resourceName ?? null;

    if (!validateOnly && !resourceName) {
        throw new GoogleAdsCreationError(
            "Google Ads did not return the created campaign resource name.",
            502,
            googleResponse,
        );
    }

    // 9. Return campaign resource details

    return {
        resourceName,
        resourceId: resourceName?.split("/").at(-1) ?? null,
        validateOnly,
        googleResponse,
    };
}

// ==========================================
// KEYWORD INPUT VALIDATION
// ==========================================

function validateGoogleAdsKeywords(
    keywords: GoogleAdsKeywordInput[],
    negative = false,
): GoogleAdsKeywordInput[] {
    if (
        !Array.isArray(keywords) ||
        keywords.length === 0 ||
        keywords.length > 1000
    ) {
        throw new GoogleAdsCreationError(
            "Provide between 1 and 1000 keywords per request.",
            400,
        );
    }

    const seen = new Set<string>();

    return keywords.map((keyword) => {
        const text = keyword?.text?.trim();
        if (!text) {
            throw new GoogleAdsCreationError("Keyword cannot be empty.", 400);
        }

        const keywordTextError = getGoogleAdsKeywordTextError(text, { negative });
        if (keywordTextError) {
            throw new GoogleAdsCreationError(keywordTextError, 400);
        }

        if (!["BROAD", "PHRASE", "EXACT"].includes(keyword.matchType)) {
            throw new GoogleAdsCreationError(
                `Unsupported keyword match type for "${text}".`,
                400,
            );
        }

        const status = keyword.status ?? "ENABLED";

        if (!["ENABLED", "PAUSED"].includes(status)) {
            throw new GoogleAdsCreationError(
                `Invalid keyword status for "${text}".`,
                400,
            );
        }

        const identity = `${text.toLowerCase()}:${keyword.matchType}`;

        if (seen.has(identity)) {
            throw new GoogleAdsCreationError(
                `Duplicate keyword "${text}" with match type ${keyword.matchType}.`,
                400,
            );
        }

        seen.add(identity);

        return {
            text,
            matchType: keyword.matchType,
            status,
        };
    });
}
// ==========================================
// SHARED AD GROUP KEYWORD MUTATION
// ==========================================

async function mutateGoogleAdsAdGroupKeywords(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsKeywordCriteriaInput,
    negative: boolean,
): Promise<GoogleAdsKeywordCreationResult> {
    // 1. Validate Ad Group resource name

    const prefix = `customers/${context.customerId}/adGroups/`;

    const adGroupId = input.adGroupResourceName?.startsWith(prefix)
        ? input.adGroupResourceName.slice(prefix.length)
        : "";

    if (!/^\d+$/.test(adGroupId)) {
        throw new GoogleAdsCreationError(
            "Invalid Ad Group resource name or account mismatch.",
            400,
        );
    }

    // 2. Validate keywords

    const keywords = validateGoogleAdsKeywords(input.keywords);

    // 3. Validate mutation mode

    const validateOnly = resolveAssetValidateOnly(input);

    // 4. Build keyword operations

    const operations = keywords.map((keyword) => ({
        create: {
            adGroup: input.adGroupResourceName,
            status: keyword.status,
            negative,

            keyword: {
                text: keyword.text,
                matchType: keyword.matchType,
            },
        },
    }));

    // 5. Send request to Google Ads

    const googleResponse = await googleAdsMutate(
        context,
        "adGroupCriteria:mutate",
        {
            operations,
            partialFailure: false,
            validateOnly,
        },
    );

    // 6. Extract all created resources

    const resourceNames = (googleResponse.results ?? [])
        .map((result) => result.resourceName)
        .filter((value): value is string => Boolean(value));

    if (!validateOnly && resourceNames.length !== keywords.length) {
        throw new GoogleAdsCreationError(
            "Google Ads did not return all expected keyword resources.",
            502,
            googleResponse,
        );
    }

    return {
        resourceNames,
        resourceIds: resourceNames.map(
            (resourceName) => resourceName.split("/").at(-1) ?? "",
        ),
        validateOnly,
        googleResponse,
    };
}

// ==========================================
// CREATE POSITIVE KEYWORDS
// ==========================================

export async function createGoogleAdsPositiveKeywords(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsKeywordCriteriaInput,
): Promise<GoogleAdsKeywordCreationResult> {
    return mutateGoogleAdsAdGroupKeywords(context, input, false);
}

// ==========================================
// CREATE AD GROUP NEGATIVE KEYWORDS
// ==========================================

export async function createGoogleAdsNegativeKeywords(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsKeywordCriteriaInput,
): Promise<GoogleAdsKeywordCreationResult> {
    return mutateGoogleAdsAdGroupKeywords(context, input, true);
}

// ==========================================
// CREATE CAMPAIGN-LEVEL NEGATIVE KEYWORDS
// ==========================================

export async function createGoogleAdsCampaignNegativeKeywords(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsCampaignNegativeKeywordsInput,
): Promise<GoogleAdsKeywordCreationResult> {
    // 1. Validate Campaign resource name

    const prefix = `customers/${context.customerId}/campaigns/`;

    const campaignId = input.campaignResourceName?.startsWith(prefix)
        ? input.campaignResourceName.slice(prefix.length)
        : "";

    if (!/^\d+$/.test(campaignId)) {
        throw new GoogleAdsCreationError(
            "Invalid Campaign resource name or account mismatch.",
            400,
        );
    }

    // 2. Validate keywords

    const keywords = validateGoogleAdsKeywords(input.keywords);

    // 3. Validate mutation mode

    const validateOnly = resolveAssetValidateOnly(input);

    // 4. Build campaign exclusion operations

    const operations = keywords.map((keyword) => ({
        create: {
            campaign: input.campaignResourceName,
            negative: true,

            keyword: {
                text: keyword.text,
                matchType: keyword.matchType,
            },
        },
    }));

    // 5. Send request

    const googleResponse = await googleAdsMutate(
        context,
        "campaignCriteria:mutate",
        {
            operations,
            partialFailure: false,
            validateOnly,
        },
    );

    // 6. Extract resources

    const resourceNames = (googleResponse.results ?? [])
        .map((result) => result.resourceName)
        .filter((value): value is string => Boolean(value));

    if (!validateOnly && resourceNames.length !== keywords.length) {
        throw new GoogleAdsCreationError(
            "Google Ads did not return all expected campaign negative keyword resources.",
            502,
            googleResponse,
        );
    }

    return {
        resourceNames,
        resourceIds: resourceNames.map(
            (resourceName) => resourceName.split("/").at(-1) ?? "",
        ),
        validateOnly,
        googleResponse,
    };
}

// ==========================================
// CREATE GOOGLE ADS CAMPAIGN LOCATION TARGETS
// ==========================================

export async function createGoogleAdsCampaignLocationTargets(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsCampaignLocationTargetsInput,
) {
    // 1. Validate Campaign resource name

    const campaignPrefix = `customers/${context.customerId}/campaigns/`;

    const campaignId = input.campaignResourceName?.startsWith(campaignPrefix)
        ? input.campaignResourceName.slice(campaignPrefix.length)
        : "";

    if (!/^\d+$/.test(campaignId)) {
        throw new GoogleAdsCreationError("Invalid Campaign resource name.", 400);
    }

    // 2. Validate location list

    if (
        !Array.isArray(input.locations) ||
        input.locations.length === 0 ||
        input.locations.length > 1000
    ) {
        throw new GoogleAdsCreationError(
            "Provide between 1 and 1000 location targets.",
            400,
        );
    }

    // 3. Normalize and validate location resources

    const seen = new Set<string>();

    const operations = input.locations.map((location) => {
        const resourceName = location.geoTargetConstantResourceName?.trim();

        if (!/^geoTargetConstants\/\d+$/.test(resourceName)) {
            throw new GoogleAdsCreationError(
                `Invalid Geo Target Constant resource name: ${resourceName}`,
                400,
            );
        }

        const negative = location.negative === true;

        const identity = `${resourceName}:${negative}`;

        if (seen.has(identity)) {
            throw new GoogleAdsCreationError(
                `Duplicate location target: ${resourceName}`,
                400,
            );
        }

        seen.add(identity);

        return {
            create: {
                campaign: input.campaignResourceName,
                negative,
                location: {
                    geoTargetConstant: resourceName,
                },
            },
        };
    });

    // 4. Validate mutation mode

    const validateOnly = resolveAssetValidateOnly(input);

    // 5. Create Campaign Criteria

    const googleResponse = await googleAdsMutate(
        context,
        "campaignCriteria:mutate",
        {
            operations,
            partialFailure: false,
            validateOnly,
        },
    );

    return {
        resourceNames: (googleResponse.results ?? [])
            .map((result) => result.resourceName)
            .filter((value): value is string => Boolean(value)),

        validateOnly,
        googleResponse,
    };
}
// ==========================================
// GOOGLE ADS BULK MUTATION TYPES
// ==========================================

// ==========================================
// GOOGLE ADS BULK MUTATION
// ==========================================

export async function googleAdsBulkMutate(
    context: GoogleAdsCreationContext,
    input: {
        operations: GoogleAdsMutateOperation[];
        validateOnly?: boolean;
        confirm?: boolean;
    },
): Promise<GoogleAdsBulkMutateResponse> {
    // 1. Validate operations

    if (!Array.isArray(input.operations) || input.operations.length === 0) {
        throw new GoogleAdsCreationError(
            "At least one Google Ads mutation operation is required.",
            400,
        );
    }

    // Google Ads bulk mutation limit.
    if (input.operations.length > 10_000) {
        throw new GoogleAdsCreationError(
            "Google Ads bulk mutation cannot exceed 10,000 operations.",
            400,
        );
    }

    // 2. Validation-only by default

    const validateOnly = input.validateOnly !== false;

    if (!validateOnly && input.confirm !== true) {
        throw new GoogleAdsCreationError(
            "Live bulk mutation requires validateOnly:false and confirm:true.",
            400,
        );
    }

    // 3. Submit all supported resource operations

    const googleResponse = await googleAdsMutate(context, "googleAds:mutate", {
        mutateOperations: input.operations,

        // Keep false for operations that depend on
        // temporary resource names.
        partialFailure: false,

        validateOnly,
    });

    // 4. Verify the live mutation response

    const operationResponses = googleResponse["mutateOperationResponses"];

    if (
        !validateOnly &&
        (!Array.isArray(operationResponses) ||
            operationResponses.length !== input.operations.length)
    ) {
        throw new GoogleAdsCreationError(
            "Google Ads returned an incomplete bulk mutation response.",
            502,
            googleResponse,
        );
    }

    return googleResponse as GoogleAdsBulkMutateResponse;
}

// ==========================================
// TEMPORARY RESOURCE NAME GENERATOR
// ==========================================

export function createGoogleAdsTemporaryResourceName(
    context: GoogleAdsCreationContext,
    resourceCollection: string,
    temporaryId: number,
): string {
    if (!Number.isInteger(temporaryId) || temporaryId >= 0) {
        throw new GoogleAdsCreationError(
            "Temporary resource ID must be a negative integer.",
            400,
        );
    }

    if (!/^[a-zA-Z]+$/.test(resourceCollection)) {
        throw new GoogleAdsCreationError(
            "Invalid Google Ads resource collection.",
            400,
        );
    }

    return (
        `customers/${context.customerId}/` + `${resourceCollection}/${temporaryId}`
    );
}
// ==========================================
// BULK MUTATION RESOURCE NAME EXTRACTION
// ==========================================

export function getGoogleAdsBulkMutationResourceName(
    response: GoogleAdsBulkMutateResponse,
    operationIndex: number,
): string | null {
    const operationResponse = response.mutateOperationResponses?.[operationIndex];

    if (!operationResponse) {
        return null;
    }

    for (const [key, value] of Object.entries(operationResponse)) {
        if (
            key.endsWith("Result") &&
            isRecord(value) &&
            typeof value["resourceName"] === "string"
        ) {
            return value["resourceName"];
        }
    }

    return null;
}
export interface GoogleAdsVerifiedResourceInventoryItem {
    resourceType: string;
    resourceId: string;
    resourceName: string;
}

const GOOGLE_ADS_RESOURCE_COLLECTION_TYPES: Record<string, string> = {
    campaignBudgets: "campaignBudget",
    campaigns: "campaign",
    adGroups: "adGroup",
    adGroupAds: "adGroupAd",
    ads: "ad",
    assets: "asset",
    campaignAssets: "campaignAsset",
    assetGroups: "assetGroup",
    assetGroupAssets: "assetGroupAsset",
    assetGroupSignals: "assetGroupSignal",
    campaignCriteria: "campaignCriterion",
    adGroupCriteria: "adGroupCriterion",
    adGroupBidModifiers: "adGroupBidModifier",
};

/**
 * Extract only resource names reported inside Google Ads mutation *Result
 * objects. Names are accepted only for the selected customer and a positive
 * server-assigned resource ID; temporary negative IDs and free-text mentions
 * are deliberately ignored.
 */
export function extractGoogleAdsResourceInventoryFromMutationDetails(
    details: unknown,
    selectedCustomerId: string,
): GoogleAdsVerifiedResourceInventoryItem[] {
    const customerId = String(selectedCustomerId ?? "")
        .trim()
        .replace(/^customers\//i, "")
        .replace(/-/g, "");
    if (!/^\d+$/.test(customerId) || !details || typeof details !== "object") {
        return [];
    }

    const inventory = new Map<string, GoogleAdsVerifiedResourceInventoryItem>();
    const visited = new WeakSet<object>();

    const addResultResource = (result: unknown): void => {
        if (!isRecord(result) || typeof result.resourceName !== "string") return;
        const resourceName = result.resourceName.trim();
        const match = /^customers\/(\d+)\/([A-Za-z][A-Za-z0-9]*)\/([1-9]\d*)$/.exec(resourceName);
        if (!match || match[1] !== customerId) return;

        const resourceType = GOOGLE_ADS_RESOURCE_COLLECTION_TYPES[match[2]];
        if (!resourceType) return;

        inventory.set(resourceName, {
            resourceType,
            resourceId: match[3],
            resourceName,
        });
    };

    const visit = (value: unknown): void => {
        if (!value || typeof value !== "object") return;
        if (visited.has(value as object)) return;
        visited.add(value as object);

        if (Array.isArray(value)) {
            for (const item of value) visit(item);
            return;
        }

        if (!isRecord(value)) return;
        for (const [key, child] of Object.entries(value)) {
            if (key.endsWith("Result")) addResultResource(child);
            visit(child);
        }
    };

    visit(details);
    return Array.from(inventory.values());
}

// ==========================================
// BUILD GOOGLE ADS BUDGET OPERATION
// ==========================================

export function buildGoogleAdsBudgetOperation(
    context: GoogleAdsCreationContext,
    input: {
        name: string;
        amount: number;
    },
    temporaryId: number,
): GoogleAdsBuiltOperation {
    // 1. Validate budget name

    const name = input.name?.trim();

    if (!name || name.length > 255) {
        throw new GoogleAdsCreationError("A valid budget name is required.", 400);
    }

    // 2. Validate budget amount

    if (!Number.isFinite(input.amount) || input.amount <= 0) {
        throw new GoogleAdsCreationError(
            "Budget amount must be greater than zero.",
            400,
        );
    }

    const amountMicrosNumber = Math.round(input.amount * 1_000_000);

    if (!Number.isSafeInteger(amountMicrosNumber) || amountMicrosNumber <= 0) {
        throw new GoogleAdsCreationError(
            "Budget amount is outside the supported range.",
            400,
        );
    }

    // 3. Generate temporary budget resource name

    const resourceName = createGoogleAdsTemporaryResourceName(
        context,
        "campaignBudgets",
        temporaryId,
    );

    // 4. Build the Google Ads operation

    const operation: GoogleAdsMutateOperation = {
        campaignBudgetOperation: {
            create: {
                resourceName,
                name,
                amountMicros: String(amountMicrosNumber),
                deliveryMethod: "STANDARD",
                explicitlyShared: false,
            },
        },
    };

    return {
        operation,
        resourceName,
    };
}
// ==========================================
// GOOGLE ADS AD GROUP CREATION
// ==========================================

export async function createGoogleAdsAdGroup(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsAdGroupInput,
): Promise<GoogleAdsCreatedResource> {
    // 1. Validate Ad Group name

    const name = input.name?.trim();

    if (!name || [...name].length >= 255 || /[\0\r\n]/.test(name)) {
        throw new GoogleAdsCreationError("Provide a valid Ad Group name.", 400);
    }

    // 2. Validate campaign type

    const campaignType = input.campaignType;

    if (!["SEARCH", "DISPLAY", "SHOPPING", "DEMAND_GEN"].includes(campaignType)) {
        throw new GoogleAdsCreationError(
            `${campaignType} does not use this Ad Group creation flow.`,
            400,
        );
    }

    // 3. Validate parent Campaign resource name

    const campaignPrefix = `customers/${context.customerId}/campaigns/`;

    const campaignId = input.campaignResourceName?.startsWith(campaignPrefix)
        ? input.campaignResourceName.slice(campaignPrefix.length)
        : "";

    if (!/^\d+$/.test(campaignId)) {
        throw new GoogleAdsCreationError(
            "Invalid Campaign resource name or account mismatch.",
            400,
        );
    }

    // 4. Prepare Ad Group configuration

    const adGroupPayload: Record<string, unknown> = {
        name,
        campaign: input.campaignResourceName,
        status: "PAUSED",
    };

    const adGroupType = GOOGLE_AD_GROUP_TYPES[campaignType];

    // Demand Gen requires no explicit Ad Group type.
    if (adGroupType) {
        adGroupPayload[`type`] = adGroupType;
    }

    // 5. Validate mutation mode

    const validateOnly = input.validateOnly !== false;

    if (!validateOnly && input.confirm !== true) {
        throw new GoogleAdsCreationError(
            "Live Ad Group creation requires explicit confirmation.",
            400,
        );
    }

    // 6. Call Google Ads API

    const googleResponse = await googleAdsMutate(context, "adGroups:mutate", {
        operations: [
            {
                create: adGroupPayload,
            },
        ],
        validateOnly,
    });

    // 7. Extract created resource

    const resourceName = googleResponse.results?.[0]?.resourceName ?? null;

    if (!validateOnly && !resourceName) {
        throw new GoogleAdsCreationError(
            "Google Ads did not return the Ad Group resource name.",
            502,
            googleResponse,
        );
    }

    return {
        resourceName,
        resourceId: resourceName?.split("/").at(-1) ?? null,
        validateOnly,
        googleResponse,
    };
}

// ==========================================
// GOOGLE ADS RESPONSIVE SEARCH AD CREATION
// ==========================================

export async function createGoogleAdsResponsiveSearchAd(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsResponsiveSearchAdInput,
): Promise<GoogleAdsCreatedResource> {
    // 1. Validate Ad Group resource name

    const adGroupPrefix = `customers/${context.customerId}/adGroups/`;

    const adGroupId = input.adGroupResourceName?.startsWith(adGroupPrefix)
        ? input.adGroupResourceName.slice(adGroupPrefix.length)
        : "";

    if (!/^\d+$/.test(adGroupId)) {
        throw new GoogleAdsCreationError(
            "Invalid Ad Group resource name or account mismatch.",
            400,
        );
    }

    // 2. Validate headlines

    if (
        !Array.isArray(input[`headlines`]) ||
        input[`headlines`].length < 3 ||
        input[`headlines`].length > 15 ||
        !input[`headlines`].every(
            (item) =>
                typeof item === "string" &&
                item.trim().length > 0 &&
                item.trim().length <= 30,
        )
    ) {
        throw new GoogleAdsCreationError(
            "Provide 3–15 headlines, each containing 1–30 characters.",
            400,
        );
    }

    const headlines = input[`headlines`].map((item: any) => item.trim());

    if (
        new Set(headlines.map((item) => item.toLowerCase())).size !==
        headlines.length
    ) {
        throw new GoogleAdsCreationError("Headlines must be unique.", 400);
    }

    // 3. Validate descriptions

    if (
        !Array.isArray(input[`descriptions`]) ||
        input[`descriptions`].length < 2 ||
        input[`descriptions`].length > 4 ||
        !input[`descriptions`].every(
            (item) =>
                typeof item === "string" &&
                item.trim().length > 0 &&
                item.trim().length <= 90,
        )
    ) {
        throw new GoogleAdsCreationError(
            "Provide 2–4 descriptions, each containing 1–90 characters.",
            400,
        );
    }

    const descriptions = input.descriptions.map((item: any) => item.trim());

    if (
        new Set(descriptions.map((item) => item.toLowerCase())).size !==
        descriptions.length
    ) {
        throw new GoogleAdsCreationError("Descriptions must be unique.", 400);
    }

    // 4. Validate final URL

    let parsedUrl: URL;

    try {
        parsedUrl = new URL(input.finalUrl.trim());
    } catch {
        throw new GoogleAdsCreationError("Provide a valid final URL.", 400);
    }

    if (
        !["http:", "https:"].includes(parsedUrl.protocol) ||
        !parsedUrl.hostname
    ) {
        throw new GoogleAdsCreationError("Final URL must use HTTP or HTTPS.", 400);
    }

    // 5. Validate optional display paths

    for (const [field, value] of [
        ["path1", input.path1],
        ["path2", input.path2],
    ] as const) {
        if (
            value !== undefined &&
            (typeof value !== "string" || !value.trim() || value.trim().length > 15)
        ) {
            throw new GoogleAdsCreationError(
                `${field} must contain 1–15 characters.`,
                400,
            );
        }
    }

    if (input.path2 && !input.path1) {
        throw new GoogleAdsCreationError(
            "path1 is required when path2 is provided.",
            400,
        );
    }

    // 6. Validate mutation mode

    const validateOnly = input.validateOnly !== false;

    if (!validateOnly && input.confirm !== true) {
        throw new GoogleAdsCreationError(
            "Live Ad creation requires validateOnly:false and confirm:true.",
            400,
        );
    }

    // 7. Prepare Responsive Search Ad

    const responsiveSearchAd: Record<string, unknown> = {
        headlines: headlines.map((text) => ({ text })),
        descriptions: descriptions.map((text) => ({ text })),
    };

    if (input.path1) {
        responsiveSearchAd[`path1`] = input.path1.trim();
    }

    if (input.path2) {
        responsiveSearchAd[`path2`] = input.path2.trim();
    }

    // 8. Create Ad Group Ad

    const googleResponse = await googleAdsMutate(context, "adGroupAds:mutate", {
        operations: [
            {
                create: {
                    adGroup: input[`adGroupResourceName`],
                    status: "PAUSED",
                    ad: {
                        finalUrls: [parsedUrl.toString()],
                        responsiveSearchAd,
                    },
                },
            },
        ],
        validateOnly,
    });

    // 9. Extract created resource

    const resourceName = googleResponse.results?.[0]?.resourceName ?? null;

    if (!validateOnly && !resourceName) {
        throw new GoogleAdsCreationError(
            "Google Ads did not return the Ad Group Ad resource name.",
            502,
            googleResponse,
        );
    }

    const resourceKey = resourceName?.split("/").at(-1) ?? null;

    // Google AdGroupAd resource format:
    // customers/{customerId}/adGroupAds/{adGroupId}~{adId}

    const resourceId = resourceKey?.split("~").at(-1) ?? null;

    // 10. Return created resource

    return {
        resourceName,
        resourceId,
        validateOnly,
        googleResponse,
    };
}

// ==========================================
// GOOGLE ADS RESPONSIVE DISPLAY AD CREATION
// ==========================================

export async function createGoogleAdsResponsiveDisplayAd(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsResponsiveDisplayAdInput,
): Promise<GoogleAdsCreatedResource> {
    // 1. Validate Ad Group resource name

    const adGroupPrefix = `customers/${context.customerId}/adGroups/`;

    const adGroupId = input.adGroupResourceName?.startsWith(adGroupPrefix)
        ? input.adGroupResourceName.slice(adGroupPrefix.length)
        : "";

    if (!/^\d+$/.test(adGroupId)) {
        throw new GoogleAdsCreationError(
            "Invalid Display Ad Group resource name.",
            400,
        );
    }

    // 2. Validate final URLs

    if (!Array.isArray(input.finalUrls) || input.finalUrls.length === 0) {
        throw new GoogleAdsCreationError(
            "At least one final URL is required.",
            400,
        );
    }

    const finalUrls = input[`finalUrls`].map((value) => {
        try {
            const url = new URL(value);

            if (!["http:", "https:"].includes(url.protocol)) {
                throw new Error();
            }

            return url.toString();
        } catch {
            throw new GoogleAdsCreationError(`Invalid final URL: ${value}`, 400);
        }
    });

    // 3. Validate image assets

    const validateImageAssets = (
        resources: string[],
        fieldName: string,
    ): string[] => {
        if (!Array.isArray(resources) || resources.length === 0) {
            throw new GoogleAdsCreationError(
                `${fieldName} requires at least one image asset.`,
                400,
            );
        }

        return resources.map((resourceName) => {
            const prefix = `customers/${context.customerId}/assets/`;

            const assetId = resourceName?.startsWith(prefix)
                ? resourceName.slice(prefix.length)
                : "";

            if (!/^\d+$/.test(assetId)) {
                throw new GoogleAdsCreationError(
                    `Invalid ${fieldName} resource name or account mismatch.`,
                    400,
                );
            }

            return resourceName;
        });
    };

    const marketingImages = validateImageAssets(
        input.marketingImageAssetResourceNames,
        "Marketing images",
    );

    const squareMarketingImages = validateImageAssets(
        input.squareMarketingImageAssetResourceNames,
        "Square marketing images",
    );

    if (marketingImages.length + squareMarketingImages.length > 15) {
        throw new GoogleAdsCreationError(
            "A Responsive Display Ad supports at most 15 combined marketing images.",
            400,
        );
    }

    // 4. Validate headlines

    if (
        !Array.isArray(input.headlines) ||
        input.headlines.length < 1 ||
        input.headlines.length > 5 ||
        !input.headlines.every(
            (value) =>
                typeof value === "string" &&
                value.trim().length > 0 &&
                value.trim().length <= 30,
        )
    ) {
        throw new GoogleAdsCreationError(
            "Provide 1–5 headlines, each containing 1–30 characters.",
            400,
        );
    }

    // 5. Validate long headline

    const longHeadline = input.longHeadline?.trim();

    if (!longHeadline || longHeadline.length > 90) {
        throw new GoogleAdsCreationError(
            "Long headline is required and must not exceed 90 characters.",
            400,
        );
    }

    // 6. Validate descriptions

    if (
        !Array.isArray(input[`descriptions`]) ||
        input[`descriptions`].length < 1 ||
        input[`descriptions`].length > 5 ||
        !input[`descriptions`].every(
            (value) =>
                typeof value === "string" &&
                value.trim().length > 0 &&
                value.trim().length <= 90,
        )
    ) {
        throw new GoogleAdsCreationError(
            "Provide 1–5 descriptions, each containing 1–90 characters.",
            400,
        );
    }

    // 7. Validate business name

    const businessName = input[`businessName`]?.trim();

    if (!businessName || businessName.length > 25) {
        throw new GoogleAdsCreationError(
            "Business name is required and must not exceed 25 characters.",
            400,
        );
    }

    // 8. Validate optional logo assets

    const logoImages = input[`logoAssetResourceNames`] ?? [];

    const squareLogoImages = input[`squareLogoAssetResourceNames`] ?? [];

    for (const resourceName of [...logoImages, ...squareLogoImages]) {
        const prefix = `customers/${context.customerId}/assets/`;

        const assetId = resourceName?.startsWith(prefix)
            ? resourceName.slice(prefix.length)
            : "";

        if (!/^\d+$/.test(assetId)) {
            throw new GoogleAdsCreationError(
                "Invalid logo asset resource name or account mismatch.",
                400,
            );
        }
    }

    if (logoImages.length > 5 || squareLogoImages.length > 5) {
        throw new GoogleAdsCreationError(
            "At most 5 logo assets of each type can be provided.",
            400,
        );
    }

    // 9. Validate mutation mode

    const validateOnly = resolveAssetValidateOnly(input);

    // 10. Prepare Responsive Display Ad

    const responsiveDisplayAd: Record<string, unknown> = {
        marketingImages: marketingImages.map((asset) => ({
            asset,
        })),

        squareMarketingImages: squareMarketingImages.map((asset) => ({
            asset,
        })),

        headlines: input[`headlines`].map((text) => ({
            text: text.trim(),
        })),

        longHeadline: {
            text: longHeadline,
        },

        descriptions: input[`descriptions`].map((text) => ({
            text: text.trim(),
        })),

        businessName,
    };

    if (logoImages.length > 0) {
        responsiveDisplayAd[`logoImages`] = logoImages.map((asset) => ({ asset }));
    }

    if (squareLogoImages.length > 0) {
        responsiveDisplayAd[`squareLogoImages`] = squareLogoImages.map((asset) => ({
            asset,
        }));
    }

    // 11. Create Ad Group Ad

    const googleResponse = await googleAdsMutate(context, "adGroupAds:mutate", {
        operations: [
            {
                create: {
                    adGroup: input.adGroupResourceName,
                    status: "PAUSED",
                    ad: {
                        finalUrls,
                        responsiveDisplayAd,
                    },
                },
            },
        ],
        validateOnly,
    });

    // 12. Extract created resource

    const resourceName = googleResponse.results?.[0]?.resourceName ?? null;

    if (!validateOnly && !resourceName) {
        throw new GoogleAdsCreationError(
            "Google Ads did not return the Responsive Display Ad resource name.",
            502,
            googleResponse,
        );
    }

    return {
        resourceName,
        resourceId: resourceName?.split("/").at(-1) ?? null,
        validateOnly,
        googleResponse,
    };
}

// ==========================================
// BUILD GOOGLE ADS SEARCH RSA OPERATION
// ==========================================

export function buildGoogleAdsSearchRSAOperation(
    context: GoogleAdsCreationContext,
    input: BuildGoogleAdsSearchRSAOperationInput,
): GoogleAdsMutateOperation {
    // 1. Validate Ad Group resource name.
    // Supports existing and temporary Ad Group IDs.

    const adGroupPrefix = `customers/${context.customerId}/adGroups/`;

    const adGroupId = input.adGroupResourceName?.startsWith(adGroupPrefix)
        ? input.adGroupResourceName.slice(adGroupPrefix.length)
        : "";

    if (!/^(?:[1-9]\d*|-[1-9]\d*)$/.test(adGroupId)) {
        throw new GoogleAdsCreationError(
            "Invalid Ad Group resource name or account mismatch.",
            400,
        );
    }

    // 2. Validate headlines.

    if (
        !Array.isArray(input.headlines) ||
        input.headlines.length < 3 ||
        input.headlines.length > 15 ||
        !input.headlines.every(
            (item) =>
                typeof item === "string" &&
                item.trim().length > 0 &&
                item.trim().length <= 30,
        )
    ) {
        throw new GoogleAdsCreationError(
            "Provide 3–15 headlines, each containing 1–30 characters.",
            400,
        );
    }

    const headlines = input.headlines.map((item) => item.trim());

    if (
        new Set(headlines.map((item) => item.toLowerCase())).size !==
        headlines.length
    ) {
        throw new GoogleAdsCreationError("Headlines must be unique.", 400);
    }

    // 3. Validate descriptions.

    if (
        !Array.isArray(input[`descriptions`]) ||
        input[`descriptions`].length < 2 ||
        input[`descriptions`].length > 4 ||
        !input[`descriptions`].every(
            (item) =>
                typeof item === "string" &&
                item.trim().length > 0 &&
                item.trim().length <= 90,
        )
    ) {
        throw new GoogleAdsCreationError(
            "Provide 2–4 descriptions, each containing 1–90 characters.",
            400,
        );
    }

    const descriptions = input.descriptions.map((item) => item.trim());

    if (
        new Set(descriptions.map((item) => item.toLowerCase())).size !==
        descriptions.length
    ) {
        throw new GoogleAdsCreationError("Descriptions must be unique.", 400);
    }

    // 4. Validate final URL.

    let parsedUrl: URL;

    try {
        parsedUrl = new URL(input.finalUrl.trim());
    } catch {
        throw new GoogleAdsCreationError("Provide a valid final URL.", 400);
    }

    if (
        !["http:", "https:"].includes(parsedUrl.protocol) ||
        !parsedUrl.hostname
    ) {
        throw new GoogleAdsCreationError("Final URL must use HTTP or HTTPS.", 400);
    }

    // 5. Validate display paths.

    for (const [field, value] of [
        ["path1", input[`path1`]],
        ["path2", input[`path2`]],
    ] as const) {
        if (
            value !== undefined &&
            (typeof value !== "string" || !value.trim() || value.trim().length > 15)
        ) {
            throw new GoogleAdsCreationError(
                `${field} must contain 1–15 characters.`,
                400,
            );
        }
    }

    if (input.path2 && !input.path1) {
        throw new GoogleAdsCreationError(
            "path1 is required when path2 is provided.",
            400,
        );
    }

    // 6. Prepare Responsive Search Ad configuration.

    const responsiveSearchAd: Record<string, unknown> = {
        headlines: headlines.map((text) => ({ text })),

        descriptions: descriptions.map((text) => ({ text })),
    };

    if (input[`path1`]) {
        responsiveSearchAd[`path1`] = input[`path1`].trim();
    }

    if (input[`path2`]) {
        responsiveSearchAd[`path2`] = input[`path2`].trim();
    }

    // 7. Build Ad Group Ad operation.

    const operation: GoogleAdsMutateOperation = {
        adGroupAdOperation: {
            create: {
                adGroup: input.adGroupResourceName,

                status: "PAUSED",

                ad: {
                    finalUrls: [parsedUrl.toString()],

                    responsiveSearchAd,
                },
            },
        },
    };

    // 8. Return the operation.

    return operation;
}

// ==========================================
// GOOGLE ADS APP CAMPAIGN FLOW
// ==========================================

export async function createGoogleAdsAppCampaignFlow(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsAppCampaignFlowInput,
): Promise<GoogleAdsAppCampaignFlowResult> {
    const validateOnly = input.validateOnly !== false;
    if (!validateOnly && input.confirm !== true) {
        throw new GoogleAdsCreationError(
            "Live Google App campaign creation requires explicit confirmation.",
            400,
        );
    }

    const campaignName = input.campaign.name?.trim();
    if (!campaignName || campaignName.length > 255) {
        throw new GoogleAdsCreationError("A valid App campaign name is required.", 400);
    }
    if (!["APP_CAMPAIGN", "APP_CAMPAIGN_FOR_ENGAGEMENT", "APP_CAMPAIGN_FOR_PRE_REGISTRATION"].includes(input.campaign.subtype)) {
        throw new GoogleAdsCreationError("Unsupported Google App campaign subtype.", 400);
    }
    if (!["GOOGLE_APP_STORE", "APPLE_APP_STORE"].includes(input.campaign.appStore)) {
        throw new GoogleAdsCreationError("Select a supported Google App store.", 400);
    }
    if (input.campaign.appStore === "GOOGLE_APP_STORE") {
        if (!/^[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(input.campaign.appId.trim())) {
            throw new GoogleAdsCreationError("Provide a valid Android application package name.", 400);
        }
    } else if (!/^\d{7,12}$/.test(input.campaign.appId.trim())) {
        throw new GoogleAdsCreationError("Provide a valid numeric iOS App Store ID.", 400);
    }

    const supportedStrategies = [
        "MAXIMIZE_CONVERSIONS",
        "TARGET_CPA",
        "MAXIMIZE_CONVERSION_VALUE",
        "TARGET_ROAS",
    ];
    const goalType = input.campaign.biddingStrategyGoalType;
    const goalsBySubtype: Record<
        typeof input.campaign.subtype,
        readonly CreateGoogleAdsAppCampaignFlowInput["campaign"]["biddingStrategyGoalType"][]
    > = {
        APP_CAMPAIGN: [
            "OPTIMIZE_INSTALLS_TARGET_INSTALL_COST",
            "OPTIMIZE_INSTALLS_WITHOUT_TARGET_INSTALL_COST",
            "OPTIMIZE_IN_APP_CONVERSIONS_TARGET_INSTALL_COST",
            "OPTIMIZE_IN_APP_CONVERSIONS_WITHOUT_TARGET_INSTALL_COST",
            "OPTIMIZE_RETURN_ON_ADVERTISING_SPEND",
        ],
        APP_CAMPAIGN_FOR_ENGAGEMENT: [
            "OPTIMIZE_IN_APP_CONVERSIONS_TARGET_INSTALL_COST",
            "OPTIMIZE_IN_APP_CONVERSIONS_WITHOUT_TARGET_INSTALL_COST",
            "OPTIMIZE_IN_APP_CONVERSIONS",
            "OPTIMIZE_RETURN_ON_ADVERTISING_SPEND",
        ],
        APP_CAMPAIGN_FOR_PRE_REGISTRATION: [
            "OPTIMIZE_PRE_REGISTRATION_CONVERSION_VOLUME",
        ],
    };
    if (!goalsBySubtype[input.campaign.subtype].includes(goalType)) {
        throw new GoogleAdsCreationError(
            "The selected App campaign bidding goal is not supported for this campaign subtype.",
            400,
        );
    }
    const biddingStrategy = input.campaign.biddingStrategy?.trim().toUpperCase();
    if (!biddingStrategy || !supportedStrategies.includes(biddingStrategy)) {
        throw new GoogleAdsCreationError("Unsupported Google App campaign bidding strategy.", 400);
    }
    const strategyByGoal: Record<
        CreateGoogleAdsAppCampaignFlowInput["campaign"]["biddingStrategyGoalType"],
        readonly string[]
    > = {
        OPTIMIZE_INSTALLS_TARGET_INSTALL_COST: ["TARGET_CPA"],
        OPTIMIZE_INSTALLS_WITHOUT_TARGET_INSTALL_COST: ["MAXIMIZE_CONVERSIONS"],
        OPTIMIZE_IN_APP_CONVERSIONS_TARGET_INSTALL_COST: ["TARGET_CPA"],
        OPTIMIZE_IN_APP_CONVERSIONS_WITHOUT_TARGET_INSTALL_COST: ["MAXIMIZE_CONVERSIONS"],
        OPTIMIZE_IN_APP_CONVERSIONS: ["MAXIMIZE_CONVERSIONS"],
        OPTIMIZE_RETURN_ON_ADVERTISING_SPEND: ["TARGET_ROAS", "MAXIMIZE_CONVERSION_VALUE"],
        OPTIMIZE_PRE_REGISTRATION_CONVERSION_VOLUME: ["MAXIMIZE_CONVERSIONS"],
    };
    if (!strategyByGoal[goalType].includes(biddingStrategy)) {
        throw new GoogleAdsCreationError(
            "The selected bidding strategy is incompatible with the App campaign bidding goal.",
            400,
        );
    }
    if (biddingStrategy === "TARGET_CPA" && !input.campaign.biddingOptions?.targetCpa) {
        throw new GoogleAdsCreationError("Target CPA is required for App campaigns using TARGET_CPA.", 400);
    }
    if (biddingStrategy === "TARGET_ROAS" && !input.campaign.biddingOptions?.targetRoas) {
        throw new GoogleAdsCreationError("Target ROAS is required for App campaigns using TARGET_ROAS.", 400);
    }
    const politicalStatus = validateGoogleEuPoliticalAdvertisingStatus(
        input.campaign.containsEuPoliticalAdvertising,
        "Google App",
    );

    const adGroupName = input.adGroup.name?.trim();
    if (!adGroupName || adGroupName.length > 255) {
        throw new GoogleAdsCreationError("A valid App Ad Group name is required.", 400);
    }

    let nextTemporaryId = -1;
    const getNextTemporaryId = () => nextTemporaryId--;
    const budgetBuilt = buildGoogleAdsBudgetOperation(context, {
        name: input.budget.name?.trim(),
        amount: input.budget.amount,
    }, getNextTemporaryId());
    if (input.budget.period === "CUSTOM_PERIOD") {
        if (!input.campaign.startDate || !input.campaign.endDate) {
            throw new GoogleAdsCreationError(
                "A custom-period App budget requires campaign start and end dates.",
                400,
            );
        }
        const budgetOperation = isRecord(budgetBuilt.operation.campaignBudgetOperation)
            ? budgetBuilt.operation.campaignBudgetOperation
            : null;
        const budgetCreate = isRecord(budgetOperation?.create)
            ? budgetOperation.create
            : null;
        if (budgetCreate) {
            delete budgetCreate.amountMicros;
            budgetCreate.totalAmountMicros = String(Math.round(input.budget.amount * 1_000_000));
        }
    }

    const campaignResourceName = createGoogleAdsTemporaryResourceName(context, "campaigns", getNextTemporaryId());
    const adGroupResourceName = createGoogleAdsTemporaryResourceName(context, "adGroups", getNextTemporaryId());
    const adResourceName = createGoogleAdsTemporaryResourceName(context, "adGroupAds", getNextTemporaryId());
    const startDate = normalizePmaxCampaignDate(input.campaign.startDate, "App campaign start date", false);
    const endDate = normalizePmaxCampaignDate(input.campaign.endDate, "App campaign end date", true);
    if (startDate && endDate && endDate.date <= startDate.date) {
        throw new GoogleAdsCreationError("App campaign end date must be later than its start date.", 400);
    }

    const biddingConfig = buildBiddingConfig(
        biddingStrategy,
        input.campaign.biddingOptions ?? {},
        "APP",
    );
    const campaignPayload: Record<string, unknown> = {
        resourceName: campaignResourceName,
        name: campaignName,
        advertisingChannelType: "MULTI_CHANNEL",
        advertisingChannelSubType: input.campaign.subtype,
        status: "PAUSED",
        campaignBudget: budgetBuilt.resourceName,
        containsEuPoliticalAdvertising: politicalStatus,
        appCampaignSetting: {
            appId: input.campaign.appId.trim(),
            appStore: input.campaign.appStore,
            biddingStrategyGoalType: goalType,
        },
        ...biddingConfig,
    };
    if (startDate) campaignPayload.startDateTime = startDate.dateTime;
    if (endDate) campaignPayload.endDateTime = endDate.dateTime;

    const operations: GoogleAdsMutateOperation[] = [
        budgetBuilt.operation,
        { campaignOperation: { create: campaignPayload } },
        {
            adGroupOperation: {
                create: {
                    resourceName: adGroupResourceName,
                    name: adGroupName,
                    campaign: campaignResourceName,
                    status: "PAUSED",
                    ...(input.campaign.subtype === "APP_CAMPAIGN_FOR_ENGAGEMENT"
                        ? { audienceSetting: { useAudienceGrouped: true } }
                        : {}),
                },
            },
        },
    ];

    const operationIndexes = {
        budget: 0,
        campaign: 1,
        adGroup: 2,
        locations: [] as number[],
        languages: [] as number[],
        audiences: [] as number[],
        ad: -1,
    };
    for (const location of input.locations ?? []) {
        if (!/^geoTargetConstants\/\d+$/.test(location.geoTargetConstantResourceName)) {
            throw new GoogleAdsCreationError("App campaign includes an invalid location resource.", 400);
        }
        operationIndexes.locations.push(operations.length);
        operations.push({
            campaignCriterionOperation: {
                create: {
                    campaign: campaignResourceName,
                    negative: location.negative === true,
                    location: { geoTargetConstant: location.geoTargetConstantResourceName },
                },
            },
        });
    }
    for (const language of input.languages ?? []) {
        if (!/^languageConstants\/\d+$/.test(language.languageConstantResourceName)) {
            throw new GoogleAdsCreationError("App campaign includes an invalid language resource.", 400);
        }
        operationIndexes.languages.push(operations.length);
        operations.push({
            adGroupCriterionOperation: {
                create: {
                    adGroup: adGroupResourceName,
                    language: { languageConstant: language.languageConstantResourceName },
                },
            },
        });
    }
    for (const audienceResourceName of input.adGroup.audienceResourceNames ?? []) {
        if (!/^customers\/[^/]+\/audiences\/\d+$/.test(audienceResourceName)) {
            throw new GoogleAdsCreationError("App campaign includes an invalid audience resource.", 400);
        }
        operationIndexes.audiences.push(operations.length);
        operations.push({
            adGroupCriterionOperation: {
                create: {
                    adGroup: adGroupResourceName,
                    audience: { audience: audienceResourceName },
                },
            },
        });
    }

    const headlineAssets = validateDemandGenTextList(input.assets.headlineAssets, "App headlines", 1, 5, 30);
    const descriptionAssets = validateDemandGenTextList(input.assets.descriptionAssets, "App descriptions", 1, 5, 90);
    if (headlineAssets.length < 2) {
        throw new GoogleAdsCreationError("Google App campaigns require at least two text headlines.", 400);
    }
    const imageResources = validateGoogleAdsAssetList(context, input.assets.imageAssetResourceNames, "App image assets", 0, 20);
    const videoResources = validateGoogleAdsAssetList(context, input.assets.youtubeVideoAssetResourceNames, "App YouTube video assets", 0, 20);
    if (imageResources.length === 0 && videoResources.length === 0) {
        throw new GoogleAdsCreationError("Google App campaigns require at least one image or YouTube video asset.", 400);
    }
    operationIndexes.ad = operations.length;
    operations.push({
        adGroupAdOperation: {
            create: {
                resourceName: adResourceName,
                adGroup: adGroupResourceName,
                status: "PAUSED",
                ad: {
                    finalUrls: [],
                    appAd: {
                        headlines: headlineAssets.map((text) => ({ text })),
                        descriptions: descriptionAssets.map((text) => ({ text })),
                        images: imageResources.map((asset) => ({ asset })),
                        youtubeVideos: videoResources.map((asset) => ({ asset })),
                    },
                },
            },
        },
    });

    const googleResponse = await googleAdsBulkMutate(context, {
        operations,
        validateOnly,
        confirm: input.confirm,
    });
    const extractRequiredResource = (operationIndex: number, label: string): string => {
        const resourceName = getGoogleAdsBulkMutationResourceName(googleResponse, operationIndex);
        if (!resourceName) {
            throw new GoogleAdsCreationError(
                `Google Ads did not return the ${label} resource name.`,
                502,
                googleResponse,
            );
        }
        return resourceName;
    };
    const extractMultipleResources = (indexes: number[], label: string): string[] =>
        indexes.map((index) => extractRequiredResource(index, label));
    const createdResources = validateOnly ? null : {
        budget: extractRequiredResource(operationIndexes.budget, "App Campaign Budget"),
        campaign: extractRequiredResource(operationIndexes.campaign, "App Campaign"),
        adGroup: extractRequiredResource(operationIndexes.adGroup, "App Ad Group"),
        ad: extractRequiredResource(operationIndexes.ad, "App Ad"),
        locationCriteria: extractMultipleResources(operationIndexes.locations, "App Location Criterion"),
        languageCriteria: extractMultipleResources(operationIndexes.languages, "App Language Criterion"),
        audienceCriteria: extractMultipleResources(operationIndexes.audiences, "App Audience Criterion"),
    };
    return {
        validateOnly,
        operationCount: operations.length,
        temporaryResourceNames: {
            budget: budgetBuilt.resourceName,
            campaign: campaignResourceName,
            adGroup: adGroupResourceName,
            ad: adResourceName,
        },
        createdResources,
        googleResponse,
    };
}

// ==========================================
// GOOGLE ADS DEMAND GEN CAMPAIGN FLOW
// ==========================================

export async function createGoogleAdsDemandGenCampaignFlow(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsDemandGenCampaignFlowInput,
): Promise<GoogleAdsDemandGenCampaignFlowResult> {
    const validateOnly = input.validateOnly !== false;
    if (!validateOnly && input.confirm !== true) {
        throw new GoogleAdsCreationError(
            "Live Demand Gen campaign creation requires explicit confirmation.",
            400,
        );
    }

    const budgetName = input.budget?.name?.trim();
    if (!budgetName || budgetName.length > 255) {
        throw new GoogleAdsCreationError("A valid Demand Gen budget name is required.", 400);
    }
    if (!Number.isFinite(input.budget.amount) || input.budget.amount <= 0) {
        throw new GoogleAdsCreationError("Demand Gen budget must be greater than zero.", 400);
    }
    if (input.budget.period && !["DAILY", "CUSTOM_PERIOD"].includes(input.budget.period)) {
        throw new GoogleAdsCreationError("Demand Gen budget period is not supported.", 400);
    }

    const campaignName = input.campaign?.name?.trim();
    if (!campaignName || campaignName.length > 255) {
        throw new GoogleAdsCreationError("A valid Demand Gen campaign name is required.", 400);
    }
    const biddingStrategy = input.campaign.biddingStrategy?.trim().toUpperCase();
    if (!biddingStrategy ||
        !GOOGLE_ADS_CAMPAIGN_CONFIG.DEMAND_GEN.biddingStrategies.includes(biddingStrategy)) {
        throw new GoogleAdsCreationError(
            `Unsupported Demand Gen bidding strategy: ${input.campaign.biddingStrategy ?? ""}`,
            400,
        );
    }
    const politicalStatus = validateGoogleEuPoliticalAdvertisingStatus(
        input.campaign.containsEuPoliticalAdvertising,
        "Google Demand Gen",
    );

    const adGroupName = input.adGroup?.name?.trim();
    if (!adGroupName || adGroupName.length > 255) {
        throw new GoogleAdsCreationError("A valid Demand Gen Ad Group name is required.", 400);
    }
    const adFormat = input.ad?.format?.trim().toUpperCase();
    if (!["MULTI_ASSET", "VIDEO_RESPONSIVE", "CAROUSEL"].includes(adFormat)) {
        throw new GoogleAdsCreationError(
            "Demand Gen ad format must be MULTI_ASSET, VIDEO_RESPONSIVE or CAROUSEL.",
            400,
        );
    }
    const finalUrl = validateDemandGenFinalUrl(input.ad.finalUrl);
    const businessName = input.ad.businessName?.trim();
    if (!businessName || businessName.length > 25) {
        throw new GoogleAdsCreationError(
            "Demand Gen business name is required and must not exceed 25 characters.",
            400,
        );
    }

    let nextTemporaryId = -1;
    const getNextTemporaryId = (): number => nextTemporaryId--;
    const budgetBuilt = buildGoogleAdsBudgetOperation(context, {
        name: budgetName,
        amount: input.budget.amount,
    }, getNextTemporaryId());
    if (input.budget.period === "CUSTOM_PERIOD") {
        if (!input.campaign.startDate || !input.campaign.endDate) {
            throw new GoogleAdsCreationError(
                "A custom-period Demand Gen budget requires campaign start and end dates.",
                400,
            );
        }
        const budgetOperation = isRecord(budgetBuilt.operation.campaignBudgetOperation)
            ? budgetBuilt.operation.campaignBudgetOperation
            : null;
        const budgetCreate = isRecord(budgetOperation?.create)
            ? budgetOperation.create
            : null;
        if (budgetCreate) {
            delete budgetCreate.amountMicros;
            budgetCreate.totalAmountMicros = String(
                Math.round(input.budget.amount * 1_000_000),
            );
        }
    }

    const biddingConfig = buildBiddingConfig(
        biddingStrategy,
        input.campaign.biddingOptions ?? {},
        "DEMAND_GEN",
    );
    const campaignResourceName = createGoogleAdsTemporaryResourceName(
        context,
        "campaigns",
        getNextTemporaryId(),
    );
    const startDate = normalizePmaxCampaignDate(
        input.campaign.startDate,
        "Demand Gen campaign start date",
        false,
    );
    const endDate = normalizePmaxCampaignDate(
        input.campaign.endDate,
        "Demand Gen campaign end date",
        true,
    );
    if (startDate && endDate && endDate.date <= startDate.date) {
        throw new GoogleAdsCreationError(
            "Demand Gen campaign end date must be later than its start date.",
            400,
        );
    }
    const campaignPayload: Record<string, unknown> = {
        resourceName: campaignResourceName,
        name: campaignName,
        advertisingChannelType: "DEMAND_GEN",
        status: "PAUSED",
        campaignBudget: budgetBuilt.resourceName,
        containsEuPoliticalAdvertising: politicalStatus,
        ...biddingConfig,
    };
    if (startDate) campaignPayload.startDateTime = startDate.dateTime;
    if (endDate) campaignPayload.endDateTime = endDate.dateTime;

    const adGroupResourceName = createGoogleAdsTemporaryResourceName(
        context,
        "adGroups",
        getNextTemporaryId(),
    );
    const channelControls = input.adGroup.channelControls;
    const adGroupPayload: Record<string, unknown> = {
        resourceName: adGroupResourceName,
        name: adGroupName,
        campaign: campaignResourceName,
        status: "PAUSED",
    };
    if (channelControls) {
        adGroupPayload.demandGenAdGroupSettings = {
            channelControls: {
                youtubeInFeed: channelControls.youtubeInFeed === true,
                youtubeInStream: channelControls.youtubeInStream === true,
                youtubeShorts: channelControls.youtubeShorts === true,
                discover: channelControls.discover === true,
                gmail: channelControls.gmail === true,
                display: channelControls.display === true,
                maps: channelControls.maps === true,
            },
        };
    }

    const operations: GoogleAdsMutateOperation[] = [
        budgetBuilt.operation,
        { campaignOperation: { create: campaignPayload } },
        { adGroupOperation: { create: adGroupPayload } },
    ];

    for (const location of input.locations ?? []) {
        const resourceName = location.geoTargetConstantResourceName?.trim();
        if (!/^geoTargetConstants\/\d+$/.test(resourceName)) {
            throw new GoogleAdsCreationError("Demand Gen includes an invalid location resource.", 400);
        }
        operations.push({
            campaignCriterionOperation: {
                create: {
                    campaign: campaignResourceName,
                    negative: location.negative === true,
                    location: { geoTargetConstant: resourceName },
                },
            },
        });
    }

    for (const language of input.languageResourceNames ?? []) {
        const resourceName = language.languageConstantResourceName?.trim();
        if (!/^languageConstants\/\d+$/.test(resourceName)) {
            throw new GoogleAdsCreationError("Demand Gen includes an invalid language resource.", 400);
        }
        operations.push({
            adGroupCriterionOperation: {
                create: {
                    adGroup: adGroupResourceName,
                    language: { languageConstant: resourceName },
                },
            },
        });
    }

    for (const audienceResourceName of input.adGroup.audienceResourceNames ?? []) {
        const resourceName = audienceResourceName.trim();
        if (!/^customers\/[^/]+\/audiences\/\d+$/.test(resourceName) &&
            !/^customers\/[^/]+\/userLists\/\d+$/.test(resourceName)) {
            throw new GoogleAdsCreationError("Demand Gen includes an invalid audience resource.", 400);
        }
        operations.push({
            adGroupCriterionOperation: {
                create: {
                    adGroup: adGroupResourceName,
                    audience: resourceName.includes("/audiences/")
                        ? { audience: resourceName }
                        : { userList: { userList: resourceName } },
                },
            },
        });
    }

    const adConfiguration: Record<string, unknown> = { businessName: input.ad.businessName };
    if (adFormat === "MULTI_ASSET") {
        const headlines = validateDemandGenTextList(input.ad.headlines ?? [], "Demand Gen headlines", 1, 5, 30);
        const descriptions = validateDemandGenTextList(input.ad.descriptions ?? [], "Demand Gen descriptions", 1, 5, 90);
        const marketingImages = validateGoogleAdsAssetList(context, input.ad.marketingImageAssetResourceNames ?? [], "Demand Gen marketing images", 0, 20);
        const squareImages = validateGoogleAdsAssetList(context, input.ad.squareMarketingImageAssetResourceNames ?? [], "Demand Gen square images", 0, 20);
        if (marketingImages.length + squareImages.length === 0) {
            throw new GoogleAdsCreationError(
                "Demand Gen multi-asset ads require at least one landscape or square marketing image.",
                400,
            );
        }
        const logoImages = validateGoogleAdsAssetList(context, input.ad.logoAssetResourceNames ?? [], "Demand Gen logo images", validateOnly ? 0 : 1, 5);
        adConfiguration.headlines = headlines.map((text) => ({ text }));
        adConfiguration.descriptions = descriptions.map((text) => ({ text }));
        adConfiguration.marketingImages = marketingImages.map((asset) => ({ asset }));
        adConfiguration.squareMarketingImages = squareImages.map((asset) => ({ asset }));
        adConfiguration.portraitMarketingImages = validateGoogleAdsAssetList(context, input.ad.portraitMarketingImageAssetResourceNames ?? [], "Demand Gen portrait images", 0, 20).map((asset) => ({ asset }));
        adConfiguration.tallPortraitMarketingImages = validateGoogleAdsAssetList(context, input.ad.tallPortraitMarketingImageAssetResourceNames ?? [], "Demand Gen tall portrait images", 0, 20).map((asset) => ({ asset }));
        if (logoImages.length > 0) {
            adConfiguration.logoImages = logoImages.map((asset) => ({ asset }));
        }
    } else if (adFormat === "VIDEO_RESPONSIVE") {
        const videos = validateGoogleAdsAssetList(context, input.ad.youtubeVideoAssetResourceNames ?? [], "Demand Gen YouTube videos", validateOnly ? 0 : 1, 10);
        const logos = validateGoogleAdsAssetList(context, input.ad.logoAssetResourceNames ?? [], "Demand Gen video logos", validateOnly ? 0 : 1, 5);
        if (videos.length > 0) {
            adConfiguration.videos = videos.map((asset) => ({ asset }));
        }
        if (logos.length > 0) {
            adConfiguration.logoImages = logos.map((asset) => ({ asset }));
        }
        const headlines = validateDemandGenTextList(input.ad.headlines ?? [], "Demand Gen video headlines", 1, 5, 30);
        const descriptions = validateDemandGenTextList(input.ad.descriptions ?? [], "Demand Gen video descriptions", 1, 5, 90);
        adConfiguration.headlines = headlines.map((text) => ({ text }));
        adConfiguration.descriptions = descriptions.map((text) => ({ text }));
    } else {
        const headline = input.ad.headline?.trim();
        const description = input.ad.description?.trim();
        if (!headline || headline.length > 40 || !description || description.length > 40) {
            throw new GoogleAdsCreationError(
                "Demand Gen carousel headline and description are required and must not exceed 40 characters.",
                400,
            );
        }
        const logos = validateGoogleAdsAssetList(context, input.ad.logoAssetResourceNames ?? [], "Demand Gen carousel logos", validateOnly ? 0 : 1, 5);
        const cards = validateGoogleAdsAssetList(context, input.ad.carouselCardAssetResourceNames ?? [], "Demand Gen carousel cards", validateOnly ? 0 : 2, 10);
        if (validateOnly && cards.length === 1) {
            throw new GoogleAdsCreationError(
                "Demand Gen carousel preflight may omit cards or include 2–10 cards; a single card is not a valid carousel.",
                400,
            );
        }
        if (logos.length > 0) {
            adConfiguration.logoImage = { asset: logos[0] };
        }
        adConfiguration.headline = { text: headline };
        adConfiguration.description = { text: description };
        if (cards.length > 0) {
            adConfiguration.carouselCards = cards.map((asset) => ({ asset }));
        }
    }
    if (input.ad.callToActionText?.trim()) {
        adConfiguration.callToActionText = input.ad.callToActionText.trim().slice(0, 30);
    }

    const adResourceName = createGoogleAdsTemporaryResourceName(
        context,
        "adGroupAds",
        getNextTemporaryId(),
    );
    const adField =
        adFormat === "MULTI_ASSET"
            ? "demandGenMultiAssetAd"
            : adFormat === "VIDEO_RESPONSIVE"
                ? "demandGenVideoResponsiveAd"
                : "demandGenCarouselAd";
    operations.push({
        adGroupAdOperation: {
            create: {
                resourceName: adResourceName,
                adGroup: adGroupResourceName,
                status: "PAUSED",
                ad: {
                    finalUrls: [finalUrl],
                    [adField]: adConfiguration,
                },
            },
        },
    });

    const googleResponse = await googleAdsBulkMutate(context, {
        operations,
        validateOnly,
        confirm: input.confirm,
    });

    const operationIndexes = {
        budget: 0,
        campaign: 1,
        adGroup: 2,
    };
    const createdResources = validateOnly
        ? null
        : {
            budget: getGoogleAdsBulkMutationResourceName(googleResponse, operationIndexes.budget) ?? "",
            campaign: getGoogleAdsBulkMutationResourceName(googleResponse, operationIndexes.campaign) ?? "",
            adGroup: getGoogleAdsBulkMutationResourceName(googleResponse, operationIndexes.adGroup) ?? "",
            ad: getGoogleAdsBulkMutationResourceName(googleResponse, operations.length - 1) ?? "",
            locationCriteria: [],
            languageCriteria: [],
            audienceCriteria: [],
        };

    return {
        validateOnly,
        operationCount: operations.length,
        temporaryResourceNames: {
            budget: budgetBuilt.resourceName,
            campaign: campaignResourceName,
            adGroup: adGroupResourceName,
            ad: adResourceName,
        },
        createdResources,
        googleResponse,
    };
}

// ==========================================
// GOOGLE ADS SEARCH CAMPAIGN FLOW
// ==========================================

export async function createGoogleAdsCampaignFlow(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsSearchCampaignFlowInput,
): Promise<GoogleAdsSearchCampaignFlowResult> {
    // ======================================
    // 1. VALIDATE MUTATION MODE
    // ======================================

    const validateOnly = input.validateOnly !== false;

    if (!validateOnly && input.confirm !== true) {
        throw new GoogleAdsCreationError(
            "Live Search campaign creation requires validateOnly:false and confirm:true.",
            400,
        );
    }

    // ======================================
    // 2. GENERATE UNIQUE TEMPORARY IDS
    // ======================================

    let nextTemporaryId = -1;

    const getNextTemporaryId = (): number => {
        return nextTemporaryId--;
    };

    // ======================================
    // 3. BUILD CAMPAIGN BUDGET OPERATION
    // ======================================

    const budgetBuilt = buildGoogleAdsBudgetOperation(
        context,
        input.budget,
        getNextTemporaryId(),
    );

    // ======================================
    // 4. BUILD CAMPAIGN + BIDDING OPERATION
    // ======================================

    const campaignBuilt = buildGoogleAdsSearchCampaignOperation(
        context,
        {
            campaignName: input.campaign.name,

            budgetResourceName: budgetBuilt.resourceName,

            biddingStrategy: input.campaign.biddingStrategy,

            biddingOptions: input.campaign.biddingOptions,
            containsEuPoliticalAdvertising: input.campaign.containsEuPoliticalAdvertising,
            startDate: input.campaign.startDate,
            endDate: input.campaign.endDate,
            networkSettings: input.campaign.networkSettings,
        },
        getNextTemporaryId(),
    );

    // ======================================
    // 5. BUILD AD GROUP OPERATION
    // ======================================

    const adGroupBuilt = buildGoogleAdsSearchAdGroupOperation(
        context,
        {
            name: input.adGroup.name,

            campaignResourceName: campaignBuilt.resourceName,
        },
        getNextTemporaryId(),
    );

    // ======================================
    // 6. BUILD LOCATION TARGETING OPERATIONS
    // ======================================

    const locationOperations = input.locations?.length
        ? buildGoogleAdsSearchLocationTargetOperations(context, {
            campaignResourceName: campaignBuilt.resourceName,

            locations: input.locations,
        })
        : [];

    const normalizedProximities = normalizeGoogleAdsProximityTargets(input.proximities);
    if ((input.locations?.length ?? 0) + normalizedProximities.length > 1000) {
        throw new GoogleAdsCreationError(
            "Provide no more than 1000 combined Google Ads location and proximity targets.",
            400,
        );
    }
    const proximityOperations = normalizedProximities.length
        ? buildGoogleAdsProximityTargetOperations(
            context,
            campaignBuilt.resourceName,
            normalizedProximities,
        )
        : [];

    // ======================================
    // 7. BUILD POSITIVE KEYWORD OPERATIONS
    // ======================================

    const positiveKeywordOperations =
        buildGoogleAdsSearchPositiveKeywordOperations(context, {
            adGroupResourceName: adGroupBuilt.resourceName,

            keywords: input.keywords.positive,
        });

    // ======================================
    // 8. BUILD NEGATIVE KEYWORD OPERATIONS
    // ======================================

    const negativeKeywordOperations = input.keywords.negative?.length
        ? buildGoogleAdsSearchNegativeKeywordOperations(context, {
            adGroupResourceName: adGroupBuilt.resourceName,

            keywords: input.keywords.negative,
        })
        : [];

    // ======================================
    // 9. BUILD RESPONSIVE SEARCH AD OPERATION
    // ======================================

    const rsaOperation = buildGoogleAdsSearchRSAOperation(context, {
        adGroupResourceName: adGroupBuilt.resourceName,

        finalUrl: input.ad.finalUrl,

        headlines: input.ad.headlines,

        descriptions: input.ad.descriptions,

        path1: input.ad.path1,

        path2: input.ad.path2,
    });

    // ======================================
    // 10. ASSEMBLE OPERATIONS BY RESOURCE TYPE
    // ======================================

    const operations: GoogleAdsMutateOperation[] = [];

    const operationIndexes = {
        budget: -1,
        campaign: -1,
        locationCriteria: [] as number[],
        proximityCriteria: [] as number[],
        adGroup: -1,
        positiveKeywords: [] as number[],
        negativeKeywords: [] as number[],
        responsiveSearchAd: -1,
    };

    // A. Campaign Budget

    operationIndexes.budget = operations.length;
    operations.push(budgetBuilt.operation);

    // B. Campaign

    operationIndexes.campaign = operations.length;
    operations.push(campaignBuilt.operation);

    // C. Campaign Criteria (Location Targeting)

    for (const operation of locationOperations) {
        operationIndexes.locationCriteria.push(operations.length);
        operations.push(operation);
    }

    for (const operation of proximityOperations) {
        operationIndexes.proximityCriteria.push(operations.length);
        operations.push(operation);
    }

    // D. Ad Group

    operationIndexes.adGroup = operations.length;
    operations.push(adGroupBuilt.operation);

    // E. Ad Group Criteria (Positive Keywords)

    for (const operation of positiveKeywordOperations) {
        operationIndexes.positiveKeywords.push(operations.length);

        operations.push(operation);
    }

    // F. Ad Group Criteria (Negative Keywords)

    for (const operation of negativeKeywordOperations) {
        operationIndexes.negativeKeywords.push(operations.length);

        operations.push(operation);
    }

    // G. Ad Group Ad (Responsive Search Ad)

    operationIndexes.responsiveSearchAd = operations.length;

    operations.push(rsaOperation);

    // ======================================
    // 11. SUBMIT SINGLE BULK MUTATION
    // ======================================

    const googleResponse = await googleAdsBulkMutate(context, {
        operations,
        validateOnly,
        confirm: input.confirm,
    });

    // ======================================
    // 12. RETURN VALIDATION RESULT
    // OR EXTRACT LIVE CREATED RESOURCES
    // ======================================

    if (validateOnly) {
        return {
            validateOnly: true,

            operationCount: operations.length,

            temporaryResourceNames: {
                budget: budgetBuilt.resourceName,
                campaign: campaignBuilt.resourceName,
                adGroup: adGroupBuilt.resourceName,
            },

            createdResources: null,

            googleResponse,
        };
    }

    // Extract a resource name from a specific
    // operation response.

    const extractResourceName = (
        operationIndex: number,
        resourceLabel: string,
    ): string => {
        const resourceName = getGoogleAdsBulkMutationResourceName(
            googleResponse,
            operationIndex,
        );

        if (!resourceName) {
            throw new GoogleAdsCreationError(
                `Google Ads did not return the ${resourceLabel} resource name.`,
                502,
                googleResponse,
            );
        }

        return resourceName;
    };

    const extractMultipleResourceNames = (
        indexes: number[],
        resourceLabel: string,
    ): string[] => {
        return indexes.map((index) => extractResourceName(index, resourceLabel));
    };

    const createdResources = {
        budget: extractResourceName(operationIndexes.budget, "Campaign Budget"),

        campaign: extractResourceName(operationIndexes.campaign, "Campaign"),

        adGroup: extractResourceName(operationIndexes.adGroup, "Ad Group"),

        locationCriteria: extractMultipleResourceNames(
            operationIndexes.locationCriteria,
            "Location Criterion",
        ),
        proximityCriteria: extractMultipleResourceNames(
            operationIndexes.proximityCriteria,
            "Proximity Criterion",
        ),

        positiveKeywords: extractMultipleResourceNames(
            operationIndexes.positiveKeywords,
            "Positive Keyword",
        ),

        negativeKeywords: extractMultipleResourceNames(
            operationIndexes.negativeKeywords,
            "Negative Keyword",
        ),

        responsiveSearchAd: extractResourceName(
            operationIndexes.responsiveSearchAd,
            "Responsive Search Ad",
        ),
    };

    return {
        validateOnly: false,

        operationCount: operations.length,

        temporaryResourceNames: {
            budget: budgetBuilt.resourceName,
            campaign: campaignBuilt.resourceName,
            adGroup: adGroupBuilt.resourceName,
        },

        createdResources,

        googleResponse,
    };
}

// ==========================================
// GOOGLE ADS DISPLAY CAMPAIGN FLOW
// ==========================================

export async function createGoogleAdsDisplayCampaignFlow(
    context: GoogleAdsCreationContext,
    input: CreateGoogleAdsDisplayCampaignFlowInput,
): Promise<GoogleAdsDisplayCampaignFlowResult> {
    // 1. Validate execution mode.

    const validateOnly = input.validateOnly !== false;

    if (!validateOnly && input.confirm !== true) {
        throw new GoogleAdsCreationError(
            "Live Display campaign creation requires validateOnly:false and confirm:true.",
            400,
        );
    }

    // 2. Validate budget.

    const budgetName = input.budget?.name?.trim();

    if (!budgetName || budgetName.length > 255) {
        throw new GoogleAdsCreationError(
            "A valid Display campaign budget name is required.",
            400,
        );
    }

    const budgetAmount = input.budget.amount;

    if (!Number.isFinite(budgetAmount) || budgetAmount <= 0) {
        throw new GoogleAdsCreationError(
            "Display campaign budget must be greater than zero.",
            400,
        );
    }

    const amountMicros = Math.round(budgetAmount * 1_000_000);

    if (!Number.isSafeInteger(amountMicros)) {
        throw new GoogleAdsCreationError(
            "Display campaign budget is outside the supported range.",
            400,
        );
    }

    // 3. Validate campaign.

    const campaignName = input.campaign?.name?.trim();

    if (!campaignName || campaignName.length > 255) {
        throw new GoogleAdsCreationError(
            "A valid Display campaign name is required.",
            400,
        );
    }

    const campaignType: GoogleAdsCampaignType = "DISPLAY";

    const biddingStrategy =
        input.campaign.biddingStrategy?.trim().toUpperCase();

    const supportedStrategies =
        GOOGLE_ADS_CAMPAIGN_CONFIG.DISPLAY.biddingStrategies;

    if (!biddingStrategy || !supportedStrategies.includes(biddingStrategy)) {
        throw new GoogleAdsCreationError(
            `Unsupported Display bidding strategy: ${input.campaign.biddingStrategy}`,
            400,
        );
    }

    let biddingConfig: Record<string, unknown>;

    try {
        biddingConfig = buildBiddingConfig(
            biddingStrategy,
            input.campaign.biddingOptions ?? {},
            campaignType,
        );
    } catch (error) {
        throw new GoogleAdsCreationError(
            error instanceof Error
                ? error.message
                : "Invalid Display bidding configuration.",
            400,
        );
    }

    // 4. Validate campaign dates.
    // Google Ads expects customer-time-zone timestamps.

    const normalizeCampaignDate = (
        value: string | undefined,
        fieldName: string,
        isEndDate = false,
    ): string | undefined => {
        if (!value) return undefined;

        const normalized = value.trim().replace(/-/g, "");

        if (!/^\d{8}$/.test(normalized)) {
            throw new GoogleAdsCreationError(
                `Invalid Display campaign ${fieldName}. Expected YYYYMMDD.`,
                400,
            );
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
            throw new GoogleAdsCreationError(
                `Invalid Display campaign ${fieldName}.`,
                400,
            );
        }

        const formatted =
            `${normalized.slice(0, 4)}-${normalized.slice(4, 6)}-${normalized.slice(6, 8)}`;

        return `${formatted} ${isEndDate ? "23:59:59" : "00:00:00"}`;
    };

    const startDateTime = normalizeCampaignDate(
        input.campaign.startDate,
        "start date",
    );

    const endDateTime = normalizeCampaignDate(
        input.campaign.endDate,
        "end date",
        true,
    );

    if (
        startDateTime &&
        endDateTime &&
        endDateTime <= startDateTime
    ) {
        throw new GoogleAdsCreationError(
            "Display campaign end date must be later than its start date.",
            400,
        );
    }

    // 5. Validate EU political advertising declaration.

    const allowedPoliticalStatuses = [
        "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING",
        "CONTAINS_EU_POLITICAL_ADVERTISING",
    ];

    const politicalStatus = validateGoogleEuPoliticalAdvertisingStatus(
        input.campaign.containsEuPoliticalAdvertising,
        "Display",
    );

    // 6. Validate Ad Group.

    const adGroupName = input.adGroup?.name?.trim();

    if (!adGroupName || adGroupName.length > 255) {
        throw new GoogleAdsCreationError(
            "A valid Display Ad Group name is required.",
            400,
        );
    }

    const customerPrefix = `customers/${context.customerId}/`;

    const validatePositiveAmount = (
        value: number | undefined,
        fieldName: string,
    ): number => {
        if (
            typeof value !== "number" ||
            !Number.isFinite(value) ||
            value <= 0 ||
            !Number.isSafeInteger(Math.round(value * 1_000_000))
        ) {
            throw new GoogleAdsCreationError(
                `${fieldName} must be a positive valid amount.`,
                400,
            );
        }

        return Math.round(value * 1_000_000);
    };

    const adGroupBids: Record<string, unknown> = {};

    if (biddingStrategy === "MANUAL_CPC") {
        adGroupBids[`cpcBidMicros`] = validatePositiveAmount(
            input.adGroup.defaultCpcBidAmount,
            "Default CPC bid",
        );
    }

    if (biddingStrategy === "MANUAL_CPM") {
        adGroupBids[`cpmBidMicros`] = validatePositiveAmount(
            input.adGroup.defaultCpmBidAmount,
            "Default CPM bid",
        );
    }

    // 7. Validate location targets.

    const locations = input.locations ?? [];
    const seenLocations = new Set<string>();

    for (const location of locations) {
        const resourceName =
            location.geoTargetConstantResourceName?.trim();

        if (!/^geoTargetConstants\/\d+$/.test(resourceName)) {
            throw new GoogleAdsCreationError(
                `Invalid Google Ads location resource: ${resourceName}`,
                400,
            );
        }

        if (seenLocations.has(resourceName)) {
            throw new GoogleAdsCreationError(
                `Duplicate Google Ads location: ${resourceName}`,
                400,
            );
        }

        if (
            location.negative !== undefined &&
            typeof location.negative !== "boolean"
        ) {
            throw new GoogleAdsCreationError(
                "Location negative must be a boolean.",
                400,
            );
        }

        seenLocations.add(resourceName);
    }

    const normalizedProximities = normalizeGoogleAdsProximityTargets(input.proximities);
    if (locations.length + normalizedProximities.length > 1000) {
        throw new GoogleAdsCreationError(
            "Provide no more than 1000 combined Google Ads location and proximity targets.",
            400,
        );
    }

    // 8. Validate language targets.

    const languages = input.languages ?? [];
    const seenLanguages = new Set<string>();

    for (const language of languages) {
        const resourceName =
            language.languageConstantResourceName?.trim();

        if (!/^languageConstants\/\d+$/.test(resourceName)) {
            throw new GoogleAdsCreationError(
                `Invalid Google Ads language resource: ${resourceName}`,
                400,
            );
        }

        if (seenLanguages.has(resourceName)) {
            throw new GoogleAdsCreationError(
                `Duplicate Google Ads language: ${resourceName}`,
                400,
            );
        }

        seenLanguages.add(resourceName);
    }

    // 9. Validate audience criteria.

    const audienceCriteria = input.adGroup.audienceCriteria ?? [];
    const seenAudiences = new Set<string>();

    for (const audience of audienceCriteria) {
        if (audience.type !== "USER_LIST") {
            throw new GoogleAdsCreationError(
                "Only USER_LIST audience criteria are supported in this Display flow.",
                400,
            );
        }

        const resourceName = audience.userListResourceName?.trim();

        if (

            !/^customers\/\d+\/userLists\/\d+$/.test(resourceName)
        ) {
            throw new GoogleAdsCreationError(
                `Invalid User List resource name or account mismatch: ${resourceName}`,
                400,
            );
        }

        if (seenAudiences.has(resourceName)) {
            throw new GoogleAdsCreationError(
                `Duplicate User List: ${resourceName}`,
                400,
            );
        }

        seenAudiences.add(resourceName);
    }

    // 10. Validate Responsive Display creative text and URL.

    const creative = input.adCreativeDraft;

    if (creative?.format !== "RESPONSIVE_DISPLAY_AD") {
        throw new GoogleAdsCreationError(
            "Display creation requires a RESPONSIVE_DISPLAY_AD creative.",
            400,
        );
    }

    let finalUrl: string;

    try {
        const parsedUrl = new URL(creative.finalUrl);

        if (!["http:", "https:"].includes(parsedUrl.protocol)) {
            throw new Error();
        }

        finalUrl = parsedUrl.toString();
    } catch {
        throw new GoogleAdsCreationError(
            "A valid HTTP or HTTPS Display final URL is required.",
            400,
        );
    }

    const headlines = creative.headlines;
    const descriptions = creative.descriptions;
    const longHeadline = creative.longHeadline?.trim();
    const businessName = creative.businessName?.trim();

    if (
        !Array.isArray(headlines) ||
        headlines.length < 1 ||
        headlines.length > 5 ||
        !headlines.every(
            (value) =>
                typeof value === "string" &&
                value.trim().length > 0 &&
                value.trim().length <= 30,
        )
    ) {
        throw new GoogleAdsCreationError(
            "Provide 1–5 Display headlines, each up to 30 characters.",
            400,
        );
    }

    if (
        !longHeadline ||
        longHeadline.length > 90
    ) {
        throw new GoogleAdsCreationError(
            "Display long headline is required and must not exceed 90 characters.",
            400,
        );
    }

    if (
        !Array.isArray(descriptions) ||
        descriptions.length < 1 ||
        descriptions.length > 5 ||
        !descriptions.every(
            (value) =>
                typeof value === "string" &&
                value.trim().length > 0 &&
                value.trim().length <= 90,
        )
    ) {
        throw new GoogleAdsCreationError(
            "Provide 1–5 Display descriptions, each up to 90 characters.",
            400,
        );
    }

    if (!businessName || businessName.length > 25) {
        throw new GoogleAdsCreationError(
            "Display business name is required and must not exceed 25 characters.",
            400,
        );
    }

    // 11. Determine whether uploaded Google assets are available.

    const imageAssets = creative.imageAssets;

    const landscapeAssets =
        imageAssets.marketingImageAssetResourceNames ?? [];

    const squareAssets =
        imageAssets.squareMarketingImageAssetResourceNames ?? [];

    const hasUploadedAssets =
        landscapeAssets.length > 0 && squareAssets.length > 0;

    if (
        validateOnly &&
        !hasUploadedAssets &&
        (!imageAssets?.landscapeImageUrl || !imageAssets?.squareImageUrl)
    ) {
        throw new GoogleAdsCreationError(
            "Provide both Display image URL references for Validate Only.",
            400,
        );
    }

    if (
        (landscapeAssets.length > 0 || squareAssets.length > 0) &&
        !hasUploadedAssets
    ) {
        throw new GoogleAdsCreationError(
            "Both landscape and square Google Asset resource lists are required.",
            400,
        );
    }

    if (!hasUploadedAssets && !validateOnly) {
        throw new GoogleAdsCreationError(
            "Live Display campaign creation requires uploaded Google Ads landscape and square Image Asset resource names. The current prototype contains URL references only.",
            400,
        );
    }

    if (hasUploadedAssets) {
        const validatedLandscapeAssets = validateGoogleAdsAssetList(
            context,
            landscapeAssets,
            "Display landscape images",
            1,
            15,
        );

        const validatedSquareAssets = validateGoogleAdsAssetList(
            context,
            squareAssets,
            "Display square images",
            1,
            15,
        );

        if (
            validatedLandscapeAssets.length +
            validatedSquareAssets.length >
            15
        ) {
            throw new GoogleAdsCreationError(
                "Responsive Display Ads support a maximum of 15 combined marketing images.",
                400,
            );
        }
    }

    // 12. Generate temporary resource names.

    const budgetResourceName =
        createGoogleAdsTemporaryResourceName(context, "campaignBudgets", -1);

    const campaignResourceName =
        createGoogleAdsTemporaryResourceName(context, "campaigns", -2);

    const adGroupResourceName =
        createGoogleAdsTemporaryResourceName(context, "adGroups", -3);

    // 13. Build atomic mutation operations.

    const operations: GoogleAdsMutateOperation[] = [];

    const operationIndexes = {
        budget: -1,
        campaign: -1,
        adGroup: -1,
        locations: [] as number[],
        proximities: [] as number[],
        languages: [] as number[],
        audiences: [] as number[],
        ad: -1,
    };

    // Campaign Budget.

    operationIndexes.budget = operations.length;

    operations.push({
        campaignBudgetOperation: {
            create: {
                resourceName: budgetResourceName,
                name: budgetName,
                amountMicros: String(amountMicros),
                deliveryMethod: "STANDARD",
                explicitlyShared: false,
            },
        },
    });

    // Campaign.

    const campaignPayload: Record<string, unknown> = {
        resourceName: campaignResourceName,
        name: campaignName,
        advertisingChannelType: "DISPLAY",
        status: "PAUSED",
        campaignBudget: budgetResourceName,
        containsEuPoliticalAdvertising: politicalStatus,
        ...biddingConfig,
    };

    if (startDateTime) {
        campaignPayload[`startDateTime`] = startDateTime;
    }

    if (endDateTime) {
        campaignPayload[`endDateTime`] = endDateTime;
    }

    operationIndexes.campaign = operations.length;

    operations.push({
        campaignOperation: {
            create: campaignPayload,
        },
    });

    // Campaign locations.

    for (const location of locations) {
        operationIndexes.locations.push(operations.length);

        operations.push({
            campaignCriterionOperation: {
                create: {
                    campaign: campaignResourceName,
                    negative: location.negative === true,
                    location: {
                        geoTargetConstant:
                            location.geoTargetConstantResourceName,
                    },
                },
            },
        });
    }

    // Campaign proximity targets (inclusion-only).

    for (const proximity of normalizedProximities) {
        operationIndexes.proximities.push(operations.length);
        operations.push({
            campaignCriterionOperation: {
                create: {
                    campaign: campaignResourceName,
                    proximity: {
                        address: proximity.address,
                        radius: proximity.radius,
                        radiusUnits: proximity.radiusUnits,
                    },
                },
            },
        });
    }

    // Campaign languages.

    for (const language of languages) {
        operationIndexes.languages.push(operations.length);

        operations.push({
            campaignCriterionOperation: {
                create: {
                    campaign: campaignResourceName,
                    language: {
                        languageConstant:
                            language.languageConstantResourceName,
                    },
                },
            },
        });
    }

    // Display Ad Group.

    const adGroupPayload: Record<string, unknown> = {
        resourceName: adGroupResourceName,
        name: adGroupName,
        campaign: campaignResourceName,
        type: "DISPLAY_STANDARD",
        status: "PAUSED",
        ...adGroupBids,
    };

    operationIndexes.adGroup = operations.length;

    operations.push({
        adGroupOperation: {
            create: adGroupPayload,
        },
    });

    // User List audience criteria.

    for (const audience of audienceCriteria) {
        operationIndexes.audiences.push(operations.length);

        operations.push({
            adGroupCriterionOperation: {
                create: {
                    adGroup: adGroupResourceName,
                    status: "ENABLED",
                    userList: {
                        userList: audience.userListResourceName,
                    },
                },
            },
        });
    }

    // Responsive Display Ad.
    // Included only when uploaded Google Asset IDs are available.

    if (hasUploadedAssets) {
        operationIndexes.ad = operations.length;

        operations.push({
            adGroupAdOperation: {
                create: {
                    adGroup: adGroupResourceName,
                    status: "PAUSED",
                    ad: {
                        finalUrls: [finalUrl],
                        responsiveDisplayAd: {
                            businessName,
                            headlines: headlines.map((text) => ({
                                text: text.trim(),
                            })),
                            longHeadline: {
                                text: longHeadline,
                            },
                            descriptions: descriptions.map((text) => ({
                                text: text.trim(),
                            })),
                            marketingImages: landscapeAssets.map((asset) => ({
                                asset,
                            })),
                            squareMarketingImages: squareAssets.map(
                                (asset) => ({
                                    asset,
                                }),
                            ),
                        },
                    },
                },
            },
        });
    }

    // 14. Validate or execute the complete mutation.

    const googleResponse = await googleAdsBulkMutate(context, {
        operations,
        validateOnly,
        confirm: input.confirm,
    });

    // 15. Validation-only response.

    const validationWarnings: string[] = [];

    if (!hasUploadedAssets) {
        validationWarnings.push(
            "Campaign, budget, Ad Group and targeting operations were submitted for Google validation. Responsive Display Ad API validation remains pending because image uploads have not been implemented.",
        );
    }

    if (validateOnly) {
        return {
            validateOnly: true,
            operationCount: operations.length,
            assetUploadRequired: !hasUploadedAssets,
            validationWarnings,

            temporaryResourceNames: {
                budget: budgetResourceName,
                campaign: campaignResourceName,
                adGroup: adGroupResourceName,
            },

            createdResources: null,
            googleResponse,
        };
    }

    // 16. Extract live resource names.

    const extractRequiredResource = (
        index: number,
        label: string,
    ): string => {
        const resourceName = getGoogleAdsBulkMutationResourceName(
            googleResponse,
            index,
        );

        if (!resourceName) {
            throw new GoogleAdsCreationError(
                `Google Ads did not return the ${label} resource name.`,
                502,
                googleResponse,
            );
        }

        return resourceName;
    };

    const extractMultipleResources = (
        indexes: number[],
        label: string,
    ): string[] =>
        indexes.map((index) =>
            extractRequiredResource(index, label),
        );

    return {
        validateOnly: false,
        operationCount: operations.length,
        assetUploadRequired: false,
        validationWarnings: [],

        temporaryResourceNames: {
            budget: budgetResourceName,
            campaign: campaignResourceName,
            adGroup: adGroupResourceName,
        },

        createdResources: {
            budget: extractRequiredResource(
                operationIndexes.budget,
                "Display Campaign Budget",
            ),
            campaign: extractRequiredResource(
                operationIndexes.campaign,
                "Display Campaign",
            ),
            adGroup: extractRequiredResource(
                operationIndexes.adGroup,
                "Display Ad Group",
            ),
            locationCriteria: extractMultipleResources(
                operationIndexes.locations,
                "Location Criterion",
            ),
            proximityCriteria: extractMultipleResources(
                operationIndexes.proximities,
                "Proximity Criterion",
            ),
            languageCriteria: extractMultipleResources(
                operationIndexes.languages,
                "Language Criterion",
            ),
            audienceCriteria: extractMultipleResources(
                operationIndexes.audiences,
                "Audience Criterion",
            ),
            responsiveDisplayAd:
                operationIndexes.ad >= 0
                    ? extractRequiredResource(
                        operationIndexes.ad,
                        "Responsive Display Ad",
                    )
                    : null,
        },

        googleResponse,
    };
}
