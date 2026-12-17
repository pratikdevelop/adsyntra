import { createHash } from "node:crypto";
import { Types } from "mongoose";
import AdAccountModel from "../models/ad-account.model.js";
import ProviderConnectionModel from "../models/provider-connection.model.js";
import AiCampaignGenerationJobModel, {
  type AiCampaignGenerationJobDocument,
} from "../models/ai-campaign-generation-job.model.js";
import {
  validateAiCampaignSetupIntake,
  validateAiCampaignGenerationCampaignContext,
  AiCampaignSetupValidationError,
} from "../ai-campaign-setup/ai-campaign-setup.validation.js";
import type {
  AiCampaignSetupIntake,
  AiCampaignSetupProvider,
  AiCampaignGenerationCampaignContext,
} from "../ai-campaign-setup/ai-campaign-setup.types.js";

export class GenerationJobConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GenerationJobConflictError";
  }
}

export class GenerationJobNotFoundError extends Error {
  constructor() {
    super("Campaign generation job was not found.");
    this.name = "GenerationJobNotFoundError";
  }
}

export interface StartGenerationJobInput {
  draftId: string;
  templateId: string;
  templateVersion: string;
  idempotencyKey: string;
  intake: AiCampaignSetupIntake;
  campaignContext?: AiCampaignGenerationCampaignContext;
  /** A new value is supplied only for an explicit context/research refresh. */
  contextRefreshId?: string;
}

function requiredString(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== "string") {
    throw new AiCampaignSetupValidationError(`${field} must be a string.`);
  }
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    throw new AiCampaignSetupValidationError(`${field} must contain between 1 and ${maxLength} characters.`);
  }
  return normalized;
}

export function parseStartGenerationJobInput(value: unknown): StartGenerationJobInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AiCampaignSetupValidationError("Request body must be a JSON object.");
  }
  const body = value as Record<string, unknown>;
  const allowed = ["draftId", "templateId", "templateVersion", "idempotencyKey", "intake", "campaignContext", "contextRefreshId"];
  const unexpected = Object.keys(body).find((key) => !allowed.includes(key));
  if (unexpected) {
    throw new AiCampaignSetupValidationError(`Unsupported generation job field: ${unexpected}.`);
  }

  const draftId = requiredString(body.draftId, "draftId", 128);
  const templateId = requiredString(body.templateId, "templateId", 128);
  const templateVersion = requiredString(body.templateVersion, "templateVersion", 64);
  const idempotencyKey = requiredString(body.idempotencyKey, "idempotencyKey", 128);
  const intake = validateAiCampaignSetupIntake(body.intake);
  const campaignContext = validateAiCampaignGenerationCampaignContext(body.campaignContext);
  let contextRefreshId: string | undefined;
  if (body.contextRefreshId !== undefined && body.contextRefreshId !== null) {
    contextRefreshId = requiredString(body.contextRefreshId, "contextRefreshId", 128);
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(contextRefreshId)) {
      throw new AiCampaignSetupValidationError("contextRefreshId contains unsupported characters.");
    }
  }
  return {
    draftId,
    templateId,
    templateVersion,
    idempotencyKey,
    intake,
    ...(campaignContext ? { campaignContext } : {}),
    ...(contextRefreshId ? { contextRefreshId } : {}),
  };
}

