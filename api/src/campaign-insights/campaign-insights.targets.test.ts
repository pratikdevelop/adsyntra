import assert from "node:assert/strict";
import test from "node:test";
import {
  CampaignInsightTargetsValidationError,
  MAX_TARGET_CPA,
  MAX_TARGET_ROAS,
  parseCampaignInsightTargets,
} from "./campaign-insights.targets.js";

test("accepts positive numbers and rounds to two decimals", () => {
  assert.deepEqual(parseCampaignInsightTargets({ targetCpa: 250.456, targetRoas: 3.999 }), {
    targetCpa: 250.46,
    targetRoas: 4,
  });
});

test("a missing or null field means no target for that metric", () => {
  assert.deepEqual(parseCampaignInsightTargets({ targetCpa: 100 }), { targetCpa: 100, targetRoas: null });
  assert.deepEqual(parseCampaignInsightTargets({ targetCpa: null, targetRoas: 2 }), { targetCpa: null, targetRoas: 2 });
  assert.deepEqual(parseCampaignInsightTargets({}), { targetCpa: null, targetRoas: null });
});

test("rejects non-numbers, including numeric strings", () => {
  for (const value of ["100", true, {}, [], NaN, Infinity]) {
    assert.throws(
      () => parseCampaignInsightTargets({ targetCpa: value }),
      (error: unknown) => error instanceof CampaignInsightTargetsValidationError
        && /Target cost per conversion must be a number/.test(error.message),
      `targetCpa ${String(value)} should be rejected`,
    );
  }
});

test("rejects zero, negative, tiny and oversized values", () => {
  assert.throws(() => parseCampaignInsightTargets({ targetRoas: 0 }), /Target ROAS must be greater than zero/);
  assert.throws(() => parseCampaignInsightTargets({ targetRoas: -1 }), /greater than zero/);
  assert.throws(() => parseCampaignInsightTargets({ targetCpa: 0.001 }), /at least 0.01/);
  assert.throws(() => parseCampaignInsightTargets({ targetCpa: MAX_TARGET_CPA + 1 }), /too large/);
  assert.throws(() => parseCampaignInsightTargets({ targetRoas: MAX_TARGET_ROAS + 1 }), /too large/);
});

test("rejects bodies that are not a JSON object", () => {
  for (const body of [null, undefined, "x", 5, []]) {
    assert.throws(() => parseCampaignInsightTargets(body), CampaignInsightTargetsValidationError);
  }
});
