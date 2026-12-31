import assert from "node:assert/strict";
import test from "node:test";
import { mergeGoogleKeywordSuggestions } from "./google-keyword-suggestions.ts";

test("merges new AI keywords into the editable text while preserving existing values", () => {
  const result = mergeGoogleKeywordSuggestions(
    "custom furniture\nmodern sofas",
    ["modern sofas", "curated home decor", "minimalist furniture"],
  );

  assert.equal(result.value, "custom furniture\nmodern sofas\ncurated home decor\nminimalist furniture");
  assert.deepEqual(result.added, ["curated home decor", "minimalist furniture"]);
  assert.deepEqual(result.duplicates, ["modern sofas"]);
  assert.deepEqual(result.invalid, []);
});

test("deduplicates case-insensitively and ignores invalid keyword text", () => {
  const result = mergeGoogleKeywordSuggestions(
    "Home Decor",
    ["home decor", "   ", "unrelated✨phrase", "decorative objects"],
  );

  assert.equal(result.value, "Home Decor\ndecorative objects");
  assert.deepEqual(result.added, ["decorative objects"]);
  assert.deepEqual(result.duplicates, ["home decor"]);
  assert.deepEqual(result.invalid, ["unrelated✨phrase"]);
});

test("enforces the maximum keyword count without discarding existing entries", () => {
  const current = Array.from({ length: 2 }, (_, index) => "existing " + index).join("\n");
  const result = mergeGoogleKeywordSuggestions(current, ["new one", "new two"], 3);

  assert.equal(result.value, "existing 0\nexisting 1\nnew one");
  assert.deepEqual(result.added, ["new one"]);
  assert.deepEqual(result.limitExceeded, ["new two"]);
});
