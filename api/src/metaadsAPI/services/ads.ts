import type {
    CreateMetaAdInput,
    CreateMetaAdResult,
    GetMetaAdPreviewInput,
    GetMetaAdPreviewResult,
    ListMetaAdSetAdsInput,
    ListMetaAdsInput,
    ListMetaAdsResult,
    ListMetaCampaignAdSetsInput,
    MetaAd,
    MetaAdPreview,
    MetaAdPreviewFormat,
    MetaAdsServiceContext,
    MetaApiErrorPayload,
    MetaApiResponse,
    MetaAdImageRecord,
    MetaPagination,
} from "../interfaces/ads.js";
import {
    normalizeMetaAdAccountId,
    normalizeMetaApiVersion,
    requireMetaNumericId,
} from "../utils/common.js";

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

export class MetaAdsServiceError extends Error {
    readonly statusCode: number;
    readonly metaErrorType?: string;
    readonly metaErrorCode?: number;
    readonly metaErrorSubcode?: number;
    readonly fbtraceId?: string;
    readonly details?: unknown;

    constructor(
        message: string,
        statusCode = 500,
        metaError?: MetaApiErrorPayload,
        details?: unknown,
    ) {
        super(message);
        this.name = "MetaAdsServiceError";
        this.statusCode = statusCode;
        this.metaErrorType = metaError?.type;
        this.metaErrorCode = metaError?.code;
        this.metaErrorSubcode = metaError?.error_subcode;
        this.fbtraceId = metaError?.fbtrace_id;
        this.details = details;
    }
}

/* -------------------------------------------------------------------------- */
/* Constants and helpers                                                      */
/* -------------------------------------------------------------------------- */

const DEFAULT_API_VERSION = process.env.META_GRAPH_API_VERSION || "v26.0";
const DEFAULT_AD_FIELDS = [
    "id",
    "name",
    "status",
    "effective_status",
    "adset_id",
    "campaign_id",
    // Meta's issue and delivery-check objects are provider-native diagnostics.
    // Keep their returned summaries/details for client-facing explanations.
    "issues_info",
    "failed_delivery_checks",
    // Include the creative fields used by the campaign hierarchy UI so Meta
    // ads display their real text, media URLs, CTA and carousel/feed payload.
    "creative{id,account_id,name,object_type,body,title,image_url,image_hash,video_id,thumbnail_url,call_to_action_type,object_story_spec,asset_feed_spec,effective_object_story_id,instagram_permalink_url}",
];


const ALLOWED_PREVIEW_FORMATS: readonly MetaAdPreviewFormat[] = [
    "MOBILE_FEED_STANDARD",
    "DESKTOP_FEED_STANDARD",
    "INSTAGRAM_STANDARD",
    "INSTAGRAM_STORY",
    "INSTAGRAM_REELS",
];

function requireContext(context: MetaAdsServiceContext): void {
    if (!context || typeof context.accessToken !== "string" || !context.accessToken.trim()) {
        throw new MetaAdsServiceError("A valid Meta access token is required.", 401);
    }
}

function normalizeApiVersion(version?: string): string {
    try {
        return normalizeMetaApiVersion(version, DEFAULT_API_VERSION);
    } catch (error) {
        throw new MetaAdsServiceError(
            error instanceof Error ? error.message : "Invalid Meta Graph API version.",
            400,
        );
    }
}

function normalizeAdAccountId(value: string): string {
    try {
        return normalizeMetaAdAccountId(value);
    } catch {
        throw new MetaAdsServiceError("Invalid ad account ID.", 400);
    }
}

function requireNumericId(value: string, label: string): string {
    try {
        return requireMetaNumericId(value, label);
    } catch (error) {
        throw new MetaAdsServiceError(
            error instanceof Error ? error.message : `Valid numeric ${label} is required.`,
            400,
        );
    }
}

