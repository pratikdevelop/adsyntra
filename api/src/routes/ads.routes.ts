import { Router } from "express";
import type { Request, Response } from "express";
import { getAuth } from "@clerk/express";

import AdAccountModel from "../models/ad-account.model.js";
import ProviderConnectionModel from "../models/provider-connection.model.js";
import {
    authorizeSelectedAdsAccount,
    type SelectedAdsAccountRecord,
} from "../utils/ads-account-authorization.utils.js";
import { getMetaAdsCreationContext } from "../metaadsAPI/services/campaign-creation.js";

// Update these two import paths to match where you saved the service files.
import {
    listGoogleAds,
    listGoogleAdsAdGroups,
    listGoogleAdsAssetGroups,
    listGoogleAdsAssetGroupAssets,
    generateGoogleAssetGroupPreview,
    updateGoogleAdsAdStatus,
    type ListGoogleAdsInput,
} from "../googleadsAPI/services/ads.js";
import {
    listMetaAccountAds,
    listMetaCampaignAdSets,
    listMetaAdSetAds,
    getMetaAdPreviewForAccount,
    updateMetaAdStatus,
    getMetaAdInsightsForAccount,
    type MetaAdInsightsDatePreset,
} from "../metaadsAPI/services/ads.js";
import type {
    MetaAdsServiceContext,
    ListMetaAdsInput,
    MetaAdPreviewFormat,
} from "../metaadsAPI/interfaces/ads.js";

/* -------------------------------------------------------------------------- */
/* Authentication                                                            */
/* -------------------------------------------------------------------------- */

export function getAuthenticatedUserId(req: Request): string | null {
    const auth = getAuth(req);

    if (!auth.isAuthenticated || !auth.userId) {
        return null;
    }

    return auth.userId;
}

/* -------------------------------------------------------------------------- */
/* Router                                                                     */
/* -------------------------------------------------------------------------- */

const router = Router();

class RouteError extends Error {
    statusCode: number;

    constructor(message: string, statusCode = 400) {
        super(message);
        this.name = "RouteError";
        this.statusCode = statusCode;
    }
}

function queryString(req: Request, key: string): string | undefined {
    const value = req.query[key];
    return typeof value === "string" && value.trim()
        ? value.trim()
        : undefined;
}

function queryNumber(
    req: Request,
    key: string,
    defaultValue: number,
): number {
    const value = queryString(req, key);
    if (value === undefined) return defaultValue;

    const parsed = Number(value);
    if (!Number.isInteger(parsed)) {
        throw new RouteError(`${key} must be an integer.`);
    }

    return parsed;
}

function sendError(res: Response, error: unknown) {
    const candidate = error as {
        message?: unknown;
        statusCode?: unknown;
    };

    const statusCode =
        typeof candidate?.statusCode === "number" &&
            Number.isInteger(candidate.statusCode) &&
            candidate.statusCode >= 400 &&
            candidate.statusCode <= 599
            ? candidate.statusCode
            : 500;

    const message = statusCode >= 500
        ? "Ads service is temporarily unavailable. Please retry."
        : typeof candidate?.message === "string"
            ? candidate.message
            : "Unable to retrieve ads.";

    if (statusCode >= 500) {
        console.error("Ads route error:", error);
    }

    return res.status(statusCode).json({ message });
}

function requireAuthenticatedUser(req: Request, res: Response): string | null {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
        res.status(401).json({ message: "Authentication required." });
        return null;
    }

    return userId;
}


type RouteAdsAccount = SelectedAdsAccountRecord;

const adsAccountAuthorizationRepository = {
    async findSelectedAccount(filter: {
        userId: string;
        provider: "googleAds" | "metaAds";
        isSelected: true;
        status: "active";
    }): Promise<RouteAdsAccount | null> {
        const account = await AdAccountModel.findOne(filter)
            .select("externalAccountId connectionId currency timezone")
            .lean()
            .exec();
        return account as unknown as RouteAdsAccount | null;
    },
    async findConnectedProviderConnection(filter: {
        connectionId: unknown;
        userId: string;
        provider: "googleAds" | "metaAds";
        status: "connected";
    }): Promise<unknown | null> {
        return ProviderConnectionModel.findOne({
            _id: filter.connectionId as import("mongoose").Types.ObjectId,
            userId: filter.userId,
            provider: filter.provider,
            status: filter.status,
        }).select("_id").lean().exec();
    },
};

