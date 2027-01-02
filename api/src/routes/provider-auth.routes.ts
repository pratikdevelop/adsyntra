import express, { type Request, type Response } from "express";
import { getAuth } from "@clerk/express";

import {
  GOOGLE_ADS_SCOPE,
  createGoogleOAuthClient,
  exchangeGoogleAuthorizationCode,
} from "../config/google.js";

import {
  getMetaOAuthConfig,
} from "../config/meta.js";

import {
  saveProviderTokens,
  saveProviderAccounts,
} from "../utils/connection-storage.utils.js";

import { getProviderAccessToken } from "../utils/provider-token.utils.js";
import {
  GoogleAdsApiRequestError,
  isExplicitGoogleNoAccountError,
  listAccessibleGoogleAdsCustomers,
  requestGoogleAdsJson,
} from "../services/google-ads-api-request.service.js";

import {
  createProviderOAuthState,
  consumeProviderOAuthState,
} from "../services/oauth/provider-oauth-state.service.js";
import {
  setProviderOAuthBrowserBindingCookie,
  consumeProviderOAuthBrowserBindingCookie,
} from "../services/oauth/provider-oauth-browser-binding.js";
import {
  assertOnboardingProviderCanConnect,
  markOnboardingProviderConnected,
} from "../services/onboarding/onboarding-oauth.service.js";
import {
  markOnboardingProviderDiscovered,
} from "../services/onboarding/onboarding-account-discovery.service.js";

const router = express.Router();

function safeOAuthErrorMetadata(error: unknown): { errorName: string } {
  return {
    errorName: error instanceof Error ? error.name : typeof error,
  };
}

const FRONTEND_URL =
  process.env.FRONTEND_URL || "http://localhost:3000";

const MAX_META_AD_ACCOUNTS = 1000;

type OAuthProvider = "googleAds" | "metaAds";
type FrontendProvider = "google" | "meta";

interface OAuthState {
  userId: string;
  provider: OAuthProvider;
  onboardingRunId: string | null;
}

interface MetaTokenResponse {
  access_token: string;
  token_type?: string;
  expires_in?: number;
}

interface MetaAdAccount {
  id?: string;
  account_id?: string;
  name?: string;
  account_status?: number;
  currency?: string;
  timezone_name?: string;
  timezone_id?: number;
  business?: { id?: string; name?: string };
  [key: string]: unknown;
}

interface MetaAdAccountsResponse {
  data?: MetaAdAccount[];
  paging?: {
    next?: string;
    cursors?: {
      after?: string;
    };
  };
}

interface MetaApiErrorResponse {
  error?: {
    message?: string;
    type?: string;
    code?: number;
  };
}

interface GoogleAccessibleCustomersResponse {
  resourceNames?: string[];
  [key: string]: unknown;
}


interface GoogleAdsSearchResponse {
  results?: Array<{
    customer?: {
      id?: string | number;
      descriptiveName?: string;
      currencyCode?: string;
      timeZone?: string;
      manager?: boolean;
      status?: string;
    };
    customerClient?: {
      id?: string | number;
      clientCustomer?: string;
      level?: number;
      manager?: boolean;
      descriptiveName?: string;
      currencyCode?: string;
      timeZone?: string;
      status?: string;
    };
  }>;
  nextPageToken?: string;
}

interface GoogleDiscoveredAccount {
  id: string;
  resourceName: string;
  customerId: string;
  name: string;
  currency?: string | null;
  currencyCode?: string | null;
  timezone?: string | null;
  timeZone?: string | null;
  isManager: boolean | null;
  accountStatus?: string | null;
  source: "DIRECT_ACCESS" | "MANAGER_HIERARCHY";
}

const GOOGLE_ADS_API_VERSION = "v26";
const MAX_GOOGLE_ROOT_CUSTOMERS = 500;
const MAX_GOOGLE_DISCOVERED_ACCOUNTS = 2000;

function normalizeGoogleCustomerId(value: string | number | undefined): string | null {
  if (value === undefined || value === null) return null;

  const raw = String(value).trim();
  const match = raw.match(/^(?:customers\/)?(\d{6,20})$/);

  return match?.[1] ?? null;
}

function googleResourceName(customerId: string): string {
  return `customers/${customerId}`;
}


