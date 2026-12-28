import type { CampaignInsightMetrics, CampaignInsightProvider } from "./campaign-insights.analysis.js";

type JsonRecord = Record<string, unknown>;

const META_CONVERSION_ACTION = /(^|[._])(purchase|lead(?:_grouped)?|complete_registration|contact|submit_application|subscribe|schedule|start_trial)([._]|$)/i;
const META_POTENTIAL_CONVERSION_ACTION = /(^|[._])(conversion|purchase|lead|complete_registration|contact|submit_application|subscribe|schedule|start_trial|trial|add_to_cart|initiate_checkout|donate|custom)([._]|$)/i;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : {};
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function sumField(rows: JsonRecord[], key: string): number | null {
  if (!rows.length) return null;
  let total = 0;
  let found = false;
  for (const row of rows) {
    const value = numberOrNull(asRecord(row.metrics)[key] ?? row[key]);
    if (value === null) continue;
    total += value;
    found = true;
  }
  return found ? total : null;
}

function ratio(numerator: number | null, denominator: number | null, multiplier = 1): number | null {
  if (numerator === null || denominator === null || denominator <= 0) return null;
  return Math.round((numerator / denominator * multiplier) * 100) / 100;
}

function sumMetaActions(rows: JsonRecord[], key: string): number | null {
  if (!rows.length) return null;
  let fieldPresent = false;
  let recognizedAction = false;
  let unknownValue = false;
  let unknownConversionAction = false;
  let total = 0;
  for (const row of rows) {
    if (!Array.isArray(row[key])) continue;
    fieldPresent = true;
    for (const item of row[key] as unknown[]) {
      const action = asRecord(item);
      const type = typeof action.action_type === "string" ? action.action_type : "";
      if (!META_CONVERSION_ACTION.test(type)) {
        if (META_POTENTIAL_CONVERSION_ACTION.test(type)) unknownConversionAction = true;
        continue;
      }
      recognizedAction = true;
      const value = numberOrNull(action.value);
      if (value === null) unknownValue = true;
      else total += value;
    }
  }
  if (!fieldPresent) return null;
  if (unknownConversionAction) return null;
  if (!recognizedAction) return 0;
  return unknownValue ? null : total;
}

/** Normalize provider campaign rows without treating unavailable values as zero. */
export function buildCampaignInsightMetrics(
  rows: JsonRecord[],
  provider: CampaignInsightProvider,
  aggregate: JsonRecord | null = null,
): CampaignInsightMetrics {
  if (!rows.length) {
    return {
      spend: null,
      impressions: null,
      reach: null,
      frequency: null,
      clicks: null,
      linkClicks: null,
      ctr: null,
      cpm: null,
      cpc: null,
      conversions: null,
      conversionValue: null,
      cpa: null,
      roas: null,
    };
  }

  let spend: number | null;
  let impressions: number | null;
  let reach: number | null = null;
  let frequency: number | null = null;
  let clicks: number | null;
  let linkClicks: number | null = null;
  let conversions: number | null;
  let conversionValue: number | null;

  if (provider === "googleAds") {
    const costMicros = sumField(rows, "costMicros");
    spend = costMicros === null ? null : costMicros / 1_000_000;
    impressions = sumField(rows, "impressions");
    clicks = sumField(rows, "clicks");
    conversions = sumField(rows, "conversions");
    conversionValue = sumField(rows, "conversionsValue");
  } else {
    spend = sumField(rows, "spend");
    impressions = sumField(rows, "impressions");
    // Reach is unique across the reporting period; do not sum daily reach.
    reach = numberOrNull(aggregate?.reach);
    frequency = numberOrNull(aggregate?.frequency);
    clicks = sumField(rows, "clicks");
    linkClicks = sumField(rows, "inline_link_clicks");
    conversions = sumMetaActions(rows, "actions");
    conversionValue = sumMetaActions(rows, "action_values");
  }

  return {
    spend,
    impressions,
    reach,
    frequency,
    clicks,
    linkClicks,
    ctr: ratio(clicks, impressions, 100),
    cpm: ratio(spend, impressions, 1_000),
    cpc: ratio(spend, clicks),
    conversions,
    conversionValue,
    cpa: ratio(spend, conversions),
    roas: ratio(conversionValue, spend),
  };
}
