import { getProviderAccessToken } from "../../utils/provider-token.utils.js";
import { getMetaGraphApiVersion } from "../../config/meta.js";
import { getAccessiblePageAccessToken } from "./meta-instant-form-lookups.service.js";
import { evaluateMetaLiveCreationSupport } from "../../campaign-capabilities/campaign-capability.enforcement.js";
import { META_RESTRICTED_AUDIENCE_CATEGORIES, META_SPECIAL_AD_CATEGORY_COUNTRY_CODES } from "./meta-special-ad-category.constants.js";

export interface MetaAdsCreationContext {
  adAccountId: string;
  accessToken: string;
  apiVersion: string;
}

export interface MetaAudienceReference {
  id: string;
  name?: string;
}

export interface MetaAudienceTargeting {
  custom_audiences?: MetaAudienceReference[];
  excluded_custom_audiences?: MetaAudienceReference[];
}

export type MetaAdsBidStrategy =
  | "LOWEST_COST_WITHOUT_CAP"
  | "LOWEST_COST_WITH_BID_CAP"
  | "COST_CAP"
  | "LOWEST_COST_WITH_MIN_ROAS";


export interface CreateMetaAdsCampaignInput {
  name: string;
  objective: MetaAdsCampaignObjective;

  specialAdCategories?: string[];
  specialAdCategoryCountries?: string[];
  buyingType?: "AUCTION" | "RESERVED";

  isAdsetBudgetSharingEnabled?: boolean;

  validateOnly?: boolean;
  confirm?: boolean;
  /** Ask Meta to validate the Campaign request without creating it. Only valid with validateOnly:true. */
  metaValidateOnly?: boolean;

  // Campaign-level budget settings
  budgetLevel?: "CAMPAIGN" | "AD_SET";
  dailyBudgetAmount?: number;
  lifetimeBudgetAmount?: number;
  budgetCurrency?: string;

  // Campaign-level bidding
  bidStrategy?: MetaAdsBidStrategy;

  // Campaign-level Product Catalog for Dynamic Product Ads.
  promotedObject?: Pick<MetaAdsPromotedObject, "product_catalog_id">;

  // Campaign schedule
  startTime?: string;
  stopTime?: string;
}

interface ValidatedMetaAdsCampaignInput {
  name: string;
  objective: MetaAdsCampaignObjective;
  specialAdCategories: string[];
  specialAdCategoryCountries: string[];
  buyingType: "AUCTION" | "RESERVED";
  validateOnly: boolean;
  confirm?: boolean;
  metaValidateOnly: boolean;

  budgetLevel: "CAMPAIGN" | "AD_SET";
  dailyBudgetMinorUnits?: string;
  lifetimeBudgetMinorUnits?: string;
  bidStrategy?: MetaAdsBidStrategy;
  promotedObject?: Pick<MetaAdsPromotedObject, "product_catalog_id">;

  isAdsetBudgetSharingEnabled?: boolean;
  startTime?: string;
  stopTime?: string;
}


const META_OPTIMIZATION_GOALS_BY_OBJECTIVE: Record<
  MetaAdsCampaignObjective,
  readonly string[]
> = {
  OUTCOME_AWARENESS: [
    "REACH",
    "IMPRESSIONS",
    "AD_RECALL_LIFT",
  ],

  OUTCOME_TRAFFIC: [
    "LINK_CLICKS",
    "LANDING_PAGE_VIEWS",
  ],

  OUTCOME_ENGAGEMENT: [
    "POST_ENGAGEMENT",
    "PAGE_LIKES",
    "CONVERSATIONS",
  ],

  OUTCOME_LEADS: [
    "LEAD_GENERATION",
    "OFFSITE_CONVERSIONS",
  ],

  OUTCOME_SALES: [
    "OFFSITE_CONVERSIONS",
    "VALUE",
    "LINK_CLICKS",
  ],

  OUTCOME_APP_PROMOTION: [
    "APP_INSTALLS",
    "OFFSITE_CONVERSIONS",
  ],
};
export interface CreateMetaAdsAdInput {
  name: string;
  adSetId: string;
  creativeId: string;
  trackingSpecs?: Array<Record<string, string[]>>;

  validateOnly?: boolean;
  confirm?: boolean;

}

export interface MetaAdsAdCreationResult {
  validateOnly: boolean;
  adAccountId: string;
  adId: string | null;
  adSetId: string | null;
  creativeId: string | null;
  name: string;
  status: "PAUSED";
  metaResponse: Record<string, unknown> | null;
}
export interface MetaAdsCarouselCardInput {
  imageHash: string;
  linkUrl: string;
  headline: string;
  description?: string;
}

export type MetaAdsCallToAction =
  | "LEARN_MORE"
  | "SHOP_NOW"
  | "SIGN_UP"
  | "CONTACT_US"
  | "GET_QUOTE"
  | "DOWNLOAD"
  | "INSTALL_MOBILE_APP"
  | "APPLY_NOW"
  | "SUBSCRIBE"
  | "MESSAGE_PAGE"
  | "INSTAGRAM_MESSAGE"
  | "WHATSAPP_MESSAGE";

export interface CreateMetaAdsAdCreativeInput {
  name: string;
  pageId: string;
  /** Provider-native AdCreative shape supported by the current workflow. */
  format?: string;
  /** Website, Page-owned Instant Form, messaging or App Store destination. */
  destinationType?: string;
  /** Existing, active Lead Form owned by the selected Facebook Page. */
  instantFormId?: string;
  messagingDestinationType?: "MESSENGER" | "INSTAGRAM_DIRECT" | "WHATSAPP";
  messagingDestinationId?: string;
  whatsappNumber?: string;
  instagramActorId?: string;
  existingPostId?: string;
  primaryText: string;
  headline: string;
  description?: string;
  imageUrl?: string;
  imageHash?: string;
  carouselCards?: MetaAdsCarouselCardInput[];
  videoId?: string;
  videoThumbnailUrl?: string;
  destinationUrl?: string;
  /** Required when format is CATALOG_TEMPLATE. */
  productSetId?: string;
  callToAction: MetaAdsCallToAction;
  validateOnly?: boolean;
  confirm?: boolean;
}

export interface MetaAdsAdCreativeCreationResult {
  validateOnly: boolean;
  adAccountId: string;
  creativeId: string | null;
  name: string;
  pageId: string;
  metaResponse: Record<string, unknown> | null;
}
export interface MetaAdsCampaignCreationResult {
  validateOnly: boolean;
  adAccountId: string;
  campaignId: string | null;
  name: string;
  objective: MetaAdsCampaignObjective;
  status: "PAUSED";
  buyingType: "AUCTION" | "RESERVED";
  metaResponse: Record<string, unknown> | null;
  validationSource?: "LOCAL" | "META_API";
}

interface MetaApiErrorBody {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    fbtrace_id?: string;
  };
  [key: string]: unknown;
}

export class MetaAdsCampaignCreationError extends Error {
  constructor(
    message: string,
    public statusCode = 500,
    public details?: unknown,
  ) {
    super(message);
    this.name = "MetaAdsCampaignCreationError";
  }
}

export function isRetryableMetaAdSetFailure(
  creationStatus: string | null | undefined,
  lastError: string | null | undefined,
  existingCampaignId?: string | null,
  hasAdSet?: boolean,
): boolean {
  const message = String(lastError ?? "");
  if (creationStatus === "partial") {
    if (/during ad set/i.test(message)) return true;
    // A saved Meta Campaign with no saved Ad Set is an unambiguous missing
    // resource. Never infer this when the resource inventory is unavailable.
    return Boolean(existingCampaignId?.trim()) && hasAdSet === false;
  }
  if (creationStatus !== "needs_attention") return false;
  if (!/\bobjective is not defined\b/i.test(message)) return false;
  // The known pre-request ReferenceError is retryable only when it happened
  // in the Ad Set stage, or when the stored message names no stage at all
  // (for example a bare "ReferenceError: objective is not defined").
  const failedStage = /\bduring\s+([a-z][a-z -]*?)\s*:/i.exec(message)?.[1]?.trim().toLowerCase();
  return failedStage === undefined || failedStage === "ad set";
}

function toMetaMinorCurrencyUnits(amount: number, currency: string): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new MetaAdsCampaignCreationError(
      "Amount must be a positive number.",
      400,
    );
  }

  const normalizedCurrency = currency.trim().toUpperCase();

  if (!/^[A-Z]{3}$/.test(normalizedCurrency)) {
    throw new MetaAdsCampaignCreationError(
      "A valid three-letter account currency is required.",
      400,
    );
  }

  let fractionDigits: any;

  try {
    fractionDigits = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: normalizedCurrency,
    }).resolvedOptions().maximumFractionDigits;
  } catch {
    throw new MetaAdsCampaignCreationError("Unsupported budget currency.", 400);
  }

  const minorUnits = Math.round(
    (amount + Number.EPSILON) * 10 ** fractionDigits,
  );

  if (!Number.isSafeInteger(minorUnits) || minorUnits <= 0) {
    throw new MetaAdsCampaignCreationError(
      "Amount is outside the supported range.",
      400,
    );
  }

  return String(minorUnits);
}

export type MetaLocationType = "home" | "recent" | "travel_in";

export type MetaDistanceUnit = "mile" | "kilometer";

export interface MetaGeoLocationKey {
  key: string;
}

export interface MetaGeoLocationCity {
  key: string;
  radius?: number;
  distance_unit?: MetaDistanceUnit;
}

export interface MetaGeoCustomLocation {
  latitude: number;
  longitude: number;
  radius: number;
  distance_unit: MetaDistanceUnit;
  address_string?: string;
  country?: string;
  region_id?: number;
  primary_city_id?: number;
}

export interface MetaGeoLocations {
  countries?: string[];
  country_groups?: string[];
  regions?: MetaGeoLocationKey[];
  cities?: MetaGeoLocationCity[];
  zips?: MetaGeoLocationKey[];
  custom_locations?: MetaGeoCustomLocation[];
  location_types?: MetaLocationType[];
}

export type MetaExcludedGeoLocations = Omit<MetaGeoLocations, "location_types">;


const META_REQUIRED_DESTINATION_BY_GOAL: Partial<
  Record<string, MetaAdsDestinationType>
> = {
  LINK_CLICKS: "WEBSITE",
  LANDING_PAGE_VIEWS: "WEBSITE",

  POST_ENGAGEMENT: "ON_POST",
  PAGE_LIKES: "ON_PAGE",
  LEAD_GENERATION: "ON_AD",

  APP_INSTALLS: "APP_STORE",
};


export interface CreateMetaAdsCampaignBundleInput {
  campaign: CreateMetaAdsCampaignInput;

  adSet: Omit<
    CreateMetaAdsAdSetInput,
    "campaignId" | "validateOnly" | "confirm"
  >;

  creative: Omit<
    CreateMetaAdsAdCreativeInput,
    "validateOnly" | "confirm"
  >;

  ad: Omit<
    CreateMetaAdsAdInput,
    "adSetId" | "creativeId" | "validateOnly" | "confirm"
  >;
}

export interface MetaAdsCampaignBundleCreationResult {
  validateOnly: boolean;
  adAccountId: string;

  campaign: MetaAdsCampaignCreationResult;
  adSet: MetaAdsAdSetCreationResult;
  creative: MetaAdsAdCreativeCreationResult;
  ad: MetaAdsAdCreationResult;
}

export type MetaAdsCreatedResourceType = "campaign" | "adSet" | "creative" | "ad";

export interface MetaAdsResourceCheckpoint {
  resourceType: MetaAdsCreatedResourceType;
  resourceId: string;
}

/** Persist each provider resource ID immediately after Meta returns it. */
export type MetaAdsResourceCheckpointHandler = (
  checkpoint: MetaAdsResourceCheckpoint,
) => void | Promise<void>;


export interface MetaAdsTargeting {
  geo_locations: MetaGeoLocations;
  excluded_geo_locations?: MetaExcludedGeoLocations;

  age_min?: number;
  age_max?: number;
  genders?: number[];

  [key: string]: unknown;
  custom_audiences?: MetaAudienceReference[];

  excluded_custom_audiences?: MetaAudienceReference[];

  // Advantage+ audience age suggestion.
  // This is a suggestion, not the same as hard age limits.
  age_range?: [number, number];

  // Language targeting.
  // Values are Meta locale IDs returned by targeting search.
  locales?: number[];

  // Optional demographic targeting.
  education_statuses?: number[];
  relationship_statuses?: number[];
  college_years?: number[];
  flexible_spec?: MetaFlexibleTargetingGroup[];
}


export interface MetaAdsAdSetCreationResult {
  validateOnly: boolean;
  adAccountId: string | null;
  campaignId: string | null;
  adSetId: string | null;
  name: string;
  status: "PAUSED";
  metaResponse: Record<string, unknown> | null;
}

export interface CreateMetaAdsAdSetInput {
  campaignId: string;
  name: string;
  advantageAudience?: MetaAdvantageAudienceSettings;
  specialAdCategories?: string[];
  optimization_goal: string;
  billing_event: string;
  targeting: MetaAdsTargeting;
  placements?: MetaAdsPlacementSettings;
  dailyBudgetAmount?: number;
  budgetCurrency?: string;
  campaignObjective: MetaAdsCampaignObjective;

  destinationType?: MetaAdsDestinationType;

  promoted_object?: MetaAdsPromotedObject;

  // Budget ownership
  budgetLevel?: "CAMPAIGN" | "AD_SET";

  // Lifetime budget (major currency units)
  lifetimeBudgetAmount?: number;

  // Schedule
  startTime?: string;
  endTime?: string;

  // Attribution
  attributionSpec?: MetaAdsAttributionSpec[];

  // Optional destination
  // destinationType?: string;
  bid_strategy?: MetaAdsBidStrategy;
  bidAmountInput?: number;

  bid_constraints?: {
    roas_average_floor: number;
  };



  validateOnly?: boolean;
  confirm?: boolean;
}

export interface MetaTargetingOption {
  id: string;
  name: string;
}

export interface MetaFlexibleTargetingGroup {
  interests?: MetaTargetingOption[];
  behaviors?: MetaTargetingOption[];
  demographics?: MetaTargetingOption[];
  life_events?: MetaTargetingOption[];
  industries?: MetaTargetingOption[];
  family_statuses?: MetaTargetingOption[];
  income?: MetaTargetingOption[];
}
function normalizeMetaSchedule(
  startTime?: string,
  endTime?: string,
  lifetimeBudget = false,
) {
  const parseDate = (
    value: string | undefined,
    fieldName: string,
  ): string | undefined => {
    if (value === undefined) return undefined;

    const date = new Date(value);

    if (
      Number.isNaN(date.getTime()) ||
      !/^\d{4}-\d{2}-\d{2}T/.test(value)
    ) {
      throw new MetaAdsCampaignCreationError(
        `${fieldName} must be a valid ISO 8601 datetime.`,
        400,
      );
    }

    return date.toISOString();
  };

  const normalizedStart = parseDate(
    startTime,
    "startTime",
  );

  const normalizedEnd = parseDate(
    endTime,
    "endTime",
  );

  if (
    normalizedStart &&
    normalizedEnd &&
    new Date(normalizedEnd).getTime() <=
    new Date(normalizedStart).getTime()
  ) {
    throw new MetaAdsCampaignCreationError(
      "endTime must be later than startTime.",
      400,
    );
  }

  if (lifetimeBudget && !normalizedEnd) {
    throw new MetaAdsCampaignCreationError(
      "An endTime is required when using a lifetime budget.",
      400,
    );
  }

  return {
    startTime: normalizedStart,
    endTime: normalizedEnd,
  };
}
function normalizeMetaAttributionSpec(
  value?: MetaAdsAttributionSpec[],
): MetaAdsAttributionSpec[] | undefined {
  if (value === undefined) return undefined;

  if (!Array.isArray(value) || value.length === 0) {
    throw new MetaAdsCampaignCreationError(
      "attributionSpec must contain at least one attribution window.",
      400,
    );
  }

  const allowedEvents = [
    "CLICK_THROUGH",
    "VIEW_THROUGH",
    "ENGAGED_VIEW",
  ];

  const seen = new Set<string>();

  return value.map((item) => {
    if (
      !item ||
      !allowedEvents.includes(item.event_type) ||
      !Number.isInteger(item.window_days) ||
      item.window_days < 1 ||
      item.window_days > 28
    ) {
      throw new MetaAdsCampaignCreationError(
        "Invalid attribution specification.",
        400,
      );
    }

    const key = `${item.event_type}:${item.window_days}`;

    if (seen.has(key)) {
      throw new MetaAdsCampaignCreationError(
        "Duplicate attribution windows are not allowed.",
        400,
      );
    }

    seen.add(key);

    return {
      event_type: item.event_type,
      window_days: item.window_days,
    };
  });
}
function normalizeMetaAudienceReferences(
  value: MetaAudienceReference[] | undefined,
  fieldName: string,
): Array<{ id: string }> | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (
    !Array.isArray(value) ||
    value.length > 500
  ) {
    throw new MetaAdsCampaignCreationError(
      `${fieldName} must be an array containing at most 500 audience IDs.`,
      400,
    );
  }

  const normalized = value.map((audience) => {
    const id = audience?.id?.trim();

    if (!id || !/^\d+$/.test(id)) {
      throw new MetaAdsCampaignCreationError(
        `${fieldName} contains an invalid Meta audience ID.`,
        400,
      );
    }

    return { id };
  });

  return [
    ...new Map(
      normalized.map((audience) => [
        audience.id,
        audience,
      ]),
    ).values(),
  ];
}
const META_PLACEMENT_OPTIONS = {
  publisherPlatforms: [
    "facebook",
    "instagram",
    "audience_network",
    "messenger",
    "threads",
    "whatsapp",
  ],

  facebookPositions: [
    "feed",
    "right_hand_column",
    "marketplace",
    "video_feeds",
    "story",
    "search",
    "instream_video",
    "facebook_reels",
    "facebook_reels_overlay",
    "profile_feed",
    "notification",
  ],

  instagramPositions: [
    "stream",
    "story",
    "explore",
    "reels",
    "profile_feed",
    "ig_search",
    "profile_reels",
  ],

  audienceNetworkPositions: [
    "classic",
    "rewarded_video",
  ],

  messengerPositions: [
    "messenger_home",
    "sponsored_messages",
    "story",
  ],

  threadsPositions: [
    "threads_stream",
  ],

  whatsappPositions: [
    "status",
  ],

  devicePlatforms: [
    "mobile",
    "desktop",
  ],
} as const;

