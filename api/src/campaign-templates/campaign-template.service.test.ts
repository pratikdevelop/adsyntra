import assert from "node:assert/strict";
import test from "node:test";
import {
  CAMPAIGN_TEMPLATE_OBJECTIVES,
  detectBusinessIndustry,
  searchCampaignTemplates,
  validateCampaignTemplateQuery,
  validateCampaignTemplateHierarchy,
} from "./campaign-template.service.js";
import { CAMPAIGN_STARTER_TEMPLATES } from "./campaign-template.catalog.js";

const clothingBusiness = {
  businessName: "Northstar Clothing",
  businessDescription: "We are an online clothing brand selling casual wear, shirts and jeans to young adults across India.",
};

test("business description matching identifies supported industries", () => {
  assert.equal(detectBusinessIndustry(clothingBusiness.businessDescription, clothingBusiness.businessName), "ECOMMERCE");
  assert.equal(detectBusinessIndustry("We provide plumbing, electrical repairs and home maintenance services."), "LOCAL_SERVICES");
  assert.equal(detectBusinessIndustry("We run an institute offering online courses and classroom coaching."), "EDUCATION");
  assert.equal(detectBusinessIndustry("We operate a hotel and restaurant for travellers."), "HOSPITALITY");
  assert.equal(detectBusinessIndustry("We provide consulting to growing businesses."), "LOCAL_SERVICES");
  assert.equal(detectBusinessIndustry("We offer a specialised service platform for recurring subscriptions."), "SAAS");
});

test("business matching ranks industry templates before general templates", () => {
  const result = searchCampaignTemplates(clothingBusiness);
  assert.equal(result.matching.industry, "ECOMMERCE");
  assert.equal(result.matching.method, "KEYWORD_RULES");
  assert.ok(result.templates.length > 0);
  assert.equal(result.templates[0]?.industry, "ECOMMERCE");
  assert.ok(result.templates.some((item) => item.industry === "GENERAL"));
});

test("objective, provider and search filters are applied on the server", () => {
  const sales = searchCampaignTemplates({
    ...clothingBusiness,
    objective: "SALES",
    provider: "metaAds",
  });
  assert.ok(sales.templates.length > 0);
  assert.ok(sales.templates.every((item) =>
    item.objective === "SALES" && item.providers.includes("metaAds"),
  ));

  const empty = searchCampaignTemplates({
    ...clothingBusiness,
    objective: "APP_PROMOTION",
    query: "unlikely-search-term",
  });
  assert.equal(empty.totalCount, 0);
  assert.deepEqual(empty.templates, []);
});

test("all catalog templates provide editable copy and a creative production blueprint", () => {
  assert.ok(CAMPAIGN_STARTER_TEMPLATES.length > 0);
  for (const template of CAMPAIGN_STARTER_TEMPLATES) {
    assert.ok(template.id);
    assert.ok(CAMPAIGN_TEMPLATE_OBJECTIVES.includes(template.objective));
    assert.ok(template.googleHeadlines.length > 0);
    assert.ok(template.googleDescriptions.length > 0);
    assert.ok(template.metaPrimaryText);
    assert.ok(template.metaHeadline);
    assert.ok(template.metaDescription);
    assert.equal(template.creative.format, "SINGLE_IMAGE");
    assert.ok(template.creative.visualDirection.length > 20);
    assert.ok(template.creative.imagePrompt.length > 100);
    assert.equal("imageUrl" in template.creative, false);
    assert.equal("budget" in template, false);
  }
});

test("query validation trims input and rejects undersized or oversized descriptions", () => {
  const normalized = validateCampaignTemplateQuery({
    ...clothingBusiness,
    query: "  product  ",
  });
  assert.equal(normalized.query, "product");

  assert.throws(
    () => searchCampaignTemplates({ businessDescription: "too short" }),
    /at least 20 characters/,
  );
  assert.throws(
    () => searchCampaignTemplates({ businessDescription: "x".repeat(501) }),
    /must not exceed 500 characters/,
  );
  assert.throws(
    () => searchCampaignTemplates({ ...clothingBusiness, objective: "UNKNOWN" as never }),
    /objective is not a supported/,
  );
});

