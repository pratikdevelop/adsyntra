import { isIP } from "node:net";
import { AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA, type JsonSchemaNode } from "./ai-campaign-setup.schema.js";
import {
  AI_CAMPAIGN_SETUP_GOALS,
  AI_CAMPAIGN_SETUP_PROVIDERS,
  type AiCampaignBlueprint,
  type AiCampaignBlueprintValidationContext,
  type AiCampaignSetupEvidenceSource,
  type AiCampaignSetupIntake,
  type AiCampaignSetupValidationIssue,
} from "./ai-campaign-setup.types.js";

const MAX_SCHEMA_ISSUES = 100;
const ALLOWED_INTAKE_KEYS = ["businessName", "websiteUrl", "industry", "primaryGoal", "selectedProviders"] as const;

export class AiCampaignSetupValidationError extends Error {
  readonly issues: AiCampaignSetupValidationIssue[];

  constructor(message: string, issues: AiCampaignSetupValidationIssue[] = []) {
    super(message);
    this.name = "AiCampaignSetupValidationError";
    this.issues = issues;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertOnlyKeys(value: Record<string, unknown>, allowed: readonly string[], section: string): void {
  const unknownKey = Object.keys(value).find((key) => !allowed.includes(key));
  if (unknownKey) {
    throw new AiCampaignSetupValidationError(`Unsupported ${section} field: ${unknownKey}.`);
  }
}

function normalizeWebsiteUrl(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > 2048) {
    throw new AiCampaignSetupValidationError("websiteUrl must be a valid HTTP or HTTPS URL no longer than 2048 characters.");
  }

  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new AiCampaignSetupValidationError("Enter a complete website URL, such as https://yourbusiness.com.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new AiCampaignSetupValidationError("Only HTTP and HTTPS website URLs are supported.");
  }
  if (url.username || url.password) {
    throw new AiCampaignSetupValidationError("Website URLs must not contain embedded usernames or passwords.");
  }
  if (url.port && !["80", "443"].includes(url.port)) {
    throw new AiCampaignSetupValidationError("Website URLs using custom ports are not supported.");
  }

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const ipVersion = isIP(hostname);
  const isLocalHostname = hostname === "localhost" || hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") || hostname.endsWith(".internal") || hostname.endsWith(".home") || hostname.endsWith(".lan");
  const isPrivateIPv4 = ipVersion === 4 && (() => {
    const octets = hostname.split(".").map(Number);
    const a = octets[0];
    const b = octets[1];
    const c = octets[2];
    return a !== undefined && b !== undefined && c !== undefined && (
      a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || (b === 0 && c === 0) || (b === 0 && c === 2) || (b === 88 && c === 99))) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113) ||
      a >= 224
    );
  })();
  const isPrivateIPv6 = ipVersion === 6 && (
    hostname === "::" || hostname === "::1" || hostname.startsWith("fc") ||
    hostname.startsWith("fd") || hostname.startsWith("fe8") || hostname.startsWith("fe9") ||
    hostname.startsWith("fea") || hostname.startsWith("feb") || hostname.startsWith("ff") ||
    hostname.startsWith("2001:db8:") || hostname.startsWith("::ffff:")
  );

  if (isLocalHostname || isPrivateIPv4 || isPrivateIPv6) {
    throw new AiCampaignSetupValidationError("Private, local and loopback website addresses cannot be researched.");
  }

  url.hash = "";
  return url.toString();
}

export function validateAiCampaignSetupIntake(value: unknown): AiCampaignSetupIntake {
  if (!isRecord(value)) {
    throw new AiCampaignSetupValidationError("Request body must be a JSON object.");
  }
  assertOnlyKeys(value, ALLOWED_INTAKE_KEYS, "intake");

  const businessName = typeof value.businessName === "string" ? value.businessName.trim() : "";
  if (businessName.length < 2 || businessName.length > 120) {
    throw new AiCampaignSetupValidationError("businessName must contain between 2 and 120 characters.");
  }

  const industry = typeof value.industry === "string" ? value.industry.trim() : "";
  if (industry.length < 2 || industry.length > 80) {
    throw new AiCampaignSetupValidationError("industry must contain between 2 and 80 characters. Use 'Not sure' when unknown.");
  }

  let primaryGoal: AiCampaignSetupIntake["primaryGoal"];
  if (value.primaryGoal !== undefined) {
    if (typeof value.primaryGoal !== "string" || !AI_CAMPAIGN_SETUP_GOALS.includes(value.primaryGoal as (typeof AI_CAMPAIGN_SETUP_GOALS)[number])) {
      throw new AiCampaignSetupValidationError(`primaryGoal must be one of: ${AI_CAMPAIGN_SETUP_GOALS.join(", ")}.`);
    }
    primaryGoal = value.primaryGoal as AiCampaignSetupIntake["primaryGoal"];
  }

  const websiteUrl = normalizeWebsiteUrl(value.websiteUrl);
  let selectedProviders: AiCampaignSetupIntake["selectedProviders"];
  if (value.selectedProviders !== undefined) {
    if (!Array.isArray(value.selectedProviders) || value.selectedProviders.length < 1 || value.selectedProviders.length > 2) {
      throw new AiCampaignSetupValidationError("selectedProviders must contain one or two provider values.");
    }
    if (value.selectedProviders.some((provider) => typeof provider !== "string" || !AI_CAMPAIGN_SETUP_PROVIDERS.includes(provider as (typeof AI_CAMPAIGN_SETUP_PROVIDERS)[number]))) {
      throw new AiCampaignSetupValidationError("selectedProviders can contain only googleAds and metaAds.");
    }
    if (new Set(value.selectedProviders).size !== value.selectedProviders.length) {
      throw new AiCampaignSetupValidationError("selectedProviders must not contain duplicates.");
    }
    selectedProviders = value.selectedProviders as AiCampaignSetupIntake["selectedProviders"];
  }

  return {
    businessName,
    websiteUrl,
    industry,
    ...(primaryGoal ? { primaryGoal } : {}),
    ...(selectedProviders ? { selectedProviders } : {}),
  };
}

