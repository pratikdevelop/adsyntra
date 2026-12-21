import {
  GOOGLE_CAMPAIGN_TYPES,
  type CreativeAspectRatio,
  type GoogleDisplayImageRole,
  type GoogleCampaignType,
} from "../types/ai-creative.types.js";

export type OnboardingCreativePlatform = "googleAds" | "metaAds";

export interface OnboardingCreativeImage {
  buffer: Buffer;
  mimeType: "image/png" | "image/jpeg";
}

export interface OnboardingPerformanceMaxImageSpec {
  role: GoogleDisplayImageRole;
  aspectRatio: "1:1" | "1.91:1";
  isPrimary: boolean;
}

export function resolveOnboardingPerformanceMaxImagePlan(
  primaryAspectRatio: CreativeAspectRatio,
): OnboardingPerformanceMaxImageSpec[] {
  if (primaryAspectRatio === "1.91:1") {
    return [
      { role: "LANDSCAPE", aspectRatio: "1.91:1", isPrimary: true },
      { role: "LANDSCAPE", aspectRatio: "1.91:1", isPrimary: false },
      { role: "SQUARE", aspectRatio: "1:1", isPrimary: false },
      { role: "SQUARE", aspectRatio: "1:1", isPrimary: false },
      { role: "SQUARE", aspectRatio: "1:1", isPrimary: false },
    ];
  }
  if (primaryAspectRatio === "1:1") {
    return [
      { role: "SQUARE", aspectRatio: "1:1", isPrimary: true },
      { role: "LANDSCAPE", aspectRatio: "1.91:1", isPrimary: false },
      { role: "LANDSCAPE", aspectRatio: "1.91:1", isPrimary: false },
      { role: "LANDSCAPE", aspectRatio: "1.91:1", isPrimary: false },
      { role: "SQUARE", aspectRatio: "1:1", isPrimary: false },
    ];
  }
  throw new Error(
    `Performance Max onboarding images require a 1:1 or 1.91:1 primary image; received ${primaryAspectRatio}.`,
  );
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
    "Create exactly one polished single-image digital advertisement for the campaign described below.",
    "Generate one image and one matching set of ad copy: one headline, one primary text, one short description, and one relevant call to action.",
    "Make the visual composition appropriate for the selected platform and campaign format. Keep any text inside the image minimal; do not render fake logos or unverifiable claims.",
    "Use only the supplied business facts. Do not invent prices, discounts, guarantees, certifications, testimonials, statistics, product features, or performance claims.",
    details.join("\n"),
  ].join("\n\n").slice(0, 1_950);
}
