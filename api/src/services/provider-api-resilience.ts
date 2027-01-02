import {
  GoogleAdsQuotaCooldownError,
  parseGoogleAdsRetryDelayMs,
  runGoogleAdsApiRequest,
} from "../utils/google-ads-api-request-guard.js";

export type ProviderErrorClass = "retryable" | "terminal" | "rate_limited";

export type GoogleAdsPolicyFindingDiagnostic = {
  topic: string | null;
  type: string | null;
  message: string | null;
  errorCode: string | null;
  fieldPath: string | null;
  evidences: unknown[];
  constraints: unknown[];
};

export type GoogleAdsProviderDiagnostics = {
  httpStatus: number;
  apiCode: number | string | null;
  apiStatus: string | null;
  requestId: string | null;
  policyFindings: GoogleAdsPolicyFindingDiagnostic[];
};

function asGoogleAdsRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function sanitizeGoogleAdsDiagnosticValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[truncated]";
  if (typeof value === "string") {
    let sanitized = value
      .replace(/(access[_ -]?token|refresh[_ -]?token|client[_ -]?secret|authorization)(\\s*[:=]\\s*)[^\\s,;]+/gi, "$1$2[redacted]")
      .replace(/Bearer\\s+[^\\s,;]+/gi, "Bearer [redacted]")
      .replace(/\\bya29\\.[A-Za-z0-9._-]+\\b/g, "[redacted credential]")
      .replace(/\\bEAA[A-Za-z0-9]+\\b/g, "[redacted credential]")
      .replace(/customers\\/\\d+/gi, "customers/[redacted]")
      .replace(/\\bact_\\d+\\b/gi, "act_[redacted]");
    sanitized = sanitized.replace(/https?:\\/\\/[^\\s"'<>]+/gi, (rawUrl) => {
      try {
        const parsed = new URL(rawUrl);
        return parsed.origin + parsed.pathname;
      } catch {
        return "[redacted URL]";
      }
    });
    return sanitized.length > 2_000 ? sanitized.slice(0, 1_997) + "..." : sanitized;
  }
  if (value === null || typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeGoogleAdsDiagnosticValue(item, depth + 1));
  }
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>).slice(0, 40)) {
      if (/token|secret|authorization|credential/i.test(key)) continue;
      output[key] = sanitizeGoogleAdsDiagnosticValue(nested, depth + 1);
    }
    return output;
  }
  return String(value);
}

function getGoogleAdsFieldPath(error: Record<string, unknown>): string | null {
  const location = asGoogleAdsRecord(error.location);
  const elements = Array.isArray(location.fieldPathElements)
    ? location.fieldPathElements
    : Array.isArray(location.field_path_elements)
      ? location.field_path_elements
      : [];
  const path = elements.map((rawElement) => {
    const element = asGoogleAdsRecord(rawElement);
    const fieldName = typeof element.fieldName === "string"
      ? element.fieldName
      : typeof element.field_name === "string"
        ? element.field_name
        : "";
    const index = typeof element.index === "number" ? "[" + element.index + "]" : "";
    return fieldName + index;
  }).filter(Boolean).join(".");
  return path || null;
}

/**
 * Keep the actionable subset of Google Ads' GoogleAdsFailure payload. The
 * complete provider body is intentionally not returned to clients.
 */
export function extractGoogleAdsProviderDiagnostics(
  payload: unknown,
  httpStatus: number,
  responseRequestId?: string | null,
): GoogleAdsProviderDiagnostics {
  const root = asGoogleAdsRecord(payload);
  const providerError = asGoogleAdsRecord(root.error);
  const details = Array.isArray(providerError.details) ? providerError.details : [];
  const policyFindings: GoogleAdsPolicyFindingDiagnostic[] = [];
  let requestId = responseRequestId?.trim() || null;

  for (const rawDetail of details) {
    const detail = asGoogleAdsRecord(rawDetail);
    if (!requestId && typeof detail.requestId === "string") requestId = detail.requestId;
    const errors = Array.isArray(detail.errors) ? detail.errors : [];

    for (const rawError of errors) {
      const googleError = asGoogleAdsRecord(rawError);
      const errorCode = asGoogleAdsRecord(googleError.errorCode ?? googleError.error_code);
      const codeValue = errorCode.policyFindingError ?? errorCode.policy_finding_error;
      const googleErrorDetails = asGoogleAdsRecord(googleError.details);
      const findingDetails = asGoogleAdsRecord(
        googleErrorDetails.policyFindingDetails ??
        googleErrorDetails.policy_finding_details ??
        googleError.policyFindingDetails ??
        googleError.policy_finding_details,
      );
      const entries = Array.isArray(findingDetails.policyTopicEntries)
        ? findingDetails.policyTopicEntries
        : Array.isArray(findingDetails.policy_topic_entries)
          ? findingDetails.policy_topic_entries
          : [];

      if (
        String(codeValue ?? "").toUpperCase() !== "POLICY_FINDING" &&
        Object.keys(findingDetails).length === 0
      ) {
        continue;
      }

      const message = typeof googleError.message === "string" ? googleError.message : null;
      const codeLabel = codeValue === undefined || codeValue === null
        ? null
        : "policyFindingError=" + String(codeValue);
      const fieldPath = getGoogleAdsFieldPath(googleError);

      for (const rawEntry of entries.slice(0, 30 - policyFindings.length)) {
        const entry = asGoogleAdsRecord(rawEntry);
        const evidence = Array.isArray(entry.evidences)
          ? entry.evidences
          : Array.isArray(entry.evidence)
            ? entry.evidence
            : [];
        const constraints = Array.isArray(entry.constraints) ? entry.constraints : [];
        policyFindings.push({
          topic: typeof entry.topic === "string" ? entry.topic : null,
          type: typeof entry.type === "string" || typeof entry.type === "number"
            ? String(entry.type)
            : null,
          message: message ? String(sanitizeGoogleAdsDiagnosticValue(message)) : null,
          errorCode: codeLabel,
          fieldPath,
          evidences: evidence.map((item) => sanitizeGoogleAdsDiagnosticValue(item)),
          constraints: constraints.map((item) => sanitizeGoogleAdsDiagnosticValue(item)),
        });
      }

      if (entries.length === 0 && policyFindings.length < 30) {
        policyFindings.push({
          topic: null,
          type: null,
          message: message ? String(sanitizeGoogleAdsDiagnosticValue(message)) : null,
          errorCode: codeLabel,
          fieldPath,
          evidences: [],
          constraints: [],
        });
      }
    }
  }

  return {
    httpStatus,
    apiCode: typeof providerError.code === "number" || typeof providerError.code === "string"
      ? providerError.code
      : null,
    apiStatus: typeof providerError.status === "string" ? providerError.status : null,
    requestId: requestId ? String(sanitizeGoogleAdsDiagnosticValue(requestId)) : null,
    policyFindings,
  };
}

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
    readonly providerDiagnostics: GoogleAdsProviderDiagnostics | null = null,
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
      const diagnostic = [
        message,
        code ? `code: ${code}` : "",
        fieldPath ? `field path: ${fieldPath}` : "",
      ].filter(Boolean).join(" — ");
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

      let providerDiagnostics: GoogleAdsProviderDiagnostics | null = null;
      if (provider === "googleAds") {
        const payload = await response.clone().json().catch(() => null);
        providerDiagnostics = extractGoogleAdsProviderDiagnostics(
          payload,
          response.status,
          response.headers.get("request-id") ?? response.headers.get("google-ads-request-id"),
        );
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
        providerDiagnostics ?? null,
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
