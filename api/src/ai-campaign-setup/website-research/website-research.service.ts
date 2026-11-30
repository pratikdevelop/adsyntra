import type { AiCampaignSetupEvidenceSource } from "../../../../AdSyntra_AI_Campaign_Setup_Phase2/AdSyntra/api/src/ai-campaign-setup/ai-campaign-setup.types.js";
import { SafeWebsiteHttpFetcher } from "./safe-http-client.js";
import { extractHtmlPage } from "./html-extractor.js";
import { isPathAllowedByRobots, parseRobotsTxt, type RobotsPolicy } from "./robots-parser.js";
import { extractSitemapLocations, sortResearchCandidates } from "./sitemap-discovery.js";
import { isSameResearchHost, normalizeResearchUrl } from "./safe-url.js";
import type {
  RobotsAccessStatus,
  SafeFetchResponse,
  WebsitePageKind,
  WebsiteResearchOptions,
  WebsiteResearchPage,
  WebsiteResearchResult,
  WebsiteResearchFetcher,
} from "./website-research.types.js";

const CRAWLER_TOKEN = "AdSyntraResearchBot";
const MAX_PAGE_BYTES = 1_000_000;
const MAX_SITEMAP_BYTES = 500_000;
const MAX_ROBOTS_BYTES = 200_000;
const MAX_SITEMAP_FILES = 3;
const DEFAULT_MAX_PAGES = 8;
const MAX_PAGE_COUNT = 10;
const MAX_RESEARCH_DURATION_MS = 60_000;

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "The website could not be reached safely.";
}

function kindForUrl(url: URL, isHome: boolean): WebsitePageKind {
  if (isHome) return "WEBSITE_HOME";
  const path = url.pathname.toLowerCase();
  if (/\/(?:about|our-story|company)(?:\/|$)/.test(path)) return "WEBSITE_ABOUT";
  if (/\/(?:product|products|shop|store|catalog|collection|collections)(?:\/|$)/.test(path)) return "WEBSITE_PRODUCT";
  if (/\/(?:service|services|solution|solutions)(?:\/|$)/.test(path)) return "WEBSITE_SERVICE";
  if (/\/(?:pricing|price|plans|packages)(?:\/|$)/.test(path)) return "WEBSITE_PRICING";
  if (/\/(?:faq|faqs|frequently-asked-questions)(?:\/|$)/.test(path)) return "WEBSITE_FAQ";
  if (/\/(?:contact|locations|service-area|areas-we-serve)(?:\/|$)/.test(path)) return "WEBSITE_CONTACT";
  return "OTHER";
}

function evidenceSummary(page: WebsiteResearchPage): string {
  const parts = [
    page.title ? `Title: ${page.title}` : null,
    page.description ? `Description: ${page.description}` : null,
    page.headings.length ? `Headings: ${page.headings.join(" | ")}` : null,
    page.textExcerpt ? `Visible text excerpt: ${page.textExcerpt.slice(0, 1_200)}` : null,
  ].filter((value): value is string => Boolean(value));
  return parts.join("\n").slice(0, 2_000) || "The page was reachable but contained no extractable business text.";
}

function responseLooksLikeHtml(response: SafeFetchResponse): boolean {
  const contentType = (response.headers["content-type"] ?? "").toLowerCase();
  if (contentType.includes("text/html") || contentType.includes("application/xhtml+xml")) return true;
  const prefix = response.body.subarray(0, 300).toString("utf8").trim().toLowerCase();
  return prefix.startsWith("<!doctype html") || prefix.startsWith("<html") || prefix.startsWith("<head") || prefix.startsWith("<body");
}

function robotsStatusForResponse(statusCode: number): RobotsAccessStatus {
  if (statusCode >= 200 && statusCode < 300) return "ALLOWED";
  if (statusCode === 404 || statusCode === 410) return "NOT_FOUND";
  if (statusCode >= 400 && statusCode < 500) return "DISALLOWED";
  return "UNAVAILABLE";
}

