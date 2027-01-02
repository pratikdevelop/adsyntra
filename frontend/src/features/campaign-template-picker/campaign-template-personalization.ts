import type {
  CampaignTemplateHierarchy,
  CampaignTemplatePersonalizationData,
  CampaignLocationTargetingSuggestion,
} from "./campaign-template-picker.types";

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
      pattern: /\[(?:Brand Name|Business Name|Brand|Developer|Developer\/Agency|Institute|Venue Name|Venue\/Hotel)\]/gi,
      value: resolveBusinessName(context),
    },
    {
      pattern: /\[(?:Industry)\]/gi,
      value: clean(context.profile?.industry),
    },
    {
      pattern: /\[(?:Location|City|Location if applicable)\]/gi,
      value: resolveLocation(context),
    },
    {
      pattern: /\[(?:Service Area|Area)\]/gi,
      value: resolveServiceAreas(context),
    },
    {
      pattern: /\[(?:Product or Service|Confirmed Product or Service|Confirmed Offering|Offering|Product Name|Product Category|Product Type|Product Range|Product Collection|Collection Name|Clothing Category|Course|Course Name|Course Type|Subject|Subject or Course|Programme|Programme Name|Programme Type|Project Name|Property Type|Product|Service|Experience|Experience Name|Experience Type|Venue Type|App Name|Topic|Style|Software Category)\]/gi,
      value: clean(context.campaign?.productOrService),
    },
    {
      pattern: /\[(?:Target Customer|Ideal Customer|Audience)\]/gi,
      value: clean(context.campaign?.targetCustomer),
    },
    {
      pattern: /\[(?:Differentiator|Unique Selling Point|USP|Key Benefit|Confirmed Customer Problem|Customer Need)\]/gi,
      value: clean(context.campaign?.differentiator),
    },
    {
      pattern: /\[(?:Workflow|Use Case|Business Workflow|Verified Workflow|Verified Workflow or Use Case)\]/gi,
      value: clean(context.campaign?.workflow),
    },
    {
      pattern: /\[(?:Offer|Offer Name|Promotion|Deal)\]/gi,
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

/**
 * Adds grounded location suggestions to each provider hierarchy node.
 * The catalog never ships guessed locations or demographic defaults.
 */
export function personalizeCampaignTemplateHierarchy(
  hierarchy: CampaignTemplateHierarchy,
  context: CampaignTemplatePersonalizationData,
): CampaignTemplateHierarchy {
  const personalized = personalizeCampaignTemplateStrings(hierarchy, context);
  const override = clean(context.campaign?.locationOverride);
  const targetCustomer = clean(context.campaign?.targetCustomer);
  const serviceAreas = (context.profile?.serviceAreas ?? []).map(clean).filter(Boolean);
  const businessLocation = clean(context.profile?.location);
  let location: CampaignLocationTargetingSuggestion;

  if (override) {
    location = {
      source: "CAMPAIGN_INPUT",
      mode: "CAMPAIGN_OVERRIDE",
      values: [override],
      recommendationOnly: true,
    };
  } else if (serviceAreas.length > 0) {
    location = {
      source: "SAVED_BUSINESS_PROFILE",
      mode: "SERVICE_AREAS",
      values: serviceAreas,
      recommendationOnly: true,
    };
  } else if (businessLocation) {
    location = {
      source: "SAVED_BUSINESS_PROFILE",
      mode: "BUSINESS_LOCATION",
      values: [businessLocation],
      recommendationOnly: true,
    };
  } else {
    location = {
      source: "NEEDS_ADVERTISER_INPUT",
      mode: "ADVERTISER_DEFINED",
      values: [],
      recommendationOnly: true,
    };
  }

  const withLocation = <T extends {
    location: CampaignLocationTargetingSuggestion;
    audiencePersonas: Array<{ persona: string }>;
  }>(suggestions: T | undefined): T | undefined => {
    if (!suggestions) return undefined;
    return {
      ...suggestions,
      audiencePersonas: suggestions.audiencePersonas.map((persona) => ({
        ...persona,
        ...(targetCustomer ? {
          persona: `${persona.persona} Advertiser-provided customer context: ${targetCustomer}.`,
        } : {}),
      })),
      location: { ...location, values: [...location.values] },
    };
  };

  const campaign = personalized.campaign;
  if (campaign.googleAds) {
    campaign.googleAds.adGroups = campaign.googleAds.adGroups.map((group) => ({
      ...group,
      targetingSuggestions: withLocation(group.targetingSuggestions) ?? group.targetingSuggestions,
    }));
    campaign.googleAds.assetGroups = campaign.googleAds.assetGroups?.map((group) => ({
      ...group,
      targetingSuggestions: withLocation(group.targetingSuggestions) ?? group.targetingSuggestions,
    }));
  }
  if (campaign.metaAds) {
    campaign.metaAds.adSets = campaign.metaAds.adSets.map((adSet) => ({
      ...adSet,
      targetingSuggestions: withLocation(adSet.targetingSuggestions) ?? adSet.targetingSuggestions,
    }));
  }
  return personalized;
}
