import assert from "node:assert/strict";
import test from "node:test";
import exampleBlueprint from "./schemas/ai-campaign-blueprint.v1.example.json" with { type: "json" };
import {
  AiCampaignSetupValidationError,
  createUserInputEvidenceSource,
  upgradeAiCampaignBlueprint,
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

test("upgrades saved v1.0 drafts without inventing reach or frequency", () => {
  const legacy = structuredClone(blueprintFixture()) as unknown as {
    schemaVersion: string;
    messaging: Record<string, unknown>;
    planningForecast?: unknown;
    providerRecommendations: AiCampaignBlueprint["providerRecommendations"];
    [key: string]: unknown;
  };
  legacy.schemaVersion = "1.0.0";
  delete legacy.messaging.longHeadlines;
  delete legacy.planningForecast;
  delete (legacy.strategy as Record<string, unknown>).primaryGoalRationale;
  delete (legacy.strategy as Record<string, unknown>).primaryGoalEvidenceIds;
  const upgraded = upgradeAiCampaignBlueprint(legacy);
  assert.equal(upgraded.schemaVersion, "1.2.0");
  assert.deepEqual(upgraded.messaging.longHeadlines, []);
  assert.equal(upgraded.planningForecast.providerEstimates.googleAds.reach.minimum, null);
  assert.equal(upgraded.planningForecast.providerEstimates.metaAds.frequency.maximum, null);
});

test("normalizes directional reach and frequency only with trusted budget and explicit target markets", () => {
  const blueprint = blueprintFixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "SEARCH",
  };
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_AWARENESS",
    destination: "WEBSITE",
  };
  const google = blueprint.planningForecast.providerEstimates.googleAds;
  google.status = "DIRECTIONAL";
  google.budgetSharePercent = 50;
  google.impressions = { minimum: 10_000, maximum: 20_000 };
  google.reach = { minimum: 4_000, maximum: 8_000 };
  google.frequency = { minimum: 1.5, maximum: 3 };
  google.confidence = 0.8;
  google.assumptions = ["Illustrative delivery allocation."];
  const meta = blueprint.planningForecast.providerEstimates.metaAds;
  meta.status = "DIRECTIONAL";
  meta.budgetSharePercent = 50;
  meta.impressions = { minimum: 12_000, maximum: 24_000 };
  meta.reach = { minimum: 5_000, maximum: 12_000 };
  meta.frequency = { minimum: 1.5, maximum: 3 };
  meta.confidence = 0.45;
  meta.assumptions = ["Illustrative auction assumptions."];

  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
    trustedPlanningBudgetAmount: 30_000,
    trustedPlanningCurrencyCode: "INR",
    hasSubstantiveBusinessContext: true,
    trustedPlanningTargetMarkets: ["Indore", "Ujjain"],
  });

  assert.equal(validated.planningForecast.monthlyBudgetAmount, 30_000);
  assert.equal(validated.planningForecast.currencyCode, "INR");
  assert.equal(validated.planningForecast.periodDays, 30);
  assert.equal(validated.planningForecast.providerEstimates.googleAds.status, "NOT_AVAILABLE_FOR_CAMPAIGN_TYPE");
  assert.equal(validated.planningForecast.providerEstimates.googleAds.reach.maximum, null);
  assert.equal(validated.planningForecast.providerEstimates.metaAds.status, "DIRECTIONAL");
  assert.equal(validated.planningForecast.providerEstimates.metaAds.budgetSharePercent, 100);
  assert.equal(validated.planningForecast.providerEstimates.metaAds.confidence, 0.45);
});

