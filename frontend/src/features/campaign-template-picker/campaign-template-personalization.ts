import type { CampaignTemplatePersonalizationData } from "./campaign-template-picker.types";

function clean(value: string | undefined): string {
  return value?.trim() ?? "";
}

function resolveBusinessName(context: CampaignTemplatePersonalizationData): string {
  const campaign = context.campaign;
  if (campaign && Object.prototype.hasOwnProperty.call(campaign, "businessNameOverride")) {
    return clean(campaign.businessNameOverride);
  }
  return clean(context.profile?.businessName);
}

function resolveLocation(context: CampaignTemplatePersonalizationData): string {
  return clean(context.campaign?.locationOverride) || clean(context.profile?.location);
}

function resolveServiceAreas(context: CampaignTemplatePersonalizationData): string {
  return clean(context.campaign?.locationOverride)
    || (context.profile?.serviceAreas ?? []).map(clean).filter(Boolean).join(", ")
    || clean(context.profile?.location);
}

/**
 * Replace only placeholders backed by saved-profile facts or explicit
 * campaign-level input. Empty or unknown values deliberately leave tokens
 * untouched so the advertiser can edit them in Campaign Builder.
 */
export function personalizeCampaignTemplateCopy(
  value: string,
  context: CampaignTemplatePersonalizationData,
): string {
  if (!value) return "";

  const replacements: Array<{ pattern: RegExp; value: string }> = [
    {
      pattern: /\[(?:Brand Name|Business Name)\]/gi,
      value: resolveBusinessName(context),
    },
    {
      pattern: /\[(?:Industry)\]/gi,
      value: clean(context.profile?.industry),
    },
    {
      pattern: /\[Location\]/gi,
      value: resolveLocation(context),
    },
    {
      pattern: /\[Service Area\]/gi,
      value: resolveServiceAreas(context),
    },
    {
      pattern: /\[(?:Product or Service|Product Name|Product|Service)\]/gi,
      value: clean(context.campaign?.productOrService),
    },
    {
      pattern: /\[(?:Target Customer|Ideal Customer|Audience)\]/gi,
      value: clean(context.campaign?.targetCustomer),
    },
    {
      pattern: /\[(?:Differentiator|Unique Selling Point|USP|Key Benefit)\]/gi,
      value: clean(context.campaign?.differentiator),
    },
    {
      pattern: /\[(?:Workflow|Use Case)\]/gi,
      value: clean(context.campaign?.workflow),
    },
    {
      pattern: /\[(?:Offer|Promotion|Deal)\]/gi,
      value: clean(context.campaign?.offer),
    },
  ];

  return replacements.reduce(
    (personalized, replacement) =>
      replacement.value
        ? personalized.replace(replacement.pattern, replacement.value)
        : personalized,
    value,
  );
}

export function personalizeCampaignTemplateStrings<T>(
  value: T,
  context: CampaignTemplatePersonalizationData,
): T {
  if (typeof value === "string") {
    return personalizeCampaignTemplateCopy(value, context) as T;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => personalizeCampaignTemplateStrings(entry, context)) as T;
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        personalizeCampaignTemplateStrings(entry, context),
      ]),
    ) as T;
  }
  return value;
}