function actualJsonTypes(value: unknown): string[] {
  if (value === null) return ["null"];
  if (Array.isArray(value)) return ["array"];
  if (typeof value === "number") return Number.isInteger(value) ? ["integer", "number"] : ["number"];
  if (typeof value === "object") return ["object"];
  return [typeof value];
}

function validateSchemaNode(value: unknown, schema: JsonSchemaNode, path: string, issues: AiCampaignSetupValidationIssue[]): void {
  if (issues.length >= MAX_SCHEMA_ISSUES) return;

  if (schema.type) {
    const allowedTypes = Array.isArray(schema.type) ? schema.type : [schema.type];
    const actualTypes = actualJsonTypes(value);
    if (!allowedTypes.some((type) => actualTypes.includes(type))) {
      issues.push({ path, message: `Expected ${allowedTypes.join(" or ")}.` });
      return;
    }
  }

  if (schema.enum && !schema.enum.some((candidate) => candidate === value)) {
    issues.push({ path, message: `Value must be one of: ${schema.enum.map(String).join(", ")}.` });
    return;
  }

  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) {
      issues.push({ path, message: `Value must be greater than or equal to ${schema.minimum}.` });
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      issues.push({ path, message: `Value must be less than or equal to ${schema.maximum}.` });
    }
  }

  if (Array.isArray(value)) {
    if (schema.items) {
      value.forEach((item, index) => validateSchemaNode(item, schema.items as JsonSchemaNode, `${path}[${index}]`, issues));
    }
    return;
  }

  if (!isRecord(value) || !schema.properties) return;

  for (const requiredKey of schema.required ?? []) {
    if (!(requiredKey in value)) {
      issues.push({ path: `${path}.${requiredKey}`, message: "Required field is missing." });
    }
  }

  if (schema.additionalProperties === false) {
    for (const key of Object.keys(value)) {
      if (!(key in schema.properties)) {
        issues.push({ path: `${path}.${key}`, message: "Additional properties are not allowed." });
      }
    }
  }

  for (const [key, childSchema] of Object.entries(schema.properties)) {
    if (key in value) {
      validateSchemaNode(value[key], childSchema, `${path}.${key}`, issues);
    }
  }
}

function collectEvidenceReferences(value: unknown, path = "$", refs: Array<{ id: string; path: string }> = []): Array<{ id: string; path: string }> {
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectEvidenceReferences(item, `${path}[${index}]`, refs));
    return refs;
  }
  if (!isRecord(value)) return refs;

  for (const [key, child] of Object.entries(value)) {
    if ((key === "evidenceIds" || key.endsWith("EvidenceIds")) && Array.isArray(child)) {
      child.forEach((id, index) => {
        if (typeof id === "string") refs.push({ id, path: `${path}.${key}[${index}]` });
      });
    } else {
      collectEvidenceReferences(child, `${path}.${key}`, refs);
    }
  }
  return refs;
}

function normalizedUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return value;
  }
}

function addUniqueString(values: string[], value: string): void {
  if (!values.includes(value)) values.push(value);
}

function normalizedLocationName(value: string): string {
  return value.normalize("NFKC").trim().toLocaleLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}

function normalizeTrustedBusinessProfile(
  blueprint: AiCampaignBlueprint,
  context: AiCampaignBlueprintValidationContext,
): void {
  const trusted = context.trustedBusinessProfile;
  if (!trusted || context.refinementEvidence) return;

  blueprint.businessProfile.businessModel = trusted.businessModel;
  const profileEvidenceId = context.trustedEvidenceSources.find((source) => source.kind === "USER_INPUT")?.id;
  blueprint.businessProfile.serviceArea = {
    mode: trusted.businessModel,
    locations: trusted.serviceAreas.map((name) => ({
      name,
      countryCode: null,
      evidenceIds: profileEvidenceId ? [profileEvidenceId] : [],
    })),
    remoteAvailable: trusted.onlineWorkflow ||
      trusted.businessModel === "ONLINE_ONLY" ||
      trusted.businessModel === "HYBRID",
    evidenceIds: profileEvidenceId ? [profileEvidenceId] : [],
  };
}