async function fetchRobots(
  fetcher: WebsiteResearchFetcher,
  rootUrl: URL,
  userAgent: string,
): Promise<{ status: RobotsAccessStatus; url: string; message: string; policy: RobotsPolicy | null }> {
  const robotsUrl = new URL("/robots.txt", rootUrl.origin);
  try {
    const response = await fetcher.fetch(robotsUrl.toString(), {
      maxBytes: MAX_ROBOTS_BYTES,
      timeoutMs: 5_000,
      maxRedirects: 2,
      accept: "text/plain,*/*;q=0.1",
      userAgent,
    });
    const status = robotsStatusForResponse(response.statusCode);
    if (status === "ALLOWED") {
      const policy = parseRobotsTxt(response.body.toString("utf8"), CRAWLER_TOKEN);
      return { status, url: response.finalUrl, message: "robots.txt was retrieved and its matching rules were applied.", policy };
    }
    if (status === "NOT_FOUND") {
      return { status, url: response.finalUrl, message: "No robots.txt file was found; no crawl restrictions were published there.", policy: { rules: [], sitemapUrls: [], matchedAgents: [] } };
    }
    return { status, url: response.finalUrl, message: `robots.txt returned HTTP ${response.statusCode}; website research was stopped conservatively.`, policy: null };
  } catch (error) {
    return { status: "UNAVAILABLE", url: robotsUrl.toString(), message: `robots.txt could not be retrieved safely: ${errorMessage(error)}`, policy: null };
  }
}

function pageEvidenceId(index: number): string {
  return `website-page-${String(index).padStart(3, "0")}`;
}

async function fetchPage(
  fetcher: WebsiteResearchFetcher,
  requestedUrl: URL,
  baseUrl: URL,
  policy: RobotsPolicy,
  now: () => Date,
  index: number,
  userAgent: string,
  isHome: boolean,
): Promise<{ page: WebsiteResearchPage; links: string[]; sources: AiCampaignSetupEvidenceSource[] } | null> {
  if (!isSameResearchHost(baseUrl, requestedUrl) || requestedUrl.protocol !== baseUrl.protocol) return null;
  if (!isPathAllowedByRobots(policy, requestedUrl)) return null;

  try {
    const response = await fetcher.fetch(requestedUrl.toString(), {
      maxBytes: MAX_PAGE_BYTES,
      timeoutMs: 7_000,
      maxRedirects: 2,
      accept: "text/html,application/xhtml+xml;q=0.9",
      userAgent,
      isRedirectAllowed: (redirectUrl) => isPathAllowedByRobots(policy, redirectUrl),
    });
    if (response.statusCode < 200 || response.statusCode >= 300 || !responseLooksLikeHtml(response)) return null;

    const finalUrl = normalizeResearchUrl(response.finalUrl);
    if (!isSameResearchHost(baseUrl, finalUrl) || finalUrl.protocol !== baseUrl.protocol) return null;
    if (!isPathAllowedByRobots(policy, finalUrl)) return null;
    const extraction = extractHtmlPage(response.body.toString("utf8"), finalUrl);
    const retrievedAt = now().toISOString();
    const evidenceId = pageEvidenceId(index);
    const kind = kindForUrl(finalUrl, isHome);
    const page: WebsiteResearchPage = {
      evidenceId,
      kind,
      url: finalUrl.toString(),
      retrievedAt,
      title: extraction.title,
      description: extraction.description,
      headings: extraction.headings,
      textExcerpt: extraction.textExcerpt,
      structuredItems: extraction.structuredItems,
    };

    const sources: AiCampaignSetupEvidenceSource[] = [{
      id: evidenceId,
      kind,
      url: finalUrl.toString(),
      title: extraction.title,
      retrievedAt,
      summary: evidenceSummary(page),
      trustLevel: "MEDIUM",
    }];

    if (extraction.structuredItems.length) {
      const structuredEvidenceId = `${evidenceId}-structured`;
      const names = extraction.structuredItems
        .map((item) => [item.type, item.name, item.description, item.price ? `Price: ${item.price} ${item.currency ?? ""}` : null].filter(Boolean).join(" — "))
        .slice(0, 12);
      sources.push({
        id: structuredEvidenceId,
        kind: "STRUCTURED_DATA",
        url: finalUrl.toString(),
        title: extraction.title,
        retrievedAt,
        summary: `Public JSON-LD structured data found on the page:\n${names.join("\n")}`.slice(0, 2_000),
        trustLevel: "MEDIUM",
      });
    }

    return { page, links: extraction.links, sources };
  } catch {
    // A failed secondary page should not fail an otherwise useful research job.
    return null;
  }
}

