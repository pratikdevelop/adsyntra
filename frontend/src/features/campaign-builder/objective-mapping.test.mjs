import assert from "node:assert/strict";
import test from "node:test";
import {
  inspectSharedObjectiveSupport,
  isSharedBusinessObjective,
  mapSharedBusinessObjective,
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
    capability("googleAds", ["SALES", "LEAD"]),
    "LEADS",
  );
  assert.equal(result.supported, true);
  assert.equal(result.providerObjective, "LEAD");
  assert.equal(result.reason, null);
});
