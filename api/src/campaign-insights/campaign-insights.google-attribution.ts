export type GoogleAttributionContextStatus =
  | "current_configuration_resolved"
  | "no_conversion_activity"
  | "unresolved"
  | "unavailable";

export interface GoogleConversionActionAttribution {
  id: string;
  resourceName: string;
  name: string | null;
  status: string | null;
  type: string | null;
  category: string | null;
  origin: string | null;
  attributionModel: string | null;
  dataDrivenModelStatus: string | null;
  clickThroughLookbackDays: number | null;
  viewThroughLookbackDays: number | null;
  countingType: string | null;
  primaryForGoal: boolean | null;
  includeInConversionsMetric: boolean | null;
  defaultValue: number | null;
  defaultCurrencyCode: string | null;
  alwaysUseDefaultValue: boolean | null;
  conversions: number;
  conversionValue: number;
}

export interface GoogleCampaignConversionGoal {
  category: string;
  origin: string;
  biddable: boolean;
}

export interface GoogleCampaignGoalConfiguration {
  status: "resolved" | "unavailable";
  goalConfigLevel: "CUSTOMER" | "CAMPAIGN" | null;
  customGoalName: string | null;
  customGoalStatus: string | null;
  customGoalActionResourceNames: string[];
  campaignGoals: GoogleCampaignConversionGoal[];
  limitations: string[];
}

export interface GoogleCampaignAttributionContext {
  status: GoogleAttributionContextStatus;
  actionCount: number;
  conversionCustomerId: string | null;
  conversionTrackingStatus: string | null;
  actions: GoogleConversionActionAttribution[];
  goalConfiguration: GoogleCampaignGoalConfiguration;
  currentSettingsFingerprint: string | null;
  /** Google Ads does not expose historical conversion-action/goal settings for these reporting periods. */
  historicalSettingsVerified: false;
  limitations: string[];
}

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : {};
}

function textValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function finiteNumber(value: unknown): number | null {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value)
      : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function nonNegativeNumber(value: unknown): number | null {
  const parsed = finiteNumber(value);
  return parsed !== null && parsed >= 0 ? parsed : null;
}

function positiveInteger(value: unknown): number | null {
  const parsed = finiteNumber(value);
  return parsed !== null && Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function actionIdFromResourceName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = value.match(/^customers\/\d+\/conversionActions\/(\d+)$/);
  return match?.[1] ?? null;
}

function isCallConversionAction(type: string | null): boolean {
  return type === "AD_CALL" || type === "WEBSITE_CALL";
}

function customerIdFromActionResource(value: unknown): string | null {
  if (!actionIdFromResourceName(value) || typeof value !== "string") return null;
  return value.split("/")[1] ?? null;
}

const SUPPORTED_ATTRIBUTION_MODELS = new Set([
  "EXTERNAL",
  "GOOGLE_ADS_LAST_CLICK",
  "GOOGLE_SEARCH_ATTRIBUTION_DATA_DRIVEN",
  "GOOGLE_SEARCH_ATTRIBUTION_FIRST_CLICK",
  "GOOGLE_SEARCH_ATTRIBUTION_LINEAR",
  "GOOGLE_SEARCH_ATTRIBUTION_POSITION_BASED",
  "GOOGLE_SEARCH_ATTRIBUTION_TIME_DECAY",
]);

function isKnownAttributionModel(value: string | null): boolean {
  return Boolean(value && SUPPORTED_ATTRIBUTION_MODELS.has(value.toUpperCase()));
}

/** Resolves the account that owns conversion actions, including cross-account tracking. */
export function buildGoogleConversionTrackingSettingQuery(): string {
  return [
    "SELECT customer.conversion_tracking_setting.google_ads_conversion_customer,",
    "customer.conversion_tracking_setting.conversion_tracking_status,",
    "customer.conversion_tracking_setting.cross_account_conversion_tracking_id",
    "FROM customer",
  ].join(" ");
}

