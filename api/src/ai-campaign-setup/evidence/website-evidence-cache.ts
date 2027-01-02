import { createHash } from "node:crypto";
import type { WebsiteResearchResult } from "../website-research/website-research.types.js";

/**
 * Short-lived cache of website research (extracted evidence only, never raw
 * HTML) so "Analyze again" does not re-crawl the advertiser's site.
 * Swap the implementation for Mongo/Redis if the API runs on several instances.
 */
export interface WebsiteEvidenceCache {
  get(key: string): WebsiteResearchResult | null;
  set(key: string, value: WebsiteResearchResult): void;
  deleteOwner?(ownerHash: string): number;
}

const DEFAULT_TTL_MS = 60 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 200;

export class InMemoryWebsiteEvidenceCache implements WebsiteEvidenceCache {
  private readonly entries = new Map<string, { value: WebsiteResearchResult; expiresAt: number }>();

  constructor(
    private readonly options: { ttlMs?: number; maxEntries?: number; now?: () => number } = {},
  ) {}

  private now(): number {
    return (this.options.now ?? Date.now)();
  }

  private ttlMs(): number {
    const fromEnv = Number.parseInt(process.env.AI_WEBSITE_EVIDENCE_TTL_MS ?? "", 10);
    return this.options.ttlMs ?? (Number.isInteger(fromEnv) && fromEnv >= 0 ? fromEnv : DEFAULT_TTL_MS);
  }

  get(key: string): WebsiteResearchResult | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return null;
    }
    // Refresh recency for LRU behaviour.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  deleteOwner(ownerHash: string): number {
    const prefix = ownerHash + ":";
    let removed = 0;
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) {
        this.entries.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  set(key: string, value: WebsiteResearchResult): void {
    const ttl = this.ttlMs();
    if (ttl <= 0) return;
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: this.now() + ttl });
    const max = this.options.maxEntries ?? DEFAULT_MAX_ENTRIES;
    while (this.entries.size > max) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}

/** Only successful or partially successful research is worth reusing. */
export function isCacheableWebsiteResearch(result: WebsiteResearchResult): boolean {
  return (result.status === "COMPLETE" || result.status === "PARTIAL") && result.evidenceSources.length > 0;
}

function websiteEvidenceOwnerHash(ownerUserId: string): string {
  return createHash("sha256").update(ownerUserId).digest("hex").slice(0, 16);
}

export function websiteEvidenceCacheKey(ownerUserId: string, websiteUrl: string): string {
  let normalized = websiteUrl.trim();
  try {
    const url = new URL(normalized);
    url.hash = "";
    url.hostname = url.hostname.toLowerCase();
    normalized = url.toString().replace(/\/$/, "");
  } catch {
    normalized = normalized.toLowerCase();
  }
  const ownerHash = websiteEvidenceOwnerHash(ownerUserId);
  const websiteHash = createHash("sha256").update(normalized).digest("hex");
  return ownerHash + ":" + websiteHash;
}

export const sharedWebsiteEvidenceCache: WebsiteEvidenceCache = new InMemoryWebsiteEvidenceCache();

/** Purges extracted website evidence cache entries for one authenticated owner. */
export function purgeWebsiteEvidenceCacheForUser(
  ownerUserId: string,
  cache: WebsiteEvidenceCache = sharedWebsiteEvidenceCache,
): number {
  return cache.deleteOwner?.(websiteEvidenceOwnerHash(ownerUserId)) ?? 0;
}
