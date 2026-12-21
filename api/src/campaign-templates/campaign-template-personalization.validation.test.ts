import assert from "node:assert/strict";
import test from "node:test";
import {
  CampaignTemplatePersonalizationValidationError,
  type TrustedPersonalizationEvidence,
} from "./campaign-template-personalization.types.js";
import {
  validateCampaignTemplatePersonalizationRequest,
  validateModelPersonalizationSuggestions,
} from "./campaign-template-personalization.validation.js";

const FIELDS = ["productOrService", "targetCustomer", "differentiator", "workflow", "offer", "locationOverride"] as const;
const at = "2026-12-18T00:00:00.000Z";

const evidence: TrustedPersonalizationEvidence[] = [
  { id: "profile-description", type: "BUSINESS_PROFILE", kind: "PROFILE_DESCRIPTION", url: null, title: "Saved business description", retrievedAt: at, excerpt: "We sell handmade leather wallets", searchableText: "We sell handmade leather wallets for office professionals." },
  { id: "profile-business-model", type: "BUSINESS_PROFILE", kind: "PROFILE_BUSINESS_MODEL", url: null, title: "Saved business profile", retrievedAt: at, excerpt: "online-only business", searchableText: "online-only business" },
  { id: "profile-registered-address", type: "BUSINESS_PROFILE", kind: "PROFILE_ADDRESS", url: null, title: "Registered business address", retrievedAt: at, excerpt: "Indore, Madhya Pradesh, IN", searchableText: "Indore, Madhya Pradesh, IN" },
  { id: "website-1", type: "WEBSITE", kind: "WEBSITE_PAGE", url: "https://example.com/", title: "Home", retrievedAt: at, excerpt: "Free shipping on orders above 999 rupees this month", searchableText: "Free shipping on orders above 999 rupees this month. Lifetime stitching repair included." },
];

type Item = { field: string; suggestedValue: string | null; explanation: string; basis: string; evidence: Array<{ sourceId: string; quote: string }> };
const notFound = (field: string): Item => ({ field, suggestedValue: null, explanation: "Not enough information.", basis: "NOT_FOUND", evidence: [] });
const payload = (overrides: Partial<Record<string, Item>> = {}) => ({
  suggestions: FIELDS.map((field) => overrides[field] ?? notFound(field)),
});
const rejects = (value: unknown, pattern?: RegExp) =>
  assert.throws(() => validateModelPersonalizationSuggestions(value, evidence),
    (error: unknown) => error instanceof CampaignTemplatePersonalizationValidationError && (!pattern || pattern.test(error.message)));

test("request validation accepts a minimal body and normalises fields", () => {
  assert.deepEqual(validateCampaignTemplatePersonalizationRequest({}), {});
  const result = validateCampaignTemplatePersonalizationRequest({ businessName: "  Acme  ", websiteUrl: "", businessDescription: "  Wallets  " });
  assert.equal(result.businessName, "Acme");
  assert.equal(result.websiteUrl, null);
  assert.equal(result.businessDescription, "Wallets");
});

test("request validation rejects unknown keys, wrong types, oversized text and non-public URLs", () => {
  const bad = (body: unknown) => assert.throws(() => validateCampaignTemplatePersonalizationRequest(body), CampaignTemplatePersonalizationValidationError);
  bad(null);
  bad([]);
  bad({ userId: "someone-else" });
  bad({ businessName: 42 });
  bad({ businessDescription: "x".repeat(2_001) });
  bad({ businessDescription: "bad\u0000text" });
  bad({ websiteUrl: 12 });
  bad({ websiteUrl: "ftp://example.com" });
  bad({ websiteUrl: "http://localhost:3000" });
  bad({ websiteUrl: "http://127.0.0.1" });
});

test("a fully NOT_FOUND response is valid and has null values", () => {
  const result = validateModelPersonalizationSuggestions(payload(), evidence);
  assert.equal(result.length, 6);
  assert.ok(result.every((item) => item.suggestedValue === null && item.status === "NOT_FOUND"));
});

test("evidence-backed suggestions get server-owned status and source metadata", () => {
  const result = validateModelPersonalizationSuggestions(payload({
    productOrService: { field: "productOrService", suggestedValue: "Handmade leather wallets", explanation: "Stated in the profile.", basis: "EVIDENCE", evidence: [{ sourceId: "profile-description", quote: "handmade leather wallets" }] },
    differentiator: { field: "differentiator", suggestedValue: "Lifetime stitching repair", explanation: "From the website.", basis: "EVIDENCE", evidence: [{ sourceId: "website-1", quote: "Lifetime stitching repair included" }] },
    offer: { field: "offer", suggestedValue: "Free shipping above 999 rupees", explanation: "Website promotion.", basis: "EVIDENCE", evidence: [{ sourceId: "website-1", quote: "Free shipping on orders above 999 rupees" }] },
    locationOverride: { field: "locationOverride", suggestedValue: "Indore", explanation: "Registered address.", basis: "EVIDENCE", evidence: [{ sourceId: "profile-registered-address", quote: "Indore, Madhya Pradesh" }] },
  }), evidence);
  const product = result.find((item) => item.field === "productOrService");
  const differentiator = result.find((item) => item.field === "differentiator");
  const offer = result.find((item) => item.field === "offer");
  const location = result.find((item) => item.field === "locationOverride");
  assert.ok(product);
  assert.ok(differentiator);
  assert.ok(offer);
  assert.ok(location);
  assert.equal(product.status, "PROFILE_INFORMATION");
  assert.equal(differentiator.status, "WEBSITE_EVIDENCE");
  assert.equal(differentiator.sources[0]?.url, "https://example.com/");
  assert.equal(offer.status, "CONFIRMATION_REQUIRED");
  assert.equal(location.status, "CONFIRMATION_REQUIRED");
  assert.equal(offer.requiresConfirmation, true);
});

