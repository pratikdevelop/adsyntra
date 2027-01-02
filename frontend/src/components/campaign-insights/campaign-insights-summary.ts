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
  | "on_target"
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

/** Targets the advertiser typed in for one campaign. Never suggested by this code or by AI. */
export interface AdvertiserTargets {
  targetCpa: number | null;
  targetRoas: number | null;
  /** Account currency when the targets were saved. A CPA target is only comparable in that currency. */
  currency: string | null;
}

export type TargetStatus = "meets" | "misses" | "withheld" | "no_data";

export interface TargetCheckItem {
  metric: "cpa" | "roas";
  label: string;
  target: number;
  actual: number | null;
  status: TargetStatus;
  /** Positive = worse than the target, negative = better. Null when no comparison was made. */
  gapPercent: number | null;
  reason: string | null;
}

export interface SummaryInput {
  currentMetrics: SummaryMetrics;
  findings: SummaryFinding[];
  coverageComplete: boolean;
  currentPartial: boolean;
  targetChecks?: TargetCheckItem[];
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
  /** Why this matters, in one or two sentences (shown under the title when present). */
  detail?: string;
  /** What the advertiser should check or do first (shown under the title when present). */
  action?: string;
}

export type DemoReviewScenario = "performance" | "zeroDelivery";

export interface DemoReviewRecommendation {
  id: string;
  title: string;
  rationale: string;
  priority: "low" | "medium" | "high";
  proposedAction: {
    type: "review_campaign" | "review_creative";
    description: string;
  };
  limitations: string[];
  advisoryOnly: true;
  demoOnly: true;
}

/**
 * Provides deterministic review cards for the synthetic preview before AI
 * narration is requested. These are UI-verification fixtures, not provider
 * findings, and deliberately contain no provider mutation action.
 */
export function buildDemoReviewRecommendations(input: {
  provider: "googleAds" | "metaAds";
  scenario: DemoReviewScenario;
  currentMetrics: SummaryMetrics;
  previousMetrics: SummaryMetrics;
}): DemoReviewRecommendation[] {
  const providerLabel = input.provider === "googleAds" ? "Google Ads" : "Meta Ads";
  const sampleOnly = "Illustrative demo fixture only; this is not provider-reported evidence and cannot be applied to a live campaign.";

  if (input.scenario === "zeroDelivery") {
    return [{
      id: "demo-" + input.provider + "-zero-delivery-check",
      title: "Verify delivery prerequisites",
      rationale:
        "This synthetic " + providerLabel + " scenario intentionally shows no spend, impressions or clicks. "
        + "For a real campaign, check its status, schedule, budget, billing and policy eligibility before interpreting performance.",
      priority: "medium",
      proposedAction: {
        type: "review_campaign",
        description: "Use the live provider account to verify delivery configuration; do not change settings based on this demo.",
      },
      limitations: [
        sampleOnly,
        "The zero-delivery scenario is designed to test the no-delivery empty state, not diagnose an actual campaign.",
      ],
      advisoryOnly: true,
      demoOnly: true,
    }];
  }

  const currentCtr = input.currentMetrics.ctr;
  const previousCtr = input.previousMetrics.ctr;
  const ctrComparison = typeof currentCtr === "number"
    && Number.isFinite(currentCtr)
    && typeof previousCtr === "number"
    && Number.isFinite(previousCtr)
    ? " In this synthetic comparison, CTR moved from "
      + previousCtr.toFixed(2) + "% to " + currentCtr.toFixed(2) + "%."
    : "";

  return [
    {
      id: "demo-" + input.provider + "-creative-review",
      title: "Review creative engagement",
      rationale:
        "Use the illustrative period comparison to inspect how the creative-engagement story is presented."
        + ctrComparison
        + " Compare the delivered message and call to action before considering any creative edit.",
      priority: "medium",
      proposedAction: {
        type: "review_creative",
        description: "Inspect the sample creative and compare its message with the intended landing-page experience.",
      },
      limitations: [
        sampleOnly,
        "The demo does not identify a real cause or predict the result of a creative change.",
      ],
      advisoryOnly: true,
      demoOnly: true,
    },
    {
      id: "demo-" + input.provider + "-segment-review",
      title: "Compare placement and device mix",
      rationale:
        "The performance demo includes illustrative placement and device rows. Compare their sample click contribution and CTR to verify the segment-review experience before considering a targeting change.",
      priority: "low",
      proposedAction: {
        type: "review_campaign",
        description: "Inspect the sample placement and device breakdowns; do not apply targeting changes from demo data.",
      },
      limitations: [
        sampleOnly,
        "Segment rows are synthetic examples and are not independently measured provider breakdowns.",
      ],
      advisoryOnly: true,
      demoOnly: true,
    },
  ];
}

/**
 * A missed target is "Needs attention" when it is worse than the target by more than
 * this many percent, and "Watch closely" otherwise. This is a product heuristic, not
 * a provider rule.
 */
