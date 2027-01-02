import assert from "node:assert/strict";
import test from "node:test";
import {
  CAMPAIGN_TEMPLATE_OBJECTIVES,
  detectBusinessIndustry,
  detectBusinessVertical,
  searchCampaignTemplates,
  validateCampaignTemplateQuery,
  validateCampaignTemplateHierarchy,
  validateCampaignTemplateCatalog,
} from "./campaign-template.service.js";
import {
  CAMPAIGN_STARTER_TEMPLATES,
  INDUSTRY_LABELS,
  collectCampaignTemplatePlaceholderTokens,
} from "./campaign-template.catalog.js";

const clothingBusiness = {
  businessName: "Northstar Clothing",
  businessDescription: "We are an online clothing brand selling casual wear, shirts and jeans to young adults across India.",
};



test("product or service input can identify an apparel vertical when the saved business context is generic", () => {
  const result = searchCampaignTemplates({
    businessName: "Acme Studio",
    businessDescription: "A customer-facing retail business based in Indore, Madhya Pradesh.",
    productOrService: "Clothing and fashion apparel",
  });
  assert.equal(result.matching.industry, "ECOMMERCE");
  assert.equal(result.matching.verticalId, "APPAREL_FASHION");
  assert.equal(result.templates.filter(item => item.marketingPlaybook?.verticalId === "APPAREL_FASHION").length, 5);
});

test("apparel vertical resolves to five differentiated playbooks", () => {
  const business = {
    businessName: "Northstar Apparel",
    businessDescription: "We sell everyday clothing, fashion apparel, streetwear and footwear through an online store and a physical boutique.",
  };
  assert.equal(detectBusinessVertical(business.businessDescription, business.businessName), "APPAREL_FASHION");
  assert.equal(detectBusinessIndustry(business.businessDescription, business.businessName), "ECOMMERCE");
  const result = searchCampaignTemplates(business);
  assert.equal(result.matching.verticalId, "APPAREL_FASHION");
  assert.deepEqual(
    result.templates.filter(item => item.marketingPlaybook?.verticalId === "APPAREL_FASHION")
      .map(item => item.marketingPlaybook?.useCaseId).sort(),
    ["CATEGORY_PRODUCT_SALES", "LOCAL_STYLING_ENQUIRIES", "NEW_COLLECTION_LAUNCH", "NEW_CUSTOMER_ACQUISITION", "PRODUCT_DISCOVERY"],
  );
});

test("apparel playbooks distinguish strategy, audience, requirements and provider support", () => {
  const apparel = CAMPAIGN_STARTER_TEMPLATES.filter(item => item.marketingPlaybook?.verticalId === "APPAREL_FASHION");
  assert.equal(apparel.length, 5);
  for (const template of apparel) {
    const playbook = template.marketingPlaybook;
    assert.ok(playbook);
    assert.ok(playbook.strategy.whenToUse.length > 0);
    assert.ok(playbook.strategy.whenNotToUse.length > 0);
    assert.ok(playbook.strategy.messageAngles.length >= 2);
    assert.ok(playbook.audienceSegments.length > 0);
    assert.ok(playbook.setupRequirements.length > 0);
    assert.ok(playbook.measurement.primaryOutcome);
    assert.ok(template.providers.includes("googleAds"));
    assert.equal(playbook.providerPlans.googleAds?.availability, "SUPPORTED");
    assert.equal(playbook.providerPlans.metaAds?.availability, "SUPPORTED");
    assert.equal(template.providers.includes("metaAds"), true);
    assert.deepEqual(playbook.providerPlans.metaAds?.supportedCreativeFormats, ["SINGLE_IMAGE"]);
    assert.deepEqual(playbook.providerPlans.metaAds?.previewOnlyCreativeFormats, ["SINGLE_VIDEO", "CAROUSEL"]);
    assert.equal(template.hierarchy.campaign.metaAds?.adSets.length, 1);
    assert.equal(template.hierarchy.campaign.metaAds?.adSets[0]?.ads.length, 1);
    const google = template.hierarchy.campaign.googleAds;
    const targeting = google?.campaignType === "PERFORMANCE_MAX"
      ? google.assetGroups?.[0]?.targetingSuggestions
      : google?.adGroups[0]?.targetingSuggestions;
    assert.deepEqual(
      targeting?.audiencePersonas.map(persona => persona.title),
      playbook.audienceSegments.map(segment => segment.label),
    );
    for (const group of playbook.providerPlans.googleAds?.adGroups ?? []) {
      assert.equal(group.keywordThemesRecommendationOnly, true);
      assert.ok(group.keywordThemes.length > 0);
    }
  }
});

