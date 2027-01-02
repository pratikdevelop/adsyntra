import { getProviderAccessToken } from "../../utils/provider-token.utils.js";
import type {
    GoogleAdsErrorResponse,
    GoogleAdsSearchRow,
    GoogleCampaignRow,
    GoogleCampaignListResponse,
    GoogleAdsSearchResponse,
} from "../../interfaces/campaign.js";
import { requestProviderResponse } from "../../services/provider-api-resilience.js";

function getGoogleAdsApiVersion(): string {
    const version = process.env.GOOGLE_ADS_API_VERSION?.trim() || "v26";
    if (!/^v\d+$/.test(version)) {
        throw new Error("Invalid GOOGLE_ADS_API_VERSION. Expected a major version such as v26.");
    }
    return version;
}

function normalizeCustomerResourceName(customerId: string): string {
    const value = customerId.trim();

    if (/^customers\/\d+$/.test(value)) {
        return value;
    }

    // Google Ads account IDs are often stored with UI separators (xxx-xxx-xxxx).
    const digitsOnly = value.replace(/-/g, "");
    if (/^\d+$/.test(digitsOnly)) {
        return `customers/${digitsOnly}`;
    }

    throw new Error(
        "Invalid Google Ads customer ID. Expected a numeric ID or customers/{customerId} resource name.",
    );
}

function getGoogleApiErrorMessage(body: unknown, status: number): string {
    if (body && typeof body === "object" && "error" in body) {
        const apiError = (body as GoogleAdsErrorResponse).error;
        if (apiError?.message) {
            return apiError.message;
        }
    }

    return `Google Ads API request failed with HTTP ${status}.`;
}