async function getSelectedAccount(userId: string, provider: "googleAds" | "metaAds") {
    return authorizeSelectedAdsAccount(adsAccountAuthorizationRepository, { userId, provider });
}

async function getRequestedSelectedAccount(
    userId: string,
    provider: "googleAds" | "metaAds",
    requestedAccountId: string,
) {
    return authorizeSelectedAdsAccount(adsAccountAuthorizationRepository, {
        userId, provider, requestedAccountId,
    });
}


/* Campaign hierarchy: Google Ads ad groups                                  */
/* GET /google/campaigns/:campaignId/ad-groups?pageToken=...                 */
/* -------------------------------------------------------------------------- */

router.get("/google/campaigns/:campaignId/ad-groups", async (req: Request, res: Response) => {
    try {
        const userId = requireAuthenticatedUser(req, res);
        if (!userId) return;
        const account = await getSelectedAccount(userId, "googleAds");
        const campaignId = String(req.params.campaignId ?? "").trim();
        const result = await listGoogleAdsAdGroups(
            userId,
            account.externalAccountId,
            campaignId,
            queryString(req, "pageToken"),
        );
        return res.status(200).json({ success: true, ...result });
    } catch (error) {
        return sendError(res, error);
    }
});


/* -------------------------------------------------------------------------- */
/* Campaign hierarchy: Google Ads Performance Max asset groups                */
/* GET /google/campaigns/:campaignId/asset-groups?pageToken=...                */
/* -------------------------------------------------------------------------- */

router.get("/google/campaigns/:campaignId/asset-groups", async (req: Request, res: Response) => {
    try {
        const userId = requireAuthenticatedUser(req, res);
        if (!userId) return;
        const account = await getSelectedAccount(userId, "googleAds");
        const campaignId = String(req.params.campaignId ?? "").trim();
        const result = await listGoogleAdsAssetGroups(
            userId,
            account.externalAccountId,
            campaignId,
            queryString(req, "pageToken"),
        );
        return res.status(200).json({ success: true, ...result, count: result.assetGroups.length });
    } catch (error) {
        return sendError(res, error);
    }
});

/* -------------------------------------------------------------------------- */
/* Campaign hierarchy: assets linked to a Performance Max asset group         */
/* GET /google/asset-groups/:assetGroupId/assets?campaignId=...                */
/* -------------------------------------------------------------------------- */

router.get("/google/asset-groups/:assetGroupId/assets", async (req: Request, res: Response) => {
    try {
        const userId = requireAuthenticatedUser(req, res);
        if (!userId) return;
        const account = await getSelectedAccount(userId, "googleAds");
        const campaignId = queryString(req, "campaignId");
        if (!campaignId) {
            throw new RouteError("campaignId is required when loading Performance Max asset-group assets.");
        }
        const assetGroupId = String(req.params.assetGroupId ?? "").trim();
        const result = await listGoogleAdsAssetGroupAssets(
            userId,
            account.externalAccountId,
            campaignId,
            assetGroupId,
            queryString(req, "pageToken"),
        );
        return res.status(200).json({ success: true, ...result, count: result.assets.length });
    } catch (error) {
        return sendError(res, error);
    }
});

/* -------------------------------------------------------------------------- */
/* Campaign hierarchy: Google Ads by ad group                                */
/* GET /google/ad-groups/:adGroupId/ads?pageToken=...                         */
/* -------------------------------------------------------------------------- */

