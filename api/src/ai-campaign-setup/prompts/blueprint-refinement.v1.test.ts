import assert from "node:assert/strict";
import test from "node:test";
import exampleBlueprint from "../schemas/ai-campaign-blueprint.v1.example.json" with { type: "json" };
import type { AiCampaignBlueprint, AiCampaignSetupEvidenceSource } from "../ai-campaign-setup.types.js";
import {
  AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA,
  getAiCampaignBlueprintSectionSchema,
  toGroqStrictJsonSchema,
} from "../ai-campaign-setup.schema.js";
import { buildBlueprintSectionRefinementPrompts } from "./blueprint-refinement.v1.js";

const activeEvidence: AiCampaignSetupEvidenceSource[] = [{
  id: "profile-context-v1-targeting-test",
  kind: "USER_INPUT",
  url: null,
  title: "Current targeting business context",
  retrievedAt: "2026-12-21T00:00:00.000Z",
  summary: "Current targeting context.",
  trustLevel: "HIGH",
}];

test("targeting refinement prompt contains only targeting-specific state", () => {
  const blueprint = structuredClone(exampleBlueprint) as AiCampaignBlueprint;
  blueprint.campaignDefaults.campaignName = "UNRELATED_CAMPAIGN_DEFAULT_SENTINEL";
  blueprint.providerRecommendations.googleAds.rationale = "UNRELATED_PROVIDER_SENTINEL";
  blueprint.review.warnings = ["UNRELATED_REVIEW_SENTINEL"];
  const prompts = buildBlueprintSectionRefinementPrompts({
    section: "targeting",
    instruction: "Focus on the selected customer market.",
    businessContext: {
      businessName: blueprint.businessProfile.businessName,
      industryLabel: blueprint.businessProfile.industry.name,
      explicitlySelectedCampaignTargetLocations: ["United States"],
      operationalServiceAreasForSuggestionsOnly: ["Indore", "Bhopal"],
    },
    currentSection: blueprint.targeting,
    strategyContext: {
      audiences: [],
      keywordThemes: ["current keyword"],
      negativeKeywordThemes: [],
    },
    activeEvidenceSourceIds: activeEvidence.map((source) => source.id),
    evidenceSources: activeEvidence,
    researchStatus: "UNAVAILABLE",
    researchLimitations: [],
  });

  assert.match(prompts.systemPrompt, /Preserve every explicitly selected campaign target location/);
  assert.match(prompts.systemPrompt, /explicit target locations always take priority over service-area suggestions/);
  assert.match(prompts.systemPrompt, /unconfirmed location suggestions/);
  assert.match(prompts.systemPrompt, /concrete, high-intent search keyword phrase candidates/);
  assert.match(prompts.systemPrompt, /ISO 639-1 codes/);
  assert.match(prompts.systemPrompt, /registered addresses/);
  assert.match(prompts.userPrompt, /operationalServiceAreasForSuggestionsOnly/);
  assert.match(prompts.userPrompt, /Indore, Bhopal/);
  assert.match(prompts.userPrompt, /current keyword/);
  assert.doesNotMatch(prompts.userPrompt, /UNRELATED_CAMPAIGN_DEFAULT_SENTINEL|UNRELATED_PROVIDER_SENTINEL|UNRELATED_REVIEW_SENTINEL/);
  assert.doesNotMatch(prompts.userPrompt, /campaignDefaults|providerRecommendations|currentValidatedBlueprint/);
});

test("messaging refinement prompt excludes targeting, provider, and campaign sections", () => {
  const blueprint = structuredClone(exampleBlueprint) as AiCampaignBlueprint;
  blueprint.businessProfile.businessName = "UNRELATED_FULL_BLUEPRINT_SENTINEL";
  const messagingEvidence: AiCampaignSetupEvidenceSource = {
    ...activeEvidence[0]!,
    id: "profile-context-v1-messaging-test",
    title: "Current messaging business context",
    summary: "Current messaging context.",
  };
  const prompts = buildBlueprintSectionRefinementPrompts({
    section: "messaging",
    instruction: "Use a more direct tone.",
    businessContext: {
      businessName: "Example brand",
      productOrService: "Custom-made furniture",
      targetCustomer: "Homeowners",
    },
    currentSection: blueprint.messaging,
    activeEvidenceSourceIds: [messagingEvidence.id],
    evidenceSources: [messagingEvidence],
    researchStatus: "COMPLETE",
    researchLimitations: [],
  });

  assert.match(prompts.systemPrompt, /unsupported business claims/);
  assert.match(prompts.userPrompt, /Custom-made furniture/);
  assert.doesNotMatch(prompts.userPrompt, /UNRELATED_FULL_BLUEPRINT_SENTINEL/);
  assert.doesNotMatch(prompts.userPrompt, /campaignDefaults|providerRecommendations|review/);
});

test("section output schemas are strict wrappers around canonical v1 section schemas", () => {
  const canonicalProperties = AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA.properties as Record<string, unknown>;
  for (const section of ["targeting", "messaging"] as const) {
    const schema = getAiCampaignBlueprintSectionSchema(section);
    assert.deepEqual(schema, {
      type: "object",
      properties: { [section]: canonicalProperties[section] },
      required: [section],
      additionalProperties: false,
    });
    const strict = toGroqStrictJsonSchema(schema) as {
      required: string[];
      properties: Record<string, unknown>;
      additionalProperties: boolean;
    };
    assert.deepEqual(strict.required, [section]);
    assert.deepEqual(Object.keys(strict.properties), [section]);
    assert.equal(strict.additionalProperties, false);
  }
});
