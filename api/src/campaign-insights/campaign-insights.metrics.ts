import type { CampaignInsightMetrics, CampaignInsightProvider } from "./campaign-insights.analysis.js";

type JsonRecord = Record<string, unknown>;

const META_CONVERSION_ACTIONS = new Set([
  "purchase", "lead", "complete_registration", "contact", "submit_application",
  "subscribe", "schedule", "start_trial", "app_install",
]);
const META_NON_CONVERSION_ACTIONS = new Set([
  "link_click", "outbound_click", "landing_page_view", "page_view", "view_content",
  "add_to_cart", "add_to_wishlist", "add_payment_info", "initiate_checkout", "search",
  "post_engagement", "post_reaction", "comment", "like", "video_view", "thruplay",
  "onsite_conversion.messaging_conversation_started_7d",
]);
const META_OBJECTIVE_ACTIONS: Record<string, Set<string>> = {
  OUTCOME_SALES: new Set(["purchase"]),
  OUTCOME_LEADS: new Set(["lead", "complete_registration", "contact", "submit_application", "schedule"]),
  OUTCOME_APP_PROMOTION: new Set(["purchase", "complete_registration", "start_trial", "app_install"]),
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
  // Meta exposes grouped and source-specific aliases for the same event.
  // Canonicalize grouped aliases so they cannot be added on top of the event.
  if (raw === "omni_purchase" || raw.endsWith(".omni_purchase") || raw.endsWith("_omni_purchase")) return "purchase";
  if (raw === "lead_grouped" || raw.endsWith(".lead_grouped") || raw.endsWith("_lead_grouped")) return "lead";
  if (raw === "omni_app_install" || raw === "mobile_app_install" || raw.endsWith(".omni_app_install")) return "app_install";
  if (META_CONVERSION_ACTIONS.has(raw) || META_NON_CONVERSION_ACTIONS.has(raw)) return raw;

  // Match the longest explicitly supported event suffix. This preserves
  // multi-token events such as add_to_cart and initiate_checkout when Meta
  // prefixes them with pixel/app/website namespaces.
  const supportedActions = [...META_CONVERSION_ACTIONS, ...META_NON_CONVERSION_ACTIONS]
    .sort((left, right) => right.length - left.length);
  return supportedActions.find((action) =>
    raw.endsWith("." + action) || raw.endsWith("_" + action),
  ) ?? null;
}

function sumMetaActions(rows: JsonRecord[], key: string, objective?: string | null): number | null {
  if (!rows.length || objective === null) return null;
  let fieldPresent = false;
  let recognizedAction = false;
  let unknownValue = false;
  let unknownAction = false;
  let total = 0;
  const normalizedObjective = objective?.trim().toUpperCase() ?? "";
  const objectiveActions = normalizedObjective ? META_OBJECTIVE_ACTIONS[normalizedObjective] : undefined;

  // A supplied but unsupported objective cannot safely select a conversion event.
  if (normalizedObjective && !objectiveActions) return null;

  for (const row of rows) {
    if (!Array.isArray(row[key])) {
      // Every daily row must report the requested action field; otherwise a
      // partial sum could be mistaken for a complete period total.
      unknownAction = true;
      continue;
    }
    fieldPresent = true;
    const rowTotals = new Map<string, number>();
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
      if (value === null) {
        unknownValue = true;
        continue;
      }
      // Grouped (omni/lead) and source-specific Meta action aliases overlap.
      // Count one canonical event per day instead of adding duplicate aliases.
      rowTotals.set(normalized, Math.max(rowTotals.get(normalized) ?? 0, value));
    }
    for (const value of rowTotals.values()) total += value;
  }
  if (!fieldPresent || unknownAction || unknownValue) return null;
  return recognizedAction ? total : 0;
}

/** Normalize provider campaign rows without treating unavailable values as zero. */
export function buildCampaignInsightMetrics(
  rows: JsonRecord[],
  provider: CampaignInsightProvider,
  aggregate: JsonRecord | null = null,
  objective?: string | null,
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
