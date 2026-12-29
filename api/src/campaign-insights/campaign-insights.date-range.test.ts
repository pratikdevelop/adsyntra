import assert from "node:assert/strict";
import test from "node:test";
import { resolveCampaignInsightDateRange } from "./campaign-insights.date-range.js";

const fixedNow = new Date("2026-12-23T19:00:00.000Z");

test("resolves Today and Yesterday using the selected account timezone", () => {
  const today = resolveCampaignInsightDateRange({
    rangeKey: "today", since: null, until: null, timezone: "Asia/Kolkata", now: fixedNow,
  });
  const yesterday = resolveCampaignInsightDateRange({
    rangeKey: "yesterday", since: null, until: null, timezone: "Asia/Kolkata", now: fixedNow,
  });
  assert.deepEqual(today, { since: "2026-12-24", until: "2026-12-24" });
  assert.deepEqual(yesterday, { since: "2026-12-23", until: "2026-12-23" });
});

test("resolves rolling periods through the last completed account-local day", () => {
  const result = resolveCampaignInsightDateRange({
    rangeKey: "7d", since: null, until: null, timezone: "Asia/Kolkata", now: fixedNow,
  });
  assert.deepEqual(result, { since: "2026-12-17", until: "2026-12-23" });
});

test("resolves this month and last month boundaries", () => {
  const thisMonth = resolveCampaignInsightDateRange({
    rangeKey: "thisMonth", since: null, until: null, timezone: "Asia/Kolkata", now: fixedNow,
  });
  const lastMonth = resolveCampaignInsightDateRange({
    rangeKey: "lastMonth", since: null, until: null, timezone: "Asia/Kolkata", now: fixedNow,
  });
  assert.deepEqual(thisMonth, { since: "2026-12-01", until: "2026-12-23" });
  assert.deepEqual(lastMonth, { since: "2026-11-01", until: "2026-11-30" });
});

test("keeps custom dates and rejects invalid or overlong ranges", () => {
  const custom = resolveCampaignInsightDateRange({
    rangeKey: "custom", since: "2026-12-01", until: "2026-12-14", timezone: "Asia/Kolkata", now: fixedNow,
  });
  assert.deepEqual(custom, { since: "2026-12-01", until: "2026-12-14" });
  assert.throws(() => resolveCampaignInsightDateRange({
    rangeKey: "custom", since: "2026-02-31", until: "2026-03-01", timezone: "UTC", now: fixedNow,
  }));
  assert.throws(() => resolveCampaignInsightDateRange({
    rangeKey: "custom", since: "2026-01-01", until: "2026-04-30", timezone: "UTC", now: fixedNow,
  }));
});