function numberOrNull(value: unknown): number | null {
    if (value === undefined || value === null || value === "") {
        return null;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function microsToCurrency(value: unknown): number | null {
    const parsed = numberOrNull(value);
    return parsed === null ? null : parsed / 1_000_000;
}

function mapGoogleCampaign(
    row: GoogleAdsSearchRow,
    currencyCode: string | null,
): GoogleCampaignRow {
    const campaign = row.campaign ?? {};
    const budget = row.campaignBudget ?? {};
    const metrics = row.metrics ?? {};

    const budgetPeriod = budget.period ?? "DAILY";
    const budgetType =
        budgetPeriod === "CUSTOM_PERIOD"
            ? "lifetime"
            : budgetPeriod === "DAILY"
                ? "daily"
                : null;
    const budgetMicros =
        budgetType === "lifetime" ? budget.totalAmountMicros : budget.amountMicros;

    const spend = microsToCurrency(metrics.costMicros);
    const conversions = numberOrNull(metrics.conversions);
    const conversionValue = numberOrNull(metrics.conversionsValue);
    const ctrRatio = numberOrNull(metrics.ctr);
    const conversionRateRatio = numberOrNull(
        metrics.conversionsFromInteractionsRate,
    );

    const id = String(campaign.id ?? "");

    const campaignFields = { ...row };
    delete campaignFields.customer;
    return {
        raw: row,
        id,
        platform: "googleAds",
        name: String(campaign.name ?? "Unnamed campaign"),
        status: campaign.status ?? null,
        primaryStatus: campaign[`primaryStatus`] ?? null,

        primaryStatusReasons: campaign[`primaryStatusReasons`] ?? [],

        servingStatus: campaign[`servingStatus`] ?? null,

        startDateTime: campaign[`startDateTime`] ?? null,

        endDateTime: campaign[`endDateTime`] ?? null,

        // Google Ads exposes campaign channel/type, not a universal objective field.
        objective: null,
        channelType: campaign.advertisingChannelType ?? null,
        channelSubType: campaign.advertisingChannelSubType ?? null,
        bidding: {
            strategy: campaign.biddingStrategyType ?? null,
            systemStatus: campaign.biddingStrategySystemStatus ?? null,
        },
        budget: {
            amount: microsToCurrency(budgetMicros),
            amountMicros: budgetMicros ?? null,
            type: budgetType,
            period: budgetPeriod,
            currencyCode,
            deliveryMethod: budget.deliveryMethod ?? null,
            name: budget.name ?? null,
        },
        metrics: {
            spend,
            impressions: numberOrNull(metrics.impressions),
            clicks: numberOrNull(metrics.clicks),
            // Google returns CTR and conversion rate as ratios; expose percentages.
            ctr: ctrRatio === null ? null : ctrRatio * 100,
            cpc: microsToCurrency(metrics.averageCpc),
            cpm: microsToCurrency(metrics.averageCpm),
            conversions,
            conversionRate:
                conversionRateRatio === null ? null : conversionRateRatio * 100,
            costPerConversion:
                microsToCurrency(metrics.costPerConversion) ??
                (spend !== null && conversions !== null && conversions > 0
                    ? spend / conversions
                    : null),
            conversionValue,
            roas:
                spend !== null && spend > 0 && conversionValue !== null
                    ? conversionValue / spend
                    : null,

            reach: null,
        },
    };
}

/**
 * Retrieve one page of campaigns and performance summaries for a user's
 * selected Google Ads customer. Performance metrics use the selected date
 * preset (LAST_30_DAYS by default). Monetary amounts are returned in the
 * customer's currency, not micros; CTR and conversionRate are percentages.
 */

export const getCampaigns = async (
    userId: string,
    customerId: string,
    pageToken: any = undefined,
): Promise<GoogleCampaignListResponse> => {
    if (!userId?.trim()) {
        throw new Error("Authenticated user ID is required.");
    }

    if (!customerId?.trim()) {
        throw new Error("A Google Ads customer account must be selected.");
    }

    if (pageToken !== undefined && !pageToken.trim()) {
        throw new Error("Google Ads page token cannot be empty.");
    }

    const customerResourceName = normalizeCustomerResourceName(customerId);
    // const datePreset = normalizeDatePreset(options.datePreset);

    const apiVersion = getGoogleAdsApiVersion();

    try {
        const accessToken = await getProviderAccessToken(userId, "googleAds");

        const query = `
            SELECT
            customer.currency_code,
            campaign.id,
            campaign.name,
            campaign.status,
            campaign.advertising_channel_type,
            campaign.advertising_channel_sub_type,
            campaign.bidding_strategy_type,
            campaign.bidding_strategy_system_status,
            campaign.campaign_budget,
            campaign_budget.name,
            campaign_budget.amount_micros,
            campaign_budget.total_amount_micros,
            campaign_budget.period,
            campaign_budget.delivery_method,
            metrics.impressions,
            metrics.clicks,
            metrics.ctr,
            metrics.cost_micros,
            metrics.average_cpc,
            metrics.average_cpm,
            metrics.conversions,
            metrics.conversions_from_interactions_rate,
            metrics.cost_per_conversion,
            metrics.conversions_value,
            customer.descriptive_name,
            customer.time_zone,
            campaign.primary_status,
            campaign.primary_status_reasons,
            campaign.serving_status,
            campaign.start_date_time,
            campaign.end_date_time
            FROM campaign
            WHERE campaign.status != 'REMOVED'
            ORDER BY campaign.id
        `;

        const requestBody: Record<string, unknown> = { query };

        // Forward the provider cursor when requesting another page.
        if (pageToken !== undefined) {
            requestBody[`pageToken`] = pageToken;
        }

        const headers: Record<string, string> = {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
        };

        // Required when accessing a client account through an MCC.
        const loginCustomerId = process.env[`GOOGLE_ADS_LOGIN_CUSTOMER_ID`]?.trim();

        if (loginCustomerId) {
            headers["login-customer-id"] = loginCustomerId.replace(/-/g, "");
        }

        const response = await requestProviderResponse(
            "googleAds",
            `https://googleads.googleapis.com/${apiVersion}/${customerResourceName}/googleAds:search`,
            {
                method: "POST",
                headers,
                body: JSON.stringify(requestBody),
                signal: AbortSignal.timeout(30000),
            },
            { retrySafe: true },
        );

        const responseBody: unknown = await response.json().catch(() => null);

        if (!response.ok) {
            console.error(
                "Google Ads API response:",
                JSON.stringify(responseBody, null, 2),
            );

            throw new Error(getGoogleApiErrorMessage(responseBody, response.status));
        }

        if (!responseBody || typeof responseBody !== "object") {
            throw new Error("Google Ads returned an invalid campaign response.");
        }

        const data = responseBody as GoogleAdsSearchResponse;

        const rows = Array.isArray(data.results) ? data.results : [];

        const accountCustomer = rows.find((row) => row.customer)?.customer;

        const currencyCode = accountCustomer?.currencyCode ?? null;

        const account = accountCustomer
            ? {
                id: customerResourceName,
                name: accountCustomer.descriptiveName ?? null,
                currencyCode,
                timeZone: accountCustomer.timeZone ?? null,
            }
            : null;

        const campaigns = rows.map((row) =>
            mapGoogleCampaign(row, row.customer?.currencyCode ?? currencyCode),
        );

        const nextToken = data.nextPageToken ?? null;

        const totalResults = numberOrNull(data.totalResultsCount);

        // console.log(
        //   `Retrieved ${campaigns.length} campaigns for customer ${customerResourceName}.`,
        // );

        return {
            account,
            campaigns,
            length: campaigns.length,
            pagination: {
                hasMore: Boolean(nextToken),
                nextToken,
                totalResults,
            },
            currencyCode: currencyCode,
        };
    } catch (error) {
        console.error(
            "Google Ads campaign retrieval failed:",
            error instanceof Error ? error.message : "Unknown error",
        );

        throw error instanceof Error
            ? error
            : new Error("Failed to retrieve Google Ads campaigns.");
    }
};
export async function updateGoogleAdsCampaignConfiguration(
    userId: string,
    campaignId: string,
    customerId: string,
    input: { name?: string; budgetAmount?: number; expectedCurrentBudgetAmount?: number; startDateTime?: string; endDateTime?: string; idempotencyKey?: string },
    validateOnly = true,
): Promise<{ validateOnly: boolean; googleResponse: unknown }> {
    if (!/^\d+$/.test(campaignId) || !/^\d+$/.test(customerId)) {
        throw new Error("A valid Google Ads campaign and customer ID is required.");
    }
    const accessToken = await getProviderAccessToken(userId, "googleAds");
    const customerResourceName = normalizeCustomerResourceName(customerId);
    const baseUrl = `https://googleads.googleapis.com/${getGoogleAdsApiVersion()}/${customerResourceName}`;
    const headers: Record<string, string> = {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
    };
    const loginCustomerId = process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID?.trim();
    if (loginCustomerId) headers["login-customer-id"] = loginCustomerId.replace(/-/g, "");

    const lookupResponse = await requestProviderResponse(
        "googleAds",
        baseUrl + "/googleAds:search",
        {
            method: "POST",
            headers,
            body: JSON.stringify({
                query: "SELECT campaign.id, campaign.status, campaign.campaign_budget FROM campaign WHERE campaign.id = " + campaignId + " AND campaign.status != 'REMOVED'",
            }),
            signal: AbortSignal.timeout(30_000),
        },
        { retrySafe: true },
    );
    const lookupData: unknown = await lookupResponse.json().catch(() => null);
    if (!lookupResponse.ok) {
        throw new Error(getGoogleApiErrorMessage(lookupData, lookupResponse.status));
    }
    const lookupResults = lookupData && typeof lookupData === "object" && "results" in lookupData
        ? (lookupData as { results?: Array<Record<string, any>> }).results
        : undefined;
    const campaignRow = lookupResults?.[0];
    if (!campaignRow) throw new Error("Google Ads campaign was not found in the selected account.");
    const campaign = campaignRow.campaign ?? {};
    const campaignBudgetResourceName = campaign.campaignBudget;
    const expectedBudgetPattern = new RegExp("^" + customerResourceName + "/campaignBudgets/\\d+$");
    if (typeof campaignBudgetResourceName !== "string" || !expectedBudgetPattern.test(campaignBudgetResourceName)) {
        throw new Error("The Google Ads campaign budget does not belong to its selected account.");
    }

    const budgetLookupResponse = await requestProviderResponse(
        "googleAds",
        baseUrl + "/googleAds:search",
        {
            method: "POST",
            headers,
            body: JSON.stringify({
                query: "SELECT campaign_budget.resource_name, campaign_budget.period, campaign_budget.amount_micros, campaign_budget.explicitly_shared, campaign_budget.reference_count, campaign_budget.has_recommended_budget, campaign_budget.recommended_budget_amount_micros FROM campaign_budget WHERE campaign_budget.resource_name = '" + campaignBudgetResourceName + "' LIMIT 1",
            }),
            signal: AbortSignal.timeout(30_000),
        },
        { retrySafe: true },
    );
    const budgetLookupData: unknown = await budgetLookupResponse.json().catch(() => null);
    if (!budgetLookupResponse.ok) {
        throw new Error(getGoogleApiErrorMessage(budgetLookupData, budgetLookupResponse.status));
    }
    const budgetLookupResults = budgetLookupData && typeof budgetLookupData === "object" && "results" in budgetLookupData
        ? (budgetLookupData as { results?: Array<Record<string, any>> }).results
        : undefined;
    const budgetRow = budgetLookupResults?.[0];
    const budget = budgetRow?.campaignBudget ?? {};
    if (budget.resourceName !== campaignBudgetResourceName) {
        throw new Error("Google Ads did not return the exact campaign budget resource for verification.");
    }

    if (input.expectedCurrentBudgetAmount !== undefined && String(campaign.status ?? "").toUpperCase() !== "PAUSED") {
        throw new Error("Budget recommendation changes require the Google Ads campaign to remain PAUSED.");
    }
    if (input.expectedCurrentBudgetAmount !== undefined) {
        if (input.budgetAmount === undefined) {
            throw new Error("An expected current budget amount must accompany the proposed budget amount.");
        }
        if (String(budget.period ?? "").toUpperCase() !== "DAILY") {
            throw new Error("Only a verified daily Google Ads campaign budget can be changed from this recommendation.");
        }
        if (budget.explicitlyShared !== false && String(budget.explicitlyShared).toLowerCase() !== "false") {
            throw new Error("Shared Google Ads budgets cannot be edited through this endpoint.");
        }
        if (Number(budget.referenceCount) !== 1) {
            throw new Error("The Google Ads budget must belong to exactly one campaign before it can be changed.");
        }
        const currentMicros = numberOrNull(budget.amountMicros);
        if (currentMicros === null || currentMicros <= 0) {
            throw new Error("The current Google Ads daily budget could not be verified.");
        }
        if (Math.abs(currentMicros / 1_000_000 - input.expectedCurrentBudgetAmount) > 0.000001) {
            throw new Error("The campaign budget changed after the recommendation was generated. Refresh before applying it.");
        }
        if (budget.hasRecommendedBudget !== true) {
            throw new Error("Google Ads no longer reports an active recommendation for this budget. Refresh before applying it.");
        }
        const latestRecommendedMicros = numberOrNull(budget.recommendedBudgetAmountMicros);
        if (
            latestRecommendedMicros === null
            || Math.abs(latestRecommendedMicros / 1_000_000 - input.budgetAmount) > 0.000001
        ) {
            throw new Error("Google Ads' recommended budget amount changed after preview. Refresh and review the new amount before applying it.");
        }
    }
    if (input.budgetAmount !== undefined
        && (typeof input.budgetAmount !== "number" || !Number.isFinite(input.budgetAmount) || input.budgetAmount <= 0)) {
        throw new Error("Google Ads budget amount must be a positive number in account currency.");
    }

    const operations: Array<Record<string, unknown>> = [];
    if (input.budgetAmount !== undefined) {
        const amountMicros = String(Math.round(input.budgetAmount * 1_000_000));
        const isCustomPeriod = String(budget.period ?? "").toUpperCase() === "CUSTOM_PERIOD";
        operations.push({
            campaignBudgetOperation: {
                update: {
                    resourceName: campaignBudgetResourceName,
                    ...(isCustomPeriod
                        ? { totalAmountMicros: amountMicros }
                        : { amountMicros }),
                },
                updateMask: isCustomPeriod ? "total_amount_micros" : "amount_micros",
            },
        });
    }
    const update: Record<string, unknown> = {
        resourceName: `${customerResourceName}/campaigns/${campaignId}`,
    };
    const updateMask: string[] = [];
    if (typeof input.name === "string" && input.name.trim()) {
        update.name = input.name.trim();
        updateMask.push("name");
    }
    if (typeof input.startDateTime === "string") {
        update.startDateTime = input.startDateTime;
        updateMask.push("start_date_time");
    }
    if (typeof input.endDateTime === "string") {
        update.endDateTime = input.endDateTime;
        updateMask.push("end_date_time");
    }
    if (updateMask.length > 0) {
        operations.push({
            campaignOperation: {
                update,
                updateMask: updateMask.join(","),
            },
        });
    }
    if (operations.length === 0) {
        throw new Error("No supported Google Ads configuration fields were supplied.");
    }
    const response = await requestProviderResponse(
        "googleAds",
        `${baseUrl}/googleAds:mutate`,
        {
            method: "POST",
            headers,
            body: JSON.stringify({ mutateOperations: operations, validateOnly }),
            signal: AbortSignal.timeout(30_000),
        },
        { retrySafe: validateOnly || Boolean(input.idempotencyKey) },
    );
    const data = await response.json();
    if (!response.ok) {
        throw new Error(getGoogleApiErrorMessage(data, response.status));
    }
    return { validateOnly, googleResponse: data };
}

export async function getGoogleAdsCampaignStatus(
    userId: string,
    campaignId: string,
    customerId: string,
): Promise<string | null> {
    if (!/^\d+$/.test(campaignId)) throw new Error("A valid Google Ads campaign ID is required.");
    const customerResourceName = normalizeCustomerResourceName(customerId);
    const accessToken = await getProviderAccessToken(userId, "googleAds");
    const response = await requestProviderResponse(
        "googleAds",
        `https://googleads.googleapis.com/${getGoogleAdsApiVersion()}/${customerResourceName}/googleAds:search`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json",
                ...(process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID?.trim()
                    ? { "login-customer-id": process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID.trim().replace(/-/g, "") }
                    : {}),
            },
            body: JSON.stringify({
                query: `SELECT campaign.status FROM campaign WHERE campaign.id = ${campaignId} AND campaign.status != 'REMOVED'`,
            }),
            signal: AbortSignal.timeout(30_000),
        },
        { retrySafe: true },
    );
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new Error(getGoogleApiErrorMessage(data, response.status));
    const rows = data && typeof data === "object" && "results" in data
        ? (data as { results?: Array<{ campaign?: { status?: string } }> }).results
        : undefined;
    return rows?.[0]?.campaign?.status ?? null;
}

