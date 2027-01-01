import assert from "node:assert/strict";
import test from "node:test";
import { buildGoogleCampaignInsightQueries, buildGoogleDemographicInsightQueries, buildGoogleEntityInsightQuery } from "./campaign-insights.google-gaql.js";
const range = { since: "2026-11-24", until: "2026-12-23" };
test("campaign totals are date-filtered but unsegmented, with a separate daily query", () => {
  const queries = buildGoogleCampaignInsightQueries("24604782436", range);
  assert.match(queries.totals, /segments\.date BETWEEN '2026-11-24' AND '2026-12-23'/);
  assert.doesNotMatch(queries.totals.match(/SELECT([\s\S]*?)FROM/)?.[1] ?? "", /segments\.date/);
  assert.match(queries.daily.match(/SELECT([\s\S]*?)FROM/)?.[1] ?? "", /segments\.date/);
});
test("Google ad group, ad and asset-group rows are queried without a selected date segment", () => {
  for (const level of ["adSet", "ad", "assetGroup"] as const) {
    const query = buildGoogleEntityInsightQuery("24604782436", range, level);
    assert.match(query, /segments\.date BETWEEN/);
    assert.doesNotMatch(query.match(/SELECT([\s\S]*?)FROM/)?.[1] ?? "", /segments\.date/);
  }
});
test("age and gender use their supported view resources", () => {
  const q = buildGoogleDemographicInsightQueries("24604782436", range);
  assert.match(q.age, /FROM age_range_view/);
  assert.match(q.age, /ad_group_criterion\.age_range\.type/);
  assert.match(q.gender, /FROM gender_view/);
  assert.match(q.gender, /ad_group_criterion\.gender\.type/);
  assert.doesNotMatch(q.age, /segments\.age_range/);
  assert.doesNotMatch(q.gender, /segments\.gender/);
  assert.throws(() => buildGoogleDemographicInsightQueries("abc", range), /numeric/);
});
