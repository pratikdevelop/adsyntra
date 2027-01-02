import { createHash } from "node:crypto";

import {
  getGoogleAdsApiAccessLevel,
  canUseGoogleAdsAccountCreationMethods,
  googleAdsAccountCreationAccessMessage,
} from "../../config/google-ads-api-access-level.js";
import {
  getGoogleAdsPlatformManagerCustomerId,
  getGoogleAdsPlatformOperatorUserIds,
  getGoogleAdsPlatformReadiness,
} from "../../config/google-ads-platform.js";
import {
  getGoogleAdsPlatformAccessToken,
  getGoogleAdsPlatformOAuthStatus,
} from "../google-ads-platform-oauth-credential.service.js";
import {
  GOOGLE_ADS_API_VERSION,
  GoogleAdsApiRequestError,
  requestGoogleAdsJson,
} from "../google-ads-api-request.service.js";
import {
  getMetaProvisioningFeatureFlags,
  getMetaOAuthConfig,
} from "../../config/meta.js";
import { getProviderAccessToken } from "../../utils/provider-token.utils.js";
import BusinessProfileModel from "../../models/business-profile.model.js";
import { getUserConnection, saveProviderAccounts } from "../../utils/connection-storage.utils.js";
import {
  discoverMetaAssetReadiness,
  type MetaAssetDiscoveryResult,
} from "../meta-asset-discovery.service.js";

export class ProviderProvisioningError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly retryable: boolean,
    readonly outcomeAmbiguous = false,
  ) {
    super(message);
    this.name = "ProviderProvisioningError";
  }
}

export interface ProvisioningAdapterContext {
  clerkUserId: string;
  operationId: string;
  kind: string;
  setupSnapshot: Record<string, unknown>;
}

export interface ProvisioningPreflightResult {
  /** When a prior request already created the marked asset, reuse this ID. */
  existingResourceId?: string;
}

export interface ProvisioningAdapter {
  preflight(context: ProvisioningAdapterContext): Promise<ProvisioningPreflightResult>;
  create(context: ProvisioningAdapterContext): Promise<{ resourceId: string }>;
  inviteCustomer?(context: ProvisioningAdapterContext, resourceId: string): Promise<void>;
  verify(context: ProvisioningAdapterContext, resourceId: string): Promise<void>;
  reconcile(context: ProvisioningAdapterContext): Promise<
    | { resolution: "found"; resourceId: string; message: string }
    | { resolution: "not_found"; message: string }
    | { resolution: "unknown"; message: string }
  >;
}

function requiredString(snapshot: Record<string, unknown>, key: string): string {
  const value = snapshot[key];
  if (typeof value !== "string" || !value.trim()) {
    throw new ProviderProvisioningError(`The ${key} setup value is missing.`, "SETUP_VALUE_MISSING", false);
  }
  return value.trim();
}

function ownerMarker(clerkUserId: string): string {
  return createHash("sha256")
    .update(clerkUserId)
    .digest("hex")
    .slice(0, 8)
    .toUpperCase();
}

function operationMarker(operationId: string): string {
  return operationId.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase();
}

function adSyntraAssetTagPrefix(clerkUserId: string): string {
  return `[AdSyntra-${ownerMarker(clerkUserId)}-`;
}

function googleTaggedName(baseName: string, operationId: string, clerkUserId: string): string {
  const marker = `${adSyntraAssetTagPrefix(clerkUserId)}${operationMarker(operationId)}]`;
  const maxBaseLength = 255 - marker.length - 1;
  return `${baseName.slice(0, maxBaseLength).trim()} ${marker}`;
}

function metaTaggedName(baseName: string, operationId: string, clerkUserId: string): string {
  const marker = `${adSyntraAssetTagPrefix(clerkUserId)}${operationMarker(operationId)}]`;
  const maxBaseLength = 255 - marker.length - 1;
  return `${baseName.slice(0, maxBaseLength).trim()} ${marker}`;
}

function googleCustomerId(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const match = String(value).trim().match(/^(?:customers\/)?(\d{6,20})$/);
  return match?.[1] ?? null;
}

interface GoogleInvitationRow {
  customerUserAccessInvitation?: {
    emailAddress?: string;
    accessRole?: string;
    invitationStatus?: string;
  };
}

