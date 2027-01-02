import assert from "node:assert/strict";
import test from "node:test";

import { applyCampaignTemplateBuilderParams, isOnboardingAiDraftStart, prepareTemplateHandoff, resolveCampaignTemplate } from "./campaign-template-handoff.ts";


test("new active schema-v2 playbooks write an outer v2 handoff envelope", () => {
  const item = {
    id: "sample-v2",
    name: "Sample active playbook",
    description: "A sample active playbook for a product category.",
    industry: "ECOMMERCE",
    objective: "SALES",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "OFFSITE_CONVERSIONS",
    tags: [],
    googleHeadlines: ["Explore [Category]", "Review [Brand]", "View Details"],
    googleDescriptions: ["Review verified product information.", "Explore the current category."],
    metaPrimaryText: "Explore the current category.",
    metaHeadline: "Explore details",
    metaDescription: "Review information.",
    creative: {
      format: "SINGLE_IMAGE",
      formatLabel: "Single image",
      aspectRatio: "4:5",
      googleAspectRatio: "1.91:1",
      style: "Editorial / magazine",
      layout: "PRODUCT_HERO",
      visualDirection: "Show the current product range.",
      overlayHeadline: "Explore the range",
      overlaySupport: "Review current details",
      cta: "Learn more",
      metaCallToAction: "LEARN_MORE",
      backgroundColor: "#eee",
      accentColor: "#555",
      textColor: "#111",
      imagePrompt: "Create a factual product image with no invented claims.",
    },
    marketingPlaybook: {
      schemaVersion: 2,
      version: "1.0.0",
      lifecycleStatus: "ACTIVE",
      subIndustry: "General product retail",
      supportedObjectives: ["SALES"],
      verticalId: "ECOMMERCE_GENERAL",
      useCaseId: "SAMPLE_CATEGORY_SALES",
      useCaseLabel: "Sample category sales",
      businessFit: { summary: "Online retailers.", productCategories: ["Consumer products"], businessModels: ["ONLINE_ONLY"], notSuitableFor: ["No product page"] },
      strategy: {
        businessProblem: "Shoppers need product information.",
        funnelStage: "CONSIDERATION",
        primaryAction: "View product details.",
        whyThisFits: "Category search intent maps to the product page.",
        whenToUse: ["The page is live."],
        whenNotToUse: ["The page is unavailable."],
        messageAngles: [{ id: "category", label: "Category", angle: "Describe the category.", proofRequired: ["Current product page"] }],
      },
      audienceSegments: [{ id: "shoppers", label: "Category shoppers", intent: "Researching products.", rationale: "Intent maps to the page.", exclusionsToConsider: [] }],
      providerPlans: {
        googleAds: { availability: "SUPPORTED", campaignType: "SEARCH", performanceGoal: "CONVERSIONS", destinationIntent: "Product page", prerequisites: ["Live page"], adGroups: [{ id: "category", name: "Category intent", purpose: "Capture category searches.", rationale: "One group maps to one page.", keywordThemes: ["[category] online"], keywordThemesRecommendationOnly: true, negativeKeywordThemes: [], negativeKeywordRationale: "Review; not active.", adVariantMode: "SINGLE_AD" }] },
      },
      creativePlan: { concept: "Current product image.", copyApproach: "Verified category only.", formatRecommendations: ["Search copy"], requiredAssets: ["Current product image"], destinationIntent: "Product page" },
      setupRequirements: [{ id: "url", label: "Product page URL", whyNeeded: "Destination accuracy.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" }],
      measurement: { primaryOutcome: "Product visits.", supportingMetrics: ["CTR"], trackingRequirements: ["Verify page view and purchase events."] },
    },
    hierarchy: {
      campaign: {
        name: "Sample active playbook",
        description: "A sample active playbook for a product category.",
        objective: "SALES",
        googleAds: {
          campaignType: "SEARCH",
          performanceGoal: "CONVERSIONS",
          adGroups: [{
            id: "sample-group",
            name: "Category intent",
            description: "One group for a single product page.",
            targetingSuggestions: {
              provider: "googleAds",
              audiencePersonas: [{ id: "shoppers", title: "Category shoppers", persona: "People researching products.", rationale: "Intent maps to the product page.", interestThemes: ["consumer products"] }],
              location: { source: "NEEDS_ADVERTISER_INPUT", mode: "ADVERTISER_DEFINED", values: [], recommendationOnly: true },
              demographics: { ageRanges: [], genders: [], source: "ADVERTISER_INPUT_ONLY", recommendationOnly: true, note: "No inferred demographics." },
              placements: ["GOOGLE_SEARCH_NETWORK"],
              recommendationOnly: true,
            },
            ads: [],
          }],
        },
      },
    },
  };
  const prepared = prepareTemplateHandoff(
    item,
    {},
    { businessName: "Sample Retailer", businessDescription: "An online retailer selling consumer products.", websiteUrl: "https://example.test" },
    {
      personalizeCampaignTemplateStrings: value => value,
      personalizeCampaignTemplateCopy: value => value,
      personalizeCampaignTemplateHierarchy: value => value,
    },
  );
  assert.equal(prepared.handoffPayload.version, 2);
  assert.equal(prepared.handoffPayload.marketingPlaybook.schemaVersion, 2);
  assert.equal(prepared.handoffPayload.marketingPlaybook.version, "1.0.0");
});