router.get("/google/ad-groups/:adGroupId/ads", async (req: Request, res: Response) => {
    try {
        const userId = requireAuthenticatedUser(req, res);
        if (!userId) return;
        const account = await getSelectedAccount(userId, "googleAds");
        const adGroupId = String(req.params.adGroupId ?? "").trim();
        const input: ListGoogleAdsInput = {
            adGroupId,
            campaignId: queryString(req, "campaignId"),
            pageToken: queryString(req, "pageToken"),
            metricsDateRange: "LAST_30_DAYS",
        };
        const result = await listGoogleAds(userId, account.externalAccountId, input);
        return res.status(200).json({ success: true, ...result, count: result.ads.length });
    } catch (error) {
        return sendError(res, error);
    }
});

/* Google native shareable UI preview for Performance Max asset groups.
   Responsive Search and Responsive Display are not supported by this API.
*/
router.get("/google/asset-groups/:assetGroupId/preview", async (req: Request, res: Response) => {
    try {
        const userId = requireAuthenticatedUser(req, res);
        if (!userId) return;
        const account = await getSelectedAccount(userId, "googleAds");
        const assetGroupId = String(req.params.assetGroupId ?? "").trim();
        const result = await generateGoogleAssetGroupPreview(
            userId,
            account.externalAccountId,
            assetGroupId,
        );
        return res.status(200).json({ success: true, provider: "googleAds", ...result });
    } catch (error) {
        return sendError(res, error);
    }
});

/* -------------------------------------------------------------------------- */
/* Campaign hierarchy: Meta Ads ad sets                                      */
/* GET /meta/campaigns/:campaignId/ad-sets?after=...                          */
/* -------------------------------------------------------------------------- */

router.get("/meta/campaigns/:campaignId/ad-sets", async (req: Request, res: Response) => {
    try {
        const userId = requireAuthenticatedUser(req, res);
        if (!userId) return;
        const account = await getSelectedAccount(userId, "metaAds");
        const context = await getMetaAdsCreationContext(userId, account.externalAccountId);
        const result = await listMetaCampaignAdSets(context, {
            adAccountId: account.externalAccountId,
            campaignId: String(req.params.campaignId ?? "").trim(),
            limit: queryNumber(req, "limit", 25),
            after: queryString(req, "after"),
        });
        return res.status(200).json({ success: true, provider: "metaAds", ...result });
    } catch (error) {
        return sendError(res, error);
    }
});

/* -------------------------------------------------------------------------- */
/* Google Ads                                                                 */
/* GET /google/ads?accountId=1234567890                                      */
/* -------------------------------------------------------------------------- */

router.get("/google/ads", async (req: Request, res: Response) => {
    try {
        const userId = requireAuthenticatedUser(req, res);
        if (!userId) return;

        const requestedAccountId = queryString(req, "accountId");
        if (!requestedAccountId) {
            throw new RouteError("Google Ads accountId is required.");
        }

        const account = await getRequestedSelectedAccount(
            userId,
            "googleAds",
            requestedAccountId,
        );

        const typesText = queryString(req, "types");

        const input: ListGoogleAdsInput = {
            campaignId: queryString(req, "campaignId"),
            adGroupId: queryString(req, "adGroupId"),
            adId: queryString(req, "adId"),
            status: queryString(req, "status") as ListGoogleAdsInput["status"],
            types: typesText
                ? typesText.split(",").map((item) => item.trim()).filter(Boolean)
                : undefined,
            adStrength: queryString(req, "adStrength") as ListGoogleAdsInput["adStrength"],
            approvalStatus: queryString(req, "approvalStatus") as ListGoogleAdsInput["approvalStatus"],
            includeRemoved: queryString(req, "includeRemoved") === "true",
            metricsDateRange: (
                queryString(req, "metricsDateRange") ?? "LAST_30_DAYS"
            ) as ListGoogleAdsInput["metricsDateRange"],
            pageToken: queryString(req, "pageToken"),
        };

        // Google service obtains the user's Google OAuth context internally.
        const result = await listGoogleAds(userId, account.externalAccountId, input);

        return res.status(200).json({
            success: true,
            ...result,
            count: result.ads.length,
        });
    } catch (error) {
        return sendError(res, error);
    }
});