async function findGoogleAdminInvitation(input: {
  accessToken: string;
  managerCustomerId: string;
  customerId: string;
  email: string;
}): Promise<"pending" | "accepted" | "other" | "missing"> {
  const escapedEmail = input.email.replace(/'/g, "\\'");
  const query = [
    "SELECT customer_user_access_invitation.email_address,",
    "customer_user_access_invitation.access_role,",
    "customer_user_access_invitation.invitation_status",
    "FROM customer_user_access_invitation",
    `WHERE customer_user_access_invitation.email_address = '${escapedEmail}'`,
  ].join(" ");
  const response = await requestGoogleAdsJson<{ results?: GoogleInvitationRow[] }>({
    url: `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${input.customerId}/googleAds:search`,
    accessToken: input.accessToken,
    loginCustomerId: input.managerCustomerId,
    method: "POST",
    body: { query },
    timeoutMs: 25_000,
  });
  const invitation = response.results?.find((row) => {
    const item = row.customerUserAccessInvitation;
    return item?.emailAddress?.toLowerCase() === input.email.toLowerCase() &&
      item.accessRole === "ADMIN";
  })?.customerUserAccessInvitation;
  if (!invitation) return "missing";
  const status = invitation.invitationStatus?.toUpperCase();
  if (status === "PENDING") return "pending";
  if (status === "ACCEPTED") return "accepted";
  return "other";
}

interface GoogleClientRow {
  customerClient?: {
    id?: string | number;
    descriptiveName?: string;
    currencyCode?: string;
    timeZone?: string;
    status?: string;
    level?: number;
  };
}

async function listGoogleManagerClients(input: {
  accessToken: string;
  managerCustomerId: string;
  descriptiveName?: string;
  ownerTagPrefix?: string;
}): Promise<Array<{ id: string; descriptiveName: string; status: string | null }>> {
  const filters = ["customer_client.level = 1"];
  if (input.descriptiveName) {
    filters.push(`customer_client.descriptive_name = '${input.descriptiveName.replace(/'/g, "\\'")}'`);
  } else if (input.ownerTagPrefix) {
    filters.push(`customer_client.descriptive_name LIKE '%${input.ownerTagPrefix.replace(/'/g, "\\'")}%' `);
  } else {
    throw new Error("A Google Ads client name or AdSyntra owner marker is required for discovery.");
  }

  const query = [
    "SELECT customer_client.id, customer_client.descriptive_name,",
    "customer_client.currency_code, customer_client.time_zone,",
    "customer_client.status, customer_client.level",
    "FROM customer_client",
    `WHERE ${filters.join(" AND ")}`,
  ].join(" ");
  const results: GoogleClientRow[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 10; page += 1) {
    const response = await requestGoogleAdsJson<{
      results?: GoogleClientRow[];
      nextPageToken?: string;
    }>({
      url: `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${input.managerCustomerId}/googleAds:search`,
      accessToken: input.accessToken,
      loginCustomerId: input.managerCustomerId,
      method: "POST",
      body: { query, ...(pageToken ? { pageToken } : {}) },
      timeoutMs: 25_000,
    });
    if (Array.isArray(response.results)) results.push(...response.results);
    if (!response.nextPageToken) break;
    pageToken = response.nextPageToken;
    if (page === 9) {
      throw new ProviderProvisioningError(
        "Google MCC client discovery reached its pagination safety limit.",
        "GOOGLE_CLIENT_DISCOVERY_PAGE_LIMIT",
        false,
      );
    }
  }

  return results.flatMap((row) => {
    const client = row.customerClient;
    const id = googleCustomerId(client?.id);
    const name = client?.descriptiveName;
    if (!id || typeof name !== "string") return [];
    if (input.descriptiveName && name !== input.descriptiveName) return [];
    if (input.ownerTagPrefix && !name.includes(input.ownerTagPrefix)) return [];
    return [{ id, descriptiveName: name, status: client?.status ?? null }];
  });
}

async function googlePlatformContext(): Promise<{
  accessToken: string;
  managerCustomerId: string;
}> {
  const readiness = getGoogleAdsPlatformReadiness();
  if (!readiness.provisioningEnabled || readiness.status !== "ready" || !readiness.managerCustomerId) {
    throw new ProviderProvisioningError(
      "Google Ads platform account provisioning is disabled or not fully configured.",
      "GOOGLE_PLATFORM_PROVISIONING_DISABLED",
      false,
    );
  }

  const accessLevel = getGoogleAdsApiAccessLevel();
  if (!canUseGoogleAdsAccountCreationMethods(accessLevel)) {
    throw new ProviderProvisioningError(
      googleAdsAccountCreationAccessMessage(accessLevel),
      "GOOGLE_ADS_API_ACCESS_RESTRICTED",
      false,
    );
  }

  const managerCustomerId = getGoogleAdsPlatformManagerCustomerId();
  const savedStatus = await getGoogleAdsPlatformOAuthStatus();
  const validatedAt = savedStatus.lastValidatedAt
    ? new Date(savedStatus.lastValidatedAt).getTime()
    : 0;
  const currentOperators = getGoogleAdsPlatformOperatorUserIds();
  const authorizedOperatorIsStillAllowed =
    Boolean(savedStatus.authorizedByClerkUserId) &&
    currentOperators.includes(savedStatus.authorizedByClerkUserId ?? "");
  const now = Date.now();
  const validationIsFresh =
    savedStatus.connected &&
    authorizedOperatorIsStillAllowed &&
    savedStatus.validatedManagerCustomerId === managerCustomerId &&
    Number.isFinite(validatedAt) &&
    validatedAt > 0 &&
    validatedAt <= now &&
    now - validatedAt < 24 * 60 * 60 * 1000;

  const accessToken = await getGoogleAdsPlatformAccessToken();
  if (!validationIsFresh) {
    throw new ProviderProvisioningError(
      "The AdSyntra MCC connection needs a fresh direct-access and Manager Account validation before account creation.",
      "GOOGLE_MCC_VALIDATION_STALE",
      false,
    );
  }
  return { accessToken, managerCustomerId };
}

const META_VERTICALS = new Set([
  "ADVERTISING", "AUTOMOTIVE", "CONSUMER_PACKAGED_GOODS", "ECOMMERCE",
  "EDUCATION", "ENERGY_AND_UTILITIES", "ENTERTAINMENT_AND_MEDIA",
  "FINANCIAL_SERVICES", "GAMING", "GOVERNMENT_AND_POLITICS", "MARKETING",
  "ORGANIZATIONS_AND_ASSOCIATIONS", "PROFESSIONAL_SERVICES", "RETAIL",
  "TECHNOLOGY", "TELECOM", "TRAVEL", "OTHER",
]);

// Meta uses numeric timezone IDs rather than IANA names. Keep the mapping
// deliberately allowlisted; never guess a numeric ID from a UTC offset.
const META_TIMEZONE_IDS: Record<string, number> = {
  "Asia/Kolkata": 71,
  "Asia/Calcutta": 71,
};

function metaTimezoneId(ianaTimeZone: string): number {
  const id = META_TIMEZONE_IDS[ianaTimeZone];
  if (id === undefined) {
    throw new ProviderProvisioningError(
      `Meta's numeric timezone mapping is not configured for ${ianaTimeZone}. No account-creation request was sent.`,
      "META_TIMEZONE_NOT_MAPPED",
      false,
    );
  }
  return id;
}

interface MetaGraphErrorEnvelope {
  error?: { message?: string; code?: number; error_subcode?: number };
}

interface MetaGraphData {
  data?: Array<Record<string, unknown>>;
  paging?: { next?: string };
  id?: string;
  name?: string;
  account_status?: number;
  account_id?: string;
  ad_acct_id?: string;
  success?: boolean;
  sharing_data?: Array<{ ad_acct_id?: string }>;
}

async function metaGraphRequest(
  accessToken: string,
  path: string,
  method: "GET" | "POST",
  params: Record<string, string>,
): Promise<MetaGraphData> {
  const { graphApiVersion } = getMetaOAuthConfig();
  const url = new URL(`https://graph.facebook.com/${graphApiVersion}/${path.replace(/^\/+/, "")}`);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    Accept: "application/json",
  };
  let body: URLSearchParams | undefined;

  if (method === "GET") {
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  } else {
    body = new URLSearchParams(params);
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      ...(body ? { body } : {}),
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new ProviderProvisioningError(
      "Meta's create request did not return a definitive response. Reconcile the asset before another create attempt.",
      "META_CREATE_OUTCOME_UNKNOWN",
      false,
      method === "POST",
    );
  }

  const payload = await response.json().catch(() => null) as (MetaGraphData & MetaGraphErrorEnvelope) | null;
  if (!response.ok || payload?.error) {
    const code = payload?.error?.code;
    const message = payload?.error?.message || `Meta Graph API returned HTTP ${response.status}.`;
    // Provider 5xx/timeouts and throttling can occur after request acceptance.
    const ambiguous = method === "POST" && (response.status >= 500 || response.status === 429);
    throw new ProviderProvisioningError(
      message,
      code ? `META_GRAPH_${code}` : `META_HTTP_${response.status}`,
      response.status === 429 || response.status >= 500,
      ambiguous,
    );
  }
  if (!payload || typeof payload !== "object") {
    throw new ProviderProvisioningError(
      "Meta returned an empty or invalid response. Reconcile the asset before retrying.",
      "META_RESPONSE_INVALID",
      false,
      method === "POST",
    );
  }
  return payload;
}