function fingerprint(input: StartGenerationJobInput, providers: AiCampaignSetupProvider[]): string {
  const canonical = JSON.stringify({
    draftId: input.draftId,
    templateId: input.templateId,
    templateVersion: input.templateVersion,
    intake: {
      ...input.intake,
      selectedProviders: [...providers].sort(),
    },
    campaignContext: input.campaignContext ?? {},
    contextRefreshId: input.contextRefreshId ?? null,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

function emptyTask(status: "pending" | "queued" | "skipped" = "pending") {
  return { status, attemptCount: 0, assetIds: [] };
}

function publicJob(job: AiCampaignGenerationJobDocument | Record<string, unknown>) {
  const source = "toObject" in job && typeof job.toObject === "function"
    ? job.toObject()
    : job;
  const value = source as Record<string, unknown>;
  const tasks = value.tasks as Record<string, Record<string, unknown>> | undefined;
  if (tasks) {
    for (const task of Object.values(tasks)) {
      delete task.leaseToken;
    }
  }
  const generationSessionId = value._id && typeof value._id === "object" && "toString" in value._id
    ? String(value._id)
    : typeof value._id === "string" ? value._id : undefined;
  return { ...value, ...(generationSessionId ? { generationSessionId } : {}) };
}


async function resolveSelectedProviderAccounts(
  ownerUserId: string,
  providers: AiCampaignSetupProvider[],
): Promise<NonNullable<import("../models/ai-campaign-generation-job.model.js").AiCampaignGenerationJob["providerAccounts"]>> {
  const snapshots: NonNullable<import("../models/ai-campaign-generation-job.model.js").AiCampaignGenerationJob["providerAccounts"]> = {};

  await Promise.all(providers.map(async (provider) => {
    // Resolve the selected account from server-owned records only. A client
    // cannot choose another user's account by posting an external account ID.
    const account = await AdAccountModel.findOne({
      userId: ownerUserId,
      provider,
      status: "active",
      isSelected: true,
    })
      .select("_id connectionId externalAccountId name currency timezone")
      .lean()
      .exec();

    if (!account) return;

    // A selected account is usable only while its owning provider connection
    // is still connected. No credentials are selected or copied into the job.
    const connection = await ProviderConnectionModel.findOne({
      _id: account.connectionId,
      userId: ownerUserId,
      provider,
      status: "connected",
    })
      .select("_id")
      .lean()
      .exec();

    if (!connection) return;

    snapshots[provider] = {
      accountRecordId: String(account._id),
      externalAccountId: account.externalAccountId,
      accountName: account.name,
      ...(account.currency ? { currency: account.currency } : {}),
      ...(account.timezone ? { timezone: account.timezone } : {}),
    };
  }));

  return snapshots;
}

export async function startOrResumeGenerationJob(
  ownerUserId: string,
  input: StartGenerationJobInput,
) {
  const providers = input.intake.selectedProviders ?? ["googleAds", "metaAds"];
  const requestFingerprint = fingerprint(input, providers);

  const existing = await AiCampaignGenerationJobModel.findOne({
    ownerUserId,
    idempotencyKey: input.idempotencyKey,
  }).select("+normalizedContext").exec();

  if (existing) {
    if (existing.requestFingerprint !== requestFingerprint) {
      throw new GenerationJobConflictError(
        "This idempotency key is already associated with a different campaign generation request.",
      );
    }
    return { job: publicJob(existing), reused: true };
  }

  try {
    const providerAccounts = await resolveSelectedProviderAccounts(ownerUserId, providers);
    const job = await AiCampaignGenerationJobModel.create({
      ownerUserId,
      draftId: input.draftId,
      templateId: input.templateId,
      templateVersion: input.templateVersion,
      idempotencyKey: input.idempotencyKey,
      requestFingerprint,
      status: "queued",
      intake: { ...input.intake, selectedProviders: providers },
      ...(input.campaignContext ? { campaignContext: input.campaignContext } : {}),
      ...(input.contextRefreshId ? { contextRefreshId: input.contextRefreshId } : {}),
      providerAccounts,
      tasks: {
        businessContext: emptyTask("queued"),
        logo: emptyTask(),
        googleAds: emptyTask(providers.includes("googleAds") ? "queued" : "skipped"),
        metaAds: emptyTask(providers.includes("metaAds") ? "queued" : "skipped"),
      },
    });
    return { job: publicJob(job), reused: false };
  } catch (error) {
    // A concurrent duplicate request may win the unique-index race.
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      const winner = await AiCampaignGenerationJobModel.findOne({
        ownerUserId,
        idempotencyKey: input.idempotencyKey,
      }).select("+normalizedContext").exec();
      if (winner && winner.requestFingerprint === requestFingerprint) {
        return { job: publicJob(winner), reused: true };
      }
      if (winner) {
        throw new GenerationJobConflictError(
          "This idempotency key is already associated with a different campaign generation request.",
        );
      }
    }
    throw error;
  }
}

export async function getGenerationJobForOwner(ownerUserId: string, jobId: string) {
  if (!Types.ObjectId.isValid(jobId)) throw new GenerationJobNotFoundError();
  const job = await AiCampaignGenerationJobModel.findOne({
    _id: jobId,
    ownerUserId,
  }).select("+normalizedContext").exec();
  if (!job) throw new GenerationJobNotFoundError();
  return publicJob(job);
}


export class GenerationJobStateConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GenerationJobStateConflictError";
  }
}

