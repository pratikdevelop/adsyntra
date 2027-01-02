import assert from "node:assert/strict";
import test from "node:test";

import { evaluateCampaignCapabilityPreflight } from "./campaign-preflight.service.js";

const googleReadyInput = {
  provider: "googleAds" as const,
  providerCampaignType: "SEARCH",
  providerObjective: "SALES",
  configuration: {
    campaign: {
      performanceGoalPreset: "CONVERSIONS",
      biddingStrategy: "MAXIMIZE_CONVERSIONS",
    },
  },
  accountRecordStatus: "active" as const,
  providerReadiness: "ready" as const,
  accountName: "Northstar Ads",
  accountMessage: "Google Ads reports that this customer account is enabled.",
  googleUndeclaredCampaignsStatus: "ready" as const,
  googleUndeclaredCampaignsMessage: "No existing campaigns missing the required declaration.",
  googleUndeclaredCampaignsCount: 0,
};

test("Google Search preflight passes registered config and an enabled owned account", () => {
  const result = evaluateCampaignCapabilityPreflight(googleReadyInput);
  assert.equal(result.status, "ready");
  assert.equal(result.canRunProviderValidation, true);
  assert.equal(result.liveCreationAllowedByRegistry, true);
  assert.ok(result.checks.every((check) => check.status === "passed"));
});

test("Google preflight warns but allows a new declared campaign when existing campaigns lack declarations", () => {
  const result = evaluateCampaignCapabilityPreflight({
    ...googleReadyInput,
    googleUndeclaredCampaignsStatus: "action_required",
    googleUndeclaredCampaignsCount: 2,
    googleUndeclaredCampaignsMessage: "Google Ads found two undeclared campaigns.",
  });

  assert.equal(result.status, "attention");
  assert.equal(result.canRunProviderValidation, true);
  assert.equal(result.liveCreationAllowedByRegistry, true);
  const declarationCheck = result.checks.find((check) => check.id === "google-eu-political-declarations");
  assert.equal(declarationCheck?.status, "warning");
  assert.match(declarationCheck?.message ?? "", /two undeclared campaigns/i);
  assert.match(declarationCheck?.message ?? "", /new campaign/i);
});

test("Google preflight warns when legacy campaign declaration inventory cannot be verified", () => {
  const result = evaluateCampaignCapabilityPreflight({
    ...googleReadyInput,
    googleUndeclaredCampaignsStatus: "unable_to_verify",
    googleUndeclaredCampaignsMessage: "Google Ads campaign inventory could not be checked.",
  });

  assert.equal(result.status, "attention");
  assert.equal(result.canRunProviderValidation, true);
  assert.equal(result.liveCreationAllowedByRegistry, true);
  assert.equal(result.checks.find((check) => check.id === "google-eu-political-declarations")?.status, "warning");
});

test("preflight blocks unregistered campaign types before provider validation", () => {
  const result = evaluateCampaignCapabilityPreflight({
    ...googleReadyInput,
    providerCampaignType: "UNKNOWN_CAMPAIGN",
  });
  assert.equal(result.status, "blocked");
  assert.equal(result.canRunProviderValidation, false);
  assert.match(result.checks.find((check) => check.id === "campaign-capability")?.message ?? "", /not registered/i);
});

test("preflight blocks objective and bidding values absent from the registry", () => {
  const result = evaluateCampaignCapabilityPreflight({
    ...googleReadyInput,
    configuration: { campaign: { biddingStrategy: "UNSUPPORTED_BIDDING" } },
  });
  assert.equal(result.status, "blocked");
  assert.match(result.checks.find((check) => check.id === "campaign-configuration")?.message ?? "", /not listed as supported/i);
});

test("preflight blocks accounts that are not owned by the current AdSyntra user or inactive", () => {
  const missing = evaluateCampaignCapabilityPreflight({
    ...googleReadyInput,
    accountRecordStatus: "missing",
  });
  const inactive = evaluateCampaignCapabilityPreflight({
    ...googleReadyInput,
    accountRecordStatus: "inactive",
  });
  assert.equal(missing.status, "blocked");
  assert.equal(inactive.status, "blocked");
  assert.equal(missing.canRunProviderValidation, false);
});

test("preflight does not guess when the provider account cannot be verified", () => {
  const result = evaluateCampaignCapabilityPreflight({
    ...googleReadyInput,
    providerReadiness: "unable_to_verify",
  });
  assert.equal(result.status, "unverified");
  assert.equal(result.canRunProviderValidation, false);
  assert.equal(result.liveCreationAllowedByRegistry, false);
});

