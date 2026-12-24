import { Router, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";
import AdAccountModel from "../models/ad-account.model.js";
import { getGoogleAdsCreationContext } from "../googleadsAPI/services/campaign-creation.js";
import { getMetaAdsCreationContext } from "../metaadsAPI/services/campaign-creation.js";
import { generateCampaignInsightNarrative } from "../campaign-insights/campaign-insights.ai.js";
import { buildCampaignInsightMetrics } from "../campaign-insights/campaign-insights.metrics.js";
import { buildCampaignHierarchyAnalysis } from "../campaign-insights/campaign-insights.hierarchy.js";
import { analyzeCampaignPerformance, type CampaignInsightProvider, type CampaignInsightSnapshot } from "../campaign-insights/campaign-insights.analysis.js";

const router = Router();
type JsonRecord = Record<string, unknown>;
type DateRange = { since: string; until: string };

class CampaignInsightsRouteError extends Error {
  constructor(message: string, public statusCode = 400, public details?: unknown) {
    super(message);
    this.name = "CampaignInsightsRouteError";
  }
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}
function stringValue(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const result = String(value).trim();
  return result || null;
}
function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function dateInTimezone(timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
function getRequestedRange(req: Request): DateRange {
  const body = asRecord(req.body);
  const since = req.query.since ?? body.since;
  const until = req.query.until ?? body.until;
  if (!validDate(since) || !validDate(until) || since > until) {
    throw new CampaignInsightsRouteError("Provide valid since and until dates in YYYY-MM-DD format; since must not be after until.");
  }
  const days = Math.round((Date.parse(`${until}T00:00:00Z`) - Date.parse(`${since}T00:00:00Z`)) / 86_400_000) + 1;
  if (days > 92) throw new CampaignInsightsRouteError("Campaign insight reporting supports a maximum date range of 92 days.");
  return { since, until };
}
function previousRange(range: DateRange): DateRange {
  const start = new Date(`${range.since}T00:00:00.000Z`);
  const end = new Date(`${range.until}T00:00:00.000Z`);
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  const previousEnd = new Date(start);
  previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);
  const previousStart = new Date(previousEnd);
  previousStart.setUTCDate(previousStart.getUTCDate() - (days - 1));
  return { since: previousStart.toISOString().slice(0, 10), until: previousEnd.toISOString().slice(0, 10) };
}
function requireUser(req: Request, res: Response): string | null {
  const auth = getAuth(req);
  if (!auth.isAuthenticated || !auth.userId) {
    res.status(401).json({ success: false, message: "Authentication required." });
    return null;
  }
  return auth.userId;
}
async function getSelectedAccount(userId: string, provider: CampaignInsightProvider) {
  const account = await AdAccountModel.findOne({
    userId, provider, isSelected: true, status: "active",
  }).select("externalAccountId name currency timezone").lean().exec();
  if (!account?.externalAccountId) {
    throw new CampaignInsightsRouteError(`Select an active ${provider === "googleAds" ? "Google Ads" : "Meta Ads"} account first.`, 409);
  }
  return account;
}
async function fetchGoogleRows(
  context: Awaited<ReturnType<typeof getGoogleAdsCreationContext>>,
  campaignId: string,
  range: DateRange,
): Promise<{ rows: JsonRecord[]; campaign: JsonRecord | null; currency: string | null; timezone: string | null; partial: boolean }> {
  const query = [
    "SELECT customer.currency_code, customer.time_zone, campaign.id, campaign.name, campaign.advertising_channel_type,",
    "segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value",
    "FROM campaign",
    `WHERE campaign.id = ${campaignId} AND segments.date BETWEEN '${range.since}' AND '${range.until}' AND campaign.status != 'REMOVED'`,
    "ORDER BY segments.date ASC",
  ].join(" ");
  const rows: JsonRecord[] = [];
  let pageToken: string | undefined;
  let pages = 0;
  let campaign: JsonRecord | null = null;
  let currency: string | null = null;
  let timezone: string | null = null;
  do {
    const response = await fetch(
      `https://googleads.googleapis.com/${context.apiVersion}/customers/${context.customerId}/googleAds:search`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${context.accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ query, ...(pageToken ? { pageToken } : {}) }),
        signal: AbortSignal.timeout(30_000),
      },
    );
    const payload = asRecord(await response.json().catch(() => ({})));
    if (!response.ok) throw new CampaignInsightsRouteError(stringValue(asRecord(payload.error).message) ?? "Google Ads reporting request failed.", response.status >= 400 && response.status < 500 ? response.status : 502, payload);
    const pageRows = Array.isArray(payload.results) ? payload.results.map(asRecord) : [];
    for (const row of pageRows) {
      rows.push(row);
      const customer = asRecord(row.customer);
      const campaignRow = asRecord(row.campaign);
      campaign ??= Object.keys(campaignRow).length ? campaignRow : null;
      currency ??= stringValue(customer.currencyCode);
      timezone ??= stringValue(customer.timeZone);
    }
    pageToken = stringValue(payload.nextPageToken) ?? undefined;
    pages += 1;
  } while (pageToken && pages < 5);

  // A campaign with no delivery in the requested window may have no Insights
  // rows. Resolve its identity separately so the report can show unavailable
  // metrics instead of incorrectly treating the campaign as missing.
  if (!campaign) {
    const metadataQuery = [
      "SELECT customer.currency_code, customer.time_zone, campaign.id, campaign.name, campaign.advertising_channel_type",
      "FROM campaign",
      `WHERE campaign.id = ${campaignId} AND campaign.status != 'REMOVED'`,
      "LIMIT 1",
    ].join(" ");
    const metadataResponse = await fetch(
      `https://googleads.googleapis.com/${context.apiVersion}/customers/${context.customerId}/googleAds:search`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${context.accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ query: metadataQuery }),
        signal: AbortSignal.timeout(30_000),
      },
    );
    const metadataPayload = asRecord(await metadataResponse.json().catch(() => ({})));
    if (!metadataResponse.ok) {
      throw new CampaignInsightsRouteError(
        stringValue(asRecord(metadataPayload.error).message) ?? "Google Ads campaign identity could not be verified.",
        metadataResponse.status >= 400 && metadataResponse.status < 500 ? metadataResponse.status : 502,
        metadataPayload,
      );
    }
    const metadataRow = Array.isArray(metadataPayload.results)
      ? asRecord(metadataPayload.results[0])
      : {};
    const customer = asRecord(metadataRow.customer);
    campaign = asRecord(metadataRow.campaign);
    currency ??= stringValue(customer.currencyCode);
    timezone ??= stringValue(customer.timeZone);
  }
  return { rows, campaign, currency, timezone, partial: Boolean(pageToken) };
}
async function fetchMetaRows(
  context: Awaited<ReturnType<typeof getMetaAdsCreationContext>>,
  campaignId: string,
  range: DateRange,
): Promise<{ rows: JsonRecord[]; campaign: JsonRecord; aggregate: JsonRecord | null; aggregateError: string | null; partial: boolean }> {
  const campaignUrl = new URL(`https://graph.facebook.com/${context.apiVersion}/${campaignId}`);
  campaignUrl.searchParams.set("fields", "id,name,objective,account_id");
  const campaignResponse = await fetch(campaignUrl, {
    headers: { Authorization: `Bearer ${context.accessToken}`, Accept: "application/json" },
    signal: AbortSignal.timeout(30_000),
  });
  const campaignPayload = asRecord(await campaignResponse.json().catch(() => ({})));
  if (!campaignResponse.ok || campaignPayload.error) {
    throw new CampaignInsightsRouteError(stringValue(asRecord(campaignPayload.error).message) ?? "Meta campaign could not be verified.", campaignResponse.status >= 400 && campaignResponse.status < 500 ? campaignResponse.status : 502, campaignPayload);
  }
  const campaignAccountId = stringValue(campaignPayload.account_id);
  if (campaignAccountId && campaignAccountId.replace(/^act_/, "") !== context.adAccountId.replace(/^act_/, "")) {
    throw new CampaignInsightsRouteError("This campaign does not belong to the currently selected Meta Ads account.", 404);
  }

  const rows: JsonRecord[] = [];
  let after: string | undefined;
  let pages = 0;
  do {
    const url = new URL(`https://graph.facebook.com/${context.apiVersion}/${campaignId}/insights`);
    url.searchParams.set("fields", "campaign_id,campaign_name,spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,actions,action_values,date_start,date_stop");
    url.searchParams.set("time_range", JSON.stringify({ since: range.since, until: range.until }));
    url.searchParams.set("time_increment", "1");
    url.searchParams.set("use_account_attribution_setting", "true");
    url.searchParams.set("action_report_time", "conversion");
    url.searchParams.set("limit", "100");
    if (after) url.searchParams.set("after", after);
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${context.accessToken}`, Accept: "application/json" },
      signal: AbortSignal.timeout(30_000),
    });
    const payload = asRecord(await response.json().catch(() => ({})));
    if (!response.ok || payload.error) {
      throw new CampaignInsightsRouteError(stringValue(asRecord(payload.error).message) ?? "Meta campaign Insights request failed.", response.status >= 400 && response.status < 500 ? response.status : 502, payload);
    }
    if (Array.isArray(payload.data)) rows.push(...payload.data.map(asRecord));
    const paging = asRecord(payload.paging);
    const cursors = asRecord(paging.cursors);
    after = stringValue(paging.next) ? stringValue(cursors.after) ?? undefined : undefined;
    pages += 1;
    if (stringValue(paging.next) && !after) return { rows, campaign: campaignPayload, aggregate: null, aggregateError: "Meta Insights pagination did not return a continuation cursor.", partial: true };
  } while (after && pages < 5);

  let aggregate: JsonRecord | null = null;
  let aggregateError: string | null = null;
  try {
    const aggregateUrl = new URL(`https://graph.facebook.com/${context.apiVersion}/${campaignId}/insights`);
    aggregateUrl.searchParams.set("fields", "campaign_id,campaign_name,spend,impressions,reach,frequency,clicks,inline_link_clicks,actions,action_values");
    aggregateUrl.searchParams.set("time_range", JSON.stringify({ since: range.since, until: range.until }));
    aggregateUrl.searchParams.set("use_account_attribution_setting", "true");
    aggregateUrl.searchParams.set("action_report_time", "conversion");
    aggregateUrl.searchParams.set("limit", "1");
    const aggregateResponse = await fetch(aggregateUrl, {
      headers: { Authorization: `Bearer ${context.accessToken}`, Accept: "application/json" },
      signal: AbortSignal.timeout(30_000),
    });
    const aggregatePayload = asRecord(await aggregateResponse.json().catch(() => ({})));
    if (!aggregateResponse.ok || aggregatePayload.error) {
      throw new Error(stringValue(asRecord(aggregatePayload.error).message) ?? "Meta period aggregate could not be loaded.");
    }
    aggregate = Array.isArray(aggregatePayload.data) ? asRecord(aggregatePayload.data[0]) : null;
  } catch (error) {
    aggregateError = error instanceof Error ? error.message : "Meta period aggregate could not be loaded.";
  }
  return { rows, campaign: campaignPayload, aggregate, aggregateError, partial: Boolean(after) || Boolean(aggregateError) };
}
async function loadSnapshot(
  userId: string,
  provider: CampaignInsightProvider,
  campaignId: string,
  account: Awaited<ReturnType<typeof getSelectedAccount>>,
  range: DateRange,
): Promise<CampaignInsightSnapshot> {
  const fetchedAt = new Date().toISOString();
  let rows: JsonRecord[] = [];
  let campaign: JsonRecord = {};
  let currency = stringValue(account.currency);
  let timezone = stringValue(account.timezone);
  let partial = false;
  let aggregate: JsonRecord | null = null;
  let aggregateError: string | null = null;
  let attributionSetting: string | null = null;
  let source: CampaignInsightSnapshot["period"]["source"] = {
    endpoint: "",
    metricLevel: "campaign",
    apiVersion: "",
    attributionReportTime: null,
  };
  const limitations: string[] = [];

  if (provider === "googleAds") {
    const context = await getGoogleAdsCreationContext(userId, account.externalAccountId);
    source = {
      endpoint: "Google Ads API GoogleAdsService.Search",
      metricLevel: "campaign",
      apiVersion: context.apiVersion,
      attributionReportTime: null,
    };
    const result = await fetchGoogleRows(context, campaignId, range);
    rows = result.rows;
    campaign = result.campaign ?? {};
    currency = result.currency ?? currency;
    timezone = result.timezone ?? timezone;
    partial = result.partial;
    limitations.push("Google Ads conversion attribution can vary by conversion action; action-level attribution settings are not resolved in this campaign report.");
  } else {
    const context = await getMetaAdsCreationContext(userId, account.externalAccountId);
    source = {
      endpoint: "Meta Marketing API campaign Insights",
      metricLevel: "campaign",
      apiVersion: context.apiVersion,
      attributionReportTime: "conversion",
    };
    const result = await fetchMetaRows(context, campaignId, range);
    rows = result.rows;
    campaign = result.campaign;
    aggregate = result.aggregate;
    aggregateError = result.aggregateError;
    partial = result.partial;
    attributionSetting = "account_attribution_setting";
    limitations.push("Meta Insights uses the account attribution setting and conversion report time; the exact configured attribution window is not returned in this report.");
    if (aggregateError) limitations.push(`Meta period-level reach/frequency aggregate was unavailable: ${aggregateError}`);
  }

  if (!Object.keys(campaign).length) {
    throw new CampaignInsightsRouteError("Campaign was not found in the currently selected advertising account.", 404);
  }
  if (timezone) {
    try {
      const accountToday = dateInTimezone(timezone);
      if (range.until >= accountToday) {
        partial = true;
        limitations.push("The reporting period includes the current account-local day. Provider metrics may still be updating, so findings are provisional.");
      }
    } catch {
      limitations.push("The account timezone could not be interpreted; current-day reporting completeness is unknown.");
    }
  } else {
    limitations.push("The account timezone is unavailable; current-day reporting completeness cannot be assessed.");
  }
  limitations.push("Provider-attributed conversion metrics can be delayed and may be updated after the reporting period ends.");
  const campaignName = stringValue(campaign.name ?? campaign.campaign_name) ?? `Campaign ${campaignId}`;
  return {
    provider,
    accountId: account.externalAccountId,
    campaignId,
    campaignName,
    objective: stringValue(campaign.objective ?? campaign.advertisingChannelType),
    metrics: buildCampaignInsightMetrics(rows, provider, aggregate),
    period: {
      ...range,
      timezone,
      currency,
      attributionSetting,
      source,
      freshness: partial ? "partial" : "fresh",
      fetchedAt,
    },
    partial,
    limitations: [
      ...limitations,
      ...(rows.length === 0 ? ["The provider returned no daily insight rows for this campaign and period; metrics are unavailable rather than assumed to be zero."] : []),
      ...(partial ? ["Provider pagination was truncated at the reporting page limit."] : []),
    ],
  };
}

