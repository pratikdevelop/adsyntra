const GOOGLE_ADS_API_VERSION = "v26";
const GOOGLE_ADS_SEARCH_URL = "https://googleads.googleapis.com";

type GoogleReadinessStatus =
  | "ready"
  | "action_required"
  | "not_eligible"
  | "permission_missing"
  | "not_selected"
  | "unable_to_verify";

type GoogleAccessRole =
  | "ADMIN"
  | "STANDARD"
  | "READ_ONLY"
  | "EMAIL_ONLY"
  | "BILLING"
  | "UNKNOWN"
  | "UNSPECIFIED";

interface GoogleAdsSearchResponse<T> {
  results?: T[];
  nextPageToken?: string;
}

interface GoogleAdsApiErrorBody {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    details?: unknown[];
  };
}

interface GoogleAdsCustomerRow {
  customer?: {
    id?: string | number;
    descriptiveName?: string;
    status?: string;
  };
}

interface GoogleAdsCampaignDeclarationRow {
  campaign?: {
    id?: string | number;
    name?: string;
  };
}

interface GoogleAdsUserAccessRow {
  customerUserAccess?: {
    accessRole?: string;
    userId?: string | number;
  };
  customer_user_access?: {
    access_role?: string;
    user_id?: string | number;
  };
}

export interface SelectedGoogleAdsAccount {
  externalAccountId: string;
  name: string;
}

export interface GoogleAdsUndeclaredCampaign {
  id: string;
  name: string | null;
}

export interface GoogleAdsPoliticalDeclarationReadiness {
  status: "ready" | "action_required" | "unable_to_verify" | "not_selected";
  undeclaredCampaignCount: number | null;
  sampleCampaigns: GoogleAdsUndeclaredCampaign[];
  possiblyTruncated: boolean;
  message: string;
}

export interface GoogleAdsAccessReadinessResult {
  success: true;
  apiVersion: string;
  checkedAt: string;
  account: null | {
    id: string;
    name: string;
    providerStatus: string | null;
    providerStatusLabel: string;
    readiness: GoogleReadinessStatus;
    message: string;
  };
  undeclaredCampaigns: GoogleAdsPoliticalDeclarationReadiness;
  userAccessRoster: {
    status: GoogleReadinessStatus;
    totalUsers: number | null;
    roleCounts: Record<GoogleAccessRole, number> | null;
    message: string;
  };
  connectedIdentityRole: {
    status: "not_matched";
    message: string;
  };
  warnings: string[];
  readOnly: true;
}

class GoogleAdsRequestError extends Error {
  readonly responseBody: unknown;
  readonly httpStatus: number;

  constructor(message: string, httpStatus: number, responseBody: unknown) {
    super(message);
    this.name = "GoogleAdsRequestError";
    this.httpStatus = httpStatus;
    this.responseBody = responseBody;
  }
}

export function normalizeGoogleAdsCustomerId(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim();
  const match = raw.match(/^(?:customers\/)?(\d{6,20})$/);
  return match?.[1] ?? null;
}

export function classifyGoogleAdsCustomerStatus(value: unknown): {
  status: GoogleReadinessStatus;
  label: string;
  message: string;
} {
  const normalized = typeof value === "string" ? value.trim().toUpperCase() : "";
  switch (normalized) {
    case "ENABLED":
      return {
        status: "ready",
        label: "Enabled",
        message: "Google Ads reports that this customer account is enabled.",
      };
    case "CANCELED":
      return {
        status: "action_required",
        label: "Canceled",
        message: "The Google Ads account is canceled. Review its status in Google Ads before using it.",
      };
    case "SUSPENDED":
      return {
        status: "not_eligible",
        label: "Suspended",
        message: "Google Ads reports that this customer account is suspended.",
      };
    case "CLOSED":
      return {
        status: "not_eligible",
        label: "Closed",
        message: "Google Ads reports that this customer account is closed.",
      };
    default:
      return {
        status: "unable_to_verify",
        label: normalized || "Unknown",
        message: "Google Ads did not return a recognized customer status.",
      };
  }
}

