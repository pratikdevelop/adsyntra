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
  | "HEALTHCARE"
  | "BEAUTY"
  | "SPORTS"
  | "FOOD_AND_BEVERAGE"
  | "TRAVEL"
  | "AUTOMOTIVE"
  | "HOME_SERVICES"
  | "FINANCIAL_SERVICES"
  | "LEGAL_SERVICES"
  | "PET_CARE"
  | "GENERAL"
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
export interface CampaignTemplateMessageAngle { id: string; label: string; angle: string; proofRequired: string[]; }
export interface CampaignTemplateAudienceSegment { id: string; label: string; intent: string; rationale: string; exclusionsToConsider: string[]; }
export type GoogleKeywordMatchType = "BROAD" | "PHRASE" | "EXACT";

export interface CampaignTemplateGoogleAdGroupPlan {
  id: string; name: string; purpose: string; rationale: string; keywordThemes: string[];
  keywordThemesRecommendationOnly: true; negativeKeywordThemes?: string[]; negativeKeywordRationale?: string;
  matchTypeOptions?: GoogleKeywordMatchType[]; suggestedMatchType?: GoogleKeywordMatchType;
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
  version?: string; lifecycleStatus?: "ACTIVE" | "DEPRECATED"; subIndustry?: string;
  supportedObjectives?: CampaignTemplateObjective[];
  verticalId: CampaignTemplateVerticalId;
  useCaseId: string;
  useCaseLabel: string;
  businessFit: { summary: string; productCategories: string[]; businessModels: string[]; notSuitableFor: string[] };
  strategy: {
    businessProblem: string; funnelStage: CampaignTemplateFunnelStage; primaryAction: string;
    whyThisFits: string; whenToUse: string[]; whenNotToUse: string[]; messageAngles: CampaignTemplateMessageAngle[];
  };
  audienceSegments: CampaignTemplateAudienceSegment[];
  providerPlans: {
    googleAds?: {
      availability: "SUPPORTED"; campaignType: string;
      performanceGoal: "CONVERSIONS" | "CLICKS" | "IMPRESSIONS" | "CONVERSION_VALUE";
      destinationIntent: string; prerequisites: string[]; adGroups?: CampaignTemplateGoogleAdGroupPlan[];
      assetGroup?: { name: string; purpose: string; rationale: string; searchThemeSuggestions: string[] };
    };
    metaAds?: {
      availability: "SUPPORTED" | "PREVIEW_ONLY" | "UNSUPPORTED";
      objective: CampaignTemplateObjective; optimizationGoal: string;
      destinationType?: "WEBSITE" | "INSTANT_FORM" | "MESSAGING" | "APP";
      supportedCreativeFormats?: CampaignCreativeFormat[];
      previewOnlyCreativeFormats?: CampaignCreativeFormat[];
      supportedCreativeFormatDetails?: CampaignCreativeFormatTemplate[];
      previewOnlyCreativeFormatDetails?: CampaignCreativeFormatTemplate[];
      rationale: string; destinationIntent: string; prerequisites: string[]; limitation?: string;
    };
  };
  creativePlan: { concept: string; copyApproach: string; formatRecommendations: string[]; requiredAssets: string[]; destinationIntent: string };
  setupRequirements: Array<{
    id: string; label: string; whyNeeded: string; requiredBeforeLaunch: boolean;
    inputType: "ADVERTISER_INPUT" | "ACCOUNT_RESOURCE" | "OPTIONAL_CONFIRMATION";
  }>;
  placeholderInputs?: CampaignTemplatePlaceholderInput[];
  bestFor?: string[];
  avoidIf?: string[];
  mustCustomize?: string[];
  googleAssetsStarter?: {
    sitelinks: Array<{ text: string; description?: string }>;
    callouts: string[];
  };
  metaCopyVariants?: Array<{
    label: string;
    primaryText: string;
    headline: string;
    angle: string;
  }>;
  aspectRatioBriefs?: Array<{
    ratio: "1:1" | "4:5" | "9:16" | "1.91:1";
    placements: string;
    guidance: string;
  }>;
  budgetAndBiddingStarter?: {
    googleBidding: string;
    metaBidStrategy: string;
    budgetNote: string;
    policyNote?: string;
  };
  measurement: { primaryOutcome: string; supportingMetrics: string[]; trackingRequirements: string[] };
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
  copyRequirements: CampaignCreativeCopyRequirements;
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
  strategy?: { purpose: string; rationale: string; keywordThemes: string[]; negativeKeywordThemes?: string[]; negativeKeywordRationale?: string; recommendationOnly: true };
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
  marketingPlaybook?: CampaignTemplateMarketingPlaybook;
  hierarchy: CampaignTemplateHierarchy;
}

