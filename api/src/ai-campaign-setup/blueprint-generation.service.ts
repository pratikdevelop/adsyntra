import { createHash } from "node:crypto";
import type { BusinessProfile } from "../models/business-profile.model.js";
import { GROQ_BASE_URL } from "../types/ai-creative.types.js";
import {
  AiModelError,
  executeGroqRequestWithApiKeyFallback,
  getAiTextModel,
  getGroqApiKeys,
  type AiModelResponseFormat,
  type AiModelTransport,
} from "../ai/ai-model.adapter.js";
import { executeAiTask } from "../ai/ai-gateway.js";
import {
  AiCampaignSetupValidationError,
  createUserInputEvidenceSource,
  upgradeAiCampaignBlueprint,
  validateAiCampaignBlueprint,
  validateAiCampaignSetupIntake,
} from "./ai-campaign-setup.validation.js";
import {
  AI_CAMPAIGN_BLUEPRINT_SCHEMA_VERSION,
  AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA,
  getAiCampaignBlueprintSectionSchema,
  toGroqStrictJsonSchema,
  validateAiCampaignBlueprintJsonSchema,
} from "./ai-campaign-setup.schema.js";
import {
  type AiCampaignBlueprint,
  type AiCampaignCapabilityResolution,
  type AiCampaignSetupEvidenceSource,
  type AiCampaignSetupGoal,
  type AiCampaignSetupProvider,
} from "./ai-campaign-setup.types.js";
import {
  AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1,
  AI_CAMPAIGN_SETUP_PROMPT_VERSION,
  buildBlueprintGenerationUserPrompt,
} from "./prompts/blueprint-generation.v1.js";
import {
  AI_CAMPAIGN_SECTION_REFINEMENT_PROMPT_VERSION,
  buildBlueprintSectionRefinementPrompts,
} from "./prompts/blueprint-refinement.v1.js";
import { resolveBlueprintCampaignCapabilities } from "./mapping/campaign-capability.resolver.js";
import { buildAiProviderCampaignDrafts, type AiProviderCampaignDrafts } from "./mapping/provider-draft.builder.js";
import { researchBusinessWebsite } from "./website-research/website-research.service.js";
import { researchBusinessWebsiteCached } from "./evidence/cached-website-research.js";
import type { WebsiteResearchResult } from "./website-research/website-research.types.js";
import { AiModelBusyError} from "../ai/ai-model-concurrency.js";


const MAX_MODEL_EVIDENCE_SOURCES = 3;
const WEBSITE_RESEARCH_MAX_PAGES = 3;
const WEBSITE_RESEARCH_MAX_DURATION_MS = 9_000;
const GROQ_REQUEST_TIMEOUT_MS = 30_000;
const GROQ_MAX_BLUEPRINT_COMPLETION_TOKENS = 5_500;
const GROQ_MAX_REFINEMENT_COMPLETION_TOKENS = 1_800;
const GROQ_MAX_REFINEMENT_ESTIMATED_REQUEST_TOKENS = 7_200;
const MAX_REFINEMENT_ACTIVE_WEBSITE_SOURCES = 2;

export interface AiCampaignGeographicLookupResult {
  query: string;
  name: string;
  region: string | null;
  countryCode: string | null;
  provider: "googleAds" | "metaAds";
  resourceId: string;
}

export class AiCampaignDraftGenerationError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    statusCode = 502,
    code = "AI_CAMPAIGN_DRAFT_GENERATION_FAILED",
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "AiCampaignDraftGenerationError";
    this.statusCode = statusCode;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface GenerateOnboardingAiCampaignDraftInput {
  profile: BusinessProfile;
  primaryGoal?: string;
  selectedProviders?: string[];
  requestId?: string;
  refinement?: {
    section: "targeting" | "messaging";
    instruction: string;
    existingBlueprint: AiCampaignBlueprint;
  };
}

export interface GeneratedOnboardingAiCampaignDraft {
  blueprint: AiCampaignBlueprint;
  capabilityResolution: AiCampaignCapabilityResolution;
  providerDrafts: AiProviderCampaignDrafts;
  metadata: {
    schemaVersion: string;
    promptVersion: string;
    model: string;
    generatedAt: string;
    researchStatus: WebsiteResearchResult["status"];
    researchLimitations: string[];
    refinementContext?: {
      schemaVersion: 1;
      section: "targeting" | "messaging";
      fingerprint: string;
      evidenceSourceId: string;
      websiteUrl: string | null;
    };
  };
}

export interface PreparedAiCampaignSectionRefinementContext {
  blueprint: AiCampaignBlueprint;
  profileContext: Record<string, string | string[]>;
  trustedEvidenceSources: AiCampaignSetupEvidenceSource[];
  activeEvidenceSourceIds: string[];
  researchStatus: WebsiteResearchResult["status"];
  researchLimitations: string[];
  metadata: NonNullable<GeneratedOnboardingAiCampaignDraft["metadata"]["refinementContext"]>;
}

export interface AiCampaignRefinementPromptDiagnostics {
  section: "targeting" | "messaging";
  systemPromptChars: number;
  userPromptChars: number;
  activeEvidenceSourceCount: number;
  estimatedInputTokens: number;
  reservedCompletionTokens: number;
  estimatedRequestTokens: number;
  model: string;
}

