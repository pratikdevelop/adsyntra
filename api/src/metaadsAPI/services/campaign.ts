import { getProviderAccessToken } from "../../utils/provider-token.utils.js";
import { requestProviderResponse } from "../../services/provider-api-resilience.js";

export interface MetaCampaignRow {
	id?: string;
	name?: string;
	objective?: string;
	account_id?: string;
	buying_type?: string;
	daily_budget?: string | number;
	lifetime_budget?: string | number;
	spend_cap?: string | number;
	bid_strategy?: string;
	pacing_type?: string[];
	status?: string;
	effective_status?: string;
	start_time?: string;
	stop_time?: string;
	created_time?: string;
	updated_time?: string;
	special_ad_categories?: string[];
	[key: string]: unknown;
}

export interface CampaignPagination {
	hasMore: boolean;
	/** Opaque Meta cursor. Pass it back unchanged as pageToken on the next request. */
	nextToken: string | null;
}

export interface MetaCampaignListResponse {
	campaigns: MetaCampaignRow[];
	length: number;
	pagination: CampaignPagination;
}

interface MetaAdsApiError {
	message?: string;
	type?: string;
	code?: number;
	error_subcode?: number;
	fbtrace_id?: string;
	is_transient?: boolean;
}

interface MetaAdsCampaignsApiResponse {
	data?: MetaCampaignRow[];
	paging?: {
		cursors?: {
			after?: string;
			before?: string;
		};
		next?: string;
		previous?: string;
	};
	error?: MetaAdsApiError;
}

const META_CAMPAIGN_FIELDS = [
	"id",
	"name",
	"objective",
	"account_id",
	"buying_type",
	"daily_budget",
	"lifetime_budget",
	"spend_cap",
	"bid_strategy",
	"pacing_type",
	"status",
	"effective_status",
	"start_time",
	"stop_time",
	"created_time",
	"updated_time",
	"special_ad_categories",
].join(",");
const apiVersion = process.env.META_ADS_API_VERSION?.trim() || "v27.0";

// const META_GRAPH_API_VERSION =
function normalizeAdAccountId(adAccountId: string): string {
	const value = adAccountId.trim();

	// Meta account selection may store either "act_123..." or the numeric ID.
	if (/^act_\d+$/.test(value)) {
		return value;
	}

	if (/^\d+$/.test(value)) {
		return `act_${value}`;
	}

	throw new Error(
		"Invalid Meta Ads account ID. Expected a numeric ID or act_{accountId} resource ID.",
	);
}

export class MetaCampaignAccountOwnershipError extends Error {
	readonly statusCode = 409;

	constructor(message: string) {
		super(message);
		this.name = "MetaCampaignAccountOwnershipError";
	}
}

/**
 * Verify provider-side ownership before any campaign mutation. Local campaign
 * records are not sufficient: a connected Meta identity may access multiple
 * ad accounts, so every mutation must match the user's currently selected
 * active AdSyntra account.
 */
async function assertMetaCampaignOwnedByAccount(
	campaignId: string,
	selectedAdAccountId: string,
	accessToken: string,
): Promise<void> {
	if (!/^\d+$/.test(campaignId)) {
		throw new MetaCampaignAccountOwnershipError("A valid Meta campaign ID is required.");
	}

	let selectedAccountResource: string;
	try {
		selectedAccountResource = normalizeAdAccountId(selectedAdAccountId);
	} catch {
		throw new MetaCampaignAccountOwnershipError("The selected Meta ad account ID is invalid. Refresh account selection and try again.");
	}

	const url = new URL(`https://graph.facebook.com/${apiVersion}/${campaignId}`);
	url.searchParams.set("fields", "account_id");

	const response = await requestProviderResponse(
		"metaAds",
		url,
		{
			method: "GET",
			headers: {
				Authorization: `Bearer ${accessToken}`,
				Accept: "application/json",
			},
			signal: AbortSignal.timeout(20_000),
		},
		{ retrySafe: true },
	);

	const payload: unknown = await response.json().catch(() => null);
	if (!response.ok || !payload || typeof payload !== "object" || Array.isArray(payload)) {
		throw new Error("Meta campaign ownership could not be verified. No campaign changes were made.");
	}

	const accountId = (payload as Record<string, unknown>).account_id;
	if (typeof accountId !== "string" && typeof accountId !== "number") {
		throw new MetaCampaignAccountOwnershipError("Meta did not return the campaign's owning ad account. No campaign changes were made.");
	}

	let campaignAccountResource: string;
	try {
		campaignAccountResource = normalizeAdAccountId(String(accountId));
	} catch {
		throw new MetaCampaignAccountOwnershipError("Meta returned an invalid campaign account ID. No campaign changes were made.");
	}

	if (campaignAccountResource !== selectedAccountResource) {
		throw new MetaCampaignAccountOwnershipError("This Meta campaign does not belong to the currently selected active ad account. Switch to its owning account before making changes.");
	}
}

