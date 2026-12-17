import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import AiCampaignGenerationJobModel, {
  type GenerationTaskStatus,
} from "../models/ai-campaign-generation-job.model.js";

export const GENERATION_TASK_NAMES = [
  "businessContext",
  "logo",
  "googleAds",
  "metaAds",
] as const;
export type GenerationTaskName = (typeof GENERATION_TASK_NAMES)[number];

export interface GenerationTaskLease {
  jobId: string;
  ownerUserId: string;
  task: GenerationTaskName;
  leaseToken: string;
  attemptCount: number;
  idempotencyKey: string;
  templateId: string;
  templateVersion: string;
  intake: unknown;
  campaignContext?: import("../ai-campaign-setup/ai-campaign-setup.types.js").AiCampaignGenerationCampaignContext;
  contextRefreshId?: string;
  providerAccounts?: Partial<Record<"googleAds" | "metaAds", { accountRecordId: string; externalAccountId: string; accountName: string; currency?: string; timezone?: string }>>;
  normalizedContext?: Record<string, unknown>;
  sharedLogoAssetId?: string;
  taskAssetIds: string[];
}

export interface GenerationWorkerConfig {
  leaseDurationMs: number;
  heartbeatIntervalMs: number;
  taskTimeoutMs: number;
  maxAttempts: number;
  retryBaseDelayMs: number;
  retryMaxDelayMs: number;
  pollIntervalMs: number;
  concurrency: number;
  providerConcurrency: { googleAds: number; metaAds: number; shared: number };
}

export const DEFAULT_GENERATION_WORKER_CONFIG: GenerationWorkerConfig = {
  leaseDurationMs: 90_000,
  heartbeatIntervalMs: 20_000,
  taskTimeoutMs: 10 * 60_000,
  maxAttempts: 3,
  retryBaseDelayMs: 5_000,
  retryMaxDelayMs: 60_000,
  pollIntervalMs: 2_000,
  concurrency: 2,
  providerConcurrency: { googleAds: 1, metaAds: 1, shared: 1 },
};


function readBoundedWorkerInteger(
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

/** Environment-backed knobs keep the worker bounded without a new queue service. */
export function readGenerationWorkerConfigFromEnv(): GenerationWorkerConfig {
  const heartbeatIntervalMs = readBoundedWorkerInteger(
    "AI_CAMPAIGN_WORKER_HEARTBEAT_MS",
    DEFAULT_GENERATION_WORKER_CONFIG.heartbeatIntervalMs,
    1_000,
    60_000,
  );
  const leaseDurationMs = Math.max(
    heartbeatIntervalMs * 3,
    readBoundedWorkerInteger(
      "AI_CAMPAIGN_WORKER_LEASE_MS",
      DEFAULT_GENERATION_WORKER_CONFIG.leaseDurationMs,
      10_000,
      15 * 60_000,
    ),
  );
  return {
    leaseDurationMs,
    heartbeatIntervalMs,
    taskTimeoutMs: readBoundedWorkerInteger(
      "AI_CAMPAIGN_WORKER_TASK_TIMEOUT_MS",
      DEFAULT_GENERATION_WORKER_CONFIG.taskTimeoutMs,
      10_000,
      30 * 60_000,
    ),
    maxAttempts: readBoundedWorkerInteger(
      "AI_CAMPAIGN_WORKER_MAX_ATTEMPTS",
      DEFAULT_GENERATION_WORKER_CONFIG.maxAttempts,
      1,
      5,
    ),
    retryBaseDelayMs: readBoundedWorkerInteger(
      "AI_CAMPAIGN_WORKER_RETRY_BASE_MS",
      DEFAULT_GENERATION_WORKER_CONFIG.retryBaseDelayMs,
      500,
      5 * 60_000,
    ),
    retryMaxDelayMs: readBoundedWorkerInteger(
      "AI_CAMPAIGN_WORKER_RETRY_MAX_MS",
      DEFAULT_GENERATION_WORKER_CONFIG.retryMaxDelayMs,
      1_000,
      30 * 60_000,
    ),
    pollIntervalMs: readBoundedWorkerInteger(
      "AI_CAMPAIGN_WORKER_POLL_MS",
      DEFAULT_GENERATION_WORKER_CONFIG.pollIntervalMs,
      250,
      30_000,
    ),
    concurrency: readBoundedWorkerInteger(
      "AI_CAMPAIGN_WORKER_CONCURRENCY",
      DEFAULT_GENERATION_WORKER_CONFIG.concurrency,
      1,
      8,
    ),
    providerConcurrency: {
      googleAds: readBoundedWorkerInteger(
        "AI_CAMPAIGN_WORKER_GOOGLE_CONCURRENCY",
        DEFAULT_GENERATION_WORKER_CONFIG.providerConcurrency.googleAds,
        1,
        4,
      ),
      metaAds: readBoundedWorkerInteger(
        "AI_CAMPAIGN_WORKER_META_CONCURRENCY",
        DEFAULT_GENERATION_WORKER_CONFIG.providerConcurrency.metaAds,
        1,
        4,
      ),
      shared: readBoundedWorkerInteger(
        "AI_CAMPAIGN_WORKER_SHARED_CONCURRENCY",
        DEFAULT_GENERATION_WORKER_CONFIG.providerConcurrency.shared,
        1,
        4,
      ),
    },
  };
}

export class GenerationTaskError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "GenerationTaskError";
  }
}

