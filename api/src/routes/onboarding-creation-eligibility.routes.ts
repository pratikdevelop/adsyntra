import { Router, type Request, type Response } from "express";
import { Types } from "mongoose";
import { getAuth } from "@clerk/express";

import BusinessProfileModel from "../models/business-profile.model.js";
import OnboardingRunModel from "../models/onboarding-run.model.js";
import {
  getUserConnection,
  type ProviderConnection,
} from "../utils/connection-storage.utils.js";
import { getProviderAccessToken } from "../utils/provider-token.utils.js";
import {
  canUseGoogleAdsAccountCreationMethods,
  getGoogleAdsApiAccessLevel,
  googleAdsAccountCreationAccessMessage,
} from "../config/google-ads-api-access-level.js";
import { getMetaProvisioningFeatureFlags } from "../config/meta.js";
import {
  discoverMetaAssetReadiness,
  isMetaAuthenticationError,
  type MetaAssetDiscoveryResult,
} from "../services/meta-asset-discovery.service.js";
import {
  evaluateGoogleAccountCreationEligibility,
  evaluateMetaAccountCreationEligibility,
  normalizeGoogleManagerCustomerId,
  validateGoogleManagerCanCreateClient,
  type GoogleAccountSnapshot,
  type GoogleManagerValidation,
  type MetaExistingAdAccount,
  type ProviderAccountCreationEligibility,
} from "../services/onboarding/provider-account-creation-eligibility.service.js";

const router = Router();

