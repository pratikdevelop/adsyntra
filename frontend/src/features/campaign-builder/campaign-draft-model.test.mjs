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
