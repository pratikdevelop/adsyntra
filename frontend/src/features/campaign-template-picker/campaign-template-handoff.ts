import type {
  CampaignStarterTemplate,
  CampaignTemplateHandoffPayload,
  CampaignCreativeFormatTemplate,
  CampaignCreativeFormatSummary,
  CampaignTemplateHierarchy,
  CampaignTemplatePersonalizationData,
  CampaignTemplateMarketingPlaybook,
  CampaignTemplateProvider,
} from "./campaign-template-picker.types";
import type { OnboardingCampaignAssetReference } from "../campaign-builder/onboarding-asset-handoff";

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

const TEMPLATE_HANDOFF_STORAGE_PREFIX = "adsyntra:campaign-template-handoff:";
const TEMPLATE_OBJECTIVES = [
  "SALES",
  "LEADS",
  "WEBSITE_TRAFFIC",
  "AWARENESS",
  "ENGAGEMENT",
  "APP_PROMOTION",
] as const;
const TEMPLATE_PLACEMENTS = [
  "GOOGLE_DISPLAY",
  "GOOGLE_DEMAND_GEN",
  "GOOGLE_APP_CAMPAIGN",
  "META_FEED",
  "META_STORIES",
  "META_REELS",
  "META_MARKETPLACE",
] as const;
const TEMPLATE_ASPECT_RATIOS = ["1:1", "4:5", "9:16", "16:9", "1.91:1", "2:3"] as const;

function isTemplateRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isTemplateStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isTemplateMarketingPlaybook(value: unknown): value is CampaignTemplateMarketingPlaybook {
  if (!isTemplateRecord(value) || ![1, 2].includes(value.schemaVersion as number) ||
      typeof value.verticalId !== "string" || !value.verticalId.trim() ||
      typeof value.useCaseId !== "string" || !value.useCaseId.trim() ||
      typeof value.useCaseLabel !== "string" || !value.useCaseLabel.trim() ||
      (value.version !== undefined && typeof value.version !== "string") ||
      (value.lifecycleStatus !== undefined && !["ACTIVE", "DEPRECATED"].includes(value.lifecycleStatus as string)) ||
      (value.subIndustry !== undefined && typeof value.subIndustry !== "string") ||
      (value.supportedObjectives !== undefined && !isTemplateStringArray(value.supportedObjectives)) ||
      (value.schemaVersion === 2 && (
        typeof value.version !== "string" || !value.version.trim() ||
        !["ACTIVE", "DEPRECATED"].includes(value.lifecycleStatus as string) ||
        typeof value.subIndustry !== "string" || !value.subIndustry.trim() ||
        !isTemplateStringArray(value.supportedObjectives) || value.supportedObjectives.length === 0 ||
        !value.supportedObjectives.every(objective => ["SALES", "LEADS", "WEBSITE_TRAFFIC", "AWARENESS", "ENGAGEMENT", "APP_PROMOTION"].includes(objective))
      ))) return false;

  const businessFit = value.businessFit;
  if (!isTemplateRecord(businessFit) || typeof businessFit.summary !== "string" ||
      !isTemplateStringArray(businessFit.productCategories) ||
      !isTemplateStringArray(businessFit.businessModels) ||
      !isTemplateStringArray(businessFit.notSuitableFor)) return false;

  const strategy = value.strategy;
  if (!isTemplateRecord(strategy) ||
      typeof strategy.businessProblem !== "string" ||
      !["DISCOVERY", "CONSIDERATION", "CONVERSION"].includes(strategy.funnelStage as string) ||
      typeof strategy.primaryAction !== "string" ||
      typeof strategy.whyThisFits !== "string" ||
      !isTemplateStringArray(strategy.whenToUse) ||
      !isTemplateStringArray(strategy.whenNotToUse) ||
      !Array.isArray(strategy.messageAngles) ||
      !strategy.messageAngles.every((angle) =>
        isTemplateRecord(angle) && typeof angle.id === "string" &&
        typeof angle.label === "string" && typeof angle.angle === "string" &&
        isTemplateStringArray(angle.proofRequired))) return false;

  if (!Array.isArray(value.audienceSegments) ||
      !value.audienceSegments.every((segment) =>
        isTemplateRecord(segment) && typeof segment.id === "string" &&
        typeof segment.label === "string" && typeof segment.intent === "string" &&
        typeof segment.rationale === "string" &&
        isTemplateStringArray(segment.exclusionsToConsider))) return false;

  const plans = value.providerPlans;
  if (!isTemplateRecord(plans)) return false;
  const google = plans.googleAds;
  if (google !== undefined && (
      !isTemplateRecord(google) || google.availability !== "SUPPORTED" ||
      typeof google.campaignType !== "string" ||
      typeof google.performanceGoal !== "string" ||
      typeof google.destinationIntent !== "string" ||
      !isTemplateStringArray(google.prerequisites) ||
      (google.adGroups !== undefined && (!Array.isArray(google.adGroups) ||
        !google.adGroups.every((group) =>
          isTemplateRecord(group) && typeof group.id === "string" &&
          typeof group.name === "string" && typeof group.purpose === "string" &&
          typeof group.rationale === "string" && isTemplateStringArray(group.keywordThemes) &&
          group.keywordThemesRecommendationOnly === true &&
          (group.negativeKeywordThemes === undefined || isTemplateStringArray(group.negativeKeywordThemes)) &&
          (group.negativeKeywordRationale === undefined || typeof group.negativeKeywordRationale === "string") &&
          (group.matchTypeOptions === undefined || (
            Array.isArray(group.matchTypeOptions) && group.matchTypeOptions.length > 0 &&
            group.matchTypeOptions.every(matchType => ["BROAD", "PHRASE", "EXACT"].includes(matchType as string))
          )) &&
          (group.suggestedMatchType === undefined || ["BROAD", "PHRASE", "EXACT"].includes(group.suggestedMatchType as string)) &&
          ["SINGLE_AD", "COPY_VARIANTS"].includes(group.adVariantMode as string)))) ||
      (google.assetGroup !== undefined && (
        !isTemplateRecord(google.assetGroup) ||
        typeof google.assetGroup.name !== "string" ||
        typeof google.assetGroup.purpose !== "string" ||
        typeof google.assetGroup.rationale !== "string" ||
        !isTemplateStringArray(google.assetGroup.searchThemeSuggestions)
      ))
    )) return false;

  const meta = plans.metaAds;
  if (meta !== undefined && (
      !isTemplateRecord(meta) ||
      !["SUPPORTED", "PREVIEW_ONLY", "UNSUPPORTED"].includes(meta.availability as string) ||
      !["SALES", "LEADS", "WEBSITE_TRAFFIC", "AWARENESS", "ENGAGEMENT", "APP_PROMOTION"].includes(meta.objective as string) ||
      typeof meta.optimizationGoal !== "string" ||
      typeof meta.rationale !== "string" ||
      typeof meta.destinationIntent !== "string" ||
      !isTemplateStringArray(meta.prerequisites) ||
      (meta.limitation !== undefined && typeof meta.limitation !== "string") ||
      (meta.destinationType !== undefined && !["WEBSITE", "INSTANT_FORM", "MESSAGING", "APP"].includes(meta.destinationType as string)) ||
      (meta.supportedCreativeFormats !== undefined && (
        !isTemplateStringArray(meta.supportedCreativeFormats) ||
        !meta.supportedCreativeFormats.every(format => ["SINGLE_IMAGE", "SINGLE_VIDEO", "CAROUSEL"].includes(format))
      )) ||
      (meta.previewOnlyCreativeFormats !== undefined && (
        !isTemplateStringArray(meta.previewOnlyCreativeFormats) ||
        !meta.previewOnlyCreativeFormats.every(format => ["SINGLE_IMAGE", "SINGLE_VIDEO", "CAROUSEL"].includes(format))
      )) ||
      (meta.supportedCreativeFormatDetails !== undefined && (
        !Array.isArray(meta.supportedCreativeFormatDetails) ||
        !meta.supportedCreativeFormatDetails.every((detail) =>
          isTemplateRecord(detail) &&
          detail.provider === "metaAds" &&
          ["SINGLE_IMAGE", "SINGLE_VIDEO", "CAROUSEL"].includes(detail.format as string) &&
          isTemplateRecord(detail.media) &&
          (detail.format === "CAROUSEL"
            ? Array.isArray(detail.media.cards) && detail.media.cards.length > 0 &&
              detail.media.cards.every((card) =>
                isTemplateRecord(card) && isTemplateRecord(card.media) &&
                isTemplateStringArray(card.media.aspectRatios) && card.media.aspectRatios.length > 0
              )
            : isTemplateStringArray(detail.media.aspectRatios) && detail.media.aspectRatios.length > 0) &&
          Array.isArray(detail.placements) && detail.placements.length > 0 &&
          isTemplateStringArray(detail.placements) &&
          Array.isArray(detail.placementRequirements) && detail.placementRequirements.length > 0 &&
          isTemplateRecord(detail.copyRequirements)
        )
      )) ||
      (meta.previewOnlyCreativeFormatDetails !== undefined && (
        !Array.isArray(meta.previewOnlyCreativeFormatDetails) ||
        !meta.previewOnlyCreativeFormatDetails.every((detail) =>
          isTemplateRecord(detail) &&
          detail.provider === "metaAds" &&
          ["SINGLE_IMAGE", "SINGLE_VIDEO", "CAROUSEL"].includes(detail.format as string) &&
          isTemplateRecord(detail.media) &&
          (detail.format === "CAROUSEL"
            ? Array.isArray(detail.media.cards) && detail.media.cards.length > 0 &&
              detail.media.cards.every((card) =>
                isTemplateRecord(card) && isTemplateRecord(card.media) &&
                isTemplateStringArray(card.media.aspectRatios) && card.media.aspectRatios.length > 0
              )
            : isTemplateStringArray(detail.media.aspectRatios) && detail.media.aspectRatios.length > 0) &&
          Array.isArray(detail.placements) && detail.placements.length > 0 &&
          isTemplateStringArray(detail.placements) &&
          Array.isArray(detail.placementRequirements) && detail.placementRequirements.length > 0 &&
          isTemplateRecord(detail.copyRequirements)
        )
      )) ||
      (meta.availability === "SUPPORTED" && (
        !isTemplateStringArray(meta.supportedCreativeFormats) ||
        !meta.supportedCreativeFormats.includes("SINGLE_IMAGE") ||
        !["WEBSITE", "INSTANT_FORM"].includes(meta.destinationType as string)
      ))
    )) return false;

  const creative = value.creativePlan;
  if (!isTemplateRecord(creative) || typeof creative.concept !== "string" ||
      typeof creative.copyApproach !== "string" ||
      !isTemplateStringArray(creative.formatRecommendations) ||
      !isTemplateStringArray(creative.requiredAssets) ||
      typeof creative.destinationIntent !== "string") return false;

  if (!Array.isArray(value.setupRequirements) ||
      !value.setupRequirements.every((requirement) =>
        isTemplateRecord(requirement) && typeof requirement.id === "string" &&
        typeof requirement.label === "string" && typeof requirement.whyNeeded === "string" &&
        typeof requirement.requiredBeforeLaunch === "boolean" &&
        ["ADVERTISER_INPUT", "ACCOUNT_RESOURCE", "OPTIONAL_CONFIRMATION"].includes(requirement.inputType as string))) return false;

  const measurement = value.measurement;
  if (!isTemplateRecord(measurement) || typeof measurement.primaryOutcome !== "string" ||
      !isTemplateStringArray(measurement.supportingMetrics) ||
      !isTemplateStringArray(measurement.trackingRequirements)) return false;

  return true;
}

