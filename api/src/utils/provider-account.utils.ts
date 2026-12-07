export type AdsProvider = "googleAds" | "metaAds";

/**
 * Normalize provider account IDs before comparing a request with the user's
 * stored selected account. IDs must remain numeric after provider prefixes
 * and Google customer-ID separators are removed.
 */
function normalizeProviderAccountId(
  provider: AdsProvider,
  value: string,
): string {
  const trimmed = value.trim();

  if (provider === "googleAds") {
    return trimmed
      .replace(/^customers\//i, "")
      .replace(/-/g, "");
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

  return (
    /^\d+$/.test(requested) &&
    /^\d+$/.test(selected) &&
    requested === selected
  );
}
