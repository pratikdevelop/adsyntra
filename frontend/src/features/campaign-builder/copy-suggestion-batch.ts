export interface GeneratedCopyLineCandidate {
  text: string;
  textIndex?: number;
}

export interface AutoAppliedCopyBatch {
  value: string;
  added: string[];
  skippedDuplicates: string[];
  skippedTooLong: string[];
  skippedAtLimit: string[];
  existingCount: number;
}

/**
 * Merges validated AI copy into a line-oriented Builder field without
 * replacing advertiser text, duplicating assets or exceeding platform caps.
 */
export function mergeAutoAppliedCopyBatch(
  currentText: string,
  candidates: readonly GeneratedCopyLineCandidate[],
  options: { maxCount: number; maxCharacters: number },
): AutoAppliedCopyBatch {
  const maxCount = Number.isInteger(options.maxCount) && options.maxCount >= 0
    ? options.maxCount
    : 0;
  const maxCharacters = Number.isInteger(options.maxCharacters) && options.maxCharacters > 0
    ? options.maxCharacters
    : 0;
  const existing = currentText
    .split(/\r?\n/)
    .map((value) => value.trim())
    .filter(Boolean);
  const seen = new Set(existing.map((value) => value.toLocaleLowerCase()));
  const added: string[] = [];
  const skippedDuplicates: string[] = [];
  const skippedTooLong: string[] = [];
  const skippedAtLimit: string[] = [];
  const ordered = candidates
    .map((candidate, index) => ({ candidate, index }))
    .sort((left, right) => {
      const a = Number.isFinite(left.candidate.textIndex) ? Number(left.candidate.textIndex) : left.index;
      const b = Number.isFinite(right.candidate.textIndex) ? Number(right.candidate.textIndex) : right.index;
      return a - b || left.index - right.index;
    });

  for (const { candidate } of ordered) {
    const value = typeof candidate.text === "string" ? candidate.text.trim() : "";
    if (!value) continue;
    if (value.length > maxCharacters) {
      skippedTooLong.push(value);
      continue;
    }
    const identity = value.toLocaleLowerCase();
    if (seen.has(identity)) {
      skippedDuplicates.push(value);
      continue;
    }
    if (existing.length + added.length >= maxCount) {
      skippedAtLimit.push(value);
      continue;
    }
    seen.add(identity);
    added.push(value);
  }

  return {
    value: [...existing, ...added].join("\n"),
    added,
    skippedDuplicates,
    skippedTooLong,
    skippedAtLimit,
    existingCount: existing.length,
  };
}

const GENERATED_COPY_FIELD_ALIASES: Readonly<Record<string, string>> = {
  HEADLINES: "HEADLINE",
  LONG_HEADLINES: "LONG_HEADLINE",
  DESCRIPTIONS: "DESCRIPTION",
  PRIMARY_TEXTS: "PRIMARY_TEXT",
  ROOT_PRIMARY_TEXT: "PRIMARY_TEXT",
  CALL_TO_ACTIONS: "CALL_TO_ACTION",
};

/** Match provider capability field IDs to the semantic field used by Builder inputs. */
export function matchesGeneratedCopyField(actualField: string, expectedField: string): boolean {
  const actual = actualField.trim().toUpperCase();
  const expected = expectedField.trim().toUpperCase();
  return (GENERATED_COPY_FIELD_ALIASES[actual] ?? actual) ===
    (GENERATED_COPY_FIELD_ALIASES[expected] ?? expected);
}

