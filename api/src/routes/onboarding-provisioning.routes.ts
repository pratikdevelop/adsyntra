import { Router, type Request, type Response } from "express";
import { Types } from "mongoose";
import { getAuth } from "@clerk/express";

import OnboardingRunModel from "../models/onboarding-run.model.js";
import {
  PROVISIONING_OPERATION_KINDS,
  PROVISIONING_PROVIDERS,
  type ProvisioningOperationKind,
  type ProvisioningProvider,
} from "../models/provisioning-operation.model.js";
import {
  cancelProvisioningOperation,
  confirmProvisioningOperation,
  createOrReuseProvisioningOperation,
  getProvisioningOperationForUser,
  listProvisioningOperationsForRun,
  ProvisioningIdempotencyConflictError,
  ProvisioningOperationStateError,
} from "../services/onboarding/provisioning-operation.service.js";
import {
  executeProvisioningOperation,
  reconcileProvisioningOperation,
  retryProvisioningOperation,
  ProvisioningExecutionConflictError,
} from "../services/onboarding/provisioning-coordinator.service.js";

const router = Router();

type SetupSnapshot = Record<string, string>;
type RequestRecord = Record<string, unknown>;

function getAuthenticatedUserId(req: Request): string | null {
  const auth = getAuth(req);
  return auth.isAuthenticated && auth.userId ? auth.userId : null;
}

function sendError(res: Response, status: number, message: string) {
  return res.status(status).json({ success: false, message });
}

function asRecord(value: unknown, label: string): RequestRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return value as RequestRecord;
}

function assertOnlyKeys(record: RequestRecord, allowed: readonly string[], label: string): void {
  const unsupported = Object.keys(record).find((key) => !allowed.includes(key));
  if (unsupported) throw new Error(`${label} contains an unsupported field: ${unsupported}.`);
}

