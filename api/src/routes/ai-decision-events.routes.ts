import { Router, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";
import {
  AI_DECISION_DRAFT_TYPES,
  AI_DECISION_EVENT_SOURCES,
  AI_DECISION_EVENT_TYPES,
  type AiDecisionDraftType,
  type AiDecisionEventSource,
  type AiDecisionEventType,
} from "../models/ai-decision-event.model.js";
import {
  appendAiDecisionEvent,
  listAiDecisionEventsForDraft,
  AiDecisionEventValidationError,
} from "../services/ai-decision-events.service.js";

const router = Router();

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : {};
}

function authenticatedUserId(req: Request, res: Response): string | null {
  const auth = getAuth(req);
  if (!auth.isAuthenticated || !auth.userId) {
    res.status(401).json({ success: false, message: "Authentication required." });
    return null;
  }
  return auth.userId;
}

function safeError(res: Response, error: unknown, fallback: string) {
  const statusCode = error instanceof AiDecisionEventValidationError ? error.statusCode : 502;
  return res.status(statusCode).json({
    success: false,
    message: error instanceof Error ? error.message : fallback,
  });
}

/** Record one user action or funnel milestone. Ownership and actor ID always come from Clerk. */
router.post("/", async (req: Request, res: Response) => {
  const ownerUserId = authenticatedUserId(req, res);
  if (!ownerUserId) return;

  try {
    const body = asRecord(req.body);
    const draftType = typeof body.draftType === "string" ? body.draftType : "";
    const eventType = typeof body.eventType === "string" ? body.eventType : "";
    const source = typeof body.source === "string" ? body.source : "";

    if (!AI_DECISION_DRAFT_TYPES.includes(draftType as AiDecisionDraftType)) {
      return res.status(400).json({ success: false, message: "A supported draftType is required." });
    }
    if (!AI_DECISION_EVENT_TYPES.includes(eventType as AiDecisionEventType)) {
      return res.status(400).json({ success: false, message: "A supported eventType is required." });
    }
    if (!AI_DECISION_EVENT_SOURCES.includes(source as AiDecisionEventSource)
      || !["AI", "MANUAL", "TEMPLATE"].includes(source)) {
      return res.status(400).json({ success: false, message: "A supported user-action source is required." });
    }
    const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";
    if (!idempotencyKey) {
      return res.status(400).json({ success: false, message: "An idempotencyKey is required." });
    }

    const event = await appendAiDecisionEvent({
      ownerUserId,
      draftId: typeof body.draftId === "string" ? body.draftId : "",
      draftType: draftType as AiDecisionDraftType,
      eventType: eventType as AiDecisionEventType,
      source: source as AiDecisionEventSource,
      actorType: eventType === "SUGGESTION_SHOWN" ? "AI" : "USER",
      provider: body.provider === "googleAds" || body.provider === "metaAds" ? body.provider : null,
      providerAccountId: typeof body.providerAccountId === "string" ? body.providerAccountId : null,
      campaignType: typeof body.campaignType === "string" ? body.campaignType : null,
      idempotencyKey,
      requestId: typeof body.requestId === "string" ? body.requestId : null,
      correlationId: typeof body.correlationId === "string" ? body.correlationId : null,
      taskId: typeof body.taskId === "string" ? body.taskId as never : null,
      promptId: typeof body.promptId === "string" ? body.promptId : null,
      promptVersion: typeof body.promptVersion === "string" ? body.promptVersion : null,
      inputSchemaId: typeof body.inputSchemaId === "string" ? body.inputSchemaId : null,
      outputSchemaId: typeof body.outputSchemaId === "string" ? body.outputSchemaId : null,
      model: typeof body.model === "string" ? body.model : null,
      suggestionId: typeof body.suggestionId === "string" ? body.suggestionId : null,
      fieldPath: typeof body.fieldPath === "string" ? body.fieldPath as never : null,
      decision: ["ACCEPTED", "EDITED", "REJECTED", "DISMISSED"].includes(String(body.decision))
        ? body.decision as "ACCEPTED" | "EDITED" | "REJECTED" | "DISMISSED"
        : null,
      stepId: typeof body.stepId === "string" ? body.stepId : null,
      stepIndex: typeof body.stepIndex === "number" ? body.stepIndex : null,
      durationMs: typeof body.durationMs === "number" ? body.durationMs : null,
      outcome: ["SUCCEEDED", "FAILED", "ABANDONED"].includes(String(body.outcome))
        ? body.outcome as "SUCCEEDED" | "FAILED" | "ABANDONED"
        : null,
      evidenceRefs: Array.isArray(body.evidenceRefs)
        ? body.evidenceRefs.filter((item): item is string => typeof item === "string")
        : [],
      changes: Array.isArray(body.changes)
        ? body.changes.map((item) => {
            const change = asRecord(item);
            return {
              fieldPath: typeof change.fieldPath === "string" ? change.fieldPath : "",
              beforeValue: change.beforeValue,
              afterValue: change.afterValue,
            };
          })
        : [],
      expectedParentRevisionId: typeof body.expectedParentRevisionId === "string"
        ? body.expectedParentRevisionId
        : null,
    });

    return res.status(201).json({ success: true, event });
  } catch (error) {
    return safeError(res, error, "AI decision event could not be recorded.");
  }
});

/** Read back a single owner's draft timeline after refresh. */
router.get("/", async (req: Request, res: Response) => {
  const ownerUserId = authenticatedUserId(req, res);
  if (!ownerUserId) return;

  try {
    const draftType = typeof req.query.draftType === "string" ? req.query.draftType : "";
    if (!AI_DECISION_DRAFT_TYPES.includes(draftType as AiDecisionDraftType)) {
      return res.status(400).json({ success: false, message: "A supported draftType query parameter is required." });
    }
    const draftId = typeof req.query.draftId === "string" ? req.query.draftId : "";
    const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 50;
    const events = await listAiDecisionEventsForDraft({
      ownerUserId,
      draftId,
      draftType: draftType as AiDecisionDraftType,
      limit,
    });
    return res.status(200).json({ success: true, events });
  } catch (error) {
    return safeError(res, error, "AI decision history could not be loaded.");
  }
});

export default router;
