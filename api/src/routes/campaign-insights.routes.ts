import { Router, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";
import AdAccountModel from "../models/ad-account.model.js";
import { getGoogleAdsCreationContext } from "../googleadsAPI/services/campaign-creation.js";
import { getMetaAdsCreationContext } from "../metaadsAPI/services/campaign-creation.js";
import { generateCampaignInsightNarrative } from "../campaign-insights/campaign-insights.ai.js";
import { buildCampaignInsightMetrics } from "../campaign-insights/campaign-insights.metrics.js";
import { buildCampaignHierarchyAnalysis } from "../campaign-insights/campaign-insights.hierarchy.js";
import { buildCampaignInsightSegmentAnalysis, type CampaignInsightSegmentCategory, type CampaignInsightSegmentSource } from "../campaign-insights/campaign-insights.segments.js";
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
function getRequestedRange(req: Request, accountTimezone: string | null): DateRange {
  const body = asRecord(req.body);
  const rangeKey = stringValue(req.query.range ?? body.range);
  let since = req.query.since ?? body.since;
  let until = req.query.until ?? body.until;
  if (rangeKey && rangeKey !== "custom") {
    const timezone = accountTimezone || "UTC";
    let today: string;
    try {
      today = dateInTimezone(timezone);
    } catch {
      today = new Date().toISOString().slice(0, 10);
    }
    const todayDate = new Date(today + "T00:00:00.000Z");
    const yesterdayDate = new Date(todayDate);
    yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
    const asDate = (date: Date) => date.toISOString().slice(0, 10);
    if (rangeKey === "today") {
      since = today;
      until = today;
    } else if (rangeKey === "yesterday") {
      since = asDate(yesterdayDate);
      until = asDate(yesterdayDate);
    } else if (rangeKey === "7d" || rangeKey === "14d" || rangeKey === "30d" || rangeKey === "90d") {
      const days = Number(rangeKey.slice(0, -1));
      const start = new Date(yesterdayDate);
      start.setUTCDate(start.getUTCDate() - (days - 1));
      since = asDate(start);
      until = asDate(yesterdayDate);
    } else if (rangeKey === "thisMonth") {
      since = today.slice(0, 8) + "01";
      until = asDate(yesterdayDate) < since ? today : asDate(yesterdayDate);
    } else if (rangeKey === "lastMonth") {
      const monthStart = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth() - 1, 1));
      const monthEnd = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth(), 0));
      since = asDate(monthStart);
      until = asDate(monthEnd);
    } else {
      throw new CampaignInsightsRouteError("Unsupported reporting period.");
    }
  }
  if (!validDate(since) || !validDate(until) || since > until) {
    throw new CampaignInsightsRouteError("Provide valid since and until dates in YYYY-MM-DD format; since must not be after until.");
  }
  const days = Math.round((Date.parse(String(until) + "T00:00:00Z") - Date.parse(String(since) + "T00:00:00Z")) / 86_400_000) + 1;
  if (days > 92) throw new CampaignInsightsRouteError("Campaign insight reporting supports a maximum date range of 92 days.");
  return { since: String(since), until: String(until) };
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

type SegmentSourceMap = Record<CampaignInsightSegmentCategory, CampaignInsightSegmentSource[]>;

function emptySegmentSources(): SegmentSourceMap {
  return { placement: [], audience: [], device: [], keyword: [] };
}

function readSegmentPath(value: unknown, path: string[]): string | null {
  let current: unknown = value;
  for (const key of path) current = asRecord(current)[key];
  return stringValue(current);
}

async function fetchGoogleInsightQuery(
  context: Awaited<ReturnType<typeof getGoogleAdsCreationContext>>,
  query: string,
): Promise<{ rows: JsonRecord[]; partial: boolean }> {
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
    if (!response.ok || payload.error) {
      throw new Error(stringValue(asRecord(payload.error).message) ?? "Google Ads segment report request failed.");
    }
    if (Array.isArray(payload.results)) rows.push(...payload.results.map(asRecord));
    pageToken = stringValue(payload.nextPageToken) ?? undefined;
    pages += 1;
  } while (pageToken && pages < 5);
  return { rows, partial: Boolean(pageToken) };
}

