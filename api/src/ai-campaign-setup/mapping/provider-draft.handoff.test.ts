import assert from "node:assert/strict";
import test from "node:test";
import { buildProviderDraftValidationRequest, normalizeOnboardingProviderSelection, ProviderDraftHandoffError } from "./provider-draft.handoff.js";
import type { AiCampaignBlueprint } from "../ai-campaign-setup.types.js";
import {
  applyProviderDraftLookupOptions,
  updateProviderDraftField,
  type AiProviderCampaignDrafts,
  type ProviderCampaignDraft,
} from "./provider-draft.builder.js";

const blueprint = {
  businessProfile: { businessName: "Example Co", websiteUrl: "https://example.com" },
  campaignDefaults: { campaignName: "Example campaign" },
  strategy: { summary: "Generate qualified enquiries", primaryGoal: "LEADS" },
  providerRecommendations: {
    googleAds: { businessObjective: "LEADS" },
    metaAds: { objective: "OUTCOME_LEADS" },
  },
} as unknown as AiCampaignBlueprint;

function draft(overrides: Partial<ProviderCampaignDraft> = {}): ProviderCampaignDraft {
  return {
    provider: "googleAds",
    status: "CONFIGURING",
    capabilityId: "google.search",
    campaignType: "SEARCH",
    label: "Search",
    apiVersion: "v26",
    registryVersion: "test",
    resourceHierarchy: ["Campaign", "Ad Group", "Ad"],
    fields: [
      { path: "campaign.providerAccountId", value: "123", required: true, blocking: false, state: "RESOLVED", requiresConfirmation: false },
      { path: "campaign.name", value: "Example campaign", required: true, blocking: false, state: "PROPOSED", requiresConfirmation: false },
      { path: "adGroups[0].name", value: "Core", required: true, blocking: false, state: "PROPOSED", requiresConfirmation: false },
      { path: "adGroups[0].keywords", value: ["service near me"], required: false, blocking: false, state: "PROPOSED", requiresConfirmation: false },
      { path: "adSyntra.businessObjective", value: "LEADS", required: false, blocking: false, state: "PROPOSED", requiresConfirmation: false },
    ] as ProviderCampaignDraft["fields"],
    readiness: {
      state: "READY_FOR_PROVIDER_PREFLIGHT",
      canRunProviderValidation: true,
      canCreateCampaign: false,
      blockingFieldPaths: [],
      lookupPendingFieldPaths: [],
      confirmationFieldPaths: [],
    },
    reasons: [],
    liveCreateScope: "REGISTRY_IMPLEMENTED",
    accountConnectionRequired: true,
    providerMutationAllowed: false,
    ...overrides,
  } as ProviderCampaignDraft;
}

function drafts(providerDraft: ProviderCampaignDraft): AiProviderCampaignDrafts {
  return {
    contractVersion: "1.0.0",
    generatedAt: new Date(0).toISOString(),
    registryVersion: "test",
    providers: { googleAds: providerDraft, metaAds: { ...providerDraft, provider: "metaAds" } },
  };
}

test("builds a validation-only request and preserves nested provider field paths", () => {
  const request = buildProviderDraftValidationRequest({
    blueprint,
    providerDrafts: drafts(draft()),
    providers: ["googleAds"],
  });
  assert.equal(request.execution.validateOnly, true);
  assert.equal(request.execution.confirm, false);
  assert.equal(request.providers.googleAds?.accountId, "123");
  assert.deepEqual(request.providers.googleAds?.configuration, {
    campaign: { name: "Example campaign" },
    adGroups: [{ name: "Core", keywords: ["service near me"] }],
  });
});

test("rejects a draft with unconfirmed or blocking fields", () => {
  const invalid = draft({
    fields: [
      ...draft().fields,
      { path: "campaign.dailyBudget", value: 500, required: true, blocking: false, state: "PROPOSED", requiresConfirmation: true } as ProviderCampaignDraft["fields"][number],
    ],
  });
  assert.throws(
    () => buildProviderDraftValidationRequest({ blueprint, providerDrafts: drafts(invalid), providers: ["googleAds"] }),
    (error: unknown) => error instanceof ProviderDraftHandoffError && error.fieldPaths.includes("campaign.dailyBudget"),
  );
});