export interface GenerationTaskResult {
  assetIds?: string[];
  sharedLogoAssetId?: string;
  normalizedContext?: Record<string, unknown>;
}

export type GenerationTaskHandler = (
  lease: GenerationTaskLease,
  signal: AbortSignal,
) => Promise<GenerationTaskResult>;

const TASK_DEPENDENCIES: Record<GenerationTaskName, string[]> = {
  businessContext: [],
  logo: ["businessContext"],
  googleAds: ["businessContext", "logo"],
  metaAds: ["businessContext", "logo"],
};

function taskEligibility(task: GenerationTaskName, now: Date, maxAttempts: number) {
  const taskPath = `tasks.${task}`;
  const runnable = {
    $or: [
      {
        [`${taskPath}.status`]: { $in: ["queued", "pending"] },
        $or: [
          { [`${taskPath}.nextAttemptAt`]: { $exists: false } },
          { [`${taskPath}.nextAttemptAt`]: null },
          { [`${taskPath}.nextAttemptAt`]: { $lte: now } },
        ],
      },
      {
        [`${taskPath}.status`]: "running",
        [`${taskPath}.leaseExpiresAt`]: { $lte: now },
        [`${taskPath}.attemptCount`]: { $lt: maxAttempts },
      },
    ],
  };
  const dependencies = Object.fromEntries(
    TASK_DEPENDENCIES[task].map((dependency) => [`tasks.${dependency}.status`, "succeeded"]),
  );
  return { ...runnable, ...dependencies };
}

