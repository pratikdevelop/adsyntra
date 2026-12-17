import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import AdAccountModel from "../models/ad-account.model.js";
import AiCampaignGenerationJobModel from "../models/ai-campaign-generation-job.model.js";
import ProviderConnectionModel from "../models/provider-connection.model.js";
import {
  parseStartGenerationJobInput,
  parseRetryGenerationJobInput,
  buildGenerationRetryPlan,
  GenerationJobStateConflictError,
  buildGenerationCancellationPlan,
  cancelGenerationJobForOwner,
  getGenerationJobForOwner,
  GenerationJobConflictError,
  GenerationJobNotFoundError,
  retryGenerationJobForOwner,
  startOrResumeGenerationJob,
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


const integrationMongoUri = process.env.AI_CAMPAIGN_TEST_MONGO_URI;

test("Mongo-backed generation jobs enforce idempotency, ownership and recoverable lifecycle", {
  skip: integrationMongoUri ? false : "AI_CAMPAIGN_TEST_MONGO_URI is not configured.",
}, async (t) => {
  assert.ok(integrationMongoUri);
  await mongoose.connect(integrationMongoUri);
  await Promise.all([
    AiCampaignGenerationJobModel.init(),
    AdAccountModel.init(),
    ProviderConnectionModel.init(),
  ]);
  await Promise.all([
    AiCampaignGenerationJobModel.deleteMany({}),
    AdAccountModel.deleteMany({}),
    ProviderConnectionModel.deleteMany({}),
  ]);

  try {
    const input = parseStartGenerationJobInput(validRequest);
    const connection = await ProviderConnectionModel.create({
      userId: "owner-a",
      provider: "googleAds",
      status: "connected",
      credentials: {
        accessToken: { version: 1, iv: "test-iv", authTag: "test-tag", ciphertext: "test-ciphertext" },
        refreshToken: null,
        expiresAt: null,
      },
      scopes: [],
      connectedAt: new Date(),
    });
    await AdAccountModel.create({
      userId: "owner-a",
      connectionId: connection._id,
      provider: "googleAds",
      externalAccountId: "123-456-7890",
      name: "Owner A Google account",
      status: "active",
      isSelected: true,
    });

    const first = await startOrResumeGenerationJob("owner-a", input);
    const second = await startOrResumeGenerationJob("owner-a", input);
    assert.equal(first.reused, false);
    assert.equal(second.reused, true);
    assert.equal(first.job.generationSessionId, second.job.generationSessionId);

    const firstJobId = String(first.job.generationSessionId);
    const storedFirst = await getGenerationJobForOwner("owner-a", firstJobId);
    assert.equal(storedFirst.providerAccounts?.googleAds?.externalAccountId, "123-456-7890");
    assert.equal(storedFirst.providerAccounts.metaAds, undefined);

    await assert.rejects(
      () => startOrResumeGenerationJob("owner-a", {
        ...input,
        intake: { ...input.intake, businessName: "Different business" },
      }),
      GenerationJobConflictError,
    );

    const otherOwner = await startOrResumeGenerationJob("owner-b", input);
    assert.notEqual(otherOwner.job.generationSessionId, first.job.generationSessionId);
    assert.equal(otherOwner.job.providerAccounts?.googleAds, undefined);
    await assert.rejects(
      () => getGenerationJobForOwner("owner-b", firstJobId),
      GenerationJobNotFoundError,
    );
    await assert.rejects(
      () => retryGenerationJobForOwner("owner-b", firstJobId, {}),
      GenerationJobNotFoundError,
    );
    await assert.rejects(
      () => cancelGenerationJobForOwner("owner-b", firstJobId),
      GenerationJobNotFoundError,
    );

    await AiCampaignGenerationJobModel.updateOne(
      { _id: firstJobId, ownerUserId: "owner-a" },
      {
        $set: {
          status: "partially_completed",
          "tasks.businessContext.status": "succeeded",
          "tasks.logo.status": "succeeded",
          "tasks.googleAds.status": "failed",
          "tasks.metaAds.status": "succeeded",
          "tasks.metaAds.assetIds": ["meta-asset-keep"],
        },
      },
    ).exec();

    const retry = await retryGenerationJobForOwner("owner-a", firstJobId, { tasks: ["googleAds"] });
    assert.deepEqual(retry.retriedTasks, ["googleAds"]);
    const afterRetry = await getGenerationJobForOwner("owner-a", firstJobId);
    assert.equal(afterRetry.tasks.googleAds.status, "queued");
    assert.equal(afterRetry.tasks.metaAds.status, "succeeded");
    assert.deepEqual(afterRetry.tasks.metaAds.assetIds, ["meta-asset-keep"]);

    const cancelInput = {
      ...input,
      draftId: "draft-cancel-123",
      idempotencyKey: "generation-cancel-123",
    };
    const cancelCreated = await startOrResumeGenerationJob("owner-a", cancelInput);
    const cancelJobId = String(cancelCreated.job.generationSessionId);
    await AiCampaignGenerationJobModel.updateOne(
      { _id: cancelJobId, ownerUserId: "owner-a" },
      {
        $set: {
          status: "generating",
          "tasks.businessContext.status": "succeeded",
          "tasks.logo.status": "succeeded",
          "tasks.googleAds.status": "running",
          "tasks.googleAds.leaseToken": "test-lease",
          "tasks.metaAds.status": "succeeded",
          "tasks.metaAds.assetIds": ["meta-asset-preserve"],
        },
      },
    ).exec();

    const cancelled = await cancelGenerationJobForOwner("owner-a", cancelJobId);
    assert.equal(cancelled.cancelled, true);
    assert.equal(cancelled.job.status, "cancelled");
    assert.equal(cancelled.job.tasks.googleAds.status, "cancelled");
    assert.equal(cancelled.job.tasks.metaAds.status, "succeeded");
    assert.deepEqual(cancelled.job.tasks.metaAds.assetIds, ["meta-asset-preserve"]);

    // A fresh database connection can recover the saved job and task states.
    await mongoose.disconnect();
    await mongoose.connect(integrationMongoUri);
    const recovered = await getGenerationJobForOwner("owner-a", cancelJobId);
    assert.equal(recovered.status, "cancelled");
    assert.deepEqual(recovered.tasks.metaAds.assetIds, ["meta-asset-preserve"]);
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await Promise.all([
        AiCampaignGenerationJobModel.deleteMany({}),
        AdAccountModel.deleteMany({}),
        ProviderConnectionModel.deleteMany({}),
      ]);
      await mongoose.disconnect();
    }
  }
});
