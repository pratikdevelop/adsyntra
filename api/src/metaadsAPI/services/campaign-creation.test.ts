import assert from "node:assert/strict";
import test from "node:test";

import {
  createMetaAdsAdCreative,
  normalizeMetaCarouselCards,
  isRetryableMetaAdSetFailure,
  MetaAdsCampaignCreationError,
  getMetaCityRadiusValidationError,
  normalizeMetaGeoLocations,
} from "./campaign-creation.js";

test("Meta Carousel preserves advertiser order and normalizes HTTPS links", () => {
  const cards = normalizeMetaCarouselCards([
    { imageHash: "image-hash-b", headline: "Second card", linkUrl: "https://example.com/b" },
    { imageHash: "image-hash-a", headline: "First card", description: "Details", linkUrl: "https://example.com/a" },
  ]);

  assert.deepEqual(cards.map((card) => card.headline), ["Second card", "First card"]);
  assert.deepEqual(cards.map((card) => card.linkUrl), [
    "https://example.com/b",
    "https://example.com/a",
  ]);
  assert.equal(cards[1].description, "Details");
});

test("Meta Carousel accepts only 2–5 cards", () => {
  assert.throws(
    () => normalizeMetaCarouselCards([
      { imageHash: "image-hash", headline: "Only card", linkUrl: "https://example.com" },
    ]),
    (error: unknown) => error instanceof MetaAdsCampaignCreationError && /2–5/.test(error.message),
  );

  assert.throws(
    () => normalizeMetaCarouselCards(Array.from({ length: 6 }, (_, index) => ({
      imageHash: `image-hash-${index}`,
      headline: `Card ${index + 1}`,
      linkUrl: "https://example.com",
    }))),
    (error: unknown) => error instanceof MetaAdsCampaignCreationError && /2–5/.test(error.message),
  );
});

test("Meta Carousel rejects insecure URLs, missing hashes and overlong headlines", () => {
  assert.throws(
    () => normalizeMetaCarouselCards([
      { imageHash: "image-hash-a", headline: "Card 1", linkUrl: "https://example.com/1" },
      { imageHash: "image-hash-b", headline: "Card 2", linkUrl: "http://example.com/2" },
    ]),
    (error: unknown) => error instanceof MetaAdsCampaignCreationError && /HTTPS/.test(error.message),
  );

  assert.throws(
    () => normalizeMetaCarouselCards([
      { imageHash: "image-hash-a", headline: "Card 1", linkUrl: "https://example.com/1" },
      { imageHash: "", headline: "Card 2", linkUrl: "https://example.com/2" },
    ]),
    (error: unknown) => error instanceof MetaAdsCampaignCreationError && /image hash/.test(error.message),
  );

  assert.throws(
    () => normalizeMetaCarouselCards([
      { imageHash: "image-hash-a", headline: "x".repeat(101), linkUrl: "https://example.com/1" },
      { imageHash: "image-hash-b", headline: "Card 2", linkUrl: "https://example.com/2" },
    ]),
    (error: unknown) => error instanceof MetaAdsCampaignCreationError && /headline/.test(error.message),
  );
});

test("Existing Facebook Page post mode accepts PageID_PostID without requiring new creative copy or media", async () => {
  const result = await createMetaAdsAdCreative(
    {} as never,
    {
      name: "Existing Page post creative",
      pageId: "1524303760757602",
      existingPostId: "1524303760757602_1234567890",
      format: "SINGLE_IMAGE",
      destinationType: "WEBSITE",
      primaryText: "",
      headline: "",
      callToAction: "SHOP_NOW",
      validateOnly: true,
    },
  );
  assert.equal(result.validateOnly, true);
  assert.equal(result.creativeId, null);
});

test("Existing Facebook Page post mode rejects posts from another Page", async () => {
  await assert.rejects(
    createMetaAdsAdCreative(
      {} as never,
      {
        name: "Wrong Page post",
        pageId: "1524303760757602",
        existingPostId: "999999999_1234567890",
        format: "SINGLE_IMAGE",
        destinationType: "WEBSITE",
        primaryText: "",
        headline: "",
        callToAction: "SHOP_NOW",
        validateOnly: true,
      },
    ),
    (error: unknown) =>
      error instanceof MetaAdsCampaignCreationError &&
      /does not belong to the selected Facebook Page/.test(error.message),
  );
});

