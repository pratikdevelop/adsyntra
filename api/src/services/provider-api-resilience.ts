export type ProviderErrorClass = "retryable" | "terminal" | "rate_limited";

export function classifyProviderHttpError(status: number): ProviderErrorClass {
  if (status === 429) return "rate_limited";
  if (status === 408 || status === 425 || status >= 500) return "retryable";
  return "terminal";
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
  options: { attempts?: number; baseDelayMs?: number; getStatus?: (error: unknown) => number | null } = {},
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
      if (attempt === attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, baseDelayMs * 2 ** (attempt - 1)));
    }
  }
  throw lastError;
}