test("allows directional Google Display estimates with trusted planning inputs", () => {
  const blueprint = blueprintFixture();
  blueprint.providerRecommendations.googleAds = {
    ...blueprint.providerRecommendations.googleAds,
    recommended: true,
    campaignType: "DISPLAY",
  };
  const estimate = blueprint.planningForecast.providerEstimates.googleAds;
  estimate.status = "DIRECTIONAL";
  estimate.budgetSharePercent = 40;
  estimate.impressions = { minimum: 25_000, maximum: 50_000 };
  estimate.reach = { minimum: 10_000, maximum: 25_000 };
  estimate.frequency = { minimum: 1.5, maximum: 2.5 };
  estimate.confidence = 0.45;
  estimate.assumptions = ["Illustrative Display auction and frequency assumptions."];

  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
    hasSubstantiveBusinessContext: true,
    trustedPlanningBudgetAmount: 30_000,
    trustedPlanningCurrencyCode: "INR",
    trustedPlanningTargetMarkets: ["Indore", "Ujjain"],
  });

  assert.equal(validated.planningForecast.providerEstimates.googleAds.status, "DIRECTIONAL");
  assert.equal(validated.planningForecast.providerEstimates.googleAds.budgetSharePercent, 100);
  assert.equal(validated.planningForecast.providerEstimates.googleAds.reach.maximum, 25_000);
  assert.equal(validated.planningForecast.currencyCode, "INR");
});

test("leaves reach and frequency unavailable if budget or explicit target markets are missing", () => {
  const blueprint = blueprintFixture();
  blueprint.providerRecommendations.metaAds = {
    ...blueprint.providerRecommendations.metaAds,
    recommended: true,
    objective: "OUTCOME_AWARENESS",
    destination: "WEBSITE",
  };
  const estimate = blueprint.planningForecast.providerEstimates.metaAds;
  estimate.status = "DIRECTIONAL";
  estimate.budgetSharePercent = 100;
  estimate.impressions = { minimum: 10_000, maximum: 20_000 };
  estimate.reach = { minimum: 4_000, maximum: 8_000 };
  estimate.frequency = { minimum: 1.5, maximum: 3 };
  estimate.confidence = 0.4;
  estimate.assumptions = ["Illustrative delivery scenario."];

  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
    trustedPlanningBudgetAmount: null,
    trustedPlanningCurrencyCode: "INR",
    hasSubstantiveBusinessContext: true,
    trustedPlanningTargetMarkets: [],
  });
  const estimateAfterValidation = validated.planningForecast.providerEstimates.metaAds;
  assert.equal(estimateAfterValidation.status, "INSUFFICIENT_INPUT");
  assert.equal(estimateAfterValidation.reach.minimum, null);
  assert.equal(estimateAfterValidation.frequency.maximum, null);
  assert.equal(estimateAfterValidation.budgetSharePercent, 0);
  assert.equal(validated.planningForecast.currencyCode, "INR");
  assert.ok(estimateAfterValidation.limitations.some((item) => item.includes("monthly planning budget")));
  assert.ok(estimateAfterValidation.limitations.some((item) => item.includes("target markets")));
});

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

test("maps the trusted HYBRID Business Profile into initial blueprint business model and service area", () => {
  const blueprint = blueprintFixture();
  blueprint.businessProfile.businessModel = "OTHER";
  blueprint.businessProfile.serviceArea = {
    mode: "ONLINE_ONLY",
    locations: [],
    remoteAvailable: true,
    evidenceIds: ["user-1"],
  };
  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
    trustedBusinessProfile: {
      businessModel: "HYBRID",
      serviceAreas: ["Indore showroom"],
      onlineWorkflow: true,
    },
  });

  assert.equal(validated.businessProfile.businessModel, "HYBRID");
  assert.equal(validated.businessProfile.serviceArea.mode, "HYBRID");
  assert.equal(validated.businessProfile.serviceArea.remoteAvailable, true);
  assert.deepEqual(validated.businessProfile.serviceArea.locations, [{
    name: "Indore showroom",
    countryCode: null,
    evidenceIds: ["user-1"],
  }]);
});

