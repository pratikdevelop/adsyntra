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
  if (value === "AI_BLUEPRINT") return "AI_DRAFT";
  if (value === "SYSTEM_DEFAULT" || value === "PROVIDER_REGISTRY") return "DEFAULT";
  if (value === "NONE") return fallback;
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

function locationSuggestionLabels(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [];
  const labels = values.flatMap((entry) => {
    if (typeof entry === "string") return entry.trim() ? [entry.trim()] : [];
    if (!isRecord(entry)) return [];
    const name = nonEmptyString(entry.name);
    if (!name) return [];
    const countryCode = nonEmptyString(entry.countryCode)?.toUpperCase();
    return [countryCode ? `${name}, ${countryCode}` : name];
  });
  return [...new Map(labels.map((label) => [label.toLocaleLowerCase(), label])).values()];
}

function namedSuggestions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (typeof entry === "string") return entry.trim() ? [entry.trim()] : [];
    if (isRecord(entry)) {
      const name = nonEmptyString(entry.name);
      return name ? [name] : [];
    }
    return [];
  });
}

function uniqueTextValues(values: unknown[]): string[] {
  const seen = new Set<string>();
  return values.flatMap((value) => {
    const text = nonEmptyString(value);
    if (!text) return [];
    const key = text.toLocaleLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [text];
  });
}

function websiteOwnedLandingPage(candidate: unknown, websiteUrl: unknown): string | undefined {
  const rawCandidate = nonEmptyString(candidate);
  const rawWebsite = nonEmptyString(websiteUrl);
  if (!rawCandidate || !rawWebsite) return undefined;

  try {
    const base = new URL(rawWebsite);
    const landing = new URL(rawCandidate, base);
    if (
      base.protocol !== "https:" ||
      landing.protocol !== "https:" ||
      base.username || base.password ||
      landing.username || landing.password ||
      landing.port
    ) return undefined;

    const normalizeHost = (host: string) => {
      const normalized = host.toLowerCase();
      return normalized.startsWith("www.") ? normalized.slice(4) : normalized;
    };
    const baseHost = normalizeHost(base.hostname);
    const landingHost = normalizeHost(landing.hostname);
    if (landingHost !== baseHost && !landingHost.endsWith("." + baseHost)) return undefined;
    landing.hash = "";
    return landing.toString();
  } catch {
    return undefined;
  }
}

export interface WebsiteCampaignPrefill {
  businessDescription?: string;
  productOrService?: string;
  targetCustomer?: string;
  differentiator?: string;
  landingPageUrl?: string;
  creativePromptContext?: string;
}

/**
 * Extract website-backed context from the saved, reviewed AI blueprint.
 * Provider destinations use a researched product URL only when it belongs to
 * the same HTTPS website. All business/audience values stay reviewable.
 */
