import { Types } from "mongoose";

import OnboardingRunModel from "../../models/onboarding-run.model.js";
import {
  getUserConnection,
  type UserConnection,
} from "../../utils/connection-storage.utils.js";
import type { OnboardingProvider } from "./onboarding-run.types.js";

export interface OnboardingProviderSnapshot {
  connected: boolean;
  accountCount: number;
  accounts: unknown[];
  selectedAccountId: string | null;
}

export interface OnboardingProviderProgress {
  status: "awaiting_connections" | "discovering" | "awaiting_asset_decisions";
  currentStep: "provider_connection" | "asset_discovery" | "asset_review";
}

const FINAL_RUN_STATUSES = ["completed", "blocked", "failed"] as const;

function getProviderSnapshot(
  connection: UserConnection | null,
  provider: OnboardingProvider,
): OnboardingProviderSnapshot {
  const providerConnection = provider === "google"
    ? connection?.providers.googleAds
    : connection?.providers.metaAds;

  const accounts = Array.isArray(providerConnection?.accounts)
    ? providerConnection.accounts
    : [];

  return {
    connected: providerConnection?.connected === true,
    accountCount: accounts.length,
    accounts,
    selectedAccountId: providerConnection?.selectedAccountId ?? null,
  };
}

export function deriveOnboardingProviderProgress(
  selectedProviders: OnboardingProvider[],
  connectedProviders: OnboardingProvider[],
  discoveredProviders: OnboardingProvider[],
): OnboardingProviderProgress {
  if (
    selectedProviders.length === 0 ||
    !selectedProviders.every((provider) => connectedProviders.includes(provider))
  ) {
    return {
      status: "awaiting_connections",
      currentStep: "provider_connection",
    };
  }

  if (!selectedProviders.every((provider) => discoveredProviders.includes(provider))) {
    return {
      status: "discovering",
      currentStep: "asset_discovery",
    };
  }

  return {
    status: "awaiting_asset_decisions",
    currentStep: "asset_review",
  };
}

function assertActiveRun(run: { status: string }): void {
  if (FINAL_RUN_STATUSES.includes(run.status as (typeof FINAL_RUN_STATUSES)[number])) {
    throw new Error("This onboarding run is already closed.");
  }
}

function assertRunId(runId: string): void {
  if (!Types.ObjectId.isValid(runId)) {
    throw new Error("Onboarding run ID is invalid.");
  }
}

export interface ExistingConnectionsProgressResult {
  connectedProviders: OnboardingProvider[];
  discoveredProviders: OnboardingProvider[];
  progress: OnboardingProviderProgress;
  snapshots: Record<OnboardingProvider, OnboardingProviderSnapshot>;
}

/**
 * Resolves connected/discovered provider snapshots and derived onboarding
 * progress from the user's stored provider connections.
 */
export async function computeExistingConnectionsProgress(
  clerkUserId: string,
  selectedProviders: OnboardingProvider[],
  previouslyDiscovered: OnboardingProvider[] = [],
): Promise<ExistingConnectionsProgressResult> {
  const connection = await getUserConnection(clerkUserId, { includeTokens: false });
  const google = getProviderSnapshot(connection, "google");
  const meta = getProviderSnapshot(connection, "meta");
  const snapshots: Record<OnboardingProvider, OnboardingProviderSnapshot> = {
    google,
    meta,
  };

  const connectedProviders = selectedProviders.filter(
    (provider) => snapshots[provider].connected,
  );
  const discoveredProviders = selectedProviders.filter(
    (provider) =>
      previouslyDiscovered.includes(provider) ||
      (snapshots[provider].connected && snapshots[provider].accountCount > 0),
  );

  const progress = deriveOnboardingProviderProgress(
    selectedProviders,
    connectedProviders,
    discoveredProviders,
  );

  return {
    connectedProviders,
    discoveredProviders,
    progress,
    snapshots,
  };
}

/**
 * Imports the user's already-connected Google/Meta connection state into an
 * existing-accounts onboarding run. It does not perform OAuth or call provider
 * APIs. Providers without a locally saved account list remain pending discovery.
 */