/* -------------------------------------------------------------------------- */
/* Meta Ads                                                                   */
/* GET /meta/ads?accountId=act_123456789                                     */
/* -------------------------------------------------------------------------- */

router.get("/meta/ads", async (req: Request, res: Response) => {
    try {
        const userId = requireAuthenticatedUser(req, res);
        if (!userId) return;

        const requestedAccountId = queryString(req, "accountId");
        if (!requestedAccountId) {
            throw new RouteError("Meta Ads accountId is required.");
        }

        const account = await getRequestedSelectedAccount(
            userId,
            "metaAds",
            requestedAccountId,
        );
        const context: MetaAdsServiceContext = await getMetaAdsCreationContext(
            userId,
            account.externalAccountId,
        );

        const input: ListMetaAdsInput = {
            adAccountId: account.externalAccountId,
            limit: queryNumber(req, "limit", 25),
            after: queryString(req, "after"),
        };

        const result = await listMetaAccountAds(context, input);

        return res.status(200).json({
            success: true,
            provider: "metaAds",
            adAccountId: account.externalAccountId,
            ...result,
        });
    } catch (error) {
        return sendError(res, error);
    }
});

/* Meta Ads by Ad Set                                                         */
/* GET /meta/ad-sets/:adSetId/ads?limit=25&after=...                          */
/* -------------------------------------------------------------------------- */

router.get("/meta/ad-sets/:adSetId/ads", async (req: Request, res: Response) => {
    try {
        const userId = requireAuthenticatedUser(req, res);
        if (!userId) return;

        const adSetId = String(req.params.adSetId ?? "").trim();
        if (!/^\d+$/.test(adSetId)) {
            throw new RouteError("A valid numeric Meta adSetId is required.");
        }

        const account = await getSelectedAccount(userId, "metaAds");
        const context: MetaAdsServiceContext = await getMetaAdsCreationContext(
            userId,
            account.externalAccountId,
        );

        const result = await listMetaAdSetAds(context, {
            adSetId,
            adAccountId: account.externalAccountId,
            campaignId: queryString(req, "campaignId"),
            limit: queryNumber(req, "limit", 25),
            after: queryString(req, "after"),
        });

        return res.status(200).json({
            success: true,
            provider: "metaAds",
            adSetId,
            ...result,
        });
    } catch (error) {
        return sendError(res, error);
    }
});


/* -------------------------------------------------------------------------- */
/* Guarded ad lifecycle actions                                                */
/* -------------------------------------------------------------------------- */

router.post("/google/ads/:adId/status", async (req: Request, res: Response) => {
    try {
        const userId = requireAuthenticatedUser(req, res);
        if (!userId) return;
        const accountId = typeof req.body?.accountId === "string" ? req.body.accountId.trim() : "";
        const requestedStatus = typeof req.body?.status === "string" ? req.body.status.trim().toUpperCase() : "";
        if (!accountId) throw new RouteError("Google Ads accountId is required.");
        if (requestedStatus !== "ENABLED" && requestedStatus !== "PAUSED") {
            throw new RouteError("Google ad status must be ENABLED or PAUSED.");
        }
        const account = await getRequestedSelectedAccount(userId, "googleAds", accountId);
        const adId = String(req.params.adId ?? "").trim();
        const result = await updateGoogleAdsAdStatus(userId, account.externalAccountId, adId, requestedStatus);
        return res.status(200).json({
            success: true,
            verifiedStatus: result.verifiedStatus,
            message: `Google Ads confirmed the ad status as ${result.verifiedStatus}.`,
        });
    } catch (error) {
        return sendError(res, error);
    }
});

