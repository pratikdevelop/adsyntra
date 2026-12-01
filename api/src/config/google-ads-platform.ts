export interface GoogleAdsPlatformOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface GoogleAdsPlatformConfig extends GoogleAdsPlatformOAuthConfig {
  managerCustomerId: string;
}

export interface GoogleAdsPlatformReadiness {
  status: "disabled" | "configuration_required" | "ready";
  provisioningEnabled: boolean;
  managerCustomerId: string | null;
  missingVariables: string[];
  configurationErrors: string[];
}

function validateRedirectUri(redirectUri: string): string | null {
  try {
    const parsed = new URL(redirectUri);
    if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") {
      return "GOOGLE_ADS_PLATFORM_REDIRECT_URI must use HTTPS outside localhost.";
    }
    return null;
  } catch {
    return "GOOGLE_ADS_PLATFORM_REDIRECT_URI must be a valid URL.";
  }
}

/**
 * OAuth config is independent of the provisioning switch so an operator can
 * authorize and verify MCC access before account provisioning is enabled.
 * The refresh token is stored in the encrypted platform credential collection.
 */
export function getGoogleAdsPlatformOAuthConfig(
  env: NodeJS.ProcessEnv = process.env,
): GoogleAdsPlatformOAuthConfig {
  const clientId = env.GOOGLE_ADS_PLATFORM_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_ADS_PLATFORM_CLIENT_SECRET?.trim();
  const redirectUri = env.GOOGLE_ADS_PLATFORM_REDIRECT_URI?.trim();

  const missing = [
    !clientId ? "GOOGLE_ADS_PLATFORM_CLIENT_ID" : null,
    !clientSecret ? "GOOGLE_ADS_PLATFORM_CLIENT_SECRET" : null,
    !redirectUri ? "GOOGLE_ADS_PLATFORM_REDIRECT_URI" : null,
  ].filter((value): value is string => Boolean(value));

  if (missing.length > 0) {
    throw new Error("Google Ads platform OAuth configuration is missing: " + missing.join(", "));
  }

  const redirectError = validateRedirectUri(redirectUri!);
  if (redirectError) throw new Error(redirectError);

  return { clientId: clientId!, clientSecret: clientSecret!, redirectUri: redirectUri! };
}

export function getGoogleAdsPlatformOperatorUserIds(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  return (env.GOOGLE_ADS_PLATFORM_OPERATOR_CLERK_USER_IDS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

export function isGoogleAdsPlatformOperator(
  clerkUserId: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!clerkUserId.trim()) return false;
  return getGoogleAdsPlatformOperatorUserIds(env).includes(clerkUserId.trim());
}

export function getGoogleAdsPlatformManagerCustomerId(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = env.GOOGLE_ADS_PLATFORM_MCC_CUSTOMER_ID?.trim() ?? "";
  const normalized = raw.replace(/-/g, "");
  if (!/^\d{6,20}$/.test(normalized)) {
    throw new Error("GOOGLE_ADS_PLATFORM_MCC_CUSTOMER_ID is missing or invalid.");
  }
  return normalized;
}

/** Reports environment completeness only; it does not verify provider access. */
export function getGoogleAdsPlatformReadiness(
  env: NodeJS.ProcessEnv = process.env,
): GoogleAdsPlatformReadiness {
  const required = [
    "GOOGLE_ADS_PLATFORM_MCC_CUSTOMER_ID",
    "GOOGLE_ADS_PLATFORM_CLIENT_ID",
    "GOOGLE_ADS_PLATFORM_CLIENT_SECRET",
    "GOOGLE_ADS_PLATFORM_REDIRECT_URI",
    "GOOGLE_ADS_PLATFORM_OPERATOR_CLERK_USER_IDS",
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
    const redirectError = validateRedirectUri(redirectUri);
    if (redirectError) configurationErrors.push(redirectError);
  }

  const provisioningEnabled =
    env.GOOGLE_ADS_PLATFORM_PROVISIONING_ENABLED?.trim().toLowerCase() === "true";
  const configComplete = missingVariables.length === 0 && configurationErrors.length === 0;

  return {
    status: !provisioningEnabled
      ? "disabled"
      : configComplete
        ? "ready"
        : "configuration_required",
    provisioningEnabled,
    managerCustomerId: /^\d{6,20}$/.test(managerCustomerId) ? managerCustomerId : null,
    missingVariables,
    configurationErrors,
  };
}

/** Does not return or serialize tokens; secrets are resolved only in trusted backend services. */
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
    ...getGoogleAdsPlatformOAuthConfig(env),
  };
}
