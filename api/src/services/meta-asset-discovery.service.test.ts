import assert from "node:assert/strict";
import test from "node:test";

import {
  classifyMetaAccountStatus,
  metaPageCanAdvertise,
  normalizeMetaPermissionState,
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
