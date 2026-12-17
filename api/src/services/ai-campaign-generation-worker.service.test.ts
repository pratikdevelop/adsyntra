import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";

import AiCampaignGenerationJobModel from "../models/ai-campaign-generation-job.model.js";
import {
  claimNextGenerationTask,
  completeGenerationTask,
  heartbeatGenerationTask,
  recordGenerationTaskCheckpoint,
  type GenerationTaskLease,
} from "./ai-campaign-generation-worker.service.js";

const mongoUri = process.env.AI_CAMPAIGN_TEST_MONGO_URI;
const prerequisiteTestOwnerId = "ai-generation-worker-prerequisite-test-owner";
const recoveryTestOwnerId = "ai-generation-worker-recovery-test-owner";
const integrationConfig = {
  leaseDurationMs: 60_000,
  heartbeatIntervalMs: 10_000,
  taskTimeoutMs: 120_000,
  maxAttempts: 3,
  retryBaseDelayMs: 1,
  retryMaxDelayMs: 10,
  pollIntervalMs: 1,
  concurrency: 2,
  providerConcurrency: { googleAds: 1, metaAds: 1, shared: 1 },
};

const claimForJob = (jobId: string, tasks?: Array<"businessContext" | "logo" | "googleAds" | "metaAds">) =>
  claimNextGenerationTask(integrationConfig, new Date(), tasks ?? ["businessContext", "logo", "googleAds", "metaAds"], jobId);

async function createJob(ownerUserId: string, idempotencyKey: string) {
  return AiCampaignGenerationJobModel.create({
    ownerUserId,
    draftId: `draft-${idempotencyKey}`,
    templateId: "apparel-product-discovery",
    templateVersion: "1.0.0",
    idempotencyKey,
    requestFingerprint: "a".repeat(64),
    status: "queued",
    intake: {
      businessName: "Northstar Clothing",
      websiteUrl: null,
      industry: "Apparel & Fashion",
      primaryGoal: "SALES",
      selectedProviders: ["googleAds", "metaAds"],
    },
    tasks: {
      businessContext: { status: "queued", attemptCount: 0, assetIds: [] },
      logo: { status: "pending", attemptCount: 0, assetIds: [] },
      googleAds: { status: "queued", attemptCount: 0, assetIds: [] },
      metaAds: { status: "queued", attemptCount: 0, assetIds: [] },
    },
  });
}

