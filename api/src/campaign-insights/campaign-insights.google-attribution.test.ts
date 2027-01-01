import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGoogleCampaignConversionActionQuery,
  buildGoogleCampaignConversionGoalsQuery,
  buildGoogleCampaignGoalConfigurationQuery,
  buildGoogleConversionActionMetadataQuery,
  buildGoogleConversionTrackingSettingQuery,
  createGoogleAttributionContextUnavailable,
  resolveGoogleCampaignAttributionContext,
} from "./campaign-insights.google-attribution.js";

const CONVERSION_CUSTOMER_ID = "1112223333";
const TRACKING_STATUS = "CONVERSION_TRACKING_MANAGED_BY_SELF";

function actionRow(input: {
  id?: string;
  customerId?: string;
  model?: string;
  modelStatus?: string;
  clickDays?: number | null;
  viewDays?: number | null;
  type?: string;
  primary?: boolean;
  status?: string;
} = {}) {
  const id = input.id ?? "123";
  const type = input.type ?? "WEBPAGE";
  return {
    conversionAction: {
      id,
      resourceName: "customers/" + (input.customerId ?? CONVERSION_CUSTOMER_ID) + "/conversionActions/" + id,
      name: "Primary purchase",
      status: input.status ?? "ENABLED",
      type,
      category: "PURCHASE",
      origin: "WEBSITE",
      attributionModelSettings: {
        attributionModel: input.model ?? "GOOGLE_SEARCH_ATTRIBUTION_DATA_DRIVEN",
        dataDrivenModelStatus: input.modelStatus ?? "AVAILABLE",
      },
      clickThroughLookbackWindowDays: input.clickDays === undefined ? 30 : input.clickDays,
      viewThroughLookbackWindowDays: input.viewDays === undefined
        ? (type === "AD_CALL" || type === "WEBSITE_CALL" ? null : 1)
        : input.viewDays,
      countingType: "MANY_PER_CLICK",
      primaryForGoal: input.primary ?? true,
      includeInConversionsMetric: input.primary ?? true,
      valueSettings: {
        defaultValue: 100,
        defaultCurrencyCode: "INR",
        alwaysUseDefaultValue: false,
      },
    },
  };
}

function conversionRow(
  id: string,
  conversions: number,
  conversionValue: number,
  customerId = CONVERSION_CUSTOMER_ID,
) {
  return {
    segments: { conversionAction: "customers/" + customerId + "/conversionActions/" + id },
    metrics: { conversions: String(conversions), conversionsValue: String(conversionValue) },
  };
}

function goalConfigurationRow(input: {
  customerId?: string;
  campaignId?: string;
  goalConfigLevel?: string;
  customGoal?: boolean;
} = {}) {
  const customerId = input.customerId ?? CONVERSION_CUSTOMER_ID;
  const campaignId = input.campaignId ?? "987";
  return {
    conversionGoalCampaignConfig: {
      campaign: "customers/" + customerId + "/campaigns/" + campaignId,
      goalConfigLevel: input.goalConfigLevel ?? "CAMPAIGN",
      ...(input.customGoal ? {
        customConversionGoal: "customers/" + customerId + "/customConversionGoals/456",
      } : {}),
    },
    ...(input.customGoal ? {
      customConversionGoal: {
        name: "Qualified leads",
        status: "ENABLED",
        conversionActions: ["customers/" + customerId + "/conversionActions/123"],
      },
    } : {}),
  };
}

function campaignGoalRow(input: { customerId?: string; campaignId?: string; biddable?: boolean } = {}) {
  return {
    campaignConversionGoal: {
      campaign: "customers/" + (input.customerId ?? CONVERSION_CUSTOMER_ID) + "/campaigns/" + (input.campaignId ?? "987"),
      category: "PURCHASE",
      origin: "WEBSITE",
      biddable: input.biddable ?? true,
    },
  };
}