export const TARGET_MISS_ATTENTION_PERCENT = 10;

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

function describeGap(gapPercent: number): string {
  return gapPercent < 1 ? "less than 1%" : `${Math.round(gapPercent)}%`;
}

function describeTargetMiss(item: TargetCheckItem): string {
  const gap = describeGap(item.gapPercent ?? 0);
  return item.metric === "cpa"
    ? `Cost per conversion is ${gap} above your target.`
    : `ROAS is ${gap} below your target.`;
}

function hasConversions(metrics: SummaryMetrics): boolean {
  return typeof metrics.conversions === "number" && metrics.conversions > 0;
}

/**
 * Compares the advertiser's targets with the report's CPA and ROAS. A value the report
 * withheld (null while conversions exist) is never compared: attribution must be verified
 * first, so the item is reported as "withheld" instead of guessing.
 */
export function evaluateTargets(
  targets: AdvertiserTargets | null,
  metrics: SummaryMetrics,
  periodCurrency: string | null,
): TargetCheckItem[] {
  if (!targets) return [];
  const items: TargetCheckItem[] = [];

  const unavailable = (actual: number | null | undefined): { status: TargetStatus; reason: string } =>
    hasConversions(metrics)
      ? { status: "withheld", reason: "Conversion attribution is not verified, so this value is withheld." }
      : { status: "no_data", reason: actual === 0 ? "No value was recorded in this period." : "No conversions were recorded in this period." };

  if (typeof targets.targetCpa === "number") {
    const target = targets.targetCpa;
    const base = { metric: "cpa" as const, label: "Cost per conversion", target };
    if (!periodCurrency) {
      items.push({ ...base, actual: null, status: "withheld", gapPercent: null, reason: "The account currency is unavailable, so cost per conversion cannot be compared with your target." });
    } else if (targets.currency && targets.currency !== periodCurrency) {
      items.push({ ...base, actual: null, status: "withheld", gapPercent: null, reason: `Your target was saved in ${targets.currency} but this report is in ${periodCurrency}. Update the target to compare.` });
    } else if (typeof metrics.cpa === "number") {
      const gap = ((metrics.cpa - target) / target) * 100;
      items.push({ ...base, actual: metrics.cpa, status: metrics.cpa > target ? "misses" : "meets", gapPercent: gap, reason: null });
    } else {
      items.push({ ...base, actual: null, gapPercent: null, ...unavailable(metrics.cpa) });
    }
  }

  if (typeof targets.targetRoas === "number") {
    const target = targets.targetRoas;
    const base = { metric: "roas" as const, label: "ROAS", target };
    if (typeof metrics.roas === "number") {
      const gap = ((target - metrics.roas) / target) * 100;
      items.push({ ...base, actual: metrics.roas, status: metrics.roas < target ? "misses" : "meets", gapPercent: gap, reason: null });
    } else {
      items.push({ ...base, actual: null, gapPercent: null, ...unavailable(metrics.roas) });
    }
  }

  return items;
}

export type ParsedTargetField = { ok: true; value: number | null } | { ok: false };

