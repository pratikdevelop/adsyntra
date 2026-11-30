import assert from "node:assert/strict";
import test from "node:test";
import { extractHtmlPage } from "./html-extractor.js";

test("extracts metadata, visible text, same-domain links and JSON-LD product data", () => {
  const html = `<!doctype html>
  <html><head><title>Acme Store</title>
  <meta name="description" content="Handmade leather bags &amp; accessories.">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Travel Bag","description":"Full grain leather travel bag","offers":{"price":"149.00","priceCurrency":"USD"}}</script>
  <script>window.secret = "not visible";</script></head>
  <body><h1>Handmade leather bags</h1><h2>Our best sellers</h2>
  <p>Designed for everyday travel and long-term use.</p>
  <a href="/products/travel-bag">Travel Bag</a>
  <a href="https://outside.example/products">External</a>
  <a href="/cart">Cart</a></body></html>`;

  const result = extractHtmlPage(html, new URL("https://example.com/"));
  assert.equal(result.title, "Acme Store");
  assert.equal(result.description, "Handmade leather bags & accessories.");
  assert.deepEqual(result.headings, ["Handmade leather bags", "Our best sellers"]);
  assert.match(result.textExcerpt, /Designed for everyday travel/);
  assert.doesNotMatch(result.textExcerpt, /window\.secret/);
  assert.deepEqual(result.links, ["https://example.com/products/travel-bag"]);
  assert.equal(result.structuredItems[0]?.name, "Travel Bag");
  assert.equal(result.structuredItems[0]?.price, "149.00");
  assert.equal(result.structuredItems[0]?.currency, "USD");
});
