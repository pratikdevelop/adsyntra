import * as http from "node:http";
import * as https from "node:https";
import type { SafeFetchOptions, SafeFetchResponse, WebsiteResearchFetcher } from "./website-research.types.js";
import { isSameResearchHost, normalizeResearchUrl, resolvePublicIpv4, UnsafeWebsiteUrlError } from "./safe-url.js";

export class WebsiteFetchError extends Error {
  readonly code: string;
  readonly statusCode: number | null;

  constructor(message: string, code: string, statusCode: number | null = null) {
    super(message);
    this.name = "WebsiteFetchError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_REDIRECTS = 3;
const DEFAULT_USER_AGENT = "AdSyntraResearchBot/1.0";
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function headersToRecord(headers: http.IncomingHttpHeaders): Record<string, string | undefined> {
  const result: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(headers)) {
    result[key.toLowerCase()] = Array.isArray(value) ? value.join(", ") : value;
  }
  return result;
}

async function requestPinned(
  url: URL,
  pinnedIpv4: string,
  options: SafeFetchOptions,
): Promise<SafeFetchResponse> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const requestPath = `${url.pathname || "/"}${url.search}`;
  const headers = {
    accept: options.accept ?? "text/html,application/xhtml+xml,text/plain,application/xml;q=0.9,*/*;q=0.1",
    "accept-encoding": "identity",
    "user-agent": options.userAgent ?? DEFAULT_USER_AGENT,
    host: url.host,
    connection: "close",
  };

  return await new Promise<SafeFetchResponse>((resolve, reject) => {
    let settled = false;
    let absoluteTimer: NodeJS.Timeout | undefined;
    const clearAbsoluteTimer = (): void => {
      if (absoluteTimer) clearTimeout(absoluteTimer);
    };
    const finishReject = (error: Error): void => {
      if (settled) return;
      settled = true;
      clearAbsoluteTimer();
      reject(error);
    };

    const requestOptions: http.RequestOptions = {
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port ? Number(url.port) : (url.protocol === "https:" ? 443 : 80),
      path: requestPath,
      method: "GET",
      headers,
      agent: false,
      lookup: (_hostname, lookupOptions, callback) => {
        if (typeof lookupOptions === "object" && lookupOptions.all) {
          callback(null, [{ address: pinnedIpv4, family: 4 }]);
          return;
        }
        callback(null, pinnedIpv4, 4);
      },
    };

    const request = url.protocol === "https:"
      ? https.request({ ...requestOptions, servername: url.hostname, rejectUnauthorized: true }, (response) => onResponse(response))
      : http.request(requestOptions, (response) => onResponse(response));

    function onResponse(response: http.IncomingMessage): void {
      const responseHeaders = headersToRecord(response.headers);
      const contentLength = Number(responseHeaders["content-length"] ?? 0);
      if (Number.isFinite(contentLength) && contentLength > options.maxBytes) {
        response.destroy();
        request.destroy();
        finishReject(new WebsiteFetchError("Website response exceeded the configured size limit.", "RESPONSE_TOO_LARGE", response.statusCode ?? null));
        return;
      }
      const contentEncoding = (responseHeaders["content-encoding"] ?? "identity").toLowerCase();
      if (contentEncoding && contentEncoding !== "identity") {
        response.destroy();
        request.destroy();
        finishReject(new WebsiteFetchError("Compressed website responses are not supported by the safe research fetcher.", "UNSUPPORTED_CONTENT_ENCODING", response.statusCode ?? null));
        return;
      }

      const chunks: Buffer[] = [];
      let receivedBytes = 0;
      response.on("data", (chunk: Buffer | string) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        receivedBytes += buffer.byteLength;
        if (receivedBytes > options.maxBytes) {
          response.destroy();
          request.destroy();
          finishReject(new WebsiteFetchError("Website response exceeded the configured size limit.", "RESPONSE_TOO_LARGE", response.statusCode ?? null));
          return;
        }
        chunks.push(buffer);
      });
      response.on("end", () => {
        if (settled) return;
        settled = true;
        clearAbsoluteTimer();
        resolve({
          statusCode: response.statusCode ?? 0,
          headers: responseHeaders,
          body: Buffer.concat(chunks),
          finalUrl: url.toString(),
        });
      });
      response.on("error", (error) => finishReject(new WebsiteFetchError(error.message, "RESPONSE_STREAM_ERROR", response.statusCode ?? null)));
    }

    absoluteTimer = setTimeout(() => {
      request.destroy(new WebsiteFetchError("Website request exceeded its total time limit.", "REQUEST_DEADLINE"));
    }, timeoutMs);
    absoluteTimer.unref?.();
    request.setTimeout(timeoutMs, () => {
      request.destroy(new WebsiteFetchError("Website request timed out.", "REQUEST_TIMEOUT"));
    });
    request.on("error", (error) => {
      if (error instanceof WebsiteFetchError) finishReject(error);
      else finishReject(new WebsiteFetchError(error.message, "NETWORK_ERROR"));
    });
    request.end();
  });
}

