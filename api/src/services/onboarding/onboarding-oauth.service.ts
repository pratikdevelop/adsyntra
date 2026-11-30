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
    .select("_id mode selectedProviders")
    .lean()
    .exec();

  if (!run) throw new Error("Onboarding run was not found or is no longer active.");

  if (!run.selectedProviders.includes(selectedProvider)) {
    if (run.mode !== "existing_accounts") {
      throw new Error("This provider was not selected for the current onboarding run.");
    }

    // On the quick-connect path, the user can add Google or Meta as they
    // choose each provider in the existing Provider Settings screen.
    await OnboardingRunModel.updateOne(
      { _id: onboardingRunId, clerkUserId, status: { $nin: ["completed", "blocked", "failed"] } },
      {
        $addToSet: { selectedProviders: selectedProvider },
        $set: { status: "awaiting_connections", currentStep: "provider_connection" },
      },
    ).exec();
  }
}

/**
 * Records OAuth completion only. This does not claim that advertiser accounts
 * were discovered, linked, verified, or provisioned.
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
    },
    { new: true, runValidators: true },
  )
    .select("_id selectedProviders connectedProviders")
    .lean()
    .exec();

  if (!updatedRun) return false;

  const connectedProviders = updatedRun.connectedProviders ?? [];
  const allSelectedProvidersConnected =
    updatedRun.selectedProviders.length > 0 &&
    updatedRun.selectedProviders.every((item) => connectedProviders.includes(item));

  await OnboardingRunModel.updateOne(
    {
      _id: onboardingRunId,
      clerkUserId,
      status: { $nin: ["completed", "blocked", "failed"] },
    },
    {
      $set: {
        status: allSelectedProvidersConnected ? "discovering" : "awaiting_connections",
        currentStep: allSelectedProvidersConnected ? "asset_discovery" : "provider_connection",
      },
    },
  ).exec();

  return true;
}
