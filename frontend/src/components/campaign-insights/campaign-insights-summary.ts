// Client-facing summary helpers for the campaign insights panel.
//
// Deterministic only: nothing here calls an AI model, invents a target, or
// reads anything except the already-fetched provider report. The verdict is a
// period-over-period check (current period vs the equal-length previous
// period). It is NOT a check against the advertiser's own goals.
//
// Keep this file free of imports and of non-erasable TypeScript syntax (enums,
// parameter properties) so `node --test` can load it directly, like the other
// frontend feature modules.

export type SummaryVerdict =
  | "attention"
  | "watch"
  | "no_major_changes"
  | "limited_data"
  | "no_delivery";

export type SummaryMetricKey =
  | "spend"
  | "impressions"
  | "clicks"
  | "ctr"
  | "cpc"
  | "conversions"
  | "conversionValue"
  | "cpa"
  | "roas";

export type SummaryMetrics = Partial<Record<SummaryMetricKey, number | null>>;

export interface SummaryFinding {
  category: string;
  priority: "low" | "medium" | "high";
  title: string;
}

export interface SummaryInput {
  currentMetrics: SummaryMetrics;
  findings: SummaryFinding[];
  coverageComplete: boolean;
  currentPartial: boolean;
}

export interface InsightsSummary {
  verdict: SummaryVerdict;
  headline: string;
  detail: string;
  kpiKeys: SummaryMetricKey[];
  /**
   * True when the period has conversions but both cost per conversion and ROAS are
   * missing. The report withholds them (null) until conversion attribution is verified.
   */
  efficiencyWithheld: boolean;
}

export interface ActionCandidate {
  title: string;
  priority: "low" | "medium" | "high";
}

const MEASUREMENT_QUALITY_CATEGORY = "measurement_quality";
const PRIORITY_RANK: Record<ActionCandidate["priority"], number> = { high: 0, medium: 1, low: 2 };

function plural(count: number, singular: string): string {
  return count === 1 ? singular : `${singular}s`;
}

function describeFindings(items: SummaryFinding[]): string {
  const shown = items.slice(0, 2).map((item) => item.title.trim()).filter(Boolean).join("; ");
  const more = items.length > 2 ? ` (+${items.length - 2} more)` : "";
  return shown ? `${shown}${more}.` : "";
}

function hasConversions(metrics: SummaryMetrics): boolean {
  return typeof metrics.conversions === "number" && metrics.conversions > 0;
}

/**
 * Picks at most four metrics that are meaningful for the data actually present.
 * A metric the report withheld (null) is never picked, so the summary does not
 * show an empty "—" card for it.
 */
export function pickKpiKeys(metrics: SummaryMetrics): SummaryMetricKey[] {
  if (!hasConversions(metrics)) return ["spend", "clicks", "ctr", "cpc"];
  const keys: SummaryMetricKey[] = ["spend", "conversions"];
  if (typeof metrics.cpa === "number") keys.push("cpa");
  if (typeof metrics.roas === "number") keys.push("roas");
  for (const filler of ["ctr", "cpc", "clicks"] as const) {
    if (keys.length >= 4) break;
    keys.push(filler);
  }
  return keys;
}

export function buildInsightsSummary(input: SummaryInput): InsightsSummary {
  const kpiKeys = pickKpiKeys(input.currentMetrics);
  const efficiencyWithheld =
    hasConversions(input.currentMetrics)
    && typeof input.currentMetrics.cpa !== "number"
    && typeof input.currentMetrics.roas !== "number";
  const impressions = input.currentMetrics.impressions;

  if (impressions === 0) {
    return {
      verdict: "no_delivery",
      headline: "No delivery in this period",
      detail:
        "The campaign recorded no impressions in the selected period. Check the campaign's status, schedule and budget in the provider account.",
      kpiKeys,
      efficiencyWithheld,
    };
  }

  const issues = input.findings.filter((item) => item.category !== MEASUREMENT_QUALITY_CATEGORY);
  const high = issues.filter((item) => item.priority === "high");
  const medium = issues.filter((item) => item.priority === "medium");

  if (high.length > 0) {
    return {
      verdict: "attention",
      headline: "Needs attention",
      detail: `${high.length} high-priority ${plural(high.length, "change")} found compared with the previous period. ${describeFindings(high)}`.trim(),
      kpiKeys,
      efficiencyWithheld,
    };
  }

  if (medium.length > 0) {
    return {
      verdict: "watch",
      headline: "Watch closely",
      detail: `${medium.length} ${plural(medium.length, "change")} worth watching compared with the previous period. ${describeFindings(medium)}`.trim(),
      kpiKeys,
      efficiencyWithheld,
    };
  }

  const hasMeasurementGap = input.findings.some((item) => item.category === MEASUREMENT_QUALITY_CATEGORY);
  if (typeof impressions !== "number" || !input.coverageComplete || input.currentPartial || hasMeasurementGap) {
    return {
      verdict: "limited_data",
      headline: "Limited data",
      detail:
        "Some reporting data is partial or missing, so conclusions are limited. See the reporting notes below.",
      kpiKeys,
      efficiencyWithheld,
    };
  }

  return {
    verdict: "no_major_changes",
    headline: "No major negative changes found",
    detail:
      "Compared with the previous period only. This does not check results against your own targets.",
    kpiKeys,
    efficiencyWithheld,
  };
}

/** Highest priority first, duplicates (by title) removed, at most `limit` items. */
export function pickTopActions<T extends ActionCandidate>(items: T[], limit = 3): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const item of items) {
    const key = item.title.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique
    .map((item, index) => ({ item, index }))
    .sort((a, b) => PRIORITY_RANK[a.item.priority] - PRIORITY_RANK[b.item.priority] || a.index - b.index)
    .slice(0, Math.max(0, limit))
    .map((entry) => entry.item);
}
