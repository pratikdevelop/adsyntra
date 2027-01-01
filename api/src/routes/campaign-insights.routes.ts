import { Router, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";
import { createPerUserAiLimiter } from "../utils/ai-usage-limits.js";
import AdAccountModel from "../models/ad-account.model.js";
import CampaignModel from "../models/campaign.model.js";
import { getGoogleAdsCampaignStatus, updateGoogleAdsCampaignConfiguration, updateGoogleAdsStatus } from "../googleadsAPI/services/campaign.js";
import { getGoogleAdsCreationContext } from "../googleadsAPI/services/campaign-creation.js";
import { getMetaAdsCreationContext } from "../metaadsAPI/services/campaign-creation.js";
import { requestGoogleAdsJson } from "../services/google-ads-api-request.service.js";
import { generateCampaignInsightNarrative } from "../campaign-insights/campaign-insights.ai.js";
import { buildCampaignInsightMetrics, withholdConversionEfficiency } from "../campaign-insights/campaign-insights.metrics.js";
import { metaAttributionRowsMatchSetting, resolveMetaAttributionSetting } from "../campaign-insights/campaign-insights.attribution.js";
import { buildCampaignHierarchyAnalysis } from "../campaign-insights/campaign-insights.hierarchy.js";
import { buildCampaignInsightSegmentAnalysis, type CampaignInsightSegmentCategory, type CampaignInsightSegmentSource } from "../campaign-insights/campaign-insights.segments.js";
import { resolveCampaignInsightDateRange } from "../campaign-insights/campaign-insights.date-range.js";
import { buildCampaignInsightTrend, getCampaignInsightDailyCoverageNote } from "../campaign-insights/campaign-insights.trends.js";
import { buildGoogleCampaignInsightQueries, buildGoogleDemographicInsightQueries, buildGoogleEntityInsightQuery } from "../campaign-insights/campaign-insights.google-gaql.js";
import { buildGoogleCampaignConversionActionQuery, buildGoogleCampaignConversionGoalsQuery, buildGoogleCampaignGoalConfigurationQuery, buildGoogleConversionActionMetadataQuery, buildGoogleConversionTrackingSettingQuery, createGoogleAttributionContextUnavailable, googleConversionActionCustomerIdsFromRows, googleConversionActionIdsFromRows, resolveGoogleCampaignAttributionContext, type GoogleCampaignAttributionContext } from "../campaign-insights/campaign-insights.google-attribution.js";
import { analyzeCampaignPerformance, type CampaignInsightProvider, type CampaignInsightSnapshot } from "../campaign-insights/campaign-insights.analysis.js";
import { buildCampaignInsightDemoAnalysis } from "../campaign-insights/campaign-insights.demo.js";
import { CampaignInsightTargetsValidationError, parseCampaignInsightTargets } from "../campaign-insights/campaign-insights.targets.js";
import { getCampaignInsightTargets, saveCampaignInsightTargets } from "../campaign-insights/campaign-insights.targets.service.js";
import {
  buildGoogleCampaignBudgetGuidance,
  buildGoogleCampaignBudgetLookupQuery,
  buildGoogleCampaignBudgetResourceQuery,
  buildWithheldCampaignBudgetGuidance,
  type CampaignBudgetGuidanceScope,
  type GoogleCampaignBudgetContext,
} from "../campaign-insights/campaign-insights.budget.js";

const router = Router();

const campaignInsightsAiLimiter = createPerUserAiLimiter({
  limit: 10,
  message: "Too many AI campaign analysis requests. Please wait before retrying.",
});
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
  try {
    return resolveCampaignInsightDateRange({
      rangeKey: stringValue(req.query.range ?? body.range),
      since: req.query.since ?? body.since,
      until: req.query.until ?? body.until,
      timezone: accountTimezone,
    });
  } catch (error) {
    throw new CampaignInsightsRouteError(
      error instanceof Error ? error.message : "The requested reporting period is invalid.",
    );
  }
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
): Promise<{
  rows: JsonRecord[];
  aggregateMetrics: JsonRecord | null;
  campaign: JsonRecord | null;
  currency: string | null;
  timezone: string | null;
  partial: boolean;
  conversionAttribution: GoogleCampaignAttributionContext;
}> {
  const queries = buildGoogleCampaignInsightQueries(campaignId, range);
  const runQuery = async (query: string): Promise<{ rows: JsonRecord[]; partial: boolean }> => {
    const rows: JsonRecord[] = [];
    let pageToken: string | undefined;
    let pages = 0;
    do {
      const payload = asRecord(await requestGoogleAdsJson<unknown>({
        url: "https://googleads.googleapis.com/" + context.apiVersion + "/customers/" + context.customerId + "/googleAds:search",
        accessToken: context.accessToken,
        loginCustomerId: process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID?.trim() || undefined,
        method: "POST",
        validateOnly: true,
        body: { query, ...(pageToken ? { pageToken } : {}) },
        timeoutMs: 30_000,
      }));
      if (Array.isArray(payload.results)) rows.push(...payload.results.map(asRecord));
      pageToken = stringValue(payload.nextPageToken) ?? undefined;
      pages += 1;
    } while (pageToken && pages < 5);
    return { rows, partial: Boolean(pageToken) };
  };
  const [dailyResult, totalsResult] = await Promise.all([runQuery(queries.daily), runQuery(queries.totals)]);
  const rows = dailyResult.rows;
  const aggregateMetrics = totalsResult.rows[0] ?? null;

  let conversionCustomerId: string | null = null;
  let conversionTrackingStatus: string | null = null;
  let conversionAttribution = createGoogleAttributionContextUnavailable("The conversion-action attribution lookup did not complete.");
  try {
    const [actionResult, trackingResult, goalConfigurationResult, campaignGoalsResult] = await Promise.all([
      fetchGoogleInsightQuery(context, buildGoogleCampaignConversionActionQuery(campaignId, range)),
      fetchGoogleInsightQuery(context, buildGoogleConversionTrackingSettingQuery()),
      fetchGoogleInsightQuery(context, buildGoogleCampaignGoalConfigurationQuery(campaignId)),
      fetchGoogleInsightQuery(context, buildGoogleCampaignConversionGoalsQuery(campaignId)),
    ]);
    const tracking = asRecord(asRecord(trackingResult.rows[0]?.customer).conversionTrackingSetting);
    const conversionCustomerResource = stringValue(tracking.googleAdsConversionCustomer);
    conversionCustomerId = conversionCustomerResource?.match(/^customers\/(\d+)$/)?.[1] ?? null;
    conversionTrackingStatus = stringValue(tracking.conversionTrackingStatus)?.toUpperCase() ?? null;

    const actionIds = googleConversionActionIdsFromRows(actionResult.rows);
    const actionCustomerIds = googleConversionActionCustomerIdsFromRows(actionResult.rows);
    const actionCustomerMatches = actionCustomerIds.every((id) => id === conversionCustomerId);
    const canReadActionMetadata = Boolean(
      conversionCustomerId
      && actionCustomerMatches
      && ["CONVERSION_TRACKING_MANAGED_BY_ANOTHER_MANAGER", "CONVERSION_TRACKING_MANAGED_BY_SELF", "CONVERSION_TRACKING_MANAGED_BY_THIS_MANAGER"].includes(conversionTrackingStatus ?? "")
    );
    const metadataResult = actionIds.length && canReadActionMetadata
      ? await fetchGoogleInsightQuery(
          context,
          buildGoogleConversionActionMetadataQuery(actionIds),
          conversionCustomerId as string,
        )
      : { rows: [] as JsonRecord[], partial: false };
    const totalMetrics = asRecord(aggregateMetrics?.metrics);
    conversionAttribution = resolveGoogleCampaignAttributionContext({
      actionRows: actionResult.rows,
      metadataRows: metadataResult.rows,
      goalConfigurationRows: goalConfigurationResult.rows,
      campaignGoalRows: campaignGoalsResult.rows,
      campaignId,
      campaignCustomerId: context.customerId,
      expectedConversions: finiteNumber(totalMetrics.conversions),
      expectedConversionValue: finiteNumber(totalMetrics.conversionsValue),
      conversionCustomerId,
      conversionTrackingStatus,
      actionRowsPartial: actionResult.partial,
      metadataRowsPartial: metadataResult.partial || trackingResult.partial,
      goalRowsPartial: goalConfigurationResult.partial || campaignGoalsResult.partial,
    });
  } catch (error) {
    conversionAttribution = createGoogleAttributionContextUnavailable(
      error instanceof Error ? error.message : "the provider request failed.",
      conversionCustomerId,
      conversionTrackingStatus,
    );
  }
  let campaign: JsonRecord | null = null;
  let currency: string | null = null;
  let timezone: string | null = null;
  for (const row of [...totalsResult.rows, ...rows]) {
    const customer = asRecord(row.customer);
    const campaignRow = asRecord(row.campaign);
    campaign ??= Object.keys(campaignRow).length ? campaignRow : null;
    currency ??= stringValue(customer.currencyCode);
    timezone ??= stringValue(customer.timeZone);
  }
  if (!campaign) {
    const metadataQuery = [
      "SELECT customer.currency_code, customer.time_zone, campaign.id, campaign.name, campaign.advertising_channel_type, campaign.status",
      "FROM campaign",
      "WHERE campaign.id = " + campaignId + " AND campaign.status != 'REMOVED'",
      "LIMIT 1",
    ].join(" ");
    const payload = asRecord(await requestGoogleAdsJson<unknown>({
      url: "https://googleads.googleapis.com/" + context.apiVersion + "/customers/" + context.customerId + "/googleAds:search",
      accessToken: context.accessToken,
      loginCustomerId: process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID?.trim() || undefined,
      method: "POST",
      validateOnly: true,
      body: { query: metadataQuery },
      timeoutMs: 30_000,
    }));
    const row = Array.isArray(payload.results) ? asRecord(payload.results[0]) : {};
    campaign = asRecord(row.campaign);
    currency ??= stringValue(asRecord(row.customer).currencyCode);
    timezone ??= stringValue(asRecord(row.customer).timeZone);
  }
  return {
    rows,
    aggregateMetrics,
    campaign,
    currency,
    timezone,
    partial: dailyResult.partial || totalsResult.partial,
    conversionAttribution,
  };
}
async function fetchMetaRows(
  context: Awaited<ReturnType<typeof getMetaAdsCreationContext>>,
  campaignId: string,
  range: DateRange,
): Promise<{ rows: JsonRecord[]; campaign: JsonRecord; aggregate: JsonRecord | null; aggregateError: string | null; partial: boolean }> {
  const campaignUrl = new URL(`https://graph.facebook.com/${context.apiVersion}/${campaignId}`);
  campaignUrl.searchParams.set("fields", "id,name,objective,account_id,status,effective_status");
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
    url.searchParams.set("fields", "campaign_id,campaign_name,spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,actions,action_values,attribution_setting,date_start,date_stop");
    url.searchParams.set("time_range", JSON.stringify({ since: range.since, until: range.until }));
    url.searchParams.set("time_increment", "1");
    url.searchParams.set("use_unified_attribution_setting", "true");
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
    aggregateUrl.searchParams.set("fields", "campaign_id,campaign_name,spend,impressions,reach,frequency,clicks,inline_link_clicks,actions,action_values,attribution_setting");
    aggregateUrl.searchParams.set("time_range", JSON.stringify({ since: range.since, until: range.until }));
    aggregateUrl.searchParams.set("use_unified_attribution_setting", "true");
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
  let googleAggregateMetrics: JsonRecord | null = null;
  let googleAttributionContext: GoogleCampaignAttributionContext | null = null;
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
    googleAggregateMetrics = result.aggregateMetrics;
    googleAttributionContext = result.conversionAttribution;
    campaign = result.campaign ?? {};
    currency = result.currency ?? currency;
    timezone = result.timezone ?? timezone;
    partial = result.partial;
    limitations.push(...result.conversionAttribution.limitations);
    limitations.push("Google Ads conversion reporting is segmented by the conversion actions that actually contribute to the campaign's Conversions metric.");
    if (stringValue(campaign.status) === "PAUSED") {
      limitations.push("This Google Ads campaign is PAUSED. Zero delivery during the selected period is consistent with its campaign status; the report does not infer that pausing was the cause of any prior performance change.");
    }
  } else {
    const context = await getMetaAdsCreationContext(userId, account.externalAccountId);
    source = {
      endpoint: "Meta Marketing API campaign Insights",
      metricLevel: "campaign",
      apiVersion: context.apiVersion,
      attributionReportTime: "mixed",
    };
    const result = await fetchMetaRows(context, campaignId, range);
    rows = result.rows;
    campaign = result.campaign;
    aggregate = result.aggregate;
    aggregateError = result.aggregateError;
    partial = result.partial;
    const attributionResolution = resolveMetaAttributionSetting([
      ...result.rows,
      ...(result.aggregate ? [result.aggregate] : []),
    ]);
    attributionSetting = attributionResolution.setting;
    if (attributionResolution.status === "resolved") {
      limitations.push(
        "Meta Insights returned the campaign's ad-set attribution setting (" + attributionSetting
        + "). Action statistics use Meta's mixed report-time behavior: on-Meta actions are reported by impression time and off-Meta actions by conversion time.",
      );
    } else if (attributionResolution.status === "mixed") {
      limitations.push("Meta Insights returned a mixed attribution setting because this campaign contains ad sets with different attribution windows. Campaign-level CPA and ROAS are withheld.");
    } else if (attributionResolution.status === "skan") {
      limitations.push("Meta Insights returned SKAdNetwork attribution. The report does not combine SKAdNetwork attribution with standard click/view attribution for CPA or ROAS.");
    } else if (attributionResolution.status === "not_applicable") {
      limitations.push("Meta Insights reported that a single ad-set attribution setting is not applicable to this campaign. CPA and ROAS are withheld.");
    } else if (attributionResolution.status === "inconsistent") {
      limitations.push("Meta Insights returned inconsistent attribution settings across the campaign report rows. CPA and ROAS are withheld.");
    } else {
      limitations.push("Meta Insights did not return a verifiable attribution setting for every campaign report row. CPA and ROAS are withheld.");
    }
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
  const googleTotalsMetrics = asRecord(googleAggregateMetrics?.metrics);
  const googleTotalsExplicitlyZero = googleAggregateMetrics !== null
    && ["costMicros", "impressions", "clicks", "conversions", "conversionsValue"].every((field) => {
      const value = googleTotalsMetrics[field];
      return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) && Number(value) === 0;
    });
  const dailyCoverageNote = getCampaignInsightDailyCoverageNote(provider, rows.length, googleTotalsExplicitlyZero);
  return {
    provider,
    accountId: account.externalAccountId,
    campaignId,
    campaignName,
    objective: stringValue(campaign.objective ?? campaign.advertisingChannelType),
    metrics: provider === "googleAds" && googleAggregateMetrics
      ? buildCampaignInsightMetrics([googleAggregateMetrics], provider)
      : buildCampaignInsightMetrics(rows, provider, aggregate, stringValue(campaign.objective)),
    trend: buildCampaignInsightTrend(
      rows,
      provider,
      range.since,
      range.until,
      provider === "googleAds" && !partial && (rows.length > 0 || googleTotalsExplicitlyZero),
      stringValue(campaign.objective ?? campaign.advertisingChannelType),
    ),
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
    ...(googleAttributionContext ? { attributionContext: googleAttributionContext } : {}),
    limitations: [
      ...limitations,
      ...(dailyCoverageNote ? [dailyCoverageNote] : []),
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
  const query = buildGoogleEntityInsightQuery(campaignId, range, level);
  const rows: JsonRecord[] = [];
  let pageToken: string | undefined;
  let pages = 0;
  do {
    const payload = asRecord(await requestGoogleAdsJson<unknown>({
      url: "https://googleads.googleapis.com/" + context.apiVersion + "/customers/" + context.customerId + "/googleAds:search",
      accessToken: context.accessToken,
      loginCustomerId: process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID?.trim() || undefined,
      method: "POST",
      validateOnly: true,
      body: { query, ...(pageToken ? { pageToken } : {}) },
      timeoutMs: 30_000,
    }));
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
    ? "campaign_id,adset_id,adset_name,spend,impressions,reach,frequency,clicks,inline_link_clicks,actions,action_values,attribution_setting"
    : "campaign_id,adset_id,adset_name,ad_id,ad_name,spend,impressions,reach,frequency,clicks,inline_link_clicks,actions,action_values,attribution_setting";
  const rows: JsonRecord[] = [];
  let after: string | undefined;
  let pages = 0;
  do {
    const url = new URL("https://graph.facebook.com/" + context.apiVersion + "/" + campaignId + "/insights");
    url.searchParams.set("level", level === "adSet" ? "adset" : "ad");
    url.searchParams.set("fields", fields);
    url.searchParams.set("time_range", JSON.stringify({ since: range.since, until: range.until }));
    url.searchParams.set("use_unified_attribution_setting", "true");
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
  customerId: string = context.customerId,
): Promise<{ rows: JsonRecord[]; partial: boolean }> {
  const rows: JsonRecord[] = [];
  let pageToken: string | undefined;
  let pages = 0;
  do {
    const payload = asRecord(await requestGoogleAdsJson<unknown>({
      url: "https://googleads.googleapis.com/" + context.apiVersion + "/customers/" + customerId + "/googleAds:search",
      accessToken: context.accessToken,
      loginCustomerId: process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID?.trim() || undefined,
      method: "POST",
      validateOnly: true,
      body: { query, ...(pageToken ? { pageToken } : {}) },
      timeoutMs: 30_000,
    }));
    if (Array.isArray(payload.results)) rows.push(...payload.results.map(asRecord));
    pageToken = stringValue(payload.nextPageToken) ?? undefined;
    pages += 1;
  } while (pageToken && pages < 5);
  return { rows, partial: Boolean(pageToken) };
}

const GOOGLE_APPLYABLE_CAMPAIGN_RECOMMENDATION_TYPES = new Set([
  "KEYWORD",
  "KEYWORD_MATCH_TYPE",
  "TEXT_AD",
  "RESPONSIVE_SEARCH_AD",
  "RESPONSIVE_SEARCH_AD_ASSET",
  "RESPONSIVE_SEARCH_AD_IMPROVE_AD_STRENGTH",
  "IMPROVE_PERFORMANCE_MAX_AD_STRENGTH",
  "TARGET_CPA_OPT_IN",
  "TARGET_ROAS_OPT_IN",
  "MAXIMIZE_CLICKS_OPT_IN",
  "MAXIMIZE_CONVERSIONS_OPT_IN",
  "MAXIMIZE_CONVERSION_VALUE_OPT_IN",
  "ENHANCED_CPC_OPT_IN",
  "OPTIMIZE_AD_ROTATION",
  "SEARCH_PARTNERS_OPT_IN",
  "USE_BROAD_MATCH_KEYWORD",
  "SET_TARGET_CPA",
  "SET_TARGET_ROAS",
  "RAISE_TARGET_CPA",
  "RAISE_TARGET_CPA_BID_TOO_LOW",
  "RAISE_TARGET_CPA_PERFORMANCE_BID_TOO_LOW",
  "LOWER_TARGET_ROAS",
  "LOWER_TARGET_ROAS_PERFORMANCE_BID_TOO_LOW",
  "RAISE_BUDGET_PERFORMANCE_TOO_LOW",
]);

const GOOGLE_CAMPAIGN_RECOMMENDATION_COPY: Record<string, { title: string; description: string }> = {
  KEYWORD: {
    title: "Add Google-recommended keywords",
    description: "Google Ads proposes new keywords for this campaign. Review the provider recommendation and its ad-group scope before applying.",
  },
  KEYWORD_MATCH_TYPE: {
    title: "Broaden a recommended keyword match type",
    description: "Google Ads proposes a keyword match-type change. Broader matching can change which searches may trigger your ads.",
  },
  TEXT_AD: {
    title: "Add a Google-recommended text ad",
    description: "Google Ads proposes a new text ad for this campaign. The provider applies its own current suggested ad content.",
  },
  RESPONSIVE_SEARCH_AD: {
    title: "Add a Google-recommended responsive search ad",
    description: "Google Ads proposes a responsive search ad for this campaign. The provider applies its current suggested assets and copy.",
  },
  RESPONSIVE_SEARCH_AD_ASSET: {
    title: "Add Google-recommended responsive search ad assets",
    description: "Google Ads proposes additional assets for an existing responsive search ad.",
  },
  RESPONSIVE_SEARCH_AD_IMPROVE_AD_STRENGTH: {
    title: "Improve responsive search ad strength",
    description: "Google Ads proposes changes to improve this responsive search ad's strength.",
  },
  IMPROVE_PERFORMANCE_MAX_AD_STRENGTH: {
    title: "Improve Performance Max asset group strength",
    description: "Google Ads proposes changes to improve the asset strength of this Performance Max campaign.",
  },
  TARGET_CPA_OPT_IN: {
    title: "Use Target CPA bidding",
    description: "Google Ads proposes switching the campaign to Target CPA bidding using its provider-recommended configuration.",
  },
  TARGET_ROAS_OPT_IN: {
    title: "Use Target ROAS bidding",
    description: "Google Ads proposes switching the campaign to Target ROAS bidding using its provider-recommended configuration.",
  },
  MAXIMIZE_CLICKS_OPT_IN: {
    title: "Use Maximize Clicks bidding",
    description: "Google Ads proposes switching the campaign to Maximize Clicks bidding.",
  },
  MAXIMIZE_CONVERSIONS_OPT_IN: {
    title: "Use Maximize Conversions bidding",
    description: "Google Ads proposes switching the campaign to Maximize Conversions bidding.",
  },
  MAXIMIZE_CONVERSION_VALUE_OPT_IN: {
    title: "Use Maximize Conversion Value bidding",
    description: "Google Ads proposes switching the campaign to Maximize Conversion Value bidding.",
  },
  ENHANCED_CPC_OPT_IN: {
    title: "Enable Enhanced CPC",
    description: "Google Ads proposes enabling Enhanced CPC for this campaign.",
  },
  OPTIMIZE_AD_ROTATION: {
    title: "Optimize ad rotation",
    description: "Google Ads proposes using its optimized ad rotation setting for this campaign.",
  },
  SEARCH_PARTNERS_OPT_IN: {
    title: "Include Google Search Partners",
    description: "Google Ads proposes enabling Search Partners network distribution for this campaign.",
  },
  USE_BROAD_MATCH_KEYWORD: {
    title: "Use broad-match keywords",
    description: "Google Ads proposes broad-match keyword changes. Review the impact on eligible search matching before applying.",
  },
  SET_TARGET_CPA: {
    title: "Set a provider-recommended Target CPA",
    description: "Google Ads proposes a Target CPA value for this campaign.",
  },
  SET_TARGET_ROAS: {
    title: "Set a provider-recommended Target ROAS",
    description: "Google Ads proposes a Target ROAS value for this campaign.",
  },
  RAISE_TARGET_CPA: {
    title: "Raise Target CPA",
    description: "Google Ads proposes increasing the campaign's Target CPA.",
  },
  RAISE_TARGET_CPA_BID_TOO_LOW: {
    title: "Raise Target CPA — bid too low",
    description: "Google Ads proposes a provider-specified Target CPA increase because the current bid target is too low. Review the current target and multiplier.",
  },
  RAISE_TARGET_CPA_PERFORMANCE_BID_TOO_LOW: {
    title: "Raise Target CPA — performance bid too low",
    description: "Google Ads proposes a provider-specified Target CPA increase for this Search campaign. Review the current target and multiplier.",
  },
  LOWER_TARGET_ROAS: {
    title: "Lower Target ROAS",
    description: "Google Ads proposes lowering the campaign's Target ROAS.",
  },
  LOWER_TARGET_ROAS_PERFORMANCE_BID_TOO_LOW: {
    title: "Lower Target ROAS — performance bid too low",
    description: "Google Ads proposes a provider-specified Target ROAS decrease for this Search campaign. Review the current target and multiplier.",
  },
  RAISE_BUDGET_PERFORMANCE_TOO_LOW: {
    title: "Raise campaign budget — performance too low",
    description: "Google Ads proposes increasing this Search campaign's budget. Review the exact current and recommended amounts; applying this recommendation can increase spend.",
  },
  CALLOUT_ASSET: {
    title: "Add a callout asset",
    description: "Google Ads proposes adding a callout asset to this campaign.",
  },
  SITELINK_ASSET: {
    title: "Add a sitelink asset",
    description: "Google Ads proposes adding a sitelink asset to this campaign.",
  },
  CALL_ASSET: {
    title: "Add a call asset",
    description: "Google Ads proposes adding a call asset to this campaign.",
  },
  LEAD_FORM_ASSET: {
    title: "Add a lead form asset",
    description: "Google Ads proposes adding a lead form asset to this campaign.",
  },
};

function googleCampaignRecommendationResourceName(customerId: string, campaignId: string): string {
  return `customers/${customerId}/campaigns/${campaignId}`;
}

function buildGoogleCampaignProviderRecommendationQuery(customerId: string, campaignId: string): string {
  const campaignResourceName = googleCampaignRecommendationResourceName(customerId, campaignId);
  return [
    "SELECT customer.currency_code, recommendation.resource_name, recommendation.type, recommendation.campaign, recommendation.ad_group, recommendation.dismissed, recommendation.impact, recommendation.keyword_recommendation, recommendation.keyword_match_type_recommendation, recommendation.target_cpa_opt_in_recommendation, recommendation.target_roas_opt_in_recommendation, recommendation.set_target_cpa_recommendation, recommendation.set_target_roas_recommendation, recommendation.lower_target_roas_recommendation, recommendation.lower_target_roas_performance_bid_too_low_recommendation, recommendation.raise_target_cpa_recommendation, recommendation.raise_target_cpa_bid_too_low_recommendation, recommendation.raise_target_cpa_performance_bid_too_low_recommendation, recommendation.raise_budget_performance_too_low_recommendation, recommendation.responsive_search_ad_recommendation, recommendation.text_ad_recommendation, recommendation.responsive_search_ad_improve_ad_strength_recommendation, recommendation.responsive_search_ad_asset_recommendation, recommendation.callout_asset_recommendation, recommendation.sitelink_asset_recommendation, recommendation.call_asset_recommendation, recommendation.lead_form_asset_recommendation, recommendation.use_broad_match_keyword_recommendation, recommendation.maximize_clicks_opt_in_recommendation, recommendation.maximize_conversions_opt_in_recommendation, recommendation.maximize_conversion_value_opt_in_recommendation, recommendation.enhanced_cpc_opt_in_recommendation, recommendation.optimize_ad_rotation_recommendation, recommendation.search_partners_opt_in_recommendation, recommendation.improve_performance_max_ad_strength_recommendation",
    "FROM recommendation",
    "WHERE recommendation.campaign = '" + campaignResourceName + "'",
    "AND recommendation.dismissed = FALSE",
    "LIMIT 100",
  ].join(" ");
}



function providerText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function providerNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function providerMicrosAmount(value: unknown, currency: string | null): string | null {
  const micros = providerNumber(value);
  if (micros === null || micros < 0) return null;
  const amount = (micros / 1_000_000).toFixed(2);
  return amount + (currency ? " " + currency : " in account currency");
}

function collectAdCopyDetails(value: unknown, prefix: string): string[] {
  const ad = asRecord(value);
  const responsive = asRecord(ad.responsiveSearchAd);
  const readTextAssets = (items: unknown): string[] => Array.isArray(items)
    ? items
      .map((item) => providerText(asRecord(item).text))
      .filter((item): item is string => Boolean(item))
      .slice(0, 5)
    : [];
  const headlines = readTextAssets(responsive.headlines);
  const descriptions = readTextAssets(responsive.descriptions);
  const details: string[] = [];
  if (headlines.length) details.push(prefix + " headlines: " + headlines.join(" · "));
  if (descriptions.length) details.push(prefix + " descriptions: " + descriptions.join(" · "));
  const expandedHeadline = [
    providerText(ad.headlinePart1),
    providerText(ad.headlinePart2),
    providerText(ad.headlinePart3),
  ].filter(Boolean);
  if (expandedHeadline.length) details.push(prefix + " headline: " + expandedHeadline.join(" | "));
  const expandedDescription = [
    providerText(ad.description),
    providerText(ad.description2),
  ].filter(Boolean);
  if (expandedDescription.length) details.push(prefix + " description: " + expandedDescription.join(" | "));
  return details;
}

function buildGoogleRecommendationDetails(
  recommendation: JsonRecord,
  type: string,
  currency: string | null,
): { details: string[]; impactEstimate: Array<{ metric: string; baseline: number; potential: number }> } {
  const details: string[] = [];
  const keyword = asRecord(recommendation.keywordRecommendation);
  const keywordInfo = asRecord(keyword.keyword);
  const keywordText = providerText(keywordInfo.text);
  const keywordMatchType = providerText(keywordInfo.matchType);
  const matchType = asRecord(recommendation.keywordMatchTypeRecommendation);
  const matchKeyword = asRecord(matchType.keyword);
  const matchKeywordText = providerText(matchKeyword.text);
  const currentMatchType = providerText(matchKeyword.matchType);
  const recommendedMatchType = providerText(matchType.recommendedMatchType);

  if (type === "KEYWORD" && keywordText) {
    details.push("Recommended keyword: " + keywordText + (keywordMatchType ? " · " + keywordMatchType.replace(/_/g, " ") : ""));
    const cpc = providerMicrosAmount(keyword.recommendedCpcBidMicros, currency);
    if (cpc) details.push("Suggested maximum CPC bid: " + cpc);
    const searchTerms = Array.isArray(keyword.searchTerms)
      ? keyword.searchTerms.map((item) => providerText(asRecord(item).text)).filter((item): item is string => Boolean(item)).slice(0, 3)
      : [];
    if (searchTerms.length) details.push("Related search terms: " + searchTerms.join(" · "));
  }

  if (type === "KEYWORD_MATCH_TYPE" && (matchKeywordText || recommendedMatchType)) {
    details.push(
      "Keyword: " + (matchKeywordText ?? "Google Ads keyword")
      + (currentMatchType ? " · current " + currentMatchType.replace(/_/g, " ") : "")
      + (recommendedMatchType ? " · recommended " + recommendedMatchType.replace(/_/g, " ") : ""),
    );
  }

  const targetCpa = asRecord(recommendation.targetCpaOptInRecommendation);
  const setTargetCpa = asRecord(recommendation.setTargetCpaRecommendation);
  const raiseTargetCpa = asRecord(recommendation.raiseTargetCpaRecommendation);
  const raiseTargetCpaBidTooLow = asRecord(recommendation.raiseTargetCpaBidTooLowRecommendation);
  const raiseTargetCpaPerformance = asRecord(recommendation.raiseTargetCpaPerformanceBidTooLowRecommendation);
  const targetCpaMicros = providerNumber(targetCpa.recommendedTargetCpaMicros)
    ?? providerNumber(setTargetCpa.recommendedTargetCpaMicros)
    ?? providerNumber(asRecord(raiseTargetCpa.targetAdjustment).currentAverageTargetMicros)
    ?? providerNumber(raiseTargetCpaBidTooLow.averageTargetCpaMicros)
    ?? providerNumber(raiseTargetCpaPerformance.currentAverageTargetCpaMicros);
  if (
    ["TARGET_CPA_OPT_IN", "SET_TARGET_CPA", "FORECASTING_SET_TARGET_CPA"].includes(type)
    && targetCpaMicros !== null
  ) {
    details.push("Google-recommended target CPA: " + providerMicrosAmount(targetCpaMicros, currency));
  }
  const raiseCpaMultiplier = providerNumber(asRecord(raiseTargetCpa.targetAdjustment).recommendedTargetMultiplier)
    ?? providerNumber(raiseTargetCpaBidTooLow.recommendedTargetMultiplier)
    ?? providerNumber(raiseTargetCpaPerformance.recommendedTargetMultiplier);
  if (
    ["RAISE_TARGET_CPA", "RAISE_TARGET_CPA_BID_TOO_LOW", "RAISE_TARGET_CPA_PERFORMANCE_BID_TOO_LOW"].includes(type)
    && targetCpaMicros !== null
    && raiseCpaMultiplier !== null
    && raiseCpaMultiplier > 1
  ) {
    details.push("Current average Target CPA: " + providerMicrosAmount(targetCpaMicros, currency));
    details.push("Google-recommended Target CPA multiplier: " + raiseCpaMultiplier.toFixed(3) + "x");
    details.push("Approximate proposed Target CPA: " + providerMicrosAmount(targetCpaMicros * raiseCpaMultiplier, currency));
  }

  const targetRoas = asRecord(recommendation.targetRoasOptInRecommendation);
  const setTargetRoas = asRecord(recommendation.setTargetRoasRecommendation);
  const lowerTargetRoas = asRecord(recommendation.lowerTargetRoasRecommendation);
  const lowerTargetRoasPerformance = asRecord(recommendation.lowerTargetRoasPerformanceBidTooLowRecommendation);
  const targetRoasValue = providerNumber(targetRoas.recommendedTargetRoas)
    ?? providerNumber(setTargetRoas.recommendedTargetRoas);
  if (["TARGET_ROAS_OPT_IN", "SET_TARGET_ROAS", "FORECASTING_SET_TARGET_ROAS"].includes(type) && targetRoasValue !== null) {
    details.push("Google-recommended target ROAS: " + targetRoasValue.toFixed(3) + "x");
  }
  if (type === "LOWER_TARGET_ROAS") {
    const adjustment = asRecord(lowerTargetRoas.targetAdjustment);
    const currentTargetMicros = providerNumber(adjustment.currentAverageTargetMicros);
    const multiplier = providerNumber(adjustment.recommendedTargetMultiplier);
    if (currentTargetMicros !== null && multiplier !== null && multiplier > 0 && multiplier < 1) {
      details.push("Current Target ROAS target value (Google target micros): " + currentTargetMicros.toLocaleString("en-IN"));
      details.push("Google-recommended target multiplier: " + multiplier.toFixed(3) + "x");
      details.push("Google proposes decreasing this existing Target ROAS target.");
    }
  }
  if (type === "LOWER_TARGET_ROAS_PERFORMANCE_BID_TOO_LOW") {
    const currentAverageTargetRoas = providerNumber(lowerTargetRoasPerformance.currentAverageTargetRoas);
    const multiplier = providerNumber(lowerTargetRoasPerformance.recommendedTargetMultiplier);
    if (currentAverageTargetRoas !== null && multiplier !== null && multiplier > 0 && multiplier < 1) {
      details.push("Current average Target ROAS: " + currentAverageTargetRoas.toFixed(3) + "x");
      details.push("Google-recommended Target ROAS multiplier: " + multiplier.toFixed(3) + "x");
      details.push("Approximate proposed Target ROAS: " + (currentAverageTargetRoas * multiplier).toFixed(3) + "x");
    }
  }
  const requiredBudgetMicros = providerNumber(targetRoas.requiredCampaignBudgetAmountMicros)
    ?? providerNumber(setTargetRoas.campaignBudgetAmountMicros);
  if (requiredBudgetMicros !== null && requiredBudgetMicros > 0) {
    details.push("Minimum campaign budget associated with this target: " + providerMicrosAmount(requiredBudgetMicros, currency));
  }

  const raiseBudget = asRecord(recommendation.raiseBudgetPerformanceTooLowRecommendation);
  const currentBudgetMicros = providerNumber(raiseBudget.currentBudgetAmountMicros);
  const recommendedBudgetMicros = providerNumber(raiseBudget.recommendedBudgetAmountMicros);
  if (currentBudgetMicros !== null && recommendedBudgetMicros !== null && recommendedBudgetMicros > currentBudgetMicros) {
    details.push("Current campaign budget: " + providerMicrosAmount(currentBudgetMicros, currency));
    details.push("Google-recommended campaign budget: " + providerMicrosAmount(recommendedBudgetMicros, currency));
    details.push("Proposed budget increase: " + providerMicrosAmount(recommendedBudgetMicros - currentBudgetMicros, currency));
  }

  const maximizeClicks = asRecord(recommendation.maximizeClicksOptInRecommendation);
  const maximizeConversions = asRecord(recommendation.maximizeConversionsOptInRecommendation);
  const maximizeConversionValue = asRecord(recommendation.maximizeConversionValueOptInRecommendation);
  const strategyBudgetMicros = providerNumber(maximizeClicks.recommendedBudgetAmountMicros)
    ?? providerNumber(maximizeConversions.recommendedBudgetAmountMicros)
    ?? providerNumber(maximizeConversionValue.recommendedBudgetAmountMicros);
  if (
    ["MAXIMIZE_CLICKS_OPT_IN", "MAXIMIZE_CONVERSIONS_OPT_IN", "MAXIMIZE_CONVERSION_VALUE_OPT_IN"].includes(type)
    && strategyBudgetMicros !== null
    && strategyBudgetMicros > 0
  ) {
    details.push("Google-recommended budget for this bidding strategy: " + providerMicrosAmount(strategyBudgetMicros, currency));
  }

  const responsiveAd = asRecord(recommendation.responsiveSearchAdRecommendation);
  const textAd = asRecord(recommendation.textAdRecommendation);
  const responsiveAdStrength = asRecord(recommendation.responsiveSearchAdImproveAdStrengthRecommendation);
  if (Object.keys(asRecord(responsiveAd.ad)).length) {
    details.push(...collectAdCopyDetails(responsiveAd.ad, "Proposed ad"));
  }
  if (Object.keys(asRecord(textAd.ad)).length) {
    details.push(...collectAdCopyDetails(textAd.ad, "Proposed ad"));
  }
  if (Object.keys(asRecord(responsiveAdStrength.recommendedAd)).length) {
    details.push(...collectAdCopyDetails(responsiveAdStrength.recommendedAd, "Recommended updated ad"));
  }

  const responsiveAssets = asRecord(recommendation.responsiveSearchAdAssetRecommendation);
  const recommendedAssets = asRecord(responsiveAssets.recommendedAssets);
  if (Object.keys(recommendedAssets).length) {
    details.push(...collectAdCopyDetails(recommendedAssets, "New recommended assets"));
  }

  const collectAssetText = (value: unknown, prefix: string): string[] => {
    const result: string[] = [];
    const visited = new Set<object>();
    const allowedKeys = new Set([
      "text", "callouttext", "linktext", "headline", "description",
      "description1", "description2", "phonenumber", "businessname",
      "finalurl", "finalmobileurl", "calltoaction",
    ]);
    const visit = (node: unknown, depth: number): void => {
      if (depth > 5 || node === null || node === undefined || typeof node !== "object") return;
      if (visited.has(node as object)) return;
      visited.add(node as object);
      if (Array.isArray(node)) {
        for (const item of node.slice(0, 10)) visit(item, depth + 1);
        return;
      }
      for (const [key, child] of Object.entries(node as JsonRecord)) {
        const normalizedKey = key.toLowerCase().replace(/[_-]/g, "");
        if (allowedKeys.has(normalizedKey) && typeof child === "string" && child.trim()) {
          result.push(prefix + ": " + child.trim());
        } else if (typeof child === "object" && child !== null) {
          visit(child, depth + 1);
        }
        if (result.length >= 8) return;
      }
    };
    visit(value, 0);
    return [...new Set(result)].slice(0, 8);
  };
  for (const [key, label] of [
    ["calloutAssetRecommendation", "Recommended callout"],
    ["sitelinkAssetRecommendation", "Recommended sitelink"],
    ["callAssetRecommendation", "Recommended call asset"],
    ["leadFormAssetRecommendation", "Recommended lead form"],
  ] as const) {
    const assetRecommendation = asRecord(recommendation[key]);
    const assetDetails = collectAssetText(assetRecommendation, label);
    if (assetDetails.length) details.push(...assetDetails);
  }
  const broadMatchRecommendation = asRecord(recommendation.useBroadMatchKeywordRecommendation);
  const broadMatchKeywords = Array.isArray(broadMatchRecommendation.keyword)
    ? broadMatchRecommendation.keyword
      .map((value) => asRecord(value))
      .map((value) => ({
        text: providerText(value.text),
        matchType: providerText(value.matchType),
      }))
      .filter((item): item is { text: string; matchType: string | null } => Boolean(item.text))
      .slice(0, 8)
    : [];
  if (broadMatchKeywords.length) {
    details.push("Keywords Google proposes to expand to Broad Match: " + broadMatchKeywords.map((item) =>
      item.text + (item.matchType ? " (" + item.matchType.replace(/_/g, " ") + ")" : ""),
    ).join(" · "));
  }
  const campaignKeywordCount = providerNumber(broadMatchRecommendation.campaignKeywordsCount);
  const suggestedBroadMatchCount = providerNumber(broadMatchRecommendation.suggestedKeywordsCount);
  if (campaignKeywordCount !== null) details.push("Current campaign keywords: " + campaignKeywordCount);
  if (suggestedBroadMatchCount !== null) details.push("Keywords proposed for Broad Match: " + suggestedBroadMatchCount);
  const broadMatchRequiredBudgetMicros = providerNumber(broadMatchRecommendation.requiredCampaignBudgetAmountMicros);
  if (broadMatchRequiredBudgetMicros !== null && broadMatchRequiredBudgetMicros > 0) {
    details.push("Budget Google recommends to avoid becoming budget constrained: " + providerMicrosAmount(broadMatchRequiredBudgetMicros, currency));
  }
  if (broadMatchRecommendation.campaignUsesSharedBudget === true) {
    details.push("This campaign uses a shared budget; review budget ownership before applying related budget changes.");
  }

  const pmaxStrength = asRecord(recommendation.improvePerformanceMaxAdStrengthRecommendation);
  if (type === "IMPROVE_PERFORMANCE_MAX_AD_STRENGTH") {
    const currentStrength = providerText(pmaxStrength.adStrength);
    const assetGroup = providerText(pmaxStrength.assetGroup);
    if (currentStrength) details.push("Current Performance Max asset group strength: " + currentStrength.replace(/_/g, " "));
    if (assetGroup) details.push("Affected asset group: " + assetGroup);
    details.push("Google proposes improving this asset group's ad strength. Review its current asset coverage before applying.");
  }

  const impact = asRecord(recommendation.impact);
  const baseMetrics = asRecord(impact.baseMetrics);
  const potentialMetrics = asRecord(impact.potentialMetrics);
  const impactEstimate: Array<{ metric: string; baseline: number; potential: number }> = [];
  for (const [key, label] of [
    ["clicks", "clicks"],
    ["impressions", "impressions"],
    ["conversions", "conversions"],
    ["conversionsValue", "conversion value"],
  ] as const) {
    const baseline = providerNumber(baseMetrics[key]);
    const potential = providerNumber(potentialMetrics[key]);
    if (baseline !== null && potential !== null) impactEstimate.push({ metric: label, baseline, potential });
  }
  const baseSpend = providerNumber(baseMetrics.costMicros);
  const potentialSpend = providerNumber(potentialMetrics.costMicros);
  if (baseSpend !== null && potentialSpend !== null) {
    impactEstimate.push({
      metric: currency ? "cost (" + currency + ")" : "cost (account currency)",
      baseline: baseSpend / 1_000_000,
      potential: potentialSpend / 1_000_000,
    });
  }

  return { details: [...new Set(details)].slice(0, 12), impactEstimate };
}



/**
 * Build only provider-documented ApplyRecommendationOperation parameters.
 * Required fields are read from the freshly fetched Google recommendation,
 * never from a browser-supplied proposal.
 */
function buildGoogleRecommendationApplyParameters(
  recommendation: JsonRecord,
  type: string,
): JsonRecord | null {
  const number = (value: unknown): number | null => providerNumber(value);
  const positive = (value: number | null): value is number => value !== null && Number.isFinite(value) && value > 0;
  const responsiveRecommendation = asRecord(recommendation.responsiveSearchAdRecommendation);
  const textRecommendation = asRecord(recommendation.textAdRecommendation);
  const responsiveAssetRecommendation = asRecord(recommendation.responsiveSearchAdAssetRecommendation);
  const responsiveStrengthRecommendation = asRecord(recommendation.responsiveSearchAdImproveAdStrengthRecommendation);

  switch (type) {
    case "RESPONSIVE_SEARCH_AD": {
      const ad = asRecord(responsiveRecommendation.ad);
      return Object.keys(ad).length ? { responsiveSearchAd: { ad } } : null;
    }
    case "TEXT_AD": {
      const ad = asRecord(textRecommendation.ad);
      return Object.keys(ad).length ? { textAd: { ad } } : null;
    }
    case "RESPONSIVE_SEARCH_AD_ASSET": {
      const currentAd = asRecord(responsiveAssetRecommendation.currentAd);
      const recommendedAssets = asRecord(responsiveAssetRecommendation.recommendedAssets);
      const currentResponsive = asRecord(currentAd.responsiveSearchAd);
      const newResponsive = asRecord(recommendedAssets.responsiveSearchAd);
      const mergeAssets = (key: "headlines" | "descriptions") => {
        const existing = Array.isArray(currentResponsive[key]) ? currentResponsive[key] as unknown[] : [];
        const added = Array.isArray(newResponsive[key]) ? newResponsive[key] as unknown[] : [];
        return [...existing, ...added];
      };
      const headlines = mergeAssets("headlines");
      const descriptions = mergeAssets("descriptions");
      if (Object.keys(currentAd).length === 0 || (headlines.length === 0 && descriptions.length === 0)) return null;
      const updatedAd = {
        ...currentAd,
        responsiveSearchAd: {
          ...currentResponsive,
          ...(headlines.length ? { headlines } : {}),
          ...(descriptions.length ? { descriptions } : {}),
        },
      };
      return { responsiveSearchAdAsset: { updatedAd } };
    }
    case "RESPONSIVE_SEARCH_AD_IMPROVE_AD_STRENGTH": {
      const updatedAd = asRecord(responsiveStrengthRecommendation.recommendedAd);
      return Object.keys(updatedAd).length
        ? { responsiveSearchAdImproveAdStrength: { updatedAd } }
        : null;
    }
    case "TARGET_CPA_OPT_IN": {
      const targetCpaMicros = number(asRecord(recommendation.targetCpaOptInRecommendation).recommendedTargetCpaMicros);
      return positive(targetCpaMicros)
        ? { targetCpaOptIn: { targetCpaMicros } }
        : null;
    }
    case "TARGET_ROAS_OPT_IN": {
      const targetRoas = number(asRecord(recommendation.targetRoasOptInRecommendation).recommendedTargetRoas);
      return targetRoas !== null && targetRoas >= 0.01 && targetRoas <= 1_000
        ? { targetRoasOptIn: { targetRoas } }
        : null;
    }
    case "SET_TARGET_CPA": {
      const targetCpaMicros = number(asRecord(recommendation.setTargetCpaRecommendation).recommendedTargetCpaMicros);
      return positive(targetCpaMicros) ? { setTargetCpa: { targetCpaMicros } } : null;
    }
    case "SET_TARGET_ROAS": {
      const targetRoas = number(asRecord(recommendation.setTargetRoasRecommendation).recommendedTargetRoas);
      return targetRoas !== null && targetRoas >= 0.01 && targetRoas <= 1_000
        ? { setTargetRoas: { targetRoas } }
        : null;
    }
    case "RAISE_TARGET_CPA": {
      const adjustment = asRecord(asRecord(recommendation.raiseTargetCpaRecommendation).targetAdjustment);
      const multiplier = number(adjustment.recommendedTargetMultiplier);
      return multiplier !== null && multiplier > 1
        ? { raiseTargetCpa: { targetCpaMultiplier: multiplier } }
        : null;
    }
    case "LOWER_TARGET_ROAS": {
      const adjustment = asRecord(asRecord(recommendation.lowerTargetRoasRecommendation).targetAdjustment);
      const multiplier = number(adjustment.recommendedTargetMultiplier);
      return multiplier !== null && multiplier > 0 && multiplier < 1
        ? { lowerTargetRoas: { targetRoasMultiplier: multiplier } }
        : null;
    }
    case "RAISE_TARGET_CPA_BID_TOO_LOW": {
      const multiplier = number(asRecord(recommendation.raiseTargetCpaBidTooLowRecommendation).recommendedTargetMultiplier);
      return multiplier !== null && multiplier > 1
        ? { raiseTargetCpaBidTooLow: { targetMultiplier: multiplier } }
        : null;
    }
    case "RAISE_TARGET_CPA_PERFORMANCE_BID_TOO_LOW": {
      const multiplier = number(asRecord(recommendation.raiseTargetCpaPerformanceBidTooLowRecommendation).recommendedTargetMultiplier);
      return multiplier !== null && multiplier > 1
        ? { raiseTargetCpaPerformanceBidTooLow: { targetCpaMultiplier: multiplier } }
        : null;
    }
    case "LOWER_TARGET_ROAS_PERFORMANCE_BID_TOO_LOW": {
      const multiplier = number(asRecord(recommendation.lowerTargetRoasPerformanceBidTooLowRecommendation).recommendedTargetMultiplier);
      return multiplier !== null && multiplier > 0 && multiplier < 1
        ? { lowerTargetRoasPerformanceBidTooLow: { targetRoasMultiplier: multiplier } }
        : null;
    }
    case "RAISE_BUDGET_PERFORMANCE_TOO_LOW": {
      const amount = number(asRecord(recommendation.raiseBudgetPerformanceTooLowRecommendation).recommendedBudgetAmountMicros);
      const current = number(asRecord(recommendation.raiseBudgetPerformanceTooLowRecommendation).currentBudgetAmountMicros);
      return positive(amount) && positive(current) && amount > current
        ? { raiseBudgetPerformanceTooLow: { newBudgetAmountMicros: amount } }
        : null;
    }
    case "USE_BROAD_MATCH_KEYWORD": {
      const broadMatch = asRecord(recommendation.useBroadMatchKeywordRecommendation);
      const budgetAmount = number(broadMatch.requiredCampaignBudgetAmountMicros);
      return positive(budgetAmount) && broadMatch.campaignUsesSharedBudget !== true
        ? { useBroadMatchKeyword: { newBudgetAmountMicros: budgetAmount } }
        : {};
    }
    default:
      // These recommendations are applied using Google's current default
      // recommendation values and have no required apply_parameters union member.
      return {};
  }
}

function mapGoogleCampaignProviderRecommendation(
  row: JsonRecord,
  customerId: string,
  campaignId: string,
  currency: string | null,
): JsonRecord | null {
  const recommendation = asRecord(row.recommendation);
  const resourceName = stringValue(recommendation.resourceName);
  const type = stringValue(recommendation.type)?.toUpperCase() ?? "";
  const expectedCampaign = googleCampaignRecommendationResourceName(customerId, campaignId);
  if (
    !resourceName
    || !resourceName.startsWith(`customers/${customerId}/recommendations/`)
    || stringValue(recommendation.campaign) !== expectedCampaign
    || recommendation.dismissed === true
    || !GOOGLE_APPLYABLE_CAMPAIGN_RECOMMENDATION_TYPES.has(type)
  ) {
    return null;
  }
  const copy = GOOGLE_CAMPAIGN_RECOMMENDATION_COPY[type] ?? {
    title: type.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase()),
    description: "Google Ads returned an active provider-native recommendation for this campaign.",
  };
  const adGroupResourceName = stringValue(recommendation.adGroup);
  if (adGroupResourceName && !adGroupResourceName.startsWith(`customers/${customerId}/adGroups/`)) {
    return null;
  }
  const applyParameters = buildGoogleRecommendationApplyParameters(recommendation, type);
  if (applyParameters === null) return null;
  const proposal = buildGoogleRecommendationDetails(recommendation, type, currency);
  return {
    resourceName,
    type,
    title: copy.title,
    description: copy.description,
    campaignId,
    adGroupResourceName,
    details: proposal.details,
    impactEstimate: proposal.impactEstimate,
    impactEstimateNote: proposal.impactEstimate.length
      ? "Google Ads provider estimate. Recommendation metrics are weekly and may be averaged over a 90-day period for some recommendation types; this is not a guaranteed outcome."
      : null,
    source: "google_ads_recommendation",
    status: "active",
    advisoryOnly: true,
  };
}

async function loadGoogleCampaignProviderRecommendations(
  userId: string,
  externalAccountId: string,
  campaignId: string,
  currency: string | null,
): Promise<JsonRecord[]> {
  const context = await getGoogleAdsCreationContext(userId, externalAccountId);
  const query = buildGoogleCampaignProviderRecommendationQuery(context.customerId, campaignId);
  const result = await fetchGoogleInsightQuery(context, query);
  return result.rows
    .map((row) => mapGoogleCampaignProviderRecommendation(
      row,
      context.customerId,
      campaignId,
      stringValue(asRecord(row.customer).currencyCode) ?? currency,
    ))
    .filter((item): item is JsonRecord => item !== null);
}

async function getActiveGoogleCampaignProviderRecommendation(
  context: Awaited<ReturnType<typeof getGoogleAdsCreationContext>>,
  campaignId: string,
  recommendationResourceName: string,
): Promise<{
  resourceName: string;
  type: string;
  adGroupResourceName: string | null;
  applyParameters: JsonRecord;
  details: string[];
  impactEstimate: Array<{ metric: string; baseline: number; potential: number }>;
  impactEstimateNote: string | null;
}> {
  const customerId = context.customerId.replace(/\D/g, "");
  const expectedPrefix = `customers/${customerId}/recommendations/`;
  if (!/^\d+$/.test(customerId) || !recommendationResourceName.startsWith(expectedPrefix)
    || !/^customers\/\d+\/recommendations\/\d+$/.test(recommendationResourceName)) {
    throw new CampaignInsightsRouteError("A valid Google Ads recommendation resource for the selected account is required.", 400);
  }
  const campaignResourceName = googleCampaignRecommendationResourceName(customerId, campaignId);
  const query = [
    "SELECT customer.currency_code, recommendation.resource_name, recommendation.type, recommendation.campaign, recommendation.ad_group, recommendation.dismissed, recommendation.impact, recommendation.keyword_recommendation, recommendation.keyword_match_type_recommendation, recommendation.target_cpa_opt_in_recommendation, recommendation.target_roas_opt_in_recommendation, recommendation.set_target_cpa_recommendation, recommendation.set_target_roas_recommendation, recommendation.lower_target_roas_recommendation, recommendation.lower_target_roas_performance_bid_too_low_recommendation, recommendation.raise_target_cpa_recommendation, recommendation.raise_target_cpa_bid_too_low_recommendation, recommendation.raise_target_cpa_performance_bid_too_low_recommendation, recommendation.raise_budget_performance_too_low_recommendation, recommendation.responsive_search_ad_recommendation, recommendation.text_ad_recommendation, recommendation.responsive_search_ad_improve_ad_strength_recommendation, recommendation.responsive_search_ad_asset_recommendation, recommendation.callout_asset_recommendation, recommendation.sitelink_asset_recommendation, recommendation.call_asset_recommendation, recommendation.lead_form_asset_recommendation, recommendation.use_broad_match_keyword_recommendation, recommendation.maximize_clicks_opt_in_recommendation, recommendation.maximize_conversions_opt_in_recommendation, recommendation.maximize_conversion_value_opt_in_recommendation, recommendation.enhanced_cpc_opt_in_recommendation, recommendation.optimize_ad_rotation_recommendation, recommendation.search_partners_opt_in_recommendation, recommendation.improve_performance_max_ad_strength_recommendation",
    "FROM recommendation",
    "WHERE recommendation.resource_name = '" + recommendationResourceName + "'",
    "AND recommendation.campaign = '" + campaignResourceName + "'",
    "AND recommendation.dismissed = FALSE",
    "LIMIT 1",
  ].join(" ");
  const result = await fetchGoogleInsightQuery(context, query);
  const row = result.rows[0];
  if (!row) {
    throw new CampaignInsightsRouteError("This Google Ads recommendation is no longer active for the selected campaign. Refresh the report and review the current recommendations.", 409);
  }
  const recommendation = asRecord(row.recommendation);
  const type = stringValue(recommendation.type)?.toUpperCase() ?? "";
  if (
    stringValue(recommendation.resourceName) !== recommendationResourceName
    || stringValue(recommendation.campaign) !== campaignResourceName
    || recommendation.dismissed === true
    || !GOOGLE_APPLYABLE_CAMPAIGN_RECOMMENDATION_TYPES.has(type)
  ) {
    throw new CampaignInsightsRouteError("The Google Ads recommendation scope or type changed. Refresh the report before applying it.", 409);
  }
  const adGroupResourceName = stringValue(recommendation.adGroup);
  if (adGroupResourceName && !adGroupResourceName.startsWith(`customers/${customerId}/adGroups/`)) {
    throw new CampaignInsightsRouteError("The recommendation's ad-group resource does not belong to the selected account.", 409);
  }
  const applyParameters = buildGoogleRecommendationApplyParameters(recommendation, type);
  if (applyParameters === null) {
    throw new CampaignInsightsRouteError(
      "Google Ads did not return all required values to safely apply this recommendation. Refresh the report; this recommendation remains unavailable for Apply.",
      409,
    );
  }
  const proposal = buildGoogleRecommendationDetails(
    recommendation,
    type,
    stringValue(asRecord(result.rows[0]?.customer).currencyCode),
  );
  return {
    resourceName: recommendationResourceName,
    type,
    adGroupResourceName,
    applyParameters,
    details: proposal.details,
    impactEstimate: proposal.impactEstimate,
    impactEstimateNote: proposal.impactEstimate.length
      ? "Google Ads provider estimate. Recommendation metrics are weekly and may be averaged over a 90-day period for some recommendation types; this is not a guaranteed outcome."
      : null,
  };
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
    url.searchParams.set("fields", "campaign_id,spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,actions,action_values,attribution_setting,date_start,date_stop");
    url.searchParams.set("breakdowns", breakdowns);
    url.searchParams.set("time_range", JSON.stringify({ since: range.since, until: range.until }));
    url.searchParams.set("use_unified_attribution_setting", "true");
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
        sources[category].push({ dimension: category, endpoint: "Google Ads API", status: "unavailable", rows: [], limitation: message });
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
    const demographicQueries = buildGoogleDemographicInsightQueries(campaignId, range);
    const ageQuery = demographicQueries.age;
    const genderQuery = demographicQueries.gender;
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
        const value = readSegmentPath(row, ["adGroupCriterion", "ageRange", "type"]);
        return value ? { key: value, label: value.replace(/_/g, " ").toLowerCase() } : null;
      }),
      googleSegmentSource(context, "audience", "gender", genderQuery, (row) => {
        const value = readSegmentPath(row, ["adGroupCriterion", "gender", "type"]);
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
        status: "not_applicable",
        rows: [],
        limitation: "Targeted-keyword performance is not applicable to this non-Search campaign report. Display and Performance Max keyword-like signals are not inferred. Actual user search queries are not included in this breakdown.",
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
        status: "not_applicable",
        rows: [],
        limitation: "Website/app placement rows do not apply to Search campaigns; Search and Search Partners network performance is reported separately.",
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
        status: "not_applicable",
        rows: [],
        limitation: "Placement breakdown is not applicable to this Google Ads campaign channel type.",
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
      sources[category].push({ dimension: category, endpoint: "Meta Marketing API Insights", status: category === "keyword" ? "unsupported" : "unavailable", rows: [], limitation: message });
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
  try {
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
  } catch (error) {
    partial = true;
    if (provider === "googleAds" && /PERFORMANCE_MAX/.test((objective ?? "").toUpperCase())) {
      assetGroupPartial = true;
    }
    limitations.push(
      (provider === "googleAds" ? "Google Ads" : "Meta Ads")
      + " entity-level reporting is unavailable: "
      + (error instanceof Error ? error.message : "provider request failed."),
    );
  }
  return { adSets, ads, assetGroups, assetGroupPartial, partial, limitations };
}

function finiteNumber(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

async function runGoogleInsightQuery(
  context: Awaited<ReturnType<typeof getGoogleAdsCreationContext>>,
  query: string,
): Promise<JsonRecord[]> {
  const payload = asRecord(await requestGoogleAdsJson<unknown>({
    url: "https://googleads.googleapis.com/" + context.apiVersion + "/customers/" + context.customerId + "/googleAds:search",
    accessToken: context.accessToken,
    loginCustomerId: process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID?.trim() || undefined,
    method: "POST",
    validateOnly: true,
    body: { query },
    timeoutMs: 30_000,
  }));
  return Array.isArray(payload.results) ? payload.results.map(asRecord) : [];
}

async function loadCampaignBudgetGuidance(
  userId: string,
  provider: CampaignInsightProvider,
  campaignId: string,
  account: Awaited<ReturnType<typeof getSelectedAccount>>,
  currency: string | null,
  scope: CampaignBudgetGuidanceScope,
) {
  const fetchedAt = new Date().toISOString();
  if (provider === "metaAds") {
    return buildWithheldCampaignBudgetGuidance(
      "metaAds",
      currency,
      fetchedAt,
      "This report does not have a verified Meta-native campaign budget recommendation. AdSyntra does not infer a budget amount from campaign performance alone.",
      scope,
    );
  }

  try {
    const context = await getGoogleAdsCreationContext(userId, account.externalAccountId);
    const campaignRows = await runGoogleInsightQuery(context, buildGoogleCampaignBudgetLookupQuery(campaignId));
    const campaignRow = campaignRows[0];
    if (!campaignRow) {
      return buildWithheldCampaignBudgetGuidance(
        "googleAds",
        currency,
        fetchedAt,
        "Google Ads did not return the campaign's current budget resource for verification.",
        scope,
      );
    }

    const campaign = asRecord(campaignRow.campaign);
    const budgetResourceName = stringValue(campaign.campaignBudget);
    if (!budgetResourceName) {
      return buildWithheldCampaignBudgetGuidance(
        "googleAds",
        currency,
        fetchedAt,
        "Google Ads did not expose a campaign-specific budget resource. No budget recommendation can be applied safely.",
        scope,
      );
    }

    const budgetRows = await runGoogleInsightQuery(
      context,
      buildGoogleCampaignBudgetResourceQuery(budgetResourceName),
    );
    const budgetRow = budgetRows[0];
    if (!budgetRow) {
      return buildWithheldCampaignBudgetGuidance(
        "googleAds",
        currency,
        fetchedAt,
        "Google Ads did not return the campaign budget resource for verification.",
        scope,
      );
    }

    const providerBudget = asRecord(budgetRow.campaignBudget);
    const returnedBudgetResourceName = stringValue(providerBudget.resourceName);
    if (returnedBudgetResourceName !== budgetResourceName) {
      return buildWithheldCampaignBudgetGuidance(
        "googleAds",
        currency,
        fetchedAt,
        "The Google Ads budget resource did not match the selected campaign. No budget recommendation can be applied safely.",
        scope,
      );
    }

    const budget: GoogleCampaignBudgetContext = {
      resourceName: returnedBudgetResourceName,
      period: stringValue(providerBudget.period),
      amountMicros: finiteNumber(providerBudget.amountMicros),
      explicitlyShared: typeof providerBudget.explicitlyShared === "boolean" ? providerBudget.explicitlyShared : null,
      referenceCount: finiteNumber(providerBudget.referenceCount),
      hasRecommendedBudget: typeof providerBudget.hasRecommendedBudget === "boolean" ? providerBudget.hasRecommendedBudget : null,
      recommendedBudgetAmountMicros: finiteNumber(providerBudget.recommendedBudgetAmountMicros),
    };
    const resolvedCurrency = stringValue(asRecord(budgetRow.customer).currencyCode) ?? currency;

    return buildGoogleCampaignBudgetGuidance({
      budget,
      currency: resolvedCurrency,
      recommendations: [],
      fetchedAt,
      scope,
    });
  } catch (error) {
    return buildWithheldCampaignBudgetGuidance(
      "googleAds",
      currency,
      fetchedAt,
      "Google Ads provider-native budget guidance could not be verified: "
        + (error instanceof Error ? error.message : "the provider request failed.")
        + " No campaign budget was changed.",
      scope,
    );
  }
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
  let conversionMetricsComparable = Boolean(
    current.period.attributionSetting
    && previous.period.attributionSetting
    && current.period.attributionSetting === previous.period.attributionSetting
    && current.period.currency
    && current.period.currency === previous.period.currency
    && current.period.timezone
    && current.period.timezone === previous.period.timezone
    && current.period.source.attributionReportTime === previous.period.source.attributionReportTime
  );
  if (provider === "googleAds") {
    const currentGoogleAttribution = current.attributionContext;
    const previousGoogleAttribution = previous.attributionContext;
    if (
      currentGoogleAttribution?.status === "current_configuration_resolved"
      && previousGoogleAttribution?.status === "current_configuration_resolved"
    ) {
      if (
        currentGoogleAttribution.currentSettingsFingerprint
        && currentGoogleAttribution.currentSettingsFingerprint === previousGoogleAttribution.currentSettingsFingerprint
      ) {
        const note = "The same current Google Ads conversion-action settings were returned for both attribution lookups, but the API does not establish which lookback-window and goal settings applied when historical conversions were recorded. CPA and ROAS remain withheld.";
        current.limitations.push(note);
        previous.limitations.push(note);
      } else {
        const note = "Google Ads returned different conversion-action settings between the two attribution lookups. CPA and ROAS remain withheld.";
        current.limitations.push(note);
        previous.limitations.push(note);
      }
    } else if (
      currentGoogleAttribution?.status === "no_conversion_activity"
      || previousGoogleAttribution?.status === "no_conversion_activity"
    ) {
      const note = "At least one Google Ads reporting period has no conversion activity to compare. Conversion-efficiency metrics are not available for a zero-conversion period.";
      current.limitations.push(note);
      previous.limitations.push(note);
    }
  }
  if (provider === "metaAds" && conversionMetricsComparable) {
    const detailRowsForAttribution = (
      hierarchyRows: typeof currentHierarchy,
      segmentSources: SegmentSourceMap,
    ): JsonRecord[] => [
      ...hierarchyRows.adSets,
      ...hierarchyRows.ads,
      ...Object.values(segmentSources).flatMap((sources) =>
        sources.flatMap((source) => source.rows.map((row) => asRecord(row.row))),
      ),
    ];
    const currentDetailAttributionMatches = metaAttributionRowsMatchSetting(
      detailRowsForAttribution(currentHierarchy, currentSegmentResult),
      current.period.attributionSetting,
    );
    const previousDetailAttributionMatches = metaAttributionRowsMatchSetting(
      detailRowsForAttribution(previousHierarchy, previousSegmentResult),
      previous.period.attributionSetting,
    );
    if (!currentDetailAttributionMatches || !previousDetailAttributionMatches) {
      conversionMetricsComparable = false;
      const attributionDetailLimitation = "Meta ad-set, ad or segment rows did not return the same concrete attribution setting as the campaign snapshot. CPA and ROAS are withheld.";
      current.limitations.push(attributionDetailLimitation);
      previous.limitations.push(attributionDetailLimitation);
    }
  }
  if (!conversionMetricsComparable) {
    current.metrics = withholdConversionEfficiency(current.metrics);
    previous.metrics = withholdConversionEfficiency(previous.metrics);
    current.trend = current.trend?.map((point) => ({
      ...point,
      metrics: withholdConversionEfficiency(point.metrics),
    }));
    previous.trend = previous.trend?.map((point) => ({
      ...point,
      metrics: withholdConversionEfficiency(point.metrics),
    }));
  }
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
    conversionMetricsComparable,
    currentPartial: current.partial || currentHierarchy.partial || (provider === "googleAds" && /PERFORMANCE_MAX/.test((current.objective ?? "").toUpperCase()) && currentHierarchy.assetGroupPartial),
    previousPartial: previous.partial || previousHierarchy.partial || (provider === "googleAds" && /PERFORMANCE_MAX/.test((previous.objective ?? "").toUpperCase()) && previousHierarchy.assetGroupPartial),
    limitations: [...currentHierarchy.limitations, ...previousHierarchy.limitations],
    scope: {
      accountId: current.accountId,
      campaignId: current.campaignId,
      reportingPeriod: current.period,
    },
  });
  const hierarchyPartial = currentHierarchy.partial
    || previousHierarchy.partial
    || (provider === "googleAds" && /PERFORMANCE_MAX/.test((current.objective ?? "").toUpperCase()) && currentHierarchy.assetGroupPartial)
    || (provider === "googleAds" && /PERFORMANCE_MAX/.test((previous.objective ?? "").toUpperCase()) && previousHierarchy.assetGroupPartial);
  const segments = buildCampaignInsightSegmentAnalysis({
    provider,
    objective: current.objective,
    campaignMetrics: current.metrics,
    currentSources: currentSegmentResult,
    previousSources: previousSegmentResult,
    conversionMetricsComparable,
  });
  // Unsupported and not-applicable dimensions are disclosed but do not reduce coverage.
  // Unavailable/error sources and truncated reports mean applicable data is incomplete.
  const segmentPartial = Object.values(segments).some((item) =>
    item.partial || item.status === "partial" || item.status === "unavailable" || item.status === "error",
  );
  const segmentReasons = Object.values(segments).flatMap((item) => item.limitations);
  const budgetGuidance = await loadCampaignBudgetGuidance(
    userId,
    provider,
    campaignId,
    account,
    current.period.currency,
    {
      accountId: current.accountId,
      campaignId: current.campaignId,
      reportingPeriod: {
        since: current.period.since,
        until: current.period.until,
        timezone: current.period.timezone,
        currency: current.period.currency,
      },
    },
  );
  let providerRecommendations: JsonRecord[] = [];
  let providerRecommendationLimitations: string[] = [];
  if (provider === "googleAds") {
    try {
      providerRecommendations = await loadGoogleCampaignProviderRecommendations(
        userId,
        account.externalAccountId,
        campaignId,
        current.period.currency,
      );
    } catch (error) {
      providerRecommendationLimitations.push(
        "Google Ads provider-native optimization recommendations could not be loaded: "
        + (error instanceof Error ? error.message : "the provider request failed."),
      );
    }
  }
  return {
    ...analysis,
    coverage: {
      complete: analysis.coverage.complete && !hierarchyPartial && !segmentPartial,
      reasons: [...new Set([...analysis.coverage.reasons, ...segmentReasons])],
    },
    hierarchy,
    segments,
    budgetGuidance,
    providerRecommendations,
    providerRecommendationLimitations,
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


function parseDemoMetrics(value: unknown, fieldName: string): CampaignInsightSnapshot["metrics"] {
  const record = asRecord(value);
  const keys = [
    "spend", "impressions", "reach", "frequency", "clicks", "linkClicks",
    "ctr", "cpm", "cpc", "conversions", "conversionValue", "cpa", "roas",
  ] as const;
  const metrics: Partial<CampaignInsightSnapshot["metrics"]> = {};
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      throw new CampaignInsightsRouteError(fieldName + "." + key + " is required.");
    }
    const metric = record[key];
    if (metric === null) {
      metrics[key] = null;
      continue;
    }
    if (
      typeof metric !== "number"
      || !Number.isFinite(metric)
      || metric < 0
      || metric > 1_000_000_000_000
    ) {
      throw new CampaignInsightsRouteError(fieldName + "." + key + " must be a finite, non-negative number or null.");
    }
    metrics[key] = metric;
  }
  return metrics as CampaignInsightSnapshot["metrics"];
}

router.post("/demo/analyze", campaignInsightsAiLimiter, async (req: Request, res: Response) => {
  const userId = requireUser(req, res);
  if (!userId) return;
  try {
    const body = asRecord(req.body);
    const provider = parseProvider(String(body.provider ?? ""));
    const range = getRequestedRange(req, "Asia/Kolkata");
    const currentMetrics = parseDemoMetrics(body.currentMetrics, "currentMetrics");
    const previousMetrics = parseDemoMetrics(body.previousMetrics, "previousMetrics");
    const analysis = buildCampaignInsightDemoAnalysis({
      provider,
      range,
      currentMetrics,
      previousMetrics,
    });
    analysis.coverage = {
      complete: false,
      reasons: [...new Set([
        ...analysis.coverage.reasons,
        "Synthetic customer-simulation inputs only; no provider account or API was queried.",
      ])],
    };
    const narrative = await generateCampaignInsightNarrative(analysis, {
      userId,
      requestId: stringValue(req.header("x-request-id")) ?? undefined,
      analysisMode: "customer_simulation",
    });
    return res.status(200).json({
      success: true,
      analysis,
      narrative,
      source: "synthetic-demo",
    });
  } catch (error) {
    const statusCode = error instanceof CampaignInsightsRouteError
      ? error.statusCode
      : (error && typeof error === "object" && "statusCode" in error && typeof error.statusCode === "number" ? error.statusCode : 502);
    return res.status(statusCode).json({
      success: false,
      message: error instanceof Error ? error.message : "Demo campaign insight analysis could not be generated.",
    });
  }
});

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

function sendTargetsError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof CampaignInsightsRouteError) {
    return res.status(error.statusCode).json({ success: false, message: error.message });
  }
  if (error instanceof CampaignInsightTargetsValidationError) {
    return res.status(400).json({ success: false, message: error.message });
  }
  return res.status(500).json({ success: false, message: fallbackMessage });
}