async function searchGoogleAds<T>(
  accessToken: string,
  customerId: string,
  query: string,
): Promise<T[]> {
  const normalizedCustomerId = normalizeGoogleCustomerId(customerId);

  if (!normalizedCustomerId) {
    throw new Error("Google Ads customer ID is invalid.");
  }

  const results: T[] = [];
  let pageToken: string | undefined;

  while (true) {
    const page = await requestGoogleAdsJson<{
      results?: T[];
      nextPageToken?: string;
    }>({
      url: "https://googleads.googleapis.com/" + GOOGLE_ADS_API_VERSION +
        "/customers/" + normalizedCustomerId + "/googleAds:search",
      method: "POST",
      accessToken,
      body: {
        query,
        ...(pageToken ? { pageToken } : {}),
      },
      timeoutMs: 30_000,
    });

    if (Array.isArray(page.results)) {
      results.push(...page.results);
    }

    if (!page.nextPageToken) break;

    if (results.length >= MAX_GOOGLE_DISCOVERED_ACCOUNTS) {
      throw new Error(
        `Google Ads account discovery exceeded the ${MAX_GOOGLE_DISCOVERED_ACCOUNTS} account safety limit.`,
      );
    }

    pageToken = page.nextPageToken;
  }

  return results;
}

function mapGoogleAccount(
  customerId: string,
  fields: {
    descriptiveName?: string;
    currencyCode?: string;
    timeZone?: string;
    manager?: boolean;
    status?: string;
  },
  source: "DIRECT_ACCESS" | "MANAGER_HIERARCHY",
): GoogleDiscoveredAccount {
  const resourceName = googleResourceName(customerId);

  return {
    id: resourceName,
    resourceName,
    customerId,
    name: fields.descriptiveName?.trim() || `Google Ads ${customerId}`,
    currency: fields.currencyCode ?? null,
    currencyCode: fields.currencyCode ?? null,
    timezone: fields.timeZone ?? null,
    timeZone: fields.timeZone ?? null,
    isManager: typeof fields.manager === "boolean" ? fields.manager : null,
    accountStatus: fields.status ?? null,
    source,
  };
}

/**
 * List customers directly accessible to the OAuth identity, then expand
 * manager-account hierarchies to include advertiser/client accounts.
 *
 * ListAccessibleCustomers intentionally returns only direct access roots.
 * It does not enumerate indirect clients under a manager account.
 */

