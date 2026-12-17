import assert from "node:assert/strict";
import test from "node:test";

import {
  personalizeCampaignTemplateCopy,
  personalizeCampaignTemplateStrings,
  personalizeCampaignTemplateHierarchy,
} from "./campaign-template-personalization.ts";

const savedProfile = {
  profile: {
    businessName: "Northstar Home Care",
    industry: "Home Services",
    businessModel: "service-area business",
    location: "Pune, Maharashtra",
    serviceAreas: ["Pune", "Pimpri-Chinchwad"],
  },
};

test("personalizes only facts available in the saved business profile", () => {
  const result = personalizeCampaignTemplateCopy(
    "Choose [Brand Name] for [Industry] customers in [Location]. Areas: [Service Area].",
    savedProfile,
  );

  assert.equal(
    result,
    "Choose Northstar Home Care for Home Services customers in Pune, Maharashtra. Areas: Pune, Pimpri-Chinchwad.",
  );
});

test("keeps missing product, audience, workflow and offer placeholders editable", () => {
  const result = personalizeCampaignTemplateCopy(
    "[Product or Service] for [Target Customer] with [Workflow]. Get [Offer].",
    savedProfile,
  );

  assert.equal(
    result,
    "[Product or Service] for [Target Customer] with [Workflow]. Get [Offer].",
  );
});

test("uses explicitly supplied campaign details to personalize supported placeholders", () => {
  const result = personalizeCampaignTemplateCopy(
    "[Product Name] for [Ideal Customer]. [Differentiator]. [Use Case]. [Promotion].",
    {
      ...savedProfile,
      campaign: {
        productOrService: "AC maintenance",
        targetCustomer: "apartment residents",
        differentiator: "trained technicians",
        workflow: "book a home visit",
        offer: "a seasonal maintenance package",
      },
    },
  );

  assert.equal(
    result,
    "AC maintenance for apartment residents. trained technicians. book a home visit. a seasonal maintenance package.",
  );
});

test("campaign-specific location override takes precedence over saved location and service areas", () => {
  const result = personalizeCampaignTemplateCopy(
    "Serving [Location] and [Service Area].",
    {
      ...savedProfile,
      campaign: { locationOverride: "Mumbai" },
    },
  );

  assert.equal(result, "Serving Mumbai and Mumbai.");
});

test("an explicitly cleared business name does not fall back to the saved brand", () => {
  const result = personalizeCampaignTemplateCopy(
    "Discover [Brand Name].",
    {
      ...savedProfile,
      campaign: { businessNameOverride: "" },
    },
  );

  assert.equal(result, "Discover [Brand Name].");
});

test("recursively personalizes a nested template hierarchy without changing other values", () => {
  const input = {
    campaign: {
      name: "[Brand Name] — [Product or Service]",
      enabled: true,
      ads: [
        { headline: "Explore [Product Name]", budget: 100 },
        { headline: "Find us in [Location]", note: null },
      ],
    },
  };

  const result = personalizeCampaignTemplateStrings(input, {
    ...savedProfile,
    campaign: { productOrService: "AC maintenance" },
  });

  assert.deepEqual(result, {
    campaign: {
      name: "Northstar Home Care — AC maintenance",
      enabled: true,
      ads: [
        { headline: "Explore AC maintenance", budget: 100 },
        { headline: "Find us in Pune, Maharashtra", note: null },
      ],
    },
  });
});

test("adds the advertiser's ideal-customer description to recommendation-only audience personas", () => {
  const hierarchy = {
    campaign: {
      name: "Fashion discovery campaign",
      description: "Category discovery",
      objective: "WEBSITE_TRAFFIC",
      googleAds: {
        campaignType: "SEARCH",
        performanceGoal: "CLICKS",
        adGroups: [{
          id: "group-1",
          name: "Category discovery",
          description: "Research a clothing category.",
          targetingSuggestions: {
            provider: "googleAds",
            audiencePersonas: [{
              id: "category-researchers",
              title: "Category researchers",
              persona: "People researching a clothing category.",
              rationale: "Their search intent maps to the category page.",
              interestThemes: ["apparel", "casual wear"],
            }],
            location: { source: "NEEDS_ADVERTISER_INPUT", mode: "ADVERTISER_DEFINED", values: [], recommendationOnly: true },
            demographics: { ageRanges: [], genders: [], source: "ADVERTISER_INPUT_ONLY", recommendationOnly: true, note: "No defaults." },
            placements: ["GOOGLE_SEARCH_NETWORK"],
            recommendationOnly: true,
          },
          ads: [],
        }],
      },
    },
  };

  const result = personalizeCampaignTemplateHierarchy(hierarchy, {
    campaign: { targetCustomer: "Gen Z shoppers aged 18–27" },
  });
  const persona = result.campaign.googleAds.adGroups[0].targetingSuggestions.audiencePersonas[0];

  assert.equal(
    persona.persona,
    "People researching a clothing category. Advertiser-provided customer context: Gen Z shoppers aged 18–27.",
  );
  assert.deepEqual(result.campaign.googleAds.adGroups[0].targetingSuggestions.demographics.ageRanges, []);
  assert.deepEqual(result.campaign.googleAds.adGroups[0].targetingSuggestions.demographics.genders, []);
});

