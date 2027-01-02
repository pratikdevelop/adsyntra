import assert from "node:assert/strict";
import test from "node:test";

import {
  readOnboardingCampaignAssetReferences,
  resolveDefaultCampaignAssetReferences,
  resolveOnboardingCampaignAssets,
  shouldRunDefaultCampaignAssetSelection,
} from "./onboarding-asset-handoff.ts";

test("allows onboarding fallback selection only after saved asset handoff completes", () => {
  assert.equal(shouldRunDefaultCampaignAssetSelection(false, false), true);
  assert.equal(shouldRunDefaultCampaignAssetSelection(true, false), false);
  assert.equal(shouldRunDefaultCampaignAssetSelection(true, true), true);
});

test("reads only valid private onboarding asset references", () => {
  const references = readOnboardingCampaignAssetReferences([
    {
      assetId: " private-image-1 ",
      platform: "googleAds",
      capabilityId: "google-performance-max-asset-group",
      requirementId: "google-pmax-landscape-images",
      role: "LANDSCAPE_IMAGE",
      assetIndex: 0,
      targetId: "asset-group-1",
    },
    { assetId: "provider-resource-name", platform: "unknown" },
    {
      assetId: "bad-role",
      platform: "metaAds",
      capabilityId: "meta-single-image",
      requirementId: "meta-single-primary-image",
      role: "VIDEO",
      assetIndex: 0,
    },
    {
      assetId: "negative-index",
      platform: "metaAds",
      capabilityId: "meta-single-image",
      requirementId: "meta-single-primary-image",
      role: "PRIMARY_IMAGE",
      assetIndex: -1,
    },
  ]);

  assert.deepEqual(references, [{
    assetId: "private-image-1",
    platform: "googleAds",
    capabilityId: "google-performance-max-asset-group",
    requirementId: "google-pmax-landscape-images",
    role: "LANDSCAPE_IMAGE",
    assetIndex: 0,
    targetId: "asset-group-1",
  }]);
});

test("resolves PMax and Meta images only when owner-library and format requirements match", () => {
  const references = readOnboardingCampaignAssetReferences([
    {
      assetId: "landscape",
      platform: "googleAds",
      capabilityId: "google-performance-max-asset-group",
      requirementId: "google-pmax-landscape-images",
      role: "LANDSCAPE_IMAGE",
      assetIndex: 0,
    },
    {
      assetId: "square",
      platform: "googleAds",
      capabilityId: "google-performance-max-asset-group",
      requirementId: "google-pmax-square-images",
      role: "SQUARE_IMAGE",
      assetIndex: 0,
    },
    {
      assetId: "meta-portrait",
      platform: "metaAds",
      capabilityId: "meta-single-image",
      requirementId: "meta-single-primary-image",
      role: "PRIMARY_IMAGE",
      assetIndex: 0,
    },
    {
      assetId: "stale",
      platform: "googleAds",
      capabilityId: "google-performance-max-asset-group",
      requirementId: "google-pmax-square-images",
      role: "SQUARE_IMAGE",
      assetIndex: 1,
    },
    {
      assetId: "wrong-ratio",
      platform: "googleAds",
      capabilityId: "google-performance-max-asset-group",
      requirementId: "google-pmax-square-images",
      role: "SQUARE_IMAGE",
      assetIndex: 2,
    },
    {
      assetId: "wrong-platform",
      platform: "googleAds",
      capabilityId: "google-performance-max-asset-group",
      requirementId: "google-pmax-square-images",
      role: "SQUARE_IMAGE",
      assetIndex: 3,
    },
  ]);
  const library = [
    {
      id: "landscape",
      name: "PMax landscape",
      kind: "IMAGE",
      contentUrl: "/api/assets/landscape/content",
      aspectRatio: "1.91:1",
    },
    {
      id: "square",
      name: "PMax square",
      kind: "IMAGE",
      contentUrl: "/api/assets/square/content",
      aspectRatio: "1:1",
    },
    {
      id: "meta-portrait",
      name: "Meta portrait",
      kind: "IMAGE",
      contentUrl: "/api/assets/meta-portrait/content",
      width: 800,
      height: 1000,
      platformTargets: ["metaAds"],
    },
    {
      id: "wrong-ratio",
      name: "Not square",
      kind: "IMAGE",
      contentUrl: "/api/assets/wrong-ratio/content",
      aspectRatio: "16:9",
      platformTargets: ["googleAds"],
    },
    {
      id: "wrong-platform",
      name: "Meta-only image",
      kind: "IMAGE",
      contentUrl: "/api/assets/wrong-platform/content",
      aspectRatio: "1:1",
      platformTargets: ["metaAds"],
    },
  ];

  const result = resolveOnboardingCampaignAssets(references, library, "SINGLE_IMAGE");

  assert.deepEqual(result.accepted.map(({ asset }) => asset.id), [
    "landscape",
    "square",
    "meta-portrait",
  ]);
  assert.equal(result.metaSingleImage, "meta-portrait");
  assert.deepEqual(result.rejected.map(({ assetId }) => assetId), [
    "stale",
    "wrong-ratio",
    "wrong-platform",
  ]);
});

