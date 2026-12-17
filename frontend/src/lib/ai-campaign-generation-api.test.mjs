import assert from "node:assert/strict";
import test from "node:test";

import {
  attachAiCampaignGenerationSessionToHandoff,
  createAiCampaignContextRefreshId,
  getOrCreateAiCampaignGenerationSession,
  getStoredAiCampaignGenerationSessions,
  persistAiCampaignGenerationJobId,
  readAiCampaignContextFromTemplateHandoff,
  refreshAiCampaignGenerationContext,
  resumeAiCampaignGenerationSession,
  startOrResumeAiCampaignGeneration,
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

test("changed campaign-specific overrides create a new generation session", () => {
  const storage = createStorage();
  const first = getOrCreateAiCampaignGenerationSession("user-1", input, storage);
  const changed = {
    ...input,
    campaignContext: {
      productOrService: "Custom apparel",
      targetCustomer: "Adult runners",
    },
  };
  const second = getOrCreateAiCampaignGenerationSession("user-1", changed, storage);
  assert.notEqual(first.idempotencyKey, second.idempotencyKey);
  assert.equal(getStoredAiCampaignGenerationSessions("user-1", input.draftId, storage).length, 2);
});

test("explicit context refresh creates a new generation session and preserves the previous one", () => {
  const storage = createStorage();
  const first = getOrCreateAiCampaignGenerationSession("user-1", input, storage);
  const refreshId = createAiCampaignContextRefreshId();
  const refreshed = getOrCreateAiCampaignGenerationSession(
    "user-1",
    { ...input, contextRefreshId: refreshId },
    storage,
  );

  assert.match(refreshId, /^context-refresh-/);
  assert.notEqual(first.idempotencyKey, refreshed.idempotencyKey);
  const sessions = getStoredAiCampaignGenerationSessions("user-1", input.draftId, storage);
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].idempotencyKey, first.idempotencyKey);
  assert.equal(sessions[1].idempotencyKey, refreshed.idempotencyKey);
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


test("resume reads the server job by persisted generation session ID", async () => {
  const storage = createStorage();
  const session = getOrCreateAiCampaignGenerationSession("user-1", input, storage);
  persistAiCampaignGenerationJobId("user-1", input.draftId, session.idempotencyKey, "65fd8ce1de52b2f9b2f0a123", storage);
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";
  try {
    globalThis.fetch = async (url, init) => {
      requestedUrl = String(url);
      assert.equal(init.method, "GET");
      assert.equal(init.cache, "no-store");
      assert.equal(init.headers.Authorization, "Bearer test-token");
      return new Response(JSON.stringify({
        success: true,
        job: { generationSessionId: "65fd8ce1de52b2f9b2f0a123", status: "generating" },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    const response = await resumeAiCampaignGenerationSession(
      "user-1",
      "test-token",
      input.draftId,
      { storage, apiBaseUrl: "https://api.example.test/" },
    );
    assert.equal(response.job.generationSessionId, "65fd8ce1de52b2f9b2f0a123");
    assert.equal(
      requestedUrl,
      "https://api.example.test/api/ai-campaign-generation/jobs/65fd8ce1de52b2f9b2f0a123",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("resume refuses drafts without a persisted backend generation job ID", async () => {
  const storage = createStorage();
  getOrCreateAiCampaignGenerationSession("user-1", input, storage);
  await assert.rejects(
    () => resumeAiCampaignGenerationSession("user-1", "test-token", input.draftId, { storage }),
    /no saved generation job ID/,
  );
});


test("attaches a backend generation session ID to the stored template handoff", () => {
  const handoffStorage = createStorage();
  handoffStorage.setItem("template-handoff:test-1", JSON.stringify({
    version: 2,
    templateId: "apparel-product-discovery",
    templateName: "Product discovery",
    builderParams: { fromTemplate: "1" },
  }));

  attachAiCampaignGenerationSessionToHandoff(
    "template-handoff:test-1",
    "65fd8ce1de52b2f9b2f0a123",
    handoffStorage,
  );

  const payload = JSON.parse(handoffStorage.getItem("template-handoff:test-1"));
  assert.equal(payload.version, 2);
  assert.equal(payload.templateId, "apparel-product-discovery");
  assert.equal(payload.generationSessionId, "65fd8ce1de52b2f9b2f0a123");
});


test("reads only campaign-scoped personalization from the saved template handoff", () => {
  const handoffStorage = createStorage();
  handoffStorage.setItem("template-handoff:campaign-1", JSON.stringify({
    version: 2,
    templateId: "apparel-product-discovery",
    personalization: {
      profile: {
        businessName: "Saved Brand",
        websiteUrl: "https://saved-brand.example",
        description: "Profile-only details stay server-owned.",
      },
      campaign: {
        productOrService: "Custom apparel",
        targetCustomer: "Adult runners",
        differentiator: "Made-to-order designs",
        offer: "Spring collection",
      },
    },
  }));

  assert.deepEqual(
    readAiCampaignContextFromTemplateHandoff("template-handoff:campaign-1", handoffStorage),
    {
      productOrService: "Custom apparel",
      targetCustomer: "Adult runners",
      differentiator: "Made-to-order designs",
      offer: "Spring collection",
    },
  );
});

test("posts handoff campaign personalization to the API and attaches the generation session", async () => {
  const storage = createStorage();
  const handoffStorage = createStorage();
  const handoffKey = "template-handoff:campaign-2";
  handoffStorage.setItem(handoffKey, JSON.stringify({
    version: 2,
    templateId: input.templateId,
    personalization: {
      profile: { businessName: "Saved Brand", websiteUrl: "https://saved.example" },
      campaign: { productOrService: "Custom jackets", locationOverride: "Mumbai", offer: "Winter launch" },
    },
  }));
  const originalFetch = globalThis.fetch;
  let body;
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(String(url), "https://api.example.test/api/ai-campaign-generation/jobs");
      assert.equal(init.method, "POST");
      body = JSON.parse(init.body);
      return new Response(JSON.stringify({
        success: true,
        job: { _id: "65fd8ce1de52b2f9b2f0a123", status: "queued" },
      }), { status: 202, headers: { "Content-Type": "application/json" } });
    };

    await startOrResumeAiCampaignGeneration(
      "user-1",
      "test-token",
      { ...input, handoffStorageKey: handoffKey, contextRefreshId: "context-refresh-manual-review-1" },
      { storage, handoffStorage, apiBaseUrl: "https://api.example.test" },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(body.contextRefreshId, "context-refresh-manual-review-1");
  assert.deepEqual(body.campaignContext, {
    productOrService: "Custom jackets",
    locationOverride: "Mumbai",
    offer: "Winter launch",
  });
  assert.equal("ownerUserId" in body, false);
  const storedHandoff = JSON.parse(handoffStorage.getItem(handoffKey));
  assert.equal(storedHandoff.generationSessionId, "65fd8ce1de52b2f9b2f0a123");
  const sessions = getStoredAiCampaignGenerationSessions("user-1", input.draftId, storage);
  assert.equal(sessions[0].generationSessionId, "65fd8ce1de52b2f9b2f0a123");
});

test("explicit refresh posts a new refresh ID and returns a separate generation job", async () => {
  const storage = createStorage();
  const originalFetch = globalThis.fetch;
  let body;
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(String(url), "https://api.example.test/api/ai-campaign-generation/jobs");
      body = JSON.parse(init.body);
      return new Response(JSON.stringify({
        success: true,
        job: { _id: "65fd8ce1de52b2f9b2f0a124", status: "queued" },
      }), { status: 202, headers: { "Content-Type": "application/json" } });
    };

    await refreshAiCampaignGenerationContext(
      "user-1",
      "test-token",
      input,
      { storage, apiBaseUrl: "https://api.example.test" },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.match(body.contextRefreshId, /^context-refresh-/);
  const sessions = getStoredAiCampaignGenerationSessions("user-1", input.draftId, storage);
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].generationSessionId, "65fd8ce1de52b2f9b2f0a124");
});

test("does not overwrite a malformed or missing template handoff", () => {
  const handoffStorage = createStorage();
  assert.throws(
    () => attachAiCampaignGenerationSessionToHandoff("missing", "job-1", handoffStorage),
    /could not be found/,
  );
  handoffStorage.setItem("broken", "not-json");
  assert.throws(
    () => attachAiCampaignGenerationSessionToHandoff("broken", "job-1", handoffStorage),
    /handoff is invalid/,
  );
});