function resolveAttribution(
  overrides: Partial<Parameters<typeof resolveGoogleCampaignAttributionContext>[0]> = {},
) {
  return resolveGoogleCampaignAttributionContext({
    actionRows: [conversionRow("123", 4, 400)],
    metadataRows: [actionRow({ id: "123" })],
    goalConfigurationRows: [goalConfigurationRow()],
    campaignGoalRows: [campaignGoalRow()],
    campaignId: "987",
    campaignCustomerId: CONVERSION_CUSTOMER_ID,
    expectedConversions: 4,
    expectedConversionValue: 400,
    conversionCustomerId: CONVERSION_CUSTOMER_ID,
    conversionTrackingStatus: TRACKING_STATUS,
    ...overrides,
  });
}

test("builds a campaign-scoped conversion-action query for the selected period", () => {
  const query = buildGoogleCampaignConversionActionQuery("1234567890", {
    since: "2026-12-01",
    until: "2026-12-07",
  });
  assert.match(query, /segments\.conversion_action/);
  assert.match(query, /metrics\.conversions, metrics\.conversions_value/);
  assert.match(query, /campaign\.id = 1234567890/);
  assert.match(query, /segments\.date BETWEEN '2026-12-01' AND '2026-12-07'/);
  assert.throws(() => buildGoogleCampaignConversionActionQuery("123 OR 1=1", {
    since: "2026-12-01",
    until: "2026-12-07",
  }));
});

test("queries the configured Google Ads conversion customer and tracking ownership", () => {
  const query = buildGoogleConversionTrackingSettingQuery();
  assert.match(query, /google_ads_conversion_customer/);
  assert.match(query, /conversion_tracking_status/);
  assert.match(query, /cross_account_conversion_tracking_id/);
  assert.match(query, /FROM customer/);
});

test("builds read-only campaign goal and custom-goal configuration queries", () => {
  const configQuery = buildGoogleCampaignGoalConfigurationQuery("987");
  assert.match(configQuery, /conversion_goal_campaign_config\.goal_config_level/);
  assert.match(configQuery, /custom_conversion_goal\.conversion_actions/);
  assert.match(configQuery, /WHERE campaign\.id = 987/);
  const goalsQuery = buildGoogleCampaignConversionGoalsQuery("987");
  assert.match(goalsQuery, /campaign_conversion_goal\.biddable/);
  assert.match(goalsQuery, /FROM campaign_conversion_goal/);
  assert.throws(() => buildGoogleCampaignGoalConfigurationQuery("987 OR 1=1"));
  assert.throws(() => buildGoogleCampaignConversionGoalsQuery("987 OR 1=1"));
});

test("builds conversion-action metadata query only from validated action IDs", () => {
  const query = buildGoogleConversionActionMetadataQuery(["123", "456", "123"]);
  assert.match(query, /conversion_action\.attribution_model_settings\.attribution_model/);
  assert.match(query, /conversion_action\.click_through_lookback_window_days/);
  assert.match(query, /conversion_action\.view_through_lookback_window_days/);
  assert.match(query, /conversion_action\.primary_for_goal/);
  assert.match(query, /conversion_action\.id IN \(123, 456\)/);
  assert.throws(() => buildGoogleConversionActionMetadataQuery(["123 OR 1=1"]));
  assert.throws(() => buildGoogleConversionActionMetadataQuery([]));
});

test("resolves current settings only after action rows reconcile with campaign conversion totals", () => {
  const result = resolveAttribution({
    actionRows: [conversionRow("123", 4, 400), conversionRow("456", 2, 250)],
    metadataRows: [
      actionRow({ id: "123" }),
      actionRow({ id: "456", model: "GOOGLE_ADS_LAST_CLICK", modelStatus: "UNSPECIFIED", clickDays: 7, viewDays: 1 }),
    ],
    expectedConversions: 6,
    expectedConversionValue: 650,
  });
  assert.equal(result.status, "current_configuration_resolved");
  assert.equal(result.actionCount, 2);
  assert.equal(result.conversionCustomerId, CONVERSION_CUSTOMER_ID);
  assert.equal(result.conversionTrackingStatus, TRACKING_STATUS);
  assert.equal(result.historicalSettingsVerified, false);
  assert.ok(result.currentSettingsFingerprint);
  assert.ok(result.limitations.some((item) => /does not expose historical/i.test(item)));
});

