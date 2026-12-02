import { Types } from "mongoose";

import ProvisioningOperationModel from "../../models/provisioning-operation.model.js";
import {
  claimProvisioningOperation,
  claimProvisioningReconciliation,
  finishProvisioningOperation,
  getProvisioningOperationForUser,
  markProvisioningStepCompleted,
  markProvisioningStepStarted,
  recordProvisioningStepFailure,
  resolveProvisioningReconciliation,
  resumeSafeProvisioningInterruption,
  ProvisioningOperationStateError,
} from "./provisioning-operation.service.js";
import {
  getProvisioningAdapter,
  ProviderProvisioningError,
  type ProvisioningAdapterContext,
} from "./provider-provisioning.adapters.js";

function contextFromOperation(operation: {
  clerkUserId: string;
  id: string;
  kind: string;
  setupSnapshot: Record<string, unknown>;
}): ProvisioningAdapterContext {
  return {
    clerkUserId: operation.clerkUserId,
    operationId: operation.id,
    kind: operation.kind,
    setupSnapshot: operation.setupSnapshot,
  };
}

function findStepKey(operation: {
  steps: Array<{ key: string }>;
}, kind: "preflight" | "create" | "invite" | "verify"): string {
  const matcher = kind === "preflight"
    ? /review_.*details$/
    : kind === "create"
      ? /^create_/
      : kind === "invite"
        ? /^invite_/
        : /rediscover_and_verify_/;
  const step = operation.steps.find((item) => matcher.test(item.key));
  if (!step) throw new ProvisioningOperationStateError(`The ${kind} step is missing from the provisioning operation.`);
  return step.key;
}

function getProviderResourceId(operation: {
  provider: "google" | "meta";
  kind: string;
  googleCustomerId?: string;
  businessPortfolioId?: string;
  adAccountId?: string;
  steps: Array<{ key: string; providerResourceId?: string }>;
}): string | null {
  if (operation.provider === "google") return operation.googleCustomerId ?? null;
  if (operation.kind === "meta_create_business_portfolio") return operation.businessPortfolioId ?? null;
  if (operation.kind === "meta_create_ad_account") return operation.adAccountId ?? null;
  const createStep = operation.steps.find((step) => step.key.startsWith("create_"));
  return createStep?.providerResourceId ?? null;
}

function serializeSafeOperation(operation: Awaited<ReturnType<typeof getProvisioningOperationForUser>>) {
  if (!operation) return null;
  return {
    id: operation.id,
    onboardingRunId: String(operation.onboardingRunId),
    provider: operation.provider,
    kind: operation.kind,
    status: operation.status,
    setupSnapshot: operation.setupSnapshot,
    steps: operation.steps.map((step) => ({
      key: step.key,
      status: step.status,
      ...(step.providerResourceId ? { providerResourceId: step.providerResourceId } : {}),
      ...(step.message ? { message: step.message } : {}),
      ...(step.attemptCount ? { attemptCount: step.attemptCount } : {}),
      ...(step.completedAt ? { completedAt: step.completedAt } : {}),
    })),
    ...(operation.customerConfirmedAt ? { customerConfirmedAt: operation.customerConfirmedAt } : {}),
    ...(operation.startedAt ? { startedAt: operation.startedAt } : {}),
    ...(operation.completedAt ? { completedAt: operation.completedAt } : {}),
    attemptCount: operation.attemptCount,
    ...(operation.googleCustomerId ? { googleCustomerId: operation.googleCustomerId } : {}),
    ...(operation.businessPortfolioId ? { businessPortfolioId: operation.businessPortfolioId } : {}),
    ...(operation.adAccountId ? { adAccountId: operation.adAccountId } : {}),
    ...(operation.lastError ? {
      lastError: {
        code: operation.lastError.code,
        message: operation.lastError.message,
        retryable: operation.lastError.retryable,
        occurredAt: operation.lastError.occurredAt,
      },
    } : {}),
    createdAt: operation.createdAt,
    updatedAt: operation.updatedAt,
  };
}

export class ProvisioningExecutionConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProvisioningExecutionConflictError";
  }
}

