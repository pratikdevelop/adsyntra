import { AiCampaignDraftGenerationError } from "./blueprint-generation.service.js";
import { checkAiTaskQuota } from "../ai/ai-gateway.js";
import {
  consumeDailyAiQuota,
  recordDailyAiQuotaUsage,
  type AiUsageStore,
} from "../utils/ai-usage-limits.js";

export type AiDraftQuotaKind = "generation" | "refinement";

const QUOTAS: Record<AiDraftQuotaKind, { scope: string; envVar: string; defaultLimit: number; message: string }> = {
  generation: {
    scope: "onboarding-ai-draft-generation",
    envVar: "AI_CAMPAIGN_DRAFT_DAILY_LIMIT",
    defaultLimit: 10,
    message: "You have reached today's limit for AI campaign drafts. Your saved draft is still available, or you can continue without a new AI draft and try again tomorrow.",
  },
  refinement: {
    scope: "onboarding-ai-draft-refinement",
    envVar: "AI_CAMPAIGN_REFINEMENT_DAILY_LIMIT",
    defaultLimit: 40,
    message: "You have reached today's limit for AI section refinements. Your saved draft is unchanged; you can edit it manually or try again tomorrow.",
  },
};

/**
 * Counts one real model request for this advertiser and throws a 429
 * {@link AiCampaignDraftGenerationError} when the daily allowance is used up.
 * Call it after the generation lease is claimed and right before the model call,
 * so the route's existing error handling releases the lease and a reused,
 * already-saved draft never consumes quota.
 */
export async function enforceAiDraftDailyQuota(
  kind: AiDraftQuotaKind,
  userId: string,
  options: { store?: AiUsageStore; now?: () => Date } = {},
): Promise<void> {
  const quota = QUOTAS[kind];
  let result: Awaited<ReturnType<typeof consumeDailyAiQuota>>;
  try {
    result = await consumeDailyAiQuota(userId, {
      ...quota,
      ...options,
      failClosed: true,
    });
  } catch (error) {
    throw new AiCampaignDraftGenerationError(
      "AI usage limits are temporarily unavailable. Your saved draft is unchanged; please retry shortly.",
      503,
      "AI_QUOTA_STORE_UNAVAILABLE",
    );
  }
  if (!result.allowed) {
    throw new AiCampaignDraftGenerationError(quota.message, 429);
  }
}

export async function checkAiDraftDailyQuota(
  kind: AiDraftQuotaKind,
  userId: string,
  options: { store?: AiUsageStore; now?: () => Date } = {},
): Promise<void> {
  const quota = QUOTAS[kind];
  const taskId = kind === "generation"
    ? "campaign-setup.blueprint-generation"
    : "campaign-setup.section-refinement";
  let result: Awaited<ReturnType<typeof checkAiTaskQuota>>;
  try {
    result = await checkAiTaskQuota(taskId, userId, {
      ...(options.store ? { usageStore: options.store } : {}),
      ...(options.now ? { now: options.now } : {}),
    });
  } catch {
    throw new AiCampaignDraftGenerationError(
      "AI usage limits are temporarily unavailable. Your saved draft is unchanged; please retry shortly.",
      503,
      "AI_QUOTA_STORE_UNAVAILABLE",
    );
  }
  if (!result.allowed) {
    throw new AiCampaignDraftGenerationError(
      quota.message,
      429,
      "AI_DAILY_QUOTA_EXCEEDED",
    );
  }
}

export async function recordAiDraftDailyQuotaUsage(
  kind: AiDraftQuotaKind,
  userId: string,
  options: { store?: AiUsageStore; now?: () => Date } = {},
): Promise<number> {
  return recordDailyAiQuotaUsage(userId, { ...QUOTAS[kind], ...options });
}
