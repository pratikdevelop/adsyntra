import { createHash } from "node:crypto";

type GoogleAdsLookupContext = {
    apiVersion: string;
    customerId: string;
    accessToken: string;
};

type CacheEntry = {
    expiresAt: number;
    value: unknown;
};

const lookupCache = new Map<string, CacheEntry>();
const inFlightLookups = new Map<string, Promise<unknown>>();
const cacheGenerations = new Map<string, number>();
const MAX_CACHE_ENTRIES = 500;
const DEFAULT_CACHE_TTL_MS = 5 * 60_000;
const MIN_REQUEST_INTERVAL_MS = 1_000;
const DEFAULT_QUOTA_COOLDOWN_MS = 30_000;

let requestQueue: Promise<void> = Promise.resolve();
let nextRequestAt = 0;
let quotaCooldownUntil = 0;

function sleep(milliseconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function parseDelayValue(value: unknown): number | null {
    if (typeof value !== "string" && typeof value !== "number") return null;
    const raw = String(value).trim();
    const duration = raw.match(/^(\d+(?:\.\d+)?)\s*s$/i);
    if (duration) return Math.max(1_000, Math.ceil(Number(duration[1]) * 1_000));
    if (/^\d+(?:\.\d+)?$/.test(raw)) {
        return Math.max(1_000, Math.ceil(Number(raw) * 1_000));
    }
    return null;
}

export function parseGoogleAdsRetryDelayMs(
    payload: unknown,
    retryAfterHeader?: string | null,
): number {
    const headerDelay = parseDelayValue(retryAfterHeader);
    if (headerDelay !== null) return headerDelay;

    if (typeof retryAfterHeader === "string" && retryAfterHeader.trim()) {
        const retryDate = Date.parse(retryAfterHeader);
        if (Number.isFinite(retryDate)) {
            return Math.max(1_000, retryDate - Date.now());
        }
    }

    const retryDelays: number[] = [];
    const visit = (value: unknown): void => {
        if (!value || typeof value !== "object" || retryDelays.length > 0) return;
        if (Array.isArray(value)) {
            for (const item of value) visit(item);
            return;
        }
        for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
            if (key.toLowerCase() === "retrydelay") {
                const parsed = parseDelayValue(nested);
                if (parsed !== null) {
                    retryDelays.push(parsed);
                    return;
                }
            }
            visit(nested);
            if (retryDelays.length > 0) return;
        }
    };
    visit(payload);
    if (retryDelays.length > 0) return retryDelays[0] ?? DEFAULT_QUOTA_COOLDOWN_MS;

    const message = (() => {
        try {
            return JSON.stringify(payload ?? "");
        } catch {
            return String(payload ?? "");
        }
    })();
    const seconds = message.match(/retry\s+in\s+(\d+(?:\.\d+)?)\s+seconds?/i);
    if (seconds) {
        return Math.max(1_000, Math.ceil(Number(seconds[1]) * 1_000));
    }
    return DEFAULT_QUOTA_COOLDOWN_MS;
}

export class GoogleAdsQuotaCooldownError extends Error {
    readonly statusCode = 429;
    readonly details: { retryAfterSeconds: number };

    constructor(retryAfterMs: number) {
        const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1_000));
        super(
            `Google Ads API quota is temporarily exhausted. Retry in approximately ${retryAfterSeconds} seconds.`,
        );
        this.name = "GoogleAdsQuotaCooldownError";
        this.details = { retryAfterSeconds };
    }
}

/**
 * Serializes Google Ads API calls in this Node process. A provider 429 opens a
 * shared cooldown so other lookup routes fail fast instead of hammering the
 * same developer-token quota.
 */