async function discoverSitemapUrls(
  fetcher: WebsiteResearchFetcher,
  baseUrl: URL,
  robotsPolicy: RobotsPolicy,
  userAgent: string,
  limitations: string[],
  now: () => Date,
): Promise<{ pageUrls: string[]; sitemapEvidence: AiCampaignSetupEvidenceSource[] }> {
  const candidates = robotsPolicy.sitemapUrls.length
    ? robotsPolicy.sitemapUrls
    : [new URL("/sitemap.xml", baseUrl.origin).toString(), new URL("/sitemap_index.xml", baseUrl.origin).toString()];

  const queue: string[] = [];
  for (const candidate of candidates) {
    try {
      const url = normalizeResearchUrl(candidate);
      if (isSameResearchHost(baseUrl, url) && url.protocol === baseUrl.protocol) queue.push(url.toString());
    } catch {
      limitations.push("A sitemap URL was ignored because it was not a safe same-domain HTTP(S) URL.");
    }
  }

  const visitedSitemaps = new Set<string>();
  const foundPages: string[] = [];
  const sitemapEvidence: AiCampaignSetupEvidenceSource[] = [];

  while (queue.length && visitedSitemaps.size < MAX_SITEMAP_FILES) {
    const candidate = queue.shift();
    if (!candidate || visitedSitemaps.has(candidate)) continue;
    visitedSitemaps.add(candidate);
    const sitemapUrl = new URL(candidate);
    if (!isPathAllowedByRobots(robotsPolicy, sitemapUrl)) continue;

    try {
      const response = await fetcher.fetch(candidate, {
        maxBytes: MAX_SITEMAP_BYTES,
        timeoutMs: 5_000,
        maxRedirects: 2,
        accept: "application/xml,text/xml,*/*;q=0.1",
        userAgent,
        isRedirectAllowed: (redirectUrl) => isPathAllowedByRobots(robotsPolicy, redirectUrl),
      });
      if (response.statusCode < 200 || response.statusCode >= 300) continue;
      const finalUrl = normalizeResearchUrl(response.finalUrl);
      if (!isSameResearchHost(baseUrl, finalUrl) || finalUrl.protocol !== baseUrl.protocol) continue;
      if (!isPathAllowedByRobots(robotsPolicy, finalUrl)) continue;
      const xml = response.body.toString("utf8");
      const locations = extractSitemapLocations(xml, finalUrl, 100);
      const isIndex = /<sitemapindex\b/i.test(xml);
      if (isIndex) {
        for (const location of locations) {
          if (!visitedSitemaps.has(location) && queue.length + visitedSitemaps.size < MAX_SITEMAP_FILES) queue.push(location);
        }
      } else {
        foundPages.push(...locations);
      }
      sitemapEvidence.push({
        id: `website-sitemap-${sitemapEvidence.length + 1}`,
        kind: "WEBSITE_SITEMAP",
        url: finalUrl.toString(),
        title: null,
        retrievedAt: now().toISOString(),
        summary: `Sitemap used for discovery only; ${locations.length} same-domain URL entries were found. Sitemap entries are not treated as proof of business claims.`,
        trustLevel: "LOW",
      });
    } catch {
      limitations.push("At least one sitemap could not be fetched safely; research continued with other public pages.");
    }
  }

  return { pageUrls: foundPages, sitemapEvidence };
}

function resultStatus(pageCount: number, hadFailures: boolean): WebsiteResearchResult["status"] {
  if (pageCount === 0) return "UNAVAILABLE";
  return hadFailures ? "PARTIAL" : "COMPLETE";
}

/**
 * Bounded, read-only public website research. This service returns source evidence only;
 * it does not call an AI model, persist jobs or mutate advertising accounts.
 */