async function discoverGoogleAdsAccounts(
  accessToken: string,
): Promise<{
  accessibleCustomerResourceNames: string[];
  accounts: GoogleDiscoveredAccount[];
  managerAccountsExpanded: number;
  warnings: string[];
}> {
  // Use an explicit OAuth Bearer header for ListAccessibleCustomers.
  let accessibleCustomerResourceNames: string[] = [];

  try {
    const response = await listAccessibleGoogleAdsCustomers(
      accessToken,
    );
    accessibleCustomerResourceNames = response.resourceNames.filter(
      (value) => Boolean(normalizeGoogleCustomerId(value)),
    );
    console.info("Google Ads accessible customers result:", {
      customerCount: accessibleCustomerResourceNames.length,
    });
  } catch (error: unknown) {
    if (error instanceof GoogleAdsApiRequestError) {
      console.error("Google Ads ListAccessibleCustomers failed:", {
        httpStatus: error.httpStatus,
        apiCode: error.apiCode,
        apiStatus: error.apiStatus,
        requestId: error.requestId,
      });
      throw error;
    }
    throw new Error(
      "Google Ads could not list accessible customers: " +
        (error instanceof Error ? error.message : "Unknown Google Ads API error."),
    );
  }

  // Step 2: Apply the account discovery safety limit.
  if (
    accessibleCustomerResourceNames.length >
    MAX_GOOGLE_ROOT_CUSTOMERS
  ) {
    throw new Error(
      `Google returned more than ${MAX_GOOGLE_ROOT_CUSTOMERS} directly accessible customers. Narrow account access before syncing.`,
    );
  }

  const accountMap = new Map<string, GoogleDiscoveredAccount>();
  const warnings: string[] = [];

  let managerAccountsExpanded = 0;

  // Step 3: Load details for each directly accessible account.
  for (const resourceName of accessibleCustomerResourceNames) {
    const customerId = normalizeGoogleCustomerId(resourceName);

    if (!customerId) {
      continue;
    }

    let customerDetails: Array<{
      customer?: NonNullable<
        GoogleAdsSearchResponse["results"]
      >[number]["customer"];
    }> = [];

    try {
      customerDetails = await searchGoogleAds<
        NonNullable<
          GoogleAdsSearchResponse["results"]
        >[number]
      >(
        accessToken,
        customerId,
        [
          "SELECT customer.id, customer.descriptive_name,",
          "customer.currency_code, customer.time_zone,",
          "customer.manager, customer.status",
          "FROM customer",
        ].join(" "),
      );
    } catch (error) {
      if (error instanceof GoogleAdsApiRequestError && error.httpStatus === 401) throw error;
      warnings.push(
        `Could not load details for Google Ads account ${customerId}: ${error instanceof Error
          ? error.message
          : "Unknown lookup error."
        }`,
      );
    }

    const customer = customerDetails?.[0]?.customer;

    accountMap.set(
      customerId,
      mapGoogleAccount(
        customerId,
        customer ?? {},
        "DIRECT_ACCESS",
      ),
    );

    // Step 4: Expand manager account hierarchy.
    if (customer?.manager !== true) {
      continue;
    }

    managerAccountsExpanded += 1;

    try {
      const hierarchyRows = await searchGoogleAds<
        NonNullable<
          GoogleAdsSearchResponse["results"]
        >[number]
      >(
        accessToken,
        customerId,
        [
          "SELECT customer_client.id, customer_client.client_customer,",
          "customer_client.level, customer_client.manager,",
          "customer_client.descriptive_name, customer_client.currency_code,",
          "customer_client.time_zone, customer_client.status",
          "FROM customer_client",
        ].join(" "),
      );

      for (const row of hierarchyRows) {
        const client = row.customerClient;

        const clientId =
          normalizeGoogleCustomerId(client?.id) ??
          normalizeGoogleCustomerId(client?.clientCustomer);

        if (!clientId) {
          continue;
        }

        accountMap.set(
          clientId,
          mapGoogleAccount(
            clientId,
            {
              descriptiveName: client?.descriptiveName,
              currencyCode: client?.currencyCode,
              timeZone: client?.timeZone,
              manager: client?.manager,
              status: client?.status,
            },
            "MANAGER_HIERARCHY",
          ),
        );

        if (
          accountMap.size >
          MAX_GOOGLE_DISCOVERED_ACCOUNTS
        ) {
          throw new Error(
            `Google Ads account discovery exceeded the ${MAX_GOOGLE_DISCOVERED_ACCOUNTS} account safety limit.`,
          );
        }
      }
    } catch (error) {
      if (error instanceof GoogleAdsApiRequestError && error.httpStatus === 401) throw error;
      warnings.push(
        `Manager account ${customerId} was found, but its client-account hierarchy could not be fully loaded: ${error instanceof Error
          ? error.message
          : "Unknown hierarchy error."
        }`,
      );
    }
  }

  // Step 5: Return the discovered accounts.
  return {
    accessibleCustomerResourceNames,
    accounts: Array.from(accountMap.values()),
    managerAccountsExpanded,
    warnings,
  };
}


async function discoverGoogleAdsAccountsWithEmptyFallback(
  accessToken: string,
): ReturnType<typeof discoverGoogleAdsAccounts> {
  try {
    return await discoverGoogleAdsAccounts(accessToken);
  } catch (error) {
    if (!isExplicitGoogleNoAccountError(error)) throw error;

    console.info("Google Ads explicitly reported no accessible account; using the beginner account-creation path.", {
      httpStatus: error.httpStatus,
      apiStatus: error.apiStatus,
      requestId: error.requestId,
    });

    return {
      accessibleCustomerResourceNames: [],
      accounts: [],
      managerAccountsExpanded: 0,
      warnings: [],
    };
  }
}

// ------------------------------------------------------------------
// PERSISTENT OAUTH STATE
// ------------------------------------------------------------------

async function createOAuthState(
  userId: string,
  provider: OAuthProvider,
  onboardingRunId?: string,
): Promise<string> {
  return createProviderOAuthState(userId, provider, onboardingRunId);
}

async function consumeOAuthState(
  state: string,
  expectedProvider: OAuthProvider,
): Promise<OAuthState | null> {
  const consumed = await consumeProviderOAuthState(state, expectedProvider);
  if (!consumed) return null;

  return {
    userId: consumed.clerkUserId,
    provider: expectedProvider,
    onboardingRunId: consumed.onboardingRunId,
  };
}

