import { createHash } from "node:crypto";
import axios from "axios";
import type { BusinessProfile } from "../models/business-profile.model.js";
import { GROQ_BASE_URL, GROQ_TEXT_MODEL } from "../types/ai-creative.types.js";
import {
  createUserInputEvidenceSource,
  validateAiCampaignBlueprint,
  validateAiCampaignSetupIntake,
} from "./ai-campaign-setup.validation.js";
import {
  AI_CAMPAIGN_BLUEPRINT_SCHEMA_VERSION,
  AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA,
  toGroqStrictJsonSchema,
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
import { resolveBlueprintCampaignCapabilities } from "./mapping/campaign-capability.resolver.js";
import { buildAiProviderCampaignDrafts, type AiProviderCampaignDrafts } from "./mapping/provider-draft.builder.js";
import { researchBusinessWebsite } from "./website-research/website-research.service.js";
import type { WebsiteResearchResult } from "./website-research/website-research.types.js";

const MAX_MODEL_EVIDENCE_SOURCES = 3;
const WEBSITE_RESEARCH_MAX_PAGES = 3;
const WEBSITE_RESEARCH_MAX_DURATION_MS = 9_000;
const GROQ_REQUEST_TIMEOUT_MS = 30_000;
const GROQ_MAX_BLUEPRINT_COMPLETION_TOKENS = 4_500;

export class AiCampaignDraftGenerationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = "AiCampaignDraftGenerationError";
    this.statusCode = statusCode;
  }
}