async function fetchMetaInsightBreakdown(
  context: Awaited<ReturnType<typeof getMetaAdsCreationContext>>,
  campaignId: string,
  range: DateRange,
  breakdowns: string,
): Promise<{ rows: JsonRecord[]; partial: boolean }> {
  const rows: JsonRecord[] = [];
  let after: string | undefined;
  let pages = 0;
  do {
    const url = new URL("https://graph.facebook.com/" + context.apiVersion + "/" + campaignId + "/insights");
    url.searchParams.set("level", "campaign");
    url.searchParams.set("fields", "campaign_id,spend,impressions,clicks,inline_link_clicks,ctr,actions,action_values,date_start,date_stop");
    url.searchParams.set("breakdowns", breakdowns);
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
      throw new Error(stringValue(asRecord(payload.error).message) ?? "Meta segment Insights request failed.");
    }
    if (Array.isArray(payload.data)) rows.push(...payload.data.map(asRecord));
    const paging = asRecord(payload.paging);
    const cursors = asRecord(paging.cursors);
    after = stringValue(paging.next) ? stringValue(cursors.after) ?? undefined : undefined;
    if (stringValue(paging.next) && !after) return { rows, partial: true };
    pages += 1;
  } while (after && pages < 5);
  return { rows, partial: Boolean(after) };
}

async function googleSegmentSource(
  context: Awaited<ReturnType<typeof getGoogleAdsCreationContext>>,
  category: CampaignInsightSegmentCategory,
  dimension: string,
  query: string,
  labeler: (row: JsonRecord) => { key: string; label: string } | null,
): Promise<CampaignInsightSegmentSource> {
  try {
    const result = await fetchGoogleInsightQuery(context, query);
    return {
      dimension,
      endpoint: "Google Ads API GoogleAdsService.Search",
      status: "available",
      rows: result.rows.map((row) => {
        const identity = labeler(row);
        return identity ? { ...identity, row } : null;
      }).filter((row): row is { key: string; label: string; row: JsonRecord } => Boolean(row)),
      partial: result.partial,
      limitation: result.partial ? "Google Ads pagination reached the five-page report safety limit." : undefined,
    };
  } catch (error) {
    return {
      dimension,
      endpoint: "Google Ads API GoogleAdsService.Search",
      status: "error",
      rows: [],
      limitation: category + " breakdown could not be loaded: " + (error instanceof Error ? error.message : "provider request failed."),
    };
  }
}

async function metaSegmentSource(
  context: Awaited<ReturnType<typeof getMetaAdsCreationContext>>,
  campaignId: string,
  range: DateRange,
  category: CampaignInsightSegmentCategory,
  dimension: string,
  breakdowns: string,
  labeler: (row: JsonRecord) => { key: string; label: string } | null,
): Promise<CampaignInsightSegmentSource> {
  try {
    const result = await fetchMetaInsightBreakdown(context, campaignId, range, breakdowns);
    return {
      dimension,
      endpoint: "Meta Marketing API campaign Insights",
      status: "available",
      rows: result.rows.map((row) => {
        const identity = labeler(row);
        return identity ? { ...identity, row } : null;
      }).filter((row): row is { key: string; label: string; row: JsonRecord } => Boolean(row)),
      partial: result.partial,
      limitation: result.partial ? "Meta Insights pagination reached the five-page report safety limit." : undefined,
    };
  } catch (error) {
    return {
      dimension,
      endpoint: "Meta Marketing API campaign Insights",
      status: "error",
      rows: [],
      limitation: category + " breakdown could not be loaded: " + (error instanceof Error ? error.message : "provider request failed."),
    };
  }
}