function createMetaAuthorizationUrl(state: string): string {
  const config = getMetaOAuthConfig();

  const url = new URL(
    `https://www.facebook.com/${config.graphApiVersion}/dialog/oauth`
  );

  url.searchParams.set("client_id", config.appId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("config_id", config.loginConfigId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);

  return url.toString();
}
// ------------------------------------------------------------------
// COMMON HELPERS
// ------------------------------------------------------------------

function getAuthenticatedUserId(req: Request): string | null {
  const auth = getAuth(req);

  if (!auth.isAuthenticated || !auth.userId) {
    return null;
  }

  return auth.userId;
}

function getFrontendProviderUrl(
  provider: FrontendProvider,
  status: "connected" | "error" | "reauthorization_required",
  accountSync?: "success" | "error",
  onboardingRunId?: string | null,
): string {
  // OAuth started from onboarding returns to Phase 3 so connection,
  // discovery, account selection and eligibility stay in one workspace.
  const returnPath = onboardingRunId
    ? "/onboarding/assets"
    : "/dashboard/provider";
  const url = new URL(returnPath, FRONTEND_URL);

  url.searchParams.set(provider, status);

  if (accountSync) {
    url.searchParams.set(`${provider}Accounts`, accountSync);
  }

  if (onboardingRunId) {
    url.searchParams.set("onboardingRunId", onboardingRunId);
  }

  return url.toString();
}

async function getOptionalOnboardingRunId(
  req: Request,
  userId: string,
  provider: OAuthProvider,
): Promise<string | undefined> {
  const rawRunId = req.query.onboardingRunId;

  if (rawRunId === undefined) return undefined;
  if (typeof rawRunId !== "string" || !rawRunId.trim()) {
    throw new Error("A valid onboardingRunId is required.");
  }

  const onboardingRunId = rawRunId.trim();
  await assertOnboardingProviderCanConnect(userId, onboardingRunId, provider);
  return onboardingRunId;
}

async function requestMetaJson<T>(
  url: URL,
  accessToken?: string,
): Promise<T> {
  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    signal: AbortSignal.timeout(30_000),
  });

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const apiError = body as MetaApiErrorResponse | null;

    const message =
      apiError?.error?.message ||
      `Meta Graph API request failed with status ${response.status}.`;

    throw new Error(message);
  }

  if (!body || typeof body !== "object") {
    throw new Error("Meta returned an invalid API response.");
  }

  return body as T;
}

// ------------------------------------------------------------------
// GOOGLE ADS OAUTH
// ------------------------------------------------------------------

// GET /auth/google
router.get("/google", async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    let onboardingRunId: string | undefined;
    try {
      onboardingRunId = await getOptionalOnboardingRunId(
        req,
        userId,
        "googleAds",
      );
    } catch (error) {
      return res.status(400).json({
        message: error instanceof Error ? error.message : "Invalid onboarding run.",
      });
    }

    const state = await createOAuthState(userId, "googleAds", onboardingRunId);
    setProviderOAuthBrowserBindingCookie(res, "googleAds", state);
    const oauthClient = createGoogleOAuthClient();

    const authUrl = oauthClient.generateAuthUrl({
      access_type: "offline",
      scope: [GOOGLE_ADS_SCOPE, "https://www.googleapis.com/auth/content"],
      include_granted_scopes: true,
      // Force an account chooser for users with multiple Google identities.
      prompt: "select_account consent",
      state,
    });

    return res.json({ authUrl });
  } catch (error) {
    console.error("Google OAuth initiation failed.", safeOAuthErrorMetadata(error));

    return res.status(500).json({
      message: "Unable to start Google authorization.",
    });
  }
});

