import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import exampleBlueprint from "./schemas/ai-campaign-blueprint.v1.example.json" with { type: "json" };
import type { AiCampaignBlueprint, AiCampaignSetupIntake } from "./ai-campaign-setup.types.js";
import type { GeneratedOnboardingAiCampaignDraft } from "./blueprint-generation.service.js";
import {
  applyProviderDraftLookupOptions,
  bindSelectedAccountToProviderDraft,
  buildAiProviderCampaignDrafts,
  updateProviderDraftField,
} from "./mapping/provider-draft.builder.js";
import { resolveBlueprintCampaignCapabilities } from "./mapping/campaign-capability.resolver.js";
import {
  decideAiCampaignDraftRetry,
  mergeAiCampaignDraftRetry,
} from "./ai-campaign-draft-retry.js";

const providers: AiCampaignSetupIntake = {
  businessName: "Acme Demo Store",
  websiteUrl: "https://example.com",
  industry: "Retail",
  primaryGoal: "SALES",
  selectedProviders: ["googleAds", "metaAds"],
};

function fixture(): AiCampaignBlueprint {
  const blueprint = structuredClone(exampleBlueprint) as AiCampaignBlueprint;
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "SEARCH",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "RESPONSIVE_SEARCH",
    rationale: "Search intent is suitable.",
  };
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LINK_CLICKS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Website traffic is suitable.",
  };
  blueprint.targeting.includedLocations = [{ name: "Original market", countryCode: "US", evidenceIds: ["user-1"] }];
  blueprint.targeting.keywordThemes = ["original keyword"];
  blueprint.targeting.audienceThemes = ["original audience"];
  blueprint.messaging.headlines = ["Original headline"];
  blueprint.messaging.primaryTexts = ["Original primary text"];
  blueprint.messaging.descriptions = ["Original description"];
  return blueprint;
}

function generated(
  blueprint: AiCampaignBlueprint,
  section: "targeting" | "messaging",
): GeneratedOnboardingAiCampaignDraft {
  const capabilityResolution = resolveBlueprintCampaignCapabilities(blueprint, providers);
  return {
    blueprint,
    capabilityResolution,
    providerDrafts: buildAiProviderCampaignDrafts(blueprint, capabilityResolution),
    metadata: {
      schemaVersion: "1",
      promptVersion: "1",
      model: "test",
      generatedAt: "2026-01-02T00:00:00.000Z",
      researchStatus: "COMPLETE",
      researchLimitations: [],
      refinementContext: {
        schemaVersion: 1,
        section,
        fingerprint: "profile-fingerprint",
        evidenceSourceId: "user-1",
        websiteUrl: "https://example.com",
      },
    },
  };
}

test("retry state is idempotent and only successful use consumes the one-time retry", () => {
  const now = new Date("2026-01-01T00:10:00.000Z");
  assert.equal(decideAiCampaignDraftRetry(undefined, "request-id-123456", now), "START");
  assert.equal(decideAiCampaignDraftRetry({
    status: "GENERATING",
    requestId: "request-id-123456",
    claimId: "worker-1",
    startedAt: new Date("2026-01-01T00:09:00.000Z"),
  }, "request-id-123456", now), "IN_PROGRESS");
  assert.equal(decideAiCampaignDraftRetry({
    status: "GENERATING",
    requestId: "request-id-123456",
    claimId: "worker-1",
    startedAt: new Date("2026-01-01T00:00:00.000Z"),
  }, "new-request-id-123456", now), "START");
  assert.equal(decideAiCampaignDraftRetry({
    status: "FAILED",
    requestId: "request-id-123456",
    claimId: "worker-1",
    startedAt: new Date("2026-01-01T00:00:00.000Z"),
  }, "request-id-123456", now), "PREVIOUSLY_FAILED");
  assert.equal(decideAiCampaignDraftRetry({
    status: "FAILED",
    requestId: "request-id-123456",
    claimId: "worker-1",
    startedAt: new Date("2026-01-01T00:00:00.000Z"),
  }, "new-request-id-123456", now), "START");
  assert.equal(decideAiCampaignDraftRetry({
    status: "SUCCEEDED",
    requestId: "request-id-123456",
    claimId: "worker-1",
    startedAt: new Date("2026-01-01T00:00:00.000Z"),
  }, "request-id-123456", now), "REPLAY_SUCCESS");
  assert.equal(decideAiCampaignDraftRetry({
    status: "SUCCEEDED",
    requestId: "request-id-123456",
    claimId: "worker-1",
    startedAt: new Date("2026-01-01T00:00:00.000Z"),
  }, "new-request-id-123456", now), "ALREADY_USED");
});

