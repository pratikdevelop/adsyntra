import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";

import AiCampaignGenerationJobModel from "../models/ai-campaign-generation-job.model.js";
import {
  claimNextGenerationTask,
  completeGenerationTask,
  deriveGenerationJobStatus,
  heartbeatGenerationTask,
  recordGenerationTaskCheckpoint,
  startGenerationWorker,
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

test("generation lifecycle derivation does not report completion while a provider branch is running", () => {
  const base = {
    businessContext: { status: "succeeded" as const },
    logo: { status: "succeeded" as const },
    googleAds: { status: "succeeded" as const },
    metaAds: { status: "running" as const },
  };
  assert.equal(deriveGenerationJobStatus(base), "generating");
  assert.equal(
    deriveGenerationJobStatus({ ...base, metaAds: { status: "succeeded" } }),
    "completed",
  );
  assert.equal(
    deriveGenerationJobStatus({ ...base, googleAds: { status: "failed" }, metaAds: { status: "succeeded" } }),
    "partially_completed",
  );
  assert.equal(
    deriveGenerationJobStatus({
      businessContext: { status: "succeeded" },
      logo: { status: "succeeded" },
      googleAds: { status: "failed" },
      metaAds: { status: "skipped" },
    }),
    "partially_completed",
  );
  assert.equal(
    deriveGenerationJobStatus({
      businessContext: { status: "failed" },
      logo: { status: "skipped" },
      googleAds: { status: "skipped" },
      metaAds: { status: "skipped" },
    }),
    "failed",
  );
  assert.equal(
    deriveGenerationJobStatus({
      businessContext: { status: "succeeded" },
      logo: { status: "pending" },
      googleAds: { status: "queued" },
      metaAds: { status: "skipped" },
    }),
    "queued",
  );
});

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
    await AiCampaignGenerationJobModel.updateOne(
      { _id: job._id, ownerUserId: prerequisiteTestOwnerId },
      { $set: { "tasks.businessContext.nextAttemptAt": null } },
    ).exec();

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
    const contextSnapshot = await AiCampaignGenerationJobModel.findById(job._id)
      .select("ownerUserId status tasks.businessContext.status +tasks.businessContext.leaseToken")
      .lean()
      .exec();
    assert.equal(contextSnapshot?.ownerUserId, contextLease.ownerUserId);
    assert.notEqual(contextSnapshot?.status, "cancelled");
    assert.equal(contextSnapshot?.tasks.businessContext.status, "running");
    assert.equal(contextSnapshot?.tasks.businessContext.leaseToken, contextLease.leaseToken);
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
      .select("tasks.logo.status +tasks.logo.leaseToken")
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
    const logoCompleted = await completeGenerationTask(logoLease, {
      assetIds: [sharedLogoId],
      sharedLogoAssetId: sharedLogoId,
    });
    assert.equal(logoCompleted, true);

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

    const googleCompleted = await completeGenerationTask(googleLease, {
      assetIds: ["google-creative-1"],
    });
    assert.equal(googleCompleted, true);
    const metaSnapshot = await AiCampaignGenerationJobModel.findById(job._id)
      .select("ownerUserId status tasks.metaAds.status +tasks.metaAds.leaseToken")
      .lean()
      .exec();
    assert.equal(metaSnapshot?.ownerUserId, metaLease.ownerUserId);
    assert.equal(metaSnapshot?.tasks.metaAds.status, "running");
    assert.equal(metaSnapshot?.tasks.metaAds.leaseToken, metaLease.leaseToken);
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

test("Mongo task claims are atomic when multiple workers race for the same queued task", {
  skip: mongoUri ? false : "AI_CAMPAIGN_TEST_MONGO_URI is not configured.",
}, async () => {
  const ownerId = "ai-generation-worker-atomic-claim-owner";
  await mongoose.connect(mongoUri!);
  await AiCampaignGenerationJobModel.init();
  await AiCampaignGenerationJobModel.deleteMany({ ownerUserId: ownerId });
  try {
    const job = await createJob(ownerId, "worker-atomic-claim-race");
    const claims = await Promise.all(
      Array.from({ length: 8 }, () => claimForJob(String(job._id))),
    );
    const acquired = claims.filter((claim): claim is GenerationTaskLease => claim !== null);

    assert.equal(acquired.length, 1);
    const winner = acquired[0];
    assert.ok(winner);
    assert.equal(winner.task, "businessContext");
    assert.equal(new Set(acquired.map((claim) => claim.leaseToken)).size, 1);

    const persisted = await AiCampaignGenerationJobModel.findById(job._id)
      .select("+tasks.businessContext.leaseToken")
      .lean()
      .exec();
    assert.equal(persisted?.tasks.businessContext.status, "running");
    assert.equal(persisted?.tasks.businessContext.attemptCount, 1);
    assert.equal(persisted?.tasks.businessContext.leaseToken, winner.leaseToken);
  } finally {
    await AiCampaignGenerationJobModel.deleteMany({ ownerUserId: ownerId });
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


test("an expired lease at the retry cap fails the task and skips dependent work", {
  skip: mongoUri ? false : "AI_CAMPAIGN_TEST_MONGO_URI is not configured.",
}, async () => {
  const ownerId = "ai-generation-worker-exhausted-lease-owner";
  const oneAttemptConfig = { ...integrationConfig, maxAttempts: 1 };
  await mongoose.connect(mongoUri!);
  await AiCampaignGenerationJobModel.init();
  await AiCampaignGenerationJobModel.deleteMany({ ownerUserId: ownerId });
  try {
    const job = await createJob(ownerId, "worker-exhausted-lease");
    const first = await claimNextGenerationTask(
      oneAttemptConfig,
      new Date(),
      ["businessContext", "logo", "googleAds", "metaAds"],
      String(job._id),
    );
    assert.ok(first);
    assert.equal(first.attemptCount, 1);

    await AiCampaignGenerationJobModel.updateOne(
      { _id: job._id, ownerUserId: ownerId },
      { $set: { "tasks.businessContext.leaseExpiresAt": new Date(Date.now() - 1_000) } },
    ).exec();

    const next = await claimNextGenerationTask(
      oneAttemptConfig,
      new Date(),
      ["businessContext", "logo", "googleAds", "metaAds"],
      String(job._id),
    );
    assert.equal(next, null);

    const persisted = await AiCampaignGenerationJobModel.findById(job._id).lean().exec();
    assert.equal(persisted?.tasks.businessContext.status, "failed");
    assert.equal(persisted?.tasks.businessContext.errorCode, "GENERATION_LEASE_EXHAUSTED");
    assert.equal(persisted?.tasks.logo.status, "skipped");
    assert.equal(persisted?.tasks.googleAds.status, "skipped");
    assert.equal(persisted?.tasks.metaAds.status, "skipped");
    assert.equal(persisted?.status, "failed");
  } finally {
    await AiCampaignGenerationJobModel.deleteMany({ ownerUserId: ownerId });
    await mongoose.disconnect();
  }
});

test("running worker executes Google and Meta handlers concurrently after shared prerequisites", {
  skip: mongoUri ? false : "AI_CAMPAIGN_TEST_MONGO_URI is not configured.",
}, async () => {
  const workerOwnerId = "ai-generation-worker-parallel-loop-owner";
  await mongoose.connect(mongoUri!);
  await AiCampaignGenerationJobModel.init();
  await AiCampaignGenerationJobModel.deleteMany({ ownerUserId: workerOwnerId });

  const job = await createJob(workerOwnerId, "worker-parallel-provider-branches");
  await AiCampaignGenerationJobModel.updateOne(
    { _id: job._id, ownerUserId: workerOwnerId },
    {
      $set: {
        status: "queued",
        "tasks.businessContext.status": "succeeded",
        "tasks.logo.status": "succeeded",
        "tasks.googleAds.status": "queued",
        "tasks.metaAds.status": "queued",
        sharedLogoAssetId: "one-shared-logo",
        normalizedContext: {
          schemaVersion: "1.0.0",
          blueprint: { businessProfile: { businessName: "Northstar Clothing" } },
          capabilityResolution: { providers: {} },
        },
      },
    },
  ).exec();

  let releaseHandlers!: () => void;
  let resolveBothStarted!: () => void;
  const bothStarted = new Promise<void>((resolve) => {
    resolveBothStarted = resolve;
  });
  const releaseGate = new Promise<void>((resolve) => {
    releaseHandlers = resolve;
  });
  const startedProviders = new Set<string>();
  const worker = startGenerationWorker(
    {
      googleAds: async (lease) => {
        startedProviders.add(lease.task);
        if (startedProviders.size === 2) resolveBothStarted();
        await releaseGate;
        return { assetIds: ["google-parallel-asset"] };
      },
      metaAds: async (lease) => {
        startedProviders.add(lease.task);
        if (startedProviders.size === 2) resolveBothStarted();
        await releaseGate;
        return { assetIds: ["meta-parallel-asset"] };
      },
    },
    {
      ...integrationConfig,
      concurrency: 2,
      pollIntervalMs: 5,
      providerConcurrency: { googleAds: 1, metaAds: 1, shared: 1 },
    },
    { jobId: String(job._id) },
  );

  try {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      bothStarted,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => {
            void AiCampaignGenerationJobModel.findById(job._id).lean().exec().then((latest) => {
              const tasks = latest?.tasks;
              reject(new Error(
                "Google and Meta handlers did not start concurrently. " +
                `Started: ${[...startedProviders].join(",") || "none"}; ` +
                `jobStatus: ${latest?.status ?? "missing"}; ` +
                `businessContext: ${tasks?.businessContext.status ?? "missing"}; ` +
                `logo: ${tasks?.logo.status ?? "missing"}; ` +
                `googleAds: ${tasks?.googleAds.status ?? "missing"}; ` +
                `metaAds: ${tasks?.metaAds.status ?? "missing"}.`,
              ));
            }).catch(reject);
          },
          30_000,
        );
      }),
    ]);
    if (timeout) clearTimeout(timeout);

    assert.deepEqual([...startedProviders].sort(), ["googleAds", "metaAds"]);
    releaseHandlers();

    const deadline = Date.now() + 10_000;
    let completed = false;
    while (Date.now() < deadline) {
      const latest = await AiCampaignGenerationJobModel.findById(job._id).lean().exec();
      if (
        latest?.tasks.googleAds.status === "succeeded" &&
        latest?.tasks.metaAds.status === "succeeded"
      ) {
        completed = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.equal(completed, true);

    const finalJob = await AiCampaignGenerationJobModel.findById(job._id).lean().exec();
    assert.equal(finalJob?.status, "completed");
    assert.equal(finalJob?.sharedLogoAssetId, "one-shared-logo");
    assert.deepEqual(finalJob?.tasks.googleAds.assetIds, ["google-parallel-asset"]);
    assert.deepEqual(finalJob?.tasks.metaAds.assetIds, ["meta-parallel-asset"]);
  } finally {
    releaseHandlers();
    await worker.stop();
    await AiCampaignGenerationJobModel.deleteMany({ ownerUserId: workerOwnerId });
    await mongoose.disconnect();
  }
});
