import { createHmac, randomBytes } from "node:crypto";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { getAuth } from "@clerk/express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";

/** Creates a keyed pseudonymous owner key for transient AI quota and rate-limit stores. */
const quotaHashSecret = process.env.AI_USAGE_HASH_SECRET?.trim()
  || process.env.CLERK_SECRET_KEY?.trim()
  || randomBytes(32);

function hashQuotaUserId(userId: string): string {
  return createHmac("sha256", quotaHashSecret)
    .update(userId)
    .digest("hex")
    .slice(0, 32);
}

/** Resolves the Clerk user id without throwing when middleware is absent. */
export function readRequestUserId(req: Request): string | null {
  try {
    return getAuth(req)?.userId ?? null;
  } catch {
    return null;
  }
}

/**
 * Per-user burst limiter. Requests usually reach the API through the Next.js
 * server, so keying on IP would put every advertiser in one shared bucket.
 */
export function createPerUserAiLimiter(options: {
  windowMs?: number;
  limit: number;
  message: string;
}): RequestHandler {
  return rateLimit({
    windowMs: options.windowMs ?? 60_000,
    limit: options.limit,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const userId = readRequestUserId(req as Request);
      return userId ? `user:${hashQuotaUserId(userId)}` : `ip:${ipKeyGenerator(req.ip ?? "")}`;
    },
    message: { success: false, message: options.message },
  });
}

/** Swap for a Mongo/Redis-backed store when running multiple API instances. */
export interface AiUsageStore {
  /** Atomically increments and returns the new count for `key`. */
  increment(key: string, ttlMs: number): Promise<number>;
  /** Reads the current count without charging the request. */
  get?(key: string): Promise<number>;
  /** Removes quota counters owned by the supplied hashed user key. */
  deleteByUserHash?(userHash: string): Promise<void>;
}

export class InMemoryAiUsageStore implements AiUsageStore {
  private readonly counters = new Map<string, { count: number; expiresAt: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  async increment(key: string, ttlMs: number): Promise<number> {
    const now = this.now();
    if (this.counters.size > 5_000) {
      for (const [entryKey, entry] of this.counters) {
        if (entry.expiresAt <= now) this.counters.delete(entryKey);
      }
    }
    const existing = this.counters.get(key);
    if (existing && existing.expiresAt > now) {
      existing.count += 1;
      return existing.count;
    }
    this.counters.set(key, { count: 1, expiresAt: now + ttlMs });
    return 1;
  }

  async get(key: string): Promise<number> {
    const entry = this.counters.get(key);
    if (!entry || entry.expiresAt <= this.now()) {
      this.counters.delete(key);
      return 0;
    }
    return entry.count;
  }

  async deleteByUserHash(userHash: string): Promise<void> {
    const marker = ":" + userHash + ":";
    for (const key of this.counters.keys()) {
      if (key.includes(marker)) this.counters.delete(key);
    }
  }
}

const sharedStore = new InMemoryAiUsageStore();

function readPositiveInteger(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export interface DailyAiQuotaOptions {
  scope: string;
  envVar: string;
  defaultLimit: number;
  store?: AiUsageStore;
  now?: () => Date;
  /** Fail closed when a provider call must not bypass quota enforcement. */
  failClosed?: boolean;
}

export interface DailyAiQuotaResult {
  allowed: boolean;
  limit: number;
  used: number;
}

function getDailyQuotaKey(userId: string, options: DailyAiQuotaOptions, current: Date) {
  const day = current.toISOString().slice(0, 10);
  const endOfDay = Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), current.getUTCDate() + 1);
  return {
    key: `${options.scope}:${hashQuotaUserId(userId)}:${day}`,
    ttlMs: Math.max(endOfDay - current.getTime(), 1_000),
    limit: readPositiveInteger(options.envVar, options.defaultLimit),
  };
}

/**
 * Checks the current allowance without consuming it. Call
 * {@link recordDailyAiQuotaUsage} only after the model returns a validated result.
 */
export async function purgeDailyAiQuotaForUser(
  userId: string,
  store: AiUsageStore = sharedStore,
): Promise<boolean> {
  if (!store.deleteByUserHash) return false;
  await store.deleteByUserHash(hashQuotaUserId(userId));
  return true;
}

export async function checkDailyAiQuota(
  userId: string,
  options: DailyAiQuotaOptions,
): Promise<DailyAiQuotaResult> {
  const store = options.store ?? sharedStore;
  const current = (options.now ?? (() => new Date()))();
  const { key, limit } = getDailyQuotaKey(userId, options, current);
  try {
    if (!store.get && options.failClosed) {
      throw new Error("AI usage quota store does not support reads.");
    }
    const used = store.get ? await store.get(key) : 0;
    return { allowed: used < limit, limit, used };
  } catch (error) {
    console.error("[AI usage] Daily quota check failed:", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    if (options.failClosed) throw new Error("AI usage quota storage is unavailable.");
    return { allowed: true, limit, used: 0 };
  }
}

/** Charges one successful model result against the UTC-day allowance. */
export async function recordDailyAiQuotaUsage(
  userId: string,
  options: DailyAiQuotaOptions,
): Promise<number> {
  const store = options.store ?? sharedStore;
  const current = (options.now ?? (() => new Date()))();
  const { key, ttlMs } = getDailyQuotaKey(userId, options, current);
  try {
    return await store.increment(key, ttlMs);
  } catch (error) {
    console.error("[AI usage] Daily quota recording failed:", error);
    return 0;
  }
}

/**
 * Counts one AI action for `userId` against a per-user daily cap (UTC day) and
 * reports whether it is still allowed. Call it immediately before a real model
 * request so cached/reused results never use up the advertiser's allowance.
 * The limit is read on each call so it can be tuned through the environment.
 * A failing usage store never blocks the advertiser.
 */
export async function consumeDailyAiQuota(userId: string, options: DailyAiQuotaOptions): Promise<DailyAiQuotaResult> {
  const store = options.store ?? sharedStore;
  const limit = readPositiveInteger(options.envVar, options.defaultLimit);
  const current = (options.now ?? (() => new Date()))();
  const day = current.toISOString().slice(0, 10);
  const endOfDay = Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), current.getUTCDate() + 1);
  try {
    const used = await store.increment(
      `${options.scope}:${hashQuotaUserId(userId)}:${day}`,
      Math.max(endOfDay - current.getTime(), 1_000),
    );
    return { allowed: used <= limit, limit, used };
  } catch (error) {
    console.error("[AI usage] Daily quota increment failed:", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    if (options.failClosed) throw new Error("AI usage quota storage is unavailable.");
    return { allowed: true, limit, used: 0 };
  }
}

/** Express middleware form of {@link consumeDailyAiQuota}: counts every request. */
export function createDailyAiQuota(options: DailyAiQuotaOptions & { message: string }): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const userId = readRequestUserId(req);
    if (!userId) return next(); // Route handler returns 401.

    const result = await consumeDailyAiQuota(userId, options);
    if (!result.allowed) {
      return res.status(429).json({ success: false, message: options.message });
    }
    return next();
  };
}
