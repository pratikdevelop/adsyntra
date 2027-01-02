import type { FilterQuery, UpdateQuery } from "mongoose";

import {
  type AdvertisingProvider,
  type ProviderCampaignData,
} from "../../models/campaign.model.js";
import OnboardingRunModel, {
  type OnboardingRun,
} from "../../models/onboarding-run.model.js";
import type {
  AiCampaignDraftProvider,
  AiCampaignDraftConsumptionState,
  OnboardingAiCampaignProviderConsumption,
} from "./onboarding-run.types.js";

const AI_DRAFT_INELIGIBLE_STATUSES = new Set([
  "NOT_SELECTED",
  "NOT_RECOMMENDED",
  "BLOCKED",
  "PREVIEW_ONLY",
]);
const PROVIDERS: AiCampaignDraftProvider[] = ["googleAds", "metaAds"];

type RecordValue = Record<string, unknown>;

export class AiCampaignDraftConsumptionError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = "AiCampaignDraftConsumptionError";
  }
}

export interface AiCampaignDraftProviderOutcome {
  accountId: string;
  success: boolean;
  creationStatus: string;
  providerCampaignId?: string | null;
  providerCampaignResourceName?: string | null;
  resources?: unknown[];
  lastError?: string | null;
  lastErrorStatusCode?: number | null;
}

export interface AiCampaignDraftRunSnapshot {
  _id: unknown;
  clerkUserId: string;
  selectedProviders?: unknown;
  aiCampaignDraft?: unknown;
  aiCampaignDraftConsumption?: unknown;
  updatedAt?: Date;
}

export type LoadOwnedAiCampaignDraftRun = (
  runId: string,
  clerkUserId: string,
) => Promise<AiCampaignDraftRunSnapshot | null>;

export type AtomicAiCampaignDraftClaim = (
  filter: FilterQuery<OnboardingRun>,
  update: UpdateQuery<OnboardingRun>,
) => Promise<boolean>;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function providerKey(value: unknown): AiCampaignDraftProvider | null {
  if (value === "google" || value === "googleAds") return "googleAds";
  if (value === "meta" || value === "metaAds") return "metaAds";
  return null;
}

function getDraftProviders(run: AiCampaignDraftRunSnapshot): RecordValue | null {
  const draft = isRecord(run.aiCampaignDraft) ? run.aiCampaignDraft : null;
  const providerDrafts = isRecord(draft?.providerDrafts) ? draft.providerDrafts : null;
  const providers = isRecord(providerDrafts?.providers) ? providerDrafts.providers : null;
  return providers;
}

function getProviderDraft(
  run: AiCampaignDraftRunSnapshot,
  provider: AiCampaignDraftProvider,
): RecordValue | null {
  const providers = getDraftProviders(run);
  const draft = providers?.[provider];
  return isRecord(draft) ? draft : null;
}

function getProviderDraftStatus(
  run: AiCampaignDraftRunSnapshot,
  provider: AiCampaignDraftProvider,
): string {
  return String(getProviderDraft(run, provider)?.status ?? "").trim().toUpperCase();
}

function hasEligibleProviderDraft(
  run: AiCampaignDraftRunSnapshot,
  provider: AiCampaignDraftProvider,
): boolean {
  const draft = getProviderDraft(run, provider);
  return Boolean(
    draft &&
    !AI_DRAFT_INELIGIBLE_STATUSES.has(
      String(draft.status ?? "").trim().toUpperCase(),
    ),
  );
}

export function getEligibleAiCampaignDraftProviders(
  run: AiCampaignDraftRunSnapshot,
): AiCampaignDraftProvider[] {
  const selected = Array.isArray(run.selectedProviders)
    ? run.selectedProviders.map(providerKey).filter(
        (provider): provider is AiCampaignDraftProvider => provider !== null,
      )
    : [];
  const originalSelection = selected.length
    ? selected
    : PROVIDERS.filter((provider) => hasEligibleProviderDraft(run, provider));

  return PROVIDERS.filter(
    (provider) =>
      originalSelection.includes(provider) &&
      hasEligibleProviderDraft(run, provider),
  );
}

function getBoundAccountId(
  run: AiCampaignDraftRunSnapshot,
  provider: AiCampaignDraftProvider,
): string | null {
  const draft = getProviderDraft(run, provider);
  const fields = Array.isArray(draft?.fields) ? draft.fields : [];
  const accountField = fields.find(
    (field) =>
      isRecord(field) &&
      field.path === "campaign.providerAccountId",
  );
  if (
    !isRecord(accountField) ||
    accountField.state !== "RESOLVED" ||
    accountField.source !== "ACCOUNT_LOOKUP" ||
    typeof accountField.value !== "string"
  ) {
    return null;
  }
  const accountId = accountField.value.trim();
  return accountId || null;
}

