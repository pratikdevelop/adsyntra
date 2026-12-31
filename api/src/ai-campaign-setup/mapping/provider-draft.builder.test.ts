import assert from "node:assert/strict";
import test from "node:test";
import exampleBlueprint from "../schemas/ai-campaign-blueprint.v1.example.json" with { type: "json" };
import type { AiCampaignBlueprint, AiCampaignSetupIntake } from "../ai-campaign-setup.types.js";
import { resolveBlueprintCampaignCapabilities } from "./campaign-capability.resolver.js";
import {
  applyProviderDraftLookupOptions,
  applyProviderDraftRecommendations,
  bindSelectedAccountToProviderDraft,
  buildAiProviderCampaignDrafts,
  recommendDailyBudget,
  ProviderDraftFieldUpdateError,
  updateProviderDraftField,
  type ProviderCampaignDraft,
} from "./provider-draft.builder.js";

function fixture(): AiCampaignBlueprint {
  return structuredClone(exampleBlueprint) as AiCampaignBlueprint;
}

const bothProviders: AiCampaignSetupIntake = {
  businessName: "Acme Demo Store",
  websiteUrl: "https://example.com",
  industry: "Retail",
  primaryGoal: "SALES",
  selectedProviders: ["googleAds", "metaAds"],
};

function fieldByPath(draft: ProviderCampaignDraft, path: string) {
  const field = draft.fields.find((item) => item.path === path);
  assert.ok(field, `Expected field ${path}`);
  return field;
}

test("builds a provider-specific Search draft without inventing budget or account currency", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "SEARCH",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "RESPONSIVE_SEARCH",
    rationale: "Search is suitable for users with explicit intent.",
  };

  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const result = buildAiProviderCampaignDrafts(blueprint, resolution, "2026-12-18T12:00:00.000Z");
  const search = result.providers.googleAds;

  assert.equal(search.status, "NEEDS_ACCOUNT");
  assert.equal(search.providerMutationAllowed, false);
  assert.equal(search.readiness.canCreateCampaign, false);
  assert.equal(search.readiness.canRunProviderValidation, false);
  assert.equal(search.readiness.state, "WAITING_FOR_ACCOUNT");
  assert.deepEqual(search.resourceHierarchy, [
    "Google Ads Customer", "Campaign", "Ad Group", "Ad / Criteria",
  ]);
  const sharedObjective = fieldByPath(search, "adSyntra.businessObjective");
  assert.equal(sharedObjective.value, "SALES");
  assert.equal(sharedObjective.requiresConfirmation, true);
  assert.deepEqual(sharedObjective.evidenceIds, []);
  assert.match(sharedObjective.note ?? "", /AdSyntra shared business outcome/);
  const googleObjective = fieldByPath(search, "adSyntra.providerObjective");
  assert.equal(googleObjective.value, "SALES");
  assert.equal(googleObjective.requiresConfirmation, true);
  assert.match(googleObjective.note ?? "", /Google Ads does not expose one universal Campaign objective field/);
  assert.equal(fieldByPath(search, "budget.amount").requirement, "ADVERTISER_REQUIRED");
  assert.equal(fieldByPath(search, "budget.amount").value, null);
  assert.equal(fieldByPath(search, "budget.currencyCode").requirement, "ACCOUNT_LOOKUP_REQUIRED");
  assert.equal(fieldByPath(search, "campaign.status").value, "PAUSED");
  assert.equal(fieldByPath(search, "campaign.status").source, "PROVIDER_REGISTRY");
  assert.equal(fieldByPath(search, "adGroup.name").source, "AI_BLUEPRINT");
  assert.equal(fieldByPath(search, "ad.finalUrl").source, "BUSINESS_PROFILE");
  assert.equal(fieldByPath(search, "campaign.networkSettings.targetSearchNetwork").source, "SYSTEM_DEFAULT");
  assert.equal(fieldByPath(search, "campaign.status").editable, false);
  const politicalDeclaration = fieldByPath(search, "campaign.containsEuPoliticalAdvertising");
  assert.equal(politicalDeclaration.requirement, "ADVERTISER_REQUIRED");
  assert.equal(politicalDeclaration.required, true);
  assert.equal(politicalDeclaration.value, null);
  assert.equal(politicalDeclaration.blocking, true);
  assert.deepEqual(politicalDeclaration.constraints?.acceptedValues, [
    "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING",
    "CONTAINS_EU_POLITICAL_ADVERTISING",
  ]);
  assert.equal(fieldByPath(search, "campaign.schedule.startDate").required, false);
  assert.equal(fieldByPath(search, "campaign.networkSettings.targetGoogleSearch").value, true);
  assert.equal(fieldByPath(search, "campaign.networkSettings.targetGoogleSearch").editable, false);
  assert.equal(fieldByPath(search, "campaign.networkSettings.targetSearchNetwork").requiresConfirmation, true);
  assert.equal(fieldByPath(search, "campaign.networkSettings.targetContentNetwork").requiresConfirmation, true);
  assert.equal(fieldByPath(search, "locations.geoTargetConstants").requirement, "ACCOUNT_LOOKUP_REQUIRED");
  assert.ok(fieldByPath(search, "campaign.biddingStrategy").constraints?.acceptedValues?.length);
  assert.equal(fieldByPath(search, "campaign.biddingOptions.targetCpa").required, false);
  assert.equal(fieldByPath(search, "keywords.matchType").blocking, true);
  assert.equal(fieldByPath(search, "keywords.themes").requirement, "AI_PROPOSABLE");
  assert.equal(fieldByPath(search, "keywords.positive").requirement, "ADVERTISER_REQUIRED");
  assert.deepEqual(fieldByPath(search, "keywords.positive").value, blueprint.strategy.keywordThemes);
  assert.equal(fieldByPath(search, "keywords.positive").source, "AI_BLUEPRINT");
  assert.equal(fieldByPath(search, "keywords.positive").requiresConfirmation, true);
  assert.ok(search.fields.some((item) => item.path === "ad.headlines"));
  assert.equal(search.fields.some((item) => item.path.startsWith("assetGroups[")), false);
});


test("maps AI long-headline copy into Google Display and Performance Max fields", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "DISPLAY",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "RESPONSIVE_DISPLAY",
    rationale: "Display is a candidate.",
  };
  const initialDisplay = buildAiProviderCampaignDrafts(blueprint, resolveBlueprintCampaignCapabilities(blueprint, bothProviders)).providers.googleAds;
  assert.equal(fieldByPath(initialDisplay, "adCreativeDraft.longHeadline").source, "NONE");

  blueprint.messaging.longHeadlines = ["Discover thoughtful home essentials designed for everyday living."];
  const display = buildAiProviderCampaignDrafts(blueprint, resolveBlueprintCampaignCapabilities(blueprint, bothProviders)).providers.googleAds;
  assert.equal(fieldByPath(display, "adCreativeDraft.longHeadline").value, blueprint.messaging.longHeadlines[0]);
  assert.equal(fieldByPath(display, "adCreativeDraft.longHeadline").source, "AI_BLUEPRINT");

  blueprint.providerRecommendations.googleAds.campaignType = "PERFORMANCE_MAX";
  const pmax = buildAiProviderCampaignDrafts(blueprint, resolveBlueprintCampaignCapabilities(blueprint, bothProviders)).providers.googleAds;
  assert.deepEqual(fieldByPath(pmax, "assetGroups[0].longHeadlines").value, blueprint.messaging.longHeadlines);
  assert.equal(fieldByPath(pmax, "assetGroups[0].longHeadlines").source, "AI_BLUEPRINT");
});

test("requires an explicit Google political advertising declaration and records advertiser confirmation", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "SEARCH",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "RESPONSIVE_SEARCH",
    rationale: "Search is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;

  const declared = updateProviderDraftField(
    draft,
    "campaign.containsEuPoliticalAdvertising",
    "CONTAINS_EU_POLITICAL_ADVERTISING",
  );
  const declaration = fieldByPath(declared, "campaign.containsEuPoliticalAdvertising");
  assert.equal(declaration.value, "CONTAINS_EU_POLITICAL_ADVERTISING");
  assert.equal(declaration.source, "USER_INPUT");
  assert.equal(declaration.requiresConfirmation, false);
  assert.equal(declaration.blocking, false);
});