function normalizeTargetingLocations(
  blueprint: AiCampaignBlueprint,
  context: AiCampaignBlueprintValidationContext,
  issues: AiCampaignSetupValidationIssue[],
): void {
  const targetingContext = context.targetingContext;
  if (!targetingContext) return;

  const selectedLocations = [...new Set(targetingContext.selectedLocations.map((name) => name.trim()).filter(Boolean))];
  const selectedByNormalizedName = new Map(
    selectedLocations.map((name) => [normalizedLocationName(name), name]),
  );
  const activeIds = new Set(context.refinementEvidence?.activeEvidenceSourceIds ?? []);
  const profileSource = context.trustedEvidenceSources.find((source) =>
    source.kind === "USER_INPUT" &&
    (!context.refinementEvidence || activeIds.has(source.id)),
  );
  // Operational service areas may seed suggestions only when no explicit
  // campaign target locations have been selected. They never become confirmed
  // geographic targeting without a separate advertiser confirmation.
  const serviceAreaSuggestions = selectedLocations.length === 0
    ? [...new Map((context.trustedBusinessProfile?.serviceAreas ?? [])
      .map((name) => name.trim())
      .filter(Boolean)
      .map((name) => [normalizedLocationName(name), name] as const))]
      .map(([, name]) => name)
      .slice(0, 10)
    : [];
  const serviceAreaByNormalizedName = new Map(
    serviceAreaSuggestions.map((name) => [normalizedLocationName(name), name]),
  );
  const lookupResults = targetingContext.locationLookupResults;
  const serverCreatedIds = new Set(targetingContext.serverCreatedEvidenceSourceIds ?? []);
  const resolvedLookup = (name: string) => {
    const normalized = normalizedLocationName(name);
    const matches = lookupResults.filter((item) =>
      normalizedLocationName(item.query) === normalized &&
      normalizedLocationName(item.name) === normalized,
    );
    const canonicalPlaces = new Map(
      matches.map((item) => [
        `${normalizedLocationName(item.name)}:${item.countryCode?.toUpperCase() ?? ""}:${normalizedLocationName(item.region ?? "")}`,
        item,
      ]),
    );
    return {
      matches,
      places: [...canonicalPlaces.values()],
    };
  };

  const included: AiCampaignBlueprint["targeting"]["includedLocations"] = [];
  const discardedRefinementLocations: string[] = [];
  for (const [index, proposed] of blueprint.targeting.includedLocations.entries()) {
    const normalizedName = normalizedLocationName(proposed.name);
    const selectedName = selectedByNormalizedName.get(normalizedName);
    if (selectedName) {
      if (!profileSource) {
        issues.push({
          path: `$.targeting.includedLocations[${index}].name`,
          message: "Current user-provided location evidence is unavailable. Refresh the Business Profile context before refining geographic targeting.",
        });
        continue;
      }
      const lookup = resolvedLookup(selectedName);
      if (lookup.places.length > 1) {
        issues.push({
          path: `$.targeting.includedLocations[${index}].name`,
          message: `The selected location '${selectedName}' matches multiple geographic resources. Clarify its country or region before continuing.`,
        });
        continue;
      }
      const lookupMatch = lookup.places[0];
      included.push({
        ...proposed,
        name: selectedName,
        countryCode: lookupMatch?.countryCode ?? null,
        evidenceIds: [
          ...new Set([
            profileSource.id,
            ...(lookupMatch && serverCreatedIds.has(lookupMatch.evidenceSourceId)
              ? [lookupMatch.evidenceSourceId]
              : []),
          ]),
        ],
      });
      continue;
    }

    const serviceAreaName = serviceAreaByNormalizedName.get(normalizedName);
    if (serviceAreaName) {
      if (!profileSource) {
        issues.push({
          path: `$.targeting.includedLocations[${index}].name`,
          message: "Current user-provided service-area evidence is unavailable. Refresh the Business Profile context before suggesting these locations.",
        });
        continue;
      }
      included.push({
        ...proposed,
        name: serviceAreaName,
        countryCode: null,
        evidenceIds: [profileSource.id],
      });
      continue;
    }

    if (!targetingContext.expansionRequested) {
      if (context.refinementEvidence?.section === "targeting") {
        discardedRefinementLocations.push(proposed.name);
        continue;
      }
      issues.push({
        path: `$.targeting.includedLocations[${index}].name`,
        message: `The proposed location '${proposed.name}' was not explicitly selected or provided as a service area in the current Business Profile. Request market expansion and resolve the location before adding it.`,
      });
      continue;
    }

    const lookup = resolvedLookup(proposed.name);
    if (lookup.places.length !== 1) {
      issues.push({
        path: `$.targeting.includedLocations[${index}].name`,
        message: lookup.places.length > 1
          ? `The proposed location '${proposed.name}' is ambiguous in geographic lookup results. Clarify its country or region.`
          : `The proposed location '${proposed.name}' was not verified by a provider geographic lookup. Select a valid location or clarify the requested market.`,
      });
      continue;
    }

    const location = lookup.places[0]!;
    if (!serverCreatedIds.has(location.evidenceSourceId)) {
      issues.push({
        path: `$.targeting.includedLocations[${index}].name`,
        message: `The geographic lookup evidence for '${proposed.name}' was not created by AdSyntra.`,
      });
      continue;
    }
    included.push({
      ...proposed,
      name: location.name,
      countryCode: location.countryCode,
      evidenceIds: [location.evidenceSourceId],
    });
  }
  if (discardedRefinementLocations.length) {
    const discardedNames = [...new Set(discardedRefinementLocations)];
    addUniqueString(
      blueprint.targeting.notes,
      `Unselected markets proposed by AI were not added: ${discardedNames.join(", ")}. Explicitly request market expansion to add other locations.`,
    );
    addUniqueString(
      blueprint.review.warnings,
      `Unselected markets proposed by AI were not added: ${discardedNames.join(", ")}. Explicitly request market expansion to add other locations.`,
    );
  }

  for (const [index, proposed] of blueprint.targeting.excludedLocations.entries()) {
    const normalizedName = normalizedLocationName(proposed.name);
    const selectedName = selectedByNormalizedName.get(normalizedName);
    if (selectedName) {
      issues.push({
        path: `$.targeting.excludedLocations[${index}].name`,
        message: `The selected target '${selectedName}' cannot be changed into an exclusion without explicit exclusion context.`,
      });
      continue;
    }
    issues.push({
      path: `$.targeting.excludedLocations[${index}].name`,
      message: `The excluded location '${proposed.name}' is not present in explicit user-provided exclusion context.`,
    });
  }

  for (const name of selectedLocations) {
    if (included.some((item) => normalizedLocationName(item.name) === normalizedLocationName(name))) continue;
    if (!profileSource) {
      issues.push({
        path: "$.targeting.includedLocations",
        message: "Current user-provided location evidence is unavailable. Refresh the Business Profile context before refining geographic targeting.",
      });
      continue;
    }
    included.push({
      name,
      countryCode: null,
      evidenceIds: [profileSource.id],
    });
  }
  // On initial generation, seed the draft with saved service areas even if
  // the model omitted them. This is a suggestion-only convenience, not targeting.
  if (!context.refinementEvidence && profileSource) {
    for (const name of serviceAreaSuggestions) {
      if (included.some((item) => normalizedLocationName(item.name) === normalizedLocationName(name))) continue;
      included.push({
        name,
        countryCode: null,
        evidenceIds: [profileSource.id],
      });
    }
  }
  blueprint.targeting.includedLocations = included;

  const suggestedServiceAreas = included
    .filter((item) => serviceAreaByNormalizedName.has(normalizedLocationName(item.name)))
    .map((item) => item.name);
  if (suggestedServiceAreas.length) {
    addUniqueString(
      blueprint.targeting.notes,
      `Business Profile service areas are unconfirmed location suggestions only: ${[...new Set(suggestedServiceAreas)].join(", ")}. Review and resolve exact provider locations before campaign creation.`,
    );
    addUniqueString(
      blueprint.review.warnings,
      "Business Profile service areas are suggestions only and are not applied to provider targeting until the advertiser confirms them.",
    );
  }

  const hasExpansionSuggestions = included.some((item) =>
    !selectedByNormalizedName.has(normalizedLocationName(item.name)),
  );
  if (hasExpansionSuggestions) {
    blueprint.targeting.geoStatus = "SUGGESTED_REQUIRES_CONFIRMATION";
    blueprint.targeting.requiresUserConfirmation = true;
  } else if (selectedLocations.length > 0) {
    blueprint.targeting.geoStatus = "CONFIRMED_FROM_EVIDENCE";
    blueprint.targeting.requiresUserConfirmation = false;
  } else {
    blueprint.targeting.geoStatus = "UNKNOWN";
    blueprint.targeting.requiresUserConfirmation = true;
  }
}

