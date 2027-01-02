import { Types } from "mongoose";

import OnboardingRunModel from "../../models/onboarding-run.model.js";
import type { ProviderOAuthName } from "../../models/provider-oauth-state.model.js";

type OnboardingProvider = "google" | "meta";

function toOnboardingProvider(provider: ProviderOAuthName): OnboardingProvider {
  return provider === "googleAds" ? "google" : "meta";
}

/**
 * Ensures the authenticated user owns the run and selected this provider
 * before an OAuth transaction is tied to that onboarding run.
 */
export async function assertOnboardingProviderCanConnect(
  clerkUserId: string,
  onboardingRunId: string,
  provider: ProviderOAuthName,
): Promise<void> {
  if (!Types.ObjectId.isValid(onboardingRunId)) {
    throw new Error("Onboarding run ID is invalid.");
  }

  const selectedProvider = toOnboardingProvider(provider);
  const run = await OnboardingRunModel.findOne({
    _id: onboardingRunId,
    clerkUserId,
    status: { $nin: ["completed", "blocked", "failed"] },
  })
    .select("_id mode status currentStep selectedProviders")
    .lean()
    .exec();

  if (!run) {
    throw new Error("Onboarding run was not found or is no longer active.");
  }

  if (run.status === "awaiting_business_profile" || run.currentStep === "business_profile") {
    throw new Error("Save your business details before connecting advertising accounts.");
  }

  if (!run.selectedProviders.includes(selectedProvider)) {
    if (run.mode !== "existing_accounts") {
      throw new Error("This provider was not selected for the current onboarding run.");
    }

    // The quick-connect path adds a provider only when the user starts
    // connecting that provider from Provider Settings.
    await OnboardingRunModel.updateOne(
      {
        _id: onboardingRunId,
        clerkUserId,
        status: { $nin: ["completed", "blocked", "failed"] },
      },
      {
        $addToSet: { selectedProviders: selectedProvider },
        $set: {
          status: "awaiting_connections",
          currentStep: "provider_connection",
        },
      },
    ).exec();
  }
}

/**
 * Records OAuth completion only. It deliberately clears this provider's
 * discovery marker: after a new authorization, the account list must be
 * refreshed before onboarding can move to asset review.
 */
export async function markOnboardingProviderConnected(
  clerkUserId: string,
  onboardingRunId: string,
  provider: ProviderOAuthName,
): Promise<boolean> {
  if (!Types.ObjectId.isValid(onboardingRunId)) return false;

  const selectedProvider = toOnboardingProvider(provider);
  const updatedRun = await OnboardingRunModel.findOneAndUpdate(
    {
      _id: onboardingRunId,
      clerkUserId,
      selectedProviders: selectedProvider,
      status: { $nin: ["completed", "blocked", "failed"] },
    },
    {
      $addToSet: { connectedProviders: selectedProvider },
      $pull: { discoveredProviders: selectedProvider },
    },
    { new: true, runValidators: true },
  )
    .select("_id selectedProviders connectedProviders discoveredProviders")
    .lean()
    .exec();

  if (!updatedRun) return false;

  const connectedProviders = updatedRun.connectedProviders ?? [];
  const allSelectedProvidersConnected =
    updatedRun.selectedProviders.length > 0 &&
    updatedRun.selectedProviders.every((item) => connectedProviders.includes(item));

  const discoveredProviders = updatedRun.discoveredProviders ?? [];
  const allSelectedProvidersDiscovered =
    updatedRun.selectedProviders.length > 0 &&
    updatedRun.selectedProviders.every((item) => discoveredProviders.includes(item));

  await OnboardingRunModel.updateOne(
    {
      _id: onboardingRunId,
      clerkUserId,
      status: { $nin: ["completed", "blocked", "failed"] },
    },
    {
      $set: {
        status: !allSelectedProvidersConnected
          ? "awaiting_connections"
          : allSelectedProvidersDiscovered
            ? "awaiting_asset_decisions"
            : "discovering",
        currentStep: !allSelectedProvidersConnected
          ? "provider_connection"
          : allSelectedProvidersDiscovered
            ? "asset_review"
            : "asset_discovery",
      },
    },
  ).exec();

  return true;
}
