export const ONBOARDING_MODES = ["beginner", "existing_accounts"] as const;
export type OnboardingMode = (typeof ONBOARDING_MODES)[number];

export const ONBOARDING_PROVIDERS = ["google", "meta"] as const;
export type OnboardingProvider = (typeof ONBOARDING_PROVIDERS)[number];

export const ONBOARDING_GOALS = [
  "SALES",
  "LEADS",
  "STORE_VISITS",
  "APP_INSTALLS",
  "AWARENESS",
  "OTHER",
] as const;
export type OnboardingGoal = (typeof ONBOARDING_GOALS)[number];

export const ONBOARDING_STATUSES = [
  "awaiting_business_profile",
  "awaiting_connections",
  "discovering",
  "awaiting_asset_decisions",
  "provisioning",
  "requires_user_action",
  "partially_completed",
  "completed",
  "blocked",
  "failed",
] as const;
export type OnboardingRunStatus = (typeof ONBOARDING_STATUSES)[number];

export type OnboardingRunStep =
  | "business_profile"
  | "ai_campaign_draft"
  | "provider_connection"
  | "asset_discovery"
  | "asset_review"
  | "workspace";


export const AI_CAMPAIGN_DRAFT_GENERATION_STATUSES = [
  "GENERATING",
  "FAILED",
  "SUCCEEDED",
] as const;

export type AiCampaignDraftGenerationStatus =
  (typeof AI_CAMPAIGN_DRAFT_GENERATION_STATUSES)[number];

/** Durable status for the default AI draft generation attached to an onboarding run. */
export interface OnboardingAiCampaignDraftGeneration {
  status: AiCampaignDraftGenerationStatus;
  requestId: string;
  startedAt: Date;
  completedAt?: Date | null;
  lastError?: string | null;
}

export interface OnboardingAiCampaignDraftRetry {
  status: AiCampaignDraftGenerationStatus;
  requestId: string;
  claimId: string;
  startedAt: Date;
  completedAt?: Date | null;
  lastError?: string | null;
}

export const AI_CAMPAIGN_DRAFT_CONSUMPTION_STATES = [
  "AVAILABLE",
  "IN_PROGRESS",
  "SUCCEEDED",
  "NEEDS_ATTENTION",
] as const;
export type AiCampaignDraftConsumptionState =
  (typeof AI_CAMPAIGN_DRAFT_CONSUMPTION_STATES)[number];
export type AiCampaignDraftProvider = "googleAds" | "metaAds";

export interface OnboardingAiCampaignProviderConsumption {
  status: AiCampaignDraftConsumptionState;
  campaignId?: string | null;
  accountId?: string | null;
  requestId?: string | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
  lastError?: string | null;
}

export interface OnboardingAiCampaignDraftConsumption {
  expectedProviders: AiCampaignDraftProvider[];
  providers: Partial<Record<AiCampaignDraftProvider, OnboardingAiCampaignProviderConsumption>>;
  completedAt?: Date | null;
}
