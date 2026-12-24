import {
  GOOGLE_CAMPAIGN_TYPES,
  type CreativeAspectRatio,
  type CreativeAssetRole,
  type GoogleCampaignType,
} from "../types/ai-creative.types.js";

export type OnboardingCreativePlatform = "googleAds" | "metaAds";

export interface OnboardingCreativeImage {
  buffer: Buffer;
  mimeType: "image/png" | "image/jpeg";
}

export interface OnboardingCreativeAssetSpec {
  capabilityId: string;
  targetId?: string;
  platform: OnboardingCreativePlatform;
  campaignType: string;
  adFormat: string;
  providerObjective?: string;
  requirementId: string;
  role: CreativeAssetRole;
  aspectRatio: CreativeAspectRatio;
  requestedCount: number;
}

export function resolveOnboardingCreativeAssetPlan(input: {
  platforms: OnboardingCreativePlatform[];
  googleCampaignType: GoogleCampaignType;
  googleCreativeApproach?: string;
  googleObjective?: string;
  metaCreativeApproach?: string;
  metaObjective?: string;
}): OnboardingCreativeAssetSpec[] {
  const plan: OnboardingCreativeAssetSpec[] = [];
  const add = (
    spec: Omit<OnboardingCreativeAssetSpec, "platform" | "providerObjective"> & {
      platform: OnboardingCreativePlatform;
      providerObjective?: string;
    },
  ) => plan.push(spec);

  if (input.platforms.includes("googleAds")) {
    const campaignType = input.googleCampaignType;
    if (campaignType === "DISPLAY") {
      add({
        capabilityId: "google-display-responsive-display",
        platform: "googleAds",
        campaignType,
        adFormat: "RESPONSIVE_DISPLAY",
        providerObjective: input.googleObjective,
        requirementId: "google-display-landscape-images",
        role: "LANDSCAPE_IMAGE",
        aspectRatio: "1.91:1",
        requestedCount: 1,
      });
      add({
        capabilityId: "google-display-responsive-display",
        platform: "googleAds",
        campaignType,
        adFormat: "RESPONSIVE_DISPLAY",
        providerObjective: input.googleObjective,
        requirementId: "google-display-square-images",
        role: "SQUARE_IMAGE",
        aspectRatio: "1:1",
        requestedCount: 1,
      });
    } else if (campaignType === "PERFORMANCE_MAX") {
      const capabilityId = "google-performance-max-asset-group";
      const counts = [
        { requirementId: "google-pmax-landscape-images", role: "LANDSCAPE_IMAGE" as const, aspectRatio: "1.91:1" as const, requestedCount: 2 },
        { requirementId: "google-pmax-square-images", role: "SQUARE_IMAGE" as const, aspectRatio: "1:1" as const, requestedCount: 3 },
      ];
      for (const image of counts) {
        add({
          capabilityId,
          platform: "googleAds",
          campaignType,
          adFormat: "ASSET_GROUP",
          providerObjective: input.googleObjective,
          ...image,
        });
      }
    } else if (campaignType === "DEMAND_GEN") {
      if (/carousel/i.test(input.googleCreativeApproach ?? "")) {
        add({
          capabilityId: "google-demand-gen-carousel",
          platform: "googleAds",
          campaignType,
          adFormat: "CAROUSEL",
          providerObjective: input.googleObjective,
          requirementId: "google-demand-gen-carousel-card-images",
          role: "CAROUSEL_CARD_IMAGE",
          aspectRatio: "1:1",
          requestedCount: 5,
        });
      } else if (!/video|product.feed/i.test(input.googleCreativeApproach ?? "")) {
        const capabilityId = "google-demand-gen-single-image";
        for (const image of [
          { requirementId: "google-demand-gen-landscape-images", role: "LANDSCAPE_IMAGE", aspectRatio: "1.91:1" },
          { requirementId: "google-demand-gen-square-images", role: "SQUARE_IMAGE", aspectRatio: "1:1" },
          { requirementId: "google-demand-gen-portrait-images", role: "PORTRAIT_IMAGE", aspectRatio: "4:5" },
        ] as const) {
          add({
            capabilityId,
            platform: "googleAds",
            campaignType,
            adFormat: "SINGLE_IMAGE",
            providerObjective: input.googleObjective,
            ...image,
            requestedCount: 1,
          });
        }
      }
    }
  }

  if (input.platforms.includes("metaAds")) {
    const objectiveBasedType = "OBJECTIVE_BASED";
    if (/carousel/i.test(input.metaCreativeApproach ?? "")) {
      add({
        capabilityId: "meta-carousel",
        platform: "metaAds",
        campaignType: objectiveBasedType,
        adFormat: "CAROUSEL",
        providerObjective: input.metaObjective,
        requirementId: "meta-carousel-card-images",
        role: "CAROUSEL_CARD_IMAGE",
        aspectRatio: "1:1",
        requestedCount: 5,
      });
    } else if (!/video|catalog/i.test(input.metaCreativeApproach ?? "")) {
      const capabilityId = "meta-single-image";
      for (const ratio of ["1:1", "4:5", "1.91:1", "9:16"] as const) {
        const targetId = `onboarding-meta-single-${ratio.replaceAll(":", "-").replace(".", "-")}`;
        add({
          capabilityId,
          targetId,
          platform: "metaAds",
          campaignType: objectiveBasedType,
          adFormat: "SINGLE_IMAGE",
          providerObjective: input.metaObjective,
          requirementId: "meta-single-primary-image",
          role: "PRIMARY_IMAGE",
          aspectRatio: ratio,
          requestedCount: 1,
        });
      }
    }
  }

  return plan;
}

