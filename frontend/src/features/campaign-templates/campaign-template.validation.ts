import type { CampaignTemplate } from "./campaign-template.types";

/**
 * Limits the catalog copy must respect. The Google values mirror
 * `google-search-headlines` / `google-search-descriptions` in the creative
 * capability registry; the catalog test cross-checks them so they cannot drift.
 */
export const TEMPLATE_COPY_LIMITS = {
  googleHeadline: 30,
  googleDescription: 90,
  googleMinHeadlines: 3,
  googleMinDescriptions: 2,
  /** Meta truncates primary text after roughly this many characters. */
  metaPrimaryText: 125,
  metaHeadline: 40,
} as const;

export interface TemplateValidationOptions {
  /** IDs from the backend Campaign Capability Registry. Skipped when omitted. */
  campaignCapabilityIds?: ReadonlySet<string>;
  /** IDs from the frontend creative capability registry. Skipped when omitted. */
  creativeCapabilityIds?: ReadonlySet<string>;
}

const PLACEHOLDER = /\[([^\]]*)\]/g;
/** Currency, percentages and digits would be invented prices, offers or claims. */
const INVENTED_FACT = /[0-9%$€£₹]/;

/** Extracts every `id: "value"` string from a registry source file. */
export function readQuotedIds(source: string): Set<string> {
  const ids = new Set<string>();
  for (const match of source.matchAll(/\bid:\s*["']([^"']+)["']/g)) {
    if (match[1]) ids.add(match[1]);
  }
  return ids;
}

function checkPlaceholders(text: string, where: string, issues: string[]): void {
  const stripped = text.replace(PLACEHOLDER, (_all, name: string) => {
    if (!name.trim()) issues.push(`${where}: empty placeholder "[]" in "${text}".`);
    return "";
  });
  if (/[\[\]]/.test(stripped)) {
    issues.push(`${where}: unbalanced square bracket in "${text}".`);
  }
}

function checkCopyList(
  items: readonly string[],
  where: string,
  opts: { max: number; noSeparators: boolean },
  issues: string[],
): void {
  const seen = new Set<string>();

  items.forEach((text, index) => {
    const label = `${where}[${index}]`;
    if (!text.trim()) issues.push(`${label}: empty text.`);
    if (text.length > opts.max) {
      issues.push(`${label}: ${text.length} characters (max ${opts.max}): "${text}".`);
    }
    // The campaign wizard splits these fields on commas and new lines, so a
    // comma would break one entry into two.
    if (opts.noSeparators && /[,\n]/.test(text)) {
      issues.push(`${label}: contains a comma or line break the wizard would split on: "${text}".`);
    }
    if (INVENTED_FACT.test(text)) {
      issues.push(`${label}: contains a digit, % or currency symbol (prices, offers and claims must come from the user): "${text}".`);
    }
    const key = text.trim().toLowerCase();
    if (seen.has(key)) issues.push(`${label}: duplicate of an earlier entry: "${text}".`);
    seen.add(key);
    checkPlaceholders(text, label, issues);
  });
}

export function validateCampaignTemplates(
  templates: readonly CampaignTemplate[],
  options: TemplateValidationOptions = {},
): string[] {
  const issues: string[] = [];
  const ids = new Set<string>();

  for (const template of templates) {
    const at = `Template "${template.id}"`;

    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(template.id)) issues.push(`${at}: id must be kebab-case.`);
    if (ids.has(template.id)) issues.push(`${at}: duplicate id.`);
    ids.add(template.id);

    if (template.requiredUserInputs.length === 0) issues.push(`${at}: requiredUserInputs is empty.`);
    if (template.requiredAccountResources.length === 0) issues.push(`${at}: requiredAccountResources is empty.`);
    if (template.playbook.intentSegments.length === 0) issues.push(`${at}: needs at least one intent segment.`);
    template.playbook.intentSegments.forEach((segment, index) => {
      if (segment.exampleSearches.length === 0) issues.push(`${at}: segment ${index} has no example searches.`);
    });

    const recipes = Object.entries(template.providers);
    if (recipes.length === 0) issues.push(`${at}: needs at least one provider recipe.`);

    for (const [provider, recipe] of recipes) {
      if (!recipe) continue;
      const where = `${at} ${provider}`;

      if (recipe.provider !== provider) issues.push(`${where}: recipe.provider is "${recipe.provider}".`);
      if (recipe.sourceCoverage !== "IMPLEMENTED_IN_SOURCE" && !recipe.readinessNote.trim()) {
        issues.push(`${where}: a recipe that is not fully implemented needs a readinessNote.`);
      }
      if (options.campaignCapabilityIds && !options.campaignCapabilityIds.has(recipe.campaignCapabilityId)) {
        issues.push(`${where}: unknown backend campaignCapabilityId "${recipe.campaignCapabilityId}".`);
      }
      if (options.creativeCapabilityIds && !options.creativeCapabilityIds.has(recipe.creativeCapabilityId)) {
        issues.push(`${where}: unknown frontend creativeCapabilityId "${recipe.creativeCapabilityId}".`);
      }

      const { creative } = recipe;

      if (provider === "googleAds") {
        if (creative.headlines.length < TEMPLATE_COPY_LIMITS.googleMinHeadlines) {
          issues.push(`${where}: needs at least ${TEMPLATE_COPY_LIMITS.googleMinHeadlines} headlines.`);
        }
        if (creative.descriptions.length < TEMPLATE_COPY_LIMITS.googleMinDescriptions) {
          issues.push(`${where}: needs at least ${TEMPLATE_COPY_LIMITS.googleMinDescriptions} descriptions.`);
        }
        checkCopyList(creative.headlines, `${where} headlines`, { max: TEMPLATE_COPY_LIMITS.googleHeadline, noSeparators: true }, issues);
        checkCopyList(creative.descriptions, `${where} descriptions`, { max: TEMPLATE_COPY_LIMITS.googleDescription, noSeparators: true }, issues);
        checkCopyList(creative.keywordThemes ?? [], `${where} keywordThemes`, { max: 80, noSeparators: true }, issues);
      }

      if (provider === "metaAds") {
        checkCopyList(creative.headlines, `${where} headlines`, { max: TEMPLATE_COPY_LIMITS.metaHeadline, noSeparators: false }, issues);
        checkCopyList(creative.primaryTexts ?? [], `${where} primaryTexts`, { max: TEMPLATE_COPY_LIMITS.metaPrimaryText, noSeparators: false }, issues);
      }
    }
  }

  return issues;
}
