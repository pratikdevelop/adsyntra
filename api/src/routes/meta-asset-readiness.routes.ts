import { Router, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";

import AdAccountModel from "../models/ad-account.model.js";
import { getProviderAccessToken } from "../utils/provider-token.utils.js";
import {
  discoverMetaAssetReadiness,
  isMetaAuthenticationError,
} from "../services/meta-asset-discovery.service.js";

const router = Router();

function getAuthenticatedUserId(req: Request): string | null {
  const auth = getAuth(req);
  return auth.isAuthenticated && auth.userId ? auth.userId : null;
}

/**
 * GET /api/auth/meta-assets/discovery
 * Read-only Meta asset, permission and selected-ad-account readiness check.
 * This endpoint never claims, links, creates, updates or deletes provider assets.
 */
router.get("/discovery", async (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    return res.status(401).json({ success: false, message: "Authentication required." });
  }

  try {
    const connection = await AdAccountModel.findOne({
      userId,
      provider: "metaAds",
      isSelected: true,
    })
      .select("externalAccountId name providerData")
      .lean()
      .exec();

    const accessToken = await getProviderAccessToken(userId, "metaAds");
    const result = await discoverMetaAssetReadiness(
      accessToken,
      connection
        ? {
            externalAccountId: connection.externalAccountId,
            name: connection.name,
            providerData: connection.providerData,
          }
        : null,
    );

    return res.status(200).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Meta asset discovery failed.";
    const isConnectionProblem = /not connected|expired|reconnect|access token is missing/i.test(message);

    if (isConnectionProblem || isMetaAuthenticationError(error)) {
      return res.status(409).json({
        success: false,
        status: "reconnect_required",
        message: "Meta rejected the saved access token. Reconnect Meta Ads, then refresh Business Portfolio and Page discovery.",
      });
    }

    console.error("Meta asset readiness discovery failed:", error);
    return res.status(502).json({
      success: false,
      status: "discovery_error",
      message: "Meta asset readiness could not be loaded. Check the Meta connection and retry.",
    });
  }
});

export default router;