async function loadSegmentSources(
  userId: string,
  provider: CampaignInsightProvider,
  campaignId: string,
  account: Awaited<ReturnType<typeof getSelectedAccount>>,
  range: DateRange,
  objective: string | null,
): Promise<SegmentSourceMap> {
  const sources = emptySegmentSources();
  const metricFields = "metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value";
  const dateFilter = "campaign.id = " + campaignId + " AND segments.date BETWEEN '" + range.since + "' AND '" + range.until + "'";
  if (provider === "googleAds") {
    let context: Awaited<ReturnType<typeof getGoogleAdsCreationContext>>;
    try {
      context = await getGoogleAdsCreationContext(userId, account.externalAccountId);
    } catch (error) {
      const message = "Google Ads segment reports unavailable: " + (error instanceof Error ? error.message : "account authorization failed.");
      for (const category of ["placement", "audience", "device", "keyword"] as CampaignInsightSegmentCategory[]) {
        sources[category].push({ dimension: category, endpoint: "Google Ads API", status: "error", rows: [], limitation: message });
      }
      return sources;
    }

    const channel = (objective ?? "").toUpperCase();
    const deviceQuery = [
      "SELECT segments.device, " + metricFields,
      "FROM campaign",
      "WHERE " + dateFilter,
      "ORDER BY metrics.impressions DESC",
    ].join(" ");
    const ageQuery = [
      "SELECT segments.age_range, " + metricFields,
      "FROM campaign",
      "WHERE " + dateFilter,
      "ORDER BY metrics.impressions DESC",
    ].join(" ");
    const genderQuery = [
      "SELECT segments.gender, " + metricFields,
      "FROM campaign",
      "WHERE " + dateFilter,
      "ORDER BY metrics.impressions DESC",
    ].join(" ");
    const keywordQuery = [
      "SELECT ad_group.id, ad_group.name, ad_group_criterion.criterion_id, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, " + metricFields,
      "FROM keyword_view",
      "WHERE " + dateFilter + " AND ad_group_criterion.status != 'REMOVED'",
      "ORDER BY metrics.impressions DESC",
    ].join(" ");
    const placementQuery = /SEARCH/.test(channel)
      ? [
        "SELECT segments.ad_network_type, " + metricFields,
        "FROM campaign",
        "WHERE " + dateFilter,
        "ORDER BY metrics.impressions DESC",
      ].join(" ")
      : [
        "SELECT ad_group.id, ad_group.name, group_placement_view.display_name, group_placement_view.target_url, group_placement_view.placement_type, " + metricFields,
        "FROM group_placement_view",
        "WHERE " + dateFilter,
        "ORDER BY metrics.impressions DESC",
      ].join(" ");

    const tasks: Array<Promise<CampaignInsightSegmentSource>> = [
      googleSegmentSource(context, "device", "device", deviceQuery, (row) => {
        const value = readSegmentPath(row, ["segments", "device"]);
        return value ? { key: value, label: value.replace(/_/g, " ").toLowerCase() } : null;
      }),
      googleSegmentSource(context, "audience", "age", ageQuery, (row) => {
        const value = readSegmentPath(row, ["segments", "ageRange"]);
        return value ? { key: value, label: value.replace(/_/g, " ").toLowerCase() } : null;
      }),
      googleSegmentSource(context, "audience", "gender", genderQuery, (row) => {
        const value = readSegmentPath(row, ["segments", "gender"]);
        return value ? { key: value, label: value.replace(/_/g, " ").toLowerCase() } : null;
      }),
    ];

    if (/SEARCH/.test(channel)) {
      tasks.push(googleSegmentSource(context, "keyword", "keyword", keywordQuery, (row) => {
        const value = readSegmentPath(row, ["adGroupCriterion", "keyword", "text"]);
        const matchType = readSegmentPath(row, ["adGroupCriterion", "keyword", "matchType"]);
        return value ? { key: value + "|" + (matchType ?? ""), label: value + (matchType ? " (" + matchType.replace(/_/g, " ").toLowerCase() + ")" : "") } : null;
      }));
    } else {
      sources.keyword.push({
        dimension: "keyword",
        endpoint: "Google Ads keyword_view",
        status: "unsupported",
        rows: [],
        limitation: "Google targeted-keyword performance is only requested for Search campaigns in this report. Display and Performance Max keyword-like signals are not inferred; search-term mining is a separate PRA-58 scope.",
      });
    }

    if (/SEARCH/.test(channel)) {
      sources.placement.push(await googleSegmentSource(context, "placement", "network", placementQuery, (row) => {
        const value = readSegmentPath(row, ["segments", "adNetworkType"]);
        return value ? { key: value, label: value.replace(/_/g, " ").toLowerCase() + " network" } : null;
      }));
      sources.placement.push({
        dimension: "placement",
        endpoint: "Google Ads group_placement_view",
        status: "unsupported",
        rows: [],
        limitation: "Google Search campaigns report Search and Search Partners network performance, not website/app placement rows.",
      });
    } else if (/PERFORMANCE_MAX/.test(channel)) {
      const performanceMaxPlacementQuery = [
        "SELECT performance_max_placement_view.placement, performance_max_placement_view.display_name, performance_max_placement_view.target_url, performance_max_placement_view.placement_type, metrics.impressions",
        "FROM performance_max_placement_view",
        "WHERE campaign.id = " + campaignId + " AND segments.date BETWEEN '" + range.since + "' AND '" + range.until + "'",
        "ORDER BY metrics.impressions DESC",
      ].join(" ");
      sources.placement.push(await googleSegmentSource(context, "placement", "performanceMaxPlacement", performanceMaxPlacementQuery, (row) => {
        const name = readSegmentPath(row, ["performanceMaxPlacementView", "displayName"]);
        const placement = readSegmentPath(row, ["performanceMaxPlacementView", "placement"]);
        const url = readSegmentPath(row, ["performanceMaxPlacementView", "targetUrl"]);
        const type = readSegmentPath(row, ["performanceMaxPlacementView", "placementType"]);
        const key = placement ?? url ?? name;
        return key ? { key, label: (name ?? url ?? placement ?? "Performance Max placement") + (type ? " · " + type.replace(/_/g, " ").toLowerCase() : "") } : null;
      }));
    } else if (/DISPLAY|VIDEO/.test(channel)) {
      sources.placement.push(await googleSegmentSource(context, "placement", "placement", placementQuery, (row) => {
        const name = readSegmentPath(row, ["groupPlacementView", "displayName"]);
        const url = readSegmentPath(row, ["groupPlacementView", "targetUrl"]);
        const type = readSegmentPath(row, ["groupPlacementView", "placementType"]);
        const key = url ?? name;
        return key ? { key, label: (name ?? url ?? "Placement") + (type ? " · " + type.replace(/_/g, " ").toLowerCase() : "") } : null;
      }));
    } else {
      sources.placement.push({
        dimension: "placement",
        endpoint: "Google Ads group_placement_view",
        status: "unsupported",
        rows: [],
        limitation: "Placement breakdown is not available for this Google Ads campaign channel type.",
      });
    }

    const results = await Promise.all(tasks);
    for (const result of results) {
      if (result.dimension === "device") sources.device.push(result);
      else if (result.dimension === "age" || result.dimension === "gender") sources.audience.push(result);
      else if (result.dimension === "keyword") sources.keyword.push(result);
    }
    return sources;
  }

  let context: Awaited<ReturnType<typeof getMetaAdsCreationContext>>;
  try {
    context = await getMetaAdsCreationContext(userId, account.externalAccountId);
  } catch (error) {
    const message = "Meta Ads segment reports unavailable: " + (error instanceof Error ? error.message : "account authorization failed.");
    for (const category of ["placement", "audience", "device", "keyword"] as CampaignInsightSegmentCategory[]) {
      sources[category].push({ dimension: category, endpoint: "Meta Marketing API Insights", status: category === "keyword" ? "unsupported" : "error", rows: [], limitation: message });
    }
    return sources;
  }

  const placement = metaSegmentSource(context, campaignId, range, "placement", "placement", "publisher_platform,platform_position", (row) => {
    const platform = stringValue(row.publisher_platform);
    const position = stringValue(row.platform_position);
    const key = [platform, position].filter(Boolean).join("|");
    return key ? { key, label: [platform, position].filter(Boolean).join(" · ") } : null;
  });
  const age = metaSegmentSource(context, campaignId, range, "audience", "age", "age", (row) => {
    const value = stringValue(row.age);
    return value ? { key: value, label: value } : null;
  });
  const gender = metaSegmentSource(context, campaignId, range, "audience", "gender", "gender", (row) => {
    const value = stringValue(row.gender);
    return value ? { key: value, label: value } : null;
  });
  const device = metaSegmentSource(context, campaignId, range, "device", "device", "device_platform", (row) => {
    const value = stringValue(row.device_platform);
    return value ? { key: value, label: value.replace(/_/g, " ").toLowerCase() } : null;
  });
  const [placementResult, ageResult, genderResult, deviceResult] = await Promise.all([placement, age, gender, device]);
  sources.placement.push(placementResult);
  sources.audience.push(ageResult, genderResult);
  sources.device.push(deviceResult);
  sources.keyword.push({
    dimension: "keyword",
    endpoint: "Meta Marketing API Insights",
    status: "unsupported",
    rows: [],
    limitation: "Meta Ads Insights does not expose targeted-keyword performance as a standard breakdown. Keyword analysis is not inferred from demographic or placement data.",
  });
  return sources;
}

