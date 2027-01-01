import assert from "node:assert/strict";
import test from "node:test";

import { getAiTaskDefinition } from "../ai/ai-task-registry.js";
import { findCreativeCapability } from "../creative-capabilities/creative-capability.registry.js";
import {
  buildPollinationsImageParams,
  generateStoryboardFramesSequentially,
  getGeneratedCopyLimits,
  normalizeGeneratedCopy,
  resolvePollinationsImageModel,
  requestPollinationsImageWithTimeoutReplay,
  validateCreativeRequest,
} from "./ai-creative.service.js";

test("Pollinations uses an image-input model when reference images are supplied", () => {
  assert.equal(
    resolvePollinationsImageModel(undefined, "text-model", "image-model"),
    "text-model",
  );
  assert.equal(
    resolvePollinationsImageModel([], "text-model", "image-model"),
    "text-model",
  );
  assert.equal(
    resolvePollinationsImageModel(
      ["https://assets.example/reference.jpg"],
      "text-model",
      "image-model",
    ),
    "image-model",
  );
});

test("Pollinations image requests use supported query params and preserve reference URLs", () => {
  const references = [
    "https://assets.example/first.jpg",
    "https://assets.example/second.jpg?width=512&quality=85",
  ];
  const params = buildPollinationsImageParams({
    model: "black-forest-labs/flux.2-klein-4b",
    width: 1280,
    height: 720,
    seed: 12345,
    referenceImageUrls: references,
  });

  assert.equal(params.get("model"), "black-forest-labs/flux.2-klein-4b");
  assert.equal(params.get("width"), "1280");
  assert.equal(params.get("height"), "720");
  assert.equal(params.get("seed"), "12345");
  assert.equal(params.get("image"), references.join("|"));
  assert.equal(params.has("nologo"), false);

  const textOnlyParams = buildPollinationsImageParams({
    model: "black-forest-labs/flux.1-schnell",
    width: 1280,
    height: 720,
    seed: 12345,
  });
  assert.equal(textOnlyParams.has("image"), false);
});

test("Pollinations timeout replay repeats one identical request and returns the cached result", async () => {
  const timeouts: number[] = [];
  let attempt = 0;
  const result = await requestPollinationsImageWithTimeoutReplay(
    async (timeoutMs) => {
      timeouts.push(timeoutMs);
      attempt += 1;
      if (attempt === 1) {
        const error = new Error("timeout") as Error & { code: string; isAxiosError: boolean };
        error.code = "ECONNABORTED";
        error.isAxiosError = true;
        throw error;
      }
      return "cached-image";
    },
    75_000,
    30_000,
  );

  assert.equal(result, "cached-image");
  assert.equal(attempt, 2);
  assert.deepEqual(timeouts, [75_000, 30_000]);
});

test("Pollinations timeout replay does not retry non-timeout provider errors", async () => {
  let attempts = 0;
  await assert.rejects(
    requestPollinationsImageWithTimeoutReplay(async () => {
      attempts += 1;
      const error = new Error("bad request") as Error & { code: string; isAxiosError: boolean };
      error.code = "ERR_BAD_REQUEST";
      error.isAxiosError = true;
      throw error;
    }, 75_000, 30_000),
    /bad request/,
  );
  assert.equal(attempts, 1);
});

test("storyboard generation stops after the first failed frame", async () => {
  const requestedFrames: number[] = [];
  const results = await generateStoryboardFramesSequentially(
    ["opening", "middle", "closing"],
    async (scene, index) => {
      requestedFrames.push(index);
      if (scene === "middle") throw new Error("provider timeout");
      return `frame:${scene}`;
    },
  );

  assert.deepEqual(requestedFrames, [0, 1]);
  assert.deepEqual(
    results.map((result) => result.status),
    ["fulfilled", "rejected"],
  );
  assert.equal(results[0].sceneIndex, 0);
  assert.equal(results[1].sceneIndex, 1);
});

test("ai-creative.copy task registry allows display paths and carousel card copy fields", () => {
  const definition = getAiTaskDefinition("ai-creative.copy");
  for (const field of [
    "displayPath1",
    "displayPath2",
    "cardHeadlines",
    "cardDescriptions",
    "cardCallToActions",
  ]) {
    assert.ok(
      definition.allowedOutputFields.includes(field),
      `Missing ${field} in allowedOutputFields`,
    );
  }
  assert.equal(definition.strictResponseFormat?.type, "json_schema");
  if (definition.strictResponseFormat?.type === "json_schema") {
    const props = definition.strictResponseFormat.json_schema.schema.properties as Record<string, unknown>;
    for (const field of [
      "displayPath1",
      "displayPath2",
      "cardHeadlines",
      "cardDescriptions",
      "cardCallToActions",
    ]) {
      assert.ok(field in props, `Missing ${field} in strictResponseFormat properties`);
    }
  }
});

