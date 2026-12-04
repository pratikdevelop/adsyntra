import {
  CAMPAIGN_STARTER_TEMPLATES,
  INDUSTRY_LABELS,
} from "./campaign-template.catalog.js";
import type {
  CampaignStarterTemplate,
  CampaignTemplateIndustry,
  CampaignTemplateObjective,
  CampaignTemplateProvider,
} from "./campaign-template.types.js";

export const CAMPAIGN_TEMPLATE_CATALOG_VERSION = "1.0.0";

export const CAMPAIGN_TEMPLATE_OBJECTIVES: readonly CampaignTemplateObjective[] = [
  "SALES",
  "LEADS",
  "WEBSITE_TRAFFIC",
  "AWARENESS",
  "ENGAGEMENT",
  "APP_PROMOTION",
];

export interface CampaignTemplateQuery {
  businessName?: string;
  businessDescription: string;
  objective?: CampaignTemplateObjective;
  query?: string;
  provider?: CampaignTemplateProvider;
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

export class CampaignTemplateValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CampaignTemplateValidationError";
  }
}

export function isCampaignTemplateObjective(
  value: unknown,
): value is CampaignTemplateObjective {
  return typeof value === "string" &&
    CAMPAIGN_TEMPLATE_OBJECTIVES.includes(value as CampaignTemplateObjective);
}

export function isCampaignTemplateProvider(
  value: unknown,
): value is CampaignTemplateProvider {
  return value === "googleAds" || value === "metaAds";
}

/**
 * Deterministic keyword matching. This is deliberately not described as AI
 * inference: no business facts are invented and the detected industry is
 * returned so the UI can explain why templates were recommended.
 */
export function detectBusinessIndustry(
  businessDescription: string,
  businessName = "",
): CampaignTemplateIndustry {
  const value = `${businessName} ${businessDescription}`.toLowerCase();

  if (/(e-commerce|ecommerce|online store|shop|sell products|product store|fashion|clothing|retail)/.test(value)) return "ECOMMERCE";
  if (/(real estate|realty|property|properties|flats|apartments|plots|builder|broker)/.test(value)) return "REAL_ESTATE";
  if (/(school|college|institute|education|course|training|coaching|academy|tuition)/.test(value)) return "EDUCATION";
  if (/(saas|software|app|platform|subscription|demo request|cloud product)/.test(value)) return "SAAS";
  if (/(hotel|restaurant|cafe|café|resort|homestay|hospitality|food service)/.test(value)) return "HOSPITALITY";
  if (/(service|cleaning|plumb|electric|repair|maintenance|agency|salon|clinic|consult)/.test(value)) return "LOCAL_SERVICES";

  return "GENERAL";
}

export function validateCampaignTemplateQuery(
  input: CampaignTemplateQuery,
): CampaignTemplateQuery {
  const businessName = input.businessName?.trim() ?? "";
  const businessDescription = input.businessDescription.trim();
  const query = input.query?.trim() ?? "";

  if (businessName.length > 120) {
    throw new CampaignTemplateValidationError("businessName must not exceed 120 characters.");
  }
  if (businessDescription.length < 20) {
    throw new CampaignTemplateValidationError("businessDescription must contain at least 20 characters.");
  }
  if (businessDescription.length > 500) {
    throw new CampaignTemplateValidationError("businessDescription must not exceed 500 characters.");
  }
  if (query.length > 100) {
    throw new CampaignTemplateValidationError("q must not exceed 100 characters.");
  }
  if (input.objective && !isCampaignTemplateObjective(input.objective)) {
    throw new CampaignTemplateValidationError("objective is not a supported campaign objective.");
  }
  if (input.provider && !isCampaignTemplateProvider(input.provider)) {
    throw new CampaignTemplateValidationError("provider must be googleAds or metaAds.");
  }

  return {
    ...(businessName ? { businessName } : {}),
    businessDescription,
    ...(input.objective ? { objective: input.objective } : {}),
    ...(query ? { query } : {}),
    ...(input.provider ? { provider: input.provider } : {}),
  };
}

export function searchCampaignTemplates(
  rawQuery: CampaignTemplateQuery,
): CampaignTemplateSearchResult {
  const query = validateCampaignTemplateQuery(rawQuery);
  const industry = detectBusinessIndustry(
    query.businessDescription,
    query.businessName,
  );
  const searchTerm = query.query?.toLocaleLowerCase() ?? "";

  const templates = CAMPAIGN_STARTER_TEMPLATES
    .filter((item) => industry === "GENERAL" ||
      item.industry === industry ||
      item.industry === "GENERAL")
    .filter((item) => !query.objective || item.objective === query.objective)
    .filter((item) => !query.provider || item.providers.includes(query.provider))
    .filter((item) => {
      if (!searchTerm) return true;
      const haystack = [
        item.name,
        item.description,
        item.industry,
        item.objective,
        item.googleCampaignType,
        ...item.tags,
      ].join(" ").toLocaleLowerCase();
      return haystack.includes(searchTerm);
    })
    .sort((left, right) => {
      const leftRank = left.industry === industry ? 0 : 1;
      const rightRank = right.industry === industry ? 0 : 1;
      return leftRank - rightRank || left.name.localeCompare(right.name);
    });

  return {
    catalogVersion: CAMPAIGN_TEMPLATE_CATALOG_VERSION,
    matching: {
      industry,
      industryLabel: INDUSTRY_LABELS[industry],
      method: "KEYWORD_RULES",
    },
    filters: {
      objective: query.objective ?? null,
      query: query.query ?? null,
      provider: query.provider ?? null,
    },
    totalCount: templates.length,
    templates,
  };
}

export function getCampaignTemplateById(
  templateId: string,
): CampaignStarterTemplate | undefined {
  return CAMPAIGN_STARTER_TEMPLATES.find((item) => item.id === templateId);
}
