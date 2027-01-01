import type { AiModelResponseFormat } from "./ai-model.adapter.js";

export type AiTaskId =
  | "campaign-insights.deep-analysis"
  | "campaign-setup.blueprint-generation"
  | "campaign-setup.section-refinement"
  | "ai-creative.copy"
  | "campaign-template.ranking"
  | "campaign-template.personalization"
  | "campaign-template.keyword-assistance"
  | "campaign-template.custom-generation";

export interface AiTaskDataContract {
  allowedInputData: readonly string[];
  excludedInputData: readonly string[];
  inputRetention: "ephemeral_in_gateway";
  outputRetention: "caller_managed";
  gatewayUsageMetadataRetentionDays: 30;
}

const EXCLUDED_AI_INPUT_DATA = [
  "OAuth access tokens and refresh tokens",
  "Provider credentials, API keys, client secrets and private keys",
  "Passwords, authorization headers and bearer tokens",
  "Raw customer, user, audience-member, recipient or contact lists",
] as const;

/**
 * Non-text AI providers have their own processing path, but still need an
 * explicit data contract. These tasks use the shared input-policy guard
 * without being routed through the text completion gateway.
 */
export interface ExternalAiTaskDataContract {
  modality: "image" | "video";
  provider: "configured-image-provider" | "configured-video-provider";
  allowedInputData: readonly string[];
  excludedInputData: readonly string[];
  inputRetention: "provider_terms";
  outputRetention: "caller_managed";
  applicationPromptLogging: "metadata_only";
  promptId: string;
  promptVersion: string;
  inputSchemaId: string;
  dailyLimitEnvVar: string;
  dailyLimit: number;
  burstLimit: number;
  burstWindowMs: number;
}

export const EXTERNAL_AI_TASK_DATA_CONTRACTS = {
  "ai-creative.image": {
    modality: "image",
    provider: "configured-image-provider",
    allowedInputData: [
      "Advertiser-entered creative brief and business or brand name",
      "Advertiser-supplied product or service description and selected creative style",
      "Selected campaign target, ad format, aspect ratio and approved creative instructions",
      "Public destination URL only when supplied as creative context",
      "Advertiser-selected public or temporary reference image URLs submitted for this generation",
    ],
    excludedInputData: EXCLUDED_AI_INPUT_DATA,
    inputRetention: "provider_terms",
    outputRetention: "caller_managed",
    applicationPromptLogging: "metadata_only",
    promptId: "ai-creative.image-generation",
    promptVersion: "v1",
    inputSchemaId: "ai-creative-image-request.v1",
    dailyLimitEnvVar: "AI_CREATIVE_IMAGE_DAILY_LIMIT",
    dailyLimit: 30,
    burstLimit: 10,
    burstWindowMs: 60_000,
  },
  "ai-creative.video": {
    modality: "video",
    provider: "configured-video-provider",
    allowedInputData: [
      "Advertiser-entered creative brief and business or brand name",
      "Advertiser-supplied product or service description and selected creative style",
      "Selected video aspect ratio and duration",
      "Public destination URL only when supplied as creative context",
    ],
    excludedInputData: EXCLUDED_AI_INPUT_DATA,
    inputRetention: "provider_terms",
    outputRetention: "caller_managed",
    applicationPromptLogging: "metadata_only",
    promptId: "ai-creative.video-generation",
    promptVersion: "v1",
    inputSchemaId: "ai-creative-video-request.v1",
    dailyLimitEnvVar: "AI_CREATIVE_VIDEO_DAILY_LIMIT",
    dailyLimit: 20,
    burstLimit: 10,
    burstWindowMs: 60_000,
  },
} as const satisfies Record<string, ExternalAiTaskDataContract>;

export type ExternalAiTaskId = keyof typeof EXTERNAL_AI_TASK_DATA_CONTRACTS;
export type AiGatewayTaskId = AiTaskId | ExternalAiTaskId;

export function getExternalAiTaskDefinition(taskId: ExternalAiTaskId): ExternalAiTaskDataContract {
  return EXTERNAL_AI_TASK_DATA_CONTRACTS[taskId];
}

