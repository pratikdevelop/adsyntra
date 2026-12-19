import { Router, type Request, type Response } from "express";
import { Types, type UpdateQuery } from "mongoose";
import { getAuth } from "@clerk/express";
import { rateLimit } from "express-rate-limit";

import BusinessProfileModel, { type BusinessProfile } from "../models/business-profile.model.js";
import AdAccountModel from "../models/ad-account.model.js";
import OnboardingRunModel from "../models/onboarding-run.model.js";
import {
  parseBusinessProfile,
  type BusinessProfileInput,
} from "../services/onboarding/business-profile.validation.js";
import {
  parseCreateOnboardingRun,
  parseUpdateOnboardingRun,
} from "../services/onboarding/onboarding-run.validation.js";
import onboardingProviderRoutes from "./onboarding-provider.routes.js";
import onboardingCreationEligibilityRoutes from "./onboarding-creation-eligibility.routes.js";
import onboardingProvisioningRoutes from "./onboarding-provisioning.routes.js";
import {
  AiCampaignDraftGenerationError,
  generateOnboardingAiCampaignDraft,
} from "../ai-campaign-setup/blueprint-generation.service.js";
import {
  bindSelectedAccountToProviderDraft,
  buildAiProviderCampaignDrafts,
  ProviderDraftFieldUpdateError,
  updateProviderDraftField,
} from "../ai-campaign-setup/mapping/provider-draft.builder.js";
import type {
  AiCampaignBlueprint,
  AiCampaignCapabilityResolution,
  AiCampaignSetupProvider,
} from "../ai-campaign-setup/ai-campaign-setup.types.js";
import type { AiProviderCampaignDrafts } from "../ai-campaign-setup/mapping/provider-draft.builder.js";
import {
  AI_CAMPAIGN_DRAFT_GENERATION_LEASE_MS,
  isAiCampaignDraftGenerationLeaseExpired,
} from "../ai-campaign-setup/ai-campaign-draft-generation.js";

const router = Router();

const aiCampaignDraftLimiter = rateLimit({
  windowMs: 60_000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many AI campaign draft requests. Please wait a moment and try again.",
  },
});

function getAuthenticatedUserId(req: Request): string | null {
  const auth = getAuth(req);
  return auth.isAuthenticated && auth.userId ? auth.userId : null;
}

function sendError(res: Response, status: number, message: string) {
  return res.status(status).json({ success: false, message });
}

function buildProfileUpdate(
  input: unknown,
  profileInput: BusinessProfileInput,
): UpdateQuery<BusinessProfile> {
  const body = input !== null && typeof input === "object" && !Array.isArray(input)
    ? input as Record<string, unknown>
    : {};
  const clearable = ["websiteUrl", "phoneE164", "description", "address"] as const;
  const unset: Record<string, 1> = {};

  for (const key of clearable) {
    if (Object.prototype.hasOwnProperty.call(body, key) && (body[key] === null || body[key] === "")) {
      unset[key] = 1;
    }
  }

  if (
    Object.prototype.hasOwnProperty.call(body, "marketingContext") &&
    (body.marketingContext === null || !profileInput.marketingContext)
  ) {
    unset.marketingContext = 1;
  }

  const update: UpdateQuery<BusinessProfile> = { $set: profileInput };
  if (Object.keys(unset).length) update.$unset = unset;
  return update;
}

/* -------------------------------------------------------------------------- */
/* Shared business profile                                                    */
/* -------------------------------------------------------------------------- */

router.get("/business-profile", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");

  try {
    const profile = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
    return res.status(200).json({ success: true, profile });
  } catch (error) {
    console.error("Failed to load onboarding business profile:", error);
    return sendError(res, 500, "Unable to load the business profile right now.");
  }
});

