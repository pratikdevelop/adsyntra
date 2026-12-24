import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");
const routes = readFileSync(new URL("../../../../../api/src/routes/onboarding.routes.ts", import.meta.url), "utf8");
const retryRoute = routes.slice(
  routes.indexOf('router.post("/runs/:runId/ai-campaign-draft/retry"'),
  routes.indexOf('router.post("/runs/:runId/ai-campaign-draft/refine-section"'),
);

test("preview exposes one retry and keeps continuation disabled while retrying", () => {
  assert.match(source, /Retry AI Suggestions/);
  assert.match(source, /Your one-time retry has been used/);
  assert.match(source, /disabled=\{retryingSuggestions \|\| suggestionRetryUsed/);
  assert.match(source, /disabled=\{!draft \|\| continuing \|\| resolvingAccounts \|\| generating \|\| retryingSuggestions\}/);
});

test("retry uses a stable request identifier and loads the persisted updated draft", () => {
  assert.match(source, /suggestionRetryRequestId \?\? crypto\.randomUUID\(\)/);
  assert.match(source, /ai-campaign-draft\/retry/);
  assert.match(source, /JSON\.stringify\(\{ requestId \}\)/);
  assert.match(source, /retryState\?\.status === "SUCCEEDED"/);
  assert.match(source, /ai-campaign-draft`,/);
});

test("backend retry is authenticated, request-id idempotent, one-use, and compare-and-save guarded", () => {
  assert.match(retryRoute, /getAuthenticatedUserId\(req\)/);
  assert.match(retryRoute, /decideAiCampaignDraftRetry/);
  assert.match(retryRoute, /"aiCampaignDraftRetry\.claimId": claimId/);
  assert.match(retryRoute, /updatedAt: claimedRun\.updatedAt/);
  assert.match(retryRoute, /aiCampaignDraftRetry:\s*\{\s*status: "SUCCEEDED"/);
  assert.match(retryRoute, /"AI_CAMPAIGN_RETRY_USED"/);
});

test("retry only calls section refinement and does not create provider campaigns", () => {
  assert.match(retryRoute, /refinement: \{\s*section,\s*instruction:/);
  assert.match(retryRoute, /mergeAiCampaignDraftRetry/);
  assert.doesNotMatch(retryRoute, /createGoogleAdsCampaign|createMetaAdsCampaign|publishCampaign/);
});
