import assert from "node:assert/strict";
import test from "node:test";
import { applyCampaignBuilderField } from "./campaign-builder-field-adapters.ts";
import { inspectSharedObjectiveSupport, mapSharedBusinessObjective } from "./objective-mapping.ts";
import {
  applyCampaignBuilderPatch,
  previewCampaignBuilderPatch,
  undoCampaignBuilderPatch,
} from "./campaign-builder-patch.ts";

const implemented = { status: "IMPLEMENTED_IN_SOURCE", summary: "Implemented for this campaign type." };
const partial = { status: "PARTIAL", summary: "This feature is only partially supported.", limitations: ["Review provider-specific availability."] };

function capability(provider = "googleAds", campaignType = "SEARCH", overrides = {}) {
  const features = {
    budget: implemented,
    schedule: implemented,
    locationTargeting: implemented,
    languageTargeting: partial,
    audienceTargeting: partial,
    identityAndDestination: implemented,
    creativeAssets: implemented,
    ...overrides.features,
  };
  return {
    id: provider + "." + campaignType.toLowerCase(),
    liveVerified: null,
    provider,
    label: campaignType,
    builderCampaignType: campaignType,
    providerCampaignType: campaignType,
    providerCampaignTypeKind: "NATIVE",
    hierarchy: [],
    apiVersion: provider === "googleAds" ? "v26" : "v26.0",
    operations: {
      create: implemented,
      list: implemented,
      read: implemented,
      rename: implemented,
      pause: implemented,
      resume: implemented,
      delete: implemented,
      editConfiguration: { status: "PARTIAL", summary: "Paused campaign name, budget and schedule edits only." },
      ...overrides.operations,
    },
    features,
    options: overrides.options ?? {
      businessObjectives: ["SALES", "LEAD", "WEBSITE_TRAFFIC", "AWARENESS", "CONSIDERATION", "APP_PROMOTION"].map((value) => ({ value, label: value })),
      providerObjectives: ["OUTCOME_SALES", "OUTCOME_LEADS", "OUTCOME_TRAFFIC", "OUTCOME_AWARENESS", "OUTCOME_ENGAGEMENT", "OUTCOME_APP_PROMOTION"].map((value) => ({ value, label: value })),
    },
  };
}

function context(overrides = {}) {
  const selectedCapability = overrides.capability ?? capability(
    overrides.provider ?? "googleAds",
    overrides.campaignType ?? "SEARCH",
    overrides.capabilityOverrides ?? {},
  );
  return {
    phase: "DRAFT",
    provider: "googleAds",
    campaignType: "SEARCH",
    accountId: "google-account-1",
    revision: 4,
    campaignStatus: null,
    currentValues: {
      "campaign.name": "Spring campaign",
      "campaign.dailyBudget": 40,
      "campaign.startDate": "2026-12-01",
      "campaign.endDate": "2026-12-31",
      "campaign.locations": {
        source: "CAMPAIGN_INPUT",
        mode: "ADVERTISER_DEFINED",
        values: ["US"],
        recommendationOnly: true,
      },
      "campaign.languages": ["en"],
      "campaign.keywords": [],
      "campaign.targetAudience": "Home decor shoppers",
      "campaign.messaging.headline": "Original headline",
    },
    userEditedFieldPaths: [],
    capability: selectedCapability,
    ...overrides,
  };
}

function proposal(changes, overrides = {}) {
  return {
    patchId: "patch-001",
    taskId: "campaign-setup.blueprint-generation",
    provider: "googleAds",
    campaignType: "SEARCH",
    accountId: "google-account-1",
    expectedRevision: 4,
    changes,
    ...overrides,
  };
}

test("previews only fields allowed by the AI task and current capability registry", () => {
  const draft = context();
  const result = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: 55 },
    { fieldPath: "campaign.locations", beforeValue: {
      source: "CAMPAIGN_INPUT", mode: "ADVERTISER_DEFINED", values: ["US"], recommendationOnly: true,
    }, afterValue: {
      source: "CAMPAIGN_INPUT", mode: "ADVERTISER_DEFINED", values: ["US", "CA"], recommendationOnly: true,
    } },
  ]), draft);

  assert.equal(result.status, "READY");
  assert.deepEqual(result.changes.map((change) => change.status), ["READY", "READY"]);
  assert.equal(result.warnings.length, 0);
});

test("blocks a patch when every proposed field already matches the current value", () => {
  const result = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: 40 },
  ]), context());

  assert.equal(result.status, "BLOCKED");
  assert.match(result.blockers.join(" "), /already match/);
});

