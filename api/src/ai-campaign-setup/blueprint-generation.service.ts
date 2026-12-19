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

const MAX_MODEL_EVIDENCE_SOURCES = 5;
const WEBSITE_RESEARCH_MAX_PAGES = 3;
const WEBSITE_RESEARCH_MAX_DURATION_MS = 9_000;
const GROQ_REQUEST_TIMEOUT_MS = 30_000;
const GROQ_MAX_BLUEPRINT_COMPLETION_TOKENS = 2_500;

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
  };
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

function buildProfileEvidenceSummary(profile: BusinessProfile): string {
  const marketing = profile.marketingContext;
  const fields = [
    `Business name (user-confirmed): ${profile.businessName}`,
    `Industry (user-confirmed): ${profile.industry?.label ?? profile.industry?.code ?? "Not provided"}`,
    `Business model (user-confirmed): ${profile.businessModel}`,
    profile.description?.trim() ? `Business description (user-provided): ${profile.description.trim()}` : "",
    marketing?.productOrService?.trim() ? `Products or services (user-provided): ${marketing.productOrService.trim()}` : "",
    marketing?.targetCustomer?.trim() ? `Target customer (user-provided): ${marketing.targetCustomer.trim()}` : "",
    marketing?.differentiator?.trim() ? `Differentiator (user-provided): ${marketing.differentiator.trim()}` : "",
    marketing?.workflow?.trim() ? `Customer use case or workflow (user-provided): ${marketing.workflow.trim()}` : "",
    profile.websiteUrl?.trim() ? `Website supplied by user: ${profile.websiteUrl.trim()}` : "No website URL was provided.",
    profile.address?.locality || profile.address?.administrativeArea
      ? `Registered business location (operational context only, not campaign targeting): ${[profile.address.locality, profile.address.administrativeArea, profile.address.countryCode].filter(Boolean).join(", ")}`
      : "",
    profile.serviceAreas?.length
      ? `Operational service areas (not automatically campaign target locations): ${profile.serviceAreas.join(", ")}`
      : "",
  ];
  return fields.filter(Boolean).join("\n").slice(0, 8_000);
}


function compactJsonSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(compactJsonSchema);
  if (!value || typeof value !== "object") return value;

  const source = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of ["type", "enum", "required", "minimum", "maximum"] as const) {
    if (source[key] !== undefined) result[key] = source[key];
  }
  if (source.properties && typeof source.properties === "object" && !Array.isArray(source.properties)) {
    result.properties = Object.fromEntries(
      Object.entries(source.properties as Record<string, unknown>)
        .map(([key, child]) => [key, compactJsonSchema(child)]),
    );
  }
  if (source.items !== undefined) result.items = compactJsonSchema(source.items);
  return result;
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
      summary: source.summary.slice(0, 1_000),
    }));
  userInputSource.summary = profileSummary.slice(0, 2_800);
  const trustedEvidenceSources: AiCampaignSetupEvidenceSource[] = [
    userInputSource,
    ...websiteSources,
  ];

  const userPrompt = buildBlueprintGenerationUserPrompt({
    intake,
    evidenceSources: trustedEvidenceSources,
    schemaVersion: AI_CAMPAIGN_BLUEPRINT_SCHEMA_VERSION,
    researchStatus: research.status,
    researchLimitations: research.limitations.slice(0, 4).map((item) => item.slice(0, 180)),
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
    JSON.stringify(compactJsonSchema(AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA)),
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
        response_format: { type: "json_object" },
      },
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        timeout: GROQ_REQUEST_TIMEOUT_MS,
      },
    );
    const content = response.data?.choices?.[0]?.message?.content;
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
    // Business-profile currency is not provider account currency. Leave it unset
    // until the user selects a real advertising account.
    trustedCurrencyCode: null,
  } as const;
  let blueprint: AiCampaignBlueprint;
  try {
    blueprint = validateAiCampaignBlueprint(parsed, validationContext);
  } catch (firstError) {
    const firstIssues = firstError && typeof firstError === "object" && "issues" in firstError
      ? (firstError as { issues?: Array<{ path?: string; message?: string }> }).issues ?? []
      : [];
    console.warn("[AI Campaign Setup] Blueprint incomplete; requesting one bounded schema repair:", {
      message: firstError instanceof Error ? firstError.message : "Validation failed",
      issues: firstIssues.slice(0, 30),
    });

    // One bounded repair pass. Ask only for the missing/invalid top-level
    // sections instead of regenerating the entire blueprint; this keeps the
    // repair request within Groq's context/TPM budget.
    if (firstIssues.length === 0) {
      throw new AiCampaignDraftGenerationError("The AI campaign blueprint failed a business safety check. No campaign draft was saved.", 502);
    }
    const schemaRoot = AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA as unknown as {
      properties?: Record<string, unknown>;
    };
    const repairSections = [...new Set(firstIssues.flatMap((issue) => {
      const match = typeof issue.path === "string" ? /^\\$\\.([A-Za-z][A-Za-z0-9_]*)/.exec(issue.path) : null;
      return match?.[1] ? [match[1]] : [];
    }))].filter((key) => Boolean(schemaRoot.properties?.[key]));
    if (repairSections.length === 0) {
      throw new AiCampaignDraftGenerationError("The AI campaign blueprint could not be repaired safely. No campaign draft was saved.", 502);
    }
    const repairSchema = {
      type: "object",
      additionalProperties: false,
      properties: Object.fromEntries(repairSections.map((key) => [key, schemaRoot.properties?.[key]])),
      required: repairSections,
    };
    let repairedRaw: string;
    try {
      const repairResponse = await axios.post(
        `${GROQ_BASE_URL.replace(/\\/+$/, "")}/chat/completions`,
        {
          model: GROQ_TEXT_MODEL,
          messages: [
            { role: "system", content: [
              "You are AdSyntra's strict JSON blueprint repair function. Return only the requested missing/invalid sections as one JSON object. Include every required nested property in each requested section. Use UNKNOWN, null, false and [] when facts are unavailable. Preserve the supplied business facts and evidence references exactly. Never invent claims, prices, budgets, locations, evidence IDs or provider resources. Provider recommendations must be conservative and respect the supplied provider taxonomy.",
              "The output must match this JSON Schema exactly:",
              JSON.stringify(compactJsonSchema(repairSchema)),
            ].join("\n\n") },
            { role: "user", content: JSON.stringify({
              task: "Return only these missing or invalid top-level sections so AdSyntra can merge them into the existing blueprint.",
              sectionsToRepair: repairSections,
              originalBlueprint: parsed,
              validationIssues: firstIssues.slice(0, 40),
              trustedIntake: intake,
              trustedEvidenceSources,
              researchStatus: research.status,
              researchLimitations: research.limitations.slice(0, 4),
            }) },
          ],
          temperature: 0,
          max_completion_tokens: GROQ_MAX_BLUEPRINT_COMPLETION_TOKENS,
          ...(GROQ_TEXT_MODEL.startsWith("openai/gpt-oss-")
            ? { reasoning_format: "hidden", reasoning_effort: "low" }
            : {}),
          response_format: { type: "json_object" },
        },
        {
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          timeout: GROQ_REQUEST_TIMEOUT_MS,
        },
      );
      const repairedContent = repairResponse.data?.choices?.[0]?.message?.content;
      if (typeof repairedContent !== "string" || !repairedContent.trim()) {
        throw new Error("The AI provider returned an empty schema-repair response.");
      }
      repairedRaw = repairedContent;
    } catch (repairError) {
      console.error("[AI Campaign Setup] Blueprint schema repair request failed:", repairError);
      throw new AiCampaignDraftGenerationError("The AI could not complete the missing campaign blueprint sections. No campaign draft was saved.", 502);
    }

    try {
      const repairedSections = parseModelJson(repairedRaw);
      if (!repairedSections || typeof repairedSections !== "object" || Array.isArray(repairedSections)) {
        throw new Error("The AI schema repair did not return a JSON object.");
      }
      const mergedBlueprint = { ...(parsed as Record<string, unknown>), ...(repairedSections as Record<string, unknown>) };
      blueprint = validateAiCampaignBlueprint(mergedBlueprint, validationContext);
    } catch (repairValidationError) {
      const repairIssues = repairValidationError && typeof repairValidationError === "object" && "issues" in repairValidationError
        ? (repairValidationError as { issues?: unknown }).issues
        : undefined;
      console.error("[AI Campaign Setup] Blueprint schema repair still failed validation:", {
        message: repairValidationError instanceof Error ? repairValidationError.message : "Validation failed",
        issues: repairIssues,
      });
      throw new AiCampaignDraftGenerationError("The AI campaign blueprint remained incomplete after one automatic repair. No campaign draft was saved.", 502);
    }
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
      researchStatus: research.status,
      researchLimitations: research.limitations,
    },
  };
}
