import assert from "node:assert/strict";
import test from "node:test";
import { buildCampaignHierarchyAnalysis } from "./campaign-insights.hierarchy.js";
import { buildCampaignInsightMetrics } from "./campaign-insights.metrics.js";

function campaignMetrics(overrides: Record<string, number | null> = {}) {
  return {
    ...buildCampaignInsightMetrics([
      { spend: "100", impressions: "10000", clicks: "500", inline_link_clicks: "420", actions: [{ action_type: "purchase", value: "10" }], action_values: [{ action_type: "purchase", value: "800" }] },
    ], "metaAds", { reach: "7000", frequency: "1.4" }),
    ...overrides,
  };
}

test("ranks the best Meta ad and ad set by ROAS when conversion value is available", () => {
  const result = buildCampaignHierarchyAnalysis({
    provider: "metaAds",
    objective: "OUTCOME_SALES",
    campaignMetrics: campaignMetrics(),
    currentAdSetRows: [
      { adset_id: "set-1", adset_name: "Prospecting", spend: "50", impressions: "5000", reach: "4000", frequency: "1.2", clicks: "200", inline_link_clicks: "160", actions: [{ action_type: "purchase", value: "5" }], action_values: [{ action_type: "purchase", value: "500" }] },
      { adset_id: "set-2", adset_name: "Retargeting", spend: "50", impressions: "5000", reach: "3000", frequency: "1.6", clicks: "300", inline_link_clicks: "260", actions: [{ action_type: "purchase", value: "5" }], action_values: [{ action_type: "purchase", value: "300" }] },
    ],
    previousAdSetRows: [],
    currentAdRows: [
      { adset_id: "set-1", adset_name: "Prospecting", ad_id: "ad-1", ad_name: "Product video", spend: "50", impressions: "5000", reach: "4000", frequency: "1.2", clicks: "200", inline_link_clicks: "160", actions: [{ action_type: "purchase", value: "5" }], action_values: [{ action_type: "purchase", value: "500" }] },
      { adset_id: "set-2", adset_name: "Retargeting", ad_id: "ad-2", ad_name: "Static product", spend: "50", impressions: "5000", reach: "3000", frequency: "1.6", clicks: "300", inline_link_clicks: "260", actions: [{ action_type: "purchase", value: "5" }], action_values: [{ action_type: "purchase", value: "300" }] },
    ],
    previousAdRows: [],
    currentPartial: false,
    previousPartial: false,
    conversionMetricsComparable: true,
  });
  assert.equal(result.rankingMetric, "roas");
  assert.equal(result.bestAdSet?.id, "set-1");
  assert.equal(result.bestAd?.id, "ad-1");
  assert.equal(result.bestAd?.rank, 1);
});

test("creates evidence-based creative and efficiency recommendations for weak entities", () => {
  const result = buildCampaignHierarchyAnalysis({
    provider: "googleAds",
    objective: "SALES",
    campaignMetrics: buildCampaignInsightMetrics([
      { metrics: { costMicros: "100000000", impressions: "10000", clicks: "500", conversions: "20", conversionsValue: "800" } },
    ], "googleAds"),
    currentAdSetRows: [
      { adGroup: { id: "group-1", name: "Weak group" }, metrics: { costMicros: "60000000", impressions: "3000", clicks: "50", conversions: "3", conversionsValue: "60" } },
    ],
    previousAdSetRows: [],
    currentAdRows: [
      { adGroup: { id: "group-1", name: "Weak group" }, adGroupAd: { ad: { id: "ad-1", name: "Weak ad" } }, metrics: { costMicros: "60000000", impressions: "3000", clicks: "50", conversions: "3", conversionsValue: "60" } },
    ],
    previousAdRows: [],
    currentPartial: false,
    previousPartial: false,
    conversionMetricsComparable: true,
    scope: {
      accountId: "1234567890",
      campaignId: "campaign-1",
      reportingPeriod: {
        since: "2026-12-01",
        until: "2026-12-07",
        timezone: "Asia/Kolkata",
        currency: "INR",
        attributionSetting: null,
        source: {
          endpoint: "Google Ads API GoogleAdsService.Search",
          metricLevel: "campaign",
          apiVersion: "v26",
          attributionReportTime: null,
        },
        freshness: "fresh",
        fetchedAt: "2026-12-08T00:00:00.000Z",
      },
    },
  });
  const creativeRecommendation = result.recommendations.find((item) => item.category === "creative" && item.metric === "ctr");
  assert.ok(creativeRecommendation);
  assert.equal(creativeRecommendation.provider, "googleAds");
  assert.equal(creativeRecommendation.accountId, "1234567890");
  assert.equal(creativeRecommendation.campaignId, "campaign-1");
  assert.equal(creativeRecommendation.status, "suggested");
  assert.equal(creativeRecommendation.sampleSufficiency, "sufficient");
  assert.equal(creativeRecommendation.proposedAction.type, "review_creative");
  assert.equal(creativeRecommendation.evidence[0]?.metric, "ctr");
  assert.equal(creativeRecommendation.reportingPeriod?.since, "2026-12-01");
  assert.ok(creativeRecommendation.sourceEndpoint?.includes("Google Ads"));
  assert.ok(result.recommendations.some((item) => item.category === "efficiency" && item.metric === "cpa"));
  assert.equal(result.recommendations.every((item) => item.advisoryOnly), true);
});