async function fetchGoogleEntityRows(
  context: Awaited<ReturnType<typeof getGoogleAdsCreationContext>>,
  campaignId: string,
  range: DateRange,
  level: "adSet" | "ad" | "assetGroup",
): Promise<{ rows: JsonRecord[]; partial: boolean }> {
  const resource = level === "assetGroup" ? "asset_group" : level === "adSet" ? "ad_group" : "ad_group_ad";
  const entityFields = level === "assetGroup"
    ? "asset_group.id, asset_group.name, asset_group.status"
    : level === "adSet"
      ? "ad_group.id, ad_group.name, ad_group.status"
      : "ad_group.id, ad_group.name, ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group_ad.status";
  const statusFilter = level === "assetGroup"
    ? "asset_group.status != 'REMOVED'"
    : level === "adSet"
      ? "ad_group.status != 'REMOVED'"
      : "ad_group.status != 'REMOVED' AND ad_group_ad.status != 'REMOVED'";
  const query = [
    "SELECT campaign.id, " + entityFields + ", segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value",
    "FROM " + resource,
    "WHERE campaign.id = " + campaignId + " AND segments.date BETWEEN '" + range.since + "' AND '" + range.until + "' AND " + statusFilter,
    "ORDER BY metrics.impressions DESC",
  ].join(" ");
  const rows: JsonRecord[] = [];
  let pageToken: string | undefined;
  let pages = 0;
  do {
    const response = await fetch(
      "https://googleads.googleapis.com/" + context.apiVersion + "/customers/" + context.customerId + "/googleAds:search",
      {
        method: "POST",
        headers: { Authorization: "Bearer " + context.accessToken, "Content-Type": "application/json" },
        body: JSON.stringify({ query, ...(pageToken ? { pageToken } : {}) }),
        signal: AbortSignal.timeout(30_000),
      },
    );
    const payload = asRecord(await response.json().catch(() => ({})));
    if (!response.ok) {
      throw new Error(stringValue(asRecord(payload.error).message) ?? "Google Ads " + level + " performance request failed.");
    }
    if (Array.isArray(payload.results)) rows.push(...payload.results.map(asRecord));
    pageToken = stringValue(payload.nextPageToken) ?? undefined;
    pages += 1;
  } while (pageToken && pages < 5);
  return { rows, partial: Boolean(pageToken) };
}

