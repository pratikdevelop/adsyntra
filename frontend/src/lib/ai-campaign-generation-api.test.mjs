import assert from "node:assert/strict";
import test from "node:test";

import {
  getOrCreateAiCampaignGenerationSession,
  getStoredAiCampaignGenerationSessions,
  persistAiCampaignGenerationJobId,
} from "./ai-campaign-generation-api.ts";

function createStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, value); },
  };
}

const input = {
  draftId: "draft-local-123",
  templateId: "apparel-product-discovery",
  templateVersion: "1.0.0",
  intake: {
    businessName: "Northstar Clothing",
    websiteUrl: "https://example.test",
    industry: "Apparel & Fashion",
    primaryGoal: "SALES",
    selectedProviders: ["googleAds", "metaAds"],
  },
};

test("reuses the same idempotency key for the same user, draft and generation input", () => {
  const storage = createStorage();
  const first = getOrCreateAiCampaignGenerationSession("user-1", input, storage);
  const second = getOrCreateAiCampaignGenerationSession("user-1", input, storage);

  assert.equal(first.idempotencyKey, second.idempotencyKey);
  assert.equal(first.generationSessionId, null);
  assert.equal(getStoredAiCampaignGenerationSessions("user-1", input.draftId, storage).length, 1);
});

test("provider ordering does not create a duplicate generation session", () => {
  const storage = createStorage();
  const first = getOrCreateAiCampaignGenerationSession("user-1", input, storage);
  const reordered = {
    ...input,
    intake: { ...input.intake, selectedProviders: ["metaAds", "googleAds"] },
  };
  const second = getOrCreateAiCampaignGenerationSession("user-1", reordered, storage);
  assert.equal(first.idempotencyKey, second.idempotencyKey);
});

test("changed brief input creates a new key while retaining the previous session", () => {
  const storage = createStorage();
  const first = getOrCreateAiCampaignGenerationSession("user-1", input, storage);
  const changed = {
    ...input,
    intake: { ...input.intake, businessName: "Northstar Apparel" },
  };
  const second = getOrCreateAiCampaignGenerationSession("user-1", changed, storage);

  assert.notEqual(first.idempotencyKey, second.idempotencyKey);
  assert.equal(getStoredAiCampaignGenerationSessions("user-1", input.draftId, storage).length, 2);
});

test("generation sessions are isolated by authenticated owner and draft", () => {
  const storage = createStorage();
  const first = getOrCreateAiCampaignGenerationSession("user-1", input, storage);
  const otherOwner = getOrCreateAiCampaignGenerationSession("user-2", input, storage);
  const otherDraft = getOrCreateAiCampaignGenerationSession("user-1", { ...input, draftId: "draft-456" }, storage);

  assert.notEqual(first.idempotencyKey, otherOwner.idempotencyKey);
  assert.notEqual(first.idempotencyKey, otherDraft.idempotencyKey);
  assert.equal(getStoredAiCampaignGenerationSessions("user-2", input.draftId, storage).length, 1);
  assert.equal(getStoredAiCampaignGenerationSessions("user-1", "draft-456", storage).length, 1);
});

test("persists the server generation-session ID against the pre-saved idempotency key", () => {
  const storage = createStorage();
  const session = getOrCreateAiCampaignGenerationSession("user-1", input, storage);
  persistAiCampaignGenerationJobId(
    "user-1",
    input.draftId,
    session.idempotencyKey,
    "65fd8ce1de52b2f9b2f0a123",
    storage,
  );

  const stored = getStoredAiCampaignGenerationSessions("user-1", input.draftId, storage);
  assert.equal(stored[0].generationSessionId, "65fd8ce1de52b2f9b2f0a123");
});

test("refuses to persist a generation job ID for an unknown local idempotency key", () => {
  const storage = createStorage();
  assert.throws(
    () => persistAiCampaignGenerationJobId("user-1", input.draftId, "missing-key", "job-1", storage),
    /local generation session could not be found/,
  );
});