function taskDataContract(allowedInputData: readonly string[]): AiTaskDataContract {
  return {
    allowedInputData,
    excludedInputData: EXCLUDED_AI_INPUT_DATA,
    inputRetention: "ephemeral_in_gateway",
    outputRetention: "caller_managed",
    gatewayUsageMetadataRetentionDays: 30,
  };
}

export interface AiTaskDefinition {
  id: AiTaskId;
  dataContract: AiTaskDataContract;
  promptId: string;
  promptVersion: string;
  modelEnvVar: "AI_TEXT_MODEL";
  inputSchemaId: string;
  outputSchemaId: string;
  maxTokens: number;
  timeoutMs: number;
  dailyLimitEnvVar: string;
  dailyLimit: number;
  burstLimit: number;
  burstWindowMs: number;
  allowedOutputFields: readonly string[];
  /** Strict schemas are only sent to providers/models documented to support them. */
  strictResponseModels?: readonly string[];
  strictResponseFormat?: AiModelResponseFormat;
  repairPolicy: "none" | "one-validation-repair";
  cacheTtlMs: number;
}

const TASKS: Record<AiTaskId, AiTaskDefinition> = {
  "campaign-insights.deep-analysis": {
    id: "campaign-insights.deep-analysis",
    dataContract: taskDataContract([
      "Selected campaign performance aggregates and period-over-period metrics",
      "Provider attribution/report-time metadata and currency/timezone",
      "Aggregated ad/ad-group/ad-set/asset-group and audience/placement/device/keyword breakdowns",
      "Evidence-backed deterministic findings and advisory recommendations",
      "Verified provider-native campaign budget guidance when available",
    ]),
    promptId: "campaign-insights.deep-analysis",
    promptVersion: "v1",
    modelEnvVar: "AI_TEXT_MODEL",
    inputSchemaId: "campaign-insight-analysis-context.v1",
    outputSchemaId: "campaign-insight-narrative.v1",
    maxTokens: 3_200,
    timeoutMs: 30_000,
    dailyLimitEnvVar: "CAMPAIGN_INSIGHTS_AI_DAILY_LIMIT",
    dailyLimit: 30,
    burstLimit: 12,
    burstWindowMs: 60_000,
    allowedOutputFields: ["deepAnalysis", "recommendations"],
    repairPolicy: "one-validation-repair",
    cacheTtlMs: 0,
  },
  "campaign-setup.blueprint-generation": {
    id: "campaign-setup.blueprint-generation",
    dataContract: taskDataContract([
      "Advertiser-entered campaign intake, goals and selected providers",
      "Business Profile fields required for campaign planning (business name, industry, model, product/service, differentiator, workflow)",
      "User-selected campaign markets, planning budget and currency",
      "Limited public website evidence excerpts and source metadata",
    ]),
    promptId: "ai-campaign-setup.blueprint",
    promptVersion: "2.2.0",
    modelEnvVar: "AI_TEXT_MODEL",
    inputSchemaId: "ai-campaign-intake-and-evidence.v1",
    outputSchemaId: "ai-campaign-blueprint.1.2.0",
    maxTokens: 5_500,
    timeoutMs: 30_000,
    dailyLimitEnvVar: "AI_CAMPAIGN_DRAFT_DAILY_LIMIT",
    dailyLimit: 10,
    burstLimit: 8,
    burstWindowMs: 60_000,
    allowedOutputFields: [
      "schemaVersion", "status", "businessProfile", "research", "strategy",
      "targeting", "messaging", "campaignDefaults", "providerRecommendations",
      "review", "planningForecast",
    ],
    repairPolicy: "one-validation-repair",
    cacheTtlMs: 0,
  },
  "campaign-setup.section-refinement": {
    id: "campaign-setup.section-refinement",
    dataContract: taskDataContract([
      "Advertiser-entered refinement instruction and the requested saved blueprint section",
      "Business Profile campaign-planning context",
      "Only the active, limited website/profile evidence sources needed for the requested section",
      "Campaign planning defaults and user-confirmed markets relevant to the section",
    ]),
    promptId: "ai-campaign-setup.section-refinement",
    promptVersion: "1.1.0",
    modelEnvVar: "AI_TEXT_MODEL",
    inputSchemaId: "ai-campaign-refinement-context.v1",
    outputSchemaId: "ai-campaign-refinement-section.1.1.0",
    maxTokens: 1_800,
    timeoutMs: 30_000,
    dailyLimitEnvVar: "AI_CAMPAIGN_REFINEMENT_DAILY_LIMIT",
    dailyLimit: 40,
    burstLimit: 12,
    burstWindowMs: 60_000,
    allowedOutputFields: ["targeting", "messaging"],
    repairPolicy: "one-validation-repair",
    cacheTtlMs: 0,
  },
  "ai-creative.copy": {
    id: "ai-creative.copy",
    dataContract: taskDataContract([
      "Advertiser-entered creative brief and brand/product description",
      "Public destination URL supplied for the creative",
      "Selected provider, objective, campaign type, ad format and capability requirements",
      "Selected template ad message/seed copy and approved creative instructions",
    ]),
    promptId: "ai-creative.copy-generation",
    promptVersion: "v2",
    modelEnvVar: "AI_TEXT_MODEL",
    inputSchemaId: "ai-creative-brief-and-target.v1",
    outputSchemaId: "ai-creative-copy-pack.v2",
    maxTokens: 1_600,
    timeoutMs: 45_000,
    dailyLimitEnvVar: "AI_CREATIVE_COPY_DAILY_LIMIT",
    dailyLimit: 30,
    burstLimit: 10,
    burstWindowMs: 60_000,
    allowedOutputFields: [
      "headline", "primaryText", "longHeadline", "headlines",
      "longHeadlines", "descriptions", "primaryTexts", "callToAction",
      "googleCallouts", "displayPath1", "displayPath2",
      "cardHeadlines", "cardDescriptions", "cardCallToActions",
    ],
    strictResponseModels: ["openai/gpt-oss-120b"],
    strictResponseFormat: {
      type: "json_schema",
      json_schema: {
        name: "ai_creative_copy_pack",
        strict: true,
        schema: {
          type: "object",
          properties: {
            googleCallouts: { type: "array", items: { type: "string" } },
            headline: { type: "string" },
            primaryText: { type: "string" },
            longHeadline: { type: "string" },
            headlines: { type: "array", items: { type: "string" } },
            longHeadlines: { type: "array", items: { type: "string" } },
            descriptions: { type: "array", items: { type: "string" } },
            primaryTexts: { type: "array", items: { type: "string" } },
            displayPath1: { type: "string" },
            displayPath2: { type: "string" },
            cardHeadlines: { type: "array", items: { type: "string" } },
            cardDescriptions: { type: "array", items: { type: "string" } },
            cardCallToActions: {
              type: "array",
              items: {
                type: "string",
                enum: ["SHOP_NOW", "LEARN_MORE", "SIGN_UP", "CONTACT_US", "DOWNLOAD"],
              },
            },
            callToAction: {
              type: "string",
              enum: ["SHOP_NOW", "LEARN_MORE", "SIGN_UP", "CONTACT_US", "DOWNLOAD"],
            },
          },
          required: [
            "googleCallouts",
            "headline",
            "primaryText",
            "longHeadline",
            "headlines",
            "longHeadlines",
            "descriptions",
            "primaryTexts",
            "displayPath1",
            "displayPath2",
            "cardHeadlines",
            "cardDescriptions",
            "cardCallToActions",
            "callToAction",
          ],
          additionalProperties: false,
        },
      },
    },
    repairPolicy: "one-validation-repair",
    cacheTtlMs: 0,
  },
  "campaign-template.ranking": {
    id: "campaign-template.ranking",
    dataContract: taskDataContract([
      "Minimized advertiser business facts needed to rank eligible template candidates",
      "Reviewed campaign-template catalog metadata and eligible candidate identifiers",
    ]),
    promptId: "campaign-template.ranking",
    promptVersion: "v1",
    modelEnvVar: "AI_TEXT_MODEL",
    inputSchemaId: "campaign-template-candidates-and-advertiser-facts.v1",
    outputSchemaId: "campaign-template-ranking.v1",
    maxTokens: 700,
    timeoutMs: 4_500,
    dailyLimitEnvVar: "AI_TEMPLATE_RANKING_DAILY_LIMIT",
    dailyLimit: 30,
    burstLimit: 20,
    burstWindowMs: 60_000,
    allowedOutputFields: ["ranked"],
    repairPolicy: "one-validation-repair",
    cacheTtlMs: 60_000,
  },
  "campaign-template.personalization": {
    id: "campaign-template.personalization",
    dataContract: taskDataContract([
      "Business Profile evidence summaries and the advertiser-supplied business name",
      "Limited public website evidence excerpts, source IDs and source metadata",
      "The six Template Finder fields requested for evidence-backed personalization",
    ]),
    promptId: "campaign-template.personalization",
    promptVersion: "v1",
    modelEnvVar: "AI_TEXT_MODEL",
    inputSchemaId: "trusted-business-profile-evidence.v1",
    outputSchemaId: "campaign-template-personalization.v1",
    maxTokens: 1_800,
    timeoutMs: 18_000,
    dailyLimitEnvVar: "AI_PERSONALIZATION_DAILY_LIMIT",
    dailyLimit: 30,
    burstLimit: 12,
    burstWindowMs: 60_000,
    allowedOutputFields: ["suggestions"],
    repairPolicy: "one-validation-repair",
    cacheTtlMs: 0,
  },
  "campaign-template.keyword-assistance": {
    id: "campaign-template.keyword-assistance",
    dataContract: taskDataContract([
      "Advertiser-provided business and campaign context",
      "Reviewed campaign-template keyword themes",
      "The advertiser-entered positive keywords needed to avoid duplicate suggestions",
      "Google Ads keyword syntax and length constraints",
    ]),
    promptId: "campaign-template.keyword-assistance",
    promptVersion: "v1",
    modelEnvVar: "AI_TEXT_MODEL",
    inputSchemaId: "campaign-template-keyword-assistance-context.v1",
    outputSchemaId: "campaign-template-keyword-assistance-response.v1",
    maxTokens: 2_600,
    timeoutMs: 18_000,
    dailyLimitEnvVar: "AI_KEYWORD_ASSISTANCE_DAILY_LIMIT",
    dailyLimit: 60,
    burstLimit: 8,
    burstWindowMs: 60_000,
    allowedOutputFields: ["suggestions"],
    repairPolicy: "one-validation-repair",
    cacheTtlMs: 0,
  },
  "campaign-template.custom-generation": {
    id: "campaign-template.custom-generation",
    dataContract: taskDataContract([
      "Advertiser-entered business name, description and optional campaign details",
      "Unmatched search query or campaign plan objective and provider filter",
      "Non-sensitive Business Profile attributes such as industry, business model and currency",
    ]),
    promptId: "campaign-template.custom-generation",
    promptVersion: "v1",
    modelEnvVar: "AI_TEXT_MODEL",
    inputSchemaId: "campaign-template-custom-generation-context.v1",
    outputSchemaId: "campaign-template-custom-generation-response.v1",
    maxTokens: 2_800,
    timeoutMs: 25_000,
    dailyLimitEnvVar: "AI_CUSTOM_TEMPLATE_DAILY_LIMIT",
    dailyLimit: 20,
    burstLimit: 6,
    burstWindowMs: 60_000,
    allowedOutputFields: [
      "name",
      "description",
      "useCaseLabel",
      "subIndustry",
      "summary",
      "productCategories",
      "businessModels",
      "notSuitableFor",
      "businessProblem",
      "primaryAction",
      "whyThisFits",
      "whenToUse",
      "whenNotToUse",
      "bestFor",
      "avoidIf",
      "messageAngles",
      "audienceSegments",
      "googleHeadlines",
      "googleDescriptions",
      "googleKeywordThemes",
      "googleNegativeKeywords",
      "googleSitelinks",
      "googleCallouts",
      "metaPrimaryText",
      "metaHeadline",
      "metaDescription",
      "metaCallToAction",
      "metaCopyVariants",
      "creative",
      "mustCustomize",
      "recommendationReason",
    ],
    repairPolicy: "one-validation-repair",
    cacheTtlMs: 0,
  },
};

export function getAiTaskDefinition(taskId: AiTaskId): AiTaskDefinition {
  const definition = TASKS[taskId];
  if (!definition) throw new Error("Unknown AI task: " + String(taskId));
  return definition;
}

export function listAiTaskDefinitions(): AiTaskDefinition[] {
  return Object.values(TASKS).map((task) => ({ ...task, allowedOutputFields: [...task.allowedOutputFields] }));
}