async function fetchMetaEntityRows(
  context: Awaited<ReturnType<typeof getMetaAdsCreationContext>>,
  campaignId: string,
  range: DateRange,
  level: "adSet" | "ad",
): Promise<{ rows: JsonRecord[]; partial: boolean }> {
  const fields = level === "adSet"
    ? "campaign_id,adset_id,adset_name,spend,impressions,reach,frequency,clicks,inline_link_clicks,actions,action_values"
    : "campaign_id,adset_id,adset_name,ad_id,ad_name,spend,impressions,reach,frequency,clicks,inline_link_clicks,actions,action_values";
  const rows: JsonRecord[] = [];
  let after: string | undefined;
  let pages = 0;
  do {
    const url = new URL("https://graph.facebook.com/" + context.apiVersion + "/" + campaignId + "/insights");
    url.searchParams.set("level", level === "adSet" ? "adset" : "ad");
    url.searchParams.set("fields", fields);
    url.searchParams.set("time_range", JSON.stringify({ since: range.since, until: range.until }));
    url.searchParams.set("use_account_attribution_setting", "true");
    url.searchParams.set("action_report_time", "conversion");
    url.searchParams.set("limit", "200");
    if (after) url.searchParams.set("after", after);
    const response = await fetch(url, {
      headers: { Authorization: "Bearer " + context.accessToken, Accept: "application/json" },
      signal: AbortSignal.timeout(30_000),
    });
    const payload = asRecord(await response.json().catch(() => ({})));
    if (!response.ok || payload.error) {
      throw new Error(stringValue(asRecord(payload.error).message) ?? "Meta " + level + " performance request failed.");
    }
    if (Array.isArray(payload.data)) rows.push(...payload.data.map(asRecord));
    const paging = asRecord(payload.paging);
    const cursors = asRecord(paging.cursors);
    after = stringValue(paging.next) ? stringValue(cursors.after) ?? undefined : undefined;
    if (stringValue(paging.next) && !after) {
      return { rows, partial: true };
    }
    pages += 1;
  } while (after && pages < 5);
  return { rows, partial: Boolean(after) };
}