test("restores session-stored builder fields when the short handoff URL omits them", () => {
  const params = new URLSearchParams("fromTemplate=1&templateId=local-service-leads");
  const result = applyCampaignTemplateBuilderParams(params, {
    campaignName: "Local service leads",
    businessName: "Northstar Home Care",
    websiteUrl: "https://example.test",
    creativePrompt: "A verified service brief",
  });

  assert.equal(result, params);
  assert.equal(params.get("campaignName"), "Local service leads");
  assert.equal(params.get("businessName"), "Northstar Home Care");
  assert.equal(params.get("websiteUrl"), "https://example.test");
  assert.equal(params.get("creativePrompt"), "A verified service brief");
});

test("explicit URL values take precedence over stored builder values", () => {
  const params = new URLSearchParams("businessName=URL%20override&objective=LEADS");
  applyCampaignTemplateBuilderParams(params, {
    businessName: "Stored business",
    objective: "SALES",
    campaignName: "Template campaign",
  });

  assert.equal(params.get("businessName"), "URL override");
  assert.equal(params.get("objective"), "LEADS");
  assert.equal(params.get("campaignName"), "Template campaign");
});

test("invalid stored values and non-string fields are ignored safely", () => {
  const params = new URLSearchParams("fromTemplate=1");
  applyCampaignTemplateBuilderParams(params, {
    valid: "keep this",
    nested: { campaignName: "not a string" },
    list: ["one", "two"],
    count: 3,
    blankKey: "not written",
    " ": "not written",
    empty: "",
  });

  assert.equal(params.get("valid"), "keep this");
  assert.equal(params.has("nested"), false);
  assert.equal(params.has("list"), false);
  assert.equal(params.has("count"), false);
  assert.equal(params.has(" "), false);
  assert.equal(params.get("empty"), "");
  assert.equal(applyCampaignTemplateBuilderParams(params, null), params);
  assert.equal(applyCampaignTemplateBuilderParams(params, []), params);
});

const shortLink = "?fromTemplate=1&templateId=sample&templateHandoffId=abcd";
const stored = {
  version: 1, templateId: "sample", templateName: "Sample",
  hierarchy: { campaign: {
    name: "Sample", description: "Example", objective: "LEADS",
    metaAds: { optimizationGoal: "LEAD_GENERATION", adSets: [{
      id: "s", name: "Set", description: "Set", ads: [{
        id: "a", name: "Ad", format: "SINGLE_IMAGE", headline: "Hi",
        primaryText: "Text", description: "Copy", callToAction: "SIGN_UP",
      }],
    }] },
  } },
  creativeFormats: [],
};