/**
 * Geography confirmation is a server-owned safety invariant, not an LLM decision.
 * Unknown geography becomes a blocking review question; unconfirmed proposals
 * require advertiser confirmation while profile-selected locations stay confirmed.
 */
function normalizeGeographicReviewRequirements(blueprint: AiCampaignBlueprint): void {
  const { targeting, review } = blueprint;
  const hasProposedLocations =
    targeting.includedLocations.length > 0 || targeting.excludedLocations.length > 0;
  const geoQuestionFields = new Set([
    "targeting.includedLocations",
    "targeting.excludedLocations",
  ]);
  const hadGeoBlockingQuestion = review.blockingQuestions.some((question) =>
    geoQuestionFields.has(question.fieldPath) && question.blocking,
  );
  review.blockingQuestions = review.blockingQuestions.filter((question) =>
    !geoQuestionFields.has(question.fieldPath),
  );
  const geoWarnings = new Set([
    "Geographic locations are unconfirmed; they remain suggestions only until the advertiser reviews them.",
    "AI-suggested geographic targeting is not applied to the provider account until the advertiser confirms it.",
    "Geographic targeting is unknown and must be supplied by the advertiser.",
  ]);
  review.warnings = [...new Set(review.warnings.filter((warning) => {
    if (geoWarnings.has(warning)) return false;
    if (!/(?:geo(?:graphic)?|locations?|markets?)/i.test(warning)) return true;
    const describesUnknown = /\bunknown\b|\bunconfirmed\b|\bnot confirmed\b/i.test(warning);
    const describesSuggestion = /\bsuggest(?:ed|ion|ions)\b/i.test(warning);
    if (targeting.geoStatus === "UNKNOWN") return !describesSuggestion;
    if (targeting.geoStatus === "SUGGESTED_REQUIRES_CONFIRMATION") {
      return !describesUnknown;
    }
    return !describesUnknown && !describesSuggestion;
  }))];

  if (targeting.geoStatus === "UNKNOWN" && hasProposedLocations) {
    targeting.geoStatus = "SUGGESTED_REQUIRES_CONFIRMATION";
    addUniqueString(
      targeting.notes,
      "Location suggestions are unconfirmed. Review and explicitly approve or edit them before campaign creation.",
    );
    addUniqueString(
      review.warnings,
      "Geographic locations are unconfirmed; they remain suggestions only until the advertiser reviews them.",
    );
  }

  const confirmationRequired = targeting.geoStatus !== "CONFIRMED_FROM_EVIDENCE";

  if (confirmationRequired) {
    targeting.requiresUserConfirmation = true;
    addUniqueString(review.requiredConfirmations, "GEO_TARGETING");
  } else {
    review.requiredConfirmations = review.requiredConfirmations.filter((item) => item !== "GEO_TARGETING");
  }
  review.requiredConfirmations = [...new Set(review.requiredConfirmations)];

  if (targeting.geoStatus === "SUGGESTED_REQUIRES_CONFIRMATION") {
    addUniqueString(
      review.warnings,
      "Geographic locations are unconfirmed; they remain suggestions only until the advertiser reviews them.",
    );
    addUniqueString(
      targeting.notes,
      "Suggested geographic targeting must be reviewed and explicitly approved before campaign creation.",
    );
    addUniqueString(
      review.warnings,
      "AI-suggested geographic targeting is not applied to the provider account until the advertiser confirms it.",
    );
  }

  if (targeting.geoStatus === "UNKNOWN") {
    const questionField = "targeting.includedLocations";
    if (!review.blockingQuestions.some((question) => question.fieldPath === questionField)) {
      review.blockingQuestions.push({
        fieldPath: questionField,
        question: "Which countries, regions or cities should this campaign target?",
        reason: "AdSyntra has no confirmed campaign target locations. Business address and service areas are not automatically campaign targeting.",
        blocking: true,
      });
    }
    addUniqueString(
      targeting.notes,
      "No campaign target locations are confirmed. Supply and confirm the intended geographic targeting.",
    );
    addUniqueString(
      review.warnings,
      "Geographic targeting is unknown and must be supplied by the advertiser.",
    );
    if (review.readiness === "READY_FOR_REVIEW") {
      review.readiness = "NEEDS_USER_INPUT";
    }
  }

  if (blueprint.research.status === "UNAVAILABLE" &&
      review.readiness === "READY_FOR_REVIEW") {
    review.readiness = "NEEDS_USER_INPUT";
    addUniqueString(
      review.warnings,
      "Public website research was unavailable; review the advertiser-supplied business details before proceeding.",
    );
    if (!review.blockingQuestions.some((question) => question.fieldPath === "research.status")) {
      review.blockingQuestions.push({
        fieldPath: "research.status",
        question: "Please review and confirm the business offerings and campaign destination.",
        reason: "Website research was unavailable, so the relevant business and destination details need advertiser confirmation.",
        blocking: true,
      });
    }
  }

  if (review.blockingQuestions.some((question) => question.blocking) &&
      review.readiness === "READY_FOR_REVIEW") {
    review.readiness = "NEEDS_USER_INPUT";
  }
  if (
    hadGeoBlockingQuestion &&
    !review.blockingQuestions.some((question) => question.blocking) &&
    review.readiness === "NEEDS_USER_INPUT" &&
    blueprint.research.status !== "UNAVAILABLE"
  ) {
    review.readiness = "READY_FOR_REVIEW";
  }

  // These are duplicate status fields. Keep the public status synchronized
  // with the normalized review readiness instead of rejecting an otherwise
  // safe draft because the model returned inconsistent copies.
  blueprint.status = review.readiness;
}