async function saveBusinessProfile(req: Request, res: Response) {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");

  let existing;
  try {
    existing = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
  } catch (error) {
    console.error("Failed to read onboarding business profile before save:", error);
    return sendError(res, 500, "Unable to save the business profile right now.");
  }

  let profileInput: BusinessProfileInput;
  try {
    profileInput = parseBusinessProfile(req.body, existing ?? undefined);
  } catch (error) {
    return sendError(res, 400, error instanceof Error ? error.message : "Invalid business profile.");
  }

  try {
    const profile = await BusinessProfileModel.findOneAndUpdate(
      { clerkUserId },
      {
        ...buildProfileUpdate(req.body, profileInput),
        $setOnInsert: { clerkUserId },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).exec();

    return res.status(existing ? 200 : 201).json({
      success: true,
      message: existing ? "Business profile updated." : "Business profile saved.",
      profile,
    });
  } catch (error) {
    console.error("Failed to save onboarding business profile:", error);
    return sendError(res, 500, "Unable to save the business profile right now.");
  }
}

router.post("/business-profile", saveBusinessProfile);
router.put("/business-profile", saveBusinessProfile);

router.patch("/business-profile", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");

  let existing;
  try {
    existing = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
  } catch (error) {
    console.error("Failed to read onboarding business profile before update:", error);
    return sendError(res, 500, "Unable to update the business profile right now.");
  }
  if (!existing) return sendError(res, 404, "Save the business profile before updating it.");

  let profileInput: BusinessProfileInput;
  try {
    profileInput = parseBusinessProfile(req.body, existing);
  } catch (error) {
    return sendError(res, 400, error instanceof Error ? error.message : "Invalid business profile.");
  }

  try {
    const profile = await BusinessProfileModel.findOneAndUpdate(
      { clerkUserId },
      buildProfileUpdate(req.body, profileInput),
      { new: true, runValidators: true },
    ).exec();
    return res.status(200).json({ success: true, message: "Business profile updated.", profile });
  } catch (error) {
    console.error("Failed to update onboarding business profile:", error);
    return sendError(res, 500, "Unable to update the business profile right now.");
  }
});

/* -------------------------------------------------------------------------- */
/* Onboarding run: mode and progress                                          */
/* -------------------------------------------------------------------------- */

router.post("/runs", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");

  let input;
  try {
    input = parseCreateOnboardingRun(req.body);
  } catch (error) {
    return sendError(res, 400, error instanceof Error ? error.message : "Invalid onboarding request.");
  }

  try {
    const existing = await OnboardingRunModel.findOne({
      clerkUserId,
      idempotencyKey: input.idempotencyKey,
    }).exec();
    if (existing) return res.status(200).json({ success: true, run: existing, reused: true });

    const run = await OnboardingRunModel.create({
      clerkUserId,
      mode: input.mode,
      selectedProviders: [],
      status: input.mode === "beginner" ? "awaiting_business_profile" : "awaiting_connections",
      currentStep: input.mode === "beginner" ? "business_profile" : "provider_connection",
      idempotencyKey: input.idempotencyKey,
    });
    return res.status(201).json({ success: true, run, reused: false });
  } catch (error) {
    // A concurrent retry with the same idempotency key may win the unique index race.
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      const run = await OnboardingRunModel.findOne({
        clerkUserId,
        idempotencyKey: input.idempotencyKey,
      }).exec();
      if (run) return res.status(200).json({ success: true, run, reused: true });
    }
    console.error("Failed to create onboarding run:", error);
    return sendError(res, 500, "Unable to start onboarding right now.");
  }
});

router.get("/runs/current", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");

  try {
    const run = await OnboardingRunModel.findOne({
      clerkUserId,
      status: { $nin: ["completed", "blocked", "failed"] },
    }).sort({ updatedAt: -1 }).lean().exec();
    return res.status(200).json({ success: true, run });
  } catch (error) {
    console.error("Failed to retrieve current onboarding run:", error);
    return sendError(res, 500, "Unable to load onboarding progress right now.");
  }
});

router.get("/runs/latest-ai-campaign-draft", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");

  try {
    const run = await OnboardingRunModel.findOne({
      clerkUserId,
      mode: "beginner",
      aiCampaignDraft: { $exists: true, $ne: null },
    })
      .select("_id status currentStep aiCampaignDraft aiCampaignDraftGeneratedAt aiCampaignDraftGeneration updatedAt")
      .sort({ updatedAt: -1 })
      .lean()
      .exec();

    return res.status(200).json({
      success: true,
      run: run ? { ...run, runId: String(run._id) } : null,
    });
  } catch (error) {
    console.error("Failed to retrieve latest saved AI campaign draft:", error);
    return sendError(res, 500, "Unable to load the saved AI campaign draft right now.");
  }
});

