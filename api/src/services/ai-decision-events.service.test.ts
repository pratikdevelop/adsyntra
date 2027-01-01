import assert from "node:assert/strict";
import test from "node:test";
import {
  appendAiDecisionEvent,
  listAiDecisionEventsForDraft,
  AiDecisionEventConflictError,
  AiDecisionEventValidationError,
} from "./ai-decision-events.service.js";
import type { AiDecisionEvent } from "../models/ai-decision-event.model.js";
import { hashAiEventOwnerId } from "../models/ai-decision-event.model.js";

function createRepository() {
  const events: AiDecisionEvent[] = [];
  return {
    events,
    repository: {
      create: async (value: AiDecisionEvent) => {
        events.push(value);
        return value;
      },
      findLatestRevision: async (ownerHash: string, draftId: string) => {
        const revisions = events.filter((item) =>
          item.ownerUserIdHash === ownerHash
          && item.draftId === draftId
          && item.revisionNumber !== null
          && item.revisionNumber !== undefined,
        ).sort((a, b) => (b.revisionNumber ?? 0) - (a.revisionNumber ?? 0));
        const latest = revisions[0];
        return latest?.revisionId && latest.revisionNumber
          ? { revisionId: latest.revisionId, revisionNumber: latest.revisionNumber }
          : null;
      },
      findByIdempotencyKey: async (ownerHash: string, key: string) =>
        events.find((item) => item.ownerUserIdHash === ownerHash && item.idempotencyKey === key) ?? null,
      list: async (ownerHash: string, draftId: string, draftType: AiDecisionEvent["draftType"], limit: number) =>
        events.filter((item) =>
          item.ownerUserIdHash === ownerHash && item.draftId === draftId && item.draftType === draftType,
        ).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, limit)
          .reverse(),
    },
  };
}

function ids() {
  let value = 0;
  return () => "event-" + (++value);
}

const now = () => new Date("2026-12-28T10:00:00.000Z");

test("draft create and revise events form an append-only recoverable revision chain", async () => {
  const store = createRepository();
  const createId = ids();
  const initial = await appendAiDecisionEvent({
    ownerUserId: "user-a",
    draftId: "draft-1",
    draftType: "CAMPAIGN_BUILDER",
    eventType: "DRAFT_CREATED",
    source: "TEMPLATE",
    actorType: "USER",
    idempotencyKey: "draft-1-create",
    changes: [{
      fieldPath: "campaign.name",
      beforeValue: null,
      afterValue: "Winter lead campaign",
    }],
  }, { repository: store.repository, now, createId });

  assert.equal(initial.revisionNumber, 1);
  assert.equal(initial.parentRevisionId, null);
  assert.equal("ownerUserIdHash" in initial, false);
  assert.equal("actorUserIdHash" in initial, false);

  const revised = await appendAiDecisionEvent({
    ownerUserId: "user-a",
    draftId: "draft-1",
    draftType: "CAMPAIGN_BUILDER",
    eventType: "DRAFT_REVISED",
    source: "MANUAL",
    actorType: "USER",
    idempotencyKey: "draft-1-revision-2",
    expectedParentRevisionId: initial.revisionId,
    changes: [{
      fieldPath: "campaign.name",
      beforeValue: "Winter lead campaign",
      afterValue: "Winter enquiries campaign",
    }],
  }, { repository: store.repository, now, createId });

  assert.equal(revised.revisionNumber, 2);
  assert.equal(revised.parentRevisionId, initial.revisionId);
  assert.notEqual(revised.revisionId, initial.revisionId);

  const history = await listAiDecisionEventsForDraft({
    ownerUserId: "user-a",
    draftId: "draft-1",
    draftType: "CAMPAIGN_BUILDER",
  }, { repository: store.repository });
  assert.equal(history.length, 2);
  assert.deepEqual(history.map((event) => event.revisionNumber), [1, 2]);
  assert.equal(history[1]?.changes[0]?.fieldPath, "campaign.name");
});