function normalizeMetaPlacementSettings(
  input?: MetaAdsPlacementSettings,
): Record<string, unknown> {
  if (!input || input.mode === "AUTOMATIC") {
    if (
      input &&
      [
        input.publisherPlatforms,
        input.facebookPositions,
        input.instagramPositions,
        input.audienceNetworkPositions,
        input.messengerPositions,
        input.threadsPositions,
        input.whatsappPositions,
      ].some((value) => value !== undefined)
    ) {
      throw new MetaAdsCampaignCreationError(
        "Manual placement fields cannot be provided in AUTOMATIC mode.",
        400,
      );
    }

    return {};
  }

  if (input.mode !== "MANUAL") {
    throw new MetaAdsCampaignCreationError(
      "Placement mode must be AUTOMATIC or MANUAL.",
      400,
    );
  }

  const publisherPlatforms = input.publisherPlatforms;

  if (
    !Array.isArray(publisherPlatforms) ||
    publisherPlatforms.length === 0 ||
    publisherPlatforms.some(
      (platform) =>
        !(META_PLACEMENT_OPTIONS.publisherPlatforms as readonly string[])
          .includes(platform),
    )
  ) {
    throw new MetaAdsCampaignCreationError(
      "Manual placements require at least one supported publisher platform.",
      400,
    );
  }

  const selectedPlatforms = new Set(publisherPlatforms);

  const result: Record<string, unknown> = {
    publisher_platforms: [...selectedPlatforms],
  };

  const positionMappings = [
    {
      input: input.facebookPositions,
      output: "facebook_positions",
      platform: "facebook",
      allowed: META_PLACEMENT_OPTIONS.facebookPositions,
    },
    {
      input: input.instagramPositions,
      output: "instagram_positions",
      platform: "instagram",
      allowed: META_PLACEMENT_OPTIONS.instagramPositions,
    },
    {
      input: input.audienceNetworkPositions,
      output: "audience_network_positions",
      platform: "audience_network",
      allowed: META_PLACEMENT_OPTIONS.audienceNetworkPositions,
    },
    {
      input: input.messengerPositions,
      output: "messenger_positions",
      platform: "messenger",
      allowed: META_PLACEMENT_OPTIONS.messengerPositions,
    },
    {
      input: input.threadsPositions,
      output: "threads_positions",
      platform: "threads",
      allowed: META_PLACEMENT_OPTIONS.threadsPositions,
    },
    {
      input: input.whatsappPositions,
      output: "whatsapp_positions",
      platform: "whatsapp",
      allowed: META_PLACEMENT_OPTIONS.whatsappPositions,
    },
  ] as const;

  for (const mapping of positionMappings) {
    if (mapping.input === undefined) {
      continue;
    }

    if (!selectedPlatforms.has(mapping.platform)) {
      throw new MetaAdsCampaignCreationError(
        `${mapping.output} requires ${mapping.platform} in publisherPlatforms.`,
        400,
      );
    }

    if (
      !Array.isArray(mapping.input) ||
      mapping.input.length === 0 ||
      mapping.input.some(
        (position) =>
          !(mapping.allowed as readonly string[]).includes(position),
      )
    ) {
      throw new MetaAdsCampaignCreationError(
        `Invalid ${mapping.output} selection.`,
        400,
      );
    }

    result[mapping.output] = [...new Set(mapping.input)];
  }

  if (input.devicePlatforms !== undefined) {
    if (
      !Array.isArray(input.devicePlatforms) ||
      input.devicePlatforms.length === 0 ||
      input.devicePlatforms.some(
        (device) =>
          !META_PLACEMENT_OPTIONS.devicePlatforms.includes(
            device as "mobile" | "desktop",
          ),
      )
    ) {
      throw new MetaAdsCampaignCreationError(
        "devicePlatforms must contain mobile and/or desktop.",
        400,
      );
    }

    result[`device_platforms`] = [
      ...new Set(input.devicePlatforms),
    ];
  }

  if (
    input.deviceExpansion !== undefined &&
    typeof input.deviceExpansion !== "boolean"
  ) {
    throw new MetaAdsCampaignCreationError(
      "deviceExpansion must be a boolean.",
      400,
    );
  }

  if (
    input.deviceExpansion !== undefined &&
    input.devicePlatforms === undefined
  ) {
    throw new MetaAdsCampaignCreationError(
      "deviceExpansion requires explicit devicePlatforms.",
      400,
    );
  }

  return result;
}

function normalizeAdAccountId(value: string): string {
  const normalized = value.trim();
  const accountId = normalized.startsWith("act_")
    ? normalized
    : `act_${normalized}`;

  if (!/^act_\d+$/.test(accountId)) {
    throw new MetaAdsCampaignCreationError(
      "Invalid Meta Ads account ID. Expected a numeric ID or act_{accountId}.",
      400,
    );
  }

  return accountId;
}

function getMetaApiVersion(): string {
  try {
    return getMetaGraphApiVersion();
  } catch {
    throw new MetaAdsCampaignCreationError(
      "Invalid Meta Graph API version configuration.",
      500,
    );
  }
}

export interface MetaAdsBillingCapabilities {
  apiVersion: string;
  adAccountId: string;
  campaignObjective: MetaAdsCampaignObjective;
  optimizationGoal: string;
  supportedBillingEvents: string[];
  /** Meta does not expose a dependable pre-create eligibility list here. */
  accountEligibility: "META_CHECKS_ON_AD_SET_CREATE";
}

function resolveMetaAdsBillingCapabilities(input: {
  apiVersion: string;
  adAccountId: string;
  campaignObjective: string;
  optimizationGoal: string;
}): MetaAdsBillingCapabilities {
  const apiVersion = input.apiVersion.trim();
  const adAccountId = normalizeAdAccountId(input.adAccountId);
  const campaignObjective = input.campaignObjective
    .trim()
    .toUpperCase() as MetaAdsCampaignObjective;
  const optimizationGoal = input.optimizationGoal.trim().toUpperCase();

  const versionMatrix =
    META_ADSET_BILLING_CAPABILITIES_BY_API_VERSION[apiVersion];

  if (!versionMatrix) {
    throw new MetaAdsCampaignCreationError(
      `No Ad Set billing compatibility matrix is configured for Meta Graph API ${apiVersion}. Live creation is blocked until this version is reviewed.`,
      400,
      { apiVersion, campaignObjective, optimizationGoal },
    );
  }

  const supportedBillingEvents =
    versionMatrix[campaignObjective]?.[optimizationGoal] ?? [];

  if (supportedBillingEvents.length === 0) {
    throw new MetaAdsCampaignCreationError(
      `The combination ${campaignObjective} / ${optimizationGoal} is not enabled in AdSyntra's Meta Graph API ${apiVersion} billing capability matrix.`,
      400,
      {
        apiVersion,
        campaignObjective,
        optimizationGoal,
        supportedBillingEvents: [],
      },
    );
  }

  return {
    apiVersion,
    adAccountId,
    campaignObjective,
    optimizationGoal,
    supportedBillingEvents: [...supportedBillingEvents],
    accountEligibility: "META_CHECKS_ON_AD_SET_CREATE",
  };
}

/**
 * Returns the server-side billing choices for one active, owner-verified
 * account selection. Callers must separately verify the account belongs to
 * the authenticated user before returning these choices to the UI.
 */
export function getMetaAdsBillingCapabilities(input: {
  adAccountId: string;
  campaignObjective: string;
  optimizationGoal: string;
}): MetaAdsBillingCapabilities {
  return resolveMetaAdsBillingCapabilities({
    apiVersion: getMetaApiVersion(),
    ...input,
  });
}

function assertMetaAdsBillingSelection(input: {
  apiVersion: string;
  adAccountId: string;
  campaignObjective: string;
  optimizationGoal: string;
  billingEvent: string;
}): MetaAdsBillingCapabilities {
  const capabilities = resolveMetaAdsBillingCapabilities(input);
  const billingEvent = input.billingEvent.trim().toUpperCase();

  if (!capabilities.supportedBillingEvents.includes(billingEvent)) {
    throw new MetaAdsCampaignCreationError(
      `Billing event ${billingEvent} is not supported for ${capabilities.campaignObjective} / ${capabilities.optimizationGoal} on Meta Graph API ${capabilities.apiVersion}. Choose one of: ${capabilities.supportedBillingEvents.join(", ")}.`,
      400,
      capabilities,
    );
  }

  return capabilities;
}

function validateCreateCampaignInput(
  input: CreateMetaAdsCampaignInput,
): ValidatedMetaAdsCampaignInput {
  // 1. Campaign name
  const name = input.name?.trim();

  if (!name || name.length > 255 || /[\0\r\n]/.test(name)) {
    throw new MetaAdsCampaignCreationError(
      "Campaign name is required and must not exceed 255 characters.",
      400,
    );
  }

  // 2. Campaign objective
  const objective = String(input.objective ?? "")
    .trim()
    .toUpperCase() as MetaAdsCampaignObjective;

  const supportedObjectives: MetaAdsCampaignObjective[] = [
    "OUTCOME_AWARENESS",
    "OUTCOME_TRAFFIC",
    "OUTCOME_ENGAGEMENT",
    "OUTCOME_LEADS",
    "OUTCOME_SALES",
    "OUTCOME_APP_PROMOTION",
  ];

  if (!supportedObjectives.includes(objective)) {
    throw new MetaAdsCampaignCreationError(
      "Unsupported Meta campaign objective.",
      400,
    );
  }

  // 3. Special Ad Categories
  const categories = input.specialAdCategories ?? [];

  if (
    !Array.isArray(categories) ||
    !categories.every(
      (category) =>
        typeof category === "string" &&
        category.trim().length > 0 &&
        category.trim().length <= 80,
    )
  ) {
    throw new MetaAdsCampaignCreationError(
      "specialAdCategories must be an array of valid category strings.",
      400,
    );
  }

  const specialAdCategories = categories.map((category) =>
    category.trim().toUpperCase(),
  );

  if (
    new Set(specialAdCategories).size !==
    specialAdCategories.length
  ) {
    throw new MetaAdsCampaignCreationError(
      "Duplicate special ad categories are not allowed.",
      400,
    );
  }

  const rawCategoryCountries = input.specialAdCategoryCountries ?? [];
  if (
    !Array.isArray(rawCategoryCountries) ||
    !rawCategoryCountries.every((country) => typeof country === "string")
  ) {
    throw new MetaAdsCampaignCreationError(
      "specialAdCategoryCountries must be an array of ISO country codes.",
      400,
    );
  }
  const specialAdCategoryCountries = rawCategoryCountries
    .map((country) => country.trim().toUpperCase())
    .filter(Boolean);
  if (specialAdCategories.length > 0 && specialAdCategoryCountries.length === 0) {
    throw new MetaAdsCampaignCreationError(
      "A Meta Special Ad Category requires at least one special_ad_category_country.",
      400,
    );
  }
  if (specialAdCategories.length === 0 && specialAdCategoryCountries.length > 0) {
    throw new MetaAdsCampaignCreationError(
      "specialAdCategoryCountries cannot be supplied when no Special Ad Category is selected.",
      400,
    );
  }
  if (new Set(specialAdCategoryCountries).size !== specialAdCategoryCountries.length) {
    throw new MetaAdsCampaignCreationError(
      "Duplicate Special Ad Category country codes are not allowed.",
      400,
    );
  }
  const invalidCategoryCountries = specialAdCategoryCountries.filter(
    (country) => !META_SPECIAL_AD_CATEGORY_COUNTRY_CODES.has(country),
  );
  if (invalidCategoryCountries.length > 0) {
    throw new MetaAdsCampaignCreationError(
      `Unsupported Meta Special Ad Category country code(s): ${invalidCategoryCountries.join(", ")}.`,
      400,
    );
  }

  // 4. Buying type
  const buyingType = input.buyingType ?? "AUCTION";
  const productCatalogId = input.promotedObject?.product_catalog_id?.trim();
  if (input.promotedObject !== undefined && (!productCatalogId || !/^\d+$/.test(productCatalogId))) {
    throw new MetaAdsCampaignCreationError("Campaign promoted_object.product_catalog_id must be a valid numeric Meta Product Catalog ID.", 400);
  }
  const promotedObject = productCatalogId
    ? { product_catalog_id: productCatalogId }
    : undefined;


  if (buyingType !== "AUCTION" && buyingType !== "RESERVED") {
    throw new MetaAdsCampaignCreationError(
      "buyingType must be AUCTION or RESERVED.",
      400,
    );
  }

  // 5. Ad Set budget-sharing setting
  if (
    input.isAdsetBudgetSharingEnabled !== undefined &&
    typeof input.isAdsetBudgetSharingEnabled !== "boolean"
  ) {
    throw new MetaAdsCampaignCreationError(
      "isAdsetBudgetSharingEnabled must be a boolean.",
      400,
    );
  }

  // 6. Mutation mode
  const validateOnly = input.validateOnly ?? true;

  if (typeof validateOnly !== "boolean") {
    throw new MetaAdsCampaignCreationError(
      "validateOnly must be a boolean.",
      400,
    );
  }

  const metaValidateOnly = input.metaValidateOnly ?? false;
  if (typeof metaValidateOnly !== "boolean") {
    throw new MetaAdsCampaignCreationError(
      "metaValidateOnly must be a boolean.",
      400,
    );
  }
  if (metaValidateOnly && !validateOnly) {
    throw new MetaAdsCampaignCreationError(
      "Meta native Campaign validation requires validateOnly:true.",
      400,
    );
  }

  if (!validateOnly && input.confirm !== true) {
    throw new MetaAdsCampaignCreationError(
      "Live Campaign creation requires validateOnly: false and confirm: true.",
      400,
    );
  }

  // 7. Budget ownership
  const budgetLevel = input.budgetLevel ?? "CAMPAIGN";

  if (
    budgetLevel !== "CAMPAIGN" &&
    budgetLevel !== "AD_SET"
  ) {
    throw new MetaAdsCampaignCreationError(
      "budgetLevel must be CAMPAIGN or AD_SET.",
      400,
    );
  }

  const hasDailyBudget = input.dailyBudgetAmount !== undefined;
  const hasLifetimeBudget = input.lifetimeBudgetAmount !== undefined;

  if (hasDailyBudget && hasLifetimeBudget) {
    throw new MetaAdsCampaignCreationError(
      "Provide either a daily budget or a lifetime budget, not both.",
      400,
    );
  }

  let dailyBudgetMinorUnits: string | undefined;
  let lifetimeBudgetMinorUnits: string | undefined;

  let bidStrategy = input.bidStrategy;

  const supportedBidStrategies: MetaAdsBidStrategy[] = [
    "LOWEST_COST_WITHOUT_CAP",
    "LOWEST_COST_WITH_BID_CAP",
    "COST_CAP",
    "LOWEST_COST_WITH_MIN_ROAS",
  ];

  // Validate a supplied Campaign bid strategy independently of budget level.
  // For ordinary Ad Set budgeting it is omitted from the Campaign request; it
  // is accepted there only when Meta Ad Set budget sharing is explicitly on.
  if (
    bidStrategy !== undefined &&
    !supportedBidStrategies.includes(bidStrategy)
  ) {
    throw new MetaAdsCampaignCreationError(
      "Unsupported Meta bid strategy.",
      400,
    );
  }

  if (
    input.isAdsetBudgetSharingEnabled === true &&
    budgetLevel !== "AD_SET"
  ) {
    throw new MetaAdsCampaignCreationError(
      "Ad Set budget sharing can only be enabled when budgetLevel is AD_SET.",
      400,
    );
  }

  // 8. Campaign-level budget validation
  if (budgetLevel === "CAMPAIGN") {
    if (!hasDailyBudget && !hasLifetimeBudget) {
      throw new MetaAdsCampaignCreationError(
        "Campaign-level budgeting requires a daily or lifetime budget.",
        400,
      );
    }

    if (!input.budgetCurrency?.trim()) {
      throw new MetaAdsCampaignCreationError(
        "Account currency is required for campaign budget conversion.",
        400,
      );
    }

    if (hasDailyBudget) {
      dailyBudgetMinorUnits = toMetaMinorCurrencyUnits(
        input.dailyBudgetAmount!,
        input.budgetCurrency,
      );
    }

    if (hasLifetimeBudget) {
      lifetimeBudgetMinorUnits = toMetaMinorCurrencyUnits(
        input.lifetimeBudgetAmount!,
        input.budgetCurrency,
      );
    }

  }

  // 9. Ad Set-level budget validation
  if (budgetLevel === "AD_SET") {
    if (hasDailyBudget || hasLifetimeBudget) {
      throw new MetaAdsCampaignCreationError(
        "Campaign budget fields must be omitted when using Ad Set-level budgeting.",
        400,
      );
    }

    if (
      bidStrategy !== undefined &&
      input.isAdsetBudgetSharingEnabled !== true
    ) {
      throw new MetaAdsCampaignCreationError(
        "Campaign bidStrategy is only accepted with Ad Set-level budgeting when Ad Set budget sharing is enabled. Configure bidding in the Ad Set otherwise.",
        400,
      );
    }

    if (
      input.isAdsetBudgetSharingEnabled === true &&
      bidStrategy === undefined
    ) {
      throw new MetaAdsCampaignCreationError(
        "Meta Ad Set budget sharing requires a Campaign-level bidStrategy as well as the Ad Set bid strategy.",
        400,
      );
    }
  }

  // Do not log raw campaign input: it may contain advertiser copy,
  // destination URLs, audience configuration and provider resource IDs.

  // 10. Campaign schedule
  const campaignSchedule = normalizeMetaSchedule(
    input.startTime,
    input.stopTime,
    hasLifetimeBudget && budgetLevel === "CAMPAIGN",
  );

  return {
    name,
    objective,
    specialAdCategories,
    specialAdCategoryCountries,
    buyingType,
    validateOnly,
    confirm: input.confirm,
    metaValidateOnly,

    budgetLevel,
    dailyBudgetMinorUnits,
    lifetimeBudgetMinorUnits,
    bidStrategy,
    promotedObject,

    isAdsetBudgetSharingEnabled:
      input.isAdsetBudgetSharingEnabled,

    startTime: campaignSchedule.startTime,
    stopTime: campaignSchedule.endTime,
  };
}

