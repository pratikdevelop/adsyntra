export interface ProviderLanguageOption {
  value: string;
  label: string;
}

const LANGUAGE_NAME_ALIASES: Record<string, string[]> = {
  en: ["english"], hi: ["hindi"], bn: ["bengali"], ta: ["tamil"], te: ["telugu"],
  mr: ["marathi"], gu: ["gujarati"], kn: ["kannada"], ml: ["malayalam"], pa: ["punjabi"],
  es: ["spanish"], fr: ["french"], de: ["german"], pt: ["portuguese"], ar: ["arabic"],
  zh: ["chinese"], ja: ["japanese"], ko: ["korean"], it: ["italian"], ru: ["russian"],
};

function uniqueNames(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

export function prioritizeLocationSuggestions(input: {
  explicitLocations: string[];
  confirmedLocations: string[];
  serviceAreas: string[];
  evidenceLocations: string[];
}): string[] {
  const explicit = uniqueNames(input.explicitLocations);
  const confirmed = uniqueNames(input.confirmedLocations);
  if (explicit.length) return uniqueNames([...explicit, ...confirmed]);
  if (confirmed.length) return confirmed;
  const serviceAreas = uniqueNames(input.serviceAreas);
  if (serviceAreas.length) return serviceAreas;
  return uniqueNames(input.evidenceLocations);
}

export function suggestedLanguageOptionValues(
  languageHints: string[],
  options: ProviderLanguageOption[],
): string[] {
  const selected = new Set<string>();
  for (const rawHint of languageHints) {
    const hint = rawHint.trim().toLowerCase();
    if (!hint) continue;
    const accepted = [hint, ...(LANGUAGE_NAME_ALIASES[hint] ?? [])];
    const matches = options.filter((option) => {
      const label = option.label.toLowerCase();
      return accepted.some((candidate) =>
        label === candidate ||
        label.startsWith(candidate + " ") ||
        label.startsWith(candidate + " (") ||
        label.includes(" · " + candidate) ||
        label.includes("(" + candidate + ")"),
      );
    });
    if (matches.length === 1) selected.add(matches[0]!.value);
  }
  return [...selected];
}

export function getReviewableLanguageCandidates(
  explicitLanguages: string[],
  websiteEvidence: string[],
): string[] {
  const languages = [...explicitLanguages];
  const knownLanguageNames = [
    "Arabic", "Bengali", "Chinese", "English", "French", "German", "Gujarati",
    "Hindi", "Italian", "Japanese", "Kannada", "Korean", "Malayalam", "Marathi",
    "Portuguese", "Punjabi", "Russian", "Spanish", "Tamil", "Telugu",
  ];
  const languageContextPattern =
    /\b(?:available|provided|offers?|offered|written|published|translated)\s+(?:[^.!?]{1,60}\s+)?(?:in|into)\s+|\blanguages?\s*[:=]\s*/gi;
  for (const evidence of websiteEvidence) {
    for (const match of evidence.matchAll(languageContextPattern)) {
      const contextStart = match.index + match[0].length;
      const context = evidence.slice(contextStart, contextStart + 120);
      for (const language of knownLanguageNames) {
        if (new RegExp(`\\b${language}\\b`, "i").test(context)) languages.push(language);
      }
    }
  }
  return uniqueNames(languages);
}