test("version-one handoff preserves a validated marketing playbook without breaking legacy payloads", () => {
  const marketingPlaybook = {
    schemaVersion: 1,
    verticalId: "APPAREL_FASHION",
    useCaseId: "PRODUCT_DISCOVERY",
    useCaseLabel: "Product discovery and category traffic",
    businessFit: { summary: "For apparel retailers.", productCategories: ["Casual wear"], businessModels: ["ONLINE_ONLY"], notSuitableFor: [] },
    strategy: {
      businessProblem: "Shoppers need a category page.",
      funnelStage: "DISCOVERY",
      primaryAction: "Visit the category page.",
      whyThisFits: "The search intent maps to the page.",
      whenToUse: ["The page is live."],
      whenNotToUse: ["The page is unavailable."],
      messageAngles: [{ id: "category", label: "Category", angle: "Introduce the category.", proofRequired: ["Verified category"] }],
    },
    audienceSegments: [{ id: "researchers", label: "Category researchers", intent: "Searching for a category.", rationale: "Intent matches the destination.", exclusionsToConsider: [] }],
    providerPlans: {
      googleAds: { availability: "SUPPORTED", campaignType: "SEARCH", performanceGoal: "CLICKS", destinationIntent: "Category page", prerequisites: ["Live page"], adGroups: [] },
      metaAds: { availability: "PREVIEW_ONLY", objective: "WEBSITE_TRAFFIC", optimizationGoal: "LANDING_PAGE_VIEWS", rationale: "Preview only.", destinationIntent: "Category page", prerequisites: ["Verified identity"], limitation: "Not launch-ready." },
    },
    creativePlan: { concept: "Category edit.", copyApproach: "Use verified category.", formatRecommendations: ["Search copy"], requiredAssets: ["Category imagery"], destinationIntent: "Category page" },
    setupRequirements: [{ id: "category", label: "Category", whyNeeded: "Copy accuracy.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" }],
    measurement: { primaryOutcome: "Category visits", supportingMetrics: ["CTR"], trackingRequirements: ["Configure page view tracking."] },
  };
  const withPlaybook = { ...stored, marketingPlaybook };
  const result = resolveCampaignTemplate(shortLink, () => JSON.stringify(withPlaybook));
  assert.equal(result.kind, "restored");
  assert.equal(result.marketingPlaybook?.useCaseId, "PRODUCT_DISCOVERY");
  const legacy = resolveCampaignTemplate(shortLink, () => JSON.stringify(stored));
  assert.equal(legacy.kind, "restored");
  assert.equal("marketingPlaybook" in legacy, false);
  const invalid = resolveCampaignTemplate(shortLink, () => JSON.stringify({ ...withPlaybook, marketingPlaybook: { schemaVersion: 9 } }));
  assert.equal(invalid.kind, "invalid");
});


