export interface GoogleCampaignInsightRange { since: string; until: string; }
type GoogleEntityLevel = "adSet" | "ad" | "assetGroup";
const CORE = "metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value";
function where(campaignId: string, range: GoogleCampaignInsightRange): string {
  if (!/^\d+$/.test(campaignId)) throw new Error("A numeric Google Ads campaign ID is required.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(range.since) || !/^\d{4}-\d{2}-\d{2}$/.test(range.until) || range.since > range.until) throw new Error("A valid Google Ads reporting date range is required.");
  return "campaign.id = " + campaignId + " AND segments.date BETWEEN '" + range.since + "' AND '" + range.until + "'";
}
/** Zero-metric rows are suppressed for segmented GAQL reports. */
export function buildGoogleCampaignInsightQueries(campaignId: string, range: GoogleCampaignInsightRange): { totals: string; daily: string } {
  const filter = where(campaignId, range) + " AND campaign.status != 'REMOVED'";
  const identity = "customer.currency_code, customer.time_zone, campaign.id, campaign.name, campaign.advertising_channel_type, campaign.status";
  return {
    totals: ["SELECT " + identity + ", " + CORE, "FROM campaign", "WHERE " + filter].join(" "),
    daily: ["SELECT " + identity + ", segments.date, " + CORE, "FROM campaign", "WHERE " + filter, "ORDER BY segments.date ASC"].join(" "),
  };
}
export function buildGoogleEntityInsightQuery(campaignId: string, range: GoogleCampaignInsightRange, level: GoogleEntityLevel): string {
  const resource = level === "assetGroup" ? "asset_group" : level === "adSet" ? "ad_group" : "ad_group_ad";
  const fields = level === "assetGroup"
    ? "asset_group.id, asset_group.name, asset_group.status"
    : level === "adSet"
      ? "ad_group.id, ad_group.name, ad_group.status"
      : "ad_group.id, ad_group.name, ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group_ad.status";
  const status = level === "assetGroup"
    ? "asset_group.status != 'REMOVED'"
    : level === "adSet"
      ? "ad_group.status != 'REMOVED'"
      : "ad_group.status != 'REMOVED' AND ad_group_ad.status != 'REMOVED'";
  // The date predicate remains in WHERE; omitting segments.date from SELECT avoids zero-row suppression.
  return ["SELECT campaign.id, " + fields + ", " + CORE, "FROM " + resource, "WHERE " + where(campaignId, range) + " AND " + status, "ORDER BY metrics.impressions DESC"].join(" ");
}
export function buildGoogleDemographicInsightQueries(campaignId: string, range: GoogleCampaignInsightRange): { age: string; gender: string } {
  const filter = where(campaignId, range);
  const fields = "ad_group.id, ad_group.name, ad_group_criterion.criterion_id, ";
  return {
    age: ["SELECT " + fields + "ad_group_criterion.age_range.type, " + CORE, "FROM age_range_view", "WHERE " + filter, "ORDER BY metrics.impressions DESC"].join(" "),
    gender: ["SELECT " + fields + "ad_group_criterion.gender.type, " + CORE, "FROM gender_view", "WHERE " + filter, "ORDER BY metrics.impressions DESC"].join(" "),
  };
}