async function loadHierarchyRows(
  userId: string,
  provider: CampaignInsightProvider,
  campaignId: string,
  account: Awaited<ReturnType<typeof getSelectedAccount>>,
  range: DateRange,
  objective: string | null,
): Promise<{
  adSets: JsonRecord[];
  ads: JsonRecord[];
  assetGroups: JsonRecord[];
  assetGroupPartial: boolean;
  partial: boolean;
  limitations: string[];
}> {
  const limitations: string[] = [];
  let adSets: JsonRecord[] = [];
  let ads: JsonRecord[] = [];
  let assetGroups: JsonRecord[] = [];
  let assetGroupPartial = false;
  let partial = false;
  if (provider === "googleAds") {
    const context = await getGoogleAdsCreationContext(userId, account.externalAccountId);
    const includeAssetGroups = /PERFORMANCE_MAX/.test((objective ?? "").toUpperCase());
    const [adSetResult, adResult, assetGroupResult] = await Promise.allSettled([
      fetchGoogleEntityRows(context, campaignId, range, "adSet"),
      fetchGoogleEntityRows(context, campaignId, range, "ad"),
      includeAssetGroups
        ? fetchGoogleEntityRows(context, campaignId, range, "assetGroup")
        : Promise.resolve({ rows: [] as JsonRecord[], partial: false }),
    ]);
    if (adSetResult.status === "fulfilled") {
      adSets = adSetResult.value.rows;
      partial ||= adSetResult.value.partial;
    } else {
      partial = true;
      limitations.push("Google Ads ad-group data is unavailable: " + (adSetResult.reason instanceof Error ? adSetResult.reason.message : "provider request failed."));
    }
    if (adResult.status === "fulfilled") {
      ads = adResult.value.rows;
      partial ||= adResult.value.partial;
    } else {
      partial = true;
      limitations.push("Google Ads individual-ad data is unavailable: " + (adResult.reason instanceof Error ? adResult.reason.message : "provider request failed."));
    }
    if (assetGroupResult.status === "fulfilled") {
      assetGroups = assetGroupResult.value.rows;
      assetGroupPartial = assetGroupResult.value.partial;
    } else {
      assetGroupPartial = true;
      limitations.push("Google Ads asset-group data is unavailable: " + (assetGroupResult.reason instanceof Error ? assetGroupResult.reason.message : "provider request failed."));
    }
  } else {
    const context = await getMetaAdsCreationContext(userId, account.externalAccountId);
    const [adSetResult, adResult] = await Promise.allSettled([
      fetchMetaEntityRows(context, campaignId, range, "adSet"),
      fetchMetaEntityRows(context, campaignId, range, "ad"),
    ]);
    if (adSetResult.status === "fulfilled") {
      adSets = adSetResult.value.rows;
      partial ||= adSetResult.value.partial;
    } else {
      partial = true;
      limitations.push("Meta ad-set data is unavailable: " + (adSetResult.reason instanceof Error ? adSetResult.reason.message : "provider request failed."));
    }
    if (adResult.status === "fulfilled") {
      ads = adResult.value.rows;
      partial ||= adResult.value.partial;
    } else {
      partial = true;
      limitations.push("Meta individual-ad data is unavailable: " + (adResult.reason instanceof Error ? adResult.reason.message : "provider request failed."));
    }
  }
  return { adSets, ads, assetGroups, assetGroupPartial, partial, limitations };
}

