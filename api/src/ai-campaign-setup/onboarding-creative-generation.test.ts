import assert from "node:assert/strict";
import test from "node:test";

import {
  AI_ONBOARDING_CREATIVE_GENERATION_LEASE_MS,
  canRecoverOnboardingCreativeGeneration,
  isOnboardingCreativeGenerationLeaseExpired,
} from "./onboarding-creative-generation.js";

test("a fresh creative generation remains protected from duplicate requests", () => {
  const now = new Date("2026-12-23T10:00:00.000Z");
  const generation = {
    status: "GENERATING",
    startedAt: new Date(now.getTime() - 30_000),
  };

  assert.equal(isOnboardingCreativeGenerationLeaseExpired(generation, now), false);
  assert.equal(canRecoverOnboardingCreativeGeneration(generation, now), false);
});

test("an abandoned creative generation can be recovered after its lease expires", () => {
  const now = new Date("2026-12-23T10:00:00.000Z");
  const generation = {
    status: "GENERATING",
    startedAt: new Date(now.getTime() - AI_ONBOARDING_CREATIVE_GENERATION_LEASE_MS),
  };

  assert.equal(isOnboardingCreativeGenerationLeaseExpired(generation, now), true);
  assert.equal(canRecoverOnboardingCreativeGeneration(generation, now), true);
});

test("a malformed generation timestamp does not lock an existing onboarding run forever", () => {
  assert.equal(
    isOnboardingCreativeGenerationLeaseExpired({
      status: "GENERATING",
      startedAt: "not-a-date",
    }),
    true,
  );
});

test("a legacy SUCCEEDED state without a saved creative can be regenerated", () => {
  assert.equal(
    canRecoverOnboardingCreativeGeneration({
      status: "SUCCEEDED",
      startedAt: new Date("2026-12-22T10:00:00.000Z"),
    }),
    true,
  );
});

test("a terminal FAILED state is not automatically regenerated", () => {
  assert.equal(
    canRecoverOnboardingCreativeGeneration({
      status: "FAILED",
      startedAt: new Date("2026-12-22T10:00:00.000Z"),
    }),
    false,
  );
});

test("a legacy run without creative-generation metadata can start generation", () => {
  assert.equal(canRecoverOnboardingCreativeGeneration(undefined), true);
});