interface GroqChatCompletionBody {
  choices?: Array<{
    finish_reason?: string;
    message?: { content?: unknown };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

interface GroqChatCompletionResult {
  data: GroqChatCompletionBody;
}

type GroqPost = (
  url: string,
  body: Record<string, unknown>,
  config: { headers: Record<string, string>; timeout: number },
) => Promise<GroqChatCompletionResult>;

export interface AiCampaignDraftGenerationDependencies {
  groqPost?: GroqPost;
  onRefinementPromptDiagnostics?: (diagnostics: AiCampaignRefinementPromptDiagnostics) => void;
  resolveTargetingLocations?: (
    names: string[],
  ) => Promise<AiCampaignGeographicLookupResult[]>;
}

function toGoal(value?: string): AiCampaignSetupGoal | undefined {
  const normalized = value?.trim().toUpperCase();
  const allowed = new Set<string>([
    "SALES", "LEADS", "WEBSITE_TRAFFIC", "AWARENESS", "ENGAGEMENT", "APP_INSTALLS",
  ]);
  return normalized && allowed.has(normalized) ? normalized as AiCampaignSetupGoal : undefined;
}

function toProviders(values?: string[]): AiCampaignSetupProvider[] | undefined {
  const normalized = [...new Set((values ?? []).map((value) => value.trim().toLowerCase()))];
  const providers = normalized.flatMap((value) => {
    if (value === "google" || value === "googleads") return ["googleAds" as const];
    if (value === "meta" || value === "metaads") return ["metaAds" as const];
    return [];
  });
  return providers.length ? providers : undefined;
}

function comparableWebsiteUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return value.trim();
  }
}

function buildProfileEvidenceSummary(profile: BusinessProfile): string {
  const marketing = profile.marketingContext;
  const fields = [
    `Business name (user-confirmed): ${profile.businessName}`,
    `Industry (user-confirmed): ${profile.industry?.label ?? profile.industry?.code ?? "Not provided"}`,
    `Business model (user-confirmed): ${profile.businessModel}`,
    profile.brandName?.trim() ? `Brand name (user-provided): ${profile.brandName.trim()}` : "",
    profile.productPriceRange?.trim() ? `Product/service price range (user-provided, not independently verified): ${profile.productPriceRange.trim()}` : "",
    profile.monthlyAdBudget !== undefined ? `Monthly advertising budget (user-provided): ${profile.monthlyAdBudget} ${profile.currency}` : "",
    profile.targetLocations?.length ? `Preferred campaign target locations (explicitly user-selected): ${profile.targetLocations.slice(0, 8).join(", ").slice(0, 500)}` : "",
    profile.landingPageUrl?.trim() ? `Preferred campaign landing page supplied by user: ${profile.landingPageUrl.trim().slice(0, 250)}` : "",
    profile.competitorWebsites?.length ? `Competitor website URLs supplied by user as research references only (not fetched or verified): ${profile.competitorWebsites.slice(0, 3).map((url) => url.slice(0, 180)).join(", ")}` : "",
    profile.websiteUrl?.trim() ? `Website supplied by user: ${profile.websiteUrl.trim().slice(0, 250)}` : "No website URL was provided.",
    marketing?.productOrService?.trim() ? `Products or services (user-provided): ${marketing.productOrService.trim()}` : "",
    marketing?.targetCustomer?.trim() ? `Target customer (user-provided): ${marketing.targetCustomer.trim()}` : "",
    marketing?.differentiator?.trim() ? `Differentiator (user-provided): ${marketing.differentiator.trim()}` : "",
    marketing?.workflow?.trim() ? `Customer use case or workflow (user-provided): ${marketing.workflow.trim()}` : "",
    profile.description?.trim() ? `Business description (user-provided): ${profile.description.trim().slice(0, 600)}` : "",
    profile.address?.locality || profile.address?.administrativeArea
      ? `Registered business location (operational context only, not campaign targeting): ${[profile.address.locality, profile.address.administrativeArea, profile.address.countryCode].filter(Boolean).join(", ")}`
      : "",
    profile.serviceAreas?.length
      ? `Operational service areas (not automatically campaign target locations): ${profile.serviceAreas.slice(0, 8).join(", ")}`
      : "",
  ];
  return fields.filter(Boolean).join("\n").slice(0, 8_000);
}