async function listMetaEdge(
  accessToken: string,
  path: string,
  fields: string,
): Promise<Array<Record<string, unknown>>> {
  const { graphApiVersion } = getMetaOAuthConfig();
  let url = new URL(`https://graph.facebook.com/${graphApiVersion}/${path.replace(/^\/+/, "")}`);
  url.searchParams.set("fields", fields);
  url.searchParams.set("limit", "100");
  const values: Array<Record<string, unknown>> = [];

  for (let page = 0; page < 10; page += 1) {
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        signal: AbortSignal.timeout(25_000),
      });
    } catch {
      throw new ProviderProvisioningError("Meta asset discovery could not be completed.", "META_DISCOVERY_FAILED", true);
    }
    const payload = await response.json().catch(() => null) as (MetaGraphData & MetaGraphErrorEnvelope) | null;
    if (!response.ok || payload?.error) {
      throw new ProviderProvisioningError(
        payload?.error?.message || `Meta asset discovery returned HTTP ${response.status}.`,
        "META_DISCOVERY_FAILED",
        response.status === 429 || response.status >= 500,
      );
    }
    if (Array.isArray(payload?.data)) values.push(...payload.data);
    if (!payload?.paging?.next) return values;

    const next = new URL(payload.paging.next);
    if (next.hostname !== "graph.facebook.com" || next.protocol !== "https:") {
      throw new ProviderProvisioningError("Meta returned an untrusted pagination URL.", "META_PAGING_URL_INVALID", false);
    }
    url = next;
  }
  throw new ProviderProvisioningError(
    "Meta asset discovery reached the 10-page safety limit.",
    "META_DISCOVERY_PAGE_LIMIT",
    false,
  );
}