async function buildReport(userId: string, provider: CampaignInsightProvider, campaignId: string, range: DateRange) {
  const account = await getSelectedAccount(userId, provider);
  const prior = previousRange(range);
  const [current, previous] = await Promise.all([
    loadSnapshot(userId, provider, campaignId, account, range),
    loadSnapshot(userId, provider, campaignId, account, prior),
  ]);
  const [currentHierarchy, previousHierarchy] = await Promise.all([
    loadHierarchyRows(userId, provider, campaignId, account, range, current.objective),
    loadHierarchyRows(userId, provider, campaignId, account, prior, current.objective),
  ]);
  const analysis = analyzeCampaignPerformance(current, previous);
  const hierarchy = buildCampaignHierarchyAnalysis({
    provider,
    objective: current.objective,
    campaignMetrics: current.metrics,
    currentAdSetRows: currentHierarchy.adSets,
    previousAdSetRows: previousHierarchy.adSets,
    currentAdRows: currentHierarchy.ads,
    previousAdRows: previousHierarchy.ads,
    currentAssetGroupRows: currentHierarchy.assetGroups,
    previousAssetGroupRows: previousHierarchy.assetGroups,
    currentPartial: current.partial || currentHierarchy.partial || (provider === "googleAds" && /PERFORMANCE_MAX/.test((current.objective ?? "").toUpperCase()) && currentHierarchy.assetGroupPartial),
    previousPartial: previous.partial || previousHierarchy.partial || (provider === "googleAds" && /PERFORMANCE_MAX/.test((previous.objective ?? "").toUpperCase()) && previousHierarchy.assetGroupPartial),
    limitations: [...currentHierarchy.limitations, ...previousHierarchy.limitations],
  });
  const hierarchyPartial = currentHierarchy.partial
    || previousHierarchy.partial
    || (provider === "googleAds" && /PERFORMANCE_MAX/.test((current.objective ?? "").toUpperCase()) && currentHierarchy.assetGroupPartial)
    || (provider === "googleAds" && /PERFORMANCE_MAX/.test((previous.objective ?? "").toUpperCase()) && previousHierarchy.assetGroupPartial);
  return {
    ...analysis,
    coverage: {
      complete: analysis.coverage.complete && !hierarchyPartial,
      reasons: analysis.coverage.reasons,
    },
    hierarchy,
  };
}