/**
 * Runs a confirmed operation synchronously under a database execution lease.
 * Each provider side effect is followed by immediate resource-ID persistence.
 * Ambiguous create responses stop the workflow and require read-only
 * reconciliation; a create request is never automatically repeated.
 */
export async function executeProvisioningOperation(
  clerkUserId: string,
  operationId: string,
): Promise<ReturnType<typeof serializeSafeOperation>> {
  if (!Types.ObjectId.isValid(operationId)) {
    throw new ProvisioningOperationStateError("Invalid provisioning operation ID.");
  }

  const existing = await getProvisioningOperationForUser(clerkUserId, operationId);
  if (!existing) throw new ProvisioningOperationStateError("Provisioning operation was not found.");
  if (existing.status === "completed") return serializeSafeOperation(existing);
  if (existing.status === "reconciliation_required") {
    throw new ProvisioningExecutionConflictError("This operation needs provider reconciliation before execution can continue.");
  }

  const claim = await claimProvisioningOperation(clerkUserId, operationId);
  if (!claim) {
    const latest = await getProvisioningOperationForUser(clerkUserId, operationId);
    if (latest?.status === "in_progress") {
      throw new ProvisioningExecutionConflictError("This provisioning operation is already being processed.");
    }
    if (latest?.status === "requires_user_action") {
      throw new ProvisioningExecutionConflictError("Resolve the provider action, then request a safe retry.");
    }
    throw new ProvisioningExecutionConflictError("Only a confirmed or safely partially completed operation can be executed.");
  }

  const { operation, lockToken } = claim;
  const adapter = getProvisioningAdapter(operation.provider, operation.kind);
  const context = contextFromOperation(operation);
  let activeStepKey = findStepKey(operation, "preflight");

  try {
    const latestOperation = await getProvisioningOperationForUser(clerkUserId, operationId);
    if (!latestOperation) throw new ProvisioningOperationStateError("Provisioning operation was not found.");

    const preflightStep = latestOperation.steps.find((step) => step.key === activeStepKey);
    if (preflightStep?.status !== "completed") {
      await markProvisioningStepStarted({
        clerkUserId, operationId, lockToken, stepKey: activeStepKey,
      });
      const preflight = await adapter.preflight(context);
      await markProvisioningStepCompleted({
        clerkUserId, operationId, lockToken, stepKey: activeStepKey,
        message: preflight.existingResourceId
          ? "The exact AdSyntra-tagged provider asset already exists and will be reused."
          : "Current provider permissions, eligibility and duplicate inventory checks passed.",
      });

      if (preflight.existingResourceId) {
        activeStepKey = findStepKey(operation, "create");
        await markProvisioningStepStarted({
          clerkUserId, operationId, lockToken, stepKey: activeStepKey,
        });
        await markProvisioningStepCompleted({
          clerkUserId, operationId, lockToken, stepKey: activeStepKey,
          providerResourceId: preflight.existingResourceId,
          message: "An existing AdSyntra-tagged asset for this customer was reused; no second asset was created.",
        });
      }
    }

    let current = await getProvisioningOperationForUser(clerkUserId, operationId);
    if (!current) throw new ProvisioningOperationStateError("Provisioning operation disappeared during execution.");

    activeStepKey = findStepKey(current, "create");
    const createStep = current.steps.find((step) => step.key === activeStepKey);
    if (createStep?.status !== "completed") {
      await markProvisioningStepStarted({
        clerkUserId, operationId, lockToken, stepKey: activeStepKey,
        externalReference: `adsyntra:${operationId}`,
      });
      try {
        const created = await adapter.create(context);
        await markProvisioningStepCompleted({
          clerkUserId, operationId, lockToken, stepKey: activeStepKey,
          providerResourceId: created.resourceId,
          message: "The provider returned a resource ID. AdSyntra saved it before verification.",
        });
      } catch (error) {
        const providerError = error instanceof ProviderProvisioningError
          ? error
          : new ProviderProvisioningError(
              error instanceof Error ? error.message : "Provider creation returned an unexpected error.",
              "PROVIDER_CREATE_OUTCOME_UNKNOWN",
              false,
              true,
            );
        await recordProvisioningStepFailure({
          clerkUserId,
          operationId,
          lockToken,
          stepKey: activeStepKey,
          code: providerError.code,
          message: providerError.message,
          retryable: providerError.retryable,
          outcomeAmbiguous: providerError.outcomeAmbiguous,
        });
        const afterFailure = await getProvisioningOperationForUser(clerkUserId, operationId);
        return serializeSafeOperation(afterFailure);
      }
    }

    current = await getProvisioningOperationForUser(clerkUserId, operationId);
    if (!current) throw new ProvisioningOperationStateError("Provisioning operation disappeared before verification.");
    const resourceId = getProviderResourceId(current);
    if (!resourceId) {
      throw new ProvisioningOperationStateError("The provider resource ID was not saved; reconciliation is required before continuing.");
    }

    const inviteStep = current.steps.find((step) => /^invite_/.test(step.key));
    if (inviteStep && inviteStep.status !== "completed") {
      activeStepKey = inviteStep.key;
      if (!adapter.inviteCustomer) {
        throw new ProvisioningOperationStateError("The selected provider adapter does not support the configured customer invitation step.");
      }
      await markProvisioningStepStarted({
        clerkUserId, operationId, lockToken, stepKey: activeStepKey,
      });
      await adapter.inviteCustomer(context, resourceId);
      await markProvisioningStepCompleted({
        clerkUserId, operationId, lockToken, stepKey: activeStepKey,
        message: "The customer Admin invitation was created or an existing active invitation was confirmed.",
      });
      current = await getProvisioningOperationForUser(clerkUserId, operationId);
      if (!current) throw new ProvisioningOperationStateError("Provisioning operation disappeared after the customer invitation.");
    }

    activeStepKey = findStepKey(current, "verify");
    const verifyStep = current.steps.find((step) => step.key === activeStepKey);
    if (verifyStep?.status !== "completed") {
      await markProvisioningStepStarted({
        clerkUserId, operationId, lockToken, stepKey: activeStepKey,
      });
      await adapter.verify(context, resourceId);
      await markProvisioningStepCompleted({
        clerkUserId, operationId, lockToken, stepKey: activeStepKey,
        providerResourceId: resourceId,
        message: "The provider asset was rediscovered and verified.",
      });
    }

    const completed = await finishProvisioningOperation({
      clerkUserId,
      operationId,
      lockToken,
      status: "completed",
      message: "Provider asset creation and verification completed.",
    });
    return serializeSafeOperation(completed);
  } catch (error) {
    if (error instanceof ProvisioningOperationStateError ||
        error instanceof ProvisioningExecutionConflictError) {
      // These are state/lease errors, not provider errors. Do not attempt
      // another transition after the lease may have been lost.
      throw error;
    }

    const providerError = error instanceof ProviderProvisioningError
      ? error
      : new ProviderProvisioningError(
          error instanceof Error ? error.message : "Provisioning execution failed.",
          "PROVISIONING_EXECUTION_FAILED",
          false,
          activeStepKey.startsWith("create_"),
        );

    const latest = await getProvisioningOperationForUser(clerkUserId, operationId);
    const failedStep = latest?.steps.find((step) => step.key === activeStepKey);
    if (failedStep?.status === "in_progress") {
      await recordProvisioningStepFailure({
        clerkUserId,
        operationId,
        lockToken,
        stepKey: activeStepKey,
        code: providerError.code,
        message: providerError.message,
        retryable: providerError.retryable,
        outcomeAmbiguous: providerError.outcomeAmbiguous,
      });
    } else {
      await finishProvisioningOperation({
        clerkUserId,
        operationId,
        lockToken,
        status: latest?.steps.some((step) => step.status === "completed")
          ? "partially_completed"
          : "requires_user_action",
        message: providerError.message,
      });
    }
    const afterFailure = await getProvisioningOperationForUser(clerkUserId, operationId);
    return serializeSafeOperation(afterFailure);
  }
}