// GET /auth/google/callback
router.get("/google/callback", async (req: Request, res: Response) => {
  let onboardingRunId: string | null = null;
  try {
    const state = req.query[`state`];
    const googleError = req.query[`error`];
    const code = req.query[`code`];

    if (typeof state !== "string") {
      return res.redirect(getFrontendProviderUrl("google", "error"));
    }

    if (!consumeProviderOAuthBrowserBindingCookie(req, res, "googleAds", state)) {
      return res.redirect(getFrontendProviderUrl("google", "error"));
    }

    const stateData = await consumeOAuthState(state, "googleAds");

    if (!stateData) {
      return res.redirect(getFrontendProviderUrl("google", "error"));
    }
    onboardingRunId = stateData.onboardingRunId;

    if (typeof googleError === "string") {
      return res.redirect(getFrontendProviderUrl("google", "error", undefined, onboardingRunId));
    }

    if (typeof code !== "string") {
      return res.redirect(getFrontendProviderUrl("google", "error", undefined, onboardingRunId));
    }

    const userId = stateData.userId;

    const tokens = await exchangeGoogleAuthorizationCode(code);

    if (!tokens.access_token) {
      return res.redirect(getFrontendProviderUrl("google", "error", undefined, onboardingRunId));
    }

    // Never pair a newly authorized access token with a refresh token
    // from a previously connected Google identity. Google may omit a
    // refresh token when the user has already granted this OAuth client.
    // In that case preserve the existing connection and ask for a fresh
    // grant instead of silently mixing credentials across identities.
    const grantedScopes = typeof tokens.scope === "string"
      ? [...new Set(tokens.scope.split(/\s+/).filter(Boolean))]
      : [];

    if (!grantedScopes.includes(GOOGLE_ADS_SCOPE)) {
      console.error("Google authorization did not grant the Google Ads API scope.");
      return res.redirect(
        getFrontendProviderUrl("google", "error", undefined, onboardingRunId)
      );
    }

    if (!tokens.refresh_token) {
      console.warn("Google authorization did not return a new refresh token; existing credentials were left unchanged.");
      return res.redirect(
        getFrontendProviderUrl("google", "reauthorization_required", undefined, onboardingRunId)
      );
    }

    await saveProviderTokens(userId, "googleAds", {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiryDate:
        typeof tokens.expiry_date === "number"
          ? tokens.expiry_date
          : null,
      scopes: grantedScopes,
    });

    if (onboardingRunId) {
      try {
        await markOnboardingProviderConnected(
          userId,
          onboardingRunId,
          "googleAds",
        );
      } catch (progressError) {
        // OAuth credentials are already stored. A progress-sync failure must
        // not turn a successful provider connection into an OAuth failure.
        console.error(
          "Google onboarding connection progress update failed.",
          safeOAuthErrorMetadata(progressError),
        );
      }
    }

    return res.redirect(
      getFrontendProviderUrl("google", "connected", undefined, onboardingRunId)
    );
  } catch (error) {
    console.error("Google OAuth callback failed.", safeOAuthErrorMetadata(error));

    return res.redirect(
      getFrontendProviderUrl("google", "error", undefined, onboardingRunId)
    );
  }
});

// ------------------------------------------------------------------
// GOOGLE ADS ACCOUNT DISCOVERY
// ------------------------------------------------------------------

// GET /accounts

