import assert from "node:assert/strict";
import test from "node:test";
import exampleBlueprint from "../schemas/ai-campaign-blueprint.v1.example.json" with { type: "json" };
import { resolveBlueprintCampaignCapabilities } from "./campaign-capability.resolver.js";
import type { AiCampaignBlueprint, AiCampaignSetupIntake } from "../ai-campaign-setup.types.js";

function fixture(): AiCampaignBlueprint {
  return structuredClone(exampleBlueprint) as AiCampaignBlueprint;
}

const intake: AiCampaignSetupIntake = {
  businessName: "Acme Demo Store",
  websiteUrl: null,
  industry: "Online retail",
  primaryGoal: "SALES",
  selectedProviders: ["googleAds", "metaAds"],
};

test("does not recommend provider campaign types when blueprint marks them not recommended", () => {
  const result = resolveBlueprintCampaignCapabilities(fixture(), intake);
  assert.equal(result.providers.googleAds.status, "NOT_RECOMMENDED");
  assert.equal(result.providers.metaAds.status, "NOT_RECOMMENDED");
});

test("resolves a Google Search candidate from the live registry", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "SEARCH",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "RESPONSIVE_SEARCH",
    rationale: "Search users show explicit purchase intent.",
  };
  const result = resolveBlueprintCampaignCapabilities(blueprint, intake);
  assert.equal(result.providers.googleAds.capabilityId, "googleAds.search");
  assert.equal(result.providers.googleAds.status, "READY");
  assert.equal(result.providers.googleAds.selectedOptimizationIntent, "CONVERSIONS");
});

test("maps Meta semantic intent to the objective and destination compatible provider goal", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_SALES",
    destination: "WEBSITE",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Sales intent was supplied.",
  };
  const result = resolveBlueprintCampaignCapabilities(blueprint, intake);
  assert.equal(result.providers.metaAds.selectedObjective, "OUTCOME_SALES");
  assert.equal(result.providers.metaAds.selectedOptimizationIntent, "OFFSITE_CONVERSIONS");
  assert.deepEqual(result.providers.metaAds.allowedOptimizationOptions.map((option) => option.value), ["OFFSITE_CONVERSIONS", "VALUE"]);
  assert.equal(result.providers.metaAds.status, "PARTIAL");
  assert.equal(result.providers.metaAds.createOperationStatus, "PARTIAL");
  assert.ok(result.providers.metaAds.reasons.some((reason) => reason.includes("mapped to provider-supported Meta goal")));
});


test("requires user input when the AI does not select an exact registry optimization option", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "SEARCH",
    businessObjective: "SALES",
    optimizationIntent: "UNKNOWN",
    creativeApproach: "RESPONSIVE_SEARCH",
    rationale: "Search is plausible, but the conversion strategy is not yet known.",
  };
  const result = resolveBlueprintCampaignCapabilities(blueprint, intake);
  assert.equal(result.providers.googleAds.status, "NEEDS_USER_INPUT");
  assert.equal(result.providers.googleAds.selectedOptimizationIntent, null);
});


test("maps Meta leads to the Page lead-generation goal for Instant Form campaigns", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_LEADS",
    destination: "INSTANT_FORM",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Page lead generation is a candidate.",
  };
  const result = resolveBlueprintCampaignCapabilities(blueprint, intake);
  assert.equal(result.providers.metaAds.selectedOptimizationIntent, "LEAD_GENERATION");
  assert.equal(result.providers.metaAds.status, "PARTIAL");
});
