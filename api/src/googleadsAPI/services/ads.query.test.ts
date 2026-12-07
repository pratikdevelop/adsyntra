import assert from "node:assert/strict";
import test from "node:test";

import {
  buildGoogleAdsAdListQuery,
  GoogleAdsAdServiceError,
} from "./ads.js";

test("Google Ads query includes scoped hierarchy, status, type and quality filters", () => {
  const result = buildGoogleAdsAdListQuery({
    campaignId: "101",
    adGroupId: "202",
    adId: "303",
    status: "PAUSED",
    types: ["RESPONSIVE_SEARCH_AD", "responsive_search_ad"],
    adStrength: "GOOD",
    approvalStatus: "APPROVED_LIMITED",
    metricsDateRange: "LAST_7_DAYS",
  });

  assert.match(result.query, /FROM ad_group_ad/);
  assert.match(result.query, /campaign\.id = 101/);
  assert.match(result.query, /ad_group\.id = 202/);
  assert.match(result.query, /ad_group_ad\.ad\.id = 303/);
  assert.match(result.query, /ad_group_ad\.status = 'PAUSED'/);
  assert.match(result.query, /ad_group_ad\.ad\.type IN \('RESPONSIVE_SEARCH_AD'\)/);
  assert.match(result.query, /ad_group_ad\.ad_strength = 'GOOD'/);
  assert.match(result.query, /approval_status = 'APPROVED_LIMITED'/);
  assert.match(result.query, /segments\.date DURING LAST_7_DAYS/);
  assert.equal(result.metricsDateRange, "LAST_7_DAYS");
});

test("Google Ads query excludes removed ads by default and supports ALL_TIME", () => {
  const result = buildGoogleAdsAdListQuery({ metricsDateRange: "ALL_TIME" });

  assert.match(result.query, /ad_group_ad\.status != 'REMOVED'/);
  assert.doesNotMatch(result.query, /segments\.date/);
  assert.equal(result.metricsDateRange, "ALL_TIME");

  const includeRemoved = buildGoogleAdsAdListQuery({
    includeRemoved: true,
    metricsDateRange: "ALL_TIME",
  });
  assert.doesNotMatch(includeRemoved.query, /status != 'REMOVED'/);
});

test("Google Ads query supports validated custom date ranges", () => {
  const result = buildGoogleAdsAdListQuery({
    metricsDateRange: { startDate: "2026-11-01", endDate: "2026-11-30" },
  });

  assert.match(result.query, /segments\.date BETWEEN '2026-11-01' AND '2026-11-30'/);
  assert.equal(result.metricsDateRange, "2026-11-01..2026-11-30");
});

test("Google Ads query rejects unsafe IDs, enum values and invalid date ranges", () => {
  assert.throws(
    () => buildGoogleAdsAdListQuery({ campaignId: "101 OR 1=1" }),
    (error: unknown) => error instanceof GoogleAdsAdServiceError && error.statusCode === 400,
  );
  assert.throws(
    () => buildGoogleAdsAdListQuery({ types: ["SEARCH_AD'); DELETE FROM campaign"] }),
    (error: unknown) => error instanceof GoogleAdsAdServiceError && error.statusCode === 400,
  );
  assert.throws(
    () => buildGoogleAdsAdListQuery({
      metricsDateRange: { startDate: "2026-12-01", endDate: "2026-11-30" },
    }),
    (error: unknown) => error instanceof GoogleAdsAdServiceError && error.statusCode === 400,
  );
  assert.throws(
    () => buildGoogleAdsAdListQuery({
      metricsDateRange: { startDate: "2026-02-30", endDate: "2026-03-01" },
    }),
    (error: unknown) => error instanceof GoogleAdsAdServiceError && error.statusCode === 400,
  );
});