/** GAQL query for the conversion actions which actually contributed to Conversions in one period. */
export function buildGoogleCampaignConversionActionQuery(
  campaignId: string,
  range: { since: string; until: string },
): string {
  if (!/^\d+$/.test(campaignId)) {
    throw new Error("A numeric Google Ads campaign ID is required.");
  }
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(range.since)
    || !/^\d{4}-\d{2}-\d{2}$/.test(range.until)
    || range.since > range.until
  ) {
    throw new Error("A valid Google Ads reporting date range is required.");
  }
  return [
    "SELECT segments.conversion_action, metrics.conversions, metrics.conversions_value",
    "FROM campaign",
    "WHERE campaign.id = " + campaignId
      + " AND segments.date BETWEEN '" + range.since + "' AND '" + range.until + "'",
    "ORDER BY segments.conversion_action",
  ].join(" ");
}

/** Metadata query is restricted to action IDs observed in the campaign's own conversion rows. */
export function buildGoogleConversionActionMetadataQuery(actionIds: string[]): string {
  const ids = [...new Set(actionIds)];
  if (!ids.length) throw new Error("At least one Google Ads conversion-action ID is required.");
  if (ids.some((id) => !/^\d+$/.test(id))) {
    throw new Error("Google Ads conversion-action IDs must be numeric.");
  }
  return [
    "SELECT conversion_action.id, conversion_action.resource_name, conversion_action.name,",
    "conversion_action.status, conversion_action.type, conversion_action.category, conversion_action.origin,",
    "conversion_action.attribution_model_settings.attribution_model,",
    "conversion_action.attribution_model_settings.data_driven_model_status,",
    "conversion_action.click_through_lookback_window_days,",
    "conversion_action.view_through_lookback_window_days,",
    "conversion_action.counting_type, conversion_action.primary_for_goal,",
    "conversion_action.include_in_conversions_metric,",
    "conversion_action.value_settings.default_value,",
    "conversion_action.value_settings.default_currency_code,",
    "conversion_action.value_settings.always_use_default_value",
    "FROM conversion_action",
    "WHERE conversion_action.id IN (" + ids.join(", ") + ")",
    "ORDER BY conversion_action.id",
  ].join(" ");
}

/** Reads the campaign's goal source and any attached custom goal without mutating provider state. */
export function buildGoogleCampaignGoalConfigurationQuery(campaignId: string): string {
  if (!/^\d+$/.test(campaignId)) {
    throw new Error("A numeric Google Ads campaign ID is required.");
  }
  return [
    "SELECT conversion_goal_campaign_config.campaign,",
    "conversion_goal_campaign_config.custom_conversion_goal,",
    "conversion_goal_campaign_config.goal_config_level,",
    "custom_conversion_goal.name, custom_conversion_goal.status,",
    "custom_conversion_goal.conversion_actions",
    "FROM conversion_goal_campaign_config",
    "WHERE campaign.id = " + campaignId,
  ].join(" ");
}

/** Reads the effective standard campaign goal switches (category/origin biddability). */
export function buildGoogleCampaignConversionGoalsQuery(campaignId: string): string {
  if (!/^\d+$/.test(campaignId)) {
    throw new Error("A numeric Google Ads campaign ID is required.");
  }
  return [
    "SELECT campaign_conversion_goal.campaign,",
    "campaign_conversion_goal.category, campaign_conversion_goal.origin,",
    "campaign_conversion_goal.biddable",
    "FROM campaign_conversion_goal",
    "WHERE campaign.id = " + campaignId,
    "ORDER BY campaign_conversion_goal.category, campaign_conversion_goal.origin",
  ].join(" ");
}