test("Meta requires a confirmed account role and ads_management permission", () => {
  const base = {
    provider: "metaAds" as const,
    providerCampaignType: "CAMPAIGN",
    providerObjective: "OUTCOME_SALES",
    configuration: {
      campaign: { objective: "OUTCOME_SALES", buyingType: "AUCTION" },
      adSet: {
        optimization_goal: "OFFSITE_CONVERSIONS",
        bid_strategy: "LOWEST_COST_WITHOUT_CAP",
      },
    },
    accountRecordStatus: "active" as const,
    providerReadiness: "ready" as const,
    accountName: "Northstar Meta",
    accountMessage: "The Meta ad account is active.",
    accountCanAdvertise: true,
    adsManagementPermission: "granted" as const,
    pagesShowListPermission: "granted" as const,
  };
  const result = evaluateCampaignCapabilityPreflight(base);
  assert.equal(result.status, "attention");
  assert.equal(result.canRunProviderValidation, true);
  assert.equal(result.liveCreationAllowedByRegistry, false);
  assert.ok(result.checks.some((check) => check.id === "implementation-scope" && check.status === "warning"));

  const noPermission = evaluateCampaignCapabilityPreflight({
    ...base,
    adsManagementPermission: "not_granted",
  });
  assert.equal(noPermission.status, "blocked");
  assert.equal(noPermission.canRunProviderValidation, false);
});

test("Meta Website Single Image preflight enables the guarded live subset after Page/account checks", () => {
  const result = evaluateCampaignCapabilityPreflight({
    provider: "metaAds",
    providerCampaignType: "CAMPAIGN",
    providerObjective: "OUTCOME_SALES",
    configuration: {
      campaign: { objective: "OUTCOME_SALES", buyingType: "AUCTION" },
      adSet: { optimization_goal: "OFFSITE_CONVERSIONS" },
      ad: {
        creativeDraft: {
          format: "SINGLE_IMAGE",
          pageId: "123456789",
          destination: { type: "WEBSITE", url: "https://example.com/products" },
        },
      },
    },
    accountRecordStatus: "active",
    providerReadiness: "ready",
    accountCanAdvertise: true,
    adsManagementPermission: "granted",
    pagesShowListPermission: "granted",
  });

  assert.equal(result.status, "attention");
  assert.equal(result.canRunProviderValidation, true);
  assert.equal(result.liveCreationAllowedByRegistry, true);
  assert.ok(result.checks.some((check) => check.id === "pages-show-list" && check.status === "passed"));
  assert.ok(result.checks.some((check) => check.id === "meta-live-creation-configuration" && check.status !== "blocked"));
});

test("Meta Instant Form live readiness requires the additional Page permissions", () => {
  const base = {
    provider: "metaAds" as const,
    providerCampaignType: "CAMPAIGN",
    providerObjective: "OUTCOME_LEADS",
    configuration: {
      campaign: { objective: "OUTCOME_LEADS", buyingType: "AUCTION" },
      adSet: { optimization_goal: "LEAD_GENERATION" },
      creative: {
        format: "SINGLE_IMAGE",
        pageId: "123456789",
        destination: { type: "INSTANT_FORM", instantFormId: "987654321" },
      },
    },
    accountRecordStatus: "active" as const,
    providerReadiness: "ready" as const,
    accountCanAdvertise: true,
    adsManagementPermission: "granted" as const,
    pagesShowListPermission: "granted" as const,
  };
  const missingLeadScopes = evaluateCampaignCapabilityPreflight(base);
  assert.equal(missingLeadScopes.status, "unverified");
  assert.equal(missingLeadScopes.liveCreationAllowedByRegistry, false);
  assert.ok(missingLeadScopes.checks.some((check) => check.id === "pages-manage-ads" && check.status === "unverified"));
  assert.ok(missingLeadScopes.checks.some((check) => check.id === "pages-read-engagement" && check.status === "unverified"));

  const ready = evaluateCampaignCapabilityPreflight({
    ...base,
    pagesManageAdsPermission: "granted",
    pagesReadEngagementPermission: "granted",
  });
  assert.equal(ready.liveCreationAllowedByRegistry, true);
  assert.equal(ready.canRunProviderValidation, true);
});

test("Meta targeting and resource prerequisite failures block the preflight", () => {
  const result = evaluateCampaignCapabilityPreflight({
    provider: "metaAds",
    providerCampaignType: "CAMPAIGN",
    providerObjective: "OUTCOME_SALES",
    configuration: {
      campaign: { objective: "OUTCOME_SALES", buyingType: "AUCTION" },
      adSet: { optimization_goal: "OFFSITE_CONVERSIONS" },
    },
    accountRecordStatus: "active",
    providerReadiness: "ready",
    accountCanAdvertise: true,
    adsManagementPermission: "granted",
    prerequisiteError: "The selected Pixel/Dataset is not accessible from the selected Ad Account.",
  });
  assert.equal(result.status, "blocked");
  assert.match(result.checks.find((check) => check.id === "campaign-prerequisites")?.message ?? "", /Pixel/);
});