test("rejects provider draft that is not ready for provider preflight", () => {
  const blocked = draft({
    readiness: {
      state: "WAITING_FOR_RESOURCES",
      canRunProviderValidation: false,
      canCreateCampaign: false,
      blockingFieldPaths: ["campaign.conversionAction"],
      lookupPendingFieldPaths: ["campaign.conversionAction"],
      confirmationFieldPaths: [],
    },
  });
  assert.throws(
    () => buildProviderDraftValidationRequest({ blueprint, providerDrafts: drafts(blocked), providers: ["googleAds"] }),
    (error: unknown) => error instanceof ProviderDraftHandoffError && error.fieldPaths.includes("campaign.conversionAction"),
  );
});

test("normalizes saved onboarding provider keys to campaign provider keys", () => {
  assert.deepEqual(normalizeOnboardingProviderSelection(["google", "meta", "google"]), ["googleAds", "metaAds"]);
  assert.deepEqual(normalizeOnboardingProviderSelection([]), []);
});

test("preserves Meta indexed ad-set and ad configuration fields", () => {
  const meta = {
    ...draft(),
    provider: "metaAds",
    campaignType: "OUTCOME_LEADS",
    fields: [
      { path: "campaign.providerAccountId", value: "act_456", required: true, blocking: false, state: "RESOLVED", requiresConfirmation: false },
      { path: "campaign.objective", value: "OUTCOME_LEADS", required: true, blocking: false, state: "RESOLVED", requiresConfirmation: false },
      {
        path: "adSets[0].targeting.includedGeoResourceIds",
        value: ["country:US"],
        options: [{ value: "country:US", label: "United States" }],
        required: false,
        blocking: false,
        state: "RESOLVED",
        requiresConfirmation: false,
      },
      { path: "ads[0].creative.primaryText", value: "Request a consultation", required: true, blocking: false, state: "PROPOSED", requiresConfirmation: false },
    ] as ProviderCampaignDraft["fields"],
  } as ProviderCampaignDraft;
  const request = buildProviderDraftValidationRequest({
    blueprint,
    providerDrafts: drafts(meta),
    providers: ["metaAds"],
  });
  assert.equal(request.providers.metaAds?.accountId, "act_456");
  assert.deepEqual(request.providers.metaAds?.configuration, {
    campaign: { objective: "OUTCOME_LEADS" },
    adSet: {
      targeting: { geo_locations: { countries: ["US"] } },
      campaignObjective: "OUTCOME_LEADS",
    },
    creative: { primaryText: "Request a consultation" },
    ad: {},
  });
});

test("rejects selected provider resources when current lookup results are empty or do not contain them", () => {
  const cases = [
    {
      provider: "googleAds" as const,
      path: "locations.includedGeoTargetConstants",
      resource: "geoTargetConstants/101",
    },
    {
      provider: "googleAds" as const,
      path: "locations.excludedGeoTargetConstants",
      resource: "geoTargetConstants/101",
    },
    {
      provider: "metaAds" as const,
      path: "adSets[0].targeting.includedGeoResourceIds",
      resource: "country:US",
    },
    {
      provider: "metaAds" as const,
      path: "adSets[0].targeting.excludedGeoResourceIds",
      resource: "country:US",
    },
  ];

  for (const resourceCase of cases) {
    for (const options of [undefined, [], [{ value: "other-resource", label: "Other resource" }]]) {
      const providerDraft = {
        ...draft(),
        provider: resourceCase.provider,
        fields: [
          ...draft().fields.filter((field) => field.path !== "adSyntra.businessObjective"),
          {
            path: resourceCase.path,
            value: [resourceCase.resource],
            options,
            required: false,
            blocking: false,
            state: "RESOLVED",
            requiresConfirmation: false,
          },
        ] as ProviderCampaignDraft["fields"],
      } as ProviderCampaignDraft;

      assert.throws(
        () => buildProviderDraftValidationRequest({
          blueprint,
          providerDrafts: drafts(providerDraft),
          providers: [resourceCase.provider],
        }),
        (error: unknown) =>
          error instanceof ProviderDraftHandoffError &&
          error.statusCode === 409 &&
          error.fieldPaths.includes(resourceCase.path),
      );
    }
  }
});