test("partial capability features remain explicitly warned before user approval", () => {
  const draft = context();
  const result = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.languages", beforeValue: ["en"], afterValue: ["en", "fr"] },
  ]), draft);

  assert.equal(result.status, "READY");
  assert.ok(result.warnings.some((warning) => warning.includes("partially supported")));
});

test("blocks task fields outside its writable-field allowlist", () => {
  const result = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: 55 },
  ], { taskId: "campaign-insights.deep-analysis" }), context());

  assert.equal(result.status, "BLOCKED");
  assert.match(result.blockers.join(" "), /not permitted/);
});

test("blocks fields missing from the selected provider capability registry", () => {
  const draft = context({
    capabilityOverrides: { features: { audienceTargeting: { status: "NOT_IMPLEMENTED", summary: "Not available." } } },
  });
  const result = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.targetAudience", beforeValue: "Home decor shoppers", afterValue: "Furniture buyers" },
  ]), draft);

  assert.equal(result.status, "BLOCKED");
  assert.match(result.blockers.join(" "), /does not support audienceTargeting/);
});

test("conflicts when a field was manually edited after the AI proposal", () => {
  const draft = context({
    currentValues: {
      ...context().currentValues,
      "campaign.dailyBudget": 48,
    },
  });
  const result = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: 55 },
  ]), draft);

  assert.equal(result.status, "CONFLICT");
  assert.equal(result.changes[0]?.status, "CONFLICT");
  assert.match(result.conflicts.join(" "), /no longer matches/);
});

test("locks user-edited fields even when the current value still matches the AI baseline", () => {
  const draft = context({ userEditedFieldPaths: ["campaign.dailyBudget"] });
  const result = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: 55 },
  ]), draft);

  assert.equal(result.status, "CONFLICT");
  assert.match(result.conflicts.join(" "), /edited manually/);
});

test("stale draft revisions require a fresh preview", () => {
  const result = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: 55 },
  ], { expectedRevision: 3 }), context());

  assert.equal(result.status, "CONFLICT");
  assert.match(result.conflicts.join(" "), /revision changed/);
});

test("existing-campaign patches are restricted to paused campaigns and the verified edit subset", () => {
  const paused = context({ phase: "EXISTING", campaignStatus: "PAUSED" });
  const allowed = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: 55 },
  ]), paused);
  assert.equal(allowed.status, "READY");

  const active = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: 55 },
  ]), context({ phase: "EXISTING", campaignStatus: "ENABLED" }));
  assert.equal(active.status, "BLOCKED");
  assert.match(active.blockers.join(" "), /PAUSED/);

  const unsupportedField = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.locations", beforeValue: {
      source: "CAMPAIGN_INPUT", mode: "ADVERTISER_DEFINED", values: ["US"], recommendationOnly: true,
    }, afterValue: {
      source: "CAMPAIGN_INPUT", mode: "ADVERTISER_DEFINED", values: ["US", "CA"], recommendationOnly: true,
    } },
  ]), paused);
  assert.equal(unsupportedField.status, "BLOCKED");
  assert.match(unsupportedField.blockers.join(" "), /existing-campaign edit subset/);
});

test("requires explicit approval and rechecks revision and user locks before apply", () => {
  const draft = context();
  const preview = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: 55 },
  ]), draft);

  const unapproved = applyCampaignBuilderPatch({ preview, context: draft, explicitlyApproved: false });
  assert.equal(unapproved.status, "REVIEW_REQUIRED");

  const changed = applyCampaignBuilderPatch({
    preview,
    context: { ...draft, currentValues: { ...draft.currentValues, "campaign.dailyBudget": 45 } },
    explicitlyApproved: true,
  });
  assert.equal(changed.status, "REVIEW_REQUIRED");
  assert.match(changed.conflicts.join(" "), /changed after preview/);
});

test("applies an approved patch as local builder state and produces an undo receipt", () => {
  const draft = context();
  const preview = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: 55 },
    { fieldPath: "campaign.endDate", beforeValue: "2026-12-31", afterValue: "2027-01-31" },
  ]), draft);

  const applied = applyCampaignBuilderPatch({
    preview,
    context: draft,
    explicitlyApproved: true,
    now: new Date("2026-12-28T10:00:00.000Z"),
  });
  assert.equal(applied.status, "APPLIED");
  if (applied.status !== "APPLIED") return;
  assert.equal(applied.values["campaign.dailyBudget"], 55);
  assert.equal(applied.revision, 5);
  assert.equal(applied.receipt.changes.length, 2);

  const undone = undoCampaignBuilderPatch(applied.receipt, {
    ...draft,
    revision: applied.revision,
    currentValues: applied.values,
  });
  assert.equal(undone.status, "UNDONE");
  if (undone.status !== "UNDONE") return;
  assert.equal(undone.values["campaign.dailyBudget"], 40);
  assert.equal(undone.values["campaign.endDate"], "2026-12-31");
  assert.equal(undone.revision, 6);
});

