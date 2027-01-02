export const AI_ONBOARDING_CREATIVE_GENERATION_LEASE_MS = 5 * 60 * 1000;

export interface OnboardingCreativeGenerationState {
  status?: string | null;
  startedAt?: Date | string | null;
}

/**
 * A saved GENERATING state must not lock an onboarding run forever if a worker
 * exited before persisting its generated creative. A malformed timestamp is
 * reclaimable; a fresh lease remains protected from duplicate generation.
 */
export function isOnboardingCreativeGenerationLeaseExpired(
  generation: OnboardingCreativeGenerationState | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!generation || generation.status !== "GENERATING") return false;

  const startedAt = generation.startedAt instanceof Date
    ? generation.startedAt.getTime()
    : generation.startedAt == null
      ? Number.NaN
      : new Date(generation.startedAt).getTime();

  if (!Number.isFinite(startedAt)) return true;
  return now.getTime() - startedAt >= AI_ONBOARDING_CREATIVE_GENERATION_LEASE_MS;
}

/**
 * Legacy SUCCEEDED records can exist without aiCreative when the generation
 * finished but the final onboarding draft write did not. They are safe to
 * regenerate because no saved creative exists to reuse.
 */
export function canRecoverOnboardingCreativeGeneration(
  generation: OnboardingCreativeGenerationState | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!generation || generation.status === "SUCCEEDED") return true;
  return isOnboardingCreativeGenerationLeaseExpired(generation, now);
}