router.get("/google/accounts", async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    let onboardingRunId: string | undefined;

    try {
      onboardingRunId = await getOptionalOnboardingRunId(
        req,
        userId,
        "googleAds",
      );
    } catch (error) {
      return res.status(400).json({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Invalid onboarding run.",
      });
    }

    // API access is assigned to the Cloud project that owns this OAuth client.

    // Get the user's valid Google Ads access token.
    let accessToken = await getProviderAccessToken(userId, "googleAds");

    if (!accessToken.trim()) {
      return res.status(401).json({
        success: false,
        message: "Google Ads access token is missing. Please reconnect.",
      });
    }

    // If Google rejects a cached token, force one refresh using the saved
    // refresh token and retry discovery exactly once.
    let discovery: Awaited<ReturnType<typeof discoverGoogleAdsAccounts>>;
    try {
      discovery = await discoverGoogleAdsAccountsWithEmptyFallback(accessToken);
    } catch (error) {
      if (!(error instanceof GoogleAdsApiRequestError) || error.httpStatus !== 401) {
        throw error;
      }

      console.warn("Google Ads rejected the cached OAuth token; refreshing once.", {
        requestId: error.requestId,
      });
      accessToken = await getProviderAccessToken(userId, "googleAds", {
        forceRefresh: true,
      });
      discovery = await discoverGoogleAdsAccountsWithEmptyFallback(accessToken);
    }

    // Save accounts belonging to the currently authorized Google identity.
    await saveProviderAccounts(
      userId,
      "googleAds",
      discovery.accounts,
    );

    // Mark Google discovery as completed for this onboarding run.
    if (onboardingRunId) {
      await markOnboardingProviderDiscovered(
        userId,
        onboardingRunId,
        "google",
      );
    }

    if (discovery.accounts.length === 0) {
      return res.status(200).json({
        success: true,
        connected: true,
        status: "no_accounts",
        hasAccounts: false,
        accountCount: 0,
        message:
          "Google authorization succeeded, but this Google user has no directly accessible Google Ads accounts. Create a Google Ads account or ask an administrator to grant this email access to an existing Ads account, then refresh account discovery.",
        nextSteps: [
          "Open https://ads.google.com/ while signed in with the same Google email.",
          "Create a Google Ads account and complete its initial setup if this is a new Google login.",
          "If an Ads account already exists, ask its administrator to add this exact Google email under Access and security.",
          "If access is only through a manager account, make sure the manager account itself is directly accessible to this Google login.",
        ],
        accessibleCustomers: {
          resourceNames: discovery.accessibleCustomerResourceNames,
        },
        accounts: [],
        warnings: discovery.warnings,
      });
    }

    return res.status(200).json({
      success: true,
      connected: true,
      status:
        discovery.warnings.length > 0 ? "partial" : "success",
      hasAccounts: true,
      accountCount: discovery.accounts.length,
      message:
        discovery.warnings.length > 0
          ? "Google Ads accounts were discovered, but some account details or manager clients could not be loaded."
          : "Google Ads account discovery successful.",
      accessibleCustomers: {
        resourceNames: discovery.accessibleCustomerResourceNames,
      },
      managerAccountsExpanded: discovery.managerAccountsExpanded,
      accounts: discovery.accounts,
      warnings: discovery.warnings,
    });
  } catch (error) {
    console.error("Google Ads account discovery failed.", safeOAuthErrorMetadata(error));

    const authenticationRejected =
      error instanceof GoogleAdsApiRequestError && error.httpStatus === 401;
    const providerAccessDenied =
      error instanceof GoogleAdsApiRequestError && error.httpStatus === 403;
    const refreshRejected =
      error instanceof Error && /token refresh failed|refresh token is missing|reconnect Google Ads/i.test(error.message);

    return res.status(authenticationRejected || refreshRejected ? 409 : providerAccessDenied ? 403 : 502).json({
      success: false,
      connected: !authenticationRejected && !refreshRejected,
      status: authenticationRejected || refreshRejected
        ? "reconnect_required"
        : providerAccessDenied
          ? "provider_access_denied"
          : "discovery_error",
      message: authenticationRejected || refreshRejected
        ? "Google Ads rejected the saved OAuth access token even after a refresh attempt. Account discovery did not complete, so AdSyntra cannot determine whether an advertiser account exists. Reconnect the same Google identity and retry discovery."
        : providerAccessDenied
          ? "Google Ads denied this API request. Check the Google Cloud project API access level and the connected identity's permissions. This is not an empty-account result."
          : "Google Ads account discovery failed. Retry the discovery request; no account inventory was treated as empty.",
      ...(error instanceof GoogleAdsApiRequestError && error.requestId
        ? { requestId: error.requestId }
        : {}),
      ...(error instanceof GoogleAdsApiRequestError && error.apiStatus
        ? { apiStatus: error.apiStatus }
        : {}),
    });
  }
});


// ------------------------------------------------------------------
// META ADS OAUTH
// ------------------------------------------------------------------

// GET /auth/meta
router.get("/meta", async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    let onboardingRunId: string | undefined;
    try {
      onboardingRunId = await getOptionalOnboardingRunId(
        req,
        userId,
        "metaAds",
      );
    } catch (error) {
      return res.status(400).json({
        message: error instanceof Error ? error.message : "Invalid onboarding run.",
      });
    }

    const state = await createOAuthState(userId, "metaAds", onboardingRunId);
    setProviderOAuthBrowserBindingCookie(res, "metaAds", state);
    const authUrl = createMetaAuthorizationUrl(state);

    return res.json({ authUrl });
  } catch (error) {
    console.error("Meta OAuth initiation failed.", safeOAuthErrorMetadata(error));

    return res.status(500).json({
      message: "Unable to start Meta authorization.",
    });
  }
});

// ------------------------------------------------------------------
// META TOKEN EXCHANGE
// ------------------------------------------------------------------

async function exchangeMetaAuthorizationCode(
  code: string
): Promise<MetaTokenResponse> {
  const config = getMetaOAuthConfig();

  const url = new URL(
    `https://graph.facebook.com/${config.graphApiVersion}/oauth/access_token`
  );

  url.searchParams.set("client_id", config.appId);
  url.searchParams.set("client_secret", config.appSecret);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("code", code);

  const result = await requestMetaJson<MetaTokenResponse>(url);

  if (!result.access_token) {
    throw new Error("Meta did not return an access token.");
  }

  return result;
}