test("undo refuses to overwrite a newer manual value or a newer draft revision", () => {
  const draft = context();
  const preview = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: 55 },
  ]), draft);
  const applied = applyCampaignBuilderPatch({ preview, context: draft, explicitlyApproved: true });
  assert.equal(applied.status, "APPLIED");
  if (applied.status !== "APPLIED") return;

  const newerManualValue = undoCampaignBuilderPatch(applied.receipt, {
    ...draft,
    revision: applied.revision,
    currentValues: { ...applied.values, "campaign.dailyBudget": 60 },
  });
  assert.equal(newerManualValue.status, "CONFLICT");

  const newerRevision = undoCampaignBuilderPatch(applied.receipt, {
    ...draft,
    revision: applied.revision + 1,
    currentValues: applied.values,
  });
  assert.equal(newerRevision.status, "CONFLICT");

  const wrongAccount = undoCampaignBuilderPatch(applied.receipt, {
    ...draft,
    accountId: "other-account",
    revision: applied.revision,
    currentValues: applied.values,
  });
  assert.equal(wrongAccount.status, "CONFLICT");

  const wrongCampaignType = undoCampaignBuilderPatch(applied.receipt, {
    ...draft,
    campaignType: "DISPLAY",
    capability: capability("googleAds", "DISPLAY"),
    revision: applied.revision,
    currentValues: applied.values,
  });
  assert.equal(wrongCampaignType.status, "CONFLICT");
});

test("rejects provider/account/campaign mismatches, invalid values and duplicate fields", () => {
  const draft = context();
  const wrongAccount = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: 55 },
  ], { accountId: "other-account" }), draft);
  assert.equal(wrongAccount.status, "BLOCKED");

  const invalidBudget = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: "55" },
  ]), draft);
  assert.equal(invalidBudget.status, "BLOCKED");

  const duplicate = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: 55 },
    { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: 60 },
  ]), draft);
  assert.equal(duplicate.status, "BLOCKED");
});

test("accepts valid ISO dates and rejects impossible dates", () => {
  const valid = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.startDate", beforeValue: "2026-12-01", afterValue: "2026-12-15" },
  ]), context());
  assert.equal(valid.status, "READY");

  const impossible = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.startDate", beforeValue: "2026-12-01", afterValue: "2026-02-30" },
  ]), context());
  assert.equal(impossible.status, "BLOCKED");
});

test("blocks business-profile location data from becoming ad targeting without advertiser input", () => {
  const result = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.locations", beforeValue: context().currentValues["campaign.locations"], afterValue: {
      source: "SAVED_BUSINESS_PROFILE",
      mode: "BUSINESS_LOCATION",
      values: ["Ujjain"],
      recommendationOnly: true,
    } },
  ]), context());
  assert.equal(result.status, "BLOCKED");
  assert.match(result.blockers.join(" "), /invalid value type or format/);
});

test("accepts structured location, language and audience suggestions without flattening their values", () => {
  const draft = context();
  const result = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.locations", beforeValue: draft.currentValues["campaign.locations"], afterValue: {
      source: "CAMPAIGN_INPUT", mode: "CAMPAIGN_OVERRIDE", values: ["Indore", "Dewas"], recommendationOnly: true,
    } },
    { fieldPath: "campaign.languages", beforeValue: ["en"], afterValue: ["en", "hi"] },
    { fieldPath: "campaign.targetAudience", beforeValue: "Home decor shoppers", afterValue: [
      { id: "persona-1", title: "Home renovators", persona: "Homeowners planning renovations", rationale: "User-confirmed audience direction", interestThemes: ["home renovation"] },
    ] },
  ]), draft);
  assert.equal(result.status, "READY");
  assert.deepEqual(result.changes.map((change) => change.status), ["READY", "READY", "READY"]);
});

test("profile personalization may propose preferred languages through the typed patch boundary", () => {
  const draft = context({
    currentValues: {
      "campaign.dailyBudget": 40,
      "campaign.locations": {
        source: "CAMPAIGN_INPUT",
        mode: "ADVERTISER_DEFINED",
        values: ["US"],
        recommendationOnly: true,
      },
      "campaign.languages": ["en"],
    },
  });
  const result = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.languages", beforeValue: ["en"], afterValue: ["en", "hi"] },
  ], { taskId: "campaign-template.personalization" }), draft);
  assert.equal(result.status, "READY");
  assert.equal(result.changes[0].status, "READY");
});

