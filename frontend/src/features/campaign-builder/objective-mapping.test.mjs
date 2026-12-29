import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  inspectSharedObjectiveSupport,
  isSharedBusinessObjective,
  mapSharedBusinessObjective,
  mapSharedGoogleMarketingObjective,
} from "./objective-mapping.ts";

const implemented = { status: "IMPLEMENTED_IN_SOURCE", summary: "Implemented." };

function capability(provider, objectiveValues) {
  return {
    id: provider + ".search",
    provider,
    label: provider === "googleAds" ? "Google Search" : "Meta Campaign",
    builderCampaignType: provider === "googleAds" ? "SEARCH" : "CAMPAIGN",
    providerCampaignType: provider === "googleAds" ? "SEARCH" : "CAMPAIGN",
    providerCampaignTypeKind: "NATIVE",
    hierarchy: [],
    apiVersion: "test",
    operations: { create: implemented },
    features: {},
    options: provider === "googleAds"
      ? { businessObjectives: objectiveValues.map((value) => ({ value, label: value })) }
      : { providerObjectives: objectiveValues.map((value) => ({ value, label: value })) },
  };
}

test("maps the shared objective to separate Google and Meta provider objectives", () => {
  assert.equal(mapSharedBusinessObjective("googleAds", "ENGAGEMENT"), "CONSIDERATION");
  assert.equal(mapSharedBusinessObjective("metaAds", "ENGAGEMENT"), "OUTCOME_ENGAGEMENT");
  assert.equal(mapSharedBusinessObjective("googleAds", "LEADS"), "LEADS");
  assert.equal(mapSharedBusinessObjective("metaAds", "LEADS"), "OUTCOME_LEADS");
});

test("keeps Google capability objective values separate from the Builder marketing-intent enum", () => {
  assert.equal(mapSharedBusinessObjective("googleAds", "LEADS"), "LEADS");
  assert.equal(mapSharedGoogleMarketingObjective("LEADS"), "LEAD");
  assert.equal(mapSharedBusinessObjective("googleAds", "ENGAGEMENT"), "CONSIDERATION");
  assert.equal(mapSharedGoogleMarketingObjective("ENGAGEMENT"), "CONSIDERATION");
});

test("rejects unknown shared objective values", () => {
  assert.equal(isSharedBusinessObjective("SALES"), true);
  assert.equal(isSharedBusinessObjective("LOCAL_STORE_VISITS"), false);
});

test("reports unsupported provider objective mapping with an explicit reason", () => {
  const result = inspectSharedObjectiveSupport(
    capability("metaAds", ["OUTCOME_SALES", "OUTCOME_LEADS"]),
    "ENGAGEMENT",
  );
  assert.equal(result.supported, false);
  assert.equal(result.providerObjective, "OUTCOME_ENGAGEMENT");
  assert.match(result.reason, /not supported by Meta Campaign/);
});

test("accepts only an exact objective present in the selected provider capability", () => {
  const result = inspectSharedObjectiveSupport(
    capability("googleAds", ["SALES", "LEADS"]),
    "LEADS",
  );
  assert.equal(result.supported, true);
  assert.equal(result.providerObjective, "LEADS");
  assert.equal(result.reason, null);
});

test("Campaign Builder keeps the AI objective suggestion review-first and shows provider mappings", () => {
  const source = readFileSync(new URL("../../app/dashboard/campaigns/new/page.tsx", import.meta.url), "utf8");
  assert.match(source, /AI business objective recommendation/);
  assert.match(source, /Review AI suggestion/);
  assert.match(source, /prepareBusinessObjectivePatch\(aiObjectiveSuggestion\)/);
  assert.match(source, /taskId: "campaign-setup\.blueprint-generation"/);
  assert.match(source, /Provider-specific mapping from the shared business goal/);
  assert.match(source, /Google’s marketing-objective preset will be mapped after you review and apply the AI business-objective suggestion above/);
  assert.match(source, /explicitlyApproved: true/);
  assert.match(source, /const blocked = candidates\.filter/);
  assert.match(source, /No alternate objective will be selected automatically/);
  assert.match(source, /objectiveProviderScopes: selectedPlatforms\.map/);
  assert.match(source, /The selected provider or account changed after this objective was applied/);
  assert.match(source, /choose a campaign type\/objective supported by each selected provider/);
  assert.match(source, /markSharedBuilderFieldEdited\("campaign\.objective"\)/);
});