test("apparel provider hierarchy follows the playbook's intended architecture", () => {
  const apparel = CAMPAIGN_STARTER_TEMPLATES.filter(item => item.marketingPlaybook?.verticalId === "APPAREL_FASHION");
  for (const template of apparel) {
    const google = template.hierarchy.campaign.googleAds;
    assert.ok(google);
    if (google.campaignType === "PERFORMANCE_MAX") {
      assert.equal(google.adGroups.length, 0);
      assert.equal(google.assetGroups?.length, 1);
      assert.equal(google.assetGroups?.[0]?.name, "Apparel category product assets");
      assert.deepEqual(
        google.assetGroups?.[0]?.searchThemes,
        template.marketingPlaybook?.providerPlans.googleAds?.assetGroup?.searchThemeSuggestions ?? [],
      );
      assert.equal(google.assetGroups?.[0]?.searchThemesRecommendationOnly, true);
    } else {
      assert.equal(google.adGroups.length, 1);
      assert.equal(google.adGroups[0]?.ads.length, 1);
      assert.equal(google.adGroups[0]?.strategy?.recommendationOnly, true);
    }
  }
});

test("Google Search templates expose typed review-only keyword requirements and PMax keeps search themes distinct", () => {
  const activeGoogleTemplates = CAMPAIGN_STARTER_TEMPLATES.filter(
    template => template.lifecycleStatus === "ACTIVE" && template.providers.includes("googleAds"),
  );
  const searchTemplates = activeGoogleTemplates.filter(template => template.googleCampaignType === "SEARCH");
  assert.ok(searchTemplates.length > 0);

  for (const template of activeGoogleTemplates) {
    const google = template.hierarchy.campaign.googleAds;
    assert.ok(google);
    if (google.campaignType === "SEARCH") {
      assert.ok(google.adGroups.length > 0);
      for (const group of google.adGroups) {
        const requirement = group.keywordRequirements?.[0];
        assert.equal(group.keywordRequirements?.length, 1);
        assert.ok(requirement);
        assert.equal(requirement.kind, "KEYWORDS");
        assert.equal(requirement.recommendationOnly, true);
        assert.equal(requirement.requiresAdvertiserReview, true);
        assert.ok(requirement.positiveThemes.length > 0);
        assert.deepEqual(requirement.positiveThemes, group.strategy?.keywordThemes);
        assert.deepEqual(requirement.negativeThemes, group.strategy?.negativeKeywordThemes ?? []);
        assert.ok(requirement.matchTypeOptions.includes(requirement.suggestedMatchType));
        assert.deepEqual(requirement.matchTypeOptions, ["BROAD", "PHRASE", "EXACT"]);
      }
    } else {
      assert.ok(google.adGroups.every(group => !group.keywordRequirements?.length));
      if (google.campaignType === "PERFORMANCE_MAX") {
        for (const assetGroup of google.assetGroups ?? []) {
          assert.equal(assetGroup.searchThemesRecommendationOnly, true);
          assert.ok(assetGroup.searchThemes.every(theme => theme.trim().length > 0));
        }
      }
    }
  }
});

test("active catalog copy follows campaign-type-specific Google text constraints", () => {
  const active = CAMPAIGN_STARTER_TEMPLATES.filter(item => item.lifecycleStatus === "ACTIVE");
  for (const template of active) {
    const isPmax = template.googleCampaignType === "PERFORMANCE_MAX";
    assert.ok(template.googleHeadlines.length >= 3 && template.googleHeadlines.length <= 15);
    assert.ok(template.googleHeadlines.every(headline => headline.trim().length > 0 && headline.length <= 30));
    if (isPmax) {
      assert.ok(template.googleHeadlines.some(headline => headline.length <= 15));
      const longHeadlines = template.googleLongHeadlines ?? [];
      assert.ok(longHeadlines.length >= 1 && longHeadlines.length <= 5);
      assert.ok(template.googleDescriptions.length >= 2 && template.googleDescriptions.length <= 5);
    } else {
      assert.ok(template.googleDescriptions.length >= 2 && template.googleDescriptions.length <= 4);
    }
    assert.ok(template.googleDescriptions.every(description => description.trim().length > 0 && description.length <= 90));
    assert.ok((template.googleLongHeadlines ?? []).every(headline => headline.trim().length > 0 && headline.length <= 90));
  }
});

test("catalog lifecycle and capability validation cover 27 vertical use cases plus one fallback", () => {
  assert.deepEqual(validateCampaignTemplateCatalog(), []);
  const active = CAMPAIGN_STARTER_TEMPLATES.filter(item => item.lifecycleStatus === "ACTIVE");
  const deprecated = CAMPAIGN_STARTER_TEMPLATES.filter(item => item.lifecycleStatus === "DEPRECATED");
  assert.equal(active.length, 28);
  assert.equal(deprecated.length, 6);
  assert.equal(active.filter(item => item.marketingPlaybook?.verticalId === "GENERAL_FALLBACK").length, 1);
  assert.ok(active.every(item => item.marketingPlaybook?.schemaVersion === 2));
  assert.ok(active.every(item => item.marketingPlaybook?.supportedObjectives?.includes(item.objective)));
  assert.ok(active.every(item => item.providers.includes("googleAds")));
  assert.ok(active.every(item => (item.marketingPlaybook?.mustCustomize?.length ?? 0) > 0));
  assert.ok(active.every(item => Boolean(item.marketingPlaybook?.budgetAndBiddingStarter?.googleBidding)));
});

