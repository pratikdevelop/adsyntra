import { createHash, randomUUID } from "node:crypto";
import { Types } from "mongoose";

import ProvisioningOperationModel, {
  type ProvisioningOperationDocument,
  type ProvisioningOperationKind,
  type ProvisioningOperationStatus,
  type ProvisioningProvider,
  type ProvisioningStep,
} from "../../models/provisioning-operation.model.js";

export class ProvisioningIdempotencyConflictError extends Error {
  constructor(message = "This idempotency key was already used with a different provisioning request.") {
    super(message);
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

  // Prevent a user from creating multiple simultaneous operations for the
  // same provider asset by clicking repeatedly, using a new browser-generated
  // key, or starting another onboarding run. Matching details reuse the
  // existing preview; conflicting details require the current operation to
  // be resolved before another asset can be prepared.
  const activeOperation = await ProvisioningOperationModel.findOne({
    clerkUserId,
    status: {
      $in: [
        "awaiting_confirmation",
        "confirmed",
        "in_progress",
        "partially_completed",
        "requires_user_action",
        "reconciliation_required",
      ],
    },
  }).sort({ updatedAt: -1 }).exec();

  if (activeOperation) {
    if (
      activeOperation.provider !== input.provider ||
      activeOperation.kind !== input.kind
    ) {
      throw new ProvisioningIdempotencyConflictError(
        "Another account setup is still active. Complete or safely cancel it before starting a different provider setup.",
      );
    }
    if (canonicalize(activeOperation.setupSnapshot) !== canonicalize(input.setupSnapshot)) {
      throw new ProvisioningIdempotencyConflictError(
        "An account setup is already active with different details. Complete or safely cancel it before preparing changed details.",
      );
    }
    return { operation: activeOperation, reused: true };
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

      const activeWinner = await ProvisioningOperationModel.findOne({
        clerkUserId,
        status: {
          $in: [
            "awaiting_confirmation",
            "confirmed",
            "in_progress",
            "partially_completed",
            "requires_user_action",
            "reconciliation_required",
          ],
        },
      }).sort({ updatedAt: -1 }).exec();
      if (activeWinner) {
        if (
          activeWinner.provider !== input.provider ||
          activeWinner.kind !== input.kind ||
          canonicalize(activeWinner.setupSnapshot) !== canonicalize(input.setupSnapshot)
        ) {
          throw new ProvisioningIdempotencyConflictError(
            "Another account setup is already active. Complete or safely cancel it before preparing a different setup.",
          );
        }
        return { operation: activeWinner, reused: true };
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

export async function listProvisioningOperationsForRun(
  clerkUserId: string,
  onboardingRunId: string,
): Promise<ProvisioningOperationDocument[]> {
  if (!Types.ObjectId.isValid(onboardingRunId)) return [];
  return ProvisioningOperationModel.find({
    clerkUserId,
    $or: [
      { onboardingRunId: new Types.ObjectId(onboardingRunId) },
      {
        status: {
          $in: [
            "awaiting_confirmation",
            "confirmed",
            "in_progress",
            "partially_completed",
            "requires_user_action",
            "reconciliation_required",
          ],
        },
      },
    ],
  })
    .sort({ updatedAt: -1 })
    .limit(10)
    .exec();
}

/**
 * Cancels an operation only while no provider create side effect can have
 * started or succeeded. The state transition is atomic with the execution
 * lease claim so a concurrent execute request cannot race cancellation.
 */
export async function cancelProvisioningOperation(
  clerkUserId: string,
  operationId: string,
): Promise<ProvisioningOperationDocument> {
  if (!Types.ObjectId.isValid(operationId)) {
    throw new ProvisioningOperationStateError("Invalid provisioning operation ID.");
  }

  const cancelled = await ProvisioningOperationModel.findOneAndUpdate(
    {
      _id: operationId,
      clerkUserId,
      status: { $in: ["awaiting_confirmation", "confirmed", "requires_user_action"] },
      googleCustomerId: { $exists: false },
      businessPortfolioId: { $exists: false },
      adAccountId: { $exists: false },
      executionLockToken: { $exists: false },
      executionLeaseExpiresAt: { $exists: false },
      $and: [
        {
          steps: {
            $not: {
              $elemMatch: {
                status: { $in: ["in_progress", "reconciliation_required"] },
              },
            },
          },
        },
        {
          steps: {
            $not: {
              $elemMatch: {
                key: /^create_/,
                status: "completed",
              },
            },
          },
        },
        {
          steps: {
            $not: {
              $elemMatch: { providerResourceId: { $exists: true } },
            },
          },
        },
      ],
    },
    {
      $set: {
        status: "cancelled",
        cancelledAt: new Date(),
      },
      $unset: {
        activeStepKey: 1,
        lastError: 1,
      },
    },
    { new: true, runValidators: true },
  ).exec();

  if (cancelled) return cancelled;

  const existing = await getProvisioningOperationForUser(clerkUserId, operationId);
  if (!existing) {
    throw new ProvisioningOperationStateError("Provisioning operation was not found.");
  }
  throw new ProvisioningOperationStateError(
    "This operation has started or may have created a provider asset. Reconcile or complete it instead of cancelling.",
  );
}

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

export interface ProvisioningExecutionClaim {
  operation: ProvisioningOperationDocument;
  lockToken: string;
}

/**
 * Claims an approved operation for one synchronous execution attempt. A
 * lease prevents parallel requests from executing the same provider step.
 * Expired in-progress operations are deliberately NOT claimable here: they
 * must pass through provider reconciliation first because a create request
 * may have succeeded immediately before the process stopped.
 */
export async function claimProvisioningOperation(
  clerkUserId: string,
  operationId: string,
  leaseMs = 5 * 60 * 1000,
): Promise<ProvisioningExecutionClaim | null> {
  if (!Types.ObjectId.isValid(operationId)) return null;
  const lockToken = randomUUID();
  const now = new Date();
  const operation = await ProvisioningOperationModel.findOneAndUpdate(
    {
      _id: operationId,
      clerkUserId,
      status: { $in: ["confirmed", "partially_completed"] },
      $or: [
        { executionLeaseExpiresAt: { $exists: false } },
        { executionLeaseExpiresAt: null },
        { executionLeaseExpiresAt: { $lte: now } },
      ],
    },
    {
      $set: {
        status: "in_progress",
        executionLockToken: lockToken,
        executionLeaseExpiresAt: new Date(now.getTime() + leaseMs),
        startedAt: now,
        lastHeartbeatAt: now,
      },
      $inc: { attemptCount: 1 },
    },
    { new: true, runValidators: true },
  ).select("+executionLockToken").exec();

  return operation ? { operation, lockToken } : null;
}

/**
 * Claims an expired in-progress operation for read-only reconciliation. This
 * never permits another create request to be sent.
 */
export async function claimProvisioningReconciliation(
  clerkUserId: string,
  operationId: string,
  leaseMs = 2 * 60 * 1000,
): Promise<ProvisioningExecutionClaim | null> {
  if (!Types.ObjectId.isValid(operationId)) return null;
  const lockToken = randomUUID();
  const now = new Date();
  const operation = await ProvisioningOperationModel.findOneAndUpdate(
    {
      _id: operationId,
      clerkUserId,
      $or: [
        { status: "reconciliation_required" },
        {
          status: "in_progress",
          executionLeaseExpiresAt: { $lte: now },
        },
      ],
      $and: [
        { $or: [{ executionLeaseExpiresAt: { $exists: false } }, { executionLeaseExpiresAt: null }, { executionLeaseExpiresAt: { $lte: now } }] },
      ],
    },
    {
      $set: {
        status: "reconciliation_required",
        executionLockToken: lockToken,
        executionLeaseExpiresAt: new Date(now.getTime() + leaseMs),
        reconciliationRequiredAt: now,
        lastHeartbeatAt: now,
      },
      $inc: { attemptCount: 1 },
    },
    { new: true, runValidators: true },
  ).select("+executionLockToken").exec();

  return operation ? { operation, lockToken } : null;
}

export async function markProvisioningStepStarted(input: {
  clerkUserId: string;
  operationId: string;
  lockToken: string;
  stepKey: string;
  externalReference?: string;
}): Promise<void> {
  const now = new Date();
  const result = await ProvisioningOperationModel.updateOne(
    {
      _id: input.operationId,
      clerkUserId: input.clerkUserId,
      status: "in_progress",
      executionLockToken: input.lockToken,
      "steps.key": input.stepKey,
    },
    {
      $set: {
        activeStepKey: input.stepKey,
        lastHeartbeatAt: now,
        "steps.$.status": "in_progress",
        "steps.$.startedAt": now,
        ...(input.externalReference ? { "steps.$.externalReference": input.externalReference } : {}),
      },
      $inc: { "steps.$.attemptCount": 1 },
    },
  ).exec();

  if (result.matchedCount !== 1) {
    throw new ProvisioningOperationStateError("The operation execution lease was lost or the requested step does not exist.");
  }
}

export async function markProvisioningStepCompleted(input: {
  clerkUserId: string;
  operationId: string;
  lockToken: string;
  stepKey: string;
  providerResourceId?: string;
  message?: string;
}): Promise<void> {
  let resourceField: "googleCustomerId" | "businessPortfolioId" | "adAccountId" | undefined;
  if (input.providerResourceId) {
    const operation = await ProvisioningOperationModel.findOne({
      _id: input.operationId,
      clerkUserId: input.clerkUserId,
      status: "in_progress",
      executionLockToken: input.lockToken,
    }).select("+executionLockToken").exec();
    if (!operation) {
      throw new ProvisioningOperationStateError("The operation execution lease was lost before its provider resource ID could be saved.");
    }
    resourceField = operation.provider === "google"
      ? "googleCustomerId"
      : operation.kind === "meta_create_business_portfolio"
        ? "businessPortfolioId"
        : "adAccountId";
  }

  const now = new Date();
  const set: Record<string, unknown> = {
    activeStepKey: null,
    lastHeartbeatAt: now,
    "steps.$.status": "completed",
    "steps.$.completedAt": now,
  };
  if (input.providerResourceId) {
    set["steps.$.providerResourceId"] = input.providerResourceId;
    if (resourceField) set[resourceField] = input.providerResourceId;
  }
  if (input.message) set["steps.$.message"] = input.message;

  const result = await ProvisioningOperationModel.updateOne(
    {
      _id: input.operationId,
      clerkUserId: input.clerkUserId,
      status: "in_progress",
      executionLockToken: input.lockToken,
      "steps.key": input.stepKey,
    },
    { $set: set },
  ).exec();

  if (result.matchedCount !== 1) {
    throw new ProvisioningOperationStateError("The operation execution lease was lost while completing a step.");
  }
}

export async function recordProvisioningStepFailure(input: {
  clerkUserId: string;
  operationId: string;
  lockToken: string;
  stepKey: string;
  code: string;
  message: string;
  retryable: boolean;
  outcomeAmbiguous: boolean;
}): Promise<ProvisioningOperationStatus> {
  const now = new Date();
  const operationStatus: ProvisioningOperationStatus = input.outcomeAmbiguous
    ? "reconciliation_required"
    : "requires_user_action";
  const stepStatus = input.outcomeAmbiguous ? "reconciliation_required" : "failed";

  const result = await ProvisioningOperationModel.findOneAndUpdate(
    {
      _id: input.operationId,
      clerkUserId: input.clerkUserId,
      status: "in_progress",
      executionLockToken: input.lockToken,
      "steps.key": input.stepKey,
    },
    {
      $set: {
        status: operationStatus,
        activeStepKey: null,
        ...(input.outcomeAmbiguous ? { reconciliationRequiredAt: now } : {}),
        "steps.$.status": stepStatus,
        "steps.$.lastErrorCode": input.code.slice(0, 100),
        "steps.$.message": input.message.slice(0, 500),
        lastError: {
          code: input.code.slice(0, 100),
          message: input.message.slice(0, 500),
          retryable: input.retryable,
          occurredAt: now,
        },
      },
      $unset: {
        executionLockToken: 1,
        executionLeaseExpiresAt: 1,
      },
    },
    { new: true, runValidators: true },
  ).exec();

  if (!result) throw new ProvisioningOperationStateError("The operation execution lease was lost while recording a failure.");
  return operationStatus;
}

export async function finishProvisioningOperation(input: {
  clerkUserId: string;
  operationId: string;
  lockToken: string;
  status: "completed" | "partially_completed" | "requires_user_action";
  message?: string;
}): Promise<ProvisioningOperationDocument> {
  const now = new Date();
  const set: Record<string, unknown> = {
    status: input.status,
    activeStepKey: null,
    lastHeartbeatAt: now,
  };
  if (input.status === "completed") set.completedAt = now;
  if (input.message) {
    set["lastError.message"] = input.message.slice(0, 500);
  }

  const operation = await ProvisioningOperationModel.findOneAndUpdate(
    {
      _id: input.operationId,
      clerkUserId: input.clerkUserId,
      status: "in_progress",
      executionLockToken: input.lockToken,
    },
    {
      $set: set,
      $unset: {
        executionLockToken: 1,
        executionLeaseExpiresAt: 1,
      },
    },
    { new: true, runValidators: true },
  ).exec();

  if (!operation) throw new ProvisioningOperationStateError("The operation execution lease was lost before completion.");
  return operation;
}

/**
 * Resumes an expired operation when the interrupted step was not a provider
 * create call. Preflight, invitation and verification steps are safe to rerun:
 * adapters re-check current state before any side effect.
 */
export async function resumeSafeProvisioningInterruption(input: {
  clerkUserId: string;
  operationId: string;
  lockToken: string;
  stepKey?: string;
}): Promise<ProvisioningOperationDocument> {
  const filter: Record<string, unknown> = {
    _id: input.operationId,
    clerkUserId: input.clerkUserId,
    status: "reconciliation_required",
    executionLockToken: input.lockToken,
  };
  if (input.stepKey) {
    filter.steps = {
      $elemMatch: {
        key: input.stepKey,
        status: { $in: ["in_progress", "reconciliation_required"] },
      },
    };
  }

  const set: Record<string, unknown> = {
    status: "partially_completed",
    activeStepKey: null,
    lastHeartbeatAt: new Date(),
  };
  if (input.stepKey) {
    set["steps.$.status"] = "pending";
    set["steps.$.message"] =
      "The previous request ended before this non-create step was recorded. AdSyntra safely rechecks it before continuing.";
  }

  const operation = await ProvisioningOperationModel.findOneAndUpdate(
    filter,
    {
      $set: set,
      $unset: {
        executionLockToken: 1,
        executionLeaseExpiresAt: 1,
        reconciliationRequiredAt: 1,
      },
    },
    { new: true, runValidators: true },
  ).exec();

  if (!operation) {
    throw new ProvisioningOperationStateError(
      "The safe operation-resume lease was lost or the interrupted step changed.",
    );
  }
  return operation;
}

export async function resolveProvisioningReconciliation(input: {
  clerkUserId: string;
  operationId: string;
  lockToken: string;
  stepKey: string;
  resolution: "found" | "not_found" | "unknown";
  providerResourceId?: string;
  message: string;
}): Promise<ProvisioningOperationDocument> {
  const operation = await ProvisioningOperationModel.findOne({
    _id: input.operationId,
    clerkUserId: input.clerkUserId,
    status: "reconciliation_required",
    executionLockToken: input.lockToken,
    "steps.key": input.stepKey,
  }).select("+executionLockToken").exec();

  if (!operation) throw new ProvisioningOperationStateError("The operation reconciliation lease was lost.");

  const step = operation.steps.find((item) => item.key === input.stepKey);
  if (!step) throw new ProvisioningOperationStateError("The provisioning step was not found.");

  if (input.resolution === "found") {
    if (!input.providerResourceId) {
      throw new ProvisioningOperationStateError("A verified provider resource ID is required to resolve a found resource.");
    }
    step.status = "completed";
    step.providerResourceId = input.providerResourceId;
    step.completedAt = new Date();
    step.message = input.message.slice(0, 500);
    if (operation.provider === "google") operation.googleCustomerId = input.providerResourceId;
    else if (operation.kind === "meta_create_business_portfolio") operation.businessPortfolioId = input.providerResourceId;
    else operation.adAccountId = input.providerResourceId;
    operation.status = "partially_completed";
  } else if (input.resolution === "not_found") {
    // The adapter may report not_found only after a provider read that can
    // reliably prove the tagged resource is absent. The next execution attempt
    // can then safely repeat the idempotently tagged create request.
    step.status = "pending";
    step.message = input.message.slice(0, 500);
    step.lastErrorCode = undefined;
    operation.status = "partially_completed";
  } else {
    // Keep the operation in the reconciliation queue. A transiently stale
    // provider inventory must not make the operation unrecoverable or permit
    // a retry of a create request whose outcome is still unknown.
    operation.status = "reconciliation_required";
    step.status = "reconciliation_required";
    step.message = input.message.slice(0, 500);
  }

  operation.activeStepKey = undefined;
  operation.executionLockToken = undefined;
  operation.executionLeaseExpiresAt = undefined;
  operation.reconciliationRequiredAt = undefined;
  operation.lastHeartbeatAt = new Date();
  await operation.save();
  return operation;
}