async function finalizeExhaustedGenerationLease(
  task: GenerationTaskName,
  config: GenerationWorkerConfig,
  now: Date,
  jobId?: string,
): Promise<void> {
  const taskPath = `tasks.${task}`;
  const set: Record<string, unknown> = {
    [`${taskPath}.status`]: "failed",
    [`${taskPath}.completedAt`]: now,
    [`${taskPath}.errorCode`]: "GENERATION_LEASE_EXHAUSTED",
    [`${taskPath}.errorMessage`]: "The worker lease expired after the maximum number of attempts.",
    lastError: {
      code: "GENERATION_LEASE_EXHAUSTED",
      message: "The worker lease expired after the maximum number of attempts.",
      retryable: false,
      occurredAt: now,
    },
  };
  const downstream = task === "businessContext"
    ? ["logo", "googleAds", "metaAds"]
    : task === "logo" ? ["googleAds", "metaAds"] : [];
  for (const dependent of downstream) {
    set[`tasks.${dependent}.status`] = "skipped";
    set[`tasks.${dependent}.completedAt`] = now;
  }

  const expired = await AiCampaignGenerationJobModel.findOneAndUpdate(
    {
      ...(jobId ? { _id: jobId } : {}),
      status: { $nin: ["completed", "failed", "cancelled"] },
      [`${taskPath}.status`]: "running",
      [`${taskPath}.leaseExpiresAt`]: { $lte: now },
      [`${taskPath}.attemptCount`]: { $gte: config.maxAttempts },
    },
    {
      $set: set,
      $unset: {
        [`${taskPath}.leaseToken`]: 1,
        [`${taskPath}.leaseExpiresAt`]: 1,
        [`${taskPath}.nextAttemptAt`]: 1,
      },
    },
    { new: true, sort: { createdAt: 1 } },
  ).select("_id").lean().exec();

  if (expired?._id) await refreshGenerationJobStatus(String(expired._id));
}

export async function claimNextGenerationTask(
  config: GenerationWorkerConfig = DEFAULT_GENERATION_WORKER_CONFIG,
  now = new Date(),
  allowedTasks: GenerationTaskName[] = [...GENERATION_TASK_NAMES],
  jobId?: string,
): Promise<GenerationTaskLease | null> {
  if (jobId && !Types.ObjectId.isValid(jobId)) return null;
  for (const task of GENERATION_TASK_NAMES) {
    await finalizeExhaustedGenerationLease(task, config, now, jobId);

    if (!allowedTasks.includes(task)) continue;
    const leaseToken = randomUUID();
    const taskPath = `tasks.${task}`;
    const job = await AiCampaignGenerationJobModel.findOneAndUpdate(
      {
        ...(jobId && Types.ObjectId.isValid(jobId) ? { _id: jobId } : {}),
        status: { $nin: ["completed", "failed", "cancelled"] },
        ...taskEligibility(task, now, config.maxAttempts),
      },
      {
        $set: {
          [`${taskPath}.status`]: "running",
          [`${taskPath}.leaseToken`]: leaseToken,
          [`${taskPath}.leaseExpiresAt`]: new Date(now.getTime() + config.leaseDurationMs),
          [`${taskPath}.lastHeartbeatAt`]: now,
          [`${taskPath}.startedAt`]: now,
          status: task === "businessContext" ? "preparing_context" : "generating",
          startedAt: now,
        },
        $unset: { [`${taskPath}.nextAttemptAt`]: 1 },
        $inc: { [`${taskPath}.attemptCount`]: 1 },
      },
      { new: true, sort: { createdAt: 1 } },
    ).select("+normalizedContext +tasks.businessContext.leaseToken +tasks.logo.leaseToken +tasks.googleAds.leaseToken +tasks.metaAds.leaseToken").lean().exec();

    if (!job) continue;
    const taskState = job.tasks[task];
    return {
      jobId: String(job._id),
      ownerUserId: job.ownerUserId,
      task,
      leaseToken,
      attemptCount: taskState.attemptCount,
      idempotencyKey: `${String(job._id)}:${task}`,
      templateId: job.templateId,
      templateVersion: job.templateVersion,
      intake: job.intake,
      campaignContext: job.campaignContext ?? {},
      contextRefreshId: job.contextRefreshId,
      providerAccounts: job.providerAccounts ?? {},
      normalizedContext: job.normalizedContext as Record<string, unknown> | undefined,
      sharedLogoAssetId: job.sharedLogoAssetId,
      taskAssetIds: taskState.assetIds ?? [],
    };
  }
  return null;
}