router.post("/runs/:runId/ai-campaign-draft", aiCampaignDraftLimiter, async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(req.params.runId)) return sendError(res, 400, "Invalid onboarding run ID.");

  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
  const unexpected = Object.keys(body).find((key) => key !== "regenerate");
  if (unexpected) return sendError(res, 400, `Unsupported field: ${unexpected}.`);
  if (body.regenerate !== undefined && typeof body.regenerate !== "boolean") {
    return sendError(res, 400, "regenerate must be a boolean.");
  }

  const regenerate = body.regenerate === true;
  const generationRequestId = new Types.ObjectId().toString();
  const generationStartedAt = new Date();
  let generationClaimed = false;

  try {
    const run = await OnboardingRunModel.findOne({
      _id: req.params.runId,
      clerkUserId,
    }).exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");
    if (run.mode !== "beginner") {
      return sendError(res, 409, "AI campaign drafts in onboarding are available for the beginner setup path.");
    }

    if (run.aiCampaignDraft && !regenerate) {
      const savedDraft = run.aiCampaignDraft as {
        blueprint?: AiCampaignBlueprint;
        capabilityResolution?: AiCampaignCapabilityResolution;
        providerDrafts?: unknown;
        metadata?: { generatedAt?: string };
      };

      // Backfill older saved onboarding blueprints without another AI request.
      if (!savedDraft.providerDrafts && savedDraft.blueprint && savedDraft.capabilityResolution) {
        const generatedAt = typeof savedDraft.metadata?.generatedAt === "string"
          ? savedDraft.metadata.generatedAt
          : new Date().toISOString();
        const migratedDraft = {
          ...savedDraft,
          providerDrafts: buildAiProviderCampaignDrafts(
            savedDraft.blueprint,
            savedDraft.capabilityResolution,
            generatedAt,
          ),
          metadata: {
            ...(savedDraft.metadata ?? {}),
            generatedAt,
          },
        };
        run.aiCampaignDraft = migratedDraft;
        run.markModified("aiCampaignDraft");
        await run.save();
        return res.status(200).json({ success: true, draft: migratedDraft, reused: true, migrated: true });
      }

      return res.status(200).json({ success: true, draft: run.aiCampaignDraft, reused: true });
    }

    if (run.status === "completed") {
      return sendError(res, 409, "This onboarding session is already complete. Start a new campaign from your workspace.");
    }

    const profile = await BusinessProfileModel.findOne({ clerkUserId }).lean().exec();
    if (!profile) return sendError(res, 409, "Save your business profile before generating an AI campaign draft.");

    // Claim generation atomically. A second tab/process cannot trigger another
    // model request while a fresh lease is held by the first request.
    const staleBefore = new Date(Date.now() - AI_CAMPAIGN_DRAFT_GENERATION_LEASE_MS);
    const claimedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: req.params.runId,
        clerkUserId,
        mode: "beginner",
        status: { $ne: "completed" },
        $or: [
          { "aiCampaignDraftGeneration.status": { $ne: "GENERATING" } },
          { "aiCampaignDraftGeneration.startedAt": { $lte: staleBefore } },
          { "aiCampaignDraftGeneration.startedAt": { $exists: false } },
        ],
      },
      {
        $set: {
          aiCampaignDraftGeneration: {
            status: "GENERATING",
            requestId: generationRequestId,
            startedAt: generationStartedAt,
            completedAt: null,
            lastError: null,
          },
        },
      },
      { new: true, runValidators: true },
    ).exec();

    if (!claimedRun) {
      const latestRun = await OnboardingRunModel.findOne({
        _id: req.params.runId,
        clerkUserId,
      }).lean().exec();

      if (latestRun?.status === "completed") {
        return sendError(res, 409, "This onboarding session is already complete. Start a new campaign from your workspace.");
      }

      // A concurrent request may have completed after the initial read.
      if (latestRun?.aiCampaignDraft && !regenerate) {
        return res.status(200).json({
          success: true,
          draft: latestRun.aiCampaignDraft,
          reused: true,
        });
      }

      return res.status(409).json({
        success: false,
        code: "AI_CAMPAIGN_DRAFT_GENERATION_IN_PROGRESS",
        message: "An AI campaign draft is already being generated for this onboarding session. Wait for it to finish, then reload the draft.",
      });
    }
    generationClaimed = true;

    const generated = await generateOnboardingAiCampaignDraft({
      profile,
      primaryGoal: claimedRun.primaryGoal,
      selectedProviders: claimedRun.selectedProviders,
    });
    const generatedAt = new Date(generated.metadata.generatedAt);
    const safeGeneratedAt = Number.isNaN(generatedAt.getTime()) ? new Date() : generatedAt;
    const completedAt = new Date();

    const savedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: req.params.runId,
        clerkUserId,
        "aiCampaignDraftGeneration.requestId": generationRequestId,
        "aiCampaignDraftGeneration.status": "GENERATING",
        status: { $ne: "completed" },
      },
      {
        $set: {
          businessProfileId: profile._id,
          aiCampaignDraft: generated,
          aiCampaignDraftGeneratedAt: safeGeneratedAt,
          status: "awaiting_connections",
          currentStep: "ai_campaign_draft",
          aiCampaignDraftGeneration: {
            status: "SUCCEEDED",
            requestId: generationRequestId,
            startedAt: generationStartedAt,
            completedAt,
            lastError: null,
          },
        },
      },
      { new: true, runValidators: true },
    ).exec();

    if (!savedRun) {
      return sendError(res, 409, "This AI campaign generation lease expired or was replaced. Reload the onboarding session before trying again.");
    }

    return res.status(200).json({ success: true, draft: savedRun.aiCampaignDraft, reused: false });
  } catch (error) {
    const safeMessage = error instanceof AiCampaignDraftGenerationError
      ? error.message
      : "Unable to generate your AI campaign draft right now.";

    if (generationClaimed) {
      try {
        await OnboardingRunModel.findOneAndUpdate(
          {
            _id: req.params.runId,
            clerkUserId,
            "aiCampaignDraftGeneration.requestId": generationRequestId,
            "aiCampaignDraftGeneration.status": "GENERATING",
          },
          {
            $set: {
              aiCampaignDraftGeneration: {
                status: "FAILED",
                requestId: generationRequestId,
                startedAt: generationStartedAt,
                completedAt: new Date(),
                lastError: safeMessage.slice(0, 500),
              },
            },
          },
          { new: true, runValidators: true },
        ).exec();
      } catch (stateError) {
        console.error("Failed to persist AI campaign draft generation failure state:", stateError);
      }
    }

    if (error instanceof AiCampaignDraftGenerationError) {
      return sendError(res, error.statusCode, error.message);
    }
    console.error("Failed to generate onboarding AI campaign draft:", error);
    return sendError(res, 500, safeMessage);
  }
});

