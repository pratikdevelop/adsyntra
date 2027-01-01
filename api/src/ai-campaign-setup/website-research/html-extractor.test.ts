import assert from "node:assert/strict";
import test from "node:test";
import { extractHtmlPage } from "./html-extractor.js";

test("extracts metadata, visible text, same-domain links and JSON-LD product data", () => {
  const html = `<!doctype html>
  <html><head><title>Acme Store</title>
  <meta name="description" content="Handmade leather bags &amp; accessories.">
  <meta property="og:image" content="https://example.com/social/travel-bag.jpg">
  <meta name="theme-color" content="#1A2B3C">
  <style>:root { --brand-primary: #334455; --accent-color: #CBA987; }</style>
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Travel Bag","description":"Full grain leather travel bag","image":"/images/travel-bag.webp","offers":{"price":"149.00","priceCurrency":"USD"}}</script>
  <script>window.secret = "not visible";</script></head>
  <body><h1>Handmade leather bags</h1><h2>Our best sellers</h2>
  <p>Designed for everyday travel and long-term use.</p>
  <img src="/images/hero-bag.jpg" alt="Leather travel bag">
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
  assert.deepEqual(result.structuredItems[0]?.imageUrls, ["https://example.com/images/travel-bag.webp"]);
  assert.deepEqual(result.images.map((image) => image.url), [
    "https://example.com/images/travel-bag.webp",
    "https://example.com/social/travel-bag.jpg",
    "https://example.com/images/hero-bag.jpg",
  ]);
  assert.deepEqual(result.brandColors, ["#1A2B3C", "#334455", "#CBA987"]);
});
