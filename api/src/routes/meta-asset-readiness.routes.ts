import { Router, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";

import AdAccountModel from "../models/ad-account.model.js";
import { getProviderAccessToken } from "../utils/provider-token.utils.js";
import {
  claimMetaAdAccountForBusiness,
  discoverMetaAssetReadiness,
  isMetaAuthenticationError,
  MetaBusinessClaimError,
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

/**
 * POST /api/auth/meta-assets/claim-ad-account
 * One-time Ad Account ownership claim. This endpoint only runs after the
 * customer explicitly confirms the claim in the Provider Settings UI.
 */
router.post("/claim-ad-account", async (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    return res.status(401).json({ success: false, message: "Authentication required." });
  }

  const businessId = typeof req.body?.businessId === "string" ? req.body.businessId.trim() : "";
  if (req.body?.confirmOwnershipClaim !== true) {
    return res.status(400).json({
      success: false,
      code: "explicit_confirmation_required",
      message: "Confirm the one-time ownership claim in AdSyntra before continuing.",
    });
  }
  if (!/^\d+$/.test(businessId)) {
    return res.status(400).json({ success: false, code: "invalid_business_id", message: "A valid Business Portfolio ID is required." });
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

    if (!connection) {
      return res.status(409).json({
        success: false,
        code: "no_selected_ad_account",
        message: "Select a Meta Ad Account before requesting a Business Portfolio claim.",
      });
    }

    const accessToken = await getProviderAccessToken(userId, "metaAds");
    const result = await claimMetaAdAccountForBusiness(
      accessToken,
      {
        externalAccountId: connection.externalAccountId,
        name: connection.name,
        providerData: connection.providerData,
      },
      businessId,
    );

    const httpStatus = result.status === "PENDING" || result.status === "UNVERIFIED" || result.status === "PENDING_OR_ALREADY_SUBMITTED" ? 202 : 200;
    return res.status(httpStatus).json({ success: true, ...result });
  } catch (error) {
    if (error instanceof MetaBusinessClaimError) {
      return res.status(error.httpStatus).json({
        success: false,
        code: error.code,
        message: error.message,
      });
    }

    const message = error instanceof Error ? error.message : "Meta Ad Account claim failed.";
    if (isMetaAuthenticationError(error) || /access token is missing|reconnect/i.test(message)) {
      return res.status(409).json({
        success: false,
        code: "reconnect_required",
        message: "Meta rejected the saved access token. Reconnect Meta Ads, then refresh the relationship check.",
      });
    }

    console.error("Meta Ad Account ownership claim failed:", error);
    return res.status(502).json({
      success: false,
      code: "claim_request_failed",
      message: "Meta could not confirm the ownership request. Do not retry automatically; refresh discovery and check Meta Business notifications first.",
    });
  }
});

export default router;
