import assert from "node:assert/strict";
import test from "node:test";

import {
  buildOnboardingCreativePrompt,
  parseOnboardingCreativeImageDataUrl,
  resolveOnboardingPerformanceMaxImagePlan,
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

test("plans five Performance Max images across landscape and square requirements", () => {
  const landscapePrimary = resolveOnboardingPerformanceMaxImagePlan("1.91:1");
  assert.equal(landscapePrimary.length, 5);
  assert.deepEqual(
    landscapePrimary.reduce((counts, image) => {
      counts[image.role] += 1;
      return counts;
    }, { LANDSCAPE: 0, SQUARE: 0 }),
    { LANDSCAPE: 2, SQUARE: 3 },
  );
  assert.equal(landscapePrimary.filter((image) => image.isPrimary).length, 1);

  const squarePrimary = resolveOnboardingPerformanceMaxImagePlan("1:1");
  assert.equal(squarePrimary.length, 5);
  assert.deepEqual(
    squarePrimary.reduce((counts, image) => {
      counts[image.role] += 1;
      return counts;
    }, { LANDSCAPE: 0, SQUARE: 0 }),
    { LANDSCAPE: 3, SQUARE: 2 },
  );
  assert.equal(squarePrimary.filter((image) => image.isPrimary).length, 1);
  assert.throws(() => resolveOnboardingPerformanceMaxImagePlan("4:5"));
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
  assert.match(prompt, /exactly one/);
  assert.match(prompt, /Handmade soaps/);
  assert.match(prompt, /Do not invent prices/);
});
