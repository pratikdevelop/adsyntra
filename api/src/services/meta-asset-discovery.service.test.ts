import assert from "node:assert/strict";
import test from "node:test";

import {
  classifyMetaAccountStatus,
  classifyMetaPageAdAccountAssociation,
  classifyMetaPixelAdAccountAssociation,
  classifyMetaUserTasks,
  extractPageLinkedInstagramAccounts,
  metaPageCanAdvertise,
  normalizeMetaPermissionState,
  normalizeMetaInstagramIdentity,
  MetaGraphRequestError,
  isMetaAuthenticationError,
} from "./meta-asset-discovery.service.js";

test("Meta active account is ready", () => {
  assert.deepEqual(classifyMetaAccountStatus(1), {
    code: 1,
    label: "Active",
    readiness: "ready",
    message: "The Meta ad account is active.",
  });
});

test("Meta billing statuses require action", () => {
  for (const code of [3, 8, 9]) {
    assert.equal(classifyMetaAccountStatus(code).readiness, "action_required");
  }
});

test("Meta restricted and closed statuses are not eligible", () => {
  for (const code of [2, 7, 100, 101]) {
    assert.equal(classifyMetaAccountStatus(code).readiness, "not_eligible");
  }
});

test("Meta API filter values are not treated as individual account statuses", () => {
  for (const code of [201, 202]) {
    assert.equal(classifyMetaAccountStatus(code).readiness, "unable_to_verify");
    assert.match(classifyMetaAccountStatus(code).label, /API filter value/);
  }
});

test("unknown Meta account statuses are not guessed", () => {
  assert.equal(classifyMetaAccountStatus(999).readiness, "unable_to_verify");
  assert.equal(classifyMetaAccountStatus(undefined).readiness, "unable_to_verify");
});

test("Page advertising capability requires ADVERTISE or MANAGE task", () => {
  assert.equal(metaPageCanAdvertise(["ADVERTISE", "ANALYZE"]), true);
  assert.equal(metaPageCanAdvertise(["MANAGE"]), true);
  assert.equal(metaPageCanAdvertise(["ANALYZE"]), false);
  assert.equal(metaPageCanAdvertise(undefined), null);
});

test("Meta permission states are normalized without assuming a grant", () => {
  assert.equal(normalizeMetaPermissionState("granted"), "granted");
  assert.equal(normalizeMetaPermissionState("declined"), "declined");
  assert.equal(normalizeMetaPermissionState("expired"), "expired");
  assert.equal(normalizeMetaPermissionState("not_requested"), "not_granted");
});

test("Meta ad account admin tasks are classified correctly", () => {
  const result = classifyMetaUserTasks(["MANAGE", "ADVERTISE", "ANALYZE"]);
  assert.equal(result.status, "ready");
  assert.equal(result.label, "Ad account admin");
  assert.equal(result.canManage, true);
  assert.equal(result.canAdvertise, true);
  assert.equal(result.canAnalyze, true);
});

test("Meta advertiser tasks allow campaign work but not account administration", () => {
  const result = classifyMetaUserTasks(["ADVERTISE", "ANALYZE"]);
  assert.equal(result.status, "ready");
  assert.equal(result.label, "Advertiser");
  assert.equal(result.canManage, false);
});

test("Meta reporting-only tasks require campaign access before campaign work", () => {
  const result = classifyMetaUserTasks(["ANALYZE"]);
  assert.equal(result.status, "action_required");
  assert.equal(result.canAdvertise, false);
});

test("Meta missing and unknown task values are not guessed", () => {
  assert.equal(classifyMetaUserTasks([]).status, "permission_missing");
  assert.equal(classifyMetaUserTasks(undefined).status, "unable_to_verify");
});


test("Meta invalid and expired access tokens are classified as authentication failures", () => {
  for (const code of [102, 190, 463, 467]) {
    assert.equal(
      isMetaAuthenticationError(new MetaGraphRequestError("Meta auth failed", code)),
      true,
    );
  }
  assert.equal(
    isMetaAuthenticationError(new MetaGraphRequestError("Unauthorised", undefined, undefined, 401)),
    true,
  );
});

test("Meta permission errors remain distinct from invalid-token errors", () => {
  assert.equal(
    isMetaAuthenticationError(new MetaGraphRequestError("Permission denied", 200, 10, 400)),
    false,
  );
  assert.equal(
    isMetaAuthenticationError(new MetaGraphRequestError("Temporary server error", 2, undefined, 500)),
    false,
  );
});

