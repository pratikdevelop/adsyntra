import assert from "node:assert/strict";
import test from "node:test";

import {
  parseCreateOnboardingRun,
  parseUpdateOnboardingRun,
} from "./onboarding-run.validation.js";

test("accepts a beginner onboarding run with an idempotency key", () => {
  assert.deepEqual(
    parseCreateOnboardingRun({ mode: "beginner", idempotencyKey: "onboard-run-1" }),
    { mode: "beginner", idempotencyKey: "onboard-run-1" },
  );
});

test("rejects an unknown onboarding mode and unexpected fields", () => {
  assert.throws(
    () => parseCreateOnboardingRun({ mode: "automatic", idempotencyKey: "run-1" }),
    /mode must be one of/,
  );
  assert.throws(
    () => parseCreateOnboardingRun({ mode: "beginner", idempotencyKey: "run-1", clerkUserId: "spoofed" }),
    /Unsupported field/,
  );
});

test("deduplicates provider selection and validates the primary goal", () => {
  assert.deepEqual(
    parseUpdateOnboardingRun({ primaryGoal: "SALES", selectedProviders: ["google", "meta", "google"] }),
    { primaryGoal: "SALES", selectedProviders: ["google", "meta"] },
  );
  assert.throws(
    () => parseUpdateOnboardingRun({ primaryGoal: "MAKE_MONEY" }),
    /primaryGoal must be one of/,
  );
});

test("accepts optional empty provider selection and rejects unsupported providers", () => {
  assert.deepEqual(
    parseUpdateOnboardingRun({ selectedProviders: [] }),
    { selectedProviders: [] },
  );
  assert.throws(
    () => parseUpdateOnboardingRun({ selectedProviders: ["tiktok"] }),
    /selectedProviders may contain only google or meta/,
  );
});