function getMetaErrorMessage(body: unknown, status: number): string {
  if (body && typeof body === "object" && "error" in body) {
    const error = (body as MetaApiErrorBody).error;
    if (error?.message) {
      const code = error.code === undefined ? "" : ` (code ${error.code}`;
      const subcode = error.error_subcode === undefined
        ? ""
        : `${error.code === undefined ? " (" : ", "}subcode ${error.error_subcode}`;
      const codeSuffix = code || subcode
        ? `${code}${subcode})`
        : "";
      const type = error.type ? ` ${error.type}` : "";
      const trace = error.fbtrace_id ? ` Meta trace: ${error.fbtrace_id}.` : "";
      const billingHint = error.error_subcode === 2446404
        ? " Meta reports that this ad account is not currently eligible for the requested billing option. Select a different billing event only from the server-returned options for this objective and API version, or review the ad account's billing settings and Meta Support Inbox."
        : "";
      return `Meta Ads API request failed with HTTP ${status}${type}${codeSuffix}: ${error.message}.${billingHint}${trace}`;
    }
  }

  return `Meta Ads API request failed with HTTP ${status}.`;
}

const META_FLEXIBLE_TARGETING_FIELDS = [
  "interests",
  "behaviors",
  "demographics",
  "life_events",
  "industries",
  "family_statuses",
  "income",
] as const;

function normalizeMetaFlexibleSpec(
  value: unknown,
): MetaFlexibleTargetingGroup[] | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > 20
  ) {
    throw new MetaAdsCampaignCreationError(
      "flexible_spec must contain between 1 and 20 targeting groups.",
      400,
    );
  }

  return value.map((group, groupIndex) => {
    if (
      !group ||
      typeof group !== "object" ||
      Array.isArray(group)
    ) {
      throw new MetaAdsCampaignCreationError(
        `flexible_spec group ${groupIndex} must be an object.`,
        400,
      );
    }

    const normalizedGroup: Record<
      string,
      MetaTargetingOption[]
    > = {};

    const entries = Object.entries(group);

    if (entries.length === 0) {
      throw new MetaAdsCampaignCreationError(
        `flexible_spec group ${groupIndex} cannot be empty.`,
        400,
      );
    }

    for (const [field, options] of entries) {
      if (
        !META_FLEXIBLE_TARGETING_FIELDS.includes(
          field as (typeof META_FLEXIBLE_TARGETING_FIELDS)[number],
        )
      ) {
        throw new MetaAdsCampaignCreationError(
          `Unsupported detailed targeting field: ${field}.`,
          400,
        );
      }

      if (
        !Array.isArray(options) ||
        options.length === 0 ||
        options.length > 100
      ) {
        throw new MetaAdsCampaignCreationError(
          `${field} must contain between 1 and 100 options.`,
          400,
        );
      }

      const normalizedOptions = options.map(
        (option: unknown) => {
          if (
            !option ||
            typeof option !== "object" ||
            !("id" in option) ||
            !("name" in option)
          ) {
            throw new MetaAdsCampaignCreationError(
              `Each ${field} option requires an ID and name.`,
              400,
            );
          }

          const id = String(option.id).trim();
          const name = String(option.name).trim();

          if (!/^\d+$/.test(id) || !name) {
            throw new MetaAdsCampaignCreationError(
              `Each ${field} option must have a valid numeric ID and name.`,
              400,
            );
          }

          return { id, name };
        },
      );

      normalizedGroup[field] = [
        ...new Map(
          normalizedOptions.map((option) => [
            option.id,
            option,
          ]),
        ).values(),
      ];
    }

    return normalizedGroup as MetaFlexibleTargetingGroup;
  });
}

export function getMetaCityRadiusValidationError(radius: unknown, distanceUnit: unknown, fieldName = "City radius"): string | null {
  if (distanceUnit !== "kilometer" && distanceUnit !== "mile") {
    return fieldName + " must use kilometer or mile.";
  }
  const min = distanceUnit === "mile" ? 10 : 17;
  const max = distanceUnit === "mile" ? 50 : 80;
  if (typeof radius !== "number" || !Number.isFinite(radius) || radius < min || radius > max) {
    return fieldName + " must be between " + min + " and " + max + " " +
      (distanceUnit === "mile" ? "miles" : "kilometers") + " (Meta city targeting supports 17–80 km or 10–50 miles).";
  }
  return null;
}

export function normalizeMetaGeoLocations(
  // value: MetaGeoLocations | MetaExcludedGeoLocations | undefined,
  value: any,
  fieldName: string,
  requireIncludedLocation = false,
): MetaGeoLocations | MetaExcludedGeoLocations {
  if (!value || typeof value !== "object") {
    throw new MetaAdsCampaignCreationError(
      `${fieldName} must be a valid location object.`,
      400,
    );
  }

  const normalized: any = {};

  // 1. Countries
  if (value.countries !== undefined) {
    if (
      !Array.isArray(value.countries) ||
      !value.countries.every(
        (country: any) =>
          typeof country === "string" && /^[A-Za-z]{2}$/.test(country.trim()),
      )
    ) {
      throw new MetaAdsCampaignCreationError(
        `${fieldName}.countries must contain valid two-letter country codes.`,
        400,
      );
    }

    normalized[`countries`] = [
      ...new Set(
        value.countries.map((country: any) => country.trim().toUpperCase()),
      ),
    ];
  }

  // 2. Country groups
  if (value.country_groups !== undefined) {
    const supportedGroups = [
      "africa",
      "asia",
      "europe",
      "north_america",
      "south_america",
      "oceania",
      "central_america",
      "caribbean",
    ];

    if (
      !Array.isArray(value.country_groups) ||
      !value.country_groups.every(
        (group: any) =>
          typeof group === "string" &&
          supportedGroups.includes(group.trim().toLowerCase()),
      )
    ) {
      throw new MetaAdsCampaignCreationError(
        `${fieldName}.country_groups contains an unsupported group.`,
        400,
      );
    }

    normalized.country_groups = [
      ...new Set(
        value.country_groups.map((group: any) => group.trim().toLowerCase()),
      ),
    ];
  }

  // 3. Regions
  if (value.regions !== undefined) {
    if (
      !Array.isArray(value.regions) ||
      !value.regions.every(
        (item: any) => typeof item?.key === "string" && item.key.trim().length > 0,
      )
    ) {
      throw new MetaAdsCampaignCreationError(
        `${fieldName}.regions must contain valid Meta region keys.`,
        400,
      );
    }

    normalized.regions = value.regions.map((item: any) => ({
      key: item.key.trim(),
    }));
  }

  // 4. Cities and optional radius
  if (value.cities !== undefined) {
    if (
      !Array.isArray(value.cities) ||
      !value.cities.every(
        (city: any) => typeof city?.key === "string" && city.key.trim().length > 0,
      )
    ) {
      throw new MetaAdsCampaignCreationError(
        `${fieldName}.cities must contain valid Meta city keys.`,
        400,
      );
    }

    normalized.cities = value.cities.map((city: any) => {
      const hasRadius = city.radius !== undefined;
      const hasUnit = city.distance_unit !== undefined;

      if (hasRadius !== hasUnit) {
        throw new MetaAdsCampaignCreationError(
          "City radius and distance_unit must be provided together.",
          400,
        );
      }

      if (hasRadius) {
        const radiusError = getMetaCityRadiusValidationError(city.radius, city.distance_unit);
        if (radiusError) {
          throw new MetaAdsCampaignCreationError(
            fieldName + ".cities: " + radiusError,
            400,
          );
        }
      }

      return {
        key: city.key.trim(),
        ...(hasRadius && {
          radius: city.radius,
          distance_unit: city.distance_unit,
        }),
      };
    });
  }

  // 5. Postal codes
  if (value.zips !== undefined) {
    if (
      !Array.isArray(value.zips) ||
      !value.zips.every(
        (zip: any) => typeof zip?.key === "string" && zip.key.trim().length > 0,
      )
    ) {
      throw new MetaAdsCampaignCreationError(
        `${fieldName}.zips must contain valid Meta postal location keys.`,
        400,
      );
    }

    normalized.zips = value.zips.map((zip: any) => ({
      key: zip.key.trim(),
    }));
  }

  // 6. Custom radius locations
  if (value.custom_locations !== undefined) {
    if (!Array.isArray(value.custom_locations)) {
      throw new MetaAdsCampaignCreationError(
        `${fieldName}.custom_locations must be an array.`,
        400,
      );
    }

    normalized.custom_locations = value.custom_locations.map((location: any) => {
      if (
        !Number.isFinite(location.latitude) ||
        location.latitude < -90 ||
        location.latitude > 90
      ) {
        throw new MetaAdsCampaignCreationError(
          "Custom location latitude must be between -90 and 90.",
          400,
        );
      }

      if (
        !Number.isFinite(location.longitude) ||
        location.longitude < -180 ||
        location.longitude > 180
      ) {
        throw new MetaAdsCampaignCreationError(
          "Custom location longitude must be between -180 and 180.",
          400,
        );
      }

      if (
        !Number.isFinite(location.radius) ||
        location.radius <= 0 ||
        !["mile", "kilometer"].includes(location.distance_unit)
      ) {
        throw new MetaAdsCampaignCreationError(
          "Custom location requires a positive radius and valid distance unit.",
          400,
        );
      }

      return {
        latitude: location.latitude,
        longitude: location.longitude,
        radius: location.radius,
        distance_unit: location.distance_unit,
        ...(location.address_string?.trim() && {
          address_string: location.address_string.trim(),
        }),
        ...(location.country?.trim() && {
          country: location.country.trim().toUpperCase(),
        }),
        ...(location.region_id !== undefined && {
          region_id: location.region_id,
        }),
        ...(location.primary_city_id !== undefined && {
          primary_city_id: location.primary_city_id,
        }),
      };
    });
  }

  // 7. Location types
  if (value[`location_types`] !== undefined) {
    const supportedTypes: MetaLocationType[] = ["home", "recent", "travel_in"];

    const types = value[`location_types`];

    const validCombination =
      Array.isArray(types) &&
      types.length > 0 &&
      types.length <= 2 &&
      types.every((type) => supportedTypes.includes(type)) &&
      new Set(types).size === types.length &&
      (types.length === 1 ||
        (types.length === 2 &&
          types.includes("home") &&
          types.includes("recent")));

    if (!validCombination) {
      throw new MetaAdsCampaignCreationError(
        "Location types must be home, recent, travel_in, or home and recent together.",
        400,
      );
    }

    normalized.location_types = types;
  }

  // AdSyntra passes country context returned by Meta's own location search.
  // This internal metadata is used only for validation and is deliberately not
  // copied into the provider request below.
  const rawCountryContexts = value._adSyntraCountryContexts;
  const countryContextCodes = new Set<string>();
  if (rawCountryContexts !== undefined) {
    if (!Array.isArray(rawCountryContexts)) {
      throw new MetaAdsCampaignCreationError(
        `${fieldName} contains invalid internal location country context.`,
        400,
      );
    }
    for (const context of rawCountryContexts) {
      if (!context || typeof context !== "object" || Array.isArray(context)) continue;
      const code = String((context as Record<string, unknown>).countryCode ?? "").trim().toUpperCase();
      if (/^[A-Z]{2}$/.test(code)) countryContextCodes.add(code);
    }
  }
  const countryWideTargets = new Set<string>(normalized.countries ?? []);
  const overlappingCountryCodes = [...countryContextCodes].filter((code) => countryWideTargets.has(code));
  const hasNarrowerTargets = Boolean(
    normalized.regions?.length ||
    normalized.cities?.length ||
    normalized.zips?.length
  );
  if (hasNarrowerTargets && overlappingCountryCodes.length > 0) {
    throw new MetaAdsCampaignCreationError(
      `${fieldName} overlaps: country-wide target(s) ${overlappingCountryCodes.join(", ")} already include one or more selected regions, cities or postal locations in the same country. Keep either the country-wide target or the narrower locations, not both. Meta rejects overlapping geo targets (1487756).`,
      400,
    );
  }

  // 8. At least one included geographic selection is required
  if (requireIncludedLocation) {
    const hasLocation = Boolean(
      normalized.countries?.length ||
      normalized.country_groups?.length ||
      normalized.regions?.length ||
      normalized.cities?.length ||
      normalized.zips?.length ||
      normalized.custom_locations?.length,
    );

    if (!hasLocation) {
      throw new MetaAdsCampaignCreationError(
        "Select at least one country, region, city, postal code or custom location.",
        400,
      );
    }
  }

  return normalized;
}
function normalizeMetaNumericOptions(
  values: number[] | undefined,
  fieldName: string,
): number[] | undefined {
  if (values === undefined) {
    return undefined;
  }

  if (
    !Array.isArray(values) ||
    values.length === 0 ||
    !values.every(
      (value) =>
        Number.isSafeInteger(value) &&
        value > 0,
    )
  ) {
    throw new MetaAdsCampaignCreationError(
      `${fieldName} must contain positive integer IDs.`,
      400,
    );
  }

  return [...new Set(values)];
}