test("Instagram professional accounts linked from accessible Facebook Pages are extracted", () => {
  const accounts = extractPageLinkedInstagramAccounts({
    id: "page-1",
    instagram_business_account: { id: "ig-1", username: "brand_business", name: "Brand" },
    connected_instagram_account: { id: "ig-2", username: "brand_creator", name: "Brand Creator" },
  });

  assert.deepEqual(accounts.map((account) => account.id), ["ig-1", "ig-2"]);
});

test("Page-linked Instagram discovery deduplicates the same account returned by both fields", () => {
  const accounts = extractPageLinkedInstagramAccounts({
    id: "page-1",
    instagram_business_account: { id: "ig-1", username: "brand_business" },
    connected_instagram_account: { id: "ig-1", username: "brand_business" },
  });

  assert.equal(accounts.length, 1);
  assert.equal(accounts[0]?.id, "ig-1");
});

test("Page-linked Instagram discovery ignores malformed account rows without an id", () => {
  const accounts = extractPageLinkedInstagramAccounts({
    id: "page-1",
    instagram_business_account: { username: "missing_id" },
    connected_instagram_account: null,
  });

  assert.deepEqual(accounts, []);
});

test("Instagram Business Asset IDs are normalized to the actual Instagram User ID", () => {
  const businessAsset = normalizeMetaInstagramIdentity({
    id: "1525274830661483",
    ig_user_id: "17841473152100282",
    ig_username: "adsyntra971",
  });

  assert.deepEqual(businessAsset, {
    id: "17841473152100282",
    businessAssetId: "1525274830661483",
    username: "adsyntra971",
    name: null,
  });
});

test("Page-linked IGUser and Business Portfolio asset resolve to the same canonical identity", () => {
  const pageIdentity = normalizeMetaInstagramIdentity({
    id: "17841473152100282",
    username: "adsyntra971",
  });
  const businessAssetIdentity = normalizeMetaInstagramIdentity({
    id: "1525274830661483",
    ig_user_id: "17841473152100282",
    ig_username: "adsyntra971",
  });

  assert.ok(pageIdentity);
  assert.ok(businessAssetIdentity);
  assert.equal(pageIdentity.id, businessAssetIdentity.id);
  assert.equal(pageIdentity.username, businessAssetIdentity.username);
  assert.equal(businessAssetIdentity.businessAssetId, "1525274830661483");
});

test("Instagram Business Asset without ig_user_id safely falls back to its graph ID", () => {
  const identity = normalizeMetaInstagramIdentity({
    id: "1525274830661483",
    ig_username: "adsyntra971",
  });

  assert.deepEqual(identity, {
    id: "1525274830661483",
    businessAssetId: null,
    username: "adsyntra971",
    name: null,
  });
});

test("Page association is confirmed when Meta lists it under the selected Ad Account promote_pages edge", () => {
  assert.equal(
    classifyMetaPageAdAccountAssociation("page-1", new Set(["page-1", "page-2"]), "success"),
    "promoted_under_selected_account",
  );
});

test("Page association is not inferred when a successful promote_pages list does not include it", () => {
  assert.equal(
    classifyMetaPageAdAccountAssociation("page-3", new Set(["page-1", "page-2"]), "success"),
    "not_listed_under_selected_account",
  );
});

test("Page association preserves permission and verification errors", () => {
  assert.equal(
    classifyMetaPageAdAccountAssociation("page-1", null, "permission_missing"),
    "permission_missing",
  );
  assert.equal(
    classifyMetaPageAdAccountAssociation("page-1", null, "unable_to_verify"),
    "unable_to_verify",
  );
  assert.equal(
    classifyMetaPageAdAccountAssociation("page-1", null, "not_checked"),
    "not_checked",
  );
});

test("Pixel returned by selected Ad Account inventory is marked available", () => {
  assert.equal(
    classifyMetaPixelAdAccountAssociation("pixel-1", new Set(["pixel-1", "pixel-2"]), "success"),
    "available_through_selected_account",
  );
});

test("Business Portfolio Pixel absent from selected Ad Account inventory is not marked available", () => {
  assert.equal(
    classifyMetaPixelAdAccountAssociation("pixel-3", new Set(["pixel-1", "pixel-2"]), "success"),
    "not_available_through_selected_account",
  );
});

test("Pixel account availability preserves permission and verification failures", () => {
  assert.equal(
    classifyMetaPixelAdAccountAssociation("pixel-1", null, "permission_missing"),
    "permission_missing",
  );
  assert.equal(
    classifyMetaPixelAdAccountAssociation("pixel-1", null, "unable_to_verify"),
    "unable_to_verify",
  );
  assert.equal(
    classifyMetaPixelAdAccountAssociation("pixel-1", null, "not_checked"),
    "not_checked",
  );
});