function resolvedAction(
  raw: JsonRecord,
  conversions: number,
  conversionValue: number,
): GoogleConversionActionAttribution | null {
  const action = asRecord(raw.conversionAction);
  const id = textValue(action.id);
  const resourceName = textValue(action.resourceName);
  if (!id || !/^\d+$/.test(id) || !resourceName || actionIdFromResourceName(resourceName) !== id) {
    return null;
  }
  const type = textValue(action.type)?.toUpperCase() ?? null;
  const modelSettings = asRecord(action.attributionModelSettings);
  const valueSettings = asRecord(action.valueSettings);
  return {
    id,
    resourceName,
    name: textValue(action.name),
    status: textValue(action.status)?.toUpperCase() ?? null,
    type,
    category: textValue(action.category)?.toUpperCase() ?? null,
    origin: textValue(action.origin)?.toUpperCase() ?? null,
    attributionModel: textValue(modelSettings.attributionModel)?.toUpperCase() ?? null,
    dataDrivenModelStatus: textValue(modelSettings.dataDrivenModelStatus)?.toUpperCase() ?? null,
    clickThroughLookbackDays: positiveInteger(action.clickThroughLookbackWindowDays),
    viewThroughLookbackDays: positiveInteger(action.viewThroughLookbackWindowDays),
    countingType: textValue(action.countingType)?.toUpperCase() ?? null,
    primaryForGoal: typeof action.primaryForGoal === "boolean" ? action.primaryForGoal : null,
    includeInConversionsMetric: typeof action.includeInConversionsMetric === "boolean"
      ? action.includeInConversionsMetric
      : null,
    defaultValue: nonNegativeNumber(valueSettings.defaultValue),
    defaultCurrencyCode: textValue(valueSettings.defaultCurrencyCode)?.toUpperCase() ?? null,
    alwaysUseDefaultValue: typeof valueSettings.alwaysUseDefaultValue === "boolean"
      ? valueSettings.alwaysUseDefaultValue
      : null,
    conversions,
    conversionValue,
  };
}

function totalsMatch(actual: number, expected: number): boolean {
  const tolerance = Math.max(0.01, Math.abs(expected) * 0.001);
  return Math.abs(actual - expected) <= tolerance;
}