function buildMetaAdvantageAudienceTargeting(
  settings?: MetaAdvantageAudienceSettings,
  deviceExpansion?: boolean,
) {
  if (
    settings !== undefined &&
    typeof settings.enabled !== "boolean"
  ) {
    throw new MetaAdsCampaignCreationError(
      "Advantage+ audience enabled must be a boolean.",
      400,
    );
  }

  const individualSetting: Record<string, 0 | 1> = {};

  if (settings?.ageAsSuggestion !== undefined) {
    individualSetting[`age`] =
      settings.ageAsSuggestion ? 1 : 0;
  }

  if (settings?.genderAsSuggestion !== undefined) {
    individualSetting[`gender`] =
      settings.genderAsSuggestion ? 1 : 0;
  }

  if (deviceExpansion !== undefined) {
    individualSetting[`device`] =
      deviceExpansion ? 1 : 0;
  }

  const targetingAutomation =
    settings !== undefined
      ? {
        advantage_audience: settings.enabled ? 1 : 0,

        ...(settings.enabled &&
          Object.keys(individualSetting).length > 0 && {
          individual_setting: individualSetting,
        }),
      }
      : undefined;

  const targetingRelaxationTypes: any = {};

  if (settings?.customAudienceExpansion !== undefined) {
    targetingRelaxationTypes.custom_audience =
      settings.customAudienceExpansion ? 1 : 0;
  }

  if (settings?.lookalikeExpansion !== undefined) {
    targetingRelaxationTypes.lookalike =
      settings.lookalikeExpansion ? 1 : 0;
  }

  return {
    ...(targetingAutomation && {
      targeting_automation: targetingAutomation,
    }),

    ...(Object.keys(targetingRelaxationTypes).length > 0 && {
      targeting_relaxation_types: targetingRelaxationTypes,
    }),
  };
}
export async function createMetaAdsAd(
  context: MetaAdsCreationContext,
  input: CreateMetaAdsAdInput,
): Promise<MetaAdsAdCreationResult> {
  // 1. Validate Ad name
  const name = input.name?.trim();

  if (!name || name.length > 255) {
    throw new MetaAdsCampaignCreationError(
      "Ad name is required and must not exceed 255 characters.",
      400,
    );
  }

  // 2. Validate Ad Set ID
  const adSetId = input.adSetId?.trim();

  if (!adSetId || !/^\d+$/.test(adSetId)) {
    throw new MetaAdsCampaignCreationError(
      "A valid numeric Ad Set ID is required.",
      400,
    );
  }

  // 3. Validate Creative ID
  const creativeId = input.creativeId?.trim();

  if (!creativeId || !/^\d+$/.test(creativeId)) {
    throw new MetaAdsCampaignCreationError(
      "A valid numeric Creative ID is required.",
      400,
    );
  }

  // 4. Validate App Install tracking specifications locally before either
  // validation-only return or live provider execution.
  if (input.trackingSpecs !== undefined) {
    if (
      !Array.isArray(input.trackingSpecs) ||
      input.trackingSpecs.some((spec) =>
        !spec || typeof spec !== "object" || Array.isArray(spec) ||
        Object.values(spec).some((value) =>
          !Array.isArray(value) || !value.every((entry) => typeof entry === "string" && entry.trim()),
        ),
      )
    ) {
      throw new MetaAdsCampaignCreationError(
        "trackingSpecs must be an array of Meta tracking specification objects containing string arrays.",
        400,
      );
    }
  }

  // 5. Validate mutation mode
  const validateOnly = input.validateOnly ?? true;

  if (typeof validateOnly !== "boolean") {
    throw new MetaAdsCampaignCreationError(
      "validateOnly must be a boolean.",
      400,
    );
  }

  if (!validateOnly && input.confirm !== true) {
    throw new MetaAdsCampaignCreationError(
      "Live Meta Ads creation requires validateOnly: false and confirm: true.",
      400,
    );
  }

  // 5. Validation-only response
  if (validateOnly) {
    return {
      validateOnly: true,
      adAccountId: context.adAccountId,
      adId: null,
      adSetId,
      creativeId,
      name,
      status: "PAUSED",
      metaResponse: null,
    };
  }

  // 6. Build Meta Graph API request
  const url = new URL(
    `https://graph.facebook.com/${context.apiVersion}/${context.adAccountId}/ads`,
  );

  const form = new URLSearchParams({
    name,
    adset_id: adSetId,
    creative: JSON.stringify({
      creative_id: creativeId,
    }),
    status: "PAUSED",
  });

  if (input.trackingSpecs !== undefined) {
    form.set("tracking_specs", JSON.stringify(input.trackingSpecs));
  }

  // 7. Call Meta API
  let response: Response;
  let responseBody: unknown;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${context.accessToken}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: form.toString(),
      signal: AbortSignal.timeout(30_000),
    });

    responseBody = await response.json().catch(() => null);
  } catch (error) {
    throw new MetaAdsCampaignCreationError(
      error instanceof Error
        ? `Could not reach Meta Graph API: ${error.message}`
        : "Could not reach Meta Graph API.",
      502,
    );
  }

  // 8. Handle API errors
  if (!response.ok) {
    throw new MetaAdsCampaignCreationError(
      getMetaErrorMessage(responseBody, response.status),
      response.status,
      responseBody,
    );
  }

  // 9. Verify Ad ID
  if (
    !responseBody ||
    typeof responseBody !== "object" ||
    !("id" in responseBody) ||
    typeof (responseBody as { id?: unknown }).id !== "string"
  ) {
    throw new MetaAdsCampaignCreationError(
      "Meta Ads returned a successful response without an Ad ID.",
      502,
      responseBody,
    );
  }

  const adId = (responseBody as { id: string }).id;

  return {
    validateOnly: false,
    adAccountId: context.adAccountId,
    adId,
    adSetId,
    creativeId,
    name,
    status: "PAUSED",
    metaResponse: responseBody as Record<string, unknown>,
  };
}
export interface MetaAdvantageAudienceSettings {
  enabled: boolean;

  // Allow Meta to treat age/gender selections as suggestions.
  ageAsSuggestion?: boolean;
  genderAsSuggestion?: boolean;

  // Audience expansion controls.
  customAudienceExpansion?: boolean;
  lookalikeExpansion?: boolean;
}
export type MetaPublisherPlatform =
  | "facebook"
  | "instagram"
  | "audience_network"
  | "messenger"
  | "threads"
  | "whatsapp";

export type MetaAdsCampaignObjective =
  | "OUTCOME_AWARENESS"
  | "OUTCOME_TRAFFIC"
  | "OUTCOME_ENGAGEMENT"
  | "OUTCOME_LEADS"
  | "OUTCOME_SALES"
  | "OUTCOME_APP_PROMOTION";

/**
 * AdSyntra's supported objective / optimization-goal / billing-event matrix.
 * This is intentionally pinned to the configured Graph API version. It is a
 * product compatibility allowlist, not a promise that every ad account is
 * eligible for every listed billing option. Meta performs the final
 * account-specific eligibility check when the Ad Set is created.
 *
 * Keep this matrix versioned. Do not copy entries from a newer Graph API
 * version into v26.0 without reviewing that version's compatibility.
 */
const META_ADSET_BILLING_CAPABILITIES_BY_API_VERSION: Readonly<
  Record<
    string,
    Partial<
      Record<
        MetaAdsCampaignObjective,
        Readonly<Record<string, readonly string[]>>
      >
    >
  >
> = {
  "v26.0": {
    OUTCOME_AWARENESS: {
      REACH: ["IMPRESSIONS"],
      IMPRESSIONS: ["IMPRESSIONS"],
      AD_RECALL_LIFT: ["IMPRESSIONS"],
    },
    OUTCOME_TRAFFIC: {
      LINK_CLICKS: ["LINK_CLICKS", "IMPRESSIONS"],
      LANDING_PAGE_VIEWS: ["IMPRESSIONS"],
    },
    OUTCOME_ENGAGEMENT: {
      POST_ENGAGEMENT: ["POST_ENGAGEMENT", "IMPRESSIONS"],
      PAGE_LIKES: ["PAGE_LIKES", "IMPRESSIONS"],
      CONVERSATIONS: ["IMPRESSIONS"],
    },
    OUTCOME_LEADS: {
      LEAD_GENERATION: ["IMPRESSIONS"],
      OFFSITE_CONVERSIONS: ["IMPRESSIONS"],
    },
    OUTCOME_SALES: {
      OFFSITE_CONVERSIONS: ["IMPRESSIONS"],
      VALUE: ["IMPRESSIONS"],
      // AdSyntra separately restricts this objective/goal to the supported
      // Website Catalog workflow with Product Set + PURCHASE event.
      LINK_CLICKS: ["LINK_CLICKS", "IMPRESSIONS"],
    },
    OUTCOME_APP_PROMOTION: {
      APP_INSTALLS: ["APP_INSTALLS", "IMPRESSIONS"],
      OFFSITE_CONVERSIONS: ["IMPRESSIONS"],
    },
  },
};

export type MetaAdsDestinationType =
  | "WEBSITE"
  | "ON_AD"
  | "ON_POST"
  | "ON_PAGE"
  | "APP_STORE"
  | "MESSENGER"
  | "WHATSAPP"
  | "INSTAGRAM_DIRECT";

export interface MetaAdsPromotedObject {
  pixel_id?: string;
  custom_event_type?: string;
  custom_event_str?: string;

  page_id?: string;

  application_id?: string;
  object_store_url?: string;

  custom_conversion_id?: string;
  offline_conversion_data_set_id?: string;
  product_set_id?: string;
  product_catalog_id?: string;

}

export type MetaDevicePlatform =
  | "mobile"
  | "desktop";

export interface MetaAdsPlacementSettings {
  mode: "AUTOMATIC" | "MANUAL";

  publisherPlatforms?: MetaPublisherPlatform[];

  facebookPositions?: string[];
  instagramPositions?: string[];
  audienceNetworkPositions?: string[];
  messengerPositions?: string[];
  threadsPositions?: string[];
  whatsappPositions?: string[];

  devicePlatforms?: MetaDevicePlatform[];

  // false = keep selected devices strict where supported
  // true = permit device expansion where supported
  deviceExpansion?: boolean;
}
export interface MetaAdsAttributionSpec {
  event_type:
  | "CLICK_THROUGH"
  | "VIEW_THROUGH"
  | "ENGAGED_VIEW";

  window_days: number;
}


interface MetaObjectiveValidationInput {
  apiVersion: string;
  adAccountId: string;
  campaignObjective: MetaAdsCampaignObjective;
  optimizationGoal: string;
  billingEvent: string;
  destinationType?: MetaAdsDestinationType;
  promotedObject?: MetaAdsPromotedObject;
}

interface MetaObjectiveValidationResult {
  destinationType?: MetaAdsDestinationType;
}

function validateMetaObjectiveCompatibility(
  input: MetaObjectiveValidationInput,
): MetaObjectiveValidationResult {
  const objective = input.campaignObjective;
  const goal = input.optimizationGoal;
  const billingEvent = input.billingEvent;

  // 1. Validate Campaign objective
  const supportedObjectives = Object.keys(
    META_OPTIMIZATION_GOALS_BY_OBJECTIVE,
  );

  if (
    !supportedObjectives.includes(objective)
  ) {
    throw new MetaAdsCampaignCreationError(
      "Unsupported Meta campaign objective.",
      400,
    );
  }

  // 2. Validate objective and optimization-goal combination
  const supportedGoals =
    META_OPTIMIZATION_GOALS_BY_OBJECTIVE[objective];

  if (!supportedGoals.includes(goal)) {
    throw new MetaAdsCampaignCreationError(
      `Optimization goal ${goal} is not supported for campaign objective ${objective}.`,
      400,
    );
  }

  // 3. Validate the objective / optimization / billing tuple against the
  // exact Graph API version and the currently selected ad account.
  assertMetaAdsBillingSelection({
    apiVersion: input.apiVersion,
    adAccountId: input.adAccountId,
    campaignObjective: objective,
    optimizationGoal: goal,
    billingEvent,
  });

  // 4. Resolve destination
  let expectedDestination =
    META_REQUIRED_DESTINATION_BY_GOAL[goal];

  if (
    goal === "OFFSITE_CONVERSIONS" ||
    goal === "VALUE"
  ) {
    expectedDestination =
      objective === "OUTCOME_APP_PROMOTION"
        ? "APP_STORE"
        : "WEBSITE";
  }

  if (goal === "CONVERSATIONS") {
    const messagingDestinations: MetaAdsDestinationType[] = [
      "MESSENGER",
      "WHATSAPP",
      "INSTAGRAM_DIRECT",
    ];

    if (
      !input.destinationType ||
      !messagingDestinations.includes(input.destinationType)
    ) {
      throw new MetaAdsCampaignCreationError(
        "CONVERSATIONS requires a messaging destination: MESSENGER, WHATSAPP or INSTAGRAM_DIRECT.",
        400,
      );
    }

    expectedDestination = input.destinationType;
  }

  if (
    input.destinationType &&
    expectedDestination &&
    input.destinationType !== expectedDestination
  ) {
    throw new MetaAdsCampaignCreationError(
      `Destination ${input.destinationType} is incompatible with optimization goal ${goal}. Expected ${expectedDestination}.`,
      400,
    );
  }

  const destinationType =
    input.destinationType ?? expectedDestination;

  // 5. Validate promoted-object identifiers
  const promoted = input.promotedObject;

  const validateNumericId = (
    value: string | undefined,
    fieldName: string,
  ) => {
    if (value !== undefined && !/^\d+$/.test(value.trim())) {
      throw new MetaAdsCampaignCreationError(
        `${fieldName} must be a numeric ID.`,
        400,
      );
    }
  };

  validateNumericId(promoted?.pixel_id, "pixel_id");
  validateNumericId(promoted?.page_id, "page_id");
  validateNumericId(promoted?.application_id, "application_id");
  validateNumericId(promoted?.custom_conversion_id, "custom_conversion_id");
  validateNumericId(
    promoted?.offline_conversion_data_set_id,
    "offline_conversion_data_set_id",
  );
  validateNumericId(promoted?.product_set_id, "product_set_id");
  validateNumericId(promoted?.product_catalog_id, "product_catalog_id");

  if (objective === "OUTCOME_SALES" && goal === "LINK_CLICKS") {
    if (
      destinationType !== "WEBSITE" ||
      !promoted?.product_set_id ||
      promoted.custom_event_type?.trim().toUpperCase() !== "PURCHASE"
    ) {
      throw new MetaAdsCampaignCreationError(
        "OUTCOME_SALES with LINK_CLICKS is reserved in this AdSyntra workflow for Website Catalog Dynamic Product Ads with a Product Set and PURCHASE custom event.",
        400,
      );
    }
  }

  // 6. Website conversion goals require a conversion source
  if (
    (
      goal === "OFFSITE_CONVERSIONS" ||
      goal === "VALUE"
    ) &&
    objective !== "OUTCOME_APP_PROMOTION"
  ) {
    const hasPixelEvent =
      Boolean(
        promoted?.pixel_id &&
        promoted?.custom_event_type,
      );

    const hasCustomConversion =
      Boolean(promoted?.custom_conversion_id);

    const hasOfflineEvent =
      Boolean(
        promoted?.offline_conversion_data_set_id &&
        promoted?.custom_event_type,
      );

    if (
      !hasPixelEvent &&
      !hasCustomConversion &&
      !hasOfflineEvent
    ) {
      throw new MetaAdsCampaignCreationError(
        `${goal} requires a Pixel with a conversion event, a Custom Conversion ID, or an Offline Conversion Dataset with an event.`,
        400,
      );
    }

    if (
      promoted?.custom_event_type === "OTHER" &&
      !promoted?.custom_event_str?.trim()
    ) {
      throw new MetaAdsCampaignCreationError(
        "custom_event_str is required when custom_event_type is OTHER.",
        400,
      );
    }
  }

  // 7. App promotion requirements
  if (
    objective === "OUTCOME_APP_PROMOTION" &&
    (
      goal === "APP_INSTALLS" ||
      goal === "OFFSITE_CONVERSIONS" ||
      goal === "VALUE"
    )
  ) {
    if (
      !promoted?.application_id ||
      !promoted?.object_store_url
    ) {
      throw new MetaAdsCampaignCreationError(
        `${goal} for App Promotion requires application_id and object_store_url.`,
        400,
      );
    }

    try {
      const storeUrl = new URL(promoted.object_store_url);

      if (storeUrl.protocol !== "https:") {
        throw new Error("Invalid store URL");
      }
    } catch {
      throw new MetaAdsCampaignCreationError(
        "object_store_url must be a valid HTTPS URL.",
        400,
      );
    }

    if (
      goal === "OFFSITE_CONVERSIONS" ||
      goal === "VALUE"
    ) {
      if (!promoted.custom_event_type) {
        throw new MetaAdsCampaignCreationError(
          "App conversion optimization requires custom_event_type.",
          400,
        );
      }
    }
  }

  // 8. Page-dependent objectives
  if (
    [
      "LEAD_GENERATION",
      "PAGE_LIKES",
      "POST_ENGAGEMENT",
      "CONVERSATIONS",
    ].includes(goal) &&
    !promoted?.page_id
  ) {
    throw new MetaAdsCampaignCreationError(
      `${goal} requires promoted_object.page_id.`,
      400,
    );
  }

  return {
    destinationType,
  };
}

