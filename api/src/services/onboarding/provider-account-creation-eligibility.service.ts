import type { MetaAssetDiscoveryResult } from "../meta-asset-discovery.service.js";
import {
  canUseGoogleAdsAccountCreationMethods,
  googleAdsAccountCreationAccessMessage,
  type GoogleAdsApiAccessLevel,
} from "../../config/google-ads-api-access-level.js";

export type ProviderEligibilityStatus =
  | "not_connected"
  | "discovery_required"
  | "existing_account_available"
  | "ready_for_confirmation"
  | "conditional"
  | "manual_setup_required"
  | "permission_required"
  | "platform_configuration_required"
  | "not_eligible"
  | "unable_to_verify";

export interface EligibilityAction {
  id: string;
  title: string;
  description: string;
  owner: "you" | "adsyntra" | "provider";
  blocking: boolean;
  url?: string;
}

export interface ProviderAccountCreationEligibility {
  provider: "google" | "meta";
  status: ProviderEligibilityStatus;
  title: string;
  summary: string;
  actions: EligibilityAction[];
  facts: string[];
  readOnly: true;
  noAssetsCreated: true;
}

export interface GoogleAccountSnapshot {
  id: string;
  name: string;
  isManager: boolean | null;
  accountStatus: string | null;
  source: string | null;
}

export interface MetaExistingAdAccount {
  name: string;
  status: number | null;
}

export interface GoogleManagerValidation {
  status: "eligible" | "not_eligible" | "error";
  message: string;
  errorCode?: string;
}

export interface BusinessProfileSetup {
  businessName: string;
  businessEmail: string;
  industry: { code: string; label: string };
  currency: string;
  timezone: string;
}

function normalizedText(value: unknown): string {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function normalizeGoogleManagerCustomerId(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const match = String(value).trim().match(/^(?:customers\/)?(\d{6,20})$/);
  return match?.[1] ?? null;
}

/**
 * Google Ads createCustomerClient supports validateOnly, but the method itself
 * is Explorer-restricted. This service fails closed unless the Cloud project
 * is configured with Basic or Standard access.
 */
export async function validateGoogleManagerCanCreateClient(
  input: {
    accessToken: string;
    developerToken?: string;
    managerCustomerId: string;
    profile: BusinessProfileSetup;
    apiAccessLevel: GoogleAdsApiAccessLevel;
  },
  fetcher: typeof fetch = fetch,
): Promise<GoogleManagerValidation> {
  if (!canUseGoogleAdsAccountCreationMethods(input.apiAccessLevel)) {
    return {
      status: "error",
      errorCode: "API_ACCESS_LEVEL_RESTRICTED",
      message: googleAdsAccountCreationAccessMessage(input.apiAccessLevel),
    };
  }

  const managerId = normalizeGoogleManagerCustomerId(input.managerCustomerId);
  if (!managerId) {
    return { status: "error", errorCode: "INVALID_MANAGER_ID", message: "The discovered Google Manager Account ID could not be verified." };
  }

  try {
    const response = await fetcher(
      `https://googleads.googleapis.com/v26/customers/${managerId}:createCustomerClient`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
          ...(input.developerToken?.trim() ? { "developer-token": input.developerToken.trim() } : {}),
          "login-customer-id": managerId,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          customerClient: {
            descriptiveName: input.profile.businessName,
            currencyCode: input.profile.currency,
            timeZone: input.profile.timezone,
          },
          validateOnly: true,
        }),
        signal: AbortSignal.timeout(20_000),
      },
    );

    const body: unknown = await response.json().catch(() => null);
    if (response.ok) {
      return {
        status: "eligible",
        message: "Google Ads accepted the validate-only request. The manager passed this API check; no account was created.",
      };
    }

    const error = asRecord(asRecord(body).error);
    const message = typeof error.message === "string"
      ? error.message
      : `Google Ads returned HTTP ${response.status} during the validate-only check.`;
    const serialized = JSON.stringify(body ?? "");
    const knownCodes = [
      "CREATION_DENIED_INELIGIBLE_MCC",
      "CREATION_DENIED_FOR_POLICY_VIOLATION",
      "TOO_MANY_ACCOUNTS",
      "TOO_MANY_ACCOUNTS_AT_MANAGER",
      "MAX_DEPTH_EXCEEDED",
    ];
    const errorCode = knownCodes.find((code) => serialized.includes(code));

    return {
      status: errorCode ? "not_eligible" : "error",
      message,
      ...(errorCode ? { errorCode } : {}),
    };
  } catch (error) {
    return {
      status: "error",
      errorCode: "REQUEST_FAILED",
      message: error instanceof Error ? error.message : "Google Ads manager eligibility could not be checked.",
    };
  }
}