test("flags high CPC and low ROAS against campaign averages", () => {
  const result = buildCampaignHierarchyAnalysis({
    provider: "googleAds",
    objective: "SALES",
    campaignMetrics: buildCampaignInsightMetrics([
      { metrics: { costMicros: "100000000", impressions: "10000", clicks: "500", conversions: "20", conversionsValue: "800" } },
    ], "googleAds"),
    currentAdSetRows: [
      { adGroup: { id: "group-1", name: "Expensive group" }, metrics: { costMicros: "60000000", impressions: "3000", clicks: "50", conversions: "3", conversionsValue: "60" } },
    ],
    previousAdSetRows: [],
    currentAdRows: [
      { adGroup: { id: "group-1", name: "Expensive group" }, adGroupAd: { ad: { id: "ad-1", name: "Weak ad" } }, metrics: { costMicros: "60000000", impressions: "3000", clicks: "50", conversions: "3", conversionsValue: "60" } },
    ],
    previousAdRows: [],
    currentPartial: false,
    previousPartial: false,
    conversionMetricsComparable: true,
  });
  assert.ok(result.recommendations.some((item) => item.title === "Cost per click is above the campaign average"));
  assert.ok(result.recommendations.some((item) => item.title === "Return on ad spend is below the campaign average"));
});

test("flags a potential scaling candidate only when entity ROAS and conversion volume exceed thresholds", () => {
  const result = buildCampaignHierarchyAnalysis({
    provider: "metaAds",
    objective: "OUTCOME_SALES",
    campaignMetrics: campaignMetrics(),
    currentAdSetRows: [
      { adset_id: "set-1", adset_name: "High-return set", spend: "60", impressions: "4000", reach: "3000", frequency: "1.3", clicks: "300", inline_link_clicks: "250", actions: [{ action_type: "purchase", value: "8" }], action_values: [{ action_type: "purchase", value: "700" }] },
    ],
    previousAdSetRows: [],
    currentAdRows: [
      { adset_id: "set-1", ad_id: "ad-1", ad_name: "High-return creative", spend: "60", impressions: "4000", reach: "3000", frequency: "1.3", clicks: "300", inline_link_clicks: "250", actions: [{ action_type: "purchase", value: "8" }], action_values: [{ action_type: "purchase", value: "700" }] },
    ],
    previousAdRows: [],
    currentPartial: false,
    previousPartial: false,
    conversionMetricsComparable: true,
  });
  assert.ok(result.recommendations.some((item) => item.title === "Potential scaling candidate"));
  assert.equal(result.recommendations.every((item) => item.advisoryOnly), true);
});
test("does not claim zero conversions when the provider omits the conversion metric", () => {
  const result = buildCampaignHierarchyAnalysis({
    provider: "metaAds",
    objective: "OUTCOME_SALES",
    campaignMetrics: campaignMetrics(),
    currentAdSetRows: [
      { adset_id: "set-1", adset_name: "Unknown conversion data", spend: "30", impressions: "3000", reach: "2500", frequency: "1.2", clicks: "100", inline_link_clicks: "80" },
    ],
    previousAdSetRows: [],
    currentAdRows: [
      { adset_id: "set-1", ad_id: "ad-1", ad_name: "Unknown conversion ad", spend: "30", impressions: "3000", reach: "2500", frequency: "1.2", clicks: "100", inline_link_clicks: "80" },
    ],
    previousAdRows: [],
    currentPartial: false,
    previousPartial: false,
  });
  assert.equal(result.recommendations.some((item) => item.title === "Spend and clicks without recorded conversions"), false);
});
test("ranks Google Performance Max asset groups separately", () => {
  const result = buildCampaignHierarchyAnalysis({
    provider: "googleAds",
    objective: "PERFORMANCE_MAX",
    campaignMetrics: buildCampaignInsightMetrics([
      { metrics: { costMicros: "100000000", impressions: "10000", clicks: "500", conversions: "20", conversionsValue: "800" } },
    ], "googleAds"),
    currentAdSetRows: [],
    previousAdSetRows: [],
    currentAdRows: [],
    previousAdRows: [],
    currentAssetGroupRows: [
      { assetGroup: { id: "asset-group-1", name: "Best product assets" }, metrics: { costMicros: "50000000", impressions: "5000", clicks: "250", conversions: "12", conversionsValue: "600" } },
      { assetGroup: { id: "asset-group-2", name: "Secondary assets" }, metrics: { costMicros: "50000000", impressions: "5000", clicks: "250", conversions: "8", conversionsValue: "200" } },
    ],
    previousAssetGroupRows: [],
    currentPartial: false,
    previousPartial: false,
    conversionMetricsComparable: true,
  });
  assert.equal(result.bestAssetGroup?.id, "asset-group-1");
  assert.equal(result.assetGroups.length, 2);
  assert.ok(result.limitations.some((item) => item.includes("individual asset-level performance")));
});
test("withholds conversion-based hierarchy recommendations when attribution comparability is unresolved", () => {
  const result = buildCampaignHierarchyAnalysis({
    provider: "googleAds",
    objective: "SALES",
    campaignMetrics: buildCampaignInsightMetrics([
      { metrics: { costMicros: "100000000", impressions: "10000", clicks: "500", conversions: "20", conversionsValue: "800" } },
    ], "googleAds"),
    currentAdSetRows: [
      { adGroup: { id: "group-1", name: "Weak group" }, metrics: { costMicros: "60000000", impressions: "3000", clicks: "50", conversions: "3", conversionsValue: "60" } },
    ],
    previousAdSetRows: [],
    currentAdRows: [
      { adGroup: { id: "group-1", name: "Weak group" }, adGroupAd: { ad: { id: "ad-1", name: "Weak ad" } }, metrics: { costMicros: "60000000", impressions: "3000", clicks: "50", conversions: "3", conversionsValue: "60" } },
    ],
    previousAdRows: [],
    currentPartial: false,
    previousPartial: false,
    conversionMetricsComparable: false,
  });

  assert.equal(result.recommendations.some((item) => ["cpa", "roas", "conversions"].includes(item.metric)), false);
  assert.ok(result.limitations.some((item) => /attribution settings are not verified as comparable/i.test(item)));
  assert.equal(result.adSets[0]?.metrics.cpa, null);
  assert.equal(result.adSets[0]?.metrics.roas, null);
  assert.equal(result.ads[0]?.metrics.cpa, null);
  assert.equal(result.ads[0]?.metrics.roas, null);
});

