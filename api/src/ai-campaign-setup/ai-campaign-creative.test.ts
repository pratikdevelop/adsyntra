import assert from "node:assert/strict";
import test from "node:test";

import {
  buildOnboardingCreativePrompt,
  parseOnboardingCreativeImageDataUrl,
  resolveOnboardingCreativeAssetPlan,
  resolveOnboardingCreativeAspectRatio,
  resolveOnboardingCreativeCampaignType,
  resolveOnboardingCreativePlatforms,
} from "./ai-campaign-creative.js";

test("uses the explicitly selected onboarding providers", () => {
  assert.deepEqual(
    resolveOnboardingCreativePlatforms(["google", "meta"], {
      strategy: { recommendedChannels: [{ provider: "metaAds" }] },
    }),
    ["googleAds", "metaAds"],
  );
});

test("falls back to blueprint recommended channels when no providers were selected", () => {
  assert.deepEqual(
    resolveOnboardingCreativePlatforms([], {
      strategy: { recommendedChannels: [{ provider: "metaAds" }] },
    }),
    ["metaAds"],
  );
});

test("does not invent a platform when none was selected or recommended", () => {
  assert.deepEqual(resolveOnboardingCreativePlatforms([], {}), []);
});

test("uses a supported provider campaign type and a compatible single creative ratio", () => {
  const draft = {
    providerDrafts: { providers: { googleAds: { campaignType: "DISPLAY" } } },
  };
  const platforms = ["googleAds", "metaAds"] as const;
  const campaignType = resolveOnboardingCreativeCampaignType(draft, [...platforms]);
  assert.equal(campaignType, "DISPLAY");
  assert.equal(resolveOnboardingCreativeAspectRatio([...platforms], campaignType), "1:1");
  assert.equal(resolveOnboardingCreativeAspectRatio(["metaAds"], "DISPLAY"), "4:5");
});

test("plans assets for every supported visual campaign format and platform", () => {
  const pmax = resolveOnboardingCreativeAssetPlan({
    platforms: ["googleAds"],
    googleCampaignType: "PERFORMANCE_MAX",
  });
  assert.deepEqual(
    pmax.map(({ role, aspectRatio, requestedCount }) => ({ role, aspectRatio, requestedCount })),
    [
      { role: "LANDSCAPE_IMAGE", aspectRatio: "1.91:1", requestedCount: 2 },
      { role: "SQUARE_IMAGE", aspectRatio: "1:1", requestedCount: 3 },
    ],
  );

  const display = resolveOnboardingCreativeAssetPlan({
    platforms: ["googleAds"],
    googleCampaignType: "DISPLAY",
  });
  assert.deepEqual(display.map((item) => item.aspectRatio), ["1.91:1", "1:1"]);

  const demandGen = resolveOnboardingCreativeAssetPlan({
    platforms: ["googleAds"],
    googleCampaignType: "DEMAND_GEN",
  });
  assert.deepEqual(demandGen.map((item) => item.aspectRatio), ["1.91:1", "1:1", "4:5"]);

  const demandGenCarousel = resolveOnboardingCreativeAssetPlan({
    platforms: ["googleAds"],
    googleCampaignType: "DEMAND_GEN",
    googleCreativeApproach: "CAROUSEL",
  });
  assert.equal(demandGenCarousel[0]?.requestedCount, 5);
  assert.equal(demandGenCarousel[0]?.role, "CAROUSEL_CARD_IMAGE");

  const meta = resolveOnboardingCreativeAssetPlan({
    platforms: ["metaAds"],
    googleCampaignType: "SEARCH",
    metaCreativeApproach: "SINGLE_IMAGE",
  });
  assert.deepEqual(meta.map((item) => item.aspectRatio), ["1:1", "4:5", "1.91:1", "9:16"]);
  assert.equal(new Set(meta.map((item) => item.targetId)).size, 4);

  const metaCarousel = resolveOnboardingCreativeAssetPlan({
    platforms: ["metaAds"],
    googleCampaignType: "SEARCH",
    metaCreativeApproach: "CAROUSEL",
  });
  assert.equal(metaCarousel[0]?.requestedCount, 5);
  assert.equal(metaCarousel[0]?.role, "CAROUSEL_CARD_IMAGE");

  const combined = resolveOnboardingCreativeAssetPlan({
    platforms: ["googleAds", "metaAds"],
    googleCampaignType: "DEMAND_GEN",
    googleCreativeApproach: "MULTI_ASSET",
    metaCreativeApproach: "SINGLE_IMAGE",
  });
  assert.equal(combined.filter((item) => item.platform === "googleAds").length, 3);
  assert.equal(combined.filter((item) => item.platform === "metaAds").length, 4);

  assert.deepEqual(
    resolveOnboardingCreativeAssetPlan({
      platforms: ["metaAds"],
      googleCampaignType: "SEARCH",
      metaCreativeApproach: "SINGLE_VIDEO",
    }),
    [],
  );
  assert.deepEqual(
    resolveOnboardingCreativeAssetPlan({
      platforms: ["googleAds"],
      googleCampaignType: "SEARCH",
    }),
    [],
  );
  assert.deepEqual(
    resolveOnboardingCreativeAssetPlan({
      platforms: ["googleAds"],
      googleCampaignType: "APP",
    }),
    [],
  );
});

test("parses only bounded PNG/JPEG data URLs", () => {
  const valid = "data:image/png;base64," + Buffer.from("image bytes").toString("base64");
  const parsed = parseOnboardingCreativeImageDataUrl(valid);
  assert.equal(parsed.mimeType, "image/png");
  assert.equal(parsed.buffer.toString(), "image bytes");

  assert.throws(() => parseOnboardingCreativeImageDataUrl("https://example.com/image.png"));
  assert.throws(() => parseOnboardingCreativeImageDataUrl("data:image/svg+xml;base64,PHN2Zz4="));
});

test("keeps the generated creative prompt grounded in supplied facts", () => {
  const prompt = buildOnboardingCreativePrompt({
    businessName: "Acme",
    productOrService: "Handmade soaps",
    campaignGoal: "SALES",
  });
  assert.match(prompt, /separately generated ad copy/);
  assert.match(prompt, /Do not render ad copy as text inside generated images/);
  assert.match(prompt, /Handmade soaps/);
  assert.match(prompt, /Do not invent prices/);
});
