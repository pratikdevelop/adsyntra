import { Schema, model, type HydratedDocument } from "mongoose";

export const AD_CREATION_PROVIDERS = ["googleAds", "metaAds"] as const;
export type AdCreationProvider = (typeof AD_CREATION_PROVIDERS)[number];

export const AD_CREATION_STATUSES = [
  "IN_PROGRESS",
  "COMPLETED",
  "PARTIAL",
  "FAILED",
  "NEEDS_RECONCILIATION",
] as const;
export type AdCreationStatus = (typeof AD_CREATION_STATUSES)[number];

export interface AdCreationRequest {
  ownerUserId: string;
  provider: AdCreationProvider;
  accountId: string;
  idempotencyKey: string;
  requestFingerprint: string;
  status: AdCreationStatus;
  campaignId: string;
  parentResourceId: string;
  creativeId?: string | null;
  adId?: string | null;
  lastError?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type AdCreationRequestDocument = HydratedDocument<AdCreationRequest>;

const adCreationRequestSchema = new Schema<AdCreationRequest>(
  {
    ownerUserId: { type: String, required: true, immutable: true, trim: true, maxlength: 128 },
    provider: { type: String, enum: AD_CREATION_PROVIDERS, required: true, immutable: true },
    accountId: { type: String, required: true, immutable: true, trim: true, maxlength: 128 },
    idempotencyKey: { type: String, required: true, immutable: true, trim: true, maxlength: 128 },
    requestFingerprint: { type: String, required: true, immutable: true, match: /^[a-f0-9]{64}$/ },
    status: { type: String, enum: AD_CREATION_STATUSES, required: true, default: "IN_PROGRESS" },
    campaignId: { type: String, required: true, immutable: true, trim: true, maxlength: 128 },
    parentResourceId: { type: String, required: true, immutable: true, trim: true, maxlength: 128 },
    creativeId: { type: String, default: null, trim: true, maxlength: 128 },
    adId: { type: String, default: null, trim: true, maxlength: 128 },
    lastError: { type: String, default: null, trim: true, maxlength: 500 },
  },
  {
    collection: "ad_creation_requests",
    timestamps: true,
    versionKey: false,
    strict: "throw",
  },
);

adCreationRequestSchema.index(
  { ownerUserId: 1, provider: 1, accountId: 1, idempotencyKey: 1 },
  { unique: true, name: "uniq_ads_creation_idempotency" },
);
adCreationRequestSchema.index(
  { ownerUserId: 1, status: 1, updatedAt: -1 },
  { name: "ads_creation_owner_status_recent" },
);

const AdCreationRequestModel = model<AdCreationRequest>(
  "AdCreationRequest",
  adCreationRequestSchema,
);

export default AdCreationRequestModel;
