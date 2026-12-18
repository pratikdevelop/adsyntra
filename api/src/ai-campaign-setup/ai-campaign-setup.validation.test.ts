import assert from "node:assert/strict";
import test from "node:test";
import exampleBlueprint from "./schemas/ai-campaign-blueprint.v1.example.json" with { type: "json" };
import {
  createUserInputEvidenceSource,
  validateAiCampaignBlueprint,
  validateAiCampaignSetupIntake,
} from "./ai-campaign-setup.validation.js";
import type { AiCampaignBlueprint } from "./ai-campaign-setup.types.js";

const intake = validateAiCampaignSetupIntake({
  businessName: "Acme Demo Store",
  websiteUrl: null,
  industry: "Online retail",
  primaryGoal: "SALES",
  selectedProviders: ["googleAds", "metaAds"],
});

const trustedEvidence = [createUserInputEvidenceSource(intake, new Date("2026-11-30T00:00:00.000Z"))];

function blueprintFixture(): AiCampaignBlueprint {
  return structuredClone(exampleBlueprint) as AiCampaignBlueprint;
}

test("validates and normalizes minimal business intake without a website", () => {
  assert.deepEqual(intake, {
    businessName: "Acme Demo Store",
    websiteUrl: null,
    industry: "Online retail",
    primaryGoal: "SALES",
    selectedProviders: ["googleAds", "metaAds"],
  });
});

test("rejects unsafe URL schemes and local destinations", () => {
  assert.throws(() => validateAiCampaignSetupIntake({
    businessName: "Demo Store",
    websiteUrl: "file:///etc/passwd",
    industry: "Retail",
    primaryGoal: "SALES",
  }), /HTTP and HTTPS/);

  assert.throws(() => validateAiCampaignSetupIntake({
    businessName: "Demo Store",
    websiteUrl: "http://127.0.0.1/admin",
    industry: "Retail",
    primaryGoal: "SALES",
  }), /Private, local and loopback/);
});

test("rejects unknown intake fields and duplicate providers", () => {
  assert.throws(() => validateAiCampaignSetupIntake({
    businessName: "Demo Store", industry: "Retail", primaryGoal: "SALES", campaignBudget: 1000,
  }), /Unsupported intake field/);

  assert.throws(() => validateAiCampaignSetupIntake({
    businessName: "Demo Store", industry: "Retail", primaryGoal: "SALES", selectedProviders: ["googleAds", "googleAds"],
  }), /must not contain duplicates/);
});

test("validates the v1 blueprint and replaces model evidence with trusted server records", () => {
  const blueprint = blueprintFixture();
  blueprint.research.sources[0]!.summary = "Model supplied text must not replace the server evidence summary.";
  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
  });
  assert.equal(validated.research.sources[0]?.summary, trustedEvidence[0]?.summary);
  assert.equal(validated.status, "NEEDS_USER_INPUT");
});

test("rejects model-invented budgets and unknown evidence IDs", () => {
  const withBudget = blueprintFixture();
  withBudget.campaignDefaults.dailyBudgetMinor = 50000;
  assert.throws(() => validateAiCampaignBlueprint(withBudget, {
    intake,
    trustedEvidenceSources: trustedEvidence,
  }), /business-rule validation/);

  const withUnknownEvidence = blueprintFixture();
  withUnknownEvidence.messaging.evidenceIds = ["model-invented-source"];
  assert.throws(() => validateAiCampaignBlueprint(withUnknownEvidence, {
    intake,
    trustedEvidenceSources: trustedEvidence,
  }), /business-rule validation/);
});


test("rejects fabricated offerings and provider recommendations from minimal intake alone", () => {
  const blueprint = blueprintFixture();
  blueprint.businessProfile.offerings.push({
    name: "Invented product",
    type: "PRODUCT",
    summary: "A product not mentioned by the user or a website.",
    landingPageUrl: null,
    priceText: null,
    evidenceIds: ["user-1"],
  });
  assert.throws(() => validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
  }), /business-rule validation/);
});

test("allows account-free intake without a primary goal and preserves UNKNOWN", () => {
  const noGoalIntake = validateAiCampaignSetupIntake({
    businessName: "Acme Demo Store",
    websiteUrl: null,
    industry: "Online retail",
  });
  assert.equal(noGoalIntake.primaryGoal, undefined);
  assert.deepEqual(noGoalIntake.selectedProviders, undefined);

  const source = createUserInputEvidenceSource(noGoalIntake, new Date("2026-11-30T00:00:00.000Z"));
  assert.match(source.summary, /No primary campaign goal was selected/);

  const blueprint = blueprintFixture();
  blueprint.strategy.primaryGoal = "UNKNOWN";
  const validated = validateAiCampaignBlueprint(blueprint, {
    intake: noGoalIntake,
    trustedEvidenceSources: [source],
  });
  assert.equal(validated.strategy.primaryGoal, "UNKNOWN");
});