function isTemplateCampaignHierarchy(value: unknown): value is CampaignTemplateHierarchy {
  if (!isTemplateRecord(value) || !isTemplateRecord(value.campaign)) return false;
  const campaign = value.campaign;
  if (
    typeof campaign.name !== "string" ||
    typeof campaign.description !== "string" ||
    typeof campaign.objective !== "string" ||
    !TEMPLATE_OBJECTIVES.includes(campaign.objective as (typeof TEMPLATE_OBJECTIVES)[number])
  ) return false;

  const strings = (items: unknown) => Array.isArray(items) && items.every(item => typeof item === "string");
  const validTargeting = (value: unknown) => value === undefined || (
    isTemplateRecord(value) && Array.isArray(value.audiencePersonas) &&
    value.audiencePersonas.every(persona => isTemplateRecord(persona) && strings(persona.interestThemes)) &&
    isTemplateRecord(value.location) && strings(value.location.values) &&
    isTemplateRecord(value.demographics) && strings(value.demographics.ageRanges) &&
    strings(value.demographics.genders) && strings(value.placements)
  );
  const validKeywordRequirements = (value: unknown) => value === undefined || (
    Array.isArray(value) && value.every((requirement: unknown) =>
      isTemplateRecord(requirement) &&
      typeof requirement.id === "string" &&
      requirement.kind === "KEYWORDS" &&
      strings(requirement.positiveThemes) && requirement.positiveThemes.length > 0 &&
      strings(requirement.negativeThemes) &&
      Array.isArray(requirement.matchTypeOptions) && requirement.matchTypeOptions.length > 0 &&
      requirement.matchTypeOptions.every((matchType: unknown) =>
        typeof matchType === "string" && ["BROAD", "PHRASE", "EXACT"].includes(matchType)
      ) &&
      typeof requirement.suggestedMatchType === "string" &&
      requirement.matchTypeOptions.includes(requirement.suggestedMatchType) &&
      requirement.recommendationOnly === true &&
      requirement.requiresAdvertiserReview === true &&
      typeof requirement.rationale === "string"
    )
  );
  const validGroups = (providerValue: unknown, collectionKey: "adGroups" | "adSets") => {
    if (!isTemplateRecord(providerValue)) return false;
    const groups = providerValue[collectionKey];
    if (!Array.isArray(groups) || !groups.length) return false;
    return groups.every((group: unknown) => {
      if (!isTemplateRecord(group) || typeof group.id !== "string" || !validTargeting(group.targetingSuggestions) ||
          typeof group.name !== "string" ||
          typeof group.description !== "string" || !Array.isArray(group.ads) || !group.ads.length) return false;
      if (collectionKey === "adGroups" && !validKeywordRequirements(group.keywordRequirements)) return false;
      if (collectionKey === "adSets" && group.keywordRequirements !== undefined) return false;
      return group.ads.every((ad: unknown) =>
        isTemplateRecord(ad) && typeof ad.id === "string" &&
        typeof ad.name === "string" && typeof ad.format === "string" &&
        (collectionKey === "adGroups"
          ? strings(ad.headlines) && strings(ad.descriptions)
          : typeof ad.headline === "string" && typeof ad.primaryText === "string" &&
            typeof ad.description === "string" && typeof ad.callToAction === "string")
      );
    });
  };
  const validPmaxAssetGroups = (providerValue: unknown) => {
    if (!isTemplateRecord(providerValue) || !Array.isArray(providerValue.assetGroups)) return false;
    return providerValue.assetGroups.length > 0 && providerValue.assetGroups.every((group: unknown) =>
      isTemplateRecord(group) &&
      typeof group.id === "string" &&
      typeof group.name === "string" &&
      validTargeting(group.targetingSuggestions) && strings(group.headlines) &&
      strings(group.longHeadlines) &&
      strings(group.descriptions) &&
      typeof group.businessName === "string" &&
      strings(group.searchThemes) &&
      (group.searchThemes.length === 0 || group.searchThemesRecommendationOnly === true) &&
      Array.isArray(group.mediaRequirements)
    );
  };

  const hasGoogle = campaign.googleAds === undefined ||
    (isTemplateRecord(campaign.googleAds) &&
      typeof campaign.googleAds.campaignType === "string" &&
      (campaign.googleAds.campaignType === "PERFORMANCE_MAX"
        ? validPmaxAssetGroups(campaign.googleAds) &&
          Array.isArray(campaign.googleAds.adGroups) &&
          campaign.googleAds.adGroups.length === 0
        : (campaign.googleAds.assetGroups === undefined ||
             (Array.isArray(campaign.googleAds.assetGroups) && !campaign.googleAds.assetGroups.length)) &&
            validGroups(campaign.googleAds, "adGroups")));
  const hasMeta = campaign.metaAds === undefined ||
    (isTemplateRecord(campaign.metaAds) &&
      typeof campaign.metaAds.optimizationGoal === "string" &&
      validGroups(campaign.metaAds, "adSets"));

  return hasGoogle && hasMeta &&
    (campaign.googleAds !== undefined || campaign.metaAds !== undefined);
}