export async function heartbeatGenerationTask(
  lease: GenerationTaskLease,
  config: GenerationWorkerConfig = DEFAULT_GENERATION_WORKER_CONFIG,
  now = new Date(),
): Promise<boolean> {
  if (!Types.ObjectId.isValid(lease.jobId)) return false;
  const path = `tasks.${lease.task}`;
  const result = await AiCampaignGenerationJobModel.updateOne(
    { _id: lease.jobId, ownerUserId: lease.ownerUserId, status: { $ne: "cancelled" }, [`${path}.status`]: "running", [`${path}.leaseToken`]: lease.leaseToken },
    { $set: {
      [`${path}.lastHeartbeatAt`]: now,
      [`${path}.leaseExpiresAt`]: new Date(now.getTime() + config.leaseDurationMs),
    } },
  ).exec();
  return result.modifiedCount === 1;
}

export async function recordGenerationTaskCheckpoint(
  lease: GenerationTaskLease,
  checkpoint: { assetIds?: string[]; sharedLogoAssetId?: string },
): Promise<boolean> {
  if (!Types.ObjectId.isValid(lease.jobId)) return false;
  const path = `tasks.${lease.task}`;
  const assetIds = [...new Set((checkpoint.assetIds ?? []).filter((id) => typeof id === "string" && id.trim()))];
  const update: Record<string, unknown> = {};
  if (assetIds.length) update.$addToSet = { [`${path}.assetIds`]: { $each: assetIds } };
  const set: Record<string, unknown> = {};
  if (checkpoint.sharedLogoAssetId) set.sharedLogoAssetId = checkpoint.sharedLogoAssetId;
  if (Object.keys(set).length) update.$set = set;
  if (!Object.keys(update).length) return true;

  const result = await AiCampaignGenerationJobModel.updateOne(
    {
      _id: lease.jobId,
      ownerUserId: lease.ownerUserId,
      status: { $ne: "cancelled" },
      [`${path}.status`]: "running",
      [`${path}.leaseToken`]: lease.leaseToken,
    },
    update,
  ).exec();
  // A modified document is also conclusive evidence that the lease matched;
  // this fallback supports driver versions that omit matchedCount on updates.
  return result.matchedCount === 1 || result.modifiedCount === 1;
}

export async function completeGenerationTask(
  lease: GenerationTaskLease,
  result: GenerationTaskResult,
): Promise<boolean> {
  const path = `tasks.${lease.task}`;
  const set: Record<string, unknown> = {
    [`${path}.status`]: "succeeded",
    [`${path}.completedAt`]: new Date(),
    [`${path}.assetIds`]: [...new Set([...(lease.taskAssetIds ?? []), ...(result.assetIds ?? [])])],
  };
  if (result.normalizedContext) set.normalizedContext = result.normalizedContext;
  if (lease.task === "logo" && result.sharedLogoAssetId) set.sharedLogoAssetId = result.sharedLogoAssetId;
  const update = await AiCampaignGenerationJobModel.updateOne(
    { _id: lease.jobId, ownerUserId: lease.ownerUserId, status: { $ne: "cancelled" }, [`${path}.status`]: "running", [`${path}.leaseToken`]: lease.leaseToken },
    { $set: set, $unset: { [`${path}.leaseToken`]: 1, [`${path}.leaseExpiresAt`]: 1, [`${path}.nextAttemptAt`]: 1 } },
  ).exec();
  if (update.matchedCount !== 1) return false;
  await refreshGenerationJobStatus(lease.jobId);
  return true;
}

