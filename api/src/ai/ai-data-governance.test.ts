import assert from "node:assert/strict";
import test from "node:test";
import {
  EXTERNAL_AI_TASK_DATA_CONTRACTS,
  listAiTaskDefinitions,
} from "./ai-task-registry.js";
import {
  AiInputPolicyViolation,
  AiOutputPolicyViolation,
  assertAiTaskInputCompliant,
  assertAiTaskOutputCompliant,
} from "./ai-data-governance.js";

test("allows minimized advertiser facts and aggregated campaign metrics", () => {
  assert.doesNotThrow(() => assertAiTaskInputCompliant("campaign-insights.deep-analysis", {
    provider: "googleAds",
    reportingPeriod: { since: "2026-12-01", until: "2026-12-27", currency: "INR" },
    campaignMetrics: { impressions: 10_000, clicks: 320, spend: 1200 },
    segmentAggregates: [{ label: "Mobile", clicks: 180 }],
  }));
});

test("rejects nested provider credentials, access tokens and secrets before model calls", () => {
  const prohibited = [
    { googleAccessToken: "not-a-real-token" },
    { nested: { refresh_token: "not-a-real-token" } },
    { provider: { groqApiKey: "not-a-real-key" } },
    { authorizationHeader: "Bearer not-a-real-token-value-1234567890" },
    { password: "example-password" },
    { privateKey: "example-private-key" },
  ];

  for (const user of prohibited) {
    assert.throws(
      () => assertAiTaskInputCompliant("campaign-setup.blueprint-generation", user),
      AiInputPolicyViolation,
    );
  }
});

test("rejects raw customer, audience-member and contact lists", () => {
  const prohibited = [
    { rawCustomerList: [{ id: "customer-1" }] },
    { audienceMembers: [{ name: "Person 1" }] },
    { userEmails: ["person@example.invalid"] },
    { contactPhoneNumbers: ["0000000000"] },
    { recipientRecords: [{ email: "person@example.invalid" }] },
  ];

  for (const user of prohibited) {
    assert.throws(
      () => assertAiTaskInputCompliant("campaign-template.ranking", user),
      (error: unknown) => error instanceof AiInputPolicyViolation && error.reason === "prohibited_field",
    );
  }
});

test("rejects common credential formats embedded in free text", () => {
  const secrets = [
    "Authorization: Bearer example.example.example",
    "Groq key gsk_abcdefghijklmnopqrstuvwxyz123456",
    "Google key AIza012345678901234567890123456789012",
    "JWT eyJabcdefghij.abcdefghij.abcdefghij",
    "-----BEGIN PRIVATE KEY----- example",
  ];

  for (const user of secrets) {
    assert.throws(
      () => assertAiTaskInputCompliant("ai-creative.copy", user),
      (error: unknown) => error instanceof AiInputPolicyViolation && error.reason === "secret_like_value",
    );
  }
});

test("does not reject ordinary business context or a targeting audience description", () => {
  assert.doesNotThrow(() => assertAiTaskInputCompliant("campaign-template.personalization", {
    businessName: "Northstar Home",
    businessDescription: "A homeware brand serving modern households.",
    targetAudience: "People interested in home organisation and practical decor.",
    trustedEvidence: [{ id: "source-1", excerpt: "Designed for everyday family spaces." }],
  }));
});

test("each registered AI task declares permitted inputs, exclusions and retention", () => {
  for (const task of listAiTaskDefinitions()) {
    assert.ok(task.dataContract.allowedInputData.length > 0, task.id + " has no permitted input contract");
    assert.ok(task.dataContract.excludedInputData.length >= 4, task.id + " has no prohibited-data exclusions");
    assert.equal(task.dataContract.inputRetention, "ephemeral_in_gateway");
    assert.equal(task.dataContract.outputRetention, "caller_managed");
    assert.equal(task.dataContract.gatewayUsageMetadataRetentionDays, 30);
  }
});


test("image generation declares provider-side input and output retention", () => {
  const contract = EXTERNAL_AI_TASK_DATA_CONTRACTS["ai-creative.image"];
  assert.equal(contract.modality, "image");
  assert.equal(contract.inputRetention, "provider_terms");
  assert.equal(contract.outputRetention, "caller_managed");
  assert.equal(contract.applicationPromptLogging, "metadata_only");
  assert.ok(contract.allowedInputData.length > 0);
  assert.ok(contract.excludedInputData.length >= 4);
});

test("image-generation prompts use the common credential and contact-list guard", () => {
  assert.doesNotThrow(() => assertAiTaskInputCompliant("ai-creative.image", {
    prompt: "Create a clean product image for a home decor collection.",
    model: "configured-image-model",
    aspectRatio: "1:1",
  }));
  assert.throws(
    () => assertAiTaskInputCompliant("ai-creative.image", {
      prompt: "Create an image. Authorization: Bearer example.example.example",
    }),
    AiInputPolicyViolation,
  );
  assert.throws(
    () => assertAiTaskInputCompliant("ai-creative.image", {
      prompt: "Create an image.",
      rawCustomerList: [{ email: "person@example.invalid" }],
    }),
    AiInputPolicyViolation,
  );
});

test("rejects a free-text dump containing multiple contact emails", () => {
  assert.throws(
    () => assertAiTaskInputCompliant(
      "campaign-template.keyword-assistance",
      "Contact exports: one@example.invalid, two@example.invalid, three@example.invalid",
    ),
    (error: unknown) => error instanceof AiInputPolicyViolation && error.reason === "prohibited_field",
  );
});

test("rejects model outputs that contain credentials or raw contact-list fields", () => {
  assert.throws(
    () => assertAiTaskOutputCompliant("ai-creative.copy", JSON.stringify({
      headline: "A safe headline",
      apiKey: "example-secret",
    })),
    AiOutputPolicyViolation,
  );
  assert.throws(
    () => assertAiTaskOutputCompliant("campaign-template.ranking", JSON.stringify({
      ranked: [],
      rawCustomerList: [{ id: "customer-1" }],
    })),
    AiOutputPolicyViolation,
  );
});