test("industry playbook recommendations are selected for each supported vertical", () => {
  const cases = [
    { vertical: "ECOMMERCE_GENERAL", industry: "ECOMMERCE", description: "We run an online retail store selling household and lifestyle products.", templateId: "ecommerce-sales-search" },
    { vertical: "LOCAL_SERVICES", industry: "HOME_SERVICES", description: "We provide plumbing, electrical repairs and home maintenance services in defined service areas.", templateId: "local-services-leads" },
    { vertical: "EDUCATION", industry: "EDUCATION", description: "We are an institute offering professional courses, classroom training and admissions support.", templateId: "education-course-leads" },
    { vertical: "REAL_ESTATE", industry: "REAL_ESTATE", description: "We are a real estate developer marketing residential property projects.", templateId: "real-estate-leads" },
    { vertical: "SAAS", industry: "SAAS", description: "We provide a SaaS software platform for business workflows and subscriptions.", templateId: "saas-demo-leads" },
    { vertical: "HOSPITALITY", industry: "HOSPITALITY", description: "We operate a hotel, restaurant and event venue with booking enquiries.", templateId: "hospitality-booking-leads" },
  ] as const;
  for (const item of cases) {
    const result = searchCampaignTemplates({ businessDescription: item.description });
    assert.equal(result.matching.verticalId, item.vertical);
    assert.equal(result.matching.industry, item.industry);
    const recommended = result.templates.find(template => template.id === item.templateId);
    assert.ok(recommended, `Expected ${item.templateId} for ${item.vertical}`);
    assert.equal(recommended.marketingPlaybook?.verticalId, item.vertical);
    assert.equal(recommended.lifecycleStatus, "ACTIVE");
    assert.ok(result.recommendations.some(recommendation => recommendation.templateId === item.templateId));
    assert.equal(result.templates.some(template => template.marketingPlaybook?.verticalId === "GENERAL_FALLBACK"), false);
  }
});

test("explicit saved vertical codes select the specific playbook when the description is generic", () => {
  const result = searchCampaignTemplates({
    businessName: "Acme Studio",
    businessDescription: "A customer-facing business serving customers across central India.",
    industry: "APPAREL_FASHION",
  });
  assert.equal(result.matching.verticalId, "APPAREL_FASHION");
  assert.ok(result.templates.some(template => template.id === "apparel-new-collection-launch"));
  assert.equal(result.templates.some(template => template.marketingPlaybook?.verticalId === "GENERAL_FALLBACK"), false);
});

test("SaaS B2B business-model input retains compatible demo playbooks", () => {
  const result = searchCampaignTemplates({
    businessName: "Northstar SaaS",
    businessDescription: "We provide a SaaS software platform for business workflow subscriptions.",
    businessModel: "B2B",
  });
  assert.equal(result.matching.verticalId, "SAAS");
  assert.ok(result.templates.some(template => template.id === "saas-demo-leads"));
  assert.ok(result.templates.every(template =>
    template.marketingPlaybook?.businessFit.businessModels.includes("B2B") ||
    template.marketingPlaybook?.verticalId === "GENERAL_FALLBACK"));
});

test("unknown businesses receive the single clearly labelled General fallback", () => {
  const result = searchCampaignTemplates({
    businessName: "Northstar Ventures",
    businessDescription: "We are a new mixed business and our exact product category is still being defined.",
  });
  assert.equal(result.matching.verticalId, "GENERAL_FALLBACK");
  assert.equal(result.templates.length, 1);
  assert.equal(result.templates[0]?.id, "general-website-traffic");
  assert.match(result.templates[0]?.marketingPlaybook?.useCaseLabel ?? "", /fallback/i);
});

test("business model filtering excludes incompatible use cases without inventing a model", () => {
  const local = searchCampaignTemplates({
    businessName: "Indore Home Repairs",
    businessDescription: "We provide plumbing, electrical repairs and home maintenance services in defined service areas.",
    businessModel: "SERVICE_AREA",
  });
  assert.ok(local.templates.some(template => template.id === "local-services-leads"));
  assert.ok(local.templates.some(template => template.id === "local-service-consultation-requests"));
  assert.ok(local.templates.every(template =>
    template.marketingPlaybook?.businessFit.businessModels.includes("SERVICE_AREA") ||
    template.marketingPlaybook?.verticalId === "GENERAL_FALLBACK"));
});


test("recommendation explanations are grounded in playbook fit and advertiser provenance", () => {
  const result = searchCampaignTemplates({
    ...clothingBusiness,
    productOrService: "New autumn apparel collection",
    objective: "SALES",
  });
  assert.ok(result.recommendations.length > 0);
  const top = result.recommendations[0];
  assert.ok(top);
  assert.equal(top.source, "KEYWORD_RULES");
  assert.ok(top.fitReason.length > 20);
  assert.ok(top.provenance.some(source => source.includes("business description")));
  assert.ok(top.provenance.some(source => source.includes("product/service")));
  assert.ok(top.requiredInputs.length > 0);
  assert.ok(top.matchedSignals.some(signal => signal.toLowerCase().includes("apparel") || signal.toLowerCase().includes("collection")));
});

