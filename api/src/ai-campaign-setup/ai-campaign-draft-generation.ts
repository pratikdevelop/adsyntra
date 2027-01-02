import type { OnboardingAiCampaignDraftGeneration } from "../services/onboarding/onboarding-run.types.js";

/**
 * The default AI draft is currently generated in the onboarding request.
 * A bounded lease lets a later request recover the run after a process crash.
 */
export const AI_CAMPAIGN_DRAFT_GENERATION_LEASE_MS = 5 * 60 * 1000;

export function isAiCampaignDraftGenerationLeaseExpired(
  generation: OnboardingAiCampaignDraftGeneration | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!generation || generation.status !== "GENERATING") return false;

  const startedAt = generation.startedAt instanceof Date
    ? generation.startedAt.getTime()
    : new Date(generation.startedAt as unknown as string).getTime();

  // A malformed timestamp must not hold the generation lock indefinitely.
  if (!Number.isFinite(startedAt)) return true;

  return now.getTime() - startedAt >= AI_CAMPAIGN_DRAFT_GENERATION_LEASE_MS;
}
