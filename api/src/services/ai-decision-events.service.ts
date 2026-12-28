import { randomUUID } from "node:crypto";
import AiDecisionEventModel, {
  AI_DECISION_DRAFT_TYPES,
  AI_DECISION_EVENT_SOURCES,
  AI_DECISION_EVENT_TYPES,
  AI_DECISION_FIELD_PATHS,
  hashAiEventOwnerId,
  getAiDecisionEventRetentionDays,
  type AiDecisionDraftType,
  type AiDecisionEvent,
  type AiDecisionEventSource,
  type AiDecisionEventType,
  type AiDecisionFieldChange,
  type AiDecisionFieldPath,
  type AiDecisionActorType,
} from "../models/ai-decision-event.model.js";
import { getAiTaskDefinition, type AiTaskId } from "../ai/ai-task-registry.js";
import { getAiTextModel } from "../ai/ai-model.adapter.js";
import { assertAiTaskInputCompliant } from "../ai/ai-data-governance.js";

type PrimitiveRevisionValue = string | number | boolean | null;

export interface AiDecisionEventInput {
  ownerUserId: string;
  draftId: string;
  draftType: AiDecisionDraftType;
  eventType: AiDecisionEventType;
  source: AiDecisionEventSource;
  actorType: AiDecisionActorType;
  idempotencyKey?: string;
  workspaceId?: string | null;
  requestId?: string | null;
  correlationId?: string | null;
  taskId?: AiTaskId | null;
  promptId?: string | null;
  promptVersion?: string | null;
  inputSchemaId?: string | null;
  outputSchemaId?: string | null;
  model?: string | null;
  suggestionId?: string | null;
  fieldPath?: AiDecisionFieldPath | null;
  decision?: "ACCEPTED" | "EDITED" | "REJECTED" | "DISMISSED" | null;
  stepId?: string | null;
  stepIndex?: number | null;
  durationMs?: number | null;
  outcome?: "SUCCEEDED" | "FAILED" | "ABANDONED" | null;
  evidenceRefs?: string[];
  changes?: Array<{
    fieldPath: string;
    beforeValue: PrimitiveRevisionValue;
    afterValue: PrimitiveRevisionValue;
  }>;
  expectedParentRevisionId?: string | null;
}

export interface AiDecisionEventRecord extends Omit<AiDecisionEvent, "ownerUserIdHash" | "actorUserIdHash"> {}

export class AiDecisionEventValidationError extends Error {
  constructor(message: string, public statusCode = 400) {
    super(message);
    this.name = "AiDecisionEventValidationError";
  }
}

export class AiDecisionEventConflictError extends AiDecisionEventValidationError {
  constructor(message: string) {
    super(message, 409);
    this.name = "AiDecisionEventConflictError";
  }
}

interface AiDecisionEventRepository {
  create(value: AiDecisionEvent): Promise<unknown>;
  findLatestRevision(ownerUserIdHash: string, draftId: string): Promise<{
    revisionId: string;
    revisionNumber: number;
  } | null>;
  findByIdempotencyKey(ownerUserIdHash: string, idempotencyKey: string): Promise<unknown | null>;
  list(ownerUserIdHash: string, draftId: string, draftType: AiDecisionDraftType, limit: number): Promise<unknown[]>;
}

const defaultRepository: AiDecisionEventRepository = {
  create: (value) => AiDecisionEventModel.create(value),
  findLatestRevision: async (ownerUserIdHash, draftId) => {
    const latest = await AiDecisionEventModel.findOne({
      ownerUserIdHash,
      draftId,
      revisionNumber: { $type: "number" },
    }).sort({ revisionNumber: -1 }).lean().exec();
    return latest?.revisionId && latest.revisionNumber
      ? { revisionId: latest.revisionId, revisionNumber: latest.revisionNumber }
      : null;
  },
  findByIdempotencyKey: (ownerUserIdHash, idempotencyKey) =>
    AiDecisionEventModel.findOne({ ownerUserIdHash, idempotencyKey }).lean().exec(),
  list: (ownerUserIdHash, draftId, draftType, limit) =>
    AiDecisionEventModel.find({ ownerUserIdHash, draftId, draftType })
      .sort({ createdAt: 1, eventId: 1 })
      .limit(limit)
      .lean()
      .exec(),
};

