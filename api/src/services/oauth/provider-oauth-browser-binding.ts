import { createHash, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";

type BrowserBoundOAuthProvider = "googleAds" | "metaAds" | "googleAdsPlatform";

const COOKIE_TTL_MS = 10 * 60 * 1000;

const CALLBACK_PATHS: Record<BrowserBoundOAuthProvider, string> = {
  googleAds: "/api/auth/google/callback",
  metaAds: "/api/auth/meta/callback",
  googleAdsPlatform: "/api/auth/google/platform/callback",
};

function cookieName(provider: BrowserBoundOAuthProvider, state: string): string {
  const digest = createHash("sha256")
    .update(provider)
    .update(":")
    .update(state)
    .digest("hex")
    .slice(0, 24);

  return `adsyntra_oauth_binding_${provider}_${digest}`;
}

function cookieOptions(
  provider: BrowserBoundOAuthProvider,
  includeMaxAge: boolean,
) {
  const production = process.env.NODE_ENV === "production";

  return {
    httpOnly: true,
    secure: production,
    sameSite: production ? ("none" as const) : ("lax" as const),
    path: CALLBACK_PATHS[provider],
    ...(includeMaxAge ? { maxAge: COOKIE_TTL_MS } : {}),
  };
}

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;

  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;

    const rawValue = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Binds a server-created OAuth state to the browser that initiated the flow.
 * The cookie name is derived from the unique state so concurrent tabs do not
 * overwrite each other's browser binding. The callback path scopes the cookie
 * to the exact provider callback and the cookie is HttpOnly.
 */
export function setProviderOAuthBrowserBindingCookie(
  res: Response,
  provider: BrowserBoundOAuthProvider,
  state: string,
): void {
  res.cookie(
    cookieName(provider, state),
    state,
    cookieOptions(provider, true),
  );
}

/**
 * Verify and consume the initiating browser's cookie before consuming the
 * persistent one-time OAuth state. This prevents a callback opened in another
 * browser from attaching the initiator's provider grant to their AdSyntra user.
 */
export function consumeProviderOAuthBrowserBindingCookie(
  req: Request,
  res: Response,
  provider: BrowserBoundOAuthProvider,
  state: string,
): boolean {
  const name = cookieName(provider, state);
  const cookieValue = readCookie(req, name);

  res.clearCookie(name, cookieOptions(provider, false));

  if (!cookieValue) return false;

  const expected = Buffer.from(state);
  const actual = Buffer.from(cookieValue);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
