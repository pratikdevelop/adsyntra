import assert from "node:assert/strict";
import test from "node:test";
import { buildCampaignInsightMetrics } from "./campaign-insights.metrics.js";

test("Google normalizes micros and derives CPC, CPM, CTR, CPA and ROAS without inventing unsupported metrics", () => {
  const metrics = buildCampaignInsightMetrics([
    { metrics: { costMicros: "2500000", impressions: "10000", clicks: "250", conversions: "10", conversionsValue: "12500" } },
    { metrics: { costMicros: "500000", impressions: "2000", clicks: "50", conversions: "2", conversionsValue: "2500" } },
  ], "googleAds");

  assert.equal(metrics.spend, 3);
  assert.equal(metrics.impressions, 12000);
  assert.equal(metrics.clicks, 300);
  assert.equal(metrics.ctr, 2.5);
  assert.equal(metrics.cpc, 0.01);
  assert.equal(metrics.cpm, 0.25);
  assert.equal(metrics.conversions, 12);
  assert.equal(metrics.conversionValue, 15000);
  assert.equal(metrics.cpa, 0.25);
  assert.equal(metrics.roas, 5000);
  assert.equal(metrics.reach, null);
  assert.equal(metrics.frequency, null);
  assert.equal(metrics.linkClicks, null);
});

test("Meta uses period aggregate for reach and frequency and sums conversion actions", () => {
  const metrics = buildCampaignInsightMetrics([
    {
      spend: "12.50", impressions: "1000", clicks: "100", inline_link_clicks: "80",
      actions: [{ action_type: "purchase", value: "2" }, { action_type: "page_view", value: "40" }],
      action_values: [{ action_type: "purchase", value: "250" }],
    },
    {
      spend: "7.50", impressions: "500", clicks: "50", inline_link_clicks: "40",
      actions: [{ action_type: "lead", value: "1" }],
      action_values: [{ action_type: "lead", value: "100" }],
    },
  ], "metaAds", { reach: "1200", frequency: "1.25" });

  assert.equal(metrics.spend, 20);
  assert.equal(metrics.impressions, 1500);
  assert.equal(metrics.reach, 1200);
  assert.equal(metrics.frequency, 1.25);
  assert.equal(metrics.linkClicks, 120);
  assert.equal(metrics.conversions, 3);
  assert.equal(metrics.conversionValue, 350);
});

test("distinguishes explicit zero Meta conversions from missing action fields", () => {
  const explicitZero = buildCampaignInsightMetrics([
    { spend: "10", impressions: "500", clicks: "10", inline_link_clicks: "5", actions: [{ action_type: "link_click", value: "5" }], action_values: [] },
  ], "metaAds");
  assert.equal(explicitZero.conversions, 0);
  assert.equal(explicitZero.conversionValue, 0);

  const unavailable = buildCampaignInsightMetrics([
    { spend: "10", impressions: "500", clicks: "10", inline_link_clicks: "5" },
  ], "metaAds");
  assert.equal(unavailable.conversions, null);
  assert.equal(unavailable.conversionValue, null);

  const customConversion = buildCampaignInsightMetrics([
    { spend: "10", impressions: "500", clicks: "10", inline_link_clicks: "5", actions: [{ action_type: "offsite_conversion.custom.123", value: "4" }], action_values: [{ action_type: "offsite_conversion.custom.123", value: "200" }] },
  ], "metaAds");
  assert.equal(customConversion.conversions, null);
  assert.equal(customConversion.conversionValue, null);
});
test("missing metrics stay null and zero denominators do not produce misleading ratios", () => {
  const missing = buildCampaignInsightMetrics([], "googleAds");
  assert.equal(missing.spend, null);
  assert.equal(missing.impressions, null);

  const zero = buildCampaignInsightMetrics([
    { metrics: { costMicros: "0", impressions: "0", clicks: "0", conversions: "0", conversionsValue: "0" } },
  ], "googleAds");
  assert.equal(zero.spend, 0);
  assert.equal(zero.impressions, 0);
  assert.equal(zero.ctr, null);
  assert.equal(zero.cpc, null);
  assert.equal(zero.cpm, null);
  assert.equal(zero.cpa, null);
  assert.equal(zero.roas, null);
});


test("Meta conversion normalization recognizes namespaced events but keeps unknown events unavailable", () => {
  const namespaced = buildCampaignInsightMetrics([
    {
      spend: "20", impressions: "1000", clicks: "30",
      actions: [{ action_type: "offsite_conversion.fb_pixel_purchase", value: "2" }],
      action_values: [{ action_type: "omni_purchase", value: "180" }],
    },
  ], "metaAds", null, "OUTCOME_SALES");
  assert.equal(namespaced.conversions, 2);
  assert.equal(namespaced.conversionValue, 180);

  const unknown = buildCampaignInsightMetrics([
    {
      spend: "20", impressions: "1000", clicks: "30",
      actions: [{ action_type: "offsite_conversion.fb_pixel_add_payment_info", value: "3" }],
      action_values: [{ action_type: "offsite_conversion.fb_pixel_add_payment_info", value: "90" }],
    },
  ], "metaAds", null, "OUTCOME_SALES");
  assert.equal(unknown.conversions, null);
  assert.equal(unknown.conversionValue, null);
});