test("resolves selected-account resources for preview-only campaign types without enabling creation", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_AWARENESS",
    destination: "WEBSITE",
    optimizationIntent: "REACH",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Awareness is a planning candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const base = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;
  const previewOnly = { ...base, status: "PREVIEW_ONLY" as const };
  const bound = bindSelectedAccountToProviderDraft(previewOnly, {
    provider: "metaAds", accountId: "act_123", accountName: "Connected Meta Account", currency: "INR", timezone: "Asia/Kolkata",
  });
  assert.equal(fieldByPath(bound, "campaign.providerAccountId").value, "act_123");
  assert.equal(bound.status, "PREVIEW_ONLY");
  assert.equal(bound.providerMutationAllowed, false);
  assert.equal(bound.readiness.canCreateCampaign, false);
});

test("maps Meta Single Video to its own provider media field only when its live gate is enabled", () => {
  const previous = process.env.META_VIDEO_LIVE_CREATION_ENABLED;
  process.env.META_VIDEO_LIVE_CREATION_ENABLED = "true";
  try {
    const blueprint = fixture();
    blueprint.providerRecommendations.metaAds = {
      ...blueprint.providerRecommendations.metaAds,
      recommended: true,
      objective: "OUTCOME_TRAFFIC",
      destination: "WEBSITE",
      optimizationIntent: "LINK_CLICKS",
      creativeApproach: "SINGLE_VIDEO",
      rationale: "A product demonstration video is a suitable traffic creative.",
    };
    const meta = buildAiProviderCampaignDrafts(
      blueprint,
      resolveBlueprintCampaignCapabilities(blueprint, bothProviders),
    ).providers.metaAds;
    assert.equal(meta.liveCreateScope, "GUARDED_META_FORMAT");
    assert.equal(fieldByPath(meta, "ads[0].creative.format").value, "SINGLE_VIDEO");
    assert.equal(fieldByPath(meta, "ads[0].creative.video").requirement, "ACCOUNT_LOOKUP_REQUIRED");
    assert.equal(fieldByPath(meta, "ads[0].creative.video").required, true);
    assert.equal(meta.fields.some((item) => item.path === "ads[0].creative.image"), false);
    assert.equal(meta.providerMutationAllowed, false);
    assert.equal(meta.readiness.canCreateCampaign, false);
  } finally {
    if (previous === undefined) delete process.env.META_VIDEO_LIVE_CREATION_ENABLED;
    else process.env.META_VIDEO_LIVE_CREATION_ENABLED = previous;
  }
});

test("keeps Meta Single Video blocked when its default-off live gate is disabled", () => {
  const previous = process.env.META_VIDEO_LIVE_CREATION_ENABLED;
  process.env.META_VIDEO_LIVE_CREATION_ENABLED = "false";
  try {
    const blueprint = fixture();
    blueprint.providerRecommendations.metaAds = {
      ...blueprint.providerRecommendations.metaAds,
      recommended: true,
      objective: "OUTCOME_TRAFFIC",
      destination: "WEBSITE",
      optimizationIntent: "LINK_CLICKS",
      creativeApproach: "SINGLE_VIDEO",
      rationale: "A product demonstration video is a suitable traffic creative.",
    };
    const meta = buildAiProviderCampaignDrafts(
      blueprint,
      resolveBlueprintCampaignCapabilities(blueprint, bothProviders),
    ).providers.metaAds;
    assert.equal(meta.liveCreateScope, "NOT_ENABLED");
    assert.equal(fieldByPath(meta, "ads[0].creative.format").requirement, "UNSUPPORTED");
    assert.equal(meta.providerMutationAllowed, false);
    assert.equal(meta.readiness.canCreateCampaign, false);
  } finally {
    if (previous === undefined) delete process.env.META_VIDEO_LIVE_CREATION_ENABLED;
    else process.env.META_VIDEO_LIVE_CREATION_ENABLED = previous;
  }
});

test("allows users to change a resource field only to options returned by the selected account", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LINK_CLICKS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Website traffic is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;
  const withResources = applyProviderDraftLookupOptions(draft, [{
    fieldPath: "ads[0].identity.pageId",
    options: [{ value: "1001", label: "Primary Page" }, { value: "1002", label: "Secondary Page" }],
  }]);
  assert.equal(fieldByPath(withResources, "ads[0].identity.pageId").value, null);
  assert.equal(fieldByPath(withResources, "ads[0].identity.pageId").editable, true);
  const selected = updateProviderDraftField(withResources, "ads[0].identity.pageId", "1002");
  assert.equal(fieldByPath(selected, "ads[0].identity.pageId").value, "1002");
  assert.equal(fieldByPath(selected, "ads[0].identity.pageId").source, "USER_INPUT");
  assert.throws(() => updateProviderDraftField(withResources, "ads[0].identity.pageId", "9999"),
    (error: unknown) => error instanceof ProviderDraftFieldUpdateError && error.statusCode === 409);
});

test("applies AI budget and bidding recommendations as editable draft values", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "SEARCH",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "RESPONSIVE_SEARCH",
    rationale: "Search is suitable.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;
  const recommended = applyProviderDraftRecommendations(draft, {
    "budget.amount": 125,
    "campaign.biddingStrategy": "MAXIMIZE_CONVERSIONS",
  });
  assert.equal(fieldByPath(recommended, "budget.amount").value, 125);
  assert.equal(fieldByPath(recommended, "budget.amount").source, "BUSINESS_PROFILE");
  assert.equal(fieldByPath(recommended, "budget.amount").editable, true);
  assert.equal(fieldByPath(recommended, "budget.amount").requiresConfirmation, true);
  assert.match(fieldByPath(recommended, "budget.amount").note ?? "", /saved Business Profile and selected ad account currency/);
  assert.equal(fieldByPath(recommended, "campaign.biddingStrategy").value, "MAXIMIZE_CONVERSIONS");
});

test("applies Meta daily budget suggestions as confirmation-required Business Profile values", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LINK_CLICKS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Website traffic is suitable.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;
  const recommended = applyProviderDraftRecommendations(draft, {
    "campaign.budgetMode": "CAMPAIGN_DAILY",
    "campaign.dailyBudgetAmount": 246.71,
  });
  const budget = fieldByPath(recommended, "campaign.dailyBudgetAmount");
  assert.equal(budget.value, 246.71);
  assert.equal(budget.source, "BUSINESS_PROFILE");
  assert.equal(budget.state, "PROPOSED");
  assert.equal(budget.requiresConfirmation, true);
  assert.match(budget.note ?? "", /selected ad account currency/);
});

test("derives a daily budget from a matching Business Profile budget and splits it across selected providers", () => {
  const profile = {
    monthlyAdBudget: 2_000,
    currency: "USD",
    businessModel: "ONLINE_ONLY" as const,
    industry: { code: "ECOMMERCE", label: "Online retail" },
  };
  assert.equal(
    recommendDailyBudget(profile, "USD", ["googleAds", "metaAds"]),
    32.89,
  );
});

test("suggests a conservative INR starter budget when no monthly budget was supplied", () => {
  const onlineProfile = {
    currency: "INR",
    businessModel: "ONLINE_ONLY" as const,
    industry: { code: "ECOMMERCE", label: "Online retail" },
  };
  const storefrontProfile = {
    currency: "INR",
    businessModel: "STORE_FRONT" as const,
    industry: { code: "RETAIL", label: "Retail" },
  };

  assert.equal(recommendDailyBudget(onlineProfile, "INR", ["googleAds"]), 493.42);
  assert.equal(recommendDailyBudget(storefrontProfile, "INR", ["googleAds"]), 246.71);
});

test("does not convert a profile budget when its currency differs from the selected account", () => {
  const profile = {
    monthlyAdBudget: 2_000,
    currency: "USD",
    businessModel: "ONLINE_ONLY" as const,
    industry: { code: "ECOMMERCE", label: "Online retail" },
  };
  // Use the INR online-retail starter range instead of treating USD 2,000 as INR.
  assert.equal(recommendDailyBudget(profile, "INR", ["googleAds", "metaAds"]), 246.71);
  assert.equal(recommendDailyBudget(null, "USD", ["googleAds"]), undefined);
});

test("does not replace an explicit zero monthly budget with a starter estimate", () => {
  const profile = {
    monthlyAdBudget: 0,
    currency: "INR",
    businessModel: "ONLINE_ONLY" as const,
    industry: { code: "ECOMMERCE", label: "Online retail" },
  };
  assert.equal(recommendDailyBudget(profile, "INR", ["googleAds"]), undefined);
});

