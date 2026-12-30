import { getGoogleAdsKeywordTextError } from "./google-ads-keyword-validation";

export interface GoogleKeywordMergeResult {
  value: string;
  added: string[];
  invalid: string[];
  duplicates: string[];
  limitExceeded: string[];
}

export function mergeGoogleKeywordSuggestions(
  currentText: string,
  candidates: readonly string[],
  maximum = 1_000,
): GoogleKeywordMergeResult {
  const existing = currentText
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
  const merged = [...existing];
  const seen = new Set(existing.map((item) => item.toLocaleLowerCase()));
  const added: string[] = [];
  const invalid: string[] = [];
  const duplicates: string[] = [];
  const limitExceeded: string[] = [];

  for (const candidate of candidates) {
    const value = typeof candidate === "string" ? candidate.trim() : "";
    if (!value || getGoogleAdsKeywordTextError(value)) {
      if (value) invalid.push(value);
      continue;
    }
    const identity = value.toLocaleLowerCase();
    if (seen.has(identity)) {
      duplicates.push(value);
      continue;
    }
    if (merged.length >= maximum) {
      limitExceeded.push(value);
      continue;
    }
    seen.add(identity);
    merged.push(value);
    added.push(value);
  }

  return {
    value: merged.join("\n"),
    added,
    invalid,
    duplicates,
    limitExceeded,
  };
}