function parseTemplateCreativeFormatSummaries(value: unknown): CampaignCreativeFormatSummary[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((candidate): CampaignCreativeFormatSummary[] => {
    if (!isTemplateRecord(candidate)) return [];
    if (
      (candidate.provider !== "googleAds" && candidate.provider !== "metaAds") ||
      (candidate.format !== "SINGLE_IMAGE" &&
        candidate.format !== "SINGLE_VIDEO" && candidate.format !== "CAROUSEL") ||
      (candidate.deliveryModel !== "AD_FORMAT" && candidate.deliveryModel !== "ASSET_INPUT")
    ) return [];

    const placements = Array.isArray(candidate.placements)
      ? candidate.placements.filter((placement): placement is CampaignCreativeFormatSummary["placements"][number] =>
          typeof placement === "string" &&
          TEMPLATE_PLACEMENTS.includes(placement as (typeof TEMPLATE_PLACEMENTS)[number])
        )
      : [];
    const aspectRatios = Array.isArray(candidate.aspectRatios)
      ? candidate.aspectRatios.filter((ratio): ratio is CampaignCreativeFormatSummary["aspectRatios"][number] =>
          typeof ratio === "string" &&
          TEMPLATE_ASPECT_RATIOS.includes(ratio as (typeof TEMPLATE_ASPECT_RATIOS)[number])
        )
      : [];
    if (!placements.length || !aspectRatios.length) return [];

    const rawCopyRequirements = candidate.copyRequirements;
    if (!isTemplateRecord(rawCopyRequirements) ||
        typeof rawCopyRequirements.primaryTextRequired !== "boolean" ||
        typeof rawCopyRequirements.headlineRequired !== "boolean" ||
        typeof rawCopyRequirements.descriptionRequired !== "boolean" ||
        typeof rawCopyRequirements.callToActionRequired !== "boolean" ||
        typeof rawCopyRequirements.destinationUrlRequired !== "boolean") return [];
    const copyRequirements: CampaignCreativeFormatSummary["copyRequirements"] = {
      primaryTextRequired: rawCopyRequirements.primaryTextRequired,
      headlineRequired: rawCopyRequirements.headlineRequired,
      descriptionRequired: rawCopyRequirements.descriptionRequired,
      callToActionRequired: rawCopyRequirements.callToActionRequired,
      destinationUrlRequired: rawCopyRequirements.destinationUrlRequired,
    };

    const rawRequirements = Array.isArray(candidate.placementRequirements)
      ? candidate.placementRequirements
      : placements.map((placement) => ({ placement, aspectRatios }));
    const placementRequirements = rawRequirements.flatMap((requirement) => {
      if (!isTemplateRecord(requirement) ||
          !placements.includes(requirement.placement as CampaignCreativeFormatSummary["placements"][number]) ||
          !Array.isArray(requirement.aspectRatios)) return [];
      const ratios = requirement.aspectRatios.filter((ratio): ratio is CampaignCreativeFormatSummary["aspectRatios"][number] =>
        typeof ratio === "string" &&
        TEMPLATE_ASPECT_RATIOS.includes(ratio as (typeof TEMPLATE_ASPECT_RATIOS)[number])
      );
      if (!ratios.length) return [];
      if (requirement.minAssets !== undefined &&
          (typeof requirement.minAssets !== "number" || requirement.minAssets < 0)) return [];
      return [{
        placement: requirement.placement as CampaignCreativeFormatSummary["placements"][number],
        aspectRatios: ratios,
        ...(typeof requirement.minAssets === "number" ? { minAssets: requirement.minAssets } : {}),
      }];
    });
    if (placementRequirements.length !== placements.length) return [];

    const recommendedDuration = isTemplateRecord(candidate.recommendedDurationSeconds) &&
      typeof candidate.recommendedDurationSeconds.min === "number" &&
      typeof candidate.recommendedDurationSeconds.max === "number"
      ? {
          min: candidate.recommendedDurationSeconds.min,
          max: candidate.recommendedDurationSeconds.max,
        }
      : undefined;
    const carouselCards = isTemplateRecord(candidate.carouselCards) &&
      typeof candidate.carouselCards.min === "number" &&
      typeof candidate.carouselCards.max === "number"
      ? {
          min: candidate.carouselCards.min,
          max: candidate.carouselCards.max,
          ...(typeof candidate.carouselCards.maxWithMultiShareOptimization === "number"
            ? { maxWithMultiShareOptimization: candidate.carouselCards.maxWithMultiShareOptimization }
            : {}),
        }
      : undefined;

    return [{
      provider: candidate.provider,
      format: candidate.format,
      placements,
      placementRequirements,
      copyRequirements,
      deliveryModel: candidate.deliveryModel,
      aspectRatios,
      ...(recommendedDuration ? { recommendedDurationSeconds: recommendedDuration } : {}),
      ...(carouselCards ? { carouselCards } : {}),
    }];
  });
}

