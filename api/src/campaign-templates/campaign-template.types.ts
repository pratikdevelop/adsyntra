export type CampaignTemplateObjective =
  | "SALES"
  | "LEADS"
  | "WEBSITE_TRAFFIC"
  | "AWARENESS"
  | "ENGAGEMENT"
  | "APP_PROMOTION";

export type CampaignTemplateIndustry =
  | "ECOMMERCE"
  | "LOCAL_SERVICES"
  | "EDUCATION"
  | "REAL_ESTATE"
  | "SAAS"
  | "HOSPITALITY"
  | "GENERAL"
  | "DIGITAL_MARKETING"
  | "HR_SERVICES"
  | "TRANSLATION"
  | "ARCHITECTURE"
  | "CONSTRUCTION"
  | "HEALTHCARE"
  | "LEGAL_SERVICES"
  | "TRAVEL"
  | "FASHION"
  | "FOOD_AND_BEVERAGE"
  | "BEAUTY"
  | "SPORTS"
  | "ENTERTAINMENT"
  | "TECHNOLOGY"
  | "FINANCIAL_SERVICES"
  | "AUTOMOTIVE"
  | "HOME_SERVICES"
  | "PET_CARE"
  | "LOGISTICS"
  | "MANUFACTURING"
  | "ENERGY"
  | "AGRICULTURE"
  | "TELECOMMUNICATIONS"
  | "OTHER";


export type CampaignTemplateProvider = "googleAds" | "metaAds";
export type CampaignTemplateVerticalId =
  | "APPAREL_FASHION"
  | "ECOMMERCE_GENERAL"
  | "LOCAL_SERVICES"
  | "HEALTHCARE"
  | "BEAUTY_FITNESS"
  | "EDUCATION"
  | "REAL_ESTATE"
  | "SAAS"
  | "HOSPITALITY"
  | "GENERAL_FALLBACK";
export type CampaignTemplateFunnelStage = "DISCOVERY" | "CONSIDERATION" | "CONVERSION";

export interface CampaignTemplateMessageAngle {
  id: string;
  label: string;
  angle: string;
  proofRequired: string[];
}

export interface CampaignTemplateAudienceSegment {
  id: string;
  label: string;
  intent: string;
  rationale: string;
  exclusionsToConsider: string[];
}

export type GoogleKeywordMatchType = "BROAD" | "PHRASE" | "EXACT";

export interface CampaignTemplateGoogleAdGroupPlan {
  id: string;
  name: string;
  purpose: string;
  rationale: string;
  keywordThemes: string[];
  /** Planning themes only; never copied into active provider targeting automatically. */
  keywordThemesRecommendationOnly: true;
  negativeKeywordThemes?: string[];
  negativeKeywordRationale?: string;
  /** Available match types are guidance; the advertiser chooses the applied type. */
  matchTypeOptions?: GoogleKeywordMatchType[];
  suggestedMatchType?: GoogleKeywordMatchType;
  adVariantMode: "SINGLE_AD" | "COPY_VARIANTS";
}

export type CampaignTemplatePlaceholderInputKey =
  | "businessName" | "industry" | "location" | "serviceAreas"
  | "productOrService" | "targetCustomer" | "differentiator" | "workflow" | "offer";
export interface CampaignTemplatePlaceholderInput {
  token: string;
  inputKey: CampaignTemplatePlaceholderInputKey;
  inputLabel: string;
  setupRequirementId: string;
}

