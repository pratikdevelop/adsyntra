export interface CampaignInsightDateRange {
  since: string;
  until: string;
}

export interface ResolveCampaignInsightDateRangeInput {
  rangeKey: string | null;
  since: unknown;
  until: unknown;
  timezone: string | null;
  now?: Date;
}

function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function accountLocalDate(now: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return String(values.year) + "-" + String(values.month) + "-" + String(values.day);
}

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function resolveCampaignInsightDateRange(
  input: ResolveCampaignInsightDateRangeInput,
): CampaignInsightDateRange {
  let since = input.since;
  let until = input.until;
  const rangeKey = input.rangeKey;

  if (rangeKey && rangeKey !== "custom") {
    const timezone = input.timezone || "UTC";
    let today: string;
    try {
      today = accountLocalDate(input.now ?? new Date(), timezone);
    } catch {
      throw new Error("The selected advertising account timezone is invalid.");
    }
    const todayDate = new Date(today + "T00:00:00.000Z");
    const yesterdayDate = new Date(todayDate);
    yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);

    if (rangeKey === "today") {
      since = today;
      until = today;
    } else if (rangeKey === "yesterday") {
      since = dateKey(yesterdayDate);
      until = dateKey(yesterdayDate);
    } else if (rangeKey === "7d" || rangeKey === "14d" || rangeKey === "30d" || rangeKey === "90d") {
      const days = Number(rangeKey.slice(0, -1));
      const start = new Date(yesterdayDate);
      start.setUTCDate(start.getUTCDate() - (days - 1));
      since = dateKey(start);
      until = dateKey(yesterdayDate);
    } else if (rangeKey === "thisMonth") {
      since = today.slice(0, 8) + "01";
      until = dateKey(yesterdayDate) < since ? today : dateKey(yesterdayDate);
    } else if (rangeKey === "lastMonth") {
      const monthStart = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth() - 1, 1));
      const monthEnd = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth(), 0));
      since = dateKey(monthStart);
      until = dateKey(monthEnd);
    } else {
      throw new Error("Unsupported reporting period.");
    }
  }

  if (!isValidDate(since) || !isValidDate(until) || since > until) {
    throw new Error("Provide valid since and until dates in YYYY-MM-DD format; since must not be after until.");
  }
  const days = Math.round(
    (Date.parse(until + "T00:00:00Z") - Date.parse(since + "T00:00:00Z")) / 86_400_000,
  ) + 1;
  if (days > 92) throw new Error("Campaign insight reporting supports a maximum date range of 92 days.");
  return { since, until };
}
