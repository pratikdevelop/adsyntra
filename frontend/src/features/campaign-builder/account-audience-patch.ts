export type AccountAudienceProvider = "googleAds" | "metaAds";
export type AccountAudienceResourceKind =
  | "GOOGLE_USER_LIST"
  | "GOOGLE_AUDIENCE"
  | "META_INTEREST";

export interface AccountAudiencePatchValue {
  source: "ACCOUNT_LOOKUP";
  provider: AccountAudienceProvider;
  resourceKind: AccountAudienceResourceKind;
  values: string[];
  recommendationOnly: true;
}

export function isAccountAudiencePatchValue(value: unknown): value is AccountAudiencePatchValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  if (
    candidate.source !== "ACCOUNT_LOOKUP"
    || !["googleAds", "metaAds"].includes(String(candidate.provider))
    || !["GOOGLE_USER_LIST", "GOOGLE_AUDIENCE", "META_INTEREST"].includes(String(candidate.resourceKind))
    || candidate.recommendationOnly !== true
    || !Array.isArray(candidate.values)
    || candidate.values.length === 0
    || candidate.values.length > 200
    || !candidate.values.every((item) => typeof item === "string" && item.trim().length > 0 && item.length <= 250)
  ) return false;

  if (candidate.provider === "metaAds") {
    return candidate.resourceKind === "META_INTEREST"
      && (candidate.values as string[]).every((id) => /^\\d+$/.test(id));
  }
  if (candidate.resourceKind === "META_INTEREST") return false;
  if (candidate.resourceKind === "GOOGLE_USER_LIST") {
    return (candidate.values as string[]).every((name) => /^customers\\/\\d+\\/userLists\\/\\d+$/.test(name));
  }
  return (candidate.values as string[]).every((name) => /^customers\\/\\d+\\/audiences\\/\\d+$/.test(name));
}

export function mergeAccountAudienceResources(
  current: readonly string[],
  selected: readonly string[],
): string[] {
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const value of [...current, ...selected]) {
    const normalized = value.trim();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    merged.push(normalized);
  }
  return merged;
}

export function normalizeAudienceSuggestion(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, " ").trim();
}

export function exactAudienceLabelMatches<T>(
  suggestions: readonly string[],
  options: readonly T[],
  getLabel: (option: T) => string,
): T[] {
  const normalizedSuggestions = new Set(
    suggestions.map(normalizeAudienceSuggestion).filter(Boolean),
  );
  return options.filter((option) => {
    const label = normalizeAudienceSuggestion(getLabel(option));
    return Boolean(label && normalizedSuggestions.has(label));
  });
}
