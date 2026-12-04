import type { Objective } from "@/types/campaign-creation.type";

export type CampaignTemplateIndustry =
  | "ECOMMERCE"
  | "LOCAL_SERVICES"
  | "EDUCATION"
  | "REAL_ESTATE"
  | "SAAS"
  | "HOSPITALITY";

export type CampaignTemplateProvider = "googleAds" | "metaAds";
export type CampaignTemplateSourceCoverage =
  | "IMPLEMENTED_IN_SOURCE"
  | "PARTIAL"
  | "NOT_IMPLEMENTED"
  | "BLOCKED_EXTERNAL"
  | "READ_ONLY";

export interface CampaignTemplateCreativeSuggestions {
  /** Copy is a starting point only; users must review and edit it. */
  headlines: string[];
  descriptions: string[];
  primaryTexts?: string[];
  callToActionSuggestions?: string[];
  keywordThemes?: string[];
  creativeDirection?: string;
}

export interface CampaignTemplateProviderRecipe {
  provider: CampaignTemplateProvider;
  /** Stable ID from the backend Campaign Capability Registry. */
  campaignCapabilityId: string;
  /** Stable ID from the frontend creative capability registry, when applicable. */
  creativeCapabilityId: string;
  builderCampaignType: string;
  providerObjective: string;
  performanceGoalSuggestion?: string;
  adFormat: string;
  sourceCoverage: CampaignTemplateSourceCoverage;
  readinessNote: string;
  creative: CampaignTemplateCreativeSuggestions;
}

export interface CampaignTemplate {
  id: string;
  version: number;
  name: string;
  description: string;
  industry: CampaignTemplateIndustry;
  businessGoal: Objective;
  tags: string[];
  /** One template may include one or both independent provider recipes. */
  providers: Partial<Record<CampaignTemplateProvider, CampaignTemplateProviderRecipe>>;
  /** Inputs that must come from the business owner, never from a preset. */
  requiredUserInputs: string[];
  /** Account-owned resources are resolved later from the selected account. */
  requiredAccountResources: string[];
  warnings: string[];
}

export interface CampaignTemplateFilter {
  industry?: CampaignTemplateIndustry;
  businessGoal?: Objective;
  providers?: CampaignTemplateProvider[];
}
