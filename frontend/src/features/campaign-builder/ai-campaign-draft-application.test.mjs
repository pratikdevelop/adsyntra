import assert from "node:assert/strict";
import test from "node:test";
import {
  isBuilderFieldUnedited,
  mergeGeneratedDraftLines,
} from "./ai-campaign-draft-application.ts";

test("AI draft application is allowed only while the field still matches its initial handoff value", () => {
  assert.equal(isBuilderFieldUnedited("Template headline", "Template headline"), true);
  assert.equal(isBuilderFieldUnedited("Advertiser edited headline", "Template headline"), false);
  assert.equal(isBuilderFieldUnedited("", "Template headline"), false);
  assert.equal(isBuilderFieldUnedited("", ""), true);
});

test("generated multi-value copy merges without replacing existing values or adding duplicates", () => {
  assert.equal(
    mergeGeneratedDraftLines("Existing headline\nExisting description", [
      "Existing headline",
      "Generated headline",
      " generated headline ",
      "Generated description",
    ]),
    "Existing headline\nExisting description\nGenerated headline\nGenerated description",
  );
});
