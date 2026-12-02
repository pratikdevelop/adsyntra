import { createHash } from "node:crypto";
import { Types } from "mongoose";

import ProvisioningOperationModel, {
  type ProvisioningOperationDocument,
  type ProvisioningOperationKind,
  type ProvisioningOperationStatus,
  type ProvisioningProvider,
  type ProvisioningStep,
} from "../../models/provisioning-operation.model.js";

export class ProvisioningIdempotencyConflictError extends Error {
  constructor() {
    super("This idempotency key was already used with a different provisioning request.");
    this.name = "ProvisioningIdempotencyConflictError";
  }
}

export class ProvisioningOperationStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProvisioningOperationStateError";
  }
}

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return "[" + value.map(canonicalize).join(",") + "]";
  }
  const record = value as Record<string, unknown>;
  return "{" + Object.keys(record).sort()
    .map((key) => JSON.stringify(key) + ":" + canonicalize(record[key]))
    .join(",") + "}";
}

export function fingerprintProvisioningRequest(input: {
  onboardingRunId: string;
  provider: ProvisioningProvider;
  kind: ProvisioningOperationKind;
  setupSnapshot: Record<string, unknown>;
}): string {
  return createHash("sha256")
    .update(canonicalize(input))
    .digest("hex");
}

export interface CreateProvisioningOperationInput {
  clerkUserId: string;
  onboardingRunId: Types.ObjectId | string;
  provider: ProvisioningProvider;
  kind: ProvisioningOperationKind;
  idempotencyKey: string;
  /** Must contain only allowlisted preview fields; never pass OAuth tokens or secrets. */
  setupSnapshot: Record<string, unknown>;
  steps: Array<Pick<ProvisioningStep, "key">>;
}

function assertMatchingFingerprint(
  operation: ProvisioningOperationDocument,
  fingerprint: string,
): ProvisioningOperationDocument {
  if (operation.requestFingerprint !== fingerprint) {
    throw new ProvisioningIdempotencyConflictError();
  }
  return operation;
}

/**
 * Persists a customer-visible provisioning preview. This function does not call
 * Google or Meta and cannot create or modify provider assets.
 */
export async function createOrReuseProvisioningOperation(
  input: CreateProvisioningOperationInput,
): Promise<{ operation: ProvisioningOperationDocument; reused: boolean }> {
  const clerkUserId = input.clerkUserId.trim();
  const idempotencyKey = input.idempotencyKey.trim();

  if (!clerkUserId) throw new Error("Authenticated user ID is required.");
  if (!idempotencyKey || idempotencyKey.length > 128) {
    throw new Error("A valid provisioning idempotency key is required.");
  }
  if (!Types.ObjectId.isValid(input.onboardingRunId)) {
    throw new Error("A valid onboarding run ID is required.");
  }
  if (!input.steps.length || input.steps.length > 20) {
    throw new Error("A provisioning preview must contain between 1 and 20 steps.");
  }
  const stepKeys = input.steps.map((step) => step.key.trim());
  if (stepKeys.some((key) => !key || key.length > 80) ||
      new Set(stepKeys).size !== stepKeys.length) {
    throw new Error("Provisioning step keys must be unique, non-empty values.");
  }

  const requestFingerprint = fingerprintProvisioningRequest({
    onboardingRunId: String(input.onboardingRunId),
    provider: input.provider,
    kind: input.kind,
    setupSnapshot: input.setupSnapshot,
  });
  const filter = { clerkUserId, provider: input.provider, idempotencyKey };

  const existing = await ProvisioningOperationModel.findOne(filter).exec();
  if (existing) {
    return {
      operation: assertMatchingFingerprint(existing, requestFingerprint),
      reused: true,
    };
  }

  try {
    const operation = await ProvisioningOperationModel.create({
      ...filter,
      onboardingRunId: new Types.ObjectId(input.onboardingRunId),
      kind: input.kind,
      requestFingerprint,
      status: "awaiting_confirmation",
      setupSnapshot: input.setupSnapshot,
      steps: stepKeys.map((key) => ({ key, status: "pending" })),
    });
    return { operation, reused: false };
  } catch (error) {
    // A concurrent request with the same key may win the unique-index race.
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      const winner = await ProvisioningOperationModel.findOne(filter).exec();
      if (winner) {
        return {
          operation: assertMatchingFingerprint(winner, requestFingerprint),
          reused: true,
        };
      }
    }
    throw error;
  }
}

export async function getProvisioningOperationForUser(
  clerkUserId: string,
  operationId: string,
): Promise<ProvisioningOperationDocument | null> {
  if (!Types.ObjectId.isValid(operationId)) return null;
  return ProvisioningOperationModel.findOne({
    _id: operationId,
    clerkUserId,
  }).exec();
}

/** Records explicit customer approval; repeated approval is safe and idempotent. */
export async function confirmProvisioningOperation(
  clerkUserId: string,
  operationId: string,
): Promise<ProvisioningOperationDocument> {
  if (!Types.ObjectId.isValid(operationId)) {
    throw new ProvisioningOperationStateError("Invalid provisioning operation ID.");
  }

  const filter = {
    _id: operationId,
    clerkUserId,
    status: "awaiting_confirmation" as ProvisioningOperationStatus,
  };
  const confirmed = await ProvisioningOperationModel.findOneAndUpdate(
    filter,
    {
      $set: {
        status: "confirmed",
        customerConfirmedAt: new Date(),
      },
    },
    { new: true, runValidators: true },
  ).exec();

  if (confirmed) return confirmed;

  const existing = await getProvisioningOperationForUser(clerkUserId, operationId);
  if (!existing) {
    throw new ProvisioningOperationStateError("Provisioning operation was not found.");
  }
  if (existing.status === "confirmed" ||
      existing.status === "in_progress" ||
      existing.status === "partially_completed" ||
      existing.status === "completed") {
    return existing;
  }
  throw new ProvisioningOperationStateError(
    `Provisioning operation cannot be confirmed from status "${existing.status}".`,
  );
}

/**
 * Atomically claims a confirmed operation for a future provider worker.
 * This transition alone performs no provider API request.
 */
export async function claimConfirmedProvisioningOperation(
  clerkUserId: string,
  operationId: string,
): Promise<ProvisioningOperationDocument | null> {
  if (!Types.ObjectId.isValid(operationId)) return null;
  return ProvisioningOperationModel.findOneAndUpdate(
    {
      _id: operationId,
      clerkUserId,
      status: "confirmed",
    },
    {
      $set: { status: "in_progress", startedAt: new Date() },
      $inc: { attemptCount: 1 },
    },
    { new: true, runValidators: true },
  ).exec();
}