test("applies and undoes AI location recommendations when no location is currently included", () => {
  const base = context();
  const draft = context({
    currentValues: { ...base.currentValues, "campaign.locations": null },
  });
  const proposedLocations = {
    source: "CAMPAIGN_INPUT",
    mode: "ADVERTISER_DEFINED",
    values: ["geoTargetConstants/1001", "geoTargetConstants/1002"],
    recommendationOnly: true,
  };
  const preview = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.locations", beforeValue: null, afterValue: proposedLocations },
  ]), draft);

  assert.equal(preview.status, "READY");
  const applied = applyCampaignBuilderPatch({
    preview,
    context: draft,
    explicitlyApproved: true,
  });
  assert.equal(applied.status, "APPLIED");
  if (applied.status !== "APPLIED") return;
  assert.deepEqual(applied.values["campaign.locations"], proposedLocations);

  const undone = undoCampaignBuilderPatch(applied.receipt, {
    ...draft,
    revision: applied.revision,
    currentValues: applied.values,
  });
  assert.equal(undone.status, "UNDONE");
  if (undone.status !== "UNDONE") return;
  assert.equal(undone.values["campaign.locations"], null);
});

test("profile language personalization applies and undoes only the selected provider resource values", () => {
  const draft = context({
    currentValues: { ...context().currentValues, "campaign.languages": ["languageConstants/1000"] },
  });
  const languageProposal = proposal([
    {
      fieldPath: "campaign.languages",
      beforeValue: ["languageConstants/1000"],
      afterValue: ["languageConstants/1000", "languageConstants/1010"],
    },
  ], { taskId: "campaign-template.personalization" });
  const preview = previewCampaignBuilderPatch(languageProposal, draft);
  assert.equal(preview.status, "READY");

  const applied = applyCampaignBuilderPatch({ preview, context: draft, explicitlyApproved: true });
  assert.equal(applied.status, "APPLIED");
  if (applied.status !== "APPLIED") return;
  assert.deepEqual(applied.values["campaign.languages"], [
    "languageConstants/1000",
    "languageConstants/1010",
  ]);

  const undone = undoCampaignBuilderPatch(applied.receipt, {
    ...draft,
    revision: applied.revision,
    currentValues: applied.values,
  });
  assert.equal(undone.status, "UNDONE");
  if (undone.status !== "UNDONE") return;
  assert.deepEqual(undone.values["campaign.languages"], ["languageConstants/1000"]);
});

test("keyword assistance accepts keyword arrays for Google Search and blocks unsupported providers or types", () => {
  const googleDraft = context();
  const keywordProposal = proposal([
    { fieldPath: "campaign.keywords", beforeValue: [], afterValue: ["home decor", "modern furniture"] },
  ], { taskId: "campaign-template.keyword-assistance" });
  const googlePreview = previewCampaignBuilderPatch(keywordProposal, googleDraft);
  assert.equal(googlePreview.status, "READY");

  const metaCapability = capability("metaAds", "SEARCH");
  const metaDraft = context({ provider: "metaAds", capability: metaCapability });
  const metaPreview = previewCampaignBuilderPatch({
    ...keywordProposal, provider: "metaAds",
  }, metaDraft);
  assert.equal(metaPreview.status, "BLOCKED");

  const malformed = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.keywords", beforeValue: [], afterValue: [{ keyword: "home decor" }] },
  ], { taskId: "campaign-template.keyword-assistance" }), googleDraft);
  assert.equal(malformed.status, "BLOCKED");
});

test("structured patch apply and undo preserve nested values and unrelated fields", () => {
  const draft = context();
  const proposedLocations = {
    source: "CAMPAIGN_INPUT",
    mode: "CAMPAIGN_OVERRIDE",
    values: ["US", "CA"],
    recommendationOnly: true,
  };
  const preview = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.locations", beforeValue: draft.currentValues["campaign.locations"], afterValue: proposedLocations },
  ]), draft);
  assert.equal(preview.status, "READY");
  const applied = applyCampaignBuilderPatch({ preview, context: draft, explicitlyApproved: true });
  assert.equal(applied.status, "APPLIED");
  if (applied.status !== "APPLIED") return;
  assert.deepEqual(applied.values["campaign.locations"], proposedLocations);
  assert.equal(applied.values["campaign.dailyBudget"], 40);

  const undone = undoCampaignBuilderPatch(applied.receipt, {
    ...draft,
    revision: applied.revision,
    currentValues: applied.values,
  });
  assert.equal(undone.status, "UNDONE");
  if (undone.status !== "UNDONE") return;
  assert.deepEqual(undone.values["campaign.locations"], draft.currentValues["campaign.locations"]);
  assert.equal(undone.values["campaign.dailyBudget"], 40);
});

