import { Router, type Request, type Response } from "express";
import UserModel from "../models/user.model.js";

import {
  getUserConnection,
  selectProviderAccount,
} from "../utils/connection-storage.utils.js";

const router = Router();

type ProviderName = "googleAds" | "metaAds";
const DEMO_ACCOUNT_IDS: Record<ProviderName, string> = {
  googleAds: "demo-google-ads-001",
  metaAds: "demo-meta-ads-001",
};
function demoModeEnabled(): boolean {
  return process.env.NODE_ENV !== "production" &&
    process.env.DEMO_PROVIDER_MODE?.trim().toLowerCase() === "true";
}
function demoAccount(provider: ProviderName) {
  return provider === "googleAds"
    ? { id: DEMO_ACCOUNT_IDS.googleAds, resourceName: DEMO_ACCOUNT_IDS.googleAds, customerId: "0000000001", descriptiveName: "AdSyntra Google Ads Demo", name: "AdSyntra Google Ads Demo", currencyCode: "INR", currency: "INR", timeZone: "Asia/Kolkata", timezone: "Asia/Kolkata", isDemo: true, source: "AD_SYNTRA_DEMO" }
    : { id: DEMO_ACCOUNT_IDS.metaAds, account_id: "0000000002", name: "AdSyntra Meta Ads Demo", currency: "INR", timezone_name: "Asia/Kolkata", isDemo: true, source: "AD_SYNTRA_DEMO" };
}

function getAuthenticatedUserId(req: Request): string | undefined {
  const clerkRequest = req as Request & {
    auth?: () => { userId?: string };
  };

  return clerkRequest.auth?.()?.userId;
}


// Development-only demo connection controls. These records never contain OAuth tokens.
router.post("/demo/:provider/connect", async (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) return res.status(401).json({ message: "Unauthorized" });
  if (!demoModeEnabled()) return res.status(404).json({ message: "Demo provider mode is disabled." });
  const provider = req.params.provider as ProviderName;
  if (provider !== "googleAds" && provider !== "metaAds") return res.status(400).json({ message: "Invalid provider." });
  const account = demoAccount(provider);
  await UserModel.updateOne(
    { clerkUserId: userId },
    { $set: {
      [`preferences.demoProviderConnections.${provider}.connected`]: true,
      [`preferences.demoProviderConnections.${provider}.selectedAccountId`]: account.id,
    } },
    { upsert: true, setDefaultsOnInsert: true },
  ).exec();
  return res.status(200).json({ success: true, provider, account, mode: "DEMO", simulatedOnly: true });
});

router.delete("/demo/:provider", async (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) return res.status(401).json({ message: "Unauthorized" });
  if (!demoModeEnabled()) return res.status(404).json({ message: "Demo provider mode is disabled." });
  const provider = req.params.provider as ProviderName;
  if (provider !== "googleAds" && provider !== "metaAds") return res.status(400).json({ message: "Invalid provider." });
  await UserModel.updateOne(
    { clerkUserId: userId },
    { $set: {
      [`preferences.demoProviderConnections.${provider}.connected`]: false,
      [`preferences.demoProviderConnections.${provider}.selectedAccountId`]: null,
    } },
  ).exec();
  return res.status(200).json({ success: true, provider, disconnected: true });
});

// GET /api/connections/me
router.get("/me", async (req: Request, res: Response) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    const connection = await getUserConnection(userId);
    const user = demoModeEnabled()
      ? await UserModel.findOne({ clerkUserId: userId }).select("preferences.demoProviderConnections").lean().exec()
      : null;
    const demo = (user?.preferences as any)?.demoProviderConnections ?? {};
    const providers = {
      googleAds: connection?.providers.googleAds,
      metaAds: connection?.providers.metaAds,
    };
    for (const provider of ["googleAds", "metaAds"] as const) {
      if (demo[provider]?.connected && !providers[provider]?.connected) {
        const account = demoAccount(provider);
        providers[provider] = {
          connected: true,
          accounts: [account],
          selectedAccountId: demo[provider].selectedAccountId ?? account.id,
          isDemo: true,
        } as any;
      }
    }

    if (!connection && !providers.googleAds?.connected && !providers.metaAds?.connected) {
      return res.status(200).json({
        userId,
        demoModeAvailable: demoModeEnabled(),
        providers: {
          googleAds: {
            connected: false,
            accounts: [],
            selectedAccountId: null,
          },
          metaAds: {
            connected: false,
            accounts: [],
            selectedAccountId: null,
          },
        },
      });
    }

    return res.status(200).json({
      userId,
      demoModeAvailable: demoModeEnabled(),
      providers: {
        googleAds: {
          connected: providers.googleAds?.connected ?? false,
          accounts: providers.googleAds?.accounts ?? [],
          selectedAccountId: providers.googleAds?.selectedAccountId ?? null,
          isDemo: Boolean((providers.googleAds as any)?.isDemo),
        },
        metaAds: {
          connected: providers.metaAds?.connected ?? false,
          accounts: providers.metaAds?.accounts ?? [],
          selectedAccountId: providers.metaAds?.selectedAccountId ?? null,
          isDemo: Boolean((providers.metaAds as any)?.isDemo),
        },
      },
    });
  } catch (error) {
    console.error("Error fetching user connections:", error);

    return res.status(500).json({
      message: "Failed to fetch user connections",
    });
  }
});

// POST /api/connections/:provider/select-account
router.post(
  "/:provider/select-account",
  async (req: Request, res: Response) => {
    try {
      const userId = getAuthenticatedUserId(req);

      if (!userId) {
        return res.status(401).json({
          message: "Unauthorized",
        });
      }

      const { provider } = req.params;
      const { accountId } = req.body ?? {};

      if (provider !== "googleAds" && provider !== "metaAds") {
        return res.status(400).json({
          message: "Invalid provider",
        });
      }

      if (typeof accountId !== "string" || !accountId.trim()) {
        return res.status(400).json({
          message: "A valid accountId is required",
        });
      }

      const selectedAccountId = accountId.trim();
      if (selectedAccountId === DEMO_ACCOUNT_IDS[provider]) {
        if (!demoModeEnabled()) return res.status(404).json({ message: "Demo provider mode is disabled." });
        const user = await UserModel.findOne({ clerkUserId: userId }).select("preferences.demoProviderConnections").lean().exec();
        const demo = (user?.preferences as any)?.demoProviderConnections?.[provider];
        if (!demo?.connected) return res.status(404).json({ message: "Demo account is not connected." });
        await UserModel.updateOne(
          { clerkUserId: userId },
          { $set: { [`preferences.demoProviderConnections.${provider}.selectedAccountId`]: selectedAccountId } },
        ).exec();
        return res.status(200).json({ message: "Demo account selected.", provider, selectedAccountId, mode: "DEMO" });
      }

      await selectProviderAccount(
        userId,
        provider as ProviderName,
        selectedAccountId,
      );

      return res.status(200).json({
        message: "Account selected successfully",
        provider,
        selectedAccountId,
      });
    } catch (error) {
      console.error("Error selecting provider account:", error);

      const message =
        error instanceof Error ? error.message : "";

      if (/not found/i.test(message)) {
        return res.status(404).json({
          message: "The selected advertising account was not found.",
        });
      }

      if (
        message === "A valid accountId is required." ||
        message === "Account ID is required."
      ) {
        return res.status(400).json({
          message: "A valid accountId is required",
        });
      }

      return res.status(500).json({
        message: "Failed to select advertising account",
      });
    }
  },
);

export default router;