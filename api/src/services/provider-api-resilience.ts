import {
  GoogleAdsQuotaCooldownError,
  parseGoogleAdsRetryDelayMs,
  runGoogleAdsApiRequest,
} from "../utils/google-ads-api-request-guard.js";

export type ProviderErrorClass = "retryable" | "terminal" | "rate_limited";

export function classifyProviderHttpError(status: number): ProviderErrorClass {
  if (status === 429) return "rate_limited";
  if (status === 408 || status === 425 || status >= 500) return "retryable";
  return "terminal";
}

export class ProviderHttpError extends Error {
  readonly errorClass: ProviderErrorClass;
  readonly statusCode: number;

  constructor(
    readonly provider: "googleAds" | "metaAds",
    readonly httpStatus: number,
    message: string,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = "ProviderHttpError";
    this.statusCode = httpStatus;
    this.errorClass = classifyProviderHttpError(httpStatus);
  }
}

export function parseRetryAfterSeconds(response: Response | undefined): number | null {
  const raw = response?.headers?.get("retry-after");
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, Math.ceil((date - Date.now()) / 1000)) : null;
}

export async function withProviderRetry<T>(
  operation: () => Promise<T>,
  options: {
    attempts?: number;
    baseDelayMs?: number;
    getStatus?: (error: unknown) => number | null;
    getRetryAfterSeconds?: (error: unknown) => number | null;
    shouldRetry?: (error: unknown, status: number | null) => boolean;
  } = {},
): Promise<T> {
  const attempts = Math.max(1, options.attempts ?? 3);
  const baseDelayMs = Math.max(100, options.baseDelayMs ?? 250);
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const status = options.getStatus?.(error) ?? null;
      if (status === null || classifyProviderHttpError(status) === "terminal") throw error;
      if (options.shouldRetry && !options.shouldRetry(error, status)) throw error;
      if (attempt === attempts) throw error;
      const retryAfterSeconds = options.getRetryAfterSeconds?.(error) ?? null;
      const delayMs = retryAfterSeconds === null
        ? baseDelayMs * 2 ** (attempt - 1)
        : Math.max(baseDelayMs, retryAfterSeconds * 1_000);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export async function requestProviderResponse(
  provider: "googleAds" | "metaAds",
  url: string | URL,
  init: RequestInit,
  options: { retrySafe: boolean; attempts?: number; fetcher?: typeof fetch },
): Promise<Response> {
  const fetcher = options.fetcher ?? fetch;
  return withProviderRetry(async () => {
    let response: Response;
    try {
      response = provider === "googleAds"
        ? await runGoogleAdsApiRequest(() => fetcher(url, init))
        : await fetcher(url, init);
    } catch (error) {
      if (provider === "googleAds" && error instanceof GoogleAdsQuotaCooldownError) {
        throw new ProviderHttpError(
          provider,
          429,
          error.message,
          error.details.retryAfterSeconds,
        );
      }
      throw error;
    }

    if (!response.ok) {
      let retryAfterSeconds = parseRetryAfterSeconds(response);
      let message = `${provider === "googleAds" ? "Google Ads" : "Meta Ads"} returned HTTP ${response.status}.`;

      if (provider === "googleAds" && response.status === 429) {
        const payload = await response.clone().json().catch(() => null);
        retryAfterSeconds = Math.ceil(
          parseGoogleAdsRetryDelayMs(payload, response.headers.get("Retry-After")) / 1_000,
        );
        message = `Google Ads developer quota is temporarily exhausted. Retry in approximately ${retryAfterSeconds} seconds.`;
      }

      throw new ProviderHttpError(
        provider,
        response.status,
        message,
        retryAfterSeconds,
      );
    }
    return response;
  }, {
    attempts: options.retrySafe ? options.attempts ?? 3 : 1,
    getStatus: (error) => error instanceof ProviderHttpError ? error.httpStatus : null,
    getRetryAfterSeconds: (error) => error instanceof ProviderHttpError ? error.retryAfterSeconds : null,
    // Google documents explorer/developer quota retry delays in the response
    // body. Do not immediately retry a rate-limited request; the shared guard
    // keeps the cooldown for every other Google Ads call in this process.
    shouldRetry: (error, status) =>
      !(provider === "googleAds" && status === 429),
  });
}
