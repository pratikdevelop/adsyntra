import assert from "node:assert/strict";
import test from "node:test";
import { matchesGeneratedCopyField, mergeAutoAppliedCopyBatch } from "./copy-suggestion-batch.ts";

test("fills an empty Google Search field with up to 15 headlines", () => {
  const candidates = Array.from({ length: 16 }, (_, index) => ({
    text: "Headline " + (index + 1),
    textIndex: index + 1,
  }));
  const result = mergeAutoAppliedCopyBatch("", candidates, {
    maxCount: 15,
    maxCharacters: 30,
  });

  assert.equal(result.added.length, 15);
  assert.equal(result.value.split("\n").length, 15);
  assert.deepEqual(result.skippedAtLimit, ["Headline 16"]);
});

test("fills Google Search descriptions to at most four while preserving existing copy", () => {
  const result = mergeAutoAppliedCopyBatch(
    "Existing description",
    [
      { text: "Second description", textIndex: 2 },
      { text: "Third description", textIndex: 3 },
      { text: "Fourth description", textIndex: 4 },
      { text: "Fifth description", textIndex: 5 },
    ],
    { maxCount: 4, maxCharacters: 90 },
  );

  assert.equal(
    result.value,
    "Existing description\nSecond description\nThird description\nFourth description",
  );
  assert.deepEqual(result.added, [
    "Second description",
    "Third description",
    "Fourth description",
  ]);
  assert.deepEqual(result.skippedAtLimit, ["Fifth description"]);
});

test("deduplicates case-insensitively and rejects over-length AI assets", () => {
  const result = mergeAutoAppliedCopyBatch(
    "Shop online",
    [
      { text: "shop online", textIndex: 1 },
      { text: "A".repeat(31), textIndex: 2 },
      { text: "Explore decor", textIndex: 3 },
    ],
    { maxCount: 15, maxCharacters: 30 },
  );

  assert.equal(result.value, "Shop online\nExplore decor");
  assert.deepEqual(result.skippedDuplicates, ["shop online"]);
  assert.deepEqual(result.skippedTooLong, ["A".repeat(31)]);
});

test("never exceeds the platform cap when the advertiser already has values", () => {
  const current = Array.from({ length: 14 }, (_, index) => "Existing " + index).join("\n");
  const result = mergeAutoAppliedCopyBatch(
    current,
    [
      { text: "AI headline 1", textIndex: 1 },
      { text: "AI headline 2", textIndex: 2 },
    ],
    { maxCount: 15, maxCharacters: 30 },
  );

  assert.equal(result.added.length, 1);
  assert.equal(result.value.split("\n").length, 15);
  assert.deepEqual(result.skippedAtLimit, ["AI headline 2"]);
});

test("does not add suggestions when existing values already exceed the allowed count", () => {
  const current = Array.from({ length: 16 }, (_, index) => "Existing " + index).join("\n");
  const result = mergeAutoAppliedCopyBatch(
    current,
    [{ text: "AI headline", textIndex: 1 }],
    { maxCount: 15, maxCharacters: 30 },
  );

  assert.deepEqual(result.added, []);
  assert.equal(result.value, current);
  assert.deepEqual(result.skippedAtLimit, ["AI headline"]);
});


test("matches plural capability field IDs to the singular Campaign Builder fields", () => {
  assert.equal(matchesGeneratedCopyField("HEADLINES", "HEADLINE"), true);
  assert.equal(matchesGeneratedCopyField("DESCRIPTIONS", "DESCRIPTION"), true);
  assert.equal(matchesGeneratedCopyField("PRIMARY_TEXTS", "PRIMARY_TEXT"), true);
  assert.equal(matchesGeneratedCopyField("ROOT_PRIMARY_TEXT", "PRIMARY_TEXT"), true);
  assert.equal(matchesGeneratedCopyField("LONG_HEADLINES", "LONG_HEADLINE"), true);
  assert.equal(matchesGeneratedCopyField("DISPLAY_PATH_1", "DISPLAY_PATH_1"), true);
  assert.equal(matchesGeneratedCopyField("PRIMARY_TEXTS", "DESCRIPTION"), false);
});
