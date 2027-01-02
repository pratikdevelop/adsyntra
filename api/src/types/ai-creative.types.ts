/**

 * Shared contracts for AdSyntra AI Creative Studio.

 *

 * Compatibility note:

 * Existing request/response fields are retained. New capability-aware text

 * and brand fields are additive and optional until the service is migrated.

 */

/* -------------------------------------------------------------------------- */

/* Constants                                                                  */

/* -------------------------------------------------------------------------- */

export const CREATIVE_KINDS = ["IMAGE", "VIDEO"] as const;

export const CREATIVE_ASPECT_RATIOS = [
  "1:1",

  "4:5",

  "9:16",

  "16:9",

  "1.91:1",

  "4:1",
] as const;

export type GoogleDisplayImageRole = "LANDSCAPE" | "SQUARE";

export interface GoogleDisplayImageVariant {
  role: GoogleDisplayImageRole;

  media: GeneratedMedia;
}

export const CREATIVE_PLATFORMS = ["googleAds", "metaAds"] as const;

export const GROQ_BASE_URL = (
  process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1"
).replace(/\/+$/, "");

export const GROQ_TEXT_MODEL =
  process.env.GROQ_TEXT_MODEL || "openai/gpt-oss-120b";

export const IMAGE_PROVIDER = (
  process.env.IMAGE_PROVIDER || "pollinations"
).toLowerCase();

export const POLLINATIONS_BASE_URL = (  
  process.env.POLLINATIONS_BASE_URL || "https://gen.pollinations.ai"
).replace(/\/+$/, "");

export const POLLINATIONS_MODEL =
  process.env.POLLINATIONS_MODEL || "black-forest-labs/flux.1-schnell";

/**
 * FLUX.1 Schnell is text-only. Use an image-input model whenever an advertiser
 * has selected reference images. FLUX.2 Klein accepts up to ten references and
 * supports the 1K creative aspect ratios used by AdSyntra.
 */
export const POLLINATIONS_REFERENCE_IMAGE_MODEL = (
  process.env.POLLINATIONS_REFERENCE_IMAGE_MODEL ||
  "black-forest-labs/flux.2-klein-4b"
).trim();

export const POLLINATIONS_API_KEY = process.env.POLLINATIONS_API_KEY;
export const POLLINATIONS_TTS_MODEL = (
  process.env.POLLINATIONS_TTS_MODEL || "openai/tts-1"
).trim();
export const POLLINATIONS_MUSIC_MODEL = (
  process.env.POLLINATIONS_MUSIC_MODEL || "elevenlabs/music-v2.5"
).trim();

// Bound the provider wait; timeout recovery performs one shorter identical-request replay.
export const IMAGE_REQUEST_TIMEOUT = 75_000;

export const GROQ_REQUEST_TIMEOUT = 45_000;

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export const IMAGE_REQUEST_DELAY = 1500;

export const ALLOWED_CALL_TO_ACTIONS = [
  "SHOP_NOW",

  "LEARN_MORE",

  "SIGN_UP",

  "CONTACT_US",

  "DOWNLOAD",
] as const;

export const GOOGLE_CAMPAIGN_TYPES = [
  "SEARCH",

  "PERFORMANCE_MAX",

  "DISPLAY",

  "DEMAND_GEN",

  "APP",

  "SHOPPING",

  "HOTEL",
] as const;

export const GOOGLE_DEMAND_GEN_FORMATS = [
  "MULTI_ASSET",

  "VIDEO_RESPONSIVE",

  "CAROUSEL",

  "PRODUCT_FEED",
] as const;

/** Backward-compatible alias; keep one canonical CTA list. */

export const CREATIVE_CALL_TO_ACTIONS = ALLOWED_CALL_TO_ACTIONS;

/* -------------------------------------------------------------------------- */

/* Base types                                                                 */

/* -------------------------------------------------------------------------- */

export type CreativeKind = (typeof CREATIVE_KINDS)[number];

export type CreativeAspectRatio = (typeof CREATIVE_ASPECT_RATIOS)[number];

export type CreativePlatform = (typeof CREATIVE_PLATFORMS)[number];

export const CREATIVE_CAMPAIGN_OBJECTIVES = [
  "AWARENESS",
  "TRAFFIC",
  "ENGAGEMENT",
  "LEADS",
  "SALES",
  "APP_PROMOTION",
] as const;

