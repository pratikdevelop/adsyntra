import assert from "node:assert/strict";
import test from "node:test";

import {
  AiCampaignDraftConsumptionError,
  AI_CAMPAIGN_DRAFT_PROVIDER_CLAIM_STALE_AFTER_MS,
  isAiCampaignDraftProviderClaimStale,
  areAiCampaignDraftProvidersComplete,
  buildAiCampaignDraftClaimFilter,
  buildAiCampaignDraftClaimUpdate,
  buildAiCampaignDraftProviderConsumption,
  classifyAiCampaignDraftProviderOutcome,
  classifyStaleAiCampaignDraftProviderOutcome,
  claimAiCampaignDraftProviders,
  getAiCampaignDraftOutcomeFromCampaign,
  getEligibleAiCampaignDraftProviders,
  validateAiCampaignDraftRequest,
  type AiCampaignDraftRunSnapshot,
} from "./ai-campaign-draft-consumption.service.js";

const runId = "0123456789abcdef01234567";
const ownerId = "user-1";
const requestId = "request-1";
const now = new Date("2026-12-22T00:00:00.000Z");
const accountIds = {
  googleAds: "1234567890",
  metaAds: "act_123456789012345",
};

function makeRun(
  consumption: Record<string, unknown> = {},
): AiCampaignDraftRunSnapshot {
  return {
    _id: runId,
    clerkUserId: ownerId,
    selectedProviders: ["google", "meta"],
    updatedAt: now,
    aiCampaignDraft: {
      blueprint: { campaignDefaults: { campaignName: "Saved draft" } },
      providerDrafts: {
        providers: {
          googleAds: {
            status: "CONFIGURING",
            fields: [{
              path: "campaign.providerAccountId",
              state: "RESOLVED",
              source: "ACCOUNT_LOOKUP",
              value: accountIds.googleAds,
            }],
          },
          metaAds: {
            status: "CONFIGURING",
            fields: [{
              path: "campaign.providerAccountId",
              state: "RESOLVED",
              source: "ACCOUNT_LOOKUP",
              value: accountIds.metaAds,
            }],
          },
        },
      },
    },
    ...(Object.keys(consumption).length
      ? { aiCampaignDraftConsumption: consumption }
      : {}),
  };
}

function result(
  provider: "googleAds" | "metaAds",
  overrides: Partial<{
    accountId: string;
    success: boolean;
    creationStatus: string;
    providerCampaignId: string | null;
    resources: unknown[];
    lastError: string | null;
    lastErrorStatusCode: number | null;
  }> = {},
) {
  return {
    accountId: accountIds[provider],
    success: false,
    creationStatus: "failed",
    resources: [],
    lastError: "Provider rejected the request.",
    lastErrorStatusCode: 400,
    ...overrides,
  };
}

test("stale provider claim detection honors the lease and ignores invalid timestamps", () => {
  const lease = AI_CAMPAIGN_DRAFT_PROVIDER_CLAIM_STALE_AFTER_MS;
  const freshStartedAt = new Date(now.getTime() - lease + 1_000);
  const staleStartedAt = new Date(now.getTime() - lease - 1_000);

  assert.equal(isAiCampaignDraftProviderClaimStale(freshStartedAt, now), false);
  assert.equal(isAiCampaignDraftProviderClaimStale(staleStartedAt, now), true);
  assert.equal(isAiCampaignDraftProviderClaimStale("not-a-date", now), false);
  assert.equal(isAiCampaignDraftProviderClaimStale(null, now), false);
});

test("stale campaign rows with pending or unknown provider state never become retryable", () => {
  assert.equal(classifyStaleAiCampaignDraftProviderOutcome({
    accountId: accountIds.googleAds,
    success: false,
    creationStatus: "pending",
    resources: [],
  }), "NEEDS_ATTENTION");
  assert.equal(classifyStaleAiCampaignDraftProviderOutcome({
    accountId: accountIds.googleAds,
    success: false,
    creationStatus: "unknown",
    resources: [],
  }), "NEEDS_ATTENTION");
});

test("stale campaign rows release only after a definitive resource-free client failure", () => {
  assert.equal(classifyStaleAiCampaignDraftProviderOutcome({
    accountId: accountIds.googleAds,
    success: false,
    creationStatus: "failed",
    resources: [],
    lastErrorStatusCode: 400,
    lastError: "Invalid field before mutation.",
  }), "AVAILABLE");
  assert.equal(classifyStaleAiCampaignDraftProviderOutcome({
    accountId: accountIds.googleAds,
    success: false,
    creationStatus: "failed",
    resources: [],
    lastErrorStatusCode: 502,
    lastError: "Gateway timeout.",
  }), "NEEDS_ATTENTION");
});