test("remaining service, education, real estate and SaaS playbooks are distinct and provider-scoped", () => {
  const cases = [
    { description: "We provide mobile appliance repair and maintenance across several suburbs.", model: "SERVICE_AREA", templateId: "local-service-area-lead-generation", useCase: "SERVICE_AREA_LEAD_GENERATION" },
    { description: "We are an institute offering degree programmes and professional courses.", model: "STORE_FRONT", templateId: "education-programme-lead-generation", useCase: "PROGRAMME_SPECIFIC_LEAD_GENERATION" },
    { description: "We are a real estate developer marketing an active residential project.", model: "HYBRID", templateId: "real-estate-project-discovery", useCase: "PROPERTY_PROJECT_DISCOVERY" },
    { description: "We are a real estate developer marketing an active residential project.", model: "HYBRID", templateId: "real-estate-site-visit-requests", useCase: "PROPERTY_SITE_VISIT_LEADS" },
    { description: "We provide B2B SaaS software for operations and business workflows.", model: "B2B", templateId: "saas-workflow-demand-capture", useCase: "B2B_WORKFLOW_DEMAND_CAPTURE" },
  ] as const;
  for (const item of cases) {
    const result = searchCampaignTemplates({ businessDescription: item.description, businessModel: item.model });
    const selected = result.templates.find(template => template.id === item.templateId);
    assert.ok(selected, `Missing ${item.templateId}`);
    assert.equal(selected.marketingPlaybook?.useCaseId, item.useCase);
    assert.equal(selected.marketingPlaybook?.providerPlans.metaAds?.availability, "SUPPORTED");
    assert.deepEqual(selected.providers, ["googleAds", "metaAds"]);
    assert.equal(selected.marketingPlaybook?.providerPlans.googleAds?.adGroups?.length, 1);
  }
});

test("new healthcare, beauty/fitness, restaurant, display remarketing and demand gen templates match and validate cleanly", () => {
  const healthcare = searchCampaignTemplates({
    businessName: "Northstar Dental",
    businessDescription: "We operate a local dental clinic with in-person consultations and hygiene appointments.",
    industry: "HEALTHCARE",
    businessModel: "STORE_FRONT",
  });
  assert.equal(healthcare.matching.verticalId, "HEALTHCARE");
  assert.ok(healthcare.templates.some(t => t.id === "healthcare-clinic-appointments"));

  const studio = searchCampaignTemplates({
    businessName: "Pulse Fitness",
    businessDescription: "We run a local yoga studio, gym and salon wellness center in Indore.",
    businessModel: "STORE_FRONT",
  });
  assert.equal(studio.matching.verticalId, "BEAUTY_FITNESS");
  assert.ok(studio.templates.some(t => t.id === "beauty-fitness-local-bookings"));

  const restaurant = searchCampaignTemplates({
    businessName: "Saffron Table",
    businessDescription: "We operate a local restaurant and cafe with dine-in seating and takeaway menu.",
    businessModel: "STORE_FRONT",
  });
  assert.equal(restaurant.matching.verticalId, "HOSPITALITY");
  assert.ok(restaurant.templates.some(t => t.id === "hospitality-restaurant-store-visits"));

  const ecommerce = searchCampaignTemplates({
    businessDescription: "We run an online retail store selling household products.",
    businessModel: "ONLINE_ONLY",
  });
  assert.ok(ecommerce.templates.some(t => t.id === "ecommerce-display-remarketing" && t.googleCampaignType === "DISPLAY"));
  assert.ok(ecommerce.templates.some(t => t.id === "ecommerce-demand-gen-showcase" && t.googleCampaignType === "DEMAND_GEN"));
});

test("unsupported recognized industries receive only the General fallback", () => {
  const result = searchCampaignTemplates({
    businessName: "Northstar Industrial",
    businessDescription: "We manufacture industrial metal stampings and machined housings for factories.",
    industry: "MANUFACTURING",
  });
  assert.equal(result.matching.verticalId, "GENERAL_FALLBACK");
  assert.deepEqual(result.templates.map(template => template.id), ["general-website-traffic"]);
  assert.match(result.matching.explanation, /No dedicated playbook/);
});

test("business model aliases match the saved-profile labels and unsupported non-empty values are rejected", () => {
  const cases = [
    { description: clothingBusiness.businessDescription, businessName: clothingBusiness.businessName, value: "online-only business", expected: "ONLINE_ONLY" },
    { description: "We provide mobile appliance repair and maintenance across several suburbs.", businessName: "Indore Repairs", value: "service-area business", expected: "SERVICE_AREA" },
    { description: "We operate a clothing store with a physical retail location.", businessName: "Northstar Retail", value: "physical storefront", expected: "STORE_FRONT" },
    { description: "We sell products online and through local stores.", businessName: "Omni Retail", value: "online and physical business", expected: "HYBRID" },
    { description: "We provide a SaaS platform for business workflows and subscriptions.", businessName: "Workflow Tools", value: "B2B", expected: "B2B" },
    { description: "We provide a SaaS product for individual consumers.", businessName: "Consumer Tools", value: "business to consumer", expected: "B2C" },
  ] as const;
  for (const item of cases) {
    const result = searchCampaignTemplates({
      businessDescription: item.description,
      businessName: item.businessName,
      businessModel: item.value,
    });
    assert.ok(result.templates.length > 0, `No compatible playbooks for ${item.expected}`);
    assert.ok(result.templates.every(template =>
      template.marketingPlaybook?.businessFit.businessModels.includes(item.expected) ||
      template.marketingPlaybook?.verticalId === "GENERAL_FALLBACK"));
  }
  assert.throws(
    () => searchCampaignTemplates({ ...clothingBusiness, businessModel: "FRANCHISE_UNKNOWN" }),
    /businessModel must be a supported model/,
  );
});