export const renameCampaign = async (
    userId: string,
    campaignId: any,
    name: any,
    customerId: string,
    validateOnly: boolean,
) => {
    try {
        if (!campaignId) {
            throw new Error("Missing campaignId");
        }

        if (typeof name !== "string" || name.trim().length === 0) {
            throw new Error("A valid campaign name is required");
        }

        if (!customerId) {
            throw new Error("Missing GOOGLE_ADS_CUSTOMER_ID");
        }

        const accessToken = await getProviderAccessToken(userId, "googleAds");

        const digits = String(customerId).trim().replace(/^customers\//i, "").replace(/-/g, "");
        if (!/^\d+$/.test(digits)) {
            throw new Error("Invalid GOOGLE_ADS_CUSTOMER_ID");
        }
        const normalizedCustomerResource = `customers/${digits}`;
        const resourceName = `${normalizedCustomerResource}/campaigns/${campaignId}`;

        const response = await fetch(
            `https://googleads.googleapis.com/${getGoogleAdsApiVersion()}/${normalizedCustomerResource}/campaigns:mutate`,
            {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    operations: [
                        {
                            updateMask: "name",
                            update: {
                                resourceName,
                                name: name.trim(),
                            },
                        },
                    ],
                    validateOnly,
                }),
            },
        );

        const data = await response.json();

        if (!response.ok) {
            console.error("Rename campaign error:", JSON.stringify(data, null, 2));

            throw new Error(getGoogleApiErrorMessage(data, response.status));
        }
        // return res.status(response.status).json(data);

        return {
            message: validateOnly
                ? "Rename is valid. Campaign was NOT changed."
                : "Campaign renamed successfully.",
            validateOnly,
            campaignId,
            newName: name.trim(),
            googleResponse: data,
        };
    } catch (error: any) {
        console.error(error);

        throw new Error(error.message);
    }
};

