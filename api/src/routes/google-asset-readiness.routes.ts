import { Router, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";

import AdAccountModel from "../models/ad-account.model.js";
import { getProviderAccessToken } from "../utils/provider-token.utils.js";
import { discoverGoogleAdsAccessReadiness } from "../services/google-ads-access-readiness.service.js";

const router = Router();

function getAuthenticatedUserId(req: Request): string | null {
  const auth = getAuth(req);
  return auth.isAuthenticated && auth.userId ? auth.userId : null;
}

/**
 * GET /api/auth/google-assets/access
 * Read-only Google Ads customer status and user-access roster check.
 * This endpoint never creates, updates, invites, removes or links users/assets.
 */
router.get("/access", async (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  try {
    const developerToken = process.env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim();
    if (!developerToken) {
      return res.status(503).json({
        success: false,
        status: "configuration_required",
        message: "Google Ads developer token is not configured.",
      });
    }

    const selectedAccount = await AdAccountModel.findOne({
      userId,
      provider: "googleAds",
      isSelected: true,
    })
      .select("externalAccountId name")
      .lean()
      .exec();

    const accessToken = await getProviderAccessToken(userId, "googleAds");
    const result = await discoverGoogleAdsAccessReadiness(
      accessToken,
      developerToken,
      selectedAccount
        ? {
            externalAccountId: selectedAccount.externalAccountId,
            name: selectedAccount.name,
          }
        : null,
    );

    return res.status(200).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google Ads access check failed.";
    if (/not connected|expired|reconnect|access token is missing|refresh token is missing/i.test(message)) {
      return res.status(409).json({
        success: false,
        status: "connection_required",
        message: "Connect or reconnect Google Ads before checking the selected account.",
      });
    }

    console.error("Google Ads access readiness check failed:", error);
    return res.status(502).json({
      success: false,
      status: "discovery_error",
      message: "Google Ads access readiness could not be loaded. Check the provider connection and retry.",
    });
  }
});

export default router;
