import assert from "node:assert/strict";
import test from "node:test";
import { buildDemoReviewRecommendations, buildChangeEntries, buildInsightsSummary, changeTone, evaluateTargets, explainChanges, parseTargetField, pickKpiKeys, pickTopActions, sortByPriority } from "./campaign-insights-summary.ts";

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

// ---------------------------------------------------------------------------
// Advertiser targets
// ---------------------------------------------------------------------------

const targets = (overrides = {}) => ({ targetCpa: null, targetRoas: null, currency: "INR", ...overrides });

test("no targets means nothing to evaluate", () => {
  assert.deepEqual(evaluateTargets(null, healthyMetrics, "INR"), []);
  assert.deepEqual(evaluateTargets(targets(), healthyMetrics, "INR"), []);
});

test("cost per conversion: above the target misses, at or below meets", () => {
  const [miss] = evaluateTargets(targets({ targetCpa: 24 }), healthyMetrics, "INR");
  assert.equal(miss.status, "misses");
  assert.equal(miss.metric, "cpa");
  assert.equal(miss.gapPercent, 25);
  const [atTarget] = evaluateTargets(targets({ targetCpa: 30 }), healthyMetrics, "INR");
  assert.equal(atTarget.status, "meets");
  const [better] = evaluateTargets(targets({ targetCpa: 40 }), healthyMetrics, "INR");
  assert.equal(better.status, "meets");
  assert.equal(better.gapPercent, -25);
});

test("ROAS: below the target misses, at or above meets", () => {
  const [miss] = evaluateTargets(targets({ targetRoas: 5 }), healthyMetrics, "INR");
  assert.equal(miss.status, "misses");
  assert.equal(miss.gapPercent, 20);
  assert.equal(evaluateTargets(targets({ targetRoas: 4 }), healthyMetrics, "INR")[0].status, "meets");
  assert.equal(evaluateTargets(targets({ targetRoas: 3 }), healthyMetrics, "INR")[0].status, "meets");
});

test("withheld CPA and ROAS are never compared with a target", () => {
  const withheld = { ...healthyMetrics, cpa: null, roas: null };
  const items = evaluateTargets(targets({ targetCpa: 20, targetRoas: 4 }), withheld, "INR");
  assert.deepEqual(items.map((item) => item.status), ["withheld", "withheld"]);
  assert.ok(items.every((item) => item.actual === null && item.gapPercent === null));
  assert.match(items[0].reason, /attribution is not verified/);
});

test("no conversions in the period is no data, not a missed target", () => {
  const none = { ...healthyMetrics, conversions: 0, cpa: null, roas: null };
  const items = evaluateTargets(targets({ targetCpa: 20, targetRoas: 4 }), none, "INR");
  assert.deepEqual(items.map((item) => item.status), ["no_data", "no_data"]);
});

test("a CPA target is withheld when the currency differs or is unknown, but ROAS is unitless", () => {
  const mismatch = evaluateTargets(targets({ targetCpa: 20, targetRoas: 3, currency: "USD" }), healthyMetrics, "INR");
  assert.equal(mismatch[0].status, "withheld");
  assert.match(mismatch[0].reason, /saved in USD but this report is in INR/);
  assert.equal(mismatch[1].status, "meets");
  const unknown = evaluateTargets(targets({ targetCpa: 20, targetRoas: 3 }), healthyMetrics, null);
  assert.equal(unknown[0].status, "withheld");
  assert.equal(unknown[1].status, "meets");
  const noSavedCurrency = evaluateTargets(targets({ targetCpa: 40, currency: null }), healthyMetrics, "INR");
  assert.equal(noSavedCurrency[0].status, "meets");
});

test("a large missed target needs attention and says so in plain words", () => {
  const summary = summarize({ targetChecks: evaluateTargets(targets({ targetCpa: 24 }), healthyMetrics, "INR") });
  assert.equal(summary.verdict, "attention");
  assert.equal(summary.detail, "Cost per conversion is 25% above your target.");
});

test("a small missed target means watch closely", () => {
  const summary = summarize({ targetChecks: evaluateTargets(targets({ targetRoas: 4.2 }), healthyMetrics, "INR") });
  assert.equal(summary.verdict, "watch");
  assert.equal(summary.detail, "ROAS is 5% below your target.");
  const tiny = summarize({ targetChecks: evaluateTargets(targets({ targetRoas: 4.01 }), healthyMetrics, "INR") });
  assert.match(tiny.detail, /less than 1% below your target/);
});

test("target misses are combined with period findings", () => {
  const summary = summarize({
    findings: [{ category: "efficiency", priority: "high", title: "Cost per conversion increased materially" }],
    targetChecks: evaluateTargets(targets({ targetCpa: 24 }), healthyMetrics, "INR"),
  });
  assert.equal(summary.verdict, "attention");
  assert.match(summary.detail, /1 high-priority change found/);
  assert.match(summary.detail, /Cost per conversion is 25% above your target\.$/);
});

test("meeting every target is reported as on target", () => {
  const summary = summarize({ targetChecks: evaluateTargets(targets({ targetCpa: 40, targetRoas: 3 }), healthyMetrics, "INR") });
  assert.equal(summary.verdict, "on_target");
  assert.equal(summary.headline, "Meeting your targets");
  assert.equal(summary.detail, "All 2 targets you set are being met in this period.");
  const single = summarize({ targetChecks: evaluateTargets(targets({ targetCpa: 40 }), healthyMetrics, "INR") });
  assert.equal(single.detail, "The target you set is being met in this period.");
});