export function evaluateGoogleAccountCreationEligibility(input: {
  connected: boolean;
  discoveryCompleted: boolean;
  accounts: GoogleAccountSnapshot[];
  profile: BusinessProfileSetup;
  managerValidation?: GoogleManagerValidation | null;
}): ProviderAccountCreationEligibility {
  const base = { provider: "google" as const, readOnly: true as const, noAssetsCreated: true as const };

  if (!input.connected) {
    return {
      ...base,
      status: "not_connected",
      title: "Connect Google Ads",
      summary: "Connect the Google identity that should manage your advertising. An existing Ads account is not required just to connect.",
      actions: [{ id: "connect-google", title: "Connect Google", description: "Authorize the Google identity you want to use with AdSyntra.", owner: "you", blocking: true }],
      facts: [],
    };
  }

  if (!input.discoveryCompleted) {
    return {
      ...base,
      status: "discovery_required",
      title: "Check Google account access",
      summary: "Google is connected, but account discovery has not completed for this onboarding run.",
      actions: [{ id: "discover-google", title: "Refresh Google Ads discovery", description: "AdSyntra must check whether this identity can access an advertiser account or a Manager Account.", owner: "you", blocking: true }],
      facts: [],
    };
  }

  const activeAccounts = input.accounts.filter((account) =>
    account.isManager === false && normalizedText(account.accountStatus) === "ENABLED",
  );

  if (activeAccounts.length > 0) {
    return {
      ...base,
      status: "existing_account_available",
      title: "An existing Google Ads account is available",
      summary: "AdSyntra found an enabled advertiser account this Google identity can access. Reuse it where possible instead of creating a duplicate.",
      actions: [{
        id: "select-google-existing",
        title: "Review and select the existing account",
        description: "Choose the advertiser account in Account Connections before preparing campaigns.",
        owner: "you",
        blocking: false,
      }],
      facts: activeAccounts.map((account) => account.name),
    };
  }

  const unclassifiedAccounts = input.accounts.filter((account) =>
    account.isManager === null || !account.accountStatus,
  );
  if (unclassifiedAccounts.length > 0) {
    return {
      ...base,
      status: "unable_to_verify",
      title: "Google Ads account details need another check",
      summary: "Google returned accessible customer accounts, but AdSyntra could not verify their manager type or account status. It will not recommend creating a new account until those details are clear.",
      actions: [{
        id: "discover-google",
        title: "Refresh Google Ads account discovery",
        description: "AdSyntra will reload the customer details before deciding whether an account can be reused or created under a Manager Account.",
        owner: "you",
        blocking: true,
      }],
      facts: unclassifiedAccounts.map((account) => account.name),
    };
  }

  const inactiveAdvertisers = input.accounts.filter((account) =>
    account.isManager === false && normalizedText(account.accountStatus) !== "ENABLED",
  );
  if (inactiveAdvertisers.length > 0) {
    return {
      ...base,
      status: "not_eligible",
      title: "The discovered Google Ads account is not active",
      summary: "Google returned advertiser accounts, but none is in ENABLED status. AdSyntra will not silently create another account to bypass a provider restriction.",
      actions: [{
        id: "google-review-account-status",
        title: "Review the Google Ads account status",
        description: "Resolve the provider-side account restriction or confirm which other authorized account should be used.",
        owner: "you",
        blocking: true,
        url: "https://ads.google.com/home/",
      }],
      facts: inactiveAdvertisers.map((account) => `${account.name}: ${account.accountStatus}`),
    };
  }

  const directManagers = input.accounts.filter((account) =>
    account.isManager === true &&
    (!account.source || account.source === "DIRECT_ACCESS"),
  );
  const managers = directManagers.filter((account) =>
    normalizedText(account.accountStatus) === "ENABLED",
  );

  if (directManagers.length > 0 && managers.length === 0) {
    return {
      ...base,
      status: "not_eligible",
      title: "The accessible Google Manager Account is not active",
      summary: "A directly accessible Manager Account was found, but Google did not report it as ENABLED. AdSyntra cannot use it to create a client account.",
      actions: [{
        id: "google-review-manager-status",
        title: "Review the Manager Account status with Google",
        description: "Resolve the provider restriction or connect a different eligible Manager Account.",
        owner: "you",
        blocking: true,
        url: "https://ads.google.com/home/",
      }],
      facts: directManagers.map((account) => `${account.name}: ${account.accountStatus}`),
    };
  }

  if (managers.length === 0) {
    const indirectManagers = input.accounts.filter((account) =>
      account.isManager === true && account.source === "MANAGER_HIERARCHY",
    );
    if (indirectManagers.length > 0) {
      return {
        ...base,
        status: "manual_setup_required",
        title: "Direct Manager Account access is required",
        summary: "A Manager Account appears in the discovered hierarchy, but this identity does not have direct access to it. Google requires an eligible Manager Account to create a new client; AdSyntra cannot use an indirect manager relationship as proof of creation authority.",
        actions: [{
          id: "google-request-manager-access",
          title: "Ask the Manager Account admin for direct access",
          description: "After the admin grants the appropriate access, return to AdSyntra and refresh discovery.",
          owner: "you",
          blocking: true,
          url: "https://ads.google.com/home/",
        }],
        facts: indirectManagers.map((account) => account.name),
      };
    }

    const unknownManagerSources = input.accounts.filter((account) =>
      account.isManager === true && !account.source,
    );
    if (unknownManagerSources.length > 0) {
      return {
        ...base,
        status: "unable_to_verify",
        title: "Google Manager Account access type needs verification",
        summary: "AdSyntra found a Manager Account but the saved discovery record does not say whether this Google identity has direct access or only an indirect hierarchy relationship. It will not use an unverified manager to request account creation.",
        actions: [{
          id: "discover-google",
          title: "Refresh Google Ads account discovery",
          description: "Refresh the account inventory so AdSyntra can verify whether the Manager Account is directly accessible to this Google identity.",
          owner: "you",
          blocking: true,
        }],
        facts: unknownManagerSources.map((account) => account.name),
      };
    }

    return {
      ...base,
      status: "manual_setup_required",
      title: "One first-time Google Ads setup step is required",
      summary: "Google's API creates a client account under an existing eligible Manager Account. It does not create the first standalone Ads account for a new Google identity, so AdSyntra cannot complete this first step through the current API flow.",
      actions: [{
        id: "google-first-account",
        title: "Complete your first Google Ads setup",
        description: "Open Google Ads while signed in with this same Google identity. Complete Google's initial account setup, then return to AdSyntra and refresh discovery.",
        owner: "you",
        blocking: true,
        url: "https://ads.google.com/home/",
      }],
      facts: [
        `${input.accounts.length} accessible Google account(s) were discovered.`,
        "No directly accessible, eligible Manager Account was identified.",
      ],
    };
  }

  if (!input.managerValidation) {
    return {
      ...base,
      status: "unable_to_verify",
      title: "Google Manager Account check is incomplete",
      summary: "AdSyntra found a Manager Account but did not receive a validate-only result. Retry before making a creation decision.",
      actions: [{ id: "retry-google-validation", title: "Retry the Google eligibility check", description: "Google's validateOnly option checks eligibility without creating an account.", owner: "you", blocking: true }],
      facts: managers.map((account) => account.name),
    };
  }

  if (input.managerValidation.status === "eligible") {
    return {
      ...base,
      status: "ready_for_confirmation",
      title: "Google account creation passed the eligibility check",
      summary: "Google Ads accepted the validate-only request for this Manager Account. The new client account can be prepared for review, but it will not be created until you approve a separate provisioning step.",
      actions: [{ id: "review-google-account", title: "Review account name, currency and time zone", description: "Confirm these details before the separate creation step. Google treats currency and time zone as immutable after account creation.", owner: "you", blocking: true }],
      facts: [
        `Manager Account: ${managers[0]?.name ?? "Available"}`,
        `Business name: ${input.profile.businessName}`,
        `Currency: ${input.profile.currency}`,
        `Time zone: ${input.profile.timezone}`,
        "Google's validate-only request succeeded; no account was created.",
      ],
    };
  }

  const code = input.managerValidation.errorCode ?? "";
  if (code === "API_ACCESS_LEVEL_RESTRICTED") {
    return {
      ...base,
      status: "platform_configuration_required",
      title: "AdSyntra's Google Ads API access needs an upgrade",
      summary: "Google restricts Manager Account client creation and account-linking methods at Explorer access. This does not stop you from connecting an existing advertiser account. A first-time advertiser can complete the initial account setup directly with Google, then return to AdSyntra and refresh discovery. Basic or Standard access is required before AdSyntra can call the restricted MCC methods.",
      actions: [
        {
          id: "google-first-account-manual",
          title: "Create or finish your Google Ads account with Google",
          description: "Use the same Google identity, complete Google's account setup, then return to this saved AdSyntra onboarding run and refresh Google Ads discovery.",
          owner: "you",
          blocking: true,
          url: "https://ads.google.com/home/",
        },
        {
          id: "google-api-access-upgrade",
          title: "AdSyntra: complete Google API access requirements",
          description: "OAuth brand verification is required before applying for Basic access. After Google confirms Basic or Standard access in the Cloud project, update the server-side access-level setting and recheck provider eligibility.",
          owner: "adsyntra",
          blocking: false,
          url: "https://developers.google.com/google-ads/api/docs/api-policy/access-levels",
        },
      ],
      facts: [
        input.managerValidation.message,
        "Existing advertiser-account OAuth connection and discovery remain available.",
        "No Google Ads account, campaign, payment method or ad was created or changed.",
      ],
    };
  }

  if (code === "CREATION_DENIED_INELIGIBLE_MCC") {
    return {
      ...base,
      status: "manual_setup_required",
      title: "This Google Manager Account cannot create a client account yet",
      summary: "Google rejected the manager eligibility check. Its documented requirement includes more than USD 1,000 in advertiser spend and good standing with Google Ads policies.",
      actions: [{ id: "google-manager-eligibility", title: "Review Manager Account eligibility with Google", description: "Use an eligible Manager Account or complete the required provider-side steps, then refresh the validate-only check.", owner: "you", blocking: true, url: "https://support.google.com/google-ads/" }],
      facts: [input.managerValidation.message],
    };
  }

  if (code === "CREATION_DENIED_FOR_POLICY_VIOLATION") {
    return {
      ...base,
      status: "not_eligible",
      title: "Google did not approve client-account creation",
      summary: "Google Ads returned a policy-related creation denial. AdSyntra cannot override this provider decision.",
      actions: [{ id: "google-policy-review", title: "Review the Google Ads policy restriction", description: "Follow Google's guidance for the affected Manager Account.", owner: "you", blocking: true, url: "https://support.google.com/google-ads/" }],
      facts: [input.managerValidation.message],
    };
  }

  if (["TOO_MANY_ACCOUNTS", "TOO_MANY_ACCOUNTS_AT_MANAGER", "MAX_DEPTH_EXCEEDED"].includes(code)) {
    return {
      ...base,
      status: "manual_setup_required",
      title: "Google's manager hierarchy limit was reached",
      summary: "Google rejected client-account creation because of an account or hierarchy limit. Resolve the condition before retrying.",
      actions: [{ id: "google-manager-limit", title: "Review the Manager Account hierarchy", description: "Use another eligible Manager Account or resolve the limit with Google.", owner: "you", blocking: true, url: "https://support.google.com/google-ads/" }],
      facts: [input.managerValidation.message],
    };
  }

  return {
    ...base,
    status: "unable_to_verify",
    title: "Google could not confirm Manager Account eligibility",
    summary: "The validate-only request did not complete successfully. AdSyntra has not created an account. Review the provider response and retry after the issue is resolved.",
    actions: [{ id: "retry-google-validation", title: "Review the Google API check and retry", description: "This validation-only call does not create an account.", owner: "adsyntra", blocking: true }],
    facts: [input.managerValidation.message],
  };
}