/**
 * Read-only recovery path for a timeout or process interruption during create.
 * It asks the provider to locate the deterministic operation marker and will
 * never issue a second create request.
 */
export async function reconcileProvisioningOperation(
  clerkUserId: string,
  operationId: string,
): Promise<ReturnType<typeof serializeSafeOperation>> {
  if (!Types.ObjectId.isValid(operationId)) {
    throw new ProvisioningOperationStateError("Invalid provisioning operation ID.");
  }

  const claim = await claimProvisioningReconciliation(clerkUserId, operationId);
  if (!claim) {
    const operation = await getProvisioningOperationForUser(clerkUserId, operationId);
    if (!operation) throw new ProvisioningOperationStateError("Provisioning operation was not found.");
    if (operation.status !== "reconciliation_required" && operation.status !== "in_progress") {
      throw new ProvisioningExecutionConflictError("This operation is not awaiting provider reconciliation.");
    }
    throw new ProvisioningExecutionConflictError("Another reconciliation request currently owns this operation.");
  }

  const { operation, lockToken } = claim;
  const createStepKey = findStepKey(operation, "create");
  const interruptedStep = operation.steps.find((step) =>
    step.status === "in_progress" || step.status === "reconciliation_required",
  );
  const createStep = operation.steps.find((step) => step.key === createStepKey);
  const createOutcomeIsAmbiguous =
    createStep?.status === "in_progress" ||
    createStep?.status === "reconciliation_required" ||
    operation.activeStepKey === createStepKey;

  if (!createOutcomeIsAmbiguous) {
    await resumeSafeProvisioningInterruption({
      clerkUserId,
      operationId,
      lockToken,
      ...(interruptedStep ? { stepKey: interruptedStep.key } : {}),
    });
    return await executeProvisioningOperation(clerkUserId, operationId);
  }

  const adapter = getProvisioningAdapter(operation.provider, operation.kind);
  const context = contextFromOperation(operation);

  try {
    const result = await adapter.reconcile(context);
    const resolved = await resolveProvisioningReconciliation({
      clerkUserId,
      operationId,
      lockToken,
      stepKey: createStepKey,
      resolution: result.resolution,
      ...(result.resolution === "found" ? { providerResourceId: result.resourceId } : {}),
      message: result.message,
    });

    if (result.resolution === "found") {
      return await executeProvisioningOperation(clerkUserId, operationId);
    }
    return serializeSafeOperation(resolved);
  } catch (error) {
    const latest = await getProvisioningOperationForUser(clerkUserId, operationId);
    if (latest?.status === "reconciliation_required") {
      await resolveProvisioningReconciliation({
        clerkUserId,
        operationId,
        lockToken,
        stepKey: createStepKey,
        resolution: "unknown",
        message: error instanceof Error
          ? `Provider reconciliation failed: ${error.message}`
          : "Provider reconciliation failed. No new create request was sent.",
      });
    }
    const afterFailure = await getProvisioningOperationForUser(clerkUserId, operationId);
    return serializeSafeOperation(afterFailure);
  }
}