export const RETRYABLE_GENERATION_TASKS = [
  "businessContext",
  "logo",
  "googleAds",
  "metaAds",
] as const;
export type RetryableGenerationTask = (typeof RETRYABLE_GENERATION_TASKS)[number];

export interface RetryGenerationJobInput {
  tasks?: RetryableGenerationTask[];
}

export function parseRetryGenerationJobInput(value: unknown): RetryGenerationJobInput {
  if (value === undefined || value === null) return {};
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new AiCampaignSetupValidationError("Retry request body must be a JSON object.");
  }
  const body = value as Record<string, unknown>;
  const unexpected = Object.keys(body).find((key) => key !== "tasks");
  if (unexpected) {
    throw new AiCampaignSetupValidationError(`Unsupported retry field: ${unexpected}.`);
  }
  if (body.tasks === undefined) return {};
  if (!Array.isArray(body.tasks) || body.tasks.length === 0 ||
      body.tasks.some((task) => !RETRYABLE_GENERATION_TASKS.includes(task as RetryableGenerationTask)) ||
      new Set(body.tasks).size !== body.tasks.length) {
    throw new AiCampaignSetupValidationError(
      "tasks must be a non-empty array of unique supported generation task names.",
    );
  }
  return { tasks: body.tasks as RetryableGenerationTask[] };
}

type RetryPlanJob = {
  status: string;
  tasks: Record<RetryableGenerationTask, { status: string }>;
  intake: { selectedProviders: AiCampaignSetupProvider[] };
};

export function buildGenerationRetryPlan(
  job: RetryPlanJob,
  input: RetryGenerationJobInput,
): { retryTasks: RetryableGenerationTask[]; resetTasks: RetryableGenerationTask[] } {
  if (job.status !== "failed" && job.status !== "partially_completed") {
    throw new GenerationJobStateConflictError(
      "Only failed or partially completed generation jobs can be retried.",
    );
  }

  const retryTasks = input.tasks ?? RETRYABLE_GENERATION_TASKS.filter(
    (task) => job.tasks[task].status === "failed",
  );
  if (!retryTasks.length) {
    throw new GenerationJobStateConflictError("This generation job has no failed tasks to retry.");
  }
  for (const task of retryTasks) {
    if (job.tasks[task].status !== "failed") {
      throw new GenerationJobStateConflictError(
        `Task ${task} is not failed; successful or running tasks cannot be restarted.`,
      );
    }
  }

  const reset = new Set<RetryableGenerationTask>(retryTasks);
  if (retryTasks.includes("businessContext")) {
    if (job.tasks.logo.status !== "succeeded") reset.add("logo");
    if (job.intake.selectedProviders.includes("googleAds") && job.tasks.googleAds.status !== "succeeded") reset.add("googleAds");
    if (job.intake.selectedProviders.includes("metaAds") && job.tasks.metaAds.status !== "succeeded") reset.add("metaAds");
  } else if (retryTasks.includes("logo")) {
    if (job.intake.selectedProviders.includes("googleAds") && job.tasks.googleAds.status !== "succeeded") reset.add("googleAds");
    if (job.intake.selectedProviders.includes("metaAds") && job.tasks.metaAds.status !== "succeeded") reset.add("metaAds");
  }

  return { retryTasks, resetTasks: [...reset] };
}

