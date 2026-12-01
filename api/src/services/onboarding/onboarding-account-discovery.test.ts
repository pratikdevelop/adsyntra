import assert from "node:assert/strict";
import test from "node:test";

import { deriveOnboardingProviderProgress } from "./onboarding-account-discovery.service.js";

test("no selected provider stays on the connection step", () => {
  assert.deepEqual(
    deriveOnboardingProviderProgress([], [], []),
    { status: "awaiting_connections", currentStep: "provider_connection" },
  );
});

test("a selected provider without OAuth stays on the connection step", () => {
  assert.deepEqual(
    deriveOnboardingProviderProgress(["google"], [], []),
    { status: "awaiting_connections", currentStep: "provider_connection" },
  );
});

test("connected providers move to account discovery until each has been discovered", () => {
  assert.deepEqual(
    deriveOnboardingProviderProgress(["google", "meta"], ["google", "meta"], ["google"]),
    { status: "discovering", currentStep: "asset_discovery" },
  );
});

test("all selected providers discovered moves to asset review", () => {
  assert.deepEqual(
    deriveOnboardingProviderProgress(["google", "meta"], ["google", "meta"], ["google", "meta"]),
    { status: "awaiting_asset_decisions", currentStep: "asset_review" },
  );
});

test("a successful discovery with zero accounts can still complete discovery", () => {
  assert.deepEqual(
    deriveOnboardingProviderProgress(["google"], ["google"], ["google"]),
    { status: "awaiting_asset_decisions", currentStep: "asset_review" },
  );
});