function normalizedText(value: string | null | undefined): string {
  return value?.trim().replace(/\s+/g, " ") ?? "";
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function requestsMarketExpansion(instruction: string): boolean {
  if (/\b(?:don't|do not|never|avoid)\b.{0,32}\b(expand|broaden|widen|add|include)\b/i.test(instruction)) {
    return false;
  }
  return /\b(?:expand|broaden|widen)\b.{0,48}\b(?:market|markets|geography|locations?|targeting|reach)\b/i.test(instruction) ||
    /\b(?:add|include)\s+(?:new|additional)\s+(?:markets?|cities|locations?|regions?|countries)\b/i.test(instruction) ||
    /\b(?:new|additional)\s+(?:markets?|cities|locations?|regions?|countries)\b/i.test(instruction);
}

function createGeographicLookupEvidence(
  lookup: AiCampaignGeographicLookupResult,
): AiCampaignSetupEvidenceSource {
  const identity = [
    lookup.provider,
    lookup.resourceId,
    lookup.query,
    lookup.name,
    lookup.region ?? "",
    lookup.countryCode ?? "",
  ].join("|");
  return {
    id: `geo-${hash(identity).slice(0, 24)}`,
    kind: "OTHER",
    url: null,
    title: `${lookup.provider === "googleAds" ? "Google Ads" : "Meta"} geographic lookup`,
    retrievedAt: new Date().toISOString(),
    summary: `Provider geographic lookup verified ${lookup.name}${lookup.countryCode ? `, ${lookup.countryCode}` : ""} for the query '${lookup.query}'. This confirms geographic identity, not advertiser intent.`,
    trustLevel: "HIGH",
  };
}

function profileContextForSection(
  profile: BusinessProfile,
  section: "targeting" | "messaging",
): Record<string, string | string[]> {
  const marketing = profile.marketingContext;
  if (section === "targeting") {
    return {
      businessName: normalizedText(profile.businessName),
      industryCode: normalizedText(profile.industry?.code),
      industryLabel: normalizedText(profile.industry?.label),
      businessModel: normalizedText(profile.businessModel),
      businessDescription: normalizedText(profile.description),
      productOrService: normalizedText(marketing?.productOrService),
      targetCustomer: normalizedText(marketing?.targetCustomer),
      differentiator: normalizedText(marketing?.differentiator),
      workflow: normalizedText(marketing?.workflow),
      explicitlySelectedCampaignTargetLocations: [...(profile.targetLocations ?? [])]
        .map((location) => normalizedText(location))
        .filter(Boolean)
        .sort((left, right) => left.localeCompare(right)),
      operationalServiceAreasForSuggestionsOnly: [...(profile.serviceAreas ?? [])]
        .map((location) => normalizedText(location))
        .filter(Boolean)
        .sort((left, right) => left.localeCompare(right)),
      websiteUrl: comparableWebsiteUrl(profile.websiteUrl ?? null) ?? "",
    };
  }
  return {
    businessName: normalizedText(profile.businessName),
    brandName: normalizedText(profile.brandName),
    industryCode: normalizedText(profile.industry?.code),
    industryLabel: normalizedText(profile.industry?.label),
    businessModel: normalizedText(profile.businessModel),
    businessDescription: normalizedText(profile.description),
    productOrService: normalizedText(marketing?.productOrService),
    targetCustomer: normalizedText(marketing?.targetCustomer),
    differentiator: normalizedText(marketing?.differentiator),
    workflow: normalizedText(marketing?.workflow),
    landingPageUrl: normalizedText(profile.landingPageUrl),
    websiteUrl: comparableWebsiteUrl(profile.websiteUrl ?? null) ?? "",
  };
}

function contextSummary(
  section: "targeting" | "messaging",
  context: Record<string, string | string[]>,
): string {
  const lines = Object.entries(context).map(([key, value]) => {
    const label = key.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase());
    const rendered = Array.isArray(value) ? value.join(", ") : value;
    return `${label}: ${rendered || "Not provided"}`;
  });
  return `Server-verified current ${section} context (user-provided fields; not independent verification):\n${lines.join("\n")}`;
}

export function aiCampaignSectionContextFingerprint(
  profile: BusinessProfile,
  section: "targeting" | "messaging",
): string {
  return hash(JSON.stringify({
    schemaVersion: 1,
    section,
    context: profileContextForSection(profile, section),
  }));
}

function isWebsiteEvidence(source: AiCampaignSetupEvidenceSource): boolean {
  return source.kind.startsWith("WEBSITE_") || source.kind === "STRUCTURED_DATA";
}

function websiteEvidenceMatchesUrl(
  source: AiCampaignSetupEvidenceSource,
  websiteUrl: string | null,
): boolean {
  if (!websiteUrl || !source.url || !isWebsiteEvidence(source)) return false;
  try {
    const sourceUrl = new URL(source.url);
    const currentUrl = new URL(websiteUrl);
    return sourceUrl.protocol === currentUrl.protocol && sourceUrl.hostname === currentUrl.hostname;
  } catch {
    return false;
  }
}

function eligibleWebsiteSources(research: WebsiteResearchResult): AiCampaignSetupEvidenceSource[] {
  return research.evidenceSources
    .filter((source) =>
      source.kind === "WEBSITE_HOME" ||
      source.kind === "WEBSITE_ABOUT" ||
      source.kind === "WEBSITE_PRODUCT" ||
      source.kind === "WEBSITE_SERVICE" ||
      source.kind === "WEBSITE_PRICING" ||
      source.kind === "WEBSITE_FAQ" ||
      source.kind === "WEBSITE_CONTACT" ||
      source.kind === "OTHER",
    )
    .slice(0, MAX_MODEL_EVIDENCE_SOURCES - 1)
    .map((source) => ({
      ...source,
      title: source.title?.slice(0, 160) ?? null,
      summary: source.summary.slice(0, 600),
    }));
}

function currentWebsiteSourcesForUrl(
  sources: AiCampaignSetupEvidenceSource[],
  websiteUrl: string | null,
): AiCampaignSetupEvidenceSource[] {
  const currentSources = sources
    .filter((source) => websiteEvidenceMatchesUrl(source, websiteUrl))
    .sort((left, right) =>
      right.retrievedAt.localeCompare(left.retrievedAt) || left.id.localeCompare(right.id),
    );
  const seenUrls = new Set<string>();
  const selected: AiCampaignSetupEvidenceSource[] = [];
  for (const source of currentSources) {
    const key = source.url ?? source.id;
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);
    selected.push(source);
    if (selected.length >= MAX_REFINEMENT_ACTIVE_WEBSITE_SOURCES) break;
  }
  return selected;
}

