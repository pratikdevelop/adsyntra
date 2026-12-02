import {
  GOOGLE_ADS_API_VERSION,
  listAccessibleGoogleAdsCustomers,
  requestGoogleAdsJson,
} from "./google-ads-api-request.service.js";

interface GoogleAdsCustomerRow {
  customer?: {
    id?: string | number;
    manager?: boolean;
    status?: string;
  };
}

export type GoogleAdsPlatformManagerValidation =
  | {
      status: "validated";
      managerCustomerId: string;
      managerStatus: "ENABLED";
      message: string;
    }
  | {
      status: "manager_access_missing" | "not_a_manager" | "manager_not_enabled" | "unable_to_verify";
      managerCustomerId: string;
      managerStatus?: string;
      message: string;
    };

export interface ValidateGoogleAdsPlatformManagerInput {
  accessToken: string;
  managerCustomerId: string;
  developerToken?: string;
}

/**
 * Confirms that the configured platform customer is both directly accessible
 * to the separately authorized platform OAuth identity and an enabled
 * Manager Account. This function is read-only and never creates an account.
 */
export async function validateGoogleAdsPlatformManager(
  input: ValidateGoogleAdsPlatformManagerInput,
  fetcher: typeof fetch = fetch,
): Promise<GoogleAdsPlatformManagerValidation> {
  const managerCustomerId = input.managerCustomerId.trim().replace(/-/g, "");
  if (!/^\d{6,20}$/.test(managerCustomerId)) {
    return {
      status: "unable_to_verify",
      managerCustomerId,
      message: "The configured Google Ads Manager Account ID is invalid.",
    };
  }

  const expectedResourceName = "customers/" + managerCustomerId;
  const accessible = await listAccessibleGoogleAdsCustomers(
    input.accessToken,
    input.developerToken,
    fetcher,
  );

  if (!accessible.resourceNames.includes(expectedResourceName)) {
    return {
      status: "manager_access_missing",
      managerCustomerId,
      message: "The authorized Google identity does not have direct access to the configured Manager Account.",
    };
  }

  const customerResponse = await requestGoogleAdsJson<{
    results?: GoogleAdsCustomerRow[];
  }>({
    url: `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${managerCustomerId}/googleAds:search`,
    accessToken: input.accessToken,
    developerToken: input.developerToken,
    method: "POST",
    body: {
      query: "SELECT customer.id, customer.manager, customer.status FROM customer",
    },
    timeoutMs: 20_000,
  }, fetcher);

  const customer = customerResponse.results?.find((row) => {
    const returnedId = row.customer?.id;
    return returnedId !== undefined &&
      String(returnedId).replace(/^customers\//, "") === managerCustomerId;
  })?.customer;

  if (!customer || typeof customer.manager !== "boolean") {
    return {
      status: "unable_to_verify",
      managerCustomerId,
      message: "Google Ads did not return enough customer details to verify that the configured account is a Manager Account.",
    };
  }

  if (!customer.manager) {
    return {
      status: "not_a_manager",
      managerCustomerId,
      message: "The configured Google Ads customer is directly accessible, but Google identifies it as an advertiser account rather than a Manager Account.",
    };
  }

  const managerStatus = typeof customer.status === "string"
    ? customer.status.trim().toUpperCase()
    : "";

  if (!managerStatus) {
    return {
      status: "unable_to_verify",
      managerCustomerId,
      message: "Google Ads did not return the configured Manager Account status.",
    };
  }

  if (managerStatus !== "ENABLED") {
    return {
      status: "manager_not_enabled",
      managerCustomerId,
      managerStatus,
      message: `Google Ads reports the configured Manager Account status as ${managerStatus}; an enabled Manager Account is required.`,
    };
  }

  return {
    status: "validated",
    managerCustomerId,
    managerStatus: "ENABLED",
    message: "The platform Google identity has direct access to an enabled Google Ads Manager Account. This read-only check did not create or modify an advertising asset.",
  };
}