function failedSegmentSources(provider: CampaignInsightProvider, message: string): SegmentSourceMap {
  const sources = emptySegmentSources();
  for (const category of ["placement", "audience", "device", "keyword"] as CampaignInsightSegmentCategory[]) {
    sources[category].push({
      dimension: category,
      endpoint: provider === "googleAds" ? "Google Ads API" : "Meta Marketing API Insights",
      status: category === "keyword" && provider === "metaAds" ? "unsupported" : "error",
      rows: [],
      limitation: message,
    });
  }
  return sources;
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

async function buildReport(userId: string, provider: CampaignInsightProvider, campaignId: string, range: DateRange, account: Awaited<ReturnType<typeof getSelectedAccount>>) {
  const prior = previousRange(range);
  const [current, previous] = await Promise.all([
    loadSnapshot(userId, provider, campaignId, account, range),
    loadSnapshot(userId, provider, campaignId, account, prior),
  ]);
  const [currentHierarchy, previousHierarchy, currentSegmentResult, previousSegmentResult] = await Promise.all([
    loadHierarchyRows(userId, provider, campaignId, account, range, current.objective),
    loadHierarchyRows(userId, provider, campaignId, account, prior, current.objective),
    loadSegmentSources(userId, provider, campaignId, account, range, current.objective).catch((error) =>
      failedSegmentSources(provider, "Current segment breakdowns could not be loaded: " + (error instanceof Error ? error.message : "provider request failed."))),
    loadSegmentSources(userId, provider, campaignId, account, prior, current.objective).catch((error) =>
      failedSegmentSources(provider, "Comparison-period segment breakdowns could not be loaded: " + (error instanceof Error ? error.message : "provider request failed."))),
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
  const segments = buildCampaignInsightSegmentAnalysis({
    provider,
    campaignMetrics: current.metrics,
    currentSources: currentSegmentResult,
    previousSources: previousSegmentResult,
  });
  const segmentPartial = Object.values(segments).some((item) => item.partial || item.status !== "available");
  const segmentReasons = Object.values(segments).flatMap((item) => item.limitations);
  return {
    ...analysis,
    coverage: {
      complete: analysis.coverage.complete && !hierarchyPartial && !segmentPartial,
      reasons: [...new Set([...analysis.coverage.reasons, ...segmentReasons])],
    },
    hierarchy,
    segments,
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
    const account = await getSelectedAccount(userId, provider);
    const range = getRequestedRange(req, stringValue(account.timezone));
    const analysis = await buildReport(userId, provider, campaignId, range, account);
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
    const account = await getSelectedAccount(userId, provider);
    const range = getRequestedRange(req, stringValue(account.timezone));
    const analysis = await buildReport(userId, provider, campaignId, range, account);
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