// Pause or resume a campaign.
export const updateGoogleAdsStatus = async (
    campaignId: any,
    status: any,
    userId: any,
    customerId: string,
    validateOnly: boolean = false,
) => {
    try {
        const accessToken = await getProviderAccessToken(userId, "googleAds");
        const newStatus = status.toUpperCase();
        const campaignResourceName = `${customerId}/campaigns/${campaignId}`;
        const response = await fetch(
            `https://googleads.googleapis.com/${getGoogleAdsApiVersion()}/${customerId}/campaigns:mutate`,
            {
                method: "POST",

                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json",
                },

                body: JSON.stringify({
                    operations: [
                        {
                            updateMask: "status",
                            update: {
                                resourceName: campaignResourceName,
                                status: newStatus,
                            },
                        },
                    ],

                    validateOnly,
                }),
            },
        );

        const data: any = await response.json();

        if (!response.ok) {
            console.error("Google Ads pause error:", JSON.stringify(data, null, 2));

            throw new Error(getGoogleApiErrorMessage(data, response.status));
        }

        return {
            message: validateOnly
                ? `${newStatus} request is valid. Campaign was NOT changed.`
                : `Campaign status changed to ${newStatus} successfully`,

            validateOnly,
            customerId,
            campaignId,
            campaignResourceName,
            googleResponse: data,
        };
    } catch (error) {
        console.error("Pause campaign error:", error);

        throw new Error(
            error instanceof Error ? error.message : "Failed to pause campaign",
        );
    }
};


