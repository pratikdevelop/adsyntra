export interface GoogleProximityLocationPrefill {
  countryCode: string | null;
  cityName: string | null;
  provinceName: string | null;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Uses only the account lookup's structured City type and ISO country code.
 * The result is a draft hint for the optional proximity form, not an applied target.
 */
export function resolveGoogleProximityLocationPrefill(
  options: readonly unknown[],
): GoogleProximityLocationPrefill {
  const cities = options.flatMap((value) => {
    const option = record(value);
    if (!option) return [];
    const targetType = stringValue(option.targetType ?? option.target_type ?? option.type).toLocaleLowerCase();
    if (targetType !== "city") return [];
    const countryCode = stringValue(option.countryCode ?? option.country_code).toUpperCase();
    if (!/^[A-Z]{2}$/.test(countryCode)) return [];
    const canonicalName = stringValue(
      option.canonicalName ?? option.canonical_name ??
      option.descriptiveName ?? option.descriptive_name ?? option.name,
    );
    const parts = canonicalName.split(",").map((part) => part.trim()).filter(Boolean);
    const cityName = stringValue(option.name) || parts[0] || "";
    const provinceName = parts.length >= 3 ? parts.slice(1, -1).join(", ") : "";
    return [{ countryCode, cityName, provinceName }];
  });

  const countryCodes = [...new Set(cities.map((city) => city.countryCode))];
  const countryCode = countryCodes.length === 1 ? countryCodes[0] : null;
  const cityIdentities = new Map(
    cities.filter((city) => city.cityName).map((city) => [city.cityName.toLocaleLowerCase(), city]),
  );
  const singleCity = countryCode && cityIdentities.size === 1
    ? [...cityIdentities.values()][0]
    : null;

  return {
    countryCode,
    cityName: singleCity?.cityName || null,
    provinceName: singleCity?.provinceName || null,
  };
}
