export type MetaObjective =
  | "OUTCOME_SALES"
  | "OUTCOME_LEADS"
  | "OUTCOME_TRAFFIC"
  | "OUTCOME_AWARENESS"
  | "OUTCOME_ENGAGEMENT"
  | "OUTCOME_APP_PROMOTION";

export type MetaDestination = "WEBSITE" | "INSTANT_FORM" | "MESSAGING" | "APP_STORE" | "APP";
export type MetaCreativeFormat = "SINGLE_IMAGE" | "SINGLE_VIDEO" | "CAROUSEL" | "CATALOG_TEMPLATE";

export interface MetaCampaignMatrixEntry {
  objective: MetaObjective;
  optimizationGoal: string;
  destination: MetaDestination;
  creativeFormat: MetaCreativeFormat;
  liveCreation: "IMPLEMENTED_IN_SOURCE" | "PREVIEW_ONLY" | "GATED";
  environmentGate?:
    | "META_CATALOG_LIVE_CREATION_ENABLED"
    | "META_VIDEO_LIVE_CREATION_ENABLED"
    | "META_CAROUSEL_LIVE_CREATION_ENABLED";
  limitation?: string;
}

/** Single source of truth for Meta objective/destination/optimization/creative compatibility. */
export const META_CAMPAIGN_CAPABILITY_MATRIX: readonly MetaCampaignMatrixEntry[] = [
  { objective: "OUTCOME_SALES", optimizationGoal: "OFFSITE_CONVERSIONS", destination: "WEBSITE", creativeFormat: "SINGLE_IMAGE", liveCreation: "IMPLEMENTED_IN_SOURCE" },
  { objective: "OUTCOME_SALES", optimizationGoal: "OFFSITE_CONVERSIONS", destination: "WEBSITE", creativeFormat: "CATALOG_TEMPLATE", liveCreation: "GATED", environmentGate: "META_CATALOG_LIVE_CREATION_ENABLED" },
  { objective: "OUTCOME_SALES", optimizationGoal: "OFFSITE_CONVERSIONS", destination: "WEBSITE", creativeFormat: "SINGLE_VIDEO", liveCreation: "GATED", environmentGate: "META_VIDEO_LIVE_CREATION_ENABLED" },
  { objective: "OUTCOME_SALES", optimizationGoal: "OFFSITE_CONVERSIONS", destination: "WEBSITE", creativeFormat: "CAROUSEL", liveCreation: "GATED", environmentGate: "META_CAROUSEL_LIVE_CREATION_ENABLED" },
  { objective: "OUTCOME_TRAFFIC", optimizationGoal: "LINK_CLICKS", destination: "WEBSITE", creativeFormat: "SINGLE_IMAGE", liveCreation: "IMPLEMENTED_IN_SOURCE" },
  { objective: "OUTCOME_TRAFFIC", optimizationGoal: "LANDING_PAGE_VIEWS", destination: "WEBSITE", creativeFormat: "SINGLE_IMAGE", liveCreation: "IMPLEMENTED_IN_SOURCE" },
  { objective: "OUTCOME_TRAFFIC", optimizationGoal: "LINK_CLICKS", destination: "WEBSITE", creativeFormat: "SINGLE_VIDEO", liveCreation: "GATED", environmentGate: "META_VIDEO_LIVE_CREATION_ENABLED" },
  { objective: "OUTCOME_TRAFFIC", optimizationGoal: "LANDING_PAGE_VIEWS", destination: "WEBSITE", creativeFormat: "SINGLE_VIDEO", liveCreation: "GATED", environmentGate: "META_VIDEO_LIVE_CREATION_ENABLED" },
  { objective: "OUTCOME_TRAFFIC", optimizationGoal: "LINK_CLICKS", destination: "WEBSITE", creativeFormat: "CAROUSEL", liveCreation: "GATED", environmentGate: "META_CAROUSEL_LIVE_CREATION_ENABLED" },
  { objective: "OUTCOME_TRAFFIC", optimizationGoal: "LANDING_PAGE_VIEWS", destination: "WEBSITE", creativeFormat: "CAROUSEL", liveCreation: "GATED", environmentGate: "META_CAROUSEL_LIVE_CREATION_ENABLED" },
  { objective: "OUTCOME_LEADS", optimizationGoal: "OFFSITE_CONVERSIONS", destination: "WEBSITE", creativeFormat: "SINGLE_IMAGE", liveCreation: "IMPLEMENTED_IN_SOURCE" },
  { objective: "OUTCOME_LEADS", optimizationGoal: "LEAD_GENERATION", destination: "INSTANT_FORM", creativeFormat: "SINGLE_IMAGE", liveCreation: "IMPLEMENTED_IN_SOURCE" },
  { objective: "OUTCOME_LEADS", optimizationGoal: "OFFSITE_CONVERSIONS", destination: "WEBSITE", creativeFormat: "SINGLE_VIDEO", liveCreation: "GATED", environmentGate: "META_VIDEO_LIVE_CREATION_ENABLED" },
  { objective: "OUTCOME_LEADS", optimizationGoal: "LEAD_GENERATION", destination: "INSTANT_FORM", creativeFormat: "SINGLE_VIDEO", liveCreation: "GATED", environmentGate: "META_VIDEO_LIVE_CREATION_ENABLED" },
  { objective: "OUTCOME_LEADS", optimizationGoal: "OFFSITE_CONVERSIONS", destination: "WEBSITE", creativeFormat: "CAROUSEL", liveCreation: "GATED", environmentGate: "META_CAROUSEL_LIVE_CREATION_ENABLED" },
  { objective: "OUTCOME_AWARENESS", optimizationGoal: "REACH", destination: "WEBSITE", creativeFormat: "SINGLE_IMAGE", liveCreation: "PREVIEW_ONLY", limitation: "Awareness billing/optimization and placement eligibility have not been validated end-to-end." },
  { objective: "OUTCOME_ENGAGEMENT", optimizationGoal: "CONVERSATIONS", destination: "MESSAGING", creativeFormat: "SINGLE_IMAGE", liveCreation: "PREVIEW_ONLY", limitation: "Messaging identity, conversation optimization and billing compatibility require further provider/account QA." },
  { objective: "OUTCOME_APP_PROMOTION", optimizationGoal: "APP_INSTALLS", destination: "APP", creativeFormat: "SINGLE_IMAGE", liveCreation: "PREVIEW_ONLY", limitation: "App destination measurement, promoted-object setup and install optimization are not enabled for live creation." },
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
    if (process.env[entry.environmentGate!]?.trim().toLowerCase() !== "true") {
      return {
        allowed: false,
        entry,
        reason: `Meta ${entry.creativeFormat.replace(/_/g, " ")} live creation is disabled for this server. Set ${entry.environmentGate}=true only for controlled testing.`,
      };
    }
  }
  if (entry.liveCreation === "PREVIEW_ONLY") {
    return {
      allowed: false,
      entry,
      reason: entry.limitation ?? "This Meta configuration is preview-only and is not enabled for live creation.",
    };
  }
  return { allowed: true, entry, reason: null };
}
