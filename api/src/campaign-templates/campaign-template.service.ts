import {
  CAMPAIGN_STARTER_TEMPLATES,
  INDUSTRY_LABELS,
} from "./campaign-template.catalog.js";
import type {
  CampaignStarterTemplate,
  CampaignTemplateVerticalId,
  CampaignTemplateIndustry,
  CampaignTemplateObjective,
  CampaignTemplateProvider,
  CampaignTemplateCreativeRequirement,
  CampaignCreativeFormatTemplate,
  CampaignCreativeFormat,
  CampaignCreativePlacement,
  CampaignTargetingSuggestions,
  GoogleAdsPlacementSuggestion,
  MetaAdsPlacementSuggestion,
} from "./campaign-template.types.js";

export const CAMPAIGN_TEMPLATE_CATALOG_VERSION = "1.4.0";

export const CAMPAIGN_TEMPLATE_OBJECTIVES: readonly CampaignTemplateObjective[] = [
  "SALES",
  "LEADS",
  "WEBSITE_TRAFFIC",
  "AWARENESS",
  "ENGAGEMENT",
  "APP_PROMOTION",
];

export interface CampaignTemplateQuery {
  businessName?: string;
  businessDescription: string;
  /** Product or service supplied in Template Finder; included in vertical matching. */
  productOrService?: string;
  objective?: CampaignTemplateObjective;
  query?: string;
  provider?: CampaignTemplateProvider;
}

export interface CampaignTemplateSearchResult {
  catalogVersion: string;
  matching: {
    industry: CampaignTemplateIndustry;
    industryLabel: string;
    verticalId: CampaignTemplateVerticalId | null;
    method: "KEYWORD_RULES";
  };
  filters: {
    objective: CampaignTemplateObjective | null;
    query: string | null;
    provider: CampaignTemplateProvider | null;
  };
  totalCount: number;
  templates: CampaignStarterTemplate[];
}

export class CampaignTemplateValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CampaignTemplateValidationError";
  }
}

export function isCampaignTemplateObjective(
  value: unknown,
): value is CampaignTemplateObjective {
  return typeof value === "string" &&
    CAMPAIGN_TEMPLATE_OBJECTIVES.includes(value as CampaignTemplateObjective);
}

export function isCampaignTemplateProvider(
  value: unknown,
): value is CampaignTemplateProvider {
  return value === "googleAds" || value === "metaAds";
}

/**
 * Deterministic keyword matching. This is deliberately not described as AI
 * inference: no business facts are invented and the detected industry is
 * returned so the UI can explain why templates were recommended.
 */