function parseProvider(value: string): CampaignInsightProvider {
  if (value === "googleAds" || value === "metaAds") return value;
  throw new CampaignInsightsRouteError("provider must be googleAds or metaAds.");
}
function parseCampaignId(value: string, provider: CampaignInsightProvider): string {
  const id = value.trim();
  if (/^\d+$/.test(id)) return id;
  if (provider === "googleAds") {
    const resourceMatch = id.match(/(?:^|\/)campaigns\/(\d+)$/);
    if (resourceMatch?.[1]) return resourceMatch[1];
  }
  throw new CampaignInsightsRouteError("A valid numeric provider campaign ID or Google campaign resource name is required.");
}

router.get("/:provider/:campaignId/report", async (req: Request, res: Response) => {
  const userId = requireUser(req, res);
  if (!userId) return;
  try {
    const provider = parseProvider(String(req.params.provider));
    const campaignId = parseCampaignId(String(req.params.campaignId), provider);
    const range = getRequestedRange(req);
    const analysis = await buildReport(userId, provider, campaignId, range);
    return res.status(200).json({ success: true, analysis });
  } catch (error) {
    const statusCode = error instanceof CampaignInsightsRouteError ? error.statusCode : 502;
    return res.status(statusCode).json({
      success: false,
      message: error instanceof Error ? error.message : "Campaign performance report could not be loaded.",
      ...(error instanceof CampaignInsightsRouteError && error.details !== undefined ? { details: error.details } : {}),
    });
  }
});

router.post("/:provider/:campaignId/analyze", async (req: Request, res: Response) => {
  const userId = requireUser(req, res);
  if (!userId) return;
  try {
    const provider = parseProvider(String(req.params.provider));
    const campaignId = parseCampaignId(String(req.params.campaignId), provider);
    const range = getRequestedRange(req);
    const analysis = await buildReport(userId, provider, campaignId, range);
    const narrative = await generateCampaignInsightNarrative(analysis, {
      userId,
      requestId: stringValue(req.header("x-request-id")) ?? undefined,
    });
    return res.status(200).json({ success: true, analysis, narrative });
  } catch (error) {
    const statusCode = error instanceof CampaignInsightsRouteError
      ? error.statusCode
      : (error && typeof error === "object" && "statusCode" in error && typeof error.statusCode === "number" ? error.statusCode : 502);
    return res.status(statusCode).json({
      success: false,
      message: error instanceof Error ? error.message : "AI campaign analysis could not be generated.",
    });
  }
});

export default router;
