import assert from "node:assert/strict";
import test from "node:test";
import { buildDemoReviewRecommendations, buildInsightsSummary, pickKpiKeys, pickTopActions } from "./campaign-insights-summary.ts";

const healthyMetrics = {
  spend: 1200,
  impressions: 50000,
  clicks: 900,
  ctr: 1.8,
  cpc: 1.33,
  conversions: 40,
  conversionValue: 4800,
  cpa: 30,
  roas: 4,
};

function summarize(overrides = {}) {
  return buildInsightsSummary({
    currentMetrics: healthyMetrics,
    findings: [],
    coverageComplete: true,
    currentPartial: false,
    ...overrides,
  });
}

test("zero impressions is reported as no delivery, not as healthy", () => {
  const summary = summarize({ currentMetrics: { ...healthyMetrics, impressions: 0, spend: 0, clicks: 0 } });
  assert.equal(summary.verdict, "no_delivery");
  assert.match(summary.detail, /status, schedule and budget/);
});

test("a high-priority finding needs attention and names the finding", () => {
  const summary = summarize({
    findings: [{ category: "efficiency", priority: "high", title: "Cost per conversion increased materially" }],
  });
  assert.equal(summary.verdict, "attention");
  assert.match(summary.detail, /1 high-priority change found/);
  assert.match(summary.detail, /Cost per conversion increased materially/);
});

test("high findings win over medium findings and long lists are truncated", () => {
  const summary = summarize({
    findings: [
      { category: "performance_change", priority: "medium", title: "Click-through rate decreased materially" },
      { category: "efficiency", priority: "high", title: "Cost per conversion increased materially" },
      { category: "efficiency", priority: "high", title: "Return on ad spend decreased materially" },
      { category: "efficiency", priority: "high", title: "Third high finding" },
    ],
  });
  assert.equal(summary.verdict, "attention");
  assert.match(summary.detail, /3 high-priority changes found/);
  assert.match(summary.detail, /\+1 more/);
  assert.doesNotMatch(summary.detail, /Click-through rate decreased/);
});

test("only a medium finding means watch closely", () => {
  const summary = summarize({
    findings: [{ category: "performance_change", priority: "medium", title: "Click-through rate decreased materially" }],
  });
  assert.equal(summary.verdict, "watch");
});

test("an improvement finding (low priority) does not raise a warning", () => {
  const summary = summarize({
    findings: [{ category: "performance_change", priority: "low", title: "Click-through rate increased materially" }],
  });
  assert.equal(summary.verdict, "no_major_changes");
  assert.match(summary.detail, /does not check results against your own targets/);
});

test("no findings with complete coverage is a period comparison, not an 'on track' claim", () => {
  const summary = summarize();
  assert.equal(summary.verdict, "no_major_changes");
  assert.doesNotMatch(summary.headline, /on track/i);
});

test("incomplete coverage, partial data or a measurement-quality finding limits the verdict", () => {
  assert.equal(summarize({ coverageComplete: false }).verdict, "limited_data");
  assert.equal(summarize({ currentPartial: true }).verdict, "limited_data");
  assert.equal(
    summarize({ findings: [{ category: "measurement_quality", priority: "low", title: "Insufficient metrics" }] }).verdict,
    "limited_data",
  );
});

test("missing impressions is limited data and is not treated as no delivery", () => {
  const summary = summarize({ currentMetrics: { ...healthyMetrics, impressions: null } });
  assert.equal(summary.verdict, "limited_data");
});

test("a real high finding still wins when data is also partial", () => {
  const summary = summarize({
    coverageComplete: false,
    findings: [
      { category: "measurement_quality", priority: "low", title: "Insufficient metrics" },
      { category: "efficiency", priority: "high", title: "Return on ad spend decreased materially" },
    ],
  });
  assert.equal(summary.verdict, "attention");
  assert.doesNotMatch(summary.detail, /Insufficient metrics/);
});