export async function failGenerationTask(
  lease: GenerationTaskLease,
  error: GenerationTaskError,
  config: GenerationWorkerConfig = DEFAULT_GENERATION_WORKER_CONFIG,
): Promise<boolean> {
  const path = `tasks.${lease.task}`;
  const canRetry = error.retryable && lease.attemptCount < config.maxAttempts;
  const delay = Math.min(config.retryBaseDelayMs * 2 ** Math.max(0, lease.attemptCount - 1), config.retryMaxDelayMs);
  const now = new Date();
  const set: Record<string, unknown> = {
    [`${path}.status`]: canRetry ? "queued" : "failed",
    [`${path}.errorCode`]: error.code.slice(0, 100),
    [`${path}.errorMessage`]: error.message.slice(0, 500),
    lastError: { code: error.code.slice(0, 100), message: error.message.slice(0, 500), retryable: canRetry, occurredAt: now },
  };
  if (canRetry) set[`${path}.nextAttemptAt`] = new Date(now.getTime() + delay);
  else {
    set[`${path}.completedAt`] = now;
    const downstream = lease.task === "businessContext"
      ? ["logo", "googleAds", "metaAds"]
      : lease.task === "logo" ? ["googleAds", "metaAds"] : [];
    for (const dependent of downstream) {
      set[`tasks.${dependent}.status`] = "skipped";
      set[`tasks.${dependent}.completedAt`] = now;
    }
  }
  const update = await AiCampaignGenerationJobModel.updateOne(
    { _id: lease.jobId, ownerUserId: lease.ownerUserId, status: { $ne: "cancelled" }, [`${path}.status`]: "running", [`${path}.leaseToken`]: lease.leaseToken },
    { $set: set, $unset: { [`${path}.leaseToken`]: 1, [`${path}.leaseExpiresAt`]: 1 } },
  ).exec();
  if (update.modifiedCount !== 1) return false;
  await refreshGenerationJobStatus(lease.jobId);
  return true;
}

export type DerivedGenerationJobStatus = Exclude<import("../models/ai-campaign-generation-job.model.js").GenerationJobStatus, "preparing_context" | "cancelled">;

export function deriveGenerationJobStatus(
  tasks: Record<GenerationTaskName, { status: GenerationTaskStatus }>,
): DerivedGenerationJobStatus {
  const required = GENERATION_TASK_NAMES
    .map((task) => tasks[task].status)
    .filter((status) => status !== "skipped");
  if (required.every((state) => state === "succeeded")) return "completed";
  if (required.some((state) => state === "running")) return "generating";
  if (required.some((state) => state === "failed") && required.some((state) => state === "succeeded")) {
    return "partially_completed";
  }
  if (required.length > 0 && required.every((state) => state === "failed")) return "failed";
  return "queued";
}

/**
 * Recalculate the parent lifecycle with compare-and-set semantics. Parallel
 * Google/Meta completions can otherwise race: an older read of "one branch
 * still running" must not overwrite a newer "both branches completed" state.
 */
export async function refreshGenerationJobStatus(jobId: string): Promise<void> {
  // A generation job has only four task records, so a small bounded retry is
  // sufficient when another worker changes a task between read and update.
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const job = await AiCampaignGenerationJobModel.findById(jobId).lean().exec();
    if (!job || job.status === "cancelled") return;

    const taskStatuses = {
      businessContext: job.tasks.businessContext.status,
      logo: job.tasks.logo.status,
      googleAds: job.tasks.googleAds.status,
      metaAds: job.tasks.metaAds.status,
    };
    const status = deriveGenerationJobStatus({
      businessContext: { status: taskStatuses.businessContext },
      logo: { status: taskStatuses.logo },
      googleAds: { status: taskStatuses.googleAds },
      metaAds: { status: taskStatuses.metaAds },
    });
    const conditions: Record<string, unknown> = {
      _id: jobId,
      status: job.status,
      "tasks.businessContext.status": taskStatuses.businessContext,
      "tasks.logo.status": taskStatuses.logo,
      "tasks.googleAds.status": taskStatuses.googleAds,
      "tasks.metaAds.status": taskStatuses.metaAds,
    };
    const update = await AiCampaignGenerationJobModel.updateOne(
      conditions,
      {
        $set: {
          status,
          ...(status === "completed" || status === "failed" ? { completedAt: new Date() } : {}),
        },
      },
    ).exec();
    if (update.matchedCount === 1) return;
  }
}

export interface GenerationWorker {
  stop(): Promise<void>;
}

export interface GenerationWorkerOptions {
  /** Optional isolated job scope for integration tests; production workers scan the shared queue. */
  jobId?: string;
}