test("personalizes group-level locations from saved service areas without inventing demographics", () => {
  const hierarchy = {
    campaign: {
      name: "Local services campaign",
      description: "Campaign",
      objective: "LEADS",
      googleAds: {
        campaignType: "SEARCH",
        performanceGoal: "CONVERSIONS",
        adGroups: [{
          id: "group-1",
          name: "Core",
          description: "Core group",
          targetingSuggestions: {
            provider: "googleAds",
            audiencePersonas: [],
            location: { source: "NEEDS_ADVERTISER_INPUT", mode: "ADVERTISER_DEFINED", values: [], recommendationOnly: true },
            demographics: { ageRanges: [], genders: [], source: "ADVERTISER_INPUT_ONLY", recommendationOnly: true, note: "No defaults." },
            placements: ["GOOGLE_SEARCH_NETWORK"],
            recommendationOnly: true,
          },
          ads: [],
        }],
      },
    },
  };

  const result = personalizeCampaignTemplateHierarchy(hierarchy, {
    profile: { location: "Pune, Maharashtra", serviceAreas: ["Pune", "Pimpri-Chinchwad"] },
  });
  const targeting = result.campaign.googleAds.adGroups[0].targetingSuggestions;

  assert.deepEqual(targeting.location, {
    source: "SAVED_BUSINESS_PROFILE",
    mode: "SERVICE_AREAS",
    values: ["Pune", "Pimpri-Chinchwad"],
    recommendationOnly: true,
  });
  assert.deepEqual(targeting.demographics.ageRanges, []);
  assert.deepEqual(targeting.demographics.genders, []);
});

test("campaign location override wins over saved location and service areas in targeting suggestions", () => {
  const hierarchy = {
    campaign: {
      name: "Local services campaign",
      description: "Campaign",
      objective: "LEADS",
      metaAds: {
        optimizationGoal: "LEAD_GENERATION",
        adSets: [{
          id: "set-1",
          name: "Primary",
          description: "Primary",
          targetingSuggestions: {
            provider: "metaAds",
            audiencePersonas: [],
            location: { source: "NEEDS_ADVERTISER_INPUT", mode: "ADVERTISER_DEFINED", values: [], recommendationOnly: true },
            demographics: { ageRanges: [], genders: [], source: "ADVERTISER_INPUT_ONLY", recommendationOnly: true, note: "No defaults." },
            placements: ["META_FEED"],
            recommendationOnly: true,
          },
          ads: [],
        }],
      },
    },
  };

  const result = personalizeCampaignTemplateHierarchy(hierarchy, {
    profile: { location: "Pune", serviceAreas: ["Pune", "PCMC"] },
    campaign: { locationOverride: "Mumbai" },
  });
  const targeting = result.campaign.metaAds.adSets[0].targetingSuggestions;

  assert.deepEqual(targeting.location, {
    source: "CAMPAIGN_INPUT",
    mode: "CAMPAIGN_OVERRIDE",
    values: ["Mumbai"],
    recommendationOnly: true,
  });
});


test("personalizes industry-specific token aliases through the existing advertiser fields", () => {
  const result = personalizeCampaignTemplateCopy(
    "[Collection Name] · [Clothing Category] · [Course Name] · [Subject or Course] · [Programme] · [Project Name] · [Property Type] · [Experience Name] · [Venue Type] · [App Name] · [Topic] · [Style] · [confirmed offering]",
    { ...savedProfile, campaign: { productOrService: "Verified offering" } },
  );
  assert.equal(result, Array(13).fill("Verified offering").join(" · "));
});

test("personalizes brand, location, service-area, problem, workflow and offer aliases", () => {
  const result = personalizeCampaignTemplateCopy(
    "[brand] · [Developer] · [developer/agency] · [Institute] · [Venue/Hotel] · [city] · [Location if applicable] · [area] · [service area] · [confirmed customer problem] · [customer need] · [business workflow] · [verified workflow] · [verified workflow or use case] · [Offer Name]",
    {
      ...savedProfile,
      campaign: {
        differentiator: "Verified customer problem",
        workflow: "Approved workflow",
        offer: "Confirmed offer",
      },
    },
  );
  assert.equal(
    result,
    "Northstar Home Care · Northstar Home Care · Northstar Home Care · Northstar Home Care · Northstar Home Care · Pune, Maharashtra · Pune, Maharashtra · Pune, Pimpri-Chinchwad · Pune, Pimpri-Chinchwad · Verified customer problem · Verified customer problem · Approved workflow · Approved workflow · Approved workflow · Confirmed offer",
  );
});
