import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateCampaignCreateGate,
  evaluateMetaLiveCreationSupport,
  getCapabilityConfigurationError,
  isMetaGuardedLiveCreateCandidate,
} from "./campaign-capability.enforcement.js";
import { findCampaignCapabilityByProviderType } from "./campaign-capability.registry.js";

test("provider-native campaign types resolve to registry entries", () => {
  assert.equal(findCampaignCapabilityByProviderType("googleAds", "SEARCH")?.builderCampaignType, "SEARCH");
  assert.equal(findCampaignCapabilityByProviderType("googleAds", "MULTI_CHANNEL")?.builderCampaignType, "APP");
  assert.equal(findCampaignCapabilityByProviderType("metaAds", "CAMPAIGN")?.builderCampaignType, "CAMPAIGN");
  assert.equal(findCampaignCapabilityByProviderType("googleAds", "UNKNOWN"), undefined);
});

test("implemented Google create workflows allow validation and live execution", () => {
  for (const providerType of ["SEARCH", "DISPLAY", "PERFORMANCE_MAX"]) {
    assert.equal(evaluateCampaignCreateGate("googleAds", providerType, true).allowed, true);
    assert.equal(evaluateCampaignCreateGate("googleAds", providerType, false).allowed, true);
  }
});

test("unimplemented and external-blocked Google workflows are rejected", () => {
  for (const providerType of ["DEMAND_GEN", "SHOPPING", "HOTEL", "MULTI_CHANNEL", "VIDEO"]) {
    assert.equal(evaluateCampaignCreateGate("googleAds", providerType, true).allowed, false, providerType);
    assert.equal(evaluateCampaignCreateGate("googleAds", providerType, false).allowed, false, providerType);
  }
});

test("PARTIAL Meta capability allows only the guarded Single Image Website/Instant Form subset", () => {
  const validationGate = evaluateCampaignCreateGate("metaAds", "CAMPAIGN", true);
  assert.equal(validationGate.allowed, true);
  assert.match(validationGate.warning ?? "", /validation-only/i);

  const supportedWebsite = {
    campaign: { objective: "OUTCOME_SALES", buyingType: "AUCTION" },
    adSet: { optimization_goal: "OFFSITE_CONVERSIONS" },
    creative: {
      format: "SINGLE_IMAGE",
      pageId: "123456789",
      destinationType: "WEBSITE",
      destinationUrl: "https://example.com/products",
    },
  };
  const support = evaluateMetaLiveCreationSupport(supportedWebsite);
  assert.equal(support.allowed, true);
  assert.equal(support.destinationType, "WEBSITE");
  assert.equal(evaluateCampaignCreateGate("metaAds", "CAMPAIGN", false, supportedWebsite).allowed, true);

  const supportedExistingPagePost = {
    campaign: { objective: "OUTCOME_SALES", buyingType: "AUCTION" },
    adSet: { optimization_goal: "OFFSITE_CONVERSIONS" },
    creative: {
      format: "SINGLE_IMAGE",
      pageId: "123456789",
      existingPostId: "123456789_987654321",
      destinationType: "WEBSITE",
      // Existing Page posts supply their own published destination URL.
    },
  };
  const existingPostSupport = evaluateMetaLiveCreationSupport(supportedExistingPagePost);
  assert.equal(existingPostSupport.allowed, true);
  assert.equal(existingPostSupport.destinationType, "WEBSITE");
  assert.equal(evaluateCampaignCreateGate("metaAds", "CAMPAIGN", false, supportedExistingPagePost).allowed, true);

  const postFromAnotherPage = {
    ...supportedExistingPagePost,
    creative: { ...supportedExistingPagePost.creative, existingPostId: "999999999_987654321" },
  };
  assert.equal(evaluateMetaLiveCreationSupport(postFromAnotherPage).allowed, false);
  assert.match(evaluateMetaLiveCreationSupport(postFromAnotherPage).reason ?? "", /does not belong/i);

  const malformedPostId = {
    ...supportedExistingPagePost,
    creative: { ...supportedExistingPagePost.creative, existingPostId: "not-a-post-id" },
  };
  assert.equal(evaluateMetaLiveCreationSupport(malformedPostId).allowed, false);
  assert.match(evaluateMetaLiveCreationSupport(malformedPostId).reason ?? "", /PageID_PostID/i);

  const unsupportedExistingPostFormat = {
    ...supportedExistingPagePost,
    creative: { ...supportedExistingPagePost.creative, format: "SINGLE_VIDEO" },
  };
  assert.equal(evaluateMetaLiveCreationSupport(unsupportedExistingPostFormat).allowed, false);
  assert.match(evaluateMetaLiveCreationSupport(unsupportedExistingPostFormat).reason ?? "", /Single Image/i);

  const unsupportedCarousel = {
    ...supportedWebsite,
    creative: { ...supportedWebsite.creative, format: "CAROUSEL" },
  };
  assert.equal(evaluateMetaLiveCreationSupport(unsupportedCarousel).allowed, false);
  assert.equal(evaluateCampaignCreateGate("metaAds", "CAMPAIGN", false, unsupportedCarousel).allowed, false);

  const missingForm = {
    campaign: { objective: "OUTCOME_LEADS", buyingType: "AUCTION" },
    adSet: { optimization_goal: "LEAD_GENERATION" },
    creative: {
      format: "SINGLE_IMAGE",
      pageId: "123456789",
      destinationType: "INSTANT_FORM",
      instantFormId: "987654321",
    },
  };
  const formSupport = evaluateMetaLiveCreationSupport(missingForm);
  assert.equal(formSupport.allowed, true);
  assert.equal(formSupport.destinationType, "INSTANT_FORM");
  const missingFormId = {
    ...missingForm,
    creative: { ...missingForm.creative, instantFormId: undefined },
  };
  const blockedForm = evaluateMetaLiveCreationSupport(missingFormId);
  assert.equal(blockedForm.allowed, false);
  assert.match(blockedForm.reason ?? "", /Instant Form/i);
});