export async function runGoogleAdsApiRequest(
    request: () => Promise<Response>,
): Promise<Response> {
    const operation = requestQueue.then(async () => {
        const now = Date.now();
        if (quotaCooldownUntil > now) {
            throw new GoogleAdsQuotaCooldownError(quotaCooldownUntil - now);
        }
        if (quotaCooldownUntil > 0) quotaCooldownUntil = 0;

        const waitMs = nextRequestAt - Date.now();
        if (waitMs > 0) await sleep(waitMs);

        const afterWait = Date.now();
        if (quotaCooldownUntil > afterWait) {
            throw new GoogleAdsQuotaCooldownError(quotaCooldownUntil - afterWait);
        }

        let response: Response;
        try {
            response = await request();
        } finally {
            nextRequestAt = Date.now() + MIN_REQUEST_INTERVAL_MS;
        }

        if (response.status === 429) {
            const payload = await response.clone().json().catch(() => null);
            const retryAfterMs = parseGoogleAdsRetryDelayMs(
                payload,
                response.headers.get("Retry-After"),
            );
            quotaCooldownUntil = Math.max(
                quotaCooldownUntil,
                Date.now() + retryAfterMs,
            );
        }
        return response;
    });

    requestQueue = operation.then(() => undefined, () => undefined);
    return operation;
}

export function createGoogleAdsLookupCacheKey(
    context: GoogleAdsLookupContext,
    lookupKey: string,
): string {
    const tokenFingerprint = createHash("sha256")
        .update(context.accessToken)
        .digest("hex")
        .slice(0, 24);
    return `${context.apiVersion}:${context.customerId}:${tokenFingerprint}:${lookupKey}`;
}

/** Cache keys are `${apiVersion}:${customerId}:${tokenFingerprint}:${lookupKey}`. */
function customerIdFromCacheKey(key: string): string {
    return key.split(":")[1] ?? "";
}

/**
 * Drops every cached and in-flight lookup for one Google Ads customer.
 *
 * Call this after a successful mutation (for example creating an audience) so
 * the next read does not return a list cached before the change. A per-customer
 * generation counter also stops a lookup that was already running when the
 * mutation happened from writing its stale result back into the cache.
 */
export function invalidateGoogleAdsLookupCache(customerId: string): void {
    const normalizedCustomerId = String(customerId).replace(/\D/g, "");
    if (!normalizedCustomerId) return;

    cacheGenerations.set(
        normalizedCustomerId,
        (cacheGenerations.get(normalizedCustomerId) ?? 0) + 1,
    );

    for (const key of [...lookupCache.keys()]) {
        if (customerIdFromCacheKey(key) === normalizedCustomerId) {
            lookupCache.delete(key);
        }
    }
    for (const key of [...inFlightLookups.keys()]) {
        if (customerIdFromCacheKey(key) === normalizedCustomerId) {
            inFlightLookups.delete(key);
        }
    }
}

/**
 * Cache successful, read-only lookup results and coalesce identical in-flight
 * lookups. Failures are deliberately never cached.
 */
export async function memoizeGoogleAdsLookup<T>(
    key: string,
    loader: () => Promise<T>,
    ttlMs = DEFAULT_CACHE_TTL_MS,
): Promise<T> {
    const now = Date.now();
    const cached = lookupCache.get(key);
    if (cached && cached.expiresAt > now) {
        return cached.value as T;
    }
    if (cached) lookupCache.delete(key);

    const pending = inFlightLookups.get(key);
    if (pending) return pending as Promise<T>;

    const customerId = customerIdFromCacheKey(key);
    const generationAtStart = cacheGenerations.get(customerId) ?? 0;

    const operation = Promise.resolve()
        .then(loader)
        .then((value) => {
            const invalidatedWhileLoading =
                (cacheGenerations.get(customerId) ?? 0) !== generationAtStart;
            if (ttlMs > 0 && !invalidatedWhileLoading) {
                lookupCache.set(key, {
                    expiresAt: Date.now() + ttlMs,
                    value,
                });
                while (lookupCache.size > MAX_CACHE_ENTRIES) {
                    const oldestKey = lookupCache.keys().next().value;
                    if (oldestKey === undefined) break;
                    lookupCache.delete(oldestKey);
                }
            }
            return value;
        })
        .finally(() => {
            if (inFlightLookups.get(key) === operation) {
                inFlightLookups.delete(key);
            }
        });

    inFlightLookups.set(key, operation);
    return operation;
}