function createEmptyRoleCounts(): Record<GoogleAccessRole, number> {
  return {
    ADMIN: 0,
    STANDARD: 0,
    READ_ONLY: 0,
    EMAIL_ONLY: 0,
    BILLING: 0,
    UNKNOWN: 0,
    UNSPECIFIED: 0,
  };
}

export function summarizeGoogleAdsUserAccess(rows: unknown[]): {
  totalUsers: number;
  roleCounts: Record<GoogleAccessRole, number>;
} {
  const roleCounts = createEmptyRoleCounts();
  const uniqueUsers = new Map<string, GoogleAccessRole>();

  rows.forEach((row, index) => {
    if (!row || typeof row !== "object") return;
    const value = row as GoogleAdsUserAccessRow;
    const userId = value.customerUserAccess?.userId ?? value.customer_user_access?.user_id;
    const rawRole = value.customerUserAccess?.accessRole ?? value.customer_user_access?.access_role;
    const roleText = typeof rawRole === "string" ? rawRole.trim().toUpperCase() : "UNSPECIFIED";
    const knownRoles = Object.keys(roleCounts) as GoogleAccessRole[];
    const role = knownRoles.includes(roleText as GoogleAccessRole)
      ? roleText as GoogleAccessRole
      : "UNKNOWN";
    const key = userId === undefined || userId === null
      ? "row-" + String(index)
      : String(userId);
    uniqueUsers.set(key, role);
  });

  for (const role of uniqueUsers.values()) roleCounts[role] += 1;
  return { totalUsers: uniqueUsers.size, roleCounts };
}

export function isGoogleAdsPermissionError(value: unknown): boolean {
  const serialized = typeof value === "string" ? value : JSON.stringify(value ?? "");
  return /USER_PERMISSION_DENIED|PERMISSION_DENIED|USER_NOT_AUTHORIZED|authorizationError/i.test(serialized) ||
    /permission.*denied|not authorized to access|does not have.*permission/i.test(serialized);
}

function apiErrorMessage(value: unknown, fallback: string): string {
  if (value && typeof value === "object" && "error" in value) {
    const error = (value as GoogleAdsApiErrorBody).error;
    if (typeof error?.message === "string" && error.message.trim()) return error.message.trim();
  }
  return fallback;
}

async function searchAll<T>(
  customerId: string,
  accessToken: string,
  query: string,
  fetcher: typeof fetch = fetch,
): Promise<T[]> {
  const rows: T[] = [];
  let pageToken: string | undefined;
  let pageCount = 0;

  while (true) {
    pageCount += 1;
    const response = await fetcher(
      GOOGLE_ADS_SEARCH_URL + "/" + GOOGLE_ADS_API_VERSION + "/customers/" + customerId + "/googleAds:search",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + accessToken,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          query,
          ...(pageToken ? { pageToken } : {}),
        }),
        signal: AbortSignal.timeout(30000),
      },
    );

    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      throw new GoogleAdsRequestError(
        apiErrorMessage(body, "Google Ads API returned HTTP " + String(response.status) + "."),
        response.status,
        body,
      );
    }

    const page = (body ?? {}) as GoogleAdsSearchResponse<T>;
    if (Array.isArray(page.results)) rows.push(...page.results);
    if (rows.length > 5000) {
      throw new GoogleAdsRequestError(
        "Google Ads returned more than 5,000 user-access rows; the read-only check was stopped for safety.",
        200,
        null,
      );
    }
    if (!page.nextPageToken) break;
    if (pageCount >= 20) {
      throw new GoogleAdsRequestError(
        "Google Ads user-access pagination reached the 20-page safety limit.",
        200,
        null,
      );
    }
    pageToken = page.nextPageToken;
  }

  return rows;
}