export interface CampaignTemplatePersonalizationData {
  /** Values read from the saved onboarding business profile. */
  profile?: {
    businessName?: string;
    industry?: string;
    businessModel?: string;
    websiteUrl?: string;
    location?: string;
    serviceAreas?: string[];
    description?: string;
  };
  /** Optional values supplied for this campaign in Template Finder. */
  campaign?: {
    /** Present even when empty if the user explicitly cleared the saved brand name. */
    businessNameOverride?: string;
    businessContext?: string;
    locationOverride?: string;
    productOrService?: string;
    targetCustomer?: string;
    differentiator?: string;
    workflow?: string;
    offer?: string;
  };
  /**
   * Where AI-assisted values came from, keyed by field. Only fields the advertiser
   * accepted from an AI suggestion appear here; manually typed fields never do.
   */
  provenance?: CampaignTemplatePersonalizationProvenance;
}

interface CampaignTemplateHandoffPayloadBase {
  templateId: string;
  templateName: string;
  hierarchy: CampaignTemplateHierarchy;
  creativeFormats: CampaignCreativeFormatSummary[];
  personalization?: CampaignTemplatePersonalizationData;
  builderParams?: Record<string, string>;
}

export type CampaignTemplateHandoffPayload =
  | (CampaignTemplateHandoffPayloadBase & {
      version: 1;
      marketingPlaybook?: CampaignTemplateMarketingPlaybook;
    })
  | (CampaignTemplateHandoffPayloadBase & {
      version: 2;
      marketingPlaybook: CampaignTemplateMarketingPlaybook & {
        schemaVersion: 2;
        version: string;
        lifecycleStatus: "ACTIVE" | "DEPRECATED";
        subIndustry: string;
        supportedObjectives: CampaignTemplateObjective[];
      };
    });


export type CampaignTemplateRecommendationSource = "AI_ASSISTED" | "KEYWORD_RULES";

export interface CampaignTemplateRecommendation {
  templateId: string;
  rank: number;
  source: CampaignTemplateRecommendationSource;
  fitReason: string;
  matchedSignals: string[];
  requiredInputs: string[];
  provenance: string[];
}

export interface CampaignTemplateSearchResult {
  catalogVersion: string;
  matching: {
    industry: CampaignTemplateIndustry;
    industryLabel: string;
    verticalId: CampaignTemplateVerticalId | null;
    method: "KEYWORD_RULES" | "AI_ASSISTED";
    explanation: string;
  };
  filters: {
    objective: CampaignTemplateObjective | null;
    query: string | null;
    provider: CampaignTemplateProvider | null;
  };
  totalCount: number;
  templates: CampaignStarterTemplate[];
  recommendations: CampaignTemplateRecommendation[];
}

export const CAMPAIGN_TEMPLATE_INDUSTRY_LABELS: Record<CampaignTemplateIndustry, string> = {
  ECOMMERCE: "E-commerce",
  LOCAL_SERVICES: "Local services",
  EDUCATION: "Education",
  REAL_ESTATE: "Real estate",
  SAAS: "Software & SaaS",
  HOSPITALITY: "Hospitality",
  HEALTHCARE: "Healthcare",
  BEAUTY: "Beauty & salon",
  SPORTS: "Fitness & sports",
  FOOD_AND_BEVERAGE: "Food & beverage",
  TRAVEL: "Travel",
  AUTOMOTIVE: "Automotive",
  HOME_SERVICES: "Home services",
  FINANCIAL_SERVICES: "Financial services",
  LEGAL_SERVICES: "Legal services",
  PET_CARE: "Pet care",
  GENERAL: "All businesses",
  OTHER: "Other",
};


export type CampaignTemplatePersonalizationField =
  | "productOrService"
  | "targetCustomer"
  | "differentiator"
  | "workflow"
  | "offer"
  | "locationOverride";

export type CampaignTemplatePersonalizationSuggestionStatus =
  | "PROFILE_INFORMATION"
  | "WEBSITE_EVIDENCE"
  | "AI_HYPOTHESIS"
  | "CONFIRMATION_REQUIRED"
  | "NOT_FOUND";

export interface CampaignTemplatePersonalizationSuggestionSource {
  type: "BUSINESS_PROFILE" | "USER_INPUT" | "WEBSITE";
  title: string | null;
  url?: string;
  excerpt: string;
  retrievedAt: string;
}

export interface CampaignTemplatePersonalizationSuggestion {
  field: CampaignTemplatePersonalizationField;
  suggestedValue: string | null;
  status: CampaignTemplatePersonalizationSuggestionStatus;
  explanation: string;
  sources: CampaignTemplatePersonalizationSuggestionSource[];
  requiresConfirmation: boolean;
}

export interface CampaignTemplatePersonalizationSuggestionsResponse {
  status: "COMPLETE" | "PARTIAL" | "INSUFFICIENT_EVIDENCE";
  suggestions: CampaignTemplatePersonalizationSuggestion[];
  limitations: string[];
}

export type CampaignTemplatePersonalizationProvenanceStatus =
  | CampaignTemplatePersonalizationSuggestionStatus
  | "USER_INPUT";

export interface CampaignTemplatePersonalizationProvenanceEntry {
  status: CampaignTemplatePersonalizationProvenanceStatus;
  sources: Array<{ title: string | null; url?: string }>;
}

export type CampaignTemplatePersonalizationProvenance = Partial<
  Record<CampaignTemplatePersonalizationField, CampaignTemplatePersonalizationProvenanceEntry>
>;