export async function retryGenerationJobForOwner(
  ownerUserId: string,
  jobId: string,
  input: RetryGenerationJobInput,
) {
  if (!Types.ObjectId.isValid(jobId)) throw new GenerationJobNotFoundError();
  const existing = await AiCampaignGenerationJobModel.findOne({ _id: jobId, ownerUserId }).exec();
  if (!existing) throw new GenerationJobNotFoundError();

  const plan = buildGenerationRetryPlan(existing.toObject() as unknown as RetryPlanJob, input);
  const conditions: Record<string, unknown> = {
    _id: jobId,
    ownerUserId,
    status: { $in: ["failed", "partially_completed"] },
  };
  for (const task of plan.retryTasks) conditions[`tasks.${task}.status`] = "failed";

  const set: Record<string, unknown> = {
    status: "queued",
  };
  const unset: Record<string, 1> = { lastError: 1, completedAt: 1, cancelledAt: 1 };
  for (const task of plan.resetTasks) {
    set[`tasks.${task}.status`] = task === "logo" ? "pending" :
      task === "businessContext" || existing.intake.selectedProviders.includes(task as AiCampaignSetupProvider)
        ? "queued"
        : "skipped";
    set[`tasks.${task}.attemptCount`] = 0;
    unset[`tasks.${task}.leaseToken`] = 1;
    unset[`tasks.${task}.leaseExpiresAt`] = 1;
    unset[`tasks.${task}.nextAttemptAt`] = 1;
    unset[`tasks.${task}.startedAt`] = 1;
    unset[`tasks.${task}.completedAt`] = 1;
    unset[`tasks.${task}.errorCode`] = 1;
    unset[`tasks.${task}.errorMessage`] = 1;
  }

  const updated = await AiCampaignGenerationJobModel.findOneAndUpdate(
    conditions,
    { $set: set, $unset: unset },
    { new: true, runValidators: true },
  ).exec();
  if (!updated) {
    throw new GenerationJobStateConflictError(
      "The generation job changed while retry was being requested. Refresh and try again.",
    );
  }
  return { job: publicJob(updated), retriedTasks: plan.retryTasks, resetTasks: plan.resetTasks };
}

export function buildGenerationCancellationPlan(
  tasks: Record<RetryableGenerationTask, { status: string }>,
): { cancelledTasks: RetryableGenerationTask[] } {
  return {
    cancelledTasks: RETRYABLE_GENERATION_TASKS.filter((task) =>
      tasks[task].status === "pending" ||
      tasks[task].status === "queued" ||
      tasks[task].status === "running",
    ),
  };
}

export async function cancelGenerationJobForOwner(ownerUserId: string, jobId: string) {
  if (!Types.ObjectId.isValid(jobId)) throw new GenerationJobNotFoundError();
  const existing = await AiCampaignGenerationJobModel.findOne({ _id: jobId, ownerUserId }).exec();
  if (!existing) throw new GenerationJobNotFoundError();
  if (existing.status === "cancelled") return { job: publicJob(existing), cancelled: false };
  if (existing.status === "completed") {
    throw new GenerationJobStateConflictError("A completed generation job cannot be cancelled.");
  }

  const now = new Date();

  // First make the parent job terminal. Atomic task claims include the job
  // status, so no new task can start after this compare-and-set succeeds.
  const cancelledJob = await AiCampaignGenerationJobModel.findOneAndUpdate(
    {
      _id: jobId,
      ownerUserId,
      status: { $nin: ["completed", "cancelled"] },
    },
    { $set: { status: "cancelled", cancelledAt: now } },
    { new: true, runValidators: true },
  ).exec();

  if (!cancelledJob) {
    const latest = await AiCampaignGenerationJobModel.findOne({ _id: jobId, ownerUserId }).exec();
    if (!latest) throw new GenerationJobNotFoundError();
    if (latest.status === "cancelled") return { job: publicJob(latest), cancelled: false };
    throw new GenerationJobStateConflictError("The generation job changed while cancellation was being requested.");
  }

  // Cancel each unfinished task with its own compare-and-set condition. A
  // task that completed concurrently remains succeeded, with its assets kept.
  const plan = buildGenerationCancellationPlan(
    cancelledJob.tasks as unknown as Record<RetryableGenerationTask, { status: string }>,
  );
  await Promise.all(plan.cancelledTasks.map(async (task) => {
    const taskPath = `tasks.${task}`;
    await AiCampaignGenerationJobModel.updateOne(
      {
        _id: jobId,
        ownerUserId,
        status: "cancelled",
        [`${taskPath}.status`]: { $in: ["pending", "queued", "running"] },
      },
      {
        $set: {
          [`${taskPath}.status`]: "cancelled",
          [`${taskPath}.completedAt`]: now,
        },
        $unset: {
          [`${taskPath}.leaseToken`]: 1,
          [`${taskPath}.leaseExpiresAt`]: 1,
          [`${taskPath}.nextAttemptAt`]: 1,
        },
      },
    ).exec();
  }));

  const finalJob = await AiCampaignGenerationJobModel.findOne({ _id: jobId, ownerUserId }).exec();
  return { job: publicJob(finalJob ?? cancelledJob), cancelled: true };
}
