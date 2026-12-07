export type AdsProvider = "googleAds" | "metaAds";

/**
 * Normalize provider account IDs before comparing a request with the user's
 * stored selected account. Google customer IDs may be raw or use their
 * documented 3-3-4 display grouping; Meta IDs may include the act_ prefix.
 */
function normalizeProviderAccountId(
  provider: AdsProvider,
  value: string,
): string {
  const trimmed = value.trim();

  if (provider === "googleAds") {
    const withoutPrefix = trimmed.replace(/^customers\//i, "");
    return /^\d{3}-\d{3}-\d{4}$/.test(withoutPrefix)
      ? withoutPrefix.replace(/-/g, "")
      : withoutPrefix;
  }

  return trimmed.replace(/^act_/i, "");
}

/**
 * Returns true only when both values identify the same well-formed provider
 * account. Empty, malformed, or non-numeric account identifiers fail closed.
 */
export function isSameProviderAccountId(
  provider: AdsProvider,
  requestedAccountId: string,
  selectedAccountId: string,
): boolean {
  const requested = normalizeProviderAccountId(provider, requestedAccountId);
  const selected = normalizeProviderAccountId(provider, selectedAccountId);
  const validId = provider === "googleAds" ? /^\d{10}$/ : /^\d+$/;

  return validId.test(requested) && validId.test(selected) && requested === selected;
}
