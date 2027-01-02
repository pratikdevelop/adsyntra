import { researchBusinessWebsite } from "../website-research/website-research.service.js";
import type { WebsiteResearchResult } from "../website-research/website-research.types.js";
import {
  isCacheableWebsiteResearch,
  sharedWebsiteEvidenceCache,
  websiteEvidenceCacheKey,
  type WebsiteEvidenceCache,
} from "./website-evidence-cache.js";

type WebsiteResearchOptions = NonNullable<Parameters<typeof researchBusinessWebsite>[1]>;

export interface CachedWebsiteResearchInput {
  /** Scopes the cache to one advertiser. Without it nothing is cached. */
  ownerUserId?: string | null;
  websiteUrl: string | null;
  options?: WebsiteResearchOptions;
  research?: typeof researchBusinessWebsite;
  cache?: WebsiteEvidenceCache;
}

/**
 * Website research with a short per-user cache, so retrying a draft after a
 * model timeout or rate limit does not crawl the same website again.
 */
export async function researchBusinessWebsiteCached(input: CachedWebsiteResearchInput): Promise<WebsiteResearchResult> {
  const research = input.research ?? researchBusinessWebsite;
  const cache = input.cache ?? sharedWebsiteEvidenceCache;
  const cacheKey = input.ownerUserId && input.websiteUrl
    ? websiteEvidenceCacheKey(input.ownerUserId, input.websiteUrl)
    : null;

  const cached = cacheKey ? cache.get(cacheKey) : null;
  if (cached) return cached;

  const result = await research(input.websiteUrl, input.options);
  if (cacheKey && isCacheableWebsiteResearch(result)) cache.set(cacheKey, result);
  return result;
}