function getMetaApiErrorMessage(body: unknown, status: number): string {
	if (body && typeof body === "object" && "error" in body) {
		const apiError = (body as MetaAdsCampaignsApiResponse).error;

		if (apiError?.message) {
			const errorCode =
				apiError.code !== undefined ? ` (code ${apiError.code})` : "";
			const errorType = apiError.type ? ` ${apiError.type}` : "";

			return `Meta Ads API request failed with HTTP ${status}${errorType}${errorCode}: ${apiError.message}`;
		}
	}

	return `Meta Ads API request failed with HTTP ${status}.`;
}

/**
 * Retrieve one page of campaigns for the authenticated user's selected Meta
 * ad account. Pass pagination.nextToken back as pageToken to retrieve the
 * next page. Meta uses cursor pagination, so the cursor must remain opaque.
 */
export const getCampaigns = async (
	userId: string,
	adAccountId: string,
	pageToken?: string,
): Promise<MetaCampaignListResponse> => {
	if (!userId?.trim()) {
		throw new Error("Authenticated user ID is required.");
	}

	if (!adAccountId?.trim()) {
		throw new Error("A Meta Ads account must be selected.");
	}

	const accountResourceId = normalizeAdAccountId(adAccountId);
	// const apiVersion = process.env.META_ADS_API_VERSION?.trim() || "v27.0";

	if (!/^v\d+\.\d+$/.test(apiVersion)) {
		throw new Error(
			"Invalid META_ADS_API_VERSION. Expected a version such as v27.0.",
		);
	}

	if (pageToken !== undefined && !pageToken.trim()) {
		throw new Error("Meta Ads page token cannot be empty.");
	}

	try {
		const accessToken = await getProviderAccessToken(userId, "metaAds");

		const url = new URL(
			`https://graph.facebook.com/${apiVersion}/${accountResourceId}/campaigns`,
		);

		url.searchParams.set("fields", META_CAMPAIGN_FIELDS);
		url.searchParams.set("limit", "100");

		if (pageToken !== undefined) {
			// Do not decode, trim, or otherwise modify provider-issued cursors.
			url.searchParams.set("after", pageToken);
		}

		const response = await requestProviderResponse(
			"metaAds",
			url,
			{
				method: "GET",
				headers: {
					Authorization: `Bearer ${accessToken}`,
					Accept: "application/json",
				},
				signal: AbortSignal.timeout(30_000),
			},
			{ retrySafe: true },
		);

		const responseBody: unknown = await response.json().catch(() => null);

		if (!response.ok) {
			throw new Error(getMetaApiErrorMessage(responseBody, response.status));
		}

		if (!responseBody || typeof responseBody !== "object") {
			throw new Error("Meta Ads returned an invalid campaign response.");
		}

		const data = responseBody as MetaAdsCampaignsApiResponse;

		if (data.error) {
			throw new Error(getMetaApiErrorMessage(responseBody, response.status));
		}

		if (!Array.isArray(data.data)) {
			throw new Error(
				"Meta Ads returned an invalid campaign response: expected a data array.",
			);
		}

		const campaigns = data.data;
		const nextCursor = data.paging?.cursors?.after;
		const hasNextPage = Boolean(data.paging?.next);

		if (hasNextPage && !nextCursor) {
			throw new Error(
				"Meta Ads indicated another campaign page but did not return a cursor.",
			);
		}

		return {
			campaigns,
			length: campaigns.length,
			pagination: {
				hasMore: hasNextPage,
				nextToken: hasNextPage ? (nextCursor ?? null) : null,
			},
		};
	} catch (error) {
		console.error(
			"Meta Ads campaign retrieval failed:",
			error instanceof Error ? error.message : "Unknown error",
		);

		throw error instanceof Error
			? error
			: new Error("Failed to retrieve Meta Ads campaigns.");
	}
};