// Advertiser-supplied targets for one campaign. Stored per user, selected account and campaign.
router.get("/:provider/:campaignId/targets", async (req: Request, res: Response) => {
  const userId = requireUser(req, res);
  if (!userId) return;
  try {
    const provider = parseProvider(String(req.params.provider));
    const campaignId = parseCampaignId(String(req.params.campaignId), provider);
    const account = await getSelectedAccount(userId, provider);
    const targets = await getCampaignInsightTargets({
      userId,
      provider,
      accountId: String(account.externalAccountId),
      campaignId,
    });
    return res.status(200).json({ success: true, targets });
  } catch (error) {
    return sendTargetsError(res, error, "Campaign targets could not be loaded.");
  }
});

router.put("/:provider/:campaignId/targets", async (req: Request, res: Response) => {
  const userId = requireUser(req, res);
  if (!userId) return;
  try {
    const provider = parseProvider(String(req.params.provider));
    const campaignId = parseCampaignId(String(req.params.campaignId), provider);
    const values = parseCampaignInsightTargets(req.body);
    const account = await getSelectedAccount(userId, provider);
    const targets = await saveCampaignInsightTargets(
      { userId, provider, accountId: String(account.externalAccountId), campaignId },
      values,
      stringValue(account.currency) ?? null,
    );
    return res.status(200).json({ success: true, targets });
  } catch (error) {
    return sendTargetsError(res, error, "Campaign targets could not be saved.");
  }
});

