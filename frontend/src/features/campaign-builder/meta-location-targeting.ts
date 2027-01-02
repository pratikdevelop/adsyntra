export type MetaCityDistanceUnit = "kilometer" | "mile";

export interface MetaCityRadiusBounds {
  min: number;
  max: number;
  unitLabel: "km" | "miles";
}

export function getMetaCityRadiusBounds(unit: MetaCityDistanceUnit): MetaCityRadiusBounds {
  return unit === "mile"
    ? { min: 10, max: 50, unitLabel: "miles" }
    : { min: 17, max: 80, unitLabel: "km" };
}

export function getMetaCityRadiusError(
  radius: string | number,
  unit: unknown,
  label = "City radius",
): string | null {
  if (unit !== "kilometer" && unit !== "mile") {
    return label + " must use kilometers or miles.";
  }
  const bounds = getMetaCityRadiusBounds(unit);
  const numericRadius = typeof radius === "string" && !radius.trim() ? Number.NaN : Number(radius);
  if (!Number.isFinite(numericRadius) || numericRadius < bounds.min || numericRadius > bounds.max) {
    return label + " must be between " + bounds.min + " and " + bounds.max + " " + bounds.unitLabel +
      " (Meta city targeting supports 17–80 km or 10–50 miles).";
  }
  return null;
}

export function convertMetaCityRadiusUnit(
  radius: string,
  from: MetaCityDistanceUnit,
  to: MetaCityDistanceUnit,
): string {
  if (from === to || !radius.trim()) return radius;
  const numericRadius = Number(radius);
  if (!Number.isFinite(numericRadius)) return radius;
  const converted = from === "kilometer" ? numericRadius / 1.609344 : numericRadius * 1.609344;
  return String(Math.round(converted * 10) / 10);
}

export interface MetaGeoLocationInput {
  countries: string;
  regionKeys: string | readonly string[];
  cityKeys: string | readonly string[];
  zipKeys: string | readonly string[];
  cityRadius: string;
  cityDistanceUnit: MetaCityDistanceUnit;
  /** Country codes returned by Meta's location search for the selected child locations. */
  countryContexts?: readonly { countryCode: string; countryName?: string; locationKeys?: readonly string[] }[];
}

const PLACEHOLDER_META_GEO_KEYS = new Set([
  "123456789012345",
  "123456789",
  "987654321",
  "600000000000001",
  "600000000000002",
  "600000000000003",
]);

export function splitMetaLocationValues(value: string | readonly string[]): string[] {
  const values = typeof value === "string"
    ? value.split(/[\r\n,]+/)
    : value.flatMap((item) => String(item).split(/[\r\n,]+/));
  return [...new Set(values.map((item) => item.trim()).filter(Boolean))];
}

export function normalizeMetaCountryCodes(value: string): string[] {
  return [...new Set(splitMetaLocationValues(value).map((item) => item.toUpperCase()))];
}

export function isRealMetaGeoResourceKey(value: string): boolean {
  const key = value.trim();
  return /^\d+$/.test(key) && !PLACEHOLDER_META_GEO_KEYS.has(key);
}

export function isValidMetaZipLocationKey(value: string): boolean {
  const key = value.trim();
  return key.length > 0 && key.length <= 100 && /^[A-Za-z0-9:_-]+$/.test(key);
}

function getActiveCountryContexts(input: MetaGeoLocationInput) {
  const selectedChildKeys = new Set([
    ...splitMetaLocationValues(input.regionKeys).map((key) => `region:${key}`),
    ...splitMetaLocationValues(input.cityKeys).map((key) => `city:${key}`),
    ...splitMetaLocationValues(input.zipKeys).map((key) => `zip:${key}`),
  ]);
  return (input.countryContexts ?? []).filter((context) => {
    // Older saved context without location references is retained for backwards
    // compatibility. New lookup results are scoped to the selected provider keys.
    if (!context.locationKeys?.length) return true;
    return context.locationKeys.some((key) => selectedChildKeys.has(key));
  });
}

