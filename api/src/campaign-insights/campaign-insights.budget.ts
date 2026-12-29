export interface GoogleCampaignBudgetRecommendationOption {
  budgetAmountMicros: number;
}

export interface GoogleCampaignBudgetRecommendation {
  type: string;
  currentBudgetAmountMicros: number;
  recommendedBudgetAmountMicros: number;
  budgetOptions: GoogleCampaignBudgetRecommendationOption[];
}

export interface GoogleCampaignBudgetContext {
  resourceName: string | null;
  period: string | null;
  amountMicros: number | null;
  explicitlyShared: boolean | null;
  referenceCount: number | null;
  hasRecommendedBudget?: boolean | null;
  recommendedBudgetAmountMicros?: number | null;
}

export interface CampaignBudgetGuidanceScope {
  accountId: string;
  campaignId: string;
  reportingPeriod: {
    since: string;
    until: string;
    timezone: string | null;
    currency: string | null;
  };
}

export interface CampaignBudgetGuidance {
  status: "recommended" | "withheld";
  state: "suggested" | "withheld";
  provider: "googleAds" | "metaAds";
  accountId: string | null;
  campaignId: string | null;
  reportingPeriod: CampaignBudgetGuidanceScope["reportingPeriod"] | null;
  freshness: "fresh" | "unknown";
  sampleSufficiency: "sufficient" | "inconclusive";
  confidence: "provider_native" | "inconclusive";
  source: "google_ads_recommendation" | "none";
  currency: string | null;
  range: { minDailyAmount: number; maxDailyAmount: number } | null;
  currentDailyAmount: number | null;
  recommendedDailyAmount: number | null;
  recommendationType: string | null;
  evidence: {
    sourceEndpoint: string | null;
    fetchedAt: string;
    optionCount: number;
    currentDailyAmount: number | null;
    recommendedDailyAmount: number | null;
    range: { minDailyAmount: number; maxDailyAmount: number } | null;
  };
  proposedAction: {
    type: "review_campaign";
    description: string;
  };
  limitations: string[];
  sourceEndpoint: string | null;
  fetchedAt: string;
  reason: string;
  advisoryOnly: true;
}

const GOOGLE_BUDGET_ENDPOINT = "Google Ads API GoogleAdsService.Search (Campaign and CampaignBudget resources)";
const ALLOWED_BUDGET_RECOMMENDATION_TYPES = new Set([
  "CAMPAIGN_BUDGET",
  "FORECASTING_CAMPAIGN_BUDGET",
  "MARGINAL_ROI_CAMPAIGN_BUDGET",
  "MOVE_UNUSED_BUDGET",
]);

