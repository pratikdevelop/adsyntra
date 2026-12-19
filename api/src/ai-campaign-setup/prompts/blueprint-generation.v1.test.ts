import assert from "node:assert/strict";
import test from "node:test";

import {
  AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1,
  AI_CAMPAIGN_SETUP_PROMPT_VERSION,
} from "./blueprint-generation.v1.js";
import { AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA } from "../ai-campaign-setup.schema.js";

test("blueprint prompt explicitly requires every schema section and both provider recommendations", () => {
  assert.equal(AI_CAMPAIGN_SETUP_PROMPT_VERSION, "1.3.0");
  for (const key of [
    "schemaVersion",
    "status",
    "businessProfile",
    "research",
    "strategy",
    "targeting",
    "messaging",
    "campaignDefaults",
    "providerRecommendations",
    "review",
  ]) {
    assert.ok(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1.includes(key), `Missing prompt contract key: ${key}`);
  }
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /UNKNOWN, null, false and empty arrays/);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /single image, single video, carousel and catalog/);
});

test("Google campaign type schema includes Display and keeps unknown/not-recommended explicit", () => {
  const googleTypeSchema = AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA.properties?.providerRecommendations;
  assert.ok(googleTypeSchema && typeof googleTypeSchema === "object");
  const google = (googleTypeSchema as { properties?: Record<string, { properties?: Record<string, { enum?: string[] }> }> }).properties?.googleAds;
  assert.ok(google?.properties?.campaignType?.enum?.includes("DISPLAY"));
  assert.ok(google?.properties?.campaignType?.enum?.includes("UNKNOWN"));
  assert.ok(google?.properties?.campaignType?.enum?.includes("NOT_RECOMMENDED"));
});
