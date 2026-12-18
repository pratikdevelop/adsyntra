export interface GoogleAdsKeywordLineIssue {
  line: number;
  keyword: string;
  message: string;
}

const ALLOWED_GOOGLE_KEYWORD_PUNCTUATION = new Set([
  " ", "#", "$", "&", "-", '"', "[", "]", "'", "+", ".", "/", ":", "€", "£",
  "_", "\u3000", "·", "・", "＆", "＋",
]);

export function getGoogleAdsKeywordTextError(
  value: string,
  options: { negative?: boolean } = {},
): string | null {
  const text = value.trim();
  if (!text) return "Keyword cannot be empty.";
  if (Array.from(text).length > 80) return "Maximum 80 characters.";
  if (new TextEncoder().encode(text).length > 255) return "Maximum 255 UTF-8 bytes.";
  if (text.split(/\s+/u).length > 10) return "Maximum 10 words.";

  for (const character of Array.from(text)) {
    if (/[\p{L}\p{N}\p{M}]/u.test(character)) continue;
    if (ALLOWED_GOOGLE_KEYWORD_PUNCTUATION.has(character)) continue;
    if (options.negative === true && character === "*") continue;
    return "Contains a character Google Ads does not allow.";
  }
  return null;
}

export function inspectGoogleAdsKeywordLines(
  value: string,
  options: { negative?: boolean } = {},
): { count: number; issues: GoogleAdsKeywordLineIssue[] } {
  const rows = value.split(/\r?\n/u);
  const keywords = rows
    .map((keyword, index) => ({ keyword: keyword.trim(), line: index + 1 }))
    .filter((item) => Boolean(item.keyword));
  const issues: GoogleAdsKeywordLineIssue[] = [];

  if (keywords.length > 1_000) {
    issues.push({
      line: 0,
      keyword: "",
      message: "AdSyntra accepts up to 1,000 keywords in one Google Ads request.",
    });
  }

  const seen = new Set<string>();
  for (const item of keywords) {
    const validationError = getGoogleAdsKeywordTextError(item.keyword, options);
    if (validationError) {
      issues.push({ ...item, message: validationError });
      continue;
    }
    const identity = item.keyword.toLocaleLowerCase();
    if (seen.has(identity)) {
      issues.push({ ...item, message: "Duplicate keyword. Keep only one copy." });
    }
    seen.add(identity);
  }

  return { count: keywords.length, issues };
}