test("suggests Business Profile service areas only as unconfirmed campaign locations when no explicit targets exist", () => {
  const blueprint = blueprintFixture();
  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
    targetingContext: {
      selectedLocations: [],
      expansionRequested: false,
      locationLookupResults: [],
    },
    trustedBusinessProfile: {
      businessModel: "HYBRID",
      serviceAreas: ["Indore", "Bhopal", "Indore"],
      onlineWorkflow: true,
    },
  });

  assert.deepEqual(validated.targeting.includedLocations.map((location) => location.name), ["Indore", "Bhopal"]);
  assert.ok(validated.targeting.includedLocations.every((location) =>
    location.countryCode === null && location.evidenceIds.includes("user-1")
  ));
  assert.equal(validated.targeting.geoStatus, "SUGGESTED_REQUIRES_CONFIRMATION");
  assert.equal(validated.targeting.requiresUserConfirmation, true);
  assert.ok(validated.review.requiredConfirmations.includes("GEO_TARGETING"));
  assert.ok(validated.targeting.notes.some((note) => note.includes("service areas are unconfirmed location suggestions only")));
  assert.ok(validated.review.warnings.some((warning) => warning.includes("not applied to provider targeting")));
});

test("explicit campaign locations take priority over Business Profile service areas", () => {
  const blueprint = blueprintFixture();
  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
    targetingContext: {
      selectedLocations: ["Ujjain"],
      expansionRequested: false,
      locationLookupResults: [],
    },
    trustedBusinessProfile: {
      businessModel: "HYBRID",
      serviceAreas: ["Indore", "Bhopal"],
      onlineWorkflow: true,
    },
  });

  assert.deepEqual(validated.targeting.includedLocations.map((location) => location.name), ["Ujjain"]);
  assert.equal(validated.targeting.geoStatus, "CONFIRMED_FROM_EVIDENCE");
  assert.equal(validated.targeting.requiresUserConfirmation, false);
});

test("targeting refinement does not normalize or overwrite the saved Business Profile section", () => {
  const blueprint = blueprintFixture();
  blueprint.businessProfile.businessModel = "OTHER";
  const originalBusinessProfile = structuredClone(blueprint.businessProfile);
  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
    refinementEvidence: {
      section: "targeting",
      activeEvidenceSourceIds: ["user-1"],
    },
    trustedBusinessProfile: {
      businessModel: "HYBRID",
      serviceAreas: ["Indore showroom"],
      onlineWorkflow: true,
    },
  });

  assert.deepEqual(validated.businessProfile, originalBusinessProfile);
});

test("allows the model to omit an unused trusted website source and restores the full trusted source list", () => {
  const websiteSource = {
    id: "website-page-002",
    kind: "WEBSITE_ABOUT" as const,
    url: "https://example.com/about",
    title: "About the business",
    retrievedAt: "2026-12-18T10:00:00.000Z",
    summary: "Verified server-side extraction summary for the about page.",
    trustLevel: "MEDIUM" as const,
  };
  const blueprint = blueprintFixture();

  // The model used the user-provided source but did not need to cite this
  // additional website page. This is valid; unknown or altered sources still fail.
  blueprint.research.sources = [structuredClone(trustedEvidence[0]!)];

  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: [...trustedEvidence, websiteSource],
  });

  assert.deepEqual(
    validated.research.sources.map((source) => source.id),
    [trustedEvidence[0]!.id, websiteSource.id],
  );
  assert.equal(validated.research.sources[1]?.summary, websiteSource.summary);
});

test("still rejects a model-invented research source when optional trusted sources may be omitted", () => {
  const blueprint = blueprintFixture();
  blueprint.research.sources.push({
    ...structuredClone(trustedEvidence[0]!),
    id: "model-invented-source",
  });
  assert.throws(() => validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
  }), /business-rule validation/);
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

test("refined sections cannot cite historical evidence as current context", () => {
  const currentContext = {
    id: "profile-context-v1-messaging-current",
    kind: "USER_INPUT" as const,
    url: null,
    title: "Current messaging business context",
    retrievedAt: "2026-12-19T10:00:00.000Z",
    summary: "Current user-provided product and messaging context.",
    trustLevel: "HIGH" as const,
  };
  const context = {
    intake,
    trustedEvidenceSources: [...trustedEvidence, currentContext],
    refinementEvidence: {
      section: "messaging" as const,
      activeEvidenceSourceIds: [currentContext.id],
    },
  };
  const blueprint = blueprintFixture();

  assert.throws(
    () => validateAiCampaignBlueprint(blueprint, context),
    (error: unknown) => error instanceof AiCampaignSetupValidationError &&
      error.issues.some((issue) => issue.message.includes("historical or not current for the refined messaging section")),
  );

  blueprint.messaging.evidenceIds = [currentContext.id];
  const validated = validateAiCampaignBlueprint(blueprint, context);
  assert.deepEqual(validated.messaging.evidenceIds, [currentContext.id]);
});