test("repeated recommendation and account enrichment keeps notes and reasons idempotent", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "SEARCH",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "RESPONSIVE_SEARCH",
    rationale: "Search is suitable.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const base = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;
  const withDuplicateReason = {
    ...base,
    reasons: [...base.reasons, "Keep this meaningful provider warning.", "Keep this meaningful provider warning."],
  };
  const bound = bindSelectedAccountToProviderDraft(withDuplicateReason, {
    provider: "googleAds",
    accountId: "1234567890",
    accountName: "Selected account",
    currency: "USD",
    timezone: "America/Los_Angeles",
  });

  const geographicLookup = {
    fieldPath: "locations.includedGeoTargetConstants",
    options: [{ value: "geoTargetConstants/101", label: "Indore · IN · CITY" }],
    defaultValue: [],
    autoSelectSingle: false,
    note: "Google GeoTargetConstant resources matching included places.",
  };
  let enriched = updateProviderDraftField(
    applyProviderDraftLookupOptions(bound, [geographicLookup]),
    "locations.includedGeoTargetConstants",
    ["geoTargetConstants/101"],
  );
  for (let index = 0; index < 6; index += 1) {
    enriched = applyProviderDraftRecommendations(enriched, {
      "budget.amount": 32.89,
      "keywords.themes": ["Custom furniture"],
    });
    enriched = applyProviderDraftLookupOptions(enriched, [geographicLookup]);
    enriched = bindSelectedAccountToProviderDraft(enriched, {
      provider: "googleAds",
      accountId: "1234567890",
      accountName: "Selected account",
      currency: "USD",
      timezone: "America/Los_Angeles",
    });
  }

  const budgetNote = fieldByPath(enriched, "budget.amount").note ?? "";
  const geoNote = fieldByPath(enriched, "locations.includedGeoTargetConstants").note ?? "";
  assert.equal(geoNote.split("Select provider-returned Google GeoTargetConstant resources").length - 1, 1);
  assert.equal(geoNote.split("Google GeoTargetConstant resources matching included places.").length - 1, 1);
  assert.equal(geoNote.split("1 eligible resource option(s) loaded from the selected account.").length - 1, 1);
  assert.deepEqual(fieldByPath(enriched, "locations.includedGeoTargetConstants").value, ["geoTargetConstants/101"]);
  assert.equal(fieldByPath(enriched, "locations.includedGeoTargetConstants").source, "USER_INPUT");
  assert.equal(budgetNote.split("Suggested deterministically from the saved Business Profile and selected ad account currency").length - 1, 1);
  assert.equal(enriched.reasons.filter((reason) => reason === "Selected account resolved: Selected account.").length, 1);
  assert.equal(enriched.reasons.filter((reason) => reason === "Keep this meaningful provider warning.").length, 1);
});

test("monthly-budget-derived provider recommendations never overwrite a manual budget edit", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "SEARCH",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "RESPONSIVE_SEARCH",
    rationale: "Search is suitable.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;
  const suggested = applyProviderDraftRecommendations(draft, { "budget.amount": 32.89 });
  const manual = updateProviderDraftField(suggested, "budget.amount", 45);
  const afterRefinementEnrichment = applyProviderDraftRecommendations(manual, {
    "budget.amount": 32.89,
    "keywords.themes": ["Updated targeting theme"],
  });

  assert.equal(fieldByPath(afterRefinementEnrichment, "budget.amount").value, 45);
  assert.equal(fieldByPath(afterRefinementEnrichment, "budget.amount").source, "USER_INPUT");
});

test("section recommendations preserve advertiser copy, account binding, and unrelated provider fields", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "SEARCH",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "RESPONSIVE_SEARCH",
    rationale: "Search is suitable.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;
  const edited = updateProviderDraftField(draft, "ad.headlines", ["Advertiser-authored headline"]);
  const bound = bindSelectedAccountToProviderDraft(edited, {
    provider: "googleAds",
    accountId: "1234567890",
    accountName: "Selected account",
    currency: "USD",
    timezone: "America/Los_Angeles",
  });
  const campaignNameBefore = fieldByPath(bound, "campaign.name").value;
  const refreshed = applyProviderDraftRecommendations(bound, {
    "ad.headlines": ["AI replacement headline"],
    "keywords.themes": ["Updated targeting theme"],
  });

  assert.deepEqual(fieldByPath(refreshed, "ad.headlines").value, ["Advertiser-authored headline"]);
  assert.equal(fieldByPath(refreshed, "ad.headlines").source, "USER_INPUT");
  assert.equal(fieldByPath(refreshed, "campaign.providerAccountId").value, "1234567890");
  assert.equal(fieldByPath(refreshed, "campaign.name").value, campaignNameBefore);
  assert.deepEqual(fieldByPath(refreshed, "keywords.themes").value, ["Updated targeting theme"]);
});

test("Search keyword recommendations use Phrase match and preserve advertiser-entered keywords", () => {
  const blueprint = fixture();
  blueprint.strategy.primaryGoal = "WEBSITE_TRAFFIC";
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "SEARCH",
    businessObjective: "WEBSITE_TRAFFIC",
    optimizationIntent: "CLICKS",
    creativeApproach: "RESPONSIVE_SEARCH",
    rationale: "Search keyword handoff fixture.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;
  const candidates = ["custom furniture store", "made to measure furniture"];
  const suggested = applyProviderDraftRecommendations(draft, {
    "keywords.positive": candidates,
    "keywords.matchType": "PHRASE",
  });

  assert.deepEqual(fieldByPath(suggested, "keywords.positive").value, candidates);
  assert.equal(fieldByPath(suggested, "keywords.matchType").value, "PHRASE");

  const edited = updateProviderDraftField(suggested, "keywords.positive", ["custom furniture shop near me"]);
  const refreshed = applyProviderDraftRecommendations(edited, {
    "keywords.positive": ["AI replacement keyword"],
    "keywords.matchType": "PHRASE",
  });
  assert.deepEqual(fieldByPath(refreshed, "keywords.positive").value, ["custom furniture shop near me"]);
  assert.equal(fieldByPath(refreshed, "keywords.positive").source, "USER_INPUT");
});

test("AI language lookup suggestions are prefilled but remain pending advertiser confirmation", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true, campaignType: "DISPLAY", businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS", creativeApproach: "RESPONSIVE_DISPLAY",
    rationale: "Language lookup confirmation fixture.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const base = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;
  const suggested = applyProviderDraftLookupOptions(base, [{
    fieldPath: "languages",
    options: [{ value: "languageConstants/1000", label: "English · en" }],
    defaultValue: ["languageConstants/1000"],
    requiresConfirmation: true,
  }]);
  const language = fieldByPath(suggested, "languages");
  assert.deepEqual(language.value, ["languageConstants/1000"]);
  assert.equal(language.state, "RESOLVED");
  assert.equal(language.requiresConfirmation, true);
});

test("suggests provider-length PMax headlines and keeps overlong advertiser edits invalid", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "PERFORMANCE_MAX",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "PERFORMANCE_MAX_ASSET_GROUP",
    rationale: "Performance Max is a candidate.",
  };
  blueprint.messaging.headlines = ["Custom furniture for every room", "Made for modern homes", "Built to fit your space"];

  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const result = buildAiProviderCampaignDrafts(blueprint, resolution);
  const headlines = fieldByPath(result.providers.googleAds, "assetGroups[0].headlines");
  assert.equal(headlines.state, "PROPOSED");
  assert.ok(Array.isArray(headlines.value));
  assert.ok((headlines.value as string[]).every((headline) => [...headline].length <= 30));
  assert.deepEqual((headlines.value as string[])[0], "Custom furniture");
  assert.match(headlines.note ?? "", /shortened at phrase boundaries to fit the 30-character provider limit/);

  const edited = updateProviderDraftField(result.providers.googleAds, "assetGroups[0].headlines", [
    "A".repeat(31),
    "Valid second headline",
    "Valid third headline",
  ]);
  const invalidManualValue = fieldByPath(edited, "assetGroups[0].headlines");
  assert.equal(invalidManualValue.state, "INVALID");
  assert.equal(invalidManualValue.blocking, true);
  assert.ok(invalidManualValue.validationMessages?.some((message) => message.includes("30 characters")));
  assert.equal(invalidManualValue.value && (invalidManualValue.value as string[])[0], "A".repeat(31));
});

