import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { setAiModelTransportForTests } from "../ai/ai-model.adapter.js";
import { clearRankingMemoForTests, searchCampaignTemplatesWithRecommendations } from "./campaign-template-recommendation.service.js";
import type { CampaignTemplateQuery } from "./campaign-template.service.js";

const originalKey = process.env.GROQ_API_KEY;
afterEach(() => {
  setAiModelTransportForTests(null);
  clearRankingMemoForTests();
  if (originalKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = originalKey;
});

const query: CampaignTemplateQuery = {
  businessName: "Northstar Clothing",
  businessDescription: "We are an online clothing brand selling casual wear and footwear to customers.",
  productOrService: "New autumn clothing collection",
  businessModel: "online-only business",
  objective: "SALES",
};

test("identical re-ranking inputs reuse the short-lived memo instead of calling the model again", async () => {
  delete process.env.GROQ_API_KEY;
  let calls = 0;
  setAiModelTransportForTests(async ({ user }) => {
    calls += 1;
    const payload = JSON.parse(user) as { allowedTemplateIds: string[] };
    return JSON.stringify({ ranked: [{ templateId: payload.allowedTemplateIds[1], evidenceQuote: "New autumn clothing collection" }] });
  });
  const first = await searchCampaignTemplatesWithRecommendations(query, { userId: "test-user" });
  const second = await searchCampaignTemplatesWithRecommendations(query, { userId: "test-user" });
  assert.equal(calls, 1);
  assert.equal(first.matching.method, "AI_ASSISTED");
  assert.deepEqual(second.templates.map((t) => t.id), first.templates.map((t) => t.id));

  await searchCampaignTemplatesWithRecommendations({ ...query, productOrService: "Winter jackets and boots" }, { userId: "test-user" });
  assert.equal(calls, 2, "different advertiser facts must not share a memo entry");
});

test("a model failure still falls back to the deterministic ordering", async () => {
  delete process.env.GROQ_API_KEY;
  setAiModelTransportForTests(async () => { throw new Error("down"); });
  const result = await searchCampaignTemplatesWithRecommendations(query, { userId: "test-user" });
  assert.notEqual(result.matching.method, "AI_ASSISTED");
  assert.ok(result.templates.length > 0);
});