test("retry updates AI-proposable suggestions but keeps edits, bindings, budgets, URLs, resources, and prior evidence", () => {
  const original = fixture();
  const capabilityResolution = resolveBlueprintCampaignCapabilities(original, providers);
  let google = buildAiProviderCampaignDrafts(original, capabilityResolution).providers.googleAds;
  google = bindSelectedAccountToProviderDraft(google, {
    provider: "googleAds",
    accountId: "1234567890",
    accountName: "Selected Google Account",
    currency: "USD",
    timezone: "America/New_York",
  });
  google = updateProviderDraftField(google, "budget.amount", 75);
  google = updateProviderDraftField(google, "campaign.targeting.locations", ["Advertiser confirmed market"]);
  google = updateProviderDraftField(google, "ad.headlines", ["Advertiser edited headline"]);
  google = updateProviderDraftField(google, "ad.finalUrl", "https://example.com/landing");

  let meta = buildAiProviderCampaignDrafts(original, capabilityResolution).providers.metaAds;
  meta = bindSelectedAccountToProviderDraft(meta, {
    provider: "metaAds",
    accountId: "act_123456",
    accountName: "Selected Meta Account",
    currency: "USD",
    timezone: "America/New_York",
  });
  meta = applyProviderDraftLookupOptions(meta, [{
    fieldPath: "ads[0].creative.image",
    options: [{ value: "image-hash-123", label: "Existing approved image" }],
  }]);
  const savedProviderDrafts = {
    ...buildAiProviderCampaignDrafts(original, capabilityResolution),
    providers: { googleAds: google, metaAds: meta },
  };
  const savedDraft = {
    blueprint: original,
    capabilityResolution,
    providerDrafts: savedProviderDrafts,
    aiCreative: { original: true },
    metadata: {
      generatedAt: "2026-01-01T00:00:00.000Z",
      sectionContextSnapshots: { audience: { preserved: true } },
    },
  };

  const targetBlueprint = structuredClone(original);
  targetBlueprint.targeting.includedLocations = [{ name: "Alternative market", countryCode: "US", evidenceIds: ["user-1"] }];
  targetBlueprint.targeting.keywordThemes = ["alternative keyword"];
  targetBlueprint.targeting.audienceThemes = ["alternative audience"];
  const messageBlueprint = structuredClone(targetBlueprint);
  messageBlueprint.messaging.headlines = ["Alternative headline"];
  messageBlueprint.messaging.primaryTexts = ["Alternative primary text"];
  messageBlueprint.messaging.descriptions = ["Alternative description"];
  messageBlueprint.research.sources.push({
    id: "retry-evidence",
    kind: "USER_INPUT",
    url: null,
    title: "Retry evidence",
    retrievedAt: "2026-01-02T00:00:00.000Z",
    summary: "Additional evidence for this test.",
    trustLevel: "HIGH",
  });

  const result = mergeAiCampaignDraftRetry(
    savedDraft,
    generated(targetBlueprint, "targeting"),
    generated(messageBlueprint, "messaging"),
    "2026-01-02T00:00:00.000Z",
  );
  const googleAfter = result.providerDrafts.providers.googleAds;
  const metaAfter = result.providerDrafts.providers.metaAds;

  assert.deepEqual(result.blueprint.targeting.includedLocations.map((item) => item.name), ["Alternative market"]);
  assert.deepEqual(result.blueprint.messaging.headlines, ["Alternative headline"]);
  assert.ok(result.blueprint.research.sources.some((source) => source.id === "retry-evidence"));
  assert.equal(result.blueprint.research.sources.filter((source) => source.id === "user-1").length, 1);
  assert.equal(googleAfter.fields.find((item) => item.path === "campaign.providerAccountId")?.value, "1234567890");
  assert.equal(googleAfter.fields.find((item) => item.path === "budget.amount")?.value, 75);
  assert.deepEqual(googleAfter.fields.find((item) => item.path === "campaign.targeting.locations")?.value, ["Advertiser confirmed market"]);
  assert.deepEqual(googleAfter.fields.find((item) => item.path === "keywords.themes")?.value, ["alternative keyword"]);
  assert.deepEqual(googleAfter.fields.find((item) => item.path === "ad.headlines")?.value, ["Advertiser edited headline"]);
  assert.equal(googleAfter.fields.find((item) => item.path === "ad.finalUrl")?.value, "https://example.com/landing");
  assert.equal(googleAfter.fields.find((item) => item.path === "keywords.themes")?.source, "AI_BLUEPRINT");
  assert.equal(metaAfter.fields.find((item) => item.path === "campaign.providerAccountId")?.value, "act_123456");
  assert.equal(metaAfter.fields.find((item) => item.path === "ads[0].creative.image")?.value, "image-hash-123");
  assert.equal(metaAfter.fields.find((item) => item.path === "ads[0].creative.primaryText")?.value, "Alternative primary text");
  assert.equal((result.aiCreative as { original?: boolean }).original, true);
  assert.deepEqual(result.metadata?.sectionContextSnapshots && (result.metadata.sectionContextSnapshots as Record<string, unknown>).audience, { preserved: true });
});

