import type { NextFunction, Request, RequestHandler, Response } from "express";
import { getAuth } from "@clerk/express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";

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
      return userId ? `user:${userId}` : `ip:${ipKeyGenerator(req.ip ?? "")}`;
    },
    message: { success: false, message: options.message },
  });
}

/** Swap for a Mongo/Redis-backed store when running multiple API instances. */
export interface AiUsageStore {
  /** Atomically increments and returns the new count for `key`. */
  increment(key: string, ttlMs: number): Promise<number>;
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
}

const sharedStore = new InMemoryAiUsageStore();

function readPositiveInteger(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Per-user daily cap (UTC day). The limit is read on each request so it can be
 * tuned through the environment without a code change.
 */
export function createDailyAiQuota(options: {
  scope: string;
  envVar: string;
  defaultLimit: number;
  message: string;
  store?: AiUsageStore;
  now?: () => Date;
}): RequestHandler {
  const store = options.store ?? sharedStore;
  const now = options.now ?? (() => new Date());

  return async (req: Request, res: Response, next: NextFunction) => {
    const userId = readRequestUserId(req);
    if (!userId) return next(); // Route handler returns 401.

    const limit = readPositiveInteger(options.envVar, options.defaultLimit);
    const current = now();
    const day = current.toISOString().slice(0, 10);
    const endOfDay = Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), current.getUTCDate() + 1);
    try {
      const used = await store.increment(`${options.scope}:${userId}:${day}`, Math.max(endOfDay - current.getTime(), 1_000));
      if (used > limit) {
        return res.status(429).json({ success: false, message: options.message });
      }
    } catch (error) {
      // Never block advertisers because the usage counter failed.
      console.error("[AI usage] Daily quota check failed:", error);
    }
    return next();
  };
}
