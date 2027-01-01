import assert from "node:assert/strict";
import test from "node:test";
import {
  findCreativeCapability,
  getCreativeCapabilitiesForProvider,
  getCreativeCapabilityRegistry,
  getCreativeGenerationCapability,
} from "./creative-capability.registry.js";

test("creative capability registry exposes Google and Meta creative definitions", () => {
  const registry = getCreativeCapabilityRegistry();
  assert.equal(registry.registryVersion, "1.0.0");
  assert.deepEqual([...new Set(registry.capabilities.map((item) => item.provider))].sort(), ["googleAds", "metaAds"]);
  assert.match(registry.apiVersions.googleAds, /^v\d+$/);
  assert.match(registry.apiVersions.metaAds, /^v\d+\.\d+$/);
  assert.ok(registry.capabilities.length >= 30);
});

test("current backend creative generation allowlist is represented in the registry", () => {
  const supported = [
    "google-search-responsive-search",
    "google-display-responsive-display",
    "google-performance-max-asset-group",
    "google-demand-gen-single-image",
    "google-demand-gen-carousel",
    "google-performance-max-video-assets",
    "google-demand-gen-video-responsive",
    "meta-single-image",
    "meta-single-video",
    "meta-carousel",
  ];
  for (const id of supported) {
    assert.ok(getCreativeGenerationCapability(id), id);
  }
});

test("all first-release AI Studio targets remain review/save-only", () => {
  const supported = [
    "google-search-responsive-search",
    "google-display-responsive-display",
    "google-performance-max-asset-group",
    "google-demand-gen-single-image",
    "google-demand-gen-carousel",
    "google-performance-max-video-assets",
    "google-demand-gen-video-responsive",
    "meta-single-image",
    "meta-single-video",
    "meta-carousel",
  ];

  for (const id of supported) {
    const capability = findCreativeCapability(id);
    assert.ok(capability, id);
    assert.equal(capability.generationEnabled, true, id);
    assert.equal(capability.operations.PREVIEW, true, id);
    assert.equal(capability.operations.SAVE_TO_ASSET_LIBRARY, true, id);
    assert.equal(capability.operations.UPLOAD_TO_PROVIDER, false, id);
  }

  assert.equal(findCreativeCapability("google-performance-max-video-assets")?.status, "PARTIAL");
  assert.equal(findCreativeCapability("google-demand-gen-video-responsive")?.status, "PARTIAL");
  assert.equal(findCreativeCapability("meta-single-video")?.status, "PARTIAL");
});

test("carousel and video requirements preserve their role, ratios and cardinality", () => {
  const cards = getCreativeGenerationCapability("meta-carousel")?.requirements["meta-carousel-card-images"];
  assert.equal(cards?.role, "CAROUSEL_CARD_IMAGE");
  assert.deepEqual(cards?.allowedAspectRatios, ["1:1", "4:5"]);
  assert.equal(cards?.minCount, 2);
  assert.equal(cards?.maxCount, 10);

  const shortVideo = getCreativeGenerationCapability("google-demand-gen-video-responsive")?.requirements["google-demand-gen-vertical-shorts-video"];
  assert.equal(shortVideo?.mediaType, "VIDEO");
  assert.deepEqual(shortVideo?.allowedAspectRatios, ["9:16"]);
});

test("provider-owned and feed-driven formats are inventoried but not generated", () => {
  assert.equal(getCreativeGenerationCapability("meta-existing-organic-post"), undefined);
  assert.equal(getCreativeGenerationCapability("meta-catalog-dynamic"), undefined);
  assert.equal(getCreativeGenerationCapability("google-shopping-product-feed"), undefined);
  assert.equal(findCreativeCapability("meta-existing-organic-post")?.status, "RESOURCE_REQUIRED");
  assert.equal(findCreativeCapability("google-shopping-product-feed")?.status, "FEED_DRIVEN");
});

test("audio and tracking are not first-release AI Studio capabilities", () => {
  const registry = getCreativeCapabilityRegistry();
  assert.equal(registry.capabilities.some((item) =>
    /audio|music|voiceover|tracking|pixel|conversion/i.test([item.id, item.label, item.adFormat].join(" ")),
  ), false);
});

test("provider filtering returns only matching capability entries", () => {
  assert.ok(getCreativeCapabilitiesForProvider("googleAds").every((item) => item.provider === "googleAds"));
  assert.ok(getCreativeCapabilitiesForProvider("metaAds").every((item) => item.provider === "metaAds"));
});

test("creative registry declares provider-specific copy fields and limits", () => {
  const registry = getCreativeCapabilityRegistry();
  const search = registry.capabilities.find((item) => item.id === "google-search-responsive-search");
  const searchFields = new Map(search?.textFields.map((item) => [item.id, item]));
  assert.equal(searchFields.get("display_path_1")?.maxCharacters, 15);
  assert.equal(searchFields.get("display_path_2")?.maxCharacters, 15);
  assert.equal(searchFields.has("call_to_action"), false);

  const visual = registry.capabilities.find((item) => item.id === "google-display-responsive-display");
  assert.equal(visual?.textFields.find((item) => item.id === "call_to_action")?.maxCount, 1);

  const carousel = registry.capabilities.find((item) => item.id === "meta-carousel");
  assert.equal(carousel?.textFields.find((item) => item.id === "card_headlines")?.maxCount, 10);
  assert.equal(carousel?.textFields.find((item) => item.id === "card_call_to_actions")?.maxCount, 10);
});