test("keeps rankings visible but withholds recommendations for partial provider data", () => {
  const result = buildCampaignHierarchyAnalysis({
    provider: "metaAds",
    objective: "TRAFFIC",
    campaignMetrics: campaignMetrics({ conversions: 0, conversionValue: 0, roas: 0 }),
    currentAdSetRows: [
      { adset_id: "set-1", adset_name: "Traffic", spend: "25", impressions: "3000", reach: "2500", frequency: "1.2", clicks: "100", inline_link_clicks: "80" },
    ],
    previousAdSetRows: [],
    currentAdRows: [
      { adset_id: "set-1", ad_id: "ad-1", ad_name: "Creative", spend: "25", impressions: "3000", reach: "2500", frequency: "1.2", clicks: "100", inline_link_clicks: "80" },
    ],
    previousAdRows: [],
    currentPartial: true,
    previousPartial: false,
  });
  assert.equal(result.rankingMetric, "linkClicks");
  assert.equal(result.bestAd?.id, "ad-1");
  assert.equal(result.recommendations.length, 0);
  assert.match(result.limitations.join(" "), /partial/);
});

test("defaults to withholding hierarchy efficiency metrics until attribution comparability is verified", () => {
  const result = buildCampaignHierarchyAnalysis({
    provider: "googleAds",
    objective: "SALES",
    campaignMetrics: buildCampaignInsightMetrics([
      { metrics: { costMicros: "100000000", impressions: "10000", clicks: "500", conversions: "20", conversionsValue: "800" } },
    ], "googleAds"),
    currentAdSetRows: [
      { adGroup: { id: "group-default", name: "Default guard group" }, metrics: { costMicros: "60000000", impressions: "3000", clicks: "50", conversions: "3", conversionsValue: "60" } },
    ],
    previousAdSetRows: [],
    currentAdRows: [],
    previousAdRows: [],
    currentPartial: false,
    previousPartial: false,
  });

  assert.equal(result.rankingMetric, "conversions");
  assert.equal(result.adSets[0]?.metrics.cpa, null);
  assert.equal(result.adSets[0]?.metrics.roas, null);
  assert.equal(result.recommendations.some((item) => item.metric === "cpa" || item.metric === "roas"), false);
});

test("applies the campaign objective when normalizing Meta hierarchy conversion events", () => {
  const result = buildCampaignHierarchyAnalysis({
    provider: "metaAds",
    objective: "OUTCOME_SALES",
    campaignMetrics: campaignMetrics(),
    currentAdSetRows: [
      {
        adset_id: "lead-only-set",
        adset_name: "Lead-only set",
        spend: "40",
        impressions: "2000",
        clicks: "80",
        inline_link_clicks: "60",
        actions: [{ action_type: "lead", value: "4" }],
        action_values: [{ action_type: "lead", value: "200" }],
      },
    ],
    previousAdSetRows: [],
    currentAdRows: [],
    previousAdRows: [],
    currentPartial: false,
    previousPartial: false,
    conversionMetricsComparable: true,
  });

  assert.equal(result.adSets[0]?.metrics.conversions, null);
  assert.equal(result.adSets[0]?.metrics.conversionValue, null);
  assert.equal(result.adSets[0]?.metrics.cpa, null);
  assert.equal(result.adSets[0]?.metrics.roas, null);
});
