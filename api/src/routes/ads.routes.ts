import { createHash } from "node:crypto";
import { Router } from "express";
import type { Request, Response } from "express";
import { getAuth } from "@clerk/express";

import AdAccountModel from "../models/ad-account.model.js";
import ProviderConnectionModel from "../models/provider-connection.model.js";
import AdCreationRequestModel, { type AdCreationRequest } from "../models/ad-creation-request.model.js";
import {
    authorizeSelectedAdsAccount,
    type SelectedAdsAccountRecord,
} from "../utils/ads-account-authorization.utils.js";
import {
    getMetaAdsCreationContext,
    createMetaAdsAdCreative,
    createMetaAdsAd,
    type CreateMetaAdsAdCreativeInput,
} from "../metaadsAPI/services/campaign-creation.js";
import {
    getGoogleAdsCreationContext,
    createGoogleAdsResponsiveSearchAd,
} from "../googleadsAPI/services/campaign-creation.js";
// Provider listing, hierarchy verification and status services.
import {
    listGoogleAds,
    listGoogleAdsAdGroups,
    listGoogleAdsAssetGroups,
    listGoogleAdsAssetGroupAssets,
    generateGoogleAssetGroupPreview,
    updateGoogleAdsAdStatus,
    resolveGoogleAdsAdGroupResourceName,
    type ListGoogleAdsInput,
} from "../googleadsAPI/services/ads.js";
import {
    listMetaAccountAds,
    listMetaCampaignAdSets,
    listMetaAdSetAds,
    getMetaAdPreviewForAccount,
    updateMetaAdStatus,
    getMetaAdInsightsForAccount,
    assertMetaAdSetBelongsToCampaign,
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

function bodyString(body: unknown, key: string): string {
    if (!body || typeof body !== "object" || Array.isArray(body)) return "";
    const value = (body as Record<string, unknown>)[key];
    return typeof value === "string" ? value.trim() : "";
}

function fingerprintAdCreation(value: Record<string, unknown>): string {
    return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function readIdempotencyKey(req: Request): string {
    const headerValue = req.get("Idempotency-Key");
    const bodyValue = bodyString(req.body, "idempotencyKey");
    const key = (headerValue || bodyValue).trim();
    if (!/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
        throw new RouteError("A valid Idempotency-Key is required for live ad creation.");
    }
    if (headerValue && bodyValue && headerValue.trim() !== bodyValue) {
        throw new RouteError("The Idempotency-Key header and request body value must match.");
    }
    return key;
}

async function claimAdCreationRequest(input: {
    ownerUserId: string;
    provider: "googleAds" | "metaAds";
    accountId: string;
    idempotencyKey: string;
    requestFingerprint: string;
    campaignId: string;
    parentResourceId: string;
}): Promise<{ record: Record<string, unknown>; replay: boolean }> {
    const filter = {
        ownerUserId: input.ownerUserId,
        provider: input.provider,
        accountId: input.accountId,
        idempotencyKey: input.idempotencyKey,
    };
    const existing = await AdCreationRequestModel.findOne(filter).lean().exec();
    if (existing) {
        if (existing.requestFingerprint !== input.requestFingerprint) {
            throw new RouteError("This Idempotency-Key was already used with different ad details.", 409);
        }
        if (existing.status === "COMPLETED" && typeof existing.adId === "string") {
            return { record: existing as unknown as Record<string, unknown>, replay: true };
        }
        if (existing.status === "PARTIAL" && typeof existing.creativeId === "string") {
            throw new RouteError(
                `This request already created Meta Creative ${existing.creativeId}, but the Ad is incomplete. Review the existing Creative in Meta Ads Manager; do not submit a new request with the same details.`,
                409,
            );
        }
        throw new RouteError(
            existing.status === "NEEDS_RECONCILIATION"
                ? "This request may already have created a provider resource. Reconcile it in the provider before submitting another ad."
                : "This ad creation request is already in progress or has failed. Use a new key only after reviewing its provider state.",
            409,
        );
    }

    try {
        const created = await AdCreationRequestModel.create({
            ...input,
            status: "IN_PROGRESS",
        });
        return { record: created.toObject() as unknown as Record<string, unknown>, replay: false };
    } catch (error) {
        if ((error as { code?: number })?.code !== 11000) throw error;
        const raced = await AdCreationRequestModel.findOne(filter).lean().exec();
        if (!raced) throw error;
        if (raced.requestFingerprint !== input.requestFingerprint) {
            throw new RouteError("This Idempotency-Key was already used with different ad details.", 409);
        }
        if (raced.status === "COMPLETED" && typeof raced.adId === "string") {
            return { record: raced as unknown as Record<string, unknown>, replay: true };
        }
        throw new RouteError("This ad creation request is already being processed. Refresh before retrying.", 409);
    }
}

async function updateAdCreationRequest(
    record: Record<string, unknown>,
    ownerUserId: string,
    update: Partial<Pick<AdCreationRequest, "status" | "creativeId" | "adId" | "lastError">>,
): Promise<void> {
    await AdCreationRequestModel.updateOne(
        { _id: record._id, ownerUserId },
        { $set: update },
    ).exec();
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
        return res.status(200).json({ success: true, provider: "metaAds", previewType: "OFFICIAL_META_PREVIEW", ...result });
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
        if (!/^\\d+$/.test(adId)) throw new RouteError("A valid numeric Google Ads adId is required.");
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
        if (!/^\\d+$/.test(adId)) throw new RouteError("A valid numeric Meta Ads adId is required.");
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
        const requestedPreset = queryString(req, "datePreset") ?? "last_30d";
        const allowedPresets: MetaAdInsightsDatePreset[] = [
            "today", "yesterday", "last_7d", "last_14d", "last_30d", "this_month", "last_month",
        ];
        if (!allowedPresets.includes(requestedPreset as MetaAdInsightsDatePreset)) {
            throw new RouteError("Unsupported Meta Insights date preset.");
        }
        const adId = String(req.params.adId ?? "").trim();
        if (!/^\\d+$/.test(adId)) throw new RouteError("A valid numeric Meta Ads adId is required.");
        const requestedAccountId = queryString(req, "accountId");
        if (!requestedAccountId) throw new RouteError("Meta Ads accountId is required.");
        const account = await getRequestedSelectedAccount(userId, "metaAds", requestedAccountId);
        const context: MetaAdsServiceContext = await getMetaAdsCreationContext(
            userId,
            account.externalAccountId,
        );
        const insights = await getMetaAdInsightsForAccount(
            context,
            account.externalAccountId,
            adId,
            requestedPreset as MetaAdInsightsDatePreset,
        );
        return res.status(200).json({
            success: true,
            ...insights,
            currency: account.currency ?? null,
            timezone: account.timezone ?? null,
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

        const adFormat = queryString(req, "adFormat");
        const allowedFormats: MetaAdPreviewFormat[] = [
            "MOBILE_FEED_STANDARD",
            "DESKTOP_FEED_STANDARD",
            "INSTAGRAM_STANDARD",
            "INSTAGRAM_STORY",
            "INSTAGRAM_REELS",
        ];
        if (adFormat && !allowedFormats.includes(adFormat as MetaAdPreviewFormat)) {
            throw new RouteError("Unsupported Meta ad preview placement.");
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
        const result = await getMetaAdPreviewForAccount(
            context,
            account.externalAccountId,
            { adId, adFormat: adFormat as MetaAdPreviewFormat | undefined },
        );

        return res.status(200).json({ success: true, provider: "metaAds", previewType: "OFFICIAL_META_PREVIEW", ...result });
    } catch (error) {
        return sendError(res, error);
    }
});

/* -------------------------------------------------------------------------- */
/* Create ads inside already-existing provider campaign hierarchy             */
/* -------------------------------------------------------------------------- */

router.post("/google/ads", async (req: Request, res: Response) => {
    const userId = requireAuthenticatedUser(req, res);
    if (!userId) return;
    try {
        const accountId = bodyString(req.body, "accountId");
        const campaignId = bodyString(req.body, "campaignId");
        const adGroupId = bodyString(req.body, "adGroupId");
        const finalUrl = bodyString(req.body, "finalUrl");
        const validateOnly = !(req.body && typeof req.body === "object" && (req.body as Record<string, unknown>).validateOnly === false);
        const confirm = Boolean(req.body && typeof req.body === "object" && (req.body as Record<string, unknown>).confirm === true);
        if (!accountId || !campaignId || !adGroupId) {
            throw new RouteError("Google Ads accountId, campaignId and adGroupId are required.");
        }
        if (!validateOnly && !confirm) {
            throw new RouteError("Live Google Ad creation requires explicit confirm:true.");
        }
        const account = await getRequestedSelectedAccount(userId, "googleAds", accountId);
        const adGroupResourceName = await resolveGoogleAdsAdGroupResourceName(
            userId,
            account.externalAccountId,
            campaignId,
            adGroupId,
        );
        const context = await getGoogleAdsCreationContext(userId, account.externalAccountId);
        const requestInput = {
            adGroupResourceName,
            headlines: req.body && typeof req.body === "object" && Array.isArray((req.body as Record<string, unknown>).headlines)
                ? (req.body as Record<string, unknown>).headlines as unknown[]
                : [],
            descriptions: req.body && typeof req.body === "object" && Array.isArray((req.body as Record<string, unknown>).descriptions)
                ? (req.body as Record<string, unknown>).descriptions as unknown[]
                : [],
            finalUrl,
            path1: bodyString(req.body, "path1") || undefined,
            path2: bodyString(req.body, "path2") || undefined,
            validateOnly: true,
        };
        await createGoogleAdsResponsiveSearchAd(context, requestInput);
        if (validateOnly) {
            return res.status(200).json({
                success: true,
                validateOnly: true,
                status: "PAUSED",
                message: "Google Responsive Search Ad passed provider validation. No Ad was created.",
            });
        }

        const idempotencyKey = readIdempotencyKey(req);
        const requestFingerprint = fingerprintAdCreation({
            accountId: account.externalAccountId,
            campaignId,
            adGroupId,
            headlines: requestInput.headlines,
            descriptions: requestInput.descriptions,
            finalUrl,
            path1: requestInput.path1 ?? null,
            path2: requestInput.path2 ?? null,
        });
        const claim = await claimAdCreationRequest({
            ownerUserId: userId,
            provider: "googleAds",
            accountId: account.externalAccountId,
            idempotencyKey,
            requestFingerprint,
            campaignId,
            parentResourceId: adGroupId,
        });
        if (claim.replay) {
            return res.status(200).json({
                success: true,
                idempotentReplay: true,
                adId: claim.record.adId,
                status: "PAUSED",
                message: "This Google Ad was already created by the original request.",
            });
        }

        try {
            const created = await createGoogleAdsResponsiveSearchAd(context, {
                ...requestInput,
                validateOnly: false,
                confirm: true,
            });
            if (!created.resourceId) {
                await updateAdCreationRequest(claim.record, userId, {
                    status: "NEEDS_RECONCILIATION",
                    lastError: "Google Ads returned no Ad ID after live creation.",
                });
                return res.status(502).json({
                    success: false,
                    needsReconciliation: true,
                    message: "Google Ads did not return an Ad ID. Check the selected account in Google Ads before retrying.",
                });
            }
            await updateAdCreationRequest(claim.record, userId, {
                status: "COMPLETED",
                adId: created.resourceId,
                lastError: null,
            });
            return res.status(201).json({
                success: true,
                validateOnly: false,
                adId: created.resourceId,
                status: "PAUSED",
                message: "Google Ad created and verified as paused.",
            });
        } catch (error) {
            const statusCode = (error as { statusCode?: number })?.statusCode;
            await updateAdCreationRequest(claim.record, userId, {
                status: typeof statusCode === "number" && statusCode >= 400 && statusCode < 500
                    ? "FAILED"
                    : "NEEDS_RECONCILIATION",
                lastError: error instanceof Error ? error.message.slice(0, 500) : "Google Ads creation failed.",
            });
            throw error;
        }
    } catch (error) {
        return sendError(res, error);
    }
});

router.post("/meta/ads", async (req: Request, res: Response) => {
    const userId = requireAuthenticatedUser(req, res);
    if (!userId) return;
    try {
        const accountId = bodyString(req.body, "accountId");
        const campaignId = bodyString(req.body, "campaignId");
        const adSetId = bodyString(req.body, "adSetId");
        const name = bodyString(req.body, "name");
        const pageId = bodyString(req.body, "pageId");
        const primaryText = bodyString(req.body, "primaryText");
        const headline = bodyString(req.body, "headline");
        const destinationUrl = bodyString(req.body, "destinationUrl");
        const callToAction = bodyString(req.body, "callToAction");
        const creativeName = bodyString(req.body, "creativeName") || `${name.slice(0, 87)} Creative`;
        const requestedFormat = bodyString(req.body, "format") || "SINGLE_IMAGE";
        const supportedFormats = ["SINGLE_IMAGE", "SINGLE_VIDEO"] as const;
        if (!supportedFormats.includes(requestedFormat as (typeof supportedFormats)[number])) {
            throw new RouteError("This Ads Management form supports Meta Single Image and Single Video creatives.");
        }
        const format = requestedFormat as CreateMetaAdsAdCreativeInput["format"];
        const validateOnly = !(req.body && typeof req.body === "object" && (req.body as Record<string, unknown>).validateOnly === false);
        const confirm = Boolean(req.body && typeof req.body === "object" && (req.body as Record<string, unknown>).confirm === true);

        if (!accountId || !campaignId || !adSetId || !name || !pageId) {
            throw new RouteError("Meta Ads accountId, campaignId, adSetId, ad name and Page ID are required.");
        }
        if (!validateOnly && !confirm) {
            throw new RouteError("Live Meta Ad creation requires explicit confirm:true.");
        }
        const account = await getRequestedSelectedAccount(userId, "metaAds", accountId);
        const context = await getMetaAdsCreationContext(userId, account.externalAccountId);
        await assertMetaAdSetBelongsToCampaign(
            context,
            account.externalAccountId,
            campaignId,
            adSetId,
        );

        const creativeInput: CreateMetaAdsAdCreativeInput = {
            name: creativeName,
            pageId,
            format,
            destinationType: "WEBSITE",
            primaryText,
            headline,
            description: bodyString(req.body, "description") || undefined,
            imageUrl: bodyString(req.body, "imageUrl") || undefined,
            imageHash: bodyString(req.body, "imageHash") || undefined,
            videoId: bodyString(req.body, "videoId") || undefined,
            videoThumbnailUrl: bodyString(req.body, "videoThumbnailUrl") || undefined,
            destinationUrl,
            callToAction: callToAction as CreateMetaAdsAdCreativeInput["callToAction"],
        };
        await createMetaAdsAdCreative(context, {
            ...creativeInput,
            validateOnly: true,
        });
        if (validateOnly) {
            return res.status(200).json({
                success: true,
                validateOnly: true,
                status: "PAUSED",
                message: "Meta creative details passed local validation. No Creative or Ad was created.",
            });
        }

        const idempotencyKey = readIdempotencyKey(req);
        const requestFingerprint = fingerprintAdCreation({
            accountId: account.externalAccountId,
            campaignId,
            adSetId,
            name,
            creative: creativeInput,
        });
        const claim = await claimAdCreationRequest({
            ownerUserId: userId,
            provider: "metaAds",
            accountId: account.externalAccountId,
            idempotencyKey,
            requestFingerprint,
            campaignId,
            parentResourceId: adSetId,
        });
        if (claim.replay) {
            return res.status(200).json({
                success: true,
                idempotentReplay: true,
                adId: claim.record.adId,
                creativeId: claim.record.creativeId,
                status: "PAUSED",
                message: "This Meta Ad was already created by the original request.",
            });
        }

        let creativeId: string | null = null;
        try {
            const createdCreative = await createMetaAdsAdCreative(context, {
                ...creativeInput,
                validateOnly: false,
                confirm: true,
            });
            creativeId = createdCreative.creativeId;
            if (!creativeId) {
                await updateAdCreationRequest(claim.record, userId, {
                    status: "NEEDS_RECONCILIATION",
                    lastError: "Meta returned no Creative ID after live creation.",
                });
                return res.status(502).json({
                    success: false,
                    needsReconciliation: true,
                    message: "Meta did not return a Creative ID. Check Ads Manager before retrying.",
                });
            }
            await updateAdCreationRequest(claim.record, userId, {
                creativeId,
                status: "IN_PROGRESS",
                lastError: null,
            });
        } catch (error) {
            const statusCode = (error as { statusCode?: number })?.statusCode;
            await updateAdCreationRequest(claim.record, userId, {
                status: typeof statusCode === "number" && statusCode >= 400 && statusCode < 500
                    ? "FAILED"
                    : "NEEDS_RECONCILIATION",
                lastError: error instanceof Error ? error.message.slice(0, 500) : "Meta Creative creation failed.",
            });
            throw error;
        }

        try {
            const createdAd = await createMetaAdsAd(context, {
                name,
                adSetId,
                creativeId,
                validateOnly: false,
                confirm: true,
            });
            if (!createdAd.adId) {
                await updateAdCreationRequest(claim.record, userId, {
                    status: "PARTIAL",
                    creativeId,
                    lastError: "Meta created the Creative but returned no Ad ID.",
                });
                return res.status(207).json({
                    success: false,
                    partial: true,
                    creativeId,
                    message: "Meta created the Creative, but did not return an Ad ID. Finish or reconcile the Ad in Ads Manager; do not submit this request again.",
                });
            }
            await updateAdCreationRequest(claim.record, userId, {
                status: "COMPLETED",
                creativeId,
                adId: createdAd.adId,
                lastError: null,
            });
            return res.status(201).json({
                success: true,
                validateOnly: false,
                adId: createdAd.adId,
                creativeId,
                status: "PAUSED",
                message: "Meta Ad created and left paused.",
            });
        } catch (error) {
            await updateAdCreationRequest(claim.record, userId, {
                status: "PARTIAL",
                creativeId,
                lastError: error instanceof Error ? error.message.slice(0, 500) : "Meta Ad creation failed after Creative creation.",
            });
            return res.status(207).json({
                success: false,
                partial: true,
                creativeId,
                message: "Meta created the Creative, but Ad creation did not complete. Review the saved Creative in Ads Manager; the request is locked against duplicate submission.",
            });
        }
    } catch (error) {
        return sendError(res, error);
    }
});

export default router;