test("historical website evidence cannot satisfy minimum evidence for a refined section", () => {
  const currentContext = {
    id: "profile-context-v1-targeting-current",
    kind: "USER_INPUT" as const,
    url: null,
    title: "Current targeting business context",
    retrievedAt: "2026-12-19T10:00:00.000Z",
    summary: "Current targeting context has no product details.",
    trustLevel: "HIGH" as const,
  };
  const historicalWebsite = {
    id: "website-from-previous-url",
    kind: "WEBSITE_HOME" as const,
    url: "https://previous.example",
    title: "Previous website",
    retrievedAt: "2026-12-18T10:00:00.000Z",
    summary: "Historical product claims from a website that is no longer current.",
    trustLevel: "MEDIUM" as const,
  };
  const blueprint = blueprintFixture();
  blueprint.businessProfile.offerings.push({
    name: "Unsupported offering",
    type: "PRODUCT",
    summary: "Unsupported product claim.",
    landingPageUrl: null,
    priceText: null,
    evidenceIds: [currentContext.id],
  });

  assert.throws(() => validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: [...trustedEvidence, currentContext, historicalWebsite],
    refinementEvidence: {
      section: "targeting",
      activeEvidenceSourceIds: [currentContext.id],
    },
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

test("server downgrades a ready blueprint when website research is unavailable", () => {
  const blueprint = blueprintFixture();
  blueprint.status = "READY_FOR_REVIEW";
  blueprint.review.readiness = "READY_FOR_REVIEW";
  blueprint.review.blockingQuestions = [];
  blueprint.research.status = "UNAVAILABLE";
  blueprint.targeting.geoStatus = "CONFIRMED_FROM_EVIDENCE";
  blueprint.targeting.requiresUserConfirmation = false;

  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
  });

  assert.equal(validated.status, "NEEDS_USER_INPUT");
  assert.equal(validated.review.readiness, "NEEDS_USER_INPUT");
  assert.ok(validated.review.blockingQuestions.some((question) =>
    question.fieldPath === "research.status" && question.blocking,
  ));
});

test("server enforces confirmation when geographic targeting is UNKNOWN", () => {
  const blueprint = blueprintFixture();
  blueprint.targeting.geoStatus = "UNKNOWN";
  blueprint.targeting.includedLocations = [];
  blueprint.targeting.excludedLocations = [];
  blueprint.targeting.requiresUserConfirmation = false;
  blueprint.status = "READY_FOR_REVIEW";
  blueprint.review.readiness = "READY_FOR_REVIEW";
  blueprint.review.blockingQuestions = [];

  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
  });

  assert.equal(validated.targeting.requiresUserConfirmation, true);
  assert.equal(validated.review.readiness, "NEEDS_USER_INPUT");
  assert.equal(validated.status, "NEEDS_USER_INPUT");
  assert.equal(
    validated.review.blockingQuestions.some((question) =>
      question.fieldPath === "targeting.includedLocations" && question.blocking,
    ),
    true,
  );
  assert.ok(validated.review.requiredConfirmations.includes("GEO_TARGETING"));
});

test("server upgrades UNKNOWN geography with suggested locations to a confirmation-required proposal", () => {
  const blueprint = blueprintFixture();
  blueprint.targeting.geoStatus = "UNKNOWN";
  blueprint.targeting.includedLocations = [{
    name: "Indore",
    countryCode: "IN",
    evidenceIds: ["user-1"],
  }];
  blueprint.targeting.requiresUserConfirmation = false;

  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
  });

  assert.equal(validated.targeting.geoStatus, "SUGGESTED_REQUIRES_CONFIRMATION");
  assert.equal(validated.targeting.requiresUserConfirmation, true);
  assert.ok(validated.review.requiredConfirmations.includes("GEO_TARGETING"));
  assert.ok(validated.review.warnings.some((warning) => warning.includes("unconfirmed")));
});

