import type { GoogleMarketingObjective } from "../../types/campaign-creation.type";

import type { CampaignCapabilityDefinition, CampaignCapabilityProvider } from "../../interfaces/campaign-capability.interface";

export const SHARED_BUSINESS_OBJECTIVES = [
  "SALES",
  "LEADS",
  "WEBSITE_TRAFFIC",
  "AWARENESS",
  "ENGAGEMENT",
  "APP_PROMOTION",
] as const;

export type SharedBusinessObjective = (typeof SHARED_BUSINESS_OBJECTIVES)[number];

const GOOGLE_BUSINESS_OBJECTIVE_BY_SHARED: Record<SharedBusinessObjective, string> = {
  SALES: "SALES",
  LEADS: "LEADS",
  WEBSITE_TRAFFIC: "WEBSITE_TRAFFIC",
  AWARENESS: "AWARENESS",
  ENGAGEMENT: "CONSIDERATION",
  APP_PROMOTION: "APP_PROMOTION",
};

const META_OBJECTIVE_BY_SHARED: Record<SharedBusinessObjective, string> = {
  SALES: "OUTCOME_SALES",
  LEADS: "OUTCOME_LEADS",
  WEBSITE_TRAFFIC: "OUTCOME_TRAFFIC",
  AWARENESS: "OUTCOME_AWARENESS",
  ENGAGEMENT: "OUTCOME_ENGAGEMENT",
  APP_PROMOTION: "OUTCOME_APP_PROMOTION",
};

export function isSharedBusinessObjective(value: unknown): value is SharedBusinessObjective {
  return typeof value === "string" && (SHARED_BUSINESS_OBJECTIVES as readonly string[]).includes(value);
}

const GOOGLE_MARKETING_OBJECTIVE_BY_SHARED: Record<SharedBusinessObjective, GoogleMarketingObjective> = {
  SALES: "SALES",
  LEADS: "LEAD",
  WEBSITE_TRAFFIC: "WEBSITE_TRAFFIC",
  AWARENESS: "AWARENESS",
  ENGAGEMENT: "CONSIDERATION",
  APP_PROMOTION: "APP_PROMOTION",
};

/** Existing Builder state enum; distinct from capability-registry business objective values. */
export function mapSharedGoogleMarketingObjective(objective: SharedBusinessObjective): GoogleMarketingObjective {
  return GOOGLE_MARKETING_OBJECTIVE_BY_SHARED[objective];
}

export function mapSharedBusinessObjective(
  provider: CampaignCapabilityProvider,
  objective: SharedBusinessObjective,
): string {
  return provider === "googleAds"
    ? GOOGLE_BUSINESS_OBJECTIVE_BY_SHARED[objective]
    : META_OBJECTIVE_BY_SHARED[objective];
}

export function inspectSharedObjectiveSupport(
  capability: CampaignCapabilityDefinition,
  objective: SharedBusinessObjective,
): { supported: boolean; providerObjective: string; reason: string | null } {
  const providerObjective = mapSharedBusinessObjective(capability.provider, objective);
  const options = capability.provider === "googleAds"
    ? capability.options?.businessObjectives
    : capability.options?.providerObjectives;
  if (!options?.length) {
    return {
      supported: false,
      providerObjective,
      reason: `${capability.label} does not expose a verified provider-objective option list.`,
    };
  }
  if (!options.some((option) => option.value === providerObjective)) {
    return {
      supported: false,
      providerObjective,
      reason: `${objective.replaceAll("_", " ")} maps to ${providerObjective}, which is not supported by ${capability.label}.`,
    };
  }
  return { supported: true, providerObjective, reason: null };
}