test("KPI choice follows the data that exists", () => {
  assert.deepEqual(pickKpiKeys(healthyMetrics), ["spend", "conversions", "cpa", "roas"]);
  assert.deepEqual(pickKpiKeys({ ...healthyMetrics, roas: null }), ["spend", "conversions", "cpa", "ctr"]);
  assert.deepEqual(pickKpiKeys({ ...healthyMetrics, conversions: 0 }), ["spend", "clicks", "ctr", "cpc"]);
  assert.deepEqual(pickKpiKeys({ spend: 10, conversions: null }), ["spend", "clicks", "ctr", "cpc"]);
});

test("withheld cost per conversion and ROAS are never picked as KPI cards", () => {
  const withheld = { ...healthyMetrics, cpa: null, roas: null };
  assert.deepEqual(pickKpiKeys(withheld), ["spend", "conversions", "ctr", "cpc"]);
  assert.deepEqual(pickKpiKeys({ ...healthyMetrics, cpa: null }), ["spend", "conversions", "roas", "ctr"]);
});

test("efficiencyWithheld is set only when conversions exist but both ratios are missing", () => {
  assert.equal(summarize().efficiencyWithheld, false);
  assert.equal(summarize({ currentMetrics: { ...healthyMetrics, cpa: null, roas: null } }).efficiencyWithheld, true);
  assert.equal(summarize({ currentMetrics: { ...healthyMetrics, cpa: null } }).efficiencyWithheld, false);
  assert.equal(summarize({ currentMetrics: { ...healthyMetrics, conversions: 0, cpa: null, roas: null } }).efficiencyWithheld, false);
});

test("top actions are priority ordered, de-duplicated and limited", () => {
  const picked = pickTopActions([
    { title: "Review creative", priority: "low" },
    { title: "Check tracking", priority: "high" },
    { title: "  check tracking ", priority: "medium" },
    { title: "Refresh audience", priority: "medium" },
    { title: "Review budget", priority: "medium" },
  ]);
  assert.deepEqual(picked.map((item) => item.title), ["Check tracking", "Refresh audience", "Review budget"]);
});

test("top actions keep the original order inside the same priority and ignore blank titles", () => {
  const picked = pickTopActions([
    { title: "B", priority: "medium" },
    { title: "", priority: "high" },
    { title: "A", priority: "medium" },
  ], 5);
  assert.deepEqual(picked.map((item) => item.title), ["B", "A"]);
  assert.deepEqual(pickTopActions([{ title: "x", priority: "high" }], 0), []);
});


test("performance demo has deterministic, labelled review recommendations before AI analysis", () => {
  const recommendations = buildDemoReviewRecommendations({
    provider: "googleAds",
    scenario: "performance",
    currentMetrics: { spend: 1000, impressions: 40000, clicks: 1100, ctr: 2.75 },
    previousMetrics: { spend: 800, impressions: 32000, clicks: 1200, ctr: 3.75 },
  });

  assert.equal(recommendations.length, 2);
  assert.ok(recommendations.every((item) => item.demoOnly && item.advisoryOnly));
  assert.ok(recommendations.every((item) => /illustrative demo fixture/i.test(item.limitations.join(" "))));
  assert.deepEqual(
    recommendations.map((item) => item.proposedAction.type),
    ["review_creative", "review_campaign"],
  );
  assert.match(recommendations[0].rationale, /3\.75% to 2\.75%/);
});

test("zero-delivery demo still offers a safe delivery-check sample recommendation", () => {
  const recommendations = buildDemoReviewRecommendations({
    provider: "metaAds",
    scenario: "zeroDelivery",
    currentMetrics: { spend: 0, impressions: 0, clicks: 0, ctr: null },
    previousMetrics: { spend: 0, impressions: 0, clicks: 0, ctr: null },
  });

  assert.equal(recommendations.length, 1);
  assert.equal(recommendations[0].title, "Verify delivery prerequisites");
  assert.equal(recommendations[0].demoOnly, true);
  assert.equal(recommendations[0].proposedAction.type, "review_campaign");
  assert.match(recommendations[0].rationale, /intentionally shows no spend, impressions or clicks/i);
});
