import type { AiCampaignSetupEvidenceSource } from "../ai-campaign-setup.types.js";

export type WebsiteResearchStatus =
  | "NOT_PROVIDED"
  | "COMPLETE"
  | "PARTIAL"
  | "UNAVAILABLE"
  | "DISALLOWED";

export type RobotsAccessStatus =
  | "ALLOWED"
  | "DISALLOWED"
  | "NOT_FOUND"
  | "UNAVAILABLE";

export type WebsitePageKind =
  | "WEBSITE_HOME"
  | "WEBSITE_ABOUT"
  | "WEBSITE_PRODUCT"
  | "WEBSITE_SERVICE"
  | "WEBSITE_PRICING"
  | "WEBSITE_FAQ"
  | "WEBSITE_CONTACT"
  | "OTHER";

export interface ExtractedStructuredItem {
  type: string;
  name: string | null;
  description: string | null;
  url: string | null;
  price: string | null;
  currency: string | null;
  brand: string | null;
  category: string | null;
  imageUrls?: string[];
}

export interface WebsiteImageCandidate {
  url: string;
  alt: string | null;
  source: "OPEN_GRAPH" | "IMAGE" | "STRUCTURED_DATA";
}

export interface WebsiteResearchPage {
  evidenceId: string;
  kind: WebsitePageKind;
  url: string;
  retrievedAt: string;
  title: string | null;
  description: string | null;
  headings: string[];
  textExcerpt: string;
  structuredItems: ExtractedStructuredItem[];
  images?: WebsiteImageCandidate[];
  brandColors?: string[];
}

export interface WebsiteResearchResult {
  status: WebsiteResearchStatus;
  websiteUrl: string | null;
  retrievedAt: string;
  robots: {
    status: RobotsAccessStatus;
    url: string | null;
    message: string;
    sitemapUrls: string[];
  };
  pages: WebsiteResearchPage[];
  evidenceSources: AiCampaignSetupEvidenceSource[];
  limitations: string[];
}

export interface SafeFetchOptions {
  maxBytes: number;
  timeoutMs?: number;
  maxRedirects?: number;
  accept?: string;
  userAgent?: string;
  /** Optional policy applied before following every redirect target. */
  isRedirectAllowed?: (url: URL) => boolean;
}

export interface SafeFetchResponse {
  statusCode: number;
  headers: Record<string, string | undefined>;
  body: Buffer;
  finalUrl: string;
}

export interface WebsiteResearchFetcher {
  fetch(url: string, options: SafeFetchOptions): Promise<SafeFetchResponse>;
}

export interface WebsiteResearchOptions {
  fetcher?: WebsiteResearchFetcher;
  now?: () => Date;
  maxPages?: number;
  maxDurationMs?: number;
  userAgent?: string;
}