test("blocks provider preflight for missing or ambiguous geographic lookup results", () => {
  const cases = [
    {
      provider: "googleAds" as const,
      path: "locations.includedGeoTargetConstants",
    },
    {
      provider: "metaAds" as const,
      path: "adSets[0].targeting.includedGeoResourceIds",
    },
  ];

  for (const resourceCase of cases) {
    for (const options of [
      [],
      [
        { value: "resource-1", label: "Springfield · US" },
        { value: "resource-2", label: "Springfield · AU" },
      ],
    ]) {
      const base = draft();
      const providerDraft = {
        ...base,
        provider: resourceCase.provider,
        fields: [
          ...base.fields,
          {
            path: resourceCase.path,
            value: null,
            required: true,
            blocking: true,
            state: "LOOKUP_PENDING",
            requiresConfirmation: false,
          },
        ] as ProviderCampaignDraft["fields"],
      };
      const enriched = applyProviderDraftLookupOptions(providerDraft, [{
        fieldPath: resourceCase.path,
        options,
        defaultValue: [],
        autoSelectSingle: false,
        note: "Choose an exact provider geography.",
      }]);
      const unresolved = enriched.fields.find((field) => field.path === resourceCase.path);
      assert.deepEqual(unresolved?.value, []);
      assert.equal(unresolved?.state, "LOOKUP_PENDING");
      assert.equal(unresolved?.options?.length, options.length);

      assert.throws(
        () => buildProviderDraftValidationRequest({
          blueprint,
          providerDrafts: drafts(enriched),
          providers: [resourceCase.provider],
        }),
        (error: unknown) =>
          error instanceof ProviderDraftHandoffError &&
          error.fieldPaths.includes(resourceCase.path),
      );
    }
  }
});

test("Google validation payload uses only the explicitly selected provider geography resource", () => {
  const base = draft();
  const withLocationNames = {
    ...base,
    fields: [
      ...base.fields,
      {
        path: "campaign.targeting.locations",
        value: ["Indore"],
        required: true,
        blocking: false,
        state: "PROPOSED",
        requiresConfirmation: false,
      },
      {
        path: "locations.includedGeoTargetConstants",
        value: null,
        required: true,
        blocking: true,
        state: "LOOKUP_PENDING",
        requiresConfirmation: false,
      },
    ] as ProviderCampaignDraft["fields"],
  };
  const enriched = applyProviderDraftLookupOptions(withLocationNames, [{
    fieldPath: "locations.includedGeoTargetConstants",
    options: [{ value: "geoTargetConstants/101", label: "Indore · IN · CITY" }],
    defaultValue: [],
    autoSelectSingle: false,
    note: "Google GeoTargetConstant resources matching included places.",
  }]);
  const selected = updateProviderDraftField(
    enriched,
    "locations.includedGeoTargetConstants",
    ["geoTargetConstants/101"],
  );
  const request = buildProviderDraftValidationRequest({
    blueprint,
    providerDrafts: drafts(selected),
    providers: ["googleAds"],
  });

  assert.deepEqual(request.providers.googleAds?.configuration.locations, [{
    geoTargetConstantResourceName: "geoTargetConstants/101",
    negative: false,
  }]);
  assert.doesNotMatch(JSON.stringify(request.providers.googleAds?.configuration), /Indore/);
});

test("maps verified Meta included and excluded geographic resources to provider-native targeting", () => {
  const meta = {
    ...draft(),
    provider: "metaAds",
    campaignType: "OUTCOME_LEADS",
    fields: [
      { path: "campaign.providerAccountId", value: "act_456", required: true, blocking: false, state: "RESOLVED", requiresConfirmation: false },
      { path: "campaign.objective", value: "OUTCOME_LEADS", required: true, blocking: false, state: "RESOLVED", requiresConfirmation: false },
      {
        path: "adSets[0].targeting.includedGeoResourceIds",
        value: ["country:US"],
        options: [{ value: "country:US", label: "United States" }],
        required: false,
        blocking: false,
        state: "RESOLVED",
        requiresConfirmation: false,
      },
      {
        path: "adSets[0].targeting.excludedGeoResourceIds",
        value: ["city:123"],
        options: [{ value: "city:123", label: "Example City" }],
        required: false,
        blocking: false,
        state: "RESOLVED",
        requiresConfirmation: false,
      },
    ] as ProviderCampaignDraft["fields"],
  } as ProviderCampaignDraft;
  const request = buildProviderDraftValidationRequest({
    blueprint,
    providerDrafts: drafts(meta),
    providers: ["metaAds"],
  });

  assert.deepEqual(request.providers.metaAds?.configuration.adSet, {
    targeting: {
      geo_locations: { countries: ["US"] },
      excluded_geo_locations: { cities: [{ key: "123" }] },
    },
    campaignObjective: "OUTCOME_LEADS",
  });
});

