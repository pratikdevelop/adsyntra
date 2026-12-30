export type CampaignDraftSource =
  | "USER_INPUT"
  | "BUSINESS_PROFILE"
  | "AI_DRAFT"
  | "TEMPLATE"
  | "ACCOUNT_LOOKUP"
  | "DEFAULT";

export type CampaignDraftStatus =
  | "SUGGESTED"
  | "LOOKUP_PENDING"
  | "MATCHED"
  | "ADDED_TO_DRAFT"
  | "NEEDS_CONFIRMATION"
  | "CONFIRMED"
  | "UNAVAILABLE";

export interface CampaignDraftField<T = unknown> {
  value: T;
  source: CampaignDraftSource;
  status: CampaignDraftStatus;
  userEdited: boolean;
  requiresConfirmation: boolean;
}

export interface NormalizedCampaignDraft {
  entrySource: "AI_DRAFT" | "TEMPLATE" | "MANUAL";
  fields: Record<string, CampaignDraftField>;
}

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const nonEmptyString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

function sourceFrom(value: unknown, fallback: CampaignDraftSource): CampaignDraftSource {
  const allowed: CampaignDraftSource[] = [
    "USER_INPUT", "BUSINESS_PROFILE", "AI_DRAFT", "TEMPLATE", "ACCOUNT_LOOKUP", "DEFAULT",
  ];
  return typeof value === "string" && allowed.includes(value as CampaignDraftSource)
    ? value as CampaignDraftSource
    : fallback;
}

function statusFrom(
  source: CampaignDraftSource,
  state: unknown,
  requiresConfirmation: boolean,
): CampaignDraftStatus {
  const normalized = typeof state === "string" ? state.toUpperCase() : "";
  if (["UNAVAILABLE", "FAILED", "NOT_AVAILABLE", "ERROR"].includes(normalized)) return "UNAVAILABLE";
  if (["PENDING", "LOOKUP_PENDING", "RESOLVING", "IN_PROGRESS"].includes(normalized)) return "LOOKUP_PENDING";
  if (source === "USER_INPUT") return "CONFIRMED";
  if (source === "ACCOUNT_LOOKUP" && ["RESOLVED", "MATCHED", "VERIFIED"].includes(normalized)) {
    return requiresConfirmation ? "NEEDS_CONFIRMATION" : "MATCHED";
  }
  if (normalized === "ADDED_TO_DRAFT") return "ADDED_TO_DRAFT";
  return requiresConfirmation ? "NEEDS_CONFIRMATION" : "SUGGESTED";
}

function addField(
  fields: Record<string, CampaignDraftField>,
  key: string,
  value: unknown,
  source: CampaignDraftSource,
  status: CampaignDraftStatus,
  requiresConfirmation = false,
): void {
  if (!key.trim() || value === undefined || value === null || value === "") return;
  fields[key] = { value, source, status, userEdited: source === "USER_INPUT", requiresConfirmation };
}

function addProviderFields(
  fields: Record<string, CampaignDraftField>,
  provider: "googleAds" | "metaAds",
  providerDraft: unknown,
): void {
  if (!isRecord(providerDraft) || !Array.isArray(providerDraft.fields)) return;
  for (const entry of providerDraft.fields) {
    if (!isRecord(entry) || typeof entry.path !== "string" || !entry.path.trim()) continue;
    const source = sourceFrom(entry.source, "AI_DRAFT");
    const requiresConfirmation = entry.requiresConfirmation === true || source === "AI_DRAFT" || source === "TEMPLATE";
    addField(
      fields,
      `${provider}.${entry.path.trim()}`,
      entry.value,
      source,
      statusFrom(source, entry.state, requiresConfirmation),
      requiresConfirmation,
    );
  }
}

function addSuggestedList(
  fields: Record<string, CampaignDraftField>,
  key: string,
  value: unknown,
  source: CampaignDraftSource,
): void {
  const values = Array.isArray(value)
    ? value.filter((item) => typeof item === "string" && item.trim()).map((item) => (item as string).trim())
    : typeof value === "string" && value.trim()
      ? value.split(/[\r\n]+/).map((item) => item.trim()).filter(Boolean)
      : [];
  if (values.length) addField(fields, key, [...new Set(values)], source, "SUGGESTED", true);
}

