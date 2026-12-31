import { normalizeResearchUrl } from "./safe-url.js";
import type { ExtractedStructuredItem, WebsiteImageCandidate } from "./website-research.types.js";

export interface HtmlPageExtraction {
  title: string | null;
  description: string | null;
  headings: string[];
  textExcerpt: string;
  links: string[];
  structuredItems: ExtractedStructuredItem[];
  images: WebsiteImageCandidate[];
  brandColors: string[];
}

const MAX_HEADINGS = 20;
const MAX_LINKS = 120;
const MAX_STRUCTURED_ITEMS = 40;
const MAX_IMAGE_CANDIDATES = 32;
const MAX_BRAND_COLORS = 8;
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

function extractStructuredImageUrls(value: unknown): string[] {
  const urls: string[] = [];
  const add = (candidate: unknown) => {
    if (typeof candidate === "string") {
      const normalized = candidate.trim();
      if (normalized && !urls.includes(normalized)) urls.push(normalized);
      return;
    }
    if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
      const record = candidate as Record<string, unknown>;
      const url = record.url ?? record.contentUrl;
      if (typeof url === "string" && url.trim() && !urls.includes(url.trim())) {
        urls.push(url.trim());
      }
    }
  };
  if (Array.isArray(value)) {
    for (const item of value) {
      add(item);
      if (urls.length >= 4) break;
    }
  } else {
    add(value);
  }
  return urls.slice(0, 4);
}

function normalizeImageUrl(rawUrl: string, pageUrl: URL): string | null {
  try {
    const candidate = normalizeResearchUrl(new URL(rawUrl, pageUrl));
    if (candidate.protocol !== "https:") return null;
    if (/\.(?:svg|ico)(?:$|\?)/i.test(candidate.href)) return null;
    return candidate.toString();
  } catch {
    return null;
  }
}

function extractImageCandidates(
  html: string,
  pageUrl: URL,
  structuredItems: ExtractedStructuredItem[],
): WebsiteImageCandidate[] {
  const images: WebsiteImageCandidate[] = [];
  const seen = new Set<string>();
  const add = (rawUrl: string | undefined, alt: string | null, source: WebsiteImageCandidate["source"]) => {
    if (!rawUrl || images.length >= MAX_IMAGE_CANDIDATES) return;
    const url = normalizeImageUrl(rawUrl, pageUrl);
    if (!url || seen.has(url)) return;
    seen.add(url);
    images.push({ url, alt: alt ? compactText(alt, 180) : null, source });
  };

  // Prefer explicit product images exposed through schema.org data.
  for (const item of structuredItems) {
    for (const imageUrl of item.imageUrls ?? []) {
      add(imageUrl, item.name, "STRUCTURED_DATA");
    }
  }

  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const attributes = getAttributes(tag);
    const key = (attributes.property ?? attributes.name ?? "").toLowerCase();
    if (["og:image", "og:image:url", "twitter:image", "twitter:image:src"].includes(key)) {
      add(attributes.content, null, "OPEN_GRAPH");
    }
  }

  const imageTags = html.match(/<img\b[^>]*>/gi) ?? [];
  for (const tag of imageTags) {
    const attributes = getAttributes(tag);
    const primary = attributes.src ?? attributes["data-src"] ?? attributes["data-lazy-src"] ?? attributes["data-original"];
    add(primary, attributes.alt ?? attributes.title ?? null, "IMAGE");
    const srcset = attributes.srcset ?? attributes["data-srcset"];
    if (srcset) {
      const candidates = srcset.split(",").map((entry) => entry.trim().split(/\s+/)[0]).filter(Boolean);
      add(candidates[candidates.length - 1], attributes.alt ?? attributes.title ?? null, "IMAGE");
    }
    if (images.length >= MAX_IMAGE_CANDIDATES) break;
  }

  return images;
}

function extractBrandColors(html: string): string[] {
  const colors: string[] = [];
  const add = (candidate: string | undefined) => {
    const color = candidate?.trim().toUpperCase();
    if (color && /^#[0-9A-F]{3}(?:[0-9A-F]{3})?$/.test(color) && !colors.includes(color)) {
      colors.push(color);
    }
  };

  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const attributes = getAttributes(tag);
    const key = (attributes.name ?? attributes.property ?? "").toLowerCase();
    if (["theme-color", "msapplication-tilecolor"].includes(key)) {
      add(attributes.content);
    }
  }

  const styleBlocks = html.match(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi) ?? [];
  const palettePattern = /--(?:brand|primary|secondary|accent|theme|color-[\w-]+)[\w-]*\s*:\s*(#[0-9a-f]{3}(?:[0-9a-f]{3})?)\b/gi;
  for (const block of styleBlocks) {
    for (const match of block.matchAll(palettePattern)) {
      add(match[1]);
      if (colors.length >= MAX_BRAND_COLORS) return colors;
    }
  }
  return colors.slice(0, MAX_BRAND_COLORS);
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
    imageUrls: extractStructuredImageUrls(node.image),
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
  const structuredItems = extractStructuredItems(html).map((item) => ({
    ...item,
    imageUrls: (item.imageUrls ?? [])
      .map((imageUrl) => normalizeImageUrl(imageUrl, pageUrl))
      .filter((imageUrl): imageUrl is string => Boolean(imageUrl)),
  }));
  const images = extractImageCandidates(html, pageUrl, structuredItems);
  const brandColors = extractBrandColors(html);
  return { title, description, headings, textExcerpt, links, structuredItems, images, brandColors };
}
