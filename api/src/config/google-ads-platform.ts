export interface GoogleAdsPlatformConfig {
  managerCustomerId: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  refreshToken: string;
  developerToken: string;
}

export interface GoogleAdsPlatformReadiness {
  status: "disabled" | "configuration_required" | "ready";
  provisioningEnabled: boolean;
  managerCustomerId: string | null;
  missingVariables: string[];
  configurationErrors: string[];
}

/**
 * Inspect the separate AdSyntra operator identity used for MCC provisioning.
 * This reports configuration completeness only; it does not prove that the
 * MCC, OAuth identity or developer-token access has been approved by Google.
 */
export function getGoogleAdsPlatformReadiness(
  env: NodeJS.ProcessEnv = process.env,
): GoogleAdsPlatformReadiness {
  const required = [
    "GOOGLE_ADS_PLATFORM_MCC_CUSTOMER_ID",
    "GOOGLE_ADS_PLATFORM_CLIENT_ID",
    "GOOGLE_ADS_PLATFORM_CLIENT_SECRET",
    "GOOGLE_ADS_PLATFORM_REDIRECT_URI",
    "GOOGLE_ADS_PLATFORM_REFRESH_TOKEN",
    "GOOGLE_ADS_PLATFORM_DEVELOPER_TOKEN",
  ] as const;

  const missingVariables = required.filter((name) => !env[name]?.trim());
  const rawManagerId = env.GOOGLE_ADS_PLATFORM_MCC_CUSTOMER_ID?.trim() ?? "";
  const managerCustomerId = rawManagerId.replace(/-/g, "");
  const configurationErrors: string[] = [];

  if (rawManagerId && !/^\d{6,20}$/.test(managerCustomerId)) {
    configurationErrors.push(
      "GOOGLE_ADS_PLATFORM_MCC_CUSTOMER_ID must contain 6–20 digits (hyphens are allowed).",
    );
  }

  const redirectUri = env.GOOGLE_ADS_PLATFORM_REDIRECT_URI?.trim();
  if (redirectUri) {
    try {
      const parsed = new URL(redirectUri);
      if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") {
        configurationErrors.push(
          "GOOGLE_ADS_PLATFORM_REDIRECT_URI must use HTTPS outside localhost.",
        );
      }
    } catch {
      configurationErrors.push(
        "GOOGLE_ADS_PLATFORM_REDIRECT_URI must be a valid URL.",
      );
    }
  }

  const provisioningEnabled =
    env.GOOGLE_ADS_PLATFORM_PROVISIONING_ENABLED?.trim().toLowerCase() === "true";
  const configComplete =
    missingVariables.length === 0 &&
    configurationErrors.length === 0;

  return {
    status: !provisioningEnabled
      ? "disabled"
      : configComplete
        ? "ready"
        : "configuration_required",
    provisioningEnabled,
    managerCustomerId: /^\d{6,20}$/.test(managerCustomerId)
      ? managerCustomerId
      : null,
    missingVariables,
    configurationErrors,
  };
}

/**
 * Returns platform secrets only to trusted backend code after the operator
 * gate and config checks pass. Never serialize or log this value.
 */
export function getGoogleAdsPlatformConfig(
  env: NodeJS.ProcessEnv = process.env,
): GoogleAdsPlatformConfig {
  const readiness = getGoogleAdsPlatformReadiness(env);

  if (readiness.status === "disabled") {
    throw new Error("Google Ads platform account provisioning is disabled.");
  }
  if (readiness.status !== "ready" || !readiness.managerCustomerId) {
    throw new Error(
      "Google Ads platform account provisioning is not configured. Missing: " +
      [...readiness.missingVariables, ...readiness.configurationErrors].join("; "),
    );
  }

  return {
    managerCustomerId: readiness.managerCustomerId,
    clientId: env.GOOGLE_ADS_PLATFORM_CLIENT_ID!.trim(),
    clientSecret: env.GOOGLE_ADS_PLATFORM_CLIENT_SECRET!.trim(),
    redirectUri: env.GOOGLE_ADS_PLATFORM_REDIRECT_URI!.trim(),
    refreshToken: env.GOOGLE_ADS_PLATFORM_REFRESH_TOKEN!.trim(),
    developerToken: env.GOOGLE_ADS_PLATFORM_DEVELOPER_TOKEN!.trim(),
  };
}
