export type AiTaskId =
  | "campaign-insights.deep-analysis"
  | "campaign-setup.blueprint-generation"
  | "campaign-setup.section-refinement"
  | "ai-creative.copy"
  | "campaign-template.ranking"
  | "campaign-template.personalization"
  | "campaign-template.keyword-assistance";

export interface AiTaskDefinition {
  id: AiTaskId;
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
  repairPolicy: "none" | "one-validation-repair";
  cacheTtlMs: number;
}

const TASKS: Record<AiTaskId, AiTaskDefinition> = {
  "campaign-insights.deep-analysis": {
    id: "campaign-insights.deep-analysis",
    promptId: "campaign-insights.deep-analysis",
    promptVersion: "v1",
    modelEnvVar: "AI_TEXT_MODEL",
    inputSchemaId: "campaign-insight-analysis-context.v1",
    outputSchemaId: "campaign-insight-narrative.v1",
    maxTokens: 2_200,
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
    promptId: "ai-campaign-setup.blueprint",
    promptVersion: "2.0.0",
    modelEnvVar: "AI_TEXT_MODEL",
    inputSchemaId: "ai-campaign-intake-and-evidence.v1",
    outputSchemaId: "ai-campaign-blueprint.1.1.0",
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
    promptId: "ai-creative.copy-generation",
    promptVersion: "v1",
    modelEnvVar: "AI_TEXT_MODEL",
    inputSchemaId: "ai-creative-brief-and-target.v1",
    outputSchemaId: "ai-creative-copy-pack.v1",
    maxTokens: 1_600,
    timeoutMs: 45_000,
    dailyLimitEnvVar: "AI_CREATIVE_COPY_DAILY_LIMIT",
    dailyLimit: 30,
    burstLimit: 10,
    burstWindowMs: 60_000,
    allowedOutputFields: [
      "headline", "primaryText", "longHeadline", "headlines",
      "longHeadlines", "descriptions", "primaryTexts", "callToAction",
    ],
    repairPolicy: "one-validation-repair",
    cacheTtlMs: 0,
  },
  "campaign-template.ranking": {
    id: "campaign-template.ranking",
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
};

export function getAiTaskDefinition(taskId: AiTaskId): AiTaskDefinition {
  const definition = TASKS[taskId];
  if (!definition) throw new Error("Unknown AI task: " + String(taskId));
  return definition;
}

export function listAiTaskDefinitions(): AiTaskDefinition[] {
  return Object.values(TASKS).map((task) => ({ ...task, allowedOutputFields: [...task.allowedOutputFields] }));
}
