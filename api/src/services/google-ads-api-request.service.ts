export const GOOGLE_ADS_API_VERSION = "v26";

export class GoogleAdsApiRequestError extends Error {
  readonly httpStatus: number;
  readonly apiCode: number | string | undefined;
  readonly apiStatus: string | undefined;
  readonly requestId: string | null;

  constructor(input: {
    message: string;
    httpStatus: number;
    apiCode?: number | string;
    apiStatus?: string;
    requestId?: string | null;
  }) {
    super(input.message);
    this.name = "GoogleAdsApiRequestError";
    this.httpStatus = input.httpStatus;
    this.apiCode = input.apiCode;
    this.apiStatus = input.apiStatus;
    this.requestId = input.requestId ?? null;
  }
}

export function normalizeGoogleOAuthAccessToken(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().replace(/^Bearer\s+/i, "").trim();
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

/** Makes authenticated Google Ads REST calls with an explicit Bearer header. */
export async function requestGoogleAdsJson<T>(
  input: {
    url: string;
    accessToken: string;
    developerToken?: string;
    /** Manager account context for operations performed under an MCC. */
    loginCustomerId?: string;
    method?: "GET" | "POST";
    body?: unknown;
    timeoutMs?: number;
  },
  fetcher: typeof fetch = fetch,
): Promise<T> {
  const accessToken = normalizeGoogleOAuthAccessToken(input.accessToken);
  const developerToken = input.developerToken?.trim() ?? "";

  if (!accessToken) {
    throw new Error("Google Ads OAuth access token is empty. Reconnect Google Ads.");
  }
  const response = await fetcher(input.url, {
    method: input.method ?? "GET",
    headers: {
      Authorization: "Bearer " + accessToken,
      ...(developerToken ? { "developer-token": developerToken } : {}),
      ...(input.loginCustomerId ? { "login-customer-id": input.loginCustomerId.replace(/-/g, "") } : {}),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    ...(input.body !== undefined ? { body: JSON.stringify(input.body) } : {}),
    signal: AbortSignal.timeout(input.timeoutMs ?? 30_000),
  });

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = asRecord(asRecord(payload).error);
    const message = typeof error.message === "string" && error.message.trim()
      ? error.message.trim()
      : "Google Ads API request failed with HTTP " + response.status + ".";
    const apiCode = typeof error.code === "number" || typeof error.code === "string"
      ? error.code
      : undefined;
    const apiStatus = typeof error.status === "string" ? error.status : undefined;
    const requestId = response.headers.get("request-id") ??
      response.headers.get("google-ads-request-id");

    throw new GoogleAdsApiRequestError({
      message,
      httpStatus: response.status,
      apiCode,
      apiStatus,
      requestId,
    });
  }

  return payload as T;
}

export async function listAccessibleGoogleAdsCustomers(
  accessToken: string,
  developerToken?: string,
  fetcher: typeof fetch = fetch,
): Promise<{ resourceNames: string[] }> {
  const payload = await requestGoogleAdsJson<{ resourceNames?: unknown }>({
    url: `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers:listAccessibleCustomers`,
    accessToken,
    developerToken,
    method: "GET",
    timeoutMs: 20_000,
  }, fetcher);

  return {
    resourceNames: Array.isArray(payload?.resourceNames)
      ? payload.resourceNames.filter((value): value is string => typeof value === "string")
      : [],
  };
}
