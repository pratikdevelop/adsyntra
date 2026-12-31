import assert from "node:assert/strict";
import test from "node:test";
import { buildCampaignInsightMetrics } from "./campaign-insights.metrics.js";
import { buildCampaignInsightSegmentAnalysis, type CampaignInsightSegmentSource } from "./campaign-insights.segments.js";

function googleMetrics(input: {
  impressions?: number;
  clicks?: number;
  costMicros?: number;
  conversions?: number;
  conversionsValue?: number;
} = {}) {
  return buildCampaignInsightMetrics([{
    metrics: {
      impressions: input.impressions ?? 0,
      clicks: input.clicks ?? 0,
      costMicros: input.costMicros ?? 0,
      conversions: input.conversions ?? 0,
      conversionsValue: input.conversionsValue ?? 0,
    },
  }], "googleAds");
}

function source(
  dimension: string,
  rows: Array<{ key: string; label: string; row: Record<string, unknown> }>,
  status: "available" | "unsupported" | "not_applicable" | "unavailable" | "error" = "available",
): CampaignInsightSegmentSource {
  return { dimension, endpoint: "Google Ads API test fixture", status, rows };
}

function emptySources() {
  return {
    placement: [] as CampaignInsightSegmentSource[],
    audience: [] as CampaignInsightSegmentSource[],
    device: [] as CampaignInsightSegmentSource[],
    keyword: [] as CampaignInsightSegmentSource[],
  };
}

test("ranks segment rows by conversions and calculates contribution shares", () => {
  const currentCampaign = googleMetrics({
    impressions: 10_000, clicks: 500, costMicros: 100_000_000,
    conversions: 10, conversionsValue: 250,
  });
  const current = emptySources();
  const previous = emptySources();
  current.audience = [source("age", [
    { key: "18_24", label: "18–24", row: { metrics: { impressions: 3_000, clicks: 150, costMicros: 30_000_000, conversions: 2, conversionsValue: 40 } } },
    { key: "25_34", label: "25–34", row: { metrics: { impressions: 7_000, clicks: 350, costMicros: 70_000_000, conversions: 8, conversionsValue: 210 } } },
  ])];
  previous.audience = [source("age", [
    { key: "18_24", label: "18–24", row: { metrics: { impressions: 3_000, clicks: 100, costMicros: 25_000_000, conversions: 1, conversionsValue: 20 } } },
    { key: "25_34", label: "25–34", row: { metrics: { impressions: 5_000, clicks: 200, costMicros: 55_000_000, conversions: 4, conversionsValue: 80 } } },
  ])];

  const result = buildCampaignInsightSegmentAnalysis({
    provider: "googleAds",
    campaignMetrics: currentCampaign,
    currentSources: current,
    previousSources: previous,
    conversionMetricsComparable: true,
  });

  assert.equal(result.audience.rankingMetric, "roas");
  assert.equal(result.audience.bestSegment?.label, "25–34");
  assert.equal(result.audience.bestSegment?.contribution.conversions, 80);
  assert.equal(result.audience.rows.find((row) => row.label === "18–24")?.sampleStatus, "low");
  assert.equal(result.audience.rows.find((row) => row.label === "25–34")?.changes.conversions, 100);
  assert.equal(result.audience.status, "available");
});