test("counts Unicode code points when fitting PMax headlines", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "PERFORMANCE_MAX",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "PERFORMANCE_MAX_ASSET_GROUP",
    rationale: "Performance Max is a candidate.",
  };
  blueprint.messaging.headlines = ["😀".repeat(30), "Made for modern homes", "Built to fit your space"];

  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const result = buildAiProviderCampaignDrafts(blueprint, resolution);
  const headlines = fieldByPath(result.providers.googleAds, "assetGroups[0].headlines");

  assert.equal(headlines.state, "PROPOSED");
  assert.deepEqual((headlines.value as string[])[0], "😀".repeat(30));
  assert.equal([...(headlines.value as string[])[0]!].length, 30);
});

test("repeated PMax recommendations preserve advertiser-authored headline edits", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "PERFORMANCE_MAX",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "PERFORMANCE_MAX_ASSET_GROUP",
    rationale: "Performance Max is a candidate.",
  };
  blueprint.messaging.headlines = ["Custom furniture for every room", "Made for modern homes", "Built to fit your space"];

  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const base = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;
  const manualValue = ["Furniture made for you", "Thoughtful home furnishings", "Made for modern living"];
  const manual = updateProviderDraftField(base, "assetGroups[0].headlines", manualValue);
  const refreshed = applyProviderDraftRecommendations(manual, {
    "assetGroups[0].headlines": blueprint.messaging.headlines,
  });
  const repeated = applyProviderDraftRecommendations(refreshed, {
    "assetGroups[0].headlines": blueprint.messaging.headlines,
  });

  assert.deepEqual(fieldByPath(repeated, "assetGroups[0].headlines").value, manualValue);
  assert.equal(fieldByPath(repeated, "assetGroups[0].headlines").source, "USER_INPUT");
  assert.equal(fieldByPath(repeated, "assetGroups[0].headlines").state, "PROPOSED");
});

test("uses the Google Performance Max asset-group hierarchy and leaves missing required assets unresolved", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "PERFORMANCE_MAX",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "PERFORMANCE_MAX_ASSET_GROUP",
    rationale: "Performance Max is a candidate subject to its asset requirements.",
  };

  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const result = buildAiProviderCampaignDrafts(blueprint, resolution);
  const pmax = result.providers.googleAds;

  assert.equal(pmax.status, "NEEDS_ACCOUNT");
  assert.ok(pmax.resourceHierarchy.includes("Asset Group"));
  assert.equal(pmax.fields.some((item) => item.path.startsWith("adGroups[")), false);
  assert.deepEqual(fieldByPath(pmax, "assetGroups[0].longHeadlines").value, []);
  assert.equal(fieldByPath(pmax, "assetGroups[0].longHeadlines").blocking, true);
  assert.equal(fieldByPath(pmax, "assetGroups[0].landscapeMarketingImages").state, "MISSING");
  assert.equal(fieldByPath(pmax, "assetGroups[0].squareMarketingImages").state, "MISSING");
  assert.equal(fieldByPath(pmax, "campaign.brandGuidelinesEnabled").blocking, true);
  assert.equal(fieldByPath(pmax, "campaign.branding.logoAssetResourceNames").state, "CONDITIONAL");
  assert.equal(fieldByPath(pmax, "campaign.branding.logoAssetResourceNames").blocking, false);
  assert.equal(fieldByPath(pmax, "budget.amount").value, null);
});


test("switches Performance Max brand assets to the correct campaign-level configuration", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "PERFORMANCE_MAX",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "PERFORMANCE_MAX_ASSET_GROUP",
    rationale: "Performance Max is a candidate subject to its asset requirements.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;

  assert.equal(fieldByPath(draft, "assetGroups[0].mediaAssets.logoAssetResourceNames").state, "CONDITIONAL");
  assert.equal(fieldByPath(draft, "assetGroups[0].mediaAssets.logoAssetResourceNames").blocking, false);
  assert.equal(fieldByPath(draft, "campaign.branding.logoAssetResourceNames").state, "CONDITIONAL");

  const enabled = updateProviderDraftField(draft, "campaign.brandGuidelinesEnabled", true);
  assert.equal(fieldByPath(enabled, "campaign.branding.logoAssetResourceNames").state, "MISSING");
  assert.equal(fieldByPath(enabled, "campaign.branding.logoAssetResourceNames").blocking, true);
  assert.equal(fieldByPath(enabled, "campaign.branding.businessName").required, true);
  assert.equal(fieldByPath(enabled, "assetGroups[0].mediaAssets.logoAssetResourceNames").state, "NOT_APPLICABLE");
  assert.equal(fieldByPath(enabled, "assetGroups[0].businessName").state, "NOT_APPLICABLE");

  const disabled = updateProviderDraftField(draft, "campaign.brandGuidelinesEnabled", false);
  assert.equal(fieldByPath(disabled, "assetGroups[0].mediaAssets.logoAssetResourceNames").state, "MISSING");
  assert.equal(fieldByPath(disabled, "assetGroups[0].mediaAssets.logoAssetResourceNames").blocking, true);
  assert.equal(fieldByPath(disabled, "assetGroups[0].businessName").required, true);
  assert.equal(fieldByPath(disabled, "campaign.branding.logoAssetResourceNames").state, "NOT_APPLICABLE");
  assert.equal(fieldByPath(disabled, "campaign.branding.businessName").state, "NOT_APPLICABLE");
});

test("Google provider draft has one authoritative declaration and schedule field per configuration slot", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "PERFORMANCE_MAX",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "PERFORMANCE_MAX_ASSET_GROUP",
    rationale: "Performance Max is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;
  for (const path of [
    "campaign.containsEuPoliticalAdvertising",
    "campaign.schedule.startDate",
    "campaign.schedule.endDate",
  ]) {
    assert.equal(draft.fields.filter((field) => field.path === path).length, 1, `${path} must be unique`);
  }
  assert.equal(fieldByPath(draft, "campaign.containsEuPoliticalAdvertising").required, true);
  assert.equal(fieldByPath(draft, "campaign.containsEuPoliticalAdvertising").value, null);
});

test("creates only the guarded Meta Single Image candidate and marks account-owned resources as lookups", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LANDING_PAGE_VIEWS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Website traffic is a candidate.",
  };

  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const result = buildAiProviderCampaignDrafts(blueprint, resolution);
  const meta = result.providers.metaAds;

  assert.equal(meta.status, "NEEDS_ACCOUNT");
  assert.equal(meta.liveCreateScope, "GUARDED_META_SINGLE_IMAGE");
  assert.equal(meta.providerMutationAllowed, false);
  assert.equal(meta.readiness.canCreateCampaign, false);
  assert.equal(meta.readiness.canRunProviderValidation, false);
  assert.equal(meta.readiness.state, "WAITING_FOR_ACCOUNT");
  assert.equal(fieldByPath(meta, "campaign.specialAdCategoryDeclaration").state, "MISSING");
  assert.equal(fieldByPath(meta, "campaign.specialAdCategories").state, "CONDITIONAL");
  assert.equal(fieldByPath(meta, "ads[0].identity.pageId").requirement, "ACCOUNT_LOOKUP_REQUIRED");
  assert.equal(fieldByPath(meta, "adSets[0].budget.currencyCode").requirement, "ACCOUNT_LOOKUP_REQUIRED");
  assert.equal(fieldByPath(meta, "ads[0].creative.format").value, "SINGLE_IMAGE");
  assert.equal(fieldByPath(meta, "ads[0].measurement.pixelOrDatasetId").required, false);
  assert.equal(fieldByPath(meta, "ads[0].destination.url").required, true);
  assert.equal(fieldByPath(meta, "campaign.specialAdCategories").constraints?.acceptedValues?.includes("ISSUES_ELECTIONS_POLITICS"), true);
});




