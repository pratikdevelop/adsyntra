import assert from "node:assert/strict";
import test from "node:test";
import type { SafeFetchOptions, SafeFetchResponse, WebsiteResearchFetcher } from "./website-research.types.js";
import { researchBusinessWebsite } from "./website-research.service.js";

class FixtureFetcher implements WebsiteResearchFetcher {
  readonly requests: string[] = [];

  async fetch(url: string, _options: SafeFetchOptions): Promise<SafeFetchResponse> {
    this.requests.push(url);
    if (url.endsWith("/robots.txt")) {
      return { statusCode: 200, headers: { "content-type": "text/plain" }, body: Buffer.from("User-agent: *\nAllow: /\nDisallow: /private\nSitemap: https://example.com/sitemap.xml"), finalUrl: url };
    }
    if (url.endsWith("/sitemap.xml")) {
      return { statusCode: 200, headers: { "content-type": "application/xml" }, body: Buffer.from("<urlset><url><loc>https://example.com/products/travel-bag</loc></url><url><loc>https://example.com/pricing</loc></url><url><loc>https://example.com/private</loc></url></urlset>"), finalUrl: url };
    }
    const html = url.endsWith("/products/travel-bag")
      ? "<html><head><title>Travel Bag</title><meta name='description' content='Leather travel bag'></head><body><h1>Leather travel bag</h1><p>Handmade in small batches using durable leather, with practical storage and careful stitching for weekend travel and everyday carrying.</p></body></html>"
      : "<html><head><title>Acme Store</title><meta name='description' content='Handmade bags'></head><body><h1>Acme Store</h1><p>Shop handmade leather travel bags designed for weekend trips, daily commuting, and thoughtful gifting. Each bag is made in small batches using durable materials, practical compartments, and careful finishing.</p><a href='/products/travel-bag'>Travel bag</a></body></html>";
    return { statusCode: 200, headers: { "content-type": "text/html; charset=utf-8" }, body: Buffer.from(html), finalUrl: url };
  }
}

test("returns a no-website result without making network requests", async () => {
  const fetcher = new FixtureFetcher();
  const result = await researchBusinessWebsite(null, { fetcher });
  assert.equal(result.status, "NOT_PROVIDED");
  assert.equal(fetcher.requests.length, 0);
  assert.equal(result.evidenceSources.length, 0);
});

test("collects bounded first-party evidence and honours robots exclusions", async () => {
  const fetcher = new FixtureFetcher();
  const result = await researchBusinessWebsite("https://example.com/", {
    fetcher,
    now: () => new Date("2026-11-30T10:00:00.000Z"),
    maxPages: 5,
  });

  assert.equal(result.status, "COMPLETE");
  assert.equal(result.pages.length, 3);
  assert.equal(result.evidenceSources.some((source) => source.kind === "WEBSITE_PRODUCT"), true);
  assert.equal(fetcher.requests.some((url) => url.endsWith("/private")), false);
  assert.equal(result.pages[0]?.title, "Acme Store");
});

test("stops when robots.txt cannot be retrieved", async () => {
  const fetcher: WebsiteResearchFetcher = {
    async fetch(url) {
      if (url.endsWith("/robots.txt")) throw new Error("network unavailable");
      throw new Error("No content should be fetched after robots failure");
    },
  };
  const result = await researchBusinessWebsite("https://example.com/", { fetcher });
  assert.equal(result.status, "UNAVAILABLE");
  assert.equal(result.pages.length, 0);
  assert.match(result.limitations[0] ?? "", /robots\.txt could not be retrieved/);
});


test("reports a deliberate robots-wide disallow without attempting page fetches", async () => {
  const requests: string[] = [];
  const fetcher: WebsiteResearchFetcher = {
    async fetch(url) {
      requests.push(url);
      if (url.endsWith("/robots.txt")) {
        return { statusCode: 200, headers: { "content-type": "text/plain" }, body: Buffer.from("User-agent: *\nDisallow: /"), finalUrl: url };
      }
      throw new Error("Disallowed resources must not be requested");
    },
  };
  const result = await researchBusinessWebsite("https://example.com/", { fetcher });
  assert.equal(result.status, "DISALLOWED");
  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.endsWith("/robots.txt"), true);
});