export async function researchBusinessWebsite(
  websiteUrl: string | null,
  options: WebsiteResearchOptions = {},
): Promise<WebsiteResearchResult> {
  const now = options.now ?? (() => new Date());
  const userAgent = options.userAgent ?? CRAWLER_TOKEN;
  const emptyRobots: WebsiteResearchResult["robots"] = {
    status: "UNAVAILABLE",
    url: null,
    message: "Website research was not started.",
    sitemapUrls: [],
  };

  if (!websiteUrl?.trim()) {
    return {
      status: "NOT_PROVIDED",
      websiteUrl: null,
      retrievedAt: now().toISOString(),
      robots: emptyRobots,
      pages: [],
      evidenceSources: [],
      limitations: ["No website URL was provided. Collect business details directly from the user instead."],
    };
  }

  const baseUrl = normalizeResearchUrl(websiteUrl);
  const rawFetcher = options.fetcher ?? new SafeWebsiteHttpFetcher();
  const maxDurationMs = Math.max(1_000, Math.min(options.maxDurationMs ?? MAX_RESEARCH_DURATION_MS, MAX_RESEARCH_DURATION_MS));
  const deadlineAt = Date.now() + maxDurationMs;
  const fetcher: WebsiteResearchFetcher = {
    fetch: async (url, fetchOptions) => {
      const remainingMs = deadlineAt - Date.now();
      if (remainingMs <= 0) {
        throw new Error("The website research time budget was exceeded.");
      }
      return rawFetcher.fetch(url, {
        ...fetchOptions,
        timeoutMs: Math.max(1, Math.min(fetchOptions.timeoutMs ?? 7_000, remainingMs)),
      });
    },
  };
  const limitations: string[] = [];
  const robotsResult = await fetchRobots(fetcher, baseUrl, userAgent);
  const robots = {
    status: robotsResult.status,
    url: robotsResult.url,
    message: robotsResult.message,
    sitemapUrls: robotsResult.policy?.sitemapUrls ?? [],
  };

  if (!robotsResult.policy) {
    return {
      status: robotsResult.status === "DISALLOWED" ? "DISALLOWED" : "UNAVAILABLE",
      websiteUrl: baseUrl.toString(),
      retrievedAt: now().toISOString(),
      robots,
      pages: [],
      evidenceSources: [],
      limitations: [robotsResult.message, "The crawler did not bypass robots restrictions or retry through another host."],
    };
  }

  const policy = robotsResult.policy;
  const sitemapDiscovery = await discoverSitemapUrls(fetcher, baseUrl, policy, userAgent, limitations, now);
  const sitemapSources = sitemapDiscovery.sitemapEvidence;
  const maxPages = Math.max(1, Math.min(options.maxPages ?? DEFAULT_MAX_PAGES, MAX_PAGE_COUNT));
  const additionalCandidates = sortResearchCandidates(sitemapDiscovery.pageUrls, baseUrl, maxPages - 1);
  const candidateUrls = [baseUrl.toString(), ...additionalCandidates].slice(0, maxPages);

  const pages: WebsiteResearchPage[] = [];
  const evidenceSources: AiCampaignSetupEvidenceSource[] = [...sitemapSources];
  const discoveredLinks: string[] = [];
  let failedPageCount = 0;

  for (const candidate of candidateUrls) {
    const requestedUrl = normalizeResearchUrl(candidate);
    if (!isPathAllowedByRobots(policy, requestedUrl)) {
      limitations.push(`A page was skipped because robots.txt disallows ${requestedUrl.pathname}.`);
      continue;
    }
    const result = await fetchPage(
      fetcher,
      requestedUrl,
      baseUrl,
      policy,
      now,
      pages.length + 1,
      userAgent,
      requestedUrl.toString() === baseUrl.toString(),
    );
    if (!result) {
      failedPageCount += 1;
      continue;
    }
    pages.push(result.page);
    evidenceSources.push(...result.sources);
    discoveredLinks.push(...result.links);

  }

  if (pages.length < maxPages) {
    const pageLinkCandidates = sortResearchCandidates(discoveredLinks, baseUrl, MAX_PAGE_COUNT);
    for (const candidate of pageLinkCandidates) {
      if (pages.length >= Math.max(1, Math.min(options.maxPages ?? DEFAULT_MAX_PAGES, MAX_PAGE_COUNT))) break;
      if (pages.some((page) => page.url === candidate)) continue;
      const requestedUrl = normalizeResearchUrl(candidate);
      if (!isPathAllowedByRobots(policy, requestedUrl)) continue;
      const result = await fetchPage(fetcher, requestedUrl, baseUrl, policy, now, pages.length + 1, userAgent, false);
      if (!result) {
        failedPageCount += 1;
        continue;
      }
      pages.push(result.page);
      evidenceSources.push(...result.sources);
      discoveredLinks.push(...result.links);
    }
  }

  if (pages.length === 0) {
    limitations.push("No permitted HTML pages could be extracted. Ask the user to provide products, services, audience and value proposition manually.");
  }
  if (failedPageCount > 0) limitations.push(`${failedPageCount} candidate page(s) were unavailable or did not contain readable HTML.`);
  if (candidateUrls.length >= Math.min(options.maxPages ?? DEFAULT_MAX_PAGES, MAX_PAGE_COUNT)) {
    limitations.push("Research was bounded by the configured page limit; the crawler did not attempt to index the full website.");
  }
  if (Date.now() >= deadlineAt) limitations.push("The research time budget was reached; remaining candidate pages were not requested.");
  if (pages.some((page) => page.textExcerpt.length < 80)) {
    limitations.push("At least one fetched page contained very little extractable text; JavaScript-rendered content is not executed.");
  }

  const permittedCandidateCount = candidateUrls.filter((candidate) =>
    isPathAllowedByRobots(policy, normalizeResearchUrl(candidate)),
  ).length;
  const robotsOnlySkips = limitations.every((limitation) => limitation.startsWith("A page was skipped because robots.txt disallows"));
  const finalStatus = pages.length === 0 && permittedCandidateCount === 0
    ? "DISALLOWED"
    : resultStatus(pages.length, failedPageCount > 0 || pages.length >= maxPages || (limitations.length > 0 && !robotsOnlySkips));

  return {
    status: finalStatus,
    websiteUrl: baseUrl.toString(),
    retrievedAt: now().toISOString(),
    robots,
    pages,
    evidenceSources,
    limitations: [...new Set(limitations)],
  };
}