test("version-two handoff preserves playbook governance metadata and v1 remains supported", () => {
  const marketingPlaybook = {
    schemaVersion: 2,
    version: "1.0.0",
    lifecycleStatus: "ACTIVE",
    subIndustry: "Clothing and apparel",
    supportedObjectives: ["SALES"],
    verticalId: "APPAREL_FASHION",
    useCaseId: "PRODUCT_DISCOVERY",
    useCaseLabel: "Product discovery and category traffic",
    businessFit: { summary: "For apparel retailers.", productCategories: ["Casual wear"], businessModels: ["ONLINE_ONLY"], notSuitableFor: ["No live product page"] },
    strategy: {
      businessProblem: "Shoppers need a category page.",
      funnelStage: "DISCOVERY",
      primaryAction: "Visit the category page.",
      whyThisFits: "The search intent maps to the page.",
      whenToUse: ["The page is live."],
      whenNotToUse: ["The page is unavailable."],
      messageAngles: [{ id: "category", label: "Category", angle: "Introduce the category.", proofRequired: ["Verified category"] }, { id: "range", label: "Range", angle: "Describe the range.", proofRequired: ["Current range"] }],
    },
    audienceSegments: [{ id: "researchers", label: "Category researchers", intent: "Searching for a category.", rationale: "Intent matches the destination.", exclusionsToConsider: ["Unavailable items"] }],
    providerPlans: {
      googleAds: {
        availability: "SUPPORTED",
        campaignType: "SEARCH",
        performanceGoal: "CLICKS",
        destinationIntent: "Category page",
        prerequisites: ["Live page"],
        adGroups: [{
          id: "category-discovery",
          name: "Category discovery",
          purpose: "Category search",
          rationale: "One group matches one category page.",
          keywordThemes: ["category clothing"],
          keywordThemesRecommendationOnly: true,
          negativeKeywordThemes: [],
          negativeKeywordRationale: "Review against actual search terms; none pre-applied.",
          adVariantMode: "SINGLE_AD",
        }],
      },
      metaAds: { availability: "PREVIEW_ONLY", objective: "WEBSITE_TRAFFIC", optimizationGoal: "LANDING_PAGE_VIEWS", rationale: "Preview only.", destinationIntent: "Category page", prerequisites: ["Verified identity"], limitation: "Not launch-ready." },
    },
    creativePlan: { concept: "Category edit.", copyApproach: "Use verified category.", formatRecommendations: ["Search copy"], requiredAssets: ["Category imagery"], destinationIntent: "Category page" },
    setupRequirements: [{ id: "category", label: "Category", whyNeeded: "Copy accuracy.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" }],
    measurement: { primaryOutcome: "Category visits", supportingMetrics: ["CTR"], trackingRequirements: ["Configure page view tracking."] },
  };
  const withPlaybook = { ...stored, version: 2, marketingPlaybook };
  const result = resolveCampaignTemplate(shortLink, () => JSON.stringify(withPlaybook));
  assert.equal(result.kind, "restored");
  assert.equal(result.marketingPlaybook?.schemaVersion, 2);
  assert.equal(result.marketingPlaybook?.version, "1.0.0");
  assert.equal(result.marketingPlaybook?.subIndustry, "Clothing and apparel");
  assert.deepEqual(result.marketingPlaybook?.supportedObjectives, ["SALES"]);
  const invalidV2 = resolveCampaignTemplate(shortLink, () => JSON.stringify({
    ...withPlaybook,
    marketingPlaybook: { ...marketingPlaybook, supportedObjectives: "SALES" },
  }));
  assert.equal(invalidV2.kind, "invalid");
  const legacyV1 = resolveCampaignTemplate(shortLink, () => JSON.stringify(stored));
  assert.equal(legacyV1.kind, "restored");
});


