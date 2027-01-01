import assert from "node:assert/strict";
import test from "node:test";
import {
  purgeTemporaryAiDataForUser,
} from "./ai-data-retention.js";
import {
  sharedWebsiteEvidenceCache,
  websiteEvidenceCacheKey,
} from "../ai-campaign-setup/evidence/website-evidence-cache.js";
import type { WebsiteResearchResult } from "../ai-campaign-setup/website-research/website-research.types.js";

function websiteResult(): WebsiteResearchResult {
  return {
    status: "COMPLETE",
    websiteUrl: "https://example.com",
    retrievedAt: "2026-12-28T00:00:00.000Z",
    robots: { status: "ALLOWED", url: null, message: "", sitemapUrls: [] },
    pages: [],
    evidenceSources: [{ id: "source-1" }] as never,
    limitations: [],
  };
}

test("temporary AI data purge clears only the requested owner's website evidence", async () => {
  const ownerAKey = websiteEvidenceCacheKey("temporary-purge-owner-a", "https://example.com");
  const ownerBKey = websiteEvidenceCacheKey("temporary-purge-owner-b", "https://example.com");
  sharedWebsiteEvidenceCache.set(ownerAKey, websiteResult());
  sharedWebsiteEvidenceCache.set(ownerBKey, websiteResult());

  const result = await purgeTemporaryAiDataForUser("temporary-purge-owner-a");

  assert.equal(result.userScoped, true);
  assert.equal(result.websiteEvidenceEntries, 1);
  assert.equal(sharedWebsiteEvidenceCache.get(ownerAKey), null);
  assert.ok(sharedWebsiteEvidenceCache.get(ownerBKey));
});

test("temporary AI data purge requires an account owner", async () => {
  await assert.rejects(
    purgeTemporaryAiDataForUser(" "),
    /authenticated account owner/,
  );
});
