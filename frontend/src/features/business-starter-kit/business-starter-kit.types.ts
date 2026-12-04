import type { Objective } from "@/types/campaign-creation.type";
import type {
  CampaignTemplateIndustry,
  CampaignTemplateProvider,
} from "@/features/campaign-templates/campaign-template.types";

export type StarterProviderChoice = CampaignTemplateProvider | "BOTH";
export type StarterDestinationType =
  | "WEBSITE"
  | "PRODUCT_PAGE"
  | "COLLECTION_PAGE"
  | "SERVICE_PAGE"
  | "LEAD_FORM"
  | "COURSE_PAGE"
  | "PROJECT_PAGE"
  | "DEMO_PAGE";

export type BusinessModel =
  | "PRODUCT"
  | "SERVICE"
  | "EDUCATION"
  | "REAL_ESTATE"
  | "SOFTWARE"
  | "HOSPITALITY"
  | "UNKNOWN";

export interface BusinessSnapshot {
  businessName: string;
  description: string;
  websiteUrl: string;
  industry: CampaignTemplateIndustry;
  industryLabel: string;
  businessModel: BusinessModel;
  primaryOffering: string;
  customerSummary: string;
  valueProposition: string;
  reviewedAt?: string;
}

export interface BusinessStarterConfiguration {
  id: string;
  title: string;
  summary: string;
  industry: CampaignTemplateIndustry;
  goal: Objective;
  providers: CampaignTemplateProvider[];
  destinationType: StarterDestinationType;
  destinationUrl: string;
  conversionIdea: string;
  intentSummary: string;
  creativeDirection: string;
  linkedPlaybookId?: string;
  userEdited?: boolean;
}

export interface BusinessStarterKit {
  schemaVersion: 1;
  business: BusinessSnapshot;
  starters: BusinessStarterConfiguration[];
  savedAt: string;
  updatedAt: string;
  demoMode: true;
}