/** Parses what the advertiser typed into a target field. Empty means "no target". */
export function parseTargetField(raw: string): ParsedTargetField {
  const cleaned = raw.trim().replace(/,/g, "");
  if (cleaned === "") return { ok: true, value: null };
  if (!/^\d*\.?\d+$/.test(cleaned)) return { ok: false };
  const value = Number(cleaned);
  return Number.isFinite(value) && value > 0 ? { ok: true, value } : { ok: false };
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
  const checks = input.targetChecks ?? [];
  const misses = checks.filter((item) => item.status === "misses");
  const largeMisses = misses.filter((item) => (item.gapPercent ?? 0) > TARGET_MISS_ATTENTION_PERCENT);
  const missText = misses.map(describeTargetMiss).join(" ");

  if (high.length > 0 || largeMisses.length > 0) {
    const findingText = high.length > 0
      ? `${high.length} high-priority ${plural(high.length, "change")} found compared with the previous period. ${describeFindings(high)}`.trim()
      : "";
    return {
      verdict: "attention",
      headline: "Needs attention",
      detail: [findingText, missText].filter(Boolean).join(" "),
      kpiKeys,
      efficiencyWithheld,
    };
  }

  if (medium.length > 0 || misses.length > 0) {
    const findingText = medium.length > 0
      ? `${medium.length} ${plural(medium.length, "change")} worth watching compared with the previous period. ${describeFindings(medium)}`.trim()
      : "";
    return {
      verdict: "watch",
      headline: "Watch closely",
      detail: [findingText, missText].filter(Boolean).join(" "),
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

  const meets = checks.filter((item) => item.status === "meets").length;
  if (meets > 0) {
    const unchecked = checks.length - meets;
    return {
      verdict: "on_target",
      headline: "Meeting your targets",
      detail: unchecked === 0
        ? `${meets === 1 ? "The target" : `All ${meets} targets`} you set ${meets === 1 ? "is" : "are"} being met in this period.`
        : `The ${meets} ${plural(meets, "target")} that could be checked ${meets === 1 ? "is" : "are"} being met. The rest could not be checked (see Targets below).`,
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

export type ChangeTone = "good" | "bad" | "neutral";
type MetricDirection = "higher_better" | "lower_better" | "neutral";

const CHANGE_METRIC_LABELS: Record<string, string> = {
  spend: "Spend",
  clicks: "Clicks",
  ctr: "Click-through rate",
  cpc: "Cost per click",
  conversions: "Conversions",
  conversionValue: "Conversion value",
  cpa: "Cost per conversion",
  roas: "ROAS",
};

const CHANGE_METRIC_DIRECTION: Record<string, MetricDirection> = {
  spend: "neutral",
  clicks: "higher_better",
  ctr: "higher_better",
  cpc: "lower_better",
  conversions: "higher_better",
  conversionValue: "higher_better",
  cpa: "lower_better",
  roas: "higher_better",
};

export interface ChangeEvidence {
  metric: string;
  currentValue: number | null;
  previousValue: number | null;
  changePercent: number | null;
}

export interface ChangeEntry extends ChangeEvidence {
  label: string;
  tone: ChangeTone;
}

/** Whether a move in `metric` is good or bad for the advertiser. Tiny moves and neutral metrics stay neutral. */
export function changeTone(metric: string, changePercent: number | null | undefined): ChangeTone {
  if (typeof changePercent !== "number" || !Number.isFinite(changePercent) || Math.abs(changePercent) < 1) return "neutral";
  const direction = CHANGE_METRIC_DIRECTION[metric];
  if (!direction || direction === "neutral") return "neutral";
  return (direction === "higher_better") === (changePercent > 0) ? "good" : "bad";
}

/** One row per metric that a finding measured, in finding order. Metrics without a known label are skipped. */
export function buildChangeEntries(findings: Array<{ evidence?: ChangeEvidence[] }>, limit = 5): ChangeEntry[] {
  const entries: ChangeEntry[] = [];
  const seen = new Set<string>();
  for (const finding of findings) {
    for (const evidence of finding.evidence ?? []) {
      const label = CHANGE_METRIC_LABELS[evidence.metric];
      if (!label || seen.has(evidence.metric)) continue;
      seen.add(evidence.metric);
      entries.push({
        metric: evidence.metric,
        label,
        currentValue: evidence.currentValue,
        previousValue: evidence.previousValue,
        changePercent: evidence.changePercent,
        tone: changeTone(evidence.metric, evidence.changePercent),
      });
    }
  }
  return entries.slice(0, Math.max(0, limit));
}

function percentChange(current: number | null | undefined, previous: number | null | undefined): number | null {
  if (typeof current !== "number" || typeof previous !== "number" || !Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

/**
 * Plain-language readings of how the headline numbers moved together. They restate measured changes only
 * and never name a cause, because the data cannot show why a metric moved.
 */
export function explainChanges(current: SummaryMetrics, previous: SummaryMetrics): string[] {
  const spend = percentChange(current.spend, previous.spend);
  const conversions = percentChange(current.conversions, previous.conversions);
  const ctr = percentChange(current.ctr, previous.ctr);
  const cpc = percentChange(current.cpc, previous.cpc);
  const roas = percentChange(current.roas, previous.roas);
  const pct = (value: number) => `${Math.round(Math.abs(value))}%`;
  const notes: string[] = [];

  if (spend !== null && conversions !== null) {
    if (spend >= 10 && Math.abs(conversions) <= 5) {
      notes.push(`Spend rose ${pct(spend)} while conversions stayed about the same, so each conversion cost more.`);
    } else if (spend >= 10 && conversions <= -5) {
      notes.push(`Spend rose ${pct(spend)} while conversions fell ${pct(conversions)}.`);
    } else if (spend <= -10 && conversions >= 5) {
      notes.push(`Spend fell ${pct(spend)} while conversions rose ${pct(conversions)}.`);
    }
  }
  if (ctr !== null && cpc !== null && ctr <= -10 && cpc >= 10) {
    notes.push(`Click-through rate fell ${pct(ctr)} and cost per click rose ${pct(cpc)}.`);
  }
  if (roas !== null && roas <= -10) {
    notes.push(`ROAS fell ${pct(roas)}: each unit of spend returned less conversion value than in the previous period.`);
  }
  return notes.slice(0, 3);
}

/** Highest priority first. Items of equal priority keep their original order. */
export function sortByPriority<T extends { priority: "low" | "medium" | "high" }>(items: T[]): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => PRIORITY_RANK[a.item.priority] - PRIORITY_RANK[b.item.priority] || a.index - b.index)
    .map((entry) => entry.item);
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