test("attaches the complete generated Performance Max image set by requirement", () => {
  const references = readOnboardingCampaignAssetReferences([
    ...[0, 1].map((assetIndex) => ({
      assetId: `landscape-${assetIndex}`,
      platform: "googleAds",
      capabilityId: "google-performance-max-asset-group",
      requirementId: "google-pmax-landscape-images",
      role: "LANDSCAPE_IMAGE",
      assetIndex,
    })),
    ...[0, 1, 2].map((assetIndex) => ({
      assetId: `square-${assetIndex}`,
      platform: "googleAds",
      capabilityId: "google-performance-max-asset-group",
      requirementId: "google-pmax-square-images",
      role: "SQUARE_IMAGE",
      assetIndex,
    })),
  ]);
  const library = references.map((reference) => ({
    id: reference.assetId,
    name: reference.assetId,
    kind: "IMAGE",
    contentUrl: `/api/assets/${reference.assetId}/content`,
    aspectRatio: reference.requirementId.endsWith("landscape-images")
      ? "1.91:1"
      : "1:1",
    platformTargets: ["googleAds"],
  }));

  const result = resolveOnboardingCampaignAssets(references, library, "SINGLE_IMAGE");

  assert.equal(result.accepted.length, 5);
  assert.equal(
    result.accepted.filter(({ reference }) =>
      reference.requirementId === "google-pmax-landscape-images",
    ).length,
    2,
  );
  assert.equal(
    result.accepted.filter(({ reference }) =>
      reference.requirementId === "google-pmax-square-images",
    ).length,
    3,
  );
});

test("attaches approved PMax library logos but rejects unapproved AI logo drafts", () => {
  const references = readOnboardingCampaignAssetReferences([
    "approved-logo",
    "draft-logo",
  ].map((assetId, assetIndex) => ({
    assetId,
    platform: "googleAds",
    capabilityId: "google-performance-max-asset-group",
    requirementId: "google-pmax-logo-images",
    role: "LOGO",
    assetIndex,
  })));
  const library = [
    {
      id: "approved-logo",
      name: "Approved logo",
      kind: "LOGO",
      contentUrl: "/approved-logo",
      aspectRatio: "1:1",
      platformTargets: ["googleAds"],
      origin: "AI_STUDIO",
      reviewStatus: "APPROVED",
    },
    {
      id: "draft-logo",
      name: "Draft logo",
      kind: "LOGO",
      contentUrl: "/draft-logo",
      aspectRatio: "1:1",
      platformTargets: ["googleAds"],
      origin: "AI_STUDIO",
      reviewStatus: "DRAFT",
    },
  ];

  const result = resolveOnboardingCampaignAssets(references, library, "SINGLE_IMAGE");

  assert.deepEqual(result.accepted.map(({ asset }) => asset.id), ["approved-logo"]);
  assert.deepEqual(result.rejected.map(({ assetId }) => assetId), ["draft-logo"]);
});