test("version-two handoff preserves metadata and rejects incomplete v2 governance", () => {
  const playbook = {
    schemaVersion: 2,
    version: "1.0.0",
    lifecycleStatus: "ACTIVE",
    subIndustry: "Apparel",
    supportedObjectives: ["SALES"],
    verticalId: "APPAREL_FASHION",
    useCaseId: "PRODUCT_DISCOVERY",
    useCaseLabel: "Product discovery",
    businessFit: { summary: "For apparel retailers.", productCategories: ["Casual wear"], businessModels: ["ONLINE_ONLY"], notSuitableFor: ["No product page"] },
    strategy: {
      businessProblem: "Shoppers need a category page.",
      funnelStage: "DISCOVERY",
      primaryAction: "Visit the page.",
      whyThisFits: "Search intent maps to the page.",
      whenToUse: ["Page is live."],
      whenNotToUse: ["Page is unavailable."],
      messageAngles: [
        { id: "category", label: "Category", angle: "Introduce the category.", proofRequired: ["Verified category"] },
        { id: "range", label: "Range", angle: "Describe the range.", proofRequired: ["Current range"] },
      ],
    },
    audienceSegments: [{ id: "researchers", label: "Researchers", intent: "Searching.", rationale: "Intent maps.", exclusionsToConsider: ["Unavailable items"] }],
    providerPlans: {
      googleAds: {
        availability: "SUPPORTED", campaignType: "SEARCH", performanceGoal: "CLICKS",
        destinationIntent: "Category page", prerequisites: ["Live page"],
        adGroups: [{
          id: "category", name: "Category intent", purpose: "Capture category intent.",
          rationale: "One group per landing page.", keywordThemes: ["clothing category"],
          keywordThemesRecommendationOnly: true, negativeKeywordThemes: [],
          negativeKeywordRationale: "Review with search term evidence.", adVariantMode: "SINGLE_AD",
        }],
      },
      metaAds: {
        availability: "PREVIEW_ONLY", objective: "WEBSITE_TRAFFIC",
        optimizationGoal: "LANDING_PAGE_VIEWS", rationale: "Preview only.",
        destinationIntent: "Category page", prerequisites: ["Identity"],
        limitation: "Not supported for live launch.",
      },
    },
    creativePlan: { concept: "Product edit.", copyApproach: "Verified copy.", formatRecommendations: ["Search"], requiredAssets: ["Product image"], destinationIntent: "Category page" },
    setupRequirements: [{ id: "category", label: "Category", whyNeeded: "Copy accuracy.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" }],
    measurement: { primaryOutcome: "Visits", supportingMetrics: ["CTR"], trackingRequirements: ["Page view"] },
  };
  const payload = { ...stored, marketingPlaybook: playbook };
  const restored = resolveCampaignTemplate(shortLink, () => JSON.stringify(payload));
  assert.equal(restored.kind, "restored");
  assert.equal(restored.marketingPlaybook?.schemaVersion, 2);
  assert.equal(restored.marketingPlaybook?.version, "1.0.0");
  assert.equal(restored.marketingPlaybook?.subIndustry, "Apparel");
  assert.deepEqual(restored.marketingPlaybook?.supportedObjectives, ["SALES"]);

  const invalid = resolveCampaignTemplate(shortLink, () => JSON.stringify({
    ...payload,
    marketingPlaybook: { ...playbook, supportedObjectives: undefined },
  }));
  const invalidV2Envelope = resolveCampaignTemplate(shortLink, () => JSON.stringify({
    ...stored,
    version: 2,
    marketingPlaybook: { ...playbook, schemaVersion: 1 },
  }));
  assert.equal(invalidV2Envelope.kind, "invalid");
  assert.equal(invalid.kind, "invalid");

  const legacyV1 = resolveCampaignTemplate(shortLink, () => JSON.stringify(stored));
  assert.equal(legacyV1.kind, "restored");
});

test("v1 handoff is read once and supports omitted optional fields", () => {
  const calls = [];
  const result = resolveCampaignTemplate(shortLink, key => {
    calls.push(key);
    return JSON.stringify(stored);
  });
  assert.deepEqual(calls, ["adsyntra:campaign-template-handoff:abcd"]);
  assert.equal(result.kind, "restored");
  assert.equal(result.params.get("objective"), "LEADS");
  assert.equal(result.params.has("providers"), false);
  assert.equal(result.personalization, null);
});

test("URL overrides survive without writing to the original URL or session", () => {
  const url = new URL("https://example.test/" + shortLink + "&businessName=Override");
  const original = url.href;
  const session = JSON.stringify({ ...stored, builderParams: { businessName: "Stored", websiteUrl: "test" } });
  const result = resolveCampaignTemplate(url.search, () => session);
  assert.equal(url.href, original);
  assert.equal(result.params.get("businessName"), "Override");
  assert.equal(result.params.get("websiteUrl"), "test");
});

