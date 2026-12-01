import { Router, type Request, type Response } from "express";
import { Types } from "mongoose";
import { getAuth } from "@clerk/express";

import { ONBOARDING_PROVIDERS, type OnboardingProvider } from "../services/onboarding/onboarding-run.types.js";
import { syncExistingProviderConnections } from "../services/onboarding/onboarding-account-discovery.service.js";

const router = Router();

function getAuthenticatedUserId(req: Request): string | null {
  const auth = getAuth(req);
  return auth.isAuthenticated && auth.userId ? auth.userId : null;
}

function sendError(res: Response, status: number, message: string) {
  return res.status(status).json({ success: false, message });
}

function parseProviders(value: unknown): OnboardingProvider[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("Choose Google Ads, Meta Ads, or both.");
  }

  const providers = value.map((item) => {
    if (typeof item !== "string" || !ONBOARDING_PROVIDERS.includes(item as OnboardingProvider)) {
      throw new Error("Each provider must be either 'google' or 'meta'.");
    }
    return item as OnboardingProvider;
  });

  return Array.from(new Set(providers));
}

/**
 * POST /api/onboarding/runs/:runId/sync-existing-connections
 * Body: { "providers": ["google", "meta"] }
 */
router.post(
  "/runs/:runId/sync-existing-connections",
  async (req: Request, res: Response) => {
    const clerkUserId = getAuthenticatedUserId(req);
    if (!clerkUserId) return sendError(res, 401, "Authentication required.");
    if (!Types.ObjectId.isValid(req.params.runId)) {
      return sendError(res, 400, "Invalid onboarding run ID.");
    }

    let providers: OnboardingProvider[];
    try {
      providers = parseProviders(req.body?.providers);
    } catch (error) {
      return sendError(res, 400, error instanceof Error ? error.message : "Invalid provider selection.");
    }

    try {
      const result = await syncExistingProviderConnections(
        clerkUserId,
        req.params.runId,
        providers,
      );

      return res.status(200).json({
        success: true,
        message: "Existing provider connections checked.",
        ...result,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to sync existing provider connections.";
      if (message === "Onboarding run not found.") return sendError(res, 404, message);
      if (/already closed|only for the existing-accounts|Select at least one provider|Onboarding run ID is invalid/.test(message)) {
        return sendError(res, 409, message);
      }
      console.error("Failed to sync existing onboarding connections:", error);
      return sendError(res, 500, "Unable to sync existing provider connections right now.");
    }
  },
);

export default router;