export async function updateMetaAdsCampaignConfiguration(
    campaignId: string,
    userId: string,
    selectedAdAccountId: string,
    input: { name?: string; dailyBudgetMinor?: number; lifetimeBudgetMinor?: number; startTime?: string; endTime?: string; idempotencyKey?: string },
): Promise<{ data: unknown }> {
    if (!/^\d+$/.test(campaignId)) throw new Error("A valid Meta campaign ID is required.");
    const accessToken = await getProviderAccessToken(userId, "metaAds");
    if (!accessToken) throw new Error("Connect your Meta account first.");
    await assertMetaCampaignOwnedByAccount(campaignId, selectedAdAccountId, accessToken);
    const params = new URLSearchParams();
    if (input.name !== undefined) {
        if (typeof input.name !== "string" || !input.name.trim() || input.name.trim().length > 255) {
            throw new Error("Meta campaign names must contain between 1 and 255 characters.");
        }
        params.set("name", input.name.trim());
    }
    if (input.dailyBudgetMinor !== undefined) {
        if (!Number.isSafeInteger(input.dailyBudgetMinor) || input.dailyBudgetMinor <= 0) {
            throw new Error("Meta daily budget must be a positive integer in minor currency units.");
        }
        params.set("daily_budget", String(input.dailyBudgetMinor));
    }
    if (input.lifetimeBudgetMinor !== undefined) {
        if (!Number.isSafeInteger(input.lifetimeBudgetMinor) || input.lifetimeBudgetMinor <= 0) {
            throw new Error("Meta lifetime budget must be a positive integer in minor currency units.");
        }
        params.set("lifetime_budget", String(input.lifetimeBudgetMinor));
    }
    if (typeof input.startTime === "string" && input.startTime.trim()) params.set("start_time", input.startTime.trim());
    if (typeof input.endTime === "string" && input.endTime.trim()) params.set("end_time", input.endTime.trim());
    if ([...params.keys()].length === 0) throw new Error("No supported Meta configuration fields were supplied.");
    const response = await requestProviderResponse(
        "metaAds",
        `https://graph.facebook.com/${apiVersion}/${campaignId}`,
        {
            method: "POST",
            headers: { Authorization: `Bearer ${accessToken}` },
            body: params,
        },
        { retrySafe: Boolean(input.idempotencyKey) },
    );
    const data = await response.json();
    if (!response.ok) throw new Error("Meta campaign configuration update failed.");
    return { data };
}

export async function getMetaAdsCampaignStatus(
    campaignId: string,
    userId: string,
    selectedAdAccountId: string,
): Promise<string | null> {
    if (!/^\d+$/.test(campaignId)) throw new Error("A valid Meta campaign ID is required.");
    const accessToken = await getProviderAccessToken(userId, "metaAds");
    if (!accessToken) throw new Error("Connect your Meta account first.");
    await assertMetaCampaignOwnedByAccount(campaignId, selectedAdAccountId, accessToken);
    const url = new URL(`https://graph.facebook.com/${apiVersion}/${campaignId}`);
    url.searchParams.set("fields", "status");
    const response = await requestProviderResponse(
        "metaAds",
        url,
        {
            method: "GET",
            headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
            signal: AbortSignal.timeout(30_000),
        },
        { retrySafe: true },
    );
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new Error("Meta campaign status could not be verified.");
    if (!data || typeof data !== "object" || !("status" in data) || typeof data.status !== "string") {
        throw new Error("Meta returned an invalid campaign status response.");
    }
    return data.status;
}