export function detectBusinessIndustry(
  businessDescription: string,
  businessName = "",
): CampaignTemplateIndustry {
  const value = `${businessName} ${businessDescription}`.toLowerCase();
  const industryRules: readonly [CampaignTemplateIndustry, RegExp][] = [
    ["ECOMMERCE", /\b(e-commerce|ecommerce|online store|online retail|shops?|shopping|sell products|product store|fashion|clothing|apparel|clothes|garments?|boutique|streetwear|footwear|shoes?|sneakers?|retail)\b/],
    ["REAL_ESTATE", /\b(real estate|realty|property|properties|flats?|apartments?|plots?|builder|broker)\b/],
    ["EDUCATION", /\b(school|college|institute|education|courses?|training|coaching|academy|tuition|university)\b/],
    ["SAAS", /\b(saas|software|apps?|platforms?|subscriptions?|cloud product|demo request)\b/],
    ["TRAVEL", /\b(travel|tourism|holidays?|vacations?|tours?|tour operator|travel agency|airlines?|cruises?)\b/],
    ["HOSPITALITY", /\b(hotels?|restaurants?|cafes?|café|cafés|resorts?|homestays?|hospitality|food service|venue booking)\b/],
    ["HEALTHCARE", /\b(healthcare|health care|medical|doctors?|clinics?|hospitals?|pharmacies?|dentists?)\b/],
    ["AUTOMOTIVE", /\b(automotive|cars?|vehicles?|garage|mechanics?|tyres?|tires?|dealership|auto repair)\b/],
    ["FINANCIAL_SERVICES", /\b(financial services|finance|loans?|credit cards?|insurance|investment|banking|mutual funds?|stocks?)\b/],
    ["LEGAL_SERVICES", /\b(legal services|legal|lawyers?|attorneys?|law firms?|solicitors?|advocates?)\b/],
    ["DIGITAL_MARKETING", /\b(digital marketing|seo|sem|social media marketing)\b/],
    ["HR_SERVICES", /\b(hr services?|human resources|recruitment|staffing)\b/],
    ["TRANSLATION", /\b(translation|interpretation)\b/],
    ["ARCHITECTURE", /\b(architecture|architectural design|architects?)\b/],
    ["CONSTRUCTION", /\b(construction|building contractors?|building services|builders?)\b/],
    ["LOGISTICS", /\b(logistics|shipping|courier|transportation|freight)\b/],
    ["MANUFACTURING", /\b(manufacturing|manufacturer|factory|production line)\b/],
    ["ENERGY", /\b(energy|renewables?|solar|wind power)\b/],
    ["AGRICULTURE", /\b(agriculture|farming|agritech|farms?)\b/],
    ["TELECOMMUNICATIONS", /\b(telecommunications?|telecom|internet provider|mobile network)\b/],
    ["TECHNOLOGY", /\b(technology|it services?|it consulting|it solutions?|web development|website design|software development)\b/],
    ["BEAUTY", /\b(beauty|cosmetics?|makeup|haircare|skincare|salons?|spa|wellness)\b/],
    ["SPORTS", /\b(sports?|fitness equipment|sports goods?|gym|yoga|personal trainer)\b/],
    ["PET_CARE", /\b(pets?|pet food|pet supplies?|pet grooming|veterinarians?|veterinary)\b/],
    ["HOME_SERVICES", /\b(home decor|furniture|furnishings?|interior design|home services?|plumbing|plumbers?|electricians?|home repair|home maintenance|pest control|hvac|landscaping|appliance repair|local contractor)\b/],
    ["FOOD_AND_BEVERAGE", /\b(food|beverages?|cafes?|bars?|delivery|takeaway|dine-in|foodpanda|swiggy|zomato)\b/],
    ["ENTERTAINMENT", /\b(entertainment|weddings?|marriages?|events?|parties|event planners?|gaming|games?|esports?|music|musical instruments?|photography|videography|art galleries|crafts?)\b/],
    ["FASHION", /\b(jewelry|jewellery|accessories|fashion accessories)\b/],
    ["LOCAL_SERVICES", /\b(local business|service-area business|cleaning|repairs?|maintenance|agencies|consult\w*|local contractor|salon service)\b/],
  ];

  for (const [industry, pattern] of industryRules) {
    if (pattern.test(value)) return industry;
  }

  return "GENERAL";
}

/**
 * More specific deterministic classification for verticals with distinct buying journeys.
 * This is rules-based matching, not AI inference.
 */
export function detectBusinessVertical(
  businessDescription: string,
  businessName = "",
): CampaignTemplateVerticalId | null {
  const value = `${businessName} ${businessDescription}`.toLowerCase();
  if (/\b(apparel|clothing|clothes|fashion|garments?|boutique|streetwear|footwear|shoes?|sneakers?|denim|activewear)\b/.test(value)) {
    return "APPAREL_FASHION";
  }
  if (/\b(saas|software platform|business software|crm|erp|workflow software|subscription software)\b/.test(value)) {
    return "SAAS";
  }
  if (/\b(education|school|college|university|institute|academy|coaching|tuition|training centre|training center|course provider|admissions)\b/.test(value)) {
    return "EDUCATION";
  }
  if (/\b(real estate|realty|property developer|property broker|property agent|housing project|residential project|commercial property|properties)\b/.test(value)) {
    return "REAL_ESTATE";
  }
  if (/\b(hospitality|hotel|resort|restaurant|cafe|guest house|homestay|venue booking|banquet|stay booking)\b/.test(value)) {
    return "HOSPITALITY";
  }
  if (/\b(local service business|service-area business|plumbing|plumber|electrician|electrical repair|home repair|home maintenance|cleaning service|pest control|hvac|landscaping|appliance repair|local contractor|salon service)\b/.test(value)) {
    return "LOCAL_SERVICES";
  }
  if (/\b(e-commerce|ecommerce|online store|online retailer|online retail|online shopping|product retailer|retail store)\b/.test(value)) {
    return "ECOMMERCE_GENERAL";
  }
  return null;
}