async function exchangeForLongLivedMetaToken(
  shortLivedAccessToken: string
): Promise<MetaTokenResponse> {
  const config = getMetaOAuthConfig();

  const url = new URL(
    `https://graph.facebook.com/${config.graphApiVersion}/oauth/access_token`
  );

  url.searchParams.set("grant_type", "fb_exchange_token");
  url.searchParams.set("client_id", config.appId);
  url.searchParams.set("client_secret", config.appSecret);
  url.searchParams.set("fb_exchange_token", shortLivedAccessToken);

  const result = await requestMetaJson<MetaTokenResponse>(url);

  if (!result.access_token) {
    throw new Error(
      "Meta did not return a long-lived access token."
    );
  }

  return result;
}

interface MetaPermissionsResponse {
  data?: Array<{
    permission?: string;
    status?: string;
  }>;
}

async function fetchGrantedMetaPermissions(
  accessToken: string,
): Promise<string[]> {
  const config = getMetaOAuthConfig();
  const url = new URL(
    `https://graph.facebook.com/${config.graphApiVersion}/me/permissions`,
  );

  const result = await requestMetaJson<MetaPermissionsResponse>(url, accessToken);

  return (result.data ?? [])
    .filter(
      (item) =>
        item.status === "granted" &&
        typeof item.permission === "string" &&
        item.permission.trim().length > 0,
    )
    .map((item) => item.permission!.trim());
}

// ------------------------------------------------------------------
// META AD ACCOUNT DISCOVERY
// ------------------------------------------------------------------

async function fetchAllMetaAdAccounts(
  accessToken: string
): Promise<Record<string, unknown>[]> {
  const config = getMetaOAuthConfig();

  const accounts: MetaAdAccount[] = [];
  let after: string | undefined;

  while (true) {
    const url = new URL(
      `https://graph.facebook.com/${config.graphApiVersion}/me/adaccounts`
    );

    url.searchParams.set(
      "fields",
      [
        "id",
        "account_id",
        "name",
        "account_status",
        "currency",
        "timezone_name",
        "timezone_id",
        "business{id,name}",
      ].join(",")
    );

    url.searchParams.set("limit", "100");

    if (after) {
      url.searchParams.set("after", after);
    }

    const page =
      await requestMetaJson<MetaAdAccountsResponse>(url, accessToken);

    const pageAccounts = Array.isArray(page.data) ? page.data : [];

    accounts.push(...pageAccounts);

    const hasNextPage = Boolean(page.paging?.next);

    if (!hasNextPage) {
      break;
    }

    if (accounts.length >= MAX_META_AD_ACCOUNTS) {
      throw new Error(
        `Meta account discovery exceeded the ${MAX_META_AD_ACCOUNTS} account limit. No account sync was saved.`
      );
    }

    const nextCursor = page.paging?.cursors?.after;

    if (!nextCursor) {
      throw new Error(
        "Meta returned another account page without a pagination cursor."
      );
    }

    after = nextCursor;
  }

  return accounts
    .filter(
      (account): account is MetaAdAccount & { id: string } =>
        typeof account.id === "string" && account.id.length > 0
    )
    .map((account) => ({
      id: account.id,
      accountId: account.id,
      account_id: account.account_id,
      accountNumber: account.account_id ?? null,
      name: account.name ?? account.id,
      status:
        account.account_status !== undefined
          ? String(account.account_status)
          : "unknown",
      account_status: account.account_status,
      currency: account.currency ?? null,
      timezone: account.timezone_name ?? null,
      timezone_name: account.timezone_name ?? null,
      timezone_id: account.timezone_id ?? null,
      business: account.business?.id
        ? {
            id: String(account.business.id),
            name: account.business.name ?? null,
          }
        : null,
    }));
}