test("server enforces confirmation for AI-suggested geographic targeting", () => {
  const blueprint = blueprintFixture();
  blueprint.targeting.geoStatus = "SUGGESTED_REQUIRES_CONFIRMATION";
  blueprint.targeting.requiresUserConfirmation = false;

  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
  });

  assert.equal(validated.targeting.requiresUserConfirmation, true);
  assert.ok(validated.review.requiredConfirmations.includes("GEO_TARGETING"));
});

test("preserves explicitly selected Indore and M Bhopal targeting", () => {
  const blueprint = blueprintFixture();
  blueprint.targeting.includedLocations = [
    { name: "Indore", countryCode: "IN", evidenceIds: ["user-1"] },
    { name: "M Bhopal", countryCode: "IN", evidenceIds: ["user-1"] },
  ];
  blueprint.targeting.geoStatus = "SUGGESTED_REQUIRES_CONFIRMATION";
  blueprint.review.blockingQuestions.push({
    fieldPath: "targeting.includedLocations",
    question: "Which locations should be targeted?",
    reason: "The previous targeting response left this unknown.",
    blocking: true,
  });
  blueprint.review.warnings.push("Geographic targeting is unknown and must be supplied by the advertiser.");

  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
    targetingContext: {
      selectedLocations: ["Indore", "M Bhopal"],
      expansionRequested: false,
      locationLookupResults: [],
    },
  });

  assert.deepEqual(validated.targeting.includedLocations.map((location) => location.name), ["Indore", "M Bhopal"]);
  assert.equal(validated.targeting.geoStatus, "CONFIRMED_FROM_EVIDENCE");
  assert.equal(validated.review.blockingQuestions.some((question) => question.fieldPath === "targeting.includedLocations"), false);
  assert.equal(validated.review.warnings.includes("Geographic targeting is unknown and must be supplied by the advertiser."), false);
});

test("targeting refinement discards unsupported city proposals and preserves selected locations", () => {
  const blueprint = blueprintFixture();
  blueprint.targeting.includedLocations = [
    "Mumbai",
    "Delhi NCR",
    "Bengaluru",
    "Hyderabad",
    "Pune",
    "Chennai",
  ].map((name) => ({
    name,
    countryCode: "IN",
    evidenceIds: ["user-1"],
  }));
  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
    targetingContext: {
      selectedLocations: ["Indore", "M Bhopal"],
      expansionRequested: false,
      locationLookupResults: [],
    },
    refinementEvidence: {
      section: "targeting",
      activeEvidenceSourceIds: ["user-1"],
    },
  });

  assert.deepEqual(validated.targeting.includedLocations.map((location) => location.name), ["Indore", "M Bhopal"]);
  assert.ok(validated.targeting.includedLocations.every((location) => location.evidenceIds.every((id) => id === "user-1")));
  assert.ok(validated.targeting.notes.some((note) => note.includes("Unselected markets proposed by AI were not added")));
  assert.ok(validated.review.warnings.some((warning) => warning.includes("Mumbai, Delhi NCR, Bengaluru, Hyderabad, Pune, Chennai")));
  assert.equal(validated.targeting.geoStatus, "CONFIRMED_FROM_EVIDENCE");

  const nonRefinementBlueprint = blueprintFixture();
  nonRefinementBlueprint.targeting.includedLocations = [{
    name: "Mumbai",
    countryCode: "IN",
    evidenceIds: ["user-1"],
  }];
  assert.throws(() => validateAiCampaignBlueprint(nonRefinementBlueprint, {
    intake,
    trustedEvidenceSources: trustedEvidence,
    targetingContext: {
      selectedLocations: ["Indore", "M Bhopal"],
      expansionRequested: false,
      locationLookupResults: [],
    },
  }), (error: unknown) => error instanceof AiCampaignSetupValidationError &&
    error.issues.some((issue) => issue.message.includes("not selected in the current Business Profile")));
});