export async function prepareAiCampaignSectionRefinementContext(
  profile: BusinessProfile,
  existingBlueprint: AiCampaignBlueprint,
  section: "targeting" | "messaging",
  options: {
    research?: (url: string | null) => Promise<WebsiteResearchResult>;
    now?: () => Date;
  } = {},
): Promise<PreparedAiCampaignSectionRefinementContext> {
  if (existingBlueprint.businessProfile.businessName.trim() !== profile.businessName.trim()) {
    throw new AiCampaignDraftGenerationError(
      "The saved Business Profile has a different business name from this draft. Reconcile the profile and draft before refining a section.",
      409,
    );
  }
  const priorSources = existingBlueprint.research?.sources;
  if (!Array.isArray(priorSources) || !priorSources.some((source) => source.kind === "USER_INPUT")) {
    throw new AiCampaignDraftGenerationError(
      "The saved blueprint is missing its trusted evidence history and cannot be safely refined.",
      409,
    );
  }
  const priorSourceIds = new Set<string>();
  for (const source of priorSources) {
    if (!source.id || priorSourceIds.has(source.id)) {
      throw new AiCampaignDraftGenerationError(
        "The saved blueprint has invalid or duplicate evidence records and cannot be safely refined.",
        409,
      );
    }
    priorSourceIds.add(source.id);
  }

  const currentWebsiteUrl = profile.websiteUrl ?? null;
  const websiteChanged = comparableWebsiteUrl(existingBlueprint.businessProfile.websiteUrl) !==
    comparableWebsiteUrl(currentWebsiteUrl);
  let researchStatus = existingBlueprint.research.status as WebsiteResearchResult["status"];
  let researchLimitations = [...existingBlueprint.research.limitations];
  let trustedEvidenceSources = [...priorSources];
  let currentWebsiteSources: AiCampaignSetupEvidenceSource[] = [];

  if (websiteChanged) {
    let research: WebsiteResearchResult;
    try {
      research = await (options.research ?? ((url) => researchBusinessWebsite(url, {
        maxPages: WEBSITE_RESEARCH_MAX_PAGES,
        maxDurationMs: WEBSITE_RESEARCH_MAX_DURATION_MS,
      })))(currentWebsiteUrl);
    } catch (error) {
      research = {
        status: currentWebsiteUrl ? "UNAVAILABLE" : "NOT_PROVIDED",
        websiteUrl: currentWebsiteUrl,
        retrievedAt: (options.now?.() ?? new Date()).toISOString(),
        robots: {
          status: "UNAVAILABLE",
          url: currentWebsiteUrl,
          message: "Website research could not be completed safely.",
          sitemapUrls: [],
        },
        pages: [],
        evidenceSources: [],
        limitations: [
          error instanceof Error ? error.message : "Website research was unavailable.",
          "The refinement uses current user-provided business details and does not rely on evidence from the previous website.",
        ],
      };
    }
    researchStatus = research.status;
    researchLimitations = research.limitations;
    const websiteVersion = hash(`${comparableWebsiteUrl(currentWebsiteUrl) ?? "no-website"}|${research.retrievedAt}`).slice(0, 16);
    currentWebsiteSources = eligibleWebsiteSources(research).map((source) => ({
      ...source,
      id: `website-${websiteVersion}-${source.id}`,
    }));
    trustedEvidenceSources = [...trustedEvidenceSources, ...currentWebsiteSources];
  } else {
    currentWebsiteSources = currentWebsiteSourcesForUrl(priorSources, currentWebsiteUrl);
  }

  const context = profileContextForSection(profile, section);
  const fingerprint = aiCampaignSectionContextFingerprint(profile, section);
  const evidenceSourceId = `profile-context-v1-${section}-${fingerprint}`;
  const expectedSummary = contextSummary(section, context);
  const existingContextSource = trustedEvidenceSources.find((source) => source.id === evidenceSourceId);
  let contextSource: AiCampaignSetupEvidenceSource;
  if (existingContextSource) {
    if (
      existingContextSource.kind !== "USER_INPUT" ||
      existingContextSource.url !== null ||
      existingContextSource.title !== `Current ${section} business context` ||
      existingContextSource.summary !== expectedSummary ||
      existingContextSource.trustLevel !== "HIGH"
    ) {
      throw new AiCampaignDraftGenerationError(
        "The saved evidence history contains a modified context record and cannot be safely refined.",
        409,
      );
    }
    contextSource = existingContextSource;
  } else {
    contextSource = {
      id: evidenceSourceId,
      kind: "USER_INPUT",
      url: null,
      title: `Current ${section} business context`,
      retrievedAt: (options.now?.() ?? new Date()).toISOString(),
      summary: expectedSummary,
      trustLevel: "HIGH",
    };
    trustedEvidenceSources.push(contextSource);
  }

  const activeEvidenceSourceIds = [
    contextSource.id,
    ...currentWebsiteSources.map((source) => source.id),
  ];
  const blueprint = structuredClone(existingBlueprint);
  if (websiteChanged) {
    blueprint.businessProfile.websiteUrl = currentWebsiteUrl;
    blueprint.research.status = researchStatus === "COMPLETE" || researchStatus === "PARTIAL"
      ? researchStatus
      : "UNAVAILABLE";
    blueprint.research.limitations = researchLimitations;
    blueprint.research.sources = trustedEvidenceSources;
  }

  return {
    blueprint,
    profileContext: context,
    trustedEvidenceSources,
    activeEvidenceSourceIds,
    researchStatus,
    researchLimitations,
    metadata: {
      schemaVersion: 1,
      section,
      fingerprint,
      evidenceSourceId,
      websiteUrl: currentWebsiteUrl,
    },
  };
}

export function mergeAiCampaignBlueprintSection(
  existingBlueprint: AiCampaignBlueprint,
  section: "targeting" | "messaging",
  refinedSection: unknown,
): unknown {
  return {
    ...existingBlueprint,
    [section]: structuredClone(refinedSection),
  };
}

function compactProfileContextForPrompt(
  context: Record<string, string | string[]>,
): Record<string, string | string[]> {
  const compact: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(context)) {
    if (Array.isArray(value)) {
      compact[key] = value.slice(0, 8).map((item) => item.slice(0, 100));
      continue;
    }
    const maxLength = key === "businessDescription" ? 1_000
      : key.toLowerCase().includes("url") ? 400
        : key === "businessName" || key === "brandName" ? 160
          : 500;
    compact[key] = value.slice(0, maxLength);
  }
  return compact;
}

function filterEvidenceIdsToActiveSources(value: unknown, activeIds: Set<string>): unknown {
  if (Array.isArray(value)) return value.map((item) => filterEvidenceIdsToActiveSources(item, activeIds));
  if (!value || typeof value !== "object") return value;
  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    result[key] = key === "evidenceIds" && Array.isArray(child)
      ? child.filter((id): id is string => typeof id === "string" && activeIds.has(id))
      : filterEvidenceIdsToActiveSources(child, activeIds);
  }
  return result;
}