test("getGeneratedCopyLimits enforces registered provider limits per format", () => {
  const baseBrief = {
    prompt: "Promote handmade ceramic mugs for morning coffee lovers.",
    copyOptionCount: 15 as const,
  };

  const searchLimits = getGeneratedCopyLimits(
    baseBrief,
    {
      capabilityId: "google-search-responsive-search",
      platform: "googleAds",
      campaignType: "SEARCH",
      adFormat: "RESPONSIVE_SEARCH",
    },
    "SEARCH",
  );
  assert.equal(searchLimits.headlines, 15);
  assert.equal(searchLimits.descriptions, 4);
  assert.equal(searchLimits.headlineMaxCharacters, 30);
  assert.equal(searchLimits.descriptionMaxCharacters, 90);

  const demandGenLimits = getGeneratedCopyLimits(
    baseBrief,
    {
      capabilityId: "google-demand-gen-single-image",
      platform: "googleAds",
      campaignType: "DEMAND_GEN",
      adFormat: "SINGLE_IMAGE",
    },
    "DEMAND_GEN",
  );
  assert.equal(demandGenLimits.headlines, 5);
  assert.equal(demandGenLimits.headlineMaxCharacters, 40);

  const metaSingleLimits = getGeneratedCopyLimits(
    baseBrief,
    {
      capabilityId: "meta-single-image",
      platform: "metaAds",
      campaignType: "OBJECTIVE_BASED",
      adFormat: "SINGLE_IMAGE",
    },
    "SEARCH",
  );
  assert.equal(metaSingleLimits.primaryTexts, 5);
  assert.equal(metaSingleLimits.headlines, 5);
  assert.equal(metaSingleLimits.descriptions, 5);
  assert.equal(metaSingleLimits.headlineMaxCharacters, 40);
  assert.equal(metaSingleLimits.descriptionMaxCharacters, 30);

  const metaCarouselLimits = getGeneratedCopyLimits(
    {
      ...baseBrief,
      assetRequests: [
        {
          capabilityId: "meta-carousel",
          requirementId: "meta-carousel-card-images",
          requestedCount: 4,
          mediaType: "IMAGE",
          aspectRatio: "1:1",
        },
      ],
    },
    {
      capabilityId: "meta-carousel",
      platform: "metaAds",
      campaignType: "OBJECTIVE_BASED",
      adFormat: "CAROUSEL",
    },
    "SEARCH",
  );
  assert.equal(metaCarouselLimits.headlines, 0);
  assert.equal(metaCarouselLimits.descriptions, 0);
  assert.equal(metaCarouselLimits.cardHeadlines, 4);
  assert.equal(metaCarouselLimits.cardDescriptions, 4);
  assert.equal(metaCarouselLimits.cardCallToActions, 4);
  assert.equal(metaCarouselLimits.cardHeadlineMaxCharacters, 40);
  assert.equal(metaCarouselLimits.cardDescriptionMaxCharacters, 30);
});

test("normalizeGeneratedCopy sanitizes display paths and caps character lengths", () => {
  const limits = getGeneratedCopyLimits(
    { prompt: "Promote handmade ceramic mugs for morning coffee lovers." },
    {
      capabilityId: "google-search-responsive-search",
      platform: "googleAds",
      campaignType: "SEARCH",
      adFormat: "RESPONSIVE_SEARCH",
    },
    "SEARCH",
  );

  const normalized = normalizeGeneratedCopy(
    {
      headlines: [
        "Handcrafted Ceramic Mugs Daily",
        "This headline is much longer than thirty characters and must fit",
      ],
      descriptions: [
        "Explore wheel-thrown stoneware mugs crafted in small batches for daily coffee.",
        "Another description that exceeds ninety characters when describing our small-batch stoneware coffee collection.",
      ],
      displayPath1: "https://example.com/ceramic/mugs",
      displayPath2: "/coffee-cups-extra-long/",
      callToAction: "SHOP_NOW",
    },
    true,
    limits,
  );

  assert.ok(normalized.headlines.every((h) => h.length <= 30));
  assert.ok(normalized.descriptions.every((d) => d.length <= 90));
  assert.ok(normalized.displayPath1 && normalized.displayPath1.length <= 15);
  assert.ok(!normalized.displayPath1.includes("/"));
  assert.ok(!normalized.displayPath2 || (!normalized.displayPath2.includes("/") && normalized.displayPath2.length <= 15));
});

