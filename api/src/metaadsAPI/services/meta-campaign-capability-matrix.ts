export type MetaObjective =
  | "OUTCOME_SALES"
  | "OUTCOME_LEADS"
  | "OUTCOME_TRAFFIC"
  | "OUTCOME_AWARENESS"
  | "OUTCOME_ENGAGEMENT"
  | "OUTCOME_APP_PROMOTION";

export type MetaDestination = "WEBSITE" | "INSTANT_FORM" | "MESSAGING" | "APP_STORE";
export type MetaCreativeFormat = "SINGLE_IMAGE" | "SINGLE_VIDEO" | "CAROUSEL" | "CATALOG_TEMPLATE";

export interface MetaCampaignMatrixEntry {
  objective: MetaObjective;
  optimizationGoal: string;
  destination: MetaDestination;
  creativeFormat: MetaCreativeFormat;
  liveCreation: "IMPLEMENTED_IN_SOURCE" | "PREVIEW_ONLY" | "GATED";
  environmentGate?: "META_CATALOG_LIVE_CREATION_ENABLED";
}

/** Single source of truth for Meta objective/destination/optimization/creative compatibility. */
export const META_CAMPAIGN_CAPABILITY_MATRIX: readonly MetaCampaignMatrixEntry[] = [
  { objective: "OUTCOME_SALES", optimizationGoal: "OFFSITE_CONVERSIONS", destination: "WEBSITE", creativeFormat: "SINGLE_IMAGE", liveCreation: "IMPLEMENTED_IN_SOURCE" },
  { objective: "OUTCOME_SALES", optimizationGoal: "OFFSITE_CONVERSIONS", destination: "WEBSITE", creativeFormat: "CATALOG_TEMPLATE", liveCreation: "GATED", environmentGate: "META_CATALOG_LIVE_CREATION_ENABLED" },
  { objective: "OUTCOME_TRAFFIC", optimizationGoal: "LINK_CLICKS", destination: "WEBSITE", creativeFormat: "SINGLE_IMAGE", liveCreation: "IMPLEMENTED_IN_SOURCE" },
  { objective: "OUTCOME_TRAFFIC", optimizationGoal: "LANDING_PAGE_VIEWS", destination: "WEBSITE", creativeFormat: "SINGLE_IMAGE", liveCreation: "IMPLEMENTED_IN_SOURCE" },
  { objective: "OUTCOME_LEADS", optimizationGoal: "OFFSITE_CONVERSIONS", destination: "WEBSITE", creativeFormat: "SINGLE_IMAGE", liveCreation: "IMPLEMENTED_IN_SOURCE" },
  { objective: "OUTCOME_LEADS", optimizationGoal: "LEAD_GENERATION", destination: "INSTANT_FORM", creativeFormat: "SINGLE_IMAGE", liveCreation: "IMPLEMENTED_IN_SOURCE" },
] as const;

export function evaluateMetaCampaignMatrix(input: {
  objective?: string | null;
  optimizationGoal?: string | null;
  destination?: string | null;
  creativeFormat?: string | null;
}): { allowed: boolean; entry: MetaCampaignMatrixEntry | null; reason: string | null } {
  const objective = input.objective?.trim().toUpperCase() as MetaObjective | undefined;
  const optimizationGoal = input.optimizationGoal?.trim().toUpperCase();
  const destination = input.destination?.trim().toUpperCase() as MetaDestination | undefined;
  const creativeFormat = input.creativeFormat?.trim().toUpperCase() as MetaCreativeFormat | undefined;
  const entry = META_CAMPAIGN_CAPABILITY_MATRIX.find((candidate) =>
    candidate.objective === objective &&
    candidate.optimizationGoal === optimizationGoal &&
    candidate.destination === destination &&
    candidate.creativeFormat === creativeFormat,
  ) ?? null;
  if (!entry) {
    return {
      allowed: false,
      entry: null,
      reason: "This Meta objective, optimization goal, destination and creative format combination is not enabled for live campaign creation.",
    };
  }
  if (entry.liveCreation === "GATED") {
    if (process.env.META_CATALOG_LIVE_CREATION_ENABLED?.trim().toLowerCase() !== "true") {
      return {
        allowed: false,
        entry,
        reason: "Meta Catalog live creation is disabled for this server.",
      };
    }
  }
  return { allowed: true, entry, reason: null };
}