test("maps a selected Meta Single Video and its provider-returned HTTPS thumbnail together", () => {
  const meta = {
    ...draft(),
    provider: "metaAds",
    campaignType: "CAMPAIGN",
    fields: [
      { path: "campaign.providerAccountId", value: "act_456", required: true, blocking: false, state: "RESOLVED", requiresConfirmation: false },
      { path: "campaign.objective", value: "OUTCOME_TRAFFIC", required: true, blocking: false, state: "RESOLVED", requiresConfirmation: false },
      { path: "adSets[0].destinationType", value: "WEBSITE", required: true, blocking: false, state: "RESOLVED", requiresConfirmation: false },
      { path: "ads[0].creative.format", value: "SINGLE_VIDEO", required: true, blocking: false, state: "RESOLVED", requiresConfirmation: false },
      {
        path: "ads[0].creative.video",
        value: "1234567890",
        required: true,
        blocking: false,
        state: "RESOLVED",
        requiresConfirmation: false,
        options: [{
          value: "1234567890",
          label: "Product demonstration · 1080×1920",
          metadata: { thumbnailUrl: "https://scontent.example.test/video-thumbnail.jpg" },
        }],
      },
    ] as ProviderCampaignDraft["fields"],
  } as ProviderCampaignDraft;
  const request = buildProviderDraftValidationRequest({
    blueprint,
    providerDrafts: drafts(meta),
    providers: ["metaAds"],
  });
  assert.deepEqual(request.providers.metaAds?.configuration.creative, {
    format: "SINGLE_VIDEO",
    videoId: "1234567890",
    videoThumbnailUrl: "https://scontent.example.test/video-thumbnail.jpg",
  });
});

test("rejects a Meta video option without a provider-returned HTTPS thumbnail", () => {
  const meta = {
    ...draft(),
    provider: "metaAds",
    campaignType: "CAMPAIGN",
    fields: [
      { path: "campaign.providerAccountId", value: "act_456", required: true, blocking: false, state: "RESOLVED", requiresConfirmation: false },
      { path: "campaign.objective", value: "OUTCOME_TRAFFIC", required: true, blocking: false, state: "RESOLVED", requiresConfirmation: false },
      { path: "adSets[0].destinationType", value: "WEBSITE", required: true, blocking: false, state: "RESOLVED", requiresConfirmation: false },
      { path: "ads[0].creative.format", value: "SINGLE_VIDEO", required: true, blocking: false, state: "RESOLVED", requiresConfirmation: false },
      {
        path: "ads[0].creative.video",
        value: "1234567890",
        required: true,
        blocking: false,
        state: "RESOLVED",
        requiresConfirmation: false,
        options: [{ value: "1234567890", label: "Video without thumbnail" }],
      },
    ] as ProviderCampaignDraft["fields"],
  } as ProviderCampaignDraft;
  assert.throws(
    () => buildProviderDraftValidationRequest({ blueprint, providerDrafts: drafts(meta), providers: ["metaAds"] }),
    (error: unknown) => error instanceof ProviderDraftHandoffError &&
      error.statusCode === 409 &&
      error.fieldPaths.includes("ads[0].creative.video"),
  );
});

test("rejects prototype-polluting provider field paths", () => {
  const unsafe = draft({
    fields: [
      ...draft().fields,
      { path: "campaign.__proto__.polluted", value: true, required: false, blocking: false, state: "PROPOSED", requiresConfirmation: false } as ProviderCampaignDraft["fields"][number],
    ],
  });
  assert.throws(
    () => buildProviderDraftValidationRequest({ blueprint, providerDrafts: drafts(unsafe), providers: ["googleAds"] }),
    (error: unknown) => error instanceof ProviderDraftHandoffError && error.statusCode === 400,
  );
});
