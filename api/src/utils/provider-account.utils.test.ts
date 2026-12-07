import assert from "node:assert/strict";
import test from "node:test";

import { isSameProviderAccountId } from "./provider-account.utils.js";

test("Google account comparison accepts numeric, customers/ and dashed IDs", () => {
  assert.equal(
    isSameProviderAccountId("googleAds", "1234567890", "123-456-7890"),
    true,
  );
  assert.equal(
    isSameProviderAccountId("googleAds", "customers/123-456-7890", "1234567890"),
    true,
  );
});

test("Google account comparison rejects different or malformed IDs", () => {
  assert.equal(
    isSameProviderAccountId("googleAds", "1234567890", "1234567891"),
    false,
  );
  assert.equal(
    isSameProviderAccountId("googleAds", "not-an-account", "1234567890"),
    false,
  );
  assert.equal(
    isSameProviderAccountId("googleAds", "", "1234567890"),
    false,
  );
});

test("Meta account comparison accepts act_ prefixes case-insensitively", () => {
  assert.equal(
    isSameProviderAccountId("metaAds", "act_1234567890", "1234567890"),
    true,
  );
  assert.equal(
    isSameProviderAccountId("metaAds", "ACT_1234567890", "act_1234567890"),
    true,
  );
});

test("Meta account comparison rejects different or malformed IDs", () => {
  assert.equal(
    isSameProviderAccountId("metaAds", "act_1234567890", "act_1234567891"),
    false,
  );
  assert.equal(
    isSameProviderAccountId("metaAds", "act_invalid", "act_1234567890"),
    false,
  );
  assert.equal(
    isSameProviderAccountId("metaAds", " ", "act_1234567890"),
    false,
  );
});


test("Google account comparison rejects malformed separators and wrong-length IDs", () => {
  assert.equal(
    isSameProviderAccountId("googleAds", "12-34-567890", "1234567890"),
    false,
  );
  assert.equal(
    isSameProviderAccountId("googleAds", "123--456-7890", "1234567890"),
    false,
  );
  assert.equal(
    isSameProviderAccountId("googleAds", "123456789", "123456789"),
    false,
  );
});

test("Google account comparison trims surrounding whitespace but not embedded whitespace", () => {
  assert.equal(
    isSameProviderAccountId("googleAds", " customers/123-456-7890 ", "1234567890"),
    true,
  );
  assert.equal(
    isSameProviderAccountId("googleAds", "123 456 7890", "1234567890"),
    false,
  );
});