test("blocks an end date earlier than the current start date even when only the end date is proposed", () => {
  const result = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.endDate", beforeValue: "2026-12-31", afterValue: "2026-11-30" },
  ]), context());
  assert.equal(result.status, "BLOCKED");
  assert.match(result.blockers.join(" "), /end date cannot be earlier/);
});

test("validates website URLs and rejects zero or negative budgets", () => {
  const draft = context();
  const invalidUrl = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.websiteUrl", beforeValue: null, afterValue: "javascript:alert(1)" },
  ]), draft);
  assert.equal(invalidUrl.status, "BLOCKED");

  for (const amount of [0, -1, null]) {
    const invalidBudget = previewCampaignBuilderPatch(proposal([
      { fieldPath: "campaign.dailyBudget", beforeValue: 40, afterValue: amount },
    ]), draft);
    assert.equal(invalidBudget.status, "BLOCKED");
  }
});

test("accepts empty Campaign Basics and language fields as proposal baselines", () => {
  const base = context();
  const draft = context({
    currentValues: {
      ...base.currentValues,
      "campaign.name": null,
      "campaign.dailyBudget": null,
      "campaign.languages": [],
    },
  });
  const result = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.name", beforeValue: null, afterValue: "New campaign name" },
    { fieldPath: "campaign.dailyBudget", beforeValue: null, afterValue: 75 },
    { fieldPath: "campaign.languages", beforeValue: [], afterValue: ["languageConstants/1000"] },
  ]), draft);

  assert.equal(result.status, "READY");
  assert.deepEqual(result.changes.map((change) => change.status), ["READY", "READY", "READY"]);
});

test("keyword patch validation follows the Builder's 1,000-keyword limit", () => {
  const keywords = Array.from({ length: 1_000 }, (_, index) => "keyword-" + index);
  const accepted = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.keywords", beforeValue: [], afterValue: keywords },
  ], { taskId: "campaign-template.keyword-assistance" }), context());
  assert.equal(accepted.status, "READY");

  const tooMany = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.keywords", beforeValue: [], afterValue: [...keywords, "one-too-many"] },
  ], { taskId: "campaign-template.keyword-assistance" }), context());
  assert.equal(tooMany.status, "BLOCKED");
});

test("Meta location patches preserve included and excluded categories through apply and undo", () => {
  const base = context();
  const draft = context({
    provider: "metaAds",
    campaignType: "CAMPAIGN",
    capability: capability("metaAds", "CAMPAIGN"),
    currentValues: { ...base.currentValues, "campaign.locations": null },
  });
  const metaLocations = {
    source: "CAMPAIGN_INPUT",
    mode: "ADVERTISER_DEFINED",
    included: { countries: ["IN"], regionKeys: ["region-1"], cityKeys: [], zipKeys: [] },
    excluded: { countries: [], regionKeys: [], cityKeys: ["city-9"], zipKeys: [] },
    recommendationOnly: true,
  };
  const patch = proposal([
    { fieldPath: "campaign.locations", beforeValue: null, afterValue: metaLocations },
  ], {
    taskId: "campaign-setup.blueprint-generation",
    provider: "metaAds",
    campaignType: "CAMPAIGN",
    accountId: "google-account-1",
  });
  const preview = previewCampaignBuilderPatch(patch, draft);
  assert.equal(preview.status, "READY");
  const applied = applyCampaignBuilderPatch({ preview, context: draft, explicitlyApproved: true });
  assert.equal(applied.status, "APPLIED");
  if (applied.status !== "APPLIED") return;
  assert.deepEqual(applied.values["campaign.locations"], metaLocations);
  const undone = undoCampaignBuilderPatch(applied.receipt, {
    ...draft,
    revision: applied.revision,
    currentValues: applied.values,
  });
  assert.equal(undone.status, "UNDONE");
  if (undone.status !== "UNDONE") return;
  assert.equal(undone.values["campaign.locations"], null);
});

test("Meta location patches are blocked when a user manually edited targeting", () => {
  const base = context();
  const draft = context({
    provider: "metaAds",
    campaignType: "CAMPAIGN",
    capability: capability("metaAds", "CAMPAIGN"),
    userEditedFieldPaths: ["campaign.locations"],
    currentValues: { ...base.currentValues, "campaign.locations": null },
  });
  const patch = proposal([
    { fieldPath: "campaign.locations", beforeValue: null, afterValue: {
      source: "CAMPAIGN_INPUT",
      mode: "ADVERTISER_DEFINED",
      included: { countries: ["IN"], regionKeys: [], cityKeys: [], zipKeys: [] },
      excluded: { countries: [], regionKeys: [], cityKeys: [], zipKeys: [] },
      recommendationOnly: true,
    } },
  ], { taskId: "campaign-setup.blueprint-generation", provider: "metaAds", campaignType: "CAMPAIGN" });
  const preview = previewCampaignBuilderPatch(patch, draft);
  assert.equal(preview.status, "CONFLICT");
});


