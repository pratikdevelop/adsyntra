import assert from "node:assert/strict";
import test from "node:test";
import type { AiCampaignBlueprint } from "./ai-campaign-setup.types.js";
import { buildAiCampaignContextHypotheses } from "./context-review.js";

function blueprint(geoStatus: "UNKNOWN" | "SUGGESTED_REQUIRES_CONFIRMATION" = "UNKNOWN") {
  return {
    strategy: {
      audiences: [{
        name: "Product researchers",
        description: "People comparing product categories.",
        evidenceIds: ["website-about-1"],
        confidence: 0.72,
      }],
      recommendedChannels: [{
        provider: "googleAds",
        rationale: "The available evidence indicates active search intent.",
        evidenceIds: ["website-home-1"],
      }],
    },
    providerRecommendations: {
      googleAds: { rationale: "Search-led discovery.", evidenceIds: ["website-home-1"] },
      metaAds: { rationale: "Use verified product imagery.", evidenceIds: ["website-product-1"] },
    },
    targeting: {
      geoStatus,
      includedLocations: geoStatus === "SUGGESTED_REQUIRES_CONFIRMATION"
        ? [{ name: "Bhopal", countryCode: "IN", evidenceIds: ["profile-1"] }]
        : [],
    },
  } as unknown as AiCampaignBlueprint;
}

test("maps validated audiences and provider recommendations to advertiser-confirmed hypotheses", () => {
  const hypotheses = buildAiCampaignContextHypotheses(blueprint());

  assert.deepEqual(hypotheses.map((item) => item.fieldPath), [
    "strategy.audiences[0]",
    "strategy.recommendedChannels[0]",
    "providerRecommendations.googleAds",
    "providerRecommendations.metaAds",
  ]);
  const firstHypothesis = hypotheses[0];
  assert.ok(firstHypothesis);
  assert.equal(firstHypothesis.confidence, 0.72);
  assert.deepEqual(firstHypothesis.evidenceIds, ["website-about-1"]);
  assert.ok(hypotheses.every((item) => item.requiresAdvertiserConfirmation === true));
});

test("includes suggested geography only as an explicit confirmation hypothesis", () => {
  const hypotheses = buildAiCampaignContextHypotheses(blueprint("SUGGESTED_REQUIRES_CONFIRMATION"));
  const geography = hypotheses.find((item) => item.fieldPath === "targeting.includedLocations");

  assert.ok(geography);
  assert.equal(geography.summary, "Bhopal");
  assert.deepEqual(geography.evidenceIds, ["profile-1"]);
  assert.equal(geography.requiresAdvertiserConfirmation, true);
});

test("does not create a geography hypothesis when the blueprint has no evidence-backed suggestion", () => {
  const hypotheses = buildAiCampaignContextHypotheses(blueprint("UNKNOWN"));
  assert.equal(hypotheses.some((item) => item.fieldPath === "targeting.includedLocations"), false);
});