export interface GenerateOnboardingAiCampaignDraftInput {
  profile: BusinessProfile;
  primaryGoal?: string;
  selectedProviders?: string[];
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
  trustedEvidenceSources: AiCampaignSetupEvidenceSource[];
  activeEvidenceSourceIds: string[];
  researchStatus: WebsiteResearchResult["status"];
  researchLimitations: string[];
  metadata: NonNullable<GeneratedOnboardingAiCampaignDraft["metadata"]["refinementContext"]>;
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
    currentWebsiteSources = priorSources.filter((source) => websiteEvidenceMatchesUrl(source, currentWebsiteUrl));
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
): Promise<GeneratedOnboardingAiCampaignDraft> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new AiCampaignDraftGenerationError(
      "AI campaign generation is not configured yet. Add GROQ_API_KEY to the API environment, or continue without the AI draft.",
      503,
    );
  }

  const profile = input.profile;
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

  if (input.refinement) {
    refinementContext = await prepareAiCampaignSectionRefinementContext(
      profile,
      input.refinement.existingBlueprint,
      input.refinement.section,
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
      research = await researchBusinessWebsite(profile.websiteUrl ?? null, {
        maxPages: WEBSITE_RESEARCH_MAX_PAGES,
        maxDurationMs: WEBSITE_RESEARCH_MAX_DURATION_MS,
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

  const userPrompt = buildBlueprintGenerationUserPrompt({
    intake,
    evidenceSources: trustedEvidenceSources,
    schemaVersion: AI_CAMPAIGN_BLUEPRINT_SCHEMA_VERSION,
    researchStatus,
    researchLimitations: researchLimitations.slice(0, 4).map((item) => item.slice(0, 180)),
    ...(input.refinement && refinementContext ? {
      refinement: {
        ...input.refinement,
        existingBlueprint: refinementContext.blueprint,
        activeEvidenceSourceIds: refinementContext.activeEvidenceSourceIds,
      },
    } : {}),
  });
  const systemPrompt = [
    AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1,
    "The primary campaign goal may be absent. When it is absent, use UNKNOWN; do not silently choose a business goal.",
    "No advertising account is connected in this onboarding stage. Treat all campaign/provider choices as a planning draft only.",
    "Use user-entered marketing context as evidence, but do not turn registered address or operational service areas into target locations without explicit campaign targeting confirmation.",
    "If product/service facts are available from the user profile or permitted website evidence, you may propose draft messaging. Never introduce unsupported claims, discounts, prices, guarantees or performance promises.",
    "Return every required top-level section. Never omit a section because information is unknown; use the schema's UNKNOWN enum, null values, empty arrays, and explicit status fields instead.",
    "Required top-level keys, exactly: schemaVersion, status, businessProfile, research, strategy, targeting, messaging, campaignDefaults, providerRecommendations, review.",
    "Required nested sections: businessProfile must include industry, businessModel, offerings, valueProposition, differentiators, customerProblems, serviceArea and evidenceIds; research must include status, sources, limitations and conflicts; strategy must include primaryGoal, conversionEvent, funnelStage, summary, recommendedChannels, audiences, keywordThemes, negativeKeywordThemes and confidence; targeting must include geoStatus, includedLocations, excludedLocations, languageCodes, audienceThemes, keywordThemes, requiresUserConfirmation and notes; messaging must include tone, angles, valuePropositions, headlines, primaryTexts, descriptions, callToActionSuggestions and evidenceIds; campaignDefaults must include campaignName, dailyBudgetMinor, currencyCode, budgetStatus, startDate, endDate and scheduleStatus; providerRecommendations must include BOTH googleAds and metaAds objects, even when not selected (set recommended=false and all enum fields to UNKNOWN or NOT_RECOMMENDED as appropriate); review must include readiness, blockingQuestions, warnings and requiredConfirmations.",
    "Use null for unknown nullable values and [] for unknown list values. Do not omit keys. For each nested object, include every required property even when its value is UNKNOWN, null, false, or an empty array.",
    "Campaign taxonomy: the schema permits SEARCH, DISPLAY, PERFORMANCE_MAX, DEMAND_GEN, SHOPPING, APP and HOTEL, plus UNKNOWN/NOT_RECOMMENDED. Only recommend a type present in the current AdSyntra capability registry; the resolver is authoritative and may mark a schema-valid type unsupported. Google Search uses responsive-search text assets; Display uses responsive display image/text assets; Performance Max uses an asset-group bundle; Demand Gen uses its eligible multi-asset formats. Shopping, App and Hotel require dedicated feed/app/hotel account prerequisites and must remain NOT_RECOMMENDED when those prerequisites or a connected registry workflow are absent. Do not pretend a single image satisfies all required assets.",
    "Meta objective candidates use current outcome objectives: OUTCOME_SALES, OUTCOME_LEADS, OUTCOME_TRAFFIC, OUTCOME_AWARENESS, OUTCOME_ENGAGEMENT and OUTCOME_APP_PROMOTION. Select destination and optimization only when compatible; otherwise UNKNOWN. Meta creative formats are objective/placement dependent; single image, single video, carousel and catalog are distinct formats and must not be mixed as if interchangeable.",
    "Creative planning must distinguish creative format from generated asset type. The single-image generation stage only creates one image; it must not claim to have created video, carousel cards, product catalogs, app assets, logos or other missing media. Identify missing provider-specific assets in review warnings/blockingQuestions.",
    "Keep the blueprint concise: at most 2 offerings, 2 audiences and 3 values in other recommendation/copy arrays. Use short, specific sentences.",
    "The strict JSON Schema supplied in response_format is authoritative. Return every required key and do not add properties.",
    ...(input.refinement && refinementContext ? [
      "Targeted refinement mode is active for the " + input.refinement.section + " section only.",
      "Use the saved validated blueprint in the user message as the source of all unchanged context. Apply the advertiser's refinement instruction only to the requested section.",
      "Do not change business identity, website URL, offerings, selected campaign goal, provider recommendations, campaign type, optimization, budget, currency or dates.",
      "For evidence references in the requested section, use only activeEvidenceSourceIds in the user message. Historical sources may remain referenced only by unchanged sections.",
      "Never infer target locations from the registered address or service areas; user-selected campaign target locations are evidence for suggestions only and suggested geography requires confirmation.",
      "Every evidenceIds value must reference the exact trusted evidence IDs supplied in the user message. User instructions are not evidence.",
    ] : []),
  ].join("\n\n");

  let raw: string;
  try {
    const response = await axios.post(
      `${GROQ_BASE_URL.replace(/\/+$/, "")}/chat/completions`,
      {
        model: GROQ_TEXT_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.15,
        // Groq's on-demand TPM preflight accounts for the request context and
        // reserved completion together. Keep the output reservation bounded.
        max_completion_tokens: GROQ_MAX_BLUEPRINT_COMPLETION_TOKENS,
        ...(GROQ_TEXT_MODEL.startsWith("openai/gpt-oss-")
          ? { reasoning_format: "hidden", reasoning_effort: "low" }
          : {}),
        response_format: /^openai\/gpt-oss-(20b|120b)$/.test(GROQ_TEXT_MODEL)
          ? {
              type: "json_schema",
              json_schema: {
                name: "ai_campaign_blueprint_v1",
                strict: true,
                schema: toGroqStrictJsonSchema(AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA),
              },
            }
          : { type: "json_object" },
      },
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        timeout: GROQ_REQUEST_TIMEOUT_MS,
      },
    );
    const choice = response.data?.choices?.[0];
    if (choice?.finish_reason === "length") {
      throw new AiCampaignDraftGenerationError("The AI response reached its output-token limit before completing the blueprint. Reduce the supplied business context or increase the Groq project token allowance.", 502);
    }
    const content = choice?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new AiCampaignDraftGenerationError("The AI provider returned an empty campaign draft.", 502);
    }
    raw = content;
  } catch (error) {
    if (error instanceof AiCampaignDraftGenerationError) throw error;
    if (axios.isAxiosError(error) && (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT")) {
      throw new AiCampaignDraftGenerationError("AI campaign generation timed out. You can retry or continue without the draft.", 504);
    }
    const providerStatus = axios.isAxiosError(error) ? error.response?.status : undefined;
    const providerData = axios.isAxiosError(error) ? error.response?.data as {
      error?: { message?: unknown };
      message?: unknown;
    } | undefined : undefined;
    const providerMessage = typeof providerData?.error?.message === "string"
      ? providerData.error.message
      : typeof providerData?.message === "string"
        ? providerData.message
        : error instanceof Error ? error.message : "Unknown AI provider error";

    console.error("[AI Campaign Setup] Blueprint generation request failed:", {
      message: providerMessage.slice(0, 500),
      status: providerStatus,
      model: GROQ_TEXT_MODEL,
      systemPromptChars: systemPrompt.length,
      userPromptChars: userPrompt.length,
      maxCompletionTokens: GROQ_MAX_BLUEPRINT_COMPLETION_TOKENS,
    });

    if (providerStatus === 401 || providerStatus === 403) {
      throw new AiCampaignDraftGenerationError("Groq authentication failed. Check that GROQ_API_KEY is valid and enabled for this project.", 502);
    }
    if (providerStatus === 429) {
      throw new AiCampaignDraftGenerationError("Groq rate limit or usage quota reached. Wait briefly, check your Groq limits, and retry.", 429);
    }
    if (providerStatus === 413) {
      throw new AiCampaignDraftGenerationError("The AI request still exceeds Groq's 8K tokens-per-minute limit. AdSyntra now sends a smaller schema and deduplicated website evidence; retry once with the latest API code. If it persists, check the logged prompt sizes and lower the configured model's request budget further.", 413);
    }
    if (providerStatus === 400) {
      throw new AiCampaignDraftGenerationError("Groq rejected the AI request. Check GROQ_TEXT_MODEL and the API log for the provider validation message.", 502);
    }
    throw new AiCampaignDraftGenerationError("AI campaign generation is temporarily unavailable. Check the API log for the Groq provider error and retry.", 502);
  }

  const parsed = parseModelJson(raw);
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
  } as const;
  let blueprint: AiCampaignBlueprint;
  try {
    let candidateBlueprint: unknown = parsed;
    if (input.refinement) {
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("The AI response did not contain a blueprint object.");
      }
      const parsedRecord = parsed as Record<string, unknown>;
      if (!(input.refinement.section in parsedRecord)) {
        throw new Error("The AI response did not include the requested blueprint section.");
      }
      // Only the selected section is taken from the model response. All other
      // fields remain based on the saved validated draft. The server may update
      // website/research metadata when the Business Profile website has changed.
      candidateBlueprint = mergeAiCampaignBlueprintSection(
        refinementContext!.blueprint,
        input.refinement.section,
        parsedRecord[input.refinement.section],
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
      model: GROQ_TEXT_MODEL,
    });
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
      promptVersion: AI_CAMPAIGN_SETUP_PROMPT_VERSION,
      model: GROQ_TEXT_MODEL,
      generatedAt,
      researchStatus,
      researchLimitations,
      ...(refinementContext ? { refinementContext: refinementContext.metadata } : {}),
    },
  };
}
