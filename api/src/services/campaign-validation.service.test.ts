import assert from "node:assert/strict";
import test from "node:test";

import { parseCreateCampaignRequest } from "./campaign-validation.service.js";

const request = {
  name: "Test campaign",
  businessName: "Example Business",
  objective: "SALES",
  platforms: ["googleAds"],
  providers: {
    googleAds: {
      accountId: "1234567890",
      providerObjective: "SALES",
      providerCampaignType: "SEARCH",
      configuration: {},
    },
  },
};

test("accepts an optional onboarding run ID and campaign request ID", () => {
  assert.deepEqual(
    parseCreateCampaignRequest({
      ...request,
      onboardingRunId: "0123456789abcdef01234567",
      execution: {
        validateOnly: false,
        confirm: true,
        requestId: "ai-draft-request-1",
      },
    }),
    {
      name: "Test campaign",
      businessName: "Example Business",
      websiteUrl: null,
      description: null,
      objective: "SALES",
      platforms: ["googleAds"],
      providers: {
        googleAds: {
          accountId: "1234567890",
          providerObjective: "SALES",
          providerCampaignType: "SEARCH",
          requestedProviderApiTarget: null,
          configuration: {},
        },
      },
      execution: {
        validateOnly: false,
        confirm: true,
        requestId: "ai-draft-request-1",
      },
      onboardingRunId: "0123456789abcdef01234567",
    },
  );
});

test("leaves ordinary campaign requests unchanged when draft metadata is omitted", () => {
  const parsed = parseCreateCampaignRequest(request);
  assert.equal(parsed.onboardingRunId, undefined);
  assert.deepEqual(parsed.execution, { validateOnly: true, confirm: false });
});

test("rejects malformed onboarding IDs and request IDs", () => {
  assert.throws(
    () => parseCreateCampaignRequest({ ...request, onboardingRunId: "not-an-object-id" }),
    /onboardingRunId must be a valid onboarding run ID/,
  );
  assert.throws(
    () => parseCreateCampaignRequest({
      ...request,
      execution: { requestId: 7 },
    }),
    /execution\.requestId must be a string/,
  );
  assert.throws(
    () => parseCreateCampaignRequest({
      ...request,
      execution: { requestId: "x".repeat(201) },
    }),
    /execution\.requestId must not exceed 200 characters/,
  );
});
