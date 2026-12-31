import { authenticatedApiRequest } from "@/lib/api";

export type AiDecisionDraftType =
  | "ONBOARDING_AI"
  | "CAMPAIGN_BUILDER"
  | "TEMPLATE_CAMPAIGN"
  | "MANUAL_CAMPAIGN";

export type AiDecisionEventSource = "AI" | "MANUAL" | "TEMPLATE";

export type AiDecisionEventType =
  | "SUGGESTION_SHOWN"
  | "SUGGESTION_ACCEPTED"
  | "SUGGESTION_EDITED"
  | "SUGGESTION_REJECTED"
  | "SUGGESTION_DISMISSED"
  | "PATCH_PROPOSED"
  | "PATCH_APPLIED"
  | "PATCH_UNDONE"
  | "DRAFT_CREATED"
  | "DRAFT_REVISED"
  | "DRAFT_HANDED_OFF"
  | "FUNNEL_STEP_STARTED"
  | "FUNNEL_STEP_COMPLETED"
  | "FUNNEL_STEP_ABANDONED"
  | "FUNNEL_COMPLETED"
  | "FUNNEL_ABANDONED";

export type AiDecisionValue = "ACCEPTED" | "EDITED" | "REJECTED" | "DISMISSED";
export type AiDecisionJsonValue =
  | string
  | number
  | boolean
  | null
  | AiDecisionJsonValue[]
  | { [key: string]: AiDecisionJsonValue };

/** @deprecated Use AiDecisionJsonValue for patch/revision values. */
export type AiDecisionPrimitive = AiDecisionJsonValue;

export interface AiDecisionEventPayload {
  draftId: string;
  draftType: AiDecisionDraftType;
  eventType: AiDecisionEventType;
  source: AiDecisionEventSource;
  idempotencyKey: string;
  requestId?: string;
  correlationId?: string;
  provider?: "googleAds" | "metaAds";
  providerAccountId?: string;
  campaignType?: string;
  taskId?: string;
  promptId?: string;
  promptVersion?: string;
  inputSchemaId?: string;
  outputSchemaId?: string;
  model?: string;
  suggestionId?: string;
  fieldPath?: string;
  decision?: AiDecisionValue;
  stepId?: string;
  stepIndex?: number;
  durationMs?: number;
  outcome?: "SUCCEEDED" | "FAILED" | "ABANDONED";
  evidenceRefs?: string[];
  changes?: Array<{
    fieldPath: string;
    beforeValue: AiDecisionJsonValue;
    afterValue: AiDecisionJsonValue;
  }>;
  expectedParentRevisionId?: string | null;
}

/**
 * Best-effort analytics/audit call. Failures do not block campaign creation
 * or manual editing; the API records each event under the signed-in owner.
 */
export async function recordAiDecisionEvent(
  token: string,
  event: AiDecisionEventPayload,
  options: { keepalive?: boolean } = {},
): Promise<Record<string, unknown> | null> {
  if (!token.trim() || !event.draftId.trim() || !event.idempotencyKey.trim()) return null;
  try {
    const result = await authenticatedApiRequest("/api/ai-decision-events", token, {
      method: "POST",
      body: JSON.stringify(event),
      ...(options.keepalive ? { keepalive: true } : {}),
    }) as { event?: Record<string, unknown> };
    return result?.event && typeof result.event === "object" ? result.event : null;
  } catch {
    return null;
  }
}

export async function loadAiDecisionEvents(
  token: string,
  input: { draftId: string; draftType: AiDecisionDraftType; limit?: number },
): Promise<Record<string, unknown>[]> {
  if (!token.trim() || !input.draftId.trim()) return [];
  const query = new URLSearchParams({
    draftId: input.draftId,
    draftType: input.draftType,
    ...(input.limit ? { limit: String(input.limit) } : {}),
  });
  try {
    const result = await authenticatedApiRequest(
      "/api/ai-decision-events?" + query.toString(),
      token,
      { method: "GET" },
    ) as { events?: Record<string, unknown>[] };
    return Array.isArray(result.events) ? result.events : [];
  } catch {
    return [];
  }
}
