const MAX_AUTOMATIC_RETRY_DELAY_MS = 15_000;

export class GroqRateLimitError extends Error {
  readonly statusCode = 429;

  constructor(
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "GroqRateLimitError";
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function getRetryAfterSecondsFromMessage(message: string): number | undefined {
  const match = message.match(/try again in\s+(\d+(?:\.\d+)?)\s*s(?:ec(?:onds?)?)?/i)
    ?? message.match(/retry after\s+(\d+(?:\.\d+)?)\s*s(?:ec(?:onds?)?)?/i);
  if (!match) return undefined;

  const seconds = Number(match[1]);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}

function parseRetryAfter(value: unknown, now = Date.now()): number | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;

  const raw = String(value).trim();
  if (!raw) return undefined;

  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;

  const date = Date.parse(raw);
  if (!Number.isFinite(date)) return undefined;
  return Math.max(0, (date - now) / 1_000);
}

export function getGroqRateLimitError(error: unknown): GroqRateLimitError | null {
  if (error instanceof GroqRateLimitError) return error;

  const outer = asRecord(error);
  const response = asRecord(outer.response);
  const normalizedProviderRateLimit =
    outer.code === "RATE_LIMITED" &&
    (outer.providerStatus === 429 || outer.statusCode === 429);

  if (response.status !== 429 && !normalizedProviderRateLimit) return null;

  const headers = asRecord(response.headers);
  const headerGetter = headers.get;
  const retryAfterHeader = typeof headerGetter === "function"
    ? headerGetter.call(response.headers, "retry-after")
    : headers["retry-after"] ?? headers["Retry-After"];

  const data = asRecord(response.data);
  const nestedError = asRecord(data.error);
  const message = [
    nestedError.message,
    data.message,
    outer.providerMessage,
    outer.message,
  ].find((candidate): candidate is string =>
    typeof candidate === "string" && candidate.trim().length > 0,
  ) ?? "Groq rate limit reached.";

  const retryAfterSeconds =
    parseRetryAfter(retryAfterHeader) ??
    (typeof outer.retryAfterSeconds === "number" && Number.isFinite(outer.retryAfterSeconds)
      ? Math.max(0, outer.retryAfterSeconds)
      : undefined) ??
    getRetryAfterSecondsFromMessage(message);

  return new GroqRateLimitError(message, retryAfterSeconds);
}

export function isGroqCopyRateLimitMessage(message: unknown): message is string {
  return typeof message === "string" &&
    /(?:Groq copy generation failed \(429\)|AI_PROVIDER_RATE_LIMITED)/i.test(message);
}

export function getGroqRetryDelaySeconds(
  message: unknown,
  completedAt: unknown,
  now = Date.now(),
): number | null {
  if (!isGroqCopyRateLimitMessage(message)) return null;

  const retryAfterSeconds = getRetryAfterSecondsFromMessage(message) ?? 0;
  const completedAtMs = completedAt instanceof Date
    ? completedAt.getTime()
    : typeof completedAt === "string"
      ? Date.parse(completedAt)
      : Number.NaN;
  if (!Number.isFinite(completedAtMs)) return 0;

  return Math.max(
    0,
    Math.ceil((completedAtMs + retryAfterSeconds * 1_000 - now) / 1_000),
  );
}

export async function executeGroqRequestWithRetry<T>(
  request: () => Promise<T>,
  wait: (milliseconds: number) => Promise<void> = (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
): Promise<T> {
  try {
    return await request();
  } catch (error) {
    const rateLimitError = getGroqRateLimitError(error);
    const retryAfterSeconds = rateLimitError?.retryAfterSeconds;
    if (
      !rateLimitError ||
      retryAfterSeconds === undefined ||
      retryAfterSeconds * 1_000 > MAX_AUTOMATIC_RETRY_DELAY_MS
    ) {
      if (rateLimitError) throw rateLimitError;
      throw error;
    }

    await wait(Math.ceil(retryAfterSeconds * 1_000));

    try {
      return await request();
    } catch (retryError) {
      const retryRateLimitError = getGroqRateLimitError(retryError);
      if (retryRateLimitError) throw retryRateLimitError;
      throw retryError;
    }
  }
}

let groqRequestQueue: Promise<void> = Promise.resolve();

export async function queueGroqRequest<T>(request: () => Promise<T>): Promise<T> {
  const previousRequest = groqRequestQueue;
  let releaseRequest!: () => void;
  groqRequestQueue = new Promise<void>((resolve) => {
    releaseRequest = resolve;
  });

  await previousRequest;
  try {
    return await request();
  } finally {
    releaseRequest();
  }
}