test("Mongo worker atomically claims prerequisites, checkpoints once and runs provider branches independently", {
  skip: mongoUri ? false : "AI_CAMPAIGN_TEST_MONGO_URI is not configured.",
}, async () => {
  await mongoose.connect(mongoUri!);
  await AiCampaignGenerationJobModel.init();
  await AiCampaignGenerationJobModel.deleteMany({ ownerUserId: prerequisiteTestOwnerId });
  try {
    const job = await createJob(prerequisiteTestOwnerId, "worker-prerequisite-flow");

    const contextLease = await claimForJob(String(job._id));
    assert.ok(contextLease);
    assert.equal(contextLease.task, "businessContext");
    assert.equal(await heartbeatGenerationTask(contextLease, integrationConfig), true);

    // While context is running, dependent work cannot be claimed.
    assert.equal(await claimForJob(String(job._id)), null);

    assert.equal(
      await recordGenerationTaskCheckpoint(contextLease, {
        assetIds: ["context-evidence-1", "context-evidence-1"],
      }),
      true,
    );
    assert.equal(await completeGenerationTask(contextLease, {
      assetIds: ["context-evidence-1"],
      normalizedContext: {
        schemaVersion: "1.0.0",
        blueprint: { businessProfile: { businessName: "Northstar Clothing" } },
        capabilityResolution: { providers: {} },
      },
    }), true);
    const afterContext = await AiCampaignGenerationJobModel.findById(job._id).lean().exec();
    assert.equal(afterContext?.tasks.businessContext.status, "succeeded");
    assert.notEqual(afterContext?.status, "completed");

    const logoLease = await claimForJob(String(job._id));
    assert.ok(logoLease);
    assert.equal(logoLease.task, "logo");
    assert.equal(logoLease.ownerUserId, prerequisiteTestOwnerId);
    assert.equal(logoLease.normalizedContext?.schemaVersion, "1.0.0");
    const logoSnapshot = await AiCampaignGenerationJobModel.findById(job._id)
      .select("+tasks.logo.leaseToken")
      .lean()
      .exec();
    assert.equal(logoSnapshot?.tasks.logo.status, "running");
    assert.equal(logoSnapshot?.tasks.logo.leaseToken, logoLease.leaseToken);
    const sharedLogoId = "asset-shared-logo";
    assert.equal(
      await recordGenerationTaskCheckpoint(logoLease, {
        assetIds: [sharedLogoId],
        sharedLogoAssetId: sharedLogoId,
      }),
      true,
    );
    await completeGenerationTask(logoLease, {
      assetIds: [sharedLogoId],
      sharedLogoAssetId: sharedLogoId,
    });

    // Google and Meta can each hold a lease at the same time after the shared
    // context + logo prerequisites have been checkpointed.
    const [googleLease, metaLease] = await Promise.all([
      claimForJob(String(job._id), ["googleAds"]),
      claimForJob(String(job._id), ["metaAds"]),
    ]);
    assert.ok(googleLease);
    assert.ok(metaLease);
    assert.equal(googleLease.task, "googleAds");
    assert.equal(metaLease.task, "metaAds");
    assert.equal(googleLease.sharedLogoAssetId, sharedLogoId);
    assert.equal(metaLease.sharedLogoAssetId, sharedLogoId);

    // A stale worker cannot write a checkpoint after another lease has replaced it.
    const staleLease: GenerationTaskLease = {
      ...googleLease,
      leaseToken: "stale-lease-token",
    };
    assert.equal(
      await recordGenerationTaskCheckpoint(staleLease, { assetIds: ["stale-asset"] }),
      false,
    );

    const [googleCompleted, metaCompleted] = await Promise.all([
      completeGenerationTask(googleLease, { assetIds: ["google-creative-1"] }),
      Promise.resolve(true),
    ]);
    assert.equal(googleCompleted, true);
    const whileMetaRuns = await AiCampaignGenerationJobModel.findById(job._id).lean().exec();
    assert.equal(whileMetaRuns?.tasks.metaAds.status, "running");
    assert.equal(whileMetaRuns?.status, "generating");
    const metaCompleted = await completeGenerationTask(metaLease, { assetIds: ["meta-creative-1"] });
    assert.equal(metaCompleted, true);

    const saved = await AiCampaignGenerationJobModel.findById(job._id).exec();
    assert.ok(saved);
    assert.equal(saved.tasks.businessContext.status, "succeeded");
    assert.equal(saved.tasks.logo.status, "succeeded");
    assert.equal(saved.tasks.googleAds.status, "succeeded");
    assert.equal(saved.tasks.metaAds.status, "succeeded");
    assert.equal(saved.sharedLogoAssetId, sharedLogoId);
    assert.deepEqual(saved.tasks.googleAds.assetIds, ["google-creative-1"]);
    assert.deepEqual(saved.tasks.metaAds.assetIds, ["meta-creative-1"]);
    assert.equal(saved.status, "completed");
  } finally {
    await AiCampaignGenerationJobModel.deleteMany({ ownerUserId: prerequisiteTestOwnerId });
    await mongoose.disconnect();
  }
});

test("Mongo worker reclaims an expired task lease with a new token and higher attempt count", {
  skip: mongoUri ? false : "AI_CAMPAIGN_TEST_MONGO_URI is not configured.",
}, async () => {
  await mongoose.connect(mongoUri!);
  await AiCampaignGenerationJobModel.init();
  await AiCampaignGenerationJobModel.deleteMany({ ownerUserId: recoveryTestOwnerId });
  try {
    const job = await createJob(recoveryTestOwnerId, "worker-expired-lease");
    const first = await claimForJob(String(job._id));
    assert.ok(first);
    assert.equal(first.task, "businessContext");

    await AiCampaignGenerationJobModel.updateOne(
      { _id: first.jobId, ownerUserId: recoveryTestOwnerId },
      { $set: { "tasks.businessContext.leaseExpiresAt": new Date(Date.now() - 5_000) } },
    ).exec();

    const recovered = await claimForJob(String(job._id));
    assert.ok(recovered);
    assert.equal(recovered.task, "businessContext");
    assert.notEqual(recovered.leaseToken, first.leaseToken);
    assert.equal(recovered.attemptCount, first.attemptCount + 1);
    assert.equal(
      await recordGenerationTaskCheckpoint(first, { assetIds: ["stale-write"] }),
      false,
    );
  } finally {
    await AiCampaignGenerationJobModel.deleteMany({ ownerUserId: recoveryTestOwnerId });
    await mongoose.disconnect();
  }
});
