import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGoogleCampaignConversionActionQuery,
  buildGoogleConversionActionMetadataQuery,
  buildGoogleConversionTrackingSettingQuery,
  createGoogleAttributionContextUnavailable,
  resolveGoogleCampaignAttributionContext,
} from "./campaign-insights.google-attribution.js";

function actionRow(input: {
  id?: string;
  model?: string;
  modelStatus?: string;
  clickDays?: number;
  viewDays?: number | null;
  type?: string;
  primary?: boolean;
} = {}) {
  const id = input.id ?? "123";
  const type = input.type ?? "WEBPAGE";
  return {
    conversionAction: {
      id,
      resourceName: "customers/1112223333/conversionActions/" + id,
      name: "Primary purchase",
      status: "ENABLED",
      type,
      category: "PURCHASE",
      origin: "WEBSITE",
      attributionModelSettings: {
        attributionModel: input.model ?? "GOOGLE_SEARCH_ATTRIBUTION_DATA_DRIVEN",
        dataDrivenModelStatus: input.modelStatus ?? "AVAILABLE",
      },
      clickThroughLookbackWindowDays: input.clickDays ?? 30,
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

function conversionRow(id: string, conversions: number, conversionValue: number) {
  return {
    segments: { conversionAction: "customers/1112223333/conversionActions/" + id },
    metrics: { conversions: String(conversions), conversionsValue: String(conversionValue) },
  };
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
});

test("queries the configured Google Ads conversion customer and tracking ownership", () => {
  const query = buildGoogleConversionTrackingSettingQuery();
  assert.match(query, /google_ads_conversion_customer/);
  assert.match(query, /conversion_tracking_status/);
  assert.match(query, /cross_account_conversion_tracking_id/);
  assert.match(query, /FROM customer/);
});

test("builds conversion-action metadata query only from validated action IDs", () => {
  const query = buildGoogleConversionActionMetadataQuery(["123", "456", "123"]);
  assert.match(query, /conversion_action\.attribution_model_settings\.attribution_model/);
  assert.match(query, /conversion_action\.click_through_lookback_window_days/);
  assert.match(query, /conversion_action\.view_through_lookback_window_days/);
  assert.match(query, /conversion_action\.id IN \(123, 456\)/);
  assert.throws(() => buildGoogleConversionActionMetadataQuery(["123 OR 1=1"]));
  assert.throws(() => buildGoogleConversionActionMetadataQuery([]));
});

test("resolves current settings only after action rows reconcile with campaign conversion totals", () => {
  const result = resolveGoogleCampaignAttributionContext({
    actionRows: [conversionRow("123", 4, 400), conversionRow("456", 2, 250)],
    metadataRows: [
      actionRow({ id: "123" }),
      actionRow({ id: "456", model: "GOOGLE_ADS_LAST_CLICK", modelStatus: "UNSPECIFIED", clickDays: 7, viewDays: 1 }),
    ],
    expectedConversions: 6,
    expectedConversionValue: 650,
  conversionCustomerId: "1112223333",
  conversionTrackingStatus: "CONVERSION_TRACKING_MANAGED_BY_SELF",
  });
  assert.equal(result.status, "current_configuration_resolved");
  assert.equal(result.actionCount, 2);
  assert.equal(result.historicalSettingsVerified, false);
  assert.ok(result.currentSettingsFingerprint);
  assert.ok(result.limitations.some((item) => /does not expose historical/i.test(item)));
});

test("does not resolve when action totals do not reconcile with the campaign totals", () => {
  const result = resolveGoogleCampaignAttributionContext({
    actionRows: [conversionRow("123", 4, 400)],
    metadataRows: [actionRow({ id: "123" })],
    expectedConversions: 5,
    expectedConversionValue: 400,
  conversionCustomerId: "1112223333",
  conversionTrackingStatus: "CONVERSION_TRACKING_MANAGED_BY_SELF",
  });
  assert.equal(result.status, "unresolved");
  assert.equal(result.currentSettingsFingerprint, null);
});

test("does not resolve when a contributing action has missing or unknown attribution settings", () => {
  const missingModel = actionRow({ id: "123" });
  missingModel.conversionAction.attributionModelSettings.attributionModel = "UNSPECIFIED";
  const missingWindow = actionRow({ id: "123" });
  missingWindow.conversionAction.clickThroughLookbackWindowDays = null;
  const actionRows = [conversionRow("123", 4, 400)];
  for (const metadataRows of [[missingModel], [missingWindow], []]) {
    const result = resolveGoogleCampaignAttributionContext({
      actionRows,
      metadataRows,
      expectedConversions: 4,
      expectedConversionValue: 400,
    conversionCustomerId: "1112223333",
    conversionTrackingStatus: "CONVERSION_TRACKING_MANAGED_BY_SELF",
    });
    assert.equal(result.status, "unresolved");
  }
});

test("requires a healthy data-driven model and valid call-specific lookback semantics", () => {
  const staleModel = actionRow({ id: "123", modelStatus: "STALE" });
  const callWithViewWindow = actionRow({ id: "123", type: "AD_CALL", viewDays: 1 });
  for (const metadataRows of [[staleModel], [callWithViewWindow]]) {
    const result = resolveGoogleCampaignAttributionContext({
      actionRows: [conversionRow("123", 4, 400)],
      metadataRows,
      expectedConversions: 4,
      expectedConversionValue: 400,
    conversionCustomerId: "1112223333",
    conversionTrackingStatus: "CONVERSION_TRACKING_MANAGED_BY_SELF",
    });
    assert.equal(result.status, "unresolved");
  }
});

test("accepts a call action when its view-through lookback is unset", () => {
  const result = resolveGoogleCampaignAttributionContext({
    actionRows: [conversionRow("123", 4, 400)],
    metadataRows: [actionRow({ id: "123", type: "AD_CALL", viewDays: null })],
    expectedConversions: 4,
    expectedConversionValue: 400,
  conversionCustomerId: "1112223333",
  conversionTrackingStatus: "CONVERSION_TRACKING_MANAGED_BY_SELF",
  });
  assert.equal(result.status, "current_configuration_resolved");
});

test("distinguishes confirmed no-conversion activity from missing attribution data", () => {
  const noActivity = resolveGoogleCampaignAttributionContext({
    actionRows: [],
    metadataRows: [],
    expectedConversions: 0,
    expectedConversionValue: 0,
  conversionCustomerId: "1112223333",
  conversionTrackingStatus: "CONVERSION_TRACKING_MANAGED_BY_SELF",
  });
  assert.equal(noActivity.status, "no_conversion_activity");

  const unavailable = createGoogleAttributionContextUnavailable("permission denied");
  assert.equal(unavailable.status, "unavailable");
  assert.equal(unavailable.historicalSettingsVerified, false);
});


test("requires action resources to belong to the configured cross-account conversion customer", () => {
  const result = resolveGoogleCampaignAttributionContext({
    actionRows: [{
      segments: { conversionAction: "customers/9998887777/conversionActions/123" },
      metrics: { conversions: "4", conversionsValue: "400" },
    }],
    metadataRows: [actionRow({ id: "123" })],
    expectedConversions: 4,
    expectedConversionValue: 400,
    conversionCustomerId: "1112223333",
    conversionTrackingStatus: "CONVERSION_TRACKING_MANAGED_BY_ANOTHER_MANAGER",
  });
  assert.equal(result.status, "unresolved");
});

test("does not resolve attribution when conversion tracking is not enabled", () => {
  const result = resolveGoogleCampaignAttributionContext({
    actionRows: [conversionRow("123", 4, 400)],
    metadataRows: [actionRow({ id: "123" })],
    expectedConversions: 4,
    expectedConversionValue: 400,
    conversionCustomerId: "1112223333",
    conversionTrackingStatus: "NOT_CONVERSION_TRACKED",
  });
  assert.equal(result.status, "unresolved");
});