test("targetCustomer and workflow may be clearly-labelled hypotheses without evidence", () => {
  const result = validateModelPersonalizationSuggestions(payload({
    targetCustomer: { field: "targetCustomer", suggestedValue: "Office professionals", explanation: "Please confirm.", basis: "HYPOTHESIS", evidence: [] },
  }), evidence);
  const item = result.find((entry) => entry.field === "targetCustomer")!;
  assert.equal(item.status, "AI_HYPOTHESIS");
  assert.equal(item.requiresConfirmation, true);
});

test("rejects invented sources and quotes that are not verbatim in the cited source", () => {
  rejects(payload({ productOrService: { field: "productOrService", suggestedValue: "Wallets", explanation: "x", basis: "EVIDENCE", evidence: [{ sourceId: "invented-source", quote: "handmade leather wallets" }] } }), /did not provide/);
  rejects(payload({ productOrService: { field: "productOrService", suggestedValue: "Wallets", explanation: "x", basis: "EVIDENCE", evidence: [{ sourceId: "profile-description", quote: "premium luxury briefcases" }] } }), /could not be verified/);
  rejects(payload({ productOrService: { field: "productOrService", suggestedValue: "Wallets", explanation: "x", basis: "EVIDENCE", evidence: [{ sourceId: "profile-description", quote: "wall" }] } }), /six characters/);
});

test("rejects factual claims that exceed the cited quote", () => {
  rejects(payload({
    productOrService: {
      field: "productOrService",
      suggestedValue: "Handmade leather wallets with free lifetime shipping",
      explanation: "The source supports this.",
      basis: "EVIDENCE",
      evidence: [{ sourceId: "profile-description", quote: "We sell handmade leather wallets" }],
    },
  }), /factual terms that are not present/);
});

test("rejects trusted source types that conflict with their server-owned source classification", () => {
  const invalidTypeEvidence = evidence.map((source) => source.id === "profile-registered-address"
    ? { ...source, type: "WEBSITE" as const }
    : source);
  assert.throws(() => validateModelPersonalizationSuggestions(payload({
    locationOverride: {
      field: "locationOverride",
      suggestedValue: "Indore",
      explanation: "Registered address.",
      basis: "EVIDENCE",
      evidence: [{ sourceId: "profile-registered-address", quote: "Indore, Madhya Pradesh, IN" }],
    },
  }), invalidTypeEvidence), /invalid source type/);
});

test("rejects EVIDENCE without evidence, NOT_FOUND with evidence or a value, and duplicate sources", () => {
  rejects(payload({ productOrService: { field: "productOrService", suggestedValue: "Wallets", explanation: "x", basis: "EVIDENCE", evidence: [] } }), /at least one trusted source/);
  rejects(payload({ productOrService: { field: "productOrService", suggestedValue: null, explanation: "x", basis: "NOT_FOUND", evidence: [{ sourceId: "profile-description", quote: "handmade leather wallets" }] } }), /cannot cite evidence/);
  rejects(payload({ productOrService: { field: "productOrService", suggestedValue: "Wallets", explanation: "x", basis: "NOT_FOUND", evidence: [] } }), /null value/);
  rejects(payload({ productOrService: { field: "productOrService", suggestedValue: "Wallets", explanation: "x", basis: "EVIDENCE", evidence: [{ sourceId: "profile-description", quote: "handmade leather wallets" }, { sourceId: "profile-description", quote: "office professionals" }] } }), /repeat the same evidence source/);
});

test("rejects hypotheses for evidence-only fields and hypotheses that cite evidence", () => {
  for (const field of ["productOrService", "differentiator", "offer", "locationOverride"]) {
    rejects(payload({ [field]: { field, suggestedValue: "Guess", explanation: "x", basis: "HYPOTHESIS", evidence: [] } }), /cannot be supplied as an unsupported AI hypothesis/);
  }
  rejects(payload({ workflow: { field: "workflow", suggestedValue: "Order online", explanation: "x", basis: "HYPOTHESIS", evidence: [{ sourceId: "profile-description", quote: "handmade leather wallets" }] } }));
});

test("rejects evidence from sources unsuitable for the field", () => {
  rejects(payload({ offer: { field: "offer", suggestedValue: "Free shipping", explanation: "x", basis: "EVIDENCE", evidence: [{ sourceId: "profile-business-model", quote: "online-only business" }] } }), /not suitable/);
  rejects(payload({ locationOverride: { field: "locationOverride", suggestedValue: "Indore", explanation: "x", basis: "EVIDENCE", evidence: [{ sourceId: "profile-description", quote: "handmade leather wallets" }] } }), /not suitable/);
});

test("rejects malformed model envelopes: missing, duplicate, unknown fields, extra keys", () => {
  rejects(null, /JSON object/);
  rejects({ suggestions: payload().suggestions.slice(0, 5) }, /exactly one suggestion/);
  rejects({ suggestions: [...payload().suggestions.slice(0, 5), notFound("workflow")] }, /more than one/);
  rejects({ suggestions: [...payload().suggestions.slice(0, 5), notFound("budget")] }, /unsupported personalization field/);
  rejects({ ...payload(), extra: true });
});