test("business description matching identifies supported industries", () => {
  assert.equal(detectBusinessIndustry(clothingBusiness.businessDescription, clothingBusiness.businessName), "ECOMMERCE");
  assert.equal(detectBusinessVertical("We sell everyday clothes and apparel."), "APPAREL_FASHION");
  assert.equal(detectBusinessIndustry("We provide plumbing, electrical repairs and home maintenance services."), "HOME_SERVICES");
  assert.equal(detectBusinessIndustry("We run an institute offering online courses and classroom coaching."), "EDUCATION");
  assert.equal(detectBusinessIndustry("We operate a hotel and restaurant for travellers."), "HOSPITALITY");
  assert.equal(detectBusinessIndustry("We provide consulting to growing businesses."), "LOCAL_SERVICES");
  assert.equal(detectBusinessIndustry("We offer a specialised service platform for recurring subscriptions."), "SAAS");
});

test("industry detection only returns declared industries with display labels", () => {
  const examples = [
    ["We run a travel agency offering guided tours.", "TRAVEL"],
    ["We provide healthcare through a dental clinic.", "HEALTHCARE"],
    ["We sell automotive parts and provide garage services.", "AUTOMOTIVE"],
    ["We deliver prepared meals and takeaway food.", "FOOD_AND_BEVERAGE"],
    ["We provide financial services and insurance.", "FINANCIAL_SERVICES"],
    ["We are a digital marketing agency.", "DIGITAL_MARKETING"],
    ["We provide plumbing and home repair services.", "HOME_SERVICES"],
    ["We provide veterinary care and pet grooming.", "PET_CARE"],
    ["We build solar and renewable energy systems.", "ENERGY"],
    ["We provide freight and logistics services.", "LOGISTICS"],
    ["We make industrial products in a factory.", "MANUFACTURING"],
    ["We are an internet provider and telecom operator.", "TELECOMMUNICATIONS"],
  ] as const;

  for (const [description, expectedIndustry] of examples) {
    const industry = detectBusinessIndustry(description);
    assert.equal(industry, expectedIndustry);
    assert.ok(INDUSTRY_LABELS[industry]);
  }
});

test("explicit saved industry codes take precedence and unsupported industries use only General fallback", () => {
  const apparel = searchCampaignTemplates({
    businessDescription: "A retail business with a generic profile description longer than twenty characters.",
    industry: "APPAREL_FASHION",
  });
  assert.equal(apparel.matching.verticalId, "APPAREL_FASHION");
  assert.equal(apparel.templates.length, 5);

  const homeServices = searchCampaignTemplates({
    businessDescription: "We offer repair and maintenance through a defined local service area.",
    industry: "HOME_SERVICES",
  });
  assert.equal(homeServices.matching.industry, "LOCAL_SERVICES");
  assert.equal(homeServices.matching.verticalId, "LOCAL_SERVICES");

  const unsupported = searchCampaignTemplates({
    businessDescription: "We provide a SaaS software platform for recurring workflows and subscriptions.",
    industry: "MANUFACTURING",
  });
  assert.equal(unsupported.matching.industry, "MANUFACTURING");
  assert.equal(unsupported.matching.verticalId, "GENERAL_FALLBACK");
  assert.deepEqual(unsupported.templates.map(template => template.marketingPlaybook?.verticalId), ["GENERAL_FALLBACK"]);
});

test("industry matching avoids substring collisions in ordinary business descriptions", () => {
  assert.equal(detectBusinessIndustry("We run a hotel with happy guests and a restaurant."), "HOSPITALITY");
  assert.equal(detectBusinessIndustry("We run training workshops and online courses for working professionals."), "EDUCATION");
});

test("app promotion starter only advertises the implemented Meta provider", () => {
  const appTemplate = CAMPAIGN_STARTER_TEMPLATES.find((item) => item.id === "general-app-promotion");
  assert.ok(appTemplate);
  assert.deepEqual(appTemplate.providers, ["metaAds"]);
  assert.equal(appTemplate.hierarchy.campaign.googleAds, undefined);
  assert.ok(appTemplate.hierarchy.campaign.metaAds);
});

test("business matching ranks industry templates before general templates", () => {
  const result = searchCampaignTemplates(clothingBusiness);
  assert.equal(result.matching.industry, "ECOMMERCE");
  assert.equal(result.matching.method, "KEYWORD_RULES");
  assert.ok(result.templates.length > 0);
  assert.equal(result.templates[0]?.industry, "ECOMMERCE");
  assert.equal(result.templates.some((item) => item.marketingPlaybook?.verticalId === "GENERAL_FALLBACK"), false);
});

