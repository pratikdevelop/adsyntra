import assert from "node:assert/strict";
import test from "node:test";

import {
  classifyGoogleAdsCustomerStatus,
  isGoogleAdsPermissionError,
  normalizeGoogleAdsCustomerId,
  summarizeGoogleAdsUserAccess,
} from "./google-ads-access-readiness.service.js";

test("Google Ads customer IDs accept customers/ prefixes and reject malformed values", () => {
  assert.equal(normalizeGoogleAdsCustomerId("customers/1234567890"), "1234567890");
  assert.equal(normalizeGoogleAdsCustomerId(1234567890), "1234567890");
  assert.equal(normalizeGoogleAdsCustomerId("not-a-customer"), null);
});

test("Google Ads customer status maps enabled, canceled, suspended and closed accurately", () => {
  assert.equal(classifyGoogleAdsCustomerStatus("ENABLED").status, "ready");
  assert.equal(classifyGoogleAdsCustomerStatus("CANCELED").status, "action_required");
  assert.equal(classifyGoogleAdsCustomerStatus("SUSPENDED").status, "not_eligible");
  assert.equal(classifyGoogleAdsCustomerStatus("CLOSED").status, "not_eligible");
  assert.equal(classifyGoogleAdsCustomerStatus("UNSPECIFIED").status, "unable_to_verify");
});

test("Google Ads user access summary counts roles without returning user identities", () => {
  const summary = summarizeGoogleAdsUserAccess([
    { customerUserAccess: { userId: "1", accessRole: "ADMIN" } },
    { customerUserAccess: { userId: "2", accessRole: "STANDARD" } },
    { customer_user_access: { user_id: "3", access_role: "READ_ONLY" } },
    { customerUserAccess: { userId: "1", accessRole: "ADMIN" } },
  ]);
  assert.equal(summary.totalUsers, 3);
  assert.equal(summary.roleCounts.ADMIN, 1);
  assert.equal(summary.roleCounts.STANDARD, 1);
  assert.equal(summary.roleCounts.READ_ONLY, 1);
});

test("Google Ads permission errors are detected without treating other failures as permissions", () => {
  assert.equal(isGoogleAdsPermissionError({ error: { status: "PERMISSION_DENIED" } }), true);
  assert.equal(isGoogleAdsPermissionError("USER_PERMISSION_DENIED"), true);
  assert.equal(isGoogleAdsPermissionError("Service unavailable"), false);
});