function metaId(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim().replace(/^act_/i, "");
  return /^\d{5,32}$/.test(raw) ? raw : null;
}

async function freshMetaDiscovery(userId: string): Promise<{
  accessToken: string;
  discovery: MetaAssetDiscoveryResult;
}> {
  const accessToken = await getProviderAccessToken(userId, "metaAds");
  const discovery = await discoverMetaAssetReadiness(accessToken, null);
  const required = ["business_management", "pages_show_list", "ads_management"];
  const missing = required.filter((name) =>
    discovery.permissions.find((permission) => permission.name === name)?.state !== "granted",
  );
  if (missing.length) {
    throw new ProviderProvisioningError(
      `Meta has not granted these required user permissions: ${missing.join(", ")}.`,
      "META_USER_PERMISSION_MISSING",
      false,
    );
  }
  return { accessToken, discovery };
}

export const googleAdsProvisioningAdapter: ProvisioningAdapter = {
  async preflight(context) {
    if (context.kind !== "google_create_client_account") {
      throw new ProviderProvisioningError("Unsupported Google provisioning operation.", "UNSUPPORTED_OPERATION", false);
    }
    const { accessToken, managerCustomerId } = await googlePlatformContext();
    const requestedName = requiredString(context.setupSnapshot, "customerName");
    const matches = await listGoogleManagerClients({
      accessToken,
      managerCustomerId,
      ownerTagPrefix: adSyntraAssetTagPrefix(context.clerkUserId),
    });
    const existing = matches.find((item) =>
      item.status === "ENABLED" && item.descriptiveName.startsWith(requestedName),
    );
    if (existing) return { existingResourceId: existing.id };
    if (matches.length) {
      const disabledTaggedAccount = matches.some((item) => item.status !== "ENABLED");
      throw new ProviderProvisioningError(
        disabledTaggedAccount
          ? "A previous AdSyntra-tagged Google account is not enabled. Resolve its status rather than creating another account."
          : "An AdSyntra-managed Google Ads account already exists for this identity under the MCC. Reuse or rename that account instead of creating another one.",
        disabledTaggedAccount
          ? "GOOGLE_TAGGED_ACCOUNT_NOT_ENABLED"
          : "GOOGLE_TAGGED_ACCOUNT_EXISTS",
        false,
      );
    }

    const customerConnection = await getUserConnection(context.clerkUserId, { includeTokens: false });
    const discoveredAccounts = customerConnection?.providers.googleAds.accounts ?? [];
    const reusableAdvertiser = discoveredAccounts.find((account) => {
      if (!account || typeof account !== "object" || Array.isArray(account)) return false;
      const row = account as Record<string, unknown>;
      const isManager = row.isManager ?? row.manager;
      const rawStatus = row.accountStatus ?? row.account_status ?? row.status;
      const status = typeof rawStatus === "string" ? rawStatus.toUpperCase() : "";
      return isManager !== true && status === "ENABLED";
    });
    if (reusableAdvertiser) {
      throw new ProviderProvisioningError(
        "An active Google Ads advertiser account is already accessible to this customer. Reuse it from Account Connections instead of creating another account.",
        "GOOGLE_ACTIVE_ADVERTISER_EXISTS",
        false,
      );
    }

    return {};
  },

  async create(context) {
    const { accessToken, managerCustomerId } = await googlePlatformContext();
    const descriptiveName = googleTaggedName(
      requiredString(context.setupSnapshot, "customerName"),
      context.operationId,
      context.clerkUserId,
    );
    let response: { resourceName?: string; resource_name?: string };
    try {
      response = await requestGoogleAdsJson<{
        resourceName?: string;
        resource_name?: string;
      }>({
        url: `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${managerCustomerId}:createCustomerClient`,
        accessToken,
        loginCustomerId: managerCustomerId,
        method: "POST",
        body: {
          customerClient: {
            descriptiveName,
            currencyCode: requiredString(context.setupSnapshot, "currencyCode"),
            timeZone: requiredString(context.setupSnapshot, "timeZone"),
          },
        },
        timeoutMs: 30_000,
      });
    } catch (error) {
      if (error instanceof GoogleAdsApiRequestError) {
        const ambiguous = error.httpStatus === 429 || error.httpStatus >= 500;
        throw new ProviderProvisioningError(
          error.message,
          `GOOGLE_ADS_CREATE_${error.apiCode ?? error.httpStatus}`,
          ambiguous,
          ambiguous,
        );
      }
      throw new ProviderProvisioningError(
        error instanceof Error ? error.message : "Google did not return a definitive create response.",
        "GOOGLE_CREATE_OUTCOME_UNKNOWN",
        false,
        true,
      );
    }

    const id = googleCustomerId(response.resourceName ?? response.resource_name);
    if (!id) {
      throw new ProviderProvisioningError(
        "Google accepted the create request but did not return a customer ID. Reconcile the tagged account before retrying.",
        "GOOGLE_CREATE_RESPONSE_MISSING_ID",
        false,
        true,
      );
    }
    return { resourceId: id };
  },

  async inviteCustomer(context, resourceId) {
    const { accessToken, managerCustomerId } = await googlePlatformContext();
    const email = requiredString(context.setupSnapshot, "customerAdminEmail").toLowerCase();
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
      throw new ProviderProvisioningError(
        "The customer Admin invitation email is invalid. Update the setup preview with the Google identity that should manage this account.",
        "GOOGLE_CUSTOMER_EMAIL_INVALID",
        false,
      );
    }

    const currentInvitation = await findGoogleAdminInvitation({
      accessToken,
      managerCustomerId,
      customerId: resourceId,
      email,
    });
    if (currentInvitation === "pending" || currentInvitation === "accepted") return;
    if (currentInvitation === "other") {
      throw new ProviderProvisioningError(
        "Google returned a previous Admin invitation that is no longer pending. Review the user's access in Google Ads before sending another invitation.",
        "GOOGLE_CUSTOMER_INVITATION_NOT_PENDING",
        false,
      );
    }

    let invitationMutation: {
      result?: {
        resourceName?: string;
        multiPartyAuthReview?: string;
        multi_party_auth_review?: string;
      };
    };
    try {
      invitationMutation = await requestGoogleAdsJson({
        url: `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${resourceId}/customerUserAccessInvitations:mutate`,
        accessToken,
        loginCustomerId: managerCustomerId,
        method: "POST",
        body: {
          operation: {
            create: {
              emailAddress: email,
              accessRole: "ADMIN",
            },
          },
        },
        timeoutMs: 25_000,
      });
    } catch (error) {
      throw new ProviderProvisioningError(
        error instanceof Error
          ? `Google could not confirm the Admin invitation request: ${error.message}. Review customer access invitations before retrying.`
          : "Google could not confirm the Admin invitation request. Review customer access invitations before retrying.",
        "GOOGLE_CUSTOMER_INVITATION_UNCONFIRMED",
        false,
      );
    }

    const multiPartyReview = invitationMutation.result?.multiPartyAuthReview ??
      invitationMutation.result?.multi_party_auth_review;
    if (multiPartyReview) {
      throw new ProviderProvisioningError(
        "Google requires a second administrator to approve this customer Admin invitation. Resolve the multi-party approval in Google Ads, then retry the invitation step; no duplicate invitation will be sent while the review is pending.",
        "GOOGLE_CUSTOMER_INVITATION_MULTIPARTY_REVIEW",
        false,
      );
    }

    const verified = await findGoogleAdminInvitation({
      accessToken,
      managerCustomerId,
      customerId: resourceId,
      email,
    });
    if (verified !== "pending" && verified !== "accepted") {
      throw new ProviderProvisioningError(
        "Google did not return a pending or accepted Admin invitation after the request.",
        "GOOGLE_CUSTOMER_INVITATION_NOT_VERIFIED",
        false,
      );
    }
  },

  async verify(context, resourceId) {
    const { accessToken, managerCustomerId } = await googlePlatformContext();
    const matches = await listGoogleManagerClients({
      accessToken,
      managerCustomerId,
      ownerTagPrefix: adSyntraAssetTagPrefix(context.clerkUserId),
    });
    const baseName = requiredString(context.setupSnapshot, "customerName");
    const match = matches.find((item) =>
      item.id === resourceId &&
      item.status === "ENABLED" &&
      item.descriptiveName.startsWith(baseName.slice(0, Math.max(1, 255 - adSyntraAssetTagPrefix(context.clerkUserId).length - 10))),
    );
    if (!match) {
      throw new ProviderProvisioningError(
        "Google has not yet confirmed the new advertiser account as an enabled level-one client of the AdSyntra MCC.",
        "GOOGLE_CREATED_ACCOUNT_NOT_VERIFIED",
        true,
        false,
      );
    }
  },

  async reconcile(context) {
    const { accessToken, managerCustomerId } = await googlePlatformContext();
    const matches = await listGoogleManagerClients({
      accessToken,
      managerCustomerId,
      ownerTagPrefix: adSyntraAssetTagPrefix(context.clerkUserId),
    });
    const baseName = requiredString(context.setupSnapshot, "customerName");
    const match = matches.find((item) =>
      item.status === "ENABLED" &&
      item.descriptiveName.startsWith(baseName.slice(0, Math.max(1, 255 - adSyntraAssetTagPrefix(context.clerkUserId).length - 10))),
    );
    if (match) {
      return {
        resolution: "found",
        resourceId: match.id,
        message: "The tagged Google advertiser account was found under the AdSyntra MCC.",
      };
    }
    return {
      resolution: "unknown",
      message: "Google has not returned the tagged client account yet. No second create request was sent; retry reconciliation after the account hierarchy refreshes.",
    };
  },
};

