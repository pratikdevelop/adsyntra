import assert from "node:assert/strict";
import test from "node:test";

import { applyCampaignTemplateBuilderParams } from "./campaign-template-handoff.ts";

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
