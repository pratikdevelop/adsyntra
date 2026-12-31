import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGoogleCampaignBudgetGuidance,
  buildGoogleCampaignBudgetLookupQuery,
  buildGoogleCampaignBudgetResourceQuery,
  buildWithheldCampaignBudgetGuidance,
} from "./campaign-insights.budget.js";

const fetchedAt = "2026-12-24T10:00:00.000Z";
const budget = {
  resourceName: "customers/1234567890/campaignBudgets/456",
  period: "DAILY",
  amountMicros: 10_000_000,
  explicitlyShared: false,
  referenceCount: 1,
};
const recommendation = {
  type: "CAMPAIGN_BUDGET",
  currentBudgetAmountMicros: 10_000_000,
  recommendedBudgetAmountMicros: 20_000_000,
  budgetOptions: [
    { budgetAmountMicros: 15_000_000 },
    { budgetAmountMicros: 20_000_000 },
    { budgetAmountMicros: 25_000_000 },
  ],
};

test("uses Google provider budget options as a currency-normalized advisory daily range", () => {
  const result = buildGoogleCampaignBudgetGuidance({
    budget,
    currency: "INR",
    recommendations: [recommendation],
    fetchedAt,
    scope: {
      accountId: "1234567890",
      campaignId: "456",
      reportingPeriod: {
        since: "2026-12-01",
        until: "2026-12-07",
        timezone: "Asia/Kolkata",
        currency: "INR",
      },
    },
  });
  assert.equal(result.status, "recommended");
  assert.equal(result.state, "suggested");
  assert.equal(result.accountId, "1234567890");
  assert.equal(result.campaignId, "456");
  assert.equal(result.reportingPeriod?.timezone, "Asia/Kolkata");
  assert.equal(result.freshness, "fresh");
  assert.equal(result.sampleSufficiency, "sufficient");
  assert.equal(result.confidence, "provider_native");
  assert.equal(result.evidence.optionCount, 3);
  assert.equal(result.proposedAction.type, "review_campaign");
  assert.equal(result.limitations.length >= 1, true);
  assert.deepEqual(result.range, { minDailyAmount: 15, maxDailyAmount: 25 });
  assert.equal(result.currentDailyAmount, 10);
  assert.equal(result.recommendedDailyAmount, 20);
  assert.equal(result.currency, "INR");
  assert.equal(result.source, "google_ads_recommendation");
  assert.equal(result.advisoryOnly, true);
});

test("withholds provider budget guidance for shared or ambiguous campaign budgets", () => {
  const shared = buildGoogleCampaignBudgetGuidance({
    budget: { ...budget, explicitlyShared: true, referenceCount: 3 },
    currency: "INR",
    recommendations: [recommendation],
    fetchedAt,
  });
  assert.equal(shared.status, "withheld");
  assert.equal(shared.state, "withheld");
  assert.equal(shared.sampleSufficiency, "inconclusive");
  assert.match(shared.reason, /shared/);

  const unknownOwnership = buildGoogleCampaignBudgetGuidance({
    budget: { ...budget, referenceCount: null },
    currency: "INR",
    recommendations: [recommendation],
    fetchedAt,
  });
  assert.equal(unknownOwnership.status, "withheld");
});

test("withholds when provider recommendation is absent, multiple, stale or has no valid range", () => {
  const base = { budget, currency: "INR", fetchedAt };
  assert.equal(buildGoogleCampaignBudgetGuidance({ ...base, recommendations: [] }).status, "withheld");
  assert.equal(buildGoogleCampaignBudgetGuidance({ ...base, recommendations: [recommendation, recommendation] }).status, "withheld");
  assert.equal(buildGoogleCampaignBudgetGuidance({
    ...base,
    recommendations: [{ ...recommendation, currentBudgetAmountMicros: 9_000_000 }],
  }).status, "withheld");
  assert.equal(buildGoogleCampaignBudgetGuidance({
    ...base,
    recommendations: [{ ...recommendation, budgetOptions: [{ budgetAmountMicros: 20_000_000 }] }],
  }).status, "withheld");
});

test("withholds non-daily budgets and unsupported currencies", () => {
  assert.equal(buildGoogleCampaignBudgetGuidance({
    budget: { ...budget, period: "CUSTOM_PERIOD" },
    currency: "INR",
    recommendations: [recommendation],
    fetchedAt,
  }).status, "withheld");
  assert.equal(buildGoogleCampaignBudgetGuidance({
    budget,
    currency: null,
    recommendations: [recommendation],
    fetchedAt,
  }).status, "withheld");
});

test("builds campaign and campaign-budget GAQL only from validated resource identifiers", () => {
  const campaignQuery = buildGoogleCampaignBudgetLookupQuery("123456");
  assert.match(campaignQuery, /campaign\.id = 123456/);
  assert.match(campaignQuery, /SELECT campaign\.id, campaign\.status, campaign\.campaign_budget/);
  assert.throws(() => buildGoogleCampaignBudgetLookupQuery("123' OR 1=1"), /numeric/);

  const budgetQuery = buildGoogleCampaignBudgetResourceQuery("customers/123456/campaignBudgets/789");
  assert.match(budgetQuery, /FROM campaign_budget/);
  assert.match(budgetQuery, /campaign_budget\.has_recommended_budget/);
  assert.match(budgetQuery, /campaign_budget\.recommended_budget_amount_micros/);
  assert.match(budgetQuery, /campaign_budget\.resource_name = 'customers\/123456\/campaignBudgets\/789'/);
  assert.throws(() => buildGoogleCampaignBudgetResourceQuery("customers/123/campaignBudgets/1'"), /resource name/);
});

test("uses an exact Google-native recommended daily amount even when a multi-option range is unavailable", () => {
  const result = buildGoogleCampaignBudgetGuidance({
    budget: {
      ...budget,
      hasRecommendedBudget: true,
      recommendedBudgetAmountMicros: 18_000_000,
    },
    currency: "INR",
    recommendations: [],
    fetchedAt,
  });
  assert.equal(result.status, "recommended");
  assert.equal(result.source, "google_ads_recommendation");
  assert.equal(result.confidence, "provider_native");
  assert.equal(result.currentDailyAmount, 10);
  assert.equal(result.recommendedDailyAmount, 18);
  assert.equal(result.range, null);
  assert.equal(result.evidence.optionCount, 0);
  assert.match(result.reason, /provider-native recommended daily budget amount/);
});

test("Meta budget guidance remains withheld without a provider-native evidence path", () => {
  const result = buildWithheldCampaignBudgetGuidance(
    "metaAds",
    "USD",
    fetchedAt,
    "No supported provider-native Meta budget recommendation is available in this report.",
  );
  assert.equal(result.status, "withheld");
  assert.equal(result.range, null);
  assert.equal(result.advisoryOnly, true);
});
