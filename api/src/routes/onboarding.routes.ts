import { Router, type Request, type Response } from "express";
import { Types, type UpdateQuery } from "mongoose";
import { getAuth } from "@clerk/express";

import BusinessProfileModel, { type BusinessProfile } from "../models/business-profile.model.js";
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

const router = Router();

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
      if (!input.primaryGoal || !input.selectedProviders?.length) {
        return sendError(res, 400, "Choose your advertising goal and at least one platform before continuing.");
      }
      run.businessProfileId = profile._id;
      run.primaryGoal = input.primaryGoal;
      run.selectedProviders = input.selectedProviders;
      run.status = "awaiting_connections";
      run.currentStep = "provider_connection";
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