router.post("/:provider/:campaignId/analyze", campaignInsightsAiLimiter, async (req: Request, res: Response) => {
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
      analysisMode: "live",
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


/**
 * Apply only a fresh, provider-native Google Ads daily budget recommendation.
 * AI prose and demo recommendations are never accepted as provider mutations.
 */
router.post("/:provider/:campaignId/apply-budget", async (req: Request, res: Response) => {
  const userId = requireUser(req, res);
  if (!userId) return;
  try {
    const provider = parseProvider(String(req.params.provider));
    if (provider !== "googleAds") {
      throw new CampaignInsightsRouteError(
        "Applying campaign budget guidance is currently supported only for Google Ads provider-native recommendations.",
        409,
      );
    }
    const campaignId = parseCampaignId(String(req.params.campaignId), provider);
    const body = asRecord(req.body);
    const mode = stringValue(body.mode);
    if (mode !== "preview" && mode !== "apply") {
      throw new CampaignInsightsRouteError("mode must be preview or apply.");
    }
    if (mode === "apply" && body.confirm !== true) {
      throw new CampaignInsightsRouteError("Explicit advertiser confirmation is required before applying a budget change.", 400);
    }
    const requestId = stringValue(req.get("Idempotency-Key")) ?? stringValue(req.get("x-request-id"));
    if (mode === "apply" && !requestId) {
      throw new CampaignInsightsRouteError("An Idempotency-Key is required when applying a budget change.", 400);
    }

    const account = await getSelectedAccount(userId, provider);
    const range = getRequestedRange(req, stringValue(account.timezone));
    const report = await buildReport(userId, provider, campaignId, range, account);
    const guidance = report.budgetGuidance;
    if (
      !guidance
      || guidance.status !== "recommended"
      || guidance.source !== "google_ads_recommendation"
      || guidance.confidence !== "provider_native"
      || guidance.freshness !== "fresh"
      || guidance.sampleSufficiency !== "sufficient"
      || guidance.recommendedDailyAmount === null
      || guidance.currentDailyAmount === null
    ) {
      throw new CampaignInsightsRouteError(
        "No fresh, eligible Google Ads provider-native budget recommendation is available. Nothing was changed.",
        409,
      );
    }

    const normalizeAccountId = (value: string | null | undefined) => (value ?? "").replace(/\D/g, "");
    if (
      normalizeAccountId(guidance.accountId) !== normalizeAccountId(account.externalAccountId)
      || guidance.campaignId !== campaignId
    ) {
      throw new CampaignInsightsRouteError(
        "The budget recommendation no longer matches the selected Google Ads account and campaign. Refresh before continuing.",
        409,
      );
    }

    const amount = typeof body.budgetAmount === "number" && Number.isFinite(body.budgetAmount)
      ? body.budgetAmount
      : null;
    const expectedCurrent = typeof body.expectedCurrentDailyAmount === "number" && Number.isFinite(body.expectedCurrentDailyAmount)
      ? body.expectedCurrentDailyAmount
      : null;
    if (
      amount === null
      || expectedCurrent === null
      || Math.abs(amount - guidance.recommendedDailyAmount) > 0.000001
      || Math.abs(expectedCurrent - guidance.currentDailyAmount) > 0.000001
      || amount <= expectedCurrent
    ) {
      throw new CampaignInsightsRouteError(
        "The proposed amount does not match the latest provider-native recommendation. Refresh the report and review the updated values.",
        409,
      );
    }

    const applyInput = {
      budgetAmount: amount,
      expectedCurrentBudgetAmount: expectedCurrent,
      ...(requestId ? { idempotencyKey: requestId } : {}),
    };
    // Always rerun provider-side validateOnly immediately before returning a preview
    // or attempting the explicitly confirmed mutation.
    await updateGoogleAdsCampaignConfiguration(
      userId,
      campaignId,
      account.externalAccountId,
      applyInput,
      true,
    );

    const change = {
      provider: "googleAds" as const,
      campaignId,
      accountId: account.externalAccountId,
      currency: guidance.currency,
      period: "DAILY" as const,
      currentAmount: guidance.currentDailyAmount,
      proposedAmount: guidance.recommendedDailyAmount,
    };

    if (mode === "preview") {
      return res.status(200).json({
        success: true,
        mode: "preview",
        providerValidated: true,
        message: "Google Ads validated this budget change. The campaign has not been modified.",
        change,
      });
    }

    await updateGoogleAdsCampaignConfiguration(
      userId,
      campaignId,
      account.externalAccountId,
      applyInput,
      false,
    );

    let auditRecorded = false;
    try {
      const audit = await CampaignModel.updateOne(
        {
          ownerUserId: userId,
          "providers.googleAds.providerCampaignId": campaignId,
          "providers.googleAds.accountId": account.externalAccountId,
        },
        {
          $set: {
            "providers.googleAds.configuration.budgetAmount": amount,
            "providers.googleAds.lastSyncedAt": new Date(),
          },
          $push: {
            auditTrail: {
              at: new Date(),
              actorUserId: userId,
              action: "EDIT",
              provider: "googleAds",
              providerCampaignId: campaignId,
              providerResourceNames: [],
              requestId,
              outcome: "SUCCEEDED",
              detail: "Applied a fresh provider-native daily budget recommendation after explicit advertiser approval.",
            },
          },
        },
      ).exec();
      auditRecorded = audit.matchedCount > 0;
    } catch (auditError) {
      console.error("[Campaign insight budget audit failed]", {
        campaignId,
        requestId,
        errorName: auditError instanceof Error ? auditError.name : "UnknownError",
      });
    }

    return res.status(200).json({
      success: true,
      mode: "applied",
      applied: true,
      auditRecorded,
      message: "The approved Google Ads daily budget change was applied.",
      change,
    });
  } catch (error) {
    const statusCode = error instanceof CampaignInsightsRouteError
      ? error.statusCode
      : (error && typeof error === "object" && "statusCode" in error && typeof error.statusCode === "number" ? error.statusCode : 502);
    return res.status(statusCode).json({
      success: false,
      message: error instanceof Error ? error.message : "The campaign budget recommendation could not be processed.",
    });
  }
});




/**
 * Apply one active, Google-authored campaign recommendation. RecommendationService
 * has no validateOnly option, so preview only re-reads the selected-account
 * recommendation and verifies that it is still active and campaign-scoped.
 */
router.post("/:provider/:campaignId/apply-provider-recommendation", async (req: Request, res: Response) => {
  const userId = requireUser(req, res);
  if (!userId) return;
  try {
    const provider = parseProvider(String(req.params.provider));
    if (provider !== "googleAds") {
      throw new CampaignInsightsRouteError(
        "Provider-native recommendation application is currently supported only for Google Ads. Meta recommendations remain review-only.",
        409,
      );
    }
    const campaignId = parseCampaignId(String(req.params.campaignId), provider);
    const body = asRecord(req.body);
    const mode = stringValue(body.mode);
    if (mode !== "preview" && mode !== "apply") {
      throw new CampaignInsightsRouteError("mode must be preview or apply.");
    }
    if (mode === "apply" && body.confirm !== true) {
      throw new CampaignInsightsRouteError("Explicit advertiser confirmation is required before applying this recommendation.", 400);
    }
    const requestId = stringValue(req.get("Idempotency-Key"));
    if (mode === "apply" && !requestId) {
      throw new CampaignInsightsRouteError("An Idempotency-Key is required when applying a provider recommendation.", 400);
    }

    const account = await getSelectedAccount(userId, provider);
    const context = await getGoogleAdsCreationContext(userId, account.externalAccountId);
    const recommendationResourceName = stringValue(body.recommendationResourceName);
    if (!recommendationResourceName) {
      throw new CampaignInsightsRouteError("A Google Ads recommendation resource name is required.");
    }
    const activeRecommendation = await getActiveGoogleCampaignProviderRecommendation(
      context,
      campaignId,
      recommendationResourceName,
    );
    const typeCopy = GOOGLE_CAMPAIGN_RECOMMENDATION_COPY[activeRecommendation.type] ?? {
      title: activeRecommendation.type.replace(/_/g, " "),
      description: "Google Ads returned an active provider-native recommendation for this campaign.",
    };
    const preview = {
      provider: "googleAds" as const,
      campaignId,
      accountId: account.externalAccountId,
      recommendationResourceName: activeRecommendation.resourceName,
      recommendationType: activeRecommendation.type,
      title: typeCopy.title,
      description: typeCopy.description,
      adGroupResourceName: activeRecommendation.adGroupResourceName,
      details: activeRecommendation.details,
      impactEstimate: activeRecommendation.impactEstimate,
      impactEstimateNote: activeRecommendation.impactEstimateNote,
    };

    if (mode === "preview") {
      return res.status(200).json({
        success: true,
        mode: "preview",
        previewValidated: true,
        message: "Google Ads confirms this recommendation is still active for the selected campaign. This is a fresh availability check, not a mutate dry-run; Google does not expose validateOnly for ApplyRecommendation.",
        preview,
      });
    }

    // Re-fetch immediately before applying. A recommendation may be refreshed,
    // invalidated or applied by another user between the preview and approval.
    const latestRecommendation = await getActiveGoogleCampaignProviderRecommendation(
      context,
      campaignId,
      recommendationResourceName,
    );
    if (latestRecommendation.type !== activeRecommendation.type) {
      throw new CampaignInsightsRouteError("The recommendation type changed after preview. Refresh the report before applying.", 409);
    }

    const response = asRecord(await requestGoogleAdsJson<unknown>({
      url: "https://googleads.googleapis.com/" + context.apiVersion + "/customers/" + context.customerId + "/recommendations:apply",
      accessToken: context.accessToken,
      loginCustomerId: process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID?.trim() || undefined,
      method: "POST",
      body: {
        operations: [{
          resourceName: latestRecommendation.resourceName,
          ...(Object.keys(latestRecommendation.applyParameters).length
            ? { ...latestRecommendation.applyParameters }
            : {}),
        }],
        partialFailure: false,
      },
      timeoutMs: 30_000,
    }));
    const results = Array.isArray(response.results) ? response.results : [];
    if (results.length === 0) {
      throw new CampaignInsightsRouteError("Google Ads did not return an applied recommendation result. Refresh the report to verify the current campaign state.", 502, response);
    }

    let auditRecorded = false;
    try {
      const audit = await CampaignModel.updateOne(
        {
          ownerUserId: userId,
          "providers.googleAds.providerCampaignId": campaignId,
          "providers.googleAds.accountId": account.externalAccountId,
        },
        {
          $set: { "providers.googleAds.lastSyncedAt": new Date() },
          $push: {
            auditTrail: {
              at: new Date(),
              actorUserId: userId,
              action: "EDIT",
              provider: "googleAds",
              providerCampaignId: campaignId,
              providerResourceNames: [activeRecommendation.resourceName],
              requestId,
              outcome: "SUCCEEDED",
              detail: "Applied Google Ads provider-native " + activeRecommendation.type + " recommendation after explicit advertiser approval.",
            },
          },
        },
      ).exec();
      auditRecorded = audit.matchedCount > 0;
    } catch (auditError) {
      console.error("[Campaign insight provider recommendation audit failed]", {
        campaignId,
        recommendationType: activeRecommendation.type,
        requestId,
        errorName: auditError instanceof Error ? auditError.name : "UnknownError",
      });
    }

    return res.status(200).json({
      success: true,
      mode: "applied",
      applied: true,
      auditRecorded,
      message: "Google Ads applied the provider-native recommendation. Refresh the report to see the updated recommendations and campaign state.",
      preview,
    });
  } catch (error) {
    const statusCode = error instanceof CampaignInsightsRouteError
      ? error.statusCode
      : (error && typeof error === "object" && "statusCode" in error && typeof error.statusCode === "number" ? error.statusCode : 502);
    return res.status(statusCode).json({
      success: false,
      message: error instanceof Error ? error.message : "The Google Ads recommendation could not be applied.",
    });
  }
});


/**
 * Resume a paused Google Ads campaign after provider validation and explicit
 * advertiser approval. This is a delivery-status action, not a performance
 * recommendation; it is available even when the reporting period has no data.
 */
router.post("/:provider/:campaignId/enable-paused", async (req: Request, res: Response) => {
  const userId = requireUser(req, res);
  if (!userId) return;
  try {
    const provider = parseProvider(String(req.params.provider));
    if (provider !== "googleAds") {
      throw new CampaignInsightsRouteError(
        "The guarded enable flow is currently available only for Google Ads.",
        409,
      );
    }

    const campaignId = parseCampaignId(String(req.params.campaignId), provider);
    const body = asRecord(req.body);
    const mode = stringValue(body.mode);
    if (mode !== "preview" && mode !== "apply") {
      throw new CampaignInsightsRouteError("mode must be preview or apply.");
    }
    if (mode === "apply" && body.confirm !== true) {
      throw new CampaignInsightsRouteError("Explicit advertiser confirmation is required before enabling delivery.", 400);
    }

    const requestId = stringValue(req.get("Idempotency-Key")) ?? stringValue(req.get("x-request-id"));
    if (mode === "apply" && !requestId) {
      throw new CampaignInsightsRouteError("An Idempotency-Key is required when enabling a campaign.", 400);
    }

    const account = await getSelectedAccount(userId, provider);
    const customerId = account.externalAccountId.replace(/\D/g, "");
    if (!/^\d+$/.test(customerId)) {
      throw new CampaignInsightsRouteError("The selected Google Ads account ID is invalid.", 409);
    }
    const customerResourceName = "customers/" + customerId;

    const currentStatus = await getGoogleAdsCampaignStatus(userId, campaignId, customerResourceName);
    if (String(currentStatus ?? "").toUpperCase() !== "PAUSED") {
      throw new CampaignInsightsRouteError(
        "This Google Ads campaign is no longer paused. Refresh its status before continuing.",
        409,
      );
    }

    if (mode === "preview") {
      const validation = await updateGoogleAdsStatus(
        campaignId,
        "ENABLED",
        userId,
        customerResourceName,
        true,
      );
      return res.status(200).json({
        success: true,
        mode: "preview",
        providerValidated: true,
        message: "Google Ads validated the enable request. The campaign remains paused.",
        campaignId,
        accountId: account.externalAccountId,
        fromStatus: "PAUSED",
        toStatus: "ENABLED",
        providerResponse: validation,
      });
    }

    // Re-read status immediately before the real mutation to prevent a stale
    // preview from enabling a campaign whose state changed in the meantime.
    const latestStatus = await getGoogleAdsCampaignStatus(userId, campaignId, customerResourceName);
    if (String(latestStatus ?? "").toUpperCase() !== "PAUSED") {
      throw new CampaignInsightsRouteError(
        "The campaign status changed after preview. Refresh the page before applying this action.",
        409,
      );
    }

    await updateGoogleAdsStatus(
      campaignId,
      "ENABLED",
      userId,
      customerResourceName,
      false,
    );

    let auditRecorded = false;
    try {
      const audit = await CampaignModel.updateOne(
        {
          ownerUserId: userId,
          "providers.googleAds.providerCampaignId": campaignId,
          "providers.googleAds.accountId": account.externalAccountId,
        },
        {
          $set: {
            "providers.googleAds.deliveryStatus": "ENABLED",
            "providers.googleAds.providerStatus": "ENABLED",
            "providers.googleAds.configuration.campaign.status": "ENABLED",
            "providers.googleAds.lastSyncedAt": new Date(),
          },
          $push: {
            auditTrail: {
              at: new Date(),
              actorUserId: userId,
              action: "RESUME",
              provider: "googleAds",
              providerCampaignId: campaignId,
              providerResourceNames: [],
              requestId,
              outcome: "SUCCEEDED",
              detail: "Enabled a paused Google Ads campaign after provider validation and explicit advertiser approval.",
            },
          },
        },
      ).exec();
      auditRecorded = audit.matchedCount > 0;
    } catch (auditError) {
      console.error("[Campaign insight enable audit failed]", {
        campaignId,
        requestId,
        errorName: auditError instanceof Error ? auditError.name : "UnknownError",
      });
    }

    return res.status(200).json({
      success: true,
      mode: "applied",
      applied: true,
      auditRecorded,
      message: "The paused Google Ads campaign was enabled. Its existing budget and other settings were not changed.",
      campaignId,
      accountId: account.externalAccountId,
      fromStatus: "PAUSED",
      toStatus: "ENABLED",
    });
  } catch (error) {
    const statusCode = error instanceof CampaignInsightsRouteError
      ? error.statusCode
      : (error && typeof error === "object" && "statusCode" in error && typeof error.statusCode === "number" ? error.statusCode : 502);
    return res.status(statusCode).json({
      success: false,
      message: error instanceof Error ? error.message : "The campaign could not be enabled.",
    });
  }
});

export default router;
