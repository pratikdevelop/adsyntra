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
const ALLOWED_CAMPAIGN_CONTEXT_KEYS = [
  "businessNameOverride", "businessContext", "locationOverride", "productOrService",
  "targetCustomer", "differentiator", "workflow", "offer",
] as const;
const CAMPAIGN_CONTEXT_LIMITS: Record<(typeof ALLOWED_CAMPAIGN_CONTEXT_KEYS)[number], number> = {
  businessNameOverride: 160,
  businessContext: 2_000,
  locationOverride: 300,
  productOrService: 500,
  targetCustomer: 500,
  differentiator: 500,
  workflow: 500,
  offer: 500,
};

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

  if (typeof value.primaryGoal !== "string" || !AI_CAMPAIGN_SETUP_GOALS.includes(value.primaryGoal as (typeof AI_CAMPAIGN_SETUP_GOALS)[number])) {
    throw new AiCampaignSetupValidationError(`primaryGoal must be one of: ${AI_CAMPAIGN_SETUP_GOALS.join(", ")}.`);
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
    primaryGoal: value.primaryGoal as AiCampaignSetupIntake["primaryGoal"],
    ...(selectedProviders ? { selectedProviders } : {}),
  };
}

export function validateAiCampaignGenerationCampaignContext(
  value: unknown,
): import("./ai-campaign-setup.types.js").AiCampaignGenerationCampaignContext | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) {
    throw new AiCampaignSetupValidationError("campaignContext must be a JSON object.");
  }
  assertOnlyKeys(value, ALLOWED_CAMPAIGN_CONTEXT_KEYS, "campaignContext");
  const result: Record<string, string> = {};
  for (const field of ALLOWED_CAMPAIGN_CONTEXT_KEYS) {
    const candidate = value[field];
    if (candidate === undefined || candidate === null || candidate === "") continue;
    if (typeof candidate !== "string") {
      throw new AiCampaignSetupValidationError(`campaignContext.${field} must be a string.`);
    }
    const normalized = candidate.trim();
    if (normalized.length > CAMPAIGN_CONTEXT_LIMITS[field]) {
      throw new AiCampaignSetupValidationError(
        `campaignContext.${field} must not exceed ${CAMPAIGN_CONTEXT_LIMITS[field]} characters.`,
      );
    }
    if (normalized) result[field] = normalized;
  }
  return Object.keys(result).length
    ? result as import("./ai-campaign-setup.types.js").AiCampaignGenerationCampaignContext
    : undefined;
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
    if (key === "evidenceIds" && Array.isArray(child)) {
      child.forEach((id, index) => {
        if (typeof id === "string") refs.push({ id, path: `${path}.evidenceIds[${index}]` });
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

export function validateAiCampaignBlueprint(
  value: unknown,
  context: AiCampaignBlueprintValidationContext,
): AiCampaignBlueprint {
  const schemaIssues: AiCampaignSetupValidationIssue[] = [];
  validateSchemaNode(value, AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA as JsonSchemaNode, "$", schemaIssues);
  if (schemaIssues.length) {
    throw new AiCampaignSetupValidationError("AI campaign blueprint does not match schema version 1.0.0.", schemaIssues);
  }
  if (!isRecord(value)) {
    throw new AiCampaignSetupValidationError("AI campaign blueprint must be an object.");
  }

  const blueprint = structuredClone(value) as unknown as AiCampaignBlueprint;
  const businessIssues: AiCampaignSetupValidationIssue[] = [];

  if (blueprint.businessProfile.businessName.trim() !== context.intake.businessName) {
    businessIssues.push({ path: "$.businessProfile.businessName", message: "The AI output must preserve the business name supplied by the user." });
  }
  if (normalizedUrl(blueprint.businessProfile.websiteUrl) !== normalizedUrl(context.intake.websiteUrl)) {
    businessIssues.push({ path: "$.businessProfile.websiteUrl", message: "The AI output must preserve the website URL supplied by the user, or null when no website was supplied." });
  }
  if (blueprint.strategy.primaryGoal !== context.intake.primaryGoal) {
    businessIssues.push({ path: "$.strategy.primaryGoal", message: "The AI output must preserve the primary campaign goal selected by the user." });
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
  for (const trustedSource of context.trustedEvidenceSources) {
    if (!modelSourceIds.has(trustedSource.id)) {
      businessIssues.push({ path: "$.research.sources", message: `The AI output omitted trusted source '${trustedSource.id}'.` });
    }
  }

  for (const ref of collectEvidenceReferences(blueprint)) {
    if (!trustedSourceMap.has(ref.id)) {
      businessIssues.push({ path: ref.path, message: `Evidence reference '${ref.id}' is not present in the trusted research bundle.` });
    }
  }

  // Internal playbook guidance is not evidence about the advertiser. Only a
  // saved profile with an actual description, an informative campaign brief,
  // or researched website material can lift minimal-intake claim restrictions.
  const hasBusinessSpecificEvidence = context.trustedEvidenceSources.some((source) =>
    (source.kind === "BUSINESS_PROFILE" && /Advertiser-supplied business description:/i.test(source.summary)) ||
    (source.kind === "CAMPAIGN_BRIEF" && /(?:businessContext|productOrService|differentiator|workflow):/i.test(source.summary)) ||
    source.kind.startsWith("WEBSITE_") ||
    source.kind === "STRUCTURED_DATA" ||
    source.kind === "PUBLIC_SEARCH_RESULT",
  );
  const onlyMinimalIntakeEvidence = !hasBusinessSpecificEvidence;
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
    if (blueprint.messaging.headlines.length || blueprint.messaging.primaryTexts.length || blueprint.messaging.descriptions.length || blueprint.messaging.angles.length || blueprint.messaging.valuePropositions.length) {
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
  if (blueprint.targeting.geoStatus === "UNKNOWN" && !blueprint.targeting.requiresUserConfirmation) {
    businessIssues.push({ path: "$.targeting.requiresUserConfirmation", message: "Unknown geographic targeting must require user confirmation." });
  }
  if (blueprint.targeting.includedLocations.length > 0 && !blueprint.targeting.requiresUserConfirmation) {
    businessIssues.push({ path: "$.targeting.requiresUserConfirmation", message: "AI-proposed geographic targeting must require user confirmation before create." });
  }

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
    summary: `Campaign intake used for this generation: business name, industry (${intake.industry}) and primary goal (${intake.primaryGoal}).${websiteText}`,
    trustLevel: "HIGH",
  };
}
