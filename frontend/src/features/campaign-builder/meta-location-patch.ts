export type MetaLocationKind = "country" | "region" | "city" | "zip";
export type MetaLocationTargetMode = "INCLUDE" | "EXCLUDE";

export interface MetaLocationBuckets {
  countries: string[];
  regionKeys: string[];
  cityKeys: string[];
  zipKeys: string[];
}

export interface MetaCampaignLocationPatchValue {
  source: "CAMPAIGN_INPUT";
  mode: "ADVERTISER_DEFINED";
  included: MetaLocationBuckets;
  excluded: MetaLocationBuckets;
  recommendationOnly: true;
}

export interface MetaCampaignLocationInput {
  includedCountries: string;
  includedRegionKeys: string;
  includedCityKeys: string;
  includedZipKeys: string;
  excludedCountries: string;
  excludedRegionKeys: string;
  excludedCityKeys: string;
  excludedZipKeys: string;
}

export interface MetaLocationMatch {
  kind: MetaLocationKind;
  key: string;
}

export interface MetaCampaignLocationUpdates {
  metaCountries: string;
  metaRegionKeys: string;
  metaCityKeys: string;
  metaZipKeys: string;
  metaExcludedCountries: string;
  metaExcludedRegionKeys: string;
  metaExcludedCityKeys: string;
  metaExcludedZipKeys: string;
}

function splitValues(value: string, uppercase = false): string[] {
  const values = value.split(/[\r\n,]+/).map((item) => item.trim()).filter(Boolean);
  const normalized = uppercase ? values.map((item) => item.toUpperCase()) : values;
  return [...new Set(normalized)];
}

function emptyBuckets(): MetaLocationBuckets {
  return { countries: [], regionKeys: [], cityKeys: [], zipKeys: [] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function validBucket(value: unknown): value is MetaLocationBuckets {
  if (!isRecord(value)) return false;
  const allowed = ["countries", "regionKeys", "cityKeys", "zipKeys"];
  if (Object.keys(value).some((key) => !allowed.includes(key))) return false;
  const validStrings = (items: unknown) => Array.isArray(items)
    && items.length <= 200
    && items.every((item) => typeof item === "string"
      && item.trim().length > 0
      && item.length <= 160
      && !/[\u0000-\u001f]/.test(item));
  return allowed.every((key) => validStrings(value[key]))
    && (value.countries as string[]).every((country) => /^[A-Z]{2}$/.test(country))
    && (value.regionKeys as string[]).every((key) => /^\d+$/.test(key))
    && (value.cityKeys as string[]).every((key) => /^\d+$/.test(key))
    && (value.zipKeys as string[]).every((key) => /^[A-Za-z0-9:_-]+$/.test(key));
}

export function isMetaCampaignLocationPatchValue(value: unknown): value is MetaCampaignLocationPatchValue {
  if (!isRecord(value)) return false;
  if (
    value.source !== "CAMPAIGN_INPUT"
    || value.mode !== "ADVERTISER_DEFINED"
    || value.recommendationOnly !== true
    || !validBucket(value.included)
    || !validBucket(value.excluded)
  ) return false;
  return Object.values(value.included).some((items) => items.length > 0)
    || Object.values(value.excluded).some((items) => items.length > 0);
}

export function buildMetaCampaignLocationPatchValue(
  input: MetaCampaignLocationInput,
): MetaCampaignLocationPatchValue | null {
  const included: MetaLocationBuckets = {
    countries: splitValues(input.includedCountries, true),
    regionKeys: splitValues(input.includedRegionKeys),
    cityKeys: splitValues(input.includedCityKeys),
    zipKeys: splitValues(input.includedZipKeys),
  };
  const excluded: MetaLocationBuckets = {
    countries: splitValues(input.excludedCountries, true),
    regionKeys: splitValues(input.excludedRegionKeys),
    cityKeys: splitValues(input.excludedCityKeys),
    zipKeys: splitValues(input.excludedZipKeys),
  };
  const value: MetaCampaignLocationPatchValue = {
    source: "CAMPAIGN_INPUT",
    mode: "ADVERTISER_DEFINED",
    included,
    excluded,
    recommendationOnly: true,
  };
  return isMetaCampaignLocationPatchValue(value) ? value : null;
}

export function mergeMetaCampaignLocationMatches(
  current: MetaCampaignLocationPatchValue | null,
  matches: readonly MetaLocationMatch[],
  targetMode: MetaLocationTargetMode,
): MetaCampaignLocationPatchValue | null {
  const next: MetaCampaignLocationPatchValue = current
    ? {
        ...current,
        included: {
          countries: [...current.included.countries],
          regionKeys: [...current.included.regionKeys],
          cityKeys: [...current.included.cityKeys],
          zipKeys: [...current.included.zipKeys],
        },
        excluded: {
          countries: [...current.excluded.countries],
          regionKeys: [...current.excluded.regionKeys],
          cityKeys: [...current.excluded.cityKeys],
          zipKeys: [...current.excluded.zipKeys],
        },
      }
    : {
        source: "CAMPAIGN_INPUT",
        mode: "ADVERTISER_DEFINED",
        included: emptyBuckets(),
        excluded: emptyBuckets(),
        recommendationOnly: true,
      };

  const destination = targetMode === "INCLUDE" ? next.included : next.excluded;
  for (const match of matches) {
    const key = match.key.trim();
    if (!key || key.length > 160 || /[\u0000-\u001f]/.test(key)) continue;
    if (match.kind === "country") {
      const countryCode = key.toUpperCase();
      if (!/^[A-Z]{2}$/.test(countryCode)) continue;
      if (!destination.countries.includes(countryCode)) destination.countries.push(countryCode);
    } else if (match.kind === "region" || match.kind === "city") {
      if (!/^\d+$/.test(key)) continue;
      const bucket = match.kind === "region" ? destination.regionKeys : destination.cityKeys;
      if (!bucket.includes(key)) bucket.push(key);
    } else {
      if (!/^[A-Za-z0-9:_-]+$/.test(key)) continue;
      if (!destination.zipKeys.includes(key)) destination.zipKeys.push(key);
    }
  }

  return isMetaCampaignLocationPatchValue(next) ? next : null;
}

export function applyMetaCampaignLocationPatchValue(
  value: unknown,
): MetaCampaignLocationUpdates | null {
  if (value === null) {
    return {
      metaCountries: "",
      metaRegionKeys: "",
      metaCityKeys: "",
      metaZipKeys: "",
      metaExcludedCountries: "",
      metaExcludedRegionKeys: "",
      metaExcludedCityKeys: "",
      metaExcludedZipKeys: "",
    };
  }
  if (!isMetaCampaignLocationPatchValue(value)) return null;
  return {
    metaCountries: value.included.countries.join(", "),
    metaRegionKeys: value.included.regionKeys.join("\n"),
    metaCityKeys: value.included.cityKeys.join("\n"),
    metaZipKeys: value.included.zipKeys.join("\n"),
    metaExcludedCountries: value.excluded.countries.join(", "),
    metaExcludedRegionKeys: value.excluded.regionKeys.join("\n"),
    metaExcludedCityKeys: value.excluded.cityKeys.join("\n"),
    metaExcludedZipKeys: value.excluded.zipKeys.join("\n"),
  };
}