function readConsumptionProvider(
  run: AiCampaignDraftRunSnapshot,
  provider: AiCampaignDraftProvider,
): Partial<OnboardingAiCampaignProviderConsumption> | null {
  const consumption = isRecord(run.aiCampaignDraftConsumption)
    ? run.aiCampaignDraftConsumption
    : null;
  const providers = isRecord(consumption?.providers)
    ? consumption.providers
    : null;
  const state = providers?.[provider];
  return isRecord(state)
    ? state as Partial<OnboardingAiCampaignProviderConsumption>
    : null;
}

function getExpectedProviders(
  run: AiCampaignDraftRunSnapshot,
): AiCampaignDraftProvider[] {
  const consumption = isRecord(run.aiCampaignDraftConsumption)
    ? run.aiCampaignDraftConsumption
    : null;
  const savedExpected = Array.isArray(consumption?.expectedProviders)
    ? consumption.expectedProviders.map(providerKey).filter(
        (provider): provider is AiCampaignDraftProvider => provider !== null,
      )
    : [];
  return savedExpected.length
    ? PROVIDERS.filter((provider) => savedExpected.includes(provider))
    : getEligibleAiCampaignDraftProviders(run);
}

function validateProviderRequest(
  run: AiCampaignDraftRunSnapshot,
  providers: AdvertisingProvider[],
  accountIds: Partial<Record<AiCampaignDraftProvider, string>>,
  requireDraft: boolean,
): AiCampaignDraftProvider[] {
  const expectedProviders = getExpectedProviders(run);
  if (!expectedProviders.length) {
    throw new AiCampaignDraftConsumptionError(
      "The saved onboarding draft has no eligible provider campaigns.",
      409,
    );
  }
  if (requireDraft && !run.aiCampaignDraft) {
    throw new AiCampaignDraftConsumptionError(
      "The saved AI campaign draft has already been completed or is unavailable.",
      409,
    );
  }

  const eligibleNow = new Set(getEligibleAiCampaignDraftProviders(run));
  for (const provider of providers) {
    if (!expectedProviders.includes(provider) || !eligibleNow.has(provider)) {
      throw new AiCampaignDraftConsumptionError(
        `${provider} was not selected as an eligible provider for this saved AI campaign draft.`,
        409,
      );
    }

    const boundAccountId = getBoundAccountId(run, provider);
    if (!boundAccountId) {
      throw new AiCampaignDraftConsumptionError(
        `Resolve the selected ${provider} account for this AI draft before campaign creation.`,
        409,
      );
    }
    if (accountIds[provider] !== boundAccountId) {
      throw new AiCampaignDraftConsumptionError(
        `The selected ${provider} account does not match the account bound to this AI draft. Reload and resolve the saved provider draft before retrying.`,
        409,
      );
    }

    const status = readConsumptionProvider(run, provider)?.status ?? "AVAILABLE";
    if (status !== "AVAILABLE") {
      throw new AiCampaignDraftConsumptionError(
        status === "SUCCEEDED"
          ? `${provider} was already created from this AI draft.`
          : status === "NEEDS_ATTENTION"
            ? `${provider} has a partial or uncertain creation result. Use its existing recovery path; full campaign replay is blocked.`
            : `${provider} is already being created from this AI draft.`,
        409,
      );
    }
  }
  return expectedProviders;
}

export async function loadOwnedAiCampaignDraftRun(
  runId: string,
  clerkUserId: string,
): Promise<AiCampaignDraftRunSnapshot | null> {
  return OnboardingRunModel.findOne({ _id: runId, clerkUserId })
    .lean()
    .exec() as Promise<AiCampaignDraftRunSnapshot | null>;
}

export async function validateAiCampaignDraftRequest(input: {
  runId: string;
  clerkUserId: string;
  providers: AdvertisingProvider[];
  accountIds: Partial<Record<AiCampaignDraftProvider, string>>;
  loadRun?: LoadOwnedAiCampaignDraftRun;
}): Promise<AiCampaignDraftProvider[]> {
  const run = await (input.loadRun ?? loadOwnedAiCampaignDraftRun)(
    input.runId,
    input.clerkUserId,
  );
  if (!run) {
    throw new AiCampaignDraftConsumptionError("Onboarding run not found.", 404);
  }
  return validateProviderRequest(
    run,
    input.providers,
    input.accountIds,
    true,
  );
}