test("objective, provider and search filters are applied on the server", () => {
  const sales = searchCampaignTemplates({
    ...clothingBusiness,
    objective: "SALES",
    provider: "metaAds",
  });
  assert.ok(sales.totalCount > 0);
  assert.ok(sales.templates.every((item) => Boolean(item.marketingPlaybook?.providerPlans.metaAds)));
  assert.ok(sales.templates.some((item) =>
    item.marketingPlaybook?.providerPlans.metaAds?.availability === "SUPPORTED" &&
    item.providers.includes("metaAds"),
  ));

  const google = searchCampaignTemplates({
    ...clothingBusiness,
    objective: "SALES",
    provider: "googleAds",
  });
  assert.ok(google.templates.every((item) => item.providers.includes("googleAds")));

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
  const brief = validateCampaignTemplateQuery({
    ...clothingBusiness,
    targetCustomer: "Young adult shoppers looking for everyday casual wear.",
    differentiator: "Locally designed capsule collections.",
    workflow: "Customers browse the collection and choose sizes before checkout.",
    offer: "Free shipping on orders above the advertiser-confirmed threshold.",
  });
  assert.equal(brief.targetCustomer, "Young adult shoppers looking for everyday casual wear.");
  assert.equal(brief.differentiator, "Locally designed capsule collections.");

  assert.throws(
    () => searchCampaignTemplates({ businessDescription: "too short" }),
    /at least 20 characters/,
  );
  const extendedDescription = "We help customers discover and purchase our products. ".repeat(25);
  assert.ok(extendedDescription.length > 500 && extendedDescription.length <= 2_000);
  assert.doesNotThrow(() =>
    searchCampaignTemplates({ businessDescription: extendedDescription }),
  );
  assert.throws(
    () => searchCampaignTemplates({ businessDescription: "x".repeat(2_001) }),
    /must not exceed 2000 characters/,
  );
  assert.throws(
    () => searchCampaignTemplates({ ...clothingBusiness, objective: "UNKNOWN" as never }),
    /objective is not a supported/,
  );
  assert.throws(
    () => validateCampaignTemplateQuery({ ...clothingBusiness, offer: "x".repeat(181) }),
    /offer must not exceed 180 characters/,
  );
});