function compactCurrentSectionForPrompt(
  section: "targeting" | "messaging",
  value: AiCampaignBlueprint["targeting"] | AiCampaignBlueprint["messaging"],
  activeIds: Set<string>,
): Record<string, unknown> {
  const compact = filterEvidenceIdsToActiveSources(value, activeIds) as Record<string, unknown>;
  const compactTextArray = (key: string, maximumItems: number, maximumLength: number) => {
    const values = compact[key];
    if (Array.isArray(values)) {
      compact[key] = values
        .filter((item): item is string => typeof item === "string")
        .slice(0, maximumItems)
        .map((item) => item.slice(0, maximumLength));
    }
  };

  if (section === "targeting") {
    for (const key of ["includedLocations", "excludedLocations"]) {
      const locations = compact[key];
      if (Array.isArray(locations)) {
        compact[key] = locations.slice(0, 10).map((location) => {
          if (!location || typeof location !== "object" || Array.isArray(location)) return location;
          const item = { ...(location as Record<string, unknown>) };
          if (typeof item.name === "string") item.name = item.name.slice(0, 120);
          return item;
        });
      }
    }
    compactTextArray("languageCodes", 12, 32);
    compactTextArray("audienceThemes", 12, 120);
    compactTextArray("keywordThemes", 20, 120);
    compactTextArray("notes", 8, 180);
  } else {
    if (typeof compact.tone === "string") compact.tone = compact.tone.slice(0, 80);
    compactTextArray("angles", 6, 180);
    compactTextArray("valuePropositions", 6, 180);
    compactTextArray("headlines", 8, 90);
    compactTextArray("primaryTexts", 5, 400);
    compactTextArray("descriptions", 5, 300);
    compactTextArray("callToActionSuggestions", 6, 40);
  }
  return compact;
}

function targetingStrategyContext(blueprint: AiCampaignBlueprint) {
  return {
    audiences: blueprint.strategy.audiences.slice(0, 4).map((audience) => ({
      name: audience.name.slice(0, 100),
      description: audience.description.slice(0, 180),
      customerNeeds: audience.customerNeeds.slice(0, 4).map((item) => item.slice(0, 100)),
      intentSignals: audience.intentSignals.slice(0, 4).map((item) => item.slice(0, 100)),
    })),
    keywordThemes: blueprint.strategy.keywordThemes.slice(0, 16).map((item) => item.slice(0, 100)),
    negativeKeywordThemes: blueprint.strategy.negativeKeywordThemes.slice(0, 12).map((item) => item.slice(0, 100)),
  };
}

export function estimateGroqInputTokens(systemPrompt: string, userPrompt: string): number {
  const combined = `${systemPrompt}\n${userPrompt}`;
  const characters = [...combined];
  const nonAsciiCount = characters.filter((character) => character.charCodeAt(0) > 0x7f).length;
  const asciiCount = characters.length - nonAsciiCount;
  return Math.ceil(asciiCount / 2) + nonAsciiCount + 128;
}