test("resolves campaign-level and custom conversion goal settings separately from action primary flags", () => {
  const result = resolveAttribution({
    goalConfigurationRows: [goalConfigurationRow({ customGoal: true })],
    campaignGoalRows: [campaignGoalRow({ biddable: false })],
    metadataRows: [actionRow({ id: "123", primary: false })],
  });
  assert.equal(result.goalConfiguration.status, "resolved");
  assert.equal(result.goalConfiguration.goalConfigLevel, "CAMPAIGN");
  assert.equal(result.goalConfiguration.customGoalName, "Qualified leads");
  assert.deepEqual(result.goalConfiguration.customGoalActionResourceNames, [
    "customers/" + CONVERSION_CUSTOMER_ID + "/conversionActions/123",
  ]);
  assert.equal(result.goalConfiguration.campaignGoals[0]?.biddable, false);
  assert.equal(result.actions[0]?.primaryForGoal, false);
  assert.ok(result.currentSettingsFingerprint);
});

test("keeps goal configuration unavailable when its campaign identity or goal rows are incomplete", () => {
  const wrongCampaign = resolveAttribution({
    goalConfigurationRows: [goalConfigurationRow({ campaignId: "999" })],
  });
  const missingGoals = resolveAttribution({ campaignGoalRows: [] });
  const truncatedGoals = resolveAttribution({ goalRowsPartial: true });
  assert.equal(wrongCampaign.goalConfiguration.status, "unavailable");
  assert.equal(missingGoals.goalConfiguration.status, "unavailable");
  assert.equal(truncatedGoals.goalConfiguration.status, "unavailable");
});

test("rejects custom goals owned by a different conversion customer", () => {
  const result = resolveAttribution({
    goalConfigurationRows: [goalConfigurationRow({ customerId: "9998887777", customGoal: true })],
  });
  assert.equal(result.goalConfiguration.status, "unavailable");
});

test("does not resolve when action totals do not reconcile with the campaign totals", () => {
  const result = resolveAttribution({
    expectedConversions: 5,
    expectedConversionValue: 400,
  });
  assert.equal(result.status, "unresolved");
  assert.equal(result.currentSettingsFingerprint, null);
});

test("does not resolve when a contributing action has missing or unknown attribution settings", () => {
  const missingModel = actionRow({ id: "123", model: "UNSPECIFIED" });
  const missingWindow = actionRow({ id: "123", clickDays: null });
  const missingType = actionRow({ id: "123", type: "UNSPECIFIED" });
  for (const metadataRows of [[missingModel], [missingWindow], [missingType], []]) {
    const result = resolveAttribution({ metadataRows });
    assert.equal(result.status, "unresolved");
  }
});

test("requires a healthy data-driven model and valid call-specific lookback semantics", () => {
  const staleModel = actionRow({ id: "123", modelStatus: "STALE" });
  const callWithViewWindow = actionRow({ id: "123", type: "AD_CALL", viewDays: 1 });
  for (const metadataRows of [[staleModel], [callWithViewWindow]]) {
    const result = resolveAttribution({ metadataRows });
    assert.equal(result.status, "unresolved");
  }
});

test("accepts a call action when its view-through lookback is unset", () => {
  const result = resolveAttribution({
    metadataRows: [actionRow({ id: "123", type: "AD_CALL", viewDays: null })],
  });
  assert.equal(result.status, "current_configuration_resolved");
});

test("retains a secondary action's primary-goal flag instead of assuming it is a primary goal", () => {
  const result = resolveAttribution({
    metadataRows: [actionRow({ id: "123", primary: false })],
  });
  assert.equal(result.status, "current_configuration_resolved");
  assert.equal(result.actions[0]?.primaryForGoal, false);
});