test("template providers are limited to the connected catalog providers", () => {
  assert.throws(
    () => searchCampaignTemplates({ ...clothingBusiness, provider: "tiktokAds" as never }),
    /provider must be googleAds or metaAds/,
  );
});


test("templates expose a full provider-specific campaign hierarchy", () => {
  for (const template of CAMPAIGN_STARTER_TEMPLATES) {
    const campaign = template.hierarchy.campaign;
    assert.equal(campaign.name, template.name);
    assert.equal(campaign.description, template.description);
    assert.equal(campaign.objective, template.objective);

    if (template.providers.includes("googleAds")) {
      assert.ok(campaign.googleAds);
      assert.equal(campaign.googleAds.campaignType, template.googleCampaignType);
      assert.equal(campaign.googleAds.performanceGoal, template.googlePerformanceGoal);
      assert.ok(campaign.googleAds.adGroups.length >= 2);
      for (const group of campaign.googleAds.adGroups) {
        assert.ok(group.ads.length >= 2);
        for (const ad of group.ads) {
          assert.ok(ad.id);
          assert.ok(ad.creativeRequirements.some((requirement) => requirement.kind === "TEXT"));
          if (template.googleCampaignType !== "SEARCH") {
            assert.ok(ad.creativeRequirements.some((requirement) => requirement.kind === "IMAGE"));
          }
        }
      }
    } else {
      assert.equal(campaign.googleAds, undefined);
    }

    if (template.providers.includes("metaAds")) {
      assert.ok(campaign.metaAds);
      assert.equal(campaign.metaAds.optimizationGoal, template.metaOptimizationGoal);
      assert.ok(campaign.metaAds.adSets.length >= 2);
      for (const adSet of campaign.metaAds.adSets) {
        assert.ok(adSet.ads.length >= 2);
        for (const ad of adSet.ads) {
          assert.equal(ad.format, "SINGLE_IMAGE");
          assert.equal(ad.callToAction, template.creative.metaCallToAction);
          assert.ok(ad.creativeRequirements.some((requirement) => requirement.kind === "IMAGE"));
        }
      }
    } else {
      assert.equal(campaign.metaAds, undefined);
    }

    assert.equal("budget" in campaign, false);
    assert.equal("schedule" in campaign, false);
    assert.equal("accountId" in campaign, false);
    assert.equal("trackingResourceId" in campaign, false);
  }
});

test("expanded hierarchy preserves the legacy copy and creative brief fields", () => {
  const template = CAMPAIGN_STARTER_TEMPLATES[0];
  assert.ok(template);
  assert.ok(template.googleHeadlines.length > 0);
  assert.ok(template.googleDescriptions.length > 0);
  assert.ok(template.metaPrimaryText.length > 0);
  assert.ok(template.creative.imagePrompt.length > 100);
  assert.equal(template.hierarchy.campaign.name, template.name);
  assert.equal(template.hierarchy.campaign.description, template.description);
  assert.equal(template.hierarchy.campaign.objective, template.objective);
});


test("campaign hierarchy validation accepts the default catalog and detects provider omissions", () => {
  for (const template of CAMPAIGN_STARTER_TEMPLATES) {
    assert.deepEqual(validateCampaignTemplateHierarchy(template), []);
  }

  const template = CAMPAIGN_STARTER_TEMPLATES.find((item) => item.providers.includes("googleAds"));
  assert.ok(template);
  const invalid = {
    ...template,
    hierarchy: {
      campaign: {
        objective: template.objective,
        metaAds: template.hierarchy.campaign.metaAds,
      },
    },
  } as typeof template;
  assert.ok(validateCampaignTemplateHierarchy(invalid).some((issue) => issue.includes("missing its Google Ads campaign configuration")));
});

test("industry keyword matching avoids substring collisions while preserving valid terms", () => {
  assert.equal(detectBusinessIndustry("We run a hotel with happy guests and a restaurant."), "HOSPITALITY");
  assert.equal(detectBusinessIndustry("We offer workshops and courses for professionals."), "EDUCATION");
  assert.equal(detectBusinessIndustry("We build apps for teams."), "SAAS");
  assert.equal(detectBusinessIndustry("We provide plumbing and home repair services."), "LOCAL_SERVICES");
});
