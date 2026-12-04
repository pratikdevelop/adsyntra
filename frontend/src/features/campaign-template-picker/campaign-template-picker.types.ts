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