// Remove a campaign from Google Ads.
export const removeGoogleAdsCampaign = async (
    userId: string,
    campaignId: string,
    customerId: string,
    validateOnly: boolean = false,
) => {
    const normalizedCustomerId = customerId
        .trim()
        .replace(/^customers\//i, "")
        .replace(/-/g, "");

    const normalizedCampaignId = campaignId.trim();

    if (!/^\d+$/.test(normalizedCustomerId)) {
        throw new Error("Invalid Google Ads customer ID.");
    }

    if (!/^\d+$/.test(normalizedCampaignId)) {
        throw new Error("Invalid Google Ads campaign ID.");
    }

    const accessToken = await getProviderAccessToken(userId, "googleAds");

    if (!accessToken) {
        throw new Error("Connect your Google Ads account first.");
    }

    const campaignResourceName =
        `customers/${normalizedCustomerId}/campaigns/${normalizedCampaignId}`;

    try {
        const response = await fetch(
            `https://googleads.googleapis.com/${getGoogleAdsApiVersion()}/customers/${normalizedCustomerId}/campaigns:mutate`,
            {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    operations: [
                        {
                            remove: campaignResourceName,
                        },
                    ],
                    validateOnly,
                }),
            },
        );

        const data: any = await response.json().catch(() => ({}));

        if (!response.ok) {
            console.error(
                "Google Ads campaign removal error:",
                JSON.stringify(data, null, 2),
            );

            throw new Error(
                data?.error?.message ||
                data?.message ||
                "Google Ads campaign removal failed.",
            );
        }

        return {
            message: validateOnly
                ? "Campaign removal validation successful. Campaign was not removed."
                : "Google Ads campaign removed successfully.",
            validateOnly,
            customerId: normalizedCustomerId,
            campaignId: normalizedCampaignId,
            campaignResourceName,
            googleResponse: data,
        };
    } catch (error) {
        console.error("Google Ads campaign removal failed:", error);

        throw new Error(
            error instanceof Error
                ? error.message
                : "Failed to remove Google Ads campaign.",
        );
    }
};