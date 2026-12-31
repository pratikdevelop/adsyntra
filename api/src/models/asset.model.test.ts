import assert from "node:assert/strict";
import test from "node:test";

import AssetModel, {
  MAX_ASSET_PROMPT_LENGTH,
} from "./asset.model.js";

function createAiImageAsset(prompt: string) {
  return new AssetModel({
    ownerUserId: "user_test",
    name: "Generated creative",
    kind: "IMAGE",
    origin: "AI_STUDIO",
    prompt,
  });
}

test("accepts a generated creative prompt above the legacy 5,000-character limit", () => {
  const asset = createAiImageAsset("p".repeat(5940));

  assert.equal(asset.validateSync(), undefined);
});

test("rejects asset prompts above the configured maximum", () => {
  const asset = createAiImageAsset(
    "p".repeat(MAX_ASSET_PROMPT_LENGTH + 1),
  );
  const error = asset.validateSync();

  assert.ok(error);
  assert.match(error.message, /prompt/i);
});


test("accepts an AUDIO asset kind for private generated audio files", () => {
  const asset = new AssetModel({
    ownerUserId: "user_test",
    name: "Generated instrumental",
    kind: "AUDIO",
    origin: "AI_STUDIO",
    mimeType: "audio/webm",
    sizeBytes: 48_000,
  });

  assert.equal(asset.validateSync(), undefined);
});


test("retains measured duration for audio library assets", () => {
  const asset = new AssetModel({
    ownerUserId: "user_test",
    name: "Generated instrumental",
    kind: "AUDIO",
    origin: "AI_STUDIO",
    mimeType: "audio/webm",
    sizeBytes: 48_000,
    durationSeconds: 15,
  });

  assert.equal(asset.validateSync(), undefined);
  assert.equal(asset.durationSeconds, 15);
});

test("rejects non-positive and excessive stored media durations", () => {
  const tooLong = new AssetModel({
    ownerUserId: "user_test",
    name: "Invalid audio duration",
    kind: "AUDIO",
    origin: "AI_STUDIO",
    mimeType: "audio/webm",
    sizeBytes: 48_000,
    durationSeconds: 3_601,
  });

  assert.ok(tooLong.validateSync());
});


test("stores version metadata for a non-destructive asset replacement", () => {
  const asset = new AssetModel({
    ownerUserId: "user_test",
    name: "Hero image v2",
    kind: "IMAGE",
    origin: "MANUAL",
    mimeType: "image/png",
    sizeBytes: 1_024,
    versionGroupId: "asset-root-123",
    versionNumber: 2,
    replacesAssetId: "asset-version-1",
  });

  assert.equal(asset.validateSync(), undefined);
  assert.equal(asset.versionGroupId, "asset-root-123");
  assert.equal(asset.versionNumber, 2);
  assert.equal(asset.replacesAssetId, "asset-version-1");
});

test("rejects invalid version numbers for asset revisions", () => {
  const asset = new AssetModel({
    ownerUserId: "user_test",
    name: "Invalid version",
    kind: "IMAGE",
    origin: "MANUAL",
    mimeType: "image/png",
    sizeBytes: 1_024,
    versionGroupId: "asset-root-123",
    versionNumber: 0,
  });

  assert.ok(asset.validateSync());
});

test("defaults legacy assets to an ungrouped first version", () => {
  const asset = new AssetModel({
    ownerUserId: "user_test",
    name: "Legacy uploaded image",
    kind: "IMAGE",
    origin: "MANUAL",
    mimeType: "image/png",
    sizeBytes: 1_024,
  });

  assert.equal(asset.validateSync(), undefined);
  assert.equal(asset.versionGroupId, null);
  assert.equal(asset.versionNumber, 1);
  assert.equal(asset.replacesAssetId, null);
});

test("rejects an overlong asset version group identifier", () => {
  const asset = new AssetModel({
    ownerUserId: "user_test",
    name: "Invalid version group",
    kind: "IMAGE",
    origin: "MANUAL",
    mimeType: "image/png",
    sizeBytes: 1_024,
    versionGroupId: "v".repeat(65),
    versionNumber: 1,
  });

  assert.ok(asset.validateSync());
});



test("stores structured AI creative provenance with reference image origins", () => {
  const provenance = {
    generationId: "generation_123",
    capabilityId: "meta-carousel",
    requirementId: "meta-carousel-card-images",
    role: "CAROUSEL_CARD",
    assetIndex: 2,
    campaignType: "SALES",
    adFormat: "CAROUSEL",
    campaignObjective: "SALES",
    creativeKind: "IMAGE" as const,
    aspectRatio: "1:1",
    mediaProvider: "pollinations",
    businessName: "Example Studio",
    productHint: "Home decor",
    websiteUrl: "https://example.com",
    referenceImageUrls: ["https://example.com/product-one.jpg"],
  };
  const asset = new AssetModel({
    ownerUserId: "user_test",
    name: "Carousel card image",
    kind: "IMAGE",
    origin: "AI_STUDIO",
    mimeType: "image/png",
    sizeBytes: 2_048,
    creativeProvenance: provenance,
  });

  assert.equal(asset.validateSync(), undefined);
  assert.deepEqual(asset.creativeProvenance, provenance);
});
