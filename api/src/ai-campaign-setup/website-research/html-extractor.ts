import { normalizeResearchUrl } from "./safe-url.js";
import type { ExtractedStructuredItem } from "./website-research.types.js";

export interface HtmlPageExtraction {
  title: string | null;
  description: string | null;
  headings: string[];
  textExcerpt: string;
  links: string[];
  structuredItems: ExtractedStructuredItem[];
}

const MAX_HEADINGS = 20;
const MAX_LINKS = 120;
const MAX_STRUCTURED_ITEMS = 40;
const MAX_TEXT_CHARS = 16_000;

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_match, decimal: string) => {
      const codePoint = Number(decimal);
      return Number.isInteger(codePoint) && codePoint > 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : " ";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => {
      const codePoint = Number.parseInt(hex, 16);
      return Number.isInteger(codePoint) && codePoint > 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : " ";
    });
}

function getAttributes(tag: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  for (const match of tag.matchAll(pattern)) {
    const name = match[1]?.toLowerCase();
    const value = match[2] ?? match[3] ?? match[4];
    if (name && value !== undefined) attributes[name] = decodeHtmlEntities(value.trim());
  }
  return attributes;
}

function compactText(value: string, maxLength = MAX_TEXT_CHARS): string {
  return decodeHtmlEntities(value
    .replace(/<!--([\s\S]*?)-->/g, " ")
    .replace(/<(script|style|noscript|template|svg|canvas|iframe|object|embed|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|article|h[1-6]|li|tr|td|th|main)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " "))
    .replace(/[\t\f\v ]+/g, " ")
    .replace(/\r/g, "\n")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, maxLength);
}

function extractTitle(html: string): string | null {
  const match = html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
  const value = match?.[1] ? compactText(match[1], 300) : "";
  return value || null;
}

function extractDescription(html: string): string | null {
  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const attributes = getAttributes(tag);
    const key = (attributes.name ?? attributes.property ?? "").toLowerCase();
    if (["description", "og:description", "twitter:description"].includes(key) && attributes.content) {
      return compactText(attributes.content, 600);
    }
  }
  return null;
}

function extractHeadings(html: string): string[] {
  const headings: string[] = [];
  const pattern = /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]\s*>/gi;
  for (const match of html.matchAll(pattern)) {
    const value = match[1] ? compactText(match[1], 240) : "";
    if (value && !headings.includes(value)) headings.push(value);
    if (headings.length >= MAX_HEADINGS) break;
  }
  return headings;
}

function isLikelyHtmlLink(url: URL): boolean {
  if (url.search.length > 0) return false;
  if (/\.(?:pdf|jpg|jpeg|png|gif|webp|svg|mp4|mp3|zip|css|js|xml|json|ico|woff2?)$/i.test(url.pathname)) return false;
  if (/\/(?:cart|checkout|login|signin|signup|account|admin|logout|wp-admin)(?:\/|$)/i.test(url.pathname)) return false;
  return true;
}

function extractLinks(html: string, pageUrl: URL): string[] {
  const links: string[] = [];
  const pattern = /<a\b[^>]*>/gi;
  for (const match of html.matchAll(pattern)) {
    const tag = match[0];
    const href = getAttributes(tag).href;
    if (!href || href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("javascript:")) continue;
    try {
      const candidate = normalizeResearchUrl(new URL(href, pageUrl));
      if (candidate.hostname !== pageUrl.hostname || candidate.protocol !== pageUrl.protocol) continue;
      candidate.hash = "";
      if (!isLikelyHtmlLink(candidate)) continue;
      const normalized = candidate.toString();
      if (!links.includes(normalized)) links.push(normalized);
    } catch {
      // Ignore malformed, unsupported and non-public links from untrusted page HTML.
    }
    if (links.length >= MAX_LINKS) break;
  }
  return links;
}

function scalarText(value: unknown, maxLength = 500): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const normalized = String(value).replace(/\s+/g, " ").trim();
  return normalized ? normalized.slice(0, maxLength) : null;
}

function firstString(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = scalarText(item);
      if (found) return found;
    }
    return null;
  }
  return scalarText(value);
}

function normalizeStructuredNode(node: Record<string, unknown>): ExtractedStructuredItem | null {
  const rawType = node["@type"];
  const type = firstString(rawType) ?? "UNKNOWN";
  const allowedTypes = new Set(["Product", "Service", "SoftwareApplication", "LocalBusiness", "Organization", "Offer", "Course", "Event"]);
  if (!allowedTypes.has(type)) return null;

  const offers = node.offers && typeof node.offers === "object"
    ? (Array.isArray(node.offers) ? node.offers[0] : node.offers) as Record<string, unknown>
    : undefined;
  const brandNode = node.brand && typeof node.brand === "object" ? node.brand as Record<string, unknown> : undefined;
  const categoryNode = node.category ?? node["category"];

  return {
    type,
    name: scalarText(node.name),
    description: scalarText(node.description, 1_000),
    url: scalarText(node.url, 2_048),
    price: scalarText(offers?.price ?? node.price, 100),
    currency: scalarText(offers?.priceCurrency ?? node.priceCurrency, 10),
    brand: scalarText(brandNode?.name ?? node.brand, 160),
    category: firstString(categoryNode),
  };
}

function walkStructuredData(value: unknown, output: ExtractedStructuredItem[], depth = 0): void {
  if (depth > 6 || output.length >= MAX_STRUCTURED_ITEMS) return;
  if (Array.isArray(value)) {
    for (const item of value) walkStructuredData(item, output, depth + 1);
    return;
  }
  if (!value || typeof value !== "object") return;
  const record = value as Record<string, unknown>;
  const normalized = normalizeStructuredNode(record);
  if (normalized) output.push(normalized);
  for (const child of Object.values(record)) {
    if (child && typeof child === "object") walkStructuredData(child, output, depth + 1);
    if (output.length >= MAX_STRUCTURED_ITEMS) break;
  }
}

function extractStructuredItems(html: string): ExtractedStructuredItem[] {
  const items: ExtractedStructuredItem[] = [];
  const pattern = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  for (const match of html.matchAll(pattern)) {
    const attributes = getAttributes(`<script ${match[1] ?? ""}>`);
    if ((attributes.type ?? "").toLowerCase() !== "application/ld+json") continue;
    const jsonText = (match[2] ?? "").trim().slice(0, 200_000);
    if (!jsonText) continue;
    try {
      walkStructuredData(JSON.parse(jsonText), items);
    } catch {
      // Invalid JSON-LD is ignored; the source page text remains available.
    }
    if (items.length >= MAX_STRUCTURED_ITEMS) break;
  }
  return items;
}

export function extractHtmlPage(html: string, pageUrl: URL): HtmlPageExtraction {
  const title = extractTitle(html);
  const description = extractDescription(html);
  const headings = extractHeadings(html);
  const textExcerpt = compactText(html);
  const links = extractLinks(html, pageUrl);
  const structuredItems = extractStructuredItems(html);
  return { title, description, headings, textExcerpt, links, structuredItems };
}