test("requires clarification when a selected city resolves to multiple geographic resources", () => {
  const blueprint = blueprintFixture();
  blueprint.targeting.includedLocations = [
    { name: "Springfield", countryCode: null, evidenceIds: ["user-1"] },
  ];
  const lookupResults = [
    {
      query: "Springfield",
      name: "Springfield",
      region: "Illinois",
      countryCode: "US",
      provider: "googleAds" as const,
      resourceId: "geo/us/springfield-1",
      evidenceSourceId: "google-springfield-us",
    },
    {
      query: "Springfield",
      name: "Springfield",
      region: "Victoria",
      countryCode: "AU",
      provider: "metaAds" as const,
      resourceId: "geo/au/springfield-2",
      evidenceSourceId: "meta-springfield-au",
    },
  ];
  const lookupSources = lookupResults.map((item) => ({
    id: item.evidenceSourceId,
    kind: "OTHER" as const,
    url: null,
    title: "Geographic lookup",
    retrievedAt: "2026-12-20T10:00:00.000Z",
    summary: "Provider lookup result.",
    trustLevel: "HIGH" as const,
  }));
  assert.throws(() => validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: [...trustedEvidence, ...lookupSources],
    targetingContext: {
      selectedLocations: ["Springfield"],
      expansionRequested: false,
      locationLookupResults: lookupResults,
      serverCreatedEvidenceSourceIds: lookupSources.map((source) => source.id),
    },
  }), (error: unknown) => error instanceof AiCampaignSetupValidationError &&
    error.issues.some((issue) => issue.message.includes("matches multiple geographic resources")));
});

test("accepts a unique provider lookup only for an explicitly requested market expansion", () => {
  const blueprint = blueprintFixture();
  const lookupSource = {
    id: "geo-mumbai-verified",
    kind: "OTHER" as const,
    url: null,
    title: "Google Ads geographic lookup",
    retrievedAt: "2026-12-20T10:00:00.000Z",
    summary: "Provider geographic lookup verified Mumbai, IN.",
    trustLevel: "HIGH" as const,
  };
  blueprint.targeting.includedLocations = [
    { name: "Indore", countryCode: null, evidenceIds: ["user-1"] },
    { name: "Mumbai", countryCode: "ZZ", evidenceIds: ["user-1"] },
  ];
  blueprint.targeting.geoStatus = "CONFIRMED_FROM_EVIDENCE";
  const validated = validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: [...trustedEvidence, lookupSource],
    targetingContext: {
      selectedLocations: ["Indore"],
      expansionRequested: true,
      locationLookupResults: [{
        query: "Mumbai",
        name: "Mumbai",
        region: "Maharashtra",
        countryCode: "IN",
        provider: "googleAds",
        resourceId: "geoTargetConstants/1001",
        evidenceSourceId: lookupSource.id,
      }],
      serverCreatedEvidenceSourceIds: [lookupSource.id],
    },
  });

  assert.deepEqual(validated.targeting.includedLocations.map((location) => location.name), ["Indore", "Mumbai"]);
  assert.equal(validated.targeting.includedLocations[1]?.countryCode, "IN");
  assert.deepEqual(validated.targeting.includedLocations[1]?.evidenceIds, [lookupSource.id]);
  assert.equal(validated.targeting.geoStatus, "SUGGESTED_REQUIRES_CONFIRMATION");
  assert.equal(validated.targeting.requiresUserConfirmation, true);
  assert.ok(validated.review.warnings.some((warning) => warning.includes("AI-suggested geographic targeting")));
});