test("supports default onboarding asset selection for every generated image campaign format", () => {
  const requirements = [
    ["googleAds", "google-display-responsive-display", "google-display-landscape-images", "LANDSCAPE_IMAGE", "1.91:1"],
    ["googleAds", "google-display-responsive-display", "google-display-square-images", "SQUARE_IMAGE", "1:1"],
    ["googleAds", "google-demand-gen-single-image", "google-demand-gen-landscape-images", "LANDSCAPE_IMAGE", "1.91:1"],
    ["googleAds", "google-demand-gen-single-image", "google-demand-gen-square-images", "SQUARE_IMAGE", "1:1"],
    ["googleAds", "google-demand-gen-single-image", "google-demand-gen-portrait-images", "PORTRAIT_IMAGE", "4:5"],
    ["googleAds", "google-demand-gen-carousel", "google-demand-gen-carousel-card-images", "CAROUSEL_CARD_IMAGE", "1:1"],
    ["metaAds", "meta-carousel", "meta-carousel-card-images", "CAROUSEL_CARD_IMAGE", "1:1"],
  ];
  const references = readOnboardingCampaignAssetReferences(requirements.map(
    ([platform, capabilityId, requirementId, role], assetIndex) => ({
      assetId: `asset-${assetIndex}`,
      platform,
      capabilityId,
      requirementId,
      role,
      assetIndex: 0,
    }),
  ));
  const library = requirements.map(([, , , , aspectRatio], assetIndex) => ({
    id: `asset-${assetIndex}`,
    name: `Asset ${assetIndex}`,
    kind: "IMAGE",
    contentUrl: `/api/assets/asset-${assetIndex}/content`,
    aspectRatio,
    platformTargets: [requirements[assetIndex][0]],
    mimeType: "image/jpeg",
  }));

  const result = resolveOnboardingCampaignAssets(references, library, "CAROUSEL");

  assert.equal(result.accepted.length, requirements.length);
  assert.equal(result.rejected.length, 0);
});

