import assert from "node:assert/strict";
import test from "node:test";
import { CAMPAIGN_STARTER_TEMPLATES as allStarters } from "../../../../api/src/campaign-templates/campaign-template.catalog.ts";
const starters = allStarters.filter(item => item.lifecycleStatus === "ACTIVE");
import * as personalizers from "../campaign-template-picker/campaign-template-personalization.ts";
import { prepareTemplateHandoff, resolveCampaignTemplate } from "../campaign-template-picker/campaign-template-handoff.ts";
import { alternativeStarters, selectTemplatePlatforms, templatePrefill } from "./template-platform-selection.ts";

const google = "googleAds";
const meta = "metaAds";
const ready = { connected: true, selectedAccountId: "mock" };
const absent = { connected: false, selectedAccountId: null };
function connections(available) {
  return {
    googleAds: available.includes(google) ? ready : absent,
    metaAds: available.includes(meta) ? ready : absent,
  };
}

function restore(item, extra = "", builderParams = { providers: item.providers.join(",") }) {
  const search = `?fromTemplate=1&templateId=${item.id}&templateHandoffId=fixture${extra}`;
  return resolveCampaignTemplate(search, key => {
    assert.equal(key, "adsyntra:campaign-template-handoff:fixture");
    return JSON.stringify({
      version: 1, templateId: item.id, templateName: item.name,
      hierarchy: item.hierarchy, creativeFormats: [], builderParams,
    });
  });
}

test("23 active catalog starters × 4 account states select only supported, available providers", () => {
  assert.equal(starters.length, 23);
  const mismatches = [];
  for (const item of starters) {
    const { handoffPayload, handoffStorageKey, url } = prepareTemplateHandoff(item, {
      profile: { businessName: "Example" }, campaign: { locationOverride: "Mumbai" },
    }, { businessName: "Example", businessDescription: "Example campaign description", websiteUrl: "" }, personalizers);
    const { search, searchParams } = new URL(url, "https://example.test");
    assert.deepEqual([...searchParams.keys()], ["fromTemplate", "templateId", "templateHandoffId"]);
    const start = resolveCampaignTemplate(search, key =>
      key === handoffStorageKey ? JSON.stringify(handoffPayload) : null);
    assert.equal(start.kind, "restored");
    const { googleAds, metaAds } = start.hierarchy.campaign;
    for (const group of [...(googleAds?.adGroups ?? []), ...(googleAds?.assetGroups ?? []), ...(metaAds?.adSets ?? [])]) {
      assert.equal(group.targetingSuggestions.recommendationOnly, true);
      assert.deepEqual(group.targetingSuggestions.location.values, ["Mumbai"]);
    }
    for (const available of [[google], [meta], [google, meta], []]) {
      const { selected } = selectTemplatePlatforms(start, connections(available));
      const expected = item.providers.filter(provider => available.includes(provider));
      if (selected.join() !== expected.join()) mismatches.push([item.id, available, expected, selected]);
    }
  }
  assert.deepEqual(mismatches, []);
});

const legacyDual = allStarters.find(item => item.id === "general-lead-enquiries");
const pmax = allStarters.find(item => item.id === "general-performance-max-sales");
const dual = legacyDual;
const both = connections([google, meta]);

test("URL, stored list and hierarchy take precedence in order", () => {
  const result = selectTemplatePlatforms(restore(dual, "&providers=metaAds,%20metaAds,unknown", { providers: google }), both);
  assert.deepEqual(result.selected, [meta]);
  assert.deepEqual(result.unsupported, ["unknown"]);
  assert.deepEqual(selectTemplatePlatforms(restore(dual, "", { providers: google }), both).selected, [google]);
  assert.deepEqual(selectTemplatePlatforms(restore(pmax, "", {}), both).selected, [google]);
  assert.deepEqual(selectTemplatePlatforms(restore(dual, "&providers=metaAds&providers=googleAds"), both).selected, [google, meta]);
});

test("disjoint, empty and malformed restrictions never expand to every connection", () => {
  for (const providers of ["", " , ", "unknown", meta, 2, [google]]) {
    assert.deepEqual(selectTemplatePlatforms(restore(pmax, "", { providers }), both).selected, []);
  }
  assert.deepEqual(selectTemplatePlatforms(restore(pmax, "&providers="), both).selected, []);
  assert.deepEqual(selectTemplatePlatforms(restore(pmax, "&providers=metaAds"), both).unsupported, [meta]);
  assert.deepEqual(selectTemplatePlatforms(resolveCampaignTemplate("?fromTemplate=1&templateHandoffId=x", () => null), both).selected, []);
});

test("manual and legacy defaults keep available accounts unless explicitly restricted", () => {
  for (const search of ["", "?fromTemplate=1&templateId=old"]) {
    const start = resolveCampaignTemplate(search, () => null);
    assert.deepEqual(selectTemplatePlatforms(start, both).selected, [google, meta]);
  }
  const restricted = resolveCampaignTemplate("?fromTemplate=1&providers=googleAds", () => null);
  assert.deepEqual(selectTemplatePlatforms(restricted, both).selected, [google]);
});