router.post("/runs/:runId/provider-draft/resolve-selected-accounts", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(req.params.runId)) return sendError(res, 400, "Invalid onboarding run ID.");
  if (req.body && Object.keys(req.body).length > 0) {
    return sendError(res, 400, "This endpoint resolves only the currently selected accounts and does not accept account IDs.");
  }

  try {
    const run = await OnboardingRunModel.findOne({
      _id: req.params.runId,
      clerkUserId,
    }).exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");
    if (run.mode !== "beginner") {
      return sendError(res, 409, "Selected-account binding is available only for beginner AI campaign setup.");
    }

    const savedDraft = run.aiCampaignDraft as ({
      providerDrafts?: AiProviderCampaignDrafts;
      [key: string]: unknown;
    } | undefined);
    const providerDrafts = savedDraft?.providerDrafts;
    if (!providerDrafts?.providers) {
      return sendError(res, 409, "Generate the AI campaign draft before resolving connected accounts.");
    }

    const resolvedProviders: string[] = [];
    const pendingProviders: Array<{ provider: string; reason: string }> = [];
    const nextProviders = { ...providerDrafts.providers };

    for (const provider of ["googleAds", "metaAds"] as const) {
      const providerDraft = nextProviders[provider];
      if (!providerDraft || providerDraft.status === "NOT_SELECTED" ||
          providerDraft.status === "NOT_RECOMMENDED" || providerDraft.status === "PREVIEW_ONLY" ||
          providerDraft.status === "BLOCKED") {
        continue;
      }

      const account = await AdAccountModel.findOne({
        userId: clerkUserId,
        provider,
        isSelected: true,
        status: "active",
      })
        .select("externalAccountId name currency timezone status")
        .lean()
        .exec();

      if (!account) {
        pendingProviders.push({
          provider,
          reason: "Connect the provider and select an active advertising account in Provider Setup.",
        });
        continue;
      }

      nextProviders[provider] = bindSelectedAccountToProviderDraft(providerDraft, {
        provider,
        accountId: account.externalAccountId,
        accountName: account.name,
        currency: account.currency,
        timezone: account.timezone,
      });
      resolvedProviders.push(provider);
    }

    const updatedDraft = {
      ...savedDraft,
      providerDrafts: {
        ...providerDrafts,
        providers: nextProviders,
      },
    };
    run.aiCampaignDraft = updatedDraft;
    run.markModified("aiCampaignDraft");

    const savedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: req.params.runId,
        clerkUserId,
        updatedAt: run.updatedAt,
      },
      { $set: { aiCampaignDraft: updatedDraft } },
      { new: true, runValidators: true },
    ).exec();

    if (!savedRun) {
      return sendError(res, 409, "The campaign draft changed while selected accounts were being resolved. Reload the latest draft and retry.");
    }

    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json({
      success: true,
      resolvedProviders,
      pendingProviders,
      draft: savedRun.aiCampaignDraft,
      notice: "Only the authenticated user's currently selected active AdSyntra accounts were used. Account currency and time zone are read-only. Remaining Page, Pixel, form, geo, audience and other resource lookups must still be completed before provider validation.",
    });
  } catch (error) {
    console.error("Failed to resolve selected provider accounts for onboarding draft:", error);
    return sendError(res, 500, "Unable to resolve the selected advertising accounts for this campaign draft.");
  }
});