export function templateHandoffKey(id: string): string {
  return TEMPLATE_HANDOFF_STORAGE_PREFIX + id;
}

export type CampaignStart =
  | { kind: "manual"; params: URLSearchParams }
  | { kind: "invalid"; message: string }
  | {
      kind: "completed";
      message: string;
      onboardingRunId?: string;
      providers?: Array<{
        provider: CampaignTemplateProvider;
        accountId?: string | null;
        campaignId?: string | null;
        status?: string | null;
      }>;
    }
  | {
      kind: "legacy";
      params: URLSearchParams;
      creativeFormats: CampaignCreativeFormatSummary[];
      onboardingAiDraft?: boolean;
      onboardingRunId?: string;
      aiCampaignDraftConsumption?: {
        providers?: Partial<Record<
          CampaignTemplateProvider,
          { status?: string; campaignId?: string | null; lastError?: string | null }
        >>;
      };
      onboardingAssets?: OnboardingCampaignAssetReference[];
    }
  | {
      kind: "restored";
      params: URLSearchParams;
      hierarchy: CampaignTemplateHierarchy;
      personalization: CampaignTemplatePersonalizationData | null;
      creativeFormats: CampaignCreativeFormatSummary[];
      marketingPlaybook?: CampaignTemplateMarketingPlaybook;
    };