test("Google account User List audience resources apply and undo only the audience field", () => {
  const base = context();
  const accountId = "1234567890";
  const resource = "customers/1234567890/userLists/42";
  const draft = context({
    provider: "googleAds",
    campaignType: "SEARCH",
    accountId,
    capability: capability("googleAds", "SEARCH"),
    currentValues: { ...base.currentValues, "campaign.targetAudience": null },
  });
  const accountAudience = {
    source: "ACCOUNT_LOOKUP",
    provider: "googleAds",
    resourceKind: "GOOGLE_USER_LIST",
    values: [resource],
    recommendationOnly: true,
  };
  const patch = proposal([
    { fieldPath: "campaign.targetAudience", beforeValue: null, afterValue: accountAudience },
  ], { provider: "googleAds", campaignType: "SEARCH", accountId });
  const preview = previewCampaignBuilderPatch(patch, draft);
  assert.equal(preview.status, "READY");
  const applied = applyCampaignBuilderPatch({ preview, context: draft, explicitlyApproved: true });
  assert.equal(applied.status, "APPLIED");
  if (applied.status !== "APPLIED") return;
  assert.deepEqual(applied.values["campaign.targetAudience"], accountAudience);
  assert.equal(applied.values["campaign.dailyBudget"], 40);
  const undone = undoCampaignBuilderPatch(applied.receipt, {
    ...draft,
    revision: applied.revision,
    currentValues: applied.values,
  });
  assert.equal(undone.status, "UNDONE");
  if (undone.status !== "UNDONE") return;
  assert.equal(undone.values["campaign.targetAudience"], null);
  assert.equal(undone.values["campaign.dailyBudget"], 40);
});

test("Google Performance Max reusable Audience resources use the correct typed audience kind", () => {
  const base = context();
  const accountId = "1234567890";
  const accountAudience = {
    source: "ACCOUNT_LOOKUP",
    provider: "googleAds",
    resourceKind: "GOOGLE_AUDIENCE",
    values: ["customers/1234567890/audiences/17"],
    recommendationOnly: true,
  };
  const draft = context({
    provider: "googleAds",
    campaignType: "PERFORMANCE_MAX",
    accountId,
    capability: capability("googleAds", "PERFORMANCE_MAX"),
    currentValues: { ...base.currentValues, "campaign.targetAudience": null },
  });
  const preview = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.targetAudience", beforeValue: null, afterValue: accountAudience },
  ], { provider: "googleAds", campaignType: "PERFORMANCE_MAX", accountId }), draft);
  assert.equal(preview.status, "READY");
  assert.ok(preview.warnings.length > 0);
});

test("Meta detailed-targeting interest IDs apply and undo as provider resources", () => {
  const base = context();
  const accountId = "act_123456789";
  const accountAudience = {
    source: "ACCOUNT_LOOKUP",
    provider: "metaAds",
    resourceKind: "META_INTEREST",
    values: ["600123", "600456"],
    recommendationOnly: true,
  };
  const draft = context({
    provider: "metaAds",
    campaignType: "CAMPAIGN",
    accountId,
    capability: capability("metaAds", "CAMPAIGN"),
    currentValues: { ...base.currentValues, "campaign.targetAudience": null },
  });
  const patch = proposal([
    { fieldPath: "campaign.targetAudience", beforeValue: null, afterValue: accountAudience },
  ], { provider: "metaAds", campaignType: "CAMPAIGN", accountId });
  const preview = previewCampaignBuilderPatch(patch, draft);
  assert.equal(preview.status, "READY");
  const applied = applyCampaignBuilderPatch({ preview, context: draft, explicitlyApproved: true });
  assert.equal(applied.status, "APPLIED");
  if (applied.status !== "APPLIED") return;
  assert.deepEqual(applied.values["campaign.targetAudience"], accountAudience);
  const undone = undoCampaignBuilderPatch(applied.receipt, {
    ...draft,
    revision: applied.revision,
    currentValues: applied.values,
  });
  assert.equal(undone.status, "UNDONE");
  if (undone.status !== "UNDONE") return;
  assert.equal(undone.values["campaign.targetAudience"], null);
});