router.patch("/runs/:runId/provider-draft", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(req.params.runId)) return sendError(res, 400, "Invalid onboarding run ID.");

  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
  const allowedKeys = new Set(["provider", "fieldPath", "value"]);
  const unexpected = Object.keys(body).find((key) => !allowedKeys.has(key));
  if (unexpected) return sendError(res, 400, `Unsupported field: ${unexpected}.`);
  if (body.provider !== "googleAds" && body.provider !== "metaAds") {
    return sendError(res, 400, "provider must be googleAds or metaAds.");
  }
  if (typeof body.fieldPath !== "string" || !body.fieldPath.trim() || body.fieldPath.length > 160) {
    return sendError(res, 400, "fieldPath must be a valid provider draft field path.");
  }
  if (!Object.prototype.hasOwnProperty.call(body, "value")) {
    return sendError(res, 400, "value is required; use null to clear an editable field.");
  }

  try {
    const run = await OnboardingRunModel.findOne({
      _id: req.params.runId,
      clerkUserId,
    }).exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");
    if (run.mode !== "beginner") {
      return sendError(res, 409, "Provider draft editing is available only in the beginner AI campaign setup.");
    }

    const savedDraft = run.aiCampaignDraft as ({
      providerDrafts?: AiProviderCampaignDrafts;
      [key: string]: unknown;
    } | undefined);
    const providerDrafts = savedDraft?.providerDrafts;
    if (!providerDrafts?.providers) {
      return sendError(res, 409, "The provider draft is not available yet. Generate or reload the AI campaign draft first.");
    }

    const provider = body.provider as AiCampaignSetupProvider;
    const currentProviderDraft = providerDrafts.providers[provider];
    if (!currentProviderDraft || currentProviderDraft.status === "NOT_SELECTED" || currentProviderDraft.status === "NOT_RECOMMENDED") {
      return sendError(res, 409, "This provider is not selected for the current campaign draft.");
    }

    const updatedProviderDraft = updateProviderDraftField(
      currentProviderDraft,
      body.fieldPath.trim(),
      body.value,
    );
    const updatedDraft = {
      ...savedDraft,
      providerDrafts: {
        ...providerDrafts,
        providers: {
          ...providerDrafts.providers,
          [provider]: updatedProviderDraft,
        },
      },
    };
    // Compare-and-swap on updatedAt prevents concurrent edits from silently
    // overwriting one another inside the Mixed aiCampaignDraft document.
    const savedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: req.params.runId,
        clerkUserId,
        updatedAt: run.updatedAt,
      },
      { $set: { aiCampaignDraft: updatedDraft } },
      { new: true, runValidators: true },
    ).exec();

    if (!savedRun) {
      return sendError(
        res,
        409,
        "This campaign draft changed while you were editing. Reload the latest draft and apply your change again.",
      );
    }

    return res.status(200).json({ success: true, draft: savedRun.aiCampaignDraft });
  } catch (error) {
    if (error instanceof ProviderDraftFieldUpdateError) {
      return sendError(res, error.statusCode, error.message);
    }
    console.error("Failed to update onboarding provider draft field:", error);
    return sendError(res, 500, "Unable to save this campaign configuration field right now.");
  }
});

