import assert from "node:assert/strict";
import test from "node:test";

import {
  onboardingResumePath,
  resolveOnboardingGateStatus,
  type OnboardingGateDependencies,
} from "./onboarding-gate-status.service.js";

test("resumes both beginner and existing_accounts runs to Business Details while on business_profile", () => {
  assert.equal(
    onboardingResumePath({
      id: "run-1",
      mode: "beginner",
      status: "awaiting_business_profile",
      currentStep: "business_profile",
    }),
    "/onboarding/beginner?onboardingRunId=run-1",
  );
  assert.equal(
    onboardingResumePath({
      id: "run-2",
      mode: "existing_accounts",
      status: "awaiting_business_profile",
      currentStep: "business_profile",
    }),
    "/onboarding/beginner?onboardingRunId=run-2",
  );
});

test("resumes existing_accounts runs past business_profile to Ads Account Connectivity", () => {
  assert.equal(
    onboardingResumePath({
      id: "run-3",
      mode: "existing_accounts",
      status: "awaiting_connections",
      currentStep: "provider_connection",
    }),
    "/onboarding/assets?onboardingRunId=run-3",
  );
  assert.equal(
    onboardingResumePath({
      id: "run-4",
      mode: "beginner",
      status: "awaiting_connections",
      currentStep: "provider_connection",
    }),
    "/onboarding/assets?onboardingRunId=run-4",
  );
});

test("resumes existing_accounts runs on ai_campaign_draft to AI Campaign Review", () => {
  assert.equal(
    onboardingResumePath({
      id: "run-4b",
      mode: "existing_accounts",
      status: "awaiting_asset_decisions",
      currentStep: "ai_campaign_draft",
    }),
    "/onboarding/ai-campaign?onboardingRunId=run-4b",
  );
});

test("gate marks onboarding COMPLETE when an existing_accounts run is completed", async () => {
  const deps: OnboardingGateDependencies = {
    enforcementEnabled: () => true,
    listRuns: async () => [
      {
        id: "run-5",
        mode: "existing_accounts",
        status: "completed",
        currentStep: "workspace",
      },
    ],
    hasCampaigns: async () => false,
    hasConnectedAccount: async () => true,
  };

  const status = await resolveOnboardingGateStatus("user_1", deps);
  assert.equal(status.state, "COMPLETE");
  assert.equal(status.reason, "COMPLETED_RUN");
});
