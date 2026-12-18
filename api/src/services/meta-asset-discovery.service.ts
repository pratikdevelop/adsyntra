import { getMetaOAuthConfig } from "../config/meta.js";

type MetaReadiness =
  | "ready"
  | "action_required"
  | "not_eligible"
  | "permission_missing"
  | "not_selected"
  | "no_assets"
  | "partial"
  | "unable_to_verify";

type MetaPermissionState =
  | "granted"
  | "declined"
  | "expired"
  | "not_granted"
  | "unknown";

interface MetaGraphError {
  message?: string;
  type?: string;
  code?: number;
  error_subcode?: number;
  fbtrace_id?: string;
}

interface MetaGraphEnvelope<T> {
  data?: T[];
  paging?: {
    cursors?: { after?: string };
    next?: string;
  };
  error?: MetaGraphError;
  id?: string;
  name?: string;
  account_status?: number;
  user_tasks?: string[];
  business?: { id?: string; name?: string };
  connected_instagram_accounts?: MetaInstagramAccount[];
  access_status?: string;
}

interface MetaPermissionRow {
  permission?: string;
  status?: string;
}

interface MetaBusiness {
  id?: string;
  name?: string;
  verification_status?: string;
  permitted_roles?: string[];
}

interface MetaBusinessAdAccount {
  id?: string;
  account_id?: string;
  name?: string;
  account_status?: number;
  access_type?: "OWNER" | "AGENCY" | string;
}

export type MetaBusinessAdAccountRelationship =
  | "not_selected"
  | "owned_by_selected_business"
  | "agency_access"
  | "not_connected"
  | "owned_by_another_business"
  | "unable_to_verify";

interface MetaPage {
  id?: string;
  name?: string;
  category?: string;
  tasks?: string[];
  instagram_business_account?: MetaInstagramAccount | null;
  connected_instagram_account?: MetaInstagramAccount | null;
}

interface MetaInstagramAccount {
  /** Instagram User ID on IGUser edges, or Instagram Business Asset ID on business asset edges. */
  id?: string;
  username?: string;
  name?: string;
  /** Actual Instagram profile ID returned by InstagramBusinessAsset nodes. */
  ig_user_id?: string;
  /** Actual Instagram username returned by InstagramBusinessAsset nodes. */
  ig_username?: string;
}

interface MetaPixel {
  id?: string;
  name?: string;
}

interface MetaAssetGroup<T> {
  status: MetaReadiness;
  items: T[];
  message: string;
}

export type MetaPageAdAccountAssociation =
  | "promoted_under_selected_account"
  | "not_listed_under_selected_account"
  | "permission_missing"
  | "unable_to_verify"
  | "not_checked";

export type MetaPixelAdAccountAssociation =
  | "available_through_selected_account"
  | "not_available_through_selected_account"
  | "permission_missing"
  | "unable_to_verify"
  | "not_checked";

export interface MetaAssetDiscoveryResult {
  success: true;
  apiVersion: string;
  checkedAt: string;
  permissions: Array<{
    name: string;
    label: string;
    state: MetaPermissionState;
    purpose: string;
  }>;
  selectedAdAccount: null | {
    id: string;
    name: string;
    providerStatusCode: number | null;
    providerStatusLabel: string;
    readiness: MetaReadiness;
    message: string;
    linkedInstagramAccounts: Array<{ id: string; username: string | null }>;
    userAccess: {
      status: MetaReadiness;
      label: string;
      tasks: string[] | null;
      canManage: boolean | null;
      canAdvertise: boolean | null;
      canAnalyze: boolean | null;
      message: string;
    };
    business: { id: string; name: string | null } | null;
  };
  businessPortfolios: MetaAssetGroup<{
    id: string;
    name: string;
    verificationStatus: string | null;
    permittedRoles: string[];
    discoverySource: string;
    selectedAdAccountRelationship: MetaBusinessAdAccountRelationship;
    canClaimSelectedAdAccount: boolean;
    selectedAdAccountOwner: { id: string; name: string | null } | null;
  }>;
  pages: MetaAssetGroup<{
    id: string;
    name: string;
    category: string | null;
    source: string[];
    tasks: string[];
    canAdvertise: boolean | null;
    adAccountAssociation: MetaPageAdAccountAssociation;
  }>;
  instagramAccounts: MetaAssetGroup<{
    /** Canonical Instagram User ID (ig_user_id for Business Asset nodes). */
    id: string;
    /** Business Manager asset ID, kept separately from the Instagram User ID. */
    businessAssetId: string | null;
    username: string | null;
    name: string | null;
    source: string[];
    businessId: string | null;
  }>;
  pixels: MetaAssetGroup<{
    id: string;
    name: string;
    businessId: string | null;
    businessName: string | null;
    source: string[];
    selectedAdAccountAssociation: MetaPixelAdAccountAssociation;
  }>;
  warnings: string[];
  readOnly: true;
}

export interface SelectedMetaAdAccount {
  externalAccountId: string;
  name: string;
  providerData?: Record<string, unknown>;
}

export class MetaGraphRequestError extends Error {
  readonly code?: number;
  readonly subcode?: number;
  readonly httpStatus?: number;

  constructor(
    message: string,
    code?: number,
    subcode?: number,
    httpStatus?: number,
  ) {
    super(message);
    this.name = "MetaGraphRequestError";
    this.code = code;
    this.subcode = subcode;
    this.httpStatus = httpStatus;
  }
}

export function isMetaAuthenticationError(error: unknown): boolean {
  if (!(error instanceof MetaGraphRequestError)) return false;
  return error.httpStatus === 401 ||
    [102, 190, 463, 467].includes(error.code ?? -1);
}

const MAX_ITEMS_PER_EDGE = 500;
const MAX_PAGES_PER_EDGE = 10;
const MAX_BUSINESSES_TO_EXPAND = 25;
const GRAPH_TIMEOUT_MS = 20_000;

const PERMISSION_DEFINITIONS = [
  {
    name: "ads_management",
    label: "Ads management",
    purpose: "Campaign and ad management on accounts where the user has the required asset role.",
  },
  {
    name: "ads_read",
    label: "Ads read",
    purpose: "Read-only advertising data and Meta Pixel / Dataset inventory.",
  },
  {
    name: "business_management",
    label: "Business management",
    purpose: "Business Portfolio and business-owned/shared asset discovery.",
  },
  {
    name: "pages_show_list",
    label: "Pages list",
    purpose: "Discover Facebook Pages the connected user can access.",
  },
  {
    name: "pages_manage_ads",
    label: "Page ads management",
    purpose: "Create and manage ads using a Facebook Page identity, including Lead Ads where this permission is required.",
  },
  {
    name: "pages_read_engagement",
    label: "Pages read engagement",
    purpose: "Read additional Page information and engagement-related metadata where allowed.",
  },
  {
    name: "instagram_basic",
    label: "Instagram basic",
    purpose: "Read basic Instagram identity details where the connected flow exposes them.",
  },
] as const;

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean);
}

