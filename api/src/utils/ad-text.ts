/** Collapse whitespace and shorten on a word boundary so ad copy is never cut mid-word. */
export function fitAdText(text: string, maxLength: number): string {
    const clean = text.trim().replace(/\s+/g, " ");
    if (clean.length <= maxLength) return clean;
    const cut = clean.slice(0, maxLength + 1);
    const boundary = cut.lastIndexOf(" ");
    return (boundary > 0 ? cut.slice(0, boundary) : clean.slice(0, maxLength))
        .replace(/(\s+(for|with|and|or|the|a|an|to|of|in|on))+$/i, "")
        .replace(/[\s,;:-]+$/, "");
}

/** Fit, de-duplicate and cap a list of ad texts. Non-array input is returned for the validator to reject. */
export function fixAdTextList(values: string[], maxLength: number, maxItems: number): string[] {
    if (!Array.isArray(values)) return values;
    const seen = new Set<string>();
    return values
        .map((value) => (typeof value === "string" ? fitAdText(value, maxLength) : ""))
        .filter((value) => {
            const key = value.toLowerCase();
            if (!value || seen.has(key)) return false;
            seen.add(key);
            return true;
        })
        .slice(0, maxItems);
}
