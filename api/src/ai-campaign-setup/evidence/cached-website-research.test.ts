import assert from "node:assert/strict";
import test from "node:test";
import { researchBusinessWebsiteCached } from "./cached-website-research.js";
import { InMemoryWebsiteEvidenceCache } from "./website-evidence-cache.js";
import type { WebsiteResearchResult } from "../website-research/website-research.types.js";

const result = (status: WebsiteResearchResult["status"] = "COMPLETE", sources = 1): WebsiteResearchResult => ({
  status, websiteUrl: "https://acme.example/", retrievedAt: "2026-12-21T00:00:00.000Z",
  robots: { status: "ALLOWED", url: null, message: "", sitemapUrls: [] }, pages: [],
  evidenceSources: Array.from({ length: sources }, (_, i) => ({ id: `w${i}` })) as never, limitations: [],
});

function counting(response: WebsiteResearchResult) {
  const state = { calls: 0 };
  return { state, research: (async () => { state.calls += 1; return response; }) as never };
}

test("a retry for the same user and website reuses the crawl", async () => {
  const cache = new InMemoryWebsiteEvidenceCache({ ttlMs: 60_000 });
  const { state, research } = counting(result());
  const input = { ownerUserId: "u1", websiteUrl: "https://acme.example", research, cache };
  await researchBusinessWebsiteCached(input);
  await researchBusinessWebsiteCached(input);
  assert.equal(state.calls, 1);
});

test("caches are never shared across users or different websites", async () => {
  const cache = new InMemoryWebsiteEvidenceCache({ ttlMs: 60_000 });
  const { state, research } = counting(result());
  await researchBusinessWebsiteCached({ ownerUserId: "u1", websiteUrl: "https://acme.example", research, cache });
  await researchBusinessWebsiteCached({ ownerUserId: "u2", websiteUrl: "https://acme.example", research, cache });
  await researchBusinessWebsiteCached({ ownerUserId: "u1", websiteUrl: "https://other.example", research, cache });
  assert.equal(state.calls, 3);
});

test("no owner id, no website, or unusable research means nothing is cached", async () => {
  const cache = new InMemoryWebsiteEvidenceCache({ ttlMs: 60_000 });
  const ok = counting(result());
  await researchBusinessWebsiteCached({ ownerUserId: null, websiteUrl: "https://acme.example", research: ok.research, cache });
  await researchBusinessWebsiteCached({ ownerUserId: null, websiteUrl: "https://acme.example", research: ok.research, cache });
  assert.equal(ok.state.calls, 2);

  const none = counting(result("NOT_PROVIDED", 0));
  await researchBusinessWebsiteCached({ ownerUserId: "u", websiteUrl: null, research: none.research, cache });
  await researchBusinessWebsiteCached({ ownerUserId: "u", websiteUrl: null, research: none.research, cache });
  assert.equal(none.state.calls, 2);

  const failed = counting(result("UNAVAILABLE", 0));
  await researchBusinessWebsiteCached({ ownerUserId: "u", websiteUrl: "https://down.example", research: failed.research, cache });
  await researchBusinessWebsiteCached({ ownerUserId: "u", websiteUrl: "https://down.example", research: failed.research, cache });
  assert.equal(failed.state.calls, 2, "failures are retried, not cached");
});

test("research errors propagate so the draft service can record its own limitation", async () => {
  await assert.rejects(
    researchBusinessWebsiteCached({ ownerUserId: "u", websiteUrl: "https://acme.example", research: (async () => { throw new Error("boom"); }) as never }),
    /boom/,
  );
});
