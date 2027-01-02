import { Router, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";
import {
  findCampaignCapability,
  getCampaignCapabilityRegistry,
  isCampaignProvider,
} from "../campaign-capabilities/campaign-capability.registry.js";
import AdAccountModel from "../models/ad-account.model.js";
import { getProviderAccessToken } from "../utils/provider-token.utils.js";
import { discoverGoogleAdsAccessReadiness } from "../services/google-ads-access-readiness.service.js";
import { discoverMetaCampaignAccountReadiness } from "../services/meta-asset-discovery.service.js";
import { validateMetaCampaignPrerequisites } from "../metaadsAPI/services/meta-campaign-prerequisites.service.js";
import { parseCreateCampaignRequest, CampaignRequestValidationError } from "../services/campaign-validation.service.js";
import {
  evaluateCampaignCapabilityPreflight,
  type CampaignPreflightAccountRecordStatus,
  type CampaignPreflightProviderReadiness,
} from "../campaign-capabilities/campaign-preflight.service.js";

const router = Router();

function requireAuthenticatedUser(req: Request, res: Response): boolean {
  const { userId } = getAuth(req);
  if (userId) return true;

  res.status(401).json({
    success: false,
    message: "Authentication required.",
  });
  return false;
}


/**
 * POST /api/campaign-capabilities/preflight
 *
 * Read-only provider/account/configuration checks for the campaign currently
 * being prepared in the builder. This route never persists a Campaign and
 * never creates provider resources.
 */
router.post("/preflight", async (req: Request, res: Response) => {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ success: false, message: "Authentication required." });
  }

  try {
    const request = parseCreateCampaignRequest({
      ...(req.body && typeof req.body === "object" ? req.body : {}),
      execution: { validateOnly: true, confirm: false },
    });

    const providers = await Promise.all(request.platforms.map(async (provider) => {
      const providerRequest = request.providers[provider];
      if (!providerRequest) {
        throw new CampaignRequestValidationError(`providers.${provider} is required.`);
      }

      let accountRecordStatus: CampaignPreflightAccountRecordStatus = "missing";
      let accountName: string | null = null;
      let providerReadiness: CampaignPreflightProviderReadiness = "not_selected";
      let accountMessage = "No active AdSyntra account connection was found for this provider/account selection.";
      let accountCanAdvertise: boolean | null = null;
      let adsManagementPermission: "granted" | "declined" | "expired" | "not_granted" | "unknown" = "unknown";
      let pagesShowListPermission: "granted" | "declined" | "expired" | "not_granted" | "unknown" = "unknown";
      let pagesManageAdsPermission: "granted" | "declined" | "expired" | "not_granted" | "unknown" = "unknown";
      let pagesReadEngagementPermission: "granted" | "declined" | "expired" | "not_granted" | "unknown" = "unknown";
      let prerequisiteError: string | null = null;
      let googleUndeclaredCampaignsStatus: "ready" | "action_required" | "unable_to_verify" | "not_selected" = "not_selected";
      let googleUndeclaredCampaignsMessage: string | null = null;
      let googleUndeclaredCampaignsCount: number | null = null;
      const warnings: string[] = [];

      const account = await AdAccountModel.findOne({
        userId,
        provider,
        externalAccountId: providerRequest.accountId,
      })
        .select("externalAccountId name status providerData")
        .lean()
        .exec();

      if (account) {
        accountName = account.name;
        accountRecordStatus = account.status === "active" ? "active" : "inactive";
      }

      if (accountRecordStatus === "active" && account) {
        try {
          const accessToken = await getProviderAccessToken(userId, provider);

          if (provider === "googleAds") {
            const readiness = await discoverGoogleAdsAccessReadiness(
              accessToken,
              {
                externalAccountId: account.externalAccountId,
                name: account.name,
              },
            );
            providerReadiness = readiness.account?.readiness ?? "unable_to_verify";
            accountMessage = readiness.account?.message ?? "Google Ads did not return the selected customer status.";
            googleUndeclaredCampaignsStatus = readiness.undeclaredCampaigns.status;
            googleUndeclaredCampaignsMessage = readiness.undeclaredCampaigns.message;
            googleUndeclaredCampaignsCount = readiness.undeclaredCampaigns.undeclaredCampaignCount;
            if (readiness.userAccessRoster.status === "permission_missing") {
              warnings.push("Google Ads did not expose the account user roster to this connection. This is not treated as proof that campaign access is missing.");
            } else if (readiness.userAccessRoster.status === "unable_to_verify") {
              warnings.push("Google Ads account user access could not be fully verified. Complete the provider's validation-only request before any live action.");
            }
          } else {
            const readiness = await discoverMetaCampaignAccountReadiness(
              accessToken,
              {
                externalAccountId: account.externalAccountId,
                name: account.name,
                providerData: account.providerData && typeof account.providerData === "object"
                  ? account.providerData as Record<string, unknown>
                  : undefined,
              },
            );
            providerReadiness = readiness.account?.readiness ?? "not_selected";
            accountMessage = readiness.account?.message ?? "Meta did not return the selected Ad Account.";
            accountCanAdvertise = readiness.account?.userAccess.canAdvertise ?? null;
            adsManagementPermission = readiness.permissions.find((permission) =>
              permission.name === "ads_management",
            )?.state ?? "unknown";
            pagesShowListPermission = readiness.permissions.find((permission) =>
              permission.name === "pages_show_list",
            )?.state ?? "unknown";
            pagesManageAdsPermission = readiness.permissions.find((permission) =>
              permission.name === "pages_manage_ads",
            )?.state ?? "unknown";
            pagesReadEngagementPermission = readiness.permissions.find((permission) =>
              permission.name === "pages_read_engagement",
            )?.state ?? "unknown";
            warnings.push(...readiness.warnings);

            if (
              providerReadiness === "ready" &&
              accountCanAdvertise === true &&
              adsManagementPermission === "granted"
            ) {
              try {
                await validateMetaCampaignPrerequisites(
                  userId,
                  providerRequest.accountId,
                  providerRequest.configuration,
                );
              } catch (error) {
                prerequisiteError = error instanceof Error
                  ? error.message
                  : "Meta campaign prerequisites could not be validated.";
              }
            }
          }
        } catch {
          providerReadiness = "unable_to_verify";
          if (provider === "googleAds") {
            googleUndeclaredCampaignsStatus = "unable_to_verify";
            googleUndeclaredCampaignsMessage = "Google Ads account and campaign declaration readiness could not be verified.";
          }
          accountMessage = provider === "googleAds"
            ? "Google Ads account access could not be re-verified. Reconnect or refresh the selected customer, then retry."
            : "Meta Ads account access could not be re-verified. Reconnect or refresh the selected Ad Account, then retry.";
        }
      } else if (accountRecordStatus === "inactive") {
        providerReadiness = "not_eligible";
        accountMessage = "The selected AdSyntra advertising account is inactive. Reconnect or reactivate it before preparing a campaign.";
      }

      return evaluateCampaignCapabilityPreflight({
        provider,
        providerCampaignType: providerRequest.providerCampaignType,
        providerObjective: providerRequest.providerObjective,
        configuration: providerRequest.configuration,
        accountRecordStatus,
        providerReadiness,
        accountName,
        accountMessage,
        accountCanAdvertise,
        adsManagementPermission,
        pagesShowListPermission,
        pagesManageAdsPermission,
        pagesReadEngagementPermission,
        prerequisiteError,
        googleUndeclaredCampaignsStatus,
        googleUndeclaredCampaignsMessage,
        googleUndeclaredCampaignsCount,
        warnings,
      });
    }));

    const overallStatus = providers.some((item) => item.status === "blocked")
      ? "blocked"
      : providers.some((item) => item.status === "unverified")
        ? "unverified"
        : providers.some((item) => item.status === "attention")
          ? "attention"
          : "ready";

    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json({
      success: true,
      readOnly: true,
      validationOnly: true,
      checkedAt: new Date().toISOString(),
      overallStatus,
      providers,
      notice: "This preflight does not create or modify provider resources. Google still requires its provider validate-only request. Meta checks the selected account, ads_management and pages_show_list permissions, Page identity and campaign resources; Instant Form Lead Ads additionally require pages_manage_ads and pages_read_engagement. Final live eligibility remains subject to the configured Meta Login for Business scopes, provider validation and the campaign creation gate.",
    });
  } catch (error) {
    if (error instanceof CampaignRequestValidationError) {
      return res.status(400).json({ success: false, message: error.message });
    }
    console.error("[Campaign Capability Preflight] Failed:", error);
    return res.status(500).json({
      success: false,
      message: "Campaign compatibility preflight could not be completed. Retry after checking the provider connections.",
    });
  }
});