export async function createMetaAdsAdSet(
  context: MetaAdsCreationContext,
  input: CreateMetaAdsAdSetInput,
): Promise<MetaAdsAdSetCreationResult> {
  const name = input.name?.trim();
  const campaignId = input.campaignId?.trim();


  const optimizationGoal = input.optimization_goal?.trim().toUpperCase();
  const billingEvent = input.billing_event?.trim().toUpperCase();

  if (!optimizationGoal || !billingEvent) {
    throw new MetaAdsCampaignCreationError(
      "Optimization goal and billing event are required.",
      400,
    );
  }

  const objectiveValidation =
    validateMetaObjectiveCompatibility({
      apiVersion: context.apiVersion,
      adAccountId: context.adAccountId,
      campaignObjective: input.campaignObjective,
      optimizationGoal,
      billingEvent,
      destinationType: input.destinationType,
      promotedObject: input.promoted_object,
    });
  if (
    ["MESSENGER", "INSTAGRAM_DIRECT", "WHATSAPP"].includes(input.destinationType ?? "") &&
    optimizationGoal === "CONVERSATIONS" &&
    input.placements?.mode !== "AUTOMATIC"
  ) {
    throw new MetaAdsCampaignCreationError("Meta messaging campaigns currently require Automatic placements.", 400);
  }
  // 1. Validate Campaign ID
  if (!campaignId || !/^\d+$/.test(campaignId)) {
    throw new MetaAdsCampaignCreationError(
      "A valid numeric Meta campaign ID is required.",
      400,
    );
  }

  // 2. Validate Ad Set name
  if (!name || name.length > 255 || /[\0\r\n]/.test(name)) {
    throw new MetaAdsCampaignCreationError(
      "Ad Set name is required and must not exceed 255 characters.",
      400,
    );
  }

  // 3. Validate optimization goal and billing event
  if (!optimizationGoal || !billingEvent) {
    throw new MetaAdsCampaignCreationError(
      "Optimization goal and billing event are required.",
      400,
    );
  }
  const targeting = input.targeting;

  // 4. Validate targeting
  // Validate and normalize included locations
  const normalizedGeoLocations = normalizeMetaGeoLocations(
    input.targeting?.geo_locations,
    "geo_locations",
    true,
  );

  // Validate excluded locations when supplied
  const normalizedExcludedLocations = input.targeting?.excluded_geo_locations
    ? normalizeMetaGeoLocations(
      input.targeting.excluded_geo_locations,
      "excluded_geo_locations",
      false,
    )
    : undefined;
  // 1. Validate Advantage+ age range suggestion
  if (targeting.age_range !== undefined) {
    const [minAge, maxAge] = targeting.age_range;

    if (
      !Array.isArray(targeting.age_range) ||
      targeting.age_range.length !== 2 ||
      !Number.isInteger(minAge) ||
      !Number.isInteger(maxAge) ||
      minAge < 18 ||
      maxAge > 65 ||
      minAge > maxAge
    ) {
      throw new MetaAdsCampaignCreationError(
        "age_range must contain a valid [minimum, maximum] range between 18 and 65.",
        400,
      );
    }
  }

  const includedAudiences = normalizeMetaAudienceReferences(
    input.targeting.custom_audiences,
    "custom_audiences",
  );

  const excludedAudiences = normalizeMetaAudienceReferences(
    input.targeting.excluded_custom_audiences,
    "excluded_custom_audiences",
  );

  const includedAudienceIds = new Set(
    (includedAudiences ?? []).map((item) => item.id),
  );

  const conflictingAudience = (excludedAudiences ?? []).find(
    (item) => includedAudienceIds.has(item.id),
  );

  if (conflictingAudience) {
    throw new MetaAdsCampaignCreationError(
      "The same Custom Audience cannot be both included and excluded.",
      400,
    );
  }


  // 2. Normalize locale IDs
  const normalizedLocales = normalizeMetaNumericOptions(
    targeting.locales,
    "locales",
  );

  // 3. Normalize education status IDs
  const normalizedEducationStatuses = normalizeMetaNumericOptions(
    targeting.education_statuses,
    "education_statuses",
  );

  // 4. Normalize relationship status IDs
  const normalizedRelationshipStatuses = normalizeMetaNumericOptions(
    targeting.relationship_statuses,
    "relationship_statuses",
  );

  // Validate detailed targeting selections.
  const normalizedFlexibleSpec = normalizeMetaFlexibleSpec(
    input.targeting.flexible_spec,
  );

  // Stage 5: Advantage+ audience
  const advantageTargeting =
    buildMetaAdvantageAudienceTargeting(
      input.advantageAudience,
      input.placements?.deviceExpansion,
    );

  // Stage 6: Placements and devices
  const placementTargeting =
    normalizeMetaPlacementSettings(input.placements);
  // 5. Normalize college graduation years
  if (
    targeting.college_years !== undefined &&
    (
      !Array.isArray(targeting.college_years) ||
      targeting.college_years.length === 0 ||
      !targeting.college_years.every(
        (year) =>
          Number.isInteger(year) &&
          year >= 1900 &&
          year <= new Date().getFullYear() + 10,
      )
    )
  ) {
    throw new MetaAdsCampaignCreationError(
      "college_years must contain valid graduation years.",
      400,
    );
  }

  const hasRestrictedCategory = (input.specialAdCategories ?? []).some((category) =>
    META_RESTRICTED_AUDIENCE_CATEGORIES.has(category.toUpperCase()),
  );

  const hasRelaxableTargeting = Boolean(
    normalizedFlexibleSpec?.length ||
    includedAudiences?.length,
  );
  if (
    hasRestrictedCategory &&
    input.placements?.deviceExpansion === true
  ) {
    throw new MetaAdsCampaignCreationError(
      "Device expansion settings are unavailable for this Special Ad Category.",
      400,
    );
  }
  // 1. Determine budget ownership
  const hasDailyBudget = input.dailyBudgetAmount !== undefined;
  const hasLifetimeBudget = input.lifetimeBudgetAmount !== undefined;

  if (hasDailyBudget && hasLifetimeBudget) {
    throw new MetaAdsCampaignCreationError(
      "Provide either a daily budget or a lifetime budget, not both.",
      400,
    );
  }

  const budgetLevel =
    input.budgetLevel ??
    (hasDailyBudget || hasLifetimeBudget ? "AD_SET" : "CAMPAIGN");

  if (
    budgetLevel !== "CAMPAIGN" &&
    budgetLevel !== "AD_SET"
  ) {
    throw new MetaAdsCampaignCreationError(
      "budgetLevel must be CAMPAIGN or AD_SET.",
      400,
    );
  }

  // 2. Validate budget ownership
  if (
    budgetLevel === "CAMPAIGN" &&
    (hasDailyBudget || hasLifetimeBudget)
  ) {
    throw new MetaAdsCampaignCreationError(
      "Ad Set budget fields must be omitted when the Campaign owns the budget.",
      400,
    );
  }

  if (
    budgetLevel === "AD_SET" &&
    !hasDailyBudget &&
    !hasLifetimeBudget
  ) {
    throw new MetaAdsCampaignCreationError(
      "An Ad Set-level daily or lifetime budget is required.",
      400,
    );
  }

  // 3. Validate and normalize budgets
  let dailyBudgetMinorUnits: string | undefined;
  let lifetimeBudgetMinorUnits: string | undefined;
  let bidAmountMinorUnits: string | undefined;

  if (
    hasDailyBudget ||
    hasLifetimeBudget ||
    input.bidAmountInput !== undefined
  ) {
    if (!input.budgetCurrency?.trim()) {
      throw new MetaAdsCampaignCreationError(
        "Account currency is required for budget and bid conversion.",
        400,
      );
    }
  }

  if (hasDailyBudget) {
    dailyBudgetMinorUnits = toMetaMinorCurrencyUnits(
      input.dailyBudgetAmount!,
      input.budgetCurrency!,
    );
  }

  if (hasLifetimeBudget) {
    lifetimeBudgetMinorUnits = toMetaMinorCurrencyUnits(
      input.lifetimeBudgetAmount!,
      input.budgetCurrency!,
    );
  }

  // 4. Validate Ad Set bidding
  const supportedBidStrategies: MetaAdsBidStrategy[] = [
    "LOWEST_COST_WITHOUT_CAP",
    "LOWEST_COST_WITH_BID_CAP",
    "COST_CAP",
    "LOWEST_COST_WITH_MIN_ROAS",
  ];

  const bidStrategy =
    input.bid_strategy ??
    (budgetLevel === "AD_SET"
      ? "LOWEST_COST_WITHOUT_CAP"
      : undefined);

  if (
    bidStrategy !== undefined &&
    !supportedBidStrategies.includes(bidStrategy)
  ) {
    throw new MetaAdsCampaignCreationError(
      "Unsupported Meta Ads bid strategy.",
      400,
    );
  }

  const requiresBidAmount =
    bidStrategy === "LOWEST_COST_WITH_BID_CAP" ||
    bidStrategy === "COST_CAP";

  if (requiresBidAmount) {
    if (
      input.bidAmountInput === undefined ||
      !input.budgetCurrency?.trim()
    ) {
      throw new MetaAdsCampaignCreationError(
        "A bid amount and account currency are required for this bid strategy.",
        400,
      );
    }

    bidAmountMinorUnits = toMetaMinorCurrencyUnits(
      input.bidAmountInput,
      input.budgetCurrency,
    );
  } else if (
    input.bidAmountInput !== undefined &&
    bidStrategy !== "LOWEST_COST_WITH_MIN_ROAS"
  ) {
    throw new MetaAdsCampaignCreationError(
      "bidAmountInput is not applicable to the selected bid strategy.",
      400,
    );
  }

  // 5. Validate Minimum ROAS
  if (bidStrategy === "LOWEST_COST_WITH_MIN_ROAS") {
    const roasFloor = input.bid_constraints?.roas_average_floor;

    if (
      optimizationGoal !== "VALUE" ||
      !Number.isSafeInteger(roasFloor) ||
      roasFloor! <= 0
    ) {
      throw new MetaAdsCampaignCreationError(
        "Minimum ROAS requires VALUE optimization and a positive ROAS floor.",
        400,
      );
    }
  } else if (input.bid_constraints !== undefined) {
    throw new MetaAdsCampaignCreationError(
      "bid_constraints are only supported with LOWEST_COST_WITH_MIN_ROAS.",
      400,
    );
  }
  const normalizedSchedule = normalizeMetaSchedule(
    input.startTime,
    input.endTime,
    hasLifetimeBudget,
  );

  const normalizedAttributionSpec =
    normalizeMetaAttributionSpec(
      input.attributionSpec,
    );

  if (
    input.destinationType !== undefined &&
    (
      typeof input.destinationType !== "string" ||
      !input.destinationType.trim()
    )
  ) {
    throw new MetaAdsCampaignCreationError(
      "destinationType must be a non-empty string.",
      400,
    );
  }
  if (
    hasRestrictedCategory &&
    hasRelaxableTargeting &&
    input.advantageAudience === undefined
  ) {
    throw new MetaAdsCampaignCreationError(
      "Explicitly configure Advantage+ audience for this Special Ad Category.",
      400,
    );
  }

  if (
    hasRestrictedCategory &&
    [
      targeting.age_min,
      targeting.age_max,
      targeting.age_range,
      targeting.genders,
      targeting.education_statuses,
      targeting.relationship_statuses,
      targeting.college_years,
    ].some((value) => value !== undefined)
  ) {
    throw new MetaAdsCampaignCreationError(
      "Age, gender and demographic restrictions cannot be supplied for this Special Ad Category.",
      400,
    );
  }


  // Detailed-targeting exclusions are not supported.
  // Custom Audience exclusions will be handled separately.
  if ((input.targeting as Record<string, unknown>)[`exclusions`] !== undefined) {
    throw new MetaAdsCampaignCreationError(
      "Detailed targeting exclusions are no longer supported. Use excluded custom audiences for audience exclusions.",
      400,
    );
  }
  // const normalizedTargeting: MetaAdsTargeting = {
  //   ...input.targeting,
  //   geo_locations: normalizedGeoLocations as MetaGeoLocations,

  //   ...(normalizedExcludedLocations && {
  //     excluded_geo_locations:
  //       normalizedExcludedLocations as MetaExcludedGeoLocations,
  //   }),
  // };


  const normalizedTargeting: MetaAdsTargeting = {
    ...input.targeting,

    geo_locations: normalizedGeoLocations as MetaGeoLocations,

    ...(normalizedExcludedLocations && {
      excluded_geo_locations:
        normalizedExcludedLocations as MetaExcludedGeoLocations,
    }),

    ...(normalizedLocales && {
      locales: normalizedLocales,
    }),

    ...(normalizedEducationStatuses && {
      education_statuses: normalizedEducationStatuses,
    }),

    ...(normalizedRelationshipStatuses && {
      relationship_statuses: normalizedRelationshipStatuses,
    }),


    ...(normalizedFlexibleSpec && {
      flexible_spec: normalizedFlexibleSpec,
    }),
    // Stage 4: Custom and Lookalike Audiences
    ...(includedAudiences && {
      custom_audiences: includedAudiences,
    }),

    ...(excludedAudiences && {
      excluded_custom_audiences: excludedAudiences,
    }),

    // Stage 5: Advantage+ audience
    ...advantageTargeting,

    // Stage 6: Placement and device settings
    ...placementTargeting,
  };

  if (optimizationGoal === "APP_INSTALLS") {
    const devicePlatforms = (normalizedTargeting as Record<string, unknown>).device_platforms;
    const userOs = (normalizedTargeting as Record<string, unknown>).user_os;
    if (
      input.destinationType !== "APP_STORE" ||
      !Array.isArray(devicePlatforms) ||
      devicePlatforms.length !== 1 ||
      devicePlatforms[0] !== "mobile" ||
      !Array.isArray(userOs) ||
      userOs.length !== 1 ||
      !["ANDROID", "IOS"].includes(String(userOs[0]).toUpperCase())
    ) {
      throw new MetaAdsCampaignCreationError(
        "APP_INSTALLS requires APP_STORE destination and mobile-only targeting with exactly one supported user_os value (ANDROID or IOS).",
        400,
      );
    }
  }

  if (
    targeting.age_min !== undefined &&
    (!Number.isInteger(targeting.age_min) ||
      targeting.age_min < 18 ||
      targeting.age_min > 65)
  ) {
    throw new MetaAdsCampaignCreationError(
      "Minimum age must be between 18 and 65.",
      400,
    );
  }

  if (
    targeting.age_max !== undefined &&
    (!Number.isInteger(targeting.age_max) ||
      targeting.age_max < 18 ||
      targeting.age_max > 65)
  ) {
    throw new MetaAdsCampaignCreationError(
      "Maximum age must be between 18 and 65.",
      400,
    );
  }

  if (
    targeting.age_min !== undefined &&
    targeting.age_max !== undefined &&
    targeting.age_min > targeting.age_max
  ) {
    throw new MetaAdsCampaignCreationError(
      "Minimum age cannot be greater than maximum age.",
      400,
    );
  }

  if (
    targeting.genders !== undefined &&
    (!Array.isArray(targeting.genders) ||
      targeting.genders.some((gender) => gender !== 1 && gender !== 2))
  ) {
    throw new MetaAdsCampaignCreationError(
      "Targeting genders must contain only 1 (male) or 2 (female).",
      400,
    );
  }



  // 8. Validate mutation mode
  const validateOnly = input.validateOnly ?? true;

  if (typeof validateOnly !== "boolean") {
    throw new MetaAdsCampaignCreationError(
      "validateOnly must be a boolean.",
      400,
    );
  }

  if (!validateOnly && input.confirm !== true) {
    throw new MetaAdsCampaignCreationError(
      "Live Meta Ads Ad Set creation requires validateOnly: false and confirm: true.",
      400,
    );
  }

  // 9. Local validation-only response
  if (validateOnly) {
    return {
      validateOnly: true,
      adAccountId: context.adAccountId,
      campaignId,
      adSetId: null,
      name,
      status: "PAUSED",
      metaResponse: null,
    };
  }

  // 10. Build Meta Graph API request
  const url = new URL(
    `https://graph.facebook.com/${context.apiVersion}/${context.adAccountId}/adsets`,
  );

  const form = new URLSearchParams({
    name,
    campaign_id: campaignId,
    optimization_goal: optimizationGoal,
    billing_event: billingEvent,
    targeting: JSON.stringify(normalizedTargeting),
    status: "PAUSED",
  });
  // Destination resolved by objective compatibility validation
  if (objectiveValidation.destinationType) {
    form.set(
      "destination_type",
      objectiveValidation.destinationType,
    );
  }

  // Only Ad Set-level budgets belong in the Ad Set request
  if (budgetLevel === "AD_SET") {
    if (dailyBudgetMinorUnits) {
      form.set("daily_budget", dailyBudgetMinorUnits);
    }

    if (lifetimeBudgetMinorUnits) {
      form.set("lifetime_budget", lifetimeBudgetMinorUnits);
    }
  }

  // Ad Set bidding
  if (bidStrategy) {
    form.set("bid_strategy", bidStrategy);
  }

  if (bidAmountMinorUnits) {
    form.set("bid_amount", bidAmountMinorUnits);
  }

  if (input.bid_constraints) {
    form.set(
      "bid_constraints",
      JSON.stringify(input.bid_constraints),
    );
  }

  // Promoted object: add once
  if (input.promoted_object) {
    form.set(
      "promoted_object",
      JSON.stringify(input.promoted_object),
    );
  }

  // Schedule
  if (normalizedSchedule.startTime) {
    form.set("start_time", normalizedSchedule.startTime);
  }

  if (normalizedSchedule.endTime) {
    form.set("end_time", normalizedSchedule.endTime);
  }

  // Attribution
  if (normalizedAttributionSpec) {
    form.set(
      "attribution_spec",
      JSON.stringify(normalizedAttributionSpec),
    );
  }

  console.info("[META AD SET REQUEST]", {
    provider: "metaAds",
    apiVersion: context.apiVersion,
    mode: input.validateOnly ? "VALIDATE_ONLY" : "LIVE_CREATE",
    objective: input.campaignObjective,
    optimizationGoal,
    billingEvent,
    destinationType: objectiveValidation.destinationType ?? null,
    budgetLevel,
  });
  // 11. Call Meta API
  let response: Response;
  let responseBody: unknown;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${context.accessToken}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: form.toString(),
      signal: AbortSignal.timeout(30_000),
    });

    responseBody = await response.json().catch(() => null);
  } catch (error) {
    throw new MetaAdsCampaignCreationError(
      error instanceof Error
        ? `Could not reach Meta Graph API: ${error.message}`
        : "Could not reach Meta Graph API.",
      502,
    );
  }

  if (!response.ok) {
    throw new MetaAdsCampaignCreationError(
      getMetaErrorMessage(responseBody, response.status),
      response.status,
      responseBody,
    );
  }

  // 12. Verify Meta returned an Ad Set ID
  if (
    !responseBody ||
    typeof responseBody !== "object" ||
    !("id" in responseBody) ||
    typeof (responseBody as { id?: unknown }).id !== "string"
  ) {
    throw new MetaAdsCampaignCreationError(
      "Meta Ads returned a successful response without an Ad Set ID.",
      502,
      responseBody,
    );
  }

  const adSetId = (responseBody as { id: string }).id;

  return {
    validateOnly: false,
    adAccountId: context.adAccountId,
    campaignId,
    adSetId,
    name,
    status: "PAUSED",
    metaResponse: responseBody as Record<string, unknown>,
  };
}
function validateMetaHttpsUrl(
  value: string,
  fieldName: string,
): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new MetaAdsCampaignCreationError(
      `${fieldName} is required.`,
      400,
    );
  }

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(value.trim());
  } catch {
    throw new MetaAdsCampaignCreationError(
      `${fieldName} must be a valid URL.`,
      400,
    );
  }

  if (parsedUrl.protocol !== "https:") {
    throw new MetaAdsCampaignCreationError(
      `${fieldName} must use HTTPS.`,
      400,
    );
  }

  if (parsedUrl.username || parsedUrl.password) {
    throw new MetaAdsCampaignCreationError(
      `${fieldName} must not contain embedded credentials.`,
      400,
    );
  }


  return parsedUrl.toString();
}

