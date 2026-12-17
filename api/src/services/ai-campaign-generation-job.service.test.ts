import assert from "node:assert/strict";
import test from "node:test";
import {
  parseStartGenerationJobInput,
  parseRetryGenerationJobInput,
  buildGenerationRetryPlan,
  GenerationJobStateConflictError,
  buildGenerationCancellationPlan,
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


const retryFixture = () => ({
  status: "partially_completed",
  intake: { selectedProviders: ["googleAds", "metaAds"] as ("googleAds" | "metaAds")[] },
  tasks: {
    businessContext: { status: "succeeded" },
    logo: { status: "succeeded" },
    googleAds: { status: "failed" },
    metaAds: { status: "succeeded" },
  },
});

test("parses omitted retry body as retry all failed tasks", () => {
  assert.deepEqual(parseRetryGenerationJobInput(undefined), {});
  assert.deepEqual(parseRetryGenerationJobInput({}), {});
});

test("accepts only unique supported task names in retry requests", () => {
  assert.deepEqual(parseRetryGenerationJobInput({ tasks: ["googleAds"] }), { tasks: ["googleAds"] });
  assert.throws(() => parseRetryGenerationJobInput({ tasks: ["googleAds", "googleAds"] }), /unique supported/);
  assert.throws(() => parseRetryGenerationJobInput({ tasks: ["linkedinAds"] }), /unique supported/);
  assert.throws(() => parseRetryGenerationJobInput({ all: true }), /Unsupported retry field/);
  assert.throws(() => parseRetryGenerationJobInput([]), /JSON object/);
});

test("retrying Google leaves a successful Meta branch untouched", () => {
  const job = retryFixture();
  const plan = buildGenerationRetryPlan(job, { tasks: ["googleAds"] });
  assert.deepEqual(plan.retryTasks, ["googleAds"]);
  assert.deepEqual(plan.resetTasks, ["googleAds"]);
  assert.equal(job.tasks.metaAds.status, "succeeded");
});

test("default retry selects only failed tasks and never resets successful tasks", () => {
  const job = retryFixture();
  const plan = buildGenerationRetryPlan(job, {});
  assert.deepEqual(plan.retryTasks, ["googleAds"]);
  assert.deepEqual(plan.resetTasks, ["googleAds"]);
});

test("retrying shared business context resets incomplete downstream tasks only", () => {
  const job = retryFixture();
  job.tasks.businessContext.status = "failed";
  job.tasks.logo.status = "skipped";
  job.tasks.googleAds.status = "skipped";
  job.tasks.metaAds.status = "succeeded";
  const plan = buildGenerationRetryPlan(job, { tasks: ["businessContext"] });
  assert.deepEqual(plan.retryTasks, ["businessContext"]);
  assert.deepEqual(plan.resetTasks, ["businessContext", "logo", "googleAds"]);
  assert.ok(!plan.resetTasks.includes("metaAds"));
});

test("retry refuses running, succeeded, cancelled and completed task sessions", () => {
  const job = retryFixture();
  assert.throws(
    () => buildGenerationRetryPlan(job, { tasks: ["metaAds"] }),
    GenerationJobStateConflictError,
  );
  job.status = "completed";
  assert.throws(
    () => buildGenerationRetryPlan(job, {}),
    GenerationJobStateConflictError,
  );
  job.status = "partially_completed";
  job.tasks.googleAds.status = "running";
  assert.throws(
    () => buildGenerationRetryPlan(job, { tasks: ["googleAds"] }),
    GenerationJobStateConflictError,
  );
});

test("rejects retry when there are no failed tasks", () => {
  const job = retryFixture();
  job.tasks.googleAds.status = "succeeded";
  assert.throws(
    () => buildGenerationRetryPlan(job, {}),
    /no failed tasks/,
  );
});


test("cancellation marks only unfinished tasks and preserves successful outputs", () => {
  const job = retryFixture();
  job.tasks.businessContext.status = "succeeded";
  job.tasks.logo.status = "running";
  job.tasks.googleAds.status = "queued";
  job.tasks.metaAds.status = "succeeded";
  const plan = buildGenerationCancellationPlan(job.tasks);
  assert.deepEqual(plan.cancelledTasks, ["logo", "googleAds"]);
  assert.equal(job.tasks.metaAds.status, "succeeded");
  assert.equal(job.tasks.businessContext.status, "succeeded");
});


test("rejects client-supplied provider account ownership snapshots", () => {
  assert.throws(
    () => parseStartGenerationJobInput({
      ...validRequest,
      providerAccounts: {
        googleAds: {
          externalAccountId: "attacker-selected-account",
        },
      },
    }),
    /Unsupported generation job field: providerAccounts/,
  );
});