export const ONBOARDING_CREATIVE_GENERATION_LEASE_MS = 5 * 60 * 1000;

export function resolveOnboardingCreativePlatforms(
  selectedProviders: unknown,
  draft: unknown,
): OnboardingCreativePlatform[] {
  const normalize = (value: unknown): OnboardingCreativePlatform | null => {
    if (value === "google" || value === "googleAds") return "googleAds";
    if (value === "meta" || value === "metaAds") return "metaAds";
    return null;
  };

  const selected = Array.isArray(selectedProviders)
    ? selectedProviders.map(normalize).filter((value): value is OnboardingCreativePlatform => value !== null)
    : [];
  if (selected.length > 0) return [...new Set(selected)];

  if (!draft || typeof draft !== "object" || Array.isArray(draft)) return [];
  const source = draft as Record<string, unknown>;
  const blueprint = source.blueprint && typeof source.blueprint === "object"
    ? source.blueprint as Record<string, unknown>
    : source;
  const strategy = blueprint.strategy && typeof blueprint.strategy === "object"
    ? blueprint.strategy as Record<string, unknown>
    : {};
  const channels = Array.isArray(strategy.recommendedChannels) ? strategy.recommendedChannels : [];
  const recommended = channels.flatMap((channel) => {
    if (!channel || typeof channel !== "object") return [];
    const provider = normalize((channel as Record<string, unknown>).provider);
    return provider ? [provider] : [];
  });
  if (recommended.length > 0) return [...new Set(recommended)];

  const recommendations = blueprint.providerRecommendations && typeof blueprint.providerRecommendations === "object"
    ? blueprint.providerRecommendations as Record<string, unknown>
    : {};
  return (["googleAds", "metaAds"] as const).filter((provider) => {
    const recommendation = recommendations[provider];
    return Boolean(
      recommendation &&
      typeof recommendation === "object" &&
      (recommendation as Record<string, unknown>).recommended === true,
    );
  });
}