export interface CampaignTemplateMarketingPlaybook {
  schemaVersion: 1 | 2;
  version?: string;
  lifecycleStatus?: "ACTIVE" | "DEPRECATED";
  subIndustry?: string;
  supportedObjectives?: CampaignTemplateObjective[];
  verticalId: CampaignTemplateVerticalId;
  useCaseId: string;
  useCaseLabel: string;
  businessFit: {
    summary: string;
    productCategories: string[];
    businessModels: string[];
    notSuitableFor: string[];
  };
  strategy: {
    businessProblem: string;
    funnelStage: CampaignTemplateFunnelStage;
    primaryAction: string;
    whyThisFits: string;
    whenToUse: string[];
    whenNotToUse: string[];
    messageAngles: CampaignTemplateMessageAngle[];
  };
  audienceSegments: CampaignTemplateAudienceSegment[];
  providerPlans: {
    googleAds?: {
      availability: "SUPPORTED";
      campaignType: string;
      performanceGoal: "CONVERSIONS" | "CLICKS" | "IMPRESSIONS" | "CONVERSION_VALUE";
      destinationIntent: string;
      prerequisites: string[];
      adGroups?: CampaignTemplateGoogleAdGroupPlan[];
      assetGroup?: {
        name: string;
        purpose: string;
        rationale: string;
        searchThemeSuggestions: string[];
      };
    };
    metaAds?: {
      availability: "SUPPORTED" | "PREVIEW_ONLY" | "UNSUPPORTED";
      objective: CampaignTemplateObjective;
      optimizationGoal: string;
      /** Destination used by the current template handoff when it is supported. */
      destinationType?: "WEBSITE" | "INSTANT_FORM" | "MESSAGING" | "APP";
      /** Formats that the current end-to-end provider workflow can launch from this template. */
      supportedCreativeFormats?: CampaignCreativeFormat[];
      /** Formats that may be planned or previewed but are not enabled for live launch from this template. */
      previewOnlyCreativeFormats?: CampaignCreativeFormat[];
      /** Full provider-native format requirements, split by launch support for accurate preview. */
      supportedCreativeFormatDetails?: CampaignCreativeFormatTemplate[];
      previewOnlyCreativeFormatDetails?: CampaignCreativeFormatTemplate[];
      rationale: string;
      destinationIntent: string;
      prerequisites: string[];
      limitation?: string;
    };
  };
  creativePlan: {
    concept: string;
    copyApproach: string;
    formatRecommendations: string[];
    requiredAssets: string[];
    destinationIntent: string;
  };
  setupRequirements: Array<{
    id: string;
    label: string;
    whyNeeded: string;
    requiredBeforeLaunch: boolean;
    inputType: "ADVERTISER_INPUT" | "ACCOUNT_RESOURCE" | "OPTIONAL_CONFIRMATION";
  }>;
  /** Explicit mapping for every bracket token used in active playbook content. */
  placeholderInputs?: CampaignTemplatePlaceholderInput[];
  /** Actionable advertiser summary: when this template is the strongest fit. */
  bestFor?: string[];
  /** Actionable boundaries: when to pick a different workflow or objective. */
  avoidIf?: string[];
  /** Concrete items the advertiser must supply or verify before going live. */
  mustCustomize?: string[];
  /** Optional Google Search / PMax sitelink and callout copy starters. */
  googleAssetsStarter?: {
    sitelinks: Array<{ text: string; description?: string }>;
    callouts: string[];
  };
  /** Optional Meta Feed short-hook and long-form primary text variations. */
  metaCopyVariants?: Array<{
    label: string;
    primaryText: string;
    headline: string;
    angle: string;
  }>;
  /** Creative production specifications per ratio (no invented asset IDs). */
  aspectRatioBriefs?: Array<{
    ratio: "1:1" | "4:5" | "9:16" | "1.91:1";
    placements: string;
    guidance: string;
  }>;
  /** Safe, currency-aware starter bidding & daily budget guidance. */
  budgetAndBiddingStarter?: {
    googleBidding: string;
    metaBidStrategy: string;
    budgetNote: string;
    policyNote?: string;
  };
  measurement: {
    primaryOutcome: string;
    supportingMetrics: string[];
    trackingRequirements: string[];
  };
}

export type GoogleAdsPlacementSuggestion =
  | "GOOGLE_SEARCH_NETWORK"
  | "GOOGLE_DISPLAY_NETWORK"
  | "GOOGLE_DEMAND_GEN"
  | "GOOGLE_APP_CAMPAIGN"
  | "GOOGLE_AUTOMATED_INVENTORY";

export type MetaAdsPlacementSuggestion =
  | "META_FEED"
  | "META_STORIES"
  | "META_REELS"
  | "META_MARKETPLACE";

