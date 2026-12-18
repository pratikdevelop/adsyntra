
function getRequiredEnv(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}


export interface  MetaaUthState { 
  authId: string;
  

}
export interface MetaOAuthConfig {
  appId: string;
  appSecret: string;
  loginConfigId: string;
  redirectUri: string;
  graphApiVersion: string;
  sessionSecret: string;
  frontendUrl: string;
}

export interface MetaProvisioningFeatureFlags {
  businessPortfolioCreationEnabled: boolean;
  adAccountCreationEnabled: boolean;
}

/**
 * Provider-side asset creation is fail-closed. These switches must remain off
 * until app access, external-user permissions and authorised provider tests
 * have been verified.
 */
export function getMetaProvisioningFeatureFlags(
  env: NodeJS.ProcessEnv = process.env,
): MetaProvisioningFeatureFlags {
  const enabled = (name: string): boolean =>
    env[name]?.trim().toLowerCase() === "true";

  return {
    businessPortfolioCreationEnabled: enabled("META_BUSINESS_CREATION_ENABLED"),
    adAccountCreationEnabled: enabled("META_AD_ACCOUNT_CREATION_ENABLED"),
  };
}

/**
 * One API-version source for the production Meta Graph/Marketing API flow.
 * META_GRAPH_API_VERSION is canonical; META_ADS_API_VERSION remains a
 * backwards-compatible fallback for older deployments.
 */
export function getMetaGraphApiVersion(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const graphApiVersion =
    env.META_GRAPH_API_VERSION?.trim() ||
    env.META_ADS_API_VERSION?.trim() ||
    "v26.0";

  if (!/^v\\d+\\.\\d+$/.test(graphApiVersion)) {
    throw new Error("META_GRAPH_API_VERSION must look like v26.0.");
  }

  return graphApiVersion;
}

export function getMetaOAuthConfig(): MetaOAuthConfig {
  const graphApiVersion = getMetaGraphApiVersion();

  if (!/^v\d+\.\d+$/.test(graphApiVersion)) {
    throw new Error("META_GRAPH_API_VERSION must look like v26.0");
  }

  const redirectUri = getRequiredEnv("META_REDIRECT_URI");
  const frontendUrl = getRequiredEnv("FRONTEND_URL");

  try {
    new URL(redirectUri);
    new URL(frontendUrl);
  } catch {
    throw new Error("META_REDIRECT_URI and FRONTEND_URL must be valid URLs");
  }

  return {
    appId: getRequiredEnv("META_APP_ID"),
    appSecret: getRequiredEnv("META_APP_SECRET"),
    loginConfigId: getRequiredEnv("META_LOGIN_CONFIG_ID"),
    redirectUri,
    graphApiVersion,
    sessionSecret: getRequiredEnv("SESSION_SECRET"),
    frontendUrl,
  };
}
