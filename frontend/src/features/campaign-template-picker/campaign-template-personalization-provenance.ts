import type {
  CampaignTemplatePersonalizationData,
  CampaignTemplatePersonalizationField,
  CampaignTemplatePersonalizationProvenanceStatus,
} from "./campaign-template-picker.types";

export const FIELD_LABELS: Record<CampaignTemplatePersonalizationField, string> = {
  productOrService: "Product or service",
  targetCustomer: "Ideal customer",
  differentiator: "Key differentiator",
  workflow: "Workflow or use case",
  offer: "Offer or promotion",
  locationOverride: "Campaign location",
};

export const STATUS_LABELS: Record<CampaignTemplatePersonalizationProvenanceStatus, { label: string; className: string }> = {
  PROFILE_INFORMATION: { label: "From your profile", className: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100" },
  WEBSITE_EVIDENCE: { label: "From your website", className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100" },
  AI_HYPOTHESIS: { label: "AI suggestion - please confirm", className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100" },
  CONFIRMATION_REQUIRED: { label: "Confirm before launch", className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100" },
  NOT_FOUND: { label: "Not found", className: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100" },
  USER_INPUT: { label: "Edited by you", className: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-100" },
};

const FIELD_ORDER = Object.keys(FIELD_LABELS) as CampaignTemplatePersonalizationField[];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Handoff data comes from sessionStorage, so every value is re-validated here. */
export function readPersonalizationProvenanceRows(
  personalization: CampaignTemplatePersonalizationData | null | undefined,
): Array<{ field: CampaignTemplatePersonalizationField; label: string; value: string; status: CampaignTemplatePersonalizationProvenanceStatus; sourceTitles: string[] }> {
  const provenance: unknown = personalization?.provenance;
  const campaign: unknown = personalization?.campaign;
  if (!isRecord(provenance) || !isRecord(campaign)) return [];

  const rows = [];
  for (const field of FIELD_ORDER) {
    const entry = provenance[field];
    const value = campaign[field];
    if (!isRecord(entry) || typeof value !== "string" || !value.trim()) continue;
    const status = entry.status;
    if (typeof status !== "string" || !(status in STATUS_LABELS)) continue;
    const sourceTitles = Array.isArray(entry.sources)
      ? entry.sources
          .map((source) => (isRecord(source) && typeof source.title === "string" ? source.title.trim() : ""))
          .filter(Boolean)
          .slice(0, 3)
      : [];
    rows.push({ field, label: FIELD_LABELS[field], value: value.trim(), status: status as CampaignTemplatePersonalizationProvenanceStatus, sourceTitles });
  }
  return rows;
}