test("legacy saved drafts without consumption state are eligible and validate without locking", async () => {
  const run = makeRun();
  assert.deepEqual(getEligibleAiCampaignDraftProviders(run), ["googleAds", "metaAds"]);

  await validateAiCampaignDraftRequest({
    runId,
    clerkUserId: ownerId,
    providers: ["googleAds"],
    accountIds,
    loadRun: async () => run,
  });
  assert.equal(run.aiCampaignDraftConsumption, undefined);
});

test("Google success and clean Meta failure keep only Meta available for retry", () => {
  const google = buildAiCampaignDraftProviderConsumption({
    outcome: result("googleAds", {
      success: true,
      creationStatus: "created",
      providerCampaignId: "google-campaign-1",
      resources: [{ resourceType: "campaign", resourceName: "customers/123/campaigns/1" }],
      lastError: null,
      lastErrorStatusCode: null,
    }),
    campaignId: "campaign-app-1",
    requestId,
    startedAt: now,
    completedAt: now,
  });
  const meta = buildAiCampaignDraftProviderConsumption({
    outcome: result("metaAds"),
    campaignId: "campaign-app-1",
    requestId,
    startedAt: now,
    completedAt: now,
  });

  assert.equal(google.status, "SUCCEEDED");
  assert.equal(meta.status, "AVAILABLE");
  assert.equal(
    areAiCampaignDraftProvidersComplete(["googleAds", "metaAds"], {
      googleAds: google,
      metaAds: meta,
    }),
    false,
  );
});

test("Meta success and clean Google failure keep only Google available for retry", () => {
  const google = buildAiCampaignDraftProviderConsumption({
    outcome: result("googleAds"),
    campaignId: "campaign-app-2",
    requestId,
    startedAt: now,
    completedAt: now,
  });
  const meta = buildAiCampaignDraftProviderConsumption({
    outcome: result("metaAds", {
      success: true,
      creationStatus: "created",
      providerCampaignId: "meta-campaign-2",
      resources: [{ resourceType: "campaign", resourceId: "2" }],
      lastError: null,
      lastErrorStatusCode: null,
    }),
    campaignId: "campaign-app-2",
    requestId,
    startedAt: now,
    completedAt: now,
  });

  assert.equal(meta.status, "SUCCEEDED");
  assert.equal(google.status, "AVAILABLE");
  assert.equal(
    areAiCampaignDraftProvidersComplete(["googleAds", "metaAds"], {
      googleAds: google,
      metaAds: meta,
    }),
    false,
  );
});

test("both successes complete the provider set; both clean failures stay available", () => {
  const googleSuccess = buildAiCampaignDraftProviderConsumption({
    outcome: result("googleAds", { success: true, creationStatus: "created" }),
    campaignId: "campaign-app-3",
    requestId,
    completedAt: now,
  });
  const metaSuccess = buildAiCampaignDraftProviderConsumption({
    outcome: result("metaAds", { success: true, creationStatus: "created" }),
    campaignId: "campaign-app-3",
    requestId,
    completedAt: now,
  });
  assert.equal(
    areAiCampaignDraftProvidersComplete(["googleAds", "metaAds"], {
      googleAds: googleSuccess,
      metaAds: metaSuccess,
    }),
    true,
  );

  const googleFailure = buildAiCampaignDraftProviderConsumption({
    outcome: result("googleAds"),
    campaignId: "campaign-app-4",
    requestId,
    completedAt: now,
  });
  const metaFailure = buildAiCampaignDraftProviderConsumption({
    outcome: result("metaAds"),
    campaignId: "campaign-app-4",
    requestId,
    completedAt: now,
  });
  assert.equal(googleFailure.status, "AVAILABLE");
  assert.equal(metaFailure.status, "AVAILABLE");
  assert.equal(
    areAiCampaignDraftProvidersComplete(["googleAds", "metaAds"], {
      googleAds: googleFailure,
      metaAds: metaFailure,
    }),
    false,
  );
});

test("Meta partial resources and ambiguous failures require attention", () => {
  const partial = buildAiCampaignDraftProviderConsumption({
    outcome: result("metaAds", {
      creationStatus: "partial",
      resources: [{ resourceType: "campaign", resourceId: "meta-parent-1" }],
      lastErrorStatusCode: 400,
    }),
    campaignId: "campaign-app-5",
    requestId,
    completedAt: now,
  });
  const ambiguous = buildAiCampaignDraftProviderConsumption({
    outcome: result("googleAds", {
      lastErrorStatusCode: 502,
      resources: [],
    }),
    campaignId: "campaign-app-5",
    requestId,
    completedAt: now,
  });
  assert.equal(partial.status, "NEEDS_ATTENTION");
  assert.equal(ambiguous.status, "NEEDS_ATTENTION");
});

