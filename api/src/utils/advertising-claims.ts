type RecordValue = Record<string, unknown>;

const CREATIVE_ROOTS = [
    "creative",
    "ad",
    "assetGroup",
    "assetGroups",
    "adCreativeDraft",
    "assets",
] as const;

const CREATIVE_TEXT_FIELDS = new Set([
    "primaryText",
    "primary_text",
    "message",
    "headline",
    "headlines",
    "longHeadline",
    "longHeadlines",
    "long_headlines",
    "description",
    "descriptions",
    "descriptionAssets",
    "description_assets",
    "text",
]);

const UNSUPPORTED_CLAIM_PATTERNS = [
    /\b100%\s*(?:guaranteed|safe|effective)\b/,
    /\b(?:guaranteed|guarantees)\b/,
    /\bcheapest\b/,
    /\b(?:risk[- ]free|cure|miracle)\b/,
    /\b(?:no experience needed|instant approval)\b/,
];

function isRecord(value: unknown): value is RecordValue {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function collectCopyValue(value: unknown, texts: string[]): void {
    if (typeof value === "string") {
        texts.push(value);
        return;
    }
    if (Array.isArray(value)) {
        for (const item of value) collectCopyValue(item, texts);
        return;
    }
    if (isRecord(value)) {
        for (const nested of Object.values(value)) collectCopyValue(nested, texts);
    }
}

function collectCreativeText(value: unknown, texts: string[]): void {
    if (Array.isArray(value)) {
        for (const item of value) collectCreativeText(item, texts);
        return;
    }
    if (!isRecord(value)) return;

    for (const [key, nested] of Object.entries(value)) {
        if (CREATIVE_TEXT_FIELDS.has(key)) {
            collectCopyValue(nested, texts);
        } else if (typeof nested === "object" && nested !== null) {
            collectCreativeText(nested, texts);
        }
    }
}

/**
 * Existing Page-post ads reuse an already-published Facebook post via
 * object_story_id. Its text is not new creative copy and must not be silently
 * rewritten by AdSyntra's new-copy claim filter.
 *
 * This is intentionally only a syntactic reference check. The campaign route
 * and Meta creation service still verify Page ownership and supported format.
 */
export function isMetaExistingPostCreativeConfiguration(configuration: unknown): boolean {
    if (!isRecord(configuration)) return false;

    const ad = isRecord(configuration.ad) ? configuration.ad : {};
    const creative = isRecord(configuration.creative)
        ? configuration.creative
        : isRecord(ad.creativeDraft)
            ? ad.creativeDraft
            : {};

    const pageId = String(creative.pageId ?? creative.page_id ?? "").trim();
    const existingPostId = String(creative.existingPostId ?? creative.existing_post_id ?? "").trim();
    const postMatch = /^(\\d+)_(\\d+)$/.exec(existingPostId);

    return /^\\d+$/.test(pageId) && Boolean(postMatch) && postMatch?.[1] === pageId;
}

export function hasUnsupportedAdvertisingClaims(configuration: unknown): boolean {
    if (!isRecord(configuration)) return false;
    if (isMetaExistingPostCreativeConfiguration(configuration)) return false;
    const texts: string[] = [];
    for (const key of CREATIVE_ROOTS) {
        collectCreativeText(configuration[key], texts);
    }
    const creativeCopy = texts.join("\n").toLowerCase();
    return UNSUPPORTED_CLAIM_PATTERNS.some((pattern) => pattern.test(creativeCopy));
}
