import assert from "node:assert/strict";
import test from "node:test";
import { InMemoryAiUsageStore } from "../utils/ai-usage-limits.js";
import { AiCampaignDraftGenerationError } from "./blueprint-generation.service.js";
import { enforceAiDraftDailyQuota } from "./ai-draft-quota.js";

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

test("the allowance resets on the next UTC day", async () => {
  process.env.AI_CAMPAIGN_DRAFT_DAILY_LIMIT = "1";
  const store = new InMemoryAiUsageStore();
  await enforceAiDraftDailyQuota("generation", "u", { store, now: () => new Date("2026-12-21T23:30:00Z") });
  await enforceAiDraftDailyQuota("generation", "u", { store, now: () => new Date("2026-12-22T00:30:00Z") });
  delete process.env.AI_CAMPAIGN_DRAFT_DAILY_LIMIT;
});