export function buildAiCampaignDraftClaimFilter(input: {
  run: AiCampaignDraftRunSnapshot;
  runId: string;
  clerkUserId: string;
  expectedProviders: AiCampaignDraftProvider[];
  providers: AiCampaignDraftProvider[];
  accountIds: Partial<Record<AiCampaignDraftProvider, string>>;
}): FilterQuery<OnboardingRun> {
  const conditions: FilterQuery<OnboardingRun>[] = [
    {
      $or: [
        { "aiCampaignDraftConsumption.expectedProviders": { $exists: false } },
        { "aiCampaignDraftConsumption.expectedProviders": input.expectedProviders },
      ],
    },
  ];

  for (const provider of input.providers) {
    const statusPath = `aiCampaignDraftConsumption.providers.${provider}.status`;
    const draftProviderPath = `aiCampaignDraft.providerDrafts.providers.${provider}`;
    conditions.push(
      {
        $or: [
          { [statusPath]: { $exists: false } },
          { [statusPath]: "AVAILABLE" },
        ],
      },
      {
        [`${draftProviderPath}.status`]: getProviderDraftStatus(input.run, provider),
      },
      {
        [`${draftProviderPath}.fields`]: {
          $elemMatch: {
            path: "campaign.providerAccountId",
            value: input.accountIds[provider],
            state: "RESOLVED",
            source: "ACCOUNT_LOOKUP",
          },
        },
      },
    );
  }

  return {
    _id: input.runId,
    clerkUserId: input.clerkUserId,
    selectedProviders: input.run.selectedProviders,
    aiCampaignDraft: { $exists: true, $ne: null },
    $and: conditions,
  };
}

export function buildAiCampaignDraftClaimUpdate(input: {
  expectedProviders: AiCampaignDraftProvider[];
  providers: AiCampaignDraftProvider[];
  accountIds: Partial<Record<AiCampaignDraftProvider, string>>;
  requestId: string;
  startedAt: Date;
}): UpdateQuery<OnboardingRun> {
  const set: Record<string, unknown> = {
    "aiCampaignDraftConsumption.expectedProviders": input.expectedProviders,
    "aiCampaignDraftConsumption.completedAt": null,
  };
  for (const provider of input.providers) {
    set[`aiCampaignDraftConsumption.providers.${provider}`] = {
      status: "IN_PROGRESS",
      campaignId: null,
      accountId: input.accountIds[provider],
      requestId: input.requestId,
      startedAt: input.startedAt,
      completedAt: null,
      lastError: null,
    };
  }
  return { $set: set };
}

async function mongooseAtomicClaim(
  filter: FilterQuery<OnboardingRun>,
  update: UpdateQuery<OnboardingRun>,
): Promise<boolean> {
  const claimed = await OnboardingRunModel.findOneAndUpdate(
    filter,
    update,
    { new: true, runValidators: true },
  )
    .lean()
    .exec();
  return Boolean(claimed);
}

export async function claimAiCampaignDraftProviders(input: {
  runId: string;
  clerkUserId: string;
  providers: AdvertisingProvider[];
  accountIds: Partial<Record<AiCampaignDraftProvider, string>>;
  requestId: string;
  loadRun?: LoadOwnedAiCampaignDraftRun;
  atomicClaim?: AtomicAiCampaignDraftClaim;
}): Promise<AiCampaignDraftProvider[]> {
  const loadRun = input.loadRun ?? loadOwnedAiCampaignDraftRun;
  const run = await loadRun(input.runId, input.clerkUserId);
  if (!run) {
    throw new AiCampaignDraftConsumptionError("Onboarding run not found.", 404);
  }
  const expectedProviders = validateProviderRequest(
    run,
    input.providers,
    input.accountIds,
    true,
  );
  const filter = buildAiCampaignDraftClaimFilter({
    run,
    runId: input.runId,
    clerkUserId: input.clerkUserId,
    expectedProviders,
    providers: input.providers,
    accountIds: input.accountIds,
  });
  const update = buildAiCampaignDraftClaimUpdate({
    expectedProviders,
    providers: input.providers,
    accountIds: input.accountIds,
    requestId: input.requestId,
    startedAt: new Date(),
  });
  const claimed = await (input.atomicClaim ?? mongooseAtomicClaim)(filter, update);
  if (!claimed) {
    const latest = await loadRun(input.runId, input.clerkUserId);
    if (!latest) {
      throw new AiCampaignDraftConsumptionError("Onboarding run not found.", 404);
    }
    throw new AiCampaignDraftConsumptionError(
      "One or more selected providers are already claimed or consumed for this AI draft. Reload the draft before retrying.",
      409,
    );
  }
  return expectedProviders;
}