function parseModelJson(raw: string): unknown {
  const trimmed = raw.trim()
    .replace(/^\`\`\`(?:json)?\s*/i, "")
    .replace(/\s*\`\`\`$/, "");
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    throw new AiCampaignDraftGenerationError("The AI response was not valid JSON. Please retry the draft.", 502);
  }
}

/**
 * Creates an account-independent, evidence-backed blueprint for onboarding.
 * It never reads provider OAuth tokens or performs advertising-account actions.
 */
export async function generateOnboardingAiCampaignDraft(
  input: GenerateOnboardingAiCampaignDraftInput,
  dependencies: AiCampaignDraftGenerationDependencies = {},
): Promise<GeneratedOnboardingAiCampaignDraft> {
  const profile = input.profile;
  const refinementRequest = input.refinement
    ? {
        ...input.refinement,
        existingBlueprint: upgradeAiCampaignBlueprint(input.refinement.existingBlueprint),
      }
    : undefined;
  const rawIntake = {
    businessName: profile.businessName,
    websiteUrl: profile.websiteUrl ?? null,
    industry: profile.industry?.label ?? profile.industry?.code ?? "Not sure",
    ...(toGoal(input.primaryGoal) ? { primaryGoal: toGoal(input.primaryGoal) } : {}),
    ...(toProviders(input.selectedProviders) ? { selectedProviders: toProviders(input.selectedProviders) } : {}),
  };
  const intake = validateAiCampaignSetupIntake(rawIntake);
  let researchStatus: WebsiteResearchResult["status"];
  let researchLimitations: string[];
  let trustedEvidenceSources: AiCampaignSetupEvidenceSource[];
  let refinementContext: PreparedAiCampaignSectionRefinementContext | undefined;

  if (refinementRequest) {
    refinementContext = await prepareAiCampaignSectionRefinementContext(
      profile,
      refinementRequest.existingBlueprint,
      refinementRequest.section,
    );
    trustedEvidenceSources = refinementContext.trustedEvidenceSources;
    researchStatus = refinementContext.researchStatus;
    researchLimitations = refinementContext.researchLimitations;
  } else {
    const retrievedAt = new Date();
    const profileSummary = buildProfileEvidenceSummary(profile);
    const userInputSource = createUserInputEvidenceSource(intake, retrievedAt);
    let research: WebsiteResearchResult;
    try {
      research = await researchBusinessWebsiteCached({
        ownerUserId: profile.clerkUserId,
        websiteUrl: profile.websiteUrl ?? null,
        options: {
          maxPages: WEBSITE_RESEARCH_MAX_PAGES,
          maxDurationMs: WEBSITE_RESEARCH_MAX_DURATION_MS,
        },
      });
    } catch (error) {
      research = {
        status: profile.websiteUrl ? "UNAVAILABLE" : "NOT_PROVIDED",
        websiteUrl: profile.websiteUrl ?? null,
        retrievedAt: new Date().toISOString(),
        robots: {
          status: "UNAVAILABLE",
          url: profile.websiteUrl ?? null,
          message: "Website research could not be completed safely.",
          sitemapUrls: [],
        },
        pages: [],
        evidenceSources: [],
        limitations: [
          error instanceof Error ? error.message : "Website research was unavailable.",
          "The AI draft uses only the business details supplied by the user.",
        ],
      };
    }

    const websiteSources = research.evidenceSources
      .filter((source) =>
        source.kind === "WEBSITE_HOME" ||
        source.kind === "WEBSITE_ABOUT" ||
        source.kind === "WEBSITE_PRODUCT" ||
        source.kind === "WEBSITE_SERVICE" ||
        source.kind === "WEBSITE_PRICING" ||
        source.kind === "WEBSITE_FAQ" ||
        source.kind === "WEBSITE_CONTACT" ||
        source.kind === "OTHER",
      )
      .slice(0, MAX_MODEL_EVIDENCE_SOURCES - 1)
      .map((source) => ({
        ...source,
        title: source.title?.slice(0, 160) ?? null,
        summary: source.summary.slice(0, 600),
      }));
    userInputSource.summary = profileSummary.slice(0, 1_800);
    trustedEvidenceSources = [
      userInputSource,
      ...websiteSources,
    ];
    researchStatus = research.status;
    researchLimitations = research.limitations;
  }

  let userPrompt: string;
  let systemPrompt: string;
  if (refinementRequest && refinementContext) {
    const activeIds = new Set(refinementContext.activeEvidenceSourceIds);
    const activeEvidenceSources = refinementContext.trustedEvidenceSources
      .filter((source) => activeIds.has(source.id));
    if (activeEvidenceSources.length !== activeIds.size) {
      throw new AiCampaignDraftGenerationError(
        "Current trusted evidence could not be prepared for this section. Retry after refreshing the saved business context.",
        409,
      );
    }
    const section = refinementRequest.section;
    const prompts = buildBlueprintSectionRefinementPrompts({
      section,
      instruction: refinementRequest.instruction,
      businessContext: compactProfileContextForPrompt(refinementContext.profileContext),
      currentSection: compactCurrentSectionForPrompt(
        section,
        refinementContext.blueprint[section],
        activeIds,
      ),
      ...(section === "targeting" ? {
        strategyContext: targetingStrategyContext(refinementContext.blueprint),
      } : {}),
      activeEvidenceSourceIds: refinementContext.activeEvidenceSourceIds,
      evidenceSources: activeEvidenceSources,
      researchStatus,
      researchLimitations,
    });
    userPrompt = prompts.userPrompt;
    systemPrompt = prompts.systemPrompt;
  } else {
    userPrompt = buildBlueprintGenerationUserPrompt({
      intake,
      evidenceSources: trustedEvidenceSources,
      schemaVersion: AI_CAMPAIGN_BLUEPRINT_SCHEMA_VERSION,
      researchStatus,
      researchLimitations: researchLimitations.slice(0, 4).map((item) => item.slice(0, 180)),
      planningContext: {
        monthlyBudgetAmount: profile.monthlyAdBudget ?? null,
        currencyCode: profile.currency?.trim().toUpperCase() || null,
        explicitTargetMarkets: [...(profile.targetLocations ?? [])],
        selectedProviders: intake.selectedProviders ?? null,
        periodDays: 30,
      },
    });
    systemPrompt = AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1;
  }

  const refinement = refinementRequest;
  const reservedCompletionTokens = refinement
    ? GROQ_MAX_REFINEMENT_COMPLETION_TOKENS
    : GROQ_MAX_BLUEPRINT_COMPLETION_TOKENS;
  const sectionSchema = refinement
    ? getAiCampaignBlueprintSectionSchema(refinement.section)
    : AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA;
  const schemaName = refinement
    ? `ai_campaign_${refinement.section}_refinement_v1`
    : "ai_campaign_blueprint_v1";
  const model = getAiTextModel();
  const responseFormat: AiModelResponseFormat = /^openai\/gpt-oss-(20b|120b)$/.test(model)
    ? {
        type: "json_schema",
        json_schema: {
          name: schemaName,
          strict: true,
          schema: toGroqStrictJsonSchema(sectionSchema),
        },
      }
    : { type: "json_object" };
  if (refinement) {
    const diagnostics: AiCampaignRefinementPromptDiagnostics = {
      section: refinement.section,
      systemPromptChars: systemPrompt.length,
      userPromptChars: userPrompt.length,
      activeEvidenceSourceCount: refinementContext?.activeEvidenceSourceIds.length ?? 0,
      estimatedInputTokens: estimateGroqInputTokens(systemPrompt, userPrompt),
      reservedCompletionTokens,
      estimatedRequestTokens: 0,
      model,
    };
    diagnostics.estimatedRequestTokens = diagnostics.estimatedInputTokens + reservedCompletionTokens;
    (dependencies.onRefinementPromptDiagnostics ?? ((value) => console.info(
      "[AI Campaign Setup] Section refinement request size estimate:",
      value,
    )))(diagnostics);
    if (diagnostics.estimatedRequestTokens > GROQ_MAX_REFINEMENT_ESTIMATED_REQUEST_TOKENS) {
      throw new AiCampaignDraftGenerationError(
        "This refinement still exceeds AdSyntra's safe request-size limit. Shorten the refinement instruction or the relevant business details and retry; the saved draft was not changed.",
        413,
      );
    }
  }

  const postTransport: AiModelTransport | undefined = dependencies.groqPost
    ? (request) => {
        const send = (apiKey: string) => dependencies.groqPost!(
          `${GROQ_BASE_URL.replace(/\/+$/, "")}/chat/completions`,
          {
            model: request.model,
            messages: [
              { role: "system", content: request.system },
              { role: "user", content: request.user },
            ],
            temperature: request.temperature,
            [request.maxTokenField]: request.maxTokens,
            ...(request.reasoning?.format
              ? { reasoning_format: request.reasoning.format }
              : {}),
            ...(request.reasoning?.effort
              ? { reasoning_effort: request.reasoning.effort }
              : {}),
            ...(request.reasoning?.include !== undefined
              ? { include_reasoning: request.reasoning.include }
              : {}),
            response_format: request.responseFormat,
          },
          {
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            timeout: request.timeoutMs,
          },
        );
        const apiKeys = getGroqApiKeys();
        return apiKeys.length > 0
          ? executeGroqRequestWithApiKeyFallback(apiKeys, send)
          : send("");
      }
    : undefined;
  let raw: string;
  try {
    const taskResult = await executeAiTask({
      taskId: refinement ? "campaign-setup.section-refinement" : "campaign-setup.blueprint-generation",
      userId: profile.clerkUserId,
      request: {
        system: systemPrompt,
        user: userPrompt,
        maxTokens: reservedCompletionTokens,
        maxTokenField: "max_completion_tokens",
        timeoutMs: GROQ_REQUEST_TIMEOUT_MS,
        temperature: 0.15,
        responseFormat,
        ...(model.startsWith("openai/gpt-oss-")
          ? { reasoning: { format: "hidden", effort: "low" } }
          : {}),
        feature: refinement ? "ai_campaign_refinement" : "ai_campaign_blueprint",
        userId: profile.clerkUserId,
        requestId: input.requestId,
        promptVersion: refinement
          ? AI_CAMPAIGN_SECTION_REFINEMENT_PROMPT_VERSION
          : AI_CAMPAIGN_SETUP_PROMPT_VERSION,
      },
      transport: postTransport,
      validate: (content) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(content) as unknown;
        } catch {
          return { valid: false, reason: "The blueprint response was not valid JSON." };
        }
        const responseSchema = refinementRequest
          ? getAiCampaignBlueprintSectionSchema(refinementRequest.section)
          : AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA;
        const validation = validateAiCampaignBlueprintJsonSchema(parsed, responseSchema);
        return validation.valid
          ? { valid: true, value: parsed }
          : {
              valid: false,
              reason: "The blueprint response did not match the canonical output schema: " + validation.issues.slice(0, 8).join(" "),
            };
      },
    });
    raw = taskResult.completion.content;
  } catch (error) {
    if (error instanceof AiCampaignDraftGenerationError) throw error;
    if (error instanceof AiModelBusyError) {
      throw new AiCampaignDraftGenerationError(
        error.message,
        error.statusCode,
        error.code,
        error.retryAfterSeconds,
      );
    }
    if (error instanceof AiModelError) {
      const message = error.code === "RATE_LIMITED"
        ? "AI generation is temporarily rate-limited. Please wait briefly and retry."
        : error.code === "TIMEOUT"
          ? "AI generation took too long. Please retry."
          : error.code === "OUTPUT_LIMIT"
            ? refinement
              ? "The AI section response was cut off. Shorten the refinement instruction and retry; the saved draft was not changed."
              : "The AI response was cut off before the blueprint was complete. Shorten the supplied business context and retry."
            : error.code === "EMPTY"
              ? "AI generation returned an empty response. Please retry."
              : "AI campaign generation is temporarily unavailable. Please retry.";
      throw new AiCampaignDraftGenerationError(
        message,
        error.statusCode,
        error.code === "RATE_LIMITED"
          ? "AI_PROVIDER_RATE_LIMITED"
          : error.code === "BUSY"
            ? "AI_MODEL_BUSY"
            : error.code === "OUTPUT_LIMIT"
              ? "AI_MODEL_OUTPUT_LIMIT"
              : error.code === "NOT_CONFIGURED"
                ? "AI_PROVIDER_UNAVAILABLE"
                : "AI_MODEL_REQUEST_FAILED",
        error.retryAfterSeconds,
      );
    }
    throw new AiCampaignDraftGenerationError(
      "AI campaign generation is temporarily unavailable. Please retry.",
      502,
      "AI_MODEL_REQUEST_FAILED",
    );
  }

  const parsed = parseModelJson(raw);
  let targetingLocationLookupResults: Array<AiCampaignGeographicLookupResult & {
    evidenceSourceId: string;
  }> = [];
  let serverCreatedGeographicEvidenceIds: string[] = [];
  if (refinementRequest?.section === "targeting") {
    const parsedSection = parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>).targeting
      : null;
    const proposedNames: string[] = [];
    if (parsedSection && typeof parsedSection === "object" && !Array.isArray(parsedSection)) {
      for (const key of ["includedLocations", "excludedLocations"]) {
        const locations = (parsedSection as Record<string, unknown>)[key];
        if (!Array.isArray(locations)) continue;
        for (const location of locations) {
          if (
            location &&
            typeof location === "object" &&
            !Array.isArray(location) &&
            typeof (location as Record<string, unknown>).name === "string"
          ) {
            proposedNames.push(((location as Record<string, unknown>).name as string).trim());
          }
        }
      }
    }
    const lookupQueries = [...new Set([
      ...(profile.targetLocations ?? []),
      ...proposedNames,
    ].map((name) => name.trim()).filter((name) => name.length >= 2))].slice(0, 12);
    if (dependencies.resolveTargetingLocations && lookupQueries.length) {
      let results: AiCampaignGeographicLookupResult[];
      try {
        results = await dependencies.resolveTargetingLocations(lookupQueries);
      } catch {
        throw new AiCampaignDraftGenerationError(
          "AdSyntra could not verify the proposed geographic locations with the connected provider. Retry the lookup or ask the advertiser to clarify the intended markets; the saved draft was not changed.",
          503,
        );
      }
      const seenResources = new Set<string>();
      targetingLocationLookupResults = results
        .filter((item) =>
          item.query.trim().length >= 2 &&
          item.name.trim().length >= 2 &&
          item.resourceId.trim().length > 0 &&
          (item.region === null || typeof item.region === "string") &&
          (item.countryCode === null || /^[A-Z]{2}$/.test(item.countryCode)),
        )
        .filter((item) => {
          const key = `${item.provider}:${item.resourceId}`;
          if (seenResources.has(key)) return false;
          seenResources.add(key);
          return true;
        })
        .map((item) => ({
          ...item,
          evidenceSourceId: createGeographicLookupEvidence(item).id,
        }));
      const geographicEvidence = targetingLocationLookupResults.map(createGeographicLookupEvidence);
      serverCreatedGeographicEvidenceIds = [...new Set(geographicEvidence.map((source) => source.id))];
      trustedEvidenceSources = [
        ...trustedEvidenceSources,
        ...geographicEvidence.filter((source, index, all) =>
          all.findIndex((candidate) => candidate.id === source.id) === index &&
          !trustedEvidenceSources.some((trusted) => trusted.id === source.id),
        ),
      ];
    }
  }
  const hasSubstantiveBusinessContext = Boolean(
    profile.description?.trim() ||
    profile.marketingContext?.productOrService?.trim() ||
    profile.marketingContext?.targetCustomer?.trim() ||
    profile.marketingContext?.differentiator?.trim() ||
    profile.marketingContext?.workflow?.trim(),
  );

  const validationContext = {
    intake,
    trustedEvidenceSources,
    targetingContext: {
      selectedLocations: profile.targetLocations ?? [],
      expansionRequested: refinementRequest?.section === "targeting" &&
        requestsMarketExpansion(refinementRequest.instruction),
      locationLookupResults: targetingLocationLookupResults,
      serverCreatedEvidenceSourceIds: serverCreatedGeographicEvidenceIds,
    },
    trustedBusinessProfile: {
      businessModel: profile.businessModel,
      serviceAreas: profile.serviceAreas ?? [],
      onlineWorkflow: /online|website|e-?commerce|remote|digital/i.test(
        profile.marketingContext?.workflow ?? "",
      ),
    },
    hasSubstantiveBusinessContext,
    ...(refinementContext ? {
      refinementEvidence: {
        section: refinementContext.metadata.section,
        activeEvidenceSourceIds: refinementContext.activeEvidenceSourceIds,
      },
    } : {}),
    // Business-profile currency is not provider account currency. Leave it unset
    // until the user selects a real advertising account.
    trustedCurrencyCode: null,
    trustedPlanningBudgetAmount: profile.monthlyAdBudget ?? null,
    trustedPlanningCurrencyCode: profile.currency ?? null,
    trustedPlanningTargetMarkets: profile.targetLocations ?? [],
  } as const;
  let blueprint: AiCampaignBlueprint;
  try {
    let candidateBlueprint: unknown = parsed;
    if (refinementRequest) {
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("The AI response did not contain a blueprint object.");
      }
      const parsedRecord = parsed as Record<string, unknown>;
      const responseKeys = Object.keys(parsedRecord);
      if (responseKeys.length !== 1 || responseKeys[0] !== refinementRequest.section) {
        throw new Error("The AI response must contain only the requested blueprint section.");
      }
      // Only the selected section is taken from the model response. All other
      // fields remain based on the saved validated draft. The server may update
      // website/research metadata when the Business Profile website has changed.
      candidateBlueprint = mergeAiCampaignBlueprintSection(
        refinementContext!.blueprint,
        refinementRequest.section,
        parsedRecord[refinementRequest.section],
      );
    }
    blueprint = validateAiCampaignBlueprint(candidateBlueprint, validationContext);
  } catch (validationError) {
    const issues = validationError && typeof validationError === "object" && "issues" in validationError
      ? (validationError as { issues?: Array<{ path?: string; message?: string }> }).issues ?? []
      : [];
    console.error("[AI Campaign Setup] Strict blueprint output failed AdSyntra validation:", {
      message: validationError instanceof Error ? validationError.message : "Validation failed",
      issues: issues.slice(0, 30),
      model: getAiTextModel(),
    });
    if (
      validationError instanceof AiCampaignSetupValidationError &&
      validationError.issues.some((issue) =>
        issue.path.startsWith("$.targeting.includedLocations") ||
        issue.path.startsWith("$.targeting.excludedLocations"),
      ) &&
      !validationError.issues.some((issue) =>
        issue.message.includes("not present in the trusted research bundle") ||
        issue.message.includes("historical or not current"),
      )
    ) {
      throw new AiCampaignDraftGenerationError(
        refinementRequest
          ? "The targeting refinement included locations that are not supported by the current user-selected markets or a unique provider geographic lookup. Preserve selected locations, explicitly request market expansion, and resolve any ambiguous place before retrying; the saved draft was not changed."
          : "The AI draft included locations that are not supported by the current user-selected markets. Update the Business Profile with the intended target locations and regenerate the draft; no draft was saved.",
        422,
      );
    }
    // Do not issue a second Groq request here. A second completion in the same
    // TPM window can fail with 429 after the primary response has consumed it.
    // Strict Structured Outputs handles schema completeness in the primary call;
    // business-rule failures are rejected instead of being guessed or repaired.
    throw new AiCampaignDraftGenerationError(
      "The AI campaign blueprint did not pass AdSyntra's business checks. No campaign draft was saved. Review the supplied business details and retry.",
      502,
    );
  }

  const capabilityResolution = resolveBlueprintCampaignCapabilities(blueprint, intake);
  const generatedAt = new Date().toISOString();
  const providerDrafts = buildAiProviderCampaignDrafts(blueprint, capabilityResolution, generatedAt);
  return {
    blueprint,
    capabilityResolution,
    providerDrafts,
    metadata: {
      schemaVersion: AI_CAMPAIGN_BLUEPRINT_SCHEMA_VERSION,
      promptVersion: refinementRequest
        ? AI_CAMPAIGN_SECTION_REFINEMENT_PROMPT_VERSION
        : AI_CAMPAIGN_SETUP_PROMPT_VERSION,
      model: getAiTextModel(),
      generatedAt,
      researchStatus,
      researchLimitations,
      ...(refinementContext ? { refinementContext: refinementContext.metadata } : {}),
    },
  };
}
