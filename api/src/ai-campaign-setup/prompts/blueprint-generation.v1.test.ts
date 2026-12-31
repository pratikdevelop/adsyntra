import assert from "node:assert/strict";
import test from "node:test";

import {
  AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1,
  AI_CAMPAIGN_SETUP_PROMPT_VERSION,
} from "./blueprint-generation.v1.js";
import {
  AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA,
  toGroqStrictJsonSchema,
} from "../ai-campaign-setup.schema.js";

test("blueprint prompt explicitly requires every schema section and both provider recommendations", () => {
  assert.equal(AI_CAMPAIGN_SETUP_PROMPT_VERSION, "2.2.0");
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /online storefront\/product catalogue.*Recommend LEADS/is);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /Do not infer Sales from “e-commerce” or a retail industry label alone/i);
  for (const key of [
    "schemaVersion",
    "status",
    "businessProfile",
    "research",
    "strategy",
    "targeting",
    "messaging",
    "planningForecast",
    "campaignDefaults",
    "providerRecommendations",
    "review",
  ]) {
    assert.ok(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1.includes(key), `Missing prompt contract key: ${key}`);
  }
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /UNKNOWN, null, false and empty arrays/);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /single image, single video, carousel and catalog/);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /up to 3 concrete, high-intent search query phrases/i);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /Google Ads may use DIRECTIONAL planning estimates only for DISPLAY, PERFORMANCE_MAX and DEMAND_GEN/i);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /Keep longHeadlines empty for Search, App campaigns, Meta, and the current Demand Gen Multi-asset\/Carousel builder/i);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /separate AI-generated planning scenario/i);
  assert.equal((AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA.properties?.schemaVersion as { enum?: string[] }).enum?.[0], "1.2.0");
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /operational serviceAreas may be used only as candidate includedLocations/i);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /primaryGoalRationale and cite only trusted evidence record IDs in primaryGoalEvidenceIds/i);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /recommend the best-supported primary business objective/i);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /Google Ads SALES→SALES, LEADS→LEADS, WEBSITE_TRAFFIC→WEBSITE_TRAFFIC/i);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /Meta SALES→OUTCOME_SALES, LEADS→OUTCOME_LEADS/i);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /Never return a provider objective that contradicts the shared primary goal/i);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /Google optimizationIntent must also fit the shared business outcome/i);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /set primaryGoalEvidenceIds to an empty array/);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /Page Instant Form Leads uses LEAD_GENERATION/i);
  assert.match(AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1, /ISO 639-1 codes only when the language is explicitly stated/i);
});

test("Google campaign type schema includes Display and keeps unknown/not-recommended explicit", () => {
  const googleTypeSchema = AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA.properties?.providerRecommendations;
  assert.ok(googleTypeSchema && typeof googleTypeSchema === "object");
  const google = (googleTypeSchema as { properties?: Record<string, { properties?: Record<string, { enum?: string[] }> }> }).properties?.googleAds;
  assert.ok(google?.properties?.campaignType?.enum?.includes("DISPLAY"));
  assert.ok(google?.properties?.campaignType?.enum?.includes("UNKNOWN"));
  assert.ok(google?.properties?.campaignType?.enum?.includes("NOT_RECOMMENDED"));
});


test("Groq strict schema requires every blueprint property and disallows additional properties", () => {
  const strictSchema = toGroqStrictJsonSchema(AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA) as {
    required?: string[];
    properties?: Record<string, {
      required?: string[];
      properties?: Record<string, unknown>;
      additionalProperties?: boolean;
      anyOf?: Array<{ type?: string }>;
    }>;
    additionalProperties?: boolean;
  };
  assert.deepEqual(strictSchema.required, [
    "schemaVersion", "status", "businessProfile", "research", "strategy",
    "targeting", "messaging", "planningForecast", "campaignDefaults", "providerRecommendations", "review",
  ]);
  assert.equal(strictSchema.additionalProperties, false);
  const businessProfile = strictSchema.properties?.businessProfile;
  assert.deepEqual(businessProfile?.required, Object.keys(businessProfile?.properties ?? {}));
  assert.equal(businessProfile?.additionalProperties, false);
  const websiteUrl = businessProfile?.properties?.websiteUrl as { anyOf?: Array<{ type?: string }> };
  assert.deepEqual(websiteUrl.anyOf?.map((entry) => entry.type), ["string", "null"]);
});