test("validates numeric Meta budget edits and keeps zero-spend campaigns blocked", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LANDING_PAGE_VIEWS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Website traffic is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;
  const budgetMode = updateProviderDraftField(draft, "campaign.budgetMode", "CAMPAIGN_DAILY");
  const zeroBudget = updateProviderDraftField(budgetMode, "campaign.dailyBudgetAmount", 0);

  assert.equal(fieldByPath(zeroBudget, "campaign.dailyBudgetAmount").state, "INVALID");
  assert.equal(fieldByPath(zeroBudget, "campaign.dailyBudgetAmount").blocking, true);
  assert.throws(
    () => updateProviderDraftField(budgetMode, "campaign.dailyBudgetAmount", "100"),
    ProviderDraftFieldUpdateError,
  );

  const validBudget = updateProviderDraftField(budgetMode, "campaign.dailyBudgetAmount", 100);
  assert.equal(fieldByPath(validBudget, "campaign.dailyBudgetAmount").state, "PROPOSED");
  assert.equal(fieldByPath(validBudget, "campaign.dailyBudgetAmount").blocking, false);
  assert.equal(validBudget.providerMutationAllowed, false);
});

test("supports explicit Meta Special Ad Category NONE and conditional country requirements", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_LEADS",
    destination: "INSTANT_FORM",
    optimizationIntent: "LEAD_GENERATION",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Instant Form lead generation is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;

  const none = updateProviderDraftField(draft, "campaign.specialAdCategoryDeclaration", "NONE");
  assert.equal(fieldByPath(none, "campaign.specialAdCategories").state, "NOT_APPLICABLE");
  assert.equal(fieldByPath(none, "campaign.specialAdCategoryCountries").state, "NOT_APPLICABLE");

  const categories = updateProviderDraftField(draft, "campaign.specialAdCategoryDeclaration", "CATEGORIES_APPLY");
  assert.equal(fieldByPath(categories, "campaign.specialAdCategories").required, true);
  assert.equal(fieldByPath(categories, "campaign.specialAdCategories").blocking, true);
  assert.equal(fieldByPath(categories, "campaign.specialAdCategoryCountries").blocking, true);

  const selected = updateProviderDraftField(categories, "campaign.specialAdCategories", ["HOUSING"]);
  assert.equal(fieldByPath(selected, "campaign.specialAdCategories").blocking, false);
  assert.equal(fieldByPath(selected, "campaign.specialAdCategoryCountries").blocking, true);

  const countries = updateProviderDraftField(selected, "campaign.specialAdCategoryCountries", ["US"]);
  assert.equal(fieldByPath(countries, "campaign.specialAdCategoryCountries").blocking, false);
});


test("requires Meta bid constraints only for the selected compatible bid strategy", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_SALES",
    destination: "WEBSITE",
    optimizationIntent: "OFFSITE_CONVERSIONS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Website sales is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;
  const strategyField = fieldByPath(draft, "adSets[0].bidStrategy");
  const allowed = strategyField.constraints?.acceptedValues ?? [];
  const bidCap = allowed.includes("LOWEST_COST_WITH_BID_CAP") ? "LOWEST_COST_WITH_BID_CAP" :
    allowed.includes("COST_CAP") ? "COST_CAP" : null;

  if (bidCap) {
    const selected = updateProviderDraftField(draft, "adSets[0].bidStrategy", bidCap);
    assert.equal(fieldByPath(selected, "adSets[0].bidAmountInput").required, true);
    assert.equal(fieldByPath(selected, "adSets[0].bidAmountInput").blocking, true);
    const withBid = updateProviderDraftField(selected, "adSets[0].bidAmountInput", 10);
    assert.equal(fieldByPath(withBid, "adSets[0].bidAmountInput").blocking, false);
    assert.equal(fieldByPath(withBid, "adSets[0].bidConstraints.roasAverageFloor").state, "NOT_APPLICABLE");
  }

  if (allowed.includes("LOWEST_COST_WITH_MIN_ROAS")) {
    const selected = updateProviderDraftField(draft, "adSets[0].bidStrategy", "LOWEST_COST_WITH_MIN_ROAS");
    assert.equal(fieldByPath(selected, "adSets[0].bidConstraints.roasAverageFloor").required, true);
    assert.equal(fieldByPath(selected, "adSets[0].bidConstraints.roasAverageFloor").blocking, true);
    const withFloor = updateProviderDraftField(selected, "adSets[0].bidConstraints.roasAverageFloor", 1.5);
    assert.equal(fieldByPath(withFloor, "adSets[0].bidConstraints.roasAverageFloor").blocking, false);
    assert.equal(fieldByPath(withFloor, "adSets[0].bidAmountInput").state, "NOT_APPLICABLE");
  }
});

test("blocks incompatible Performance Max URL expansion and text customization settings", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "PERFORMANCE_MAX",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "PERFORMANCE_MAX_ASSET_GROUP",
    rationale: "Performance Max is a candidate subject to its asset requirements.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;
  const withExpansion = updateProviderDraftField(draft, "campaign.assetAutomation.finalUrlExpansionEnabled", true);
  const disabledCustomization = updateProviderDraftField(withExpansion, "campaign.assetAutomation.textAssetCustomizationEnabled", false);

  assert.equal(fieldByPath(disabledCustomization, "campaign.assetAutomation.textAssetCustomizationEnabled").state, "INVALID");
  assert.equal(fieldByPath(disabledCustomization, "campaign.assetAutomation.textAssetCustomizationEnabled").blocking, true);
  assert.ok(fieldByPath(disabledCustomization, "campaign.assetAutomation.textAssetCustomizationEnabled").validationMessages?.length);
});

test("validates Meta manual placements and excludes manual fields for automatic placement mode", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LANDING_PAGE_VIEWS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Website traffic is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;

  assert.equal(fieldByPath(draft, "adSets[0].placements.mode").blocking, true);
  assert.equal(fieldByPath(draft, "adSets[0].placements.publisherPlatforms").state, "CONDITIONAL");

  const automatic = updateProviderDraftField(draft, "adSets[0].placements.mode", "AUTOMATIC");
  assert.equal(fieldByPath(automatic, "adSets[0].placements.publisherPlatforms").state, "NOT_APPLICABLE");

  const manual = updateProviderDraftField(draft, "adSets[0].placements.mode", "MANUAL");
  assert.equal(fieldByPath(manual, "adSets[0].placements.publisherPlatforms").state, "MISSING");
  assert.equal(fieldByPath(manual, "adSets[0].placements.publisherPlatforms").blocking, true);

  const selected = updateProviderDraftField(manual, "adSets[0].placements.publisherPlatforms", ["facebook", "instagram"]);
  assert.deepEqual(fieldByPath(selected, "adSets[0].placements.publisherPlatforms").value, ["facebook", "instagram"]);
  assert.equal(fieldByPath(selected, "adSets[0].placements.publisherPlatforms").blocking, false);
  assert.throws(
    () => updateProviderDraftField(manual, "adSets[0].placements.publisherPlatforms", ["unsupported"]),
    ProviderDraftFieldUpdateError,
  );
});

test("keeps Meta Carousel recommendations preview-only instead of silently coercing them to Single Image", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LANDING_PAGE_VIEWS",
    creativeApproach: "CAROUSEL",
    rationale: "Carousel was suggested but is not in this live-create slice.",
  };

  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const result = buildAiProviderCampaignDrafts(blueprint, resolution);
  const meta = result.providers.metaAds;

  assert.equal(meta.status, "PREVIEW_ONLY");
  assert.equal(fieldByPath(meta, "ads[0].creative.format").value, "CAROUSEL");
  assert.equal(fieldByPath(meta, "ads[0].creative.format").state, "BLOCKED");
  assert.equal(fieldByPath(meta, "ads[0].creative.format").requirement, "UNSUPPORTED");
});

test("keeps Meta combinations outside the guarded live-creation allowlist preview-only", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_AWARENESS",
    destination: "WEBSITE",
    optimizationIntent: "REACH",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Awareness is a planning suggestion only.",
  };

  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const result = buildAiProviderCampaignDrafts(blueprint, resolution);
  const meta = result.providers.metaAds;

  assert.equal(meta.status, "PREVIEW_ONLY");
  assert.equal(meta.liveCreateScope, "NOT_ENABLED");
  assert.equal(fieldByPath(meta, "provider.liveCreateGate").requirement, "UNSUPPORTED");
});