export const renameCampaign = async (
	campaignId: string,
	name: string,
	userId: string,
	selectedAdAccountId: string,
) => {
	if (!/^\d+$/.test(campaignId)) throw new Error("A valid Meta campaign ID is required.");
	const accessToken = await getProviderAccessToken(userId, "metaAds");
	await assertMetaCampaignOwnedByAccount(campaignId, selectedAdAccountId, accessToken);


	// 1. Check whether the user has connected Meta.
	if (!accessToken) {
		throw new Error("Connect your Meta account first.");
	}

	// 2. Validate the campaign ID.
	if (!/^\d+$/.test(campaignId)) {
		throw new Error("Invalid campaign ID.");
	}

	// 4. Send the update request to Meta Graph API.
	try {
		const url = new URL(
			`https://graph.facebook.com/${apiVersion}/${campaignId}`,
		);

		const response = await fetch(url, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${accessToken}`,
				"Content-Type": "application/x-www-form-urlencoded",
			},
			body: new URLSearchParams({ name }).toString(),
		});

		const data = await response.json();

		// 5. Handle Meta API errors.
		if (!response.ok) {
			console.error("Meta campaign update error:", data);

			throw new Error("Meta campaign update failed.");
		}

		// 6. Return the successful response.
		return {
			message: "Campaign name updated successfully.",
			data,
		};
	} catch (error) {
		console.error(
			"Meta campaign update request failed:",
			error instanceof Error ? error.message : "Unknown error",
		);

		throw new Error("Could not reach Meta Graph API.");
	}
};

export const updateMetaAdsStatus = async (
	campaignId: string,
	status: string,
	userId: string,
	selectedAdAccountId: string,
) => {
	if (!/^\d+$/.test(campaignId)) throw new Error("A valid Meta campaign ID is required.");
	const accessToken = await getProviderAccessToken(userId, "metaAds");
	await assertMetaCampaignOwnedByAccount(campaignId, selectedAdAccountId, accessToken);

	if (!accessToken) {
		throw new Error("Connect your Meta account first.");
	}

	try {
		const url = new URL(
			`https://graph.facebook.com/${apiVersion}/${campaignId}`,
		);

		const response = await fetch(url, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${accessToken}`,
				"Content-Type": "application/x-www-form-urlencoded",
			},
			body: new URLSearchParams({ status }).toString(),
		});

		const data = await response.json();

		if (!response.ok) {
			console.error("Meta campaign status error:", data);

			throw new Error("Failed to update campaign status.",);

		}

		return {
			message: `Campaign ${status === "PAUSED" ? "paused" : "activated"} successfully.`,
			data,
		};
	} catch (error) {
		console.error(
			"Campaign status request failed:",
			error instanceof Error ? error.message : "Unknown error",
		);

		throw new Error("Could not reach Meta Graph API.");
	}
};


// Delete a campaign from Meta Ads.
export const deleteMetaAdsCampaign = async (
	campaignId: string,
	userId: string,
	selectedAdAccountId: string,
) => {
	if (!/^\d+$/.test(campaignId)) throw new Error("A valid Meta campaign ID is required.");
	const accessToken = await getProviderAccessToken(userId, "metaAds");
	await assertMetaCampaignOwnedByAccount(campaignId, selectedAdAccountId, accessToken);

	if (!accessToken) {
		throw new Error("Connect your Meta account first.");
	}

	try {
		const url = new URL(
			`https://graph.facebook.com/${apiVersion}/${campaignId}`,
		);

		const response = await fetch(url, {
			method: "DELETE",
			headers: {
				Authorization: `Bearer ${accessToken}`,
			},
		});

		const data: any = await response.json().catch(() => ({}));

		if (!response.ok) {
			console.error("Meta campaign deletion error:", data);

			throw new Error(
				data?.error?.message ||
				"Meta campaign deletion failed.",
			);
		}

		return {
			message: "Meta Ads campaign deleted successfully.",
			data,
		};
	} catch (error) {
		console.error("Meta campaign deletion request failed:", error);

		throw new Error(
			error instanceof Error
				? error.message
				: "Could not reach Meta Graph API.",
		);
	}
};