test("account audience patches block provider mismatches, malformed resources and manual-edit conflicts", () => {
  const base = context();
  const googleAccountAudience = {
    source: "ACCOUNT_LOOKUP",
    provider: "googleAds",
    resourceKind: "GOOGLE_USER_LIST",
    values: ["customers/1234567890/userLists/42"],
    recommendationOnly: true,
  };
  const googleDraft = context({
    provider: "googleAds",
    campaignType: "SEARCH",
    accountId: "1234567890",
    capability: capability("googleAds", "SEARCH"),
    currentValues: { ...base.currentValues, "campaign.targetAudience": null },
  });
  const providerMismatch = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.targetAudience", beforeValue: null, afterValue: {
      ...googleAccountAudience, provider: "metaAds", resourceKind: "META_INTEREST", values: ["123"],
    } },
  ], { provider: "googleAds", campaignType: "SEARCH", accountId: "1234567890" }), googleDraft);
  assert.equal(providerMismatch.status, "BLOCKED");

  const malformed = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.targetAudience", beforeValue: null, afterValue: {
      ...googleAccountAudience, values: ["Home decor shoppers"],
    } },
  ], { provider: "googleAds", campaignType: "SEARCH", accountId: "1234567890" }), googleDraft);
  assert.equal(malformed.status, "BLOCKED");

  const manuallyEdited = context({
    provider: "googleAds",
    campaignType: "SEARCH",
    accountId: "1234567890",
    capability: capability("googleAds", "SEARCH"),
    userEditedFieldPaths: ["campaign.targetAudience"],
    currentValues: { ...base.currentValues, "campaign.targetAudience": null },
  });
  const conflict = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.targetAudience", beforeValue: null, afterValue: googleAccountAudience },
  ], { provider: "googleAds", campaignType: "SEARCH", accountId: "1234567890" }), manuallyEdited);
  assert.equal(conflict.status, "CONFLICT");
});

test("business objective patch uses provider-specific capability mapping and can be undone", () => {
  const draft = context({
    currentValues: {
      ...context().currentValues,
      "campaign.objective": "SALES",
    },
  });
  const businessObjectivePatch = proposal([
    { fieldPath: "campaign.objective", beforeValue: "SALES", afterValue: "LEADS" },
  ]);
  const preview = previewCampaignBuilderPatch(businessObjectivePatch, draft);
  assert.equal(preview.status, "READY");
  assert.equal(preview.changes[0].status, "READY");

  const withoutApproval = applyCampaignBuilderPatch({
    preview,
    context: draft,
    explicitlyApproved: false,
  });
  assert.equal(withoutApproval.status, "REVIEW_REQUIRED");

  const applied = applyCampaignBuilderPatch({
    preview,
    context: draft,
    explicitlyApproved: true,
  });
  assert.equal(applied.status, "APPLIED");
  assert.equal(applied.values["campaign.objective"], "LEADS");
  assert.equal(applied.values["campaign.dailyBudget"], 40);
  assert.equal(applied.receipt.changes.length, 1);

  const afterApply = {
    ...draft,
    revision: applied.revision,
    currentValues: { ...applied.values },
  };
  const undone = undoCampaignBuilderPatch(applied.receipt, afterApply);
  assert.equal(undone.status, "UNDONE");
  assert.equal(undone.values["campaign.objective"], "SALES");
  assert.equal(undone.values["campaign.dailyBudget"], 40);
});

test("business objective patch blocks provider-unsupported values with an explicit reason", () => {
  const limitedCapability = capability("googleAds", "SEARCH", {
    options: {
      businessObjectives: [{ value: "SALES", label: "Sales" }],
      providerObjectives: [],
    },
  });
  const draft = context({
    capability: limitedCapability,
    currentValues: { ...context().currentValues, "campaign.objective": "SALES" },
  });
  const preview = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.objective", beforeValue: "SALES", afterValue: "LEADS" },
  ]), draft);
  assert.equal(preview.status, "BLOCKED");
  assert.ok(preview.blockers.some((reason) => reason.includes("maps to LEAD") && reason.includes("not supported")));
});

test("business objective patch respects manual edits and is limited to blueprint generation", () => {
  const draft = context({
    currentValues: { ...context().currentValues, "campaign.objective": "SALES" },
    userEditedFieldPaths: ["campaign.objective"],
  });
  const manualConflict = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.objective", beforeValue: "SALES", afterValue: "LEADS" },
  ]), draft);
  assert.equal(manualConflict.status, "CONFLICT");

  const wrongTask = previewCampaignBuilderPatch(proposal([
    { fieldPath: "campaign.objective", beforeValue: "SALES", afterValue: "LEADS" },
  ], { taskId: "campaign-setup.section-refinement" }), context({
    currentValues: { ...context().currentValues, "campaign.objective": "SALES" },
  }));
  assert.equal(wrongTask.status, "BLOCKED");
});


