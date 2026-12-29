import { Schema, model, type HydratedDocument } from "mongoose";
import { createHash } from "node:crypto";

export const AI_DECISION_EVENT_TYPES = [
  "SUGGESTION_SHOWN",
  "SUGGESTION_ACCEPTED",
  "SUGGESTION_EDITED",
  "SUGGESTION_REJECTED",
  "SUGGESTION_DISMISSED",
  "PATCH_PROPOSED",
  "PATCH_APPLIED",
  "PATCH_UNDONE",
  "DRAFT_CREATED",
  "DRAFT_REVISED",
  "DRAFT_HANDED_OFF",
  "FUNNEL_STEP_STARTED",
  "FUNNEL_STEP_COMPLETED",
  "FUNNEL_STEP_ABANDONED",
  "FUNNEL_COMPLETED",
  "FUNNEL_ABANDONED",
] as const;

export type AiDecisionEventType = (typeof AI_DECISION_EVENT_TYPES)[number];

export const AI_DECISION_DRAFT_TYPES = [
  "ONBOARDING_AI",
  "CAMPAIGN_BUILDER",
  "TEMPLATE_CAMPAIGN",
  "MANUAL_CAMPAIGN",
] as const;

export type AiDecisionDraftType = (typeof AI_DECISION_DRAFT_TYPES)[number];

export const AI_DECISION_EVENT_SOURCES = [
  "AI",
  "MANUAL",
  "TEMPLATE",
  "PROVIDER",
  "SYSTEM",
] as const;

export type AiDecisionEventSource = (typeof AI_DECISION_EVENT_SOURCES)[number];

export const AI_DECISION_ACTOR_TYPES = ["USER", "AI", "SYSTEM"] as const;
export type AiDecisionActorType = (typeof AI_DECISION_ACTOR_TYPES)[number];

export const AI_DECISION_FIELD_PATHS = [
  "campaign.name",
  "campaign.objective",
  "campaign.websiteUrl",
  "campaign.description",
  "campaign.dailyBudget",
  "campaign.currency",
  "campaign.locations",
  "campaign.languages",
  "campaign.targetAudience",
  "campaign.keywords",
  "campaign.messaging.primaryText",
  "campaign.messaging.headline",
  "campaign.messaging.description",
  "campaign.callToAction",
  "campaign.platforms",
  "campaign.startDate",
  "campaign.endDate",
] as const;

export type AiDecisionFieldPath = (typeof AI_DECISION_FIELD_PATHS)[number];

export interface AiDecisionFieldChange {
  fieldPath: AiDecisionFieldPath;
  beforeValueJson: string | null;
  afterValueJson: string | null;
}

export interface AiDecisionEvent {
  eventId: string;
  idempotencyKey: string;
  ownerUserIdHash: string;
  workspaceId?: string | null;
  draftId: string;
  draftType: AiDecisionDraftType;
  eventType: AiDecisionEventType;
  source: AiDecisionEventSource;
  actorType: AiDecisionActorType;
  /** Non-authoritative UI context used to restore the correct local Builder draft patch. */
  provider?: "googleAds" | "metaAds" | null;
  providerAccountId?: string | null;
  campaignType?: string | null;
  actorUserIdHash?: string | null;
  requestId?: string | null;
  correlationId?: string | null;
  taskId?: string | null;
  promptId?: string | null;
  promptVersion?: string | null;
  inputSchemaId?: string | null;
  outputSchemaId?: string | null;
  model?: string | null;
  suggestionId?: string | null;
  fieldPath?: AiDecisionFieldPath | null;
  decision?: "ACCEPTED" | "EDITED" | "REJECTED" | "DISMISSED" | null;
  revisionId?: string | null;
  revisionNumber?: number | null;
  parentRevisionId?: string | null;
  stepId?: string | null;
  stepIndex?: number | null;
  durationMs?: number | null;
  outcome?: "SUCCEEDED" | "FAILED" | "ABANDONED" | null;
  evidenceRefs: string[];
  changes: AiDecisionFieldChange[];
  createdAt: Date;
  expiresAt: Date;
}

export type AiDecisionEventDocument = HydratedDocument<AiDecisionEvent>;

export function hashAiEventOwnerId(ownerUserId: string): string {
  return createHash("sha256").update(ownerUserId).digest("hex").slice(0, 32);
}

export function getAiDecisionEventRetentionDays(): number {
  const parsed = Number.parseInt(process.env.AI_DECISION_EVENT_RETENTION_DAYS ?? "365", 10);
  if (!Number.isFinite(parsed)) return 365;
  return Math.min(3_650, Math.max(30, parsed));
}

const changeSchema = new Schema<AiDecisionFieldChange>(
  {
    fieldPath: {
      type: String,
      enum: AI_DECISION_FIELD_PATHS,
      required: true,
      immutable: true,
    },
    beforeValueJson: {
      type: String,
      default: null,
      maxlength: 16_000,
      immutable: true,
    },
    afterValueJson: {
      type: String,
      default: null,
      maxlength: 16_000,
      immutable: true,
    },
  },
  { _id: false, id: false, versionKey: false, strict: "throw" },
);