export function validateCampaignTemplateQuery(
  input: CampaignTemplateQuery,
): CampaignTemplateQuery {
  if (!input || typeof input !== "object") {
    throw new CampaignTemplateValidationError("A campaign template query is required.");
  }
  if (typeof input.businessDescription !== "string") {
    throw new CampaignTemplateValidationError("businessDescription must be a string.");
  }
  for (const [field, value] of [
    ["businessName", input.businessName],
    ["productOrService", input.productOrService],
    ["query", input.query],
  ] as const) {
    if (value !== undefined && typeof value !== "string") {
      throw new CampaignTemplateValidationError(`${field} must be a string.`);
    }
  }

  const businessName = input.businessName?.trim() ?? "";
  const businessDescription = input.businessDescription.trim();
  const productOrService = input.productOrService?.trim() ?? "";
  const query = input.query?.trim() ?? "";

  if (businessName.length > 120) {
    throw new CampaignTemplateValidationError("businessName must not exceed 120 characters.");
  }
  if (businessDescription.length < 20) {
    throw new CampaignTemplateValidationError("businessDescription must contain at least 20 characters.");
  }
  if (businessDescription.length > 500) {
    throw new CampaignTemplateValidationError("businessDescription must not exceed 500 characters.");
  }
  if (productOrService.length > 180) {
    throw new CampaignTemplateValidationError("productOrService must not exceed 180 characters.");
  }
  if (query.length > 100) {
    throw new CampaignTemplateValidationError("q must not exceed 100 characters.");
  }
  if (input.objective !== undefined && !isCampaignTemplateObjective(input.objective)) {
    throw new CampaignTemplateValidationError("objective is not a supported campaign objective.");
  }
  if (input.provider !== undefined && !isCampaignTemplateProvider(input.provider)) {
    throw new CampaignTemplateValidationError("provider must be googleAds or metaAds.");
  }

  return {
    ...(businessName ? { businessName } : {}),
    businessDescription,
    ...(productOrService ? { productOrService } : {}),
    ...(input.objective ? { objective: input.objective } : {}),
    ...(query ? { query } : {}),
    ...(input.provider ? { provider: input.provider } : {}),
  };
}


const SUPPORTED_CREATIVE_PLACEMENTS: Record<
  CampaignTemplateProvider,
  Record<CampaignCreativeFormat, CampaignCreativePlacement[]>
> = {
  googleAds: {
    SINGLE_IMAGE: ["GOOGLE_DISPLAY", "GOOGLE_DEMAND_GEN", "GOOGLE_APP_CAMPAIGN"],
    SINGLE_VIDEO: ["GOOGLE_DISPLAY", "GOOGLE_DEMAND_GEN", "GOOGLE_APP_CAMPAIGN"],
    CAROUSEL: ["GOOGLE_DEMAND_GEN"],
  },
  metaAds: {
    SINGLE_IMAGE: ["META_FEED", "META_MARKETPLACE"],
    SINGLE_VIDEO: ["META_FEED", "META_STORIES", "META_REELS"],
    CAROUSEL: ["META_FEED"],
  },
};

