import assert from "node:assert/strict";
import test from "node:test";
import {
  parseStartGenerationJobInput,
} from "./ai-campaign-generation-job.service.js";

const validRequest = {
  draftId: "draft-123",
  templateId: "local-services-leads",
  templateVersion: "1.0.0",
  idempotencyKey: "generation-session-123",
  intake: {
    businessName: "Acme Home Services",
    websiteUrl: "https://example.com",
    industry: "Home Services",
    primaryGoal: "LEADS",
    selectedProviders: ["googleAds", "metaAds"],
  },
};

test("parses a valid campaign generation job request", () => {
  const parsed = parseStartGenerationJobInput(validRequest);
  assert.equal(parsed.draftId, validRequest.draftId);
  assert.equal(parsed.templateId, validRequest.templateId);
  assert.deepEqual(parsed.intake.selectedProviders, ["googleAds", "metaAds"]);
});

test("rejects unknown top-level request fields", () => {
  assert.throws(
    () => parseStartGenerationJobInput({ ...validRequest, ownerUserId: "client-supplied" }),
    /Unsupported generation job field/,
  );
});

test("rejects malformed idempotency keys", () => {
  assert.throws(
    () => parseStartGenerationJobInput({ ...validRequest, idempotencyKey: " " }),
    /idempotencyKey/,
  );
});

test("rejects duplicate or unsupported providers", () => {
  assert.throws(
    () => parseStartGenerationJobInput({
      ...validRequest,
      intake: { ...validRequest.intake, selectedProviders: ["googleAds", "googleAds"] },
    }),
    /duplicates/,
  );
  assert.throws(
    () => parseStartGenerationJobInput({
      ...validRequest,
      intake: { ...validRequest.intake, selectedProviders: ["linkedinAds"] },
    }),
    /only googleAds and metaAds/,
  );
});

test("rejects private website destinations before research is queued", () => {
  assert.throws(
    () => parseStartGenerationJobInput({
      ...validRequest,
      intake: { ...validRequest.intake, websiteUrl: "http://127.0.0.1/admin" },
    }),
    /Private, local and loopback/,
  );
});
