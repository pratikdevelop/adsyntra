import assert from "node:assert/strict";
import test from "node:test";
import {
  CAMPAIGN_TEMPLATE_OBJECTIVES,
  detectBusinessIndustry,
  searchCampaignTemplates,
  validateCampaignTemplateQuery,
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