export function startGenerationWorker(
  handlers: Partial<Record<GenerationTaskName, GenerationTaskHandler>>,
  overrides: Partial<GenerationWorkerConfig> = {},
  options: GenerationWorkerOptions = {},
): GenerationWorker {
  const config = { ...DEFAULT_GENERATION_WORKER_CONFIG, ...overrides };
  let stopped = false;
  const active = new Set<Promise<void>>();
  const controllers = new Set<AbortController>();
  const runningLeases = new Map<AbortController, GenerationTaskLease>();

  const execute = async (lease: GenerationTaskLease) => {
    const handler = handlers[lease.task];
    const controller = new AbortController();
    controllers.add(controller);
    runningLeases.set(controller, lease);
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let timeoutTriggered = false;
    try {
      if (!handler) throw new GenerationTaskError(`No handler registered for ${lease.task}.`, "HANDLER_NOT_REGISTERED", false);
      timeout = setTimeout(() => {
        timeoutTriggered = true;
        controller.abort(new Error("Generation task timed out."));
      }, config.taskTimeoutMs);
      heartbeat = setInterval(() => {
        void heartbeatGenerationTask(lease, config).then((alive) => {
          if (!alive) controller.abort(new Error("Generation task lease was lost or cancelled."));
        }).catch(() => controller.abort(new Error("Generation task heartbeat failed.")));
      }, config.heartbeatIntervalMs);
      const result = await handler(lease, controller.signal);
      if (controller.signal.aborted) {
        if (timeoutTriggered) {
          await failGenerationTask(
            lease,
            new GenerationTaskError("Generation task exceeded its configured time limit.", "GENERATION_TASK_TIMEOUT", true),
            config,
          );
        }
        return;
      }
      await completeGenerationTask(lease, result);
    } catch (cause) {
      if (controller.signal.aborted) {
        if (timeoutTriggered) {
          await failGenerationTask(
            lease,
            new GenerationTaskError("Generation task exceeded its configured time limit.", "GENERATION_TASK_TIMEOUT", true),
            config,
          );
        }
        return;
      }
      const error = cause instanceof GenerationTaskError
        ? cause
        : new GenerationTaskError(cause instanceof Error ? cause.message : "Generation task failed.", "GENERATION_FAILED", true);
      await failGenerationTask(lease, error, config);
    } finally {
      if (heartbeat) clearInterval(heartbeat);
      if (timeout) clearTimeout(timeout);
      controllers.delete(controller);
      runningLeases.delete(controller);
    }
  };

  const poll = async () => {
    while (!stopped) {
      while (!stopped && active.size < config.concurrency) {
        const counts = { googleAds: 0, metaAds: 0, shared: 0 };
        for (const lease of runningLeases.values()) {
          if (lease.task === "googleAds" || lease.task === "metaAds") counts[lease.task] += 1;
          else counts.shared += 1;
        }
        const allowed = GENERATION_TASK_NAMES.filter((task) => {
          if (task === "googleAds") return counts.googleAds < config.providerConcurrency.googleAds;
          if (task === "metaAds") return counts.metaAds < config.providerConcurrency.metaAds;
          return counts.shared < config.providerConcurrency.shared;
        });
        const lease = await claimNextGenerationTask(config, new Date(), allowed, options.jobId);
        if (!lease) break;
        let task!: Promise<void>;
        task = execute(lease).finally(() => active.delete(task));
        active.add(task);
      }
      if (active.size === 0) await new Promise((resolve) => setTimeout(resolve, config.pollIntervalMs));
      else await Promise.race(active);
    }
    await Promise.allSettled(active);
  };

  const loop = poll().catch((error) => {
    console.error("[AI Campaign Generation Worker] Worker loop stopped:", error);
  });

  return {
    async stop() {
      stopped = true;
      for (const controller of controllers) controller.abort(new Error("Worker is shutting down."));
      await loop;
    },
  };
}