test("distinguishes confirmed no-conversion activity from missing attribution data", () => {
  const noActivity = resolveAttribution({
    actionRows: [],
    metadataRows: [],
    expectedConversions: 0,
    expectedConversionValue: 0,
  });
  assert.equal(noActivity.status, "no_conversion_activity");

  const unavailable = createGoogleAttributionContextUnavailable("permission denied");
  assert.equal(unavailable.status, "unavailable");
  assert.equal(unavailable.historicalSettingsVerified, false);
});

test("requires action resources to belong to the configured cross-account conversion customer", () => {
  const result = resolveAttribution({
    actionRows: [conversionRow("123", 4, 400, "9998887777")],
  });
  assert.equal(result.status, "unresolved");
});

test("does not resolve attribution when conversion tracking is not enabled", () => {
  const result = resolveAttribution({
    conversionTrackingStatus: "NOT_CONVERSION_TRACKED",
  });
  assert.equal(result.status, "unresolved");
});

test("marks truncated action and metadata reports unresolved", () => {
  const actionPartial = resolveAttribution({ actionRowsPartial: true });
  const metadataPartial = resolveAttribution({ metadataRowsPartial: true });
  assert.equal(actionPartial.status, "unresolved");
  assert.equal(metadataPartial.status, "unresolved");
});

test("accepts a conversion action owned by the configured manager conversion customer", () => {
  const managerCustomerId = "9998887777";
  const result = resolveAttribution({
    actionRows: [conversionRow("123", 4, 400, managerCustomerId)],
    metadataRows: [actionRow({ id: "123", customerId: managerCustomerId })],
    conversionCustomerId: managerCustomerId,
    conversionTrackingStatus: "CONVERSION_TRACKING_MANAGED_BY_ANOTHER_MANAGER",
  });
  assert.equal(result.status, "current_configuration_resolved");
  assert.equal(result.conversionCustomerId, managerCustomerId);
});

test("rejects conversion-action metadata returned from a different customer", () => {
  const result = resolveAttribution({
    metadataRows: [actionRow({ id: "123", customerId: "9998887777" })],
  });
  assert.equal(result.status, "unresolved");
});

test("rejects click and view lookback windows outside the Google Ads action-type limits", () => {
  const invalidNonCallClick = resolveAttribution({
    metadataRows: [actionRow({ id: "123", clickDays: 91 })],
  });
  const invalidCallClick = resolveAttribution({
    metadataRows: [actionRow({ id: "123", type: "AD_CALL", clickDays: 61, viewDays: null })],
  });
  const invalidView = resolveAttribution({
    metadataRows: [actionRow({ id: "123", viewDays: 31 })],
  });
  const validMaximums = resolveAttribution({
    metadataRows: [actionRow({ id: "123", clickDays: 90, viewDays: 30 })],
  });
  const validCallMaximum = resolveAttribution({
    metadataRows: [actionRow({ id: "123", type: "AD_CALL", clickDays: 60, viewDays: null })],
  });

  assert.equal(invalidNonCallClick.status, "unresolved");
  assert.equal(invalidCallClick.status, "unresolved");
  assert.equal(invalidView.status, "unresolved");
  assert.equal(validMaximums.status, "current_configuration_resolved");
  assert.equal(validCallMaximum.status, "current_configuration_resolved");
});

test("includes conversion-action status in the current settings fingerprint", () => {
  const enabled = resolveAttribution({
    metadataRows: [actionRow({ id: "123", status: "ENABLED" })],
  });
  const paused = resolveAttribution({
    metadataRows: [actionRow({ id: "123", status: "PAUSED" })],
  });
  assert.equal(enabled.status, "current_configuration_resolved");
  assert.equal(paused.status, "current_configuration_resolved");
  assert.notEqual(enabled.currentSettingsFingerprint, paused.currentSettingsFingerprint);
});