function validateCreativeFormats(
  formats: CampaignCreativeFormatTemplate[],
  expectedProvider: CampaignTemplateProvider,
  templateId: string,
): string[] {
  const issues: string[] = [];
  const seenIds = new Set<string>();

  for (const format of formats ?? []) {
    if (!format.id.trim() || seenIds.has(format.id)) {
      issues.push(`Template "${templateId}" has a creative format with a missing or duplicate ID.`);
    }
    seenIds.add(format.id);

    if (format.provider !== expectedProvider) {
      issues.push(`Template "${templateId}" has a creative format assigned to the wrong provider.`);
    }
    if (format.placements.length === 0 ||
      format.placements.some((placement) => !SUPPORTED_CREATIVE_PLACEMENTS[expectedProvider][format.format].includes(placement))) {
      issues.push(`Template "${templateId}" has an unsupported ${expectedProvider} placement for ${format.format}.`);
    }
    const placementIds = new Set<string>();
    for (const requirement of format.placementRequirements ?? []) {
      if (!format.placements.includes(requirement.placement) || placementIds.has(requirement.placement) || requirement.aspectRatios.length === 0 || (requirement.minAssets !== undefined && requirement.minAssets < 0)) {
        issues.push(`Template "${templateId}" has invalid placement-specific requirements for ${format.format}.`);
      }
      placementIds.add(requirement.placement);
    }
    if (placementIds.size !== format.placements.length) issues.push(`Template "${templateId}" must define requirements for every placement.`);

    if (format.format === "SINGLE_IMAGE") {
      if (format.media.minAssets < 1 || format.media.aspectRatios.length === 0) {
        issues.push(`Template "${templateId}" image formats need at least one image and one aspect ratio.`);
      }
    } else if (format.format === "SINGLE_VIDEO") {
      if (format.media.minAssets < 0 ||
        format.media.aspectRatios.length === 0 ||
        (format.media.recommendedDurationSeconds !== undefined &&
          (format.media.recommendedDurationSeconds.min <= 0 ||
            format.media.recommendedDurationSeconds.max < format.media.recommendedDurationSeconds.min))) {
        issues.push(`Template "${templateId}" video formats need valid media, aspect ratios and duration recommendations.`);
      }
    } else if (format.format === "CAROUSEL") {
      const { minCards, maxCards, cards } = format.media;
      const maximumCardsAllowed = format.media.maxCardsWithMultiShareOptimization ?? maxCards;
      if (
        minCards < 2 ||
        maxCards < minCards ||
        maximumCardsAllowed < maxCards ||
        maximumCardsAllowed > 10 ||
        cards.length < minCards ||
        cards.length > maximumCardsAllowed
      ) {
        issues.push(`Template "${templateId}" carousel card counts do not satisfy the configured limits.`);
      }
      cards.forEach((card, index) => {
        if (card.position !== index + 1 || card.media.aspectRatios.length === 0) {
          issues.push(`Template "${templateId}" carousel cards must be ordered and define media aspect ratios.`);
        }
        if (card.destinationUrl) {
          try {
            const destination = new URL(card.destinationUrl);
            if (destination.protocol !== "http:" && destination.protocol !== "https:") {
              issues.push(`Template "${templateId}" carousel card destinations must use HTTP or HTTPS.`);
            }
          } catch {
            issues.push(`Template "${templateId}" carousel card destinations must be valid URLs.`);
          }
        }
      });
    }
  }

  return issues;
}

const GOOGLE_TARGETING_PLACEMENTS: readonly GoogleAdsPlacementSuggestion[] = [
  "GOOGLE_SEARCH_NETWORK", "GOOGLE_DISPLAY_NETWORK", "GOOGLE_DEMAND_GEN",
  "GOOGLE_APP_CAMPAIGN", "GOOGLE_AUTOMATED_INVENTORY",
];
const META_TARGETING_PLACEMENTS: readonly MetaAdsPlacementSuggestion[] = [
  "META_FEED", "META_STORIES", "META_REELS", "META_MARKETPLACE",
];

