import assert from "node:assert/strict";
import test from "node:test";
import { InMemoryAiUsageStore } from "../utils/ai-usage-limits.js";
import { AiCampaignDraftGenerationError } from "./blueprint-generation.service.js";
import { checkAiDraftDailyQuota, enforceAiDraftDailyQuota } from "./ai-draft-quota.js";
import { executeAiTask } from "../ai/ai-gateway.js";

const day = () => new Date("2026-12-21T09:00:00Z");

test("draft generation stops with a 429 draft error once the daily allowance is used", async () => {
  process.env.AI_CAMPAIGN_DRAFT_DAILY_LIMIT = "2";
  const store = new InMemoryAiUsageStore();
  await enforceAiDraftDailyQuota("generation", "user_a", { store, now: day });
  await enforceAiDraftDailyQuota("generation", "user_a", { store, now: day });
  await assert.rejects(
    enforceAiDraftDailyQuota("generation", "user_a", { store, now: day }),
    (error: unknown) => error instanceof AiCampaignDraftGenerationError
      && error.statusCode === 429
      && /today's limit for AI campaign drafts/.test(error.message)
      && /saved draft is still available/.test(error.message),
  );
  await enforceAiDraftDailyQuota("generation", "user_b", { store, now: day }); // other user unaffected
  delete process.env.AI_CAMPAIGN_DRAFT_DAILY_LIMIT;
});

test("generation and refinement have separate allowances and defaults", async () => {
  process.env.AI_CAMPAIGN_DRAFT_DAILY_LIMIT = "1";
  delete process.env.AI_CAMPAIGN_REFINEMENT_DAILY_LIMIT;
  const store = new InMemoryAiUsageStore();
  await enforceAiDraftDailyQuota("generation", "u", { store, now: day });
  await assert.rejects(enforceAiDraftDailyQuota("generation", "u", { store, now: day }), AiCampaignDraftGenerationError);
  // Refinement is untouched by the generation cap and defaults to 40/day.
  for (let i = 0; i < 40; i += 1) await enforceAiDraftDailyQuota("refinement", "u", { store, now: day });
  await assert.rejects(
    enforceAiDraftDailyQuota("refinement", "u", { store, now: day }),
    (error: unknown) => error instanceof AiCampaignDraftGenerationError && /section refinements/.test(error.message) && /unchanged/.test(error.message),
  );
  delete process.env.AI_CAMPAIGN_DRAFT_DAILY_LIMIT;
});

test("onboarding draft preflight reads the same shared quota counters charged by the AI gateway", async () => {
  process.env.AI_GLOBAL_DAILY_LIMIT = "5";
  process.env.AI_CAMPAIGN_DRAFT_DAILY_LIMIT = "1";
  const store = new InMemoryAiUsageStore();
  await executeAiTask({
    taskId: "campaign-setup.blueprint-generation",
    userId: "shared-quota-user",
    request: {
      system: "Return a valid campaign draft object.",
      user: { businessDescription: "A verified advertiser description." },
      maxTokens: 100,
      maxTokenField: "max_tokens",
      timeoutMs: 1_000,
      userId: "shared-quota-user",
    },
    usageStore: store,
    now: day,
    transport: async () => ({
      choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ strategy: {} }) } }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    }),
  });

  await assert.rejects(
    checkAiDraftDailyQuota("generation", "shared-quota-user", { store, now: day }),
    (error: unknown) => error instanceof AiCampaignDraftGenerationError
      && error.statusCode === 429
      && error.code === "AI_DAILY_QUOTA_EXCEEDED",
  );
  delete process.env.AI_GLOBAL_DAILY_LIMIT;
  delete process.env.AI_CAMPAIGN_DRAFT_DAILY_LIMIT;
});

test("the allowance resets on the next UTC day", async () => {
  process.env.AI_CAMPAIGN_DRAFT_DAILY_LIMIT = "1";
  const store = new InMemoryAiUsageStore();
  await enforceAiDraftDailyQuota("generation", "u", { store, now: () => new Date("2026-12-21T23:30:00Z") });
  await enforceAiDraftDailyQuota("generation", "u", { store, now: () => new Date("2026-12-22T00:30:00Z") });
  delete process.env.AI_CAMPAIGN_DRAFT_DAILY_LIMIT;
});