export function normalizeMetaCarouselCards(value: unknown): MetaAdsCarouselCardInput[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > 5) {
    throw new MetaAdsCampaignCreationError("Meta Carousel requires 2–5 ordered image cards.", 400);
  }

  return value.map((candidate, index) => {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
      throw new MetaAdsCampaignCreationError(`Carousel card ${index + 1} must be an object.`, 400);
    }

    const card = candidate as Record<string, unknown>;
    const imageHash = typeof card.imageHash === "string" ? card.imageHash.trim() : "";
    const headline = typeof card.headline === "string" ? card.headline.trim() : "";
    const linkUrl = typeof card.linkUrl === "string" ? card.linkUrl.trim() : "";
    const description = typeof card.description === "string" ? card.description.trim() : "";

    if (!imageHash || imageHash.length > 300) {
      throw new MetaAdsCampaignCreationError(`Carousel card ${index + 1} requires a Meta image hash.`, 400);
    }
    if (!headline || headline.length > 100) {
      throw new MetaAdsCampaignCreationError(`Carousel card ${index + 1} headline is required and must not exceed 100 characters.`, 400);
    }
    if (description.length > 200) {
      throw new MetaAdsCampaignCreationError(`Carousel card ${index + 1} description must not exceed 200 characters.`, 400);
    }

    return {
      imageHash,
      linkUrl: validateMetaHttpsUrl(linkUrl, `Carousel card ${index + 1} destination URL`),
      headline,
      ...(description ? { description } : {}),
    };
  });
}

export async function createMetaAdsAdCreative(
  context: MetaAdsCreationContext,
  input: CreateMetaAdsAdCreativeInput,
): Promise<MetaAdsAdCreativeCreationResult> {
  // The creative service uses separate provider-native payloads for image and
  // video. Never coerce Carousel or destination-specific drafts into either.
  const creativeFormat = typeof input.format === "string"
    ? input.format.trim().toUpperCase()
    : input.format === undefined || input.format === null
      ? "SINGLE_IMAGE"
      : "";
  if (!["SINGLE_IMAGE", "SINGLE_VIDEO", "CAROUSEL", "CATALOG_TEMPLATE"].includes(creativeFormat)) {
    throw new MetaAdsCampaignCreationError(
      "Meta creative format must be SINGLE_IMAGE, SINGLE_VIDEO, CAROUSEL or CATALOG_TEMPLATE.",
      400,
    );
  }
  const destinationType = typeof input.destinationType === "string"
    ? input.destinationType.trim().toUpperCase()
    : input.destinationType === undefined || input.destinationType === null
      ? "WEBSITE"
      : "";
  if (!["WEBSITE", "INSTANT_FORM", "MESSAGING", "APP_STORE"].includes(destinationType)) {
    throw new MetaAdsCampaignCreationError("The current Meta creative service supports WEBSITE, INSTANT_FORM, MESSAGING and APP_STORE destinations.", 400);
  }
  if (creativeFormat === "CAROUSEL" && destinationType !== "WEBSITE") {
    throw new MetaAdsCampaignCreationError("Meta Carousel currently requires a Website destination.", 400);
  }
  const suppliedProductSetId = input.productSetId?.trim();
  if (creativeFormat === "CATALOG_TEMPLATE") {
    if (destinationType !== "WEBSITE") {
      throw new MetaAdsCampaignCreationError("CATALOG_TEMPLATE creatives require a Website destination.", 400);
    }
    if (!suppliedProductSetId || !/^\d+$/.test(suppliedProductSetId)) {
      throw new MetaAdsCampaignCreationError("A valid numeric Product Set ID is required for a Catalog Template creative.", 400);
    }
  } else if (suppliedProductSetId) {
    throw new MetaAdsCampaignCreationError("Product Set ID is only accepted with a CATALOG_TEMPLATE creative.", 400);
  }

  const instantFormId = destinationType === "INSTANT_FORM"
    ? input.instantFormId?.trim()
    : undefined;

  if (
    destinationType === "INSTANT_FORM" &&
    (!instantFormId || !/^\d+$/.test(instantFormId))
  ) {
    throw new MetaAdsCampaignCreationError(
      "A valid Page-owned Meta Instant Form ID is required for an Instant Form creative.",
      400,
    );
  }

  // 1. Validate creative name
  const name = input.name?.trim();

  if (!name || name.length > 100) {
    throw new MetaAdsCampaignCreationError(
      "Creative name is required and must not exceed 100 characters.",
      400,
    );
  }

  // 2. Validate Facebook Page ID
  const pageId = input.pageId?.trim();

  if (!pageId || !/^\d+$/.test(pageId)) {
    throw new MetaAdsCampaignCreationError(
      "A valid numeric Facebook Page ID is required.",
      400,
    );
  }
  if (input.existingPostId !== undefined && input.existingPostId !== null && typeof input.existingPostId !== "string") {
    throw new MetaAdsCampaignCreationError(
      "Existing Page Post ID must be a string when supplied explicitly.",
      400,
    );
  }
  const normalizedExistingPagePostId = typeof input.existingPostId === "string"
    ? input.existingPostId.trim()
    : "";

  if (normalizedExistingPagePostId) {
    const postMatch = /^(\d+)_(\d+)$/.exec(normalizedExistingPagePostId);
    if (!postMatch) {
      throw new MetaAdsCampaignCreationError(
        "Existing post ID must use the PageID_PostID format.",
        400,
      );
    }
    if (postMatch[1] !== pageId) {
      throw new MetaAdsCampaignCreationError(
        "Existing post does not belong to the selected Facebook Page.",
        400,
      );
    }
  }

  // 3. Validate optional Instagram Actor ID
  const instagramActorId = input.instagramActorId?.trim();

  if (instagramActorId && !/^\d+$/.test(instagramActorId)) {
    throw new MetaAdsCampaignCreationError(
      "Instagram Actor ID must be numeric.",
      400,
    );
  }

  if (normalizedExistingPagePostId && (creativeFormat !== "SINGLE_IMAGE" || destinationType !== "WEBSITE")) {
    throw new MetaAdsCampaignCreationError(
      "Existing Page-post mode currently supports Single Image format with a Website destination.",
      400,
    );
  }

  const messagingDestinationType = destinationType === "MESSAGING" ? input.messagingDestinationType : undefined;
  const messagingDestinationId = destinationType === "MESSAGING" ? input.messagingDestinationId?.trim() : undefined;
  let whatsappNumber: string | undefined;
  let messagingCallToAction: MetaAdsCallToAction | undefined;
  let messagingCtaValue: Record<string, string> | undefined;

  if (destinationType === "MESSAGING") {
    if (!messagingDestinationType || !["MESSENGER", "INSTAGRAM_DIRECT", "WHATSAPP"].includes(messagingDestinationType)) {
      throw new MetaAdsCampaignCreationError("A supported Messenger, Instagram Direct or WhatsApp identity is required.", 400);
    }
    if (!messagingDestinationId) {
      throw new MetaAdsCampaignCreationError("The selected Meta messaging identity ID is required.", 400);
    }
    if (messagingDestinationType === "MESSENGER" && messagingDestinationId !== pageId) {
      throw new MetaAdsCampaignCreationError("The selected Messenger identity must match the selected Facebook Page.", 400);
    }
    if (messagingDestinationType === "INSTAGRAM_DIRECT" && (!instagramActorId || messagingDestinationId !== instagramActorId)) {
      throw new MetaAdsCampaignCreationError("Instagram Direct requires the linked Instagram professional account ID as the Instagram Actor ID.", 400);
    }
    if (messagingDestinationType === "WHATSAPP") {
      const rawWhatsAppNumber = input.whatsappNumber?.trim() || messagingDestinationId;
      const normalizedWhatsAppNumber = rawWhatsAppNumber.replace(/[\s().-]/g, "");
      if (!/^\+?[1-9]\d{6,14}$/.test(normalizedWhatsAppNumber)) {
        throw new MetaAdsCampaignCreationError("The connected WhatsApp Business number must be a valid international phone number.", 400);
      }
      if (messagingDestinationId.replace(/[\s().-]/g, "") !== normalizedWhatsAppNumber) {
        throw new MetaAdsCampaignCreationError("The selected WhatsApp identity does not match the connected WhatsApp Business number.", 400);
      }
      whatsappNumber = normalizedWhatsAppNumber;
    }

    messagingCallToAction = messagingDestinationType === "MESSENGER"
      ? "MESSAGE_PAGE"
      : messagingDestinationType === "INSTAGRAM_DIRECT"
        ? "INSTAGRAM_MESSAGE"
        : "WHATSAPP_MESSAGE";
    messagingCtaValue = {
      app_destination: messagingDestinationType,
      app_destination_page_id: pageId,
      ...(whatsappNumber && { whatsapp_number: whatsappNumber }),
    };
    if (normalizedExistingPagePostId) {
      throw new MetaAdsCampaignCreationError("Messaging ads must use a new Single Image or Single Video creative; existing Page-post mode is not supported.", 400);
    }
  }

  // 4. Validate creative text
  const primaryText = input.primaryText?.trim();
  const headline = input.headline?.trim();
  const description = input.description?.trim();

  if (!normalizedExistingPagePostId && (!primaryText || !headline)) {
    throw new MetaAdsCampaignCreationError(
      "Primary text and headline are required when creating a new Page post creative.",
      400,
    );
  }

  // Existing Page-post mode is explicit opt-in. The selected post supplies
  // its own copy, media, destination and CTA through object_story_id.
  const normalizedCarouselCards = creativeFormat === "CAROUSEL"
    ? normalizeMetaCarouselCards(input.carouselCards)
    : undefined;

  let imageUrl: string | undefined;
  let imageHash: string | undefined;
  let videoId: string | undefined;
  let videoThumbnailUrl: string | undefined;
  let destinationUrl: string | undefined;

  if ((creativeFormat === "SINGLE_VIDEO" || creativeFormat === "CAROUSEL" || creativeFormat === "CATALOG_TEMPLATE") && normalizedExistingPagePostId) {
    throw new MetaAdsCampaignCreationError(
      "Existing Page-post mode cannot be combined with a new Single Video creative.",
      400,
    );
  }

  if (["INSTANT_FORM", "APP_STORE"].includes(destinationType) && normalizedExistingPagePostId) {
    throw new MetaAdsCampaignCreationError(
      "Instant Form and App Install ads must use a new destination-specific Ad Creative; existing Page-post mode is not supported.",
      400,
    );
  }

  if (!normalizedExistingPagePostId) {
    const validationOnlyMode = input.validateOnly ?? true;
    if (creativeFormat === "CATALOG_TEMPLATE") {
      destinationUrl = validateMetaHttpsUrl(input.destinationUrl, "Catalog website destination URL");
    } else if (creativeFormat === "SINGLE_IMAGE") {
      imageHash = input.imageHash?.trim() || undefined;
      const suppliedImageUrl = input.imageUrl?.trim();

      // Validation-only may reference a private AdSyntra Asset Library image;
      // the route validates ownership but intentionally does not upload it.
      if (!imageHash && !suppliedImageUrl && !validationOnlyMode) {
        throw new MetaAdsCampaignCreationError(
          "Either an uploaded Meta image hash or a valid HTTPS image URL is required for live creation of a new Meta Ad Creative.",
          400,
        );
      }
      if (!imageHash && suppliedImageUrl) {
        imageUrl = validateMetaHttpsUrl(suppliedImageUrl, "Creative image URL");
      }
    } else if (creativeFormat === "CAROUSEL") {
      if (!normalizedCarouselCards?.length) {
        throw new MetaAdsCampaignCreationError("Meta Carousel requires ordered child image cards.", 400);
      }
      if (!validationOnlyMode && normalizedCarouselCards.some((card) => card.imageHash === "VALIDATION_ONLY")) {
        throw new MetaAdsCampaignCreationError("Meta Carousel images must be uploaded to the selected Ad Account before live creation.", 400);
      }
      destinationUrl = validateMetaHttpsUrl(input.destinationUrl, "Carousel website destination URL");
    } else {
      const suppliedVideoId = input.videoId?.trim();
      if (suppliedVideoId && !/^\d+$/.test(suppliedVideoId)) {
        throw new MetaAdsCampaignCreationError("Meta Video ID must be numeric.", 400);
      }
      if (!suppliedVideoId && !validationOnlyMode) {
        throw new MetaAdsCampaignCreationError(
          "A processed Meta video ID is required for live Single Video creative creation.",
          400,
        );
      }
      videoId = suppliedVideoId || undefined;

      const suppliedThumbnailUrl = input.videoThumbnailUrl?.trim();
      if (suppliedThumbnailUrl) {
        videoThumbnailUrl = validateMetaHttpsUrl(
          suppliedThumbnailUrl,
          "Meta video thumbnail URL",
        );
      } else if (!validationOnlyMode) {
        throw new MetaAdsCampaignCreationError(
          "A processed HTTPS video thumbnail is required before creating a Meta video creative.",
          400,
        );
      }
    }

    if (creativeFormat !== "CATALOG_TEMPLATE") {
      destinationUrl = destinationType === "MESSAGING"
        ? undefined
        : destinationType === "INSTANT_FORM"
          ? "https://fb.me/"
          : destinationType === "APP_STORE"
            ? validateMetaHttpsUrl(input.destinationUrl, "App Store destination URL")
            : validateMetaHttpsUrl(input.destinationUrl, "Destination URL");
    }
  }

  // 6. Validate the CTA against the selected destination's supported set.
  const supportedCtas: MetaAdsCallToAction[] = creativeFormat === "CATALOG_TEMPLATE"
    ? ["SHOP_NOW"]
    : destinationType === "APP_STORE"
    ? ["INSTALL_MOBILE_APP"]
    : destinationType === "INSTANT_FORM"
      ? ["APPLY_NOW", "DOWNLOAD", "GET_QUOTE", "LEARN_MORE", "SIGN_UP", "SUBSCRIBE"]
      : destinationType === "MESSAGING"
        ? [messagingCallToAction!]
        : ["LEARN_MORE", "SHOP_NOW", "SIGN_UP", "CONTACT_US", "GET_QUOTE", "DOWNLOAD"];
  const resolvedCallToAction = creativeFormat === "CATALOG_TEMPLATE"
    ? "SHOP_NOW"
    : destinationType === "APP_STORE"
    ? "INSTALL_MOBILE_APP"
    : destinationType === "MESSAGING"
      ? messagingCallToAction!
      : input.callToAction;

  if (!supportedCtas.includes(resolvedCallToAction)) {
    throw new MetaAdsCampaignCreationError(
      "Unsupported Meta Ads call-to-action type.",
      400,
    );
  }

  // 7. Validate mutation mode
  const validateOnly = input.validateOnly ?? true;

  if (typeof validateOnly !== "boolean") {
    throw new MetaAdsCampaignCreationError(
      "validateOnly must be a boolean.",
      400,
    );
  }

  if (!validateOnly && input.confirm !== true) {
    throw new MetaAdsCampaignCreationError(
      "Live Ad Creative creation requires validateOnly: false and confirm: true.",
      400,
    );
  }

  // 8. Local validation-only response
  if (validateOnly) {
    return {
      validateOnly: true,
      adAccountId: context.adAccountId,
      creativeId: null,
      name,
      pageId,
      metaResponse: null,
    };
  }

  // Build Meta Ad Creative request

  const form = new URLSearchParams({
    name,
  });

  if (creativeFormat === "CATALOG_TEMPLATE") {
    form.set("product_set_id", suppliedProductSetId!);
  }

  if (normalizedExistingPagePostId) {
    // Existing Page post creative
    const match = /^(\d+)_(\d+)$/.exec(normalizedExistingPagePostId);

    if (!match) {
      throw new MetaAdsCampaignCreationError(
        "Existing post ID must use the PageID_PostID format.",
        400,
      );
    }

    if (match[1] !== pageId) {
      throw new MetaAdsCampaignCreationError(
        "Existing post does not belong to the selected Facebook Page.",
        400,
      );
    }

    form.set("object_story_id", normalizedExistingPagePostId);

    console.info("[META CREATIVE REQUEST]", {
      provider: "metaAds",
      format: creativeFormat,
      mode: "EXISTING_PAGE_POST",
    });
  } else {
    // New unpublished Page post creative
    const primaryText = input.primaryText?.trim();
    const headline = input.headline?.trim();
    const description = input.description?.trim();

    if (!primaryText || !headline) {
      throw new MetaAdsCampaignCreationError(
        "Primary text and headline are required.",
        400,
      );
    }



    const supportedCtas: MetaAdsCallToAction[] = destinationType === "APP_STORE"
      ? ["INSTALL_MOBILE_APP"]
      : destinationType === "INSTANT_FORM"
        ? ["APPLY_NOW", "DOWNLOAD", "GET_QUOTE", "LEARN_MORE", "SIGN_UP", "SUBSCRIBE"]
        : destinationType === "MESSAGING"
          ? [messagingCallToAction!]
          : ["LEARN_MORE", "SHOP_NOW", "SIGN_UP", "CONTACT_US", "GET_QUOTE", "DOWNLOAD"];

    if (!supportedCtas.includes(resolvedCallToAction)) {
      throw new MetaAdsCampaignCreationError(
        "Unsupported Meta Ads call-to-action type.",
        400,
      );
    }

    const callToActionValue = destinationType === "INSTANT_FORM"
      ? {
          link: "https://fb.me/",
          lead_gen_form_id: instantFormId!,
        }
      : destinationType === "MESSAGING"
        ? messagingCtaValue!
        : { link: destinationUrl! };

    const objectStorySpec = {
      page_id: pageId,

      ...(instagramActorId && {
        instagram_actor_id: instagramActorId,
      }),

      ...(creativeFormat === "SINGLE_VIDEO"
        ? {
            video_data: {
              video_id: videoId!,
              image_url: videoThumbnailUrl!,
              message: primaryText,
              title: headline,
              ...(description && { link_description: description }),
              call_to_action: {
                type: resolvedCallToAction,
                value: callToActionValue,
              },
            },
          }
        : creativeFormat === "CAROUSEL"
          ? {
              link_data: {
                link: destinationUrl!,
                message: primaryText,
                name: headline,
                ...(description && { description }),
                child_attachments: normalizedCarouselCards!.map((card) => ({
                  image_hash: card.imageHash,
                  link: card.linkUrl,
                  name: card.headline,
                  ...(card.description && { description: card.description }),
                })),
                // Preserve advertiser-supplied order; do not let Meta reorder cards.
                multi_share_optimized: false,
                call_to_action: {
                  type: resolvedCallToAction,
                  value: callToActionValue,
                },
              },
            }
          : creativeFormat === "CATALOG_TEMPLATE"
          ? {
              template_data: {
                message: primaryText,
                link: destinationUrl!,
                name: headline,
                ...(description && { description }),
                call_to_action: {
                  type: "SHOP_NOW",
                  value: { link: destinationUrl! },
                },
              },
            }
          : {
              link_data: {
                ...(imageHash
                  ? { image_hash: imageHash }
                  : { picture: imageUrl! }),
                ...(destinationType !== "MESSAGING" && { link: destinationUrl! }),
                message: primaryText,
                name: headline,
                ...(description && { description }),
                call_to_action: {
                  type: resolvedCallToAction,
                  value: callToActionValue,
                },
              },
            }),
    };

    form.set(
      "object_story_spec",
      JSON.stringify(objectStorySpec),
    );
  }
  // 10. Prepare Graph API request
  const url = new URL(
    `https://graph.facebook.com/${context.apiVersion}/${context.adAccountId}/adcreatives`,
  );

  // const form = new URLSearchParams({
  //   name,
  //   object_story_spec: JSON.stringify(objectStorySpec),
  // });

  // 11. Create Ad Creative
  let response: Response;
  let responseBody: unknown;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${context.accessToken}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: form.toString(),
      signal: AbortSignal.timeout(30_000),
    });

    responseBody = await response.json().catch(() => null);
  } catch (error) {
    throw new MetaAdsCampaignCreationError(
      error instanceof Error
        ? `Could not reach Meta Graph API: ${error.message}`
        : "Could not reach Meta Graph API.",
      502,
    );
  }

  // 12. Handle Meta API errors
  if (!response.ok) {
    throw new MetaAdsCampaignCreationError(
      getMetaErrorMessage(responseBody, response.status),
      response.status,
      responseBody,
    );
  }

  // 13. Verify Creative ID
  if (
    !responseBody ||
    typeof responseBody !== "object" ||
    !("id" in responseBody) ||
    typeof (responseBody as { id?: unknown }).id !== "string"
  ) {
    throw new MetaAdsCampaignCreationError(
      "Meta Ads returned a successful response without a Creative ID.",
      502,
      responseBody,
    );
  }

  const creativeId = (responseBody as { id: string }).id;

  return {
    validateOnly: false,
    adAccountId: context.adAccountId,
    creativeId,
    name,
    pageId,
    metaResponse: responseBody as Record<string, unknown>,
  };
}


