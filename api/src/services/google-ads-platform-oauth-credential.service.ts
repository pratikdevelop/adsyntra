import { OAuth2Client } from "google-auth-library";

import GoogleAdsPlatformOAuthCredentialModel from "../models/google-ads-platform-oauth-credential.model.js";
import { getGoogleAdsPlatformOAuthConfig } from "../config/google-ads-platform.js";
import { GOOGLE_ADS_SCOPE } from "../config/google.js";
import { decryptSecret, encryptSecret } from "../utils/encrypted-secret.utils.js";

export interface GoogleAdsPlatformOAuthStatus {
  connected: boolean;
  authorizedByClerkUserId: string | null;
  authorizedAt: string | null;
  scopes: string[];
  validatedManagerCustomerId: string | null;
  lastValidatedAt: string | null;
}

export async function saveGoogleAdsPlatformOAuthCredential(input: {
  clerkUserId: string;
  refreshToken?: string | null;
  scopes: string[];
}): Promise<void> {
  const clerkUserId = input.clerkUserId.trim();
  if (!clerkUserId) throw new Error("An authenticated platform operator is required.");

  const scopes = [...new Set(input.scopes.map((scope) => scope.trim()).filter(Boolean))];
  if (!scopes.includes(GOOGLE_ADS_SCOPE)) {
    throw new Error("The platform OAuth grant does not include the Google Ads API scope.");
  }

  // Never reuse a previous operator's token when Google omits a new one.
  // The account selected during this OAuth attempt may be different.
  const rawRefreshToken = input.refreshToken?.trim();
  if (!rawRefreshToken) {
    throw new Error("Google did not issue a platform refresh token. Revoke AdSyntra's existing Google app grant if needed, then authorize again.");
  }
  const refreshToken = encryptSecret(rawRefreshToken);

  await GoogleAdsPlatformOAuthCredentialModel.findOneAndUpdate(
    { credentialKey: "googleAdsPlatform" },
    {
      $set: {
        authorizedByClerkUserId: clerkUserId,
        refreshToken,
        scopes,
        authorizedAt: new Date(),
        validatedManagerCustomerId: null,
        lastValidatedAt: null,
      },
    },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  ).exec();
}

export async function getGoogleAdsPlatformOAuthStatus(): Promise<GoogleAdsPlatformOAuthStatus> {
  const credential = await GoogleAdsPlatformOAuthCredentialModel.findOne({
    credentialKey: "googleAdsPlatform",
  })
    .select("authorizedByClerkUserId authorizedAt scopes validatedManagerCustomerId lastValidatedAt")
    .lean()
    .exec();

  if (!credential) {
    return {
      connected: false,
      authorizedByClerkUserId: null,
      authorizedAt: null,
      scopes: [],
      validatedManagerCustomerId: null,
      lastValidatedAt: null,
    };
  }

  return {
    connected: true,
    authorizedByClerkUserId: credential.authorizedByClerkUserId,
    authorizedAt: credential.authorizedAt?.toISOString() ?? null,
    scopes: credential.scopes ?? [],
    validatedManagerCustomerId: credential.validatedManagerCustomerId ?? null,
    lastValidatedAt: credential.lastValidatedAt?.toISOString() ?? null,
  };
}

async function getStoredGoogleAdsPlatformRefreshToken(): Promise<string> {
  const credential = await GoogleAdsPlatformOAuthCredentialModel.findOne({
    credentialKey: "googleAdsPlatform",
  }).select("+refreshToken").exec();

  if (!credential?.refreshToken) {
    throw new Error("AdSyntra's Google Ads platform account has not been authorized.");
  }
  return decryptSecret(credential.refreshToken);
}

/** Obtain a short-lived access token using the separately encrypted platform refresh token. */
export async function getGoogleAdsPlatformAccessToken(): Promise<string> {
  const config = getGoogleAdsPlatformOAuthConfig();
  const refreshToken = await getStoredGoogleAdsPlatformRefreshToken();
  const oauthClient = new OAuth2Client(config.clientId, config.clientSecret, config.redirectUri);
  oauthClient.setCredentials({ refresh_token: refreshToken });

  try {
    const result = await oauthClient.getAccessToken();
    const accessToken = (result.token ?? oauthClient.credentials.access_token ?? "").trim();
    if (!accessToken) throw new Error("Google did not return a platform access token.");

    const rotatedRefreshToken = oauthClient.credentials.refresh_token;
    if (rotatedRefreshToken && rotatedRefreshToken !== refreshToken) {
      await GoogleAdsPlatformOAuthCredentialModel.updateOne(
        { credentialKey: "googleAdsPlatform" },
        { $set: { refreshToken: encryptSecret(rotatedRefreshToken) } },
      ).exec();
    }
    return accessToken;
  } catch {
    throw new Error("Google Ads platform token refresh failed. Reauthorize the AdSyntra MCC connection.");
  }
}

export async function markGoogleAdsPlatformOAuthValidated(
  managerCustomerId: string,
): Promise<void> {
  const result = await GoogleAdsPlatformOAuthCredentialModel.updateOne(
    { credentialKey: "googleAdsPlatform" },
    { $set: { validatedManagerCustomerId: managerCustomerId, lastValidatedAt: new Date() } },
  ).exec();

  if (result.matchedCount !== 1) {
    throw new Error("Google Ads platform OAuth credential is not authorized.");
  }
}