function granted(discovery: MetaAssetDiscoveryResult, name: string): boolean | null {
  const state = discovery.permissions.find((permission) => permission.name === name)?.state;
  if (state === "granted") return true;
  if (state === "unknown" || state === undefined) return null;
  return false;
}

export function evaluateMetaAccountCreationEligibility(input: {
  connected: boolean;
  discovery: MetaAssetDiscoveryResult | null;
  existingAdAccounts: MetaExistingAdAccount[];
  profile: Pick<BusinessProfileSetup, "businessName" | "businessEmail" | "industry" | "timezone">;
}): ProviderAccountCreationEligibility {
  const base = { provider: "meta" as const, readOnly: true as const, noAssetsCreated: true as const };

  if (!input.connected) {
    return {
      ...base,
      status: "not_connected",
      title: "Connect Meta",
      summary: "Connect the Facebook identity that has access to the Meta Ad Account you want to use.",
      actions: [{
        id: "connect-meta",
        title: "Connect Meta",
        description: "Authorize the Facebook identity you want AdSyntra to use.",
        owner: "you",
        blocking: true,
      }],
      facts: [],
    };
  }

  // Reuse an existing active Ad Account before requiring Business Portfolio
  // discovery. Business Portfolio ownership and asset inventory are optional
  // organization features, not prerequisites for the basic campaign workflow.
  if (input.existingAdAccounts.length > 0) {
    const activeAccounts = input.existingAdAccounts.filter((account) => account.status === 1);
    if (activeAccounts.length > 0) {
      return {
        ...base,
        status: "existing_account_available",
        title: "An active Meta Ad Account is available",
        summary: "AdSyntra found an active Ad Account that this Meta identity can access. Select it and continue; you do not need to own or claim a Business Portfolio to use this account.",
        actions: [{
          id: "select-meta-existing",
          title: "Review and select the existing account",
          description: "Choose the active advertiser account in Account Connections before preparing campaigns.",
          owner: "you",
          blocking: false,
        }],
        facts: [
          ...activeAccounts.map((account) => account.name),
          "Business Portfolio ownership is optional for this existing-account workflow.",
          "The campaign builder will separately verify the selected Facebook Page, objective-specific assets and permissions.",
        ],
      };
    }

    const accountNames = input.existingAdAccounts.map((account) =>
      account.status === null ? `${account.name}: status not returned` : `${account.name}: status ${account.status}`,
    );
    const billingActionAccounts = input.existingAdAccounts.filter((account) => [3, 8, 9].includes(account.status ?? -1));
    const restrictedAccounts = input.existingAdAccounts.filter((account) => [2, 7, 100, 101].includes(account.status ?? -1));
    const unknownAccounts = input.existingAdAccounts.filter((account) =>
      account.status === null || ![1, 2, 3, 7, 8, 9, 100, 101].includes(account.status),
    );

    if (unknownAccounts.length > 0) {
      return {
        ...base,
        status: "unable_to_verify",
        title: "Meta Ad Account status needs verification",
        summary: "AdSyntra found an existing Meta Ad Account but could not confirm whether it is active. It will not suggest creating another account until the current account status is verified.",
        actions: [{
          id: "retry-meta-discovery",
          title: "Refresh Meta Ad Account status",
          description: "Refresh the account inventory and status from Meta before deciding whether to reuse the account or follow a provider setup path.",
          owner: "you",
          blocking: true,
        }],
        facts: accountNames,
      };
    }

    if (restrictedAccounts.length > 0) {
      return {
        ...base,
        status: "not_eligible",
        title: "Meta reported a restricted or closed Ad Account",
        summary: "Meta returned an existing account in a disabled, risk-review or closed state. AdSyntra will not create another account to bypass a provider restriction. Review the restriction with Meta.",
        actions: [{
          id: "meta-review-account-status",
          title: "Review the Ad Account restriction with Meta",
          description: "Resolve the provider restriction or ask Meta which account setup path is permitted for this identity.",
          owner: "you",
          blocking: true,
          url: "https://business.facebook.com/settings/ad-accounts",
        }],
        facts: accountNames,
      };
    }

    if (billingActionAccounts.length > 0) {
      return {
        ...base,
        status: "manual_setup_required",
        title: "The existing Meta Ad Account needs a billing action",
        summary: "Meta reports an unsettled, pending-settlement or grace-period status. Resolve the provider-side billing action before using this account. AdSyntra will not create a duplicate to bypass it.",
        actions: [{
          id: "meta-review-account-billing",
          title: "Review the account's billing status in Meta",
          description: "Resolve the displayed balance or settlement issue, then return to AdSyntra and refresh account status.",
          owner: "you",
          blocking: true,
          url: "https://business.facebook.com/billing_hub",
        }],
        facts: accountNames,
      };
    }
  }

  if (!input.discovery) {
    return {
      ...base,
      status: "unable_to_verify",
      title: "Meta setup could not be checked",
      summary: "No usable existing Ad Account was found, and AdSyntra could not complete the read-only Page and permission check. Refresh Meta discovery before deciding what setup is needed.",
      actions: [{
        id: "retry-meta-discovery",
        title: "Refresh Meta asset discovery",
        description: "AdSyntra needs to verify Facebook Page access and the permissions available to this identity. Business Portfolio ownership is not part of this basic account check.",
        owner: "you",
        blocking: true,
      }],
      facts: [],
    };
  }

  const pagesShowList = granted(input.discovery, "pages_show_list");
  const adsManagement = granted(input.discovery, "ads_management");
  const pages = input.discovery.pages.items;
  const advertisablePages = pages.filter((page) =>
    page.tasks.some((task) => ["ADVERTISE", "MANAGE"].includes(task.toUpperCase())),
  );

  if (pagesShowList !== true) {
    return {
      ...base,
      status: pagesShowList === false ? "permission_required" : "unable_to_verify",
      title: pagesShowList === false
        ? "Meta Page-list permission is required"
        : "Meta Page access needs to be verified",
      summary: pagesShowList === false
        ? "AdSyntra needs pages_show_list permission to discover Facebook Pages available for ad identity selection."
        : "Meta did not provide a confirmed Page inventory. AdSyntra cannot safely determine which Page this identity can advertise with.",
      actions: [{
        id: "verify-meta-page-access",
        title: "Refresh Meta Page permissions and discovery",
        description: "Check the approved Page-list permission and refresh the connected Facebook identity's Page inventory.",
        owner: "you",
        blocking: true,
      }],
      facts: input.discovery.warnings,
    };
  }

  if (advertisablePages.length === 0 && ["unable_to_verify", "partial", "permission_missing"].includes(input.discovery.pages.status)) {
    return {
      ...base,
      status: "unable_to_verify",
      title: "Facebook Page access could not be fully verified",
      summary: "AdSyntra could not confirm a complete Page inventory and did not find a Page with known advertising access. Refresh Page discovery before selecting an identity for your ad.",
      actions: [{
        id: "verify-meta-page-access",
        title: "Refresh Meta Page discovery",
        description: "Complete the Page-list permission check and refresh the connected identity's available Pages.",
        owner: "you",
        blocking: true,
      }],
      facts: input.discovery.warnings,
    };
  }

  if (advertisablePages.length === 0) {
    return {
      ...base,
      status: "manual_setup_required",
      title: "A Facebook Page with advertising access is needed",
      summary: "Meta ads normally use a Facebook Page as the ad identity. No Page with ADVERTISE or MANAGE access was found for this identity. Create a Page or ask its owner to grant you the appropriate Page advertising access, then refresh discovery.",
      actions: [{
        id: "meta-create-page",
        title: "Create a Facebook Page or request advertising access",
        description: "Create a Page for your business or ask an existing Page admin to grant your Facebook identity the Page permissions needed to advertise.",
        owner: "you",
        blocking: true,
        url: "https://www.facebook.com/pages/create",
      }],
      facts: [
        "A Facebook Page or other supported ad identity must be available when creating a Page-based Meta ad.",
        "A Business Portfolio is not required just to use an accessible personal Ad Account.",
      ],
    };
  }

  if (adsManagement !== true) {
    return {
      ...base,
      status: adsManagement === false ? "permission_required" : "unable_to_verify",
      title: "Meta Ads Management permission needs to be confirmed",
      summary: "A Facebook Page with advertising access was found, but AdSyntra cannot confirm ads_management permission for the connected identity.",
      actions: [{
        id: "grant-meta-ads-management",
        title: "Confirm Ads Management permission",
        description: "Grant the approved ads_management permission through the Meta Login for Business flow and refresh discovery.",
        owner: "you",
        blocking: true,
      }],
      facts: [`Facebook Page available: ${advertisablePages[0]?.name ?? "Yes"}`],
    };
  }

  return {
    ...base,
    status: "manual_setup_required",
    title: "Finish setting up or accessing a Meta Ad Account",
    summary: "No active Ad Account was found for this Meta identity. Open Meta Ads Manager with the same Facebook identity to finish its personal Ad Account setup or request access to an existing account. Return to AdSyntra and refresh account discovery. You do not need to create a Business Portfolio for this basic workflow.",
    actions: [{
      id: "meta-first-account-setup",
      title: "Open Meta Ads Manager to finish account setup",
      description: "Use the same Facebook identity connected to AdSyntra. Follow Meta's prompts to finish setting up an eligible Ad Account or request access to one, then return and refresh account discovery.",
      owner: "you",
      blocking: true,
      url: "https://www.facebook.com/adsmanager/manage/",
    }],
    facts: [
      `Facebook Page with advertising access: ${advertisablePages[0]?.name ?? "Available"}`,
      "Add a valid payment method in Meta before publishing ads if one is requested for the account.",
      "Instagram identity, Pixel/Dataset and WhatsApp are needed only for campaign types or measurement choices that use them.",
      "Business Portfolio creation, Ad Account ownership claims and Business-owned Ad Account creation are optional advanced workflows.",
    ],
  };
}
