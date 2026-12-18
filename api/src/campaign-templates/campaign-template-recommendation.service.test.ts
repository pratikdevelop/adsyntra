import assert from "node:assert/strict";
import test from "node:test";
import { searchCampaignTemplatesWithRecommendations, validateAiTemplateRankingResponse } from "./campaign-template-recommendation.service.js";
import type { CampaignTemplateQuery } from "./campaign-template.service.js";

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

test("AI-assisted search reorders only already-filtered candidate IDs and retains server-owned rationale", async () => {
  const query: CampaignTemplateQuery = {
    businessName: "Northstar Clothing",
    businessDescription: "We are an online clothing brand selling casual wear and footwear to customers.",
    productOrService: "New autumn clothing collection",
    targetCustomer: "Young adult shoppers looking for casual wear.",
    differentiator: "Locally designed capsule collections.",
    workflow: "Customers browse collections and choose their sizes.",
    offer: "Free shipping above an advertiser-confirmed order threshold.",
    businessModel: "online-only business",
    objective: "SALES",
  };
  const originalKey = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;
  try {
    let allowedIds: string[] = [];
    const result = await searchCampaignTemplatesWithRecommendations(query, {
      requestRanking: async payload => {
        allowedIds = payload.allowedTemplateIds;
        assert.ok(payload.eligibleCandidates.length > 1);
        assert.ok(payload.advertiserFacts.some(fact => fact.value === query.productOrService));
        assert.ok(payload.advertiserFacts.some(fact => fact.label === "ideal customer" && fact.value === query.targetCustomer));
        assert.ok(payload.advertiserFacts.some(fact => fact.label === "differentiator" && fact.value === query.differentiator));
        assert.ok(payload.advertiserFacts.some(fact => fact.label === "workflow" && fact.value === query.workflow));
        assert.ok(payload.advertiserFacts.some(fact => fact.label === "offer" && fact.value === query.offer));
        return JSON.stringify({
          ranked: [{
            templateId: payload.allowedTemplateIds[1],
            evidenceQuote: "New autumn clothing collection",
          }],
        });
      },
    });
    assert.equal(result.matching.method, "AI_ASSISTED");
    assert.deepEqual(result.templates.map(template => template.id).filter((_id, index) => index < allowedIds.length),
      result.templates.filter(template => allowedIds.includes(template.id)).map(template => template.id));
    assert.equal(result.templates[0]?.id, allowedIds[1]);
    assert.equal(result.recommendations[0]?.source, "AI_ASSISTED");
    assert.equal(result.recommendations[0]?.fitReason, result.templates[0]?.marketingPlaybook?.strategy.whyThisFits);
    assert.ok(result.recommendations[0]?.provenance.some(item => item.includes("New autumn clothing collection")));
  } finally {
    if (originalKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalKey;
  }
});

test("AI request failures and invalid candidate IDs fall back to deterministic rules", async () => {
  const query: CampaignTemplateQuery = {
    businessName: "Northstar Clothing",
    businessDescription: "We are an online clothing brand selling casual wear and footwear to customers.",
    productOrService: "New autumn clothing collection",
    targetCustomer: "Young adult shoppers looking for casual wear.",
    differentiator: "Locally designed capsule collections.",
    workflow: "Customers browse collections and choose their sizes.",
    offer: "Free shipping above an advertiser-confirmed order threshold.",
    objective: "SALES",
  };
  const originalKey = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;
  try {
    const malformed = await searchCampaignTemplatesWithRecommendations(query, {
      requestRanking: async () => JSON.stringify({
        ranked: [{ templateId: "invented-template-id", evidenceQuote: "New autumn clothing collection" }],
      }),
    });
    assert.equal(malformed.matching.method, "KEYWORD_RULES");
    assert.ok(malformed.recommendations.every(item => item.source === "KEYWORD_RULES"));
    const failed = await searchCampaignTemplatesWithRecommendations(query, {
      requestRanking: async () => { throw new Error("simulated provider timeout"); },
    });
    assert.equal(failed.matching.method, "KEYWORD_RULES");
    assert.deepEqual(failed.templates.map(template => template.id), malformed.templates.map(template => template.id));
  } finally {
    if (originalKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalKey;
  }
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

