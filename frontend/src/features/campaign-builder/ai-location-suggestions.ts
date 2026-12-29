function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/**
 * Read only the canonical AI blueprint's included target locations.
 * Business Profile service areas/address are deliberately not considered here.
 */
export function resolveAiBlueprintLocationSuggestions(targeting: unknown): string[] {
  const targetingRecord = asRecord(targeting);
  const includedLocations = Array.isArray(targetingRecord?.includedLocations)
    ? targetingRecord.includedLocations
    : [];
  const suggestions = includedLocations.flatMap((entry) => {
    const location = asRecord(entry);
    const name = typeof location?.name === "string" ? location.name.trim() : "";
    if (!name) return [];
    const countryCode = typeof location?.countryCode === "string"
      ? location.countryCode.trim().toUpperCase()
      : "";
    return [countryCode ? `${name}, ${countryCode}` : name];
  });

  const seen = new Set<string>();
  return suggestions.filter((suggestion) => {
    const key = suggestion.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
