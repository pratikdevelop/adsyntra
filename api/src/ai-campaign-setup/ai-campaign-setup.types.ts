export const AI_CAMPAIGN_SETUP_GOALS = [
  "SALES",
  "LEADS",
  "WEBSITE_TRAFFIC",
  "AWARENESS",
  "ENGAGEMENT",
  "APP_INSTALLS",
] as const;

export type AiCampaignSetupGoal = (typeof AI_CAMPAIGN_SETUP_GOALS)[number];
export type AiCampaignSetupProvider = "googleAds" | "metaAds";

export const AI_CAMPAIGN_SETUP_PROVIDERS = ["googleAds", "metaAds"] as const;

export interface AiCampaignSetupIntake {
  businessName: string;
  websiteUrl: string | null;
  industry: string;
  primaryGoal?: AiCampaignSetupGoal;
  /** When omitted, the blueprint may recommend a channel from business evidence; no connection is implied. */
  selectedProviders?: AiCampaignSetupProvider[];
}

export interface AiCampaignSetupEvidenceSource {
  id: string;
  kind:
    | "USER_INPUT"
    | "WEBSITE_HOME"
    | "WEBSITE_ABOUT"
    | "WEBSITE_PRODUCT"
    | "WEBSITE_SERVICE"
    | "WEBSITE_PRICING"
    | "WEBSITE_FAQ"
    | "WEBSITE_CONTACT"
    | "WEBSITE_SITEMAP"
    | "PUBLIC_SEARCH_RESULT"
    | "STRUCTURED_DATA"
    | "OTHER";
  url: string | null;
  title: string | null;
  retrievedAt: string;
  summary: string;
  trustLevel: "HIGH" | "MEDIUM" | "LOW";
}

export interface AiCampaignProviderRecommendation {
  recommended: boolean;
  campaignType?: string;
  businessObjective?: string;
  objective?: string;
  destination?: string;
  optimizationIntent: string;
  creativeApproach: string;
  rationale: string;
  evidenceIds: string[];
  keywordThemes?: string[];
  audienceThemes?: string[];
}

export type AiCampaignForecastStatus =
  | "DIRECTIONAL"
  | "INSUFFICIENT_INPUT"
  | "NOT_AVAILABLE_FOR_CAMPAIGN_TYPE"
  | "NOT_SELECTED"
  | "NOT_RECOMMENDED";

export interface AiCampaignForecastRange {
  minimum: number | null;
  maximum: number | null;
}

export interface AiCampaignProviderPlanningEstimate {
  status: AiCampaignForecastStatus;
  budgetSharePercent: number;
  impressions: AiCampaignForecastRange;
  reach: AiCampaignForecastRange;
  frequency: AiCampaignForecastRange;
  confidence: number;
  assumptions: string[];
  limitations: string[];
}

export interface AiCampaignPlanningForecast {
  periodDays: number;
  monthlyBudgetAmount: number | null;
  currencyCode: string | null;
  providerEstimates: Record<AiCampaignSetupProvider, AiCampaignProviderPlanningEstimate>;
}

