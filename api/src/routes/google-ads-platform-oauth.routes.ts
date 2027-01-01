import express, { type Request, type Response } from "express";
import { getAuth } from "@clerk/express";
import { OAuth2Client } from "google-auth-library";

import { GOOGLE_ADS_SCOPE } from "../config/google.js";
import {
  getGoogleAdsPlatformManagerCustomerId,
  getGoogleAdsPlatformOAuthConfig,
  isGoogleAdsPlatformOperator,
} from "../config/google-ads-platform.js";
import {
  getGoogleAdsPlatformAccessToken,
  getGoogleAdsPlatformOAuthStatus,
  markGoogleAdsPlatformOAuthValidated,
  saveGoogleAdsPlatformOAuthCredential,
} from "../services/google-ads-platform-oauth-credential.service.js";
import {
  createProviderOAuthState,
  consumeProviderOAuthState,
} from "../services/oauth/provider-oauth-state.service.js";
import {
  setProviderOAuthBrowserBindingCookie,
  consumeProviderOAuthBrowserBindingCookie,
} from "../services/oauth/provider-oauth-browser-binding.js";
import { validateGoogleAdsPlatformManager } from "../services/google-ads-platform-readiness.service.js";

const router = express.Router();
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3000";

function getAuthenticatedUserId(req: Request): string | null {
  const auth = getAuth(req);
  return auth.isAuthenticated && auth.userId ? auth.userId : null;
}

function getFrontendStatusUrl(status: "connected" | "error" | "missing_refresh"): string {
  const url = new URL("/dashboard/provider", FRONTEND_URL);
  url.searchParams.set("googlePlatform", status);
  return url.toString();
}

function createPlatformOAuthClient(): OAuth2Client {
  const config = getGoogleAdsPlatformOAuthConfig();
  return new OAuth2Client(config.clientId, config.clientSecret, config.redirectUri);
}

router.get("/status", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) return res.status(401).json({ success: false, message: "Unauthorized." });

  const isOperator = isGoogleAdsPlatformOperator(userId);
  if (!isOperator) {
    return res.status(200).json({
      isOperator: false,
      oauthConfigured: false,
      connected: false,
      validated: false,
      managerCustomerId: null,
      lastValidatedAt: null,
    });
  }

  let oauthConfigured = true;
  try {
    getGoogleAdsPlatformOAuthConfig();
  } catch {
    oauthConfigured = false;
  }

  try {
    const status = await getGoogleAdsPlatformOAuthStatus();
    let configuredManagerId: string | null = null;
    try { configuredManagerId = getGoogleAdsPlatformManagerCustomerId(); } catch { /* shown as not configured */ }

    const validated =
      status.connected &&
      Boolean(configuredManagerId) &&
      status.validatedManagerCustomerId === configuredManagerId &&
      Boolean(status.lastValidatedAt);

    return res.status(200).json({
      isOperator: true,
      oauthConfigured,
      connected: status.connected,
      validated,
      managerCustomerId: configuredManagerId,
      lastValidatedAt: status.lastValidatedAt,
    });
  } catch {
    return res.status(503).json({
      success: false,
      message: "Google Ads platform authorization status is temporarily unavailable.",
    });
  }
});

// GET /api/auth/google/platform — start an operator-only platform OAuth grant.
router.get("/", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) return res.status(401).json({ success: false, message: "Unauthorized." });
  if (!isGoogleAdsPlatformOperator(userId)) {
    return res.status(403).json({ success: false, message: "This account is not authorized to manage AdSyntra platform credentials." });
  }

  try {
    const state = await createProviderOAuthState(userId, "googleAdsPlatform");
    setProviderOAuthBrowserBindingCookie(res, "googleAdsPlatform", state);
    const oauthClient = createPlatformOAuthClient();
    const authUrl = oauthClient.generateAuthUrl({
      access_type: "offline",
      scope: [GOOGLE_ADS_SCOPE],
      include_granted_scopes: true,
      prompt: "consent select_account",
      state,
    });
    return res.status(200).json({ authUrl });
  } catch {
    return res.status(503).json({
      success: false,
      message: "Google Ads platform OAuth is not configured. Check the platform OAuth environment settings.",
    });
  }
});