function toNumericStatus(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

export function classifyMetaAccountStatus(value: unknown): {
  code: number | null;
  label: string;
  readiness: "ready" | "action_required" | "not_eligible" | "unable_to_verify";
  message: string;
} {
  const code = toNumericStatus(value);
  const known: Record<number, { label: string; readiness: "ready" | "action_required" | "not_eligible"; message: string }> = {
    1: { label: "Active", readiness: "ready", message: "The Meta ad account is active." },
    2: { label: "Disabled", readiness: "not_eligible", message: "Meta reports that this ad account is disabled." },
    3: { label: "Unsettled", readiness: "action_required", message: "Resolve the account settlement issue in Meta before relying on this account for delivery." },
    7: { label: "Pending risk review", readiness: "not_eligible", message: "Meta has the account under risk review; campaign readiness cannot be confirmed." },
    8: { label: "Pending settlement", readiness: "action_required", message: "The account has a pending settlement status. Review billing in Meta." },
    9: { label: "In grace period", readiness: "action_required", message: "The account is in a billing grace period. Review the outstanding billing action in Meta." },
    100: { label: "Pending closure", readiness: "not_eligible", message: "The account is pending closure and should not be used for a new campaign." },
    101: { label: "Closed", readiness: "not_eligible", message: "Meta reports that this ad account is closed." },
  };

  if (code !== null && known[code]) return { code, ...known[code] };
  if (code === 201 || code === 202) {
    return {
      code,
      label: `API filter value (${code})`,
      readiness: "unable_to_verify",
      message: "Meta documents this value as an API filter, not an individual account status.",
    };
  }
  return {
    code,
    label: code === null ? "Unknown" : `Unknown status (${code})`,
    readiness: "unable_to_verify",
    message: "Meta did not return a recognized individual ad account status.",
  };
}

export function normalizeMetaPermissionState(value: unknown): MetaPermissionState {
  if (typeof value !== "string") return "not_granted";
  const status = value.trim().toLowerCase();
  if (status === "granted") return "granted";
  if (status === "declined") return "declined";
  if (status === "expired") return "expired";
  return "not_granted";
}

export function metaPageCanAdvertise(tasks: unknown): boolean | null {
  if (!Array.isArray(tasks)) return null;
  const normalized = tasks.filter((task): task is string => typeof task === "string").map((task) => task.toUpperCase());
  if (normalized.includes("ADVERTISE") || normalized.includes("MANAGE")) return true;
  return false;
}

/**
 * Meta documents AdAccount.promote_pages as the Pages previously promoted
 * under that ad account. A match is evidence of a recorded relationship;
 * absence is not proof that a Page is unusable for every campaign objective.
 */
export function classifyMetaPageAdAccountAssociation(
  pageId: string,
  selectedAccountPromotedPageIds: ReadonlySet<string> | null,
  checkStatus: "success" | "permission_missing" | "unable_to_verify" | "not_checked",
): MetaPageAdAccountAssociation {
  if (checkStatus === "not_checked") return "not_checked";
  if (checkStatus === "permission_missing") return "permission_missing";
  if (checkStatus === "unable_to_verify" || !selectedAccountPromotedPageIds) return "unable_to_verify";
  return selectedAccountPromotedPageIds.has(pageId)
    ? "promoted_under_selected_account"
    : "not_listed_under_selected_account";
}

export function classifyMetaPixelAdAccountAssociation(
  pixelId: string,
  selectedAccountPixelIds: ReadonlySet<string> | null,
  checkStatus: "success" | "permission_missing" | "unable_to_verify" | "not_checked",
): MetaPixelAdAccountAssociation {
  if (checkStatus === "not_checked") return "not_checked";
  if (checkStatus === "permission_missing") return "permission_missing";
  if (checkStatus === "unable_to_verify" || !selectedAccountPixelIds) return "unable_to_verify";
  return selectedAccountPixelIds.has(pixelId)
    ? "available_through_selected_account"
    : "not_available_through_selected_account";
}


export function extractPageLinkedInstagramAccounts(page: MetaPage): MetaInstagramAccount[] {
  const seen = new Set<string>();
  const accounts = [page.instagram_business_account, page.connected_instagram_account];

  return accounts.filter((account): account is MetaInstagramAccount => {
    const id = asString(account?.id);
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/**
 * Normalize both Graph API Instagram node shapes to the real Instagram User ID.
 * Page/ad-account edges return IGUser {id, username}; Business Portfolio
 * owned/client Instagram asset edges return InstagramBusinessAsset
 * {id, ig_user_id, ig_username}, where id is a different business asset ID.
 */
export function normalizeMetaInstagramIdentity(account: MetaInstagramAccount): {
  id: string;
  businessAssetId: string | null;
  username: string | null;
  name: string | null;
} | null {
  const graphId = asString(account.id);
  const instagramUserId = asString(account.ig_user_id) ?? graphId;
  if (!instagramUserId) return null;

  return {
    id: instagramUserId,
    businessAssetId: graphId && graphId !== instagramUserId ? graphId : null,
    username: asString(account.ig_username) ?? asString(account.username),
    name: asString(account.name),
  };
}

export function classifyMetaUserTasks(value: unknown): {
  status: MetaReadiness;
  label: string;
  tasks: string[] | null;
  canManage: boolean | null;
  canAdvertise: boolean | null;
  canAnalyze: boolean | null;
  message: string;
} {
  if (!Array.isArray(value)) {
    return {
      status: "unable_to_verify",
      label: "Unable to verify",
      tasks: null,
      canManage: null,
      canAdvertise: null,
      canAnalyze: null,
      message: "Meta did not return user_tasks for the connected identity on this ad account.",
    };
  }

  const tasks = Array.from(new Set(value
    .filter((task): task is string => typeof task === "string")
    .map((task) => task.trim().toUpperCase())
    .filter(Boolean)));
  const canManage = tasks.includes("MANAGE");
  const canAdvertise = tasks.includes("ADVERTISE");
  const canAnalyze = tasks.includes("ANALYZE");

  if (canManage && canAdvertise && canAnalyze) {
    return {
      status: "ready",
      label: "Ad account admin",
      tasks,
      canManage,
      canAdvertise,
      canAnalyze,
      message: "The connected Meta identity has MANAGE, ADVERTISE and ANALYZE tasks on this ad account.",
    };
  }
  if (canAdvertise && canAnalyze) {
    return {
      status: "ready",
      label: "Advertiser",
      tasks,
      canManage,
      canAdvertise,
      canAnalyze,
      message: "The connected Meta identity can view and create or edit ads, but does not have the MANAGE task.",
    };
  }
  if (canAnalyze && !canAdvertise && !canManage) {
    return {
      status: "action_required",
      label: "Reporting only",
      tasks,
      canManage,
      canAdvertise,
      canAnalyze,
      message: "The connected Meta identity can view ad performance but does not have ADVERTISE access.",
    };
  }
  if (tasks.length > 0) {
    return {
      status: "action_required",
      label: "Custom or limited access",
      tasks,
      canManage,
      canAdvertise,
      canAnalyze,
      message: "Meta returned a limited task set. Review the tasks before enabling campaign-management actions.",
    };
  }
  return {
    status: "permission_missing",
    label: "No account tasks returned",
    tasks: [],
    canManage,
    canAdvertise,
    canAnalyze,
    message: "Meta returned no user tasks for the connected identity on this ad account.",
  };
}

function readinessForGraphError(error: unknown): MetaReadiness {
  if (error instanceof MetaGraphRequestError && (error.code === 10 || error.code === 200)) return "permission_missing";
  return "unable_to_verify";
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  return "Meta did not return a usable response.";
}

function isGranted(
  permissionStates: Map<string, MetaPermissionState>,
  permission: string,
  permissionLookupSucceeded: boolean,
): boolean {
  const state = permissionStates.get(permission);
  return state === "granted" || (!permissionLookupSucceeded && state === undefined);
}

async function graphGet<T>(
  apiVersion: string,
  path: string,
  accessToken: string,
  params: Record<string, string> = {},
): Promise<MetaGraphEnvelope<T>> {
  const url = new URL(`https://graph.facebook.com/${apiVersion}/${path.replace(/^\/+/, "")}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
  });
  const body = await response.json().catch(() => null) as MetaGraphEnvelope<T> | null;

  if (!response.ok || body?.error) {
    const error = body?.error;
    throw new MetaGraphRequestError(
      error?.message || `Meta Graph API request failed with HTTP ${response.status}.`,
      error?.code,
      error?.error_subcode,
      response.status,
    );
  }
  if (!body || typeof body !== "object") {
    throw new MetaGraphRequestError("Meta returned an invalid Graph API response.");
  }
  return body;
}

async function graphList<T>(
  apiVersion: string,
  path: string,
  accessToken: string,
  fields: string,
): Promise<T[]> {
  const items: T[] = [];
  let after: string | undefined;
  let pageCount = 0;

  while (true) {
    pageCount += 1;
    const page = await graphGet<T>(apiVersion, path, accessToken, {
      fields,
      limit: "100",
      ...(after ? { after } : {}),
    });
    if (Array.isArray(page.data)) items.push(...page.data);

    if (items.length > MAX_ITEMS_PER_EDGE) {
      throw new MetaGraphRequestError(`Meta returned more than ${MAX_ITEMS_PER_EDGE} assets for ${path}; discovery was stopped for safety.`);
    }

    const hasNextPage = Boolean(page.paging?.next);
    if (!hasNextPage) break;

    const next = page.paging?.cursors?.after;
    if (!next) {
      throw new MetaGraphRequestError(`Meta returned another page for ${path} without an after cursor; discovery was stopped rather than silently truncating the inventory.`);
    }
    if (pageCount >= MAX_PAGES_PER_EDGE) {
      throw new MetaGraphRequestError(`Meta asset discovery reached the ${MAX_PAGES_PER_EDGE}-page safety limit for ${path}.`);
    }
    after = next;
  }

  return items;
}

async function graphPost<T>(
  apiVersion: string,
  path: string,
  accessToken: string,
  params: Record<string, string>,
): Promise<MetaGraphEnvelope<T>> {
  const url = new URL(`https://graph.facebook.com/${apiVersion}/${path.replace(/^\/+/, "")}`);
  const body = new URLSearchParams(params);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
    signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
  });
  const payload = await response.json().catch(() => null) as MetaGraphEnvelope<T> | null;
  if (!response.ok || payload?.error) {
    const error = payload?.error;
    throw new MetaGraphRequestError(
      error?.message || `Meta Graph API claim request failed with HTTP ${response.status}.`,
      error?.code,
      error?.error_subcode,
      response.status,
    );
  }
  if (!payload || typeof payload !== "object") {
    throw new MetaGraphRequestError("Meta returned an invalid ownership-claim response.");
  }
  return payload;
}

export class MetaBusinessClaimError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly code: string,
  ) {
    super(message);
    this.name = "MetaBusinessClaimError";
  }
}

export type MetaAdAccountClaimResult = {
  status: "CONFIRMED" | "PENDING" | "UNVERIFIED" | "ALREADY_ACCESSIBLE" | "PENDING_OR_ALREADY_SUBMITTED" | "NOT_ELIGIBLE_FOR_MIGRATION";
  businessId: string;
  adAccountId: string;
  message: string;
};

export async function claimMetaAdAccountForBusiness(
  accessToken: string,
  selectedAdAccount: SelectedMetaAdAccount,
  targetBusinessId: string,
): Promise<MetaAdAccountClaimResult> {
  const { graphApiVersion } = getMetaOAuthConfig();
  if (!/^\d+$/.test(targetBusinessId)) {
    throw new MetaBusinessClaimError("The selected Business Portfolio ID is invalid.", 400, "invalid_business_id");
  }

  const accountNodeId = metaConnectionId(selectedAdAccount.externalAccountId);
  if (!accountNodeId) {
    throw new MetaBusinessClaimError("The selected Meta Ad Account ID is invalid.", 400, "invalid_ad_account_id");
  }

  const businesses = await graphList<MetaBusiness>(
    graphApiVersion,
    "me/businesses",
    accessToken,
    "id,name,permitted_roles",
  );
  const targetBusiness = businesses.find((item) => asString(item.id) === targetBusinessId);
  if (!targetBusiness) {
    throw new MetaBusinessClaimError(
      "The selected Business Portfolio is not available to the connected Meta identity. Refresh Business Portfolio discovery and check access.",
      403,
      "business_not_accessible",
    );
  }
  const isAdmin = asStringArray(targetBusiness.permitted_roles).some((role) => role.toUpperCase() === "ADMIN");
  if (!isAdmin) {
    throw new MetaBusinessClaimError(
      "Only an Admin of the selected Business Portfolio can submit an Ad Account ownership claim. Choose another account or ask a Business Admin to perform this step in Meta.",
      403,
      "business_admin_required",
    );
  }

  const account = await graphGet<never>(
    graphApiVersion,
    accountNodeId,
    accessToken,
    { fields: "id,name,business{id,name}" },
  );
  if (account.business?.id) {
    const ownerId = String(account.business.id);
    throw new MetaBusinessClaimError(
      ownerId === targetBusinessId
        ? "This Ad Account is already owned by the selected Business Portfolio. Refresh the connection checks."
        : `This Ad Account is already owned by another Business Portfolio (${ownerId}). AdSyntra will not attempt to claim or move an already-owned account.`,
      409,
      ownerId === targetBusinessId ? "already_owned_by_target" : "owned_by_another_business",
    );
  }

  const businessAccounts = await graphList<MetaBusinessAdAccount>(
    graphApiVersion,
    `${encodeURIComponent(targetBusinessId)}/owned_ad_accounts`,
    accessToken,
    "id,account_id,name,account_status,access_type",
  );
  const selectedAccountAccess = businessAccounts.find((item) =>
    metaConnectionId(asString(item.id) ?? asString(item.account_id) ?? "") === accountNodeId,
  );
  if (selectedAccountAccess?.access_type?.toUpperCase() === "AGENCY") {
    return {
      status: "ALREADY_ACCESSIBLE",
      businessId: targetBusinessId,
      adAccountId: accountNodeId,
      message: "The selected Business Portfolio already has agency access to this Ad Account. No ownership claim is needed.",
    };
  }
  if (selectedAccountAccess?.access_type?.toUpperCase() === "OWNER") {
    throw new MetaBusinessClaimError(
      "Meta reports that this Business Portfolio already owns the selected Ad Account. Refresh the Business Portfolio relationship check before continuing.",
      409,
      "already_owned_by_target",
    );
  }
  if (selectedAccountAccess) {
    throw new MetaBusinessClaimError(
      "Meta lists this Ad Account in the Business Portfolio inventory but did not return a recognized OWNER or AGENCY access type. AdSyntra will not attempt an ownership claim until the relationship can be verified.",
      409,
      "business_access_type_unverified",
    );
  }

  let claimResponse: MetaGraphEnvelope<never>;
  try {
    claimResponse = await graphPost<never>(
      graphApiVersion,
      `${encodeURIComponent(targetBusinessId)}/owned_ad_accounts`,
      accessToken,
      { adaccount_id: accountNodeId },
    );
  } catch (error) {
    // Meta rejects personal ad accounts with no activity history from migration.
    // This is a permanent eligibility result for this account/claim path, not a
    // transient failure. Return a distinct result so the UI can stop retries.
    if (error instanceof MetaGraphRequestError && error.code === 3994 && error.subcode === 1690113) {
      return {
        status: "NOT_ELIGIBLE_FOR_MIGRATION",
        businessId: targetBusinessId,
        adAccountId: accountNodeId,
        message: "Meta does not allow this personal Ad Account to be migrated because it has no advertising activity history. You can keep using it in AdSyntra if your Meta permissions allow. If you specifically need a Business-owned account, create a new Ad Account inside the selected Business Portfolio, then refresh your Meta accounts and select it.",
      };
    }
    // Meta documents this as an existing claim attempt. Never automatically retry it.
    if (error instanceof MetaGraphRequestError && error.code === 3936) {
      return {
        status: "PENDING_OR_ALREADY_SUBMITTED",
        businessId: targetBusinessId,
        adAccountId: accountNodeId,
        message: "Meta reports that a claim request was already attempted. AdSyntra will not submit another request. Check Business notifications and Ads Manager for its current status.",
      };
    }
    throw error;
  }

  const accessStatus = asString(claimResponse.access_status)?.toUpperCase();
  if (accessStatus === "CONFIRMED") {
    // Re-read ownership before reporting success; POST success alone is not enough.
    const verifiedAccount = await graphGet<never>(
      graphApiVersion,
      accountNodeId,
      accessToken,
      { fields: "id,business{id,name}" },
    );
    if (String(verifiedAccount.business?.id ?? "") === targetBusinessId) {
      return {
        status: "CONFIRMED",
        businessId: targetBusinessId,
        adAccountId: accountNodeId,
        message: "Meta confirmed the ownership claim, and AdSyntra verified that the Ad Account now belongs to the selected Business Portfolio.",
      };
    }
    return {
      status: "UNVERIFIED",
      businessId: targetBusinessId,
      adAccountId: accountNodeId,
      message: "Meta returned CONFIRMED, but the follow-up ownership read has not reflected the new relationship yet. Refresh the checks before taking another action.",
    };
  }

  if (accessStatus === "PENDING") {
    return {
      status: "PENDING",
      businessId: targetBusinessId,
      adAccountId: accountNodeId,
      message: "Meta submitted the ownership request. An Ad Account Admin must review and accept it in Meta before the Business Portfolio relationship is confirmed.",
    };
  }

  return {
    status: "UNVERIFIED",
    businessId: targetBusinessId,
    adAccountId: accountNodeId,
    message: "Meta accepted the request but did not return a recognized ownership status. Check Meta Business notifications; do not submit the claim again until its status is known.",
  };
}

function buildGroupStatus(
  itemsCount: number,
  sourceStates: MetaReadiness[],
): MetaReadiness {
  if (itemsCount > 0) {
    return sourceStates.some((state) => state === "unable_to_verify" || state === "permission_missing")
      ? "partial"
      : "ready";
  }
  if (sourceStates.length > 0 && sourceStates.every((state) => state === "permission_missing")) return "permission_missing";
  if (sourceStates.some((state) => state === "unable_to_verify")) return "unable_to_verify";
  if (sourceStates.some((state) => state === "permission_missing")) return "permission_missing";
  if (sourceStates.some((state) => state === "partial")) return "partial";
  return "no_assets";
}

function metaConnectionId(value: string): string | null {
  const raw = value.trim().replace(/^act_/i, "");
  return /^\d+$/.test(raw) ? `act_${raw}` : null;
}

function toPermissionResult(
  permissionStates: Map<string, MetaPermissionState>,
  permissionLookupSucceeded: boolean,
) {
  return PERMISSION_DEFINITIONS.map((definition) => ({
    name: definition.name,
    label: definition.label,
    state: permissionLookupSucceeded
      ? permissionStates.get(definition.name) ?? "not_granted"
      : "unknown" as MetaPermissionState,
    purpose: definition.purpose,
  }));
}


export interface MetaCampaignAccountReadinessResult {
  apiVersion: string;
  account: null | {
    id: string;
    name: string;
    readiness: "ready" | "action_required" | "not_eligible" | "unable_to_verify";
    providerStatusCode: number | null;
    providerStatusLabel: string;
    message: string;
    userAccess: {
      status: MetaReadiness;
      label: string;
      tasks: string[] | null;
      canManage: boolean | null;
      canAdvertise: boolean | null;
      canAnalyze: boolean | null;
      message: string;
    };
  };
  permissions: Array<{
    name: string;
    label: string;
    state: "granted" | "declined" | "expired" | "not_granted" | "unknown";
    purpose: string;
  }>;
  warnings: string[];
  readOnly: true;
}

/**
 * Lightweight campaign preflight. Checks only the selected Ad Account node and
 * the current Login for Business permissions; unlike full asset discovery it
 * does not enumerate every Business Portfolio, Page, Instagram account or Pixel.
 */
export async function discoverMetaCampaignAccountReadiness(
  accessToken: string,
  selectedAdAccount: SelectedMetaAdAccount | null,
): Promise<MetaCampaignAccountReadinessResult> {
  const { graphApiVersion } = getMetaOAuthConfig();
  const warnings: string[] = [];
  const permissionStates = new Map<string, MetaPermissionState>();
  let permissionLookupSucceeded = false;

  try {
    const permissionRows = await graphList<MetaPermissionRow>(
      graphApiVersion,
      "me/permissions",
      accessToken,
      "permission,status",
    );
    for (const row of permissionRows) {
      const permission = asString(row.permission);
      if (permission) permissionStates.set(permission, normalizeMetaPermissionState(row.status));
    }
    permissionLookupSucceeded = true;
  } catch (error) {
    if (isMetaAuthenticationError(error)) throw error;
    warnings.push("Meta Login for Business permissions could not be verified.");
  }

  if (!selectedAdAccount) {
    return {
      apiVersion: graphApiVersion,
      account: null,
      permissions: toPermissionResult(permissionStates, permissionLookupSucceeded),
      warnings,
      readOnly: true,
    };
  }

  const accountNodeId = metaConnectionId(selectedAdAccount.externalAccountId);
  if (!accountNodeId) {
    throw new Error("The selected Meta Ad Account ID is invalid.");
  }

  const accountNode = await graphGet<never>(
    graphApiVersion,
    accountNodeId,
    accessToken,
    { fields: "id,name,account_status,user_tasks" },
  );
  const status = classifyMetaAccountStatus(accountNode.account_status);

  return {
    apiVersion: graphApiVersion,
    account: {
      id: asString(accountNode.id) ?? accountNodeId,
      name: asString(accountNode.name) ?? selectedAdAccount.name,
      readiness: status.readiness,
      providerStatusCode: status.code,
      providerStatusLabel: status.label,
      message: status.message,
      userAccess: classifyMetaUserTasks(accountNode.user_tasks),
    },
    permissions: toPermissionResult(permissionStates, permissionLookupSucceeded),
    warnings,
    readOnly: true,
  };
}

export async function discoverMetaAssetReadiness(
  accessToken: string,
  selectedAdAccount: SelectedMetaAdAccount | null,
): Promise<MetaAssetDiscoveryResult> {
  const { graphApiVersion } = getMetaOAuthConfig();
  const warnings: string[] = [];

  let permissionLookupSucceeded = false;
  const permissionStates = new Map<string, MetaPermissionState>();
  try {
    const permissionRows = await graphList<MetaPermissionRow>(
      graphApiVersion,
      "me/permissions",
      accessToken,
      "permission,status",
    );
    for (const row of permissionRows) {
      const permission = asString(row.permission);
      if (permission) permissionStates.set(permission, normalizeMetaPermissionState(row.status));
    }
    permissionLookupSucceeded = true;
  } catch (error) {
    // An invalid or expired user token is not an empty inventory or a
    // missing-permission result. Stop discovery so the caller can request login.
    if (isMetaAuthenticationError(error)) throw error;
    warnings.push(`Meta permissions could not be verified: ${errorMessage(error)}`);
  }

  const hasBusinessManagement = isGranted(permissionStates, "business_management", permissionLookupSucceeded);
  const hasPagesShowList = isGranted(permissionStates, "pages_show_list", permissionLookupSucceeded);
  const hasAdsRead = isGranted(permissionStates, "ads_read", permissionLookupSucceeded);
  const hasAdsManagement = isGranted(permissionStates, "ads_management", permissionLookupSucceeded);

  let selectedAccountBusiness: { id: string; name: string | null } | null = null;
  let selectedAccountBusinessLookupSucceeded = false;
  if (selectedAdAccount) {
    const selectedAccountNodeId = metaConnectionId(selectedAdAccount.externalAccountId);
    if (selectedAccountNodeId) {
      try {
        const accountBusinessNode = await graphGet<never>(
          graphApiVersion,
          selectedAccountNodeId,
          accessToken,
          { fields: "id,business{id,name}" },
        );
        selectedAccountBusinessLookupSucceeded = true;
        if (accountBusinessNode.business?.id) {
          selectedAccountBusiness = {
            id: String(accountBusinessNode.business.id),
            name: asString(accountBusinessNode.business.name),
          };
        }
      } catch (error) {
        warnings.push(`The selected Meta ad account's Business Portfolio relationship could not be read: ${errorMessage(error)}`);
        const cachedBusiness = selectedAdAccount.providerData?.business;
        if (cachedBusiness && typeof cachedBusiness === "object") {
          const businessRecord = cachedBusiness as Record<string, unknown>;
          const id = asString(businessRecord.id);
          if (id) selectedAccountBusiness = { id, name: asString(businessRecord.name) };
        }
      }
    } else if (selectedAdAccount.providerData?.business && typeof selectedAdAccount.providerData.business === "object") {
      const cachedBusiness = selectedAdAccount.providerData.business as Record<string, unknown>;
      const id = asString(cachedBusiness.id);
      if (id) selectedAccountBusiness = { id, name: asString(cachedBusiness.name) };
    }

  }

  let selectedAccountPromotedPageIds: Set<string> | null = null;
  let selectedAccountPromotedPages: MetaPage[] = [];
  let selectedAccountPageCheckStatus: "success" | "permission_missing" | "unable_to_verify" | "not_checked" =
    selectedAdAccount ? "unable_to_verify" : "not_checked";
  if (selectedAdAccount) {
    const selectedAccountNodeId = metaConnectionId(selectedAdAccount.externalAccountId);
    if (!selectedAccountNodeId) {
      selectedAccountPageCheckStatus = "unable_to_verify";
    } else if (!hasAdsRead && !hasAdsManagement) {
      selectedAccountPageCheckStatus = "permission_missing";
    } else {
      try {
        const promotedPages = await graphList<MetaPage>(
          graphApiVersion,
          `${selectedAccountNodeId}/promote_pages`,
          accessToken,
          "id,name",
        );
        selectedAccountPromotedPages = promotedPages;
        selectedAccountPromotedPageIds = new Set(
          promotedPages.map((page) => asString(page.id)).filter((id): id is string => Boolean(id)),
        );
        selectedAccountPageCheckStatus = "success";
      } catch (error) {
        selectedAccountPageCheckStatus = readinessForGraphError(error) === "permission_missing"
          ? "permission_missing"
          : "unable_to_verify";
        warnings.push(`Pages previously promoted under the selected Ad Account could not be loaded: ${errorMessage(error)}`);
      }
    }
  }

  const businessPortfolios: MetaAssetDiscoveryResult["businessPortfolios"] = {
    status: "unable_to_verify",
    items: [],
    message: "Business Portfolio access has not been verified.",
  };
  const pages: MetaAssetDiscoveryResult["pages"] = {
    status: "unable_to_verify",
    items: [],
    message: "Facebook Page access has not been verified.",
  };
  const instagramAccounts: MetaAssetDiscoveryResult["instagramAccounts"] = {
    status: "unable_to_verify",
    items: [],
    message: "Instagram identity access has not been verified.",
  };
  const pixels: MetaAssetDiscoveryResult["pixels"] = {
    status: "unable_to_verify",
    items: [],
    message: "Meta Pixel / Dataset access has not been verified.",
  };

  let businesses: MetaBusiness[] = [];
  let businessState: MetaReadiness;
  if (!hasBusinessManagement && permissionLookupSucceeded) {
    businessState = "permission_missing";
    businessPortfolios.status = "permission_missing";
    businessPortfolios.message = "Grant business_management in the Meta Login for Business configuration to discover Business Portfolios.";
  } else {
    try {
      businesses = await graphList<MetaBusiness>(graphApiVersion, "me/businesses", accessToken, "id,name,verification_status,permitted_roles");
      businesses = businesses.filter((item) => Boolean(asString(item.id)));
      businessState = businesses.length ? "ready" : "no_assets";
      businessPortfolios.items = businesses.map((item) => ({
        id: asString(item.id)!,
        name: asString(item.name) ?? `Business Portfolio ${item.id}`,
        verificationStatus: asString(item.verification_status),
        permittedRoles: asStringArray(item.permitted_roles),
        discoverySource: "connected_meta_identity",
        selectedAdAccountRelationship: "not_selected" as MetaBusinessAdAccountRelationship,
        canClaimSelectedAdAccount: false,
        selectedAdAccountOwner: selectedAccountBusiness,
      }));
      businessPortfolios.status = businessState;
      businessPortfolios.message = businesses.length
        ? `${businesses.length} Business Portfolio${businesses.length === 1 ? "" : "s"} discovered.`
        : "No Business Portfolios were returned for this Meta identity. The selected Ad Account may be personal, or its owning Business Portfolio may not be visible to the connected Meta identity.";
    } catch (error) {
      businessState = readinessForGraphError(error);
      businessPortfolios.status = businessState;
      businessPortfolios.message = errorMessage(error);
      warnings.push(`Business Portfolio discovery failed: ${errorMessage(error)}`);
    }
  }

  // A person can have an accessible Ad Account owned by a Business Portfolio
  // even when /me/businesses did not return that portfolio in this response.
  // Use the Ad Account's business edge as an additional read-only discovery
  // source and enumerate that Business Portfolio's assets as well.
  if (selectedAccountBusiness) {
    const existingBusiness = businessPortfolios.items.find(
      (item) => item.id === selectedAccountBusiness!.id,
    );
    const selectedAccountPortfolioWasInIdentityList = Boolean(existingBusiness);

    if (existingBusiness) {
      existingBusiness.discoverySource = "connected_meta_identity_and_selected_ad_account";
    } else {
      businessPortfolios.items.push({
        id: selectedAccountBusiness.id,
        name: selectedAccountBusiness.name ?? `Business Portfolio ${selectedAccountBusiness.id}`,
        verificationStatus: null,
        permittedRoles: [],
        discoverySource: "selected_ad_account_owner",
        selectedAdAccountRelationship: "not_selected",
        canClaimSelectedAdAccount: false,
        selectedAdAccountOwner: selectedAccountBusiness,
      });
      businesses.push({
        id: selectedAccountBusiness.id,
        name: selectedAccountBusiness.name ?? undefined,
      });
    }

    if (!selectedAccountPortfolioWasInIdentityList) {
      businessState = "partial";
      businessPortfolios.status = "partial";
      businessPortfolios.message = "A Business Portfolio was identified from the selected Ad Account, but it was not returned in the connected identity's Business Portfolio membership list. AdSyntra will attempt separate read-only asset checks and show any permission errors.";
    } else {
      businessPortfolios.message = `${businessPortfolios.items.length} Business Portfolio${businessPortfolios.items.length === 1 ? "" : "s"} discovered, including the selected Ad Account's owner.`;
    }
  }

  const businessAccountInventory = new Map<string, {
    checkSucceeded: boolean;
    accountFound: boolean;
    accessType: string | null;
  }>();
  const selectedAccountNodeIdForBusinessCheck = selectedAdAccount
    ? metaConnectionId(selectedAdAccount.externalAccountId)
    : null;

  if (selectedAccountNodeIdForBusinessCheck) {
    const portfoliosToCheck = businessPortfolios.items.slice(0, MAX_BUSINESSES_TO_EXPAND);
    if (businessPortfolios.items.length > portfoliosToCheck.length) {
      warnings.push(`Business Ad Account relationship checks are limited to the first ${MAX_BUSINESSES_TO_EXPAND} accessible Portfolios in this refresh.`);
    }
    for (const portfolio of portfoliosToCheck) {
      const businessId = asString(portfolio.id);
      if (!businessId) continue;
      try {
        const businessAccounts = await graphList<MetaBusinessAdAccount>(
          graphApiVersion,
          `${encodeURIComponent(businessId)}/owned_ad_accounts`,
          accessToken,
          "id,account_id,name,account_status,access_type",
        );
        const matchingAccount = businessAccounts.find((account) =>
          metaConnectionId(asString(account.id) ?? asString(account.account_id) ?? "") === selectedAccountNodeIdForBusinessCheck,
        );
        businessAccountInventory.set(businessId, {
          checkSucceeded: true,
          accountFound: Boolean(matchingAccount),
          accessType: asString(matchingAccount?.access_type)?.toUpperCase() ?? null,
        });
      } catch (error) {
        businessAccountInventory.set(businessId, { checkSucceeded: false, accountFound: false, accessType: null });
        warnings.push(`Ad Account inventory for Business Portfolio ${businessId} could not be loaded: ${errorMessage(error)}`);
      }
    }
  }

  const instagramMap = new Map<string, {
    id: string;
    businessAssetId: string | null;
    username: string | null;
    name: string | null;
    source: Set<string>;
    businessId: string | null;
  }>();
  const instagramSourceStates: MetaReadiness[] = [];

  const pageMap = new Map<string, {
    id: string; name: string; category: string | null; source: Set<string>; tasks: Set<string>;
  }>();
  const pageSourceStates: MetaReadiness[] = [];

  if (!hasPagesShowList && permissionLookupSucceeded) {
    pageSourceStates.push("permission_missing");
  } else {
    try {
      let directPages: MetaPage[];
      try {
        directPages = await graphList<MetaPage>(
          graphApiVersion,
          "me/accounts",
          accessToken,
          "id,name,category,tasks,instagram_business_account{id,username,name},connected_instagram_account{id,username,name}",
        );
      } catch (instagramFieldError) {
        // Keep Facebook Page discovery available if Meta does not expose the
        // linked Instagram fields for this user/Page. Report the Instagram
        // lookup as unverified instead of silently calling it an empty list.
        instagramSourceStates.push(readinessForGraphError(instagramFieldError));
        warnings.push(`Page-linked Instagram account fields could not be loaded: ${errorMessage(instagramFieldError)}`);
        directPages = await graphList<MetaPage>(
          graphApiVersion,
          "me/accounts",
          accessToken,
          "id,name,category,tasks",
        );
      }

      pageSourceStates.push(directPages.length ? "ready" : "no_assets");
      if (directPages.length === 0) instagramSourceStates.push("no_assets");

      for (const item of directPages) {
        const id = asString(item.id);
        if (!id) continue;
        const existing = pageMap.get(id) ?? {
          id,
          name: asString(item.name) ?? `Facebook Page ${id}`,
          category: asString(item.category),
          source: new Set<string>(),
          tasks: new Set<string>(),
        };
        existing.source.add("direct_user_access");
        for (const task of asStringArray(item.tasks)) existing.tasks.add(task.toUpperCase());
        pageMap.set(id, existing);

        for (const linkedAccount of extractPageLinkedInstagramAccounts(item)) {
          const normalized = normalizeMetaInstagramIdentity(linkedAccount);
          if (!normalized) continue;
          const instagramExisting = instagramMap.get(normalized.id) ?? {
            ...normalized,
            source: new Set<string>(),
            businessId: null,
          };
          instagramExisting.source.add("facebook_page_connection");
          if (!instagramExisting.username) instagramExisting.username = normalized.username;
          if (!instagramExisting.name) instagramExisting.name = normalized.name;
          if (!instagramExisting.businessAssetId) instagramExisting.businessAssetId = normalized.businessAssetId;
          instagramMap.set(normalized.id, instagramExisting);
        }
      }

      if (directPages.some((page) => extractPageLinkedInstagramAccounts(page).length > 0)) {
        instagramSourceStates.push("ready");
      } else if (directPages.length > 0 && !instagramSourceStates.includes("unable_to_verify") && !instagramSourceStates.includes("permission_missing")) {
        instagramSourceStates.push("no_assets");
      }
    } catch (error) {
      pageSourceStates.push(readinessForGraphError(error));
      warnings.push(`Direct Facebook Page discovery failed: ${errorMessage(error)}`);
    }
  }

  // Preserve the Page rows returned directly by the selected Ad Account so
  // Provider Settings can display account-scoped connections without relying
  // on the identity-wide or Business Portfolio Page inventories.
  for (const promotedPage of selectedAccountPromotedPages) {
    const id = asString(promotedPage.id);
    if (!id) continue;
    const existing = pageMap.get(id) ?? {
      id,
      name: asString(promotedPage.name) ?? `Facebook Page ${id}`,
      category: null,
      source: new Set<string>(),
      tasks: new Set<string>(),
    };
    existing.source.add("selected_account_promote_pages");
    if (!existing.name || existing.name.startsWith("Facebook Page ")) {
      existing.name = asString(promotedPage.name) ?? existing.name;
    }
    pageMap.set(id, existing);
  }

  const pixelMap = new Map<string, {
    id: string;
    name: string;
    businessId: string | null;
    businessName: string | null;
    source: Set<string>;
    selectedAdAccountAssociation: MetaPixelAdAccountAssociation;
  }>();
  const pixelSourceStates: MetaReadiness[] = [];

  if (businesses.length > 0 && hasBusinessManagement) {
    const limitedBusinesses = businesses.slice(0, MAX_BUSINESSES_TO_EXPAND);
    if (businesses.length > limitedBusinesses.length) {
      warnings.push(`Only the first ${MAX_BUSINESSES_TO_EXPAND} Business Portfolios were expanded in this discovery pass.`);
    }

    for (const business of limitedBusinesses) {
      const businessId = asString(business.id);
      if (!businessId || !/^\d+$/.test(businessId)) continue;
      const businessName = asString(business.name) ?? `Business Portfolio ${businessId}`;

      const [ownedPagesResult, clientPagesResult, ownedInstagramResult, clientInstagramResult, pixelsResult] = await Promise.allSettled([
        graphList<MetaPage>(graphApiVersion, `${encodeURIComponent(businessId)}/owned_pages`, accessToken, "id,name,category,tasks"),
        graphList<MetaPage>(graphApiVersion, `${encodeURIComponent(businessId)}/client_pages`, accessToken, "id,name,category,tasks"),
        hasAdsManagement
          ? graphList<MetaInstagramAccount>(graphApiVersion, `${encodeURIComponent(businessId)}/owned_instagram_assets`, accessToken, "id,ig_user_id,ig_username")
          : Promise.reject(new MetaGraphRequestError("Grant ads_management to discover Business Portfolio Instagram assets." , 200)),
        hasAdsManagement
          ? graphList<MetaInstagramAccount>(graphApiVersion, `${encodeURIComponent(businessId)}/client_instagram_assets`, accessToken, "id,ig_user_id,ig_username")
          : Promise.reject(new MetaGraphRequestError("Grant ads_management to discover client Instagram assets.", 200)),
        hasAdsRead
          ? graphList<MetaPixel>(graphApiVersion, `${encodeURIComponent(businessId)}/adspixels`, accessToken, "id,name")
          : Promise.reject(new MetaGraphRequestError("Grant ads_read to discover Meta Pixels / Datasets.", 200)),
      ]);

      const addPages = (result: PromiseSettledResult<MetaPage[]>, relationship: string) => {
        if (result.status === "rejected") {
          pageSourceStates.push(readinessForGraphError(result.reason));
          warnings.push(`${relationship} for ${businessName} could not be loaded: ${errorMessage(result.reason)}`);
          return;
        }
        pageSourceStates.push(result.value.length ? "ready" : "no_assets");
        for (const item of result.value) {
          const id = asString(item.id);
          if (!id) continue;
          const existing = pageMap.get(id) ?? {
            id,
            name: asString(item.name) ?? `Facebook Page ${id}`,
            category: asString(item.category),
            source: new Set<string>(),
            tasks: new Set<string>(),
          };
          existing.source.add(relationship);
          for (const task of asStringArray(item.tasks)) existing.tasks.add(task.toUpperCase());
          pageMap.set(id, existing);
        }
      };

      addPages(ownedPagesResult, "business_owned");
      addPages(clientPagesResult, "business_client_access");

      const addInstagram = (result: PromiseSettledResult<MetaInstagramAccount[]>, source: string) => {
        if (result.status === "rejected") {
          instagramSourceStates.push(readinessForGraphError(result.reason));
          warnings.push(`${source} for ${businessName} could not be loaded: ${errorMessage(result.reason)}`);
          return;
        }
        instagramSourceStates.push(result.value.length ? "ready" : "no_assets");
        for (const item of result.value) {
          const normalized = normalizeMetaInstagramIdentity(item);
          if (!normalized) continue;
          const existing = instagramMap.get(normalized.id) ?? {
            ...normalized,
            source: new Set<string>(),
            businessId,
          };
          existing.source.add(source);
          if (!existing.username) existing.username = normalized.username;
          if (!existing.name) existing.name = normalized.name;
          if (!existing.businessAssetId) existing.businessAssetId = normalized.businessAssetId;
          if (!existing.businessId) existing.businessId = businessId;
          instagramMap.set(normalized.id, existing);
        }
      };

      addInstagram(ownedInstagramResult, "business_owned");
      addInstagram(clientInstagramResult, "business_client_access");

      if (pixelsResult.status === "rejected") {
        pixelSourceStates.push(readinessForGraphError(pixelsResult.reason));
        warnings.push(`Pixel / Dataset inventory for ${businessName} could not be loaded: ${errorMessage(pixelsResult.reason)}`);
      } else {
        pixelSourceStates.push(pixelsResult.value.length ? "ready" : "no_assets");
        for (const item of pixelsResult.value) {
          const id = asString(item.id);
          if (!id) continue;
          const existing = pixelMap.get(id) ?? {
            id,
            name: asString(item.name) ?? `Meta Pixel ${id}`,
            businessId,
            businessName,
            source: new Set<string>(),
            selectedAdAccountAssociation: "not_checked" as MetaPixelAdAccountAssociation,
          };
          existing.source.add("business_portfolio");
          if (!existing.businessId) existing.businessId = businessId;
          if (!existing.businessName) existing.businessName = businessName;
          if (existing.name.startsWith("Meta Pixel ") && item.name) existing.name = String(item.name);
          pixelMap.set(id, existing);
        }
      }
    }
  } else if (businesses.length === 0 && businessState === "no_assets") {
    pageSourceStates.push("no_assets");
    instagramSourceStates.push("no_assets");
    pixelSourceStates.push("no_assets");
  } else {
    pageSourceStates.push(hasBusinessManagement ? "no_assets" : "permission_missing");
    instagramSourceStates.push(hasBusinessManagement && hasAdsManagement ? "no_assets" : "permission_missing");
    pixelSourceStates.push(hasBusinessManagement && hasAdsRead ? "no_assets" : "permission_missing");
  }

  let selectedAccountPixelIds: Set<string> | null = null;
  let selectedAccountPixelCheckStatus: "success" | "permission_missing" | "unable_to_verify" | "not_checked" =
    selectedAdAccount ? "unable_to_verify" : "not_checked";

  if (selectedAdAccount) {
    const selectedAccountNodeId = metaConnectionId(selectedAdAccount.externalAccountId);
    if (!selectedAccountNodeId) {
      selectedAccountPixelCheckStatus = "unable_to_verify";
      warnings.push("The selected Meta Ad Account ID could not be normalized for Pixel/Dataset discovery.");
    } else {
      try {
        // Match the source used by Campaign Creation: list Pixels/Datasets
        // directly through the selected Ad Account's /adspixels edge.
        const selectedAccountPixels = await graphList<MetaPixel>(
          graphApiVersion,
          `${selectedAccountNodeId}/adspixels`,
          accessToken,
          "id,name,last_fired_time,creation_time,is_unavailable",
        );
        selectedAccountPixelIds = new Set(
          selectedAccountPixels
            .map((pixel) => asString(pixel.id))
            .filter((id): id is string => Boolean(id)),
        );
        selectedAccountPixelCheckStatus = "success";
        pixelSourceStates.push(selectedAccountPixels.length ? "ready" : "no_assets");

        for (const item of selectedAccountPixels) {
          const id = asString(item.id);
          if (!id) continue;
          const existing = pixelMap.get(id) ?? {
            id,
            name: asString(item.name) ?? `Meta Pixel ${id}`,
            businessId: null,
            businessName: null,
            source: new Set<string>(),
            selectedAdAccountAssociation: "not_checked" as MetaPixelAdAccountAssociation,
          };
          existing.source.add("selected_ad_account");
          if (!existing.name || existing.name.startsWith("Meta Pixel ")) {
            existing.name = asString(item.name) ?? existing.name;
          }
          existing.selectedAdAccountAssociation = "available_through_selected_account";
          pixelMap.set(id, existing);
        }
      } catch (error) {
        selectedAccountPixelCheckStatus = readinessForGraphError(error) === "permission_missing"
          ? "permission_missing"
          : "unable_to_verify";
        pixelSourceStates.push(selectedAccountPixelCheckStatus);
        warnings.push(`Pixel / Dataset inventory for the selected Meta Ad Account could not be loaded: ${errorMessage(error)}`);
      }
    }
  }

  for (const pixel of pixelMap.values()) {
    if (pixel.source.has("selected_ad_account")) {
      pixel.selectedAdAccountAssociation = "available_through_selected_account";
    } else {
      pixel.selectedAdAccountAssociation = classifyMetaPixelAdAccountAssociation(
        pixel.id,
        selectedAccountPixelIds,
        selectedAccountPixelCheckStatus,
      );
    }
  }

  const pageItems = Array.from(pageMap.values()).map((item) => {
    const tasks = Array.from(item.tasks);
    return {
      id: item.id,
      name: item.name,
      category: item.category,
      source: Array.from(item.source),
      tasks,
      canAdvertise: tasks.length ? metaPageCanAdvertise(tasks) : null,
      adAccountAssociation: classifyMetaPageAdAccountAssociation(
        item.id,
        selectedAccountPromotedPageIds,
        selectedAccountPageCheckStatus,
      ),
    };
  });

  pages.items = pageItems;
  pages.status = buildGroupStatus(pageItems.length, pageSourceStates);
  pages.message = pageItems.length
    ? `${pageItems.length} Facebook Page${pageItems.length === 1 ? "" : "s"} discovered. The selected Ad Account's promote_pages relationship is checked where Meta permits it; a Page not listed there is not automatically considered incompatible with every campaign objective.`
    : pages.status === "permission_missing"
      ? "Grant pages_show_list and/or business_management in Meta Login for Business to discover accessible Pages."
      : pages.status === "unable_to_verify"
        ? "Meta could not verify Facebook Page access. Review the warning details and retry."
        : "No Facebook Pages were returned for the connected Meta identity and discovered Business Portfolios.";

  const instagramItems = Array.from(instagramMap.values()).map((item) => ({
    id: item.id,
    businessAssetId: item.businessAssetId,
    username: item.username,
    name: item.name,
    source: Array.from(item.source),
    businessId: item.businessId,
  }));
  instagramAccounts.items = instagramItems;
  instagramAccounts.status = buildGroupStatus(instagramItems.length, instagramSourceStates);
  instagramAccounts.message = instagramItems.length
    ? `${instagramItems.length} Instagram identity asset${instagramItems.length === 1 ? "" : "s"} discovered from accessible Facebook Pages, selected ad accounts or Business Portfolios.`
    : instagramAccounts.status === "permission_missing"
      ? "Meta could not expose Instagram identities through the available sources. Check that the connected identity has access to the Instagram account and its linked Facebook Page or Business Portfolio, and that the required Instagram, Pages and Business permissions are granted."
      : instagramAccounts.status === "unable_to_verify"
        ? "Meta could not verify Instagram asset access. Review the warning details and retry."
        : "No Instagram professional/business accounts were returned through the connected Facebook Pages, selected ad account or discovered Business Portfolios. Make sure the Instagram account is linked to an accessible Facebook Page or added to the correct Business Portfolio, then refresh discovery.";

  const pixelItems = Array.from(pixelMap.values()).map((item) => ({
    id: item.id,
    name: item.name,
    businessId: item.businessId,
    businessName: item.businessName,
    source: Array.from(item.source),
    selectedAdAccountAssociation: item.selectedAdAccountAssociation,
  }));
  pixels.items = pixelItems;
  pixels.status = buildGroupStatus(pixelItems.length, pixelSourceStates);
  pixels.message = pixelItems.length
    ? selectedAdAccount
      ? selectedAccountPixelCheckStatus === "success"
        ? `${pixelItems.length} Meta Pixel / Dataset asset${pixelItems.length === 1 ? "" : "s"} discovered. The selected Ad Account's own /adspixels inventory was checked read-only, matching the lookup used by Campaign Creation.`
        : `${pixelItems.length} Meta Pixel / Dataset asset${pixelItems.length === 1 ? "" : "s"} discovered through accessible Business Portfolios. The selected Ad Account's own Pixel inventory could not be verified; review the warning and permission status.`
      : `${pixelItems.length} Meta Pixel / Dataset asset${pixelItems.length === 1 ? "" : "s"} discovered through accessible Business Portfolios. Select a Meta Ad Account to check whether each Pixel is available to campaign creation.`
    : pixels.status === "permission_missing"
      ? "Meta did not allow Pixel/Dataset discovery for the current identity or selected Ad Account. Check the granted ads_read permission and Business Portfolio access, then refresh."
      : pixels.status === "unable_to_verify"
        ? "Meta could not verify Pixel / Dataset access for the current identity or selected Ad Account. Review the discovery warnings and retry."
        : "No Meta Pixels / Datasets were returned from the selected Ad Account's Pixel inventory or accessible Business Portfolios.";

  let selectedAccountResult: MetaAssetDiscoveryResult["selectedAdAccount"] = null;
  if (!selectedAdAccount) {
    selectedAccountResult = null;
  } else {
    const accountNodeId = metaConnectionId(selectedAdAccount.externalAccountId);
    if (!accountNodeId) {
      selectedAccountResult = {
        id: selectedAdAccount.externalAccountId,
        name: selectedAdAccount.name,
        providerStatusCode: null,
        providerStatusLabel: "Invalid account ID",
        readiness: "unable_to_verify",
        message: "The saved Meta ad account ID is not in the expected act_<id> format.",
        linkedInstagramAccounts: [],
        userAccess: classifyMetaUserTasks(undefined),
        business: null,
      };
    } else {
      try {
        const node = await graphGet<never>(graphApiVersion, accountNodeId, accessToken, {
          fields: "id,name,account_status,user_tasks,business{id,name}",
        });
        const status = classifyMetaAccountStatus(node.account_status);
        selectedAccountResult = {
          id: asString(node.id) ?? accountNodeId,
          name: asString(node.name) ?? selectedAdAccount.name,
          providerStatusCode: status.code,
          providerStatusLabel: status.label,
          readiness: status.readiness,
          message: status.message,
          linkedInstagramAccounts: [],
          userAccess: classifyMetaUserTasks(node.user_tasks),
          business: node.business?.id
            ? { id: String(node.business.id), name: asString(node.business.name) }
            : null,
        };

        if (hasAdsRead || hasAdsManagement) {
          try {
            const linkedInstagram = await graphList<MetaInstagramAccount>(
              graphApiVersion,
              `${accountNodeId}/connected_instagram_accounts`,
              accessToken,
              "id,username",
            );
            selectedAccountResult.linkedInstagramAccounts = linkedInstagram
              .filter((item) => Boolean(asString(item.id)))
              .map((item) => ({ id: asString(item.id)!, username: asString(item.username) }));
            if (selectedAccountResult.linkedInstagramAccounts.length > 0) {
              for (const account of selectedAccountResult.linkedInstagramAccounts) {
                const existing = instagramMap.get(account.id);
                if (!existing) {
                  instagramMap.set(account.id, {
                    id: account.id,
                    businessAssetId: null,
                    username: account.username,
                    name: null,
                    source: new Set(["selected_ad_account_connection"]),
                    businessId: null,
                  });
                } else {
                  existing.source.add("selected_ad_account_connection");
                }
              }
              const refreshed = Array.from(instagramMap.values()).map((item) => ({
                id: item.id,
                businessAssetId: item.businessAssetId,
                username: item.username,
                name: item.name,
                source: Array.from(item.source),
                businessId: item.businessId,
              }));
              instagramAccounts.items = refreshed;
              instagramAccounts.status = buildGroupStatus(refreshed.length, instagramSourceStates);
              instagramAccounts.message = `${refreshed.length} Instagram identity asset${refreshed.length === 1 ? "" : "s"} discovered across accessible Facebook Pages, Business Portfolios and the selected ad account.`;
            }
          } catch (error) {
            warnings.push(`Instagram identities linked to the selected ad account could not be loaded: ${errorMessage(error)}`);
          }
        } else {
          warnings.push("The selected account's linked Instagram identities were not checked because neither ads_read nor ads_management is granted.");
        }
      } catch (error) {
        const cachedStatus = classifyMetaAccountStatus(
          selectedAdAccount.providerData?.account_status ?? selectedAdAccount.providerData?.status,
        );
        selectedAccountResult = {
          id: accountNodeId,
          name: selectedAdAccount.name,
          providerStatusCode: cachedStatus.code,
          providerStatusLabel: cachedStatus.code === null ? "Live status unavailable" : cachedStatus.label,
          readiness: "unable_to_verify",
          message: `The selected ad account could not be re-validated with Meta: ${errorMessage(error)}`,
          linkedInstagramAccounts: [],
          userAccess: classifyMetaUserTasks(undefined),
          business: selectedAccountBusiness,
        };
        warnings.push(`Selected Meta ad account validation failed: ${errorMessage(error)}`);
      }
    }
  }

  businessPortfolios.items = businessPortfolios.items.map((portfolio) => {
    const isOwner = selectedAccountBusiness?.id === portfolio.id;
    const businessAccountCheck = businessAccountInventory.get(portfolio.id);
    const accessType = businessAccountCheck?.accessType;
    const isBusinessAdmin = portfolio.permittedRoles.some((role) => role.toUpperCase() === "ADMIN");
    let relationship: MetaBusinessAdAccountRelationship = "not_selected";

    if (selectedAdAccount) {
      if (selectedAccountBusinessLookupSucceeded && selectedAccountBusiness) {
        if (isOwner) {
          relationship = accessType === "AGENCY" ? "unable_to_verify" : "owned_by_selected_business";
        } else if (accessType === "AGENCY") {
          relationship = "agency_access";
        } else if (!businessAccountCheck?.checkSucceeded) {
          relationship = "unable_to_verify";
        } else if (businessAccountCheck.accountFound) {
          relationship = "unable_to_verify";
        } else {
          relationship = "owned_by_another_business";
        }
      } else if (selectedAccountBusinessLookupSucceeded && !selectedAccountBusiness) {
        relationship = businessAccountCheck?.checkSucceeded && !businessAccountCheck.accountFound
          ? "not_connected"
          : "unable_to_verify";
      } else if (accessType === "OWNER") {
        relationship = "owned_by_selected_business";
      } else if (accessType === "AGENCY") {
        relationship = "agency_access";
      } else {
        relationship = "unable_to_verify";
      }
    }

    const canClaimSelectedAdAccount = Boolean(
      selectedAdAccount &&
      selectedAccountBusinessLookupSucceeded &&
      !selectedAccountBusiness &&
      businessAccountCheck?.checkSucceeded &&
      !businessAccountCheck.accountFound &&
      isBusinessAdmin,
    );

    return {
      ...portfolio,
      selectedAdAccountRelationship: relationship,
      canClaimSelectedAdAccount,
      selectedAdAccountOwner: selectedAccountBusiness,
    };
  });

  return {
    success: true,
    apiVersion: graphApiVersion,
    checkedAt: new Date().toISOString(),
    permissions: toPermissionResult(permissionStates, permissionLookupSucceeded),
    selectedAdAccount: selectedAccountResult,
    businessPortfolios,
    pages,
    instagramAccounts,
    pixels,
    warnings,
    readOnly: true,
  };
}
