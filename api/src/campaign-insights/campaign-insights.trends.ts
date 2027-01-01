import { buildCampaignInsightMetrics } from "./campaign-insights.metrics.js";
import type {
  CampaignInsightProvider,
  CampaignInsightTrendPoint,
} from "./campaign-insights.analysis.js";

type JsonRecord = Record<string, unknown>;

/**
 * Explains missing daily rows without contradicting a confirmed zero aggregate.
 * Google Ads suppresses segmented rows when all selected metrics are zero.
 */
export function getCampaignInsightDailyCoverageNote(
  provider: CampaignInsightProvider,
  dailyRowCount: number,
  googleTotalsExplicitlyZero: boolean,
): string | null {
  if (dailyRowCount > 0) return null;
  if (provider === "googleAds" && googleTotalsExplicitlyZero) {
    return "Google Ads omitted daily rows because all selected metrics were zero. Daily trend points are zero-filled only because the separate period aggregate confirms zero spend, impressions, clicks, conversions and conversion value.";
  }
  return "The provider returned no daily insight rows for this campaign and period; daily trend values are unavailable rather than assumed to be zero.";
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : {};
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function rowDate(row: JsonRecord, provider: CampaignInsightProvider): string | null {
  if (provider === "googleAds") {
    const date = asRecord(row.segments).date;
    return validDate(date) ? date : null;
  }

  const start = row.date_start;
  const stop = row.date_stop;
  // The report endpoint requests time_increment=1. Refuse non-daily rows rather
  // than repeating a multi-day aggregate across multiple dates.
  if (!validDate(start) || (stop !== undefined && stop !== start)) return null;
  return start;
}

function addDays(date: string, amount: number): string {
  const parsed = new Date(date + "T00:00:00.000Z");
  parsed.setUTCDate(parsed.getUTCDate() + amount);
  return parsed.toISOString().slice(0, 10);
}

/**
 * Builds a calendar-aligned daily series from provider rows.
 *
 * Missing days remain all-null by default. A complete Google daily query can
 * zero-fill omitted dates because GAQL suppresses all-zero segmented rows.
 * Meta reach/frequency remain daily aggregates; unique reach is never summed.
 */
export function buildCampaignInsightTrend(
  rows: JsonRecord[],
  provider: CampaignInsightProvider,
  since: string,
  until: string,
  zeroFillMissingGoogleDays = false,
  objective?: string | null,
): CampaignInsightTrendPoint[] {
  if (!validDate(since) || !validDate(until) || since > until) return [];

  const grouped = new Map<string, JsonRecord[]>();
  for (const row of rows) {
    const date = rowDate(asRecord(row), provider);
    if (!date || date < since || date > until) continue;
    const group = grouped.get(date) ?? [];
    group.push(asRecord(row));
    grouped.set(date, group);
  }

  const points: CampaignInsightTrendPoint[] = [];
  let cursor = since;
  // Campaign insight date ranges are capped at 92 days by the route resolver.
  for (let index = 0; cursor <= until && index <= 92; index += 1) {
    const dailyRows = grouped.get(cursor) ?? [];
    const aggregate = provider === "metaAds" && dailyRows.length === 1
      ? dailyRows[0] ?? null
      : null;
    const metrics = provider === "googleAds" && zeroFillMissingGoogleDays && dailyRows.length === 0
      ? buildCampaignInsightMetrics([{
        metrics: {
          costMicros: "0",
          impressions: "0",
          clicks: "0",
          conversions: "0",
          conversionsValue: "0",
        },
      }], "googleAds")
      : buildCampaignInsightMetrics(dailyRows, provider, aggregate, objective);
    points.push({ date: cursor, metrics });
    cursor = addDays(cursor, 1);
  }
  return points;
}