export async function syncExistingProviderConnections(
  clerkUserId: string,
  runId: string,
  requestedProviders: OnboardingProvider[],
): Promise<{
  run: Record<string, unknown>;
  providers: Record<OnboardingProvider, OnboardingProviderSnapshot & {
    selected: boolean;
    needsOAuth: boolean;
    needsDiscovery: boolean;
  }>;
}> {
  assertRunId(runId);
  if (!clerkUserId.trim()) throw new Error("Authentication required.");
  if (requestedProviders.length === 0) {
    throw new Error("Select at least one provider to continue.");
  }

  const selectedProviders = Array.from(new Set(requestedProviders));
  const run = await OnboardingRunModel.findOne({
    _id: runId,
    clerkUserId,
  }).exec();

  if (!run) throw new Error("Onboarding run not found.");
  assertActiveRun(run);
  if (run.mode !== "existing_accounts") {
    throw new Error("Existing connection sync is available only for the existing-accounts onboarding path.");
  }

  const {
    connectedProviders,
    discoveredProviders,
    progress,
    snapshots,
  } = await computeExistingConnectionsProgress(
    clerkUserId,
    selectedProviders,
    run.discoveredProviders ?? [],
  );
  const { google, meta } = snapshots;

  run.selectedProviders = selectedProviders;
  run.connectedProviders = connectedProviders;
  run.discoveredProviders = discoveredProviders;

  // Keep the run on business_profile until business details have been saved.
  if (!run.businessProfileId) {
    run.status = "awaiting_business_profile";
    run.currentStep = "business_profile";
  } else {
    run.status = progress.status;
    run.currentStep = progress.currentStep;
  }
  await run.save();

  return {
    run: run.toObject() as unknown as Record<string, unknown>,
    providers: {
      google: {
        ...google,
        selected: selectedProviders.includes("google"),
        needsOAuth: selectedProviders.includes("google") && !google.connected,
        needsDiscovery:
          selectedProviders.includes("google") &&
          google.connected &&
          !discoveredProviders.includes("google"),
      },
      meta: {
        ...meta,
        selected: selectedProviders.includes("meta"),
        needsOAuth: selectedProviders.includes("meta") && !meta.connected,
        needsDiscovery:
          selectedProviders.includes("meta") &&
          meta.connected &&
          !discoveredProviders.includes("meta"),
      },
    },
  };
}

/**
 * Marks a completed provider account-discovery request on the user's run.
 * A successful zero-account response is still a completed discovery attempt;
 * the frontend can then show provider-specific manual next steps.
 */
export async function markOnboardingProviderDiscovered(
  clerkUserId: string,
  runId: string,
  provider: OnboardingProvider,
): Promise<{ accountCount: number; progress: OnboardingProviderProgress }> {
  assertRunId(runId);
  if (!clerkUserId.trim()) throw new Error("Authentication required.");

  const run = await OnboardingRunModel.findOne({
    _id: runId,
    clerkUserId,
  }).exec();
  if (!run) throw new Error("Onboarding run not found.");
  assertActiveRun(run);

  if (!(run.selectedProviders ?? []).includes(provider)) {
    throw new Error("This provider is not selected for the current onboarding run.");
  }

  const connection = await getUserConnection(clerkUserId, { includeTokens: false });
  const snapshot = getProviderSnapshot(connection, provider);
  if (!snapshot.connected) {
    throw new Error("Connect this provider before marking account discovery complete.");
  }

  const connectedProviders = new Set(run.connectedProviders ?? []);
  connectedProviders.add(provider);
  const discoveredProviders = new Set(run.discoveredProviders ?? []);
  discoveredProviders.add(provider);

  run.connectedProviders = Array.from(connectedProviders);
  run.discoveredProviders = Array.from(discoveredProviders);

  const progress = deriveOnboardingProviderProgress(
    run.selectedProviders,
    run.connectedProviders,
    run.discoveredProviders,
  );
  run.status = progress.status;
  run.currentStep = progress.currentStep;
  await run.save();

  return {
    accountCount: snapshot.accountCount,
    progress,
  };
}