export interface CampaignAudiencePersonaSuggestion {
  id: string;
  title: string;
  /** Editable planning persona, not a provider audience or segment ID. */
  persona: string;
  rationale: string;
  /** Human-readable category themes, never provider audience IDs. */
  interestThemes: string[];
}

export interface CampaignLocationTargetingSuggestion {
  source: "SAVED_BUSINESS_PROFILE" | "CAMPAIGN_INPUT" | "NEEDS_ADVERTISER_INPUT";
  mode: "BUSINESS_LOCATION" | "SERVICE_AREAS" | "CAMPAIGN_OVERRIDE" | "ADVERTISER_DEFINED";
  values: string[];
  recommendationOnly: true;
}

export interface CampaignDemographicTargetingSuggestion {
  /** Empty by default; only advertiser-supplied values belong here. */
  ageRanges: string[];
  genders: string[];
  source: "ADVERTISER_INPUT_ONLY";
  recommendationOnly: true;
  note: string;
}

interface CampaignTargetingSuggestionBase {
  audiencePersonas: CampaignAudiencePersonaSuggestion[];
  location: CampaignLocationTargetingSuggestion;
  demographics: CampaignDemographicTargetingSuggestion;
  recommendationOnly: true;
}

export interface GoogleAdsTargetingSuggestions extends CampaignTargetingSuggestionBase {
  provider: "googleAds";
  placements: GoogleAdsPlacementSuggestion[];
}

export interface MetaAdsTargetingSuggestions extends CampaignTargetingSuggestionBase {
  provider: "metaAds";
  placements: MetaAdsPlacementSuggestion[];
}

export type CampaignTargetingSuggestions =
  | GoogleAdsTargetingSuggestions
  | MetaAdsTargetingSuggestions;

export type CampaignCreativeStyle =
  | "Premium lifestyle"
  | "Minimal product focus"
  | "Bold promotional"
  | "Editorial / magazine"
  | "Playful and energetic";

export type CampaignCreativeLayout =
  | "PRODUCT_HERO"
  | "SERVICE_IN_ACTION"
  | "LEARNING_MOMENT"
  | "PROPERTY_SHOWCASE"
  | "SOFTWARE_WORKFLOW"
  | "VENUE_EXPERIENCE"
  | "BRAND_EDITORIAL";

export interface CampaignCreativeBlueprint {
  format: "SINGLE_IMAGE";
  formatLabel: string;
  aspectRatio: "4:5" | "1:1" | "9:16" | "16:9" | "1.91:1" | "2:3";
  googleAspectRatio: "4:5" | "1:1" | "16:9" | "1.91:1";
  style: CampaignCreativeStyle;
  layout: CampaignCreativeLayout;
  visualDirection: string;
  overlayHeadline: string;
  overlaySupport: string;
  cta: string;
  metaCallToAction:
    | "SHOP_NOW"
    | "LEARN_MORE"
    | "GET_QUOTE"
    | "SIGN_UP"
    | "INSTALL_MOBILE_APP";
  backgroundColor: string;
  accentColor: string;
  textColor: string;
  imagePrompt: string;
}


export type CampaignCreativeFormat = "SINGLE_IMAGE" | "SINGLE_VIDEO" | "CAROUSEL";

export type CampaignCreativePlacement =
  | "GOOGLE_DISPLAY"
  | "GOOGLE_DEMAND_GEN"
  | "GOOGLE_APP_CAMPAIGN"
  | "META_FEED"
  | "META_STORIES"
  | "META_REELS"
  | "META_MARKETPLACE";

export interface CampaignCreativeCopyRequirements {
  primaryTextRequired: boolean;
  headlineRequired: boolean;
  descriptionRequired: boolean;
  callToActionRequired: boolean;
  destinationUrlRequired: boolean;
}

export interface CampaignCarouselCardTemplate {
  /** One-based display order; must be contiguous within a carousel. */
  position: number;
  media: {
    kind: "IMAGE" | "VIDEO";
    aspectRatios: Array<CampaignCreativeBlueprint["aspectRatio"]>;
  };
  headline?: string;
  description?: string;
  destinationUrl?: string;
}

