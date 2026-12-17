import { createHash } from "node:crypto";
import { Types } from "mongoose";
import AiCampaignGenerationJobModel, {
  type AiCampaignGenerationJobDocument,
} from "../models/ai-campaign-generation-job.model.js";
import {
  validateAiCampaignSetupIntake,
  AiCampaignSetupValidationError,
} from "../ai-campaign-setup/ai-campaign-setup.validation.js";
import type {
  AiCampaignSetupIntake,
  AiCampaignSetupProvider,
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
  const allowed = ["draftId", "templateId", "templateVersion", "idempotencyKey", "intake"];
  const unexpected = Object.keys(body).find((key) => !allowed.includes(key));
  if (unexpected) {
    throw new AiCampaignSetupValidationError(`Unsupported generation job field: ${unexpected}.`);
  }

  const draftId = requiredString(body.draftId, "draftId", 128);
  const templateId = requiredString(body.templateId, "templateId", 128);
  const templateVersion = requiredString(body.templateVersion, "templateVersion", 64);
  const idempotencyKey = requiredString(body.idempotencyKey, "idempotencyKey", 128);
  const intake = validateAiCampaignSetupIntake(body.intake);
  return { draftId, templateId, templateVersion, idempotencyKey, intake };
}

function fingerprint(input: StartGenerationJobInput, providers: AiCampaignSetupProvider[]): string {
  const canonical = JSON.stringify({
    draftId: input.draftId,
    templateId: input.templateId,
    templateVersion: input.templateVersion,
    intake: {
      ...input.intake,
      selectedProviders: providers,
    },
  });
  return createHash("sha256").update(canonical).digest("hex");
}

function emptyTask(status: "pending" | "skipped" = "pending") {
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
  return value;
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
  }).exec();

  if (existing) {
    if (existing.requestFingerprint !== requestFingerprint) {
      throw new GenerationJobConflictError(
        "This idempotency key is already associated with a different campaign generation request.",
      );
    }
    return { job: publicJob(existing), reused: true };
  }

  try {
    const job = await AiCampaignGenerationJobModel.create({
      ownerUserId,
      draftId: input.draftId,
      templateId: input.templateId,
      templateVersion: input.templateVersion,
      idempotencyKey: input.idempotencyKey,
      requestFingerprint,
      status: "queued",
      intake: { ...input.intake, selectedProviders: providers },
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
      }).exec();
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
  }).exec();
  if (!job) throw new GenerationJobNotFoundError();
  return publicJob(job);
}
