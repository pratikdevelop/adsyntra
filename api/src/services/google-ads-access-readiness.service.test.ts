import assert from "node:assert/strict";
import test from "node:test";

import {
  classifyGoogleAdsCustomerStatus,
  discoverGoogleAdsUndeclaredCampaigns,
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

test("Google Ads declaration check returns ready when no existing campaigns are undeclared", async () => {
  let requestBody: Record<string, unknown> | undefined;
  const result = await discoverGoogleAdsUndeclaredCampaigns(
    "test-access-token",
    { externalAccountId: "1234567890", name: "Test account" },
    async (_input, init) => {
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  );

  assert.equal(result.status, "ready");
  assert.equal(result.undeclaredCampaignCount, 0);
  assert.equal(result.possiblyTruncated, false);
  assert.match(String(requestBody?.query), /campaign\.missing_eu_political_advertising_declaration = TRUE/);
  assert.match(String(requestBody?.query), /LIMIT 101/);
});

test("Google Ads declaration check returns action_required and bounded samples for undeclared campaigns", async () => {
  const result = await discoverGoogleAdsUndeclaredCampaigns(
    "test-access-token",
    { externalAccountId: "1234567890", name: "Test account" },
    async () => new Response(JSON.stringify({
      results: [
        { campaign: { id: "1001", name: "Undeclared One" } },
        { campaign: { id: "1002", name: "Undeclared Two" } },
      ],
    }), { status: 200, headers: { "Content-Type": "application/json" } }),
  );

  assert.equal(result.status, "action_required");
  assert.equal(result.undeclaredCampaignCount, 2);
  assert.equal(result.sampleCampaigns.length, 2);
  assert.match(result.message, /Declare those campaigns/);
});

test("Google Ads declaration check fails closed when account inventory cannot be verified", async () => {
  const result = await discoverGoogleAdsUndeclaredCampaigns(
    "test-access-token",
    { externalAccountId: "1234567890", name: "Test account" },
    async () => new Response(JSON.stringify({
      error: { message: "Permission denied for customer." },
    }), { status: 403 }),
  );

  assert.equal(result.status, "unable_to_verify");
  assert.equal(result.undeclaredCampaignCount, null);
  assert.match(result.message, /could not verify/i);
});

test("Google Ads declaration check makes no provider request without a selected account", async () => {
  let called = false;
  const result = await discoverGoogleAdsUndeclaredCampaigns(
    "test-access-token",
    null,
    async () => {
      called = true;
      return new Response("{}", { status: 200 });
    },
  );

  assert.equal(result.status, "not_selected");
  assert.equal(called, false);
});
