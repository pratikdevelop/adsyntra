export type CampaignTemplateProvider = "googleAds" | "metaAds";

export interface CampaignTemplateCreativeCopy {
  headlines: string[];
  descriptions: string[];
  keywordThemes?: string[];
  primaryTexts?: string[];
}

export interface CampaignTemplateProviderRecipe {
  provider: CampaignTemplateProvider;
  /** Whether the recipe is fully represented by the current provider implementation. */
  sourceCoverage: string;
  /** Required when sourceCoverage is not IMPLEMENTED_IN_SOURCE. */
  readinessNote: string;
  campaignCapabilityId: string;
  creativeCapabilityId: string;
  creative: CampaignTemplateCreativeCopy;
}

export interface CampaignTemplateIntentSegment {
  name?: string;
  description?: string;
  exampleSearches: string[];
}

/**
 * Legacy provider recipe contract used by campaign-template.validation.ts.
 * It remains separate from the newer CampaignStarterTemplate catalogue
 * contract until the two catalog formats are deliberately consolidated.
 */
export interface CampaignTemplate {
  id: string;
  requiredUserInputs: string[];
  requiredAccountResources: string[];
  playbook: {
    intentSegments: CampaignTemplateIntentSegment[];
  };
  providers: Partial<Record<CampaignTemplateProvider, CampaignTemplateProviderRecipe>>;
}