test("invalid short links fail before prefill even without a creative prompt", () => {
  const bad = [null, "{", "null", ...[
    { templateId: "wrong" }, { version: 2 }, { hierarchy: {} },
    { hierarchy: { campaign: { ...stored.hierarchy.campaign, metaAds: { optimizationGoal: "x", adSets: [] } } } },
  ].map(change => JSON.stringify({ ...stored, ...change }))];
  for (const raw of bad) {
    const result = resolveCampaignTemplate(shortLink, () => raw);
    assert.equal(result.kind, "invalid");
    assert.ok(result.message);
    assert.equal("params" in result, false);
  }
  assert.equal(resolveCampaignTemplate(shortLink, () => { throw new Error("Denied"); }).kind, "invalid");
  assert.equal(resolveCampaignTemplate(shortLink.replace("abcd", ""), () => null).kind, "invalid");
});


test("v1 envelopes from the transition release still restore schema-v2 playbooks", () => {
  const legacyTransitionPayload = {
    ...stored,
    version: 1,
    marketingPlaybook: {
      schemaVersion: 2,
      version: "1.0.0",
      lifecycleStatus: "ACTIVE",
      subIndustry: "Apparel",
      supportedObjectives: ["SALES"],
      verticalId: "APPAREL_FASHION",
      useCaseId: "PRODUCT_DISCOVERY",
      useCaseLabel: "Product discovery",
      businessFit: { summary: "Apparel retailers.", productCategories: ["Casual wear"], businessModels: ["ONLINE_ONLY"], notSuitableFor: ["No live page"] },
      strategy: {
        businessProblem: "People need a category page.",
        funnelStage: "DISCOVERY",
        primaryAction: "Visit the page.",
        whyThisFits: "Search intent maps to the category page.",
        whenToUse: ["The page is live."],
        whenNotToUse: ["The page is unavailable."],
        messageAngles: [{ id: "category", label: "Category", angle: "Describe the category.", proofRequired: ["Verified range"] }],
      },
      audienceSegments: [{ id: "researchers", label: "Researchers", intent: "Searching for a category.", rationale: "Intent maps.", exclusionsToConsider: [] }],
      providerPlans: { metaAds: { availability: "PREVIEW_ONLY", objective: "WEBSITE_TRAFFIC", optimizationGoal: "LANDING_PAGE_VIEWS", rationale: "Preview only.", destinationIntent: "Category page", prerequisites: ["Identity"], limitation: "Not launch-ready." } },
      creativePlan: { concept: "Category imagery.", copyApproach: "Verified details.", formatRecommendations: ["Search copy"], requiredAssets: ["Product images"], destinationIntent: "Category page" },
      setupRequirements: [{ id: "page", label: "Category page", whyNeeded: "Destination accuracy.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" }],
      measurement: { primaryOutcome: "Relevant visits.", supportingMetrics: ["CTR"], trackingRequirements: ["Verify page-view tracking."] },
    },
  };
  const result = resolveCampaignTemplate(shortLink, () => JSON.stringify(legacyTransitionPayload));
  assert.equal(result.kind, "restored");
  assert.equal(result.marketingPlaybook?.schemaVersion, 2);
});
test("manual and legacy links need no storage access", () => {
  const read = () => assert.fail("unexpected read");
  assert.equal(resolveCampaignTemplate("", read).kind, "manual");
  const legacy = resolveCampaignTemplate("?fromTemplate=1&objective=SALES&creativeFormats=bad", read);
  assert.equal(legacy.kind, "legacy");
  assert.deepEqual(legacy.creativeFormats, []);
  assert.equal(legacy.params.get("objective"), "SALES");
});

