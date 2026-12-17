/**
 * Builder values are AI-populatable only while they still equal their initial
 * handoff value. Any advertiser edit, including clearing a prefilled value,
 * takes precedence over generated drafts.
 */
export function isBuilderFieldUnedited(currentValue: string, initialValue: string): boolean {
  return currentValue === initialValue;
}

export function mergeGeneratedDraftLines(currentValue: string, generatedValues: string[]): string {
  const lines = currentValue.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
  const seen = new Set(lines.map((value) => value.toLocaleLowerCase()));
  for (const value of generatedValues) {
    const normalized = value.trim();
    const key = normalized.toLocaleLowerCase();
    if (normalized && !seen.has(key)) {
      lines.push(normalized);
      seen.add(key);
    }
  }
  return lines.join("\n");
}
