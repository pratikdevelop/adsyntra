import { Router, type Request, type Response } from "express";
import { Types } from "mongoose";
import { getAuth } from "@clerk/express";
import { rateLimit } from "express-rate-limit";
import { imageSize } from "image-size";

import BusinessProfileModel from "../models/business-profile.model.js";
import OnboardingRunModel from "../models/onboarding-run.model.js";
import {
  createUploadedAsset,
  deleteAsset,
} from "../services/asset-library.service.js";
import { generateCreativeVariations } from "../services/ai-creative.service.js";
import {
  buildOnboardingCreativePrompt,
  ONBOARDING_CREATIVE_GENERATION_LEASE_MS,
  parseOnboardingCreativeImageDataUrl,
  resolveOnboardingCreativeAspectRatio,
  resolveOnboardingCreativeCampaignType,
  resolveOnboardingCreativePlatforms,
} from "../ai-campaign-setup/ai-campaign-creative.js";
import type { OnboardingCreativePlatform } from "../ai-campaign-setup/ai-campaign-creative.js";
import type { GeneratedVariation } from "../types/ai-creative.types.js";

const router = Router();
const aiCreativeLimiter = rateLimit({
  windowMs: 60_000,
  limit: 4,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many AI creative generation requests. Please wait before retrying.",
  },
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
}) {
  const media = input.variation.media;
  if (!media) throw new Error("The generated creative did not include image media.");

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
          mediaUrl: undefined,
          thumbnailUrl: undefined,
          carouselCards: [],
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
  const unexpected = Object.keys(body).find((key) => key !== "regenerate");
  if (unexpected) return sendError(res, 400, `Unsupported field: ${unexpected}.`);
  if (body.regenerate !== undefined && typeof body.regenerate !== "boolean") {
    return sendError(res, 400, "regenerate must be a boolean.");
  }

  const regenerate = body.regenerate === true;
  const requestId = new Types.ObjectId().toString();
  const startedAt = new Date();
  let generationClaimed = false;
  let createdAssetId: string | null = null;

  try {
    const run = await OnboardingRunModel.findOne({
      _id: runId,
      clerkUserId,
      mode: "beginner",
    }).exec();
    if (!run) return sendError(res, 404, "Beginner onboarding run not found.");

    const currentDraft = asRecord(run.aiCampaignDraft);
    const existingCreative = asRecord(currentDraft.aiCreative);
    if (Object.keys(existingCreative).length > 0 && !regenerate) {
      return res.status(200).json({
        success: true,
        draft: run.aiCampaignDraft,
        creative: existingCreative,
        reused: true,
      });
    }

    if (!currentDraft.blueprint) {
      return sendError(res, 409, "Generate the AI campaign strategy before creating its ad creative.");
    }

    const profile = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
    if (!profile) return sendError(res, 409, "Save your Business Profile before generating an AI creative.");

    const staleBefore = new Date(Date.now() - ONBOARDING_CREATIVE_GENERATION_LEASE_MS);
    const claimedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: runId,
        clerkUserId,
        mode: "beginner",
        "aiCampaignDraft": { $exists: true, $ne: null },
        $or: [
          { "aiCampaignDraft.creativeGeneration.status": { $ne: "GENERATING" } },
          { "aiCampaignDraft.creativeGeneration.startedAt": { $lte: staleBefore } },
          { "aiCampaignDraft.creativeGeneration.startedAt": { $exists: false } },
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
      if (Object.keys(latestCreative).length > 0 && !regenerate) {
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
        "An AI creative is already being generated for this campaign. Wait for it to finish before retrying.",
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
    const metaProviderDraft = asRecord(providerDraftRecords.metaAds);
    const campaignObjective = nonEmptyString(metaProviderDraft.objective ?? metaProviderDraft.campaignObjective) || null;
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
      throw new Error("A real generated image is not available. Configure the image provider before creating this creative.");
    }

    const parsedImage = parseOnboardingCreativeImageDataUrl(variation.media.url);
    if (parsedImage.mimeType !== variation.media.mimeType) {
      throw new Error("The generated image MIME type did not match the creative metadata.");
    }
    const dimensions = imageSize(parsedImage.buffer);
    const expectedType = parsedImage.mimeType === "image/jpeg" ? "jpg" : "png";
    if (
      dimensions.type !== expectedType ||
      !dimensions.width ||
      !dimensions.height ||
      dimensions.width !== variation.media.width ||
      dimensions.height !== variation.media.height
    ) {
      throw new Error("The generated image file did not pass image validation.");
    }

    const asset = await createUploadedAsset({
      ownerUserId: clerkUserId,
      name: `${profile.businessName} — AI campaign creative`.slice(0, 150),
      kind: "IMAGE",
      originalFileName: `adsyntra-ai-creative-${variation.id}.${expectedType}`,
      mimeType: parsedImage.mimeType,
      buffer: parsedImage.buffer,
      width: dimensions.width,
      height: dimensions.height,
      aspectRatio,
      origin: "AI_STUDIO",
      prompt,
      platformTargets: platforms,
    });
    createdAssetId = asset.id;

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
      await deleteAsset(clerkUserId, asset.id).catch((cleanupError) => {
        console.error("Failed to clean up an unreferenced onboarding creative asset:", cleanupError);
      });
      createdAssetId = null;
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
    const message = error instanceof Error ? error.message : "Unable to generate this AI creative right now.";

    if (createdAssetId) {
      await deleteAsset(clerkUserId, createdAssetId).catch((cleanupError) => {
        console.error("Failed to clean up a failed onboarding creative asset:", cleanupError);
      });
    }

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
            "aiCampaignDraft.creativeGeneration.lastError": message.slice(0, 500),
          },
        },
        { new: true },
      ).exec().catch((stateError) => {
        console.error("Failed to persist AI creative generation failure state:", stateError);
      });
    }

    console.error("Failed to generate onboarding AI creative:", error);
    if (statusCode === 409) return sendError(res, 409, message);
    if (/GROQ_API_KEY|POLLINATIONS_API_KEY|IMAGE_PROVIDER/.test(message)) {
      return sendError(res, 503, "AI creative generation is not configured. Check the text and image provider credentials.");
    }
    if (/AI creative generation failed|Pollinations image generation failed|Groq copy generation failed/.test(message)) {
      return sendError(res, 502, message);
    }
    return sendError(res, 502, message || "Unable to generate this AI creative right now.");
  }
});

