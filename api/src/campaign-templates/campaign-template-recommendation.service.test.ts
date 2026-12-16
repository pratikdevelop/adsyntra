import assert from "node:assert/strict";
import test from "node:test";
import { searchCampaignTemplatesWithRecommendations, validateAiTemplateRankingResponse } from "./campaign-template-recommendation.service.js";

const candidateIds = ["apparel-new-collection-launch", "apparel-product-discovery"];
const facts = [
  { label: "business description", value: "We are an online clothing brand selling casual wear and footwear." },
  { label: "product or service", value: "New autumn clothing collection" },
];

test("AI ranking accepts only candidate IDs and verbatim advertiser evidence", () => {
  const result = validateAiTemplateRankingResponse(JSON.stringify({
    ranked: [
      { templateId: "apparel-new-collection-launch", evidenceQuote: "New autumn clothing collection" },
      { templateId: "apparel-product-discovery", evidenceQuote: "casual wear and footwear" },
    ],
  }), candidateIds, facts);

  assert.ok(result);
  assert.deepEqual(result.ranked.map(item => item.templateId), candidateIds);
  assert.equal(result.ranked[0]?.evidenceLabel, "product or service");
});

test("AI ranking rejects invented template IDs", () => {
  const result = validateAiTemplateRankingResponse(JSON.stringify({
    ranked: [{ templateId: "invented-template", evidenceQuote: "casual wear and footwear" }],
  }), candidateIds, facts);
  assert.equal(result, null);
});

test("AI ranking rejects evidence not present in advertiser input", () => {
  const result = validateAiTemplateRankingResponse(JSON.stringify({
    ranked: [{ templateId: candidateIds[0], evidenceQuote: "high converting premium shoppers" }],
  }), candidateIds, facts);
  assert.equal(result, null);
});

test("AI ranking rejects duplicate IDs and malformed JSON", () => {
  const duplicate = validateAiTemplateRankingResponse(JSON.stringify({
    ranked: [
      { templateId: candidateIds[0], evidenceQuote: "New autumn clothing collection" },
      { templateId: candidateIds[0], evidenceQuote: "casual wear and footwear" },
    ],
  }), candidateIds, facts);
  assert.equal(duplicate, null);
  assert.equal(validateAiTemplateRankingResponse("not-json", candidateIds, facts), null);
});

test("AI ranking rejects unbounded or empty ranking payloads", () => {
  assert.equal(validateAiTemplateRankingResponse(JSON.stringify({ ranked: [] }), candidateIds, facts), null);
  assert.equal(validateAiTemplateRankingResponse(JSON.stringify({
    ranked: Array.from({ length: 6 }, () => ({
      templateId: candidateIds[0],
      evidenceQuote: "New autumn clothing collection",
    })),
  }), candidateIds, facts), null);
});

test("recommendation service falls back to deterministic rules when Groq is not configured", async () => {
  const prior = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;
  try {
    const result = await searchCampaignTemplatesWithRecommendations({
      businessName: "Northstar Clothing",
      businessDescription: "We are an online clothing brand selling casual wear and footwear to customers.",
      productOrService: "New autumn clothing collection",
    });
    assert.equal(result.matching.method, "KEYWORD_RULES");
    assert.ok(result.recommendations.length > 0);
    assert.ok(result.recommendations.every(item => item.source === "KEYWORD_RULES"));
    assert.ok(result.templates.every(item => item.lifecycleStatus === "ACTIVE"));
  } finally {
    if (prior === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = prior;
  }
});

