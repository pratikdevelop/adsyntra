export const CAMPAIGN_TEMPLATE_PROXY_QUERY_KEYS = [
  "businessDescription",
  "businessName",
  "businessModel",
  "industry",
  "productOrService",
  "targetCustomer",
  "differentiator",
  "workflow",
  "offer",
  "objective",
  "q",
  "provider",
  "browseAll",
] as const;

export function copyAllowedCampaignTemplateQueryParams(
  source: URLSearchParams,
): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of CAMPAIGN_TEMPLATE_PROXY_QUERY_KEYS) {
    const value = source.get(key);
    if (value !== null) params.set(key, value);
  }
  return params;
}