test("only authenticated onboarding AI draft handoffs suppress AI asset generation", () => {
  const urlMarkedStart = resolveCampaignTemplate(
    "?fromTemplate=1&campaignOrigin=onboarding-ai-draft",
    () => null,
  );
  const onboardingDraft = {
    kind: "legacy",
    params: new URLSearchParams("fromTemplate=1"),
    creativeFormats: [],
    onboardingAiDraft: true,
  };
  const ordinaryTemplate = resolveCampaignTemplate(
    "?fromTemplate=1&templateId=local-service-leads",
    () => null,
  );
  const manualCampaign = resolveCampaignTemplate("", () => null);

  assert.equal(isOnboardingAiDraftStart(onboardingDraft), true);
  assert.equal(isOnboardingAiDraftStart(urlMarkedStart), false);
  assert.equal(isOnboardingAiDraftStart(ordinaryTemplate), false);
  assert.equal(isOnboardingAiDraftStart(manualCampaign), false);
});


test("Search keyword requirements survive the handoff only as advertiser-review recommendations", () => {
  const keywordRequirement = {
    id: "sample-keywords",
    kind: "KEYWORDS",
    positiveThemes: ["category clothing", "shop [product type]"],
    negativeThemes: [],
    matchTypeOptions: ["BROAD", "PHRASE", "EXACT"],
    suggestedMatchType: "PHRASE",
    recommendationOnly: true,
    requiresAdvertiserReview: true,
    rationale: "The terms map to one verified category page.",
  };
  const googleSearchPayload = {
    ...stored,
    hierarchy: {
      campaign: {
        ...stored.hierarchy.campaign,
        googleAds: {
          campaignType: "SEARCH",
          performanceGoal: "CLICKS",
          adGroups: [{
            id: "search-group",
            name: "Category intent",
            description: "One group for one category page.",
            targetingSuggestions: {
              audiencePersonas: [{ interestThemes: ["consumer products"] }],
              location: { values: [] },
              demographics: { ageRanges: [], genders: [] },
              placements: ["GOOGLE_SEARCH_NETWORK"],
            },
            keywordRequirements: [keywordRequirement],
            ads: [{
              id: "search-ad",
              name: "Search ad",
              format: "RESPONSIVE_SEARCH_AD",
              headlines: ["Explore products"],
              descriptions: ["Review current product details."],
            }],
          }],
        },
      },
    },
  };
  const valid = resolveCampaignTemplate(shortLink, () => JSON.stringify(googleSearchPayload));
  assert.equal(valid.kind, "restored");
  assert.deepEqual(
    valid.hierarchy.campaign.googleAds.adGroups[0].keywordRequirements[0].positiveThemes,
    keywordRequirement.positiveThemes,
  );

  const unsafe = {
    ...googleSearchPayload,
    hierarchy: {
      ...googleSearchPayload.hierarchy,
      campaign: {
        ...googleSearchPayload.hierarchy.campaign,
        googleAds: {
          ...googleSearchPayload.hierarchy.campaign.googleAds,
          adGroups: googleSearchPayload.hierarchy.campaign.googleAds.adGroups.map(group => ({
            ...group,
            keywordRequirements: [{ ...keywordRequirement, recommendationOnly: false }],
          })),
        },
      },
    },
  };
  assert.equal(resolveCampaignTemplate(shortLink, () => JSON.stringify(unsafe)).kind, "invalid");
});

