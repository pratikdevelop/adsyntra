import assert from "node:assert/strict";
import test from "node:test";
import {
  exactAudienceLabelMatches,
  isAccountAudiencePatchValue,
  mergeAccountAudienceResources,
  normalizeAudienceSuggestion,
} from "./account-audience-patch.ts";

test("accepts only provider-shaped account audience resources", () => {
  assert.equal(isAccountAudiencePatchValue({
    source: "ACCOUNT_LOOKUP",
    provider: "googleAds",
    resourceKind: "GOOGLE_USER_LIST",
    values: ["customers/1234567890/userLists/42"],
    recommendationOnly: true,
  }), true);
  assert.equal(isAccountAudiencePatchValue({
    source: "ACCOUNT_LOOKUP",
    provider: "googleAds",
    resourceKind: "GOOGLE_AUDIENCE",
    values: ["customers/1234567890/audiences/12"],
    recommendationOnly: true,
  }), true);
  assert.equal(isAccountAudiencePatchValue({
    source: "ACCOUNT_LOOKUP",
    provider: "metaAds",
    resourceKind: "META_INTEREST",
    values: ["600123"],
    recommendationOnly: true,
  }), true);
  assert.equal(isAccountAudiencePatchValue({
    source: "ACCOUNT_LOOKUP",
    provider: "metaAds",
    resourceKind: "META_INTEREST",
    values: ["Home decor shoppers"],
    recommendationOnly: true,
  }), false);
  assert.equal(isAccountAudiencePatchValue({
    source: "AI_TEXT",
    provider: "googleAds",
    resourceKind: "GOOGLE_AUDIENCE",
    values: ["customers/1234567890/audiences/12"],
    recommendationOnly: true,
  }), false);
});

test("deduplicates account resource selections without replacing existing values", () => {
  assert.deepEqual(
    mergeAccountAudienceResources(["customers/1/userLists/1"], ["customers/1/userLists/2", "customers/1/userLists/1"]),
    ["customers/1/userLists/1", "customers/1/userLists/2"],
  );
});

test("matches Google account resources only on exact normalized labels", () => {
  const options = [
    { name: "Home Decor Shoppers", resourceName: "customers/1/userLists/1" },
    { name: "Furniture Buyers", resourceName: "customers/1/userLists/2" },
    { name: "Online Shopping", resourceName: "customers/1/userLists/3" },
  ];
  const matches = exactAudienceLabelMatches(
    [" home decor shoppers ", "Home decor"],
    options,
    (option) => option.name,
  );
  assert.deepEqual(matches.map((option) => option.resourceName), ["customers/1/userLists/1"]);
  assert.equal(normalizeAudienceSuggestion("Home & Decor—Shoppers"), "home decor shoppers");
});