function normalizeLimit(value?: number): number {
    const limit = value ?? 25;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new MetaAdsServiceError("limit must be an integer between 1 and 100.", 400);
    }
    return limit;
}

function normalizeFields(fields?: string[]): string[] {
    if (!fields?.length) return DEFAULT_AD_FIELDS;

    const cleaned = fields
        .map((field) => field.trim())
        .filter(Boolean);

    if (!cleaned.length) {
        throw new MetaAdsServiceError("At least one valid field is required.", 400);
    }

    // Field names are supplied by the application, not accepted from arbitrary
    // Graph API URLs. Keep the list comma-separated for the Graph API.
    return [...new Set(cleaned)];
}

function buildGraphUrl(
    context: MetaAdsServiceContext,
    path: string,
): string {
    const version = normalizeApiVersion(context.apiVersion);
    return `https://graph.facebook.com/${version}/${path.replace(/^\/+/, "")}`;
}

async function parseMetaResponse<T>(response: Response): Promise<MetaApiResponse<T>> {
    const responseText = await response.text();
    let payload: MetaApiResponse<T>;

    try {
        payload = responseText
            ? (JSON.parse(responseText) as MetaApiResponse<T>)
            : ({} as MetaApiResponse<T>);
    } catch {
        throw new MetaAdsServiceError(
            "Meta returned an invalid JSON response.",
            502,
            undefined,
            { responseText: responseText.slice(0, 1000) },
        );
    }

    if (!response.ok || payload.error) {
        throw new MetaAdsServiceError(
            payload.error?.message || `Meta API request failed with status ${response.status}.`,
            response.status >= 400 && response.status < 600 ? response.status : 502,
            payload.error,
            payload,
        );
    }

    return payload;
}

async function metaGet<T>(
    context: MetaAdsServiceContext,
    path: string,
    params: URLSearchParams,
): Promise<MetaApiResponse<T>> {
    requireContext(context);
    const url = buildGraphUrl(context, path);

    let response: Response;
    try {
        response = await fetch(`${url}?${params.toString()}`, {
            method: "GET",
            headers: {
                Authorization: `Bearer ${context.accessToken}`,
            },
            signal: AbortSignal.timeout(30_000),
        });
    } catch (error) {
        throw new MetaAdsServiceError(
            error instanceof Error
                ? `Unable to connect to Meta: ${error.message}`
                : "Unable to connect to Meta.",
            502,
        );
    }

    return parseMetaResponse<T>(response);
}

