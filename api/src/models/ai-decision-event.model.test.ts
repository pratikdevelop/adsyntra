import assert from "node:assert/strict";
import test from "node:test";
import AiDecisionEventModel, {
  AI_DECISION_EVENT_TYPES,
  AI_DECISION_FIELD_PATHS,
  hashAiEventOwnerId,
  getAiDecisionEventRetentionDays,
  type AiDecisionEvent,
} from "./ai-decision-event.model.js";

function validEvent(overrides: Partial<AiDecisionEvent> = {}): AiDecisionEvent {
  const createdAt = new Date("2026-12-28T10:00:00.000Z");
  return {
    eventId: "event-1",
    idempotencyKey: "request-1",
    ownerUserIdHash: hashAiEventOwnerId("owner-a"),
    workspaceId: null,
    draftId: "draft-1",
    draftType: "CAMPAIGN_BUILDER",
    eventType: "DRAFT_REVISED",
    source: "MANUAL",
    actorType: "USER",
    actorUserIdHash: hashAiEventOwnerId("owner-a"),
    requestId: "request-1",
    correlationId: null,
    taskId: null,
    promptId: null,
    promptVersion: null,
    inputSchemaId: null,
    outputSchemaId: null,
    model: null,
    suggestionId: null,
    fieldPath: null,
    decision: null,
    revisionId: "revision-1",
    revisionNumber: 1,
    parentRevisionId: null,
    stepId: null,
    stepIndex: null,
    durationMs: null,
    outcome: null,
    evidenceRefs: [],
    changes: [{
      fieldPath: "campaign.name",
      beforeValueJson: JSON.stringify("Old"),
      afterValueJson: JSON.stringify("New"),
    }],
    createdAt,
    expiresAt: new Date(createdAt.getTime() + getAiDecisionEventRetentionDays() * 86_400_000),
    ...overrides,
  };
}

test("append-only AI event model validates a minimal draft revision and uses the dedicated collection", () => {
  const document = new AiDecisionEventModel(validEvent());
  assert.equal(document.validateSync(), undefined);
  assert.equal(AiDecisionEventModel.collection.collectionName, "ai_decision_events");
});

test("event model rejects unknown event types and non-allowlisted revision fields", () => {
  const unknownEvent = new AiDecisionEventModel(validEvent({ eventType: "UNKNOWN_EVENT" as never }));
  assert.ok(unknownEvent.validateSync());

  const unknownField = new AiDecisionEventModel(validEvent({
    changes: [{
      fieldPath: "providers.googleAds.accountId" as never,
      beforeValueJson: null,
      afterValueJson: JSON.stringify("account"),
    }],
  }));
  assert.ok(unknownField.validateSync());
});

test("event indexes include owner-scoped timeline, revision ordering, idempotency and TTL expiry", () => {
  const indexes = AiDecisionEventModel.schema.indexes();
  const hasIndex = (field: string) => indexes.some(([keys]) => Object.prototype.hasOwnProperty.call(keys, field));
  assert.equal(hasIndex("ownerUserIdHash"), true);
  assert.equal(hasIndex("idempotencyKey"), true);
  assert.equal(hasIndex("revisionNumber"), true);
  const ttl = indexes.find(([keys]) => Object.prototype.hasOwnProperty.call(keys, "expiresAt"));
  assert.equal(ttl?.[1]?.expireAfterSeconds, 0);
});

test("owner hashing does not persist the raw user identifier", () => {
  const ownerHash = hashAiEventOwnerId("owner-sensitive-id");
  assert.match(ownerHash, /^[a-f0-9]{32}$/);
  assert.equal(ownerHash.includes("owner-sensitive-id"), false);
  assert.ok(AI_DECISION_EVENT_TYPES.includes("FUNNEL_STEP_COMPLETED"));
  assert.ok(AI_DECISION_FIELD_PATHS.includes("campaign.name"));
});