export async function discoverGoogleAdsUndeclaredCampaigns(
  accessToken: string,
  selectedAccount: SelectedGoogleAdsAccount | null,
  fetcher: typeof fetch = fetch,
): Promise<GoogleAdsPoliticalDeclarationReadiness> {
  if (!selectedAccount) {
    return {
      status: "not_selected",
      undeclaredCampaignCount: null,
      sampleCampaigns: [],
      possiblyTruncated: false,
      message: "Select a Google Ads customer account before checking campaign political-advertising declarations.",
    };
  }

  const customerId = normalizeGoogleAdsCustomerId(selectedAccount.externalAccountId);
  if (!customerId) {
    return {
      status: "unable_to_verify",
      undeclaredCampaignCount: null,
      sampleCampaigns: [],
      possiblyTruncated: false,
      message: "The selected Google Ads customer ID is invalid; existing campaign declarations could not be checked.",
    };
  }

  try {
    const rows = await searchAll<GoogleAdsCampaignDeclarationRow>(
      customerId,
      accessToken,
      "SELECT campaign.id, campaign.name FROM campaign WHERE campaign.missing_eu_political_advertising_declaration = TRUE LIMIT 101",
      fetcher,
    );
    const possiblyTruncated = rows.length > 100;
    const samples = rows.slice(0, 10).flatMap((row) => {
      const id = row.campaign?.id;
      if (id === undefined || id === null) return [];
      return [{
        id: String(id),
        name: typeof row.campaign?.name === "string" && row.campaign.name.trim()
          ? row.campaign.name.trim()
          : null,
      }];
    });

    if (rows.length > 0) {
      const countLabel = possiblyTruncated ? "at least 100" : String(rows.length);
      return {
        status: "action_required",
        undeclaredCampaignCount: possiblyTruncated ? 100 : rows.length,
        sampleCampaigns: samples,
        possiblyTruncated,
        message: `Google Ads found ${countLabel} existing campaign(s) without an EU political-advertising declaration. Declare those campaigns in Google Ads before changing their geographic targeting from AdSyntra.`,
      };
    }

    return {
      status: "ready",
      undeclaredCampaignCount: 0,
      sampleCampaigns: [],
      possiblyTruncated: false,
      message: "No existing campaigns missing an EU political-advertising declaration were found in this account.",
    };
  } catch (error) {
    return {
      status: "unable_to_verify",
      undeclaredCampaignCount: null,
      sampleCampaigns: [],
      possiblyTruncated: false,
      message: error instanceof Error
        ? `AdSyntra could not verify existing Google Ads campaign declarations: ${error.message}`
        : "AdSyntra could not verify existing Google Ads campaign declarations.",
    };
  }
}

function emptyUserAccessRoster(
  status: GoogleReadinessStatus,
  message: string,
): GoogleAdsAccessReadinessResult["userAccessRoster"] {
  return {
    status,
    totalUsers: null,
    roleCounts: null,
    message,
  };
}

