import type { CreativePlatform } from "../types/ai-creative.types.js";
import type {
  CreativeCapabilityAssetRequirement,
  CreativeCapabilityDefinition,
  CreativeCapabilityRegistryResponse,
  CreativeGenerationCapability,
  CreativeTextFieldDefinition,
} from "./creative-capability.types.js";

export const CREATIVE_CAPABILITY_REGISTRY_VERSION = "1.0.0";
export const CREATIVE_CAPABILITY_SOURCE_SNAPSHOT_DATE = "2027-01-01";
export const CREATIVE_CAPABILITY_SOURCE_REFERENCE = "Google_Meta_Ads_assets_requiremmment.docx";

const operations = (enabled: Partial<Record<
  "GENERATE_TEXT" | "GENERATE_IMAGE" | "GENERATE_MOTION_VIDEO" |
  "SELECT_PROVIDER_RESOURCE" | "PREVIEW" | "SAVE_TO_ASSET_LIBRARY" | "UPLOAD_TO_PROVIDER",
  boolean
>> = {}) => ({
  GENERATE_TEXT: false,
  GENERATE_IMAGE: false,
  GENERATE_MOTION_VIDEO: false,
  SELECT_PROVIDER_RESOURCE: false,
  PREVIEW: true,
  SAVE_TO_ASSET_LIBRARY: true,
  UPLOAD_TO_PROVIDER: false,
  ...enabled,
});

const textField = (
  id: string,
  label: string,
  source: CreativeTextFieldDefinition["source"],
  required = false,
  limits: Pick<CreativeTextFieldDefinition, "minCount" | "maxCount" | "maxCharacters"> = {},
): CreativeTextFieldDefinition => ({ id, label, source, required, ...limits });

const generated = (input: {
  id: string; provider: CreativePlatform; campaignType: string; adFormat: string; label: string;
  status?: "GENERATABLE" | "PARTIAL";
  assetRequirements?: Record<string, CreativeCapabilityAssetRequirement>;
  textFields?: CreativeTextFieldDefinition[];
  limitations?: string[];
}): CreativeCapabilityDefinition => {
  const requirements = input.assetRequirements ?? {};
  const hasImage = Object.values(requirements).some((item) => (item.mediaType ?? "IMAGE") === "IMAGE");
  const hasVideo = Object.values(requirements).some((item) => item.mediaType === "VIDEO");
  return {
    id: input.id,
    provider: input.provider,
    campaignType: input.campaignType,
    adFormat: input.adFormat,
    label: input.label,
    status: input.status ?? "GENERATABLE",
    generationEnabled: true,
    operations: operations({
      GENERATE_TEXT: (input.textFields?.length ?? 0) > 0,
      GENERATE_IMAGE: hasImage,
      GENERATE_MOTION_VIDEO: hasVideo,
    }),
    assetRequirements: requirements,
    textFields: input.textFields ?? [],
    requiredResources: [],
    limitations: input.limitations ?? [],
  };
};

const pending = (input: {
  id: string; provider: CreativePlatform; campaignType: string; adFormat: string; label: string;
  status?: CreativeCapabilityDefinition["status"];
  textFields?: CreativeTextFieldDefinition[];
  requiredResources?: string[];
  limitations?: string[];
}): CreativeCapabilityDefinition => ({
  id: input.id,
  provider: input.provider,
  campaignType: input.campaignType,
  adFormat: input.adFormat,
  label: input.label,
  status: input.status ?? "NOT_IMPLEMENTED",
  generationEnabled: false,
  operations: operations({
    SELECT_PROVIDER_RESOURCE: input.status === "RESOURCE_REQUIRED" || input.status === "FEED_DRIVEN",
  }),
  assetRequirements: {},
  textFields: input.textFields ?? [],
  requiredResources: input.requiredResources ?? [],
  limitations: input.limitations ?? ["Inventoried for the first release, but not yet connected to a complete AI Studio workflow."],
});

