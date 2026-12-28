import type { CampaignInsightMetrics, CampaignInsightProvider } from "./campaign-insights.analysis.js";

type JsonRecord = Record<string, unknown>;

const META_CONVERSION_ACTIONS = new Set([
  "purchase", "omni_purchase", "lead", "lead_grouped", "complete_registration",
  "contact", "submit_application", "subscribe", "schedule", "start_trial",
]);
const META_NON_CONVERSION_ACTIONS = new Set([
  "link_click", "outbound_click", "landing_page_view", "page_view",
  "view_content", "post_engagement", "post_reaction", "comment", "like",
  "video_view", "thruplay", "onsite_conversion.messaging_conversation_started_7d",
]);
const META_OBJECTIVE_ACTIONS: Record<string, Set<string>> = {
  OUTCOME_SALES: new Set(["purchase", "omni_purchase"]),
  OUTCOME_LEADS: new Set(["lead", "lead_grouped", "complete_registration", "contact", "submit_application", "schedule"]),
  OUTCOME_APP_PROMOTION: new Set(["purchase", "omni_purchase", "complete_registration", "start_trial"]),
};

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

function normalizeMetaActionType(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const raw = value.trim().toLowerCase();
  if (META_CONVERSION_ACTIONS.has(raw) || META_NON_CONVERSION_ACTIONS.has(raw)) return raw;
  // Meta prefixes pixel/app/website events with source namespaces. Only accept
  // a terminal event token when it is in our explicit supported action set.
  const tokens = raw.split(/[._]/).filter(Boolean);
  const terminal = tokens[tokens.length - 1];
  if (terminal && META_CONVERSION_ACTIONS.has(terminal)) return terminal;
  if (terminal && META_NON_CONVERSION_ACTIONS.has(terminal)) return terminal;
  return null;
}

function sumMetaActions(rows: JsonRecord[], key: string, objective?: string | null): number | null {
  if (!rows.length) return null;
  let fieldPresent = false;
  let recognizedAction = false;
  let unknownValue = false;
  let unknownAction = false;
  let total = 0;
  const normalizedObjective = objective?.trim().toUpperCase() ?? "";
  const objectiveActions = normalizedObjective ? META_OBJECTIVE_ACTIONS[normalizedObjective] : undefined;

  // Objectives whose optimization outcome is not a conversion do not provide
  // a defensible generic CPA/ROAS conversion denominator.
  if (normalizedObjective && !objectiveActions && /^(OUTCOME_AWARENESS|OUTCOME_ENGAGEMENT|OUTCOME_TRAFFIC|BRAND_AWARENESS|LINK_CLICKS|POST_ENGAGEMENT)$/.test(normalizedObjective)) {
    return null;
  }

  for (const row of rows) {
    if (!Array.isArray(row[key])) continue;
    fieldPresent = true;
    for (const item of row[key] as unknown[]) {
      const action = asRecord(item);
      const normalized = normalizeMetaActionType(action.action_type);
      if (!normalized) {
        unknownAction = true;
        continue;
      }
      if (META_NON_CONVERSION_ACTIONS.has(normalized)) continue;
      if (!META_CONVERSION_ACTIONS.has(normalized)) {
        unknownAction = true;
        continue;
      }
      if (objectiveActions && !objectiveActions.has(normalized)) {
        // A recognized but objective-mismatched event is not evidence of zero.
        unknownAction = true;
        continue;
      }
      recognizedAction = true;
      const value = numberOrNull(action.value);
      if (value === null) unknownValue = true;
      else total += value;
    }
  }
  if (!fieldPresent || unknownAction || unknownValue) return null;
  return recognizedAction ? total : 0;
}

/** Normalize provider campaign rows without treating unavailable values as zero. */
export function buildCampaignInsightMetrics(
  rows: JsonRecord[],
  provider: CampaignInsightProvider,
  aggregate: JsonRecord | null = null,
  objective: string | null = null,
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
    conversions = sumMetaActions(rows, "actions", objective);
    conversionValue = sumMetaActions(rows, "action_values", objective);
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

/** Remove derived conversion-efficiency ratios when attribution is not verified. */
export function withholdConversionEfficiency(
  metrics: CampaignInsightMetrics,
): CampaignInsightMetrics {
  return { ...metrics, cpa: null, roas: null };
}