test("Performance Max search themes remain distinct from keyword targeting in handoff", () => {
  const assetGroup = {
    id: "pmax-assets",
    name: "Primary assets",
    headlines: ["Explore products"],
    longHeadlines: ["Explore the current product category"],
    descriptions: ["Review current product information."],
    businessName: "Business",
    searchThemes: ["category clothing", "shop [product type]"],
    searchThemesRecommendationOnly: true,
    targetingSuggestions: {
      audiencePersonas: [{ interestThemes: ["consumer products"] }],
      location: { values: [] },
      demographics: { ageRanges: [], genders: [] },
      placements: ["GOOGLE_AUTOMATED_INVENTORY"],
    },
    mediaRequirements: [],
  };
  const pmaxPayload = {
    ...stored,
    hierarchy: {
      campaign: {
        ...stored.hierarchy.campaign,
        googleAds: {
          campaignType: "PERFORMANCE_MAX",
          performanceGoal: "CONVERSION_VALUE",
          adGroups: [],
          assetGroups: [assetGroup],
        },
      },
    },
  };
  assert.equal(resolveCampaignTemplate(shortLink, () => JSON.stringify(pmaxPayload)).kind, "restored");
  const missingReviewFlag = {
    ...pmaxPayload,
    hierarchy: {
      ...pmaxPayload.hierarchy,
      campaign: {
        ...pmaxPayload.hierarchy.campaign,
        googleAds: {
          ...pmaxPayload.hierarchy.campaign.googleAds,
          assetGroups: [{ ...assetGroup, searchThemesRecommendationOnly: undefined }],
        },
      },
    },
  };
  assert.equal(resolveCampaignTemplate(shortLink, () => JSON.stringify(missingReviewFlag)).kind, "invalid");
});

test("handoff preserves businessModel and explicit locationOverride without converting service areas into location suggestions", () => {
  const sampleTemplate = {
    id: "sample-handoff-preserve",
    name: "Sample template",
    description: "Template description",
    industry: "SAAS",
    objective: "LEADS",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: [],
    googleHeadlines: ["Headline 1", "Headline 2", "Headline 3"],
    googleDescriptions: ["Description 1", "Description 2"],
    metaPrimaryText: "Primary",
    metaHeadline: "Headline",
    metaDescription: "Description",
    creative: {
      format: "SINGLE_IMAGE",
      formatLabel: "Single image",
      aspectRatio: "4:5",
      googleAspectRatio: "1.91:1",
      style: "Minimal product focus",
      layout: "SOFTWARE_WORKFLOW",
      visualDirection: "Show workflow.",
      overlayHeadline: "Headline",
      overlaySupport: "Support",
      cta: "Learn more",
      metaCallToAction: "LEARN_MORE",
      backgroundColor: "#eee",
      accentColor: "#555",
      textColor: "#111",
      imagePrompt: "Prompt",
    },
    hierarchy: stored.hierarchy,
  };
  const withProfileOnly = prepareTemplateHandoff(
    sampleTemplate,
    {
      profile: {
        businessName: "Local Gym",
        businessModel: "physical storefront",
        location: "Austin, Texas",
        serviceAreas: ["Austin"],
      },
      campaign: {},
    },
    { businessName: "Local Gym", businessDescription: "Local gym in Austin", websiteUrl: "" },
    {
      personalizeCampaignTemplateStrings: value => value,
      personalizeCampaignTemplateCopy: value => value,
      personalizeCampaignTemplateHierarchy: value => value,
    },
  );
  assert.equal(withProfileOnly.handoffPayload.builderParams?.businessModel, "physical storefront");
  assert.equal(withProfileOnly.handoffPayload.builderParams?.businessDescription, "Local gym in Austin");
  assert.equal(withProfileOnly.handoffPayload.builderParams?.googleLocationSuggestions, undefined);

  const withOverride = prepareTemplateHandoff(
    sampleTemplate,
    {
      profile: { businessName: "Local Gym", businessModel: "physical storefront" },
      campaign: { locationOverride: "Round Rock, TX" },
    },
    { businessName: "Local Gym", businessDescription: "Local gym in Austin", websiteUrl: "" },
    {
      personalizeCampaignTemplateStrings: value => value,
      personalizeCampaignTemplateCopy: value => value,
      personalizeCampaignTemplateHierarchy: value => value,
    },
  );
  assert.equal(withOverride.handoffPayload.builderParams?.googleLocationSuggestions, "Round Rock, TX");
});