test("draft revisions reject stale parent revision and preserve the original event", async () => {
  const store = createRepository();
  const createId = ids();
  const initial = await appendAiDecisionEvent({
    ownerUserId: "user-a",
    draftId: "draft-stale",
    draftType: "MANUAL_CAMPAIGN",
    eventType: "DRAFT_CREATED",
    source: "MANUAL",
    actorType: "USER",
    changes: [{ fieldPath: "campaign.objective", beforeValue: null, afterValue: "LEADS" }],
  }, { repository: store.repository, now, createId });

  await assert.rejects(
    appendAiDecisionEvent({
      ownerUserId: "user-a",
      draftId: "draft-stale",
      draftType: "MANUAL_CAMPAIGN",
      eventType: "DRAFT_REVISED",
      source: "MANUAL",
      actorType: "USER",
      expectedParentRevisionId: "stale-revision",
      changes: [{ fieldPath: "campaign.objective", beforeValue: "LEADS", afterValue: "SALES" }],
    }, { repository: store.repository, now, createId }),
    AiDecisionEventConflictError,
  );
  assert.equal(store.events.length, 1);
  assert.equal(store.events[0]?.revisionId, initial.revisionId);
});

test("suggestion decisions are idempotent and attributed to the authenticated owner", async () => {
  const store = createRepository();
  const createId = ids();
  const input = {
    ownerUserId: "suggestion-owner",
    draftId: "draft-suggestions",
    draftType: "TEMPLATE_CAMPAIGN" as const,
    eventType: "SUGGESTION_ACCEPTED" as const,
    source: "AI" as const,
    actorType: "USER" as const,
    idempotencyKey: "request-1-suggestion-accept",
    requestId: "request-1",
    taskId: "campaign-template.personalization" as const,
    promptId: "campaign-template.personalization",
    promptVersion: "v1",
    suggestionId: "suggestion-7",
    decision: "ACCEPTED" as const,
    fieldPath: "campaign.targetAudience" as const,
    evidenceRefs: ["business-profile:targetCustomer", "website:source-1"],
  };
  const first = await appendAiDecisionEvent(input, { repository: store.repository, now, createId });
  const duplicate = await appendAiDecisionEvent(input, { repository: store.repository, now, createId });

  assert.equal(store.events.length, 1);
  assert.equal(duplicate.eventId, first.eventId);
  assert.equal(first.actorType, "USER");
  assert.equal(first.decision, "ACCEPTED");
  assert.equal(first.taskId, "campaign-template.personalization");
  assert.equal(first.evidenceRefs.length, 2);
});

test("manual and AI funnel steps share the same comparable event definitions", async () => {
  const store = createRepository();
  const createId = ids();
  const base = {
    draftId: "funnel-journey",
    draftType: "MANUAL_CAMPAIGN" as const,
    eventType: "FUNNEL_STEP_STARTED" as const,
    actorType: "USER" as const,
    stepId: "business_profile",
    stepIndex: 1,
    outcome: "SUCCEEDED" as const,
  };
  await appendAiDecisionEvent({
    ...base,
    ownerUserId: "manual-owner",
    source: "MANUAL",
  }, { repository: store.repository, now, createId });
  await appendAiDecisionEvent({
    ...base,
    ownerUserId: "ai-owner",
    source: "AI",
    draftType: "ONBOARDING_AI",
  }, { repository: store.repository, now, createId });

  assert.deepEqual(store.events.map((event) => event.eventType), [
    "FUNNEL_STEP_STARTED",
    "FUNNEL_STEP_STARTED",
  ]);
  assert.deepEqual(store.events.map((event) => event.source), ["MANUAL", "AI"]);
  assert.equal(store.events[0]?.stepId, store.events[1]?.stepId);
});