export function upgradeAiCampaignBlueprint(value: unknown): AiCampaignBlueprint {
  if (!isRecord(value)) {
    throw new AiCampaignSetupValidationError("A saved AI campaign blueprint must be an object.");
  }
  const blueprint = structuredClone(value) as unknown as AiCampaignBlueprint;
  blueprint.schemaVersion = "1.2.0";
  const strategy = blueprint.strategy as AiCampaignBlueprint["strategy"] & { primaryGoalRationale?: string; primaryGoalEvidenceIds?: string[] };
  if (typeof strategy.primaryGoalRationale !== "string" || !strategy.primaryGoalRationale.trim()) {
    strategy.primaryGoalRationale = "This saved draft predates evidence-linked objective explanations. Review the existing objective against the current business goals before use.";
  }
  if (!Array.isArray(strategy.primaryGoalEvidenceIds)) strategy.primaryGoalEvidenceIds = [];
  const messaging = blueprint.messaging as AiCampaignBlueprint["messaging"] & { longHeadlines?: string[] };
  messaging.longHeadlines = Array.isArray(messaging.longHeadlines) ? messaging.longHeadlines : [];

  if (!blueprint.planningForecast) {
    const createEstimate = (provider: "googleAds" | "metaAds") => {
      const recommendation = blueprint.providerRecommendations[provider];
      const googleSearch = provider === "googleAds"
        && recommendation.recommended
        && recommendation.campaignType === "SEARCH";
      const status = googleSearch
        ? "NOT_AVAILABLE_FOR_CAMPAIGN_TYPE" as const
        : recommendation.recommended
          ? "INSUFFICIENT_INPUT" as const
          : "NOT_RECOMMENDED" as const;
      return {
        status,
        budgetSharePercent: 0,
        impressions: { minimum: null, maximum: null },
        reach: { minimum: null, maximum: null },
        frequency: { minimum: null, maximum: null },
        confidence: 0,
        assumptions: [],
        limitations: [
          "This saved draft predates AI planning estimates. Regenerate the draft to create a contextual reach/frequency scenario; no estimate was invented during migration.",
        ],
      };
    };
    blueprint.planningForecast = {
      periodDays: 30,
      monthlyBudgetAmount: null,
      currencyCode: null,
      providerEstimates: {
        googleAds: createEstimate("googleAds"),
        metaAds: createEstimate("metaAds"),
      },
    };
  }
  return blueprint;
}

