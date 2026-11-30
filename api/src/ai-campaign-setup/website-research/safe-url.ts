import { isIP } from "node:net";
import { domainToASCII } from "node:url";
import { lookup } from "node:dns/promises";

export class UnsafeWebsiteUrlError extends Error {
  readonly code: string;

  constructor(message: string, code = "UNSAFE_WEBSITE_URL") {
    super(message);
    this.name = "UnsafeWebsiteUrlError";
    this.code = code;
  }
}

function ipv4ToNumber(address: string): number {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    throw new UnsafeWebsiteUrlError("The website hostname resolved to an invalid IPv4 address.", "DNS_INVALID_ADDRESS");
  }
  return (((parts[0] ?? 0) << 24) | ((parts[1] ?? 0) << 16) | ((parts[2] ?? 0) << 8) | (parts[3] ?? 0)) >>> 0;
}

function matchesCidr(address: number, network: string, prefix: number): boolean {
  const networkNumber = ipv4ToNumber(network);
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (address & mask) === (networkNumber & mask);
}

const NON_PUBLIC_IPV4_CIDRS: ReadonlyArray<readonly [string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

export function isPublicRoutableIpv4(address: string): boolean {
  if (isIP(address) !== 4) return false;
  const numeric = ipv4ToNumber(address);
  return !NON_PUBLIC_IPV4_CIDRS.some(([network, prefix]) => matchesCidr(numeric, network, prefix));
}

function validateHostname(hostnameInput: string): string {
  const hostname = hostnameInput.toLowerCase().replace(/\.$/, "");
  if (!hostname || hostname.length > 253) {
    throw new UnsafeWebsiteUrlError("Enter a valid public website hostname.");
  }
  if (isIP(hostname) !== 0) {
    throw new UnsafeWebsiteUrlError("IP-literal website URLs are not supported. Enter the public domain name instead.");
  }
  const asciiHostname = domainToASCII(hostname);
  if (!asciiHostname || asciiHostname.length > 253 || !asciiHostname.includes(".")) {
    throw new UnsafeWebsiteUrlError("Enter a fully qualified public website domain.");
  }
  if (
    asciiHostname === "localhost" ||
    [".localhost", ".local", ".localdomain", ".internal", ".home", ".lan", ".home.arpa", ".onion", ".test", ".invalid", ".example"].some((suffix) => asciiHostname.endsWith(suffix))
  ) {
    throw new UnsafeWebsiteUrlError("Local, private and non-public website domains cannot be researched.");
  }
  return asciiHostname;
}

export function normalizeResearchUrl(input: string | URL): URL {
  let url: URL;
  try {
    url = input instanceof URL ? new URL(input.toString()) : new URL(input.trim());
  } catch {
    throw new UnsafeWebsiteUrlError("Enter a complete website URL, such as https://yourbusiness.com.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeWebsiteUrlError("Only HTTP and HTTPS websites can be researched.");
  }
  if (url.username || url.password) {
    throw new UnsafeWebsiteUrlError("Website URLs must not contain embedded usernames or passwords.");
  }
  if (url.port && !["80", "443"].includes(url.port)) {
    throw new UnsafeWebsiteUrlError("Websites using custom ports cannot be researched.");
  }
  if ((url.protocol === "https:" && url.port === "80") || (url.protocol === "http:" && url.port === "443")) {
    throw new UnsafeWebsiteUrlError("The website URL uses a port that does not match its protocol.");
  }

  url.hostname = validateHostname(url.hostname);
  url.hash = "";
  return url;
}

export function isSameResearchHost(left: URL, right: URL): boolean {
  const normalize = (hostname: string): string => hostname.toLowerCase().replace(/^www\./, "");
  return normalize(left.hostname) === normalize(right.hostname);
}

/**
 * Resolve every A record and reject the hostname if any answer is not public.
 * The selected address is then pinned into the socket lookup callback.
 */
export async function resolvePublicIpv4(hostname: string, timeoutMs = 4_000): Promise<string> {
  const normalizedHostname = validateHostname(hostname);
  const lookupPromise = lookup(normalizedHostname, { all: true, family: 4, verbatim: true });
  let timeout: NodeJS.Timeout | undefined;
  try {
    const addresses = await Promise.race([
      lookupPromise,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new UnsafeWebsiteUrlError("Website DNS lookup timed out.", "DNS_TIMEOUT")), timeoutMs);
        timeout.unref?.();
      }),
    ]);

    if (!addresses.length) {
      throw new UnsafeWebsiteUrlError("The website domain did not resolve to a public IPv4 address.", "DNS_NO_PUBLIC_IPV4");
    }

    const nonPublic = addresses.find((entry) => !isPublicRoutableIpv4(entry.address));
    if (nonPublic) {
      throw new UnsafeWebsiteUrlError("The website domain resolves to a private or reserved network address.", "DNS_NON_PUBLIC_ADDRESS");
    }

    return addresses[0]?.address ?? (() => { throw new UnsafeWebsiteUrlError("The website domain did not resolve to a public IPv4 address.", "DNS_NO_PUBLIC_IPV4"); })();
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
