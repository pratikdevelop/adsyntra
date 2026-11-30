import assert from "node:assert/strict";
import test from "node:test";
import { extractSitemapLocations, rankWebsitePath, sortResearchCandidates } from "./sitemap-discovery.js";

test("extracts only safe same-domain HTTP(S) sitemap locations", () => {
  const xml = `<urlset>
    <url><loc>https://example.com/products/a</loc></url>
    <url><loc>https://other.example/products/b</loc></url>
    <url><loc>javascript:alert(1)</loc></url>
    <url><loc>https://example.com/about?session=1</loc></url>
  </urlset>`;
  assert.deepEqual(extractSitemapLocations(xml, new URL("https://example.com/sitemap.xml")), ["https://example.com/products/a"]);
});

test("prioritizes product, service and pricing pages before general content", () => {
  assert.ok(rankWebsitePath("/products/item") > rankWebsitePath("/blog/story"));
  const ordered = sortResearchCandidates([
    "https://example.com/blog/story",
    "https://example.com/about",
    "https://example.com/pricing",
    "https://example.com/products/a",
  ], new URL("https://example.com/"), 4);
  assert.equal(ordered[0], "https://example.com/products/a");
  assert.equal(ordered[1], "https://example.com/pricing");
});