test("a target that could not be checked is never reported as met", () => {
  const withheld = { ...healthyMetrics, cpa: null, roas: null };
  const onlyWithheld = summarize({ currentMetrics: withheld, targetChecks: evaluateTargets(targets({ targetCpa: 20 }), withheld, "INR") });
  assert.equal(onlyWithheld.verdict, "no_major_changes");
  const mixed = summarize({ targetChecks: evaluateTargets(targets({ targetCpa: 40, currency: "USD", targetRoas: 3 }), healthyMetrics, "INR") });
  assert.equal(mixed.verdict, "on_target");
  assert.match(mixed.detail, /The 1 target that could be checked is being met\. The rest could not be checked/);
});

test("limited data still outranks on target, but a real miss outranks limited data", () => {
  const meeting = evaluateTargets(targets({ targetCpa: 40 }), healthyMetrics, "INR");
  assert.equal(summarize({ coverageComplete: false, targetChecks: meeting }).verdict, "limited_data");
  const missing = evaluateTargets(targets({ targetCpa: 24 }), healthyMetrics, "INR");
  assert.equal(summarize({ coverageComplete: false, targetChecks: missing }).verdict, "attention");
});

test("no delivery outranks targets", () => {
  const zero = { ...healthyMetrics, impressions: 0 };
  const summary = summarize({ currentMetrics: zero, targetChecks: evaluateTargets(targets({ targetCpa: 24 }), zero, "INR") });
  assert.equal(summary.verdict, "no_delivery");
});

test("target fields: empty clears, numbers parse, junk is rejected", () => {
  assert.deepEqual(parseTargetField(""), { ok: true, value: null });
  assert.deepEqual(parseTargetField("   "), { ok: true, value: null });
  assert.deepEqual(parseTargetField("250"), { ok: true, value: 250 });
  assert.deepEqual(parseTargetField(" 1,250.50 "), { ok: true, value: 1250.5 });
  assert.deepEqual(parseTargetField(".5"), { ok: true, value: 0.5 });
  for (const bad of ["0", "-3", "abc", "3x", "1e3", "1.2.3", "Infinity", "₹250"]) {
    assert.deepEqual(parseTargetField(bad), { ok: false }, `${bad} should be rejected`);
  }
});

test("change tone depends on whether higher or lower is better", () => {
  assert.equal(changeTone("cpa", 28.2), "bad");
  assert.equal(changeTone("cpa", -10), "good");
  assert.equal(changeTone("roas", -35), "bad");
  assert.equal(changeTone("roas", 12), "good");
  assert.equal(changeTone("ctr", -22), "bad");
  assert.equal(changeTone("cpc", 20), "bad");
  assert.equal(changeTone("spend", 40), "neutral");
  assert.equal(changeTone("roas", 0.4), "neutral");
  assert.equal(changeTone("roas", null), "neutral");
  assert.equal(changeTone("unknownMetric", 50), "neutral");
});

test("change entries list each measured metric once, in finding order, with labels", () => {
  const entries = buildChangeEntries([
    { evidence: [{ metric: "ctr", currentValue: 2.92, previousValue: 3.75, changePercent: -22.13 }] },
    { evidence: [{ metric: "cpa", currentValue: 155.76, previousValue: 121.49, changePercent: 28.21 }] },
    { evidence: [{ metric: "ctr", currentValue: 1, previousValue: 2, changePercent: -50 }] },
    { evidence: [{ metric: "mystery", currentValue: 1, previousValue: 2, changePercent: 10 }] },
    {},
  ]);
  assert.deepEqual(entries.map((entry) => [entry.metric, entry.label, entry.tone]), [
    ["ctr", "Click-through rate", "bad"],
    ["cpa", "Cost per conversion", "bad"],
  ]);
  assert.equal(entries[0].currentValue, 2.92);
  assert.equal(buildChangeEntries([{ evidence: entries }], 1).length, 1);
});

test("change notes restate measured moves without naming a cause", () => {
  const previous = { spend: 10934.36, conversions: 90, ctr: 3.75, cpc: 2.66, roas: 14.4 };
  const current = { spend: 14018.4, conversions: 90, ctr: 2.92, cpc: 3.43, roas: 9.31 };
  const notes = explainChanges(current, previous);
  assert.deepEqual(notes, [
    "Spend rose 28% while conversions stayed about the same, so each conversion cost more.",
    "Click-through rate fell 22% and cost per click rose 29%.",
    "ROAS fell 35%: each unit of spend returned less conversion value than in the previous period.",
  ]);
  assert.ok(notes.every((note) => !/because|caused|due to|reason/i.test(note)));
  assert.deepEqual(explainChanges({ spend: 100, conversions: 10 }, { spend: 100, conversions: 10 }), []);
  assert.deepEqual(explainChanges({ spend: 70, conversions: 12 }, { spend: 100, conversions: 10 }), ["Spend fell 30% while conversions rose 20%."]);
  assert.deepEqual(explainChanges({ spend: 130, conversions: 8 }, { spend: 100, conversions: 10 }), ["Spend rose 30% while conversions fell 20%."]);
  assert.deepEqual(explainChanges({ spend: 130 }, { spend: 0, conversions: 10 }), []);
});

test("sorting by priority is stable and leaves the input untouched", () => {
  const input = [
    { id: "a", priority: "low" },
    { id: "b", priority: "high" },
    { id: "c", priority: "medium" },
    { id: "d", priority: "high" },
  ];
  assert.deepEqual(sortByPriority(input).map((item) => item.id), ["b", "d", "c", "a"]);
  assert.deepEqual(input.map((item) => item.id), ["a", "b", "c", "d"]);
});

test("top actions keep the extra detail fields", () => {
  const [first] = pickTopActions([{ title: "Check tracking", priority: "high", detail: "Why", action: "Do this" }]);
  assert.equal(first.detail, "Why");
  assert.equal(first.action, "Do this");
});