export function resolveWebsiteCampaignPrefill(blueprintValue: unknown): WebsiteCampaignPrefill {
  const blueprint = isRecord(blueprintValue) ? blueprintValue as UnknownRecord : {};
  const business = isRecord(blueprint.businessProfile) ? blueprint.businessProfile : {};
  const strategy = isRecord(blueprint.strategy) ? blueprint.strategy : {};
  const messaging = isRecord(blueprint.messaging) ? blueprint.messaging : {};
  const websiteUrl = nonEmptyString(business.websiteUrl);
  const offerings = Array.isArray(business.offerings)
    ? business.offerings.filter(isRecord)
    : [];

  const productLines = offerings.slice(0, 3).flatMap((offering) => {
    const name = nonEmptyString(offering.name);
    const summary = nonEmptyString(offering.summary);
    if (!name && !summary) return [];
    return [name && summary ? name + " — " + summary : name ?? summary!];
  });
  const productOrService = productLines.join("; ").slice(0, 900) || undefined;

  const audiences = Array.isArray(strategy.audiences)
    ? strategy.audiences.filter(isRecord).slice(0, 3)
    : [];
  const audienceLines = audiences.flatMap((audience) => {
    const name = nonEmptyString(audience.name);
    const description = nonEmptyString(audience.description);
    if (!name && !description) return [];
    return [name && description ? name + " — " + description : name ?? description!];
  });
  const targetCustomer = audienceLines.join("; ").slice(0, 900) || undefined;

  const differentiator = uniqueTextValues([
    business.valueProposition,
    ...(Array.isArray(business.differentiators) ? business.differentiators : []),
  ]).slice(0, 4).join("; ").slice(0, 900) || undefined;

  const customerProblems = uniqueTextValues(
    Array.isArray(business.customerProblems) ? business.customerProblems : [],
  ).slice(0, 3);
  const firstOfferingWithLandingPage = offerings.find((offering) =>
    websiteOwnedLandingPage(offering.landingPageUrl, websiteUrl),
  );
  const landingPageUrl = firstOfferingWithLandingPage
    ? websiteOwnedLandingPage(firstOfferingWithLandingPage.landingPageUrl, websiteUrl)
    : undefined;

  const businessDescription = uniqueTextValues([
    business.businessDescription,
    business.description,
    business.valueProposition,
    ...offerings.slice(0, 2).map((offering) => offering.summary),
  ]).slice(0, 3).join(" ").slice(0, 900) || undefined;

  const angles = uniqueTextValues(Array.isArray(messaging.angles) ? messaging.angles : []).slice(0, 2);
  const creativePromptContext = [
    productOrService ? "Website offerings: " + productOrService : "",
    targetCustomer ? "Suggested target customer: " + targetCustomer : "",
    differentiator ? "Website-backed value proposition and differentiators: " + differentiator : "",
    customerProblems.length ? "Customer needs evidenced by the business context: " + customerProblems.join("; ") : "",
    angles.length ? "Suggested message angles: " + angles.join("; ") : "",
  ].filter(Boolean).join("\\n").slice(0, 1600) || undefined;

  return {
    ...(businessDescription ? { businessDescription } : {}),
    ...(productOrService ? { productOrService } : {}),
    ...(targetCustomer ? { targetCustomer } : {}),
    ...(differentiator ? { differentiator } : {}),
    ...(landingPageUrl ? { landingPageUrl } : {}),
    ...(creativePromptContext ? { creativePromptContext } : {}),
  };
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
  const targeting = isRecord(blueprint.targeting) ? blueprint.targeting : {};
  const messaging = isRecord(blueprint.messaging) ? blueprint.messaging : {};
  const websitePrefill = resolveWebsiteCampaignPrefill(blueprint);
  const businessFields: Array<[string, unknown]> = [
    ["businessName", business.businessName],
    ["websiteUrl", business.websiteUrl],
    ["businessDescription", websitePrefill.businessDescription ?? business.businessDescription ?? business.description ?? business.valueProposition],
  ];
  for (const [key, value] of businessFields) {
    addField(fields, key, value, "BUSINESS_PROFILE", "ADDED_TO_DRAFT");
  }
  addField(fields, "productOrService", websitePrefill.productOrService, "AI_DRAFT", "SUGGESTED", true);
  addField(fields, "targetCustomer", websitePrefill.targetCustomer, "AI_DRAFT", "SUGGESTED", true);
  addField(fields, "differentiator", websitePrefill.differentiator, "AI_DRAFT", "SUGGESTED", true);
  addField(fields, "websiteLandingPageUrl", websitePrefill.landingPageUrl, "AI_DRAFT", "SUGGESTED", true);
  addField(fields, "creativePromptContext", websitePrefill.creativePromptContext, "AI_DRAFT", "SUGGESTED", true);
  addField(fields, "campaignName", defaults.campaignName, "AI_DRAFT", "SUGGESTED", true);
  addField(fields, "objective", strategy.primaryGoal, "AI_DRAFT", "NEEDS_CONFIRMATION", true);

  const includedLocations = locationSuggestionLabels(targeting.includedLocations);
  const excludedLocations = locationSuggestionLabels(targeting.excludedLocations);
  addSuggestedList(fields, "targeting.includedLocations", includedLocations, "AI_DRAFT");
  addSuggestedList(fields, "targeting.excludedLocations", excludedLocations, "AI_DRAFT");
  addSuggestedList(fields, "targeting.locationSuggestions", includedLocations, "AI_DRAFT");
  addSuggestedList(fields, "targeting.audienceSuggestions", [
    ...namedSuggestions(targeting.audienceThemes), ...namedSuggestions(strategy.audiences),
  ], "AI_DRAFT");
  addSuggestedList(fields, "targeting.keywordSuggestions", [
    ...namedSuggestions(targeting.keywordThemes), ...namedSuggestions(strategy.keywordThemes),
  ], "AI_DRAFT");
  addSuggestedList(fields, "targeting.negativeKeywordSuggestions", namedSuggestions(strategy.negativeKeywordThemes), "AI_DRAFT");
  addSuggestedList(fields, "targeting.languageSuggestions", namedSuggestions(targeting.languageCodes), "AI_DRAFT");
  addSuggestedList(fields, "creative.headlines", namedSuggestions(messaging.headlines), "AI_DRAFT");
  addSuggestedList(fields, "creative.longHeadlines", namedSuggestions(messaging.longHeadlines), "AI_DRAFT");
  addSuggestedList(fields, "creative.primaryTexts", namedSuggestions(messaging.primaryTexts), "AI_DRAFT");
  addSuggestedList(fields, "creative.descriptions", namedSuggestions(messaging.descriptions), "AI_DRAFT");
  addSuggestedList(fields, "creative.callToActionSuggestions", namedSuggestions(messaging.callToActionSuggestions), "AI_DRAFT");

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