const CAPABILITIES: CreativeCapabilityDefinition[] = [
  generated({
    id: "google-search-responsive-search",
    provider: "googleAds",
    campaignType: "SEARCH",
    adFormat: "RESPONSIVE_SEARCH",
    label: "Search · Responsive Search Ad",
    status: "PARTIAL",
    textFields: [
      textField("headlines", "Headlines", "AI_GENERATED", true, { minCount: 3, maxCount: 15, maxCharacters: 30 }),
      textField("descriptions", "Descriptions", "AI_GENERATED", true, { minCount: 2, maxCount: 4, maxCharacters: 90 }),
      textField("display_path_1", "Display path 1", "AI_GENERATED", false, { maxCount: 1, maxCharacters: 15 }),
      textField("display_path_2", "Display path 2", "AI_GENERATED", false, { maxCount: 1, maxCharacters: 15 }),
      textField("business_name", "Business name", "USER_SUPPLIED"),
      textField("final_url", "Final URL", "USER_SUPPLIED", true),
    ],
    limitations: ["Current Studio prepares Search copy and selected callout suggestions; it does not generate every Search extension type."],
  }),
  generated({
    id: "google-display-responsive-display",
    provider: "googleAds",
    campaignType: "DISPLAY",
    adFormat: "RESPONSIVE_DISPLAY",
    label: "Display · Responsive Display",
    assetRequirements: {
      "google-display-landscape-images": { role: "LANDSCAPE_IMAGE", allowedAspectRatios: ["1.91:1"], minCount: 1, maxCount: 15 },
      "google-display-square-images": { role: "SQUARE_IMAGE", allowedAspectRatios: ["1:1"], minCount: 1, maxCount: 15 },
    },
    textFields: [
      textField("headlines", "Headlines", "AI_GENERATED", true, { maxCount: 5, maxCharacters: 30 }),
      textField("long_headline", "Long headline", "AI_GENERATED", false, { maxCount: 1, maxCharacters: 90 }),
      textField("descriptions", "Descriptions", "AI_GENERATED", true, { maxCount: 5, maxCharacters: 90 }),
      textField("business_name", "Business name", "USER_SUPPLIED"),
      textField("call_to_action", "Call to action suggestion", "AI_GENERATED", true, { maxCount: 1 }),
      textField("final_url", "Final URL", "USER_SUPPLIED", true),
    ],
  }),
  generated({
    id: "google-performance-max-asset-group",
    provider: "googleAds",
    campaignType: "PERFORMANCE_MAX",
    adFormat: "ASSET_GROUP",
    label: "Performance Max · Asset group",
    assetRequirements: {
      "google-pmax-landscape-images": { role: "LANDSCAPE_IMAGE", allowedAspectRatios: ["1.91:1"], minCount: 1, maxCount: 20 },
      "google-pmax-square-images": { role: "SQUARE_IMAGE", allowedAspectRatios: ["1:1"], minCount: 1, maxCount: 20 },
      "google-pmax-portrait-images": { role: "PORTRAIT_IMAGE", allowedAspectRatios: ["4:5"], minCount: 0, maxCount: 20 },
      "google-pmax-square-logo": { role: "SQUARE_LOGO", allowedAspectRatios: ["1:1"], minCount: 0, maxCount: 1 },
      "google-pmax-landscape-logo": { role: "LANDSCAPE_LOGO", allowedAspectRatios: ["4:1"], minCount: 0, maxCount: 1 },
    },
    textFields: [
      textField("headlines", "Headlines", "AI_GENERATED", true, { maxCount: 15, maxCharacters: 30 }),
      textField("long_headlines", "Long headlines", "AI_GENERATED", true, { maxCount: 5, maxCharacters: 90 }),
      textField("descriptions", "Descriptions", "AI_GENERATED", true, { maxCount: 5, maxCharacters: 90 }),
      textField("business_name", "Business name", "USER_SUPPLIED"),
      textField("call_to_action", "Call to action suggestion", "AI_GENERATED", true, { maxCount: 1 }),
    ],
    limitations: ["Optional AI logo concepts are drafts, not verified brand logos.", "YouTube upload is a separate provider-owned step."],
  }),
  generated({
    id: "google-demand-gen-single-image",
    provider: "googleAds",
    campaignType: "DEMAND_GEN",
    adFormat: "SINGLE_IMAGE",
    label: "Demand Gen · Multi-Asset image set",
    assetRequirements: {
      "google-demand-gen-landscape-images": { role: "LANDSCAPE_IMAGE", allowedAspectRatios: ["1.91:1"], minCount: 1, maxCount: 20 },
      "google-demand-gen-square-images": { role: "SQUARE_IMAGE", allowedAspectRatios: ["1:1"], minCount: 1, maxCount: 20 },
      "google-demand-gen-portrait-images": { role: "PORTRAIT_IMAGE", allowedAspectRatios: ["4:5"], minCount: 1, maxCount: 20 },
    },
    textFields: [
      textField("headlines", "Headlines", "AI_GENERATED", true, { maxCount: 5, maxCharacters: 40 }),
      textField("long_headlines", "Long headlines", "AI_GENERATED", false, { maxCount: 5, maxCharacters: 90 }),
      textField("descriptions", "Descriptions", "AI_GENERATED", true, { maxCount: 5, maxCharacters: 90 }),
      textField("business_name", "Business name", "USER_SUPPLIED"),
      textField("call_to_action", "Call to action suggestion", "AI_GENERATED", true, { maxCount: 1 }),
    ],
  }),
  generated({
    id: "google-demand-gen-carousel",
    provider: "googleAds",
    campaignType: "DEMAND_GEN",
    adFormat: "CAROUSEL",
    label: "Demand Gen · Carousel",
    assetRequirements: {
      "google-demand-gen-carousel-card-images": { role: "CAROUSEL_CARD_IMAGE", allowedAspectRatios: ["1.91:1", "1:1", "4:5"], minCount: 2, maxCount: 10 },
    },
    textFields: [
      textField("root_primary_text", "Primary text", "AI_GENERATED", true, { minCount: 1, maxCount: 1, maxCharacters: 500 }),
      textField("card_headlines", "Card headlines", "AI_GENERATED", true, { minCount: 2, maxCount: 10, maxCharacters: 40 }),
      textField("card_call_to_action", "Card call to action", "AI_GENERATED", true, { minCount: 2, maxCount: 10 }),
      textField("card_final_urls", "Card destination URLs", "USER_SUPPLIED", true, { minCount: 2, maxCount: 10 }),
    ],
  }),
  generated({
    id: "google-performance-max-video-assets",
    provider: "googleAds",
    campaignType: "PERFORMANCE_MAX",
    adFormat: "VIDEO_ASSETS",
    label: "Performance Max · Motion video variants",
    status: "PARTIAL",
    assetRequirements: {
      "google-pmax-horizontal-video": { role: "VIDEO", mediaType: "VIDEO", allowedAspectRatios: ["16:9"], minCount: 1, maxCount: 1 },
      "google-pmax-square-video": { role: "VIDEO", mediaType: "VIDEO", allowedAspectRatios: ["1:1"], minCount: 1, maxCount: 1 },
      "google-pmax-vertical-video": { role: "VIDEO", mediaType: "VIDEO", allowedAspectRatios: ["9:16"], minCount: 1, maxCount: 1 },
    },
    textFields: [
      textField("headlines", "Headlines", "AI_GENERATED", true, { maxCount: 5, maxCharacters: 30 }),
      textField("long_headlines", "Long headlines", "AI_GENERATED", true, { maxCount: 5, maxCharacters: 90 }),
      textField("descriptions", "Descriptions", "AI_GENERATED", true, { maxCount: 5, maxCharacters: 90 }),
      textField("business_name", "Business name", "USER_SUPPLIED"),
      textField("call_to_action", "Call to action suggestion", "AI_GENERATED", true, { maxCount: 1 }),
    ],
    limitations: ["Silent motion renders are not YouTube assets until separately uploaded and provider-verified."],
  }),
  generated({
    id: "google-demand-gen-video-responsive",
    provider: "googleAds",
    campaignType: "DEMAND_GEN",
    adFormat: "VIDEO_RESPONSIVE",
    label: "Demand Gen · Video Responsive",
    status: "PARTIAL",
    assetRequirements: {
      "google-demand-gen-horizontal-video": { role: "VIDEO", mediaType: "VIDEO", allowedAspectRatios: ["16:9"], minCount: 1, maxCount: 1 },
      "google-demand-gen-square-video": { role: "VIDEO", mediaType: "VIDEO", allowedAspectRatios: ["1:1"], minCount: 1, maxCount: 1 },
      "google-demand-gen-vertical-video": { role: "VIDEO", mediaType: "VIDEO", allowedAspectRatios: ["4:5"], minCount: 1, maxCount: 1 },
      "google-demand-gen-vertical-shorts-video": { role: "VIDEO", mediaType: "VIDEO", allowedAspectRatios: ["9:16"], minCount: 1, maxCount: 1 },
    },
    textFields: [
      textField("headlines", "Headlines", "AI_GENERATED", true, { maxCount: 5, maxCharacters: 40 }),
      textField("long_headline", "Long headline", "AI_GENERATED", false, { maxCount: 1, maxCharacters: 90 }),
      textField("descriptions", "Descriptions", "AI_GENERATED", true, { maxCount: 5, maxCharacters: 90 }),
      textField("business_name", "Business name", "USER_SUPPLIED"),
      textField("call_to_action", "Call to action suggestion", "AI_GENERATED", true, { maxCount: 1 }),
    ],
    limitations: ["Silent motion renders are available for review; YouTube upload and provider processing remain separate."],
  }),
  generated({
    id: "meta-single-image",
    provider: "metaAds",
    campaignType: "OBJECTIVE_BASED",
    adFormat: "SINGLE_IMAGE",
    label: "Meta · Single Image",
    assetRequirements: {
      "meta-single-primary-image": { role: "PRIMARY_IMAGE", allowedAspectRatios: ["1:1", "4:5", "1.91:1", "9:16"], minCount: 1, maxCount: 1 },
    },
    textFields: [
      textField("primary_texts", "Primary text options", "AI_GENERATED", true, { minCount: 1, maxCount: 5, maxCharacters: 500 }),
      textField("headlines", "Headline options", "AI_GENERATED", true, { minCount: 1, maxCount: 5, maxCharacters: 40 }),
      textField("descriptions", "Description options", "AI_GENERATED", false, { maxCount: 5, maxCharacters: 30 }),
      textField("display_caption", "Display caption", "USER_SUPPLIED"),
      textField("destination_url", "Destination URL", "USER_SUPPLIED", true),
      textField("call_to_action", "Call to action suggestion", "AI_GENERATED", true, { maxCount: 1 }),
    ],
  }),
  generated({
    id: "meta-single-video",
    provider: "metaAds",
    campaignType: "OBJECTIVE_BASED",
    adFormat: "SINGLE_VIDEO",
    label: "Meta · Single Video",
    status: "PARTIAL",
    assetRequirements: {
      "meta-single-video-asset": { role: "VIDEO", mediaType: "VIDEO", allowedAspectRatios: ["1:1", "4:5", "9:16", "16:9"], minCount: 1, maxCount: 1 },
    },
    textFields: [
      textField("primary_texts", "Primary text options", "AI_GENERATED", true, { minCount: 1, maxCount: 5, maxCharacters: 500 }),
      textField("headlines", "Headline options", "AI_GENERATED", true, { minCount: 1, maxCount: 5, maxCharacters: 40 }),
      textField("descriptions", "Description options", "AI_GENERATED", false, { maxCount: 5, maxCharacters: 30 }),
      textField("destination_url", "Destination URL", "USER_SUPPLIED", true),
      textField("call_to_action", "Call to action suggestion", "AI_GENERATED", true, { maxCount: 1 }),
    ],
    limitations: [
      "Video output is a silent local motion render from reviewed storyboard stills; it is not a Meta video_id.",
      "Meta requires the video to be uploaded to /advideos in the selected ad account before a provider ad can use it. Studio does not perform that upload.",
      "The separate Meta video thumbnail (image_hash or image_url) is not generated or attached as a provider thumbnail in this workflow.",
    ],
  }),
  generated({
    id: "meta-carousel",
    provider: "metaAds",
    campaignType: "OBJECTIVE_BASED",
    adFormat: "CAROUSEL",
    label: "Meta · Carousel",
    assetRequirements: {
      "meta-carousel-card-images": { role: "CAROUSEL_CARD_IMAGE", allowedAspectRatios: ["1:1", "4:5"], minCount: 2, maxCount: 10 },
    },
    textFields: [
      textField("primary_texts", "Primary text options", "AI_GENERATED", true, { minCount: 1, maxCount: 5, maxCharacters: 500 }),
      textField("card_headlines", "Card headlines", "AI_GENERATED", true, { minCount: 2, maxCount: 10, maxCharacters: 40 }),
      textField("card_descriptions", "Card descriptions", "AI_GENERATED", false, { maxCount: 10, maxCharacters: 30 }),
      textField("card_destination_urls", "Card destination URLs", "USER_SUPPLIED", true, { minCount: 2, maxCount: 10 }),
      textField("destination_url", "Fallback root destination URL", "USER_SUPPLIED", true, { maxCount: 1 }),
      textField("card_call_to_actions", "Card call to action suggestions", "AI_GENERATED", true, { minCount: 2, maxCount: 10 }),
    ],
    limitations: [
      "Card destination URLs and the fallback root link are advertiser-supplied fields. AI Studio does not invent or confirm destinations; they must be supplied during later campaign assembly.",
    ],
  }),

  pending({
    id: "google-search-extension-assets", provider: "googleAds", campaignType: "SEARCH", adFormat: "ASSETS_AND_EXTENSIONS",
    label: "Google Search · Extensions and additional assets", status: "PARTIAL",
    textFields: [
      textField("sitelinks", "Sitelink text and descriptions", "AI_GENERATED"),
      textField("callouts", "Callout text", "AI_GENERATED"),
      textField("structured_snippets", "Structured snippet values", "AI_GENERATED"),
      textField("call_asset", "Call asset phone number", "USER_SUPPLIED"),
      textField("price_asset", "Price asset", "USER_SUPPLIED"),
      textField("promotion_asset", "Promotion asset", "USER_SUPPLIED"),
      textField("lead_form_asset", "Lead form", "PROVIDER_OWNED"),
      textField("mobile_app_asset", "Mobile app", "PROVIDER_OWNED"),
      textField("business_message_asset", "Business message", "PROVIDER_OWNED"),
    ],
    limitations: ["Only a subset of callout copy is currently generated; each extension still needs its own provider-specific limits and validation."],
  }),
  pending({
    id: "google-shopping-product-feed", provider: "googleAds", campaignType: "SHOPPING", adFormat: "SHOPPING_PRODUCT_AD",
    label: "Google Shopping · Product feed", status: "FEED_DRIVEN",
    requiredResources: ["Linked Merchant Center account", "Eligible product feed and item inventory"],
    limitations: ["Product titles, prices, availability and images originate from Merchant Center inventory; Studio must not invent them."],
  }),
  pending({
    id: "google-hotel", provider: "googleAds", campaignType: "HOTEL", adFormat: "HOTEL_PROPERTY",
    label: "Google Hotel · Property feed", status: "FEED_DRIVEN",
    requiredResources: ["Hotel Center account", "Hotel property and rate/availability feed"],
  }),
  pending({
    id: "google-travel", provider: "googleAds", campaignType: "TRAVEL", adFormat: "DYNAMIC_TRAVEL",
    label: "Google Travel · Dynamic travel inventory", status: "FEED_DRIVEN",
    requiredResources: ["Eligible travel/hotel feed and account linkage"],
  }),
  pending({
    id: "google-app", provider: "googleAds", campaignType: "APP", adFormat: "APP_AD",
    label: "Google App · App creative", requiredResources: ["Authenticated app listing and app-store destination"],
  }),
  pending({
    id: "google-classic-video", provider: "googleAds", campaignType: "VIDEO", adFormat: "VIDEO_AD",
    label: "Google Video · YouTube video ad", requiredResources: ["Authenticated YouTube video resource and eligible Google Ads account"],
    limitations: ["A local motion-video file is not a YouTube video resource until separately uploaded and verified."],
  }),
  pending({
    id: "google-local-services", provider: "googleAds", campaignType: "LOCAL_SERVICES", adFormat: "PROFILE_AND_LEAD",
    label: "Google Local Services · Profile and lead assets", status: "NOT_SUPPORTED",
    requiredResources: ["Eligible Local Services profile, verification and provider-managed service inventory"],
    limitations: ["This product is profile/feed/lead driven and is not modelled as a normal generated creative pack."],
  }),
  pending({
    id: "google-smart-local-legacy", provider: "googleAds", campaignType: "SMART_OR_LOCAL_LEGACY", adFormat: "LEGACY_LOCAL_ASSETS",
    label: "Google Smart / legacy Local · Existing assets", status: "DEPRECATED",
    limitations: ["Keep supported existing-management paths separate; do not add a new legacy Studio workflow."],
  }),
  pending({
    id: "meta-existing-organic-post", provider: "metaAds", campaignType: "OBJECTIVE_BASED", adFormat: "EXISTING_POST",
    label: "Meta · Existing Organic Page / Instagram Post", status: "RESOURCE_REQUIRED",
    requiredResources: ["Selected authenticated Page or Instagram identity", "Existing post returned by provider lookup"],
    textFields: [textField("object_story_id", "Existing post", "PROVIDER_OWNED", true)],
    limitations: ["Post media and caption belong to the selected organic post; Studio must select a real post, not synthesize a post ID."],
  }),
  pending({
    id: "meta-photo-only-post", provider: "metaAds", campaignType: "ENGAGEMENT", adFormat: "PHOTO_POST",
    label: "Meta · Photo-only Page post", requiredResources: ["Selected Page identity"],
  }),
  pending({
    id: "meta-text-only-post", provider: "metaAds", campaignType: "ENGAGEMENT", adFormat: "TEXT_POST",
    label: "Meta · Text-only legacy status post", status: "DEPRECATED", requiredResources: ["Selected Page identity"],
  }),
  pending({
    id: "meta-lead-form", provider: "metaAds", campaignType: "LEADS", adFormat: "LEAD_FORM",
    label: "Meta · Lead Gen Form Ad", status: "RESOURCE_REQUIRED",
    requiredResources: ["Selected Page", "Active Page-owned Instant Form"],
    textFields: [
      textField("primary_texts", "Primary text options", "AI_GENERATED"),
      textField("headlines", "Headline options", "AI_GENERATED"),
      textField("lead_gen_form_id", "Instant Form", "PROVIDER_OWNED", true),
    ],
  }),
  pending({
    id: "meta-click-to-message", provider: "metaAds", campaignType: "ENGAGEMENT", adFormat: "MESSAGING",
    label: "Meta · Click-to-Message", status: "RESOURCE_REQUIRED",
    requiredResources: ["Selected Messenger, Instagram Direct or WhatsApp destination identity"],
    textFields: [
      textField("primary_texts", "Primary text options", "AI_GENERATED"),
      textField("message_destination", "Message destination", "PROVIDER_OWNED", true),
    ],
  }),
  pending({
    id: "meta-catalog-dynamic", provider: "metaAds", campaignType: "SALES", adFormat: "CATALOG_TEMPLATE",
    label: "Meta · Advantage+ Catalog / Dynamic Product Ads", status: "FEED_DRIVEN",
    requiredResources: ["Selected Meta Catalog", "Selected Product Set", "Eligible account measurement resource"],
    limitations: ["Dynamic product content must come from the selected Commerce Catalog and Product Set; do not fabricate inventory."],
  }),
  pending({
    id: "meta-catalog-carousel", provider: "metaAds", campaignType: "SALES", adFormat: "CATALOG_CAROUSEL",
    label: "Meta · Catalog Carousel / Multi-Product", status: "FEED_DRIVEN",
    requiredResources: ["Selected Meta Catalog", "Selected Product Set"],
  }),
  pending({
    id: "meta-flexible-dynamic", provider: "metaAds", campaignType: "OBJECTIVE_BASED", adFormat: "FLEXIBLE_OR_DYNAMIC",
    label: "Meta · Flexible / Dynamic Creative",
    limitations: ["Requires asset-feed cardinality, text arrays, placement rules and dynamic creative constraints."],
  }),
  pending({
    id: "meta-collection-instant-experience", provider: "metaAds", campaignType: "OBJECTIVE_BASED", adFormat: "COLLECTION",
    label: "Meta · Collection / Instant Experience", status: "RESOURCE_REQUIRED",
    requiredResources: ["Selected Page", "Instant Experience/canvas or eligible catalog/product set"],
  }),
  pending({
    id: "meta-partnership-ads", provider: "metaAds", campaignType: "OBJECTIVE_BASED", adFormat: "PARTNERSHIP_AD",
    label: "Meta · Partnership / Branded Content", status: "RESOURCE_REQUIRED",
    requiredResources: ["Eligible creator identity", "Branded-content permissions and approved post/media"],
  }),
  pending({
    id: "meta-playable-ads", provider: "metaAds", campaignType: "APP_PROMOTION", adFormat: "PLAYABLE",
    label: "Meta · Playable App Ad", status: "RESOURCE_REQUIRED",
    requiredResources: ["App destination", "Playable HTML5 bundle", "Intro video"],
  }),
  pending({
    id: "meta-advantage-creative-enhancements", provider: "metaAds", campaignType: "OBJECTIVE_BASED", adFormat: "CREATIVE_ENHANCEMENTS",
    label: "Meta · Advantage+ Creative Enhancements",
    limitations: ["Opt-in/opt-out settings and supported enhancement types need provider-version-aware controls."],
  }),
  pending({
    id: "meta-slideshow", provider: "metaAds", campaignType: "OBJECTIVE_BASED", adFormat: "SLIDESHOW",
    label: "Meta · Slideshow",
    status: "PARTIAL",
    limitations: ["The silent motion builder can render ordered images, but Meta slideshow-specific upload and creative mapping are not connected."],
  }),
  pending({
    id: "meta-poll", provider: "metaAds", campaignType: "ENGAGEMENT", adFormat: "POLL",
    label: "Meta · Poll Ad", requiredResources: ["Eligible placement and Graph API/account support"],
    textFields: [
      textField("poll_question", "Poll question", "AI_GENERATED"),
      textField("poll_options", "Poll choices", "AI_GENERATED"),
    ],
  }),
  pending({
    id: "meta-click-to-call", provider: "metaAds", campaignType: "TRAFFIC_OR_LEADS", adFormat: "CALL_NOW",
    label: "Meta · Click-to-Call", status: "RESOURCE_REQUIRED",
    requiredResources: ["Verified advertiser phone number", "Eligible call destination and objective"],
    textFields: [textField("phone_number", "Phone number", "USER_SUPPLIED", true)],
  }),
  pending({
    id: "meta-offer-event-reminder", provider: "metaAds", campaignType: "OBJECTIVE_BASED", adFormat: "OFFER_EVENT_REMINDER",
    label: "Meta · Offer / Event / Reminder", status: "RESOURCE_REQUIRED",
    requiredResources: ["Selected Page-owned Offer/Event/Reminder resource"],
    limitations: ["Provider-owned resource IDs and schedule data must be selected and revalidated; never invent them."],
  }),
];

