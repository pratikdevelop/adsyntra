export type AiCampaignGenerationProvider = "googleAds" | "metaAds";
export type AiCampaignGenerationGoal =
  | "SALES"
  | "LEADS"
  | "WEBSITE_TRAFFIC"
  | "AWARENESS"
  | "ENGAGEMENT"
  | "APP_INSTALLS";

export interface AiCampaignGenerationIntake {
  businessName: string;
  websiteUrl: string | null;
  industry: string;
  primaryGoal: AiCampaignGenerationGoal;
  selectedProviders?: AiCampaignGenerationProvider[];
}

export interface AiCampaignGenerationCampaignContext {
  businessNameOverride?: string;
  businessContext?: string;
  locationOverride?: string;
  productOrService?: string;
  targetCustomer?: string;
  differentiator?: string;
  workflow?: string;
  offer?: string;
}

export interface StartAiCampaignGenerationInput {
  draftId: string;
  templateId: string;
  templateVersion: string;
  intake: AiCampaignGenerationIntake;
  campaignContext?: AiCampaignGenerationCampaignContext;
  /** A fresh value only when the advertiser explicitly requests a new research/context snapshot. */
  contextRefreshId?: string;
  /** Existing sessionStorage key returned by prepareTemplateHandoff, when this job belongs to a template handoff. */
  handoffStorageKey?: string;
}