export async function attachAiCampaignIdToDraftConsumption(input: {
  runId: string;
  clerkUserId: string;
  providers: AdvertisingProvider[];
  requestId: string;
  campaignId: string;
}): Promise<void> {
  const updates: Record<string, unknown> = {};
  const conditions: FilterQuery<OnboardingRun>[] = [];
  for (const provider of input.providers) {
    const providerPath = `aiCampaignDraftConsumption.providers.${provider}`;
    conditions.push({
      [`${providerPath}.status`]: "IN_PROGRESS",
      [`${providerPath}.requestId`]: input.requestId,
    });
    updates[`${providerPath}.campaignId`] = input.campaignId;
  }
  const result = await OnboardingRunModel.updateOne(
    {
      _id: input.runId,
      clerkUserId: input.clerkUserId,
      $and: conditions,
    },
    { $set: updates },
    { runValidators: true },
  ).exec();
  if (result.matchedCount !== 1) {
    throw new AiCampaignDraftConsumptionError(
      "The provider claim changed before the campaign record could be attached. No provider mutation was started.",
      409,
    );
  }
}

export async function releaseAiCampaignDraftProviders(input: {
  runId: string;
  clerkUserId: string;
  providers: AdvertisingProvider[];
  requestId: string;
  lastError: string;
}): Promise<void> {
  const updates: Record<string, unknown> = {};
  const conditions: FilterQuery<OnboardingRun>[] = [];
  const completedAt = new Date();
  for (const provider of input.providers) {
    const providerPath = `aiCampaignDraftConsumption.providers.${provider}`;
    conditions.push({
      [`${providerPath}.status`]: "IN_PROGRESS",
      [`${providerPath}.requestId`]: input.requestId,
    });
    updates[`${providerPath}.status`] = "AVAILABLE";
    updates[`${providerPath}.campaignId`] = null;
    updates[`${providerPath}.completedAt`] = completedAt;
    updates[`${providerPath}.lastError`] = formatOutcomeError(input.lastError);
  }
  await OnboardingRunModel.updateOne(
    {
      _id: input.runId,
      clerkUserId: input.clerkUserId,
      $and: conditions,
    },
    { $set: updates },
    { runValidators: true },
  ).exec();
}

export const AI_CAMPAIGN_DRAFT_PROVIDER_CLAIM_STALE_AFTER_MS = (() => {
  const configured = Number(
    process.env.AI_CAMPAIGN_DRAFT_PROVIDER_CLAIM_STALE_AFTER_MS,
  );
  return Number.isFinite(configured) && configured >= 60_000
    ? configured
    : 15 * 60 * 1000;
})();

/**
 * A claim is stale only after its configured lease has elapsed. Callers must
 * still reconcile the durable campaign record before releasing/reclassifying it.
 */
export function isAiCampaignDraftProviderClaimStale(
  startedAt: Date | string | null | undefined,
  now = new Date(),
  staleAfterMs = AI_CAMPAIGN_DRAFT_PROVIDER_CLAIM_STALE_AFTER_MS,
): boolean {
  const startedAtMs = startedAt instanceof Date
    ? startedAt.getTime()
    : typeof startedAt === "string"
      ? Date.parse(startedAt)
      : Number.NaN;

  return Number.isFinite(startedAtMs) &&
    Number.isFinite(now.getTime()) &&
    Number.isFinite(staleAfterMs) &&
    staleAfterMs >= 60_000 &&
    now.getTime() - startedAtMs >= staleAfterMs;
}

const UNCERTAIN_PROVIDER_ERROR_PATTERN =
  /time.?out|timed out|socket hang up|connection reset|econnreset|etimedout|aborted|unknown outcome|network error/i;

export function isUncertainProviderFailure(
  statusCode: number | null | undefined,
  errorMessage?: string | null,
): boolean {
  if (typeof statusCode === "number" && Number.isFinite(statusCode)) {
    if (statusCode >= 500 || statusCode === 408 || statusCode === 499) {
      return true;
    }
  }
  if (typeof errorMessage === "string" && UNCERTAIN_PROVIDER_ERROR_PATTERN.test(errorMessage)) {
    return true;
  }
  return false;
}