test("query validation reports malformed runtime input instead of throwing a TypeError", () => {
  assert.throws(
    () => validateCampaignTemplateQuery({ businessDescription: 12 } as never),
    /businessDescription must be a string/,
  );
  assert.throws(
    () => validateCampaignTemplateQuery({ ...clothingBusiness, businessName: 12 } as never),
    /businessName must be a string/,
  );
  assert.throws(
    () => validateCampaignTemplateQuery({ ...clothingBusiness, objective: "" } as never),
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
      if (template.googleCampaignType === "PERFORMANCE_MAX") {
        assert.equal(campaign.googleAds.adGroups.length, 0);
        assert.ok(campaign.googleAds.assetGroups?.length);
        for (const assetGroup of campaign.googleAds.assetGroups ?? []) {
          assert.ok(assetGroup.headlines.length >= 3);
          assert.ok(assetGroup.longHeadlines.length >= 1);
          assert.ok(assetGroup.descriptions.length >= 2);
          assert.ok(assetGroup.mediaRequirements.length >= 1);
        }
      } else if (template.marketingPlaybook?.providerPlans.googleAds?.adGroups) {
        assert.equal(campaign.googleAds.adGroups.length, template.marketingPlaybook.providerPlans.googleAds.adGroups.length);
      } else {
        assert.ok(campaign.googleAds.adGroups.length >= 2);
      }
      for (const group of campaign.googleAds.adGroups) {
        if (template.marketingPlaybook?.providerPlans.googleAds?.adGroups) {
          assert.equal(group.ads.length, 1);
          assert.equal(group.strategy?.recommendationOnly, true);
        } else {
          assert.ok(group.ads.length >= 2);
        }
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
      assert.equal(campaign.metaAds.adSets.length, 1);
      for (const adSet of campaign.metaAds.adSets) {
        assert.equal(adSet.ads.length, 1);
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


test("creative format catalog is provider- and placement-aware", () => {
  for (const template of CAMPAIGN_STARTER_TEMPLATES) {
    const campaign = template.hierarchy.campaign;
    if (campaign.googleAds) {
      for (const group of campaign.googleAds.adGroups) {
        for (const ad of group.ads) {
          const formats = ad.creativeFormats;
          for (const format of formats) {
            assert.deepEqual(format.copyRequirements, format.provider === "googleAds"
              ? {
                  primaryTextRequired: false,
                  headlineRequired: true,
                  descriptionRequired: true,
                  callToActionRequired: false,
                  destinationUrlRequired: true,
                }
              : {
                  primaryTextRequired: true,
                  headlineRequired: true,
                  descriptionRequired: false,
                  callToActionRequired: true,
                  destinationUrlRequired: true,
                });
          }
          if (campaign.googleAds.campaignType === "SEARCH") {
            assert.deepEqual(formats, []);
          } else if (campaign.googleAds.campaignType === "DISPLAY") {
            assert.deepEqual(formats.map((format) => format.format), ["SINGLE_IMAGE", "SINGLE_VIDEO"]);
            assert.ok(formats.every((format) => format.deliveryModel === "AD_FORMAT"));
            assert.ok(formats.every((format) => format.placements.every((placement) => placement === "GOOGLE_DISPLAY")));
            const image = formats.find((format) => format.format === "SINGLE_IMAGE");
            assert.ok(image && image.format === "SINGLE_IMAGE");
            assert.deepEqual(image.media.aspectRatios, ["1.91:1", "1:1"]);
            const video = formats.find((format) => format.format === "SINGLE_VIDEO");
            assert.ok(video && video.format === "SINGLE_VIDEO");
            assert.deepEqual(video.media.aspectRatios, ["16:9", "1:1", "9:16"]);
            assert.equal(video.media.minAssets, 0);
            assert.deepEqual(video.placementRequirements, [{ placement: "GOOGLE_DISPLAY", aspectRatios: ["16:9", "1:1", "9:16"], minAssets: 0 }]);
            assert.equal(video.media.recommendedDurationSeconds, undefined);
          } else if (campaign.googleAds.campaignType === "DEMAND_GEN") {
            assert.deepEqual(formats.map((format) => format.format), ["SINGLE_IMAGE", "SINGLE_VIDEO", "CAROUSEL"]);
            assert.ok(formats.every((format) => format.placements.every((placement) => placement === "GOOGLE_DEMAND_GEN")));
            const video = formats.find((format) => format.format === "SINGLE_VIDEO");
            assert.ok(video && video.format === "SINGLE_VIDEO");
            assert.deepEqual(video.media.recommendedDurationSeconds, { min: 10, max: 60 });
            assert.deepEqual(video.media.aspectRatios, ["16:9", "9:16", "4:5", "1:1"]);
          } else if (campaign.googleAds.campaignType === "APP") {
            assert.deepEqual(formats.map((format) => format.format), ["SINGLE_IMAGE", "SINGLE_VIDEO"]);
            assert.ok(formats.every((format) => format.deliveryModel === "ASSET_INPUT"));
            assert.ok(formats.every((format) => format.placements.every((placement) => placement === "GOOGLE_APP_CAMPAIGN")));
            const video = formats.find((format) => format.format === "SINGLE_VIDEO");
            assert.ok(video && video.format === "SINGLE_VIDEO");
            assert.deepEqual(video.media.recommendedDurationSeconds, { min: 10, max: 60 });
            const image = formats.find((format) => format.format === "SINGLE_IMAGE");
            assert.ok(image && image.format === "SINGLE_IMAGE");
            assert.deepEqual(image.media.aspectRatios, ["1:1", "1.91:1", "4:5"]);
          }
        }
      }
    }
    if (campaign.metaAds) {
      const plan = template.marketingPlaybook?.providerPlans.metaAds;
      assert.deepEqual(plan?.supportedCreativeFormats, ["SINGLE_IMAGE"]);
      assert.deepEqual(plan?.previewOnlyCreativeFormats, ["SINGLE_VIDEO", "CAROUSEL"]);
      for (const adSet of campaign.metaAds.adSets) {
        for (const ad of adSet.ads) {
          assert.deepEqual(ad.creativeFormats.map((format) => format.format), ["SINGLE_IMAGE"]);
          const image = ad.creativeFormats[0];
          assert.ok(image && image.format === "SINGLE_IMAGE");
          assert.deepEqual(image.placementRequirements, [
            { placement: "META_FEED", aspectRatios: ["1:1", "4:5"], minAssets: 1 },
            { placement: "META_MARKETPLACE", aspectRatios: ["1:1"], minAssets: 1 },
          ]);
        }
      }
    }
  }
});

test("creative format validation rejects provider-placement mismatches and preview-only formats in the launch hierarchy", () => {
  const template = CAMPAIGN_STARTER_TEMPLATES.find((item) => item.providers.includes("metaAds"));
  assert.ok(template?.hierarchy.campaign.metaAds);
  const invalid = {
    ...template,
    hierarchy: {
      ...template.hierarchy,
      campaign: {
        ...template.hierarchy.campaign,
        metaAds: {
          ...template.hierarchy.campaign.metaAds,
          adSets: template.hierarchy.campaign.metaAds.adSets.map((adSet, index) => index === 0
            ? {
                ...adSet,
                ads: adSet.ads.map((ad, adIndex) => adIndex === 0
                  ? {
                      ...ad,
                      creativeFormats: ad.creativeFormats.map((format) => ({
                        ...format,
                        placements: ["META_REELS"],
                      })),
                    }
                  : ad),
              }
            : adSet),
        },
      },
    },
  } as typeof template;
  const issues = validateCampaignTemplateHierarchy(invalid);
  assert.ok(issues.some((issue) => issue.includes("unsupported metaAds placement")));
  assert.ok(!template.hierarchy.campaign.metaAds.adSets[0]?.ads[0]?.creativeFormats.some((format) =>
    format.format === "SINGLE_VIDEO" || format.format === "CAROUSEL"));
});
test("industry keyword matching avoids substring collisions while preserving valid terms", () => {
  assert.equal(detectBusinessIndustry("We run a hotel with happy guests and a restaurant."), "HOSPITALITY");
  assert.equal(detectBusinessIndustry("We offer workshops and courses for professionals."), "EDUCATION");
  assert.equal(detectBusinessIndustry("We build apps for teams."), "SAAS");
  assert.equal(detectBusinessIndustry("We provide plumbing and home repair services."), "HOME_SERVICES");
});

test("targeting suggestions are scoped to provider groups and remain recommendation-only", () => {
  for (const template of CAMPAIGN_STARTER_TEMPLATES) {
    const campaign = template.hierarchy.campaign;
    if (campaign.googleAds) {
      for (const group of campaign.googleAds.adGroups) {
        const targeting = group.targetingSuggestions;
        assert.equal(targeting.provider, "googleAds");
        assert.equal(targeting.recommendationOnly, true);
        assert.ok(targeting.audiencePersonas.length > 0);
        assert.equal(targeting.location.source, "NEEDS_ADVERTISER_INPUT");
        assert.deepEqual(targeting.location.values, []);
        assert.deepEqual(targeting.demographics.ageRanges, []);
        assert.deepEqual(targeting.demographics.genders, []);
        assert.ok(targeting.placements.every((placement) => placement.startsWith("GOOGLE_")));
      }
      for (const group of campaign.googleAds.assetGroups ?? []) {
        assert.equal(group.targetingSuggestions.provider, "googleAds");
        assert.equal(group.targetingSuggestions.placements[0], "GOOGLE_AUTOMATED_INVENTORY");
      }
    }
    if (campaign.metaAds) {
      for (const adSet of campaign.metaAds.adSets) {
        const targeting = adSet.targetingSuggestions;
        assert.equal(targeting.provider, "metaAds");
        assert.equal(targeting.recommendationOnly, true);
        assert.ok(targeting.audiencePersonas.length > 0);
        assert.equal(targeting.location.source, "NEEDS_ADVERTISER_INPUT");
        assert.deepEqual(targeting.location.values, []);
        assert.deepEqual(targeting.demographics.ageRanges, []);
        assert.deepEqual(targeting.demographics.genders, []);
        assert.ok(targeting.placements.every((placement) => placement.startsWith("META_")));
      }
    }
  }
});

test("targeting validation rejects active-by-default, invented locations and provider mismatch", () => {
  const template = CAMPAIGN_STARTER_TEMPLATES.find((item) => item.providers.includes("googleAds"));
  assert.ok(template?.hierarchy.campaign.googleAds);
  const group = template.hierarchy.campaign.googleAds.adGroups[0];
  assert.ok(group);

  const activeByDefault = {
    ...template,
    hierarchy: {
      ...template.hierarchy,
      campaign: {
        ...template.hierarchy.campaign,
        googleAds: {
          ...template.hierarchy.campaign.googleAds,
          adGroups: [{
            ...group,
            targetingSuggestions: {
              ...group.targetingSuggestions,
              provider: "metaAds",
              recommendationOnly: false,
              location: {
                ...group.targetingSuggestions.location,
                values: ["Unverified City"],
              },
            },
          }],
        },
      },
    },
  };

  const issues = validateCampaignTemplateHierarchy(activeByDefault as typeof template);
  assert.ok(issues.some((issue) => issue.includes("recommendation-only and match googleAds")));
  assert.ok(issues.some((issue) => issue.includes("cannot include location values")));
});


test("every active playbook placeholder maps to an advertiser input and setup requirement", () => {
  const activeTemplates = CAMPAIGN_STARTER_TEMPLATES.filter(
    template => template.lifecycleStatus === "ACTIVE" && template.marketingPlaybook,
  );
  assert.ok(activeTemplates.length > 0);
  for (const template of activeTemplates) {
    const playbook = template.marketingPlaybook!;
    const mappings = playbook.placeholderInputs ?? [];
    for (const token of collectCampaignTemplatePlaceholderTokens(template)) {
      const mapping = mappings.find(item => item.token.toLocaleLowerCase() === token.toLocaleLowerCase());
      assert.ok(mapping, template.id + ": [" + token + "] must map to an advertiser input.");
      assert.ok(
        playbook.setupRequirements.some(requirement => requirement.id === mapping!.setupRequirementId),
        template.id + ": [" + token + "] must link to an existing setup requirement.",
      );
    }
  }
  assert.deepEqual(validateCampaignTemplateCatalog(), []);
});

test("browseAll surfaces cross-domain templates while ranking matching vertical/model templates first", () => {
  const restricted = searchCampaignTemplates({
    businessName: "Austin Manufacturing Co",
    businessDescription: "We fabricate custom metal parts at our plant with in-person pickup.",
    industry: "MANUFACTURING",
    businessModel: "STORE_FRONT",
  });
  assert.deepEqual(restricted.templates.map(t => t.id), ["general-website-traffic"]);

  const all = searchCampaignTemplates({
    businessName: "Austin Manufacturing Co",
    businessDescription: "We fabricate custom metal parts at our plant with in-person pickup.",
    industry: "MANUFACTURING",
    businessModel: "STORE_FRONT",
    browseAll: true,
  });
  assert.ok(all.templates.length > 1);
  assert.ok(all.templates.some(t => t.id === "saas-demo-leads"));
  assert.equal(all.templates[all.templates.length - 1]?.id, "general-website-traffic");
});
