import {
  GoogleAdsQuotaCooldownError,
  parseGoogleAdsRetryDelayMs,
  runGoogleAdsApiRequest,
} from "../utils/google-ads-api-request-guard.js";
import {
  classifyProviderHttpError,
  parseRetryAfterSeconds,
  withProviderRetry,
  type ProviderErrorClass,
} from "./provider-api-resilience.js";

export const GOOGLE_ADS_API_VERSION = "v26";

export class GoogleAdsApiRequestError extends Error {
  readonly httpStatus: number;
  readonly apiCode: number | string | undefined;
  readonly apiStatus: string | undefined;
  readonly requestId: string | null;
  readonly errorClass: ProviderErrorClass;
  readonly retryAfterSeconds: number | null;
  readonly statusCode: number;

  constructor(input: {
    message: string;
    httpStatus: number;
    apiCode?: number | string;
    apiStatus?: string;
    requestId?: string | null;
    retryAfterSeconds?: number | null;
  }) {
    super(input.message);
    this.name = "GoogleAdsApiRequestError";
    this.httpStatus = input.httpStatus;
    this.statusCode = input.httpStatus;
    this.apiCode = input.apiCode;
    this.apiStatus = input.apiStatus;
    this.requestId = input.requestId ?? null;
    this.errorClass = classifyProviderHttpError(input.httpStatus);
    this.retryAfterSeconds = input.retryAfterSeconds ?? null;
  }
}


/**
 * Treat only an explicit provider "account/customer not found" response as
 * an empty inventory. Authentication and permission failures must never be
 * converted into the beginner account-creation path.
 */
export function isExplicitGoogleNoAccountError(error: unknown): error is GoogleAdsApiRequestError {
  if (!(error instanceof GoogleAdsApiRequestError)) return false;
  if (error.httpStatus === 401 || error.httpStatus === 403) return false;

  return [
    /\bno\s+(?:(?:directly|accessible)\s+)*(?:(?:google\s+ads|advertiser)\s+)*(?:accounts?|customers?)\s+(?:(?:were|was|are|is)\s+)?found\b/i,
    /\b(?:google\s+ads\s+)?(?:account|customer)(?:\s+account)?\s+(?:(?:was|is)\s+)?not\s+found\b/i,
    /\bCUSTOMER_NOT_FOUND\b/i,
  ].some((pattern) => pattern.test(error.message));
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
    /** Manager account context for operations performed under an MCC. */
    loginCustomerId?: string;
    method?: "GET" | "POST";
    /** Set only when the POST is a read query or Google validateOnly request. */
    validateOnly?: boolean;
    body?: unknown;
    timeoutMs?: number;
  },
  fetcher: typeof fetch = fetch,
): Promise<T> {
  const accessToken = normalizeGoogleOAuthAccessToken(input.accessToken);

  if (!accessToken) {
    throw new Error("Google Ads OAuth access token is empty. Reconnect Google Ads.");
  }
  const retrySafe = (input.method ?? "GET") === "GET" || input.validateOnly === true;
  return withProviderRetry(async () => {
    let response: Response;
    try {
      response = await runGoogleAdsApiRequest(() => fetcher(input.url, {
        method: input.method ?? "GET",
        headers: {
          Authorization: "Bearer " + accessToken,
          ...(input.loginCustomerId ? { "login-customer-id": input.loginCustomerId.replace(/-/g, "") } : {}),
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        ...(input.body !== undefined ? { body: JSON.stringify(input.body) } : {}),
        signal: AbortSignal.timeout(input.timeoutMs ?? 30_000),
      }));
    } catch (error) {
      if (error instanceof GoogleAdsQuotaCooldownError) {
        throw new GoogleAdsApiRequestError({
          message: error.message,
          httpStatus: 429,
          retryAfterSeconds: error.details.retryAfterSeconds,
        });
      }
      throw error;
    }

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
        retryAfterSeconds: response.status === 429
          ? Math.ceil(parseGoogleAdsRetryDelayMs(payload, response.headers.get("Retry-After")) / 1_000)
          : parseRetryAfterSeconds(response),
      });
    }
    return payload as T;
  }, {
    attempts: retrySafe ? 3 : 1,
    getStatus: (error) => error instanceof GoogleAdsApiRequestError ? error.httpStatus : null,
    getRetryAfterSeconds: (error) => error instanceof GoogleAdsApiRequestError ? error.retryAfterSeconds : null,
    shouldRetry: (_error, status) => status !== 429,
  });
}

export async function listAccessibleGoogleAdsCustomers(
  accessToken: string,
  fetcher: typeof fetch = fetch,
): Promise<{ resourceNames: string[] }> {
  const payload = await requestGoogleAdsJson<{ resourceNames?: unknown }>({
    url: `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers:listAccessibleCustomers`,
    accessToken,
    method: "GET",
    timeoutMs: 20_000,
  }, fetcher);

  return {
    resourceNames: Array.isArray(payload?.resourceNames)
      ? payload.resourceNames.filter((value): value is string => typeof value === "string")
      : [],
  };
}
