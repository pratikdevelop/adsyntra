import assert from "node:assert/strict";
import test from "node:test";

import { applyCampaignTemplateBuilderParams, resolveCampaignTemplate } from "./campaign-template-handoff.ts";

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
  const withPlaybook = { ...stored, marketingPlaybook };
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

test("manual and legacy links need no storage access", () => {
  const read = () => assert.fail("unexpected read");
  assert.equal(resolveCampaignTemplate("", read).kind, "manual");
  const legacy = resolveCampaignTemplate("?fromTemplate=1&objective=SALES&creativeFormats=bad", read);
  assert.equal(legacy.kind, "legacy");
  assert.deepEqual(legacy.creativeFormats, []);
  assert.equal(legacy.params.get("objective"), "SALES");
});