test("ranks age and gender segments independently instead of comparing unlike dimensions", () => {
  const current = emptySources();
  const previous = emptySources();
  const ageRows = [
    { key: "25_34", label: "25–34", row: { metrics: { impressions: 6_000, clicks: 300, costMicros: 40_000_000, conversions: 8, conversionsValue: 200 } } },
    { key: "35_44", label: "35–44", row: { metrics: { impressions: 4_000, clicks: 200, costMicros: 60_000_000, conversions: 2, conversionsValue: 50 } } },
  ];
  const genderRows = [
    { key: "FEMALE", label: "Female", row: { metrics: { impressions: 4_500, clicks: 220, costMicros: 30_000_000, conversions: 5, conversionsValue: 100 } } },
    { key: "MALE", label: "Male", row: { metrics: { impressions: 5_500, clicks: 280, costMicros: 70_000_000, conversions: 5, conversionsValue: 150 } } },
  ];
  current.audience = [source("age", ageRows), source("gender", genderRows)];
  previous.audience = [source("age", ageRows), source("gender", genderRows)];

  const result = buildCampaignInsightSegmentAnalysis({
    provider: "googleAds",
    campaignMetrics: googleMetrics({ impressions: 10_000, clicks: 500, costMicros: 100_000_000, conversions: 10, conversionsValue: 250 }),
    currentSources: current,
    previousSources: previous,
    conversionMetricsComparable: true,
  });

  assert.equal(result.audience.bestSegment, null);
  assert.equal(result.audience.dimensionRankings?.length, 2);
  assert.equal(result.audience.dimensionRankings?.find((item) => item.dimension === "age")?.bestSegment?.label, "25–34");
  assert.equal(result.audience.dimensionRankings?.find((item) => item.dimension === "gender")?.bestSegment?.label, "Female");
  assert.deepEqual(
    result.audience.rows.filter((row) => row.rank === 1).map((row) => row.dimension).sort(),
    ["age", "gender"],
  );
});

test("keeps insufficient segment samples directional and does not invent a conversion zero", () => {
  const current = emptySources();
  const previous = emptySources();
  current.device = [source("device", [{
    key: "MOBILE",
    label: "Mobile",
    row: { metrics: { impressions: 120, clicks: 4, costMicros: 1_000_000 } },
  }])];

  const result = buildCampaignInsightSegmentAnalysis({
    provider: "googleAds",
    campaignMetrics: googleMetrics({ impressions: 120, clicks: 4, costMicros: 1_000_000 }),
    currentSources: current,
    previousSources: previous,
  });

  assert.equal(result.device.rows[0]?.sampleStatus, "low");
  assert.equal(result.device.rows[0]?.metrics.conversions, null);
  assert.equal(result.device.rows[0]?.contribution.conversions, null);
  assert.ok(result.device.limitations.some((item) => item.includes("below the internal minimum")));
});

test("reports unsupported provider dimensions explicitly", () => {
  const current = emptySources();
  const previous = emptySources();
  current.keyword = [source("keyword", [], "unsupported")];
  previous.keyword = [source("keyword", [], "unsupported")];

  const result = buildCampaignInsightSegmentAnalysis({
    provider: "metaAds",
    campaignMetrics: buildCampaignInsightMetrics([], "metaAds"),
    currentSources: current,
    previousSources: previous,
  });

  assert.equal(result.keyword.status, "unsupported");
  assert.equal(result.keyword.rows.length, 0);
});

test("reports not-applicable dimensions without marking the report incomplete", () => {
  const current = emptySources();
  current.keyword = [source("keyword", [], "not_applicable")];

  const result = buildCampaignInsightSegmentAnalysis({
    provider: "googleAds",
    campaignMetrics: googleMetrics(),
    currentSources: current,
    previousSources: emptySources(),
  });

  assert.equal(result.keyword.status, "not_applicable");
  assert.equal(result.keyword.partial, false);
});

test("reports unavailable applicable dimensions and reduces segment coverage", () => {
  const current = emptySources();
  current.device = [source("device", [], "unavailable")];
  current.device[0]!.limitation = "Account context is unavailable.";

  const result = buildCampaignInsightSegmentAnalysis({
    provider: "googleAds",
    campaignMetrics: googleMetrics(),
    currentSources: current,
    previousSources: emptySources(),
  });

  assert.equal(result.device.status, "unavailable");
  assert.equal(result.device.partial, true);
  assert.ok(result.device.limitations.includes("Account context is unavailable."));
});

test("falls back to impressions when Performance Max placement rows do not expose clicks or conversions", () => {
  const current = emptySources();
  current.placement = [source("performanceMaxPlacement", [
    { key: "site-a", label: "Site A", row: { metrics: { impressions: 1_200 } } },
    { key: "site-b", label: "Site B", row: { metrics: { impressions: 400 } } },
  ])];

  const result = buildCampaignInsightSegmentAnalysis({
    provider: "googleAds",
    campaignMetrics: googleMetrics({ impressions: 5_000, clicks: 100, costMicros: 10_000_000, conversions: 8, conversionsValue: 40 }),
    currentSources: current,
    previousSources: emptySources(),
  });

  assert.equal(result.placement.rankingMetric, "impressions");
  assert.equal(result.placement.bestSegment?.label, "Site A");
  assert.equal(result.placement.bestSegment?.metrics.conversions, null);
  assert.equal(result.placement.bestSegment?.sampleStatus, "sufficient");
  assert.equal(result.placement.rows.find((row) => row.label === "Site B")?.sampleStatus, "low");
});