test("Meta Carousel rejects non-Website destinations before provider creation", async () => {
  await assert.rejects(
    createMetaAdsAdCreative(
      {} as never,
      { format: "CAROUSEL", destinationType: "INSTANT_FORM" } as never,
    ),
    (error: unknown) =>
      error instanceof MetaAdsCampaignCreationError &&
      /Carousel currently requires a Website destination/.test(error.message),
  );
});

test("Meta Carousel rejects unsupported destination values", async () => {
  await assert.rejects(
    createMetaAdsAdCreative(
      {} as never,
      { format: "CAROUSEL", destinationType: "DIRECT_MESSAGE" } as never,
    ),
    (error: unknown) =>
      error instanceof MetaAdsCampaignCreationError &&
      /supports WEBSITE, INSTANT_FORM, MESSAGING and APP_STORE/.test(error.message),
  );
});

test("Meta Ad Set retry allows the known pre-request objective ReferenceError only", () => {
  const known = "Meta Ads setup partially completed. Creation failed during Ad Set: objective is not defined";
  assert.equal(isRetryableMetaAdSetFailure("needs_attention", known), true);
  assert.equal(isRetryableMetaAdSetFailure("needs_attention", "objective is not defined"), true);
  assert.equal(isRetryableMetaAdSetFailure("needs_attention", "ReferenceError: objective is not defined"), true);
  assert.equal(isRetryableMetaAdSetFailure("needs_attention", "ReferenceError: objective is not defined at createMetaAdsAdSet (campaign-creation.ts:2980:5)"), true);
  assert.equal(isRetryableMetaAdSetFailure("needs_attention", "Creation failed during Ad Set: socket timeout"), false);
  assert.equal(isRetryableMetaAdSetFailure("partial", "Creation failed during Ad Set: provider rejected request"), true);
  assert.equal(isRetryableMetaAdSetFailure("partial", "Provider returned an incomplete result", "1234567890", false), true);
  assert.equal(isRetryableMetaAdSetFailure("partial", "Provider returned an incomplete result", "1234567890", true), false);
  assert.equal(isRetryableMetaAdSetFailure("partial", "Provider returned an incomplete result", null, false), false);
  assert.equal(isRetryableMetaAdSetFailure("needs_attention", "Creation failed during Creative: objective is not defined"), false);
});


test("rejects country-wide Meta targeting that overlaps a verified city in the same country", () => {
  assert.throws(
    () => normalizeMetaGeoLocations({
      countries: ["IN"],
      cities: [{ key: "1019761", radius: 17, distance_unit: "kilometer" }],
      _adSyntraCountryContexts: [{ countryCode: "IN", countryName: "India" }],
    }, "geo_locations", true),
    (error: unknown) =>
      error instanceof MetaAdsCampaignCreationError &&
      /overlaps: country-wide target\(s\) IN.*Meta rejects overlapping geo targets \(1487756\)/i.test(error.message),
  );
});

test("keeps non-overlapping Meta country and foreign city targets", () => {
  const normalized = normalizeMetaGeoLocations({
    countries: ["IN"],
    cities: [{ key: "1019761", radius: 17, distance_unit: "kilometer" }],
    _adSyntraCountryContexts: [{ countryCode: "AU", countryName: "Australia" }],
  }, "geo_locations", true);

  assert.deepEqual(normalized.countries, ["IN"]);
  assert.deepEqual(normalized.cities, [{ key: "1019761", radius: 17, distance_unit: "kilometer" }]);
  assert.equal("_adSyntraCountryContexts" in normalized, false);
});

test("Meta city radius validation enforces distance-unit-specific provider bounds", () => {
  assert.equal(getMetaCityRadiusValidationError(17, "kilometer"), null);
  assert.equal(getMetaCityRadiusValidationError(80, "kilometer"), null);
  assert.match(getMetaCityRadiusValidationError(10, "kilometer") ?? "", /between 17 and 80 kilometers/);
  assert.match(getMetaCityRadiusValidationError(81, "kilometer") ?? "", /between 17 and 80 kilometers/);
  assert.equal(getMetaCityRadiusValidationError(10, "mile"), null);
  assert.equal(getMetaCityRadiusValidationError(50, "mile"), null);
  assert.match(getMetaCityRadiusValidationError(9, "mile") ?? "", /between 10 and 50 miles/);
  assert.match(getMetaCityRadiusValidationError(51, "mile") ?? "", /between 10 and 50 miles/);
  assert.match(getMetaCityRadiusValidationError(17, "yards") ?? "", /must use kilometer or mile/);
});
