import { Schema, Types, model, type HydratedDocument } from "mongoose";

export const PROVISIONING_PROVIDERS = ["google", "meta"] as const;
export type ProvisioningProvider = (typeof PROVISIONING_PROVIDERS)[number];

export const PROVISIONING_OPERATION_KINDS = [
  "google_create_client_account",
  "meta_create_business_portfolio",
  "meta_create_ad_account",
] as const;
export type ProvisioningOperationKind = (typeof PROVISIONING_OPERATION_KINDS)[number];

export const PROVISIONING_OPERATION_STATUSES = [
  "awaiting_confirmation",
  "confirmed",
  "in_progress",
  "partially_completed",
  "requires_user_action",
  "completed",
  "blocked",
  "failed",
  "reconciliation_required",
  "cancelled",
] as const;
export type ProvisioningOperationStatus =
  (typeof PROVISIONING_OPERATION_STATUSES)[number];

export const PROVISIONING_STEP_STATUSES = [
  "pending",
  "in_progress",
  "completed",
  "failed",
  "skipped",
  "reconciliation_required",
] as const;
export type ProvisioningStepStatus =
  (typeof PROVISIONING_STEP_STATUSES)[number];

export interface ProvisioningStep {
  key: string;
  status: ProvisioningStepStatus;
  providerResourceId?: string;
  startedAt?: Date;
  completedAt?: Date;
  message?: string;
  attemptCount?: number;
  requestStartedAt?: Date;
  externalReference?: string;
  lastErrorCode?: string;
}

export interface ProvisioningOperation {
  clerkUserId: string;
  onboardingRunId: Types.ObjectId;
  provider: ProvisioningProvider;
  kind: ProvisioningOperationKind;
  idempotencyKey: string;
  requestFingerprint: string;
  status: ProvisioningOperationStatus;
  /** Allowlisted, non-secret values used to show the customer the setup preview. */
  setupSnapshot: Record<string, unknown>;
  steps: ProvisioningStep[];
  customerConfirmedAt?: Date;
  cancelledAt?: Date;
  startedAt?: Date;
  completedAt?: Date;
  attemptCount: number;
  businessPortfolioId?: string;
  adAccountId?: string;
  googleCustomerId?: string;
  executionLockToken?: string;
  executionLeaseExpiresAt?: Date;
  activeStepKey?: string;
  reconciliationRequiredAt?: Date;
  lastHeartbeatAt?: Date;
  lastError?: {
    code: string;
    message: string;
    retryable: boolean;
    occurredAt: Date;
  };
  createdAt: Date;
  updatedAt: Date;
}

export type ProvisioningOperationDocument =
  HydratedDocument<ProvisioningOperation>;

const provisioningStepSchema = new Schema<ProvisioningStep>(
  {
    key: { type: String, required: true, trim: true, maxlength: 80 },
    status: {
      type: String,
      enum: PROVISIONING_STEP_STATUSES,
      required: true,
      default: "pending",
    },
    providerResourceId: { type: String, trim: true, maxlength: 128 },
    startedAt: Date,
    completedAt: Date,
    message: { type: String, trim: true, maxlength: 500 },
    attemptCount: { type: Number, min: 0, default: 0 },
    requestStartedAt: Date,
    externalReference: { type: String, trim: true, maxlength: 128 },
    lastErrorCode: { type: String, trim: true, maxlength: 100 },
  },
  { _id: false, id: false, strict: "throw" },
);

const provisioningOperationSchema = new Schema<ProvisioningOperation>(
  {
    clerkUserId: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
      index: true,
    },
    onboardingRunId: {
      type: Schema.Types.ObjectId,
      ref: "OnboardingRun",
      required: true,
      immutable: true,
    },
    provider: {
      type: String,
      enum: PROVISIONING_PROVIDERS,
      required: true,
      immutable: true,
    },
    kind: {
      type: String,
      enum: PROVISIONING_OPERATION_KINDS,
      required: true,
      immutable: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
      maxlength: 128,
    },
    requestFingerprint: {
      type: String,
      required: true,
      immutable: true,
      match: /^[a-f0-9]{64}$/,
    },
    status: {
      type: String,
      enum: PROVISIONING_OPERATION_STATUSES,
      required: true,
      default: "awaiting_confirmation",
    },
    setupSnapshot: {
      type: Schema.Types.Mixed,
      required: true,
      default: {},
    },
    steps: {
      type: [provisioningStepSchema],
      default: [],
    },
    customerConfirmedAt: Date,
    cancelledAt: Date,
    startedAt: Date,
    completedAt: Date,
    attemptCount: { type: Number, required: true, default: 0, min: 0 },
    businessPortfolioId: { type: String, trim: true, maxlength: 128 },
    adAccountId: { type: String, trim: true, maxlength: 128 },
    googleCustomerId: { type: String, trim: true, maxlength: 64 },
    executionLockToken: { type: String, select: false },
    executionLeaseExpiresAt: Date,
    activeStepKey: { type: String, trim: true, maxlength: 80 },
    reconciliationRequiredAt: Date,
    lastHeartbeatAt: Date,
    lastError: {
      code: { type: String, trim: true, maxlength: 100 },
      message: { type: String, trim: true, maxlength: 500 },
      retryable: Boolean,
      occurredAt: Date,
    },
  },
  {
    collection: "provider_provisioning_operations",
    timestamps: true,
    versionKey: false,
    strict: "throw",
  },
);

provisioningOperationSchema.index(
  { clerkUserId: 1, provider: 1, idempotencyKey: 1 },
  { unique: true, name: "uniq_provisioning_user_provider_idempotency" },
);
provisioningOperationSchema.index(
  { clerkUserId: 1, onboardingRunId: 1, createdAt: -1 },
  { name: "provisioning_operation_run_recent" },
);
provisioningOperationSchema.index(
  { clerkUserId: 1, provider: 1, kind: 1 },
  {
    unique: true,
    name: "uniq_active_provisioning_user_provider_kind",
    partialFilterExpression: {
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
  },
);
provisioningOperationSchema.index(
  { status: 1, updatedAt: 1 },
  { name: "provisioning_operation_worker_queue" },
);

const ProvisioningOperationModel = model<ProvisioningOperation>(
  "ProvisioningOperation",
  provisioningOperationSchema,
);

export default ProvisioningOperationModel;