export type CreativeCampaignObjective =
  (typeof CREATIVE_CAMPAIGN_OBJECTIVES)[number];

/**

 * Backward-compatible alias.

 * These values identify advertising platforms, not AI providers.

 */

export type AiProvider = CreativePlatform;

export type AiTextProvider = "groq" | "openai";

export type ImageProvider = "pollinations" | "none" | "other";

export type GoogleCampaignType = (typeof GOOGLE_CAMPAIGN_TYPES)[number];

export type GoogleDemandGenFormat = (typeof GOOGLE_DEMAND_GEN_FORMATS)[number];

export type CreativeCallToAction = (typeof CREATIVE_CALL_TO_ACTIONS)[number];

export type AllowedCallToAction = (typeof ALLOWED_CALL_TO_ACTIONS)[number];

/* -------------------------------------------------------------------------- */

/* Brand context                                                              */

/* -------------------------------------------------------------------------- */

/** Brand information supplied as context for generation. */

export interface CreativeBrandContext {
  businessName?: string;

  websiteUrl?: string;

  productHint?: string;

  /** Advertiser-supplied business information used to ground visual generation. */
  businessDescription?: string;

  industry?: string;

  businessModel?: string;

  targetCustomer?: string;

  differentiator?: string;

  workflow?: string;

  offer?: string;

  keyMessage?: string;

  /** Operational service areas are descriptive context, never campaign targeting. */
  serviceAreas?: string[];

  /** Public HTTPS website image references explicitly selected by the advertiser. */
  referenceImageUrls?: string[];

  /** Owner-scoped private AdSyntra image/logo asset IDs selected as visual references. */
  referenceAssetIds?: string[];

  /** Optional brand palette explicitly accepted by the advertiser. */
  brandColors?: string[];
}

/**

 * Explicit brand identity carried through a generation result.

 *

 * This records user-supplied information; it does not claim that the name or

 * website has been independently verified by the backend.

 */

export interface CreativeBrandIdentity {
  businessName: string;

  source: "USER_INPUT";

  websiteUrl?: string;
}

/* -------------------------------------------------------------------------- */

/* Generated media                                                            */

/* -------------------------------------------------------------------------- */

/**

 * Temporary generated-media reference for previews and generation results.

 * This is not a replacement for a permanently saved Asset Library record.

 */

export interface GeneratedMedia {
  type: "IMAGE" | "VIDEO";

  url: string;

  mimeType: string;

  width: number;

  height: number;

  aspectRatio: CreativeAspectRatio;

  provider: string;

  fileSizeBytes?: number;

  durationSeconds?: number;

  thumbnailUrl?: string;

  /** True only when the URL represents a mock/demo placeholder. */

  isPlaceholder?: boolean;
}

/* -------------------------------------------------------------------------- */

/* Google Ads creative pack                                                   */

/* -------------------------------------------------------------------------- */

export interface GoogleCreativePack {
  campaignType: GoogleCampaignType;

  subFormat?: GoogleDemandGenFormat;

  formatLabel: string;

  /** Responsive Search Ads: 3–15 headlines, maximum 30 characters each. */

  headlines: string[];

  /** Long headlines for supported visual campaign formats. */

  longHeadlines: string[];

  /** Responsive Search Ads: 2–4 descriptions, maximum 90 characters each. */

  descriptions: string[];

  finalUrl: string;

  displayPath1?: string;

  displayPath2?: string;

  /** Backward-compatible primary image fields. */

  imageUrl?: string;

  imageAspectRatio?: CreativeAspectRatio;

  /** Existing generic collections retained for compatibility. */

  imageUrls?: string[];

  logoUrls?: string[];

  /** More explicit logo collections for formats with distinct logo slots. */

  squareLogoUrls?: string[];

  landscapeLogoUrls?: string[];

  /** Supplied brand name, not AI-invented business identity. */

  businessName?: string;

  validationWarnings?: string[];
}

/* -------------------------------------------------------------------------- */

/* Meta Ads creative pack                                                     */

/* -------------------------------------------------------------------------- */

export type MetaCreativeFormat = "SINGLE_IMAGE" | "SINGLE_VIDEO" | "CAROUSEL";

export interface MetaCreativeCard {
  id?: string;

  headline: string;

  description?: string;

  imageUrl?: string;

  videoUrl?: string;

  destinationUrl?: string;
}

export interface MetaCreativePack {
  format: MetaCreativeFormat;

  primaryTexts: string[];