test("connection requires both a connection and selected account ID", () => {
  const result = selectTemplatePlatforms(restore(dual), {
    googleAds: { ...ready, connected: false }, metaAds: { ...ready, selectedAccountId: null },
  });
  assert.deepEqual(result.selected, []);
  assert.deepEqual(result.missing, [google, meta]);
  assert.deepEqual(selectTemplatePlatforms(restore(dual), connections([meta])).missing, [google]);
});

test("explicit manual additions and removals win through refreshes", () => {
  const start = restore(pmax);
  assert.deepEqual(selectTemplatePlatforms(start, both, [meta]).selected, [meta]);
  const afterRemoval = selectTemplatePlatforms(start, connections([google]), [meta]).selected;
  assert.deepEqual(afterRemoval, []);
  assert.deepEqual(selectTemplatePlatforms(start, both, afterRemoval).selected, []);
  assert.deepEqual(selectTemplatePlatforms(restore(dual), both, [google]).selected, [google]);
});

test("alternatives preserve catalog order, exclude the current starter and match available accounts", () => {
  for (const item of starters) {
    for (const available of [[google], [meta], []]) {
      const results = alternativeStarters(starters, item.id, available);
      const expected = starters.filter(other => other.id !== item.id &&
        other.providers.some(provider => available.includes(provider))).slice(0, 2);
      assert.equal(results.length, expected.length);
      assert.deepEqual(results, expected);
    }
  }
});

test("flat copy and provider settings cannot leak into an added manual branch", () => {
  const values = {
    businessName: "Example", websiteUrl: "https://example.test", googleHeadlines: "[Offer]",
    googleCampaignType: "DEMAND_GEN", googleDemandGenFormat: "CAROUSEL",
    googleDemandGenLandscapeImageResources: "customers/123/assets/1",
    googleDemandGenSquareImageResources: "customers/123/assets/2",
    googleDemandGenLogoResources: "customers/123/assets/3",
    googleDemandGenVideoResources: "customers/123/assets/4",
    googleDemandGenCarouselCardResources: "customers/123/assets/5\ncustomers/123/assets/6",
    googleDemandGenCarouselHeadline: "Carousel headline",
    googleDemandGenCarouselDescription: "Carousel description",
    metaPrimaryText: "Original", metaOptimizationGoal: "LEAD_GENERATION",
  };
  const googleOnly = templatePrefill(restore(pmax, "", values));
  const metaOnly = templatePrefill(restore(allStarters.find(item => item.id === "general-app-promotion"), "", values));
  const manual = templatePrefill(resolveCampaignTemplate("", () => null));
  for (const key of Object.keys(manual)) {
    if (key.startsWith("meta")) assert.equal(googleOnly[key], manual[key], key);
    if (key.startsWith("google")) assert.equal(metaOnly[key], manual[key], key);
  }
  assert.equal(googleOnly.businessName, "Example");
  assert.equal(googleOnly.googleHeadlines, "[Offer]");
  assert.equal(googleOnly.googleDemandGenFormat, "CAROUSEL");
  assert.deepEqual(googleOnly.googleDemandGenLandscapeImageResources, ["customers/123/assets/1"]);
  assert.deepEqual(googleOnly.googleDemandGenSquareImageResources, ["customers/123/assets/2"]);
  assert.deepEqual(googleOnly.googleDemandGenLogoResources, ["customers/123/assets/3"]);
  assert.deepEqual(googleOnly.googleDemandGenVideoResources, ["customers/123/assets/4"]);
  assert.deepEqual(googleOnly.googleDemandGenCarouselCardResources, ["customers/123/assets/5", "customers/123/assets/6"]);
  assert.equal(googleOnly.googleDemandGenCarouselHeadline, "Carousel headline");
  assert.equal(googleOnly.googleDemandGenCarouselDescription, "Carousel description");
  assert.equal(metaOnly.googleDemandGenFormat, manual.googleDemandGenFormat);
  assert.deepEqual(metaOnly.googleDemandGenLandscapeImageResources, []);
  assert.deepEqual(metaOnly.googleDemandGenSquareImageResources, []);
  assert.deepEqual(metaOnly.googleDemandGenLogoResources, []);
  assert.deepEqual(metaOnly.googleDemandGenVideoResources, []);
  assert.deepEqual(metaOnly.googleDemandGenCarouselCardResources, []);
  assert.equal(metaOnly.googleDemandGenCarouselHeadline, "");
  assert.equal(metaOnly.googleDemandGenCarouselDescription, "");
  assert.equal(metaOnly.metaPrimaryText, "Original");
  assert.equal(metaOnly.websiteUrl, values.websiteUrl);
  assert.equal(metaOnly.metaDestinationType, "APP");
  assert.equal(googleOnly.pmax.targetingSuggestions.recommendationOnly, true);
  assert.equal(googleOnly.pmax.businessName, "[Brand Name]");
});