router.post("/runs/:runId/advance-to-connections", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(req.params.runId)) return sendError(res, 400, "Invalid onboarding run ID.");

  let input;
  try {
    input = parseUpdateOnboardingRun(req.body ?? {});
  } catch (error) {
    // An empty body is valid when the user is continuing with the saved platform choices.
    if (req.body && Object.keys(req.body).length > 0) {
      return sendError(res, 400, error instanceof Error ? error.message : "Invalid provider selection.");
    }
    input = {};
  }

  try {
    const run = await OnboardingRunModel.findOne({ _id: req.params.runId, clerkUserId }).exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");
    if (run.mode !== "beginner") return sendError(res, 409, "This step is available only in beginner onboarding.");
    const profile = await BusinessProfileModel.findOne({ clerkUserId }).select("_id").lean().exec();
    if (!profile) return sendError(res, 409, "Save your business profile before continuing.");
    if (input.primaryGoal) run.primaryGoal = input.primaryGoal;
    if (input.selectedProviders) run.selectedProviders = input.selectedProviders;
    run.businessProfileId = profile._id;
    run.status = "awaiting_connections";
    run.currentStep = "provider_connection";
    await run.save();
    return res.status(200).json({ success: true, run });
  } catch (error) {
    console.error("Failed to advance onboarding to provider connections:", error);
    return sendError(res, 500, "Unable to continue to provider connections right now.");
  }
});