export const metaBusinessProvisioningAdapter: ProvisioningAdapter = {
  async preflight(context) {
    if (context.kind !== "meta_create_business_portfolio") {
      throw new ProviderProvisioningError("Unsupported Meta Business Portfolio operation.", "UNSUPPORTED_OPERATION", false);
    }
    if (!getMetaProvisioningFeatureFlags().businessPortfolioCreationEnabled) {
      throw new ProviderProvisioningError(
        "Meta Business Portfolio automation is disabled until AdSyntra's external-user app access is verified.",
        "META_BUSINESS_CREATION_DISABLED",
        false,
      );
    }

    const { discovery } = await freshMetaDiscovery(context.clerkUserId);
    const requestedName = requiredString(context.setupSnapshot, "businessName");
    const existing = discovery.businessPortfolios.items.find((item) =>
      item.name.startsWith(requestedName) &&
      item.name.includes(adSyntraAssetTagPrefix(context.clerkUserId)),
    );
    if (existing) return { existingResourceId: existing.id };
    if (discovery.businessPortfolios.items.length > 0) {
      throw new ProviderProvisioningError(
        "An existing Business Portfolio was found. Reuse it instead of creating another Business Portfolio.",
        "META_EXISTING_BUSINESS_PORTFOLIO",
        false,
      );
    }

    const pageId = requiredString(context.setupSnapshot, "primaryPageId");
    const page = discovery.pages.items.find((item) => item.id === pageId);
    if (!page || !page.tasks.includes("MANAGE")) {
      throw new ProviderProvisioningError(
        "The selected primary Facebook Page is not confirmed with MANAGE access.",
        "META_PRIMARY_PAGE_NOT_MANAGEABLE",
        false,
      );
    }

    const vertical = requiredString(context.setupSnapshot, "vertical").toUpperCase();
    if (!META_VERTICALS.has(vertical)) {
      throw new ProviderProvisioningError("The selected Meta business vertical is not supported.", "META_VERTICAL_INVALID", false);
    }
    metaTimezoneId(requiredString(context.setupSnapshot, "timeZone"));
    return {};
  },

  async create(context) {
    const { accessToken } = await freshMetaDiscovery(context.clerkUserId);
    if (!getMetaProvisioningFeatureFlags().businessPortfolioCreationEnabled) {
      throw new ProviderProvisioningError("Meta Business Portfolio automation is disabled.", "META_BUSINESS_CREATION_DISABLED", false);
    }
    const profile = await BusinessProfileModel.findOne({ clerkUserId: context.clerkUserId }).lean().exec();
    if (!profile) throw new ProviderProvisioningError("Business profile was not found.", "BUSINESS_PROFILE_MISSING", false);

    const taggedName = metaTaggedName(
      requiredString(context.setupSnapshot, "businessName"),
      context.operationId,
      context.clerkUserId,
    );
    const response = await metaGraphRequest(accessToken, "me/businesses", "POST", {
      name: taggedName,
      vertical: requiredString(context.setupSnapshot, "vertical").toUpperCase(),
      primary_page: requiredString(context.setupSnapshot, "primaryPageId"),
      timezone_id: String(metaTimezoneId(requiredString(context.setupSnapshot, "timeZone"))),
      email: profile.businessEmail,
    });
    const id = metaId(response.id);
    if (!id) {
      throw new ProviderProvisioningError(
        "Meta accepted the Business Portfolio request but did not return a Business ID. Reconcile before retrying.",
        "META_BUSINESS_CREATE_RESPONSE_MISSING_ID",
        false,
        true,
      );
    }
    return { resourceId: id };
  },

  async verify(context, resourceId) {
    const { discovery } = await freshMetaDiscovery(context.clerkUserId);
    const business = discovery.businessPortfolios.items.find((item) =>
      item.id === resourceId &&
      item.name.startsWith(requiredString(context.setupSnapshot, "businessName")) &&
      item.name.includes(adSyntraAssetTagPrefix(context.clerkUserId)),
    );
    if (!business) {
      throw new ProviderProvisioningError(
        "Meta has not yet returned the newly created Business Portfolio in asset discovery.",
        "META_BUSINESS_NOT_VERIFIED",
        true,
      );
    }
  },

  async reconcile(context) {
    const { discovery } = await freshMetaDiscovery(context.clerkUserId);
    const business = discovery.businessPortfolios.items.find((item) =>
      item.name.startsWith(requiredString(context.setupSnapshot, "businessName")) &&
      item.name.includes(adSyntraAssetTagPrefix(context.clerkUserId)),
    );
    if (business) {
      return {
        resolution: "found",
        resourceId: business.id,
        message: "The exact AdSyntra-tagged Business Portfolio was found during fresh Meta discovery.",
      };
    }
    return {
      resolution: "unknown",
      message: "Meta has not returned the tagged Business Portfolio yet. No duplicate creation request was sent; refresh discovery and reconcile again.",
    };
  },
};

