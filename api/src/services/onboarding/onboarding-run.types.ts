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
