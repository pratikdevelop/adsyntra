import {
  CAMPAIGN_STARTER_TEMPLATES,
  INDUSTRY_LABELS,
  collectCampaignTemplatePlaceholderTokens,
} from "./campaign-template.catalog.js";
import { getCampaignCapabilityRegistry } from "../campaign-capabilities/campaign-capability.registry.js";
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

export const CAMPAIGN_TEMPLATE_CATALOG_VERSION = "2.1.0";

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
  industry?: string;
  businessModel?: string;
  /** Product or service supplied in Template Finder; included in vertical matching. */
  productOrService?: string;
  targetCustomer?: string;
  differentiator?: string;
  workflow?: string;
  offer?: string;
  objective?: CampaignTemplateObjective;
  query?: string;
  provider?: CampaignTemplateProvider;
  browseAll?: boolean;
}


export interface CampaignTemplateRecommendation {
  templateId: string;
  rank: number;
  source: "AI_ASSISTED" | "KEYWORD_RULES";
  fitReason: string;
  matchedSignals: string[];
  requiredInputs: string[];
  provenance: string[];
}

export interface CampaignTemplateSearchResult {
  catalogVersion: string;
  matching: {
    industry: CampaignTemplateIndustry;
    industryLabel: string;
    verticalId: CampaignTemplateVerticalId | null;
    method: "KEYWORD_RULES" | "AI_ASSISTED";
    explanation: string;
  };
  filters: {
    objective: CampaignTemplateObjective | null;
    query: string | null;
    provider: CampaignTemplateProvider | null;
  };
  totalCount: number;
  templates: CampaignStarterTemplate[];
  recommendations: CampaignTemplateRecommendation[];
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
  if (/\b(healthcare|health care|clinic|dental|dentist|doctor|physician|medical clinic|physiotherapy|diagnostics?|hospital|therap(?:y|ist))\b/.test(value)) {
    return "HEALTHCARE";
  }
  if (/\b(salon|spa|beauty clinic|beauty studio|beauty|skincare|haircare|barbershop|gym|fitness|yoga studio|pilates|personal trainer|wellness studio)\b/.test(value)) {
    return "BEAUTY_FITNESS";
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
    ["targetCustomer", input.targetCustomer],
    ["differentiator", input.differentiator],
    ["workflow", input.workflow],
    ["offer", input.offer],
    ["industry", input.industry],
    ["businessModel", input.businessModel],
    ["query", input.query],
  ] as const) {
    if (value !== undefined && typeof value !== "string") {
      throw new CampaignTemplateValidationError(`${field} must be a string.`);
    }
  }

  const businessName = input.businessName?.trim() ?? "";
  const businessDescription = input.businessDescription.trim();
  const productOrService = input.productOrService?.trim() ?? "";
  const targetCustomer = input.targetCustomer?.trim() ?? "";
  const differentiator = input.differentiator?.trim() ?? "";
  const workflow = input.workflow?.trim() ?? "";
  const offer = input.offer?.trim() ?? "";
  const industryInput = input.industry?.trim() ?? "";
  const businessModel = input.businessModel?.trim() ?? "";
  const query = input.query?.trim() ?? "";

  if (businessName.length > 120) {
    throw new CampaignTemplateValidationError("businessName must not exceed 120 characters.");
  }
  if (businessDescription.length < 20) {
    throw new CampaignTemplateValidationError("businessDescription must contain at least 20 characters.");
  }
  if (businessDescription.length > 2_000) {
    throw new CampaignTemplateValidationError("businessDescription must not exceed 2000 characters.");
  }
  if (productOrService.length > 180 || targetCustomer.length > 180 ||
      differentiator.length > 180 || workflow.length > 180 || offer.length > 180) {
    throw new CampaignTemplateValidationError("productOrService, targetCustomer, differentiator, workflow and offer must not exceed 180 characters each.");
  }
  if (industryInput.length > 80 || businessModel.length > 80) {
    throw new CampaignTemplateValidationError("industry and businessModel must not exceed 80 characters.");
  }
  if (businessModel && !normalizeBusinessModel(businessModel)) {
    throw new CampaignTemplateValidationError("businessModel must be a supported model: ONLINE_ONLY, SERVICE_AREA, STORE_FRONT, HYBRID, B2B or B2C.");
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
    ...(targetCustomer ? { targetCustomer } : {}),
    ...(differentiator ? { differentiator } : {}),
    ...(workflow ? { workflow } : {}),
    ...(offer ? { offer } : {}),
    ...(industryInput ? { industry: industryInput } : {}),
    ...(businessModel ? { businessModel } : {}),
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
  if (!playbook) {
    return template.lifecycleStatus === "ACTIVE"
      ? [`Template "${template.id}" is active but has no marketing playbook.`]
      : [];
  }
  const issues: string[] = [];
  const add = (message: string) => issues.push(`Template "${template.id}" playbook: ${message}`);

  if (playbook.schemaVersion !== 2 || !playbook.version?.trim() ||
      playbook.lifecycleStatus !== template.lifecycleStatus || !playbook.verticalId ||
      !playbook.subIndustry?.trim() || !playbook.useCaseId.trim() || !playbook.useCaseLabel.trim()) {
    add("schema version 2, semantic version, lifecycle, sub-industry and use-case identity are required.");
  }
  if (!playbook.supportedObjectives?.includes(template.objective)) {
    add("supported objectives must explicitly include the template objective.");
  }
  if (!playbook.businessFit.summary.trim() || !playbook.businessFit.productCategories.length ||
      !playbook.businessFit.businessModels.length || !playbook.businessFit.notSuitableFor.length) {
    add("business fit needs a summary, product categories, business models and fit boundaries.");
  }
  if (!playbook.strategy.businessProblem.trim() || !playbook.strategy.primaryAction.trim() ||
      !playbook.strategy.whyThisFits.trim() || !playbook.strategy.whenToUse.length ||
      !playbook.strategy.whenNotToUse.length || playbook.strategy.messageAngles.length < 2) {
    add("strategy must include problem, action, rationale, use/avoid rules and at least two message angles.");
  }
  if (!playbook.audienceSegments.length || playbook.audienceSegments.some(segment =>
    !segment.id.trim() || !segment.label.trim() || !segment.intent.trim() ||
    !segment.rationale.trim() || segment.exclusionsToConsider.length === 0)) {
    add("audience segments need a label, intent, rationale and exclusion considerations.");
  }
  if (!playbook.creativePlan.concept.trim() || !playbook.creativePlan.copyApproach.trim() ||
      !playbook.creativePlan.destinationIntent.trim() ||
      !playbook.creativePlan.formatRecommendations.length || !playbook.creativePlan.requiredAssets.length) {
    add("creative plan must define concept, copy approach, destination, formats and assets.");
  }
  if (!playbook.setupRequirements.length || playbook.setupRequirements.some(requirement =>
    !requirement.id.trim() || !requirement.label.trim() || !requirement.whyNeeded.trim())) {
    add("setup requirements must explain what is needed and why.");
  }
  if (!playbook.measurement.primaryOutcome.trim() || !playbook.measurement.supportingMetrics.length ||
      !playbook.measurement.trackingRequirements.length) {
    add("measurement plan must define outcome, supporting metrics and tracking requirements.");
  }

  const google = playbook.providerPlans.googleAds;
  if (google) {
    if (google.availability !== "SUPPORTED" || !template.providers.includes("googleAds")) {
      add("Google can be supported only when it is in the executable provider list.");
    }
    if (google.campaignType !== template.googleCampaignType || google.performanceGoal !== template.googlePerformanceGoal) {
      add("Google campaign type and performance goal must match the provider configuration.");
    }
    if (!google.destinationIntent.trim() || !google.prerequisites.length) add("Google plan needs a destination intent and setup prerequisites.");
    if (google.campaignType === "PERFORMANCE_MAX") {
      if (!google.assetGroup || (google.adGroups?.length ?? 0) > 0) add("Performance Max must define an Asset Group plan and no standard Ad Groups.");
    } else if (!google.adGroups?.length) add("a supported non-Performance Max plan needs a purposeful Ad Group.");
    for (const group of google.adGroups ?? []) {
      const validMatchTypes = ["BROAD", "PHRASE", "EXACT"];
      if (!group.id.trim() || !group.name.trim() || !group.purpose.trim() || !group.rationale.trim() ||
          !group.keywordThemes.length || group.keywordThemesRecommendationOnly !== true ||
          !group.negativeKeywordRationale?.trim()) {
        add("Google Ad Group plans need purpose, rationale and recommendation-only keyword/negative-keyword guidance.");
      }
      if (!group.matchTypeOptions?.length ||
          group.matchTypeOptions.some(matchType => !validMatchTypes.includes(matchType)) ||
          !group.suggestedMatchType || !group.matchTypeOptions.includes(group.suggestedMatchType)) {
        add("Google Search keyword plans need supported match-type options and one suggested starting type.");
      }
    }
  } else if (template.providers.includes("googleAds")) {
    add("a Google provider template needs a matching Google playbook plan.");
  }

  const meta = playbook.providerPlans.metaAds;
  if (meta) {
    if (!meta.rationale.trim() || !meta.destinationIntent.trim() || !meta.prerequisites.length) add("Meta plan needs rationale, destination intent and prerequisites.");
    if (meta.availability === "PREVIEW_ONLY" && template.providers.includes("metaAds")) add("preview-only Meta plans must not appear in the executable provider list.");
    if (meta.availability === "SUPPORTED" && !template.providers.includes("metaAds")) add("supported Meta plans must appear in the executable provider list.");
    if (meta.availability === "PREVIEW_ONLY" && !meta.limitation?.trim()) add("preview-only Meta plans must explain the launch limitation.");
    const validMetaFormats = ["SINGLE_IMAGE", "SINGLE_VIDEO", "CAROUSEL"];
    if (meta.supportedCreativeFormats !== undefined &&
        (!Array.isArray(meta.supportedCreativeFormats) ||
         meta.supportedCreativeFormats.some(format => !validMetaFormats.includes(format)))) {
      add("Meta supported creative formats must use known provider formats.");
    }
    if (meta.previewOnlyCreativeFormats !== undefined &&
        (!Array.isArray(meta.previewOnlyCreativeFormats) ||
         meta.previewOnlyCreativeFormats.some(format => !validMetaFormats.includes(format)))) {
      add("Meta preview-only creative formats must use known provider formats.");
    }

    const validateMetaFormatDetails = (
      details: unknown,
      allowedFormats: CampaignCreativeFormat[] | undefined,
      label: string,
    ) => {
      if (details === undefined) return;
      if (!Array.isArray(details)) {
        add(`Meta ${label} format details must be an array.`);
        return;
      }
      for (const detail of details) {
        if (!detail || typeof detail !== "object" || Array.isArray(detail)) {
          add(`Meta ${label} format details contain an invalid record.`);
          continue;
        }
        const value = detail as Record<string, unknown>;
        const media = value.media && typeof value.media === "object" && !Array.isArray(value.media)
          ? value.media as Record<string, unknown>
          : null;
        const copy = value.copyRequirements && typeof value.copyRequirements === "object" && !Array.isArray(value.copyRequirements)
          ? value.copyRequirements as Record<string, unknown>
          : null;
        const expectedMediaKind = value.format === "SINGLE_IMAGE" ? "IMAGE"
          : value.format === "SINGLE_VIDEO" ? "VIDEO"
            : value.format === "CAROUSEL" ? "CAROUSEL" : null;
        const mediaRatiosValid = expectedMediaKind === "CAROUSEL"
          ? Boolean(Array.isArray(media?.cards) && media.cards.length > 0 &&
              media.cards.every((card) => {
                if (!card || typeof card !== "object" || Array.isArray(card)) return false;
                const cardMedia = (card as Record<string, unknown>).media;
                return Boolean(cardMedia && typeof cardMedia === "object" && !Array.isArray(cardMedia) &&
                  Array.isArray((cardMedia as Record<string, unknown>).aspectRatios) &&
                  ((cardMedia as Record<string, unknown>).aspectRatios as unknown[]).length > 0);
              }))
          : Boolean(Array.isArray(media?.aspectRatios) && media.aspectRatios.length > 0 &&
              media.aspectRatios.every((ratio) => typeof ratio === "string"));
        const mediaIsValid = Boolean(
          media &&
          media.kind === expectedMediaKind &&
          mediaRatiosValid &&
          (expectedMediaKind === "CAROUSEL"
            ? typeof media.minCards === "number" && typeof media.maxCards === "number" &&
              Array.isArray(media.cards) && media.cards.length >= media.minCards
            : typeof media.minAssets === "number" && media.minAssets >= 0),
        );
        const copyIsValid = Boolean(copy && [
          "primaryTextRequired", "headlineRequired", "descriptionRequired",
          "callToActionRequired", "destinationUrlRequired",
        ].every((key) => typeof copy[key] === "boolean"));
        const placementsAreValid = Array.isArray(value.placements) &&
          value.placements.length > 0 &&
          value.placements.every((placement) => typeof placement === "string") &&
          Array.isArray(value.placementRequirements) &&
          value.placementRequirements.length > 0 &&
          value.placementRequirements.every((requirement) =>
            Boolean(requirement && typeof requirement === "object" &&
              typeof (requirement as Record<string, unknown>).placement === "string" &&
              Array.isArray((requirement as Record<string, unknown>).aspectRatios) &&
              ((requirement as Record<string, unknown>).aspectRatios as unknown[]).length > 0),
          );
        if (
          typeof value.id !== "string" || !value.id.trim() ||
          value.provider !== "metaAds" ||
          !expectedMediaKind ||
          !allowedFormats?.includes(value.format as CampaignCreativeFormat) ||
          !["AD_FORMAT", "ASSET_INPUT"].includes(value.deliveryModel as string) ||
          !mediaIsValid || !copyIsValid || !placementsAreValid
        ) {
          add(`Meta ${label} format details must match the provider format contract and its declared availability.`);
        }
      }
    };
    validateMetaFormatDetails(meta.supportedCreativeFormatDetails, meta.supportedCreativeFormats, "supported");
    validateMetaFormatDetails(meta.previewOnlyCreativeFormatDetails, meta.previewOnlyCreativeFormats, "preview-only");
    if (meta.destinationType !== undefined &&
        !["WEBSITE", "INSTANT_FORM", "MESSAGING", "APP"].includes(meta.destinationType)) {
      add("Meta destination type must use a supported destination identifier.");
    }
    if (meta.availability === "SUPPORTED") {
      if (!meta.supportedCreativeFormats?.includes("SINGLE_IMAGE")) {
        add("Live-supported Meta templates must explicitly include the Single Image creative format.");
      }
      if (!["WEBSITE", "INSTANT_FORM"].includes(meta.destinationType ?? "")) {
        add("Live-supported template Meta plans must use the Website or Instant Form destination.");
      }
      if (meta.supportedCreativeFormats?.some(format => meta.previewOnlyCreativeFormats?.includes(format))) {
        add("Meta formats cannot be both launch-supported and preview-only.");
      }
    }
  }

  const hierarchyGroups = template.hierarchy.campaign.googleAds?.adGroups ?? [];
  if (google?.adGroups) {
    if (hierarchyGroups.length !== google.adGroups.length) add("generated Google Ad Groups must match the documented provider plan.");
    for (const planned of google.adGroups) {
      const group = hierarchyGroups.find(candidate => candidate.id === `${template.id}-google-${planned.id}`);
      const keywordRequirement = group?.keywordRequirements?.find(requirement => requirement.kind === "KEYWORDS");
      if (!group || group.strategy?.recommendationOnly !== true ||
          group.strategy.keywordThemes.join("|") !== planned.keywordThemes.join("|") ||
          group.strategy.purpose !== planned.purpose) {
        add(`Google Ad Group "${planned.id}" does not preserve its rationale and recommendation-only themes.`);
      }
      if (google.campaignType === "SEARCH" && (
          !keywordRequirement ||
          keywordRequirement.recommendationOnly !== true ||
          keywordRequirement.requiresAdvertiserReview !== true ||
          keywordRequirement.positiveThemes.join("|") !== planned.keywordThemes.join("|") ||
          keywordRequirement.negativeThemes.join("|") !== (planned.negativeKeywordThemes ?? []).join("|") ||
          keywordRequirement.suggestedMatchType !== (planned.suggestedMatchType ?? "PHRASE") ||
          keywordRequirement.matchTypeOptions.join("|") !== (planned.matchTypeOptions ?? ["BROAD", "PHRASE", "EXACT"]).join("|")
        )) {
        add(`Google Search Ad Group "${planned.id}" does not preserve the typed, review-only keyword requirement.`);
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
  if (typeof campaign.name !== "string" || !campaign.name.trim() ||
      typeof campaign.description !== "string" || !campaign.description.trim()) {
    issues.push(`Template "${template.id}" campaign hierarchy needs a name and description.`);
  }
  if (typeof campaign.name === "string" && typeof campaign.description === "string" &&
      (campaign.name !== template.name || campaign.description !== template.description)) {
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
        if (assetGroup.searchThemes.length > 0 && assetGroup.searchThemesRecommendationOnly !== true) {
          issues.push(`Template "${template.id}" Performance Max search themes must remain recommendation-only and distinct from Search keywords.`);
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
      const keywordRequirements = group.keywordRequirements ?? [];
      if (campaign.googleAds.campaignType === "SEARCH" &&
          (group.strategy?.keywordThemes.length ?? 0) > 0 && keywordRequirements.length !== 1) {
        issues.push(`Template "${template.id}" Google Search ad groups need exactly one typed keyword recommendation requirement.`);
      }
      if (campaign.googleAds.campaignType !== "SEARCH" && keywordRequirements.length > 0) {
        issues.push(`Template "${template.id}" must not expose Search keyword requirements for a non-Search campaign type.`);
      }
      for (const requirement of keywordRequirements) {
        const allowedMatchTypes = ["BROAD", "PHRASE", "EXACT"];
        if (!requirement.id.trim() || requirement.kind !== "KEYWORDS" ||
            requirement.positiveThemes.length === 0 ||
            requirement.positiveThemes.some(theme => !theme.trim()) ||
            requirement.negativeThemes.some(theme => !theme.trim()) ||
            requirement.recommendationOnly !== true ||
            requirement.requiresAdvertiserReview !== true ||
            !requirement.rationale.trim() ||
            requirement.matchTypeOptions.length === 0 ||
            requirement.matchTypeOptions.some(matchType => !allowedMatchTypes.includes(matchType)) ||
            !requirement.matchTypeOptions.includes(requirement.suggestedMatchType) ||
            requirement.positiveThemes.join("|") !== (group.strategy?.keywordThemes ?? []).join("|")) {
          issues.push(`Template "${template.id}" has an invalid or pre-approved Google Search keyword requirement.`);
        }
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
        const metaPlan = template.marketingPlaybook?.providerPlans.metaAds;
        if (metaPlan?.availability === "SUPPORTED") {
          if (!metaPlan.supportedCreativeFormats?.length ||
              ad.creativeFormats.some((format) => !metaPlan.supportedCreativeFormats?.includes(format.format))) {
            issues.push(`Template "${template.id}" Meta hierarchy contains a creative format that is not launch-supported by its provider plan.`);
          }
          if (ad.format !== "SINGLE_IMAGE" || !metaPlan.supportedCreativeFormats?.includes("SINGLE_IMAGE")) {
            issues.push(`Template "${template.id}" live-supported Meta plans must use the declared Single Image creative path.`);
          }
        }
      }
    }
  }

  issues.push(...validateCampaignTemplateMarketingPlaybook(template));
  return issues;
}

function normalizeIndustryInput(value: string | undefined): CampaignTemplateIndustry | undefined {
  const normalized = value?.trim().toUpperCase().replace(/[ -]+/g, "_");
  if (!normalized) return undefined;
  const aliases: Record<string, CampaignTemplateIndustry> = {
    ECOMMERCE: "ECOMMERCE", E_COMMERCE: "ECOMMERCE", ECOMMERCE_GENERAL: "ECOMMERCE", RETAIL: "ECOMMERCE",
    APPAREL: "ECOMMERCE", APPAREL_FASHION: "ECOMMERCE", FASHION: "ECOMMERCE",
    LOCAL_SERVICES: "LOCAL_SERVICES", SERVICE: "LOCAL_SERVICES", SERVICES: "LOCAL_SERVICES", HOME_SERVICES: "LOCAL_SERVICES",
    FOOD_AND_BEVERAGE: "HOSPITALITY",
    BEAUTY: "BEAUTY",
    FITNESS: "SPORTS",
    BEAUTY_FITNESS: "BEAUTY",
    HEALTHCARE: "HEALTHCARE",
    EDUCATION: "EDUCATION", REAL_ESTATE: "REAL_ESTATE", PROPERTY: "REAL_ESTATE",
    SAAS: "SAAS", SOFTWARE: "SAAS", HOSPITALITY: "HOSPITALITY", GENERAL: "GENERAL", GENERAL_FALLBACK: "GENERAL",
  };
  if (aliases[normalized]) return aliases[normalized];
  if (Object.prototype.hasOwnProperty.call(INDUSTRY_LABELS, normalized)) {
    return normalized as CampaignTemplateIndustry;
  }
  return undefined;
}

function normalizeVerticalInput(value: string | undefined): CampaignTemplateVerticalId | undefined {
  const normalized = value?.trim().toUpperCase().replace(/[ -]+/g, "_");
  if (!normalized) return undefined;
  const aliases: Record<string, CampaignTemplateVerticalId> = {
    APPAREL: "APPAREL_FASHION",
    APPAREL_FASHION: "APPAREL_FASHION",
    FASHION: "APPAREL_FASHION",
    ECOMMERCE_GENERAL: "ECOMMERCE_GENERAL",
    LOCAL_SERVICES: "LOCAL_SERVICES",
    HOME_SERVICES: "LOCAL_SERVICES",
    HEALTHCARE: "HEALTHCARE",
    CLINIC: "HEALTHCARE",
    BEAUTY: "BEAUTY_FITNESS",
    BEAUTY_FITNESS: "BEAUTY_FITNESS",
    SPORTS: "BEAUTY_FITNESS",
    FITNESS: "BEAUTY_FITNESS",
    FOOD_AND_BEVERAGE: "HOSPITALITY",
    EDUCATION: "EDUCATION",
    REAL_ESTATE: "REAL_ESTATE",
    SAAS: "SAAS",
    HOSPITALITY: "HOSPITALITY",
    GENERAL: "GENERAL_FALLBACK",
    GENERAL_FALLBACK: "GENERAL_FALLBACK",
  };
  return aliases[normalized];
}

function normalizeBusinessModel(value: string | undefined): string | undefined {
  const normalized = value?.trim().toUpperCase().replace(/[ -]+/g, "_");
  if (!normalized) return undefined;
  const aliases: Record<string, string> = {
    ONLINE: "ONLINE_ONLY", ONLINE_ONLY: "ONLINE_ONLY", ECOMMERCE: "ONLINE_ONLY",
    E_COMMERCE: "ONLINE_ONLY", INTERNET_STORE: "ONLINE_ONLY",
    SERVICE_AREA: "SERVICE_AREA", SERVICE_AREA_BUSINESS: "SERVICE_AREA",
    FIELD_SERVICE: "SERVICE_AREA", MOBILE_SERVICE: "SERVICE_AREA",
    STORE: "STORE_FRONT", STOREFRONT: "STORE_FRONT", STORE_FRONT: "STORE_FRONT",
    PHYSICAL_STORE: "STORE_FRONT", PHYSICAL_STOREFRONT: "STORE_FRONT",
    "PHYSICAL STOREFRONT": "STORE_FRONT", RETAIL: "STORE_FRONT",
    HYBRID: "HYBRID", OMNICHANNEL: "HYBRID",
    ONLINE_ONLY_BUSINESS: "ONLINE_ONLY",
    ONLINE_AND_PHYSICAL_BUSINESS: "HYBRID",
    B2B: "B2B", BUSINESS_TO_BUSINESS: "B2B",
    B2C: "B2C", BUSINESS_TO_CONSUMER: "B2C",
  };
  return aliases[normalized];
}

function buildRulesRecommendations(
  query: CampaignTemplateQuery,
  templates: CampaignStarterTemplate[],
): CampaignTemplateRecommendation[] {
  const provenance = [
    query.businessName ? "Advertiser-supplied business name" : undefined,
    query.businessDescription ? "Advertiser-supplied business description" : undefined,
    query.productOrService ? "Advertiser-supplied product/service" : undefined,
    query.targetCustomer ? "Advertiser-supplied ideal customer" : undefined,
    query.differentiator ? "Advertiser-supplied differentiator" : undefined,
    query.workflow ? "Advertiser-supplied workflow" : undefined,
    query.offer ? "Advertiser-supplied offer" : undefined,
    query.industry ? "Advertiser-supplied industry" : undefined,
    query.businessModel ? "Advertiser-supplied business model" : undefined,
  ].filter((value): value is string => Boolean(value));
  const context = [
    query.businessName, query.businessDescription, query.productOrService, query.industry, query.businessModel,
  ].filter(Boolean).join(" ").toLowerCase();

  return templates.map((template, index) => {
    const playbook = template.marketingPlaybook;
    const matchedSignals = [
      ...(playbook?.businessFit.productCategories.filter(category => context.includes(category.toLowerCase())) ?? []),
      ...template.tags.filter(tag => context.includes(tag.toLowerCase())),
      ...(query.industry ? [`Industry: ${query.industry}`] : []),
      ...(query.objective ? [`Objective: ${query.objective}`] : []),
      ...(query.businessModel ? [`Business model: ${query.businessModel}`] : []),
    ];
    return {
      templateId: template.id,
      rank: index + 1,
      source: "KEYWORD_RULES" as const,
      fitReason: playbook?.strategy.whyThisFits ??
        "General fallback only: confirm the business offering, goal and destination before use.",
      matchedSignals: [...new Set(matchedSignals)],
      requiredInputs: playbook?.setupRequirements
        .filter(requirement => requirement.requiredBeforeLaunch)
        .map(requirement => requirement.label) ?? [],
      provenance,
    };
  });
}

export function validateCampaignTemplateCatalog(): string[] {
  const issues: string[] = [];
  const ids = new Set<string>();
  const useCases = new Set<string>();
  const registry = getCampaignCapabilityRegistry();
  const googleCapabilities = registry.providers.find(provider => provider.provider === "googleAds")?.campaignTypes ?? [];

  for (const template of CAMPAIGN_STARTER_TEMPLATES) {
    if (ids.has(template.id)) issues.push(`Duplicate campaign template ID "${template.id}".`);
    ids.add(template.id);
    if (template.lifecycleStatus !== "ACTIVE") continue;

    if (!template.version.trim()) issues.push(`Active template "${template.id}" needs a version.`);
    if (!template.marketingPlaybook) {
      issues.push(`Active template "${template.id}" needs a marketing playbook.`);
      continue;
    }
    const playbook = template.marketingPlaybook;
    const useCaseKey = `${playbook.verticalId}:${playbook.useCaseId}`;
    const allowedPlaceholderInputKeys = new Set([
      "businessName", "industry", "location", "serviceAreas", "productOrService",
      "targetCustomer", "differentiator", "workflow", "offer",
    ]);
    const placeholderMappings = playbook.placeholderInputs ?? [];
    for (const token of collectCampaignTemplatePlaceholderTokens(template)) {
      const mapping = placeholderMappings.find(
        candidate => candidate.token.trim().toLocaleLowerCase() === token.trim().toLocaleLowerCase(),
      );
      if (!mapping) {
        issues.push(`Active template "${template.id}" has placeholder [${token}] without an explicit input mapping.`);
        continue;
      }
      if (!allowedPlaceholderInputKeys.has(mapping.inputKey)) {
        issues.push(`Active template "${template.id}" maps [${token}] to an unsupported input key.`);
      }
      if (!playbook.setupRequirements.some(requirement => requirement.id === mapping.setupRequirementId)) {
        issues.push(`Active template "${template.id}" maps [${token}] to missing setup requirement "${mapping.setupRequirementId}".`);
      }
    }

    if (useCases.has(useCaseKey)) issues.push(`Duplicate active playbook use case "${useCaseKey}".`);
    useCases.add(useCaseKey);

    issues.push(...validateCampaignTemplateHierarchy(template));
    if (playbook.lifecycleStatus !== "ACTIVE") {
      issues.push(`Active template "${template.id}" has a non-active playbook lifecycle.`);
    }
    if (playbook.schemaVersion !== 2 || playbook.version !== template.version) {
      issues.push(`Active template "${template.id}" must use the current versioned playbook schema.`);
    }
    if (!playbook.supportedObjectives?.includes(template.objective)) {
      issues.push(`Active template "${template.id}" does not declare its objective in supportedObjectives.`);
    }
    if (template.googleHeadlines.length === 0 || template.googleDescriptions.length === 0 ||
        !template.metaPrimaryText.trim() || !template.metaHeadline.trim() ||
        !template.metaDescription.trim() || !template.creative.visualDirection.trim() ||
        !template.creative.imagePrompt.trim()) {
      issues.push(`Active template "${template.id}" has incomplete explicit source copy or creative content.`);
    }
    const isPerformanceMax = template.googleCampaignType === "PERFORMANCE_MAX";
    const maximumDescriptions = isPerformanceMax ? 5 : 4;
    if (template.googleHeadlines.length < 3 || template.googleHeadlines.length > 15 ||
        template.googleHeadlines.some(headline => !headline.trim() || headline.length > 30)) {
      issues.push(`Active template "${template.id}" must contain 3–15 Google headlines of at most 30 characters each.`);
    }
    if (isPerformanceMax && !template.googleHeadlines.some(headline => headline.length <= 15)) {
      issues.push(`Performance Max template "${template.id}" must include at least one short headline of 15 characters or fewer.`);
    }
    if (template.googleDescriptions.length < 2 || template.googleDescriptions.length > maximumDescriptions ||
        template.googleDescriptions.some(description => !description.trim() || description.length > 90)) {
      issues.push(`Active template "${template.id}" must contain 2–${maximumDescriptions} Google descriptions of at most 90 characters each.`);
    }
    const longHeadlines = template.googleLongHeadlines ?? [];
    if (isPerformanceMax && (longHeadlines.length < 1 || longHeadlines.length > 5)) {
      issues.push(`Performance Max template "${template.id}" must contain 1–5 long headlines.`);
    }
    if (longHeadlines.some(headline => !headline.trim() || headline.length > 90)) {
      issues.push(`Active template "${template.id}" has Google long headlines exceeding 90 characters.`);
    }

    if (template.providers.includes("googleAds")) {
      const capability = googleCapabilities.find(item => item.builderCampaignType === template.googleCampaignType);
      if (!capability) {
        issues.push(`Active template "${template.id}" uses unregistered Google campaign type "${template.googleCampaignType}".`);
      } else {
        if (capability.operations.create.status !== "IMPLEMENTED_IN_SOURCE") {
          issues.push(`Active template "${template.id}" uses Google ${template.googleCampaignType}, whose create operation is not implemented in the source registry.`);
        }
        const goals = capability.options?.performanceGoals ?? [];
        if (goals.length && !goals.some(option => option.value === template.googlePerformanceGoal)) {
          issues.push(`Active template "${template.id}" uses unregistered Google performance goal "${template.googlePerformanceGoal}".`);
        }
      }
    }
    if (template.providers.includes("metaAds")) {
      const plan = playbook.providerPlans.metaAds;
      if (!plan || plan.availability !== "SUPPORTED") {
        issues.push(`Active template "${template.id}" advertises Meta execution without a supported Meta plan.`);
      }
    }
  }
  return issues;
}

export function searchCampaignTemplates(
  rawQuery: CampaignTemplateQuery,
): CampaignTemplateSearchResult {
  const query = validateCampaignTemplateQuery(rawQuery);
  const catalogIssues = validateCampaignTemplateCatalog();
  if (catalogIssues.length > 0) {
    throw new Error(`Invalid campaign template catalog: ${catalogIssues.join(" ")}`);
  }

  const matchingContext = [
    query.businessDescription, query.productOrService,
  ].filter(Boolean).join(" ");
  const detectedVertical = detectBusinessVertical(matchingContext, query.businessName);
  const explicitIndustry = normalizeIndustryInput(query.industry);
  const industry = explicitIndustry ?? detectBusinessIndustry(matchingContext, query.businessName);
  const explicitVertical = normalizeVerticalInput(query.industry);
  const broadIndustries: readonly CampaignTemplateIndustry[] = [
    "ECOMMERCE", "LOCAL_SERVICES", "HEALTHCARE", "BEAUTY", "SPORTS", "EDUCATION", "REAL_ESTATE", "SAAS", "HOSPITALITY", "FOOD_AND_BEVERAGE", "GENERAL",
  ];
  const explicitUnsupportedIndustry = Boolean(
    explicitIndustry && !broadIndustries.includes(explicitIndustry) && !explicitVertical,
  );
  const verticalId = explicitVertical ?? (
    explicitUnsupportedIndustry ? "GENERAL_FALLBACK" : detectedVertical ?? (
      industry === "ECOMMERCE" ? "ECOMMERCE_GENERAL"
        : industry === "LOCAL_SERVICES" ? "LOCAL_SERVICES"
          : industry === "HEALTHCARE" ? "HEALTHCARE"
            : industry === "BEAUTY" || industry === "SPORTS" ? "BEAUTY_FITNESS"
              : industry === "EDUCATION" ? "EDUCATION"
                : industry === "REAL_ESTATE" ? "REAL_ESTATE"
                  : industry === "SAAS" ? "SAAS"
                    : industry === "HOSPITALITY" || industry === "FOOD_AND_BEVERAGE" ? "HOSPITALITY"
                      : null
    )
  );
  const businessModel = normalizeBusinessModel(query.businessModel);
  const searchTerm = query.query?.toLocaleLowerCase() ?? "";
  const browseAll = query.browseAll === true;

  const templates = CAMPAIGN_STARTER_TEMPLATES
    .filter(item => item.lifecycleStatus === "ACTIVE")
    .filter(item => {
      if (browseAll) return true;
      const itemVertical = item.marketingPlaybook?.verticalId;
      if (verticalId) return itemVertical === verticalId;
      // Recognised but unsupported industries must not receive unrelated playbooks.
      return itemVertical === "GENERAL_FALLBACK";
    })
    .filter(item => !query.objective ||
      (item.marketingPlaybook?.supportedObjectives?.includes(query.objective) ?? item.objective === query.objective))
    .filter(item => !query.provider ||
      (query.provider === "metaAds"
        ? Boolean(item.marketingPlaybook?.providerPlans.metaAds)
        : item.providers.includes(query.provider)))
    .filter(item => {
      if (browseAll || !businessModel) return true;
      const supportedModels = item.marketingPlaybook?.businessFit.businessModels ?? [];
      return supportedModels.includes(businessModel) || item.marketingPlaybook?.verticalId === "GENERAL_FALLBACK";
    })
    .filter(item => {
      if (!searchTerm) return true;
      const playbook = item.marketingPlaybook;
      const haystack = [
        item.name, item.description, item.industry, item.objective, item.googleCampaignType,
        playbook?.useCaseLabel ?? "", playbook?.strategy.businessProblem ?? "",
        ...(playbook?.businessFit.productCategories ?? []), ...item.tags,
      ].join(" ").toLocaleLowerCase();
      return haystack.includes(searchTerm);
    })
    .sort((left, right) => {
      const rank = (item: CampaignStarterTemplate) => {
        if (verticalId && item.marketingPlaybook?.verticalId === verticalId) return 0;
        if (item.marketingPlaybook?.verticalId === "GENERAL_FALLBACK") return browseAll ? 3 : 2;
        if (businessModel && item.marketingPlaybook?.businessFit.businessModels.includes(businessModel)) return 1;
        return browseAll ? 2 : 1;
      };
      return rank(left) - rank(right) || left.name.localeCompare(right.name);
    });

  const recommendations = buildRulesRecommendations(query, templates);
  return {
    catalogVersion: CAMPAIGN_TEMPLATE_CATALOG_VERSION,
    matching: {
      industry,
      industryLabel: INDUSTRY_LABELS[industry],
      verticalId: verticalId ?? "GENERAL_FALLBACK",
      method: "KEYWORD_RULES",
      explanation: browseAll
        ? "Showing all active catalog templates across industries and business models. Review any domain-compatibility warnings before use."
        : verticalId && verticalId !== "GENERAL_FALLBACK"
          ? `Rules-based match for ${verticalId.replace(/_/g, " ").toLowerCase()}; only active playbooks with compatible objective and business model metadata are shown.`
          : industry !== "GENERAL"
            ? `No dedicated playbook is currently available for the detected ${INDUSTRY_LABELS[industry]} category. The clearly labelled General fallback is shown instead.`
            : "No specific vertical was identified. The clearly labelled General fallback is shown; confirm the business and customer inputs before building.",
    },
    filters: {
      objective: query.objective ?? null,
      query: query.query ?? null,
      provider: query.provider ?? null,
    },
    totalCount: templates.length,
    templates,
    recommendations,
  };
}


export function getCampaignTemplateById(
  templateId: string,
): CampaignStarterTemplate | undefined {
  return CAMPAIGN_STARTER_TEMPLATES.find((item) => item.id === templateId);
}