test("binds only an authenticated selected account and resolves read-only currency/timezone fields", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "SEARCH",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "RESPONSIVE_SEARCH",
    rationale: "Search is recommended.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;
  assert.equal(draft.status, "NEEDS_ACCOUNT");
  assert.equal(draft.accountConnectionRequired, true);

  const bound = bindSelectedAccountToProviderDraft(draft, {
    provider: "googleAds",
    accountId: "1234567890",
    accountName: "Acme Google Ads",
    currency: "INR",
    timezone: "Asia/Kolkata",
  });

  assert.equal(bound.status, "CONFIGURING");
  assert.equal(bound.accountConnectionRequired, false);
  assert.equal(fieldByPath(bound, "campaign.providerAccountId").value, "1234567890");
  assert.equal(fieldByPath(bound, "campaign.providerAccountId").state, "RESOLVED");
  assert.equal(fieldByPath(bound, "campaign.providerAccountId").editable, false);
  assert.equal(fieldByPath(bound, "budget.currencyCode").value, "INR");
  assert.equal(fieldByPath(bound, "budget.currencyCode").state, "RESOLVED");
  assert.equal(fieldByPath(bound, "campaign.accountTimeZone").value, "Asia/Kolkata");
  assert.equal(fieldByPath(bound, "campaign.accountTimeZone").state, "RESOLVED");
  assert.equal(bound.providerMutationAllowed, false);
  assert.equal(bound.readiness.canCreateCampaign, false);
});

test("selected-account binding rejects provider mismatch and leaves invalid account currency unresolved", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LANDING_PAGE_VIEWS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Traffic is recommended.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;

  assert.throws(() => bindSelectedAccountToProviderDraft(draft, {
    provider: "googleAds",
    accountId: "1234567890",
    accountName: "Wrong provider",
  }));

  const bound = bindSelectedAccountToProviderDraft(draft, {
    provider: "metaAds",
    accountId: "123456789012345",
    accountName: "Acme Meta Ads",
    currency: "NOT_A_CURRENCY",
    timezone: "Asia/Kolkata",
  });
  assert.equal(fieldByPath(bound, "campaign.providerAccountId").state, "RESOLVED");
  assert.equal(fieldByPath(bound, "adSets[0].budget.currencyCode").state, "LOOKUP_PENDING");
  assert.equal(fieldByPath(bound, "adSets[0].budget.currencyCode").blocking, true);
});

test("changing the selected account invalidates previously resolved provider-owned resources", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LANDING_PAGE_VIEWS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Traffic is recommended.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;

  const firstAccount = bindSelectedAccountToProviderDraft(draft, {
    provider: "metaAds",
    accountId: "111111111111111",
    accountName: "First Ad Account",
    currency: "INR",
    timezone: "Asia/Kolkata",
  });
  const withResolvedPage = {
    ...firstAccount,
    fields: firstAccount.fields.map((item) => item.path === "ads[0].identity.pageId"
      ? { ...item, value: "222222222222222", state: "RESOLVED" as const, blocking: false, editable: false }
      : item),
  };
  const secondAccount = bindSelectedAccountToProviderDraft(withResolvedPage, {
    provider: "metaAds",
    accountId: "333333333333333",
    accountName: "Second Ad Account",
    currency: "USD",
    timezone: "America/Los_Angeles",
  });

  assert.equal(fieldByPath(secondAccount, "campaign.providerAccountId").value, "333333333333333");
  assert.equal(fieldByPath(secondAccount, "adSets[0].budget.currencyCode").value, "USD");
  assert.equal(fieldByPath(secondAccount, "campaign.accountTimeZone").value, "America/Los_Angeles");
  assert.equal(fieldByPath(secondAccount, "ads[0].identity.pageId").value, null);
  assert.equal(fieldByPath(secondAccount, "ads[0].identity.pageId").state, "LOOKUP_PENDING");
  assert.equal(fieldByPath(secondAccount, "ads[0].identity.pageId").blocking, true);
});

test("Demand Gen format requires only its matching provider-owned creative assets", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "DEMAND_GEN",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "MULTI_ASSET",
    rationale: "Demand Gen asset requirement fixture.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;
  const landscape = fieldByPath(draft, "adCreativeDraft.marketingImageAssetResourceNames");
  const square = fieldByPath(draft, "adCreativeDraft.squareMarketingImageAssetResourceNames");
  const video = fieldByPath(draft, "adCreativeDraft.youtubeVideoAssetResourceNames");
  const carousel = fieldByPath(draft, "adCreativeDraft.carouselCardAssetResourceNames");

  assert.equal(landscape.required, false);
  assert.equal(landscape.appliesWhen?.equals, "MULTI_ASSET");
  assert.equal(landscape.appliesWhen?.required, false);
  assert.equal(square.required, false);
  assert.equal(square.appliesWhen?.equals, "MULTI_ASSET");
  assert.equal(square.appliesWhen?.required, false);
  const logo = fieldByPath(draft, "adCreativeDraft.logoAssetResourceNames");
  assert.equal(logo.required, false);
  assert.equal(logo.constraints?.maxItems, 5);
  assert.match(logo.note ?? "", /Live creation requires 1–5/);
  assert.equal(fieldByPath(draft, "adCreativeDraft.headline").appliesWhen?.equals, "CAROUSEL");
  assert.equal(fieldByPath(draft, "adCreativeDraft.headline").constraints?.maxLength, 40);
  assert.equal(fieldByPath(draft, "adCreativeDraft.description").appliesWhen?.equals, "CAROUSEL");
  assert.equal(fieldByPath(draft, "adCreativeDraft.description").constraints?.maxLength, 40);
  assert.equal(video.required, false);
  assert.equal(video.appliesWhen?.equals, "VIDEO_RESPONSIVE");
  assert.equal(video.appliesWhen?.required, false);
  assert.equal(video.constraints?.maxItems, 10);
  assert.equal(carousel.required, false);
  assert.equal(carousel.appliesWhen?.equals, "CAROUSEL");

  const formatWithoutImages = fieldByPath(draft, "adCreativeDraft.format");
  assert.equal(formatWithoutImages.state, "INVALID");
  assert.equal(formatWithoutImages.blocking, true);
  const withSquareImage = applyProviderDraftLookupOptions(draft, [{
    fieldPath: "adCreativeDraft.squareMarketingImageAssetResourceNames",
    options: [{ value: "customers/123/assets/456", label: "Square image" }],
    defaultValue: ["customers/123/assets/456"],
  }]);
  assert.equal(fieldByPath(withSquareImage, "adCreativeDraft.format").state, "INVALID");
  assert.equal(fieldByPath(withSquareImage, "adCreativeDraft.format").blocking, true);
  assert.equal(
    fieldByPath(withSquareImage, "adCreativeDraft.format").validationMessages?.some((message) => message.includes("marketing image")),
    false,
  );

  const carouselDraft = updateProviderDraftField(draft, "adCreativeDraft.format", "CAROUSEL");
  const carouselCardsField = fieldByPath(carouselDraft, "adCreativeDraft.carouselCardAssetResourceNames");
  assert.equal(carouselCardsField.required, false);
  assert.equal(carouselCardsField.appliesWhen?.required, false);
  assert.equal(carouselCardsField.constraints?.maxItems, 10);
  assert.match(carouselCardsField.note ?? "", /Live carousel creation requires 2–10/);
  assert.equal(fieldByPath(carouselDraft, "adCreativeDraft.headline").required, true);
  assert.equal(fieldByPath(carouselDraft, "adCreativeDraft.description").required, true);

  const withCarouselAssets = applyProviderDraftLookupOptions(carouselDraft, [
    {
      fieldPath: "adCreativeDraft.logoAssetResourceNames",
      options: [{ value: "customers/123/assets/900", label: "Square logo" }],
      defaultValue: ["customers/123/assets/900"],
    },
    {
      fieldPath: "adCreativeDraft.carouselCardAssetResourceNames",
      options: [
        { value: "customers/123/assets/901", label: "Card one" },
        { value: "customers/123/assets/902", label: "Card two" },
      ],
      defaultValue: ["customers/123/assets/901", "customers/123/assets/902"],
    },
  ]);
  assert.deepEqual(fieldByPath(withCarouselAssets, "adCreativeDraft.logoAssetResourceNames").value, ["customers/123/assets/900"]);
  assert.deepEqual(fieldByPath(withCarouselAssets, "adCreativeDraft.carouselCardAssetResourceNames").value, [
    "customers/123/assets/901",
    "customers/123/assets/902",
  ]);
  assert.equal(fieldByPath(withCarouselAssets, "adCreativeDraft.carouselCardAssetResourceNames").state, "RESOLVED");
});