function boundedText(value: unknown, maxLength: number, field: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") throw new AiDecisionEventValidationError(field + " must be a string.");
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    throw new AiDecisionEventValidationError(field + " must contain 1 to " + maxLength + " characters.");
  }
  return normalized;
}

function boundedNumber(value: unknown, min: number, max: number, field: string): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new AiDecisionEventValidationError(field + " is outside its supported range.");
  }
  return value;
}

function isPrimitive(value: unknown): value is PrimitiveRevisionValue {
  return value === null
    || typeof value === "string"
    || typeof value === "boolean"
    || (typeof value === "number" && Number.isFinite(value));
}

function serializeChange(
  change: NonNullable<AiDecisionEventInput["changes"]>[number],
): AiDecisionFieldChange {
  if (!AI_DECISION_FIELD_PATHS.includes(change.fieldPath as AiDecisionFieldPath)) {
    throw new AiDecisionEventValidationError("A draft revision contains a field outside the approved field-path allowlist.");
  }
  if (!isPrimitive(change.beforeValue) || !isPrimitive(change.afterValue)) {
    throw new AiDecisionEventValidationError("Revision values must be strings, finite numbers, booleans or null.");
  }
  const beforeValueJson = JSON.stringify(change.beforeValue);
  const afterValueJson = JSON.stringify(change.afterValue);
  if ((beforeValueJson?.length ?? 0) > 1_200 || (afterValueJson?.length ?? 0) > 1_200) {
    throw new AiDecisionEventValidationError("A field-level revision value exceeds the 1,200-character limit.");
  }
  return {
    fieldPath: change.fieldPath as AiDecisionFieldPath,
    beforeValueJson: beforeValueJson ?? "null",
    afterValueJson: afterValueJson ?? "null",
  };
}

function buildSafeChanges(changes: AiDecisionEventInput["changes"]): AiDecisionFieldChange[] {
  if (!changes) return [];
  if (!Array.isArray(changes) || changes.length > 30) {
    throw new AiDecisionEventValidationError("A revision can contain at most 30 field changes.");
  }
  const safe = changes.map(serializeChange);
  try {
    assertAiTaskInputCompliant("campaign-setup.blueprint-generation", safe);
  } catch {
    throw new AiDecisionEventValidationError("Revision data contains credentials or personal contact data that cannot be retained.");
  }
  const unique = new Set(safe.map((item) => item.fieldPath));
  if (unique.size !== safe.length) {
    throw new AiDecisionEventValidationError("A revision cannot contain duplicate field paths.");
  }
  return safe;
}

function sanitizeEvidenceRefs(value: string[] | undefined): string[] {
  if (!value) return [];
  if (!Array.isArray(value) || value.length > 20) {
    throw new AiDecisionEventValidationError("At most 20 evidence references may be recorded.");
  }
  const refs = value.map((item) => boundedText(item, 160, "evidenceRef") as string);
  if (refs.some((item) => !/^[A-Za-z0-9._:-]+$/.test(item))) {
    throw new AiDecisionEventValidationError("Evidence references may contain IDs only, not URLs or source text.");
  }
  if (new Set(refs).size !== refs.length) {
    throw new AiDecisionEventValidationError("Evidence references must be unique.");
  }
  return refs;
}

function publicRecord(value: unknown): AiDecisionEventRecord {
  const record = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const { ownerUserIdHash: _ownerHash, actorUserIdHash: _actorHash, ...safe } = record;
  return safe as unknown as AiDecisionEventRecord;
}

