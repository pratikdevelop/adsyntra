import assert from "node:assert/strict";
import test from "node:test";
import { isPathAllowedByRobots, parseRobotsTxt } from "./robots-parser.js";

test("uses the AdSyntra-specific group and merges repeated matching groups", () => {
  const policy = parseRobotsTxt(`
User-agent: *
Disallow: /

User-agent: AdSyntraResearchBot
Disallow: /private

User-agent: AdSyntraResearchBot
Allow: /private/public
Sitemap: https://example.com/sitemap.xml
`);

  assert.equal(isPathAllowedByRobots(policy, new URL("https://example.com/about")), true);
  assert.equal(isPathAllowedByRobots(policy, new URL("https://example.com/private/secret")), false);
  assert.equal(isPathAllowedByRobots(policy, new URL("https://example.com/private/public")), true);
  assert.deepEqual(policy.sitemapUrls, ["https://example.com/sitemap.xml"]);
});

test("uses the wildcard group when no crawler-specific group exists", () => {
  const policy = parseRobotsTxt("User-agent: *\nDisallow: /private\nAllow: /private/open");
  assert.equal(isPathAllowedByRobots(policy, new URL("https://example.com/private/a")), false);
  assert.equal(isPathAllowedByRobots(policy, new URL("https://example.com/private/open")), true);
  assert.equal(isPathAllowedByRobots(policy, new URL("https://example.com/public")), true);
});

test("uses the most specific rule and prefers Allow for equal specificity", () => {
  const policy = parseRobotsTxt("User-agent: *\nDisallow: /products\nAllow: /products/featured\nDisallow: /equal\nAllow: /equal");
  assert.equal(isPathAllowedByRobots(policy, new URL("https://example.com/products/featured/item")), true);
  assert.equal(isPathAllowedByRobots(policy, new URL("https://example.com/products/other")), false);
  assert.equal(isPathAllowedByRobots(policy, new URL("https://example.com/equal")), true);
  assert.equal(isPathAllowedByRobots(policy, new URL("https://example.com/robots.txt")), true);
});


test("supports wildcard and end-anchor robots patterns", () => {
  const policy = parseRobotsTxt("User-agent: *\nDisallow: /*.pdf$\nAllow: /public/approved.pdf$");
  assert.equal(isPathAllowedByRobots(policy, new URL("https://example.com/private/file.pdf")), false);
  assert.equal(isPathAllowedByRobots(policy, new URL("https://example.com/private/file.pdf?download=1")), true);
  assert.equal(isPathAllowedByRobots(policy, new URL("https://example.com/public/approved.pdf")), true);
});