function settingsFingerprint(
  actions: GoogleConversionActionAttribution[],
  goalConfiguration: GoogleCampaignGoalConfiguration,
): string {
  return JSON.stringify({
    actions: actions
      .map((action) => ({
        id: action.id,
        status: action.status,
        type: action.type,
        category: action.category,
        origin: action.origin,
        attributionModel: action.attributionModel,
        dataDrivenModelStatus: action.dataDrivenModelStatus,
        clickThroughLookbackDays: action.clickThroughLookbackDays,
        viewThroughLookbackDays: action.viewThroughLookbackDays,
        countingType: action.countingType,
        primaryForGoal: action.primaryForGoal,
        includeInConversionsMetric: action.includeInConversionsMetric,
        defaultValue: action.defaultValue,
        defaultCurrencyCode: action.defaultCurrencyCode,
        alwaysUseDefaultValue: action.alwaysUseDefaultValue,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    goalConfiguration: goalConfiguration.status === "resolved"
      ? {
          goalConfigLevel: goalConfiguration.goalConfigLevel,
          customGoalName: goalConfiguration.customGoalName,
          customGoalStatus: goalConfiguration.customGoalStatus,
          customGoalActionResourceNames: goalConfiguration.customGoalActionResourceNames,
          campaignGoals: goalConfiguration.campaignGoals,
        }
      : null,
  });
}

function unavailableGoalConfiguration(reason: string): GoogleCampaignGoalConfiguration {
  return {
    status: "unavailable",
    goalConfigLevel: null,
    customGoalName: null,
    customGoalStatus: null,
    customGoalActionResourceNames: [],
    campaignGoals: [],
    limitations: [reason],
  };
}

function resolveGoogleCampaignGoalConfiguration(input: {
  configurationRows: JsonRecord[];
  campaignGoalRows: JsonRecord[];
  campaignId: string | null;
  campaignCustomerId: string | null;
  conversionCustomerId: string | null;
  partial?: boolean;
}): GoogleCampaignGoalConfiguration {
  const unavailable = (reason: string) => unavailableGoalConfiguration(reason);
  if (input.partial) {
    return unavailable("Google Ads campaign goal reports were truncated; optimization-goal context is incomplete.");
  }
  if (!input.campaignId || !/^\d+$/.test(input.campaignId) || !input.campaignCustomerId) {
    return unavailable("The campaign identity needed to verify current Google Ads goal configuration is unavailable.");
  }
  if (input.configurationRows.length !== 1) {
    return unavailable("Google Ads did not return exactly one current goal-configuration row for this campaign.");
  }

  const config = asRecord(input.configurationRows[0]?.conversionGoalCampaignConfig);
  const expectedCampaignResource = "customers/" + input.campaignCustomerId + "/campaigns/" + input.campaignId;
  if (textValue(config.campaign) !== expectedCampaignResource) {
    return unavailable("The goal-configuration row did not match the selected Google Ads campaign.");
  }
  const goalConfigLevel = textValue(config.goalConfigLevel)?.toUpperCase() ?? null;
  if (goalConfigLevel !== "CUSTOMER" && goalConfigLevel !== "CAMPAIGN") {
    return unavailable("Google Ads returned an unknown campaign goal-configuration level.");
  }

  const customGoalResource = textValue(config.customConversionGoal);
  const customGoal = asRecord(input.configurationRows[0]?.customConversionGoal);
  let customGoalName: string | null = null;
  let customGoalStatus: string | null = null;
  let customGoalActionResourceNames: string[] = [];
  if (customGoalResource) {
    const customGoalMatch = customGoalResource.match(/^customers\/(\d+)\/customConversionGoals\/(\d+)$/);
    if (!customGoalMatch || customGoalMatch[1] !== input.conversionCustomerId) {
      return unavailable("The campaign's custom goal is not owned by its configured conversion-tracking customer.");
    }
    customGoalName = textValue(customGoal.name);
    customGoalStatus = textValue(customGoal.status)?.toUpperCase() ?? null;
    if (!customGoalName || !customGoalStatus || !Array.isArray(customGoal.conversionActions)) {
      return unavailable("Google Ads returned an incomplete custom conversion goal for this campaign.");
    }
    const actions = customGoal.conversionActions.map(textValue);
    if (actions.some((resourceName) => {
      if (!resourceName) return true;
      const match = resourceName.match(/^customers\/(\d+)\/conversionActions\/(\d+)$/);
      return !match || match[1] !== input.conversionCustomerId;
    })) {
      return unavailable("The campaign custom goal contains a malformed conversion-action resource or an action owned by another conversion customer.");
    }
    customGoalActionResourceNames = [...new Set(actions as string[])].sort();
  }

  if (!input.campaignGoalRows.length) {
    return unavailable("Google Ads did not return the campaign's effective standard goal category/origin settings.");
  }
  const campaignGoals: GoogleCampaignConversionGoal[] = [];
  for (const row of input.campaignGoalRows) {
    const goal = asRecord(row.campaignConversionGoal);
    if (
      textValue(goal.campaign) !== expectedCampaignResource
      || !textValue(goal.category)
      || !textValue(goal.origin)
      || typeof goal.biddable !== "boolean"
      || ["UNKNOWN", "UNSPECIFIED"].includes(String(goal.category).toUpperCase())
      || ["UNKNOWN", "UNSPECIFIED"].includes(String(goal.origin).toUpperCase())
    ) {
      return unavailable("A campaign goal row was missing its category, origin, biddability or selected campaign identity.");
    }
    campaignGoals.push({
      category: String(goal.category).toUpperCase(),
      origin: String(goal.origin).toUpperCase(),
      biddable: goal.biddable,
    });
  }

  campaignGoals.sort((a, b) =>
    a.category.localeCompare(b.category) || a.origin.localeCompare(b.origin));
  return {
    status: "resolved",
    goalConfigLevel,
    customGoalName,
    customGoalStatus,
    customGoalActionResourceNames,
    campaignGoals,
    limitations: [
      "Campaign goal settings describe current bidding optimization goals; they are separate from the conversion actions included in the Conversions reporting metric.",
      "Google Ads does not expose historical campaign-goal or custom-goal versions for the selected reporting period.",
    ],
  };
}

export function createGoogleAttributionContextUnavailable(
  reason: string,
  conversionCustomerId: string | null = null,
  conversionTrackingStatus: string | null = null,
): GoogleCampaignAttributionContext {
  return {
    status: "unavailable",
    actionCount: 0,
    conversionCustomerId,
    conversionTrackingStatus,
    actions: [],
    goalConfiguration: unavailableGoalConfiguration("Google Ads campaign goal configuration could not be collected."),
    currentSettingsFingerprint: null,
    historicalSettingsVerified: false,
    limitations: [
      "Google Ads conversion-action attribution metadata could not be collected: " + reason,
      "CPA and ROAS remain withheld because conversion attribution has not been verified.",
    ],
  };
}

export function resolveGoogleCampaignAttributionContext(input: {
  actionRows: JsonRecord[];
  metadataRows: JsonRecord[];
  goalConfigurationRows?: JsonRecord[];
  campaignGoalRows?: JsonRecord[];
  campaignId?: string | null;
  campaignCustomerId?: string | null;
  expectedConversions: number | null;
  expectedConversionValue: number | null;
  conversionCustomerId: string | null;
  conversionTrackingStatus: string | null;
  actionRowsPartial?: boolean;
  metadataRowsPartial?: boolean;
  goalRowsPartial?: boolean;
}): GoogleCampaignAttributionContext {
  const {
    actionRows,
    metadataRows,
    goalConfigurationRows = [],
    campaignGoalRows = [],
    campaignId = null,
    campaignCustomerId = null,
    expectedConversions,
    expectedConversionValue,
    conversionCustomerId,
    conversionTrackingStatus,
    actionRowsPartial = false,
    metadataRowsPartial = false,
    goalRowsPartial = false,
  } = input;

  const goalConfiguration = resolveGoogleCampaignGoalConfiguration({
    configurationRows: goalConfigurationRows,
    campaignGoalRows,
    campaignId,
    campaignCustomerId,
    conversionCustomerId,
    partial: goalRowsPartial,
  });

  const unavailable = (reason: string): GoogleCampaignAttributionContext => ({
    status: "unresolved",
    actionCount: 0,
    conversionCustomerId,
    conversionTrackingStatus,
    actions: [],
    goalConfiguration,
    currentSettingsFingerprint: null,
    historicalSettingsVerified: false,
    limitations: [
      reason,
      ...goalConfiguration.limitations,
      "CPA and ROAS remain withheld until the conversion-action attribution context is verified.",
    ],
  });

  if (
    !conversionCustomerId
    || !["CONVERSION_TRACKING_MANAGED_BY_ANOTHER_MANAGER", "CONVERSION_TRACKING_MANAGED_BY_SELF", "CONVERSION_TRACKING_MANAGED_BY_THIS_MANAGER"].includes(conversionTrackingStatus ?? "")
  ) {
    return unavailable("Google Ads did not confirm an active conversion-tracking customer for this account.");
  }
  if (
    expectedConversions === null
    || expectedConversionValue === null
    || expectedConversions < 0
    || expectedConversionValue < 0
  ) {
    return unavailable("Google Ads did not return complete campaign conversion totals for attribution reconciliation.");
  }
  if (actionRowsPartial || metadataRowsPartial) {
    return unavailable("The conversion-action report or metadata query was truncated by the reporting page limit.");
  }

  const totalsByAction = new Map<string, { conversions: number; conversionValue: number }>();
  for (const row of actionRows) {
    const actionResourceName = asRecord(row.segments).conversionAction;
    const id = actionIdFromResourceName(actionResourceName);
    const actionCustomerId = customerIdFromActionResource(actionResourceName);
    if (actionCustomerId !== conversionCustomerId) {
      return unavailable("A contributing conversion action belongs to a different conversion customer than the account's configured conversion-tracking customer.");
    }
    const metrics = asRecord(row.metrics);
    const conversions = nonNegativeNumber(metrics.conversions);
    const conversionValue = nonNegativeNumber(metrics.conversionsValue);
    if (!id || conversions === null || conversionValue === null) {
      return unavailable("A Google Ads conversion-action row was missing its action ID or numeric conversion totals.");
    }
    const current = totalsByAction.get(id) ?? { conversions: 0, conversionValue: 0 };
    current.conversions += conversions;
    current.conversionValue += conversionValue;
    totalsByAction.set(id, current);
  }

  if (totalsByAction.size === 0) {
    if (expectedConversions === 0 && expectedConversionValue === 0) {
      return {
        status: "no_conversion_activity",
        actionCount: 0,
        conversionCustomerId,
        conversionTrackingStatus,
        actions: [],
        goalConfiguration,
        currentSettingsFingerprint: JSON.stringify({ actions: [], goalConfiguration: goalConfiguration.status === "resolved" ? goalConfiguration : null }),
        historicalSettingsVerified: false,
        limitations: [
          "Google Ads returned no conversion-action rows and the campaign conversion totals are zero for this period.",
          ...goalConfiguration.limitations,
          "CPA and ROAS are not meaningful for a period with no recorded conversion activity.",
        ],
      };
    }
    return unavailable("Campaign conversion totals are non-zero, but Google Ads returned no conversion-action rows to identify their attribution settings.");
  }

  const actionConversions = [...totalsByAction.values()].reduce((sum, item) => sum + item.conversions, 0);
  const actionValue = [...totalsByAction.values()].reduce((sum, item) => sum + item.conversionValue, 0);
  if (
    !totalsMatch(actionConversions, expectedConversions)
    || !totalsMatch(actionValue, expectedConversionValue)
  ) {
    return unavailable("The sum of conversion-action rows did not reconcile with the campaign's conversion and conversion-value totals.");
  }

  const metadataById = new Map<string, JsonRecord>();
  for (const row of metadataRows) {
    const action = asRecord(row.conversionAction);
    const id = textValue(action.id);
    if (id && /^\d+$/.test(id)) metadataById.set(id, row);
  }
  const missingMetadataIds = [...totalsByAction.keys()].filter((id) => !metadataById.has(id));
  if (missingMetadataIds.length) {
    return unavailable("Attribution settings were not returned for every conversion action contributing to the campaign totals.");
  }

  const actions: GoogleConversionActionAttribution[] = [];
  for (const [id, totals] of totalsByAction) {
    const action = resolvedAction(metadataById.get(id)!, totals.conversions, totals.conversionValue);
    if (
      !action
      || customerIdFromActionResource(action.resourceName) !== conversionCustomerId
    ) {
      return unavailable("Google Ads returned malformed conversion-action identity metadata or an action owned by a different conversion customer.");
    }
    const callAction = isCallConversionAction(action.type);
    const maxClickLookbackDays = callAction ? 60 : 90;
    if (
      !action.attributionModel
      || !isKnownAttributionModel(action.attributionModel)
      || action.clickThroughLookbackDays === null
      || action.clickThroughLookbackDays > maxClickLookbackDays
      || !action.countingType
      || !["ONE_PER_CLICK", "MANY_PER_CLICK"].includes(action.countingType)
      || !action.type
      || ["UNKNOWN", "UNSPECIFIED"].includes(action.type)
      || action.primaryForGoal === null
    ) {
      return unavailable("A contributing conversion action has a missing, unknown or out-of-range attribution model, click-through lookback window, counting type, or primary-goal setting.");
    }
    if (action.attributionModel === "GOOGLE_SEARCH_ATTRIBUTION_DATA_DRIVEN"
      && action.dataDrivenModelStatus !== "AVAILABLE") {
      return unavailable("A contributing conversion action uses data-driven attribution, but its data-driven model status is not AVAILABLE.");
    }
    if (callAction) {
      if (action.viewThroughLookbackDays !== null) {
        return unavailable("A call conversion action returned an unexpected view-through lookback window.");
      }
    } else if (
      action.viewThroughLookbackDays === null
      || action.viewThroughLookbackDays > 30
    ) {
      return unavailable("A contributing non-call conversion action returned a missing or out-of-range view-through lookback window.");
    }
    actions.push(action);
  }

  const sortedActions = actions.sort((a, b) => a.id.localeCompare(b.id));
  return {
    status: "current_configuration_resolved",
    actionCount: sortedActions.length,
    conversionCustomerId,
    conversionTrackingStatus,
    actions: sortedActions,
    goalConfiguration,
    currentSettingsFingerprint: settingsFingerprint(sortedActions, goalConfiguration),
    historicalSettingsVerified: false,
    limitations: [
      "Google Ads returned the current attribution model and click/view lookback settings for all "
        + sortedActions.length + " conversion action(s) that contributed to this period's Conversions metric.",
      ...goalConfiguration.limitations,
      "Google Ads does not expose historical conversion-action and conversion-goal setting versions in the supported Change Event resource feed. Current settings therefore cannot prove which settings applied to earlier conversions.",
      "CPA and ROAS comparisons remain withheld until historical attribution configuration can be verified.",
    ],
  };
}
/** Extract validated action IDs from the Google Ads segmented conversion report. */
export function googleConversionActionIdsFromRows(rows: JsonRecord[]): string[] {
  return [...new Set(rows
    .map((row) => actionIdFromResourceName(asRecord(row.segments).conversionAction))
    .filter((id): id is string => id !== null))];
}

export function googleConversionActionCustomerIdsFromRows(rows: JsonRecord[]): string[] {
  return [...new Set(rows
    .map((row) => customerIdFromActionResource(asRecord(row.segments).conversionAction))
    .filter((id): id is string => id !== null))];
}
