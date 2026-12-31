import assert from "node:assert/strict";
import test from "node:test";

import {
  AssetLibraryServiceError,
  buildAssetProvenanceFilters,
  normalizeAssetCreativeProvenance,
} from "./asset-library.service.js";
import type { AssetCreativeProvenance } from "../models/asset.model.js";

test("normalizes valid campaign and creative provenance", () => {
  const result = normalizeAssetCreativeProvenance({
    generationId: "generation_123",
    capabilityId: "meta-carousel",
    requirementId: "meta-carousel-card-images",
    role: "CAROUSEL_CARD",
    assetIndex: 2,
    campaignType: "SALES",
    adFormat: "CAROUSEL",
    campaignObjective: "SALES",
    creativeKind: "IMAGE",
    aspectRatio: "1:1",
    businessName: "  Example Studio  ",
    websiteUrl: "https://example.com",
    referenceImageUrls: ["https://example.com/product-one.jpg"],
    referenceAssetIds: ["64b000000000000000000001"],
    serviceAreas: ["Bhopal", "Indore"],
  });

  assert.equal(result?.businessName, "Example Studio");
  assert.equal(result?.adFormat, "CAROUSEL");
  assert.equal(result?.assetIndex, 2);
  assert.deepEqual(result?.referenceImageUrls, [
    "https://example.com/product-one.jpg",
  ]);
  assert.deepEqual(result?.referenceAssetIds, ["64b000000000000000000001"]);
  assert.deepEqual(result?.serviceAreas, ["Bhopal", "Indore"]);
});

test("null and omitted provenance normalize to null", () => {
  assert.equal(normalizeAssetCreativeProvenance(undefined), null);
  assert.equal(normalizeAssetCreativeProvenance(null), null);
});

test("rejects unrecognized provenance fields", () => {
  const input = {
    campaignType: "SEARCH",
    unexpectedField: "must not be stored",
  } as unknown as AssetCreativeProvenance;

  assert.throws(
    () => normalizeAssetCreativeProvenance(input),
    AssetLibraryServiceError,
  );
});

test("rejects invalid, credential-bearing and non-HTTP website URLs", () => {
  for (const websiteUrl of [
    "javascript:alert(1)",
    "file:///etc/passwd",
    "https://user:password@example.com",
    "not a URL",
  ]) {
    assert.throws(
      () => normalizeAssetCreativeProvenance({ websiteUrl }),
      AssetLibraryServiceError,
    );
  }
});

test("reference image provenance requires HTTPS and rejects credentials", () => {
  for (const referenceImageUrl of [
    "http://example.com/image.png",
    "javascript:alert(1)",
    "https://user:password@example.com/image.png",
  ]) {
    assert.throws(
      () => normalizeAssetCreativeProvenance({
        referenceImageUrls: [referenceImageUrl],
      }),
      AssetLibraryServiceError,
    );
  }
});

test("reference image provenance is capped at twelve URLs", () => {
  const referenceImageUrls = Array.from(
    { length: 13 },
    (_, index) => `https://example.com/image-${index + 1}.png`,
  );

  assert.throws(
    () => normalizeAssetCreativeProvenance({ referenceImageUrls }),
    AssetLibraryServiceError,
  );
});

test("provenance bounds asset slot and field lengths", () => {
  assert.throws(
    () => normalizeAssetCreativeProvenance({ assetIndex: 0 }),
    AssetLibraryServiceError,
  );
  assert.throws(
    () => normalizeAssetCreativeProvenance({
      businessName: "x".repeat(151),
    }),
    AssetLibraryServiceError,
  );
});


test("builds exact case-insensitive provenance filters", () => {
  const filters = buildAssetProvenanceFilters({
    campaignType: "demand_gen",
    adFormat: "CAROUSEL",
    capabilityId: "google.pmax",
    role: "LANDSCAPE_IMAGE",
  });

  assert.equal(filters["creativeProvenance.campaignType"].test("DEMAND_GEN"), true);
  assert.equal(filters["creativeProvenance.campaignType"].test("DEMAND_GEN_EXTRA"), false);
  assert.equal(filters["creativeProvenance.adFormat"].test("carousel"), true);
  assert.equal(filters["creativeProvenance.adFormat"].test("SINGLE_IMAGE"), false);
  assert.equal(filters["creativeProvenance.capabilityId"].test("google.pmax"), true);
  assert.equal(filters["creativeProvenance.capabilityId"].test("googleXpmax"), false);
  assert.equal(filters["creativeProvenance.role"].test("landscape_image"), true);
  assert.equal(filters["creativeProvenance.role"].test("SQUARE_IMAGE"), false);
});

test("empty provenance filters produce no database predicates", () => {
  assert.deepEqual(
    buildAssetProvenanceFilters({
      campaignType: " ",
      adFormat: undefined,
      capabilityId: "",
      role: undefined,
    }),
    {},
  );
});


test("saved Asset Library reference provenance is limited to three valid IDs", () => {
  assert.throws(
    () => normalizeAssetCreativeProvenance({
      referenceAssetIds: ["not-an-asset-id"],
    }),
    AssetLibraryServiceError,
  );
  assert.throws(
    () => normalizeAssetCreativeProvenance({
      referenceAssetIds: [
        "64b000000000000000000001",
        "64b000000000000000000002",
        "64b000000000000000000003",
        "64b000000000000000000004",
      ],
    }),
    AssetLibraryServiceError,
  );
});