test("Meta conversion actions are checked against supported campaign objectives", () => {
  const salesWithLead = buildCampaignInsightMetrics([
    { spend: "30", impressions: "1000", clicks: "40", actions: [{ action_type: "lead", value: "4" }], action_values: [{ action_type: "lead", value: "100" }] },
  ], "metaAds", null, "OUTCOME_SALES");
  assert.equal(salesWithLead.conversions, null);
  assert.equal(salesWithLead.conversionValue, null);

  const leadsWithLead = buildCampaignInsightMetrics([
    { spend: "30", impressions: "1000", clicks: "40", actions: [{ action_type: "offsite_conversion.fb_pixel_lead", value: "4" }], action_values: [{ action_type: "lead", value: "100" }] },
  ], "metaAds", null, "OUTCOME_LEADS");
  assert.equal(leadsWithLead.conversions, 4);
  assert.equal(leadsWithLead.conversionValue, 100);

  const trafficObjective = buildCampaignInsightMetrics([
    { spend: "30", impressions: "1000", clicks: "40", actions: [{ action_type: "link_click", value: "40" }], action_values: [] },
  ], "metaAds", null, "OUTCOME_TRAFFIC");
  assert.equal(trafficObjective.conversions, null);
  assert.equal(trafficObjective.conversionValue, null);
});

test("Meta conversion aliases are canonicalized instead of double-counted", () => {
  const metrics = buildCampaignInsightMetrics([
    {
      spend: "50",
      impressions: "2000",
      clicks: "80",
      actions: [
        { action_type: "purchase", value: "3" },
        { action_type: "omni_purchase", value: "3" },
        { action_type: "offsite_conversion.fb_pixel_purchase", value: "3" },
        { action_type: "offsite_conversion.fb_pixel_add_to_cart", value: "12" },
      ],
      action_values: [
        { action_type: "purchase", value: "300" },
        { action_type: "omni_purchase", value: "300" },
        { action_type: "offsite_conversion.fb_pixel_purchase", value: "300" },
      ],
    },
  ], "metaAds", null, "OUTCOME_SALES");

  assert.equal(metrics.conversions, 3);
  assert.equal(metrics.conversionValue, 300);
});

test("Meta requires complete action fields across all daily rows", () => {
  const metrics = buildCampaignInsightMetrics([
    {
      spend: "20", impressions: "1000", clicks: "30",
      actions: [{ action_type: "purchase", value: "2" }],
      action_values: [{ action_type: "purchase", value: "200" }],
    },
    {
      spend: "30", impressions: "1500", clicks: "45",
      // Missing action and action_values fields must not be interpreted as zero.
    },
  ], "metaAds", null, "OUTCOME_SALES");

  assert.equal(metrics.conversions, null);
  assert.equal(metrics.conversionValue, null);
  assert.equal(metrics.cpa, null);
  assert.equal(metrics.roas, null);
});

test("Meta withholds conversion totals for unknown objectives but keeps explicit zero for supported objectives", () => {
  const unknownObjective = buildCampaignInsightMetrics([
    {
      spend: "20", impressions: "1000", clicks: "30",
      actions: [{ action_type: "purchase", value: "2" }],
      action_values: [{ action_type: "purchase", value: "200" }],
    },
  ], "metaAds", null, "OUTCOME_CUSTOM");

  const explicitZero = buildCampaignInsightMetrics([
    {
      spend: "20", impressions: "1000", clicks: "30",
      actions: [{ action_type: "link_click", value: "30" }],
      action_values: [],
    },
  ], "metaAds", null, "OUTCOME_SALES");

  assert.equal(unknownObjective.conversions, null);
  assert.equal(unknownObjective.conversionValue, null);
  assert.equal(explicitZero.conversions, 0);
  assert.equal(explicitZero.conversionValue, 0);
});

test("Meta app-promotion objective recognizes app-install events", () => {
  const metrics = buildCampaignInsightMetrics([
    {
      spend: "40", impressions: "1500", clicks: "50",
      actions: [{ action_type: "mobile_app_install", value: "5" }],
      action_values: [{ action_type: "mobile_app_install", value: "0" }],
    },
  ], "metaAds", null, "OUTCOME_APP_PROMOTION");

  assert.equal(metrics.conversions, 5);
  assert.equal(metrics.conversionValue, 0);
});