function validateTargetingSuggestions(
  suggestions: CampaignTargetingSuggestions | undefined,
  provider: "googleAds" | "metaAds",
  templateId: string,
): string[] {
  const issues: string[] = [];
  if (!suggestions) return [`Template "${templateId}" is missing ${provider} targeting suggestions at its hierarchy level.`];
  if (suggestions.provider !== provider || suggestions.recommendationOnly !== true) {
    issues.push(`Template "${templateId}" targeting suggestions must be recommendation-only and match ${provider}.`);
  }
  if (!Array.isArray(suggestions.audiencePersonas) || suggestions.audiencePersonas.length === 0 ||
    suggestions.audiencePersonas.some((persona) =>
      !persona.id.trim() || !persona.title.trim() || !persona.persona.trim() ||
      !persona.rationale.trim() || !Array.isArray(persona.interestThemes))) {
    issues.push(`Template "${templateId}" needs editable audience persona guidance with a rationale.`);
  }
  if (!suggestions.location || suggestions.location.recommendationOnly !== true ||
    !Array.isArray(suggestions.location.values)) {
    issues.push(`Template "${templateId}" location guidance must be recommendation-only and include a values array.`);
  } else if (suggestions.location.source === "NEEDS_ADVERTISER_INPUT" && suggestions.location.values.length > 0) {
    issues.push(`Template "${templateId}" cannot include location values without saved-profile or campaign input.`);
  }
  if (!suggestions.demographics || suggestions.demographics.recommendationOnly !== true ||
    suggestions.demographics.source !== "ADVERTISER_INPUT_ONLY" ||
    !Array.isArray(suggestions.demographics.ageRanges) ||
    !Array.isArray(suggestions.demographics.genders)) {
    issues.push(`Template "${templateId}" demographic guidance must be advertiser-supplied and recommendation-only.`);
  }
  const allowed = provider === "googleAds"
    ? GOOGLE_TARGETING_PLACEMENTS as readonly string[]
    : META_TARGETING_PLACEMENTS as readonly string[];
  if (!Array.isArray(suggestions.placements) || suggestions.placements.length === 0 ||
    suggestions.placements.some((placement) => !allowed.includes(placement))) {
    issues.push(`Template "${templateId}" has missing or provider-incompatible targeting placement suggestions.`);
  }
  return issues;
}

/**
 * Validates the nested catalog contract at the API boundary. Catalog entries are
 * static defaults today; validating them here prevents an incomplete hierarchy
 * from being returned to the builder if a future edit bypasses the typed helper.
 */
/**
 * Validates strategic content separately from executable provider payloads.
 * Planning suggestions are never promoted into active targeting by this schema.
 */
export function validateCampaignTemplateMarketingPlaybook(
  template: CampaignStarterTemplate,
): string[] {
  const playbook = template.marketingPlaybook;
  if (!playbook) return [];
  const issues: string[] = [];
  const add = (message: string) => issues.push(`Template "${template.id}" playbook: ${message}`);

  if (playbook.schemaVersion !== 1 || !playbook.verticalId || !playbook.useCaseId.trim() || !playbook.useCaseLabel.trim()) add("schema version, vertical and use-case identity are required.");
  if (!playbook.businessFit.summary.trim() || !playbook.businessFit.productCategories.length || !playbook.businessFit.businessModels.length) add("business fit needs a summary, product categories and business models.");
  if (!playbook.strategy.businessProblem.trim() || !playbook.strategy.primaryAction.trim() || !playbook.strategy.whyThisFits.trim() || !playbook.strategy.whenToUse.length || !playbook.strategy.whenNotToUse.length || !playbook.strategy.messageAngles.length) add("strategy must include the problem, action, rationale, fit boundaries and message angles.");
  if (!playbook.audienceSegments.length || playbook.audienceSegments.some(segment => !segment.id.trim() || !segment.label.trim() || !segment.intent.trim() || !segment.rationale.trim())) add("audience segments need a distinct label, intent and rationale.");
  if (!playbook.creativePlan.concept.trim() || !playbook.creativePlan.copyApproach.trim() || !playbook.creativePlan.formatRecommendations.length || !playbook.creativePlan.requiredAssets.length) add("creative plan must define a concept, copy approach, formats and assets.");
  if (!playbook.setupRequirements.length || playbook.setupRequirements.some(requirement => !requirement.id.trim() || !requirement.label.trim() || !requirement.whyNeeded.trim())) add("setup requirements must explain what is needed and why.");
  if (!playbook.measurement.primaryOutcome.trim() || !playbook.measurement.supportingMetrics.length || !playbook.measurement.trackingRequirements.length) add("measurement plan must define an outcome, metrics and tracking requirements.");

  const google = playbook.providerPlans.googleAds;
  if (google) {
    if (google.availability !== "SUPPORTED" || !template.providers.includes("googleAds")) add("Google can be marked supported only when it is in the executable provider list.");
    if (google.campaignType !== template.googleCampaignType || google.performanceGoal !== template.googlePerformanceGoal) add("Google campaign type and performance goal must match the provider configuration.");
    if (!google.destinationIntent.trim() || !google.prerequisites.length) add("Google plan needs a destination intent and prerequisites.");
    if (google.campaignType === "PERFORMANCE_MAX") {
      if (!google.assetGroup || (google.adGroups?.length ?? 0) > 0) add("Performance Max must define an Asset Group plan, not standard Ad Groups.");
    } else if (!google.adGroups?.length) add("a supported non-Performance Max plan needs at least one purposeful Ad Group.");
    for (const group of google.adGroups ?? []) {
      if (!group.id.trim() || !group.name.trim() || !group.purpose.trim() || !group.rationale.trim() || !group.keywordThemes.length || group.keywordThemesRecommendationOnly !== true) add("Google Ad Group plans need purpose, rationale and recommendation-only keyword themes.");
    }
  } else if (template.providers.includes("googleAds")) {
    add("a Google provider template needs a matching Google playbook plan.");
  }

  const meta = playbook.providerPlans.metaAds;
  if (meta) {
    if (!meta.rationale.trim() || !meta.destinationIntent.trim() || !meta.prerequisites.length) add("Meta plan needs rationale, destination intent and prerequisites.");
    if (meta.availability === "PREVIEW_ONLY" && template.providers.includes("metaAds")) add("preview-only Meta plans must not appear in the executable provider list.");
    if (meta.availability === "SUPPORTED" && !template.providers.includes("metaAds")) add("supported Meta plans must appear in the executable provider list.");
  }

  const hierarchyGroups = template.hierarchy.campaign.googleAds?.adGroups ?? [];
  if (google?.adGroups) {
    if (hierarchyGroups.length !== google.adGroups.length) add("generated Google Ad Groups must match the documented provider plan.");
    for (const planned of google.adGroups) {
      const group = hierarchyGroups.find(candidate => candidate.id === `${template.id}-google-${planned.id}`);
      if (!group || group.strategy?.recommendationOnly !== true || group.strategy.keywordThemes.join("|") !== planned.keywordThemes.join("|") || group.strategy.purpose !== planned.purpose) {
        add(`Google Ad Group "${planned.id}" does not preserve its rationale and recommendation-only themes.`);
      }
    }
  }
  return issues;
}