/**
 * A persisted campaign row with a pending/unknown provider state may belong to
 * a still-running mutation. Only known terminal outcomes can be released from
 * a stale claim; all other values require reconciliation and stay protected.
 */
export function classifyStaleAiCampaignDraftProviderOutcome(
  outcome: AiCampaignDraftProviderOutcome,
): AiCampaignDraftConsumptionState {
  const status = outcome.creationStatus.trim().toLowerCase();
  if (!["created", "failed", "partial", "needs_attention"].includes(status)) {
    return "NEEDS_ATTENTION";
  }
  return classifyAiCampaignDraftProviderOutcome(outcome);
}

export function classifyAiCampaignDraftProviderOutcome(
  outcome: AiCampaignDraftProviderOutcome,
): AiCampaignDraftConsumptionState {
  const status = outcome.creationStatus.trim().toLowerCase();
  if (outcome.success && status === "created") return "SUCCEEDED";

  const hasRemoteResources =
    Boolean(outcome.providerCampaignId?.trim()) ||
    Boolean(outcome.providerCampaignResourceName?.trim()) ||
    Boolean(outcome.resources?.length);
  if (hasRemoteResources || status === "partial" || status === "needs_attention") {
    return "NEEDS_ATTENTION";
  }
  // A provider left pending because execution never reached it has no remote
  // resources and remains available for the next draft handoff.
  if (status === "pending" || status === "not_started" || status === "available") {
    return "AVAILABLE";
  }

  const code = outcome.lastErrorStatusCode;
  if (
    status === "failed" &&
    typeof code === "number" &&
    code >= 400 &&
    code < 500 &&
    !isUncertainProviderFailure(code, outcome.lastError)
  ) {
    return "AVAILABLE";
  }
  return "NEEDS_ATTENTION";
}

function formatOutcomeError(value: string | null | undefined): string | null {
  const error = value?.trim();
  return error ? error.slice(0, 500) : null;
}

export function buildAiCampaignDraftProviderConsumption(
  input: {
    outcome: AiCampaignDraftProviderOutcome;
    campaignId: string;
    requestId: string;
    startedAt?: Date | null;
    completedAt: Date;
  },
): OnboardingAiCampaignProviderConsumption {
  const status = classifyAiCampaignDraftProviderOutcome(input.outcome);
  return {
    status,
    campaignId: input.campaignId,
    accountId: input.outcome.accountId,
    requestId: input.requestId,
    startedAt: input.startedAt ?? null,
    completedAt: input.completedAt,
    lastError: status === "SUCCEEDED" ? null : formatOutcomeError(input.outcome.lastError),
  };
}

export function areAiCampaignDraftProvidersComplete(
  expectedProviders: AiCampaignDraftProvider[],
  providers: Partial<Record<AiCampaignDraftProvider, { status?: unknown }>>,
): boolean {
  return expectedProviders.length > 0 &&
    expectedProviders.every((provider) => providers[provider]?.status === "SUCCEEDED");
}

function outcomeFromCampaignProvider(
  provider: ProviderCampaignData | undefined,
): AiCampaignDraftProviderOutcome | null {
  if (!provider) return null;
  return {
    accountId: provider.accountId,
    success: provider.creationStatus === "created",
    creationStatus: provider.creationStatus,
    providerCampaignId: provider.providerCampaignId,
    providerCampaignResourceName: provider.providerCampaignResourceName,
    resources: provider.resources,
    lastError: provider.lastError,
    lastErrorStatusCode: provider.lastErrorStatusCode,
  };
}