test("defaults only to platform-targeted, compatible library images for the active campaign type", () => {
  const library = [
    { id: "logo-approved", name: "Logo", kind: "LOGO", contentUrl: "/logo", aspectRatio: "1:1", platformTargets: ["googleAds"], origin: "MANUAL" },
    { id: "logo-draft", name: "Draft logo", kind: "LOGO", contentUrl: "/draft-logo", aspectRatio: "1:1", platformTargets: ["googleAds"], origin: "AI_STUDIO", reviewStatus: "DRAFT" },
    ...[0, 1, 2].map((index) => ({ id: `landscape-${index}`, name: "Landscape", kind: "IMAGE", contentUrl: `/landscape-${index}`, aspectRatio: "1.91:1", platformTargets: ["googleAds"] })),
    ...[0, 1, 2, 3].map((index) => ({ id: `square-${index}`, name: "Square", kind: "IMAGE", contentUrl: `/square-${index}`, aspectRatio: "1:1", platformTargets: ["googleAds"] })),
    { id: "portrait", name: "Portrait", kind: "IMAGE", contentUrl: "/portrait", aspectRatio: "4:5", platformTargets: ["googleAds"] },
    { id: "meta-image", name: "Meta square", kind: "IMAGE", contentUrl: "/meta-image", aspectRatio: "1:1", platformTargets: ["metaAds"], mimeType: "image/jpeg" },
    { id: "meta-card", name: "Meta card", kind: "IMAGE", contentUrl: "/meta-card", aspectRatio: "1:1", platformTargets: ["metaAds"], mimeType: "image/jpeg" },
    { id: "untargeted", name: "Untargeted", kind: "IMAGE", contentUrl: "/untargeted", aspectRatio: "1:1", platformTargets: [] },
  ];

  const pmax = resolveDefaultCampaignAssetReferences(library, {
    platforms: ["googleAds"],
    googleCampaignType: "PERFORMANCE_MAX",
    googleDemandGenFormat: "MULTI_ASSET",
    metaCreativeFormat: "SINGLE_IMAGE",
    metaDestinationType: "WEBSITE",
  });
  assert.equal(pmax.length, 6);
  assert.equal(pmax.some((reference) => reference.assetId === "logo-draft"), false);
  assert.equal(pmax.some((reference) => reference.assetId === "untargeted"), false);
  assert.equal(pmax.filter((reference) => reference.requirementId === "google-pmax-landscape-images").length, 2);
  assert.equal(pmax.filter((reference) => reference.requirementId === "google-pmax-square-images").length, 3);

  const display = resolveDefaultCampaignAssetReferences(library, {
    platforms: ["googleAds"],
    googleCampaignType: "DISPLAY",
    googleDemandGenFormat: "MULTI_ASSET",
    metaCreativeFormat: "SINGLE_IMAGE",
    metaDestinationType: "WEBSITE",
  });
  assert.deepEqual(display.map((reference) => reference.requirementId), [
    "google-display-landscape-images",
    "google-display-square-images",
  ]);

  const demandGen = resolveDefaultCampaignAssetReferences(library, {
    platforms: ["googleAds"],
    googleCampaignType: "DEMAND_GEN",
    googleDemandGenFormat: "MULTI_ASSET",
    metaCreativeFormat: "SINGLE_IMAGE",
    metaDestinationType: "WEBSITE",
  });
  assert.equal(demandGen.length, 3);

  const pmaxWithDraftLogoOnly = resolveDefaultCampaignAssetReferences(
    library.filter((asset) => asset.kind !== "LOGO" || asset.id === "logo-draft"),
    {
      platforms: ["googleAds"],
      googleCampaignType: "PERFORMANCE_MAX",
      googleDemandGenFormat: "MULTI_ASSET",
      metaCreativeFormat: "SINGLE_IMAGE",
      metaDestinationType: "WEBSITE",
    },
  );
  assert.equal(pmaxWithDraftLogoOnly.some((reference) => reference.assetId === "logo-draft"), false);

  const metaCarousel = resolveDefaultCampaignAssetReferences(library, {
    platforms: ["metaAds"],
    googleCampaignType: "SEARCH",
    googleDemandGenFormat: "MULTI_ASSET",
    metaCreativeFormat: "CAROUSEL",
    metaDestinationType: "WEBSITE",
  });
  assert.deepEqual(metaCarousel.map((reference) => reference.assetId), [
    "meta-image",
    "meta-card",
    "untargeted",
  ]);

  const unscopedAssets = resolveDefaultCampaignAssetReferences([
    { id: "generic-landscape", name: "Generic landscape", kind: "IMAGE", contentUrl: "/generic-landscape", aspectRatio: "1.91:1", platformTargets: [] },
    { id: "generic-square", name: "Generic square", kind: "IMAGE", contentUrl: "/generic-square", aspectRatio: "1:1", platformTargets: [] },
  ], {
    platforms: ["googleAds"],
    googleCampaignType: "DISPLAY",
    googleDemandGenFormat: "MULTI_ASSET",
    metaCreativeFormat: "SINGLE_IMAGE",
    metaDestinationType: "WEBSITE",
  });
  assert.equal(unscopedAssets.length, 2);
});

test("preserves onboarding carousel order and refuses a mismatched Meta format", () => {
  const references = readOnboardingCampaignAssetReferences([2, 0, 1].map((assetIndex) => ({
    assetId: `card-${assetIndex}`,
    platform: "metaAds",
    capabilityId: "meta-carousel",
    requirementId: "meta-carousel-card-images",
    role: "CAROUSEL_CARD_IMAGE",
    assetIndex,
  })));
  const library = [0, 1, 2].map((assetIndex) => ({
    id: `card-${assetIndex}`,
    name: `Card ${assetIndex}`,
    kind: "IMAGE",
    contentUrl: `/api/assets/card-${assetIndex}/content`,
    aspectRatio: "1:1",
    mimeType: "image/jpeg",
    platformTargets: ["metaAds"],
  }));

  const carousel = resolveOnboardingCampaignAssets(references, library, "CAROUSEL");
  assert.deepEqual(carousel.metaCarouselCards.map((card) => card.assetId), [
    "card-0",
    "card-1",
    "card-2",
  ]);
  assert.equal(carousel.accepted.length, 3);

  const singleImage = resolveOnboardingCampaignAssets(references, library, "SINGLE_IMAGE");
  assert.equal(singleImage.accepted.length, 0);
  assert.equal(singleImage.rejected.length, 3);
});