export function validateCampaignTemplateHierarchy(

  template: CampaignStarterTemplate,
): string[] {
  const issues: string[] = [];
  const campaign = template.hierarchy?.campaign;

  if (!campaign) return [`Template "${template.id}" has no campaign hierarchy.`];
  if (!campaign.name.trim() || !campaign.description.trim()) {
    issues.push(`Template "${template.id}" campaign hierarchy needs a name and description.`);
  }
  if (campaign.name !== template.name || campaign.description !== template.description) {
    issues.push(`Template "${template.id}" campaign hierarchy name/description do not match the legacy fields.`);
  }
  if (campaign.objective !== template.objective) {
    issues.push(`Template "${template.id}" hierarchy objective does not match its legacy objective.`);
  }

  const hasGoogle = template.providers.includes("googleAds");
  if (hasGoogle && !campaign.googleAds) {
    issues.push(`Template "${template.id}" is missing its Google Ads campaign configuration.`);
  }
  if (!hasGoogle && campaign.googleAds) {
    issues.push(`Template "${template.id}" has a Google Ads configuration but does not list that provider.`);
  }
  if (campaign.googleAds) {
    if (campaign.googleAds.campaignType !== template.googleCampaignType) {
      issues.push(`Template "${template.id}" Google campaign type is inconsistent.`);
    }
    if (campaign.googleAds.campaignType === "PERFORMANCE_MAX") {
      if (campaign.googleAds.adGroups.length > 0) {
        issues.push(`Template "${template.id}" Performance Max must use asset groups, not standard ad groups.`);
      }
      if (!campaign.googleAds.assetGroups?.length) {
        issues.push(`Template "${template.id}" Performance Max must contain at least one asset group.`);
      }
      for (const assetGroup of campaign.googleAds.assetGroups ?? []) {
        issues.push(...validateTargetingSuggestions(assetGroup.targetingSuggestions, "googleAds", template.id));
        if (!assetGroup.id.trim() || !assetGroup.name.trim()) {
          issues.push(`Template "${template.id}" Performance Max asset groups need an ID and name.`);
        }
        if (assetGroup.headlines.length < 3 || assetGroup.headlines.length > 15 ||
          assetGroup.headlines.some((headline) => !headline.trim() || headline.length > 30)) {
          issues.push(`Template "${template.id}" Performance Max asset groups need 3–15 headlines of at most 30 characters each.`);
        }
        if (assetGroup.longHeadlines.length < 1 || assetGroup.longHeadlines.length > 5 ||
          assetGroup.longHeadlines.some((headline) => !headline.trim() || headline.length > 90)) {
          issues.push(`Template "${template.id}" Performance Max asset groups need 1–5 long headlines of at most 90 characters each.`);
        }
        if (assetGroup.descriptions.length < 2 || assetGroup.descriptions.length > 5 ||
          assetGroup.descriptions.some((description) => !description.trim() || description.length > 90)) {
          issues.push(`Template "${template.id}" Performance Max asset groups need 2–5 descriptions of at most 90 characters each.`);
        }
        if (!assetGroup.businessName.trim()) {
          issues.push(`Template "${template.id}" Performance Max asset groups need a business name token.`);
        }
        if (assetGroup.mediaRequirements.length === 0 ||
          assetGroup.mediaRequirements.some((requirement) => requirement.minAssets < 0)) {
          issues.push(`Template "${template.id}" Performance Max asset groups need valid media requirements.`);
        }
      }
    } else if (campaign.googleAds.adGroups.length === 0) {
      issues.push(`Template "${template.id}" Google campaign must contain at least one ad group.`);
    }
    for (const group of campaign.googleAds.adGroups) {
      issues.push(...validateTargetingSuggestions(group.targetingSuggestions, "googleAds", template.id));
      if (!group.id.trim() || !group.name.trim() || group.ads.length === 0) {
        issues.push(`Template "${template.id}" Google ad groups need an ID, name and at least one ad.`);
      }
      for (const ad of group.ads) {
        if (!ad.id.trim() || ad.creativeRequirements.length === 0) {
          issues.push(`Template "${template.id}" Google ads need an ID and creative requirements.`);
        }
        if (!ad.creativeRequirements.some((requirement: CampaignTemplateCreativeRequirement) => requirement.kind === "TEXT")) {
          issues.push(`Template "${template.id}" Google ads need a text creative requirement.`);
        }
        if (campaign.googleAds.campaignType !== "SEARCH" &&
          !ad.creativeRequirements.some((requirement: CampaignTemplateCreativeRequirement) => requirement.kind === "IMAGE")) {
          issues.push(`Template "${template.id}" non-Search Google ads need an image creative requirement.`);
        }
        issues.push(...validateCreativeFormats(ad.creativeFormats, "googleAds", template.id));
        if (campaign.googleAds.campaignType === "SEARCH" && ad.creativeFormats.length > 0) {
          issues.push(`Template "${template.id}" Search ads must not advertise image, video or carousel formats.`);
        }
        if (campaign.googleAds.campaignType === "DISPLAY" &&
          !ad.creativeFormats.some((format) => format.format === "SINGLE_IMAGE")) {
          issues.push(`Template "${template.id}" Display ads need a supported single-image format.`);
        }
        if (campaign.googleAds.campaignType === "DEMAND_GEN" &&
          !["SINGLE_IMAGE", "SINGLE_VIDEO", "CAROUSEL"].every((requiredFormat) =>
            ad.creativeFormats.some((format) => format.format === requiredFormat),
          )) {
          issues.push(`Template "${template.id}" Demand Gen ads must expose image, video and carousel formats.`);
        }
      }
    }
  }

  const hasMeta = template.providers.includes("metaAds");
  if (hasMeta && !campaign.metaAds) {
    issues.push(`Template "${template.id}" is missing its Meta Ads campaign configuration.`);
  }
  if (!hasMeta && campaign.metaAds) {
    issues.push(`Template "${template.id}" has a Meta Ads configuration but does not list that provider.`);
  }
  if (campaign.metaAds) {
    if (campaign.metaAds.optimizationGoal !== template.metaOptimizationGoal) {
      issues.push(`Template "${template.id}" Meta optimization goal is inconsistent.`);
    }
    if (campaign.metaAds.adSets.length === 0) {
      issues.push(`Template "${template.id}" Meta campaign must contain at least one ad set.`);
    }
    for (const adSet of campaign.metaAds.adSets) {
      issues.push(...validateTargetingSuggestions(adSet.targetingSuggestions, "metaAds", template.id));
      if (!adSet.id.trim() || !adSet.name.trim() || adSet.ads.length === 0) {
        issues.push(`Template "${template.id}" Meta ad sets need an ID, name and at least one ad.`);
      }
      for (const ad of adSet.ads) {
        if (!ad.id.trim() || !ad.creativeRequirements.some((requirement) => requirement.kind === "IMAGE")) {
          issues.push(`Template "${template.id}" Meta ads need an ID and image creative requirement.`);
        }
        issues.push(...validateCreativeFormats(ad.creativeFormats, "metaAds", template.id));
        if (!["SINGLE_IMAGE", "SINGLE_VIDEO", "CAROUSEL"].every((requiredFormat) =>
          ad.creativeFormats.some((format) => format.format === requiredFormat),
        )) {
          issues.push(`Template "${template.id}" Meta ads must expose image, video and carousel formats.`);
        }
      }
    }
  }

  issues.push(...validateCampaignTemplateMarketingPlaybook(template));
  return issues;
}