/** Build a provenance-aware draft from the saved onboarding AI run. */
export function fromOnboardingAiRun(run: unknown): NormalizedCampaignDraft {
  const fields: Record<string, CampaignDraftField> = {};
  const root = isRecord(run) ? run : {};
  const aiDraft = isRecord(root.aiCampaignDraft) ? root.aiCampaignDraft : {};
  const blueprint = isRecord(aiDraft.blueprint) ? aiDraft.blueprint : {};
  const business = isRecord(blueprint.businessProfile) ? blueprint.businessProfile : {};
  const defaults = isRecord(blueprint.campaignDefaults) ? blueprint.campaignDefaults : {};
  const strategy = isRecord(blueprint.strategy) ? blueprint.strategy : {};
  const businessFields: Array<[string, unknown]> = [
    ["businessName", business.businessName],
    ["websiteUrl", business.websiteUrl],
    ["businessDescription", business.businessDescription ?? business.description ?? business.valueProposition],
  ];
  for (const [key, value] of businessFields) {
    addField(fields, key, value, "BUSINESS_PROFILE", "ADDED_TO_DRAFT");
  }
  addField(fields, "campaignName", defaults.campaignName, "AI_DRAFT", "SUGGESTED", true);
  addField(fields, "objective", strategy.primaryGoal, "AI_DRAFT", "NEEDS_CONFIRMATION", true);
  addSuggestedList(fields, "targeting.locationSuggestions", isRecord(blueprint.targeting) ? blueprint.targeting.includedLocations : undefined, "AI_DRAFT");

  const providers = isRecord(aiDraft.providerDrafts) && isRecord(aiDraft.providerDrafts.providers)
    ? aiDraft.providerDrafts.providers
    : {};
  addProviderFields(fields, "googleAds", providers.googleAds);
  addProviderFields(fields, "metaAds", providers.metaAds);
  return { entrySource: "AI_DRAFT", fields };
}

/** Convert the existing restored-template handoff into the shared draft model. */
export function fromTemplateHandoff(restoredTemplate: unknown): NormalizedCampaignDraft {
  const fields: Record<string, CampaignDraftField> = {};
  const root = isRecord(restoredTemplate) ? restoredTemplate : {};
  const params = root.params instanceof URLSearchParams ? root.params : null;
  const read = (key: string) => params?.get(key) ?? undefined;
  for (const key of ["businessName", "websiteUrl", "businessDescription"] as const) {
    addField(fields, key, read(key), "BUSINESS_PROFILE", "ADDED_TO_DRAFT");
  }
  addField(fields, "campaignName", read("campaignName"), "TEMPLATE", "SUGGESTED", true);
  addField(fields, "objective", read("objective"), "TEMPLATE", "NEEDS_CONFIRMATION", true);
  addField(fields, "creativePrompt", read("creativePrompt"), "TEMPLATE", "SUGGESTED", true);
  addSuggestedList(fields, "googleAds.locationSuggestions", read("googleLocationSuggestions"), "TEMPLATE");
  addSuggestedList(fields, "metaAds.locationSuggestions", read("metaLocationSuggestions"), "TEMPLATE");
  addSuggestedList(fields, "metaAds.excludedLocationSuggestions", read("metaExcludedLocationSuggestions"), "TEMPLATE");
  return { entrySource: "TEMPLATE", fields };
}

/**
 * Start-from-scratch prefill. Address and service-area facts are suggestions only;
 * they are never converted into Google/Meta geo resource IDs by this adapter.
 */
export function fromManualBusinessProfile(profile: unknown, savedContext: unknown): NormalizedCampaignDraft {
  const fields: Record<string, CampaignDraftField> = {};
  const business = isRecord(profile) ? profile : {};
  const context = isRecord(savedContext) ? savedContext : {};
  const marketing = isRecord(business.marketingContext) ? business.marketingContext : {};
  for (const [key, value] of [
    ["businessName", business.businessName ?? business.brandName],
    ["websiteUrl", business.websiteUrl ?? business.landingPageUrl],
    ["businessDescription", business.description],
    ["productOrService", context.productOrService ?? marketing.productOrService],
    ["targetCustomer", context.targetCustomer ?? marketing.targetCustomer],
    ["differentiator", context.differentiator ?? marketing.differentiator],
    ["workflow", context.workflow ?? marketing.workflow],
  ] as Array<[string, unknown]>) {
    addField(fields, key, value, "BUSINESS_PROFILE", "ADDED_TO_DRAFT");
  }
  addSuggestedList(fields, "targeting.preferredLocations", business.targetLocations, "BUSINESS_PROFILE");
  addSuggestedList(fields, "targeting.serviceAreas", business.serviceAreas, "BUSINESS_PROFILE");
  const address = isRecord(business.address) ? business.address : {};
  const addressLabel = [address.line1, address.line2, address.locality, address.administrativeArea, address.postalCode, address.countryCode]
    .map(nonEmptyString).filter(Boolean).join(", ");
  addField(fields, "targeting.businessAddress", addressLabel || undefined, "BUSINESS_PROFILE", "SUGGESTED", true);
  return { entrySource: "MANUAL", fields };
}

/** Async hydration may replace an untouched value, but never a user-edited field. */
export function mergeCampaignDraftField<T>(
  current: CampaignDraftField<T> | undefined,
  incoming: CampaignDraftField<T> | undefined,
): CampaignDraftField<T> | undefined {
  if (!incoming) return current;
  if (current?.userEdited || current?.source === "USER_INPUT") return current;
  return incoming;
}

export function markCampaignDraftFieldUserEdited<T>(
  value: T,
): CampaignDraftField<T> {
  return {
    value,
    source: "USER_INPUT",
    status: "CONFIRMED",
    userEdited: true,
    requiresConfirmation: false,
  };
}