export function validateAiCampaignBlueprint(
  value: unknown,
  context: AiCampaignBlueprintValidationContext,
): AiCampaignBlueprint {
  const schemaIssues: AiCampaignSetupValidationIssue[] = [];
  validateSchemaNode(value, AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA as JsonSchemaNode, "$", schemaIssues);
  if (schemaIssues.length) {
    throw new AiCampaignSetupValidationError("AI campaign blueprint does not match schema version 1.2.0.", schemaIssues);
  }
  if (!isRecord(value)) {
    throw new AiCampaignSetupValidationError("AI campaign blueprint must be an object.");
  }

  const blueprint = structuredClone(value) as unknown as AiCampaignBlueprint;
  const businessIssues: AiCampaignSetupValidationIssue[] = [];
  normalizeTrustedBusinessProfile(blueprint, context);
  normalizeGeographicReviewRequirements(blueprint);

  if (blueprint.businessProfile.businessName.trim() !== context.intake.businessName) {
    businessIssues.push({ path: "$.businessProfile.businessName", message: "The AI output must preserve the business name supplied by the user." });
  }
  if (normalizedUrl(blueprint.businessProfile.websiteUrl) !== normalizedUrl(context.intake.websiteUrl)) {
    businessIssues.push({ path: "$.businessProfile.websiteUrl", message: "The AI output must preserve the website URL supplied by the user, or null when no website was supplied." });
  }
  const legacyObjectiveWithoutEvidence = blueprint.strategy.primaryGoalEvidenceIds.length === 0
    && blueprint.strategy.primaryGoalRationale.startsWith("This saved draft predates evidence-linked objective explanations.");
  if (context.intake.primaryGoal) {
    if (blueprint.strategy.primaryGoal !== context.intake.primaryGoal) {
      businessIssues.push({ path: "$.strategy.primaryGoal", message: "The AI output must preserve the explicitly selected campaign goal." });
    }
    if (!blueprint.strategy.primaryGoalRationale.trim()) {
      businessIssues.push({ path: "$.strategy.primaryGoalRationale", message: "Explain that the advertiser-selected objective was preserved." });
    }
    if (blueprint.strategy.primaryGoalEvidenceIds.length > 0) {
      businessIssues.push({ path: "$.strategy.primaryGoalEvidenceIds", message: "An advertiser-selected objective must not be represented as an AI-inferred recommendation; leave objective evidence IDs empty." });
    }
  } else if (blueprint.strategy.primaryGoal === "UNKNOWN") {
    if (!blueprint.strategy.primaryGoalRationale.trim()) {
      businessIssues.push({ path: "$.strategy.primaryGoalRationale", message: "Explain why the available evidence is insufficient to recommend a business objective." });
    }
  } else if (!legacyObjectiveWithoutEvidence) {
    const rationale = blueprint.strategy.primaryGoalRationale.trim();
    if (rationale.length < 24) {
      businessIssues.push({ path: "$.strategy.primaryGoalRationale", message: "An AI-recommended objective needs a specific, evidence-based explanation." });
    }
    if (!blueprint.strategy.primaryGoalEvidenceIds.length) {
      businessIssues.push({ path: "$.strategy.primaryGoalEvidenceIds", message: "An AI-recommended objective must cite at least one trusted Business Profile or website evidence source." });
    }
  }
  if (blueprint.status !== blueprint.review.readiness) {
    businessIssues.push({ path: "$.review.readiness", message: "Blueprint status and review readiness must agree." });
  }
  if (blueprint.review.readiness === "READY_FOR_REVIEW" && blueprint.review.blockingQuestions.some((question) => question.blocking)) {
    businessIssues.push({ path: "$.review.blockingQuestions", message: "A blueprint with blocking questions cannot be marked ready for review." });
  }
  if (blueprint.research.status === "UNAVAILABLE" && blueprint.review.readiness === "READY_FOR_REVIEW") {
    businessIssues.push({ path: "$.review.readiness", message: "A blueprint with unavailable research cannot be marked ready for review." });
  }

  if (!context.trustedEvidenceSources.length || !context.trustedEvidenceSources.some((source) => source.kind === "USER_INPUT")) {
    businessIssues.push({ path: "$.research.sources", message: "The trusted evidence bundle must include a server-created user intake source." });
  }

  const trustedSourceMap = new Map(context.trustedEvidenceSources.map((source) => [source.id, source]));
  if (!context.intake.primaryGoal && blueprint.strategy.primaryGoal !== "UNKNOWN" && !legacyObjectiveWithoutEvidence) {
    const citedObjectiveSources = blueprint.strategy.primaryGoalEvidenceIds
      .map((id) => trustedSourceMap.get(id))
      .filter((source): source is AiCampaignSetupEvidenceSource => Boolean(source));
    const hasTrustedWebsiteEvidence = citedObjectiveSources.some((source) =>
      source.trustLevel !== "LOW" && (
        source.kind.startsWith("WEBSITE_") || source.kind === "STRUCTURED_DATA" || source.kind === "PUBLIC_SEARCH_RESULT"
      ),
    );
    const hasTrustedProfileEvidence = Boolean(context.hasSubstantiveBusinessContext)
      && citedObjectiveSources.some((source) => source.kind === "USER_INPUT" && source.trustLevel !== "LOW");
    if (!hasTrustedWebsiteEvidence && !hasTrustedProfileEvidence) {
      businessIssues.push({
        path: "$.strategy.primaryGoalEvidenceIds",
        message: "The recommended business objective must be grounded in substantive Business Profile or website evidence with at least medium trust.",
      });
    }
  }
  const modelSourceIds = new Set<string>();
  for (const [index, source] of blueprint.research.sources.entries()) {
    if (modelSourceIds.has(source.id)) {
      businessIssues.push({ path: `$.research.sources[${index}].id`, message: "Research source IDs must be unique." });
      continue;
    }
    modelSourceIds.add(source.id);
    const trustedSource = trustedSourceMap.get(source.id);
    if (!trustedSource) {
      businessIssues.push({ path: `$.research.sources[${index}].id`, message: "Research source was not supplied by AdSyntra's trusted research pipeline." });
      continue;
    }
    if (
      source.kind !== trustedSource.kind ||
      source.url !== trustedSource.url ||
      source.title !== trustedSource.title ||
      source.retrievedAt !== trustedSource.retrievedAt ||
      source.trustLevel !== trustedSource.trustLevel
    ) {
      businessIssues.push({ path: `$.research.sources[${index}]`, message: "Research source metadata must match the source record created by AdSyntra." });
    }
  }
  // A model may legitimately omit a supplied source it did not use.
  // Unknown or modified sources remain rejected above, and the final output
  // replaces model source records with the complete server-trusted evidence set.

  for (const ref of collectEvidenceReferences(blueprint)) {
    if (!trustedSourceMap.has(ref.id)) {
      businessIssues.push({ path: ref.path, message: `Evidence reference '${ref.id}' is not present in the trusted research bundle.` });
    } else if (
      context.refinementEvidence &&
      ref.path.startsWith(`$.${context.refinementEvidence.section}.`) &&
      !context.refinementEvidence.activeEvidenceSourceIds.includes(ref.id) &&
      !context.targetingContext?.serverCreatedEvidenceSourceIds?.includes(ref.id)
    ) {
      businessIssues.push({ path: ref.path, message: `Evidence reference '${ref.id}' is historical or not current for the refined ${context.refinementEvidence.section} section.` });
    }
  }

  normalizeTargetingLocations(blueprint, context, businessIssues);
  normalizeGeographicReviewRequirements(blueprint);

  const activeEvidenceSourceIds = context.refinementEvidence?.activeEvidenceSourceIds;
  const evidenceRelevantToContent = activeEvidenceSourceIds
    ? context.trustedEvidenceSources.filter((source) => activeEvidenceSourceIds.includes(source.id))
    : context.trustedEvidenceSources;
  const hasWebsiteOrExternalResearchEvidence = evidenceRelevantToContent.some((source) =>
    source.kind !== "USER_INPUT",
  );
  const onlyMinimalIntakeEvidence = !hasWebsiteOrExternalResearchEvidence &&
    context.hasSubstantiveBusinessContext !== true;
  if (onlyMinimalIntakeEvidence) {
    if (blueprint.businessProfile.offerings.length > 0 || blueprint.businessProfile.differentiators.length > 0 || blueprint.businessProfile.customerProblems.length > 0) {
      businessIssues.push({ path: "$.businessProfile.offerings", message: "Do not invent products, services, differentiators or customer problems from business name, industry and goal alone." });
    }
    if (!/not established|not available|unknown|insufficient/i.test(blueprint.businessProfile.valueProposition)) {
      businessIssues.push({ path: "$.businessProfile.valueProposition", message: "A value proposition cannot be asserted without supporting business evidence." });
    }
    if (blueprint.providerRecommendations.googleAds.recommended || blueprint.providerRecommendations.metaAds.recommended || blueprint.strategy.recommendedChannels.length > 0) {
      businessIssues.push({ path: "$.providerRecommendations", message: "Do not select provider campaign types from minimal intake alone; request the missing business information first." });
    }
    if (blueprint.messaging.headlines.length || blueprint.messaging.longHeadlines.length || blueprint.messaging.primaryTexts.length || blueprint.messaging.descriptions.length || blueprint.messaging.angles.length || blueprint.messaging.valuePropositions.length) {
      businessIssues.push({ path: "$.messaging", message: "Do not generate business-specific ad claims until products/services and their evidence are available." });
    }
  }

  const { campaignDefaults } = blueprint;
  if (context.userProvidedBudgetMinor === undefined || context.userProvidedBudgetMinor === null) {
    if (campaignDefaults.dailyBudgetMinor !== null || campaignDefaults.budgetStatus === "PROVIDED_BY_USER") {
      businessIssues.push({ path: "$.campaignDefaults.dailyBudgetMinor", message: "The AI must not invent a budget. Keep dailyBudgetMinor null until the user supplies a budget." });
    }
  } else if (campaignDefaults.dailyBudgetMinor !== context.userProvidedBudgetMinor || campaignDefaults.budgetStatus !== "PROVIDED_BY_USER") {
    businessIssues.push({ path: "$.campaignDefaults.dailyBudgetMinor", message: "The AI budget must exactly match the amount entered by the user and be marked PROVIDED_BY_USER." });
  }

  const trustedCurrency = context.trustedCurrencyCode?.trim().toUpperCase() || null;
  const blueprintCurrency = campaignDefaults.currencyCode?.trim().toUpperCase() || null;
  if (blueprintCurrency !== null && blueprintCurrency !== trustedCurrency) {
    businessIssues.push({ path: "$.campaignDefaults.currencyCode", message: "Currency must come from explicit user input or the selected provider account, not an AI guess." });
  }

  if (campaignDefaults.startDate !== null && campaignDefaults.startDate !== (context.userProvidedStartDate ?? null)) {
    businessIssues.push({ path: "$.campaignDefaults.startDate", message: "The AI must not invent a campaign start date." });
  }
  if (campaignDefaults.endDate !== null && campaignDefaults.endDate !== (context.userProvidedEndDate ?? null)) {
    businessIssues.push({ path: "$.campaignDefaults.endDate", message: "The AI must not invent a campaign end date." });
  }

  if (blueprint.targeting.geoStatus === "UNKNOWN" && (blueprint.targeting.includedLocations.length > 0 || blueprint.targeting.excludedLocations.length > 0)) {
    businessIssues.push({ path: "$.targeting.includedLocations", message: "Included and excluded locations must be empty while geoStatus is UNKNOWN." });
  }
  // Geographic confirmation and readiness were normalized by the server above.
  // Unknown geo with concrete locations was downgraded to a proposal requiring review.

  if (context.intake.selectedProviders) {
    const selected = new Set(context.intake.selectedProviders);
    if (blueprint.providerRecommendations.googleAds.recommended && !selected.has("googleAds")) {
      businessIssues.push({ path: "$.providerRecommendations.googleAds.recommended", message: "The AI cannot recommend a provider the user did not select." });
    }
    if (blueprint.providerRecommendations.metaAds.recommended && !selected.has("metaAds")) {
      businessIssues.push({ path: "$.providerRecommendations.metaAds.recommended", message: "The AI cannot recommend a provider the user did not select." });
    }
    if (blueprint.strategy.recommendedChannels.some((channel) => !selected.has(channel.provider))) {
      businessIssues.push({ path: "$.strategy.recommendedChannels", message: "Recommended channels must be limited to providers selected by the user." });
    }
  }

  const forecast = blueprint.planningForecast;
  const trustedPlanningBudget = typeof context.trustedPlanningBudgetAmount === "number"
    && Number.isFinite(context.trustedPlanningBudgetAmount)
    && context.trustedPlanningBudgetAmount > 0
      ? context.trustedPlanningBudgetAmount
      : null;
  const trustedPlanningCurrency = context.trustedPlanningCurrencyCode?.trim().toUpperCase() ?? null;
  const explicitTargetMarkets = [...new Set((context.trustedPlanningTargetMarkets ?? [])
    .map((market) => market.trim())
    .filter(Boolean))];
  const selectedForecastProviders = new Set(
    context.intake.selectedProviders ?? blueprint.strategy.recommendedChannels.map((channel) => channel.provider),
  );

  forecast.periodDays = 30;
  forecast.monthlyBudgetAmount = trustedPlanningBudget;
  forecast.currencyCode = /^[A-Z]{3}$/.test(trustedPlanningCurrency ?? "")
    ? trustedPlanningCurrency
    : null;
  const directionalProviders: Array<"googleAds" | "metaAds"> = [];

  for (const provider of ["googleAds", "metaAds"] as const) {
    const estimate = forecast.providerEstimates[provider];
    const recommendation = blueprint.providerRecommendations[provider];
    const clearEstimate = () => {
      estimate.budgetSharePercent = 0;
      estimate.impressions = { minimum: null, maximum: null };
      estimate.reach = { minimum: null, maximum: null };
      estimate.frequency = { minimum: null, maximum: null };
      estimate.confidence = 0;
    };

    if (!selectedForecastProviders.has(provider)) {
      estimate.status = "NOT_SELECTED";
      estimate.assumptions = [];
      estimate.limitations = ["This provider was not selected for the current campaign draft."];
      clearEstimate();
      continue;
    }
    if (!recommendation.recommended) {
      estimate.status = "NOT_RECOMMENDED";
      estimate.assumptions = [];
      estimate.limitations = ["The AI strategy did not recommend this provider from the supplied business evidence and campaign goal."];
      clearEstimate();
      continue;
    }
    if (
      provider === "googleAds" &&
      !["DISPLAY", "PERFORMANCE_MAX", "DEMAND_GEN"].includes(recommendation.campaignType)
    ) {
      estimate.status = "NOT_AVAILABLE_FOR_CAMPAIGN_TYPE";
      estimate.assumptions = [];
      estimate.limitations = [
        "AdSyntra's current Google Ads planning integration provides directional reach/frequency scenarios only for Display, Performance Max and Demand Gen. This campaign type should be evaluated with its supported provider-native delivery metrics instead.",
      ];
      clearEstimate();
      continue;
    }
    if (!trustedPlanningBudget || !forecast.currencyCode || explicitTargetMarkets.length === 0) {
      estimate.status = "INSUFFICIENT_INPUT";
      estimate.assumptions = [];
      estimate.limitations = [
        ...(!trustedPlanningBudget ? ["Add a positive monthly planning budget in Business Profile."] : []),
        ...(!forecast.currencyCode ? ["Add a valid Business Profile currency before estimating cost-based delivery."] : []),
        ...(explicitTargetMarkets.length === 0 ? ["Confirm campaign target markets in Business Profile. Registered address and operational service areas are not assumed to be ad targets."] : []),
      ];
      clearEstimate();
      continue;
    }

    const validRange = (range: { minimum: number | null; maximum: number | null }) =>
      typeof range.minimum === "number" &&
      Number.isFinite(range.minimum) &&
      range.minimum > 0 &&
      typeof range.maximum === "number" &&
      Number.isFinite(range.maximum) &&
      range.maximum >= range.minimum &&
      range.maximum <= 1_000_000_000_000;
    const validDirectional =
      estimate.status === "DIRECTIONAL" &&
      validRange(estimate.impressions) &&
      validRange(estimate.reach) &&
      validRange(estimate.frequency) &&
      estimate.reach.maximum! <= estimate.impressions.maximum! &&
      estimate.reach.minimum! <= estimate.impressions.minimum! &&
      estimate.frequency.minimum! >= 1 &&
      estimate.frequency.maximum! <= 10 &&
      estimate.budgetSharePercent > 0 &&
      estimate.budgetSharePercent <= 100 &&
      estimate.assumptions.length > 0;
    if (!validDirectional) {
      estimate.status = "INSUFFICIENT_INPUT";
      estimate.assumptions = [];
      estimate.limitations = [
        "The model did not return a complete, internally consistent planning scenario. Reach and frequency are left blank rather than invented.",
      ];
      clearEstimate();
      continue;
    }

    estimate.confidence = Math.min(0.6, Math.max(0.2, estimate.confidence));
    estimate.limitations = [...new Set([
      ...estimate.limitations,
      "AI-generated directional scenario only; not a provider forecast, benchmark, guarantee or provider-reported performance.",
    ])];
    directionalProviders.push(provider);
  }

  if (directionalProviders.length === 1) {
    forecast.providerEstimates[directionalProviders[0]]!.budgetSharePercent = 100;
  } else if (directionalProviders.length > 1) {
    const totalShare = directionalProviders.reduce(
      (total, provider) => total + forecast.providerEstimates[provider].budgetSharePercent,
      0,
    );
    if (totalShare <= 0) {
      for (const provider of directionalProviders) {
        const estimate = forecast.providerEstimates[provider];
        estimate.status = "INSUFFICIENT_INPUT";
        estimate.limitations.push("A valid provider budget allocation could not be determined.");
        estimate.budgetSharePercent = 0;
        estimate.impressions = { minimum: null, maximum: null };
        estimate.reach = { minimum: null, maximum: null };
        estimate.frequency = { minimum: null, maximum: null };
        estimate.confidence = 0;
      }
    } else {
      for (const provider of directionalProviders) {
        forecast.providerEstimates[provider].budgetSharePercent =
          Math.round((forecast.providerEstimates[provider].budgetSharePercent / totalShare) * 1000) / 10;
      }
    }
  }

  if (businessIssues.length) {
    throw new AiCampaignSetupValidationError("AI campaign blueprint failed AdSyntra business-rule validation.", businessIssues);
  }

  // The account context, not the model, owns currency. User-owned schedule
  // values are copied from trusted request context after the model is validated.
  blueprint.campaignDefaults.currencyCode = trustedCurrency;
  blueprint.campaignDefaults.startDate = context.userProvidedStartDate ?? null;
  blueprint.campaignDefaults.endDate = context.userProvidedEndDate ?? null;

  // Replace model-returned source summaries with the trusted, server-created records.
  // This prevents an LLM from changing URLs, dates, trust labels or source identity.
  blueprint.research.sources = context.trustedEvidenceSources;
  return blueprint;
}

export function createUserInputEvidenceSource(
  intake: AiCampaignSetupIntake,
  retrievedAt = new Date(),
): AiCampaignSetupEvidenceSource {
  const websiteText = intake.websiteUrl ? ` Website supplied: ${intake.websiteUrl}.` : " No website URL was supplied.";
  return {
    id: "user-1",
    kind: "USER_INPUT",
    url: null,
    title: "Business intake",
    retrievedAt: retrievedAt.toISOString(),
    summary: `User-entered business name and industry (${intake.industry}). ${intake.primaryGoal ? `Primary campaign goal: ${intake.primaryGoal}.` : "No primary campaign goal was selected."}${websiteText}`,
    trustLevel: "HIGH",
  };
}