router.post("/runs/:runId/complete", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(req.params.runId)) return sendError(res, 400, "Invalid onboarding run ID.");
  if (req.body && Object.keys(req.body).length > 0) return sendError(res, 400, "This completion endpoint does not accept a request body.");

  try {
    const run = await OnboardingRunModel.findOne({ _id: req.params.runId, clerkUserId }).exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");
    if (run.mode !== "beginner") return sendError(res, 409, "Only beginner onboarding can be completed without provider connections.");
    if (
      run.aiCampaignDraftGeneration?.status === "GENERATING" &&
      !isAiCampaignDraftGenerationLeaseExpired(run.aiCampaignDraftGeneration)
    ) {
      return sendError(res, 409, "Your AI campaign draft is still being generated. Wait for it to finish before completing onboarding.");
    }

    const profile = await BusinessProfileModel.findOne({ clerkUserId }).select("_id").lean().exec();
    if (!profile) return sendError(res, 409, "Save the business profile before completing onboarding.");

    const generationToInvalidate = run.aiCampaignDraftGeneration?.status === "GENERATING"
      ? {
          requestId: run.aiCampaignDraftGeneration.requestId,
          startedAt: run.aiCampaignDraftGeneration.startedAt,
        }
      : null;
    const staleBefore = new Date(Date.now() - AI_CAMPAIGN_DRAFT_GENERATION_LEASE_MS);

    // The completion CAS succeeds only if there is no fresh generation lease.
    // If another request reclaimed an expired lease after the read above, this
    // update fails and the user can retry after that request has settled.
    const completedRun = await OnboardingRunModel.findOneAndUpdate(
      {
        _id: req.params.runId,
        clerkUserId,
        mode: "beginner",
        $or: [
          { "aiCampaignDraftGeneration.status": { $ne: "GENERATING" } },
          { "aiCampaignDraftGeneration.startedAt": { $lte: staleBefore } },
          { "aiCampaignDraftGeneration.startedAt": { $exists: false } },
        ],
      },
      {
        $set: {
          businessProfileId: profile._id,
          status: "completed",
          currentStep: "workspace",
        },
      },
      { new: true, runValidators: true },
    ).exec();

    if (!completedRun) {
      return sendError(res, 409, "Your AI campaign draft is being generated or the onboarding session changed. Reload the session and try again.");
    }

    // Invalidate only the exact expired lease observed above. The requestId guard
    // prevents this cleanup from clobbering a newer or already-succeeded generation.
    if (generationToInvalidate) {
      await OnboardingRunModel.updateOne(
        {
          _id: req.params.runId,
          clerkUserId,
          status: "completed",
          "aiCampaignDraftGeneration.requestId": generationToInvalidate.requestId,
          "aiCampaignDraftGeneration.status": "GENERATING",
        },
        {
          $set: {
            "aiCampaignDraftGeneration.status": "FAILED",
            "aiCampaignDraftGeneration.completedAt": new Date(),
            "aiCampaignDraftGeneration.lastError": "Generation lease expired before onboarding was completed.",
          },
        },
      ).exec();
    }

    const finalRun = await OnboardingRunModel.findOne({ _id: req.params.runId, clerkUserId }).lean().exec();
    return res.status(200).json({ success: true, run: finalRun ?? completedRun, connectionsDeferred: true });
  } catch (error) {
    console.error("Failed to complete beginner onboarding:", error);
    return sendError(res, 500, "Unable to complete onboarding right now.");
  }
});

router.get("/runs/:runId", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(req.params.runId)) return sendError(res, 400, "Invalid onboarding run ID.");

  try {
    const run = await OnboardingRunModel.findOne({ _id: req.params.runId, clerkUserId }).lean().exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");
    return res.status(200).json({ success: true, run });
  } catch (error) {
    console.error("Failed to retrieve onboarding run:", error);
    return sendError(res, 500, "Unable to load onboarding progress right now.");
  }
});

router.patch("/runs/:runId", async (req: Request, res: Response) => {
  const clerkUserId = getAuthenticatedUserId(req);
  if (!clerkUserId) return sendError(res, 401, "Authentication required.");
  if (!Types.ObjectId.isValid(req.params.runId)) return sendError(res, 400, "Invalid onboarding run ID.");

  let input;
  try {
    input = parseUpdateOnboardingRun(req.body);
  } catch (error) {
    return sendError(res, 400, error instanceof Error ? error.message : "Invalid onboarding update.");
  }

  try {
    const run = await OnboardingRunModel.findOne({ _id: req.params.runId, clerkUserId }).exec();
    if (!run) return sendError(res, 404, "Onboarding run not found.");

    if (run.mode === "beginner") {
      const profile = await BusinessProfileModel.findOne({ clerkUserId }).select("_id").lean().exec();
      if (!profile) return sendError(res, 409, "Save your business profile before continuing.");
      run.businessProfileId = profile._id;
      if (input.primaryGoal) run.primaryGoal = input.primaryGoal;
      if (input.selectedProviders) run.selectedProviders = input.selectedProviders;
      run.status = "awaiting_connections";
      run.currentStep = "ai_campaign_draft";
    } else {
      if (input.primaryGoal) run.primaryGoal = input.primaryGoal;
      if (input.selectedProviders) run.selectedProviders = input.selectedProviders;
    }

    await run.save();
    return res.status(200).json({ success: true, run });
  } catch (error) {
    console.error("Failed to update onboarding run:", error);
    return sendError(res, 500, "Unable to update onboarding progress right now.");
  }
});

router.use(onboardingProviderRoutes);
router.use(onboardingCreationEligibilityRoutes);
router.use(onboardingProvisioningRoutes);

export default router;