interface CampaignCreativeFormatBase {
  id: string;
  provider: CampaignTemplateProvider;
  /** APP campaigns combine supplied assets into ads rather than exposing one final ad unit per asset. */
  deliveryModel: "AD_FORMAT" | "ASSET_INPUT";
  placements: CampaignCreativePlacement[];
  placementRequirements: Array<{ placement: CampaignCreativePlacement; aspectRatios: Array<CampaignCreativeBlueprint["aspectRatio"]>; minAssets?: number }>;
  copyRequirements: CampaignCreativeCopyRequirements;
}

export interface SingleImageCreativeFormatTemplate extends CampaignCreativeFormatBase {
  format: "SINGLE_IMAGE";
  media: {
    kind: "IMAGE";
    minAssets: number;
    aspectRatios: Array<CampaignCreativeBlueprint["aspectRatio"]>;
  };
}

export interface SingleVideoCreativeFormatTemplate extends CampaignCreativeFormatBase {
  format: "SINGLE_VIDEO";
  media: {
    kind: "VIDEO";
    minAssets: number;
    aspectRatios: Array<CampaignCreativeBlueprint["aspectRatio"]>;
    /** Recommendation only; account and placement checks determine hard eligibility. */
    recommendedDurationSeconds?: { min: number; max: number };
    audioRecommended: boolean;
  };
}

export interface CarouselCreativeFormatTemplate extends CampaignCreativeFormatBase {
  format: "CAROUSEL";
  media: {
    kind: "CAROUSEL";
    minCards: number;
    /** Default maximum without optional provider-side carousel optimization. */
    maxCards: number;
    /** Meta supports up to 10 cards when multi-share optimization is enabled. */
    maxCardsWithMultiShareOptimization?: number;
    cards: CampaignCarouselCardTemplate[];
  };
}

export type CampaignCreativeFormatTemplate =
  | SingleImageCreativeFormatTemplate
  | SingleVideoCreativeFormatTemplate
  | CarouselCreativeFormatTemplate;

export interface CampaignCreativeFormatSummary {
  provider: CampaignTemplateProvider;
  format: CampaignCreativeFormat;
  placements: CampaignCreativePlacement[];
  placementRequirements: Array<{ placement: CampaignCreativePlacement; aspectRatios: Array<CampaignCreativeBlueprint["aspectRatio"]>; minAssets?: number }>;
  deliveryModel: "AD_FORMAT" | "ASSET_INPUT";
  aspectRatios: Array<CampaignCreativeBlueprint["aspectRatio"]>;
  recommendedDurationSeconds?: { min: number; max: number };
  carouselCards?: { min: number; max: number; maxWithMultiShareOptimization?: number };
}

export type GoogleCampaignAdFormat =
  | "RESPONSIVE_SEARCH_AD"
  | "RESPONSIVE_DISPLAY_AD"
  | "DEMAND_GEN_AD"
  | "APP_AD";

export interface TextCreativeRequirement {
  id: string;
  kind: "TEXT";
  required: boolean;
  minHeadlines: number;
  minDescriptions: number;
}

export interface ImageCreativeRequirement {
  id: string;
  kind: "IMAGE";
  required: boolean;
  minAssets: number;
  aspectRatios: Array<CampaignCreativeBlueprint["aspectRatio"]>;
  creativeBrief?: CampaignCreativeBlueprint;
}

export type CampaignTemplateCreativeRequirement =
  | TextCreativeRequirement
  | ImageCreativeRequirement;

export interface GoogleCampaignAdTemplate {
  id: string;
  name: string;
  format: GoogleCampaignAdFormat;
  headlines: string[];
  descriptions: string[];
  creativeRequirements: CampaignTemplateCreativeRequirement[];
  creativeFormats: CampaignCreativeFormatTemplate[];
}

export interface CampaignTemplateKeywordRequirement {
  id: string;
  kind: "KEYWORDS";
  positiveThemes: string[];
  negativeThemes: string[];
  matchTypeOptions: GoogleKeywordMatchType[];
  suggestedMatchType: GoogleKeywordMatchType;
  recommendationOnly: true;
  requiresAdvertiserReview: true;
  rationale: string;
}