test("updates UNKNOWN, suggested and confirmed geographic review metadata without losing unrelated review entries", () => {
  const unknown = blueprintFixture();
  unknown.targeting.geoStatus = "UNKNOWN";
  unknown.targeting.includedLocations = [];
  unknown.targeting.excludedLocations = [];
  unknown.review.blockingQuestions = [{
    fieldPath: "targeting.includedLocations",
    question: "Old geo question",
    reason: "Old geo reason",
    blocking: true,
  }, {
    fieldPath: "messaging.headlines",
    question: "Which headline should be used?",
    reason: "Advertiser approval is required.",
    blocking: true,
  }];
  unknown.review.warnings = [
    "Geographic locations are unconfirmed; they remain suggestions only until the advertiser reviews them.",
    "Preserve this unrelated warning.",
  ];
  const unknownValidated = validateAiCampaignBlueprint(unknown, {
    intake,
    trustedEvidenceSources: trustedEvidence,
    targetingContext: { selectedLocations: [], expansionRequested: false, locationLookupResults: [] },
  });
  assert.ok(unknownValidated.review.blockingQuestions.some((question) =>
    question.fieldPath === "targeting.includedLocations" && question.blocking,
  ));
  assert.ok(unknownValidated.review.blockingQuestions.some((question) => question.fieldPath === "messaging.headlines"));
  assert.ok(unknownValidated.review.warnings.includes("Preserve this unrelated warning."));

  const suggested = blueprintFixture();
  suggested.targeting.includedLocations = [{
    name: "Indore",
    countryCode: "IN",
    evidenceIds: ["user-1"],
  }];
  suggested.targeting.geoStatus = "SUGGESTED_REQUIRES_CONFIRMATION";
  suggested.review.blockingQuestions = [{
    fieldPath: "targeting.includedLocations",
    question: "Obsolete unknown geography question",
    reason: "Obsolete unknown state.",
    blocking: true,
  }];
  const suggestedValidated = validateAiCampaignBlueprint(suggested, {
    intake,
    trustedEvidenceSources: trustedEvidence,
    targetingContext: {
      selectedLocations: ["Indore"],
      expansionRequested: false,
      locationLookupResults: [],
    },
  });
  assert.equal(suggestedValidated.review.blockingQuestions.some((question) =>
    question.fieldPath === "targeting.includedLocations",
  ), false);
  assert.equal(suggestedValidated.targeting.geoStatus, "CONFIRMED_FROM_EVIDENCE");

  const confirmed = blueprintFixture();
  confirmed.targeting.includedLocations = [{
    name: "Indore",
    countryCode: null,
    evidenceIds: ["user-1"],
  }];
  confirmed.targeting.geoStatus = "CONFIRMED_FROM_EVIDENCE";
  confirmed.review.requiredConfirmations = ["GEO_TARGETING", "AD_COPY"];
  const confirmedValidated = validateAiCampaignBlueprint(confirmed, {
    intake,
    trustedEvidenceSources: trustedEvidence,
    targetingContext: {
      selectedLocations: ["Indore"],
      expansionRequested: false,
      locationLookupResults: [],
    },
  });
  assert.equal(confirmedValidated.review.requiredConfirmations.includes("GEO_TARGETING"), false);
  assert.equal(confirmedValidated.review.requiredConfirmations.includes("AD_COPY"), true);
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
  blueprint.strategy.primaryGoalRationale = "The supplied business information does not establish a clear conversion outcome, so no objective is recommended yet.";
  blueprint.strategy.primaryGoalEvidenceIds = [];
  const validated = validateAiCampaignBlueprint(blueprint, {
    intake: noGoalIntake,
    trustedEvidenceSources: [source],
  });
  assert.equal(validated.strategy.primaryGoal, "UNKNOWN");
});