test("business objective flow maps, previews, explicitly applies and safely undoes both providers", () => {
  const providerCases = [
    { provider: "googleAds", campaignType: "SEARCH", mapped: "LEADS" },
    { provider: "metaAds", campaignType: "CAMPAIGN", mapped: "OUTCOME_LEADS" },
  ];

  for (const item of providerCases) {
    const options = item.provider === "googleAds"
      ? { businessObjectives: ["SALES", "LEADS"].map((value) => ({ value, label: value })) }
      : { providerObjectives: ["OUTCOME_SALES", "OUTCOME_LEADS"].map((value) => ({ value, label: value })) };
    const selectedCapability = capability(item.provider, item.campaignType, { options });
    const support = inspectSharedObjectiveSupport(selectedCapability, "LEADS");
    assert.equal(support.supported, true);
    assert.equal(support.providerObjective, item.mapped);
    assert.equal(mapSharedBusinessObjective(item.provider, "LEADS"), item.mapped);

    const draft = context({
      provider: item.provider,
      campaignType: item.campaignType,
      accountId: item.provider + "-account-1",
      capability: selectedCapability,
      currentValues: {
        ...context().currentValues,
        "campaign.objective": "SALES",
        "campaign.dailyBudget": 40,
      },
    });
    const objectiveProposal = {
      patchId: "objective-" + item.provider,
      taskId: "campaign-setup.blueprint-generation",
      provider: item.provider,
      campaignType: item.campaignType,
      accountId: item.provider + "-account-1",
      expectedRevision: draft.revision,
      changes: [{
        fieldPath: "campaign.objective",
        beforeValue: "SALES",
        afterValue: "LEADS",
      }],
    };
    const preview = previewCampaignBuilderPatch(objectiveProposal, draft);
    assert.equal(preview.status, "READY");

    const unapproved = applyCampaignBuilderPatch({
      preview,
      context: draft,
      explicitlyApproved: false,
    });
    assert.equal(unapproved.status, "REVIEW_REQUIRED");

    const applied = applyCampaignBuilderPatch({
      preview,
      context: draft,
      explicitlyApproved: true,
    });
    assert.equal(applied.status, "APPLIED");
    assert.equal(applied.values["campaign.objective"], "LEADS");
    assert.equal(applied.values["campaign.dailyBudget"], 40);

    const adapted = applyCampaignBuilderField(
      "campaign.objective",
      item.provider,
      item.campaignType,
      "LEADS",
      {
        objective: "SALES",
        campaignName: "Existing name",
        websiteUrl: "https://example.com",
        description: "Existing description",
        googleBudgetMode: "DAILY",
        googleDailyBudget: "40",
        googleStartDate: "",
        googleEndDate: "",
        googleKeywordLines: "",
        metaBudgetLevel: "CAMPAIGN",
        metaBudgetMode: "DAILY",
        metaDailyBudget: "40",
      },
    );
    assert.equal(adapted.supported, true);
    assert.equal(adapted.updates.objective, "LEADS");
    if (item.provider === "googleAds") {
      assert.equal(adapted.updates.googleMarketingObjective, "LEAD");
    } else {
      assert.equal(Object.hasOwn(adapted.updates, "googleMarketingObjective"), false);
    }

    const afterApply = {
      ...draft,
      revision: applied.revision,
      currentValues: { ...applied.values },
    };
    const undone = undoCampaignBuilderPatch(applied.receipt, afterApply);
    assert.equal(undone.status, "UNDONE");
    assert.equal(undone.values["campaign.objective"], "SALES");
    assert.equal(undone.values["campaign.dailyBudget"], 40);
  }
});

test("unsupported provider objective mappings are blocked with an explicit explanation and no substitution", () => {
  const limited = capability("metaAds", "CAMPAIGN", {
    options: {
      providerObjectives: [{ value: "OUTCOME_SALES", label: "Sales" }],
      businessObjectives: [],
    },
  });
  const support = inspectSharedObjectiveSupport(limited, "LEADS");
  assert.equal(support.supported, false);
  assert.match(support.reason, /not supported by CAMPAIGN/);

  const draft = context({
    provider: "metaAds",
    campaignType: "CAMPAIGN",
    accountId: "meta-account-1",
    capability: limited,
    currentValues: {
      ...context().currentValues,
      "campaign.objective": "SALES",
    },
  });
  const preview = previewCampaignBuilderPatch({
    patchId: "objective-meta-unsupported",
    taskId: "campaign-setup.blueprint-generation",
    provider: "metaAds",
    campaignType: "CAMPAIGN",
    accountId: "meta-account-1",
    expectedRevision: draft.revision,
    changes: [{
      fieldPath: "campaign.objective",
      beforeValue: "SALES",
      afterValue: "LEADS",
    }],
  }, draft);
  assert.equal(preview.status, "BLOCKED");
  assert.ok(preview.blockers.some((reason) => reason.includes("OUTCOME_LEADS") && reason.includes("not supported")));
});