test("validateCreativeRequest enforces business name for PMax AI logo concepts and media mode rules", () => {
  assert.throws(
    () =>
      validateCreativeRequest({
        prompt: "Create Performance Max creative assets for stoneware mugs.",
        platforms: ["googleAds"],
        campaignType: "PERFORMANCE_MAX",
        creativeKind: "IMAGE",
        creativeTargets: [
          {
            capabilityId: "google-performance-max-asset-group",
            platform: "googleAds",
            campaignType: "PERFORMANCE_MAX",
            adFormat: "ASSET_GROUP",
          },
        ],
        assetRequests: [
          {
            capabilityId: "google-performance-max-asset-group",
            requirementId: "google-pmax-landscape-images",
            requestedCount: 1,
            mediaType: "IMAGE",
            aspectRatio: "1.91:1",
          },
          {
            capabilityId: "google-performance-max-asset-group",
            requirementId: "google-pmax-square-images",
            requestedCount: 1,
            mediaType: "IMAGE",
            aspectRatio: "1:1",
          },
          {
            capabilityId: "google-performance-max-asset-group",
            requirementId: "google-pmax-square-logo",
            requestedCount: 1,
            mediaType: "IMAGE",
            aspectRatio: "1:1",
          },
        ],
      }),
    /Supply a business name before generating an AI logo concept/,
  );

  assert.throws(
    () =>
      validateCreativeRequest({
        prompt: "Create Meta carousel creative assets for stoneware mugs.",
        platforms: ["metaAds"],
        creativeKind: "IMAGE",
        creativeTargets: [
          {
            capabilityId: "meta-carousel",
            platform: "metaAds",
            campaignType: "OBJECTIVE_BASED",
            adFormat: "CAROUSEL",
          },
        ],
        assetRequests: [
          {
            capabilityId: "meta-carousel",
            requirementId: "meta-carousel-card-images",
            requestedCount: 3,
            mediaType: "IMAGE",
            aspectRatio: "16:9",
          },
        ],
      }),
    /does not support aspect ratio 16:9/,
  );
});

test("Meta video and carousel registry fields preserve provider-owned requirements", () => {
  const metaVideo = findCreativeCapability("meta-single-video");
  assert.ok(metaVideo);
  assert.equal(metaVideo.status, "PARTIAL");
  assert.ok(metaVideo.limitations.some((item) => item.includes("/advideos")));
  assert.equal(
    metaVideo.textFields.some((field) => field.id === "thumbnail" && field.source === "AI_GENERATED"),
    false,
  );

  const metaCarousel = findCreativeCapability("meta-carousel");
  assert.ok(metaCarousel);
  const fields = new Map(metaCarousel.textFields.map((field) => [field.id, field]));
  assert.equal(fields.get("card_destination_urls")?.source, "USER_SUPPLIED");
  assert.equal(fields.get("card_destination_urls")?.required, true);
  assert.equal(fields.get("card_destination_urls")?.minCount, 2);
  assert.equal(fields.get("card_destination_urls")?.maxCount, 10);
  assert.equal(fields.get("destination_url")?.source, "USER_SUPPLIED");
  assert.equal(fields.get("destination_url")?.required, true);
});

test("media-only generation accepts a selected Meta single-video campaign asset", () => {
  const request = validateCreativeRequest({
    prompt: "Create a silent motion storyboard for the supplied product.",
    creativeKind: "VIDEO",
    mediaOnly: true,
    numberOfVariations: 1,
    platforms: ["metaAds"],
    creativeTargets: [
      {
        capabilityId: "meta-single-video",
        platform: "metaAds",
        campaignType: "OBJECTIVE_BASED",
        adFormat: "SINGLE_VIDEO",
      },
    ],
    assetRequests: [
      {
        capabilityId: "meta-single-video",
        requirementId: "meta-single-video-asset",
        requestedCount: 1,
        mediaType: "VIDEO",
        aspectRatio: "1:1",
      },
    ],
  });

  assert.equal(request.mediaOnly, true);
  assert.deepEqual(request.platforms, ["metaAds"]);
  assert.equal(request.creativeTargets.length, 1);
  assert.equal(request.creativeTargets[0]?.capabilityId, "meta-single-video");
  assert.equal(request.assetRequests[0]?.requirementId, "meta-single-video-asset");
  assert.equal(request.assetRequests[0]?.mediaType, "VIDEO");
});

test("media-only campaign targets reject image requirements", () => {
  assert.throws(
    () =>
      validateCreativeRequest({
        prompt: "Create a media-only draft for the advertiser.",
        creativeKind: "IMAGE",
        mediaOnly: true,
        numberOfVariations: 1,
        platforms: ["metaAds"],
        creativeTargets: [
          {
            capabilityId: "meta-single-image",
            platform: "metaAds",
            campaignType: "OBJECTIVE_BASED",
            adFormat: "SINGLE_IMAGE",
          },
        ],
        assetRequests: [
          {
            capabilityId: "meta-single-image",
            requirementId: "meta-single-primary-image",
            requestedCount: 1,
            mediaType: "IMAGE",
            aspectRatio: "1:1",
          },
        ],
      }),
    /Media-only campaign-targeted generation supports VIDEO assets only/,
  );
});