/* Save advertiser edits or explicitly approve the single generated creative. */
router.patch("/runs/:runId/ai-creative", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  const runId = typeof req.params.runId === "string" ? req.params.runId : "";
  if (!runId || !Types.ObjectId.isValid(runId)) return sendError(res, 400, "Invalid onboarding run ID.");

  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
  const allowed = new Set(["headline", "primaryText", "description", "callToAction", "status"]);
  const unexpected = Object.keys(body).find((key) => !allowed.has(key));
  if (unexpected) return sendError(res, 400, `Unsupported field: ${unexpected}.`);
  if (Object.keys(body).length === 0) return sendError(res, 400, "Provide at least one creative field to update.");

  const textLimits: Record<string, number> = {
    headline: 100,
    primaryText: 1_000,
    description: 300,
    callToAction: 80,
  };
  const edits: Record<string, string> = {};
  for (const [field, limit] of Object.entries(textLimits)) {
    if (body[field] === undefined) continue;
    if (typeof body[field] !== "string" || !body[field].trim() || body[field].trim().length > limit) {
      return sendError(res, 400, `${field} must be a non-empty string of at most ${limit} characters.`);
    }
    edits[field] = (body[field] as string).trim();
  }
  if (body.status !== undefined && body.status !== "DRAFT" && body.status !== "APPROVED") {
    return sendError(res, 400, "status must be DRAFT or APPROVED.");
  }

  try {
    const run = await OnboardingRunModel.findOne({
      _id: runId,
      clerkUserId,
      mode: "beginner",
    }).exec();
    if (!run) return sendError(res, 404, "Beginner onboarding run not found.");

    const savedDraft = asRecord(run.aiCampaignDraft);
    const existingCreative = asRecord(savedDraft.aiCreative);
    if (!existingCreative.imageAssetId) {
      return sendError(res, 409, "Generate the AI creative before editing or approving it.");
    }

    const googlePack = asRecord(existingCreative.googlePack);
    const metaPack = asRecord(existingCreative.metaPack);
    const updateFirst = (value: unknown, replacement: string | undefined): string[] | undefined => {
      if (!Array.isArray(value)) return undefined;
      const values = value.filter((item): item is string => typeof item === "string");
      if (replacement !== undefined) {
        if (values.length === 0) values.push(replacement);
        else values[0] = replacement;
      }
      return values;
    };
    const updatedCreative: Record<string, unknown> = {
      ...existingCreative,
      ...edits,
      ...(Object.keys(googlePack).length > 0 ? {
        googlePack: {
          ...googlePack,
          headlines: updateFirst(googlePack.headlines, edits.headline) ?? [],
          descriptions: updateFirst(googlePack.descriptions, edits.description) ?? [],
        },
      } : {}),
      ...(Object.keys(metaPack).length > 0 ? {
        metaPack: {
          ...metaPack,
          primaryTexts: updateFirst(metaPack.primaryTexts, edits.primaryText) ?? [],
          headlines: updateFirst(metaPack.headlines, edits.headline) ?? [],
          descriptions: updateFirst(metaPack.descriptions, edits.description) ?? [],
          callToAction: edits.callToAction ?? metaPack.callToAction,
          callToActionType: edits.callToAction ?? metaPack.callToActionType,
        },
      } : {}),
      status: body.status === "APPROVED"
        ? "APPROVED"
        : body.status === "DRAFT" || Object.keys(edits).length > 0
          ? "DRAFT"
          : existingCreative.status ?? "DRAFT",
      approvedAt: body.status === "APPROVED" ? new Date().toISOString() : null,
      updatedAt: new Date().toISOString(),
    };
    if (body.status === "APPROVED") {
      for (const field of ["headline", "primaryText", "description", "callToAction"] as const) {
        if (!nonEmptyString(updatedCreative[field])) {
          return sendError(res, 400, `Approve the creative only after ${field} has content.`);
        }
      }
    }

    const updatedDraft = { ...savedDraft, aiCreative: updatedCreative };
    const savedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: runId,
        clerkUserId,
        updatedAt: run.updatedAt,
      },
      { $set: { aiCampaignDraft: updatedDraft } },
      { new: true, runValidators: true },
    ).exec();

    if (!savedRun) {
      return sendError(res, 409, "The campaign draft changed while you were editing. Reload it and apply your changes again.");
    }

    return res.status(200).json({
      success: true,
      draft: savedRun.aiCampaignDraft,
      creative: updatedCreative,
    });
  } catch (error) {
    console.error("Failed to update onboarding AI creative:", error);
    return sendError(res, 500, "Unable to save this AI creative right now.");
  }
});

export default router;