export interface AiCampaignBlueprint {
  schemaVersion: "1.2.0";
  status: "READY_FOR_REVIEW" | "NEEDS_USER_INPUT" | "INSUFFICIENT_EVIDENCE";
  businessProfile: {
    businessName: string;
    websiteUrl: string | null;
    industry: { name: string; confidence: number; evidenceIds: string[] };
    businessModel: string;
    offerings: Array<{
      name: string;
      type: string;
      summary: string;
      landingPageUrl: string | null;
      priceText: string | null;
      evidenceIds: string[];
    }>;
    valueProposition: string;
    differentiators: string[];
    customerProblems: string[];
    serviceArea: {
      mode: string;
      locations: Array<{ name: string; countryCode: string | null; evidenceIds: string[] }>;
      remoteAvailable: boolean;
      evidenceIds: string[];
    };
    evidenceIds: string[];
  };
  research: {
    status: "COMPLETE" | "PARTIAL" | "UNAVAILABLE";
    sources: AiCampaignSetupEvidenceSource[];
    limitations: string[];
    conflicts: string[];
  };
  strategy: {
    primaryGoal: AiCampaignSetupGoal | "UNKNOWN";
    primaryGoalRationale: string;
    primaryGoalEvidenceIds: string[];
    conversionEvent: string;
    funnelStage: string;
    summary: string;
    recommendedChannels: Array<{
      provider: AiCampaignSetupProvider;
      priority: 1 | 2;
      rationale: string;
      evidenceIds: string[];
    }>;
    audiences: Array<{
      name: string;
      description: string;
      customerNeeds: string[];
      intentSignals: string[];
      evidenceIds: string[];
      confidence: number;
    }>;
    keywordThemes: string[];
    negativeKeywordThemes: string[];
    confidence: number;
  };
  targeting: {
    geoStatus: "CONFIRMED_FROM_EVIDENCE" | "SUGGESTED_REQUIRES_CONFIRMATION" | "UNKNOWN";
    includedLocations: Array<{ name: string; countryCode: string | null; evidenceIds: string[] }>;
    excludedLocations: Array<{ name: string; countryCode: string | null; evidenceIds: string[] }>;
    languageCodes: string[];
    audienceThemes: string[];
    keywordThemes: string[];
    requiresUserConfirmation: boolean;
    notes: string[];
  };
  messaging: {
    tone: string;
    angles: string[];
    valuePropositions: string[];
    headlines: string[];
    longHeadlines: string[];
    primaryTexts: string[];
    descriptions: string[];
    callToActionSuggestions: string[];
    evidenceIds: string[];
  };
  planningForecast: AiCampaignPlanningForecast;
  campaignDefaults: {
    campaignName: string;
    dailyBudgetMinor: number | null;
    currencyCode: string | null;
    budgetStatus: "USER_INPUT_REQUIRED" | "PROVIDED_BY_USER" | "ACCOUNT_CURRENCY_REQUIRED";
    startDate: string | null;
    endDate: string | null;
    scheduleStatus: "PROVIDER_DEFAULT" | "USER_INPUT_REQUIRED" | "SUGGESTED_REQUIRES_CONFIRMATION";
  };
  providerRecommendations: {
    googleAds: AiCampaignProviderRecommendation & {
      campaignType: string;
      businessObjective: string;
      creativeApproach: string;
      keywordThemes: string[];
      audienceThemes: string[];
    };
    metaAds: AiCampaignProviderRecommendation & {
      objective: string;
      destination: string;
    };
  };
  review: {
    readiness: "READY_FOR_REVIEW" | "NEEDS_USER_INPUT" | "INSUFFICIENT_EVIDENCE";
    blockingQuestions: Array<{
      fieldPath: string;
      question: string;
      reason: string;
      blocking: boolean;
    }>;
    warnings: string[];
    requiredConfirmations: string[];
  };
}

export interface AiCampaignBlueprintValidationContext {
  intake: AiCampaignSetupIntake;
  /** Evidence created by AdSyntra's research pipeline; never trust model-invented source records. */
  trustedEvidenceSources: AiCampaignSetupEvidenceSource[];
  /** Current user-selected locations and server-verified geographic lookup results. */
  targetingContext?: {
    selectedLocations: string[];
    expansionRequested: boolean;
    locationLookupResults: Array<{
      query: string;
      name: string;
      region: string | null;
      countryCode: string | null;
      provider: "googleAds" | "metaAds";
      resourceId: string;
      evidenceSourceId: string;
    }>;
    serverCreatedEvidenceSourceIds?: string[];
  };
  /** Authoritative Business Profile context for initial generation only. */
  trustedBusinessProfile?: {
    businessModel: string;
    serviceAreas: string[];
    onlineWorkflow: boolean;
  };
  /** During refinement, evidence cited by the requested section must be current for its context. */
  refinementEvidence?: {
    section: "targeting" | "messaging";
    activeEvidenceSourceIds: string[];
  };
  /** True when the user supplied product/service or other substantive business context. */
  hasSubstantiveBusinessContext?: boolean;
  trustedCurrencyCode?: string | null;
  trustedPlanningBudgetAmount?: number | null;
  trustedPlanningCurrencyCode?: string | null;
  trustedPlanningTargetMarkets?: string[];
  userProvidedBudgetMinor?: number | null;
  userProvidedStartDate?: string | null;
  userProvidedEndDate?: string | null;
}

export interface AiCampaignSetupValidationIssue {
  path: string;
  message: string;
}

export type CampaignCapabilityResolutionStatus =
  | "READY"
  | "PARTIAL"
  | "UNSUPPORTED"
  | "NOT_RECOMMENDED"
  | "NOT_SELECTED"
  | "NEEDS_USER_INPUT";

export interface ResolvedProviderCampaignCapability {
  provider: AiCampaignSetupProvider;
  status: CampaignCapabilityResolutionStatus;
  registryVersion: string;
  apiVersion: string;
  capabilityId: string | null;
  label: string | null;
  builderCampaignType: string | null;
  providerCampaignType: string | null;
  selectedObjective: string | null;
  selectedOptimizationIntent: string | null;
  allowedObjectives: Array<{ value: string; label: string }>;
  allowedOptimizationOptions: Array<{ value: string; label: string }>;
  allowedBiddingStrategies: Array<{ value: string; label: string }>;
  createOperationStatus: string | null;
  reasons: string[];
}

export interface AiCampaignCapabilityResolution {
  registryVersion: string;
  apiVersions: Record<AiCampaignSetupProvider, string>;
  providers: Record<AiCampaignSetupProvider, ResolvedProviderCampaignCapability>;
}