  headlines: string[];

  descriptions: string[];

  callToAction: string;

  callToActionType?: string;

  destinationUrl?: string;

  mediaUrl?: string;

  thumbnailUrl?: string;

  carouselCards: MetaCreativeCard[];

  validationWarnings?: string[];
}

/* -------------------------------------------------------------------------- */

/* Generated variation                                                       */

/* -------------------------------------------------------------------------- */

export interface GeneratedGoogleExtension {
  id: string;
  extensionType: "CALLOUT";
  text: string;
}

export interface GeneratedVariation {
  id: string;

  generationId?: string;

  name: string;

  kind: CreativeKind;

  /** True when the user requested media without generated ad copy. */
  mediaOnly?: boolean;

  prompt: string;

  headline: string;

  primaryText: string;

  callToAction: string;

  aspectRatio: CreativeAspectRatio;

  googleAspectRatio: CreativeAspectRatio;

  /** Temporary preview URL; empty string is permitted for text-only output. */

  url: string;

  /** Backward-compatible Google media reference. */

  googleMediaUrl: string;

  styleLabel: string;

  previewLabel: string;

  generatedAt: string;

  media?: GeneratedMedia | null;

  /** Still image used by the free browser-based motion-video builder. */
  motionSourceMedia?: GeneratedMedia | null;
  /** Distinct campaign-grounded still frames used in order by the local storyboard renderer. */
  motionSceneMedia?: GeneratedMedia[];

  /** A non-fatal media-stage failure; generated text/copy remains usable. */
  mediaGenerationError?: {
    provider: string;
    code: string;
    message: string;
    statusCode?: number;
  };

  googlePack?: GoogleCreativePack;

  metaPack?: MetaCreativePack;

  /** Standalone Google Ads extension recommendations for the Asset Library. */
  googleExtensions?: GeneratedGoogleExtension[];

  provider: AiTextProvider;

  imageProvider?: string;

  savedAssetId?: string;

  status?: "GENERATED" | "APPROVED" | "SAVED" | "FAILED";

  /** Explicit brand identity carried with this variation when available. */

  brandIdentity?: CreativeBrandIdentity;
}

/* -------------------------------------------------------------------------- */

/* Creative generation request                                                */

/* -------------------------------------------------------------------------- */

export interface GenerateCreativeBody {
  prompt: string;

  creativeKind?: CreativeKind;

  creativeStyle?: string;

  aspectRatio?: CreativeAspectRatio;

  googleAspectRatio?: CreativeAspectRatio;

  campaignType?: GoogleCampaignType;

  campaignObjective?: CreativeCampaignObjective;

  demandGenFormat?: GoogleDemandGenFormat;

  platforms?: CreativePlatform[];

  numberOfVariations?: 1 | 2 | 3;

  /** Number of distinct AI copy options requested per supported field. */
  copyOptionCount?: 4 | 5 | 8 | 10 | 15;

  brandContext?: CreativeBrandContext;

  textOnly?: boolean;

  /** Generate the requested image/video without ad copy or platform packs. */
  mediaOnly?: boolean;

  /** Standalone AI Creative Studio may request factual Google Callout suggestions. */
  includeGoogleExtensions?: boolean;

  /** Campaign formats for which AI creatives are requested. */

  creativeTargets?: CreativeGenerationTarget[];

  /** Individual image-generation requirements. */

  assetRequests?: CreativeAssetGenerationRequest[];

  /** Internal Studio action: regenerate one indexed requirement asset without requiring sibling groups. */
  targetedAssetRegeneration?: boolean;
}

/* -------------------------------------------------------------------------- */

/* Generation failures                                                        */

/* -------------------------------------------------------------------------- */

export interface CreativeGenerationError {
  variationIndex?: number;

  /** Capability context is supplied for selected campaign-format failures. */
  capabilityId?: string;

  platform?: CreativePlatform;

  message: string;

  provider?: string;

  code?: string;

  statusCode?: number;

  retryAfterSeconds?: number;
}

/* -------------------------------------------------------------------------- */

/* Campaign-aware creative generation                                        */

/* -------------------------------------------------------------------------- */

/**

 * Identifies the campaign format for which creatives are generated.

 * The backend must validate capabilityId against its own supported registry.

 * campaignType and adFormat remain strings for forward compatibility; the

 * registry, not the incoming request, is authoritative for provider rules.

 */

