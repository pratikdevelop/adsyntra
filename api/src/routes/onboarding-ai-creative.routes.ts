import { Router, type Request, type Response } from "express";
import { Types } from "mongoose";
import { getAuth } from "@clerk/express";
import { createPerUserAiLimiter } from "../utils/ai-usage-limits.js";
import { imageSize } from "image-size";

import BusinessProfileModel from "../models/business-profile.model.js";
import OnboardingRunModel from "../models/onboarding-run.model.js";
import {
  createUploadedAsset,
  deleteAsset,
} from "../services/asset-library.service.js";
import {
  generateCreativeVariations,
  generateOnboardingCampaignAssets,
} from "../services/ai-creative.service.js";
import {
  buildOnboardingCreativePrompt,
  parseOnboardingCreativeImageDataUrl,
  resolveOnboardingCreativeAssetPlan,
  resolveOnboardingCreativeAspectRatio,
  resolveOnboardingCreativeCampaignType,
  resolveOnboardingCreativePlatforms,
} from "../ai-campaign-setup/ai-campaign-creative.js";
import type { OnboardingCreativePlatform } from "../ai-campaign-setup/ai-campaign-creative.js";
import type {
  CreativeAssetGenerationRequest,
  CreativeGenerationTarget,
  GeneratedMedia,
  GeneratedVariation,
  GoogleDemandGenFormat,
} from "../types/ai-creative.types.js";
import { getGroqRetryDelaySeconds } from "../services/groq-rate-limit.js";
import { AiModelError } from "../ai/ai-model.adapter.js";
import {
  AI_ONBOARDING_CREATIVE_GENERATION_LEASE_MS,
  canRecoverOnboardingCreativeGeneration,
  isOnboardingCreativeGenerationLeaseExpired,
} from "../ai-campaign-setup/onboarding-creative-generation.js";

const router = Router();
const aiCreativeLimiter = createPerUserAiLimiter({
  limit: 4,
  message: "Too many AI creative generation requests. Please wait before retrying.",
});

function getAuthenticatedUserId(req: Request): string | null {
  const auth = getAuth(req);
  return auth.isAuthenticated && auth.userId ? auth.userId : null;
}