test("retains successful dimensions and flags partial segment coverage", () => {
  const current = emptySources();
  const previous = emptySources();
  current.placement = [
    source("placement", [{ key: "youtube", label: "YouTube", row: { metrics: { impressions: 2_000, clicks: 70, costMicros: 5_000_000 } } }]),
    source("placement", [], "error"),
  ];
  current.placement[1]!.limitation = "Placement sub-report failed.";
  previous.placement = [source("placement", [], "error")];

  const result = buildCampaignInsightSegmentAnalysis({
    provider: "googleAds",
    campaignMetrics: googleMetrics({ impressions: 2_000, clicks: 70, costMicros: 5_000_000 }),
    currentSources: current,
    previousSources: previous,
  });

  assert.equal(result.placement.status, "partial");
  assert.equal(result.placement.rows[0]?.label, "YouTube");
  assert.ok(result.placement.limitations.includes("Placement sub-report failed."));
});


test("flags deterministic segment outliers only after metric-specific sample thresholds", () => {
  const current = emptySources();
  current.placement = [source("placement", [
    {
      key: "low-ctr",
      label: "Low CTR placement",
      row: { metrics: { impressions: 2_000, clicks: 50, costMicros: 20_000_000, conversions: 2, conversionsValue: 100 } },
    },
    {
      key: "inefficient",
      label: "Inefficient placement",
      row: { metrics: { impressions: 5_000, clicks: 200, costMicros: 80_000_000, conversions: 5, conversionsValue: 200 } },
    },
  ])];

  const result = buildCampaignInsightSegmentAnalysis({
    provider: "googleAds",
    campaignMetrics: googleMetrics({
      impressions: 10_000,
      clicks: 500,
      costMicros: 100_000_000,
      conversions: 10,
      conversionsValue: 1_000,
    }),
    currentSources: current,
    previousSources: emptySources(),
    conversionMetricsComparable: true,
  });

  const outliers = result.placement.outliers;
  assert.ok(outliers.some((item) => item.segmentLabel === "Low CTR placement" && item.metric === "ctr"));
  assert.ok(outliers.some((item) => item.segmentLabel === "Low CTR placement" && item.metric === "cpc"));
  assert.ok(outliers.some((item) => item.segmentLabel === "Inefficient placement" && item.metric === "cpa"));
  assert.ok(outliers.some((item) => item.segmentLabel === "Inefficient placement" && item.metric === "roas"));
  assert.equal(outliers.every((item) => item.sampleSufficiency === "sufficient" && item.advisoryOnly), true);
  assert.equal(outliers.every((item) => item.limitations.length > 0 && item.proposedAction.description.length > 0), true);
});

test("withholds segment CPA and ROAS outliers when attribution is not comparable", () => {
  const current = emptySources();
  current.placement = [source("placement", [{
    key: "weak",
    label: "Weak placement",
    row: { metrics: { impressions: 5_000, clicks: 100, costMicros: 80_000_000, conversions: 5, conversionsValue: 200 } },
  }])];

  const result = buildCampaignInsightSegmentAnalysis({
    provider: "googleAds",
    campaignMetrics: googleMetrics({
      impressions: 10_000, clicks: 500, costMicros: 100_000_000,
      conversions: 10, conversionsValue: 800,
    }),
    currentSources: current,
    previousSources: emptySources(),
    conversionMetricsComparable: false,
  });

  assert.ok(result.placement.outliers.some((item) => item.metric === "ctr"));
  assert.ok(result.placement.outliers.some((item) => item.metric === "cpc"));
  assert.equal(result.placement.outliers.some((item) => item.metric === "cpa" || item.metric === "roas"), false);
  assert.equal(result.placement.rows[0]?.metrics.cpa, null);
  assert.equal(result.placement.rows[0]?.metrics.roas, null);
  assert.equal(result.placement.rows[0]?.previousMetrics.cpa, null);
  assert.equal(result.placement.rows[0]?.previousMetrics.roas, null);
  assert.notEqual(result.placement.rankingMetric, "roas");
});