export interface CreativeTemplateAdContext {
  campaignName?: string;
  groupType: "GOOGLE_AD_GROUP" | "GOOGLE_ASSET_GROUP" | "META_AD_SET";
  groupId: string;
  groupName: string;
  adId: string;
  adName: string;
  adDescription?: string;
  seedCopy?: string[];
}

export interface CreativeGenerationTarget {
  capabilityId: string;
  targetId?: string;
  templateAd?: CreativeTemplateAdContext;
  platform: CreativePlatform;
  campaignType: string;
  providerObjective?: string;
  adFormat: string;
}

/**

 * Asset roles used by capability requirements and generated asset results.

 * LOGO remains as a legacy/general role; new requirements should use the

 * explicit square/landscape roles when the destination format distinguishes them.

 */

export type CreativeAssetRole =
  | "PRIMARY_IMAGE"
  | "LANDSCAPE_IMAGE"
  | "SQUARE_IMAGE"
  | "PORTRAIT_IMAGE"
  | "CAROUSEL_CARD_IMAGE"
  | "LOGO"
  | "SQUARE_LOGO"
  | "LANDSCAPE_LOGO"
  | "VIDEO"
  | "VIDEO_THUMBNAIL"
  | "PRODUCT_IMAGE";

/**

 * An individual asset-generation instruction.

 * requestedCount is the number of assets for this requirement, not the number

 * of creative variations. The backend resolves role/platform from its registry.

 */

export interface CreativeAssetGenerationRequest {
  capabilityId: string;
  targetId?: string;
  requirementId: string;

  requestedCount: number;

  /** One-based asset slot to regenerate; used only with targetedAssetRegeneration. */
  assetIndexStart?: number;

  /** VIDEO assets are rendered locally from AI-generated storyboard frames. */

  mediaType: "IMAGE" | "VIDEO";

  aspectRatio: CreativeAspectRatio;
}

/** One successfully generated asset. */

export interface GeneratedCreativeAsset {
  id: string;
  generationId: string;
  capabilityId: string;
  targetId?: string;
  templateAd?: CreativeTemplateAdContext;
  requirementId: string;

  role: CreativeAssetRole;

  /** Starts at 1 within its requirement group. */

  assetIndex: number;

  name: string;

  media: GeneratedMedia;

  /** The expected output kind; VIDEO media is rendered in the browser from these frames. */
  mediaType?: "IMAGE" | "VIDEO";

  /** Ordered AI-generated still frames for a locally rendered video asset. */
  motionSceneMedia?: GeneratedMedia[];

  /** Original storyboard positions for each compact frame entry; supports failed scene slots. */
  motionSceneIndexes?: number[];

  /** Non-fatal local render failure; the still storyboard remains reviewable. */
  mediaGenerationError?: string;

  prompt: string;

  generatedAt: string;
}

/** Failure for an individual asset-generation request. */

export interface CreativeAssetGenerationError {
  capabilityId: string;

  requirementId: string;

  assetIndex: number;

  message: string;

  provider?: string;

  code?: string;

  statusCode?: number;
}

/* -------------------------------------------------------------------------- */

/* Capability-specific text contracts                                        */

/* -------------------------------------------------------------------------- */

/**

 * Semantic text slots understood by the capability registry.

 * Provider-specific character/count constraints belong in registry data,

 * rather than being guessed by a generic text-generation prompt.

 */

export type CreativeTextField =
  | "HEADLINE"
  | "LONG_HEADLINE"
  | "DESCRIPTION"
  | "PRIMARY_TEXT"
  | "CALL_TO_ACTION"
  | "DISPLAY_PATH";

/**

 * Backend capability-registry definition for one text requirement.

 * This is an internal contract; do not accept client values as authoritative

 * campaign validation limits.

 */

export interface CreativeTextRequirement {
  requirementId: string;

  field: CreativeTextField;

  required: boolean;

  minCount?: number;

  maxCount?: number;

  maxLength?: number;
}

/** One generated text value associated with its capability requirement. */

export interface GeneratedCapabilityText {
  capabilityId: string;

  requirementId: string;

  field: CreativeTextField;

  /** Starts at 1 within its requirement group. */

  textIndex: number;

  text: string;
}

/**

 * Text generated for one selected campaign capability.

 * The existing GeneratedCopy contract remains available during migration.

 */

/**
 * One generated text value associated with a capability text requirement.
 * field uses the semantic field name defined by the backend capability registry.
 */