export function searchCampaignTemplates(
  rawQuery: CampaignTemplateQuery,
): CampaignTemplateSearchResult {
  const query = validateCampaignTemplateQuery(rawQuery);
  const hierarchyIssues = CAMPAIGN_STARTER_TEMPLATES.flatMap(validateCampaignTemplateHierarchy);
  if (hierarchyIssues.length > 0) {
    throw new Error(`Invalid campaign template catalog hierarchy: ${hierarchyIssues.join(" ")}`);
  }
  // Product/service is often more specific than a saved business profile description.
  // Include it in matching without treating audience/offer copy as business facts.
  const matchingContext = [query.businessDescription, query.productOrService].filter(Boolean).join(" ");
  const industry = detectBusinessIndustry(
    matchingContext,
    query.businessName,
  );
  const verticalId = detectBusinessVertical(matchingContext, query.businessName);
  const searchTerm = query.query?.toLocaleLowerCase() ?? "";

  const templates = CAMPAIGN_STARTER_TEMPLATES
    .filter((item) => verticalId
      ? item.marketingPlaybook?.verticalId === verticalId || item.industry === "GENERAL"
      : industry === "GENERAL" || item.industry === industry || item.industry === "GENERAL")
    .filter((item) => !query.objective || item.objective === query.objective)
    .filter((item) => !query.provider || item.providers.includes(query.provider))
    .filter((item) => {
      if (!searchTerm) return true;
      const haystack = [
        item.name, item.description, item.industry, item.objective, item.googleCampaignType,
        item.marketingPlaybook?.useCaseLabel ?? "",
        item.marketingPlaybook?.strategy.businessProblem ?? "",
        ...item.tags,
      ].join(" ").toLocaleLowerCase();
      return haystack.includes(searchTerm);
    })
    .sort((left, right) => {
      const rank = (item: CampaignStarterTemplate) =>
        verticalId && item.marketingPlaybook?.verticalId === verticalId ? 0
          : item.industry === industry ? 1
            : item.industry === "GENERAL" ? 2 : 3;
      return rank(left) - rank(right) || left.name.localeCompare(right.name);
    });

  return {
    catalogVersion: CAMPAIGN_TEMPLATE_CATALOG_VERSION,
    matching: {
      industry,
      industryLabel: INDUSTRY_LABELS[industry],
      verticalId,
      method: "KEYWORD_RULES",
    },
    filters: {
      objective: query.objective ?? null,
      query: query.query ?? null,
      provider: query.provider ?? null,
    },
    totalCount: templates.length,
    templates,
  };
}

export function getCampaignTemplateById(
  templateId: string,
): CampaignStarterTemplate | undefined {
  return CAMPAIGN_STARTER_TEMPLATES.find((item) => item.id === templateId);
}
