import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import AdAccountModel from "../models/ad-account.model.js";
import AiCampaignGenerationJobModel from "../models/ai-campaign-generation-job.model.js";
import ProviderConnectionModel from "../models/provider-connection.model.js";
import AssetModel from "../models/asset.model.js";
import { createTextAsset, findGeneratedAssetsByKeys } from "./asset-library.service.js";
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

test("parses bounded campaign-specific personalization without accepting arbitrary profile data", () => {
  const parsed = parseStartGenerationJobInput({
    ...validRequest,
    campaignContext: {
      productOrService: "Custom apparel",
      targetCustomer: "Adult runners",
      differentiator: "Made-to-order designs",
      offer: "Spring collection",
    },
  });
  assert.equal(parsed.campaignContext?.productOrService, "Custom apparel");
  assert.equal(parsed.campaignContext?.offer, "Spring collection");
  assert.throws(
    () => parseStartGenerationJobInput({
      ...validRequest,
      campaignContext: { ownerUserId: "not-allowed" },
    }),
    /Unsupported campaignContext field/,
  );
  assert.throws(
    () => parseStartGenerationJobInput({
      ...validRequest,
      campaignContext: { businessContext: "x".repeat(2_001) },
    }),
    /must not exceed 2000 characters/,
  );
});

test("accepts a bounded explicit context refresh ID and rejects unsafe values", () => {
  const parsed = parseStartGenerationJobInput({
    ...validRequest,
    contextRefreshId: "context-refresh-2026-12-17",
  });
  assert.equal(parsed.contextRefreshId, "context-refresh-2026-12-17");
  assert.throws(
    () => parseStartGenerationJobInput({ ...validRequest, contextRefreshId: "../override" }),
    /unsupported characters/,
  );
  assert.throws(
    () => parseStartGenerationJobInput({ ...validRequest, contextRefreshId: "r".repeat(129) }),
    /between 1 and 128/,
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


interface PublicGenerationJobForTest {
  generationSessionId?: string;
  status?: string;
  campaignContext?: Record<string, string>;
  providerAccounts?: Partial<Record<"googleAds" | "metaAds", { externalAccountId?: string }>>;
  tasks?: Record<string, { status?: string; assetIds?: string[] }>;
  contextRefreshId?: string;
  normalizedContext?: {
    schemaVersion?: string;
    contextSnapshot?: { warnings?: string[]; [key: string]: unknown };
  };
}

function publicGenerationJobForTest(value: unknown): PublicGenerationJobForTest {
  return value as PublicGenerationJobForTest;
}

const integrationMongoUri = process.env.AI_CAMPAIGN_TEST_MONGO_URI;

test("Mongo-backed generation jobs enforce idempotency, ownership and recoverable lifecycle", {
  skip: integrationMongoUri ? false : "AI_CAMPAIGN_TEST_MONGO_URI is not configured.",
}, async () => {
  assert.ok(integrationMongoUri);
  await mongoose.connect(integrationMongoUri);
  await Promise.all([
    AiCampaignGenerationJobModel.init(),
    AssetModel.init(),
    AdAccountModel.init(),
    ProviderConnectionModel.init(),
  ]);
  // The Node test runner executes files concurrently against the shared
  // CI Mongo database. Scope cleanup to this suite's owners so it cannot erase
  // worker-service fixtures while those integration tests are running.
  const integrationOwners = ["owner-a", "owner-b"];
  await Promise.all([
    AiCampaignGenerationJobModel.deleteMany({ ownerUserId: { $in: integrationOwners } }),
    AdAccountModel.deleteMany({ userId: { $in: integrationOwners } }),
    ProviderConnectionModel.deleteMany({ userId: { $in: integrationOwners } }),
  ]);

  try {
    const input = parseStartGenerationJobInput({
      ...validRequest,
      campaignContext: {
        productOrService: "Custom apparel",
        targetCustomer: "Adult runners",
      },
    });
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

    const generatedCopy = await createTextAsset({
      ownerUserId: "owner-a",
      name: "Google AI campaign copy",
      textContent: JSON.stringify({ headline: "Explore the collection" }),
      origin: "AI_STUDIO",
      reviewStatus: "DRAFT",
      platformTargets: ["googleAds"],
      generationKey: "ai-campaign-integration:google-copy:1",
    });
    const duplicateCopy = await createTextAsset({
      ownerUserId: "owner-a",
      name: "Do not overwrite original copy",
      textContent: JSON.stringify({ headline: "Different content" }),
      origin: "AI_STUDIO",
      reviewStatus: "DRAFT",
      platformTargets: ["googleAds"],
      generationKey: "ai-campaign-integration:google-copy:1",
    });
    assert.equal(duplicateCopy.id, generatedCopy.id);
    assert.equal(duplicateCopy.name, "Google AI campaign copy");
    assert.equal(duplicateCopy.reviewStatus, "DRAFT");
    const recoveredCopy = await findGeneratedAssetsByKeys("owner-a", [
      "ai-campaign-integration:google-copy:1",
    ]);
    assert.deepEqual(recoveredCopy, [{ id: generatedCopy.id, generationKey: "ai-campaign-integration:google-copy:1" }]);

    const first = await startOrResumeGenerationJob("owner-a", input);
    const second = await startOrResumeGenerationJob("owner-a", input);
    const firstJob = publicGenerationJobForTest(first.job);
    const secondJob = publicGenerationJobForTest(second.job);
    assert.equal(first.reused, false);
    assert.equal(second.reused, true);
    assert.equal(firstJob.generationSessionId, secondJob.generationSessionId);
    assert.deepEqual(firstJob.campaignContext, {
      productOrService: "Custom apparel",
      targetCustomer: "Adult runners",
    });

    const refreshedInput = parseStartGenerationJobInput({
      ...validRequest,
      idempotencyKey: "generation-session-explicit-refresh",
      campaignContext: input.campaignContext,
      contextRefreshId: "context-refresh-2026-12-17",
    });
    const refreshedJobResult = await startOrResumeGenerationJob("owner-a", refreshedInput);
    const refreshedJob = publicGenerationJobForTest(refreshedJobResult.job);
    assert.equal(refreshedJobResult.reused, false);
    assert.notEqual(refreshedJob.generationSessionId, firstJob.generationSessionId);
    assert.equal(refreshedJob.contextRefreshId, "context-refresh-2026-12-17");
    assert.ok(await AiCampaignGenerationJobModel.exists({ _id: firstJob.generationSessionId, ownerUserId: "owner-a" }));

    const firstJobId = String(firstJob.generationSessionId);
    const contextSnapshot = {
      schemaVersion: "1.1.0",
      contextSnapshot: {
        warnings: ["Website research returned little readable business information."],
      },
    };
    await AiCampaignGenerationJobModel.updateOne(
      { _id: firstJobId, ownerUserId: "owner-a" },
      { $set: { normalizedContext: contextSnapshot } },
    ).exec();
    const storedFirst = publicGenerationJobForTest(
      await getGenerationJobForOwner("owner-a", firstJobId),
    );
    assert.deepEqual(storedFirst.normalizedContext, contextSnapshot);
    assert.equal(storedFirst.providerAccounts?.googleAds?.externalAccountId, "123-456-7890");
    assert.equal(storedFirst.providerAccounts?.metaAds, undefined);

    await assert.rejects(
      () => startOrResumeGenerationJob("owner-a", {
        ...input,
        intake: { ...input.intake, businessName: "Different business" },
      }),
      GenerationJobConflictError,
    );

    await assert.rejects(
      () => startOrResumeGenerationJob("owner-a", {
        ...input,
        campaignContext: { productOrService: "Different product" },
      }),
      GenerationJobConflictError,
    );

    const otherOwner = await startOrResumeGenerationJob("owner-b", input);
    const otherOwnerJob = publicGenerationJobForTest(otherOwner.job);
    assert.notEqual(otherOwnerJob.generationSessionId, firstJob.generationSessionId);
    assert.equal(otherOwnerJob.providerAccounts?.googleAds, undefined);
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
    const afterRetry = publicGenerationJobForTest(
      await getGenerationJobForOwner("owner-a", firstJobId),
    );
    assert.equal(afterRetry.tasks?.googleAds?.status, "queued");
    assert.equal(afterRetry.tasks?.metaAds?.status, "succeeded");
    assert.deepEqual(afterRetry.tasks?.metaAds?.assetIds, ["meta-asset-keep"]);

    const cancelInput = {
      ...input,
      draftId: "draft-cancel-123",
      idempotencyKey: "generation-cancel-123",
    };
    const cancelCreated = await startOrResumeGenerationJob("owner-a", cancelInput);
    const cancelJobId = String(publicGenerationJobForTest(cancelCreated.job).generationSessionId);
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
    const cancelledJob = publicGenerationJobForTest(cancelled.job);
    assert.equal(cancelled.cancelled, true);
    assert.equal(cancelledJob.status, "cancelled");
    assert.equal(cancelledJob.tasks?.googleAds?.status, "cancelled");
    assert.equal(cancelledJob.tasks?.metaAds?.status, "succeeded");
    assert.deepEqual(cancelledJob.tasks?.metaAds?.assetIds, ["meta-asset-preserve"]);

    // A fresh database connection can recover the saved job and task states.
    await mongoose.disconnect();
    await mongoose.connect(integrationMongoUri);
    const recovered = publicGenerationJobForTest(
      await getGenerationJobForOwner("owner-a", cancelJobId),
    );
    assert.equal(recovered.status, "cancelled");
    assert.deepEqual(recovered.tasks?.metaAds?.assetIds, ["meta-asset-preserve"]);
  } finally {
    if (mongoose.connection.readyState !== 0) {
      const integrationOwners = ["owner-a", "owner-b"];
      await Promise.all([
        AiCampaignGenerationJobModel.deleteMany({ ownerUserId: { $in: integrationOwners } }),
        AdAccountModel.deleteMany({ userId: { $in: integrationOwners } }),
        ProviderConnectionModel.deleteMany({ userId: { $in: integrationOwners } }),
      ]);
      await mongoose.disconnect();
    }
  }
});