function googleAdsApiVersion(): string {
  const value = process.env.GOOGLE_ADS_API_VERSION?.trim();
  return value && /^v\d+$/.test(value) ? value : "v26";
}

function metaApiVersion(): string {
  const value = process.env.META_GRAPH_API_VERSION?.trim() || process.env.META_ADS_API_VERSION?.trim();
  return value && /^v\d+\.\d+$/.test(value) ? value : "v26.0";
}

export function getCreativeCapabilityRegistry(): CreativeCapabilityRegistryResponse {
  return {
    registryVersion: CREATIVE_CAPABILITY_REGISTRY_VERSION,
    sourceSnapshotDate: CREATIVE_CAPABILITY_SOURCE_SNAPSHOT_DATE,
    apiVersions: { googleAds: googleAdsApiVersion(), metaAds: metaApiVersion() },
    verificationNotice: "Statuses describe AI Studio source-code capability and required external resources. They do not prove live provider validation, account eligibility, upload readiness or campaign-create readiness.",
    sourceReference: CREATIVE_CAPABILITY_SOURCE_REFERENCE,
    capabilities: CAPABILITIES.map((item) => ({
      ...item,
      operations: { ...item.operations },
      assetRequirements: Object.fromEntries(Object.entries(item.assetRequirements).map(([id, req]) => [
        id, { ...req, allowedAspectRatios: [...req.allowedAspectRatios] },
      ])),
      textFields: item.textFields.map((fieldItem) => ({ ...fieldItem, ...(fieldItem.notes ? { notes: [...fieldItem.notes] } : {}) })),
      requiredResources: [...item.requiredResources],
      limitations: [...item.limitations],
    })),
  };
}

export function findCreativeCapability(id: string): CreativeCapabilityDefinition | undefined {
  return CAPABILITIES.find((item) => item.id === id);
}

export function getCreativeCapabilitiesForProvider(provider: CreativePlatform): CreativeCapabilityDefinition[] {
  return CAPABILITIES.filter((item) => item.provider === provider);
}

export function getCreativeGenerationCapability(id: string): CreativeGenerationCapability | undefined {
  const capability = findCreativeCapability(id);
  if (!capability?.generationEnabled) return undefined;
  return {
    platform: capability.provider,
    campaignType: capability.campaignType,
    adFormat: capability.adFormat,
    requirements: capability.assetRequirements,
  };
}
