export interface BusinessProfileLocationSuggestion {
  cityName: string;
  provinceName: string;
  postalCode: string;
  countryCode: string;
  label: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Resolve only the Business Profile's postal address into a human-reviewable
 * city/state/country suggestion. Service areas and preferred target locations
 * are deliberately not promoted into address-radius suggestions.
 */
export function resolveBusinessProfileLocationSuggestion(
  profile: unknown,
): BusinessProfileLocationSuggestion | null {
  const business = asRecord(profile);
  const address = asRecord(business?.address);
  if (!business || !address) return null;

  const cityName = clean(address.locality);
  if (!cityName) return null;

  const provinceName = clean(address.administrativeArea);
  const postalCode = clean(address.postalCode);
  const rawCountryCode = clean(address.countryCode) || clean(business.countryCode);
  const countryCode = /^[A-Za-z]{2}$/.test(rawCountryCode) ? rawCountryCode.toUpperCase() : "";
  const label = [cityName, provinceName, countryCode].filter(Boolean).join(", ");

  return { cityName, provinceName, postalCode, countryCode, label };
}