// GET /auth/meta/callback
router.get("/meta/callback", async (req: any, res: any) => {
  let onboardingRunId: string | null = null;
  try {
    const state = req.query[`state`];
    const metaError = req.query[`error`];
    const code = req.query[`code`];

    if (typeof state !== "string") {
      return res.redirect(getFrontendProviderUrl("meta", "error"));
    }

    if (!consumeProviderOAuthBrowserBindingCookie(req, res, "metaAds", state)) {
      return res.redirect(getFrontendProviderUrl("meta", "error"));
    }

    const stateData = await consumeOAuthState(state, "metaAds");

    if (!stateData) {
      return res.redirect(getFrontendProviderUrl("meta", "error"));
    }
    onboardingRunId = stateData.onboardingRunId;

    if (typeof metaError === "string") {
      return res.redirect(getFrontendProviderUrl("meta", "error", undefined, onboardingRunId));
    }

    if (typeof code !== "string") {
      return res.redirect(getFrontendProviderUrl("meta", "error", undefined, onboardingRunId));
    }

    const userId = stateData.userId;

    const shortLivedToken =
      await exchangeMetaAuthorizationCode(code);

    let finalToken = shortLivedToken;

    // Long-lived token exchange is attempted, but a temporary
    // exchange failure does not discard a valid short-lived token.
    try {
      finalToken = await exchangeForLongLivedMetaToken(
        shortLivedToken.access_token
      );
    } catch (error) {
      console.warn(
        "Meta long-lived token exchange failed; retaining the token returned by the initial exchange.",
        safeOAuthErrorMetadata(error),
      );
    }

    const expiryDate =
      typeof finalToken.expires_in === "number"
        ? Date.now() + finalToken.expires_in * 1000
        : null;

    // Read the permissions Meta actually granted. Permission lookup is
    // best-effort; it must not discard an otherwise valid OAuth token.
    let grantedMetaScopes: string[] | undefined;
    try {
      grantedMetaScopes = await fetchGrantedMetaPermissions(finalToken.access_token);
    } catch (permissionError) {
      console.warn(
        "Meta connected, but granted permissions could not be loaded.",
        safeOAuthErrorMetadata(permissionError),
      );
    }

    // Persist the token before account discovery. A discovery failure
    // should not undo a successful OAuth connection.
    await saveProviderTokens(userId, "metaAds", {
      accessToken: finalToken.access_token,
      refreshToken: null,
      expiryDate,
      scopes: grantedMetaScopes,
    });

    if (onboardingRunId) {
      try {
        await markOnboardingProviderConnected(
          userId,
          onboardingRunId,
          "metaAds",
        );
      } catch (progressError) {
        // Token persistence succeeded; preserve the successful OAuth result.
        console.error(
          "Meta onboarding connection progress update failed.",
          safeOAuthErrorMetadata(progressError),
        );
      }
    }

    try {
      const accounts = await fetchAllMetaAdAccounts(
        finalToken.access_token
      );

      await saveProviderAccounts(
        userId,
        "metaAds",
        accounts
      );

      if (onboardingRunId) {
        try {
          await markOnboardingProviderDiscovered(userId, onboardingRunId, "meta");
        } catch (progressError) {
          console.error(
            "Meta ad accounts were saved, but onboarding discovery state update failed.",
            safeOAuthErrorMetadata(progressError),
          );
        }
      }

      return res.redirect(
        getFrontendProviderUrl("meta", "connected", "success", onboardingRunId)
      );
    } catch (accountError) {
      console.error(
        "Meta connected, but ad account discovery failed.",
        safeOAuthErrorMetadata(accountError),
      );

      return res.redirect(
        getFrontendProviderUrl("meta", "connected", "error", onboardingRunId)
      );
    }
  } catch (error) {
    console.error("Meta OAuth callback failed.", safeOAuthErrorMetadata(error));

    return res.redirect(
      getFrontendProviderUrl("meta", "error", undefined, onboardingRunId)
    );
  }
});

// ------------------------------------------------------------------
// META ADS ACCOUNT REFRESH
// ------------------------------------------------------------------

// GET /meta/accounts
router.get("/meta/accounts", async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    let onboardingRunId: string | undefined;
    try {
      onboardingRunId = await getOptionalOnboardingRunId(
        req,
        userId,
        "metaAds",
      );
    } catch (error) {
      return res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : "Invalid onboarding run.",
      });
    }

    const accessToken = await getProviderAccessToken(
      userId,
      "metaAds"
    );

    const accounts = await fetchAllMetaAdAccounts(accessToken);

    await saveProviderAccounts(
      userId,
      "metaAds",
      accounts
    );

    if (onboardingRunId) {
      await markOnboardingProviderDiscovered(userId, onboardingRunId, "meta");
    }

    return res.json({
      message: "Meta ad account discovery successful.",
      accounts,
    });
  } catch (error) {
    console.error("Meta ad account discovery failed.", safeOAuthErrorMetadata(error));

    return res.status(500).json({
      message: "Meta ad account discovery failed.",
    });
  }
});


export default router;