import assert from "node:assert/strict";
import test from "node:test";
import { CAMPAIGN_STARTER_TEMPLATES } from "../../../../api/src/campaign-templates/campaign-template.catalog.ts";
import * as personalizers from "./campaign-template-personalization.ts";
import { prepareTemplateHandoff, resolveCampaignTemplate } from "./campaign-template-handoff.ts";
import { readPersonalizationProvenanceRows } from "./campaign-template-personalization-provenance.ts";

const item = CAMPAIGN_STARTER_TEMPLATES.find((entry) => entry.lifecycleStatus === "ACTIVE");
const business = { businessName: "Acme", businessDescription: "Handmade wallets", websiteUrl: "" };

function roundTrip(personalization) {
  const { handoffPayload, handoffStorageKey, url } = prepareTemplateHandoff(item, personalization, business, personalizers);
  const { search } = new URL(url, "https://example.test");
  return resolveCampaignTemplate(search, (key) => (key === handoffStorageKey ? JSON.stringify(handoffPayload) : null));
}

test("AI provenance survives the template handoff into the builder start", () => {
  const provenance = {
    productOrService: { status: "WEBSITE_EVIDENCE", sources: [{ title: "Home", url: "https://acme.example/" }] },
    offer: { status: "CONFIRMATION_REQUIRED", sources: [{ title: "Home" }] },
  };
  const start = roundTrip({ campaign: { productOrService: "Handmade wallets", offer: "Free shipping" }, provenance });
  assert.equal(start.kind, "restored");
  assert.deepEqual(start.personalization.provenance, provenance);
});

test("handoffs created without AI provenance still restore normally", () => {
  const start = roundTrip({ campaign: { productOrService: "Wallets" } });
  assert.equal(start.kind, "restored");
  assert.equal(start.personalization.provenance, undefined);
  assert.deepEqual(readPersonalizationProvenanceRows(start.personalization), []);
});

test("provenance rows show only fields with a value and a known status, and ignore malformed data", () => {
  const rows = readPersonalizationProvenanceRows({
    campaign: { productOrService: "Wallets", targetCustomer: "", workflow: "Order online", offer: "Free shipping" },
    provenance: {
      productOrService: { status: "WEBSITE_EVIDENCE", sources: [{ title: "A" }, { title: "B" }, { title: "C" }, { title: "D" }, 7] },
      targetCustomer: { status: "AI_HYPOTHESIS", sources: [] }, // empty value: hidden
      workflow: { status: "NOT_A_STATUS", sources: [] },        // unknown status: hidden
      offer: "garbage",                                          // malformed entry: hidden
      differentiator: { status: "WEBSITE_EVIDENCE", sources: [] }, // no value: hidden
    },
  });
  assert.deepEqual(rows.map((row) => row.field), ["productOrService"]);
  assert.deepEqual(rows[0].sourceTitles, ["A", "B", "C"]);
  assert.deepEqual(readPersonalizationProvenanceRows(null), []);
  assert.deepEqual(readPersonalizationProvenanceRows({ provenance: [] }), []);
});

test("values the user rewrote are labelled as the user's own input", () => {
  const rows = readPersonalizationProvenanceRows({
    campaign: { differentiator: "My own wording" },
    provenance: { differentiator: { status: "USER_INPUT", sources: [] } },
  });
  assert.equal(rows[0].status, "USER_INPUT");
});