export function isOnboardingAiDraftStart(start: CampaignStart): boolean {
  return start.kind === "legacy" && start.onboardingAiDraft === true;
}

export function resolveCampaignTemplate(
  search: string,
  read: (key: string) => string | null,
): CampaignStart {
  const params = new URLSearchParams(search);
  if (params.get("fromTemplate") !== "1") return { kind: "manual", params };

  if (!params.has("templateHandoffId")) {
    let creativeFormats: CampaignCreativeFormatSummary[] = [];
    const raw = params.get("creativeFormats");
    if (raw) {
      try {
        creativeFormats = parseTemplateCreativeFormatSummaries(JSON.parse(raw));
      } catch {
        // Old links can still supply useful fields without a format preview.
      }
    }
    return { kind: "legacy", params, creativeFormats };
  }

  const id = params.get("templateHandoffId")?.trim();
  const expected = params.get("templateId")?.trim();
  if (!id || !expected) return { kind: "invalid", message: "This template link is incomplete." };
  try {
    const raw = read(templateHandoffKey(id));
    if (!raw) return { kind: "invalid", message: "This template is no longer available in this tab." };
    const data: unknown = JSON.parse(raw);
    const validPlaybook = isTemplateRecord(data) && isTemplateMarketingPlaybook(data.marketingPlaybook)
      ? data.marketingPlaybook
      : undefined;
    if (!isTemplateRecord(data) || (data.version !== 1 && data.version !== 2) || data.templateId !== expected ||
        !isTemplateCampaignHierarchy(data.hierarchy) ||
        ("marketingPlaybook" in data && !isTemplateMarketingPlaybook(data.marketingPlaybook)) ||
        (data.version === 2 && (!validPlaybook || validPlaybook.schemaVersion !== 2))) {
      return { kind: "invalid", message: "The saved template is invalid or does not match this link." };
    }
    applyCampaignTemplateBuilderParams(params, data.builderParams);
    // An explicitly malformed restriction must never become an unrestricted default.
    if (!params.has("providers") && isTemplateRecord(data.builderParams) && "providers" in data.builderParams) {
      params.set("providers", "");
    }
    const campaign = data.hierarchy.campaign;
    const fallbacks = {
      templateName: campaign.name,
      objective: campaign.objective,
      googleCampaignType: campaign.googleAds?.campaignType,
      googlePerformanceGoal: campaign.googleAds?.performanceGoal,
      metaOptimizationGoal: campaign.metaAds?.optimizationGoal,
    };
    for (const [key, value] of Object.entries(fallbacks)) {
      if (!params.has(key) && typeof value === "string") params.set(key, value);
    }
    return {
      kind: "restored",
      params,
      hierarchy: data.hierarchy,
      creativeFormats: parseTemplateCreativeFormatSummaries(data.creativeFormats),
      personalization: isTemplateRecord(data.personalization) ? data.personalization : null,
      ...(isTemplateMarketingPlaybook(data.marketingPlaybook) ? { marketingPlaybook: data.marketingPlaybook } : {}),
    };
  } catch {
    return { kind: "invalid", message: "The saved template could not be read from this browser." };
  }
}

export function truncateSafe(input: string, max: number): string {
  if (!input) return "";
  const chars = Array.from(input);
  return chars.length <= max ? input : chars.slice(0, max).join("");
}

export function getTemplateCreativeFormats(
  template: CampaignStarterTemplate,
): CampaignCreativeFormatTemplate[] {
  const campaign = template.hierarchy?.campaign;
  const google = campaign?.googleAds?.adGroups.flatMap((group) =>
    group.ads.flatMap((ad) => ad.creativeFormats ?? []),
  ) ?? [];
  const meta = campaign?.metaAds?.adSets.flatMap((adSet) =>
    adSet.ads.flatMap((ad) => ad.creativeFormats ?? []),
  ) ?? [];
  const unique = new Map<string, CampaignCreativeFormatTemplate>();
  for (const format of [...google, ...meta]) {
    const key = `${format.provider}:${format.format}:${format.placements.join(",")}`;
    if (!unique.has(key)) unique.set(key, format);
  }
  return [...unique.values()];
}