test("accepts an AI-recommended business objective only when a trusted website or substantive profile source supports it", () => {
  const noGoalIntake = validateAiCampaignSetupIntake({
    businessName: "Acme Demo Store",
    websiteUrl: "https://example.com",
    industry: "Online retail",
  });
  const userSource = createUserInputEvidenceSource(noGoalIntake, new Date("2026-11-30T00:00:00.000Z"));
  const websiteSource = {
    id: "website-product-1",
    kind: "WEBSITE_PRODUCT" as const,
    url: "https://example.com/products",
    title: "Product catalogue",
    retrievedAt: "2026-11-30T00:00:00.000Z",
    summary: "Product pages show an online catalogue and a purchase path.",
    trustLevel: "HIGH" as const,
  };
  const blueprint = blueprintFixture();
  blueprint.strategy.primaryGoal = "SALES";
  blueprint.strategy.primaryGoalRationale = "The website presents a product catalogue and a direct purchase path, so Sales best matches the evidenced business outcome.";
  blueprint.strategy.primaryGoalEvidenceIds = [websiteSource.id];

  const validated = validateAiCampaignBlueprint(blueprint, {
    intake: noGoalIntake,
    trustedEvidenceSources: [userSource, websiteSource],
    hasSubstantiveBusinessContext: false,
  });
  assert.equal(validated.strategy.primaryGoal, "SALES");
  assert.deepEqual(validated.strategy.primaryGoalEvidenceIds, ["website-product-1"]);
});

test("does not accept a low-trust website source as sole evidence for an AI objective", () => {
  const noGoalIntake = validateAiCampaignSetupIntake({
    businessName: "Acme Demo Store",
    websiteUrl: "https://example.com",
    industry: "Online retail",
  });
  const userSource = createUserInputEvidenceSource(noGoalIntake, new Date("2026-11-30T00:00:00.000Z"));
  const lowTrustWebsiteSource = {
    id: "website-unverified-1",
    kind: "WEBSITE_PRODUCT" as const,
    url: "https://example.com/products",
    title: "Unverified product listing",
    retrievedAt: "2026-11-30T00:00:00.000Z",
    summary: "A low-trust scraped listing with no verified purchase path.",
    trustLevel: "LOW" as const,
  };
  const blueprint = blueprintFixture();
  blueprint.strategy.primaryGoal = "SALES";
  blueprint.strategy.primaryGoalRationale = "The website seems to list a product, so Sales may be an appropriate objective.";
  blueprint.strategy.primaryGoalEvidenceIds = [lowTrustWebsiteSource.id];

  assert.throws(() => validateAiCampaignBlueprint(blueprint, {
    intake: noGoalIntake,
    trustedEvidenceSources: [userSource, lowTrustWebsiteSource],
    hasSubstantiveBusinessContext: false,
  }), AiCampaignSetupValidationError);
});

test("rejects AI objective guesses based only on business name or industry labels", () => {
  const noGoalIntake = validateAiCampaignSetupIntake({
    businessName: "Acme Demo Store",
    websiteUrl: null,
    industry: "Online retail",
  });
  const source = createUserInputEvidenceSource(noGoalIntake, new Date("2026-11-30T00:00:00.000Z"));
  const blueprint = blueprintFixture();
  blueprint.strategy.primaryGoal = "SALES";
  blueprint.strategy.primaryGoalRationale = "The business name sounds like a store, so Sales seems like the best objective.";
  blueprint.strategy.primaryGoalEvidenceIds = [source.id];

  assert.throws(() => validateAiCampaignBlueprint(blueprint, {
    intake: noGoalIntake,
    trustedEvidenceSources: [source],
    hasSubstantiveBusinessContext: false,
  }), AiCampaignSetupValidationError);
});

test("keeps advertiser-selected objectives distinct from AI-inferred recommendations", () => {
  const blueprint = blueprintFixture();
  blueprint.strategy.primaryGoal = "SALES";
  blueprint.strategy.primaryGoalRationale = "The advertiser-selected Sales goal is preserved for review.";
  blueprint.strategy.primaryGoalEvidenceIds = ["user-1"];

  assert.throws(
    () => validateAiCampaignBlueprint(blueprint, {
      intake,
      trustedEvidenceSources: trustedEvidence,
    }),
    (error: unknown) => error instanceof AiCampaignSetupValidationError
      && error.issues.some((issue) =>
        issue.path === "$.strategy.primaryGoalEvidenceIds"
        && issue.message.includes("advertiser-selected objective"),
      ),
  );
});