function sendError(res: Response, status: number, message: string, code?: string) {
  return res.status(status).json({
    success: false,
    ...(code ? { code } : {}),
    message,
  });
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function nonEmptyString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function getCreativeDescription(
  variation: GeneratedVariation,
  blueprint: Record<string, unknown>,
): string {
  const googleDescription = variation.googlePack?.descriptions?.[0];
  const metaDescription = variation.metaPack?.descriptions?.[0];
  const messaging = asRecord(blueprint.messaging);
  const blueprintDescription = Array.isArray(messaging.descriptions)
    ? messaging.descriptions.find((item): item is string => typeof item === "string" && item.trim().length > 0)
    : undefined;

  return nonEmptyString(
    googleDescription || metaDescription || blueprintDescription,
    "Discover more about this product or service.",
  ).slice(0, 300);
}

interface SavedOnboardingImageAsset {
  id: string;
  contentUrl: string | null;
  mimeType: string;
  width: number;
  height: number;
  aspectRatio: string;
  extension: "jpg" | "png";
}

async function saveOnboardingImageAsset(input: {
  ownerUserId: string;
  name: string;
  fileName: string;
  media: GeneratedMedia;
  prompt: string;
  platformTargets: OnboardingCreativePlatform[];
}): Promise<SavedOnboardingImageAsset> {
  if (input.media.isPlaceholder) {
    throw new Error("Image generation is temporarily unavailable.");
  }

  const parsedImage = parseOnboardingCreativeImageDataUrl(input.media.url);
  if (parsedImage.mimeType !== input.media.mimeType) {
    throw new Error("The generated image could not be validated. Please retry.");
  }
  const dimensions = imageSize(parsedImage.buffer);
  const extension = parsedImage.mimeType === "image/jpeg" ? "jpg" : "png";
  if (
    dimensions.type !== extension ||
    !dimensions.width ||
    !dimensions.height ||
    dimensions.width !== input.media.width ||
    dimensions.height !== input.media.height
  ) {
    throw new Error("The generated image could not be validated. Please retry.");
  }

  const asset = await createUploadedAsset({
    ownerUserId: input.ownerUserId,
    name: input.name.slice(0, 150),
    kind: "IMAGE",
    originalFileName: `${input.fileName}.${extension}`,
    mimeType: parsedImage.mimeType,
    buffer: parsedImage.buffer,
    width: dimensions.width,
    height: dimensions.height,
    aspectRatio: input.media.aspectRatio,
    origin: "AI_STUDIO",
    prompt: input.prompt,
    platformTargets: input.platformTargets,
  });

  return {
    id: asset.id,
    contentUrl: asset.contentUrl,
    mimeType: parsedImage.mimeType,
    width: dimensions.width,
    height: dimensions.height,
    aspectRatio: input.media.aspectRatio,
    extension,
  };
}

function buildCreativeSaveRecord(input: {
  variation: GeneratedVariation;
  asset: { id: string; contentUrl: string | null };
  platforms: OnboardingCreativePlatform[];
  campaignType: string;
  campaignObjective: string | null;
  prompt: string;
  previewAspectRatio: string;
  model: string;
  imageProvider: string;
  blueprint: Record<string, unknown>;
  campaignImageAssets: Array<SavedOnboardingImageAsset & {
    platform: OnboardingCreativePlatform;
    capabilityId: string;
    requirementId: string;
    role: string;
    assetIndex: number;
    targetId?: string;
  }>;
  assetGenerationWarnings: string[];
}) {
  const media = input.variation.media;
  if (!media) throw new Error("The generated creative did not include image media.");
  const metaCarouselAssets = input.campaignImageAssets
    .filter((image) => image.capabilityId === "meta-carousel")
    .sort((left, right) => left.assetIndex - right.assetIndex);

  return {
    id: input.variation.id,
    headline: nonEmptyString(input.variation.headline, "Explore what makes us different.").slice(0, 100),
    primaryText: nonEmptyString(input.variation.primaryText, "Discover more about our products and services.").slice(0, 1_000),
    description: getCreativeDescription(input.variation, input.blueprint),
    callToAction: (() => {
      const value = nonEmptyString(input.variation.callToAction, "LEARN_MORE")
        .toUpperCase()
        .replace(/\s+/g, "_");
      return ["SHOP_NOW", "LEARN_MORE", "SIGN_UP", "CONTACT_US", "DOWNLOAD"].includes(value)
        ? value
        : "LEARN_MORE";
    })(),
    imageAssetId: input.asset.id,
    imageContentUrl: input.asset.contentUrl || `/api/assets/${input.asset.id}/content`,
    imageMimeType: media.mimeType,
    imageWidth: media.width,
    imageHeight: media.height,
    imageAspectRatio: input.previewAspectRatio,
    ...(input.campaignImageAssets.length > 0
      ? {
          campaignImageAssets: input.campaignImageAssets.map((image) => ({
            assetId: image.id,
            imageContentUrl: image.contentUrl || `/api/assets/${image.id}/content`,
            imageMimeType: image.mimeType,
            imageWidth: image.width,
            imageHeight: image.height,
            imageAspectRatio: image.aspectRatio,
            platform: image.platform,
            capabilityId: image.capabilityId,
            requirementId: image.requirementId,
            role: image.role,
            assetIndex: image.assetIndex,
            ...(image.targetId ? { targetId: image.targetId } : {}),
          })),
        }
      : {}),
    ...(input.campaignImageAssets.some((image) => image.platform === "googleAds")
      ? {
          googleImageAssets: input.campaignImageAssets
            .filter((image) => image.platform === "googleAds" && ["LANDSCAPE_IMAGE", "SQUARE_IMAGE"].includes(image.role))
            .map((image) => ({
              assetId: image.id,
              imageContentUrl: image.contentUrl || `/api/assets/${image.id}/content`,
              imageMimeType: image.mimeType,
              imageWidth: image.width,
              imageHeight: image.height,
              imageAspectRatio: image.aspectRatio,
              role: image.role === "LANDSCAPE_IMAGE" ? "LANDSCAPE" as const : "SQUARE" as const,
            })),
        }
      : {}),
    assetGenerationWarnings: input.assetGenerationWarnings,
    platforms: input.platforms,
    previewPlatform: input.platforms.includes("metaAds") ? "metaAds" : "googleAds",
    campaignType: input.campaignType,
    campaignObjective: input.campaignObjective,
    prompt: input.prompt,
    model: input.model,
    imageProvider: input.imageProvider,
    googlePack: input.variation.googlePack
      ? {
          ...input.variation.googlePack,
          imageUrl: undefined,
          imageUrls: [],
          logoUrls: [],
          squareLogoUrls: [],
          landscapeLogoUrls: [],
        }
      : null,
    metaPack: input.variation.metaPack
      ? {
          ...input.variation.metaPack,
          ...(metaCarouselAssets.length > 0
            ? {
                format: "CAROUSEL" as const,
                carouselCards: metaCarouselAssets.map((image, index) => ({
                  id: image.id,
                  headline: input.variation.metaPack?.headlines[index] ?? input.variation.headline,
                  description: input.variation.metaPack?.descriptions[index] ?? getCreativeDescription(input.variation, input.blueprint),
                  imageUrl: image.contentUrl || `/api/assets/${image.id}/content`,
                  destinationUrl: input.variation.metaPack?.destinationUrl,
                })),
              }
            : {}),
          mediaUrl: undefined,
          thumbnailUrl: undefined,
          ...(metaCarouselAssets.length > 0 ? {} : { carouselCards: [] }),
        }
      : null,
    generatedAt: input.variation.generatedAt || new Date().toISOString(),
    status: "DRAFT" as const,
    approvedAt: null as string | null,
  };
}

/* Generate and persist exactly one onboarding creative. */
router.post("/runs/:runId/ai-creative", aiCreativeLimiter, async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  const runId = typeof req.params.runId === "string" ? req.params.runId : "";
  if (!runId || !Types.ObjectId.isValid(runId)) return sendError(res, 400, "Invalid onboarding run ID.");

  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
  if (Object.keys(body).length > 0) {
    return sendError(res, 400, "AI creative generation does not accept edits or regeneration options.");
  }
  const requestId = new Types.ObjectId().toString();
  const startedAt = new Date();
  let generationClaimed = false;
  const createdAssetIds: string[] = [];

  try {
    const run = await OnboardingRunModel.findOne({
      _id: runId,
      clerkUserId,
      mode: "beginner",
    }).exec();
    if (!run) return sendError(res, 404, "Beginner onboarding run not found.");

    const currentDraft = asRecord(run.aiCampaignDraft);
    const existingCreative = asRecord(currentDraft.aiCreative);
    if (Object.keys(existingCreative).length > 0) {
      return res.status(200).json({
        success: true,
        draft: run.aiCampaignDraft,
        creative: existingCreative,
        reused: true,
      });
    }

    const generationState = asRecord(currentDraft.creativeGeneration);
    const retryDelaySeconds = getGroqRetryDelaySeconds(
      generationState.lastError,
      generationState.completedAt,
    );
    const generationLeaseExpired = isOnboardingCreativeGenerationLeaseExpired({
      status: typeof generationState.status === "string" ? generationState.status : null,
      startedAt: generationState.startedAt instanceof Date || typeof generationState.startedAt === "string"
        ? generationState.startedAt
        : null,
    });
    if (generationState.status === "FAILED" && retryDelaySeconds === null) {
      return sendError(res, 409, "AI creative generation failed previously. Retry the creative from this draft to create a new preview.");
    }
    if (generationState.status === "FAILED" && retryDelaySeconds !== null && retryDelaySeconds > 0) {
      res.setHeader("Retry-After", String(retryDelaySeconds));
      return sendError(
        res,
        429,
        `AI generation is temporarily rate-limited. Retry in approximately ${retryDelaySeconds} seconds.`,
        "AI_PROVIDER_RATE_LIMITED",
      );
    }
    if (generationState.status === "GENERATING" && !generationLeaseExpired) {
      return sendError(res, 409, "The single AI creative is still being generated.");
    }

    const canRecoverLegacyGeneration = canRecoverOnboardingCreativeGeneration({
      status: typeof generationState.status === "string" ? generationState.status : null,
      startedAt: generationState.startedAt instanceof Date || typeof generationState.startedAt === "string"
        ? generationState.startedAt
        : null,
    });
    if (
      generationState.status === "SUCCEEDED" &&
      !canRecoverLegacyGeneration
    ) {
      return sendError(res, 409, "The saved creative preview is not available. Reload the draft before retrying.");
    }

    if (!currentDraft.blueprint) {
      return sendError(res, 409, "Generate the AI campaign strategy before creating its ad creative.");
    }

    const profile = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
    if (!profile) return sendError(res, 409, "Save your Business Profile before generating an AI creative.");

    const claimedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: runId,
        clerkUserId,
        mode: "beginner",
        "aiCampaignDraft": { $exists: true, $ne: null },
        $or: [
          { "aiCampaignDraft.creativeGeneration.status": { $exists: false } },
          // A prior process may have generated the asset but failed before it
          // could persist aiCreative into the onboarding draft.
          { "aiCampaignDraft.creativeGeneration.status": "SUCCEEDED" },
          // Recover an abandoned generation lease, but never pre-empt a fresh
          // request still working on the same onboarding run.
          {
            "aiCampaignDraft.creativeGeneration.status": "GENERATING",
            $or: [
              { "aiCampaignDraft.creativeGeneration.startedAt": { $exists: false } },
              { "aiCampaignDraft.creativeGeneration.startedAt": null },
              {
                "aiCampaignDraft.creativeGeneration.startedAt": {
                  $lte: new Date(startedAt.getTime() - AI_ONBOARDING_CREATIVE_GENERATION_LEASE_MS),
                },
              },
            ],
          },
          {
            "aiCampaignDraft.creativeGeneration.status": "FAILED",
            "aiCampaignDraft.creativeGeneration.lastError": {
              $regex: "AI_PROVIDER_RATE_LIMITED|Groq copy generation failed",
            },
          },
        ],
      },
      {
        $set: {
          "aiCampaignDraft.creativeGeneration": {
            status: "GENERATING",
            requestId,
            startedAt,
            completedAt: null,
            lastError: null,
          },
        },
      },
      { new: true, runValidators: true },
    ).exec();

    if (!claimedRun) {
      const latestRun = await OnboardingRunModel.findOne({
        _id: runId,
        clerkUserId,
      }).lean().exec();
      const latestDraft = asRecord(latestRun?.aiCampaignDraft);
      const latestCreative = asRecord(latestDraft.aiCreative);
      if (Object.keys(latestCreative).length > 0) {
        return res.status(200).json({
          success: true,
          draft: latestRun?.aiCampaignDraft,
          creative: latestCreative,
          reused: true,
        });
      }
      return sendError(
        res,
        409,
        "The single AI creative has already been started for this campaign draft.",
        "AI_CAMPAIGN_CREATIVE_GENERATION_IN_PROGRESS",
      );
    }
    generationClaimed = true;

    const savedDraft = asRecord(claimedRun.aiCampaignDraft);
    const blueprint = asRecord(savedDraft.blueprint);
    const platforms = resolveOnboardingCreativePlatforms(
      claimedRun.selectedProviders,
      savedDraft,
    );
    if (platforms.length === 0) {
      throw Object.assign(new Error("Select or confirm a supported advertising platform before generating the ad creative."), { statusCode: 409 });
    }

    const campaignType = resolveOnboardingCreativeCampaignType(savedDraft, platforms);
    const aspectRatio = resolveOnboardingCreativeAspectRatio(platforms, campaignType);
    const providerDrafts = asRecord(savedDraft.providerDrafts);
    const providerDraftRecords = asRecord(providerDrafts.providers);
    const googleProviderDraft = asRecord(providerDraftRecords.googleAds);
    const metaProviderDraft = asRecord(providerDraftRecords.metaAds);
    const firstMetaAd = Array.isArray(metaProviderDraft.ads)
      ? asRecord(metaProviderDraft.ads[0])
      : {};
    const firstMetaCreative = asRecord(firstMetaAd.creative);
    const campaignObjective = nonEmptyString(metaProviderDraft.objective ?? metaProviderDraft.campaignObjective) || null;
    const providerRecommendations = asRecord(blueprint.providerRecommendations);
    const googleRecommendation = asRecord(providerRecommendations.googleAds);
    const metaRecommendation = asRecord(providerRecommendations.metaAds);
    const googleCreativeApproach = nonEmptyString(
      googleProviderDraft.creativeApproach ?? googleRecommendation.creativeApproach,
    );
    const metaCreativeApproach = nonEmptyString(
      firstMetaCreative.format ?? metaProviderDraft.creativeApproach ?? metaRecommendation.creativeApproach,
    );
    const demandGenFormat: GoogleDemandGenFormat =
      /carousel/i.test(googleCreativeApproach) ? "CAROUSEL"
        : /video/i.test(googleCreativeApproach) ? "VIDEO_RESPONSIVE"
          : "MULTI_ASSET";
    const marketing = asRecord(profile.marketingContext);
    const strategy = asRecord(blueprint.strategy);
    const messaging = asRecord(blueprint.messaging);
    const businessContext = asRecord(blueprint.businessProfile);
    const offerings = Array.isArray(businessContext.offerings) ? businessContext.offerings : [];
    const audiences = Array.isArray(strategy.audiences) ? strategy.audiences : [];
    const differentiators = Array.isArray(businessContext.differentiators)
      ? businessContext.differentiators
      : [];
    const productOrService = nonEmptyString(marketing.productOrService) ||
      nonEmptyString(asRecord(offerings[0]).name);
    const targetCustomer = nonEmptyString(marketing.targetCustomer) ||
      nonEmptyString(asRecord(audiences[0]).description);
    const differentiator = nonEmptyString(marketing.differentiator) ||
      nonEmptyString(differentiators[0]);
    const prompt = buildOnboardingCreativePrompt({
      businessName: profile.businessName,
      industry: profile.industry?.label ?? profile.industry?.code ?? null,
      businessDescription: profile.description ?? null,
      productOrService: productOrService || undefined,
      targetCustomer: targetCustomer || undefined,
      differentiator: differentiator || undefined,
      campaignGoal: nonEmptyString(strategy.primaryGoal, "Not specified"),
      campaignSummary: nonEmptyString(strategy.summary),
      tone: nonEmptyString(messaging.tone),
    });

    const generated = await generateCreativeVariations(clerkUserId, {
      prompt,
      creativeKind: "IMAGE",
      creativeStyle: nonEmptyString(messaging.tone, "Modern, polished, brand-led advertising"),
      aspectRatio,
      googleAspectRatio: aspectRatio,
      campaignType,
      demandGenFormat,
      platforms,
      numberOfVariations: 1,
      brandContext: {
        businessName: profile.businessName,
        ...(profile.websiteUrl ? { websiteUrl: profile.websiteUrl } : {}),
        ...(typeof marketing.productOrService === "string"
          ? { productHint: marketing.productOrService.slice(0, 250) }
          : {}),
      },
      textOnly: false,
    });

    if (generated.variations.length !== 1) {
      throw new Error("AI creative generation did not return exactly one complete creative. Please retry.");
    }
    const variation = generated.variations[0];
    if (!variation?.media || variation.media.isPlaceholder) {
      throw new Error("Image generation is temporarily unavailable.");
    }

    const asset = await saveOnboardingImageAsset({
      ownerUserId: clerkUserId,
      name: `${profile.businessName} — AI campaign creative`,
      fileName: `adsyntra-ai-creative-${variation.id}`,
      media: variation.media,
      prompt,
      platformTargets: platforms,
    });
    createdAssetIds.push(asset.id);

    const assetPlan = resolveOnboardingCreativeAssetPlan({
      platforms,
      googleCampaignType: campaignType,
      googleCreativeApproach,
      googleObjective: nonEmptyString(googleRecommendation.objective) || undefined,
      metaCreativeApproach,
      metaObjective: nonEmptyString(metaProviderDraft.objective ?? metaRecommendation.objective) || undefined,
    });
    const creativeTargets: CreativeGenerationTarget[] = [
      ...new Map(assetPlan.map((item) => {
        const key = `${item.capabilityId}:${item.targetId ?? ""}`;
        return [key, {
          capabilityId: item.capabilityId,
          ...(item.targetId ? { targetId: item.targetId } : {}),
          platform: item.platform,
          campaignType: item.campaignType,
          ...(item.providerObjective ? { providerObjective: item.providerObjective } : {}),
          adFormat: item.adFormat,
        } satisfies CreativeGenerationTarget] as const;
      })).values(),
    ];
    const assetRequests: CreativeAssetGenerationRequest[] = assetPlan.map((item) => ({
      capabilityId: item.capabilityId,
      ...(item.targetId ? { targetId: item.targetId } : {}),
      requirementId: item.requirementId,
      requestedCount: item.requestedCount,
      mediaType: "IMAGE",
      aspectRatio: item.aspectRatio,
    }));
    const campaignImageAssets: Array<SavedOnboardingImageAsset & {
      platform: OnboardingCreativePlatform;
      capabilityId: string;
      requirementId: string;
      role: string;
      assetIndex: number;
      targetId?: string;
    }> = [];
    if (assetRequests.length > 0) {
      const generatedAssets = await generateOnboardingCampaignAssets({
        prompt,
        productHint: productOrService || undefined,
        businessName: profile.businessName,
        style: nonEmptyString(messaging.tone, "Modern, polished, brand-led advertising"),
        platforms,
        campaignType,
        creativeTargets,
        assetRequests,
      });
      if (
        generatedAssets.failedAssetCount > 0 ||
        generatedAssets.generatedAssetCount !== generatedAssets.requestedAssetCount
      ) {
        throw new Error(
          `Could not generate the complete ${campaignType} image set (${generatedAssets.generatedAssetCount}/${generatedAssets.requestedAssetCount} images). Please retry.`,
        );
      }

      for (const generatedAsset of generatedAssets.generatedAssets) {
        const plannedAsset = assetPlan.find((item) =>
          item.capabilityId === generatedAsset.capabilityId &&
          item.targetId === generatedAsset.targetId &&
          item.requirementId === generatedAsset.requirementId,
        );
        if (!plannedAsset) {
          throw new Error("A generated image did not match the campaign requirements. Please retry.");
        }
        const savedImage = await saveOnboardingImageAsset({
          ownerUserId: clerkUserId,
          name: generatedAsset.name,
          fileName: `adsyntra-${plannedAsset.platform}-${variation.id}-${generatedAsset.requirementId}-${generatedAsset.assetIndex}`,
          media: generatedAsset.media,
          prompt: generatedAsset.prompt,
          platformTargets: [plannedAsset.platform],
        });
        createdAssetIds.push(savedImage.id);
        campaignImageAssets.push({
          ...savedImage,
          platform: plannedAsset.platform,
          capabilityId: generatedAsset.capabilityId,
          requirementId: generatedAsset.requirementId,
          role: generatedAsset.role,
          assetIndex: generatedAsset.assetIndex,
          ...(generatedAsset.targetId ? { targetId: generatedAsset.targetId } : {}),
        });
      }
    }

    const assetGenerationWarnings: string[] = [];
    if (platforms.includes("googleAds") && campaignType === "PERFORMANCE_MAX") {
      assetGenerationWarnings.push(
        "Google Ads logos and YouTube videos must be selected from authenticated account assets; this image set does not create provider-owned resources.",
      );
    }
    if (platforms.includes("googleAds") && campaignType === "DEMAND_GEN") {
      assetGenerationWarnings.push(
        "Demand Gen business logos and provider-owned asset uploads still need confirmation in the connected Google Ads account; the current onboarding campaign draft does not yet provide a complete Demand Gen create flow.",
      );
      if (demandGenFormat === "VIDEO_RESPONSIVE") {
        assetGenerationWarnings.push(
          "Demand Gen video creatives require a real video asset; the current image generator cannot produce campaign-ready video.",
        );
      }
    }
    if (platforms.includes("metaAds") && /carousel/i.test(metaCreativeApproach)) {
      assetGenerationWarnings.push(
        "The Meta carousel images are saved as ordered review assets. The current guarded onboarding campaign-create flow supports Single Image only.",
      );
    }
    if (platforms.includes("metaAds") && /video|catalog/i.test(metaCreativeApproach)) {
      assetGenerationWarnings.push(
        "This Meta video or catalog format has no complete onboarding media-generation integration; only the standard preview creative was generated.",
      );
    }
    if (platforms.includes("googleAds") && ["APP", "SHOPPING", "HOTEL"].includes(campaignType)) {
      assetGenerationWarnings.push(
        `${campaignType} has no complete provider-specific onboarding asset workflow yet; the generated preview is not a complete campaign asset set.`,
      );
    }

    const creative = buildCreativeSaveRecord({
      variation,
      asset,
      platforms,
      campaignType,
      campaignObjective,
      prompt,
      previewAspectRatio: aspectRatio,
      model: generated.model,
      imageProvider: generated.imageProvider,
      blueprint,
      campaignImageAssets,
      assetGenerationWarnings,
    });

    const completedAt = new Date();
    const nextDraft = {
      ...savedDraft,
      aiCreative: creative,
      creativeGeneration: {
        status: "SUCCEEDED",
        requestId,
        startedAt,
        completedAt,
        lastError: null,
      },
    };
    const savedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: runId,
        clerkUserId,
        "aiCampaignDraft.creativeGeneration.requestId": requestId,
        "aiCampaignDraft.creativeGeneration.status": "GENERATING",
      },
      { $set: { aiCampaignDraft: nextDraft } },
      { new: true, runValidators: true },
    ).exec();

    if (!savedRun) {
      await Promise.all(createdAssetIds.map(async (assetId) => {
        await deleteAsset(clerkUserId, assetId).catch((cleanupError) => {
          console.error("Failed to clean up an unreferenced onboarding creative asset:", cleanupError);
        });
      }));
      createdAssetIds.length = 0;
      return sendError(res, 409, "The campaign draft changed while the creative was generated. Reload the draft and try again.");
    }

    return res.status(200).json({
      success: true,
      draft: savedRun.aiCampaignDraft,
      creative,
      reused: false,
    });
  } catch (error) {
    const statusCode = error && typeof error === "object" && "statusCode" in error
      ? Number((error as { statusCode?: unknown }).statusCode)
      : 0;
    const rawCode = error && typeof error === "object" && "code" in error &&
      typeof (error as { code?: unknown }).code === "string"
      ? (error as { code: string }).code
      : "";
    const retryAfterSeconds = error && typeof error === "object" && "retryAfterSeconds" in error
      ? Number((error as { retryAfterSeconds?: unknown }).retryAfterSeconds)
      : Number.NaN;
    const message = statusCode === 409 && error instanceof Error
      ? error.message
      : statusCode === 429
        ? "AI generation is temporarily rate-limited. Please wait briefly and retry."
        : statusCode === 503
          ? "AI creative generation is temporarily unavailable. Please retry shortly."
          : "Unable to generate the required AI creative assets right now. Please retry.";
    const code = statusCode === 429
      ? "AI_PROVIDER_RATE_LIMITED"
      : rawCode === "AI_MODEL_BUSY"
        ? "AI_MODEL_BUSY"
        : statusCode === 503
          ? "AI_PROVIDER_UNAVAILABLE"
          : statusCode === 409
            ? "AI_CREATIVE_CONFLICT"
            : error instanceof AiModelError
              ? "AI_MODEL_REQUEST_FAILED"
              : "AI_CREATIVE_GENERATION_FAILED";

    await Promise.all(createdAssetIds.map(async (assetId) => {
      await deleteAsset(clerkUserId, assetId).catch((cleanupError) => {
        console.error("Failed to clean up a failed onboarding creative asset:", cleanupError);
      });
    }));

    if (generationClaimed) {
      await OnboardingRunModel.findOneAndUpdate(
        {
          _id: runId,
          clerkUserId,
          "aiCampaignDraft.creativeGeneration.requestId": requestId,
          "aiCampaignDraft.creativeGeneration.status": "GENERATING",
        },
        {
          $set: {
            "aiCampaignDraft.creativeGeneration.status": "FAILED",
            "aiCampaignDraft.creativeGeneration.completedAt": new Date(),
            "aiCampaignDraft.creativeGeneration.lastError": statusCode === 429
              ? `AI_PROVIDER_RATE_LIMITED retry after ${Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : 0}s`
              : message.slice(0, 500),
          },
        },
        { new: true },
      ).exec().catch((stateError) => {
        console.error("Failed to persist AI creative generation failure state:", stateError);
      });
    }

    console.error("Failed to generate onboarding AI creative:", {
      code,
      statusCode: statusCode || 502,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    if (statusCode === 409) return sendError(res, 409, message, code);
    if (statusCode === 429) {
      if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
        res.setHeader("Retry-After", String(Math.ceil(retryAfterSeconds)));
      }
      return sendError(res, 429, message, code);
    }
    if (statusCode === 503) {
      res.setHeader(
        "Retry-After",
        String(Number.isFinite(retryAfterSeconds) ? Math.ceil(retryAfterSeconds) : 2),
      );
      return sendError(res, 503, message, code);
    }
    return sendError(res, statusCode === 409 ? 409 : 502, message, code);
  }
});

export default router;