test("unknown provider campaign types fail closed", () => {
  const result = evaluateCampaignCreateGate("googleAds", "UNREGISTERED_TYPE", true);
  assert.equal(result.allowed, false);
  assert.match(result.reason ?? "", /not registered/i);
});

test("Meta objective, buying type, optimization goal and bid strategy use registry options", () => {
  const validConfiguration = {
    campaign: {
      objective: "OUTCOME_SALES",
      buyingType: "AUCTION",
      bidStrategy: "LOWEST_COST_WITHOUT_CAP",
    },
    adSet: {
      optimization_goal: "OFFSITE_CONVERSIONS",
    },
  };
  assert.equal(
    getCapabilityConfigurationError("metaAds", "CAMPAIGN", "OUTCOME_SALES", validConfiguration),
    null,
  );

  assert.match(
    getCapabilityConfigurationError("metaAds", "CAMPAIGN", "OUTCOME_SALES", {
      ...validConfiguration, campaign: { ...validConfiguration.campaign, buyingType: "INVALID" },
    }) ?? "",
    /buying type/i,
  );

  assert.match(
    getCapabilityConfigurationError("metaAds", "CAMPAIGN", "OUTCOME_SALES", {
      ...validConfiguration, campaign: { ...validConfiguration.campaign, buyingType: "RESERVED" },
    }) ?? "",
    /not enabled/i,
  );

  assert.match(
    getCapabilityConfigurationError("metaAds", "CAMPAIGN", "OUTCOME_SALES", {
      ...validConfiguration, adSet: { optimization_goal: "REACH" },
    }) ?? "",
    /optimization goal/i,
  );

  assert.match(
    getCapabilityConfigurationError("metaAds", "CAMPAIGN", "OUTCOME_SALES", {
      ...validConfiguration, campaign: { ...validConfiguration.campaign, bidStrategy: "INVALID" },
    }) ?? "",
    /bid strategy/i,
  );
});


test("Google performance goals are checked against the selected campaign type", () => {
  assert.equal(
    getCapabilityConfigurationError("googleAds", "SEARCH", "SALES", {
      campaign: {
        performanceGoalPreset: "CONVERSIONS",
        biddingStrategy: "MAXIMIZE_CONVERSIONS",
      },
    }),
    null,
  );
  assert.match(
    getCapabilityConfigurationError("googleAds", "SEARCH", "SALES", {
      campaign: {
        performanceGoalPreset: "IMPRESSION_SHARE",
        biddingStrategy: "MAXIMIZE_CONVERSIONS",
      },
    }) ?? "",
    /performance goal/i,
  );
  assert.equal(
    getCapabilityConfigurationError("googleAds", "DISPLAY", "AWARENESS", {
      campaign: {
        performanceGoalPreset: "IMPRESSIONS",
        biddingStrategy: "MANUAL_CPM",
      },
    }),
    null,
  );
});

test("Google campaign bidding strategy is checked against the selected type", () => {
  assert.equal(
    getCapabilityConfigurationError("googleAds", "SEARCH", "SALES", {
      campaign: { biddingStrategy: "MAXIMIZE_CONVERSIONS" },
    }),
    null,
  );
  assert.match(
    getCapabilityConfigurationError("googleAds", "SEARCH", "SALES", {
      campaign: { biddingStrategy: "INVALID_STRATEGY" },
    }) ?? "",
    /not listed as supported/i,
  );
});

test("shared Meta live-create policy accepts only the guarded Auction Single Image combinations", () => {
  const supported = [
    ["OUTCOME_SALES", "OFFSITE_CONVERSIONS", "WEBSITE"],
    ["OUTCOME_TRAFFIC", "LANDING_PAGE_VIEWS", "WEBSITE"],
    ["OUTCOME_TRAFFIC", "LINK_CLICKS", "WEBSITE"],
    ["OUTCOME_LEADS", "LEAD_GENERATION", "INSTANT_FORM"],
    ["OUTCOME_LEADS", "OFFSITE_CONVERSIONS", "WEBSITE"],
  ] as const;

  for (const [objective, optimizationGoal, destinationType] of supported) {
    assert.equal(isMetaGuardedLiveCreateCandidate({
      objective, optimizationGoal, destinationType, creativeFormat: "SINGLE_IMAGE", buyingType: "AUCTION",
    }), true);
    assert.equal(isMetaGuardedLiveCreateCandidate({
      objective, optimizationGoal, destinationType, creativeFormat: "CAROUSEL", buyingType: "AUCTION",
    }), false);
    assert.equal(isMetaGuardedLiveCreateCandidate({
      objective, optimizationGoal, destinationType, creativeFormat: "SINGLE_IMAGE", buyingType: "RESERVED",
    }), false);
  }

  assert.equal(isMetaGuardedLiveCreateCandidate({
    objective: "OUTCOME_AWARENESS",
    optimizationGoal: "REACH",
    destinationType: "WEBSITE",
    creativeFormat: "SINGLE_IMAGE",
  }), false);
});

test("Meta snake-case ad_set configuration cannot bypass optimization-goal validation", () => {
  const result = getCapabilityConfigurationError(
    "metaAds",
    "CAMPAIGN",
    "OUTCOME_SALES",
    {
      campaign: {
        objective: "OUTCOME_SALES",
        buyingType: "AUCTION",
      },
      ad_set: {
        optimization_goal: "REACH",
      },
    },
  );
  assert.match(result ?? "", /optimization goal/i);
});