function getCreativeFormatSummaries(
  template: CampaignStarterTemplate,
): CampaignCreativeFormatSummary[] {
  return getTemplateCreativeFormats(template).map((format) => ({
    provider: format.provider,
    format: format.format,
    placements: format.placements,
    placementRequirements: format.placementRequirements,
    copyRequirements: format.copyRequirements,
    deliveryModel: format.deliveryModel,
    aspectRatios: format.format === "CAROUSEL"
      ? [...new Set(format.media.cards.flatMap((card) => card.media.aspectRatios))]
      : format.media.aspectRatios,
    ...(format.format === "SINGLE_VIDEO" && format.media.recommendedDurationSeconds
      ? { recommendedDurationSeconds: format.media.recommendedDurationSeconds }
      : {}),
    ...(format.format === "CAROUSEL"
      ? {
          carouselCards: {
            min: format.media.minCards,
            max: format.media.maxCards,
            ...(format.media.maxCardsWithMultiShareOptimization
              ? { maxWithMultiShareOptimization: format.media.maxCardsWithMultiShareOptimization }
              : {}),
          },
        }
      : {}),
  }));
}

// The picker and the recovery buttons must create exactly the same v1 payload.
function isVersionTwoMarketingPlaybook(
  value: CampaignTemplateMarketingPlaybook | undefined,
): value is CampaignTemplateMarketingPlaybook & {
  schemaVersion: 2;
  version: string;
  lifecycleStatus: "ACTIVE" | "DEPRECATED";
  subIndustry: string;
  supportedObjectives: NonNullable<CampaignTemplateMarketingPlaybook["supportedObjectives"]>;
} {
  return Boolean(value &&
    value.schemaVersion === 2 &&
    typeof value.version === "string" && value.version.trim() &&
    (value.lifecycleStatus === "ACTIVE" || value.lifecycleStatus === "DEPRECATED") &&
    typeof value.subIndustry === "string" && value.subIndustry.trim() &&
    Array.isArray(value.supportedObjectives) && value.supportedObjectives.length > 0);
}