const aiDecisionEventSchema = new Schema<AiDecisionEvent>(
  {
    eventId: { type: String, required: true, immutable: true, trim: true, maxlength: 64 },
    idempotencyKey: { type: String, required: true, immutable: true, trim: true, maxlength: 160 },
    ownerUserIdHash: { type: String, required: true, immutable: true, trim: true, minlength: 32, maxlength: 32, index: true },
    workspaceId: { type: String, default: null, immutable: true, trim: true, maxlength: 128 },
    draftId: { type: String, required: true, immutable: true, trim: true, maxlength: 128 },
    draftType: { type: String, enum: AI_DECISION_DRAFT_TYPES, required: true, immutable: true },
    eventType: { type: String, enum: AI_DECISION_EVENT_TYPES, required: true, immutable: true },
    source: { type: String, enum: AI_DECISION_EVENT_SOURCES, required: true, immutable: true },
    actorType: { type: String, enum: AI_DECISION_ACTOR_TYPES, required: true, immutable: true },
    provider: { type: String, enum: ["googleAds", "metaAds", null], default: null, immutable: true },
    providerAccountId: { type: String, default: null, immutable: true, trim: true, maxlength: 80 },
    campaignType: { type: String, default: null, immutable: true, trim: true, maxlength: 80 },
    actorUserIdHash: { type: String, default: null, immutable: true, minlength: 32, maxlength: 32 },
    requestId: { type: String, default: null, immutable: true, trim: true, maxlength: 160 },
    correlationId: { type: String, default: null, immutable: true, trim: true, maxlength: 160 },
    taskId: { type: String, default: null, immutable: true, trim: true, maxlength: 100 },
    promptId: { type: String, default: null, immutable: true, trim: true, maxlength: 120 },
    promptVersion: { type: String, default: null, immutable: true, trim: true, maxlength: 40 },
    inputSchemaId: { type: String, default: null, immutable: true, trim: true, maxlength: 120 },
    outputSchemaId: { type: String, default: null, immutable: true, trim: true, maxlength: 120 },
    model: { type: String, default: null, immutable: true, trim: true, maxlength: 120 },
    suggestionId: { type: String, default: null, immutable: true, trim: true, maxlength: 128 },
    fieldPath: { type: String, enum: [...AI_DECISION_FIELD_PATHS, null], default: null, immutable: true },
    decision: { type: String, enum: ["ACCEPTED", "EDITED", "REJECTED", "DISMISSED", null], default: null, immutable: true },
    revisionId: { type: String, default: null, immutable: true, trim: true, maxlength: 64 },
    revisionNumber: { type: Number, default: null, immutable: true, min: 1 },
    parentRevisionId: { type: String, default: null, immutable: true, trim: true, maxlength: 64 },
    stepId: { type: String, default: null, immutable: true, trim: true, maxlength: 100 },
    stepIndex: { type: Number, default: null, immutable: true, min: 0, max: 100 },
    durationMs: { type: Number, default: null, immutable: true, min: 0, max: 86_400_000 },
    outcome: { type: String, enum: ["SUCCEEDED", "FAILED", "ABANDONED", null], default: null, immutable: true },
    evidenceRefs: {
      type: [{ type: String, trim: true, maxlength: 160 }],
      default: [],
      immutable: true,
      validate: {
        validator: (items: string[]) => Array.isArray(items) && items.length <= 20 && new Set(items).size === items.length,
        message: "evidenceRefs must contain at most 20 unique references",
      },
    },
    changes: { type: [changeSchema], default: [], immutable: true },
    createdAt: { type: Date, required: true, immutable: true },
    expiresAt: { type: Date, required: true, immutable: true },
  },
  {
    collection: "ai_decision_events",
    versionKey: false,
    timestamps: false,
    strict: "throw",
    minimize: false,
  },
);

aiDecisionEventSchema.index(
  { eventId: 1 },
  { unique: true, name: "ai_decision_event_id_unique" },
);
aiDecisionEventSchema.index(
  { ownerUserIdHash: 1, idempotencyKey: 1 },
  { unique: true, name: "ai_decision_event_owner_idempotency_unique" },
);
aiDecisionEventSchema.index(
  { ownerUserIdHash: 1, draftId: 1, createdAt: 1 },
  { name: "ai_decision_event_draft_timeline" },
);
aiDecisionEventSchema.index(
  { ownerUserIdHash: 1, draftId: 1, revisionNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { revisionNumber: { $type: "number" } },
    name: "ai_decision_event_revision_order_unique",
  },
);
aiDecisionEventSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: "ai_decision_event_ttl" },
);

const denyMutation = function () {
  throw new Error("AI decision events are append-only; update and delete operations are not allowed.");
};
aiDecisionEventSchema.pre("save", function () {
  if (!this.isNew) {
    throw new Error("AI decision events are append-only; existing events cannot be saved again.");
  }
});
aiDecisionEventSchema.pre("deleteOne", { document: true, query: false }, denyMutation);
aiDecisionEventSchema.pre("updateOne", denyMutation);
aiDecisionEventSchema.pre("updateMany", denyMutation);
aiDecisionEventSchema.pre("findOneAndUpdate", denyMutation);
aiDecisionEventSchema.pre("replaceOne", denyMutation);
aiDecisionEventSchema.pre("deleteOne", denyMutation);
aiDecisionEventSchema.pre("deleteMany", denyMutation);
aiDecisionEventSchema.pre("findOneAndDelete", denyMutation);
aiDecisionEventSchema.pre("findOneAndReplace", denyMutation);

const AiDecisionEventModel = model<AiDecisionEvent>("AiDecisionEvent", aiDecisionEventSchema);

export default AiDecisionEventModel;