test("field-level revisions persist bounded structured targeting values and reject unsafe data", async () => {
  const store = createRepository();
  const base = {
    ownerUserId: "safe-owner",
    draftId: "safe-draft",
    draftType: "CAMPAIGN_BUILDER" as const,
    eventType: "DRAFT_CREATED" as const,
    source: "MANUAL" as const,
    actorType: "USER" as const,
  };
  await assert.rejects(
    appendAiDecisionEvent({
      ...base,
      changes: [{ fieldPath: "providers.googleAds.accessToken", beforeValue: null, afterValue: "x" }],
    } as never, { repository: store.repository, now, createId: ids() }),
    AiDecisionEventValidationError,
  );
  const initial = await appendAiDecisionEvent({
    ...base,
    changes: [{
      fieldPath: "campaign.locations",
      beforeValue: null,
      afterValue: {
        source: "CAMPAIGN_INPUT",
        mode: "ADVERTISER_DEFINED",
        included: {
          countries: ["IN"],
          regionKeys: ["3041"],
          cityKeys: [],
          zipKeys: [],
        },
        excluded: {
          countries: [],
          regionKeys: [],
          cityKeys: ["city:123"],
          zipKeys: [],
        },
        recommendationOnly: true,
      },
    }],
  }, { repository: store.repository, now, createId: ids() });
  const structuredValue = JSON.parse(initial.changes[0]?.afterValueJson ?? "null");
  assert.equal(structuredValue.included.countries[0], "IN");
  assert.equal(structuredValue.excluded.cityKeys[0], "city:123");
  assert.equal(initial.revisionNumber, 1);
  await assert.rejects(
    appendAiDecisionEvent({
      ...base,
      changes: [{
        fieldPath: "campaign.description",
        beforeValue: null,
        afterValue: "Authorization: Bearer example.example.example",
      }],
    }, { repository: store.repository, now, createId: ids() }),
    AiDecisionEventValidationError,
  );
  await assert.rejects(
    appendAiDecisionEvent({
      ...base,
      changes: [{
        fieldPath: "campaign.locations",
        beforeValue: null,
        afterValue: { included: ["someone@example.com"], excluded: [] },
      }],
    }, { repository: store.repository, now, createId: ids() }),
    AiDecisionEventValidationError,
  );
  await assert.rejects(
    appendAiDecisionEvent({
      ...base,
      changes: [{
        fieldPath: "campaign.locations",
        beforeValue: null,
        afterValue: { included: ["x".repeat(16_001)], excluded: [] },
      }],
    }, { repository: store.repository, now, createId: ids() }),
    AiDecisionEventValidationError,
  );
  assert.equal(store.events.length, 1);
});

test("event retention expiry is explicit and owner isolation uses hashed identifiers", async () => {
  const store = createRepository();
  const createId = ids();
  const ownerA = await appendAiDecisionEvent({
    ownerUserId: "same-business-owner-a",
    draftId: "draft-same",
    draftType: "CAMPAIGN_BUILDER",
    eventType: "FUNNEL_STEP_COMPLETED",
    source: "MANUAL",
    actorType: "USER",
    stepId: "campaign_details",
  }, { repository: store.repository, now, createId });
  const ownerB = await appendAiDecisionEvent({
    ownerUserId: "same-business-owner-b",
    draftId: "draft-same",
    draftType: "CAMPAIGN_BUILDER",
    eventType: "FUNNEL_STEP_COMPLETED",
    source: "MANUAL",
    actorType: "USER",
    stepId: "campaign_details",
  }, { repository: store.repository, now, createId });

  assert.equal(store.events[0]?.ownerUserIdHash, hashAiEventOwnerId("same-business-owner-a"));
  assert.notEqual(store.events[0]?.ownerUserIdHash, store.events[1]?.ownerUserIdHash);
  assert.ok(ownerA.expiresAt.getTime() > ownerA.createdAt.getTime());
  assert.equal(ownerA.expiresAt.getTime() - ownerA.createdAt.getTime(), 365 * 86_400_000);
  assert.equal(ownerB.draftId, ownerA.draftId);
  assert.notEqual(ownerA.eventId, ownerB.eventId);
});