export async function createMetaAdsCampaign(
  context: MetaAdsCreationContext,
  input: CreateMetaAdsCampaignInput,
): Promise<MetaAdsCampaignCreationResult> {
  const validated = validateCreateCampaignInput(input);


  if (validated.validateOnly && !validated.metaValidateOnly) {
    return {
      validateOnly: true,
      adAccountId: context.adAccountId,
      campaignId: null,
      name: validated.name,
      objective: validated.objective,
      status: "PAUSED",
      buyingType: validated.buyingType,
      metaResponse: null,
      validationSource: "LOCAL",
    };
  }

  const url = new URL(
    `https://graph.facebook.com/${context.apiVersion}/${context.adAccountId}/campaigns`,
  );

  const form = new URLSearchParams({
    name: validated.name,
    objective: validated.objective,
    status: "PAUSED",
    buying_type: validated.buyingType,
    special_ad_categories: JSON.stringify(validated.specialAdCategories),
  });

  if (validated.metaValidateOnly) {
    form.set("execution_options", JSON.stringify(["validate_only"]));
  }

  if (validated.specialAdCategoryCountries.length > 0) {
    form.set(
      "special_ad_category_country",
      JSON.stringify(validated.specialAdCategoryCountries),
    );
  }

  if (validated.promotedObject) {
    form.set("promoted_object", JSON.stringify(validated.promotedObject));
  }

  if (validated.startTime) {
    form.set("start_time", validated.startTime);
  }

  if (validated.stopTime) {
    form.set("stop_time", validated.stopTime);
  }

  // Campaign-level budget. Budget amounts are included only when the
  // Campaign owns the budget. A Campaign bid_strategy is also sent for the
  // explicit Ad Set budget-sharing case because Meta rejects the sharing flag
  // without a Campaign-level strategy, even though the Ad Set retains its own
  // bid_strategy and bid_amount settings.
  if (validated.budgetLevel === "CAMPAIGN") {
    if (validated.dailyBudgetMinorUnits) {
      form.set(
        "daily_budget",
        validated.dailyBudgetMinorUnits,
      );
    }

    if (validated.lifetimeBudgetMinorUnits) {
      form.set(
        "lifetime_budget",
        validated.lifetimeBudgetMinorUnits,
      );
    }
  }

  if (validated.bidStrategy) {
    form.set("bid_strategy", validated.bidStrategy);
  }

  if (validated.isAdsetBudgetSharingEnabled !== undefined) {
    form.set(
      "is_adset_budget_sharing_enabled",
      String(validated.isAdsetBudgetSharingEnabled),
    );
  }

  let response: Response;
  let responseBody: unknown;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${context.accessToken}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: form.toString(),
      signal: AbortSignal.timeout(30_000),
    });

    responseBody = await response.json().catch(() => null);
  } catch (error) {
    throw new MetaAdsCampaignCreationError(
      error instanceof Error
        ? `Could not reach Meta Graph API: ${error.message}`
        : "Could not reach Meta Graph API.",
      502,
    );
  }

  if (!response.ok) {
    throw new MetaAdsCampaignCreationError(
      getMetaErrorMessage(responseBody, response.status),
      response.status,
      responseBody,
    );
  }

  // Meta's native validate_only response is success:true and intentionally
  // contains no Campaign ID because no external resource is created.
  if (validated.metaValidateOnly) {
    if (
      !responseBody ||
      typeof responseBody !== "object" ||
      Array.isArray(responseBody) ||
      (responseBody as Record<string, unknown>).success !== true
    ) {
      throw new MetaAdsCampaignCreationError(
        "Meta did not confirm native Campaign validation success.",
        502,
        responseBody,
      );
    }

    return {
      validateOnly: true,
      adAccountId: context.adAccountId,
      campaignId: null,
      name: validated.name,
      objective: validated.objective,
      status: "PAUSED",
      buyingType: validated.buyingType,
      metaResponse: responseBody as Record<string, unknown>,
      validationSource: "META_API",
    };
  }

  if (
    !responseBody ||
    typeof responseBody !== "object" ||
    !("id" in responseBody) ||
    typeof (responseBody as { id?: unknown }).id !== "string"
  ) {
    throw new MetaAdsCampaignCreationError(
      "Meta Ads returned a successful response without a campaign ID.",
      502,
      responseBody,
    );
  }

  return {
    validateOnly: false,
    adAccountId: context.adAccountId,
    campaignId: (responseBody as { id: string }).id,
    name: validated.name,
    objective: validated.objective,
    status: "PAUSED",
    buyingType: validated.buyingType,
    metaResponse: responseBody as Record<string, unknown>,
  };
}

export async function getMetaAdsCreationContext(
  userId: string,
  selectedAccountId: string,
): Promise<MetaAdsCreationContext> {
  if (!userId?.trim()) {
    throw new MetaAdsCampaignCreationError(
      "Authenticated user ID is required.",
      401,
    );
  }

  if (!selectedAccountId?.trim()) {
    throw new MetaAdsCampaignCreationError(
      "A Meta Ads account must be selected.",
      400,
    );
  }

  const adAccountId = normalizeAdAccountId(selectedAccountId);
  const accessToken = await getProviderAccessToken(userId, "metaAds");

  return {
    adAccountId,
    accessToken,
    apiVersion: getMetaApiVersion(),
  };
}