export function prepareTemplateHandoff(
  item: CampaignStarterTemplate,
  personalization: CampaignTemplatePersonalizationData,
  { businessName, businessDescription, websiteUrl }: {
    businessName: string; businessDescription: string; websiteUrl: string;
  },
  { personalizeCampaignTemplateStrings, personalizeCampaignTemplateHierarchy, personalizeCampaignTemplateCopy }:
    typeof import("./campaign-template-personalization"),
) {
  const params = new URLSearchParams();
  const personalizedTemplate = personalizeCampaignTemplateStrings(item, personalization);
  const brandName = businessName.trim();
  const personalize = (v: string) => personalizeCampaignTemplateCopy(v, personalization);
  const setParam = (k: string, v: string | number | undefined | null, max = 2000) => {
    if (v === undefined || v === null) return;
    const s = String(v);
    if (!s.trim()) return;
    params.set(k, truncateSafe(s, max));
  };
  const buildCreativePrompt = () =>
    [
      truncateSafe(personalizedTemplate.creative?.imagePrompt ?? "", 420),
      personalizedTemplate.creative?.visualDirection
        ? `Visual direction: ${truncateSafe(personalizedTemplate.creative.visualDirection, 220)}`
        : "",
      brandName ? `Business name: ${brandName}.` : "",
      businessDescription.trim() ? `Business context: ${truncateSafe(businessDescription.trim(), 380)}` : "",
      personalization.profile?.industry ? `Industry from saved profile: ${personalization.profile.industry}` : "",
      personalization.profile?.businessModel ? `Business model from saved profile: ${personalization.profile.businessModel}` : "",
      personalization.campaign?.locationOverride?.trim()
        ? `Campaign location override: ${personalization.campaign.locationOverride.trim()}`
        : personalization.profile?.location ? `Business location: ${personalization.profile.location}` : "",
      !personalization.campaign?.locationOverride?.trim() && personalization.profile?.serviceAreas?.length
        ? `Service areas: ${personalization.profile.serviceAreas.join(", ")}`
        : "",
      personalization.campaign?.productOrService ? `Product or service: ${personalization.campaign.productOrService}` : "",
      personalization.campaign?.targetCustomer ? `Target customer: ${personalization.campaign.targetCustomer}` : "",
      personalization.campaign?.differentiator ? `Differentiator: ${personalization.campaign.differentiator}` : "",
      personalization.campaign?.workflow ? `Workflow or use case: ${personalization.campaign.workflow}` : "",
      personalization.campaign?.offer ? `Confirmed offer: ${personalization.campaign.offer}` : "",
      `Campaign objective: ${personalizedTemplate.objective.replace(/_/g, " ").toLowerCase()}.`,
      `Suggested artwork headline: ${truncateSafe(personalize(personalizedTemplate.creative?.overlayHeadline ?? ""), 130)}`,
      `Suggested artwork supporting text: ${truncateSafe(personalize(personalizedTemplate.creative?.overlaySupport ?? ""), 130)}`,
      personalization.campaign?.locationOverride?.trim()
        ? "The campaign location override is authoritative and replaces saved profile location or service-area suggestions."
        : "",
      "Use only the supplied profile values and campaign details. Leave unknown product, audience, offer and location details unresolved.",
      "Never invent prices, free offers, discounts, guarantees, awards, testimonials, product features or performance claims.",
    ].filter(Boolean).join("\n");

  params.set("fromTemplate", "1");
  setParam("templateId", item.id);
  setParam("templateName", personalizedTemplate.name, 200);
  setParam("industry", item.industry);
  setParam("objective", item.objective);
  setParam("providers", item.providers.join(","), 100);
  setParam("campaignName", personalizedTemplate.name + (businessName.trim() ? " - " + businessName.trim() : ""), 200);
  setParam("businessName", businessName.trim(), 200);
  setParam("businessDescription", businessDescription.trim(), 500);
  setParam("websiteUrl", websiteUrl.trim(), 500);
  setParam("businessModel", personalization.profile?.businessModel, 80);
  const campaignLocationOverride = personalization.campaign?.locationOverride?.trim();
  if (campaignLocationOverride) {
    if (item.providers.includes("googleAds")) {
      setParam("googleLocationSuggestions", campaignLocationOverride, 1000);
    }
    if (item.providers.includes("metaAds")) {
      setParam("metaLocationSuggestions", campaignLocationOverride, 1000);
    }
  }
  if (item.providers.includes("googleAds")) {
    setParam("googleCampaignType", item.googleCampaignType);
    setParam("googlePerformanceGoal", item.googlePerformanceGoal);
  }
  setParam("metaOptimizationGoal", item.metaOptimizationGoal);
  setParam("googleHeadlines", (personalizedTemplate.googleHeadlines ?? []).join("\n"), 2000);
  setParam("googleDescriptions", (personalizedTemplate.googleDescriptions ?? []).join("\n"), 2000);
  setParam("metaPrimaryText", personalizedTemplate.metaPrimaryText, 2000);
  setParam("metaHeadline", personalizedTemplate.metaHeadline, 200);
  setParam("metaDescription", personalizedTemplate.metaDescription, 500);
  setParam("metaCreativeFormat", personalizedTemplate.creative?.format);
  setParam("metaCallToAction", personalizedTemplate.creative?.metaCallToAction);
  setParam("creativePrompt", buildCreativePrompt(), 2000);
  setParam("creativeStyle", personalizedTemplate.creative?.style);
  setParam("creativeAspectRatio", personalizedTemplate.creative?.aspectRatio);
  setParam("googleCreativeAspectRatio", personalizedTemplate.creative?.googleAspectRatio);
  const handoffId =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const handoffStorageKey = templateHandoffKey(handoffId);
  const handoffFields = {
    templateId: item.id,
    templateName: personalizedTemplate.name,
    hierarchy: personalizeCampaignTemplateHierarchy(personalizedTemplate.hierarchy, personalization),
    creativeFormats: getCreativeFormatSummaries(item),
    personalization,
    builderParams: Object.fromEntries(params.entries()),
  };
  const handoffPayload: CampaignTemplateHandoffPayload = isVersionTwoMarketingPlaybook(personalizedTemplate.marketingPlaybook)
    ? {
        version: 2,
        ...handoffFields,
        marketingPlaybook: personalizedTemplate.marketingPlaybook,
      }
    : {
        version: 1,
        ...handoffFields,
        ...(personalizedTemplate.marketingPlaybook ? { marketingPlaybook: personalizedTemplate.marketingPlaybook } : {}),
      };
  const query = new URLSearchParams({
    fromTemplate: "1", templateId: item.id, templateHandoffId: handoffId,
  });
  return { handoffStorageKey, handoffPayload, url: "/dashboard/campaigns/new?" + query.toString() };
}

export function saveTemplateHandoff({ handoffStorageKey, handoffPayload }: ReturnType<typeof prepareTemplateHandoff>) {
  const storage = window.sessionStorage;
  // Keep the existing one-pending-handoff policy for this tab.
  for (let index = storage.length - 1; index >= 0; index -= 1) {
    const key = storage.key(index);
    if (key?.startsWith(TEMPLATE_HANDOFF_STORAGE_PREFIX)) storage.removeItem(key);
  }
  storage.setItem(handoffStorageKey, JSON.stringify(handoffPayload));
}
