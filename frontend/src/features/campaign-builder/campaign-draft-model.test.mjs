import assert from "node:assert/strict";
import test from "node:test";
import {
  fromManualBusinessProfile,
  fromOnboardingAiRun,
  fromTemplateHandoff,
  markCampaignDraftFieldUserEdited,
  mergeCampaignDraftField,
} from "./campaign-draft-model.ts";

test("maps onboarding AI fields with provenance and confirmation state", () => {
  const draft = fromOnboardingAiRun({
    aiCampaignDraft: {
      blueprint: {
        businessProfile: { businessName: "Acme", websiteUrl: "https://acme.example", description: "Local service" },
        campaignDefaults: { campaignName: "Acme traffic" },
        strategy: { primaryGoal: "WEBSITE_TRAFFIC" },
        targeting: { includedLocations: ["Bhopal, IN"] },
      },
      providerDrafts: { providers: {
        googleAds: { fields: [
          { path: "campaign.budget.amount", value: 500, source: "AI_DRAFT", state: "SUGGESTED", requiresConfirmation: true },
          { path: "campaign.providerAccountId", value: "123", source: "ACCOUNT_LOOKUP", state: "RESOLVED", requiresConfirmation: true },
          { path: "campaign.name", value: "User title", source: "USER_INPUT", state: "CONFIRMED" },
        ] },
      } },
    },
  });

  assert.equal(draft.entrySource, "AI_DRAFT");
  assert.equal(draft.fields.businessName.source, "BUSINESS_PROFILE");
  assert.equal(draft.fields.campaignName.status, "SUGGESTED");
  assert.equal(draft.fields["googleAds.campaign.providerAccountId"].status, "NEEDS_CONFIRMATION");
  assert.equal(draft.fields["googleAds.campaign.name"].status, "CONFIRMED");
  assert.deepEqual(draft.fields["targeting.locationSuggestions"].value, ["Bhopal, IN"]);
});

test("maps template values as template suggestions without inventing provider IDs", () => {
  const params = new URLSearchParams({
    businessName: "Acme",
    websiteUrl: "https://acme.example",
    objective: "WEBSITE_TRAFFIC",
    googleLocationSuggestions: "Bhopal, IN\nIndore, IN",
  });
  const draft = fromTemplateHandoff({ kind: "restored", params });
  assert.equal(draft.entrySource, "TEMPLATE");
  assert.equal(draft.fields.objective.source, "TEMPLATE");
  assert.equal(draft.fields.objective.requiresConfirmation, true);
  assert.deepEqual(draft.fields["googleAds.locationSuggestions"].value, ["Bhopal, IN", "Indore, IN"]);
  assert.equal(draft.fields["googleAds.geoTargetResources"], undefined);
});

test("manual profile keeps address and service areas as suggestions only", () => {
  const draft = fromManualBusinessProfile({
    businessName: "Acme",
    address: { locality: "Bhopal", administrativeArea: "Madhya Pradesh", countryCode: "IN" },
    serviceAreas: ["Bhopal", "Sehore"],
    targetLocations: ["Bhopal, Madhya Pradesh"],
  }, { productOrService: "Home repairs" });

  assert.equal(draft.entrySource, "MANUAL");
  assert.equal(draft.fields.businessName.status, "ADDED_TO_DRAFT");
  assert.equal(draft.fields["targeting.businessAddress"].status, "SUGGESTED");
  assert.equal(draft.fields["targeting.businessAddress"].requiresConfirmation, true);
  assert.deepEqual(draft.fields["targeting.serviceAreas"].value, ["Bhopal", "Sehore"]);
  assert.equal(draft.fields["googleAds.geoTargetResources"], undefined);
});

test("async profile hydration cannot overwrite an edited field", () => {
  const edited = markCampaignDraftFieldUserEdited("User-entered name");
  const hydrated = {
    value: "Profile name",
    source: "BUSINESS_PROFILE",
    status: "ADDED_TO_DRAFT",
    userEdited: false,
    requiresConfirmation: false,
  };
  assert.equal(mergeCampaignDraftField(edited, hydrated), edited);
  assert.equal(mergeCampaignDraftField(undefined, hydrated), hydrated);
});


test("preserves object-shaped AI location, audience, language, keyword and creative suggestions", () => {
  const draft = fromOnboardingAiRun({
    aiCampaignDraft: {
      blueprint: {
        targeting: {
          includedLocations: [{ name: "Bhopal", countryCode: "IN" }],
          excludedLocations: [{ name: "Sehore", countryCode: "IN" }],
          audienceThemes: ["local homeowners"],
          keywordThemes: ["home repair"],
          languageCodes: ["en"],
        },
        strategy: { audiences: [{ name: "Property owners" }], negativeKeywordThemes: ["jobs", "free"] },
        messaging: {
          headlines: ["Reliable home repairs"], longHeadlines: ["Local repair experts"],
          primaryTexts: ["Book a trusted repair visit"], descriptions: ["Service for your home"],
          callToActionSuggestions: ["LEARN_MORE"],
        },
      },
    },
  });
  assert.deepEqual(draft.fields["targeting.includedLocations"].value, ["Bhopal, IN"]);
  assert.deepEqual(draft.fields["targeting.excludedLocations"].value, ["Sehore, IN"]);
  assert.deepEqual(draft.fields["targeting.audienceSuggestions"].value, ["local homeowners", "Property owners"]);
  assert.deepEqual(draft.fields["targeting.keywordSuggestions"].value, ["home repair"]);
  assert.deepEqual(draft.fields["targeting.negativeKeywordSuggestions"].value, ["jobs", "free"]);
  assert.deepEqual(draft.fields["targeting.languageSuggestions"].value, ["en"]);
  assert.deepEqual(draft.fields["creative.longHeadlines"].value, ["Local repair experts"]);
  assert.deepEqual(draft.fields["creative.callToActionSuggestions"].value, ["LEARN_MORE"]);
});

test("maps backend provenance labels without treating system defaults as AI suggestions", () => {
  const draft = fromOnboardingAiRun({
    aiCampaignDraft: { providerDrafts: { providers: { googleAds: { fields: [
      { path: "campaign.optimizationIntent", value: "CLICKS", source: "AI_BLUEPRINT", state: "SUGGESTED" },
      { path: "campaign.status", value: "PAUSED", source: "SYSTEM_DEFAULT", state: "RESOLVED" },
    ] } } } },
  });
  assert.equal(draft.fields["googleAds.campaign.optimizationIntent"].source, "AI_DRAFT");
  assert.equal(draft.fields["googleAds.campaign.status"].source, "DEFAULT");
});
