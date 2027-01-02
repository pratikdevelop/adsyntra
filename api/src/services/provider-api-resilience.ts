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

function getGoogleAdsClientErrorMessage(payload: unknown, status: number): string {
  const root = payload && typeof payload === "object" && !Array.isArray(payload)
    ? payload as Record<string, unknown>
    : {};
  const providerError = root.error && typeof root.error === "object" && !Array.isArray(root.error)
    ? root.error as Record<string, unknown>
    : {};
  const baseMessage = typeof providerError.message === "string" && providerError.message.trim()
    ? providerError.message.trim()
    : `Google Ads returned HTTP ${status}.`;
  const details = Array.isArray(providerError.details) ? providerError.details : [];
  const diagnostics: string[] = [];
  let requestId = "";

  for (const entry of details) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const detail = entry as Record<string, unknown>;
    if (typeof detail.requestId === "string") requestId ||= detail.requestId;
    if (!Array.isArray(detail.errors)) continue;

    for (const rawError of detail.errors.slice(0, 5)) {
      if (!rawError || typeof rawError !== "object" || Array.isArray(rawError)) continue;
      const providerItem = rawError as Record<string, unknown>;
      const message = typeof providerItem.message === "string" ? providerItem.message.trim() : "";
      const code = providerItem.errorCode && typeof providerItem.errorCode === "object" && !Array.isArray(providerItem.errorCode)
        ? Object.entries(providerItem.errorCode as Record<string, unknown>)
            .filter(([, value]) => value !== undefined && value !== null && value !== "UNSPECIFIED")
            .map(([key, value]) => `${key}=${String(value)}`)
            .join(", ")
        : "";
      const location = providerItem.location && typeof providerItem.location === "object" && !Array.isArray(providerItem.location)
        ? (providerItem.location as Record<string, unknown>).fieldPathElements
        : undefined;
      const fieldPath = Array.isArray(location)
        ? location.map((part) => {
            if (!part || typeof part !== "object" || Array.isArray(part)) return "";
            const item = part as Record<string, unknown>;
            const field = typeof item.fieldName === "string" ? item.fieldName : "";
            const index = typeof item.index === "number" ? `[${item.index}]` : "";
            return field + index;
          }).filter(Boolean).join(".")
        : "";
      const diagnostic = [message, code ? `code: ${code}` : "", fieldPath ? `field: ${fieldPath}` : ""]
        .filter(Boolean).join(" (") + (fieldPath && !message.includes(fieldPath) ? ")" : "");
      if (diagnostic && !diagnostics.includes(diagnostic)) diagnostics.push(diagnostic);
    }
  }

  return [
    `Google Ads rejected the request (HTTP ${status}): ${baseMessage}`,
    ...diagnostics,
    requestId ? `Google Ads request ID: ${requestId}` : "",
  ].filter(Boolean).join(" | ");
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

      if (provider === "googleAds") {
        const payload = await response.clone().json().catch(() => null);
        if (response.status === 429) {
          retryAfterSeconds = Math.ceil(
            parseGoogleAdsRetryDelayMs(payload, response.headers.get("Retry-After")) / 1_000,
          );
          message = `Google Ads developer quota is temporarily exhausted. Retry in approximately ${retryAfterSeconds} seconds.`;
        } else if (response.status >= 400 && response.status < 500) {
          message = getGoogleAdsClientErrorMessage(payload, response.status);
        }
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