router.post("/meta/ads/:adId/status", async (req: Request, res: Response) => {
    try {
        const userId = requireAuthenticatedUser(req, res);
        if (!userId) return;
        const accountId = typeof req.body?.accountId === "string" ? req.body.accountId.trim() : "";
        const requestedStatus = typeof req.body?.status === "string" ? req.body.status.trim().toUpperCase() : "";
        if (!accountId) throw new RouteError("Meta Ads accountId is required.");
        if (requestedStatus !== "ACTIVE" && requestedStatus !== "PAUSED") {
            throw new RouteError("Meta ad status must be ACTIVE or PAUSED.");
        }
        const account = await getRequestedSelectedAccount(userId, "metaAds", accountId);
        const context: MetaAdsServiceContext = await getMetaAdsCreationContext(
            userId,
            account.externalAccountId,
        );
        const adId = String(req.params.adId ?? "").trim();
        const result = await updateMetaAdStatus(context, account.externalAccountId, adId, requestedStatus);
        return res.status(200).json({
            success: true,
            verifiedStatus: result.verifiedStatus,
            message: `Meta confirmed the ad status as ${result.verifiedStatus}.`,
        });
    } catch (error) {
        return sendError(res, error);
    }
});

router.get("/meta/ads/:adId/insights", async (req: Request, res: Response) => {
    try {
        const userId = requireAuthenticatedUser(req, res);
        if (!userId) return;
        const requestedAccountId = queryString(req, "accountId");
        if (!requestedAccountId) throw new RouteError("Meta Ads accountId is required.");
        const account = await getRequestedSelectedAccount(userId, "metaAds", requestedAccountId);
        const context: MetaAdsServiceContext = await getMetaAdsCreationContext(
            userId,
            account.externalAccountId,
        );
        const requestedPreset = queryString(req, "datePreset") ?? "last_30d";
        const allowedPresets: MetaAdInsightsDatePreset[] = [
            "today", "yesterday", "last_7d", "last_14d", "last_30d", "this_month", "last_month",
        ];
        if (!allowedPresets.includes(requestedPreset as MetaAdInsightsDatePreset)) {
            throw new RouteError("Unsupported Meta Insights date preset.");
        }
        const adId = String(req.params.adId ?? "").trim();
        const [insights, accountDetails] = await Promise.all([
            getMetaAdInsightsForAccount(
                context,
                account.externalAccountId,
                adId,
                requestedPreset as MetaAdInsightsDatePreset,
            ),
            (async () => {
                const response = await fetch(
                    `https://graph.facebook.com/${context.apiVersion}/${account.externalAccountId}?fields=currency,timezone`,
                    { headers: { Authorization: `Bearer ${context.accessToken}` }, signal: AbortSignal.timeout(20_000) },
                );
                const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
                if (!response.ok) throw new RouteError("Unable to read Meta account reporting settings.", 502);
                return payload;
            })(),
        ]);
        return res.status(200).json({
            success: true,
            ...insights,
            currency: typeof accountDetails.currency === "string" ? accountDetails.currency : null,
            timezone: typeof accountDetails.timezone === "string" ? accountDetails.timezone : null,
        });
    } catch (error) {
        return sendError(res, error);
    }
});

/* Provider-native Meta ad preview:
   GET /meta/ads/:adId/preview?adFormat=MOBILE_FEED_STANDARD
*/
router.get("/meta/ads/:adId/preview", async (req: Request, res: Response) => {
    try {
        const userId = requireAuthenticatedUser(req, res);
        if (!userId) return;

        const adId = String(req.params.adId ?? "").trim();
        if (!/^\d+$/.test(adId)) {
            throw new RouteError("A valid numeric Meta adId is required.");
        }

        const requestedAccountId = queryString(req, "accountId");
        if (!requestedAccountId) {
            throw new RouteError("Meta Ads accountId is required.");
        }
        const account = await getRequestedSelectedAccount(userId, "metaAds", requestedAccountId);
        const context: MetaAdsServiceContext = await getMetaAdsCreationContext(
            userId,
            account.externalAccountId,
        );
        const adFormat = queryString(req, "adFormat");
        const result = await getMetaAdPreviewForAccount(
            context,
            account.externalAccountId,
            { adId, adFormat: adFormat as MetaAdPreviewFormat | undefined },
        );

        return res.status(200).json({ success: true, provider: "metaAds", ...result });
    } catch (error) {
        return sendError(res, error);
    }
});

export default router;
