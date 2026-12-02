/**
 * Google Ads API access is assigned to the Google Cloud project that owns the
 * OAuth client. This is intentionally configured server-side and defaults to
 * the project's last confirmed state (Explorer) so account-creation methods
 * remain blocked unless an operator updates the value after checking Google
 * Ads API Overview.
 */
export const GOOGLE_ADS_API_ACCESS_LEVELS = [
  "TEST",
  "EXPLORER",
  "BASIC",
  "STANDARD",
] as const;

export type GoogleAdsApiAccessLevel =
  (typeof GOOGLE_ADS_API_ACCESS_LEVELS)[number] | "UNKNOWN";

export function getGoogleAdsApiAccessLevel(
  env: NodeJS.ProcessEnv = process.env,
): GoogleAdsApiAccessLevel {
  const raw = env.GOOGLE_ADS_API_ACCESS_LEVEL?.trim().toUpperCase();

  // Current confirmed project state is Explorer. Missing configuration must
  // fail closed rather than silently enabling a restricted provider method.
  if (!raw) return "EXPLORER";

  return GOOGLE_ADS_API_ACCESS_LEVELS.includes(
    raw as (typeof GOOGLE_ADS_API_ACCESS_LEVELS)[number],
  )
    ? raw as (typeof GOOGLE_ADS_API_ACCESS_LEVELS)[number]
    : "UNKNOWN";
}

/**
 * This customer-facing production onboarding flow only enables Google client
 * account creation/linking once Basic or Standard access is confirmed.
 */
export function canUseGoogleAdsAccountCreationMethods(
  accessLevel: GoogleAdsApiAccessLevel,
): boolean {
  return accessLevel === "BASIC" || accessLevel === "STANDARD";
}

export function googleAdsAccountCreationAccessMessage(
  accessLevel: GoogleAdsApiAccessLevel,
): string {
  if (accessLevel === "UNKNOWN") {
    return "AdSyntra could not confirm the Google Ads API access level configured for its Google Cloud project. No account-creation API request was sent. Confirm the access level in Google Ads API Overview before enabling this operation.";
  }
  if (accessLevel === "TEST") {
    return "AdSyntra's Google Ads API project has Test access, which is limited to test accounts. Customer-facing production account creation is disabled. Basic or Standard access is required for this flow. No account-creation API request was sent.";
  }

  return `AdSyntra's Google Ads API project currently has ${accessLevel} access. Google restricts account creation and linking methods at Explorer access; Basic or Standard access is required. No account-creation API request was sent.`;
}