export interface GoogleAdGroupTemplate {
  id: string;
  name: string;
  description: string;
  targetingSuggestions: GoogleAdsTargetingSuggestions;
  /** Playbook rationale. Keyword themes remain recommendation-only. */
  strategy?: {
    purpose: string;
    rationale: string;
    keywordThemes: string[];
    negativeKeywordThemes?: string[];
    negativeKeywordRationale?: string;
    recommendationOnly: true;
  };
  /** Present for Google Search only; never an active targeting payload. */
  keywordRequirements?: CampaignTemplateKeywordRequirement[];
  ads: GoogleCampaignAdTemplate[];
}

export interface GooglePerformanceMaxAssetGroupTemplate {
  id: string;
  name: string;
  headlines: string[];
  longHeadlines: string[];
  descriptions: string[];
  businessName: string;
  /** Performance Max search themes are not Search keywords and remain suggestions. */
  searchThemes: string[];
  searchThemesRecommendationOnly?: true;
  targetingSuggestions: GoogleAdsTargetingSuggestions;
  mediaRequirements: Array<{
    kind: "LANDSCAPE_IMAGE" | "SQUARE_IMAGE" | "PORTRAIT_IMAGE" | "LOGO";
    aspectRatio: CampaignCreativeBlueprint["aspectRatio"];
    minAssets: number;
  }>;
}

export interface GoogleAdsCampaignTemplate {
  campaignType: string;
  performanceGoal: "CONVERSIONS" | "CLICKS" | "IMPRESSIONS" | "CONVERSION_VALUE";
  /** Standard campaigns use ad groups; Performance Max uses asset groups. */
  adGroups: GoogleAdGroupTemplate[];
  assetGroups?: GooglePerformanceMaxAssetGroupTemplate[];
}

export interface MetaCampaignAdTemplate {
  id: string;
  name: string;
  format: "SINGLE_IMAGE" | "SINGLE_VIDEO" | "CAROUSEL";
  primaryText: string;
  headline: string;
  description: string;
  callToAction: CampaignCreativeBlueprint["metaCallToAction"];
  creativeRequirements: ImageCreativeRequirement[];
  creativeFormats: CampaignCreativeFormatTemplate[];
}

export interface MetaAdSetTemplate {
  id: string;
  name: string;
  description: string;
  targetingSuggestions: MetaAdsTargetingSuggestions;
  ads: MetaCampaignAdTemplate[];
}

export interface MetaAdsCampaignTemplate {
  optimizationGoal: string;
  adSets: MetaAdSetTemplate[];
}

/**
 * Reusable campaign blueprint. Shared campaign objective stays at the campaign
 * level; Google ad groups and Meta ad sets retain their distinct provider shapes.
 * It contains requirements and creative direction, never live account settings,
 * budgets, schedules, tracking IDs or selected media assets.
 */
export interface CampaignTemplateHierarchy {
  campaign: {
    name: string;
    description: string;
    objective: CampaignTemplateObjective;
    googleAds?: GoogleAdsCampaignTemplate;
    metaAds?: MetaAdsCampaignTemplate;
  };
}

export interface CampaignStarterTemplate {
  id: string;
  name: string;
  description: string;
  industry: CampaignTemplateIndustry;
  objective: CampaignTemplateObjective;
  providers: CampaignTemplateProvider[];
  googleCampaignType: string;
  googlePerformanceGoal: "CONVERSIONS" | "CLICKS" | "IMPRESSIONS" | "CONVERSION_VALUE";
  metaOptimizationGoal: string;
  tags: string[];
  googleHeadlines: string[];
  googleDescriptions: string[];
  googleLongHeadlines?: string[];
  metaPrimaryText: string;
  metaHeadline: string;
  metaDescription: string;
  creative: CampaignCreativeBlueprint;
  version: string;
  lifecycleStatus: "ACTIVE" | "DEPRECATED";
  /** Strategy-first playbook metadata. Optional only for deprecated legacy drafts. */
  marketingPlaybook?: CampaignTemplateMarketingPlaybook;
  hierarchy: CampaignTemplateHierarchy;
}