function getAuthenticatedUserId(req: Request): string | null {
  const auth = getAuth(req);
  return auth.isAuthenticated && auth.userId ? auth.userId : null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function accountName(value: unknown): string {
  if (typeof value === "string" && value.trim()) return value.trim();
  const record = asRecord(value);
  const name = record.name ?? record.descriptiveName ?? record.descriptive_name;
  if (typeof name === "string" && name.trim()) return name.trim();
  const id = record.resourceName ?? record.resource_name ?? record.customerId ??
    record.customer_id ?? record.accountId ?? record.account_id ?? record.id;
  return typeof id === "string" || typeof id === "number"
    ? `Account ${String(id)}`
    : "Advertising account";
}

function googleAccountSnapshots(accounts: unknown[]): GoogleAccountSnapshot[] {
  return accounts.map((account) => {
    const record = asRecord(account);
    const id = record.resourceName ?? record.resource_name ?? record.customerId ??
      record.customer_id ?? record.id;
    const status = record.accountStatus ?? record.account_status ?? record.status;
    const source = record.source;
    const isManager = record.isManager ?? record.manager;

    return {
      id: typeof id === "string" || typeof id === "number" ? String(id) : "",
      name: accountName(account),
      isManager: typeof isManager === "boolean" ? isManager : null,
      accountStatus: typeof status === "string" ? status : null,
      source: typeof source === "string" ? source : null,
    };
  });
}

function isGoogleManagerCandidate(account: GoogleAccountSnapshot): boolean {
  const status = (account.accountStatus ?? "").toUpperCase();
  return account.isManager === true &&
    account.source === "DIRECT_ACCESS" &&
    !["SUSPENDED", "CANCELED", "CLOSED"].includes(status) &&
    normalizeGoogleManagerCustomerId(account.id) !== null;
}

function providerAccounts(connection: ProviderConnection | undefined): unknown[] {
  return Array.isArray(connection?.accounts) ? connection.accounts : [];
}
function metaExistingAdAccounts(accounts: unknown[]): MetaExistingAdAccount[] {
  return accounts.map((account) => {
    const record = asRecord(account);
    const rawStatus = record.accountStatus ?? record.account_status ?? record.status;
    const status = typeof rawStatus === "number" && Number.isInteger(rawStatus)
      ? rawStatus
      : typeof rawStatus === "string" && /^\\d+$/.test(rawStatus.trim())
        ? Number(rawStatus.trim())
        : null;
    return { name: accountName(account), status };
  });
}


function emptyEligibility(
  provider: "google" | "meta",
  title: string,
  summary: string,
): ProviderAccountCreationEligibility {
  return {
    provider,
    status: "unable_to_verify",
    title,
    summary,
    actions: [{
      id: `retry-${provider}-eligibility`,
      title: `Retry ${provider === "google" ? "Google Ads" : "Meta Ads"} eligibility check`,
      description: "AdSyntra could not finish this read-only provider check. Refresh the result after the connection or provider configuration is available.",
      owner: "you",
      blocking: true,
    }],
    facts: [],
    readOnly: true,
    noAssetsCreated: true,
  };
}

/**
 * GET /api/onboarding/runs/:runId/creation-eligibility
 *
 * Read-only assessment for the beginner onboarding path. Google may use
 * CreateCustomerClient(validateOnly=true) only when the configured Cloud
 * project access level permits that restricted method. Meta discovery is
 * read-only. This route never creates assets.
 */
router.get("/runs/:runId/creation-eligibility", async (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) return res.status(401).json({ success: false, message: "Authentication required." });
  if (!Types.ObjectId.isValid(req.params.runId)) {
    return res.status(400).json({ success: false, message: "Invalid onboarding run ID." });
  }

  try {
    const run = await OnboardingRunModel.findOne({
      _id: req.params.runId,
      clerkUserId: userId,
    }).lean().exec();

    if (!run) return res.status(404).json({ success: false, message: "Onboarding run not found." });
    if (run.mode !== "beginner") {
      return res.status(409).json({
        success: false,
        message: "Provider account creation eligibility is available only in the beginner onboarding path. Existing advertisers should select one of their discovered accounts.",
      });
    }
    if (!run.selectedProviders?.length) {
      return res.status(409).json({ success: false, message: "Choose Google Ads, Meta Ads, or both before checking account setup eligibility." });
    }

    const profile = await BusinessProfileModel.findOne({
      clerkUserId: userId,
    }).lean().exec();
    if (!profile) {
      return res.status(409).json({ success: false, message: "Save your business profile before checking provider account eligibility." });
    }

    const connection = await getUserConnection(userId);
    const providers: Partial<Record<"google" | "meta", ProviderAccountCreationEligibility>> = {};

    if (run.selectedProviders.includes("google")) {
      const googleConnection = connection?.providers.googleAds;
      const accounts = providerAccounts(googleConnection);
      const snapshots = googleAccountSnapshots(accounts);
      const discoveryCompleted = (run.discoveredProviders ?? []).includes("google");
      const manager = snapshots.find(isGoogleManagerCandidate);
      const developerToken = process.env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim() || undefined;
      const apiAccessLevel = getGoogleAdsApiAccessLevel();
      let managerValidation: GoogleManagerValidation | null = null;

      if (googleConnection?.connected && discoveryCompleted && manager) {
        if (!canUseGoogleAdsAccountCreationMethods(apiAccessLevel)) {
          // Explorer/Test (and unknown) access must never invoke
          // CreateCustomerClient, even with validateOnly=true.
          managerValidation = {
            status: "error",
            errorCode: "API_ACCESS_LEVEL_RESTRICTED",
            message: googleAdsAccountCreationAccessMessage(apiAccessLevel),
          };
        } else {
          try {
            const accessToken = await getProviderAccessToken(userId, "googleAds");
            managerValidation = await validateGoogleManagerCanCreateClient({
              accessToken,
              developerToken,
              managerCustomerId: manager.id,
              apiAccessLevel,
              profile: {
                businessName: profile.businessName,
                businessEmail: profile.businessEmail,
                industry: profile.industry,
                currency: profile.currency,
                timezone: profile.timezone,
              },
            });
          } catch (error) {
            managerValidation = {
              status: "error" as const,
              errorCode: "CONNECTION_OR_TOKEN_ERROR",
              message: error instanceof Error ? error.message : "Google Ads connection could not be validated.",
            };
          }
        }
      }

      providers.google = evaluateGoogleAccountCreationEligibility({
        connected: googleConnection?.connected === true,
        discoveryCompleted,
        accounts: snapshots,
        profile: {
          businessName: profile.businessName,
          businessEmail: profile.businessEmail,
          industry: profile.industry,
          currency: profile.currency,
          timezone: profile.timezone,
        },
        managerValidation,
      });
    }

    if (run.selectedProviders.includes("meta")) {
      const metaConnection = connection?.providers.metaAds;
      const existingAccounts = metaExistingAdAccounts(providerAccounts(metaConnection));
      let metaDiscovery: MetaAssetDiscoveryResult | null = null;
      let metaDiscoveryErrorIsAuthenticationFailure = false;

      if (metaConnection?.connected) {
        try {
          const accessToken = await getProviderAccessToken(userId, "metaAds");
          // A selected ad account is deliberately not required for the beginner
          // journey. Business Portfolios and Pages are discovered independently.
          metaDiscovery = await discoverMetaAssetReadiness(accessToken, null);
        } catch (error) {
          metaDiscoveryErrorIsAuthenticationFailure = isMetaAuthenticationError(error) ||
            (error instanceof Error && /expired|reconnect Meta/i.test(error.message));
          console.error("Meta beginner eligibility discovery failed:", {
            authenticationFailure: metaDiscoveryErrorIsAuthenticationFailure,
            message: error instanceof Error ? error.message : "Unknown Meta discovery error.",
          });
        }
      }

      providers.meta = evaluateMetaAccountCreationEligibility({
        connected: metaConnection?.connected === true,
        discovery: metaDiscovery,
        existingAdAccounts: existingAccounts,
        profile: {
          businessName: profile.businessName,
          businessEmail: profile.businessEmail,
          industry: profile.industry,
          timezone: profile.timezone,
        },
      });

      // Keep customer-facing automation fail-closed. Eligibility can be
      // conditional while the required Meta app-level create permission is
      // still unavailable; do not expose a setup action that will certainly
      // fail at execution time.
      if (providers.meta.status === "conditional") {
        const flags = getMetaProvisioningFeatureFlags();
        const isBusinessPortfolioStep = providers.meta.actions.some(
          (action) => action.id === "meta-confirm-business-details",
        );
        const automationEnabled = isBusinessPortfolioStep
          ? flags.businessPortfolioCreationEnabled
          : flags.adAccountCreationEnabled;
        if (!automationEnabled) {
          providers.meta = {
            ...providers.meta,
            status: "platform_configuration_required",
            title: "Meta automated setup is not enabled yet",
            summary: isBusinessPortfolioStep
              ? "Your Meta connection, Page and permissions have passed the user-level checks. AdSyntra's Business Portfolio creation is still disabled while the app-level access and authorised provider tests are completed. No customer form or manual operation selection is required."
              : "Your Business Portfolio and Page checks are ready. AdSyntra's Ad Account creation is still disabled while the app-level access and authorised provider tests are completed. No customer form or manual operation selection is required.",
            actions: [{
              id: "meta-automation-pending",
              title: "AdSyntra is completing Meta app access verification",
              description: "This is an AdSyntra configuration step. You do not need to choose a provisioning operation or enter account-creation fields.",
              owner: "adsyntra",
              blocking: true,
            }],
            facts: [
              ...providers.meta.facts,
              "No Business Portfolio or Ad Account was created or changed by this eligibility check.",
            ],
          };
        }
      }

      if (metaConnection?.connected && !metaDiscovery) {
        const reconnectRequired = metaDiscoveryErrorIsAuthenticationFailure;
        providers.meta = {
          ...emptyEligibility(
            "meta",
            reconnectRequired ? "Reconnect Meta Ads" : "Meta setup could not be checked",
            reconnectRequired
              ? "Meta rejected the saved user access token. Reconnect Meta Ads to refresh the session, then run discovery again."
              : "Meta is connected, but AdSyntra could not read Business Portfolios and Pages for this identity.",
          ),
          actions: [{
            id: reconnectRequired ? "reconnect-meta" : "retry-meta-discovery",
            title: reconnectRequired ? "Reconnect Meta Ads" : "Refresh Meta asset discovery",
            description: reconnectRequired
              ? "Complete Meta Login for Business again so AdSyntra can obtain a valid user access token and verify the permissions actually granted."
              : "Reconnect only if the Meta access token has expired or the required permission is missing.",
            owner: "you",
            blocking: true,
          }],
        };
      }
    }

    return res.status(200).json({
      success: true,
      mode: run.mode,
      checkedAt: new Date().toISOString(),
      providers,
      readOnly: true,
      noAssetsCreated: true,
      message: "Eligibility checks completed. No provider accounts or business assets were created or changed.",
    });
  } catch (error) {
    console.error("Beginner provider account eligibility check failed:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to check provider account setup eligibility right now.",
    });
  }
});

export default router;