test("empty AI suggestions do not erase existing valid suggestions", () => {
  const original = fixture();
  const capabilityResolution = resolveBlueprintCampaignCapabilities(original, providers);
  const savedDraft = {
    blueprint: original,
    capabilityResolution,
    providerDrafts: buildAiProviderCampaignDrafts(original, capabilityResolution),
  };
  const emptyTargeting = structuredClone(original);
  emptyTargeting.targeting.includedLocations = [];
  emptyTargeting.targeting.keywordThemes = [];
  const emptyMessaging = structuredClone(original);
  emptyMessaging.messaging.headlines = [];
  emptyMessaging.messaging.primaryTexts = [];
  emptyMessaging.messaging.descriptions = [];

  const result = mergeAiCampaignDraftRetry(
    savedDraft,
    generated(emptyTargeting, "targeting"),
    generated(emptyMessaging, "messaging"),
    "2026-01-02T00:00:00.000Z",
  );

  assert.deepEqual(result.blueprint.targeting.includedLocations, original.targeting.includedLocations);
  assert.deepEqual(result.blueprint.targeting.keywordThemes, original.targeting.keywordThemes);
  assert.deepEqual(result.blueprint.messaging.headlines, original.messaging.headlines);
  assert.deepEqual(result.blueprint.messaging.primaryTexts, original.messaging.primaryTexts);
});

test("saved-draft recovery passes budget and onlyMissing arguments in the provider recommendation signatures", () => {
  const source = readFileSync(new URL("../routes/onboarding.routes.ts", import.meta.url), "utf8");
  assert.match(source, /googleAds:\s*applyGoogleDraftRecommendations\(\s*providerDrafts\.providers\.googleAds,\s*savedDraft\.blueprint,\s*profile,\s*undefined,\s*true,?\s*\)/);
  assert.match(source, /metaAds:\s*applyMetaDraftRecommendations\(\s*providerDrafts\.providers\.metaAds,\s*savedDraft\.blueprint,\s*profile,\s*undefined,\s*true,?\s*\)/);
  assert.doesNotMatch(source, /applyGoogleDraftRecommendations\([^;\n]*dailyBudget,\s*profileLocationSuggestions\)/);
  assert.doesNotMatch(source, /applyMetaDraftRecommendations\([^;\n]*dailyBudget,\s*profileLocationSuggestions\)/);
});