export async function finalizeAiCampaignDraftProviders(input: {
  runId: string;
  clerkUserId: string;
  campaignId: string;
  requestId: string;
  outcomes: Partial<Record<AiCampaignDraftProvider, AiCampaignDraftProviderOutcome>>;
}): Promise<void> {
  const run = await loadOwnedAiCampaignDraftRun(input.runId, input.clerkUserId);
  if (!run) {
    throw new AiCampaignDraftConsumptionError("Onboarding run not found.", 404);
  }
  const expectedProviders = getExpectedProviders(run);
  if (!expectedProviders.length) {
    throw new AiCampaignDraftConsumptionError(
      "The saved AI draft has no provider completion record.",
      409,
    );
  }

  const completionAt = new Date();
  for (const provider of expectedProviders) {
    const outcome = input.outcomes[provider];
    if (!outcome) continue;
    const providerPath = `aiCampaignDraftConsumption.providers.${provider}`;
    const previousConsumption = readConsumptionProvider(run, provider);
    const providerConsumption = buildAiCampaignDraftProviderConsumption({
      outcome,
      campaignId: input.campaignId,
      requestId: input.requestId,
      startedAt: previousConsumption?.startedAt instanceof Date
        ? previousConsumption.startedAt
        : null,
      completedAt: completionAt,
    });
    await OnboardingRunModel.updateOne(
      {
        _id: input.runId,
        clerkUserId: input.clerkUserId,
        [`${providerPath}.requestId`]: input.requestId,
        [`${providerPath}.status`]: {
          $in: providerConsumption.status === "SUCCEEDED"
            ? ["IN_PROGRESS", "AVAILABLE", "NEEDS_ATTENTION", "SUCCEEDED"]
            : ["IN_PROGRESS", "AVAILABLE"],
        },
      },
      {
        $set: {
          [`${providerPath}.status`]: providerConsumption.status,
          [`${providerPath}.campaignId`]: providerConsumption.campaignId,
          [`${providerPath}.accountId`]: providerConsumption.accountId,
          [`${providerPath}.completedAt`]: providerConsumption.completedAt,
          [`${providerPath}.lastError`]: providerConsumption.lastError,
        },
      },
      { runValidators: true },
    ).exec();
  }

  // Keep the shared draft until every selected provider is complete.
  // NEEDS_ATTENTION providers remain excluded by validateProviderRequest and
  // campaignStartFromSavedAiDraft; AVAILABLE providers can still be resumed
  // without replaying or recreating the resources of a successful/partial peer.

  const completionFilter: FilterQuery<OnboardingRun> = {
    _id: input.runId,
    clerkUserId: input.clerkUserId,
    "aiCampaignDraftConsumption.expectedProviders": expectedProviders,
    $and: expectedProviders.map((provider) => ({
      [`aiCampaignDraftConsumption.providers.${provider}.status`]: "SUCCEEDED",
    })),
  };
  await OnboardingRunModel.updateOne(
    completionFilter,
    {
      $unset: {
        aiCampaignDraft: 1,
        aiCampaignDraftGeneratedAt: 1,
      },
      $set: {
        "aiCampaignDraftConsumption.completedAt": completionAt,
      },
    },
    { runValidators: true },
  ).exec();
}

export function getAiCampaignDraftOutcomeFromCampaign(
  data: ProviderCampaignData | undefined,
): AiCampaignDraftProviderOutcome | null {
  return outcomeFromCampaignProvider(data);
}

export async function reconcileAiCampaignDraftIdempotencyReplay(input: {
  runId: string;
  clerkUserId: string;
  requestId: string;
  campaignId: string;
  platforms: AdvertisingProvider[];
  providers: Partial<Record<AiCampaignDraftProvider, ProviderCampaignData>>;
}): Promise<void> {
  const run = await loadOwnedAiCampaignDraftRun(input.runId, input.clerkUserId);
  if (!run) {
    throw new AiCampaignDraftConsumptionError("Onboarding run not found.", 404);
  }
  const expectedProviders = getExpectedProviders(run);
  if (!expectedProviders.length || !input.platforms.every((provider) =>
    expectedProviders.includes(provider),
  )) {
    throw new AiCampaignDraftConsumptionError(
      "The existing campaign does not match this saved AI draft's provider selection.",
      409,
    );
  }

  const outcomes: Partial<Record<AiCampaignDraftProvider, AiCampaignDraftProviderOutcome>> = {};
  for (const provider of input.platforms) {
    const providerData = input.providers[provider];
    if (!providerData) {
      throw new AiCampaignDraftConsumptionError(
        `The existing campaign is missing ${provider} execution data.`,
        409,
      );
    }
    outcomes[provider] = getAiCampaignDraftOutcomeFromCampaign(providerData) ?? undefined;
  }
  await finalizeAiCampaignDraftProviders({
    runId: input.runId,
    clerkUserId: input.clerkUserId,
    campaignId: input.campaignId,
    requestId: input.requestId,
    outcomes,
  });
}

export function getAiCampaignDraftConsumptionSummary(
  run: AiCampaignDraftRunSnapshot,
): Record<string, unknown> | null {
  return isRecord(run.aiCampaignDraftConsumption)
    ? run.aiCampaignDraftConsumption
    : null;
}
