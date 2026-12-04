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
  | "GENERAL";

export type CampaignTemplateProvider = "googleAds" | "metaAds";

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
  aspectRatio: "4:5" | "1:1" | "9:16" | "16:9" | "1.91:1";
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
}

export interface GoogleAdGroupTemplate {
  id: string;
  name: string;
  description: string;
  ads: GoogleCampaignAdTemplate[];
}

export interface GoogleAdsCampaignTemplate {
  campaignType: string;
  performanceGoal: "CONVERSIONS" | "CLICKS" | "IMPRESSIONS";
  adGroups: GoogleAdGroupTemplate[];
}

export interface MetaCampaignAdTemplate {
  id: string;
  name: string;
  format: "SINGLE_IMAGE";
  primaryText: string;
  headline: string;
  description: string;
  callToAction: CampaignCreativeBlueprint["metaCallToAction"];
  creativeRequirements: ImageCreativeRequirement[];
}

export interface MetaAdSetTemplate {
  id: string;
  name: string;
  description: string;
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
  googlePerformanceGoal: "CONVERSIONS" | "CLICKS" | "IMPRESSIONS";
  metaOptimizationGoal: string;
  tags: string[];
  googleHeadlines: string[];
  googleDescriptions: string[];
  metaPrimaryText: string;
  metaHeadline: string;
  metaDescription: string;
  creative: CampaignCreativeBlueprint;
  hierarchy: CampaignTemplateHierarchy;
}

export interface CampaignTemplateSearchResult {
  catalogVersion: string;
  matching: {
    industry: CampaignTemplateIndustry;
    industryLabel: string;
    method: "KEYWORD_RULES";
  };
  filters: {
    objective: CampaignTemplateObjective | null;
    query: string | null;
    provider: CampaignTemplateProvider | null;
  };
  totalCount: number;
  templates: CampaignStarterTemplate[];
}

export const CAMPAIGN_TEMPLATE_INDUSTRY_LABELS: Record<CampaignTemplateIndustry, string> = {
  ECOMMERCE: "E-commerce",
  LOCAL_SERVICES: "Local services",
  EDUCATION: "Education",
  REAL_ESTATE: "Real estate",
  SAAS: "Software & SaaS",
  HOSPITALITY: "Hospitality",
  GENERAL: "All businesses",
};