export class SafeWebsiteHttpFetcher implements WebsiteResearchFetcher {
  async fetch(inputUrl: string, options: SafeFetchOptions): Promise<SafeFetchResponse> {
    if (!Number.isInteger(options.maxBytes) || options.maxBytes < 1 || options.maxBytes > 2_000_000) {
      throw new WebsiteFetchError("The response size limit is outside the allowed range.", "INVALID_SIZE_LIMIT");
    }

    const maxRedirects = Math.max(0, Math.min(options.maxRedirects ?? DEFAULT_MAX_REDIRECTS, DEFAULT_MAX_REDIRECTS));
    let currentUrl = normalizeResearchUrl(inputUrl);
    const originalUrl = currentUrl;

    for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount += 1) {
      let pinnedIpv4: string;
      try {
        pinnedIpv4 = await resolvePublicIpv4(currentUrl.hostname, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      } catch (error) {
        if (error instanceof UnsafeWebsiteUrlError) {
          throw new WebsiteFetchError(error.message, error.code);
        }
        throw new WebsiteFetchError("The website domain could not be safely resolved.", "DNS_LOOKUP_FAILED");
      }

      const response = await requestPinned(currentUrl, pinnedIpv4, options);
      if (!REDIRECT_STATUSES.has(response.statusCode)) return response;

      const location = response.headers.location;
      if (!location) {
        throw new WebsiteFetchError("The website returned a redirect without a Location header.", "REDIRECT_WITHOUT_LOCATION", response.statusCode);
      }
      if (redirectCount === maxRedirects) {
        throw new WebsiteFetchError("The website exceeded the redirect limit.", "TOO_MANY_REDIRECTS", response.statusCode);
      }

      let nextUrl: URL;
      try {
        nextUrl = normalizeResearchUrl(new URL(location, currentUrl));
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unsafe redirect target.";
        throw new WebsiteFetchError(message, "UNSAFE_REDIRECT", response.statusCode);
      }
      if (!isSameResearchHost(originalUrl, nextUrl)) {
        throw new WebsiteFetchError("The website redirected to a different domain. Cross-domain redirects are not followed.", "CROSS_DOMAIN_REDIRECT", response.statusCode);
      }
      if (originalUrl.protocol === "https:" && nextUrl.protocol !== "https:") {
        throw new WebsiteFetchError("HTTPS-to-HTTP redirects are not followed.", "HTTPS_DOWNGRADE_REDIRECT", response.statusCode);
      }
      if (options.isRedirectAllowed && !options.isRedirectAllowed(nextUrl)) {
        throw new WebsiteFetchError("The redirect target is excluded by the website's robots.txt policy.", "ROBOTS_DISALLOWED_REDIRECT", response.statusCode);
      }
      currentUrl = nextUrl;
    }

    throw new WebsiteFetchError("The website redirect chain could not be completed.", "REDIRECT_FAILED");
  }
}
