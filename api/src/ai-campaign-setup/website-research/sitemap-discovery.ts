import { isSameResearchHost, normalizeResearchUrl } from "./safe-url.js";

const MAX_SITEMAP_LOCATIONS = 100;

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

export function extractSitemapLocations(xml: string, sitemapUrl: URL, maxLocations = MAX_SITEMAP_LOCATIONS): string[] {
  const locations: string[] = [];
  const pattern = /<loc\b[^>]*>([\s\S]*?)<\/loc\s*>/gi;
  for (const match of xml.matchAll(pattern)) {
    const rawLocation = decodeXmlEntities((match[1] ?? "").trim());
    if (!rawLocation) continue;
    try {
      const candidate = normalizeResearchUrl(new URL(rawLocation, sitemapUrl));
      if (!isSameResearchHost(sitemapUrl, candidate)) continue;
      if (candidate.protocol !== sitemapUrl.protocol) continue;
      candidate.hash = "";
      if (candidate.search) continue;
      const value = candidate.toString();
      if (!locations.includes(value)) locations.push(value);
    } catch {
      // Ignore malformed, unsupported or non-public sitemap entries.
    }
    if (locations.length >= maxLocations) break;
  }
  return locations;
}

export function rankWebsitePath(pathname: string): number {
  const path = pathname.toLowerCase();
  if (/\/(?:product|products|shop|store|catalog|collection|collections)(?:\/|$)/.test(path)) return 100;
  if (/\/(?:service|services|solution|solutions)(?:\/|$)/.test(path)) return 95;
  if (/\/(?:pricing|price|plans|packages)(?:\/|$)/.test(path)) return 90;
  if (/\/(?:about|our-story|company)(?:\/|$)/.test(path)) return 80;
  if (/\/(?:faq|faqs|frequently-asked-questions)(?:\/|$)/.test(path)) return 75;
  if (/\/(?:contact|locations|service-area|areas-we-serve)(?:\/|$)/.test(path)) return 70;
  if (/\/(?:blog|news|article)(?:\/|$)/.test(path)) return 20;
  return 10;
}

export function sortResearchCandidates(urls: string[], baseUrl: URL, maxCandidates: number): string[] {
  const unique = [...new Set(urls)].filter((value) => {
    try {
      const url = normalizeResearchUrl(value);
      return isSameResearchHost(url, baseUrl) && url.protocol === baseUrl.protocol && !url.search;
    } catch {
      return false;
    }
  });

  return unique
    .sort((left, right) => {
      const leftUrl = new URL(left);
      const rightUrl = new URL(right);
      const scoreDifference = rankWebsitePath(rightUrl.pathname) - rankWebsitePath(leftUrl.pathname);
      return scoreDifference || leftUrl.pathname.length - rightUrl.pathname.length;
    })
    .slice(0, Math.max(0, maxCandidates));
}