/** Returns the full registry or a provider-filtered subset. */
router.get("/", (req: Request, res: Response) => {
  if (!requireAuthenticatedUser(req, res)) return;

  const providerParam = typeof req.query.provider === "string"
    ? req.query.provider
    : undefined;

  if (providerParam && !isCampaignProvider(providerParam)) {
    return res.status(400).json({
      success: false,
      message: "provider must be googleAds or metaAds.",
    });
  }

  const registry = getCampaignCapabilityRegistry();
  if (!providerParam) {
    return res.status(200).json({ success: true, data: registry });
  }

  return res.status(200).json({
    success: true,
    data: {
      registryVersion: registry.registryVersion,
      sourceSnapshotDate: registry.sourceSnapshotDate,
      verificationNotice: registry.verificationNotice,
      apiVersions: registry.apiVersions,
      providers: registry.providers.filter((item) => item.provider === providerParam),
    },
  });
});

/** Returns one provider campaign type using its AdSyntra builder type key. */
router.get("/:provider/:campaignType", (req: Request, res: Response) => {
  if (!requireAuthenticatedUser(req, res)) return;

  const providerParam = req.params.provider;
  const campaignTypeParam = req.params.campaignType;
  const provider = Array.isArray(providerParam) ? providerParam[0] : providerParam;
  const campaignType = Array.isArray(campaignTypeParam) ? campaignTypeParam[0] : campaignTypeParam;
  if (!provider || !campaignType || !isCampaignProvider(provider)) {
    return res.status(400).json({
      success: false,
      message: "provider must be googleAds or metaAds.",
    });
  }

  const capability = findCampaignCapability(provider, campaignType);
  if (!capability) {
    return res.status(404).json({
      success: false,
      message: `No campaign capability definition was found for ${provider}/${campaignType}.`,
    });
  }

  return res.status(200).json({
    success: true,
    data: capability,
  });
});

export default router;