function validateEventKinds(input: AiDecisionEventInput, changes: AiDecisionFieldChange[]): void {
  if ((input.eventType === "DRAFT_REVISED" || input.eventType.startsWith("PATCH_")) && changes.length === 0) {
    throw new AiDecisionEventValidationError("Draft revision and patch events must include at least one allowlisted field change.");
  }
  if (input.eventType.startsWith("SUGGESTION_") && !input.suggestionId?.trim()) {
    throw new AiDecisionEventValidationError("Suggestion events require a suggestion ID.");
  }
  if (input.eventType.startsWith("FUNNEL_STEP_") && !input.stepId?.trim()) {
    throw new AiDecisionEventValidationError("Funnel events require a step ID.");
  }
  if (
    ["SUGGESTION_ACCEPTED", "SUGGESTION_EDITED", "SUGGESTION_REJECTED", "SUGGESTION_DISMISSED"].includes(input.eventType)
    && !input.decision
  ) {
    throw new AiDecisionEventValidationError("Suggestion decision events require a decision value.");
  }
}

export async function appendAiDecisionEvent(
  input: AiDecisionEventInput,
  dependencies: {
    repository?: AiDecisionEventRepository;
    now?: () => Date;
    createId?: () => string;
  } = {},
): Promise<AiDecisionEventRecord> {
  const repository = dependencies.repository ?? defaultRepository;
  const now = dependencies.now ?? (() => new Date());
  const createId = dependencies.createId ?? randomUUID;
  const ownerUserId = boundedText(input.ownerUserId, 128, "ownerUserId");
  const draftId = boundedText(input.draftId, 128, "draftId");
  if (!ownerUserId || !draftId) throw new AiDecisionEventValidationError("An authenticated owner and draft ID are required.");
  if (!AI_DECISION_DRAFT_TYPES.includes(input.draftType)) throw new AiDecisionEventValidationError("Unsupported draft type.");
  if (!AI_DECISION_EVENT_TYPES.includes(input.eventType)) throw new AiDecisionEventValidationError("Unsupported decision event type.");
  if (!AI_DECISION_EVENT_SOURCES.includes(input.source)) throw new AiDecisionEventValidationError("Unsupported event source.");
  if (!["USER", "AI", "SYSTEM"].includes(input.actorType)) throw new AiDecisionEventValidationError("Unsupported event actor.");
  let taskDefinition: ReturnType<typeof getAiTaskDefinition> | null = null;
  if (input.taskId) {
    try {
      taskDefinition = getAiTaskDefinition(input.taskId);
    } catch {
      throw new AiDecisionEventValidationError("Unknown AI task metadata.");
    }
  }

  const changes = buildSafeChanges(input.changes);
  validateEventKinds(input, changes);
  if (input.fieldPath && !AI_DECISION_FIELD_PATHS.includes(input.fieldPath)) {
    throw new AiDecisionEventValidationError("The suggestion field is outside the approved field-path allowlist.");
  }

  const ownerUserIdHash = hashAiEventOwnerId(ownerUserId);
  const idempotencyKey = boundedText(input.idempotencyKey, 160, "idempotencyKey") ?? createId();
  const duplicate = await repository.findByIdempotencyKey(ownerUserIdHash, idempotencyKey);
  if (duplicate) return publicRecord(duplicate);

  const createdAt = now();
  let revisionId: string | null = null;
  let revisionNumber: number | null = null;
  let parentRevisionId: string | null = null;
  const createsRevision = [
    "DRAFT_CREATED",
    "DRAFT_REVISED",
    "PATCH_APPLIED",
    "PATCH_UNDONE",
  ].includes(input.eventType);
  if (createsRevision) {
    const latest = await repository.findLatestRevision(ownerUserIdHash, draftId);
    if (input.eventType === "DRAFT_CREATED" && latest) {
      throw new AiDecisionEventConflictError("This draft already has an initial revision. Append a DRAFT_REVISED event instead.");
    }
    if (input.eventType !== "DRAFT_CREATED" && !latest) {
      throw new AiDecisionEventConflictError("The draft has no initial revision. Append DRAFT_CREATED before revising or applying a patch.");
    }
    if (input.expectedParentRevisionId !== undefined
      && (input.expectedParentRevisionId ?? null) !== (latest?.revisionId ?? null)) {
      throw new AiDecisionEventConflictError("The draft changed after this revision was prepared. Reload its latest revision before retrying.");
    }
    revisionId = createId();
    revisionNumber = (latest?.revisionNumber ?? 0) + 1;
    parentRevisionId = latest?.revisionId ?? null;
  }

  const event: AiDecisionEvent = {
    eventId: createId(),
    idempotencyKey,
    ownerUserIdHash,
    workspaceId: boundedText(input.workspaceId, 128, "workspaceId"),
    draftId,
    draftType: input.draftType,
    eventType: input.eventType,
    source: input.source,
    actorType: input.actorType,
    actorUserIdHash: input.actorType === "USER" ? ownerUserIdHash : null,
    requestId: boundedText(input.requestId, 160, "requestId"),
    correlationId: boundedText(input.correlationId, 160, "correlationId"),
    taskId: input.taskId ?? null,
    // Prompt/schema/model provenance comes from the server registry, never from browser-supplied metadata.
    promptId: taskDefinition?.promptId ?? null,
    promptVersion: taskDefinition?.promptVersion ?? null,
    inputSchemaId: taskDefinition?.inputSchemaId ?? null,
    outputSchemaId: taskDefinition?.outputSchemaId ?? null,
    model: taskDefinition ? getAiTextModel() : null,
    suggestionId: boundedText(input.suggestionId, 128, "suggestionId"),
    fieldPath: input.fieldPath ?? null,
    decision: input.decision ?? null,
    revisionId,
    revisionNumber,
    parentRevisionId,
    stepId: boundedText(input.stepId, 100, "stepId"),
    stepIndex: boundedNumber(input.stepIndex, 0, 100, "stepIndex"),
    durationMs: boundedNumber(input.durationMs, 0, 86_400_000, "durationMs"),
    outcome: input.outcome ?? null,
    evidenceRefs: sanitizeEvidenceRefs(input.evidenceRefs),
    changes,
    createdAt,
    expiresAt: new Date(createdAt.getTime() + getAiDecisionEventRetentionDays() * 86_400_000),
  };

  try {
    await repository.create(event);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      const existing = await repository.findByIdempotencyKey(ownerUserIdHash, idempotencyKey);
      if (existing) return publicRecord(existing);
      throw new AiDecisionEventConflictError("A conflicting draft revision was recorded. Reload the latest revision.");
    }
    throw error;
  }
  return publicRecord(event);
}

export async function listAiDecisionEventsForDraft(
  input: {
    ownerUserId: string;
    draftId: string;
    draftType: AiDecisionDraftType;
    limit?: number;
  },
  dependencies: { repository?: AiDecisionEventRepository } = {},
): Promise<AiDecisionEventRecord[]> {
  const ownerUserId = boundedText(input.ownerUserId, 128, "ownerUserId");
  const draftId = boundedText(input.draftId, 128, "draftId");
  if (!ownerUserId || !draftId) throw new AiDecisionEventValidationError("An authenticated owner and draft ID are required.");
  if (!AI_DECISION_DRAFT_TYPES.includes(input.draftType)) throw new AiDecisionEventValidationError("Unsupported draft type.");
  const requestedLimit = typeof input.limit === "number" && Number.isFinite(input.limit)
    ? Math.floor(input.limit)
    : 50;
  const limit = Math.min(100, Math.max(1, requestedLimit));
  const rows = await (dependencies.repository ?? defaultRepository).list(
    hashAiEventOwnerId(ownerUserId),
    draftId,
    input.draftType,
    limit,
  );
  return rows.map(publicRecord);
}
