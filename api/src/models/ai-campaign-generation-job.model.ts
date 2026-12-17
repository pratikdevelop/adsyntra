import { Schema, model, type HydratedDocument } from "mongoose";
import type {
  AiCampaignSetupGoal,
  AiCampaignSetupProvider,
} from "../ai-campaign-setup/ai-campaign-setup.types.js";

export const GENERATION_JOB_STATUSES = [
  "queued",
  "preparing_context",
  "generating",
  "partially_completed",
  "completed",
  "failed",
  "cancelled",
] as const;
export type GenerationJobStatus = (typeof GENERATION_JOB_STATUSES)[number];

export const GENERATION_TASK_STATUSES = [
  "pending",
  "queued",
  "running",
  "succeeded",
  "failed",
  "skipped",
  "cancelled",
] as const;
export type GenerationTaskStatus = (typeof GENERATION_TASK_STATUSES)[number];

export interface GenerationProviderAccountSnapshot {
  accountRecordId: string;
  externalAccountId: string;
  accountName: string;
  currency?: string;
  timezone?: string;
}

export interface GenerationTaskState {
  status: GenerationTaskStatus;
  attemptCount: number;
  startedAt?: Date;
  completedAt?: Date;
  leaseToken?: string;
  leaseExpiresAt?: Date;
  lastHeartbeatAt?: Date;
  nextAttemptAt?: Date;
  errorCode?: string;
  errorMessage?: string;
  assetIds: string[];
}

export interface AiCampaignGenerationJob {
  ownerUserId: string;
  draftId: string;
  templateId: string;
  templateVersion: string;
  idempotencyKey: string;
  requestFingerprint: string;
  status: GenerationJobStatus;
  campaignContext?: import("../ai-campaign-setup/ai-campaign-setup.types.js").AiCampaignGenerationCampaignContext;
  contextRefreshId?: string;
  intake: {
    businessName: string;
    websiteUrl: string | null;
    industry: string;
    primaryGoal: AiCampaignSetupGoal;
    selectedProviders: AiCampaignSetupProvider[];
  };
  providerAccounts?: Partial<Record<AiCampaignSetupProvider, GenerationProviderAccountSnapshot>>;
  tasks: {
    businessContext: GenerationTaskState;
    logo: GenerationTaskState;
    googleAds: GenerationTaskState;
    metaAds: GenerationTaskState;
  };
  normalizedContext?: Record<string, unknown>;
  sharedLogoAssetId?: string;
  lastError?: {
    code: string;
    message: string;
    retryable: boolean;
    occurredAt: Date;
  };
  startedAt?: Date;
  completedAt?: Date;
  cancelledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type AiCampaignGenerationJobDocument =
  HydratedDocument<AiCampaignGenerationJob>;

const taskStateSchema = new Schema<GenerationTaskState>(
  {
    status: { type: String, enum: GENERATION_TASK_STATUSES, required: true, default: "pending" },
    attemptCount: { type: Number, min: 0, required: true, default: 0 },
    startedAt: Date,
    completedAt: Date,
    leaseToken: { type: String, select: false },
    leaseExpiresAt: Date,
    lastHeartbeatAt: Date,
    nextAttemptAt: Date,
    errorCode: { type: String, trim: true, maxlength: 100 },
    errorMessage: { type: String, trim: true, maxlength: 500 },
    assetIds: { type: [String], default: [] },
  },
  { _id: false, id: false, strict: "throw" },
);

const providerAccountSnapshotSchema = new Schema<GenerationProviderAccountSnapshot>(
  {
    accountRecordId: { type: String, required: true, trim: true, maxlength: 64 },
    externalAccountId: { type: String, required: true, trim: true, maxlength: 128 },
    accountName: { type: String, required: true, trim: true, maxlength: 250 },
    currency: { type: String, trim: true, uppercase: true, minlength: 3, maxlength: 3 },
    timezone: { type: String, trim: true, maxlength: 100 },
  },
  { _id: false, id: false, strict: "throw" },
);

const generationJobSchema = new Schema<AiCampaignGenerationJob>(
  {
    ownerUserId: { type: String, required: true, immutable: true, trim: true },
    draftId: { type: String, required: true, immutable: true, trim: true, maxlength: 128 },
    templateId: { type: String, required: true, immutable: true, trim: true, maxlength: 128 },
    templateVersion: { type: String, required: true, immutable: true, trim: true, maxlength: 64 },
    idempotencyKey: { type: String, required: true, immutable: true, trim: true, maxlength: 128 },
    requestFingerprint: { type: String, required: true, immutable: true, match: /^[a-f0-9]{64}$/ },
    status: { type: String, enum: GENERATION_JOB_STATUSES, required: true, default: "queued" },
    intake: {
      businessName: { type: String, required: true, trim: true, maxlength: 120 },
      websiteUrl: { type: String, default: null, maxlength: 2048 },
      industry: { type: String, required: true, trim: true, maxlength: 80 },
      primaryGoal: { type: String, required: true, enum: ["SALES", "LEADS", "WEBSITE_TRAFFIC", "AWARENESS", "ENGAGEMENT", "APP_INSTALLS"] },
      selectedProviders: {
        type: [{ type: String, enum: ["googleAds", "metaAds"] }],
        required: true,
        validate: {
          validator: (providers: string[]) => providers.length > 0 && new Set(providers).size === providers.length,
          message: "At least one unique provider is required.",
        },
      },
    },
    contextRefreshId: { type: String, trim: true, maxlength: 128 },
    campaignContext: {
      businessNameOverride: { type: String, trim: true, maxlength: 160 },
      businessContext: { type: String, trim: true, maxlength: 2_000 },
      locationOverride: { type: String, trim: true, maxlength: 300 },
      productOrService: { type: String, trim: true, maxlength: 500 },
      targetCustomer: { type: String, trim: true, maxlength: 500 },
      differentiator: { type: String, trim: true, maxlength: 500 },
      workflow: { type: String, trim: true, maxlength: 500 },
      offer: { type: String, trim: true, maxlength: 500 },
    },
    providerAccounts: {
      googleAds: { type: providerAccountSnapshotSchema, default: undefined },
      metaAds: { type: providerAccountSnapshotSchema, default: undefined },
    },
    tasks: {
      businessContext: { type: taskStateSchema, required: true },
      logo: { type: taskStateSchema, required: true },
      googleAds: { type: taskStateSchema, required: true },
      metaAds: { type: taskStateSchema, required: true },
    },
    normalizedContext: { type: Schema.Types.Mixed, select: false },
    sharedLogoAssetId: { type: String, trim: true, maxlength: 128 },
    lastError: {
      code: { type: String, trim: true, maxlength: 100 },
      message: { type: String, trim: true, maxlength: 500 },
      retryable: Boolean,
      occurredAt: Date,
    },
    startedAt: Date,
    completedAt: Date,
    cancelledAt: Date,
  },
  {
    collection: "ai_campaign_generation_jobs",
    timestamps: true,
    versionKey: false,
    strict: "throw",
  },
);

generationJobSchema.index(
  { ownerUserId: 1, idempotencyKey: 1 },
  { unique: true, name: "uniq_ai_generation_owner_idempotency" },
);
generationJobSchema.index(
  { ownerUserId: 1, draftId: 1, createdAt: -1 },
  { name: "ai_generation_draft_recent" },
);
generationJobSchema.index(
  { status: 1, updatedAt: 1 },
  { name: "ai_generation_worker_queue" },
);

const AiCampaignGenerationJobModel = model<AiCampaignGenerationJob>(
  "AiCampaignGenerationJob",
  generationJobSchema,
);

export default AiCampaignGenerationJobModel;