export function resolveOnboardingCreativeCampaignType(
  draft: unknown,
  platforms: OnboardingCreativePlatform[],
): GoogleCampaignType {
  if (draft && typeof draft === "object" && !Array.isArray(draft)) {
    const source = draft as Record<string, unknown>;
    const providerDrafts = source.providerDrafts && typeof source.providerDrafts === "object"
      ? source.providerDrafts as Record<string, unknown>
      : {};
    const providers = providerDrafts.providers && typeof providerDrafts.providers === "object"
      ? providerDrafts.providers as Record<string, unknown>
      : {};
    const googleDraft = providers.googleAds && typeof providers.googleAds === "object"
      ? providers.googleAds as Record<string, unknown>
      : {};
    const rawCampaignType = googleDraft.campaignType;
    if (
      typeof rawCampaignType === "string" &&
      GOOGLE_CAMPAIGN_TYPES.includes(rawCampaignType as GoogleCampaignType)
    ) {
      return rawCampaignType as GoogleCampaignType;
    }

    const blueprint = source.blueprint && typeof source.blueprint === "object"
      ? source.blueprint as Record<string, unknown>
      : source;
    const providerRecommendations = blueprint.providerRecommendations &&
      typeof blueprint.providerRecommendations === "object"
      ? blueprint.providerRecommendations as Record<string, unknown>
      : {};
    const googleRecommendation = providerRecommendations.googleAds;
    if (googleRecommendation && typeof googleRecommendation === "object") {
      const candidate = (googleRecommendation as Record<string, unknown>).campaignType;
      if (typeof candidate === "string" && GOOGLE_CAMPAIGN_TYPES.includes(candidate as GoogleCampaignType)) {
        return candidate as GoogleCampaignType;
      }
    }
  }

  return platforms.includes("googleAds") ? "SEARCH" : "DISPLAY";
}

export function resolveOnboardingCreativeAspectRatio(
  platforms: OnboardingCreativePlatform[],
  campaignType: GoogleCampaignType,
): CreativeAspectRatio {
  if (platforms.length === 1 && platforms[0] === "metaAds") return "4:5";
  if (
    platforms.includes("googleAds") &&
    ["DISPLAY", "DEMAND_GEN", "PERFORMANCE_MAX"].includes(campaignType)
  ) {
    return platforms.includes("metaAds") ? "1:1" : "1.91:1";
  }
  return "1:1";
}

export function parseOnboardingCreativeImageDataUrl(value: unknown): OnboardingCreativeImage {
  if (typeof value !== "string") {
    throw new Error("The AI creative did not include a generated image.");
  }

  const match = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=\r\n]+)$/.exec(value);
  if (!match) {
    throw new Error("The generated image is not a supported PNG or JPEG data URL.");
  }

  const rawMimeType = match[1];
  const rawEncoded = match[2];
  if (!rawMimeType || !rawEncoded) {
    throw new Error("The generated image data URL is incomplete.");
  }
  const mimeType = rawMimeType as OnboardingCreativeImage["mimeType"];
  const encoded = rawEncoded.replace(/\s/g, "");
  const buffer = Buffer.from(encoded, "base64");
  if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) {
    throw new Error("The generated image is empty or exceeds the 8 MB asset limit.");
  }

  const normalized = buffer.toString("base64").replace(/=+$/, "");
  if (normalized !== encoded.replace(/=+$/, "")) {
    throw new Error("The generated image payload is not valid base64.");
  }

  return { buffer, mimeType };
}

export function buildOnboardingCreativePrompt(input: {
  businessName: string;
  industry?: string | null;
  businessDescription?: string | null;
  productOrService?: string | null;
  targetCustomer?: string | null;
  differentiator?: string | null;
  campaignGoal?: string | null;
  campaignSummary?: string | null;
  tone?: string | null;
}): string {
  const details = [
    `Business: ${input.businessName}`,
    input.industry ? `Industry: ${input.industry}` : "",
    input.businessDescription ? `Business context: ${input.businessDescription}` : "",
    input.productOrService ? `Product or service: ${input.productOrService}` : "",
    input.targetCustomer ? `Target customer: ${input.targetCustomer}` : "",
    input.differentiator ? `Verified differentiator: ${input.differentiator}` : "",
    input.campaignGoal ? `Campaign goal: ${input.campaignGoal}` : "",
    input.campaignSummary ? `Campaign strategy: ${input.campaignSummary}` : "",
    input.tone ? `Brand tone: ${input.tone}` : "",
  ].filter(Boolean);

  return [
    "Develop a polished digital advertising concept for the campaign described below.",
    "Use the supplied context as the factual source for separately generated ad copy and as visual direction for campaign media. Do not render ad copy as text inside generated images.",
    "Make each visual composition appropriate for its specific platform, placement, and asset requirement. Do not render fake logos or unverifiable claims.",
    "Use only the supplied business facts. Do not invent prices, discounts, guarantees, certifications, testimonials, statistics, product features, or performance claims.",
    details.join("\n"),
  ].join("\n\n").slice(0, 1_950);
}