// Google redirects here without an application session; one-time state restores the operator identity.
router.get("/callback", async (req: Request, res: Response) => {
  const state = req.query.state;
  const code = req.query.code;
  const providerError = req.query.error;

  if (typeof state !== "string") return res.redirect(getFrontendStatusUrl("error"));

  if (!consumeProviderOAuthBrowserBindingCookie(req, res, "googleAdsPlatform", state)) {
    return res.redirect(getFrontendStatusUrl("error"));
  }

  try {
    const stateData = await consumeProviderOAuthState(state, "googleAdsPlatform");
    if (!stateData || !isGoogleAdsPlatformOperator(stateData.clerkUserId)) {
      return res.redirect(getFrontendStatusUrl("error"));
    }
    if (typeof providerError === "string" || typeof code !== "string") {
      return res.redirect(getFrontendStatusUrl("error"));
    }

    const oauthClient = createPlatformOAuthClient();
    const { tokens } = await oauthClient.getToken(code);
    if (!tokens.access_token) return res.redirect(getFrontendStatusUrl("error"));

    const scopes = typeof tokens.scope === "string" && tokens.scope.trim()
      ? tokens.scope.split(/\s+/)
      : [];
    if (!scopes.includes(GOOGLE_ADS_SCOPE)) {
      return res.redirect(getFrontendStatusUrl("error"));
    }

    try {
      await saveGoogleAdsPlatformOAuthCredential({
        clerkUserId: stateData.clerkUserId,
        refreshToken: tokens.refresh_token ?? null,
        scopes,
      });
    } catch (error) {
      if (error instanceof Error && /did not issue a platform refresh token/i.test(error.message)) {
        return res.redirect(getFrontendStatusUrl("missing_refresh"));
      }
      throw error;
    }

    return res.redirect(getFrontendStatusUrl("connected"));
  } catch {
    // Do not log or return authorization codes, tokens or provider response payloads.
    return res.redirect(getFrontendStatusUrl("error"));
  }
});

// Read-only API check: confirms direct access to an enabled Manager Account and creates nothing.
router.post("/validate", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) return res.status(401).json({ success: false, message: "Unauthorized." });
  if (!isGoogleAdsPlatformOperator(userId)) {
    return res.status(403).json({ success: false, message: "This account is not authorized to validate AdSyntra platform credentials." });
  }

  try {
    const managerCustomerId = getGoogleAdsPlatformManagerCustomerId();
    const accessToken = await getGoogleAdsPlatformAccessToken();
    const validation = await validateGoogleAdsPlatformManager({
      accessToken,
      managerCustomerId,
    });

    if (validation.status !== "validated") {
      const httpStatus = validation.status === "manager_access_missing"
        ? 403
        : validation.status === "unable_to_verify"
          ? 502
          : 409;

      return res.status(httpStatus).json({
        success: false,
        status: validation.status,
        managerCustomerId,
        message: validation.message,
        ...(validation.managerStatus ? { managerStatus: validation.managerStatus } : {}),
        readOnly: true,
      });
    }

    await markGoogleAdsPlatformOAuthValidated(managerCustomerId);
    return res.status(200).json({
      success: true,
      status: "validated",
      managerCustomerId,
      managerStatus: validation.managerStatus,
      message: validation.message,
      readOnly: true,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const authorizationRequired = /has not been authorized/i.test(message);
    return res.status(authorizationRequired ? 409 : 502).json({
      success: false,
      status: authorizationRequired ? "authorization_required" : "validation_failed",
      message: authorizationRequired
        ? "Authorize the AdSyntra Google Ads platform connection before validating MCC access."
        : "Google Ads platform access could not be validated. Check OAuth credentials, Google Cloud project API access and MCC permissions, then retry.",
      readOnly: true,
    });
  }
});

export default router;