export interface StoredAiCampaignGenerationSession {
  draftId: string;
  templateId: string;
  templateVersion: string;
  requestFingerprint: string;
  idempotencyKey: string;
  generationSessionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AiCampaignGenerationJobResponse {
  success: boolean;
  job?: {
    _id?: string;
    generationSessionId?: string;
    status?: string;
    contextRefreshId?: string;
    sharedLogoAssetId?: string;
    tasks?: Record<string, { status?: string; attemptCount?: number; assetIds?: string[] }>;
    normalizedContext?: {
      schemaVersion?: string;
      contextSnapshot?: {
        businessProfile?: {
          source?: "SAVED_BUSINESS_PROFILE" | "CAMPAIGN_INTAKE";
          businessName?: string;
          industry?: { label?: string };
          businessModel?: string | null;
          websiteUrl?: string | null;
          countryCode?: string | null;
          lastUpdatedAt?: string | null;
          address?: { locality?: string | null; administrativeArea?: string | null; countryCode?: string | null } | null;
          serviceAreas?: string[];
          description?: string | null;
          timezone?: string | null;
          currency?: string | null;
        };
        resolvedBusinessIdentity?: {
          businessName?: string;
          businessNameSource?: string;
          industry?: string;
          industrySource?: string;
          websiteUrl?: string | null;
          websiteUrlSource?: string;
        };
        template?: {
          id?: string;
          requestedVersion?: string;
          resolvedVersion?: string | null;
          catalogVersion?: string;
          name?: string | null;
          lifecycleStatus?: string | null;
          objective?: string | null;
          providers?: string[];
          googleCampaignType?: string | null;
          googlePerformanceGoal?: string | null;
          metaOptimizationGoal?: string | null;
          status?: "RESOLVED" | "VERSION_MISMATCH" | "NOT_FOUND";
        };
        campaignBrief?: Record<string, string>;
        warnings?: string[];
        evidenceProvenance?: Array<{
          id: string;
          source: string;
          url: string | null;
          retrievedAt: string;
          status: "SAVED" | "ADVERTISER_SUPPLIED" | "CATALOG" | "RESEARCHED";
          trustLevel: "HIGH" | "MEDIUM" | "LOW";
        }>;
        modelHypotheses?: Array<{
          fieldPath: string;
          summary: string;
          evidenceIds: string[];
          confidence: number | null;
          requiresAdvertiserConfirmation: true;
        }>;
      };
      blueprint?: {
        research?: { conflicts?: string[] };
      };
      research?: { status?: string; limitations?: string[] };
    };
    [key: string]: unknown;
  };
  reused?: boolean;
  retriedTasks?: string[];
  resetTasks?: string[];
  cancelled?: boolean;
  message?: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const STORAGE_PREFIX = "adsyntra:ai-campaign-generation:v1";

function storageOrThrow(storage?: StorageLike): StorageLike {
  if (storage) return storage;
  if (typeof window === "undefined") {
    throw new Error("Browser storage is unavailable. Supply a storage adapter.");
  }
  return window.localStorage;
}

function makeIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `generation-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

function makeStorageKey(ownerUserId: string, draftId: string): string {
  if (!ownerUserId.trim() || !draftId.trim()) {
    throw new Error("An authenticated owner and draft ID are required for generation-session storage.");
  }
  return `${STORAGE_PREFIX}:${encodeURIComponent(ownerUserId)}:${encodeURIComponent(draftId)}`;
}


const CAMPAIGN_CONTEXT_FIELDS = [
  "businessNameOverride",
  "businessContext",
  "locationOverride",
  "productOrService",
  "targetCustomer",
  "differentiator",
  "workflow",
  "offer",
] as const;

export function readAiCampaignContextFromTemplateHandoff(
  handoffStorageKey: string,
  handoffStorage: StorageLike,
): AiCampaignGenerationCampaignContext | undefined {
  if (!handoffStorageKey.trim()) return undefined;
  const raw = handoffStorage.getItem(handoffStorageKey);
  if (!raw) throw new Error("The saved template handoff could not be found.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("The saved template handoff is invalid.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("The saved template handoff is invalid.");
  }
  const personalization = (parsed as Record<string, unknown>).personalization;
  if (!personalization || typeof personalization !== "object" || Array.isArray(personalization)) {
    return undefined;
  }
  const campaign = (personalization as Record<string, unknown>).campaign;
  if (!campaign || typeof campaign !== "object" || Array.isArray(campaign)) {
    return undefined;
  }
  const result: Record<string, string> = {};
  for (const key of CAMPAIGN_CONTEXT_FIELDS) {
    const value = (campaign as Record<string, unknown>)[key];
    if (value === undefined || value === null || value === "") continue;
    if (typeof value !== "string") throw new Error("Template handoff campaign context is invalid.");
    const normalized = value.trim();
    if (normalized) result[key] = normalized;
  }
  return Object.keys(result).length ? result as AiCampaignGenerationCampaignContext : undefined;
}


export function getStoredAiCampaignGenerationSessions(
  ownerUserId: string,
  draftId: string,
  providedStorage?: StorageLike,
): StoredAiCampaignGenerationSession[] {
  const storage = storageOrThrow(providedStorage);
  return readSessions(storage, makeStorageKey(ownerUserId, draftId));
}

export function createAiCampaignContextRefreshId(): string {
  return `context-refresh-${makeIdempotencyKey()}`;
}

export function fingerprintAiCampaignGenerationInput(input: StartAiCampaignGenerationInput): string {
  const intake = input.intake;
  return JSON.stringify({
    draftId: input.draftId.trim(),
    templateId: input.templateId.trim(),
    templateVersion: input.templateVersion.trim(),
    contextRefreshId: input.contextRefreshId?.trim() || null,
    intake: {
      businessName: intake.businessName.trim(),
      websiteUrl: intake.websiteUrl?.trim() || null,
      industry: intake.industry.trim(),
      primaryGoal: intake.primaryGoal,
      selectedProviders: [...(intake.selectedProviders ?? ["googleAds", "metaAds"])].sort(),
    },
    campaignContext: Object.fromEntries(
      Object.entries(input.campaignContext ?? {})
        .map(([key, value]) => [key, typeof value === "string" ? value.trim() : value])
        .filter(([, value]) => typeof value === "string" && value.length > 0)
        .sort(([left], [right]) => String(left).localeCompare(String(right))),
    ),
  });
}

function readSessions(storage: StorageLike, key: string): StoredAiCampaignGenerationSession[] {
  const raw = storage.getItem(key);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is StoredAiCampaignGenerationSession => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return false;
      const candidate = item as Record<string, unknown>;
      return typeof candidate.draftId === "string" &&
        typeof candidate.templateId === "string" &&
        typeof candidate.templateVersion === "string" &&
        typeof candidate.requestFingerprint === "string" &&
        typeof candidate.idempotencyKey === "string" &&
        (candidate.generationSessionId === null || typeof candidate.generationSessionId === "string");
    });
  } catch {
    return [];
  }
}

/**
 * Create the idempotency key before the network request and persist it first.
 * A browser refresh or a lost HTTP response therefore reuses the same key.
 */
export function getOrCreateAiCampaignGenerationSession(
  ownerUserId: string,
  input: StartAiCampaignGenerationInput,
  providedStorage?: StorageLike,
): StoredAiCampaignGenerationSession {
  const storage = storageOrThrow(providedStorage);
  const key = makeStorageKey(ownerUserId, input.draftId);
  const sessions = readSessions(storage, key);
  const requestFingerprint = fingerprintAiCampaignGenerationInput(input);
  const existing = [...sessions].reverse().find((session) =>
    session.requestFingerprint === requestFingerprint &&
    session.templateId === input.templateId &&
    session.templateVersion === input.templateVersion,
  );
  if (existing) return existing;

  const now = new Date().toISOString();
  const session: StoredAiCampaignGenerationSession = {
    draftId: input.draftId.trim(),
    templateId: input.templateId.trim(),
    templateVersion: input.templateVersion.trim(),
    requestFingerprint,
    idempotencyKey: makeIdempotencyKey(),
    generationSessionId: null,
    createdAt: now,
    updatedAt: now,
  };
  // Retain a small history so an edited brief can start a new generation
  // without overwriting the previous job's recoverable identity.
  storage.setItem(key, JSON.stringify([...sessions, session].slice(-10)));
  return session;
}


export function attachAiCampaignGenerationSessionToHandoff(
  handoffStorageKey: string,
  generationSessionId: string,
  providedStorage?: StorageLike,
): void {
  const storage = providedStorage ?? (
    typeof window !== "undefined" ? window.sessionStorage : undefined
  );
  if (!storage) {
    throw new Error("Template handoff storage is unavailable.");
  }
  if (!handoffStorageKey.trim() || !generationSessionId.trim()) {
    throw new Error("A handoff key and generation session ID are required.");
  }

  const raw = storage.getItem(handoffStorageKey);
  if (!raw) {
    throw new Error("The saved template handoff could not be found.");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error("The saved template handoff is invalid.");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("The saved template handoff is invalid.");
  }

  storage.setItem(
    handoffStorageKey,
    JSON.stringify({
      ...(payload as Record<string, unknown>),
      generationSessionId: generationSessionId.trim(),
    }),
  );
}

export function persistAiCampaignGenerationJobId(
  ownerUserId: string,
  draftId: string,
  idempotencyKey: string,
  generationSessionId: string,
  providedStorage?: StorageLike,
): void {
  const storage = storageOrThrow(providedStorage);
  const key = makeStorageKey(ownerUserId, draftId);
  const sessions = readSessions(storage, key);
  const next = sessions.map((session) =>
    session.idempotencyKey === idempotencyKey
      ? { ...session, generationSessionId, updatedAt: new Date().toISOString() }
      : session,
  );
  if (!next.some((session) => session.idempotencyKey === idempotencyKey)) {
    throw new Error("The local generation session could not be found. Start the request again.");
  }
  storage.setItem(key, JSON.stringify(next));
}

function resolveApiBaseUrl(apiBaseUrl?: string): string {
  const configured = apiBaseUrl ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:5000";
  return configured.replace(/\/+$/, "");
}

async function generationRequest<T extends AiCampaignGenerationJobResponse>(
  endpoint: string,
  token: string,
  options: RequestInit = {},
  apiBaseUrl?: string,
): Promise<T> {
  if (!token.trim()) throw new Error("An authentication token is required.");
  const response = await fetch(`${resolveApiBaseUrl(apiBaseUrl)}${endpoint}`, {
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => null) as T | null;
  if (!response.ok || !payload?.success) {
    throw new Error(payload?.message || `Campaign generation request failed (${response.status}).`);
  }
  return payload;
}

export async function startOrResumeAiCampaignGeneration(
  ownerUserId: string,
  token: string,
  input: StartAiCampaignGenerationInput,
  options: { storage?: StorageLike; handoffStorage?: StorageLike; apiBaseUrl?: string } = {},
): Promise<AiCampaignGenerationJobResponse> {
  const storage = storageOrThrow(options.storage);
  const handoffStorage = options.handoffStorage ?? (
    typeof window !== "undefined" ? window.sessionStorage : undefined
  );
  if (input.handoffStorageKey && !handoffStorage) {
    throw new Error("Template handoff storage is unavailable.");
  }
  const handoffCampaignContext = input.handoffStorageKey && handoffStorage
    ? readAiCampaignContextFromTemplateHandoff(input.handoffStorageKey, handoffStorage)
    : undefined;
  const mergedCampaignContext = {
    ...(handoffCampaignContext ?? {}),
    ...(input.campaignContext ?? {}),
  };
  const requestInput: StartAiCampaignGenerationInput = {
    ...input,
    ...(Object.keys(mergedCampaignContext).length ? { campaignContext: mergedCampaignContext } : {}),
  };
  const session = getOrCreateAiCampaignGenerationSession(ownerUserId, requestInput, storage);
  const response = await generationRequest<AiCampaignGenerationJobResponse>(
    "/api/ai-campaign-generation/jobs",
    token,
    {
      method: "POST",
      body: JSON.stringify({
        draftId: requestInput.draftId,
        templateId: requestInput.templateId,
        templateVersion: requestInput.templateVersion,
        idempotencyKey: session.idempotencyKey,
        intake: requestInput.intake,
        ...(requestInput.campaignContext ? { campaignContext: requestInput.campaignContext } : {}),
        ...(requestInput.contextRefreshId ? { contextRefreshId: requestInput.contextRefreshId } : {}),
      }),
    },
    options.apiBaseUrl,
  );
  const generationSessionId =
    response.job?.generationSessionId ?? response.job?._id;
  if (generationSessionId) {
    persistAiCampaignGenerationJobId(
      ownerUserId,
      input.draftId,
      session.idempotencyKey,
      generationSessionId,
      storage,
    );
    if (input.handoffStorageKey) {
      attachAiCampaignGenerationSessionToHandoff(
        input.handoffStorageKey,
        generationSessionId,
        options.handoffStorage,
      );
    }
  }
  return response;
}

/**
 * Explicitly starts a fresh generation session so website research and the
 * normalized business-context snapshot are rebuilt. The previous job and its
 * reviewable assets remain untouched.
 */
export async function refreshAiCampaignGenerationContext(
  ownerUserId: string,
  token: string,
  input: StartAiCampaignGenerationInput,
  options: { storage?: StorageLike; handoffStorage?: StorageLike; apiBaseUrl?: string } = {},
): Promise<AiCampaignGenerationJobResponse> {
  return startOrResumeAiCampaignGeneration(
    ownerUserId,
    token,
    { ...input, contextRefreshId: createAiCampaignContextRefreshId() },
    options,
  );
}

export async function getAiCampaignGenerationJob(
  token: string,
  generationSessionId: string,
  apiBaseUrl?: string,
): Promise<AiCampaignGenerationJobResponse> {
  return generationRequest(
    `/api/ai-campaign-generation/jobs/${encodeURIComponent(generationSessionId)}`,
    token,
    { method: "GET" },
    apiBaseUrl,
  );
}


/**
 * Resume a persisted session after a page remount. This deliberately reads
 * the server-owned job instead of issuing another start request once its ID
 * is known. When the initial POST response was lost, callers use
 * startOrResumeAiCampaignGeneration with the same input; its persisted
 * idempotency key safely resolves the original server job.
 */
export async function resumeAiCampaignGenerationSession(
  ownerUserId: string,
  token: string,
  draftId: string,
  options: { storage?: StorageLike; apiBaseUrl?: string } = {},
): Promise<AiCampaignGenerationJobResponse> {
  const sessions = getStoredAiCampaignGenerationSessions(
    ownerUserId,
    draftId,
    options.storage,
  );
  const session = [...sessions].reverse().find((item) => item.generationSessionId);
  if (!session?.generationSessionId) {
    throw new Error(
      "This draft has no saved generation job ID yet. Retry the start request with the original brief to safely resume its idempotency key.",
    );
  }
  return getAiCampaignGenerationJob(
    token,
    session.generationSessionId,
    options.apiBaseUrl,
  );
}

export async function retryAiCampaignGenerationJob(
  token: string,
  generationSessionId: string,
  tasks?: Array<"businessContext" | "logo" | "googleAds" | "metaAds">,
  apiBaseUrl?: string,
): Promise<AiCampaignGenerationJobResponse> {
  return generationRequest(
    `/api/ai-campaign-generation/jobs/${encodeURIComponent(generationSessionId)}/retry`,
    token,
    {
      method: "POST",
      body: JSON.stringify(tasks ? { tasks } : {}),
    },
    apiBaseUrl,
  );
}

export async function cancelAiCampaignGenerationJob(
  token: string,
  generationSessionId: string,
  apiBaseUrl?: string,
): Promise<AiCampaignGenerationJobResponse> {
  return generationRequest(
    `/api/ai-campaign-generation/jobs/${encodeURIComponent(generationSessionId)}/cancel`,
    token,
    { method: "POST" },
    apiBaseUrl,
  );
}
