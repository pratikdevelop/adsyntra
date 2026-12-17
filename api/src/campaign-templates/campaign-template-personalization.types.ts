export const CAMPAIGN_TEMPLATE_PERSONALIZATION_FIELDS = [
  "productOrService",
  "targetCustomer",
  "differentiator",
  "workflow",
  "offer",
  "locationOverride",
] as const;

export type CampaignTemplatePersonalizationField =
  (typeof CAMPAIGN_TEMPLATE_PERSONALIZATION_FIELDS)[number];

export const CAMPAIGN_TEMPLATE_PERSONALIZATION_STATUSES = [
  "PROFILE_INFORMATION",
  "WEBSITE_EVIDENCE",
  "AI_HYPOTHESIS",
  "CONFIRMATION_REQUIRED",
  "NOT_FOUND",
] as const;

export type CampaignTemplatePersonalizationStatus =
  (typeof CAMPAIGN_TEMPLATE_PERSONALIZATION_STATUSES)[number];

export type PersonalizationEvidenceSourceType =
  | "BUSINESS_PROFILE"
  | "USER_INPUT"
  | "WEBSITE";

export interface TrustedPersonalizationEvidence {
  id: string;
  type: PersonalizationEvidenceSourceType;
  /** Server-owned source classification used to enforce field-specific evidence rules. */
  kind:
    | "PROFILE_BUSINESS_NAME"
    | "PROFILE_INDUSTRY"
    | "PROFILE_BUSINESS_MODEL"
    | "PROFILE_DESCRIPTION"
    | "PROFILE_ADDRESS"
    | "PROFILE_SERVICE_AREA"
    | "USER_BUSINESS_DESCRIPTION"
    | "WEBSITE_PAGE";
  url: string | null;
  title: string | null;
  retrievedAt: string;
  excerpt: string;
  /** Internal searchable text; never returned to the model as source metadata authority. */
  searchableText: string;
}

export interface CampaignTemplatePersonalizationSuggestionSource {
  type: PersonalizationEvidenceSourceType;
  title: string | null;
  url?: string;
  excerpt: string;
  retrievedAt: string;
}

export interface CampaignTemplatePersonalizationSuggestion {
  field: CampaignTemplatePersonalizationField;
  suggestedValue: string | null;
  status: CampaignTemplatePersonalizationStatus;
  explanation: string;
  sources: CampaignTemplatePersonalizationSuggestionSource[];
  requiresConfirmation: boolean;
}

export interface CampaignTemplatePersonalizationSuggestionsResponse {
  status: "COMPLETE" | "PARTIAL" | "INSUFFICIENT_EVIDENCE";
  suggestions: CampaignTemplatePersonalizationSuggestion[];
  limitations: string[];
}

export interface CampaignTemplatePersonalizationSuggestionsRequest {
  /** Business name entered in Template Finder; context only, not proof of business claims. */
  businessName?: string;
  /** Optional advertiser-edited website URL; saved profile remains the default when omitted. */
  websiteUrl?: string | null;
  /** Optional business description entered or edited in Template Finder. */
  businessDescription?: string;
}

export interface ModelPersonalizationSuggestion {
  field: CampaignTemplatePersonalizationField;
  suggestedValue: string | null;
  explanation: string;
  basis: "EVIDENCE" | "HYPOTHESIS" | "NOT_FOUND";
  evidence: Array<{
    sourceId: string;
    quote: string;
  }>;
}

export interface ValidatedPersonalizationSuggestion
  extends CampaignTemplatePersonalizationSuggestion {}

export class CampaignTemplatePersonalizationValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CampaignTemplatePersonalizationValidationError";
  }
}