test("provider draft field paths stay unique for Google Search, Display, Performance Max and Meta", () => {
  const googleTypes = [
    { campaignType: "SEARCH", creativeApproach: "RESPONSIVE_SEARCH" },
    { campaignType: "DISPLAY", creativeApproach: "RESPONSIVE_DISPLAY" },
    { campaignType: "PERFORMANCE_MAX", creativeApproach: "PERFORMANCE_MAX_ASSET_GROUP" },
  ] as const;

  for (const item of googleTypes) {
    const blueprint = fixture();
    blueprint.providerRecommendations.googleAds = {
      ...blueprint.providerRecommendations.googleAds,
      recommended: true,
      campaignType: item.campaignType,
      businessObjective: "SALES",
      optimizationIntent: "CONVERSIONS",
      creativeApproach: item.creativeApproach,
      rationale: "Field coverage regression fixture.",
    };
    const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
    const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;
    const paths = draft.fields.map((field) => field.path);
    assert.equal(new Set(paths).size, paths.length, `Duplicate Google ${item.campaignType} field path`);
    assert.equal(draft.status, "NEEDS_ACCOUNT");
  }

  const metaBlueprint = fixture();
  metaBlueprint.providerRecommendations.metaAds = {
    ...metaBlueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LANDING_PAGE_VIEWS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Field coverage regression fixture.",
  };
  const metaResolution = resolveBlueprintCampaignCapabilities(metaBlueprint, bothProviders);
  const metaDraft = buildAiProviderCampaignDrafts(metaBlueprint, metaResolution).providers.metaAds;
  const metaPaths = metaDraft.fields.map((field) => field.path);
  assert.equal(new Set(metaPaths).size, metaPaths.length, "Duplicate Meta field path");
});

test("Meta guarded draft represents required Ad Set, Ad and Creative names", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LANDING_PAGE_VIEWS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Website traffic is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;

  for (const path of ["adSets[0].name", "ads[0].name", "ads[0].creative.name"]) {
    assert.equal(fieldByPath(draft, path).required, true, path);
    assert.ok(typeof fieldByPath(draft, path).value === "string");
    assert.equal(fieldByPath(draft, path).blocking, false);
    assert.equal(fieldByPath(draft, path).source, "AI_BLUEPRINT");
  }
});

test("Meta demographic controls are allowed only after a category decision and restricted by applicable categories", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LANDING_PAGE_VIEWS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Website traffic is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;

  for (const path of [
    "adSets[0].targeting.ageMin",
    "adSets[0].targeting.ageMax",
    "adSets[0].targeting.genders",
    "adSets[0].targeting.advantageAgeRangeMin",
    "adSets[0].targeting.advantageAgeRangeMax",
    "adSets[0].targeting.flexibleSpec",
    "adSets[0].targeting.educationStatuses",
    "adSets[0].targeting.relationshipStatuses",
    "adSets[0].targeting.collegeYears",
  ]) {
    assert.equal(fieldByPath(draft, path).state, "CONDITIONAL", path);
    assert.equal(fieldByPath(draft, path).blocking, false, path);
  }

  const none = updateProviderDraftField(draft, "campaign.specialAdCategoryDeclaration", "NONE");
  assert.equal(fieldByPath(none, "campaign.specialAdCategories").state, "NOT_APPLICABLE");
  assert.deepEqual(fieldByPath(none, "campaign.specialAdCategories").value, []);
  assert.equal(fieldByPath(none, "adSets[0].targeting.ageMin").editable, true);
  assert.equal(fieldByPath(none, "adSets[0].targeting.ageMin").required, false);
  assert.equal(fieldByPath(none, "adSets[0].targeting.ageMin").constraints?.minValue, 18);

  const withAge = updateProviderDraftField(none, "adSets[0].targeting.ageMin", 25);
  assert.equal(fieldByPath(withAge, "adSets[0].targeting.ageMin").value, 25);
  const withGender = updateProviderDraftField(withAge, "adSets[0].targeting.genders", ["1"]);
  assert.deepEqual(fieldByPath(withGender, "adSets[0].targeting.genders").value, ["1"]);

  const categoryDeclaration = updateProviderDraftField(withGender, "campaign.specialAdCategoryDeclaration", "CATEGORIES_APPLY");
  assert.equal(fieldByPath(categoryDeclaration, "adSets[0].targeting.ageMin").state, "CONDITIONAL");
  const housing = updateProviderDraftField(categoryDeclaration, "campaign.specialAdCategories", ["HOUSING"]);
  for (const path of [
    "adSets[0].targeting.ageMin",
    "adSets[0].targeting.ageMax",
    "adSets[0].targeting.genders",
    "adSets[0].targeting.advantageAgeRangeMin",
    "adSets[0].targeting.advantageAgeRangeMax",
    "adSets[0].targeting.flexibleSpec",
    "adSets[0].targeting.educationStatuses",
    "adSets[0].targeting.relationshipStatuses",
    "adSets[0].targeting.collegeYears",
  ]) {
    assert.equal(fieldByPath(housing, path).state, "NOT_APPLICABLE", path);
    if (Array.isArray(fieldByPath(housing, path).value)) {
      assert.deepEqual(fieldByPath(housing, path).value, [], path);
    } else {
      assert.equal(fieldByPath(housing, path).value, null, path);
    }
    assert.equal(fieldByPath(housing, path).editable, false, path);
  }
  assert.throws(
    () => updateProviderDraftField(housing, "adSets[0].targeting.ageMin", 25),
    ProviderDraftFieldUpdateError,
  );

  // Switching to NONE clears the old Special Ad Category and re-opens the
  // demographic fields as empty advertiser inputs, never reusing old values.
  const backToNone = updateProviderDraftField(housing, "campaign.specialAdCategoryDeclaration", "NONE");
  assert.deepEqual(fieldByPath(backToNone, "campaign.specialAdCategories").value, []);
  assert.equal(fieldByPath(backToNone, "adSets[0].targeting.ageMin").state, "MISSING");
  assert.equal(fieldByPath(backToNone, "adSets[0].targeting.ageMin").value, null);
  assert.equal(fieldByPath(backToNone, "adSets[0].targeting.ageMin").editable, true);
});

test("Meta political and online-gambling categories are not blanket-treated as H/E/C/FPS demographic restrictions", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LANDING_PAGE_VIEWS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Website traffic is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;
  const declaration = updateProviderDraftField(draft, "campaign.specialAdCategoryDeclaration", "CATEGORIES_APPLY");

  for (const category of ["ISSUES_ELECTIONS_POLITICS", "ONLINE_GAMBLING_AND_GAMING"]) {
    const selected = updateProviderDraftField(declaration, "campaign.specialAdCategories", [category]);
    assert.equal(fieldByPath(selected, "adSets[0].targeting.ageMin").state, "MISSING", category);
    assert.equal(fieldByPath(selected, "adSets[0].targeting.ageMin").editable, true, category);
    assert.equal(fieldByPath(selected, "adSets[0].targeting.genders").editable, true, category);
  }
});


test("Meta account-owned targeting and identity options are lookups, never free text", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LANDING_PAGE_VIEWS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Website traffic is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;

  for (const path of [
    "adSets[0].targeting.includedCustomAudiences",
    "adSets[0].targeting.excludedCustomAudiences",
    "adSets[0].targeting.locales",
    "adSets[0].targeting.flexibleSpec",
    "adSets[0].targeting.educationStatuses",
    "adSets[0].targeting.relationshipStatuses",
    "adSets[0].targeting.collegeYears",
  ]) {
    assert.equal(fieldByPath(draft, path).requirement, "ACCOUNT_LOOKUP_REQUIRED", path);
    assert.equal(fieldByPath(draft, path).editable, false, path);
  }
});

test("Meta separates included and excluded locations and resolves location types independently", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LANDING_PAGE_VIEWS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Website traffic is a candidate.",
  };
  blueprint.targeting.includedLocations = [{
    name: "Indore",
    evidenceIds: ["user-1"],
    countryCode: "IN",
  }];
  blueprint.targeting.excludedLocations = [{
    name: "Ujjain",
    evidenceIds: ["user-1"],
    countryCode: "IN",
  }];

  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;

  assert.deepEqual(fieldByPath(draft, "adSets[0].targeting.includedGeoLocations").value, ["Indore"]);
  assert.deepEqual(fieldByPath(draft, "adSets[0].targeting.excludedGeoLocations").value, ["Ujjain"]);
  assert.equal(fieldByPath(draft, "adSets[0].targeting.includedGeoResourceIds").requirement, "ACCOUNT_LOOKUP_REQUIRED");
  assert.equal(fieldByPath(draft, "adSets[0].targeting.excludedGeoResourceIds").requirement, "ACCOUNT_LOOKUP_REQUIRED");

  const locationTypes = updateProviderDraftField(draft, "adSets[0].targeting.locationTypes", ["home", "recent"]);
  assert.deepEqual(fieldByPath(locationTypes, "adSets[0].targeting.locationTypes").value, ["home", "recent"]);
  assert.throws(
    () => updateProviderDraftField(draft, "adSets[0].targeting.locationTypes", ["all"]),
    ProviderDraftFieldUpdateError,
  );
});

