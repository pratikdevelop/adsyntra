import assert from "node:assert/strict";
import test from "node:test";
import {
  InMemoryWebsiteEvidenceCache,
  isCacheableWebsiteResearch,
  websiteEvidenceCacheKey,
  purgeWebsiteEvidenceCacheForUser,
} from "./website-evidence-cache.js";
import type { WebsiteResearchResult } from "../website-research/website-research.types.js";

const result = (status: WebsiteResearchResult["status"], sources = 1): WebsiteResearchResult => ({
  status, websiteUrl: "https://example.com", retrievedAt: new Date().toISOString(),
  robots: { status: "ALLOWED", url: null, message: "", sitemapUrls: [] },
  pages: [], evidenceSources: Array.from({ length: sources }, (_, i) => ({ id: `w${i}` })) as never,
  limitations: [],
});

test("cache returns entries until the TTL passes", () => {
  let now = 1_000;
  const cache = new InMemoryWebsiteEvidenceCache({ ttlMs: 500, now: () => now });
  cache.set("k", result("COMPLETE"));
  assert.ok(cache.get("k"));
  now += 501;
  assert.equal(cache.get("k"), null);
});

test("cache evicts the least recently used entry beyond its size limit", () => {
  const cache = new InMemoryWebsiteEvidenceCache({ ttlMs: 10_000, maxEntries: 2 });
  cache.set("a", result("COMPLETE"));
  cache.set("b", result("COMPLETE"));
  cache.get("a"); // a becomes most recent
  cache.set("c", result("COMPLETE"));
  assert.ok(cache.get("a"));
  assert.equal(cache.get("b"), null);
  assert.ok(cache.get("c"));
});

test("a zero TTL disables caching", () => {
  const cache = new InMemoryWebsiteEvidenceCache({ ttlMs: 0 });
  cache.set("a", result("COMPLETE"));
  assert.equal(cache.get("a"), null);
});

test("only complete or partial research with evidence is cacheable", () => {
  assert.equal(isCacheableWebsiteResearch(result("COMPLETE")), true);
  assert.equal(isCacheableWebsiteResearch(result("PARTIAL")), true);
  assert.equal(isCacheableWebsiteResearch(result("COMPLETE", 0)), false);
  assert.equal(isCacheableWebsiteResearch(result("UNAVAILABLE")), false);
  assert.equal(isCacheableWebsiteResearch(result("DISALLOWED")), false);
  assert.equal(isCacheableWebsiteResearch(result("NOT_PROVIDED")), false);
});

test("owner-scoped deletion purges one user's extracted website evidence only", () => {
  const cache = new InMemoryWebsiteEvidenceCache({ ttlMs: 60_000 });
  cache.set(websiteEvidenceCacheKey("owner-a", "https://example.com"), result("COMPLETE"));
  cache.set(websiteEvidenceCacheKey("owner-a", "https://other.example"), result("PARTIAL"));
  cache.set(websiteEvidenceCacheKey("owner-b", "https://example.com"), result("COMPLETE"));

  const removed = purgeWebsiteEvidenceCacheForUser("owner-a", cache);
  assert.equal(removed, 2);
  assert.equal(cache.get(websiteEvidenceCacheKey("owner-a", "https://example.com")), null);
  assert.ok(cache.get(websiteEvidenceCacheKey("owner-b", "https://example.com")));
});

test("cache keys are scoped per user and normalise host case, hash and trailing slash", () => {
  assert.equal(
    websiteEvidenceCacheKey("u1", "https://Example.com/#top"),
    websiteEvidenceCacheKey("u1", "https://example.com"),
  );
  const ownerScopedKey = websiteEvidenceCacheKey("u1", "https://example.com");
  assert.notEqual(ownerScopedKey, websiteEvidenceCacheKey("u2", "https://example.com"));
  assert.notEqual(websiteEvidenceCacheKey("u1", "https://example.com/a"), websiteEvidenceCacheKey("u1", "https://example.com/b"));
  assert.match(ownerScopedKey, /^[a-f0-9]{16}:[a-f0-9]{64}$/);
  assert.equal(ownerScopedKey.includes("u1"), false);
});