export async function retryProvisioningOperation(
  clerkUserId: string,
  operationId: string,
): Promise<ReturnType<typeof serializeSafeOperation>> {
  if (!Types.ObjectId.isValid(operationId)) {
    throw new ProvisioningOperationStateError("Invalid provisioning operation ID.");
  }

  const operation = await ProvisioningOperationModel.findOneAndUpdate(
    {
      _id: operationId,
      clerkUserId,
      status: "requires_user_action",
      executionLockToken: { $exists: false },
      executionLeaseExpiresAt: { $exists: false },
      steps: {
        $not: {
          $elemMatch: {
            status: { $in: ["reconciliation_required", "in_progress"] },
          },
        },
      },
    },
    {
      $set: {
        status: "confirmed",
        activeStepKey: null,
        "steps.$[failed].status": "pending",
        "steps.$[failed].message":
          "The previous provider blocker was acknowledged as resolved; this step will be checked again before execution.",
      },
      $unset: {
        lastError: 1,
        "steps.$[failed].lastErrorCode": 1,
      },
    },
    {
      new: true,
      runValidators: true,
      arrayFilters: [{ "failed.status": "failed" }],
    },
  ).exec();

  if (!operation) {
    const existing = await getProvisioningOperationForUser(clerkUserId, operationId);
    if (!existing) throw new ProvisioningOperationStateError("Provisioning operation was not found.");
    throw new ProvisioningExecutionConflictError(
      "Only a known failure without an active lease or ambiguous provider outcome can be safely retried.",
    );
  }

  return serializeSafeOperation(operation);
}
