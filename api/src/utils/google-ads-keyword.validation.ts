const ALLOWED_GOOGLE_KEYWORD_PUNCTUATION = new Set([
  " ", "#", "$", "&", "-", '"', "[", "]", "'", "+", ".", "/", ":", "€", "£",
  "_", "\u3000", "·", "・", "＆", "＋",
]);

export interface GoogleAdsKeywordValidationOptions {
  negative?: boolean;
}

/**
 * Validates the keyword text constraints documented by the Google Ads API.
 * Keep this shared by campaign creation and AI keyword suggestions.
 */
export function getGoogleAdsKeywordTextError(
  value: string,
  options: GoogleAdsKeywordValidationOptions = {},
): string | null {
  const text = value.trim();
  if (!text) return "Keyword cannot be empty.";

  if (Array.from(text).length > 80) {
    return "Keyword must be 80 characters or fewer.";
  }
  if (Buffer.byteLength(text, "utf8") > 255) {
    return "Keyword must be 255 UTF-8 bytes or fewer.";
  }
  if (text.split(/\s+/u).length > 10) {
    return "Keyword must contain no more than 10 words.";
  }

  for (const character of Array.from(text)) {
    if (/[\p{L}\p{N}\p{M}]/u.test(character)) continue;
    if (ALLOWED_GOOGLE_KEYWORD_PUNCTUATION.has(character)) continue;
    if (options.negative === true && character === "*") continue;
    return "Keyword contains a character that Google Ads does not allow.";
  }

  return null;
}