export const metaAdAccountProvisioningAdapter: ProvisioningAdapter = {
  async preflight(context) {
    if (context.kind !== "meta_create_ad_account") {
      throw new ProviderProvisioningError("Unsupported Meta Ad Account operation.", "UNSUPPORTED_OPERATION", false);
    }
    if (!getMetaProvisioningFeatureFlags().adAccountCreationEnabled) {
      throw new ProviderProvisioningError(
        "Meta Ad Account automation is disabled until AdSyntra's external-user app access is verified.",
        "META_AD_ACCOUNT_CREATION_DISABLED",
        false,
      );
    }
    const { accessToken, discovery } = await freshMetaDiscovery(context.clerkUserId);
    const businessId = requiredString(context.setupSnapshot, "businessPortfolioId");
    const business = discovery.businessPortfolios.items.find((item) => item.id === businessId);
    if (!business || !business.permittedRoles.some((role) => role.toUpperCase() === "ADMIN")) {
      throw new ProviderProvisioningError(
        "The connected Meta identity must be an Admin of the selected Business Portfolio.",
        "META_BUSINESS_ADMIN_REQUIRED",
        false,
      );
    }
    const endAdvertiser = requiredString(context.setupSnapshot, "endAdvertiser");
    const ownedPages = await listMetaEdge(
      accessToken,
      `${businessId}/owned_pages`,
      "id,name,tasks",
    );
    const selectedPage = ownedPages.find((page) =>
      metaId(page.id) === endAdvertiser &&
      Array.isArray(page.tasks) &&
      (page.tasks as unknown[]).some((task) => typeof task === "string" && task.toUpperCase() === "MANAGE"),
    );
    if (!selectedPage) {
      throw new ProviderProvisioningError(
        "The selected end advertiser is not a Page owned by this Business Portfolio with MANAGE access.",
        "META_END_ADVERTISER_PAGE_MISMATCH",
        false,
      );
    }
    metaTimezoneId(requiredString(context.setupSnapshot, "timeZone"));

    const accounts = await listMetaEdge(accessToken, "me/adaccounts", "id,name,account_status,business");
    const requestedAccountName = requiredString(context.setupSnapshot, "accountName");
    const tagged = accounts.find((account) =>
      typeof account.name === "string" &&
      account.name.startsWith(requestedAccountName) &&
      account.name.includes(adSyntraAssetTagPrefix(context.clerkUserId)),
    );
    if (tagged) {
      const id = metaId(tagged.id ?? tagged.account_id);
      if (id) return { existingResourceId: `act_${id}` };
    }
    if (accounts.length > 0) {
      const existingStatuses = accounts.map((account) =>
        typeof account.account_status === "number"
          ? account.account_status
          : typeof account.account_status === "string" && /^\\d+$/.test(account.account_status)
            ? Number(account.account_status)
            : null,
      );
      if (existingStatuses.some((status) => status === 1)) {
        throw new ProviderProvisioningError(
          "An active Meta Ad Account is already accessible. Select and reuse it instead of creating another account.",
          "META_ACTIVE_AD_ACCOUNT_EXISTS",
          false,
        );
      }
      if (existingStatuses.some((status) => status === null)) {
        throw new ProviderProvisioningError(
          "Meta returned an existing Ad Account but its status could not be verified. Resolve the account inventory before creating another account.",
          "META_EXISTING_AD_ACCOUNT_STATUS_UNKNOWN",
          false,
        );
      }
      const billingStatuses = existingStatuses.filter((status) => [3, 8, 9].includes(status ?? -1));
      if (billingStatuses.length > 0) {
        throw new ProviderProvisioningError(
          "An existing Meta Ad Account needs a billing or settlement action. Resolve it instead of creating another account.",
          "META_EXISTING_AD_ACCOUNT_BILLING_ACTION",
          false,
        );
      }
      throw new ProviderProvisioningError(
        "An existing Meta Ad Account is disabled, restricted or closed. Resolve its provider status rather than creating another account.",
        "META_EXISTING_AD_ACCOUNT_RESTRICTED",
        false,
      );
    }

    const ownedAccounts = await listMetaEdge(
      accessToken,
      `${businessId}/owned_ad_accounts`,
      "id,name,account_status",
    );
    if (ownedAccounts.length >= 5) {
      throw new ProviderProvisioningError(
        "Meta's current documented API-created Ad Account limit has been reached for this Business Portfolio.",
        "META_AD_ACCOUNT_CREATION_LIMIT",
        false,
      );
    }
    return {};
  },

  async create(context) {
    if (!getMetaProvisioningFeatureFlags().adAccountCreationEnabled) {
      throw new ProviderProvisioningError("Meta Ad Account automation is disabled.", "META_AD_ACCOUNT_CREATION_DISABLED", false);
    }
    const { accessToken } = await freshMetaDiscovery(context.clerkUserId);
    const taggedName = metaTaggedName(
      requiredString(context.setupSnapshot, "accountName"),
      context.operationId,
      context.clerkUserId,
    );
    const response = await metaGraphRequest(
      accessToken,
      `${requiredString(context.setupSnapshot, "businessPortfolioId")}/adaccount`,
      "POST",
      {
        name: taggedName,
        currency: requiredString(context.setupSnapshot, "currency"),
        timezone_id: String(metaTimezoneId(requiredString(context.setupSnapshot, "timeZone"))),
        end_advertiser: requiredString(context.setupSnapshot, "endAdvertiser"),
        media_agency: requiredString(context.setupSnapshot, "mediaAgency"),
        partner: requiredString(context.setupSnapshot, "partner"),
      },
    );
    const id = metaId(response.id ?? response.account_id ?? response.ad_acct_id ??
      response.sharing_data?.[0]?.ad_acct_id);
    if (!id) {
      throw new ProviderProvisioningError(
        "Meta accepted the Ad Account request but did not return its account ID. Reconcile before retrying.",
        "META_AD_ACCOUNT_CREATE_RESPONSE_MISSING_ID",
        false,
        true,
      );
    }
    return { resourceId: `act_${id}` };
  },

  async verify(context, resourceId) {
    const { accessToken } = await freshMetaDiscovery(context.clerkUserId);
    const id = metaId(resourceId);
    if (!id) throw new ProviderProvisioningError("Meta Ad Account ID is invalid.", "META_AD_ACCOUNT_ID_INVALID", false);
    const response = await metaGraphRequest(
      accessToken,
      `act_${id}`,
      "GET",
      { fields: "id,name,account_status,business,currency,timezone_id" },
    );
    if (
      typeof response.name !== "string" ||
      !response.name.startsWith(requiredString(context.setupSnapshot, "accountName")) ||
      !response.name.includes(adSyntraAssetTagPrefix(context.clerkUserId)) ||
      Number(response.account_status) !== 1
    ) {
      throw new ProviderProvisioningError(
        "Meta returned the Ad Account, but its name or active status did not match the requested setup.",
        "META_AD_ACCOUNT_NOT_READY",
        false,
      );
    }

    // Keep AdSyntra's Account Connections inventory in sync so the newly
    // created customer-owned account can be selected for subsequent campaigns.
    const visibleAccounts = await listMetaEdge(
      accessToken,
      "me/adaccounts",
      "id,name,account_status,currency,timezone_name,timezone_id,business",
    );
    const visibleAccount = visibleAccounts.find((account) =>
      metaId(account.id ?? account.account_id) === id &&
      typeof account.name === "string" &&
      account.name.startsWith(requiredString(context.setupSnapshot, "accountName")) &&
      account.name.includes(adSyntraAssetTagPrefix(context.clerkUserId)) &&
      Number(account.account_status) === 1,
    );
    if (!visibleAccount) {
      throw new ProviderProvisioningError(
        "Meta verified the Ad Account directly, but it is not yet visible in this identity's Ad Account inventory. Refresh discovery before marking onboarding complete.",
        "META_AD_ACCOUNT_DISCOVERY_PENDING",
        true,
      );
    }
    await saveProviderAccounts(context.clerkUserId, "metaAds", [{
      ...visibleAccount,
      id: `act_${id}`,
      account_id: id,
      account_status: 1,
    }]);
  },

  async reconcile(context) {
    const { accessToken } = await freshMetaDiscovery(context.clerkUserId);
    const accounts = await listMetaEdge(accessToken, "me/adaccounts", "id,name,account_status,business");
    const tagged = accounts.find((account) =>
      typeof account.name === "string" &&
      account.name.startsWith(requiredString(context.setupSnapshot, "accountName")) &&
      account.name.includes(adSyntraAssetTagPrefix(context.clerkUserId)),
    );
    const id = metaId(tagged?.id ?? tagged?.account_id);
    if (tagged && id) {
      return {
        resolution: "found",
        resourceId: `act_${id}`,
        message: "The exact AdSyntra-tagged Meta Ad Account was found during fresh discovery.",
      };
    }
    return {
      resolution: "unknown",
      message: "Meta has not returned the tagged Ad Account yet. No second create request was sent; refresh discovery and reconcile again.",
    };
  },
};

export function getProvisioningAdapter(
  provider: "google" | "meta",
  kind: string,
): ProvisioningAdapter {
  if (provider === "google" && kind === "google_create_client_account") return googleAdsProvisioningAdapter;
  if (provider === "meta" && kind === "meta_create_business_portfolio") return metaBusinessProvisioningAdapter;
  if (provider === "meta" && kind === "meta_create_ad_account") return metaAdAccountProvisioningAdapter;
  throw new ProviderProvisioningError("No adapter is registered for this provider operation.", "ADAPTER_NOT_REGISTERED", false);
}