function positiveFinite(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function scopeFields(scope?: CampaignBudgetGuidanceScope) {
  return {
    accountId: scope?.accountId ?? null,
    campaignId: scope?.campaignId ?? null,
    reportingPeriod: scope?.reportingPeriod ?? null,
  };
}

export function buildGoogleCampaignBudgetLookupQuery(campaignId: string): string {
  if (!/^\d+$/.test(campaignId)) throw new Error("A numeric Google Ads campaign ID is required.");
  return [
    "SELECT campaign.id, campaign.status, campaign.campaign_budget",
    "FROM campaign",
    "WHERE campaign.id = " + campaignId + " AND campaign.status != 'REMOVED'",
    "LIMIT 1",
  ].join(" ");
}

export function buildGoogleCampaignBudgetResourceQuery(budgetResourceName: string): string {
  if (!/^customers\/\d+\/campaignBudgets\/\d+$/.test(budgetResourceName)) {
    throw new Error("A valid Google Ads campaign budget resource name is required.");
  }
  return [
    "SELECT campaign_budget.resource_name, campaign_budget.period, campaign_budget.amount_micros, campaign_budget.explicitly_shared, campaign_budget.reference_count, campaign_budget.has_recommended_budget, campaign_budget.recommended_budget_amount_micros, customer.currency_code",
    "FROM campaign_budget",
    "WHERE campaign_budget.resource_name = '" + budgetResourceName + "'",
    "LIMIT 1",
  ].join(" ");
}

export function buildGoogleCampaignBudgetGuidance(input: {
  budget: GoogleCampaignBudgetContext;
  currency: string | null;
  recommendations: GoogleCampaignBudgetRecommendation[];
  fetchedAt: string;
  scope?: CampaignBudgetGuidanceScope;
}): CampaignBudgetGuidance {
  const withheld = (reason: string): CampaignBudgetGuidance => ({
    status: "withheld",
    state: "withheld",
    provider: "googleAds",
    ...scopeFields(input.scope),
    freshness: "unknown",
    sampleSufficiency: "inconclusive",
    confidence: "inconclusive",
    source: "none",
    currency: input.currency,
    range: null,
    currentDailyAmount: null,
    recommendedDailyAmount: null,
    recommendationType: null,
    evidence: {
      sourceEndpoint: GOOGLE_BUDGET_ENDPOINT,
      fetchedAt: input.fetchedAt,
      optionCount: 0,
      currentDailyAmount: null,
      recommendedDailyAmount: null,
      range: null,
    },
    proposedAction: {
      type: "review_campaign",
      description: "Do not change the campaign budget from this report. Verify provider budget evidence first.",
    },
    limitations: [reason, "No budget amount is inferred from campaign performance or AI output."],
    sourceEndpoint: GOOGLE_BUDGET_ENDPOINT,
    fetchedAt: input.fetchedAt,
    reason,
    advisoryOnly: true,
  });

  if (!input.currency || !/^[A-Z]{3}$/.test(input.currency.toUpperCase())) {
    return withheld("The Google Ads account currency is unavailable, so a monetary budget range cannot be displayed safely.");
  }
  if (!input.budget.resourceName || !/^customers\/\d+\/campaignBudgets\/\d+$/.test(input.budget.resourceName)) {
    return withheld("A campaign-specific Google Ads budget resource could not be verified.");
  }
  if (input.budget.period !== "DAILY") {
    return withheld("Only an explicitly identified daily campaign budget is supported for this guidance. Custom-period budgets are not converted.");
  }
  if (input.budget.explicitlyShared !== false || input.budget.referenceCount !== 1) {
    return withheld("The campaign budget is shared or its single-campaign ownership could not be verified. No campaign-only budget range is shown.");
  }

  const currentBudgetMicros = positiveFinite(input.budget.amountMicros);
  if (currentBudgetMicros === null) {
    return withheld("The current provider budget amount is missing or invalid.");
  }
  if (input.recommendations.length > 1) {
    return withheld("Google Ads returned multiple budget recommendations for the same budget. The report withholds an ambiguous proposal.");
  }

  const recommendation = input.recommendations[0] ?? null;
  if (recommendation && !ALLOWED_BUDGET_RECOMMENDATION_TYPES.has(recommendation.type)) {
    return withheld("The provider recommendation type is not supported for campaign budget guidance.");
  }
  if (input.budget.hasRecommendedBudget === false && !recommendation) {
    return withheld("Google Ads reports that no recommended budget is available for this campaign budget.");
  }
  const recommendedCurrentMicros = recommendation
    ? positiveFinite(recommendation.currentBudgetAmountMicros)
    : currentBudgetMicros;
  const recommendedMicros = positiveFinite(input.budget.recommendedBudgetAmountMicros)
    ?? (recommendation ? positiveFinite(recommendation.recommendedBudgetAmountMicros) : null);
  if (
    recommendedCurrentMicros === null
    || recommendedMicros === null
    || Math.abs(recommendedCurrentMicros - currentBudgetMicros) > 1
    || recommendedMicros <= currentBudgetMicros
    || (input.budget.hasRecommendedBudget !== true && !recommendation)
  ) {
    return withheld("Google Ads has not returned a current, usable recommended daily budget above the campaign's existing amount. Refresh before considering a change.");
  }

  const options = [...new Set(
    (recommendation?.budgetOptions ?? [])
      .map((option) => positiveFinite(option.budgetAmountMicros))
      .filter((value): value is number => value !== null),
  )].sort((a, b) => a - b);
  if (recommendation && options.length < 2) {
    return withheld("Google Ads returned an incomplete budget option set. The report will not infer a range from partial options.");
  }
  const minOption = options[0];
  const maxOption = options.at(-1);
  if (
    recommendation
    && minOption !== undefined
    && maxOption !== undefined
    && (recommendedMicros < minOption || recommendedMicros > maxOption)
  ) {
    return withheld("Google Ads' recommended amount falls outside its returned budget options. Refresh before considering a change.");
  }
  const microsToCurrency = (value: number) => value / 1_000_000;
  const range = options.length >= 2
    && minOption !== undefined
    && maxOption !== undefined
    && recommendedMicros >= minOption
    && recommendedMicros <= maxOption
    ? {
        minDailyAmount: microsToCurrency(minOption),
        maxDailyAmount: microsToCurrency(maxOption),
      }
    : null;
  const hasProviderRange = range !== null;
  const currentDailyAmount = microsToCurrency(currentBudgetMicros);
  const recommendedDailyAmount = microsToCurrency(recommendedMicros);
  if (
    (range !== null && (
      !Number.isFinite(range.minDailyAmount)
      || !Number.isFinite(range.maxDailyAmount)
      || range.minDailyAmount <= 0
      || range.maxDailyAmount <= range.minDailyAmount
    ))
    || !Number.isFinite(currentDailyAmount)
    || !Number.isFinite(recommendedDailyAmount)
  ) {
    return withheld("Google Ads returned a budget range that could not be normalized safely.");
  }

  return {
    status: "recommended",
    state: "suggested",
    provider: "googleAds",
    ...scopeFields(input.scope),
    freshness: "fresh",
    sampleSufficiency: "sufficient",
    confidence: "provider_native",
    source: "google_ads_recommendation",
    currency: input.currency.toUpperCase(),
    range,
    currentDailyAmount,
    recommendedDailyAmount,
    recommendationType: recommendation?.type ?? null,
    evidence: {
      sourceEndpoint: GOOGLE_BUDGET_ENDPOINT,
      fetchedAt: input.fetchedAt,
      optionCount: options.length,
      currentDailyAmount,
      recommendedDailyAmount,
      range,
    },
    proposedAction: {
      type: "review_campaign",
      description: "Review the Google-provided daily budget recommendation. Apply only after the current campaign and non-shared budget are revalidated and the advertiser explicitly approves the exact amount.",
    },
    limitations: [
      ...(hasProviderRange ? [] : ["Google Ads returned an exact recommended daily amount but did not provide a multi-option budget range."]),
      "Google's underlying forecast sample and confidence score are not exposed in this report.",
      "Provider budget options are estimates, not guaranteed performance outcomes.",
      "This is scoped to a verified non-shared daily campaign budget and does not change the campaign.",
    ],
    sourceEndpoint: GOOGLE_BUDGET_ENDPOINT,
    fetchedAt: input.fetchedAt,
    reason: hasProviderRange
      ? "This daily budget range comes from active Google Ads campaign-budget recommendation options. It is advisory only and has not changed the campaign budget."
      : "Google Ads returned a provider-native recommended daily budget amount. A multi-option range was not available; the exact provider amount is shown for review only.",
    advisoryOnly: true,
  };
}

export function buildWithheldCampaignBudgetGuidance(
  provider: "googleAds" | "metaAds",
  currency: string | null,
  fetchedAt: string,
  reason: string,
  scope?: CampaignBudgetGuidanceScope,
): CampaignBudgetGuidance {
  const endpoint = provider === "googleAds" ? GOOGLE_BUDGET_ENDPOINT : null;
  return {
    status: "withheld",
    state: "withheld",
    provider,
    ...scopeFields(scope),
    freshness: "unknown",
    sampleSufficiency: "inconclusive",
    confidence: "inconclusive",
    source: "none",
    currency,
    range: null,
    currentDailyAmount: null,
    recommendedDailyAmount: null,
    recommendationType: null,
    evidence: {
      sourceEndpoint: endpoint,
      fetchedAt,
      optionCount: 0,
      currentDailyAmount: null,
      recommendedDailyAmount: null,
      range: null,
    },
    proposedAction: {
      type: "review_campaign",
      description: "Do not change the campaign budget from this report. Verify provider-native evidence first.",
    },
    limitations: [reason, "No budget amount is inferred from campaign performance or AI output."],
    sourceEndpoint: endpoint,
    fetchedAt,
    reason,
    advisoryOnly: true,
  };
}