test("withholds segment outliers for partial or low-volume breakdowns", () => {
  const partial = emptySources();
  partial.device = [{
    ...source("device", [{
      key: "mobile",
      label: "Mobile",
      row: { metrics: { impressions: 2_000, clicks: 100, costMicros: 50_000_000 } },
    }]),
    partial: true,
    limitation: "Provider data was truncated.",
  }];
  const lowVolume = emptySources();
  lowVolume.device = [source("device", [{
    key: "desktop",
    label: "Desktop",
    row: { metrics: { impressions: 120, clicks: 4, costMicros: 5_000_000 } },
  }])];

  const partialResult = buildCampaignInsightSegmentAnalysis({
    provider: "googleAds",
    campaignMetrics: googleMetrics({ impressions: 10_000, clicks: 500, costMicros: 100_000_000 }),
    currentSources: partial,
    previousSources: emptySources(),
  });
  const lowVolumeResult = buildCampaignInsightSegmentAnalysis({
    provider: "googleAds",
    campaignMetrics: googleMetrics({ impressions: 120, clicks: 4, costMicros: 5_000_000 }),
    currentSources: lowVolume,
    previousSources: emptySources(),
  });

  assert.equal(partialResult.device.outliers.length, 0);
  assert.equal(lowVolumeResult.device.outliers.length, 0);
});

test("defaults to withholding segment efficiency metrics until attribution comparability is verified", () => {
  const current = emptySources();
  current.placement = [source("placement", [{
    key: "unknown-attribution",
    label: "Unknown attribution placement",
    row: { metrics: { impressions: 5_000, clicks: 100, costMicros: 80_000_000, conversions: 5, conversionsValue: 200 } },
  }])];

  const result = buildCampaignInsightSegmentAnalysis({
    provider: "googleAds",
    campaignMetrics: googleMetrics({
      impressions: 10_000,
      clicks: 500,
      costMicros: 100_000_000,
      conversions: 10,
      conversionsValue: 800,
    }),
    currentSources: current,
    previousSources: emptySources(),
  });

  assert.equal(result.placement.rankingMetric, "conversions");
  assert.equal(result.placement.rows[0]?.metrics.cpa, null);
  assert.equal(result.placement.rows[0]?.metrics.roas, null);
  assert.equal(result.placement.rows[0]?.previousMetrics.cpa, null);
  assert.equal(result.placement.rows[0]?.previousMetrics.roas, null);
  assert.equal(result.placement.outliers.some((item) => item.metric === "cpa" || item.metric === "roas"), false);
});

test("applies the campaign objective when normalizing Meta segment conversion events", () => {
  const current = emptySources();
  current.placement = [source("placement", [{
    key: "lead-only-placement",
    label: "Lead-only placement",
    row: {
      spend: "40",
      impressions: "2000",
      clicks: "80",
      inline_link_clicks: "60",
      actions: [{ action_type: "lead", value: "4" }],
      action_values: [{ action_type: "lead", value: "200" }],
    },
  }])];

  const result = buildCampaignInsightSegmentAnalysis({
    provider: "metaAds",
    objective: "OUTCOME_SALES",
    campaignMetrics: buildCampaignInsightMetrics([
      {
        spend: "100",
        impressions: "5000",
        clicks: "200",
        inline_link_clicks: "150",
        actions: [{ action_type: "purchase", value: "10" }],
        action_values: [{ action_type: "purchase", value: "800" }],
      },
    ], "metaAds", null, "OUTCOME_SALES"),
    currentSources: current,
    previousSources: emptySources(),
    conversionMetricsComparable: true,
  });

  assert.equal(result.placement.rows[0]?.metrics.conversions, null);
  assert.equal(result.placement.rows[0]?.metrics.conversionValue, null);
  assert.equal(result.placement.rows[0]?.metrics.cpa, null);
  assert.equal(result.placement.rows[0]?.metrics.roas, null);
});