function getGeoBucketError(input: MetaGeoLocationInput, label: string): string | null {
  const countries = splitMetaLocationValues(input.countries);
  const invalidCountries = countries.filter((country) => !/^[A-Za-z]{2}$/.test(country));
  if (invalidCountries.length) {
    return `${label}: choose countries from Meta location search; country values must be two-letter codes such as IN or US.`;
  }

  const regionKeys = splitMetaLocationValues(input.regionKeys);
  const cityKeys = splitMetaLocationValues(input.cityKeys);
  const zipKeys = splitMetaLocationValues(input.zipKeys);
  if (regionKeys.some((key) => !isRealMetaGeoResourceKey(key))) {
    return `${label}: one or more region selections are not valid Meta provider keys. Search and select a region result instead of entering a name.`;
  }
  if (cityKeys.some((key) => !isRealMetaGeoResourceKey(key))) {
    return `${label}: one or more city selections are not valid Meta provider keys. Search and select a city result instead of entering a name.`;
  }
  if (zipKeys.some((key) => !isValidMetaZipLocationKey(key))) {
    return `${label}: one or more ZIP / postal selections are not valid Meta provider keys. Search and select a postal result instead of entering free-form text.`;
  }

  if (cityKeys.length) {
    const radiusError = getMetaCityRadiusError(input.cityRadius, input.cityDistanceUnit, "City radius");
    if (radiusError) return label + ": " + radiusError;
  }

  const selectedCountryCodes = new Set(countries.map((country) => country.toUpperCase()));
  const granularLocationCount = regionKeys.length + cityKeys.length + zipKeys.length;
  const overlappingCountries = getActiveCountryContexts(input)
    .map((context) => ({
      code: String(context.countryCode ?? "").trim().toUpperCase(),
      name: String(context.countryName ?? context.countryCode ?? "").trim(),
    }))
    .filter((context) => /^[A-Z]{2}$/.test(context.code) && selectedCountryCodes.has(context.code));
  if (granularLocationCount > 0 && overlappingCountries.length > 0) {
    const countryLabels = [...new Map(overlappingCountries.map((item) => [item.code, item.name || item.code])).values()];
    return `${label}: country-wide targeting (${countryLabels.join(", ")}) overlaps with one or more selected regions, cities or postal locations in the same country. Meta rejects overlapping geo targets. Keep the country-wide target or the narrower locations, not both.`;
  }
  return null;
}

export function getMetaLocationTargetingError(
  included: MetaGeoLocationInput,
  excluded: MetaGeoLocationInput,
  requireIncludedCountry = false,
): string | null {
  const includedError = getGeoBucketError(included, "Included locations");
  if (includedError) return includedError;

  const excludedError = getGeoBucketError(excluded, "Excluded locations");
  if (excludedError) return excludedError;

  const includedCount =
    splitMetaLocationValues(included.countries).length +
    splitMetaLocationValues(included.regionKeys).length +
    splitMetaLocationValues(included.cityKeys).length +
    splitMetaLocationValues(included.zipKeys).length;
  if (!includedCount) {
    return "Add at least one included Meta location using the location search. Excluded locations alone are not enough.";
  }

  if (requireIncludedCountry && !splitMetaLocationValues(included.countries).length) {
    return "Meta Special Ad Category campaigns require at least one included country code. Add the country or countries where the ad will run (for example, IN or US).";
  }
  return null;
}

export function buildMetaGeoLocationPayload(input: MetaGeoLocationInput): Record<string, unknown> {
  const validationError = getGeoBucketError(input, "Meta locations");
  if (validationError) throw new Error(validationError);

  const normalized: Record<string, unknown> = {};
  const countries = normalizeMetaCountryCodes(input.countries);
  const regions = splitMetaLocationValues(input.regionKeys);
  const cities = splitMetaLocationValues(input.cityKeys);
  const zips = splitMetaLocationValues(input.zipKeys);

  if (countries.length) normalized.countries = countries;
  if (regions.length) normalized.regions = regions.map((key) => ({ key }));
  if (cities.length) {
    normalized.cities = cities.map((key) => ({
      key,
      radius: Number(input.cityRadius),
      distance_unit: input.cityDistanceUnit,
    }));
  }
  if (zips.length) normalized.zips = zips.map((key) => ({ key: key.toUpperCase() }));
  const countryContexts = [...new Map(
    getActiveCountryContexts(input)
      .filter((context) => /^[A-Z]{2}$/.test(String(context.countryCode ?? "").trim().toUpperCase()))
      .map((context) => [
        String(context.countryCode).trim().toUpperCase(),
        {
          countryCode: String(context.countryCode).trim().toUpperCase(),
          countryName: String(context.countryName ?? context.countryCode).trim(),
          ...(context.locationKeys?.length ? { locationKeys: [...context.locationKeys] } : {}),
        },
      ]),
  ).values()];
  if (countryContexts.length) normalized._adSyntraCountryContexts = countryContexts;
  return normalized;
}