test("succeeded providers cannot be selected again from client input", async () => {
  const run = makeRun({
    expectedProviders: ["googleAds", "metaAds"],
    providers: {
      googleAds: { status: "SUCCEEDED", requestId, accountId: accountIds.googleAds },
      metaAds: { status: "AVAILABLE" },
    },
  });
  await assert.rejects(
    validateAiCampaignDraftRequest({
      runId,
      clerkUserId: ownerId,
      providers: ["googleAds"],
      accountIds,
      loadRun: async () => run,
    }),
    (error: unknown) =>
      error instanceof AiCampaignDraftConsumptionError &&
      error.statusCode === 409 &&
      /already created/.test(error.message),
  );
});

test("a mismatched account binding is rejected before a claim", async () => {
  await assert.rejects(
    validateAiCampaignDraftRequest({
      runId,
      clerkUserId: ownerId,
      providers: ["metaAds"],
      accountIds: { metaAds: "act_other_account" },
      loadRun: async () => makeRun(),
    }),
    /does not match the account bound/,
  );
});

test("claims include owner, draft, account binding, and each requested provider slot", () => {
  const run = makeRun();
  const filter = buildAiCampaignDraftClaimFilter({
    run,
    runId,
    clerkUserId: ownerId,
    expectedProviders: ["googleAds", "metaAds"],
    providers: ["googleAds", "metaAds"],
    accountIds,
  });
  const update = buildAiCampaignDraftClaimUpdate({
    expectedProviders: ["googleAds", "metaAds"],
    providers: ["googleAds", "metaAds"],
    accountIds,
    requestId,
    startedAt: now,
  });
  assert.equal(filter.clerkUserId, ownerId);
  assert.equal(filter._id, runId);
  assert.deepEqual(
    (update.$set as Record<string, unknown>)["aiCampaignDraftConsumption.expectedProviders"],
    ["googleAds", "metaAds"],
  );
  assert.deepEqual(
    (update.$set as Record<string, unknown>)["aiCampaignDraftConsumption.providers.googleAds"],
    {
      status: "IN_PROGRESS",
      campaignId: null,
      accountId: accountIds.googleAds,
      requestId,
      startedAt: now,
      completedAt: null,
      lastError: null,
    },
  );
});

test("concurrent claims for the same provider allow only one request", async () => {
  const run = makeRun();
  let googleClaimed = false;
  const atomicClaim = async () => {
    if (googleClaimed) return false;
    googleClaimed = true;
    return true;
  };
  const claim = () =>
    claimAiCampaignDraftProviders({
      runId,
      clerkUserId: ownerId,
      providers: ["googleAds"],
      accountIds,
      requestId,
      loadRun: async () => run,
      atomicClaim,
    });

  const results = await Promise.allSettled([claim(), claim()]);
  assert.equal(results.filter((item) => item.status === "fulfilled").length, 1);
  assert.equal(results.filter((item) => item.status === "rejected").length, 1);
});

test("idempotency replay reads durable campaign outcome rather than trusting request state", () => {
  const success = getAiCampaignDraftOutcomeFromCampaign({
    accountId: accountIds.metaAds,
    providerObjective: "SALES",
    providerCampaignType: "OBJECTIVE_BASED",
    configuration: {},
    creationStatus: "created",
    deliveryStatus: "PAUSED",
    resources: [],
    providerCampaignId: "meta-campaign-9",
  });
  const cleanFailure = getAiCampaignDraftOutcomeFromCampaign({
    accountId: accountIds.googleAds,
    providerObjective: "SALES",
    providerCampaignType: "SEARCH",
    configuration: {},
    creationStatus: "failed",
    deliveryStatus: "PAUSED",
    resources: [],
    lastErrorStatusCode: 400,
    lastError: "Rejected before mutation.",
  });

  assert.equal(
    buildAiCampaignDraftProviderConsumption({
      outcome: success!,
      campaignId: "campaign-app-9",
      requestId,
      completedAt: now,
    }).status,
    "SUCCEEDED",
  );
  assert.equal(
    buildAiCampaignDraftProviderConsumption({
      outcome: cleanFailure!,
      campaignId: "campaign-app-9",
      requestId,
      completedAt: now,
    }).status,
    "AVAILABLE",
  );
});

test("provider that never started remains available for the remaining draft handoff", () => {
  assert.equal(classifyAiCampaignDraftProviderOutcome({
    accountId: accountIds.metaAds,
    success: false,
    creationStatus: "pending",
    resources: [],
  }), "AVAILABLE");
  assert.equal(classifyAiCampaignDraftProviderOutcome({
    accountId: accountIds.metaAds,
    success: false,
    creationStatus: "needs_attention",
    providerCampaignId: "123456789",
    resources: [{ resourceType: "campaign", resourceId: "123456789" }],
  }), "NEEDS_ATTENTION");
});