test("Meta manual placement draft only exposes the v26.0 prerequisite allowlist", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LANDING_PAGE_VIEWS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Website traffic is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;

  assert.deepEqual(
    fieldByPath(draft, "adSets[0].placements.publisherPlatforms").constraints?.acceptedValues,
    ["facebook", "instagram", "audience_network", "messenger"],
  );
  assert.deepEqual(
    fieldByPath(draft, "adSets[0].placements.facebookPositions").constraints?.acceptedValues,
    ["feed", "story", "video_feeds", "right_hand_column", "marketplace", "instream_video", "facebook_reels"],
  );
  assert.equal(draft.fields.some((item) => item.path.includes("threadsPositions")), false);
  assert.equal(draft.fields.some((item) => item.path.includes("whatsappPositions")), false);
  assert.equal(fieldByPath(draft, "adSets[0].placements.instagramPositions").constraints?.acceptedValues?.includes("ig_search"), true);
  assert.equal(fieldByPath(draft, "adSets[0].placements.instagramPositions").constraints?.acceptedValues?.includes("explore_home"), false);
});

test("Meta Ad Set schedule requires an end later than the start", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LANDING_PAGE_VIEWS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Website traffic is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;

  const start = updateProviderDraftField(draft, "adSets[0].schedule.startTime", "2026-12-22T10:00");
  const invalidEnd = updateProviderDraftField(start, "adSets[0].schedule.endTime", "2026-12-22T09:00");
  assert.equal(fieldByPath(invalidEnd, "adSets[0].schedule.endTime").state, "INVALID");
  assert.equal(fieldByPath(invalidEnd, "adSets[0].schedule.endTime").blocking, true);

  const corrected = updateProviderDraftField(invalidEnd, "adSets[0].schedule.endTime", "2026-12-22T11:00");
  assert.equal(fieldByPath(corrected, "adSets[0].schedule.endTime").state, "PROPOSED");
  assert.equal(fieldByPath(corrected, "adSets[0].schedule.endTime").blocking, false);
});

test("Meta lifetime budgets require an end time and enforce Advantage+ age ranges", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_TRAFFIC",
    destination: "WEBSITE",
    optimizationIntent: "LANDING_PAGE_VIEWS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "Website traffic is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;

  const lifetime = updateProviderDraftField(draft, "campaign.budgetMode", "AD_SET_LIFETIME");
  assert.equal(fieldByPath(lifetime, "adSets[0].schedule.endTime").required, true);
  assert.equal(fieldByPath(lifetime, "adSets[0].schedule.endTime").blocking, true);

  const withEnd = updateProviderDraftField(lifetime, "adSets[0].schedule.endTime", "2026-12-31T23:00");
  assert.equal(fieldByPath(withEnd, "adSets[0].schedule.endTime").blocking, false);

  const specialCategoryNone = updateProviderDraftField(withEnd, "campaign.specialAdCategoryDeclaration", "NONE");
  const advantageEnabled = updateProviderDraftField(specialCategoryNone, "adSets[0].advantageAudience.enabled", true);
  const min = updateProviderDraftField(advantageEnabled, "adSets[0].targeting.advantageAgeRangeMin", 25);
  const invalidMax = updateProviderDraftField(min, "adSets[0].targeting.advantageAgeRangeMax", 20);
  assert.equal(fieldByPath(invalidMax, "adSets[0].targeting.advantageAgeRangeMax").state, "INVALID");
  assert.equal(fieldByPath(invalidMax, "adSets[0].targeting.advantageAgeRangeMax").blocking, true);

  const fixedMax = updateProviderDraftField(invalidMax, "adSets[0].targeting.advantageAgeRangeMax", 45);
  assert.equal(fieldByPath(fixedMax, "adSets[0].targeting.advantageAgeRangeMax").state, "PROPOSED");
  assert.equal(fieldByPath(fixedMax, "adSets[0].targeting.advantageAgeRangeMax").blocking, false);
});

test("persists advertiser edits and clears AI confirmation for the edited field", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "SEARCH",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "RESPONSIVE_SEARCH",
    rationale: "Search is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;

  const edited = updateProviderDraftField(draft, "ad.headlines", [
    "Updated headline one",
    "Updated headline two",
    "Updated headline three",
  ]);
  const headlines = fieldByPath(edited, "ad.headlines");

  assert.deepEqual(headlines.value, [
    "Updated headline one",
    "Updated headline two",
    "Updated headline three",
  ]);
  assert.equal(headlines.source, "USER_INPUT");
  assert.equal(headlines.requiresConfirmation, false);
  assert.equal(headlines.state, "PROPOSED");
  assert.equal(edited.providerMutationAllowed, false);
});

test("blocks invalid advertiser edits and does not allow account IDs or uploaded assets as free text", () => {
  const blueprint = fixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "SEARCH",
    businessObjective: "SALES",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "RESPONSIVE_SEARCH",
    rationale: "Search is a candidate.",
  };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const draft = buildAiProviderCampaignDrafts(blueprint, resolution).providers.googleAds;

  const invalid = updateProviderDraftField(draft, "ad.headlines", [
    "A".repeat(31),
    "Valid headline",
    "Another valid headline",
  ]);
  assert.equal(fieldByPath(invalid, "ad.headlines").state, "INVALID");
  assert.equal(fieldByPath(invalid, "ad.headlines").blocking, true);

  assert.throws(
    () => updateProviderDraftField(draft, "budget.currencyCode", "INR"),
    ProviderDraftFieldUpdateError,
  );
  assert.throws(
    () => updateProviderDraftField(draft, "ad.finalUrl", 123),
    ProviderDraftFieldUpdateError,
  );
  assert.throws(
    () => updateProviderDraftField(draft, "unknown.providerField", "unexpected"),
    ProviderDraftFieldUpdateError,
  );
});

test("does not create provider draft fields for a provider the user did not select", () => {
  const blueprint = fixture();
  const intake: AiCampaignSetupIntake = { ...bothProviders, selectedProviders: ["googleAds"] };
  const resolution = resolveBlueprintCampaignCapabilities(blueprint, intake);
  const result = buildAiProviderCampaignDrafts(blueprint, resolution);

  assert.equal(result.providers.metaAds.status, "NOT_SELECTED");
  assert.equal(result.providers.metaAds.fields.length, 5);
  assert.equal(result.providers.googleAds.status, "NOT_RECOMMENDED");
});

test("Meta draft exposes the objective and conversion focus mapped from the shared business objective", () => {
  const blueprint = fixture();
  blueprint.strategy.primaryGoal = "LEADS";
  blueprint.strategy.primaryGoalRationale = "The website offers a direct lead capture form and service enquiry path.";
  blueprint.strategy.primaryGoalEvidenceIds = ["user-1"];
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_SALES",
    destination: "INSTANT_FORM",
    optimizationIntent: "CONVERSIONS",
    creativeApproach: "SINGLE_IMAGE",
    rationale: "The shared business goal is lead generation.",
  };

  const resolution = resolveBlueprintCampaignCapabilities(blueprint, bothProviders);
  const meta = buildAiProviderCampaignDrafts(blueprint, resolution).providers.metaAds;
  const objective = fieldByPath(meta, "campaign.objective");
  const optimization = fieldByPath(meta, "adSets[0].optimizationGoal");
  assert.equal(objective.value, "OUTCOME_LEADS");
  assert.deepEqual(objective.evidenceIds, ["user-1"]);
  assert.match(objective.note ?? "", /direct lead capture form and service enquiry path/);
  assert.equal(objective.requiresConfirmation, true);
  assert.equal(optimization.value, "LEAD_GENERATION");
  assert.equal(optimization.requiresConfirmation, true);
  assert.match(optimization.note ?? "", /separate from the Meta campaign objective/);
});