async function metaPost<T>(
    context: MetaAdsServiceContext,
    path: string,
    params: URLSearchParams,
): Promise<MetaApiResponse<T>> {
    requireContext(context);
    const url = buildGraphUrl(context, path);

    let response: Response;
    try {
        response = await fetch(url, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${context.accessToken}`,
                "Content-Type": "application/x-www-form-urlencoded",
            },
            body: params,
            signal: AbortSignal.timeout(30_000),
        });
    } catch (error) {
        throw new MetaAdsServiceError(
            error instanceof Error
                ? `Unable to connect to Meta: ${error.message}`
                : "Unable to connect to Meta.",
            502,
        );
    }

    return parseMetaResponse<T>(response);
}

function mapPagination<T>(
    response: MetaApiResponse<T>,
): MetaPagination {
    return {
        hasNextPage: Boolean(response.paging?.next),
        nextCursor: response.paging?.next
            ? response.paging.cursors?.after ?? null
            : null,
        previousCursor: response.paging?.previous
            ? response.paging.cursors?.before ?? null
            : null,
    };
}

/* -------------------------------------------------------------------------- */
/* Create ad                                                                  */
/* -------------------------------------------------------------------------- */

/** Creates an ad in PAUSED status so it cannot begin delivery unexpectedly. */
export async function createMetaAd(
    context: MetaAdsServiceContext,
    input: CreateMetaAdInput,
): Promise<CreateMetaAdResult> {
    requireContext(context);

    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!name) {
        throw new MetaAdsServiceError("name is required.", 400);
    }

    const accountId = normalizeAdAccountId(input.adAccountId);
    const adSetId = requireNumericId(input.adSetId, "Ad Set ID");
    const creativeId = requireNumericId(input.creativeId, "creative ID");

    const params = new URLSearchParams();
    params.set("name", name);
    params.set("adset_id", adSetId);
    params.set("creative", JSON.stringify({ creative_id: creativeId }));
    params.set("status", "PAUSED");

    const result = await metaPost<{ id?: string }>(
        context,
        `${accountId}/ads`,
        params,
    );

    if (!result.id) {
        throw new MetaAdsServiceError(
            "Meta did not return an ad ID after creation.",
            502,
            undefined,
            result,
        );
    }

    return {
        adId: result.id,
        status: "PAUSED",
    };
}

/* -------------------------------------------------------------------------- */
/* Resolve Meta creative image hashes                                         */
/* -------------------------------------------------------------------------- */

function collectMetaImageHashes(value: unknown): Array<{ hash: string; sourcePath: string }> {
    const found: Array<{ hash: string; sourcePath: string }> = [];
    const visited = new Set<object>();

    const visit = (current: unknown, path: string): void => {
        if (!current || typeof current !== "object") return;
        if (visited.has(current)) return;
        visited.add(current);

        if (Array.isArray(current)) {
            current.forEach((item, index) => visit(item, `${path}[${index}]`));
            return;
        }

        for (const [key, child] of Object.entries(current as Record<string, unknown>)) {
            const nextPath = path ? `${path}.${key}` : key;
            const lowerKey = key.toLowerCase();
            const isImageHash = lowerKey === "image_hash" || lowerKey === "imagehash";
            const isHashInsideImages = lowerKey === "hash" && /(^|\.)images(\.|\[)/i.test(path);
            if ((isImageHash || isHashInsideImages) && typeof child === "string" && child.trim()) {
                found.push({ hash: child.trim(), sourcePath: `ad.creative.${nextPath}` });
            } else {
                visit(child, nextPath);
            }
        }
    };

    visit(value, "");
    return [...new Map(found.map((item) => [item.hash, item])).values()];
}

/**
 * Dynamic Meta creatives often provide image hashes in asset_feed_spec rather
 * than a directly renderable URL. Resolve those hashes through the selected
 * ad account's /adimages edge. Failure is non-fatal: raw creative payloads and
 * direct image_url/thumbnail_url fields remain available to the client.
 */
async function attachMetaCreativeImageAssets(
    context: MetaAdsServiceContext,
    accountId: string,
    ads: MetaAd[],
): Promise<MetaAd[]> {
    const hashesByAd = new Map<string, Array<{ hash: string; sourcePath: string }>>();
    const allHashes = new Set<string>();

    for (const ad of ads) {
        const hashes = collectMetaImageHashes(ad.creative ?? {});
        hashesByAd.set(ad.id, hashes);
        hashes.forEach(({ hash }) => allHashes.add(hash));
    }

    if (!allHashes.size) {
        return ads.map((ad) => ({ ...ad, resolvedAssets: [] }));
    }

    const normalizedAccountId = normalizeAdAccountId(accountId);
    const params = new URLSearchParams();
    params.set("hashes", JSON.stringify([...allHashes]));
    params.set("fields", "hash,url,url_128,name,width,height");

    try {
        const response = await metaGet<MetaAdImageRecord[]>(
            context,
            `${normalizedAccountId}/adimages`,
            params,
        );
        const rows = Array.isArray(response.data) ? response.data : [];
        const byHash = new Map(rows
            .filter((item) => typeof item.hash === "string")
            .map((item) => [item.hash as string, item]));

        return ads.map((ad) => ({
            ...ad,
            resolvedAssets: (hashesByAd.get(ad.id) ?? []).map(({ hash, sourcePath }) => {
                const image = byHash.get(hash);
                return {
                    id: hash,
                    type: "IMAGE" as const,
                    name: typeof image?.name === "string" ? image.name : null,
                    mediaUrl: typeof image?.url === "string" && /^https:\/\//i.test(image.url) ? image.url : null,
                    thumbnailUrl: typeof image?.url_128 === "string" && /^https:\/\//i.test(image.url_128)
                        ? image.url_128
                        : typeof image?.url === "string" && /^https:\/\//i.test(image.url)
                            ? image.url
                            : null,
                    width: typeof image?.width === "number" ? image.width : null,
                    height: typeof image?.height === "number" ? image.height : null,
                    sourcePath,
                    resolutionError: image?.url || image?.url_128 ? null : "Meta returned the image hash but no preview URL for this asset.",
                };
            }),
        }));
    } catch (error) {
        // Keep listing ads even if optional image-hash resolution is denied.
        console.warn(
            "Meta creative image resolution failed:",
            error instanceof Error ? error.message : error,
        );
        return ads.map((ad) => ({
            ...ad,
            resolvedAssets: (hashesByAd.get(ad.id) ?? []).map(({ hash, sourcePath }) => ({
                id: hash,
                type: "IMAGE" as const,
                name: null,
                mediaUrl: null,
                thumbnailUrl: null,
                width: null,
                height: null,
                sourcePath,
                resolutionError: error instanceof Error ? error.message : "Meta image lookup failed.",
            })),
        }));
    }
}

/* -------------------------------------------------------------------------- */
/* List account ads                                                           */
/* -------------------------------------------------------------------------- */

export async function listMetaAccountAds(
    context: MetaAdsServiceContext,
    input: ListMetaAdsInput,
): Promise<ListMetaAdsResult> {
    const accountId = normalizeAdAccountId(input.adAccountId);
    const limit = normalizeLimit(input.limit);
    const fields = normalizeFields(input.fields);

    const params = new URLSearchParams();
    params.set("fields", fields.join(","));
    params.set("limit", String(limit));
    if (input.after) params.set("after", input.after);

    const result = await metaGet<MetaAd[]>(context, `${accountId}/ads`, params);
    const ads = await attachMetaCreativeImageAssets(context, accountId, result.data ?? []);

    return {
        ads,
        count: ads.length,
        pagination: mapPagination(result),
    };
}



async function assertMetaCampaignBelongsToAccount(
    context: MetaAdsServiceContext,
    campaignId: string,
    selectedAccountId: string,
): Promise<void> {
    const params = new URLSearchParams();
    params.set("fields", "id,account_id");
    const campaign = await metaGet<Record<string, unknown>>(context, campaignId, params);
    const returnedAccount = typeof campaign.account_id === "string"
        ? normalizeAdAccountId(campaign.account_id)
        : null;
    const expectedAccount = normalizeAdAccountId(selectedAccountId);
    if (!returnedAccount || returnedAccount !== expectedAccount) {
        throw new MetaAdsServiceError(
            "The requested campaign does not belong to the selected Meta ad account.",
            403,
        );
    }
}

/** Lists ad sets under a campaign, after checking that campaign belongs to the user's selected ad account. */
export async function listMetaCampaignAdSets(
    context: MetaAdsServiceContext,
    input: ListMetaCampaignAdSetsInput,
): Promise<{
    adSets: Array<Record<string, unknown>>;
    count: number;
    pagination: MetaPagination;
}> {
    const accountId = normalizeAdAccountId(input.adAccountId);
    const campaignId = requireNumericId(input.campaignId, "Campaign ID");
    const limit = normalizeLimit(input.limit);
    await assertMetaCampaignBelongsToAccount(context, campaignId, accountId);

    const params = new URLSearchParams();
    params.set(
        "fields",
        [
            "id", "name", "status", "effective_status", "campaign_id",
            "daily_budget", "lifetime_budget", "billing_event",
            "optimization_goal", "bid_amount", "bid_strategy",
            "start_time", "end_time", "created_time", "updated_time",
            "targeting",
        ].join(","),
    );
    params.set("limit", String(limit));
    if (input.after) params.set("after", input.after);

    const result = await metaGet<Array<Record<string, unknown>>>(
        context,
        `${campaignId}/adsets`,
        params,
    );
    const adSets = result.data ?? [];
    return {
        adSets,
        count: adSets.length,
        pagination: mapPagination(result),
    };
}

/* -------------------------------------------------------------------------- */
/* List ads by ad set                                                         */
/* -------------------------------------------------------------------------- */

export async function listMetaAdSetAds(
    context: MetaAdsServiceContext,
    input: ListMetaAdSetAdsInput,
): Promise<ListMetaAdsResult> {
    const adSetId = requireNumericId(input.adSetId, "Ad Set ID");
    const accountId = normalizeAdAccountId(input.adAccountId);
    const limit = normalizeLimit(input.limit);

    // Verify the parent campaign before reading ads. This prevents a user's
    // token from being used to read an arbitrary ad set outside the selected
    // AdSyntra account, even if the token can access multiple ad accounts.
    const parentParams = new URLSearchParams();
    parentParams.set("fields", "id,campaign_id");
    const adSet = await metaGet<Record<string, unknown>>(context, adSetId, parentParams);
    const parentCampaignId = typeof adSet.campaign_id === "string"
        ? adSet.campaign_id
        : "";
    if (!parentCampaignId) {
        throw new MetaAdsServiceError("Meta did not return the ad set's parent campaign.", 502);
    }
    if (input.campaignId && parentCampaignId !== input.campaignId) {
        throw new MetaAdsServiceError("The requested ad set does not belong to the supplied campaign.", 403);
    }
    await assertMetaCampaignBelongsToAccount(context, parentCampaignId, accountId);

    const fields = normalizeFields(input.fields);
    const params = new URLSearchParams();
    params.set("fields", fields.join(","));
    params.set("limit", String(limit));
    if (input.after) params.set("after", input.after);

    const result = await metaGet<MetaAd[]>(context, `${adSetId}/ads`, params);
    const ads = await attachMetaCreativeImageAssets(context, accountId, result.data ?? []);

    return {
        ads,
        count: ads.length,
        pagination: mapPagination(result),
    };
}

/* -------------------------------------------------------------------------- */
/* Ad preview                                                                 */
/* -------------------------------------------------------------------------- */

export async function getMetaAdPreview(
    context: MetaAdsServiceContext,
    input: GetMetaAdPreviewInput,
): Promise<GetMetaAdPreviewResult> {
    const adId = requireNumericId(input.adId, "Ad ID");
    const adFormat = input.adFormat ?? "MOBILE_FEED_STANDARD";

    if (!ALLOWED_PREVIEW_FORMATS.includes(adFormat)) {
        throw new MetaAdsServiceError(
            `Unsupported ad preview format. Allowed formats: ${ALLOWED_PREVIEW_FORMATS.join(", ")}.`,
            400,
        );
    }

    const params = new URLSearchParams();
    params.set("ad_format", adFormat);

    const result = await metaGet<MetaAdPreview[]>(
        context,
        `${adId}/previews`,
        params,
    );

    return {
        adId,
        adFormat,
        previews: result.data ?? [],
    };
}


/* -------------------------------------------------------------------------- */
/* Account-scoped ad actions, previews and Insights                           */
/* -------------------------------------------------------------------------- */

export type MetaMutableAdStatus = "ACTIVE" | "PAUSED";
export type MetaAdInsightsDatePreset =
    | "today"
    | "yesterday"
    | "last_7d"
    | "last_14d"
    | "last_30d"
    | "this_month"
    | "last_month";

export interface MetaAdInsights {
    adId: string;
    datePreset: MetaAdInsightsDatePreset;
    impressions: number | null;
    reach: number | null;
    frequency: number | null;
    clicks: number | null;
    inlineLinkClicks: number | null;
    ctr: number | null;
    spend: number | null;
    cpm: number | null;
    cpc: number | null;
    purchases: number | null;
    purchaseValue: number | null;
    purchaseRoas: number | null;
}

export interface UpdateMetaAdStatusResult {
    adId: string;
    adAccountId: string;
    requestedStatus: MetaMutableAdStatus;
    verifiedStatus: string | null;
}

function metaNumericMetric(value: unknown): number | null {
    if (typeof value !== "string" && typeof value !== "number") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

/** Verify the provider-reported account before using an ad-level endpoint. */
async function assertMetaAdBelongsToAccount(
    context: MetaAdsServiceContext,
    adId: string,
    selectedAccountId: string,
): Promise<void> {
    const params = new URLSearchParams({ fields: "id,account_id" });
    const ad = await metaGet<Record<string, unknown>>(
        context,
        requireNumericId(adId, "Ad ID"),
        params,
    );
    const returnedAccount = typeof ad.account_id === "string"
        ? normalizeAdAccountId(ad.account_id)
        : null;
    const expectedAccount = normalizeAdAccountId(selectedAccountId);

    if (!returnedAccount || returnedAccount !== expectedAccount) {
        throw new MetaAdsServiceError(
            "The requested ad does not belong to the selected Meta ad account.",
            403,
        );
    }
}

/** Update and read back the configured Meta ad status. */
export async function updateMetaAdStatus(
    context: MetaAdsServiceContext,
    adAccountId: string,
    adId: string,
    status: MetaMutableAdStatus,
): Promise<UpdateMetaAdStatusResult> {
    requireContext(context);
    const normalizedAdId = requireNumericId(adId, "Ad ID");
    const normalizedAccountId = normalizeAdAccountId(adAccountId);

    if (status !== "ACTIVE" && status !== "PAUSED") {
        throw new MetaAdsServiceError("Meta ad status must be ACTIVE or PAUSED.", 400);
    }

    await assertMetaAdBelongsToAccount(context, normalizedAdId, normalizedAccountId);
    await metaPost<Record<string, unknown>>(
        context,
        normalizedAdId,
        new URLSearchParams({ status }),
    );

    const verified = await metaGet<Record<string, unknown>>(
        context,
        normalizedAdId,
        new URLSearchParams({ fields: "id,status,account_id" }),
    );
    const verifiedStatus = typeof verified.status === "string" ? verified.status : null;
    const verifiedAccount = typeof verified.account_id === "string"
        ? normalizeAdAccountId(verified.account_id)
        : null;

    if (verifiedAccount !== normalizedAccountId || verifiedStatus !== status) {
        throw new MetaAdsServiceError(
            "Meta accepted the update request, but the ad status could not yet be verified. Refresh the ad before retrying.",
            502,
            undefined,
            { adId: normalizedAdId, requestedStatus: status, verifiedStatus },
        );
    }

    return {
        adId: normalizedAdId,
        adAccountId: normalizedAccountId,
        requestedStatus: status,
        verifiedStatus,
    };
}

/** Verify an existing Meta Ad Set belongs to the supplied campaign and selected Ad Account. */
export async function assertMetaAdSetBelongsToCampaign(
    context: MetaAdsServiceContext,
    adAccountId: string,
    campaignId: string,
    adSetId: string,
): Promise<void> {
    requireContext(context);
    const normalizedAccountId = normalizeAdAccountId(adAccountId);
    const normalizedCampaignId = requireNumericId(campaignId, "Campaign ID");
    const normalizedAdSetId = requireNumericId(adSetId, "Ad Set ID");
    const result = await metaGet<Record<string, unknown>>(
        context,
        normalizedAdSetId,
        new URLSearchParams({ fields: "id,campaign_id" }),
    );
    const actualCampaignId = typeof result.campaign_id === "string"
        ? result.campaign_id
        : null;
    if (actualCampaignId !== normalizedCampaignId) {
        throw new MetaAdsServiceError(
            "The selected Ad Set does not belong to the selected Campaign.",
            403,
        );
    }
    // Reuse the established account ownership check for the parent campaign.
    await assertMetaCampaignBelongsToAccount(
        context,
        normalizedCampaignId,
        normalizedAccountId,
    );
}

/** Request an official Meta preview only after checking ad-account ownership. */
export async function getMetaAdPreviewForAccount(
    context: MetaAdsServiceContext,
    adAccountId: string,
    input: GetMetaAdPreviewInput,
): Promise<GetMetaAdPreviewResult> {
    requireContext(context);
    const normalizedAccountId = normalizeAdAccountId(adAccountId);
    const adId = requireNumericId(input.adId, "Ad ID");
    await assertMetaAdBelongsToAccount(context, adId, normalizedAccountId);
    return getMetaAdPreview(context, { ...input, adId });
}

/** Fetch first-row Meta ad Insights for a supported reporting preset. */
export async function getMetaAdInsightsForAccount(
    context: MetaAdsServiceContext,
    adAccountId: string,
    adId: string,
    datePreset: MetaAdInsightsDatePreset = "last_30d",
): Promise<MetaAdInsights> {
    requireContext(context);
    const normalizedAccountId = normalizeAdAccountId(adAccountId);
    const normalizedAdId = requireNumericId(adId, "Ad ID");
    const allowedPresets: MetaAdInsightsDatePreset[] = [
        "today", "yesterday", "last_7d", "last_14d", "last_30d", "this_month", "last_month",
    ];

    if (!allowedPresets.includes(datePreset)) {
        throw new MetaAdsServiceError("Unsupported Meta Insights date preset.", 400);
    }

    await assertMetaAdBelongsToAccount(context, normalizedAdId, normalizedAccountId);

    const params = new URLSearchParams({
        fields: "impressions,reach,frequency,clicks,inline_link_clicks,ctr,spend,cpm,cpc,actions,action_values,purchase_roas",
        date_preset: datePreset,
        limit: "1",
    });
    const result = await metaGet<Array<Record<string, unknown>>>(
        context,
        `${normalizedAdId}/insights`,
        params,
    );
    const row = Array.isArray(result.data) ? result.data[0] : undefined;
    const actions = Array.isArray(row?.actions)
        ? row.actions as Array<Record<string, unknown>>
        : [];
    const actionValues = Array.isArray(row?.action_values)
        ? row.action_values as Array<Record<string, unknown>>
        : [];
    const purchaseRoas = Array.isArray(row?.purchase_roas)
        ? row.purchase_roas as Array<Record<string, unknown>>
        : [];

    const findAction = (items: Array<Record<string, unknown>>, names: string[]) => {
        const found = items.find((item) => typeof item.action_type === "string" && names.includes(item.action_type));
        return metaNumericMetric(found?.value);
    };

    return {
        adId: normalizedAdId,
        datePreset,
        impressions: metaNumericMetric(row?.impressions),
        reach: metaNumericMetric(row?.reach),
        frequency: metaNumericMetric(row?.frequency),
        clicks: metaNumericMetric(row?.clicks),
        inlineLinkClicks: metaNumericMetric(row?.inline_link_clicks),
        ctr: metaNumericMetric(row?.ctr),
        spend: metaNumericMetric(row?.spend),
        cpm: metaNumericMetric(row?.cpm),
        cpc: metaNumericMetric(row?.cpc),
        purchases: findAction(actions, ["purchase", "omni_purchase"]),
        purchaseValue: findAction(actionValues, ["purchase", "omni_purchase"]),
        purchaseRoas: metaNumericMetric(purchaseRoas[0]?.value),
    };
}