export async function discoverGoogleAdsAccessReadiness(
  accessToken: string,
  selectedAccount: SelectedGoogleAdsAccount | null,
): Promise<GoogleAdsAccessReadinessResult> {
  const warnings: string[] = [];
  const checkedAt = new Date().toISOString();

  if (!selectedAccount) {
    return {
      success: true,
      apiVersion: GOOGLE_ADS_API_VERSION,
      checkedAt,
      account: null,
      undeclaredCampaigns: {
        status: "not_selected",
        undeclaredCampaignCount: null,
        sampleCampaigns: [],
        possiblyTruncated: false,
        message: "No Google Ads account is selected.",
      },
      userAccessRoster: emptyUserAccessRoster(
        "not_selected",
        "Select a Google Ads customer account before checking its access details.",
      ),
      connectedIdentityRole: {
        status: "not_matched",
        message: "No selected customer account is available for this check.",
      },
      warnings,
      readOnly: true,
    };
  }

  const customerId = normalizeGoogleAdsCustomerId(selectedAccount.externalAccountId);
  if (!customerId) {
    return {
      success: true,
      apiVersion: GOOGLE_ADS_API_VERSION,
      checkedAt,
      account: {
        id: selectedAccount.externalAccountId,
        name: selectedAccount.name,
        providerStatus: null,
        providerStatusLabel: "Invalid customer ID",
        readiness: "unable_to_verify",
        message: "The saved Google Ads customer ID is not in the expected customers/{id} format.",
      },
      undeclaredCampaigns: {
        status: "unable_to_verify",
        undeclaredCampaignCount: null,
        sampleCampaigns: [],
        possiblyTruncated: false,
        message: "The selected Google Ads customer ID is invalid.",
      },
      userAccessRoster: emptyUserAccessRoster(
        "unable_to_verify",
        "The user-access roster cannot be queried because the selected customer ID is invalid.",
      ),
      connectedIdentityRole: {
        status: "not_matched",
        message: "The connected Google identity's individual role has not been matched to a roster entry.",
      },
      warnings: ["Selected Google Ads account ID could not be normalized."],
      readOnly: true,
    };
  }

  let account: GoogleAdsAccessReadinessResult["account"] = {
    id: "customers/" + customerId,
    name: selectedAccount.name,
    providerStatus: null,
    providerStatusLabel: "Unable to verify",
    readiness: "unable_to_verify",
    message: "Google Ads account status has not been verified.",
  };

  try {
    const rows = await searchAll<GoogleAdsCustomerRow>(
      customerId,
      accessToken,
      "SELECT customer.id, customer.descriptive_name, customer.status FROM customer",
    );
    const customer = rows[0]?.customer;
    if (!customer) {
      account = {
        ...account,
        message: "Google Ads did not return the selected customer details.",
      };
    } else {
      const status = classifyGoogleAdsCustomerStatus(customer.status);
      account = {
        id: customer.id ? "customers/" + String(customer.id).replace(/^customers\//, "") : "customers/" + customerId,
        name: customer.descriptiveName?.trim() || selectedAccount.name,
        providerStatus: customer.status ?? null,
        providerStatusLabel: status.label,
        readiness: status.status,
        message: status.message,
      };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google Ads account lookup failed.";
    account = {
      ...account,
      message: "Google Ads could not verify the selected customer: " + message,
    };
    warnings.push("Selected customer status lookup failed.");
  }

  let userAccessRoster: GoogleAdsAccessReadinessResult["userAccessRoster"];
  try {
    const rows = await searchAll<GoogleAdsUserAccessRow>(
      customerId,
      accessToken,
      "SELECT customer_user_access.user_id, customer_user_access.access_role FROM customer_user_access",
    );
    if (rows.length === 0) {
      userAccessRoster = emptyUserAccessRoster(
        "unable_to_verify",
        "Google Ads returned no confirmed user-access rows for this customer. The current user's role could not be verified.",
      );
    } else {
      const summary = summarizeGoogleAdsUserAccess(rows);
      userAccessRoster = {
        status: "ready",
        totalUsers: summary.totalUsers,
        roleCounts: summary.roleCounts,
        message: "The confirmed-user access roster was read successfully. Pending invitations are not included.",
      };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google Ads user-access lookup failed.";
    if (isGoogleAdsPermissionError(error instanceof GoogleAdsRequestError ? error.responseBody : message)) {
      userAccessRoster = emptyUserAccessRoster(
        "permission_missing",
        "Google Ads did not allow this connection to read the account's user-access roster. The selected account details may still be readable; this result does not prove that standard campaign access is missing.",
      );
    } else {
      userAccessRoster = emptyUserAccessRoster(
        "unable_to_verify",
        "The user-access roster could not be verified. Review the warning details and retry.",
      );
    }
    warnings.push("Google Ads user-access roster lookup failed.");
  }

  const undeclaredCampaigns = await discoverGoogleAdsUndeclaredCampaigns(
    accessToken,
    selectedAccount,
  );
  if (undeclaredCampaigns.status === "action_required") {
    warnings.push(undeclaredCampaigns.message);
  } else if (undeclaredCampaigns.status === "unable_to_verify") {
    warnings.push("Existing campaign EU political-advertising declarations could not be verified.");
  }

  return {
    success: true,
    apiVersion: GOOGLE_ADS_API_VERSION,
    checkedAt,
    account,
    undeclaredCampaigns,
    userAccessRoster,
    connectedIdentityRole: {
      status: "not_matched",
      message: "AdSyntra does not request a separate Google profile identity scope, so it does not match a role-roster row to an email address. Role counts are shown without exposing user emails or claiming an individual role.",
    },
    warnings,
    readOnly: true,
  };
}