function boundedString(
  record: RequestRecord,
  key: string,
  maxLength: number,
): string {
  const value = record[key];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${key} is required.`);
  }
  const normalized = value.trim();
  if (normalized.length > maxLength) {
    throw new Error(`${key} must be ${maxLength} characters or fewer.`);
  }
  return normalized;
}

function validateTimeZone(value: string): void {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date(0));
  } catch {
    throw new Error("timeZone must be a valid IANA time-zone identifier.");
  }
}

function parseSetupSnapshot(
  provider: ProvisioningProvider,
  kind: ProvisioningOperationKind,
  value: unknown,
): SetupSnapshot {
  const record = asRecord(value, "setupSnapshot");
  const allowedByKind: Record<ProvisioningOperationKind, readonly string[]> = {
    google_create_client_account: ["customerName", "customerAdminEmail", "currencyCode", "timeZone"],
    meta_create_business_portfolio: ["businessName", "primaryPageId", "vertical", "timeZone"],
    meta_create_ad_account: [
      "businessPortfolioId",
      "accountName",
      "currency",
      "timeZone",
      "endAdvertiser",
      "mediaAgency",
      "partner",
    ],
  };
  assertOnlyKeys(record, allowedByKind[kind], "setupSnapshot");

  const expectedProvider = kind === "google_create_client_account" ? "google" : "meta";
  if (provider !== expectedProvider) {
    throw new Error("The provisioning kind does not belong to the selected provider.");
  }

  const snapshot: SetupSnapshot = {};
  for (const key of allowedByKind[kind]) {
    const maxLength = key === "primaryPageId" || key === "businessPortfolioId"
      ? 32
      : key === "timeZone"
        ? 100
        : key === "vertical"
          ? 80
          : key === "customerAdminEmail"
            ? 320
            : key === "endAdvertiser" || key === "mediaAgency" || key === "partner"
              ? 128
              : 160;
    snapshot[key] = boundedString(record, key, maxLength);
  }

  const timeZone = snapshot.timeZone;
  if (timeZone) validateTimeZone(timeZone);

  if (kind === "google_create_client_account") {
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(snapshot.customerAdminEmail ?? "")) {
      throw new Error("customerAdminEmail must be a valid email address for the Google Ads Admin invitation.");
    }
    if (!/^[A-Z]{3}$/.test(snapshot.currencyCode ?? "")) {
      throw new Error("currencyCode must be a three-letter uppercase currency code.");
    }
  }

  if (kind === "meta_create_business_portfolio" &&
      !/^\d{5,32}$/.test(snapshot.primaryPageId ?? "")) {
    throw new Error("primaryPageId must be a numeric Facebook Page ID.");
  }

  if (kind === "meta_create_business_portfolio") {
    const verticals = new Set([
      "ADVERTISING", "AUTOMOTIVE", "CONSUMER_PACKAGED_GOODS", "ECOMMERCE",
      "EDUCATION", "ENERGY_AND_UTILITIES", "ENTERTAINMENT_AND_MEDIA",
      "FINANCIAL_SERVICES", "GAMING", "GOVERNMENT_AND_POLITICS", "MARKETING",
      "ORGANIZATIONS_AND_ASSOCIATIONS", "PROFESSIONAL_SERVICES", "RETAIL",
      "TECHNOLOGY", "TELECOM", "TRAVEL", "OTHER",
    ]);
    if (!verticals.has(snapshot.vertical ?? "")) {
      throw new Error("vertical must be a supported Meta Business Portfolio vertical.");
    }
  }

  if (kind === "meta_create_ad_account") {
    if (!/^\\d{5,32}$/.test(snapshot.businessPortfolioId ?? "")) {
      throw new Error("businessPortfolioId must be a numeric Meta Business Portfolio ID.");
    }
    if (!/^[A-Z]{3}$/.test(snapshot.currency ?? "")) {
      throw new Error("currency must be a three-letter uppercase currency code.");
    }
    if (!/^\\d{5,32}$/.test(snapshot.endAdvertiser ?? "")) {
      throw new Error("endAdvertiser must be the numeric ID of the business-owned Facebook Page.");
    }
    for (const field of ["mediaAgency", "partner"] as const) {
      const value = snapshot[field] ?? "";
      if (!["NONE", "UNFOUND"].includes(value) && !/^\\d{5,32}$/.test(value)) {
        throw new Error(`${field} must be NONE, UNFOUND, or a numeric Meta Page/App ID.`);
      }
    }
  }

  return snapshot;
}

function parseCreateRequest(value: unknown): {
  provider: ProvisioningProvider;
  kind: ProvisioningOperationKind;
  idempotencyKey: string;
  setupSnapshot: SetupSnapshot;
} {
  const record = asRecord(value, "Request body");
  assertOnlyKeys(record, ["provider", "kind", "idempotencyKey", "setupSnapshot"], "Request body");

  if (typeof record.provider !== "string" ||
      !PROVISIONING_PROVIDERS.includes(record.provider as ProvisioningProvider)) {
    throw new Error("provider must be either 'google' or 'meta'.");
  }
  if (typeof record.kind !== "string" ||
      !PROVISIONING_OPERATION_KINDS.includes(record.kind as ProvisioningOperationKind)) {
    throw new Error("kind is not a supported provisioning operation.");
  }

  const provider = record.provider as ProvisioningProvider;
  const kind = record.kind as ProvisioningOperationKind;
  const idempotencyKey = boundedString(record, "idempotencyKey", 128);

  return {
    provider,
    kind,
    idempotencyKey,
    setupSnapshot: parseSetupSnapshot(provider, kind, record.setupSnapshot),
  };
}

const STEP_KEYS: Record<ProvisioningOperationKind, string[]> = {
  google_create_client_account: [
    "review_customer_account_details",
    "create_google_ads_client_account",
    "invite_google_ads_customer_admin",
    "rediscover_and_verify_google_ads_account",
  ],
  meta_create_business_portfolio: [
    "review_business_portfolio_details",
    "create_meta_business_portfolio",
    "rediscover_and_verify_business_portfolio",
  ],
  meta_create_ad_account: [
    "review_meta_ad_account_details",
    "create_meta_ad_account",
    "rediscover_and_verify_meta_ad_account",
  ],
};

function serializeOperation(operation: Awaited<ReturnType<typeof getProvisioningOperationForUser>>) {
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
      ...(step.startedAt ? { startedAt: step.startedAt } : {}),
      ...(step.completedAt ? { completedAt: step.completedAt } : {}),
      ...(step.message ? { message: step.message } : {}),
    })),
    ...(operation.customerConfirmedAt
      ? { customerConfirmedAt: operation.customerConfirmedAt }
      : {}),
    ...(operation.cancelledAt ? { cancelledAt: operation.cancelledAt } : {}),
    ...(operation.startedAt ? { startedAt: operation.startedAt } : {}),
    ...(operation.completedAt ? { completedAt: operation.completedAt } : {}),
    attemptCount: operation.attemptCount,
    ...(operation.businessPortfolioId
      ? { businessPortfolioId: operation.businessPortfolioId }
      : {}),
    ...(operation.adAccountId ? { adAccountId: operation.adAccountId } : {}),
    ...(operation.googleCustomerId ? { googleCustomerId: operation.googleCustomerId } : {}),
    ...(operation.lastError ? { lastError: operation.lastError } : {}),
    createdAt: operation.createdAt,
    updatedAt: operation.updatedAt,
  };
}

/**
 * GET /api/onboarding/runs/:runId/provisioning-operations
 * Returns recent operation history for this user's onboarding run.
 */
router.get("/runs/:runId/provisioning-operations", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(req.params.runId)) {
    return sendError(res, 400, "Invalid onboarding run ID.");
  }

  try {
    const run = await OnboardingRunModel.findOne({
      _id: req.params.runId,
      clerkUserId,
    }).select("_id").lean().exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");

    const operations = await listProvisioningOperationsForRun(clerkUserId, req.params.runId);
    return res.status(200).json({
      success: true,
      operations: operations.map((operation) => serializeOperation(operation)),
    });
  } catch (error) {
    console.error("Failed to list provisioning operations:", error);
    return sendError(res, 500, "Unable to retrieve onboarding provisioning history right now.");
  }
});

/**
 * POST /api/onboarding/runs/:runId/provisioning-operations
 * Persists a safe setup preview only. This endpoint never calls a provider API.
 */
router.post("/runs/:runId/provisioning-operations", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(req.params.runId)) {
    return sendError(res, 400, "Invalid onboarding run ID.");
  }

  let input: ReturnType<typeof parseCreateRequest>;
  try {
    input = parseCreateRequest(req.body);
  } catch (error) {
    return sendError(res, 400, error instanceof Error ? error.message : "Invalid provisioning preview.");
  }

  try {
    const run = await OnboardingRunModel.findOne({
      _id: req.params.runId,
      clerkUserId,
    }).exec();

    if (!run) return sendError(res, 404, "Onboarding run not found.");
    if (run.mode !== "beginner") {
      return sendError(res, 409, "Provider asset provisioning is available only in beginner onboarding.");
    }
    if (!(run.selectedProviders ?? []).includes(input.provider)) {
      return sendError(res, 409, "This provider is not selected for the current onboarding run.");
    }
    if (!(run.connectedProviders ?? []).includes(input.provider)) {
      return sendError(res, 409, "Connect this provider before preparing a provisioning preview.");
    }
    if (!(run.discoveredProviders ?? []).includes(input.provider)) {
      return sendError(res, 409, "Complete provider connection and asset discovery before preparing a provisioning preview.");
    }
    if (["completed", "blocked", "failed"].includes(run.status)) {
      return sendError(res, 409, "This onboarding run is already closed.");
    }

    const result = await createOrReuseProvisioningOperation({
      clerkUserId,
      onboardingRunId: run._id,
      provider: input.provider,
      kind: input.kind,
      idempotencyKey: input.idempotencyKey,
      setupSnapshot: input.setupSnapshot,
      steps: STEP_KEYS[input.kind].map((key) => ({ key })),
    });

    return res.status(result.reused ? 200 : 201).json({
      success: true,
      reused: result.reused,
      operation: serializeOperation(result.operation),
      readOnly: true,
      providerAssetsCreated: false,
    });
  } catch (error) {
    if (error instanceof ProvisioningIdempotencyConflictError) {
      return sendError(res, 409, error.message);
    }
    console.error("Failed to persist provisioning preview:", error);
    return sendError(res, 500, "Unable to prepare the provisioning preview right now.");
  }
});

/**
 * GET /api/onboarding/provisioning-operations/:operationId
 * Returns only the authenticated user's operation.
 */
router.get("/provisioning-operations/:operationId", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(req.params.operationId)) {
    return sendError(res, 400, "Invalid provisioning operation ID.");
  }

  try {
    const operation = await getProvisioningOperationForUser(clerkUserId, req.params.operationId);
    if (!operation) return sendError(res, 404, "Provisioning operation not found.");
    return res.status(200).json({
      success: true,
      operation: serializeOperation(operation),
      providerAssetsCreated: Boolean(
        operation.googleCustomerId ||
        operation.businessPortfolioId ||
        operation.adAccountId ||
        operation.steps.some((step) => step.providerResourceId),
      ),
    });
  } catch (error) {
    console.error("Failed to retrieve provisioning operation:", error);
    return sendError(res, 500, "Unable to retrieve the provisioning operation right now.");
  }
});

/**
 * POST /api/onboarding/provisioning-operations/:operationId/cancel
 * Body: { "cancelled": true }
 * Cancels a preview/known safe operation only when no provider create may
 * already have succeeded. Ambiguous or partially-created operations cannot
 * be discarded.
 */
router.post("/provisioning-operations/:operationId/cancel", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(req.params.operationId)) {
    return sendError(res, 400, "Invalid provisioning operation ID.");
  }

  try {
    const record = asRecord(req.body, "Request body");
    assertOnlyKeys(record, ["cancelled"], "Request body");
    if (record.cancelled !== true) {
      return sendError(res, 400, "Set cancelled to true to discard this unused setup operation.");
    }
    const operation = await cancelProvisioningOperation(clerkUserId, req.params.operationId);
    return res.status(200).json({
      success: true,
      operation: serializeOperation(operation),
      providerAssetsCreated: false,
      message: "The unused provisioning operation was cancelled. You can prepare a corrected setup preview.",
    });
  } catch (error) {
    if (error instanceof ProvisioningOperationStateError) {
      const status = /not found/i.test(error.message) ? 404 : 409;
      return sendError(res, status, error.message);
    }
    if (error instanceof Error && /Request body|cancelled|unsupported field/i.test(error.message)) {
      return sendError(res, 400, error.message);
    }
    console.error("Failed to cancel provisioning operation:", error);
    return sendError(res, 500, "Unable to cancel the provisioning operation right now.");
  }
});

/**
 * POST /api/onboarding/provisioning-operations/:operationId/confirm
 * Body: { "confirmed": true }
 * Records explicit customer approval. It does not start provider execution.
 */
router.post("/provisioning-operations/:operationId/confirm", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(req.params.operationId)) {
    return sendError(res, 400, "Invalid provisioning operation ID.");
  }

  try {
    const record = asRecord(req.body, "Request body");
    assertOnlyKeys(record, ["confirmed"], "Request body");
    if (record.confirmed !== true) {
      return sendError(res, 400, "Set confirmed to true to record explicit customer approval.");
    }

    const operation = await confirmProvisioningOperation(clerkUserId, req.params.operationId);
    return res.status(200).json({
      success: true,
      operation: serializeOperation(operation),
      executionStarted: ["in_progress", "partially_completed", "completed"].includes(operation.status),
      providerAssetsCreated: Boolean(
        operation.googleCustomerId ||
        operation.businessPortfolioId ||
        operation.adAccountId ||
        operation.steps.some((step) => step.providerResourceId),
      ),
      message: operation.status === "awaiting_confirmation"
        ? "Customer confirmation recorded. Provider execution has not started."
        : "This operation was already confirmed; its current execution status is shown above.",
    });
  } catch (error) {
    if (error instanceof ProvisioningOperationStateError) {
      const status = /not found/i.test(error.message) ? 404 : 409;
      return sendError(res, status, error.message);
    }
    if (error instanceof Error && /Request body|confirmed|unsupported field/i.test(error.message)) {
      return sendError(res, 400, error.message);
    }
    console.error("Failed to confirm provisioning operation:", error);
    return sendError(res, 500, "Unable to record customer confirmation right now.");
  }
});

/**
 * POST /api/onboarding/provisioning-operations/:operationId/execute
 * Starts a confirmed operation. Provider adapters re-check current eligibility
 * and feature flags immediately before making any create request.
 */
router.post("/provisioning-operations/:operationId/execute", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(req.params.operationId)) {
    return sendError(res, 400, "Invalid provisioning operation ID.");
  }

  try {
    const record = asRecord(req.body ?? {}, "Request body");
    assertOnlyKeys(record, [], "Request body");
    const operation = await executeProvisioningOperation(clerkUserId, req.params.operationId);
    return res.status(200).json({
      success: true,
      operation,
      providerAssetsCreated: Boolean(
        operation?.googleCustomerId ||
        operation?.businessPortfolioId ||
        operation?.adAccountId ||
        operation?.steps.some((step) => step.providerResourceId),
      ),
      message: operation?.status === "completed"
        ? "The provider asset was created or safely reused and verified."
        : "Provisioning did not complete. Review the operation status and provider action details before retrying.",
    });
  } catch (error) {
    if (error instanceof ProvisioningOperationStateError) {
      return sendError(res, /not found|invalid .* id/i.test(error.message) ? 404 : 409, error.message);
    }
    if (error instanceof ProvisioningExecutionConflictError) return sendError(res, 409, error.message);
    console.error("Failed to execute provisioning operation:", error);
    return sendError(res, 500, "Unable to execute the provisioning operation right now.");
  }
});

/**
 * POST /api/onboarding/provisioning-operations/:operationId/reconcile
 * Read-only recovery after an ambiguous create outcome or an expired worker lease.
 */
router.post("/provisioning-operations/:operationId/reconcile", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(req.params.operationId)) {
    return sendError(res, 400, "Invalid provisioning operation ID.");
  }

  try {
    const record = asRecord(req.body ?? {}, "Request body");
    assertOnlyKeys(record, [], "Request body");
    const operation = await reconcileProvisioningOperation(clerkUserId, req.params.operationId);
    return res.status(200).json({
      success: true,
      operation,
      providerAssetsCreated: Boolean(
        operation?.googleCustomerId ||
        operation?.businessPortfolioId ||
        operation?.adAccountId ||
        operation?.steps.some((step) => step.providerResourceId),
      ),
      message: "Provider reconciliation completed without sending another create request.",
    });
  } catch (error) {
    if (error instanceof ProvisioningOperationStateError) {
      return sendError(res, /not found|invalid .* id/i.test(error.message) ? 404 : 409, error.message);
    }
    if (error instanceof ProvisioningExecutionConflictError) return sendError(res, 409, error.message);
    console.error("Failed to reconcile provisioning operation:", error);
    return sendError(res, 500, "Unable to reconcile the provisioning operation right now.");
  }
});

/**
 * POST /api/onboarding/provisioning-operations/:operationId/retry
 * Re-arms an operation only after a known, non-ambiguous user action is fixed.
 */
router.post("/provisioning-operations/:operationId/retry", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(req.params.operationId)) {
    return sendError(res, 400, "Invalid provisioning operation ID.");
  }

  try {
    const record = asRecord(req.body ?? {}, "Request body");
    assertOnlyKeys(record, ["acknowledged"], "Request body");
    if (record.acknowledged !== true) {
      return sendError(res, 400, "Set acknowledged to true after resolving the provider action.");
    }
    const operation = await retryProvisioningOperation(clerkUserId, req.params.operationId);
    return res.status(200).json({
      success: true,
      operation,
      executionStarted: false,
      providerAssetsCreated: Boolean(
        operation?.googleCustomerId ||
        operation?.businessPortfolioId ||
        operation?.adAccountId ||
        operation?.steps.some((step) => step.providerResourceId),
      ),
      message: "The operation is safely re-armed. Start execution separately when ready.",
    });
  } catch (error) {
    if (error instanceof ProvisioningOperationStateError) {
      return sendError(res, /not found|invalid .* id/i.test(error.message) ? 404 : 409, error.message);
    }
    if (error instanceof ProvisioningExecutionConflictError) return sendError(res, 409, error.message);
    if (error instanceof Error && /Request body|acknowledged|unsupported field/i.test(error.message)) {
      return sendError(res, 400, error.message);
    }
    console.error("Failed to re-arm provisioning operation:", error);
    return sendError(res, 500, "Unable to retry the provisioning operation right now.");
  }
});

export default router;
