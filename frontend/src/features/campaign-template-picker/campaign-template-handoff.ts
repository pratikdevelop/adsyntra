/**
 * Restores prefill fields stored outside the URL by Template Finder.
 *
 * Existing URL values deliberately win so older/direct template links keep
 * their explicit overrides. Only primitive string values are accepted.
 */
export function applyCampaignTemplateBuilderParams(
  params: URLSearchParams,
  builderParams: unknown,
): URLSearchParams {
  if (
    builderParams === null ||
    typeof builderParams !== "object" ||
    Array.isArray(builderParams)
  ) {
    return params;
  }

  for (const [key, value] of Object.entries(builderParams)) {
    if (key.trim() && typeof value === "string" && !params.has(key)) {
      params.set(key, value);
    }
  }

  return params;
}
