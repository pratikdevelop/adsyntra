export interface MetaLocationCountryContext {
  countryCode: string;
  countryName: string;
  /** Verified provider-key references that produced this country context. */
  locationKeys?: string[];
}

export interface MetaLocationCountryMatch {
  kind: string;
  option: unknown;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Extracts country context supplied by Meta's own city/region/ZIP lookup.
 * This is display-only: it must not silently turn a city into country-wide targeting.
 */
export function resolveMetaLocationCountryContexts(
  matches: readonly MetaLocationCountryMatch[],
): MetaLocationCountryContext[] {
  const byCode = new Map<string, MetaLocationCountryContext>();
  for (const match of matches) {
    if (match.kind === "country") continue;
    const option = record(match.option);
    if (!option) continue;
    const rawCode = text(option.country_code ?? option.countryCode).toUpperCase();
    if (!/^[A-Z]{2}$/.test(rawCode)) continue;
    const countryName = text(option.country_name ?? option.countryName) || rawCode;
    const locationKey = text(option.key ?? option.id);
    const scopedKey = locationKey ? `${match.kind}:${locationKey}` : "";
    const existing = byCode.get(rawCode);
    if (!existing) {
      byCode.set(rawCode, {
        countryCode: rawCode,
        countryName,
        ...(scopedKey ? { locationKeys: [scopedKey] } : {}),
      });
    } else if (scopedKey && !existing.locationKeys?.includes(scopedKey)) {
      existing.locationKeys = [...(existing.locationKeys ?? []), scopedKey];
    }
  }
  return [...byCode.values()];
}

export function mergeMetaLocationCountryContexts(
  current: readonly MetaLocationCountryContext[],
  additions: readonly MetaLocationCountryContext[],
): MetaLocationCountryContext[] {
  const merged = new Map<string, MetaLocationCountryContext>();
  for (const item of [...current, ...additions]) {
    const code = String(item.countryCode ?? "").trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) continue;
    const existing = merged.get(code);
    const locationKeys = [...new Set([
      ...(existing?.locationKeys ?? []),
      ...(item.locationKeys ?? []),
    ])];
    merged.set(code, {
      countryCode: code,
      countryName: existing?.countryName || item.countryName || code,
      ...(locationKeys.length ? { locationKeys } : {}),
    });
  }
  return [...merged.values()];
}