export interface GeneratedCapabilityCopyText {
  requirementId: string;
  field: string;
  textIndex: number;
  text: string;
}

export interface GeneratedCapabilityCopy {
  capabilityId: string;
  targetId?: string;
  templateAd?: CreativeTemplateAdContext;
  platform: CreativePlatform;

  campaignType: string;

  providerObjective?: string;

  adFormat: string;

  texts: GeneratedCapabilityCopyText[];

  /** Optional Google extension suggestions generated only when explicitly requested. */
  googleExtensions?: GeneratedGoogleExtension[];
}

/* -------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------- */
/* Dynamic instruction summary                                                */
/* -------------------------------------------------------------------------- */

/**
 * Scope of an instruction document selected for one generation target.
 */
export type CreativeInstructionScope =
  | "PROVIDER"
  | "OBJECTIVE"
  | "CAPABILITY"
  | "REQUIREMENT";

export interface CreativeInstructionSummaryDocument {
  key: string;
  title: string;
  version: number;
  scope: CreativeInstructionScope;
}

export interface CreativeInstructionSummary {
  capabilityId: string;
  platform: CreativePlatform;
  campaignType: string;
  providerObjective?: string;
  adFormat: string;
  instructionCount: number;
  instructions: CreativeInstructionSummaryDocument[];
}

/* AI Creative service contracts                                              */

/* -------------------------------------------------------------------------- */

/** Legacy generic copy contract retained for existing service callers. */

export interface GeneratedCopy {
  /** Non-promotional Google callouts based only on supplied creative context. */
  googleCallouts: string[];

  headline: string;

  primaryText: string;

  longHeadline: string;

  headlines: string[];

  longHeadlines: string[];

  descriptions: string[];

  primaryTexts: string[];

  /** Optional RSA display paths; each is limited to 15 characters. */
  displayPath1?: string;
  displayPath2?: string;

  /** Ordered copy for provider carousel cards. */
  cardHeadlines?: string[];
  cardDescriptions?: string[];
  cardCallToActions?: AllowedCallToAction[];

  callToAction: AllowedCallToAction;
}

export interface ImageDimensions {
  width: number;

  height: number;
}

/** Complete result returned by the AI Creative generation service. */

export interface CreativeGenerationResult {
  generationId: string;

  variations: GeneratedVariation[];

  provider: AiTextProvider;

  model: string;

  imageProvider: string;

  generatedAt: string;

  expiresAt: string | null;

  requestedCount: number;

  generatedCount: number;

  failedCount: number;

  /** Media failures are separate from successfully generated copy variations. */
  failedMediaCount: number;

  partialSuccess: boolean;

  errors: CreativeGenerationError[];

  /** Campaign-aware generated media assets. */

  generatedAssets: GeneratedCreativeAsset[];

  requestedAssetCount: number;

  generatedAssetCount: number;

  failedAssetCount: number;

  assetErrors: CreativeAssetGenerationError[];

  /** Capability-specific copy generated using resolved instructions. */
  generatedCapabilityCopies: GeneratedCapabilityCopy[];

  /** User-supplied identity, or null when no business name was supplied. */
  brandIdentity: CreativeBrandIdentity | null;

  /** Instruction documents actually resolved for each selected capability. */
  instructionSummary: CreativeInstructionSummary[];
}

export interface GenerateCreativeResponse {
  success: boolean;

  generationId: string;

  variations: GeneratedVariation[];

  provider: AiTextProvider;

  model: string;

  imageProvider: string;

  generatedAt: string;

  expiresAt: string | null;

  requestedCount: number;

  generatedCount: number;

  failedCount: number;

  /** Media failures are separate from successfully generated copy variations. */
  failedMediaCount: number;

  partialSuccess: boolean;

  errors: CreativeGenerationError[];

  /** Campaign-aware generated media assets. */

  generatedAssets: GeneratedCreativeAsset[];

  requestedAssetCount: number;

  generatedAssetCount: number;

  failedAssetCount: number;

  assetErrors: CreativeAssetGenerationError[];

  /** Capability-specific copy generated using resolved instructions. */
  generatedCapabilityCopies: GeneratedCapabilityCopy[];

  /** User-supplied identity, or null when no business name was supplied. */
  brandIdentity: CreativeBrandIdentity | null;

  /** Instruction documents actually resolved for each selected capability. */
  instructionSummary: CreativeInstructionSummary[];

  message: string;
}