export async function createMetaAdsCampaignForUser(
  userId: string,
  selectedAccountId: string,
  input: CreateMetaAdsCampaignBundleInput,
  onResourceCreated?: MetaAdsResourceCheckpointHandler,
): Promise<MetaAdsCampaignBundleCreationResult> {
  const validateOnly = input.campaign.validateOnly ?? true;
  const confirm = input.campaign.confirm;
  const creativeFormat = String(input.creative.format ?? "").trim().toUpperCase();
  const isCatalogDynamicProductAd = creativeFormat === "CATALOG_TEMPLATE";

  // The service layer is a second safety boundary. The live matrix and its
  // default-off format flags remain authoritative at the provider boundary.
  if (!validateOnly) {
    if (isCatalogDynamicProductAd) {
      if (process.env.META_CATALOG_LIVE_CREATION_ENABLED?.trim().toLowerCase() !== "true") {
        throw new MetaAdsCampaignCreationError(
          "Live Meta Catalog creation is disabled on the API server. Set META_CATALOG_LIVE_CREATION_ENABLED=true to explicitly enable controlled testing.",
          403,
        );
      }
    } else {
      const support = evaluateMetaLiveCreationSupport(input);
      if (!support.allowed) {
        throw new MetaAdsCampaignCreationError(
          support.reason ?? "This Meta Campaign configuration is not enabled for live creation.",
          403,
        );
      }
    }
    if (confirm !== true) {
      throw new MetaAdsCampaignCreationError(
        "Live Meta Ads creation requires confirm:true.",
        400,
      );
    }
  }

  // Keep logs operational and low-sensitivity. Never log advertiser copy,
  // destination URLs, targeting, Page IDs or raw provider request payloads.
  console.info("[META ADS CAMPAIGN BUNDLE REQUEST]", {
    provider: "metaAds",
    mode: validateOnly ? "VALIDATE_ONLY" : "LIVE_CREATE",
    objective: input.campaign.objective,
    creativeFormat,
    destinationType: input.creative.destinationType ?? null,
  });

  const budgetLevel = input.campaign.budgetLevel ?? "CAMPAIGN";

  // Keep campaign and Ad Set configuration consistent.
  if (
    input.adSet.budgetLevel !== undefined &&
    input.adSet.budgetLevel !== budgetLevel
  ) {
    throw new MetaAdsCampaignCreationError(
      "Campaign and Ad Set budget levels do not match.",
      400,
    );
  }

  if (
    input.adSet.campaignObjective !== input.campaign.objective
  ) {
    throw new MetaAdsCampaignCreationError(
      "Campaign objective and Ad Set campaignObjective must match.",
      400,
    );
  }

  if (String(input.creative.format ?? "").trim().toUpperCase() === "CATALOG_TEMPLATE") {
    const campaignCatalogId = input.campaign.promotedObject?.product_catalog_id?.trim();
    const adSetProductSetId = input.adSet.promoted_object?.product_set_id?.trim();
    const creativeProductSetId = input.creative.productSetId?.trim();
    if (
      input.campaign.objective !== "OUTCOME_SALES" ||
      input.adSet.optimization_goal.trim().toUpperCase() !== "LINK_CLICKS" ||
      input.adSet.destinationType !== "WEBSITE" ||
      input.creative.destinationType !== "WEBSITE" ||
      !campaignCatalogId || !/^\d+$/.test(campaignCatalogId) ||
      !adSetProductSetId || !/^\d+$/.test(adSetProductSetId) ||
      adSetProductSetId !== creativeProductSetId ||
      input.adSet.promoted_object?.custom_event_type?.trim().toUpperCase() !== "PURCHASE" ||
      input.creative.callToAction !== "SHOP_NOW" ||
      input.adSet.placements?.mode !== "AUTOMATIC"
    ) {
      throw new MetaAdsCampaignCreationError(
        "Catalog Dynamic Product Ads require matching Campaign Catalog and Ad Set/Creative Product Set IDs, OUTCOME_SALES, Link Clicks optimization, a v26.0-compatible billing event, Website destination, PURCHASE custom event, Automatic placements and Shop Now CTA.",
        400,
      );
    }
    if (input.adSet.promoted_object?.pixel_id || input.adSet.promoted_object?.custom_conversion_id || input.adSet.promoted_object?.offline_conversion_data_set_id) {
      throw new MetaAdsCampaignCreationError("The initial Catalog Link Clicks workflow must not include website Pixel or Custom Conversion optimization fields.", 400);
    }
  } else if (
    input.campaign.promotedObject?.product_catalog_id ||
    input.adSet.promoted_object?.product_set_id ||
    input.creative.productSetId
  ) {
    throw new MetaAdsCampaignCreationError("Catalog and Product Set identifiers are only accepted with a CATALOG_TEMPLATE creative.", 400);
  }

  if (input.adSet.optimization_goal.trim().toUpperCase() === "APP_INSTALLS") {
    const applicationId = input.adSet.promoted_object?.application_id?.trim();
    const hasMatchingInstallTracking = Boolean(
      applicationId &&
      input.ad.trackingSpecs?.some((spec) =>
        Array.isArray(spec["action.type"]) &&
        spec["action.type"].includes("mobile_app_install") &&
        Array.isArray(spec.application) &&
        spec.application.includes(applicationId),
      ),
    );

    if (
      input.campaign.objective !== "OUTCOME_APP_PROMOTION" ||
      input.adSet.destinationType !== "APP_STORE" ||
      !applicationId ||
      !input.adSet.promoted_object?.object_store_url ||
      !hasMatchingInstallTracking
    ) {
      throw new MetaAdsCampaignCreationError(
        "App Install creation requires OUTCOME_APP_PROMOTION, APP_STORE, a matching promoted application/store listing and mobile_app_install tracking for that application.",
        400,
      );
    }
  }

  if (input.campaign.isAdsetBudgetSharingEnabled === true) {
    const campaignBidStrategy = input.campaign.bidStrategy;
    const adSetBidStrategy = input.adSet.bid_strategy;

    if (!campaignBidStrategy || !adSetBidStrategy) {
      throw new MetaAdsCampaignCreationError(
        "Ad Set budget sharing requires bidStrategy on the Campaign and bid_strategy on the Ad Set.",
        400,
      );
    }

    if (campaignBidStrategy !== adSetBidStrategy) {
      throw new MetaAdsCampaignCreationError(
        "Campaign bidStrategy and Ad Set bid_strategy must match when Ad Set budget sharing is enabled.",
        400,
      );
    }
  }

  // Resolve credentials only after local configuration and live-mode guards pass.
  // Meta's Lead Ads creation flow requires a Page Access Token for the
  // Ad Set, Ad Creative and Ad operations. Resolve it from the authenticated
  // identity and use it only in this in-memory bundle execution context.
  let context = await getMetaAdsCreationContext(
    userId,
    selectedAccountId,
  );
  if (input.creative.destinationType === "INSTANT_FORM") {
    const pageId = input.creative.pageId?.trim() ?? "";
    if (!/^\d+$/.test(pageId)) {
      throw new MetaAdsCampaignCreationError(
        "A numeric Facebook Page ID is required for a Meta Instant Form Lead Ad.",
        400,
      );
    }
    try {
      const pageAccessToken = await getAccessiblePageAccessToken(
        userId,
        pageId,
        context.apiVersion,
      );
      context = { ...context, accessToken: pageAccessToken };
    } catch (error) {
      const record = error && typeof error === "object"
        ? error as Record<string, unknown>
        : null;
      const statusCode = typeof record?.statusCode === "number"
        ? record.statusCode
        : 502;
      throw new MetaAdsCampaignCreationError(
        error instanceof Error
          ? error.message
          : "Unable to resolve a Page Access Token for the selected Meta Lead Ad.",
        statusCode,
      );
    }
  }

  const adSetInput = {
    ...input.adSet,
    campaignObjective: input.campaign.objective,
    budgetLevel,
    specialAdCategories:
      input.campaign.specialAdCategories ?? [],
    validateOnly,
    confirm,
  };

  const creativeInput = {
    ...input.creative,
    validateOnly,
    confirm,
  };

  // VALIDATION-ONLY FLOW
  // No Meta objects are created in this section.
  if (validateOnly) {
    const campaignResult = await createMetaAdsCampaign(
      context,
      {
        ...input.campaign,
        validateOnly: true,
      },
    );

    const adSetResult = await createMetaAdsAdSet(
      context,
      {
        ...adSetInput,
        campaignId: "1",
        validateOnly: true,
      },
    );

    const creativeResult = await createMetaAdsAdCreative(
      context,
      creativeInput,
    );

    const adResult = await createMetaAdsAd(
      context,
      {
        ...input.ad,
        adSetId: "1",
        creativeId: "1",
        validateOnly: true,
      },
    );

    return {
      validateOnly: true,
      adAccountId: context.adAccountId,
      campaign: campaignResult,
      adSet: {
        ...adSetResult,
        campaignId: null,
      },
      creative: creativeResult,
      ad: {
        ...adResult,
        adSetId: null,
        creativeId: null,
      },
    };
  }

  // LIVE CREATION FLOW
  // Preflight the Ad Set locally before creating the Campaign resource. This
  // catches malformed/overlapping targeting before a partial provider object
  // can be left behind. createMetaAdsAdSet(validateOnly:true) performs local
  // validation only and does not send a Graph API mutation.
  await createMetaAdsAdSet(context, {
    ...adSetInput,
    campaignId: "1",
    validateOnly: true,
  });

  // Every created object remains PAUSED.
  const partialResult: {
    campaign?: MetaAdsCampaignCreationResult;
    adSet?: MetaAdsAdSetCreationResult;
    creative?: MetaAdsAdCreativeCreationResult;
    ad?: MetaAdsAdCreationResult;
  } = {};

  let failedStep = "campaign";

  try {
    // 1. Campaign
    const campaignResult = await createMetaAdsCampaign(
      context,
      {
        ...input.campaign,
        validateOnly: false,
        confirm: true,
      },
    );

    partialResult.campaign = campaignResult;

    if (!campaignResult.campaignId) {
      throw new MetaAdsCampaignCreationError(
        "Campaign creation did not return a Campaign ID.",
        502,
      );
    }

    await onResourceCreated?.({
      resourceType: "campaign",
      resourceId: campaignResult.campaignId,
    });

    // 2. Ad Set
    failedStep = "Ad Set";

    const adSetResult = await createMetaAdsAdSet(
      context,
      {
        ...adSetInput,
        campaignId: campaignResult.campaignId,
        validateOnly: false,
        confirm: true,
      },
    );

    partialResult.adSet = adSetResult;

    if (!adSetResult.adSetId) {
      throw new MetaAdsCampaignCreationError(
        "Ad Set creation did not return an Ad Set ID.",
        502,
      );
    }

    await onResourceCreated?.({
      resourceType: "adSet",
      resourceId: adSetResult.adSetId,
    });

    // 3. Creative
    failedStep = "Creative";

    const creativeResult = await createMetaAdsAdCreative(
      context,
      {
        ...creativeInput,
        validateOnly: false,
        confirm: true,
      },
    );

    partialResult.creative = creativeResult;

    if (!creativeResult.creativeId) {
      throw new MetaAdsCampaignCreationError(
        "Creative creation did not return a Creative ID.",
        502,
      );
    }

    await onResourceCreated?.({
      resourceType: "creative",
      resourceId: creativeResult.creativeId,
    });

    // 4. Ad
    failedStep = "Ad";

    const adResult = await createMetaAdsAd(
      context,
      {
        ...input.ad,
        adSetId: adSetResult.adSetId,
        creativeId: creativeResult.creativeId,
        validateOnly: false,
        confirm: true,
      },
    );

    partialResult.ad = adResult;

    if (adResult.adId) {
      await onResourceCreated?.({
        resourceType: "ad",
        resourceId: adResult.adId,
      });
    }

    return {
      validateOnly: false,
      adAccountId: context.adAccountId,
      campaign: campaignResult,
      adSet: {
        ...adSetResult,
        campaignId: null,
      },
      creative: creativeResult,
      ad: {
        ...adResult,
        adSetId: null,
        creativeId: null,
      },
    };
  } catch (error) {
    if (Object.keys(partialResult).length === 0) {
      throw error;
    }

    const message =
      error instanceof Error
        ? error.message
        : "Unknown Meta Ads creation error.";

    const statusCode =
      error instanceof MetaAdsCampaignCreationError
        ? error.statusCode
        : 502;


    const originalErrorDetails =
      error instanceof MetaAdsCampaignCreationError
        ? error.details
        : null;

    throw new MetaAdsCampaignCreationError(
      `Meta Ads setup partially completed. Creation failed during ${failedStep}: ${message}`,
      statusCode,
      {
        failedStep,
        partialResult,
        originalError: message,
        originalErrorDetails,
      },
    );
  }
}
/**
 * Existing Meta resources already attached to the saved local campaign.
 * IDs in this object are reused; this resume flow never recreates them.
 */
export interface MetaAdsExistingResourceIds {
  adSetId?: string | null;
  creativeId?: string | null;
  adId?: string | null;
}

export interface ResumeMetaAdsCampaignOptions {
  /** Existing Meta Campaign ID. This method never creates a Campaign. */
  campaignId: string;
  /** IDs recovered from the local CampaignModel provider.resources array. */
  existingResourceIds?: MetaAdsExistingResourceIds;
  /**
   * Must be explicitly true before creating any missing child resource.
   * Set this only after reconciling the Meta account/Ads Manager and confirming
   * that the missing Ad Set, Creative and Ad do not already exist.
   */
  confirmMissingResources?: boolean;
}

export type MetaAdsCampaignResumeResult =
  MetaAdsCampaignBundleCreationResult & {
    resumed: true;
    reusedResources: Array<"campaign" | "adSet" | "creative" | "ad">;
  };

/**
 * Resume a partially-created Meta campaign without creating a second Campaign.
 * The caller must load the existing local campaign, pass its persisted provider
 * configuration and the Meta child IDs already saved in provider.resources.
 */
export async function resumeMetaAdsCampaignForUser(
  userId: string,
  selectedAccountId: string,
  input: CreateMetaAdsCampaignBundleInput,
  options: ResumeMetaAdsCampaignOptions,
  onResourceCreated?: MetaAdsResourceCheckpointHandler,
): Promise<MetaAdsCampaignResumeResult> {
  const campaignId = options.campaignId?.trim();

  if (!campaignId || !/^\d+$/.test(campaignId)) {
    throw new MetaAdsCampaignCreationError(
      "A valid existing Meta Campaign ID is required to resume creation.",
      400,
    );
  }

  if (!input?.campaign || !input?.adSet || !input?.creative || !input?.ad) {
    throw new MetaAdsCampaignCreationError(
      "The saved Meta campaign, Ad Set, creative and ad configuration is required.",
      400,
    );
  }

  const existing = options.existingResourceIds ?? {};
  const existingAdSetId = existing.adSetId?.trim() || null;
  const existingCreativeId = existing.creativeId?.trim() || null;
  const existingAdId = existing.adId?.trim() || null;

  const missingResources = [
    ...(!existingAdSetId ? ["Ad Set"] : []),
    ...(!existingCreativeId ? ["Ad Creative"] : []),
    ...(!existingAdId ? ["Ad"] : []),
  ];

  if (missingResources.length > 0 && options.confirmMissingResources !== true) {
    throw new MetaAdsCampaignCreationError(
      `Retry has been blocked because these Meta resources have no saved IDs: ${missingResources.join(", ")}. Check the Meta account first, then explicitly confirm that the missing resources do not already exist.`,
      409,
      {
        requiresResourceReconciliation: true,
        existingCampaignId: campaignId,
        missingResources,
      },
    );
  }

  const context = await getMetaAdsCreationContext(
    userId,
    selectedAccountId,
  );

  const budgetLevel = input.campaign.budgetLevel ?? "CAMPAIGN";

  if (
    input.adSet.budgetLevel !== undefined &&
    input.adSet.budgetLevel !== budgetLevel
  ) {
    throw new MetaAdsCampaignCreationError(
      "Campaign and Ad Set budget levels do not match.",
      400,
    );
  }

  if (input.adSet.campaignObjective !== input.campaign.objective) {
    throw new MetaAdsCampaignCreationError(
      "Campaign objective and Ad Set campaignObjective must match.",
      400,
    );
  }

  const campaignResult: MetaAdsCampaignCreationResult = {
    validateOnly: false,
    adAccountId: context.adAccountId,
    campaignId,
    name: input.campaign.name,
    objective: input.campaign.objective,
    status: "PAUSED",
    buyingType: input.campaign.buyingType ?? "AUCTION",
    // This campaign was created in the earlier attempt; no create call is made.
    metaResponse: null,
  };

  const partialResult: {
    campaign?: MetaAdsCampaignCreationResult;
    adSet?: MetaAdsAdSetCreationResult;
    creative?: MetaAdsAdCreativeCreationResult;
    ad?: MetaAdsAdCreationResult;
  } = { campaign: campaignResult };

  const reusedResources: Array<"campaign" | "adSet" | "creative" | "ad"> = [
    "campaign",
  ];

  let failedStep = "Ad Set";

  try {
    let adSetResult: MetaAdsAdSetCreationResult;

    if (existingAdSetId) {
      reusedResources.push("adSet");
      adSetResult = {
        validateOnly: false,
        adAccountId: context.adAccountId,
        campaignId,
        adSetId: existingAdSetId,
        name: input.adSet.name,
        status: "PAUSED",
        metaResponse: null,
      };
    } else {
      adSetResult = await createMetaAdsAdSet(context, {
        ...input.adSet,
        campaignId,
        campaignObjective: input.campaign.objective,
        budgetLevel,
        specialAdCategories: input.campaign.specialAdCategories ?? [],
        validateOnly: false,
        confirm: true,
      });

      if (!adSetResult.adSetId) {
        throw new MetaAdsCampaignCreationError(
          "Meta Ads returned no Ad Set ID while resuming the campaign.",
          502,
          adSetResult.metaResponse,
        );
      }
    }

    partialResult.adSet = adSetResult;
    if (!existingAdSetId && adSetResult.adSetId) {
      await onResourceCreated?.({
        resourceType: "adSet",
        resourceId: adSetResult.adSetId,
      });
    }

    let creativeResult: MetaAdsAdCreativeCreationResult;
    failedStep = "Creative";

    if (existingCreativeId) {
      reusedResources.push("creative");
      creativeResult = {
        validateOnly: false,
        adAccountId: context.adAccountId,
        creativeId: existingCreativeId,
        name: input.creative.name,
        pageId: input.creative.pageId,
        metaResponse: null,
      };
    } else {
      creativeResult = await createMetaAdsAdCreative(context, {
        ...input.creative,
        validateOnly: false,
        confirm: true,
      });

      if (!creativeResult.creativeId) {
        throw new MetaAdsCampaignCreationError(
          "Meta Ads returned no Ad Creative ID while resuming the campaign.",
          502,
          creativeResult.metaResponse,
        );
      }
    }

    partialResult.creative = creativeResult;
    if (!existingCreativeId && creativeResult.creativeId) {
      await onResourceCreated?.({
        resourceType: "creative",
        resourceId: creativeResult.creativeId,
      });
    }

    let adResult: MetaAdsAdCreationResult;
    failedStep = "Ad";

    if (existingAdId) {
      reusedResources.push("ad");
      adResult = {
        validateOnly: false,
        adAccountId: context.adAccountId,
        adId: existingAdId,
        adSetId: adSetResult.adSetId!,
        creativeId: creativeResult.creativeId!,
        name: input.ad.name,
        status: "PAUSED",
        metaResponse: null,
      };
    } else {
      adResult = await createMetaAdsAd(context, {
        ...input.ad,
        adSetId: adSetResult.adSetId!,
        creativeId: creativeResult.creativeId!,
        validateOnly: false,
        confirm: true,
      });

      if (!adResult.adId) {
        throw new MetaAdsCampaignCreationError(
          "Meta Ads returned no Ad ID while resuming the campaign.",
          502,
          adResult.metaResponse,
        );
      }
    }

    partialResult.ad = adResult;
    if (!existingAdId && adResult.adId) {
      await onResourceCreated?.({
        resourceType: "ad",
        resourceId: adResult.adId,
      });
    }

    return {
      validateOnly: false,
      adAccountId: context.adAccountId,
      campaign: campaignResult,
      adSet: adSetResult,
      creative: creativeResult,
      ad: adResult,
      resumed: true,
      reusedResources,
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Unknown Meta Ads resume error.";

    const statusCode =
      error instanceof MetaAdsCampaignCreationError
        ? error.statusCode
        : 502;

    const originalErrorDetails =
      error instanceof MetaAdsCampaignCreationError
        ? error.details ?? null
        : null;

    throw new MetaAdsCampaignCreationError(
      `Meta Ads resume failed during ${failedStep}: ${message}`,
      statusCode,
      {
        failedStep,
        resumed: true,
        partialResult,
        originalError: message,
        originalErrorDetails,
      },
    );
  }
}

