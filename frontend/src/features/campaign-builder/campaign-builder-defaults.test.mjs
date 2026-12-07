import assert from "node:assert/strict";
import test from "node:test";

import { EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS } from "./campaign-builder-defaults.ts";

test("campaign builder starts with no prefilled campaign-specific demo values", () => {
  const defaults = EMPTY_CAMPAIGN_BUILDER_TEXT_DEFAULTS;

  assert.ok(Object.keys(defaults).length >= 50);
  for (const [field, value] of Object.entries(defaults)) {
    assert.equal(value, "", `${field} should be empty until a template or advertiser supplies it`);
  }
});
