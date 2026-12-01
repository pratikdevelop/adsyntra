import assert from "node:assert/strict";
import test from "node:test";

import { isStoredProviderTokenUsable } from "./provider-token.utils.js";

test("Google tokens with unknown expiry are refreshed rather than trusted", () => {
  assert.equal(isStoredProviderTokenUsable("googleAds", null, 1_000), false);
});

test("Meta tokens with unknown expiry are allowed to reach provider validation", () => {
  assert.equal(isStoredProviderTokenUsable("metaAds", null, 1_000), true);
});

test("known expired tokens are rejected for both providers", () => {
  assert.equal(isStoredProviderTokenUsable("googleAds", 10_000, 20_000), false);
  assert.equal(isStoredProviderTokenUsable("metaAds", 10_000, 20_000), false);
});

test("known future tokens use the shared expiry safety buffer", () => {
  assert.equal(isStoredProviderTokenUsable("googleAds", 200_000, 100_000), true);
  assert.equal(isStoredProviderTokenUsable("metaAds", 200_000, 100_000), true);
});
