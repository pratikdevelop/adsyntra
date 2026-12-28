import assert from "node:assert/strict";
import test from "node:test";
import { metaAttributionRowsMatchSetting, resolveMetaAttributionSetting } from "./campaign-insights.attribution.js";

test("resolves a single concrete Meta attribution setting", () => {
  assert.deepEqual(
    resolveMetaAttributionSetting([
      { attribution_setting: "7d_click,1d_view" },
      { attribution_setting: "7d_click,1d_view" },
    ]),
    { setting: "7d_click,1d_view", status: "resolved" },
  );
});

test("does not treat mixed ad-set attribution as a single comparable setting", () => {
  assert.deepEqual(
    resolveMetaAttributionSetting([{ attribution_setting: "mixed" }]),
    { setting: null, status: "mixed" },
  );
});

test("keeps SKAN and not-applicable attribution distinct from a resolved setting", () => {
  assert.equal(resolveMetaAttributionSetting([{ attribution_setting: "skan" }]).status, "skan");
  assert.equal(resolveMetaAttributionSetting([{ attribution_setting: "na" }]).status, "not_applicable");
});

test("does not infer attribution when a row omits its setting or rows disagree", () => {
  assert.equal(resolveMetaAttributionSetting([]).status, "missing");
  assert.equal(resolveMetaAttributionSetting([{ spend: "10" }]).status, "missing");
  assert.equal(resolveMetaAttributionSetting([
    { attribution_setting: "7d_click" },
    {},
  ]).status, "missing");
  assert.equal(resolveMetaAttributionSetting([
    { attribution_setting: "7d_click" },
    { attribution_setting: "1d_click" },
  ]).status, "inconsistent");
});


test("detail rows must match the expected Meta attribution setting", () => {
  assert.equal(
    metaAttributionRowsMatchSetting([
      { attribution_setting: "7d_click,1d_view" },
      { attribution_setting: "7d_click,1d_view" },
    ], "7d_click,1d_view"),
    true,
  );
  assert.equal(
    metaAttributionRowsMatchSetting([{ attribution_setting: "1d_click" }], "7d_click"),
    false,
  );
  assert.equal(metaAttributionRowsMatchSetting([{ spend: "50" }], "7d_click"), false);
  assert.equal(metaAttributionRowsMatchSetting([{ attribution_setting: "mixed" }], "7d_click"), false);
  assert.equal(metaAttributionRowsMatchSetting([], "7d_click"), true);
  assert.equal(metaAttributionRowsMatchSetting([{ attribution_setting: "7d_click" }], null), false);
});

test("rejects unrecognized non-empty Meta attribution values", () => {
  assert.deepEqual(
    resolveMetaAttributionSetting([{ attribution_setting: "provider_default_unknown" }]),
    { setting: null, status: "unknown" },
  );
  assert.deepEqual(
    resolveMetaAttributionSetting([{ attribution_setting: "custom" }]),
    { setting: null, status: "unknown" },
  );
  assert.deepEqual(
    resolveMetaAttributionSetting([{ attribution_setting: "skan_click" }]),
    { setting: null, status: "skan" },
  );
});
