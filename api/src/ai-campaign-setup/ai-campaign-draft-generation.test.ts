import assert from "node:assert/strict";
import test from "node:test";

import {
  AI_CAMPAIGN_DRAFT_GENERATION_LEASE_MS,
  isAiCampaignDraftGenerationLeaseExpired,
} from "./ai-campaign-draft-generation.js";

test("a fresh generation lease remains active", () => {
  const now = new Date("2026-12-19T10:00:00.000Z");
  assert.equal(
    isAiCampaignDraftGenerationLeaseExpired({
      status: "GENERATING",
      requestId: "request-1",
      startedAt: new Date(now.getTime() - 30_000),
    }, now),
    false,
  );
});

test("an expired generation lease can be reclaimed", () => {
  const now = new Date("2026-12-19T10:00:00.000Z");
  assert.equal(
    isAiCampaignDraftGenerationLeaseExpired({
      status: "GENERATING",
      requestId: "request-1",
      startedAt: new Date(now.getTime() - AI_CAMPAIGN_DRAFT_GENERATION_LEASE_MS),
    }, now),
    true,
  );
});

test("failed and successful generations do not hold a lease", () => {
  const now = new Date("2026-12-19T10:00:00.000Z");
  for (const status of ["FAILED", "SUCCEEDED"] as const) {
    assert.equal(
      isAiCampaignDraftGenerationLeaseExpired({
        status,
        requestId: "request-1",
        startedAt: new Date(now.getTime() - 10_000_000),
      }, now),
      false,
    );
  }
});

test("a malformed lease timestamp is reclaimable", () => {
  assert.equal(
    isAiCampaignDraftGenerationLeaseExpired({
      status: "GENERATING",
      requestId: "request-1",
      startedAt: new Date(Number.NaN),
    }),
    true,
  );
});
