import type { OnboardingMode, OnboardingRunStatus, OnboardingRunStep } from "./onboarding-run.types.js";

/**
 * Decides whether an advertiser must (still) go through onboarding before using
 * the dashboard. It exists so a user whose signup succeeded but whose onboarding
 * failed or was abandoned (network error, closed tab, ...) is sent back to it on
 * the next login instead of landing on an empty dashboard.
 */
export type OnboardingGateState = "COMPLETE" | "IN_PROGRESS" | "NOT_STARTED";

export type OnboardingGateReason =
  | "ENFORCEMENT_DISABLED"
  | "COMPLETED_RUN"
  | "EXISTING_WORKSPACE"
  | "ACTIVE_RUN"
  | "LEGACY_CONNECTED_ACCOUNT"
  | "NO_USABLE_RUN";

export interface OnboardingGateRunSummary {
  id: string;
  mode: OnboardingMode;
  status: OnboardingRunStatus;
  currentStep: OnboardingRunStep | null;
}

export interface OnboardingGateStatus {
  state: OnboardingGateState;
  reason: OnboardingGateReason;
  /** Present only when an unfinished run can be resumed. */
  resume?: OnboardingGateRunSummary & { path: string };
}

export interface OnboardingGateDependencies {
  enforcementEnabled(): boolean;
  /** Runs for this advertiser, most recently updated first. */
  listRuns(clerkUserId: string): Promise<OnboardingGateRunSummary[]>;
  hasCampaigns(clerkUserId: string): Promise<boolean>;
  hasConnectedAccount(clerkUserId: string): Promise<boolean>;
}

/** Statuses that count as "onboarding was finished". */
const FINISHED_STATUSES: ReadonlySet<OnboardingRunStatus> = new Set(["completed", "partially_completed"]);
/** Statuses that can never be resumed; the advertiser has to start a new run. */
const UNRESUMABLE_STATUSES: ReadonlySet<OnboardingRunStatus> = new Set(["failed", "blocked"]);

export function onboardingResumePath(run: OnboardingGateRunSummary): string {
  const query = `onboardingRunId=${encodeURIComponent(run.id)}`;
  if (run.status === "awaiting_business_profile" || run.currentStep === "business_profile") {
    return `/onboarding/beginner?${query}`;
  }
  switch (run.currentStep) {
    case "ai_campaign_draft":
    case "workspace":
      return `/onboarding/ai-campaign?${query}`;
    case "provider_connection":
    case "asset_discovery":
    case "asset_review":
      return `/onboarding/assets?${query}`;
    default:
      return run.mode === "existing_accounts"
        ? `/onboarding/assets?${query}`
        : `/onboarding/beginner?${query}`;
  }
}

export async function resolveOnboardingGateStatus(
  clerkUserId: string,
  deps: OnboardingGateDependencies,
): Promise<OnboardingGateStatus> {
  if (!deps.enforcementEnabled()) {
    return { state: "COMPLETE", reason: "ENFORCEMENT_DISABLED" };
  }

  const runs = await deps.listRuns(clerkUserId);

  // 1. Finished onboarding at some point: never send the advertiser back.
  if (runs.some((run) => FINISHED_STATUSES.has(run.status))) {
    return { state: "COMPLETE", reason: "COMPLETED_RUN" };
  }

  // 2. Already uses the product (has campaigns), e.g. accounts that pre-date
  //    onboarding or stale runs from earlier versions: do not block them.
  if (await deps.hasCampaigns(clerkUserId)) {
    return { state: "COMPLETE", reason: "EXISTING_WORKSPACE" };
  }

  // 3. An unfinished run that can still be resumed.
  const resumable = runs.find((run) => !UNRESUMABLE_STATUSES.has(run.status));
  if (resumable) {
    return {
      state: "IN_PROGRESS",
      reason: "ACTIVE_RUN",
      resume: { ...resumable, path: onboardingResumePath(resumable) },
    };
  }

  // 4. No runs at all but a connected ad account: a pre-onboarding account.
  if (runs.length === 0 && (await deps.hasConnectedAccount(clerkUserId))) {
    return { state: "COMPLETE", reason: "LEGACY_CONNECTED_ACCOUNT" };
  }

  // 5. Signed up but never (successfully) started onboarding, or only failed runs.
  return { state: "NOT_STARTED", reason: "NO_USABLE_RUN" };
}
