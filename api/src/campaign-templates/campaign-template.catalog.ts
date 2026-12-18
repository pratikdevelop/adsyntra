import type {
  CampaignCreativeBlueprint,
  CampaignCreativeLayout,
  CampaignCreativeStyle,
  CampaignStarterTemplate,
  CampaignTemplateCreativeRequirement,
  CampaignCreativeFormat,
  CampaignCreativeFormatTemplate,
  CampaignTemplateHierarchy,
  GoogleCampaignAdTemplate,
  GooglePerformanceMaxAssetGroupTemplate,
  MetaCampaignAdTemplate,
  CampaignTemplateIndustry,
  CampaignTemplateProvider,
  GoogleAdsTargetingSuggestions,
  MetaAdsTargetingSuggestions,
  GoogleAdsPlacementSuggestion,
  MetaAdsPlacementSuggestion,
  CampaignTemplateMarketingPlaybook,
  CampaignTemplateGoogleAdGroupPlan,
  CampaignTemplateVerticalId,
  CampaignTemplateObjective,
  CampaignTemplatePlaceholderInputKey,
  CampaignTemplatePlaceholderInput,
} from "./campaign-template.types.js";

export const INDUSTRY_LABELS: Record<CampaignTemplateIndustry, string> = {
  ECOMMERCE: "E-commerce",
  LOCAL_SERVICES: "Local services",
  EDUCATION: "Education",
  REAL_ESTATE: "Real estate",
  SAAS: "Software & SaaS",
  HOSPITALITY: "Hospitality",
  GENERAL: "All businesses",
  DIGITAL_MARKETING: "Digital marketing",
  HR_SERVICES: "Human resources",
  TRANSLATION: "Translation",
  ARCHITECTURE: "Architecture",
  CONSTRUCTION: "Construction",
  HEALTHCARE: "Healthcare",
  LEGAL_SERVICES: "Legal services",
  TRAVEL: "Travel",
  FASHION: "Fashion",
  FOOD_AND_BEVERAGE: "Food & beverage",
  BEAUTY: "Beauty & wellness",
  SPORTS: "Sports & fitness",
  ENTERTAINMENT: "Entertainment",
  TECHNOLOGY: "Technology",
  FINANCIAL_SERVICES: "Financial services",
  AUTOMOTIVE: "Automotive",
  HOME_SERVICES: "Home services & interiors",
  PET_CARE: "Pet care",
  LOGISTICS: "Logistics",
  MANUFACTURING: "Manufacturing",
  ENERGY: "Energy",
  AGRICULTURE: "Agriculture",
  TELECOMMUNICATIONS: "Telecommunications",
  OTHER: "Other",
};

const BOTH = ["googleAds", "metaAds"] as CampaignTemplateProvider[];
const META = ["metaAds"] as CampaignTemplateProvider[];

function googleAdFormat(campaignType: string): GoogleCampaignAdTemplate["format"] {
  switch (campaignType) {
    case "DISPLAY": return "RESPONSIVE_DISPLAY_AD";
    case "DEMAND_GEN": return "DEMAND_GEN_AD";
    case "APP": return "APP_AD";
    case "SEARCH":
    default: return "RESPONSIVE_SEARCH_AD";
  }
}

function buildGoogleCreativeFormats(
  item: Omit<CampaignStarterTemplate, "hierarchy">,
  adId: string,
): CampaignCreativeFormatTemplate[] {
  const copyRequirements = {
    primaryTextRequired: false,
    headlineRequired: true,
    descriptionRequired: true,
    callToActionRequired: false,
    destinationUrlRequired: true,
  };
  const image: CampaignCreativeFormatTemplate = {
    id: `${adId}-single-image`,
    provider: "googleAds",
    deliveryModel: item.googleCampaignType === "APP" ? "ASSET_INPUT" : "AD_FORMAT",
    format: "SINGLE_IMAGE",
    placements: item.googleCampaignType === "DISPLAY"
      ? ["GOOGLE_DISPLAY"]
      : item.googleCampaignType === "APP"
        ? ["GOOGLE_APP_CAMPAIGN"]
        : ["GOOGLE_DEMAND_GEN"],
    media: {
      kind: "IMAGE",
      minAssets: 1,
      aspectRatios: item.googleCampaignType === "APP"
        ? ["1:1", "1.91:1", "4:5"]
        : item.googleCampaignType === "DEMAND_GEN"
          ? ["1.91:1", "1:1", "4:5"]
          : item.googleCampaignType === "DISPLAY"
            ? ["1.91:1", "1:1"]
            : [item.creative.googleAspectRatio],
    },
    placementRequirements: [{ placement: item.googleCampaignType === "DISPLAY" ? "GOOGLE_DISPLAY" : item.googleCampaignType === "APP" ? "GOOGLE_APP_CAMPAIGN" : "GOOGLE_DEMAND_GEN", aspectRatios: item.googleCampaignType === "APP" ? ["1:1", "1.91:1", "4:5"] : item.googleCampaignType === "DEMAND_GEN" ? ["1.91:1", "1:1", "4:5"] : ["1.91:1", "1:1"], minAssets: 1 }],
    copyRequirements,
  };
  const video: CampaignCreativeFormatTemplate = {
    id: `${adId}-single-video`,
    provider: "googleAds",
    deliveryModel: item.googleCampaignType === "APP" ? "ASSET_INPUT" : "AD_FORMAT",
    format: "SINGLE_VIDEO",
    placements: item.googleCampaignType === "APP"
      ? ["GOOGLE_APP_CAMPAIGN"]
      : item.googleCampaignType === "DISPLAY"
        ? ["GOOGLE_DISPLAY"]
        : ["GOOGLE_DEMAND_GEN"],
    media: {
      kind: "VIDEO",
      minAssets: item.googleCampaignType === "DISPLAY" ? 0 : 1,
      aspectRatios: item.googleCampaignType === "DISPLAY"
        ? ["16:9", "1:1", "9:16"]
        : item.googleCampaignType === "APP"
          ? ["16:9", "9:16", "1:1"]
          : ["16:9", "9:16", "4:5", "1:1"],
      ...(["APP", "DEMAND_GEN"].includes(item.googleCampaignType)
        ? { recommendedDurationSeconds: { min: 10, max: 60 } }
        : {}),
      audioRecommended: true,
    },
    placementRequirements: [{ placement: item.googleCampaignType === "APP" ? "GOOGLE_APP_CAMPAIGN" : item.googleCampaignType === "DISPLAY" ? "GOOGLE_DISPLAY" : "GOOGLE_DEMAND_GEN", aspectRatios: item.googleCampaignType === "DISPLAY" ? ["16:9", "1:1", "9:16"] : item.googleCampaignType === "APP" ? ["16:9", "9:16", "1:1"] : ["16:9", "9:16", "4:5", "1:1"], minAssets: item.googleCampaignType === "DISPLAY" ? 0 : 1 }],
    copyRequirements,
  };
  const carousel: CampaignCreativeFormatTemplate = {
    id: `${adId}-carousel`,
    provider: "googleAds",
    deliveryModel: "AD_FORMAT",
    format: "CAROUSEL",
    placements: ["GOOGLE_DEMAND_GEN"],
    media: {
      kind: "CAROUSEL",
      minCards: 2,
      maxCards: 10,
      cards: [
        { position: 1, media: { kind: "IMAGE", aspectRatios: ["1:1"] }, headline: "Introduce the offer" },
        { position: 2, media: { kind: "IMAGE", aspectRatios: ["1:1"] }, headline: "Show the key benefit", description: "Explain why it matters" },
        { position: 3, media: { kind: "IMAGE", aspectRatios: ["1:1"] }, headline: "Explore the next step" },
      ],
    },
    placementRequirements: [{ placement: "GOOGLE_DEMAND_GEN", aspectRatios: ["1:1"], minAssets: 2 }],
    copyRequirements,
  };

  switch (item.googleCampaignType) {
    case "DISPLAY":
      return [image, video];
    case "DEMAND_GEN":
      return [image, video, carousel];
    case "APP":
      return [image, video];
    case "SEARCH":
    default:
      return [];
  }
}

function buildMetaCreativeFormats(adId: string): CampaignCreativeFormatTemplate[] {
  const copyRequirements = {
    primaryTextRequired: true,
    headlineRequired: true,
    descriptionRequired: false,
    callToActionRequired: true,
    destinationUrlRequired: true,
  };
  const formats: CampaignCreativeFormatTemplate[] = [
    {
      id: `${adId}-single-image`,
      provider: "metaAds",
      deliveryModel: "AD_FORMAT",
      format: "SINGLE_IMAGE",
      placements: ["META_FEED", "META_MARKETPLACE"],
      media: {
        kind: "IMAGE",
        minAssets: 1,
        aspectRatios: ["1:1", "4:5"],
      },
      placementRequirements: [{ placement: "META_FEED", aspectRatios: ["1:1", "4:5"], minAssets: 1 }, { placement: "META_MARKETPLACE", aspectRatios: ["1:1"], minAssets: 1 }],
      copyRequirements,
    },
    {
      id: `${adId}-single-video`,
      provider: "metaAds",
      deliveryModel: "AD_FORMAT",
      format: "SINGLE_VIDEO",
      placements: ["META_FEED", "META_STORIES", "META_REELS"],
      media: {
        kind: "VIDEO",
        minAssets: 1,
        aspectRatios: ["9:16", "4:5", "1:1"],
        audioRecommended: true,
      },
      placementRequirements: [{ placement: "META_FEED", aspectRatios: ["4:5"], minAssets: 1 }, { placement: "META_STORIES", aspectRatios: ["9:16"], minAssets: 1 }, { placement: "META_REELS", aspectRatios: ["9:16"], minAssets: 1 }],
      copyRequirements,
    },
    {
      id: `${adId}-carousel`,
      provider: "metaAds",
      deliveryModel: "AD_FORMAT",
      format: "CAROUSEL",
      placements: ["META_FEED"],
      media: {
        kind: "CAROUSEL",
        minCards: 2,
        maxCards: 5,
        maxCardsWithMultiShareOptimization: 10,
        cards: [
          { position: 1, media: { kind: "IMAGE", aspectRatios: ["1:1"] }, headline: "Introduce the offer" },
          { position: 2, media: { kind: "IMAGE", aspectRatios: ["1:1"] }, headline: "Highlight a key feature", description: "Add a short supporting detail" },
          { position: 3, media: { kind: "IMAGE", aspectRatios: ["1:1"] }, headline: "Show the next option" },
        ],
      },
      placementRequirements: [{ placement: "META_FEED", aspectRatios: ["1:1"], minAssets: 2 }],
      copyRequirements,
    },
  ];
  return formats;
}


function buildAudiencePersonaSuggestions(
  item: Pick<CampaignStarterTemplate, "id" | "tags" | "industry" | "marketingPlaybook">,
) {
  const themes = [...new Set([
    INDUSTRY_LABELS[item.industry].toLowerCase(),
    ...item.tags.map((tag) => tag.trim().toLowerCase()),
    ...(item.marketingPlaybook?.businessFit.productCategories ?? []).map((category) => category.trim().toLowerCase()),
  ].filter(Boolean))].slice(0, 6);

  if (item.marketingPlaybook?.audienceSegments.length) {
    return item.marketingPlaybook.audienceSegments.map((segment) => ({
      id: `${item.id}-${segment.id}`,
      title: segment.label,
      persona: segment.intent,
      rationale: segment.rationale,
      interestThemes: themes,
    }));
  }

  return [{
    id: `${item.id}-audience-primary`,
    title: "Primary audience persona",
    persona: "[Target Customer] interested in [Product or Service]",
    rationale: "Use this as a planning hypothesis. Refine it with the advertiser's actual customer knowledge and validate available provider audience signals before launch.",
    interestThemes: themes,
  }];
}

function buildGoogleTargetingSuggestions(
  item: Pick<CampaignStarterTemplate, "id" | "tags" | "industry" | "marketingPlaybook">,
  placements: GoogleAdsPlacementSuggestion[],
): GoogleAdsTargetingSuggestions {
  return {
    provider: "googleAds",
    audiencePersonas: buildAudiencePersonaSuggestions(item),
    location: { source: "NEEDS_ADVERTISER_INPUT", mode: "ADVERTISER_DEFINED", values: [], recommendationOnly: true },
    demographics: {
      ageRanges: [],
      genders: [],
      source: "ADVERTISER_INPUT_ONLY",
      recommendationOnly: true,
      note: "No age or gender defaults are inferred. Add demographic filters only when supported by advertiser evidence and provider policy.",
    },
    placements,
    recommendationOnly: true,
  };
}

function buildMetaTargetingSuggestions(
  item: Pick<CampaignStarterTemplate, "id" | "tags" | "industry" | "marketingPlaybook">,
  placements: MetaAdsPlacementSuggestion[],
): MetaAdsTargetingSuggestions {
  return {
    provider: "metaAds",
    audiencePersonas: buildAudiencePersonaSuggestions(item),
    location: { source: "NEEDS_ADVERTISER_INPUT", mode: "ADVERTISER_DEFINED", values: [], recommendationOnly: true },
    demographics: {
      ageRanges: [],
      genders: [],
      source: "ADVERTISER_INPUT_ONLY",
      recommendationOnly: true,
      note: "No age or gender defaults are inferred. Add demographic filters only when supported by advertiser evidence and provider policy.",
    },
    placements,
    recommendationOnly: true,
  };
}


function googlePlacementSuggestions(campaignType: string): GoogleAdsPlacementSuggestion[] {
  switch (campaignType) {
    case "SEARCH": return ["GOOGLE_SEARCH_NETWORK"];
    case "DISPLAY": return ["GOOGLE_DISPLAY_NETWORK"];
    case "DEMAND_GEN": return ["GOOGLE_DEMAND_GEN"];
    case "APP": return ["GOOGLE_APP_CAMPAIGN"];
    case "PERFORMANCE_MAX": return ["GOOGLE_AUTOMATED_INVENTORY"];
    default: return [];
  }
}

function buildCampaignTemplateHierarchy(
  item: Omit<CampaignStarterTemplate, "hierarchy">,
): CampaignTemplateHierarchy {

  const googleAds = item.providers.includes("googleAds")
    ? item.googleCampaignType === "PERFORMANCE_MAX"
      ? {
        campaignType: item.googleCampaignType,
        performanceGoal: item.googlePerformanceGoal,
        adGroups: [],
        assetGroups: [{
          id: `${item.id}-google-asset-group-primary`,
          name: item.marketingPlaybook?.providerPlans.googleAds?.assetGroup?.name ?? "Primary Asset Group",
          headlines: [...item.googleHeadlines].slice(0, 15),
          longHeadlines: (item.googleLongHeadlines?.length
            ? item.googleLongHeadlines
            : ["Explore products and services from [Brand Name]"]
          ).slice(0, 5),
          descriptions: [...item.googleDescriptions].slice(0, 5),
          businessName: "[Brand Name]",
          searchThemes: [...(item.marketingPlaybook?.providerPlans.googleAds?.assetGroup?.searchThemeSuggestions ?? [])],
          searchThemesRecommendationOnly: true,
          targetingSuggestions: buildGoogleTargetingSuggestions(item, googlePlacementSuggestions(item.googleCampaignType)),
          mediaRequirements: [
            { kind: "LANDSCAPE_IMAGE", aspectRatio: "1.91:1", minAssets: 1 },
            { kind: "SQUARE_IMAGE", aspectRatio: "1:1", minAssets: 1 },
            { kind: "PORTRAIT_IMAGE", aspectRatio: "4:5", minAssets: 0 },
            { kind: "LOGO", aspectRatio: "1:1", minAssets: 1 },
          ],
        } satisfies GooglePerformanceMaxAssetGroupTemplate],
      }
      : {
        campaignType: item.googleCampaignType,
        performanceGoal: item.googlePerformanceGoal,
        adGroups: (() => {
          const playbookGroups = item.marketingPlaybook?.providerPlans.googleAds?.adGroups;
          const groupDefinitions: CampaignTemplateGoogleAdGroupPlan[] = playbookGroups?.length
            ? playbookGroups
            : [
              {
                id: "core",
                name: "Core messaging",
                purpose: "Primary message variations",
                rationale: "Primary message variations for this campaign objective.",
                keywordThemes: [],
                keywordThemesRecommendationOnly: true,
                negativeKeywordThemes: [],
                negativeKeywordRationale: "No keyword suggestions are supplied by this legacy fallback group.",
                matchTypeOptions: ["BROAD", "PHRASE", "EXACT"],
                suggestedMatchType: "PHRASE",
                adVariantMode: "COPY_VARIANTS",
              },
              {
                id: "alternative",
                name: "Alternative messaging",
                purpose: "Controlled creative test",
                rationale: "A separate creative message direction; use only when the advertiser confirms a real test hypothesis.",
                keywordThemes: [],
                keywordThemesRecommendationOnly: true,
                negativeKeywordThemes: [],
                negativeKeywordRationale: "No keyword suggestions are supplied by this legacy fallback group.",
                matchTypeOptions: ["BROAD", "PHRASE", "EXACT"],
                suggestedMatchType: "PHRASE",
                adVariantMode: "COPY_VARIANTS",
              },
            ];
          return groupDefinitions.map((groupPlan) => {
            const variants: Array<"primary" | "alternative"> =
              groupPlan.adVariantMode === "SINGLE_AD" ? ["primary"] : ["primary", "alternative"];
            const ads = variants.map((variant): GoogleCampaignAdTemplate => {
              const requirements: CampaignTemplateCreativeRequirement[] = [{
                id: `${item.id}-google-${groupPlan.id}-${variant}-copy`,
                kind: "TEXT",
                required: true,
                minHeadlines: 3,
                minDescriptions: 2,
              }];
              if (item.googleCampaignType !== "SEARCH") {
                requirements.push({
                  id: `${item.id}-google-${groupPlan.id}-${variant}-image`,
                  kind: "IMAGE",
                  required: true,
                  minAssets: 1,
                  aspectRatios: [item.creative.googleAspectRatio],
                  creativeBrief: item.creative,
                });
              }
              return {
                id: `${item.id}-google-${groupPlan.id}-${variant}`,
                name: variant === "primary" ? "Primary ad" : "Alternative ad",
                format: googleAdFormat(item.googleCampaignType),
                headlines: variant === "primary" ? [...item.googleHeadlines] : [...item.googleHeadlines].reverse(),
                descriptions: variant === "primary" ? [...item.googleDescriptions] : [...item.googleDescriptions].reverse(),
                creativeRequirements: requirements,
                creativeFormats: buildGoogleCreativeFormats(item, `${item.id}-google-${groupPlan.id}-${variant}`),
              };
            });
            return {
              id: `${item.id}-google-${groupPlan.id}`,
              name: groupPlan.name,
              description: groupPlan.rationale,
              ...(playbookGroups?.length ? {
                strategy: {
                  purpose: groupPlan.purpose,
                  rationale: groupPlan.rationale,
                  keywordThemes: [...groupPlan.keywordThemes],
                  negativeKeywordThemes: [...(groupPlan.negativeKeywordThemes ?? [])],
                  negativeKeywordRationale: groupPlan.negativeKeywordRationale,
                  recommendationOnly: true as const,
                },
              } : {}),
              ...(item.googleCampaignType === "SEARCH" && groupPlan.keywordThemes.length > 0 ? {
                keywordRequirements: [{
                  id: `${item.id}-google-${groupPlan.id}-keywords`,
                  kind: "KEYWORDS" as const,
                  positiveThemes: [...groupPlan.keywordThemes],
                  negativeThemes: [...(groupPlan.negativeKeywordThemes ?? [])],
                  matchTypeOptions: [...(groupPlan.matchTypeOptions?.length
                    ? groupPlan.matchTypeOptions
                    : ["BROAD", "PHRASE", "EXACT"] as const)],
                  suggestedMatchType: groupPlan.suggestedMatchType ?? "PHRASE" as const,
                  recommendationOnly: true as const,
                  requiresAdvertiserReview: true as const,
                  rationale: groupPlan.rationale,
                }],
              } : {}),
              targetingSuggestions: buildGoogleTargetingSuggestions(item, googlePlacementSuggestions(item.googleCampaignType)),
              ads,
            };
          });
        })(),
      }
    : undefined;

  const metaAds = item.providers.includes("metaAds")
    ? {
      optimizationGoal: item.metaOptimizationGoal,
      adSets: ["primary"].map((setKey, setIndex) => {
        const buildAd = (variant: "primary" | "alternative"): MetaCampaignAdTemplate => ({
          id: `${item.id}-meta-${setKey}-${variant}`,
          name: variant === "primary" ? "Primary ad" : "Alternative ad",
          format: "SINGLE_IMAGE",
          primaryText: item.metaPrimaryText,
          headline: item.metaHeadline,
          description: item.metaDescription,
          callToAction: item.creative.metaCallToAction,
          creativeRequirements: [{
            id: `${item.id}-meta-${setKey}-${variant}-image`,
            kind: "IMAGE",
            required: true,
            minAssets: 1,
            aspectRatios: [item.creative.aspectRatio],
            creativeBrief: item.creative,
          }],
          creativeFormats: buildMetaCreativeFormats(
            `${item.id}-meta-${setKey}-${variant}`,
          ).filter((format) =>
            item.marketingPlaybook?.providerPlans.metaAds?.supportedCreativeFormats?.includes(format.format) === true,
          ),
        });
        return {
          id: `${item.id}-meta-${setKey}`,
          name: setIndex === 0 ? "Primary creative test" : "Alternative creative test",
          description: setIndex === 0
            ? "Primary creative variations. Budget and schedule are configured later."
            : "A separate creative test. Budget and schedule are configured later.",
          targetingSuggestions: buildMetaTargetingSuggestions(item, ["META_FEED", "META_STORIES", "META_REELS"]),
          ads: [buildAd("primary")],
        };
      }),
    }
    : undefined;

  return {
    campaign: {
      name: item.name,
      description: item.description,
      objective: item.objective,
      ...(googleAds ? { googleAds } : {}),
      ...(metaAds ? { metaAds } : {}),
    },
  };
}

function apparelCreative(
  visualDirection: string,
  overlayHeadline: string,
  overlaySupport: string,
  layout: CampaignCreativeBlueprint["layout"] = "PRODUCT_HERO",
): CampaignCreativeBlueprint {
  return {
    format: "SINGLE_IMAGE",
    formatLabel: "Single image · paid social",
    aspectRatio: "4:5",
    googleAspectRatio: "1.91:1",
    style: "Editorial / magazine",
    layout,
    visualDirection,
    overlayHeadline,
    overlaySupport,
    cta: "Learn more",
    metaCallToAction: "LEARN_MORE",
    backgroundColor: "#f3eee7",
    accentColor: "#8b5e45",
    textColor: "#30251f",
    imagePrompt: `Create an original fashion campaign image. ${visualDirection} Use realistic garment details, natural lighting and negative space for ad copy. Do not invent brand claims, prices, offers, discounts or logos.`,
  };
}

function verticalCreative(input: {
  layout: CampaignCreativeLayout;
  style: CampaignCreativeStyle;
  visualDirection: string;
  overlayHeadline: string;
  overlaySupport: string;
  cta: string;
  metaCallToAction: CampaignCreativeBlueprint["metaCallToAction"];
  backgroundColor: string;
  accentColor: string;
  textColor: string;
  aspectRatio?: CampaignCreativeBlueprint["aspectRatio"];
  googleAspectRatio?: CampaignCreativeBlueprint["googleAspectRatio"];
}): CampaignCreativeBlueprint {
  return {
    format: "SINGLE_IMAGE",
    formatLabel: "Single image · strategy preview",
    aspectRatio: input.aspectRatio ?? "4:5",
    googleAspectRatio: input.googleAspectRatio ?? "1.91:1",
    style: input.style,
    layout: input.layout,
    visualDirection: input.visualDirection,
    overlayHeadline: input.overlayHeadline,
    overlaySupport: input.overlaySupport,
    cta: input.cta,
    metaCallToAction: input.metaCallToAction,
    backgroundColor: input.backgroundColor,
    accentColor: input.accentColor,
    textColor: input.textColor,
    imagePrompt: [
      "Create an original paid-ad image using the supplied creative direction.",
      input.visualDirection,
      "Use only visual details that do not make factual business claims.",
      "Do not invent prices, offers, ratings, testimonials, guarantees, awards, product features, logos or text.",
      "Keep clear negative space for editable ad copy.",
    ].join(" "),
  };
}

function resolveMetaTemplateCapability(
  meta: Omit<NonNullable<CampaignTemplateMarketingPlaybook["providerPlans"]["metaAds"]>, "availability"> |
    NonNullable<CampaignTemplateMarketingPlaybook["providerPlans"]["metaAds"]>,
): NonNullable<CampaignTemplateMarketingPlaybook["providerPlans"]["metaAds"]> {
  const destinationType =
    meta.objective === "SALES" && meta.optimizationGoal === "OFFSITE_CONVERSIONS"
      ? "WEBSITE"
      : meta.objective === "WEBSITE_TRAFFIC" && meta.optimizationGoal === "LANDING_PAGE_VIEWS"
        ? "WEBSITE"
        : meta.objective === "WEBSITE_TRAFFIC" && meta.optimizationGoal === "LINK_CLICKS"
          ? "WEBSITE"
          : meta.objective === "LEADS" && meta.optimizationGoal === "LEAD_GENERATION"
            ? "INSTANT_FORM"
            : meta.objective === "LEADS" && meta.optimizationGoal === "OFFSITE_CONVERSIONS"
              ? "WEBSITE"
              : null;

  if (destinationType) {
    return {
      ...meta,
      availability: "SUPPORTED",
      destinationType,
      supportedCreativeFormats: ["SINGLE_IMAGE"],
      previewOnlyCreativeFormats: ["SINGLE_VIDEO", "CAROUSEL"],
      rationale: `This Meta ${meta.objective.toLowerCase().replace(/_/g, " ")} setup is enabled for a new Single Image ad. ${destinationType === "INSTANT_FORM" ? "The advertiser must select a Facebook Page and an active Page-owned Instant Form." : "The advertiser must select a Facebook Page, a verified Website destination and any required Pixel/Dataset conversion event."} Video and Carousel remain preview-only.`,
      limitation: undefined,
    };
  }

  return {
    ...meta,
    availability: "PREVIEW_ONLY",
    supportedCreativeFormats: [],
    previewOnlyCreativeFormats: ["SINGLE_IMAGE", "SINGLE_VIDEO", "CAROUSEL"],
    limitation: meta.limitation ??
      "This objective, optimization goal and destination combination is not yet enabled for live Meta template launch.",
  };
}

function apparelPlaybook(value: CampaignTemplateMarketingPlaybook): CampaignTemplateMarketingPlaybook {
  const google = value.providerPlans.googleAds;
  const meta = value.providerPlans.metaAds;
  return {
    ...value,
    providerPlans: {
      ...value.providerPlans,
      ...(google?.adGroups ? {
        googleAds: {
          ...google,
          adGroups: google.adGroups.map(group => ({
            ...group,
            negativeKeywordThemes: group.negativeKeywordThemes ?? [],
            negativeKeywordRationale: group.negativeKeywordRationale ??
              "Negative themes require review against advertiser-supplied search intent; none are pre-applied.",
            matchTypeOptions: group.matchTypeOptions?.length
              ? [...group.matchTypeOptions]
              : ["BROAD", "PHRASE", "EXACT"],
            suggestedMatchType: group.suggestedMatchType ?? "PHRASE",
          })),
        },
      } : {}),
      ...(meta ? { metaAds: resolveMetaTemplateCapability(meta) } : {}),
    },
    schemaVersion: 2,
    version: "1.0.0",
    lifecycleStatus: "ACTIVE",
    subIndustry: value.subIndustry ?? value.useCaseLabel,
  };
}

interface SearchPlaybookInput {
  verticalId: CampaignTemplateVerticalId;
  useCaseId: string;
  useCaseLabel: string;
  fit: string;
  categories: string[];
  businessModels: string[];
  notSuitableFor: string[];
  problem: string;
  funnelStage: CampaignTemplateMarketingPlaybook["strategy"]["funnelStage"];
  primaryAction: string;
  why: string;
  whenToUse: string[];
  whenNotToUse: string[];
  messageAngles: CampaignTemplateMarketingPlaybook["strategy"]["messageAngles"];
  audiences: CampaignTemplateMarketingPlaybook["audienceSegments"];
  performanceGoal: "CONVERSIONS" | "CLICKS";
  destination: string;
  prerequisites: string[];
  adGroup: CampaignTemplateGoogleAdGroupPlan;
  meta: Omit<NonNullable<CampaignTemplateMarketingPlaybook["providerPlans"]["metaAds"]>, "availability">;
  creativeConcept: string;
  copyApproach: string;
  formats: string[];
  assets: string[];
  setup: CampaignTemplateMarketingPlaybook["setupRequirements"];
  outcome: string;
  metrics: string[];
  tracking: string[];
}

function searchPlaybook(input: SearchPlaybookInput): CampaignTemplateMarketingPlaybook {
  return {
    schemaVersion: 2,
    version: "1.1.0",
    lifecycleStatus: "ACTIVE",
    subIndustry: input.useCaseLabel,
    supportedObjectives: [],
    verticalId: input.verticalId,
    useCaseId: input.useCaseId,
    useCaseLabel: input.useCaseLabel,
    businessFit: {
      summary: input.fit,
      productCategories: input.categories,
      businessModels: input.businessModels,
      notSuitableFor: input.notSuitableFor,
    },
    strategy: {
      businessProblem: input.problem,
      funnelStage: input.funnelStage,
      primaryAction: input.primaryAction,
      whyThisFits: input.why,
      whenToUse: input.whenToUse,
      whenNotToUse: input.whenNotToUse,
      messageAngles: input.messageAngles,
    },
    audienceSegments: input.audiences,
    providerPlans: {
      googleAds: {
        availability: "SUPPORTED",
        campaignType: "SEARCH",
        performanceGoal: input.performanceGoal,
        destinationIntent: input.destination,
        prerequisites: input.prerequisites,
        adGroups: [{
          ...input.adGroup,
          negativeKeywordThemes: input.adGroup.negativeKeywordThemes ?? [],
          negativeKeywordRationale: input.adGroup.negativeKeywordRationale ?? "Negative themes require review against advertiser-supplied search intent; none are pre-applied.",
          matchTypeOptions: input.adGroup.matchTypeOptions?.length
            ? [...input.adGroup.matchTypeOptions]
            : ["BROAD", "PHRASE", "EXACT"],
          suggestedMatchType: input.adGroup.suggestedMatchType ?? "PHRASE",
        }],
      },
      metaAds: resolveMetaTemplateCapability(input.meta),
    },
    creativePlan: {
      concept: input.creativeConcept,
      copyApproach: input.copyApproach,
      formatRecommendations: input.formats,
      requiredAssets: input.assets,
      destinationIntent: input.destination,
    },
    setupRequirements: input.setup,
    measurement: {
      primaryOutcome: input.outcome,
      supportingMetrics: input.metrics,
      trackingRequirements: input.tracking,
    },
  };
}

interface FocusedSearchPlaybookInput {
  verticalId: CampaignTemplateVerticalId;
  useCaseId: string;
  useCaseLabel: string;
  summary: string;
  categories: string[];
  businessModels: string[];
  notSuitableFor: string[];
  problem: string;
  funnelStage: CampaignTemplateMarketingPlaybook["strategy"]["funnelStage"];
  action: string;
  why: string;
  whenToUse: string[];
  whenNotToUse: string[];
  angles: Array<{ label: string; angle: string; proof: string[] }>;
  audiences: Array<{ label: string; intent: string; rationale: string; exclusions: string[] }>;
  goal: "CONVERSIONS" | "CLICKS";
  destination: string;
  prerequisites: string[];
  keywords: string[];
  negativeKeywords: string[];
  metaObjective: CampaignTemplateObjective;
  metaGoal: string;
  metaLimitation: string;
  concept: string;
  copyApproach: string;
  formats: string[];
  assets: string[];
  setup: CampaignTemplateMarketingPlaybook["setupRequirements"];
  outcome: string;
  metrics: string[];
  tracking: string[];
}

function focusedSearchPlaybook(input: FocusedSearchPlaybookInput): CampaignTemplateMarketingPlaybook {
  const idPrefix = input.useCaseId.toLowerCase().replace(/_/g, "-");
  return searchPlaybook({
    verticalId: input.verticalId,
    useCaseId: input.useCaseId,
    useCaseLabel: input.useCaseLabel,
    fit: input.summary,
    categories: input.categories,
    businessModels: input.businessModels,
    notSuitableFor: input.notSuitableFor,
    problem: input.problem,
    funnelStage: input.funnelStage,
    primaryAction: input.action,
    why: input.why,
    whenToUse: input.whenToUse,
    whenNotToUse: input.whenNotToUse,
    messageAngles: input.angles.map((angle, index) => ({
      id: `${idPrefix}-angle-${index + 1}`,
      label: angle.label,
      angle: angle.angle,
      proofRequired: angle.proof,
    })),
    audiences: input.audiences.map((audience, index) => ({
      id: `${idPrefix}-audience-${index + 1}`,
      label: audience.label,
      intent: audience.intent,
      rationale: audience.rationale,
      exclusionsToConsider: audience.exclusions,
    })),
    performanceGoal: input.goal,
    destination: input.destination,
    prerequisites: input.prerequisites,
    adGroup: {
      id: `${idPrefix}-intent`,
      name: input.useCaseLabel,
      purpose: input.action,
      rationale: input.why,
      keywordThemes: input.keywords,
      keywordThemesRecommendationOnly: true,
      negativeKeywordThemes: input.negativeKeywords,
      negativeKeywordRationale: "Review against actual search terms and advertiser intent before applying; these remain suggestions and are never pre-applied.",
      adVariantMode: "SINGLE_AD",
    },
    meta: {
      objective: input.metaObjective,
      optimizationGoal: input.metaGoal,
      rationale: "This provider concept is included for planning only because the current general Meta campaign creation route does not support this setup for live launch.",
      destinationIntent: input.destination,
      prerequisites: ["Verified Meta identity", "Approved destination", "Required measurement setup"],
      limitation: input.metaLimitation,
    },
    creativeConcept: input.concept,
    copyApproach: input.copyApproach,
    formats: input.formats,
    assets: input.assets,
    setup: input.setup,
    outcome: input.outcome,
    metrics: input.metrics,
    tracking: input.tracking,
  });
}

type CampaignStarterTemplateInput = Omit<CampaignStarterTemplate, "hierarchy" | "version" | "lifecycleStatus">;


const PLACEHOLDER_INPUT_BY_TOKEN: Record<string, CampaignTemplatePlaceholderInputKey> = {
  brandname: "businessName", businessname: "businessName", brand: "businessName",
  developer: "businessName", developeragency: "businessName", institute: "businessName",
  venuehotel: "businessName", venuename: "businessName",
  industry: "industry",
  location: "location", city: "location", locationifapplicable: "location",
  servicearea: "serviceAreas", serviceareas: "serviceAreas", area: "serviceAreas",
  confirmedproductorservice: "productOrService", confirmedoffering: "productOrService",
  offering: "productOrService", productorservice: "productOrService", product: "productOrService",
  productname: "productOrService", productcategory: "productOrService", producttype: "productOrService",
  productrange: "productOrService", productcollection: "productOrService", collectionname: "productOrService",
  clothingcategory: "productOrService", course: "productOrService", coursename: "productOrService",
  coursetype: "productOrService", subject: "productOrService", subjectorcourse: "productOrService",
  programme: "productOrService", programmename: "productOrService", programmetype: "productOrService",
  projectname: "productOrService", propertytype: "productOrService", service: "productOrService",
  experience: "productOrService", experiencename: "productOrService", experiencetype: "productOrService",
  venuetype: "productOrService", appname: "productOrService", topic: "productOrService",
  style: "productOrService", softwarecategory: "productOrService",
  targetcustomer: "targetCustomer", idealcustomer: "targetCustomer", audience: "targetCustomer",
  differentiator: "differentiator", uniquesellingpoint: "differentiator", usp: "differentiator",
  keybenefit: "differentiator", confirmedcustomerproblem: "differentiator", customerneed: "differentiator",
  workflow: "workflow", usecase: "workflow", businessworkflow: "workflow",
  verifiedworkflow: "workflow", verifiedworkfloworusecase: "workflow",
  offer: "offer", offername: "offer", promotion: "offer", deal: "offer",
};

const PLACEHOLDER_INPUT_DETAILS: Record<CampaignTemplatePlaceholderInputKey, {
  label: string; whyNeeded: string; requiredBeforeLaunch: boolean; matcher: RegExp;
}> = {
  businessName: { label: "Business or brand name", whyNeeded: "Use the advertiser's verified business, brand, developer, institute or venue identity.", requiredBeforeLaunch: true, matcher: /brand|business name|developer|institute|venue name|venue identity/i },
  industry: { label: "Verified industry", whyNeeded: "Use the industry recorded in the saved business profile.", requiredBeforeLaunch: false, matcher: /industry/i },
  location: { label: "Verified city or location", whyNeeded: "Confirm the location used in copy against the advertiser's actual market.", requiredBeforeLaunch: true, matcher: /city|location|address/i },
  serviceAreas: { label: "Confirmed service areas", whyNeeded: "List only areas the advertiser currently serves or can deliver to.", requiredBeforeLaunch: true, matcher: /service area|coverage|area/i },
  productOrService: { label: "Product, service, programme, project or experience", whyNeeded: "Identify the exact offering named in campaign copy and the destination page.", requiredBeforeLaunch: true, matcher: /product|service|collection|category|course|subject|programme|program|project|property|experience|venue|app|topic|style|offering/i },
  targetCustomer: { label: "Target customer", whyNeeded: "Confirm or edit the customer description; it is context, not an automatically activated audience.", requiredBeforeLaunch: false, matcher: /target customer|ideal customer|audience|customer segment/i },
  differentiator: { label: "Verified customer problem, benefit or differentiator", whyNeeded: "Use only a problem or benefit the advertiser can substantiate.", requiredBeforeLaunch: false, matcher: /problem|differentiator|benefit|customer need|usp/i },
  workflow: { label: "Advertised workflow or use case", whyNeeded: "Confirm the workflow or use case is supported by the advertised offering.", requiredBeforeLaunch: true, matcher: /workflow|use case/i },
  offer: { label: "Confirmed offer (optional)", whyNeeded: "Add only a current offer with advertiser-confirmed terms, or remove the offer reference.", requiredBeforeLaunch: false, matcher: /offer|promotion|deal/i },
};

const normalizePlaceholderToken = (token: string) =>
  token.toLocaleLowerCase().replace(/[^a-z0-9]/g, "");

export function collectCampaignTemplatePlaceholderTokens(value: unknown): string[] {
  const tokens = new Map<string, string>();
  const visit = (entry: unknown): void => {
    if (typeof entry === "string") {
      for (const match of entry.matchAll(/\[([^\[\]\n]+)\]/g)) {
        const token = match[1]?.trim() ?? "";
        if (token) tokens.set(normalizePlaceholderToken(token), token);
      }
    } else if (Array.isArray(entry)) {
      entry.forEach(visit);
    } else if (entry && typeof entry === "object") {
      Object.values(entry as Record<string, unknown>).forEach(visit);
    }
  };
  visit(value);
  return [...tokens.values()].sort((a, b) => a.localeCompare(b));
}

function buildPlaceholderInputMetadata(
  templateId: string,
  item: CampaignStarterTemplate,
  playbook: CampaignTemplateMarketingPlaybook,
): Pick<CampaignTemplateMarketingPlaybook, "placeholderInputs" | "setupRequirements"> {
  const setupRequirements = [...playbook.setupRequirements];
  const requirementByKey = new Map<CampaignTemplatePlaceholderInputKey, string>();
  const ensureRequirement = (inputKey: CampaignTemplatePlaceholderInputKey, token: string) => {
    const existing = setupRequirements.find(requirement =>
      PLACEHOLDER_INPUT_DETAILS[inputKey].matcher.test(requirement.id + " " + requirement.label)
    );
    if (existing) {
      requirementByKey.set(inputKey, existing.id);
      return existing.id;
    }
    const id = "placeholder-" + inputKey;
    setupRequirements.push({
      id,
      label: PLACEHOLDER_INPUT_DETAILS[inputKey].label,
      whyNeeded: PLACEHOLDER_INPUT_DETAILS[inputKey].whyNeeded +
        " This playbook uses [" + token + "]; supply the value or edit/remove that copy before launch.",
      requiredBeforeLaunch: PLACEHOLDER_INPUT_DETAILS[inputKey].requiredBeforeLaunch,
      inputType: "ADVERTISER_INPUT",
    });
    requirementByKey.set(inputKey, id);
    return id;
  };

  const placeholderInputs: CampaignTemplatePlaceholderInput[] = [];
  for (const token of collectCampaignTemplatePlaceholderTokens(item)) {
    const inputKey = PLACEHOLDER_INPUT_BY_TOKEN[normalizePlaceholderToken(token)];
    if (!inputKey) {
      throw new Error("Active campaign template \"" + templateId + "\" contains unmapped placeholder [" +
        token + "]. Add an explicit advertiser-input mapping before activating it.");
    }
    const setupRequirementId = requirementByKey.get(inputKey) ?? ensureRequirement(inputKey, token);
    placeholderInputs.push({ token, inputKey, inputLabel: PLACEHOLDER_INPUT_DETAILS[inputKey].label, setupRequirementId });
  }
  return { placeholderInputs, setupRequirements };
}


function template(item: CampaignStarterTemplateInput): CampaignStarterTemplate {
  const missing = [
    ["Google headlines", item.googleHeadlines.length > 0],
    ["Google descriptions", item.googleDescriptions.length > 0],
    ["Meta primary text", typeof item.metaPrimaryText === "string" && item.metaPrimaryText.length > 0],
    ["Meta headline", typeof item.metaHeadline === "string" && item.metaHeadline.length > 0],
    ["Meta description", typeof item.metaDescription === "string" && item.metaDescription.length > 0],
    ["creative blueprint", Boolean(item.creative?.visualDirection.trim() && item.creative.imagePrompt.trim())],
  ].filter(([, present]) => !present).map(([field]) => field);

  if (missing.length > 0) {
    throw new Error(`Campaign template "${item.id}" is missing explicit author content: ${missing.join(", ")}.`);
  }

  const hasPlaybook = Boolean(item.marketingPlaybook);
  const lifecycleStatus = item.marketingPlaybook?.lifecycleStatus ??
    (hasPlaybook || item.id === "general-website-traffic" ? "ACTIVE" as const : "DEPRECATED" as const);
  const sourceMetaPlan = item.marketingPlaybook?.providerPlans.metaAds;
  const metaPlanMatchesSharedObjective = !sourceMetaPlan || sourceMetaPlan.objective === item.objective;
  const metaPlan = sourceMetaPlan && !metaPlanMatchesSharedObjective
    ? {
        ...sourceMetaPlan,
        availability: "PREVIEW_ONLY" as const,
        supportedCreativeFormats: [],
        previewOnlyCreativeFormats: ["SINGLE_IMAGE", "SINGLE_VIDEO", "CAROUSEL"] as CampaignCreativeFormat[],
        limitation: `The Meta ${sourceMetaPlan.objective.replace(/_/g, " ")} plan does not match this template's shared ${item.objective.replace(/_/g, " ")} campaign objective. It is preview-only until the provider-specific objective can be handed off independently.`,
      }
    : sourceMetaPlan;
  const metaFormatDetails = sourceMetaPlan
    ? buildMetaCreativeFormats(`${item.id}-meta-format-spec`)
    : [];
  const metaPlanWithFormatDetails = metaPlan
    ? {
        ...metaPlan,
        supportedCreativeFormatDetails: metaFormatDetails.filter((format) =>
          metaPlan.supportedCreativeFormats?.includes(format.format) === true,
        ),
        previewOnlyCreativeFormatDetails: metaFormatDetails.filter((format) =>
          metaPlan.previewOnlyCreativeFormats?.includes(format.format) === true,
        ),
      }
    : undefined;
  const marketingPlaybook = item.marketingPlaybook
    ? {
      ...item.marketingPlaybook,
      providerPlans: {
        ...item.marketingPlaybook.providerPlans,
        ...(metaPlanWithFormatDetails ? { metaAds: metaPlanWithFormatDetails } : {}),
      },
      schemaVersion: 2 as const,
      version: item.marketingPlaybook.version ?? "1.1.0",
      lifecycleStatus,
      subIndustry: item.marketingPlaybook.subIndustry ?? item.marketingPlaybook.useCaseLabel,
      supportedObjectives: [item.objective],
    }
    : undefined;
  const normalizedMetaPlan = marketingPlaybook?.providerPlans.metaAds;
  const canLaunchMetaFromTemplate = normalizedMetaPlan?.availability === "SUPPORTED" &&
    normalizedMetaPlan.supportedCreativeFormats?.includes("SINGLE_IMAGE") === true;
  const providers = normalizedMetaPlan
    ? canLaunchMetaFromTemplate
      ? [...new Set([...item.providers.filter((provider) => provider !== "metaAds"), "metaAds" as CampaignTemplateProvider])]
      : item.providers.filter((provider) => provider !== "metaAds")
    : item.providers;
  const normalized = {
    ...item,
    providers,
    version: marketingPlaybook?.version ?? "1.0.0",
    lifecycleStatus,
    ...(marketingPlaybook ? { marketingPlaybook } : {}),
    googleLongHeadlines: item.googleLongHeadlines ?? [],
  };
  const withHierarchy: CampaignStarterTemplate = {
    ...normalized,
    hierarchy: buildCampaignTemplateHierarchy(normalized),
  };
  if (!marketingPlaybook || lifecycleStatus !== "ACTIVE") return withHierarchy;
  const placeholderMetadata = buildPlaceholderInputMetadata(item.id, withHierarchy, marketingPlaybook);
  return {
    ...withHierarchy,
    marketingPlaybook: { ...marketingPlaybook, ...placeholderMetadata },
  };
}

/**
 * Creative-first campaign starters: business fit, objective, provider suggestions,
 * editable ad copy and an image-production blueprint. No budgets, schedules, account IDs,
 * audience IDs, tracking IDs or publishable media placeholders.
 */
export const CAMPAIGN_STARTER_TEMPLATES: CampaignStarterTemplate[] = [
  template({
    id: "apparel-new-collection-launch",
    name: "Launch a new clothing collection",
    description: "Introduce a newly released apparel collection to shoppers exploring new arrivals and relevant clothing categories.",
    industry: "ECOMMERCE",
    objective: "SALES",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "OFFSITE_CONVERSIONS",
    tags: ["apparel", "fashion", "new collection", "new arrivals", "collection launch"],
    googleHeadlines: ["Explore [Collection Name]", "Discover New Arrivals", "Shop [Clothing Category]", "View the Latest Collection"],
    googleDescriptions: ["Explore [Brand Name]'s [collection name] and review styles, sizes and product details.", "Browse the [clothing category] collection and choose products that match your preferences."],
    metaPrimaryText: "Discover [Collection Name] from [Brand Name]. Explore the styles, review product details and find pieces for your wardrobe.",
    metaHeadline: "Explore the new collection",
    metaDescription: "View collection details.",
    creative: apparelCreative("Show a coherent edit of new apparel pieces styled for the collection's real audience. Use product-led fashion photography, visible garment details and a clean retail or studio environment. Do not imply a discount or unverified product claim.", "Meet the new collection", "Explore the latest styles"),
    marketingPlaybook: apparelPlaybook({
      schemaVersion: 1, verticalId: "APPAREL_FASHION", useCaseId: "NEW_COLLECTION_LAUNCH", useCaseLabel: "New collection launch",
      businessFit: { summary: "For apparel brands or retailers introducing a defined new collection with a dedicated collection page.", productCategories: ["Casual wear", "Everyday apparel", "Seasonal collections", "Brand collections"], businessModels: ["ONLINE_ONLY", "HYBRID", "STORE_FRONT"], notSuitableFor: ["A single-product offer with no collection page", "Businesses without current collection or product information"] },
      strategy: {
        businessProblem: "Potential shoppers may not know a new collection is available or where to explore its products.",
        funnelStage: "CONSIDERATION", primaryAction: "Visit the collection page and review available products.",
        whyThisFits: "Collection-level search intent maps to a focused landing page while messaging introduces the collection without assuming a discount or product claim.",
        whenToUse: ["A new collection or range is ready to browse", "A dedicated collection page is live", "Product availability and destination URLs are verified"],
        whenNotToUse: ["The collection page is not published", "Advertised products are unavailable", "The business cannot confirm that the range is new"],
        messageAngles: [
          { id: "collection-introduction", label: "Collection introduction", angle: "Introduce the verified collection name and invite shoppers to explore its range.", proofRequired: ["Confirmed collection name", "Live collection URL"] },
          { id: "category-relevance", label: "Category relevance", angle: "Lead with the actual apparel category or style being searched.", proofRequired: ["Accurate product/category taxonomy"] },
          { id: "product-detail", label: "Product detail", angle: "Help shoppers understand which products are included before visiting.", proofRequired: ["Current product titles, imagery and availability"] },
        ],
      },
      audienceSegments: [
        { id: "new-arrival-searchers", label: "New-arrival and collection searchers", intent: "Actively searching for new arrivals or a relevant clothing collection.", rationale: "This intent aligns with a collection-level destination and consideration of available products.", exclusionsToConsider: ["Irrelevant clothing categories", "Locations the business cannot serve"] },
        { id: "brand-category-considerers", label: "Brand and category considerers", intent: "Comparing brands or exploring a defined apparel category.", rationale: "Use category-specific messaging and a matching collection destination.", exclusionsToConsider: ["Existing customers only when a separate acquisition strategy is intended"] },
      ],
      providerPlans: {
        googleAds: { availability: "SUPPORTED", campaignType: "SEARCH", performanceGoal: "CONVERSIONS", destinationIntent: "A live collection page containing the advertised apparel range.", prerequisites: ["Verified collection page URL", "Accurate product/category details", "A valid purchase or advertiser-approved conversion action"], adGroups: [{ id: "collection-intent", name: "Collection and new-arrival intent", purpose: "Keep collection-level and new-arrival searches together.", rationale: "These search themes share one landing page and customer action; separate groups are unnecessary until categories have distinct destinations or a test hypothesis.", keywordThemes: ["new clothing collection", "new arrivals [clothing category]", "[brand] collection", "shop [clothing category]"], keywordThemesRecommendationOnly: true, adVariantMode: "SINGLE_AD" }] },
        metaAds: { availability: "PREVIEW_ONLY", objective: "SALES", optimizationGoal: "OFFSITE_CONVERSIONS", rationale: "A Meta sales concept is useful for planning, but the current general Meta campaign creation route does not support this standard sales setup.", destinationIntent: "A live collection page.", prerequisites: ["Meta Pixel or Conversions API purchase event", "Verified collection page URL", "Page and Instagram identity where applicable"], limitation: "Preview only. Do not hand off as a launch-ready standard Meta sales campaign; current live Meta creation is restricted to the Catalog Dynamic Product Ads allowlist." },
      },
      creativePlan: { concept: "A product-led collection introduction with clear garment detail and one consistent styling direction.", copyApproach: "Name the verified collection/category and explain what shoppers can browse. Leave unverified claims and offers unresolved.", formatRecommendations: ["Responsive Search Ad copy for Google Search", "4:5 single-image social concept for preview"], requiredAssets: ["Current collection/product photography", "Verified collection landing page", "Brand identity assets if used"], destinationIntent: "Collection landing page." },
      setupRequirements: [
        { id: "collection-name", label: "Collection name", whyNeeded: "Keeps copy and landing-page context specific.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "collection-url", label: "Collection page URL", whyNeeded: "The destination must show the products described in the ad.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "purchase-event", label: "Purchase conversion action", whyNeeded: "Required to optimise and measure a conversion-focused campaign.", requiredBeforeLaunch: true, inputType: "ACCOUNT_RESOURCE" },
        { id: "offer-confirmation", label: "Confirmed offer (if any)", whyNeeded: "Only include an offer after the advertiser verifies its terms.", requiredBeforeLaunch: false, inputType: "OPTIONAL_CONFIRMATION" },
      ],
      measurement: { primaryOutcome: "Purchases or the advertiser-approved conversion action.", supportingMetrics: ["Search term relevance", "Landing-page engagement", "Click-through rate", "Conversion rate"], trackingRequirements: ["Verify the selected conversion action and attribution settings before launch."] },
    }),
  }),
  template({
    id: "apparel-category-sales-performance-max",
    name: "Drive sales for a clothing category",
    description: "Build a category-led sales campaign with a dedicated landing page and manually selected Performance Max assets. This playbook does not connect a Merchant Center product feed.",
    industry: "ECOMMERCE",
    objective: "SALES",
    providers: ["googleAds"],
    googleCampaignType: "PERFORMANCE_MAX",
    googlePerformanceGoal: "CONVERSION_VALUE",
    metaOptimizationGoal: "OFFSITE_CONVERSIONS",
    tags: ["apparel", "fashion", "category sales", "product discovery", "performance max"],
    googleHeadlines: ["Shop now", "Shop [Clothing Category]", "Explore [Brand Name]", "View [Product Category]"],
    googleLongHeadlines: ["Explore [Brand Name]'s [clothing category] and review available product details"],
    googleDescriptions: ["Browse [Brand Name]'s [clothing category] and review product information.", "Explore available products and visit the website for details."],
    metaPrimaryText: "Explore [Brand Name]'s [clothing category]. Browse product details and view the available range.",
    metaHeadline: "Explore the product range",
    metaDescription: "View product details.",
    creative: apparelCreative("Present a coherent category-level product selection with accurate product imagery and clear visual distinction between items. Keep product details consistent with the verified landing page; avoid unsupported price, sale or quality claims.", "Explore the collection", "Browse [Clothing Category]"),
    marketingPlaybook: apparelPlaybook({
      schemaVersion: 1, verticalId: "APPAREL_FASHION", useCaseId: "CATEGORY_PRODUCT_SALES", useCaseLabel: "Category-led product sales",
      businessFit: { summary: "For online apparel retailers with a maintained category or product landing page and current creative assets.", productCategories: ["Apparel categories", "Footwear", "Accessories", "Product collections"], businessModels: ["ONLINE_ONLY", "HYBRID"], notSuitableFor: ["Businesses without a verified category or product destination", "Store-only businesses without an eligible online landing page"] },
      strategy: {
        businessProblem: "Shoppers need to explore a relevant clothing category and view products before making a purchase decision.",
        funnelStage: "CONVERSION", primaryAction: "Visit a product detail page and complete a purchase.",
        whyThisFits: "A standard Performance Max campaign can use advertiser-selected image, logo and text assets with a verified category destination. This template does not attach Merchant Center inventory or dynamic product listings.",
        whenToUse: ["A category or product landing page is live", "Required image and logo assets are available", "Purchase tracking is verified"],
        whenNotToUse: ["The category or product destination is unavailable", "Creative assets or brand identity assets are missing", "The business only wants offline enquiries"],
        messageAngles: [
          { id: "category-range", label: "Category range", angle: "Introduce the selected apparel category and make the range easy to explore.", proofRequired: ["Verified category taxonomy", "Live category page"] },
          { id: "product-discovery", label: "Product discovery", angle: "Use current product imagery and descriptions to help people browse the category.", proofRequired: ["Current product imagery", "Accurate product descriptions and landing page"] },
          { id: "landing-page-relevance", label: "Landing-page relevance", angle: "Keep the selected products, creative and category destination consistent.", proofRequired: ["Verified destination URL", "Current product details and imagery"] },
        ],
      },
      audienceSegments: [
        { id: "category-shoppers", label: "Category-intent shoppers", intent: "Looking for a specific apparel category or product type.", rationale: "A category page and manually selected creative assets align the product range with the shopper's intent.", exclusionsToConsider: ["Out-of-stock products", "Categories not carried by the retailer"] },
        { id: "product-comparers", label: "Product comparers", intent: "Comparing styles, product details and options.", rationale: "Accurate item-level information supports consideration before purchase.", exclusionsToConsider: ["Invalid or discontinued product URLs"] },
      ],
      providerPlans: {
        googleAds: { availability: "SUPPORTED", campaignType: "PERFORMANCE_MAX", performanceGoal: "CONVERSION_VALUE", destinationIntent: "A verified category or product landing page with manually selected Performance Max creative assets.", prerequisites: ["Eligible Google Ads account with Performance Max creation capability", "Verified website and category/product final URL", "Purchase conversion tracking and value/currency settings", "Landscape image, square image and logo assets for the Asset Group"], assetGroup: { name: "Apparel category product assets", purpose: "Group text, imagery and landing-page context for one coherent apparel category.", rationale: "One focused Asset Group keeps creative and landing-page intent consistent. Add another only for a genuinely distinct category or separately justified strategy.", searchThemeSuggestions: ["[clothing category] online", "shop [product type]", "[brand] [clothing category]"] } },
        metaAds: { availability: "PREVIEW_ONLY", objective: "SALES", optimizationGoal: "OFFSITE_CONVERSIONS", rationale: "A Meta catalogue sales concept is relevant only when catalogue and product event setup exist; the current app does not expose general catalogue sales launch through this template route.", destinationIntent: "Product catalogue and matching product detail pages.", prerequisites: ["Meta catalogue with current items", "Pixel or Conversions API events", "Verified Page / Instagram identity"], limitation: "Preview only. Current live Meta creation remains restricted to the existing Catalog Dynamic Product Ads allowlist and its dedicated checks." },
      },
      creativePlan: { concept: "A category-led product sales concept using manually selected Performance Max text, image and logo assets.", copyApproach: "Use verified category and product names. Do not add sale prices, availability claims or discounts unless confirmed by the advertiser.", formatRecommendations: ["Google Performance Max Asset Group with selected text and image assets", "Category or product landing page", "Meta catalogue concept for review only"], requiredAssets: ["At least one landscape image", "At least one square image", "A valid logo asset", "Verified category or product final URL"], destinationIntent: "A category or product landing page that matches the selected creative assets." },
      setupRequirements: [
        { id: "category-destination", label: "Category landing page", whyNeeded: "The destination must correspond to the advertised product group.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "purchase-tracking", label: "Purchase conversion tracking", whyNeeded: "The campaign uses conversion value as its optimisation goal and needs an active purchase event with value/currency.", requiredBeforeLaunch: true, inputType: "ACCOUNT_RESOURCE" },
        { id: "product-scope", label: "Products included on the landing page", whyNeeded: "Keeps the selected creative and category destination aligned.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
      ],
      measurement: { primaryOutcome: "Purchase conversion value.", supportingMetrics: ["Product detail page visits", "Add-to-cart events", "Purchase conversion rate", "Asset quality and landing-page engagement"], trackingRequirements: ["Verify purchase value/currency parameters", "Check creative asset quality and landing-page accuracy."] },
    }),
  }),
  template({
    id: "apparel-product-discovery",
    name: "Drive discovery for clothing products",
    description: "Reach shoppers researching a clothing type or style and direct them to a focused category or product information page.",
    industry: "ECOMMERCE",
    objective: "WEBSITE_TRAFFIC",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CLICKS",
    metaOptimizationGoal: "LANDING_PAGE_VIEWS",
    tags: ["apparel", "fashion", "product discovery", "clothing categories", "website traffic"],
    googleHeadlines: ["Explore [Clothing Category]", "Find [Product Type]", "View [Brand Name] Styles", "Browse Clothing Options"],
    googleDescriptions: ["Explore [clothing category] options from [Brand Name] and review product details.", "Visit the category page to browse styles and available products."],
    metaPrimaryText: "Looking for [clothing category]? Explore the range from [Brand Name] and review product details before choosing.",
    metaHeadline: "Discover clothing styles",
    metaDescription: "Browse the product range.",
    creative: apparelCreative("Show one apparel category or product type in a clear lifestyle or product-detail context. Use the actual category; avoid broad claims about quality, comfort or sustainability unless verified by the advertiser.", "Find your style", "Explore [Clothing Category]"),
    marketingPlaybook: apparelPlaybook({
      schemaVersion: 1, verticalId: "APPAREL_FASHION", useCaseId: "PRODUCT_DISCOVERY", useCaseLabel: "Product discovery and category traffic",
      businessFit: { summary: "For clothing retailers who want relevant visitors to discover a product type or category before a purchase decision.", productCategories: ["Casual wear", "Ethnic wear", "Formal wear", "Streetwear", "Footwear", "Accessories"], businessModels: ["ONLINE_ONLY", "HYBRID", "STORE_FRONT"], notSuitableFor: ["Lead-only businesses with no product destination", "A product category without a live page or accurate information"] },
      strategy: {
        businessProblem: "People researching a clothing type or style need a relevant destination where they can compare the available range.",
        funnelStage: "DISCOVERY", primaryAction: "Visit a relevant category or product page.",
        whyThisFits: "Search themes reflect category research and route visitors to a matching page without assuming purchase intent or a particular offer.",
        whenToUse: ["A category or product page is live", "The business wants relevant visits and product discovery", "The destination matches the keyword themes"],
        whenNotToUse: ["The primary goal is a tracked purchase and conversion optimisation is the stated objective", "The destination is generic or unrelated to the advertised category"],
        messageAngles: [
          { id: "category-exploration", label: "Category exploration", angle: "Invite shoppers to browse a clearly named apparel category.", proofRequired: ["Verified category name", "Relevant destination URL"] },
          { id: "style-discovery", label: "Style discovery", angle: "Describe a style or garment type using the retailer's actual taxonomy.", proofRequired: ["Accurate product taxonomy and examples"] },
          { id: "range-navigation", label: "Range navigation", angle: "Help visitors find the right section of the product range.", proofRequired: ["Working category navigation"] },
        ],
      },
      audienceSegments: [
        { id: "category-researchers", label: "Category researchers", intent: "Searching for a clothing category or product type.", rationale: "The query indicates an information or discovery need served by a focused category page.", exclusionsToConsider: ["Unrelated garment types", "Locations outside the store/delivery footprint when relevant"] },
        { id: "style-explorers", label: "Style explorers", intent: "Exploring different styles before choosing a product.", rationale: "Creative helps visitors understand the actual range without unsupported claims.", exclusionsToConsider: ["Search themes unrelated to the catalogue"] },
      ],
      providerPlans: {
        googleAds: { availability: "SUPPORTED", campaignType: "SEARCH", performanceGoal: "CLICKS", destinationIntent: "A relevant category page or product discovery landing page.", prerequisites: ["Relevant live category page", "Accurate product/category naming", "Destination page works on mobile"], adGroups: [{ id: "category-discovery", name: "Clothing category discovery", purpose: "Capture non-brand category and product-type research.", rationale: "One intent cluster is sufficient initially. Split by category only when there are distinct destinations and different search intent.", keywordThemes: ["[clothing category] styles", "types of [clothing category]", "shop [product type]", "[style] clothing"], keywordThemesRecommendationOnly: true, adVariantMode: "SINGLE_AD" }] },
        metaAds: { availability: "PREVIEW_ONLY", objective: "WEBSITE_TRAFFIC", optimizationGoal: "LANDING_PAGE_VIEWS", rationale: "A Meta traffic concept can be reviewed, but it is not a supported standard live launch route in the current campaign creation implementation.", destinationIntent: "The same relevant category or product discovery landing page.", prerequisites: ["Verified destination page", "Meta Page / Instagram identity", "Page-view measurement where used"], limitation: "Preview only. Do not present as a launch-ready general Meta traffic campaign." },
      },
      creativePlan: { concept: "A category introduction that helps a shopper understand what apparel they will find after clicking.", copyApproach: "Use exact product categories and direct browsing language. Keep benefits, fabric claims and discounts out unless verified.", formatRecommendations: ["Responsive Search Ad copy", "4:5 single-image concept for social preview", "Video concept only when an approved uploaded-video workflow is available"], requiredAssets: ["Product/category photography", "Mobile-ready category page", "Accurate product taxonomy"], destinationIntent: "Category or product discovery page." },
      setupRequirements: [
        { id: "category", label: "Clothing category or product type", whyNeeded: "Keeps keywords and ad copy aligned with the actual catalogue.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "category-url", label: "Category destination URL", whyNeeded: "Ensures visitors land on the section described in the ad.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "delivery-area", label: "Delivery or store service area (if restricted)", whyNeeded: "The advertiser must define where products can be purchased or collected.", requiredBeforeLaunch: false, inputType: "OPTIONAL_CONFIRMATION" },
      ],
      measurement: { primaryOutcome: "Relevant visits to the selected category or product page.", supportingMetrics: ["Search term relevance", "Click-through rate", "Landing-page engagement", "Product detail page views"], trackingRequirements: ["Configure page-view and downstream events appropriate to the business model."] },
    }),
  }),
  template({
    id: "apparel-local-styling-enquiries",
    name: "Generate local clothing and styling enquiries",
    description: "Help nearby customers discover a local apparel retailer or styling studio and contact the team about clothing, fit or styling enquiries.",
    industry: "ECOMMERCE",
    objective: "LEADS",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["apparel", "fashion", "local enquiries", "styling", "service area"],
    googleHeadlines: ["Contact [Brand Name]", "Explore [Clothing Category]", "Ask About Styling", "Request More Details"],
    googleDescriptions: ["Contact [Brand Name] for information about its clothing range, styling or fit options.", "Request details about the clothing options and the next steps for contacting the team."],
    metaPrimaryText: "Looking for clothing or styling help nearby? Contact [Brand Name] to ask about the available service and product range.",
    metaHeadline: "Contact the team",
    metaDescription: "Ask about clothing and styling.",
    creative: apparelCreative("Show a confident apparel specialist helping a shopper with a clothing or fit enquiry in a bright local fashion studio or retail setting. Do not invent services, guarantees, availability or opening hours.", "Let's find the right fit", "Ask about clothing and fit support", "SERVICE_IN_ACTION"),
    marketingPlaybook: apparelPlaybook({
      schemaVersion: 1, verticalId: "APPAREL_FASHION", useCaseId: "LOCAL_STYLING_ENQUIRIES", useCaseLabel: "Local clothing and styling enquiries",
      businessFit: { summary: "For a local apparel retailer, styling studio or service-area business that can respond to clothing, fit or styling enquiries.", productCategories: ["Clothing retail", "Apparel boutiques", "Personal styling or fit services"], businessModels: ["SERVICE_AREA", "STORE_FRONT", "HYBRID"], notSuitableFor: ["Online-only retailers with no local contact or service area", "Businesses that do not provide the promoted styling, fit or product enquiry service"] },
      strategy: {
        businessProblem: "Nearby customers may want help with clothing choices, fit or styling, or need to contact a local apparel business before visiting or requesting a quote.",
        funnelStage: "CONVERSION", primaryAction: "Contact the team or request information about the clothing, fit or styling service.",
        whyThisFits: "Local high-intent search themes can connect relevant customers to a verified service area and a clear contact or enquiry action.",
        whenToUse: ["A service area or store location and contact method are verified", "The retailer can respond to enquiries", "Location and call assets are eligible and configured"],
        whenNotToUse: ["The business has no service area, storefront or supported local enquiry path", "The advertised area is not served", "The business cannot answer or measure enquiries"],
        messageAngles: [
          { id: "local-discovery", label: "Local business discovery", angle: "Help customers discover the local apparel business and its verified service area.", proofRequired: ["Verified service area or store location", "Current business contact details"] },
          { id: "styling-fit-enquiry", label: "Styling and fit enquiry", angle: "Invite customers to ask about the clothing, styling or fit support the business actually provides.", proofRequired: ["Confirmed styling or fit service details", "A working enquiry/contact process"] },
          { id: "contact-action", label: "Contact the team", angle: "Make the next contact step clear and easy.", proofRequired: ["Working phone or enquiry path", "Response process"] },
        ],
      },
      audienceSegments: [
        { id: "nearby-local-apparel-searchers", label: "Nearby local apparel searchers", intent: "Searching for local clothing retail, apparel help or a styling/fit service in a chosen area.", rationale: "The customer wants local help, so the selected service area or store location must reflect where the business can actually respond.", exclusionsToConsider: ["Areas outside the confirmed service area or store catchment", "Online-only shoppers when no online destination is available"] },
        { id: "local-apparel-enquirers", label: "Local apparel enquirers", intent: "Looking for clothing or styling information and checking how to contact a local business.", rationale: "A contact-focused message supports enquiries without promising stock, appointment availability or a particular result.", exclusionsToConsider: ["Product categories the store does not carry"] },
      ],
      providerPlans: {
        googleAds: { availability: "SUPPORTED", campaignType: "SEARCH", performanceGoal: "CONVERSIONS", destinationIntent: "A verified contact, service-information or quote-request destination.", prerequisites: ["Verified service area or store location and current contact details", "Advertiser-selected target areas", "Eligible location/call assets where used", "A measurable contact or enquiry conversion action"], adGroups: [{ id: "local-store-intent", name: "Local apparel service intent", purpose: "Capture local searches for an apparel business, clothing category or styling/fit enquiry.", rationale: "A single local-intent group is suitable initially; split by service area or product category only when distinct destinations and evidence justify it.", keywordThemes: ["clothing shop near me", "[clothing category] in [city]", "local personal styling [city]", "apparel fit service [city]"], keywordThemesRecommendationOnly: true, adVariantMode: "SINGLE_AD" }] },
        metaAds: { availability: "PREVIEW_ONLY", objective: "LEADS", optimizationGoal: "LEAD_GENERATION", rationale: "The local lead concept is useful for planning, but standard Meta lead generation is not an available general live-creation route in the current app.", destinationIntent: "A verified contact or store-information destination.", prerequisites: ["Verified Page / Instagram identity", "Approved enquiry destination", "Advertiser-confirmed service area"], limitation: "Preview only. Do not imply that the current Meta integration can launch this general lead campaign." },
      },
      creativePlan: { concept: "A real styling-assistance moment showing an apparel specialist helping a customer explore a clothing or fit choice.", copyApproach: "Invite local customers to contact the team about the promoted clothing or styling service. Mention service area, opening hours or availability only after verification.", formatRecommendations: ["Responsive Search Ad with local contact intent", "4:5 service-in-action image concept for social preview"], requiredAssets: ["Local studio, storefront or apparel specialist photography", "Verified service/contact page", "Accurate store identity assets where used"], destinationIntent: "Service-information or contact page." },
      setupRequirements: [
        { id: "service-area", label: "Verified service area or store location", whyNeeded: "Location suggestions must reflect the area where the business actually serves or can be contacted.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "contact-method", label: "Working phone or enquiry method", whyNeeded: "The advertised action must be available to customers.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "contact-conversion", label: "Contact or enquiry conversion action", whyNeeded: "Measures the action the campaign intends to drive.", requiredBeforeLaunch: true, inputType: "ACCOUNT_RESOURCE" },
        { id: "business-hours", label: "Business hours or service availability (if shown)", whyNeeded: "Hours or availability must be verified before inclusion in ad copy or assets.", requiredBeforeLaunch: false, inputType: "OPTIONAL_CONFIRMATION" },
      ],
      measurement: { primaryOutcome: "Qualified local enquiries or contact actions.", supportingMetrics: ["Calls or contact clicks", "Enquiry form submissions", "Local search term relevance", "Service-information page engagement"], trackingRequirements: ["Verify call and form conversion actions", "Confirm the service area or store location before activation."] },
    }),
  }),
  template({
    id: "ecommerce-sales-search",
    name: "Drive product sales",
    description: "Reach shoppers looking for products like yours and send them to a relevant product or collection page.",
    industry: "ECOMMERCE",
    objective: "SALES",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "OFFSITE_CONVERSIONS",
    tags: ["online store", "product discovery", "purchases"],
    googleHeadlines: ["Shop [Product Category]", "Explore [Brand Name]", "Find [Product Type]"],
    googleDescriptions: ["Browse [Brand Name]'s [product category] and review product details.", "Explore the range and visit the product page to find the right option."],
    metaPrimaryText: "Explore [Brand Name]'s [product category]. Browse product details and find an option that fits your needs.",
    metaHeadline: "Explore the collection",
    metaDescription: "See product details on the website.",
    marketingPlaybook: searchPlaybook({
      verticalId: "ECOMMERCE_GENERAL", useCaseId: "PRODUCT_CATEGORY_SEARCH_SALES", useCaseLabel: "Product category search sales",
      fit: "For online retailers with current product pages and a clear purchase flow.",
      categories: ["Consumer products", "Product categories", "Online retail collections"], businessModels: ["ONLINE_ONLY", "HYBRID"],
      notSuitableFor: ["Businesses without an online checkout or approved purchase destination", "Service-only businesses without product pages"],
      problem: "Shoppers researching a product category need a relevant page to evaluate products and complete a purchase.",
      funnelStage: "CONVERSION", primaryAction: "Visit a product/category page and complete a purchase.",
      why: "High-intent product and category searches can be matched to a specific landing page and measurable purchase action.",
      whenToUse: ["Product pages are current", "Checkout works on mobile and desktop", "Purchase conversion tracking is verified"],
      whenNotToUse: ["Product pages or checkout are unavailable", "Product availability or claims cannot be verified", "The business is primarily seeking offline enquiries"],
      messageAngles: [
        { id: "category-intent", label: "Category intent", angle: "Lead with the exact product category being searched.", proofRequired: ["Verified category and matching landing page"] },
        { id: "product-detail", label: "Product detail", angle: "Highlight product information substantiated on the destination page.", proofRequired: ["Current product details and accurate claims"] },
        { id: "offer-confirmed", label: "Confirmed offer", angle: "Mention an offer only after terms and eligibility are confirmed.", proofRequired: ["Advertiser-approved offer terms and dates"] }
      ],
      audiences: [
        { id: "category-intent-shoppers", label: "Category-intent shoppers", intent: "Searching for a product type or category before purchase.", rationale: "Their query maps to a relevant category or product page.", exclusionsToConsider: ["Unavailable products", "Categories not sold by the retailer"] },
        { id: "brand-product-searchers", label: "Brand and product searchers", intent: "Searching for a brand, product name or specification.", rationale: "Specific product intent should lead to its matching page.", exclusionsToConsider: ["Discontinued items", "Unsupported claims"] }
      ],
      performanceGoal: "CONVERSIONS", destination: "A live product or category page with a working purchase flow.",
      prerequisites: ["Verified product/category URL", "Current product details and availability", "Purchase conversion action with value/currency tracking"],
      adGroup: { id: "product-category-intent", name: "Product and category intent", purpose: "Capture product/category searches that share a relevant landing page.", rationale: "Split brand, category or product lines only when pages and intent materially differ.", keywordThemes: ["[product category] online", "buy [product type]", "[brand] [product name]", "shop [product category]"], keywordThemesRecommendationOnly: true, adVariantMode: "SINGLE_AD" },
      meta: { objective: "SALES", optimizationGoal: "OFFSITE_CONVERSIONS", rationale: "A Meta sales strategy can be reviewed, but the current general Meta creation path does not expose this standard workflow for launch.", destinationIntent: "Verified product/category page with working checkout.", prerequisites: ["Meta Pixel or Conversions API purchase event", "Verified product destination", "Page/Instagram identity"], limitation: "Preview only. No standard Meta sales campaign is submitted from this template." },
      creativeConcept: "Show actual products or a coherent category selection using current imagery and clear product context.",
      copyApproach: "Use accurate product/category names and verifiable details. Do not add price, discount, stock or delivery claims unless confirmed.",
      formats: ["Google Responsive Search Ad copy", "Product-led imagery for supported media workflows"],
      assets: ["Current product imagery", "Verified product/category landing page", "Brand assets when used"],
      setup: [
        { id: "product-category", label: "Advertised product category", whyNeeded: "Aligns search themes and copy with products actually sold.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "product-url", label: "Product or category URL", whyNeeded: "The landing page must contain advertised products.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "purchase-tracking", label: "Purchase conversion and value tracking", whyNeeded: "Measures and optimises a purchase-focused campaign.", requiredBeforeLaunch: true, inputType: "ACCOUNT_RESOURCE" },
        { id: "offer-details", label: "Confirmed offer terms (if any)", whyNeeded: "Avoids unverified discounts or offer conditions.", requiredBeforeLaunch: false, inputType: "OPTIONAL_CONFIRMATION" }
      ],
      outcome: "Verified purchases and purchase conversion value.", metrics: ["Search term relevance", "Product page engagement", "Add-to-cart events", "Purchase conversion rate"], tracking: ["Verify purchase event, transaction value and currency before launch."]
    }),
    creative: verticalCreative({
      layout: "PRODUCT_HERO", style: "Minimal product focus",
      visualDirection: "Show the actual product category using current product imagery, accurate material detail and a clean ecommerce setting. Keep the product identifiable without invented labels or feature claims.",
      overlayHeadline: "Explore the product range", overlaySupport: "Review product details",
      cta: "Shop now", metaCallToAction: "SHOP_NOW", backgroundColor: "#f3eee7", accentColor: "#b86b4b", textColor: "#30251f",
    }),
  }),
  template({
    id: "ecommerce-website-traffic",
    name: "Bring visitors to a collection",
    description: "Introduce a product range and bring relevant visitors to a focused collection page.",
    industry: "ECOMMERCE",
    objective: "WEBSITE_TRAFFIC",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CLICKS",
    metaOptimizationGoal: "LANDING_PAGE_VIEWS",
    tags: ["collection", "website visits", "product range"],
    marketingPlaybook: searchPlaybook({
      verticalId: "ECOMMERCE_GENERAL", useCaseId: "COLLECTION_DISCOVERY_TRAFFIC", useCaseLabel: "Collection discovery traffic",
      fit: "For retailers who want shoppers to discover a defined collection or category before selecting products.",
      categories: ["Product collections", "Seasonal ranges", "Defined product categories"], businessModels: ["ONLINE_ONLY", "HYBRID"],
      notSuitableFor: ["Businesses without a live collection/category page", "Campaigns ready to optimise for a measured purchase rather than discovery visits"],
      problem: "Potential customers may be interested in a product category but need a relevant collection page to explore the range.",
      funnelStage: "DISCOVERY", primaryAction: "Visit and browse a relevant collection or category page.",
      why: "Category and collection discovery searches can be routed to a focused destination and measured as qualified site visits.",
      whenToUse: ["A collection/category page is live", "The destination describes the range", "The business wants discovery traffic rather than direct purchase optimisation"],
      whenNotToUse: ["The page is generic or unrelated to search intent", "Purchase optimisation is the stated goal and measurement is ready", "The collection is no longer available"],
      messageAngles: [
        { id: "collection-introduction", label: "Collection introduction", angle: "Introduce the actual collection and show what shoppers can browse.", proofRequired: ["Confirmed collection name and live URL"] },
        { id: "category-exploration", label: "Category exploration", angle: "Describe the product category using the retailer's real taxonomy.", proofRequired: ["Accurate product/category details"] },
        { id: "range-navigation", label: "Range navigation", angle: "Explain what shoppers will find on the collection page.", proofRequired: ["Current product selection and page content"] }
      ],
      audiences: [
        { id: "category-researchers", label: "Category researchers", intent: "Exploring a product type, style or collection before choosing.", rationale: "A relevant category page helps compare products and browse the range.", exclusionsToConsider: ["Unrelated product categories", "Unavailable collections"] },
        { id: "new-range-discoverers", label: "New-range discoverers", intent: "Looking for recent or seasonal product ranges.", rationale: "Collection messaging is relevant only while the range is current.", exclusionsToConsider: ["Expired seasonal collections"] }
      ],
      performanceGoal: "CLICKS", destination: "A live collection/category page matching the advertised range.",
      prerequisites: ["Verified collection/category URL", "Current page content and products", "Mobile-friendly destination"],
      adGroup: { id: "collection-discovery", name: "Collection and category discovery", purpose: "Capture research and discovery queries for one product range.", rationale: "Create separate groups only for materially different destinations.", keywordThemes: ["explore [product category]", "[product collection] online", "[brand] collections", "styles of [product type]"], keywordThemesRecommendationOnly: true, adVariantMode: "SINGLE_AD" },
      meta: { objective: "WEBSITE_TRAFFIC", optimizationGoal: "LANDING_PAGE_VIEWS", rationale: "A Meta traffic concept is useful for planning, but the current general Meta creation flow does not provide a standard launch path for this setup.", destinationIntent: "A live collection or category page.", prerequisites: ["Verified destination page", "Meta Page/Instagram identity", "Page-view measurement where used"], limitation: "Preview only. This template does not submit a general Meta traffic campaign." },
      creativeConcept: "A collection overview that shows the range a shopper will discover after clicking.",
      copyApproach: "Invite exploration and use current product/category information. Do not imply newness or limited availability without confirmation.",
      formats: ["Google Responsive Search Ad copy", "Product/category imagery for supported media workflows"],
      assets: ["Current collection photography", "Verified collection/category page", "Brand assets when used"],
      setup: [
        { id: "collection-page", label: "Collection/category page", whyNeeded: "The destination must match the product range described.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "category-details", label: "Products included in the range", whyNeeded: "Keeps the advertised category accurate and current.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" }
      ],
      outcome: "Relevant visits to the selected collection/category page.", metrics: ["Search term relevance", "Click-through rate", "Landing-page engagement", "Product detail page views"], tracking: ["Configure page-view and downstream events that match the business objective."]
    }),
    googleHeadlines: ["Explore [Collection Name]", "Browse [Product Category]", "Discover [Brand Name]"],
    googleDescriptions: ["Browse the [product category] range and review current product information.", "Visit [Brand Name] to explore the collection and its available options."],
    metaPrimaryText: "Explore [Collection Name] from [Brand Name]. Browse the range and review the product information.",
    metaHeadline: "Explore the collection",
    metaDescription: "Browse the product range.",
    creative: verticalCreative({
      layout: "PRODUCT_HERO", style: "Editorial / magazine",
      visualDirection: "Show a coherent edit of products from one real collection. Use current product imagery and a clear visual hierarchy that supports browsing.",
      overlayHeadline: "Explore the collection", overlaySupport: "Browse the available range",
      cta: "Learn more", metaCallToAction: "LEARN_MORE", backgroundColor: "#f3eee7", accentColor: "#8b5e45", textColor: "#30251f",
    }),
  }),
  template({
    id: "local-services-leads",
    name: "Generate service enquiries",
    description: "Reach people looking for a local service and guide them to request a quote or contact your team.",
    industry: "LOCAL_SERVICES",
    objective: "LEADS",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["local business", "quote requests", "enquiries"],
    googleHeadlines: ["[Service] Near You", "Contact [Business Name]", "Request Service Details"],
    googleDescriptions: ["Learn about [Business Name]'s [service] and request more information.", "See available service details and contact the team about your requirements."],
    metaPrimaryText: "Need help with [service]? Learn about the services offered by [Business Name] and send an enquiry.",
    metaHeadline: "Request service information",
    metaDescription: "Tell us what you need.",
    marketingPlaybook: searchPlaybook({
      verticalId: "LOCAL_SERVICES", useCaseId: "LOCAL_SERVICE_LEAD_CAPTURE", useCaseLabel: "Local service lead capture",
      fit: "For service providers serving a defined area who can respond to calls, quote requests or forms.",
      categories: ["Home services", "Repairs and maintenance", "Professional local services"], businessModels: ["SERVICE_AREA", "STORE_FRONT", "HYBRID"],
      notSuitableFor: ["Online-only services with no contact path", "Businesses unable to serve or respond in the selected area"],
      problem: "People with a current service need want to find an appropriate provider and understand how to request help.",
      funnelStage: "CONVERSION", primaryAction: "Submit a service enquiry or contact the provider.",
      why: "Local service queries indicate a clear need and can be routed to a service-specific page or enquiry path.",
      whenToUse: ["The advertised service is currently offered", "Service areas and contact methods are confirmed", "Calls/forms can be measured and handled"],
      whenNotToUse: ["The service is unavailable in the selected location", "The team cannot respond to enquiries", "The destination or contact details do not work"],
      messageAngles: [
        { id: "service-fit", label: "Service fit", angle: "Describe the exact service offered and request types accepted.", proofRequired: ["Confirmed service list and eligibility"] },
        { id: "local-coverage", label: "Local coverage", angle: "Mention only verified service locations or coverage areas.", proofRequired: ["Current service-area list"] },
        { id: "quote-process", label: "Quote/contact process", angle: "Explain how a customer can request information or a quote.", proofRequired: ["Working contact workflow and response process"] }
      ],
      audiences: [
        { id: "active-service-seekers", label: "Active service seekers", intent: "Searching for the specific service or repair they need.", rationale: "Their need maps to the provider's service page and enquiry action.", exclusionsToConsider: ["Services not offered", "Areas outside confirmed coverage"] },
        { id: "local-provider-comparers", label: "Local provider comparers", intent: "Comparing providers for a defined service in an area.", rationale: "Factual service details and a clear contact path support consideration.", exclusionsToConsider: ["Locations not served", "Unsupported credentials or guarantees"] }
      ],
      performanceGoal: "CONVERSIONS", destination: "A service-specific page with working call, quote or enquiry method.",
      prerequisites: ["Verified service list and service areas", "Working phone/form destination", "Measurable call or lead conversion action"],
      adGroup: { id: "service-intent", name: "Service and local intent", purpose: "Capture queries for one defined local service and its service area.", rationale: "Separate by service only when each has a distinct page and meaningful search intent.", keywordThemes: ["[service] near me", "[service] in [city]", "request [service] quote", "[business name] [service]"], keywordThemesRecommendationOnly: true, adVariantMode: "SINGLE_AD" },
      meta: { objective: "LEADS", optimizationGoal: "LEAD_GENERATION", rationale: "A Meta lead concept can be planned, but general Meta Lead Ads are not enabled through the current provider creation route.", destinationIntent: "Verified service enquiry page or approved contact path.", prerequisites: ["Verified Page identity", "Approved lead/contact destination", "Confirmed service area and lead-response process"], limitation: "Preview only. Do not present as a launch-ready general Meta Lead Ads campaign." },
      creativeConcept: "Show the actual service being delivered in a credible setting, with a clear enquiry path.",
      copyApproach: "Describe confirmed services and locations; do not invent response times, guarantees, licences or prices.",
      formats: ["Google Responsive Search Ad copy", "Service-in-action imagery for supported formats"],
      assets: ["Accurate service photography", "Verified service landing page", "Current business identity assets"],
      setup: [
        { id: "service-name", label: "Service being advertised", whyNeeded: "Ensures copy matches a service the business offers.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "service-areas", label: "Service areas", whyNeeded: "Prevents ads implying service where the business cannot operate.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "lead-tracking", label: "Lead/call conversion action", whyNeeded: "Measures the primary contact action.", requiredBeforeLaunch: true, inputType: "ACCOUNT_RESOURCE" },
        { id: "credentials", label: "Credentials or guarantees (if mentioned)", whyNeeded: "Claims must be verified and appropriate to the market.", requiredBeforeLaunch: false, inputType: "OPTIONAL_CONFIRMATION" }
      ],
      outcome: "Qualified service leads or contact actions.", metrics: ["Calls and forms", "Search term relevance", "Lead qualification rate", "Cost per qualified enquiry"], tracking: ["Verify form/call tracking and prevent duplicate lead events."]
    }),
    creative: verticalCreative({
      layout: "SERVICE_IN_ACTION", style: "Premium lifestyle",
      visualDirection: "Show a real local-service professional performing the specific service in a credible customer environment. Avoid guarantees, before/after claims, invented uniforms or certifications.",
      overlayHeadline: "Get service information", overlaySupport: "Tell us what you need",
      cta: "Get quote", metaCallToAction: "GET_QUOTE", backgroundColor: "#e9f0ec", accentColor: "#34745e", textColor: "#183b30",
    }),
  }),
  template({
    id: "education-course-leads",
    name: "Get course enquiries",
    description: "Help prospective learners discover a course and request information about curriculum, eligibility or admissions.",
    industry: "EDUCATION",
    objective: "LEADS",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["courses", "admissions", "education"],
    googleHeadlines: ["Explore [Course Name]", "Learn About [Institute]", "Course Information"],
    googleDescriptions: ["Review course details, format and eligibility from [Institute].", "Explore the programme and request information about the next step."],
    metaPrimaryText: "Considering [subject or course]? Explore the programme details and request information from [Institute].",
    metaHeadline: "Explore course details",
    metaDescription: "Get course information.",
    marketingPlaybook: searchPlaybook({
      verticalId: "EDUCATION", useCaseId: "COURSE_ENQUIRY_CAPTURE", useCaseLabel: "Course and admissions enquiries",
      fit: "For schools, institutes, universities and training providers with a current course page and admissions enquiry process.",
      categories: ["Degree programmes", "Professional courses", "Training and coaching", "Short courses"], businessModels: ["ONLINE_ONLY", "STORE_FRONT", "HYBRID"],
      notSuitableFor: ["Providers without current course information", "Campaigns where admissions are closed or the team cannot respond"],
      problem: "Prospective learners need curriculum, format and eligibility information before deciding whether to enquire.",
      funnelStage: "CONSIDERATION", primaryAction: "Request course or admissions information.",
      why: "Course-specific search intent can be matched to the correct programme page and measured as a qualified enquiry.",
      whenToUse: ["Course details and admissions status are current", "Eligibility and delivery mode are described", "An admissions team can respond"],
      whenNotToUse: ["Admissions are closed or the programme is unavailable", "Course claims or outcomes are unverified", "The page does not describe the advertised programme"],
      messageAngles: [
        { id: "curriculum", label: "Curriculum clarity", angle: "Describe verified subjects, modules or learning outcomes.", proofRequired: ["Approved course curriculum"] },
        { id: "eligibility", label: "Eligibility and format", angle: "Explain eligibility, duration and delivery mode.", proofRequired: ["Current entry criteria, duration and format"] },
        { id: "admissions", label: "Admissions enquiry", angle: "Explain the next step to request official course information.", proofRequired: ["Current admissions process and contact"] }
      ],
      audiences: [
        { id: "course-researchers", label: "Course researchers", intent: "Comparing programmes, subjects or training options.", rationale: "Course queries should land on the exact programme page.", exclusionsToConsider: ["Courses not offered", "Unsupported locations or modes"] },
        { id: "admissions-planners", label: "Admissions planners", intent: "Looking for admission requirements, course format or application steps.", rationale: "A clear admissions destination supports informed enquiries.", exclusionsToConsider: ["Expired admission periods", "Outdated programme details"] }
      ],
      performanceGoal: "CONVERSIONS", destination: "An official course/programme page with current curriculum, eligibility and enquiry details.",
      prerequisites: ["Verified course page and programme name", "Current admissions and eligibility information", "Measurable enquiry conversion action"],
      adGroup: { id: "course-intent", name: "Course and admissions intent", purpose: "Capture searches for one programme or closely related course topic.", rationale: "Separate by course when destination and eligibility differ.", keywordThemes: ["[course name] admission", "[subject] course in [city]", "[institute] [programme]", "[course type] eligibility"], keywordThemesRecommendationOnly: true, adVariantMode: "SINGLE_AD" },
      meta: { objective: "LEADS", optimizationGoal: "LEAD_GENERATION", rationale: "The education lead concept can be planned, but general Meta Lead Ads are not exposed by the current provider creation route.", destinationIntent: "Official course information or approved enquiry destination.", prerequisites: ["Verified Page identity", "Current programme/admissions information", "Approved enquiry workflow"], limitation: "Preview only. No general Meta Lead Ads campaign is submitted from this template." },
      creativeConcept: "Show a real learning environment, course material or instructor-led session representing the advertised programme.",
      copyApproach: "Use verified course names, curriculum and eligibility. Avoid unverified placement, ranking, salary or guaranteed outcome claims.",
      formats: ["Google Responsive Search Ad copy", "Authentic course/classroom imagery for supported placements"],
      assets: ["Approved course information", "Authentic learning imagery", "Official programme landing page"],
      setup: [
        { id: "course-name", label: "Course/programme name", whyNeeded: "Makes search intent and landing-page mapping specific.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "programme-page", label: "Official programme page", whyNeeded: "Course details must be available before an enquiry.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "admissions-status", label: "Current admissions status", whyNeeded: "Avoids promoting closed or unavailable programmes.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "lead-tracking", label: "Enquiry conversion action", whyNeeded: "Measures course or admissions enquiries.", requiredBeforeLaunch: true, inputType: "ACCOUNT_RESOURCE" }
      ],
      outcome: "Qualified course/admissions enquiries.", metrics: ["Enquiry form submissions", "Lead qualification rate", "Course page engagement", "Search term relevance"], tracking: ["Verify enquiry events and define a qualified lead."]
    }),
    creative: verticalCreative({
      layout: "LEARNING_MOMENT", style: "Premium lifestyle",
      visualDirection: "Show an authentic learning moment representing the advertised course: learner, instructor or real course material in an appropriate study environment. Do not imply job placement or guaranteed outcomes.",
      overlayHeadline: "Explore course details", overlaySupport: "Request programme information",
      cta: "Learn more", metaCallToAction: "LEARN_MORE", backgroundColor: "#edf0f8", accentColor: "#586da8", textColor: "#202d54",
    }),
  }),
  template({
    id: "real-estate-leads",
    name: "Generate property enquiries",
    description: "Reach people researching property options and guide them to project details or a site-visit enquiry.",
    industry: "REAL_ESTATE",
    objective: "LEADS",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["property", "project enquiries", "site visits"],
    googleHeadlines: ["Explore [Project Name]", "View Property Details", "Enquire About [Location]"],
    googleDescriptions: ["Review verified details for [Project Name] and request more information.", "Explore the property information and ask about a visit or availability."],
    metaPrimaryText: "Explore [Project Name]. Review the available property information and send an enquiry to learn more.",
    metaHeadline: "View project details",
    metaDescription: "Request more information.",
    marketingPlaybook: searchPlaybook({
      verticalId: "REAL_ESTATE", useCaseId: "PROPERTY_INFORMATION_LEADS", useCaseLabel: "Property information and site-visit enquiries",
      fit: "For developers, brokers or property agencies advertising a specific project/listing with verified details and an enquiry process.",
      categories: ["Residential property", "Commercial property", "Rental listings", "Property projects"], businessModels: ["ONLINE_ONLY", "STORE_FRONT", "HYBRID", "SERVICE_AREA"],
      notSuitableFor: ["Listings/projects without a verified destination", "Advertisers unable to substantiate location, price or availability claims"],
      problem: "People researching a property or project need accurate information before requesting a discussion or site visit.",
      funnelStage: "CONSIDERATION", primaryAction: "Request verified property information or a site-visit discussion.",
      why: "Property-specific queries can route to a matching listing/project page with accurate information.",
      whenToUse: ["The advertised property/project is active", "Location and listing details are verified", "The sales team can respond"],
      whenNotToUse: ["The property is unavailable or information is outdated", "The page does not match the advertised project", "Material claims cannot be verified"],
      messageAngles: [
        { id: "project-details", label: "Project/listing details", angle: "Introduce the verified project or listing and location.", proofRequired: ["Current approved project/listing details and URL"] },
        { id: "property-type", label: "Property type", angle: "State the actual property type without implying eligibility or suitability.", proofRequired: ["Accurate property category and listing details"] },
        { id: "site-visit", label: "Site-visit enquiry", angle: "Invite an enquiry about visit arrangements without promising availability.", proofRequired: ["Confirmed enquiry and site-visit process"] }
      ],
      audiences: [
        { id: "project-researchers", label: "Project and listing researchers", intent: "Searching for a defined property type, project or location.", rationale: "A matching page provides detail for informed consideration.", exclusionsToConsider: ["Expired/unavailable listings", "Locations outside the advertised project"] },
        { id: "property-enquirers", label: "Property information enquirers", intent: "Looking for official information or a way to discuss a listing.", rationale: "A clear enquiry destination supports information requests without assumptions about purchasing capacity.", exclusionsToConsider: ["Unsupported financial or eligibility assumptions"] }
      ],
      performanceGoal: "CONVERSIONS", destination: "A project/listing page with current disclosures, location details and a working enquiry path.",
      prerequisites: ["Verified project/listing page and advertiser identity", "Current location, availability and required disclosures", "Measurable enquiry conversion action", "Check applicable real-estate advertising rules for the target market"],
      adGroup: { id: "property-project-intent", name: "Property and project intent", purpose: "Capture searches for the advertised property type, project or location.", rationale: "Keep queries together only when they refer to the same project/listing page.", keywordThemes: ["[project name] property", "[property type] in [location]", "[developer/agency] project", "property site visit [location]"], keywordThemesRecommendationOnly: true, adVariantMode: "SINGLE_AD" },
      meta: { objective: "LEADS", optimizationGoal: "LEAD_GENERATION", rationale: "The property lead concept can be reviewed, but current Meta launch support does not expose general lead workflow and target-market special-category rules need dedicated handling.", destinationIntent: "Verified project/listing page and compliant enquiry destination.", prerequisites: ["Verified Page identity and project details", "Confirm applicable Special Ad Category/geographic restrictions", "Approved enquiry destination"], limitation: "Preview only. Do not submit as general Meta property Lead Ads; perform market-specific policy checks before launch." },
      creativeConcept: "Show the actual property/project or a factual location image; do not imply unbuilt or unverified features.",
      copyApproach: "Use verified project details and disclosures. Do not invent prices, amenities, availability, approvals, returns or guarantees.",
      formats: ["Google Responsive Search Ad copy", "Verified property/location imagery for eligible workflows"],
      assets: ["Approved property images", "Verified project/listing page", "Required regulatory disclosures and identity assets"],
      setup: [
        { id: "project-listing", label: "Project or listing identity", whyNeeded: "Prevents mixing details from different properties.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "property-url", label: "Verified project/listing URL", whyNeeded: "The destination must contain advertised details and disclosures.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "regulatory-disclosures", label: "Required property registration/disclosures", whyNeeded: "Verify registration identifiers and disclosures required in the target jurisdiction.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "lead-tracking", label: "Enquiry conversion action", whyNeeded: "Measures property information or site-visit requests.", requiredBeforeLaunch: true, inputType: "ACCOUNT_RESOURCE" }
      ],
      outcome: "Qualified property enquiries or site-visit requests.", metrics: ["Enquiry submissions", "Lead qualification rate", "Project page engagement", "Search term relevance"], tracking: ["Verify enquiry tracking and keep financial eligibility assumptions out of targeting/copy."]
    }),
    creative: verticalCreative({
      layout: "PROPERTY_SHOWCASE", style: "Editorial / magazine",
      visualDirection: "Show the actual advertised property or a factual location context image. Do not use aspirational renderings as evidence of unbuilt or unverified features.",
      overlayHeadline: "Explore property details", overlaySupport: "Request verified information",
      cta: "Learn more", metaCallToAction: "LEARN_MORE", backgroundColor: "#eeeae3", accentColor: "#8b7654", textColor: "#302b23",
    }),
  }),
  template({
    id: "saas-demo-leads",
    name: "Get software demo requests",
    description: "Reach teams researching a business solution and guide interested prospects to request a demo.",
    industry: "SAAS",
    objective: "LEADS",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["software", "product demo", "B2B leads"],
    googleHeadlines: ["Explore [Product Name]", "See [Workflow] in Action", "Request a Product Demo"],
    googleDescriptions: ["Learn how [Product Name] supports [verified workflow or use case].", "Explore product details and request a walkthrough with the team."],
    metaPrimaryText: "Looking to improve [workflow]? Explore [Product Name] and request a demo to see its available features.",
    metaHeadline: "Explore the product",
    metaDescription: "Request a product demo.",
    marketingPlaybook: searchPlaybook({
      verticalId: "SAAS", useCaseId: "SOFTWARE_DEMO_REQUESTS", useCaseLabel: "Software demo requests",
      fit: "For software providers with a defined product, verified use cases and a working demo/sales-contact process.",
      categories: ["B2B software", "Business platforms", "Subscription software", "Workflow tools"], businessModels: ["ONLINE_ONLY", "HYBRID", "B2B", "B2C"],
      notSuitableFor: ["Products without a live product page", "Advertisers unable to substantiate promoted features or outcomes"],
      problem: "Teams researching software need to understand whether the product supports their workflow before requesting a demo.",
      funnelStage: "CONSIDERATION", primaryAction: "Request a product demo or sales conversation.",
      why: "Solution and workflow searches can be matched to a product/use-case page and a measurable demo request.",
      whenToUse: ["A product/use-case page is live", "Advertised features exist in the current product", "Demo requests are handled and measured"],
      whenNotToUse: ["The advertised workflow is not supported", "Product details are outdated", "The team cannot follow up on demo enquiries"],
      messageAngles: [
        { id: "workflow-fit", label: "Workflow fit", angle: "Describe the workflow and how the existing product supports it.", proofRequired: ["Current product documentation or feature evidence"] },
        { id: "product-capability", label: "Product capability", angle: "Explain an available capability without implying unsupported outcomes.", proofRequired: ["Current product feature details"] },
        { id: "demo-next-step", label: "Demo next step", angle: "Invite teams to see relevant functionality in a walkthrough.", proofRequired: ["Working demo request and sales follow-up"] }
      ],
      audiences: [
        { id: "solution-researchers", label: "Solution researchers", intent: "Researching software for a defined business problem or workflow.", rationale: "Their query can be matched to an explicit product/use-case page.", exclusionsToConsider: ["Unsupported use cases", "Irrelevant consumer/developer searches"] },
        { id: "demo-considerers", label: "Demo considerers", intent: "Comparing tools and evaluating product capabilities.", rationale: "A demo is a useful next step when feature details and availability are confirmed.", exclusionsToConsider: ["Unsupported features", "Unavailable regions"] }
      ],
      performanceGoal: "CONVERSIONS", destination: "A product/use-case page with verified features and working demo request form.",
      prerequisites: ["Verified product and use-case page", "Accurate feature claims and availability", "Measurable demo-request conversion action"],
      adGroup: { id: "solution-intent", name: "Software solution and workflow intent", purpose: "Capture queries for a defined software category or workflow.", rationale: "Split modules or use cases when the destination page differs.", keywordThemes: ["[software category] for business", "[workflow] software", "[product name] demo", "software for [use case]"], keywordThemesRecommendationOnly: true, adVariantMode: "SINGLE_AD" },
      meta: { objective: "LEADS", optimizationGoal: "LEAD_GENERATION", rationale: "A Meta demo-lead concept is useful for planning, but general Meta Lead Ads are not enabled by the current creation route.", destinationIntent: "Verified product/use-case page and demo request form.", prerequisites: ["Verified Page identity", "Current product messaging", "Working demo lead workflow"], limitation: "Preview only. No general Meta software demo Lead Ads campaign is submitted." },
      creativeConcept: "Show a real product workflow or interface only where it reflects the current software.",
      copyApproach: "Describe verified features and workflow relevance. Avoid unsupported savings, productivity, security or ROI claims.",
      formats: ["Google Responsive Search Ad copy", "Product interface visuals for eligible formats"],
      assets: ["Current product screenshots/recorded workflow", "Verified product/use-case page", "Brand assets"],
      setup: [
        { id: "product-name", label: "Product name", whyNeeded: "Keeps ads and landing page aligned with the actual product.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "workflow", label: "Verified workflow/use case", whyNeeded: "Prevents generic or unsupported claims.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "demo-form", label: "Working demo request path", whyNeeded: "The action promoted in the ad must be available.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "lead-tracking", label: "Demo request conversion action", whyNeeded: "Measures completed demo requests.", requiredBeforeLaunch: true, inputType: "ACCOUNT_RESOURCE" }
      ],
      outcome: "Qualified demo requests.", metrics: ["Demo form completion rate", "Lead qualification rate", "Product page engagement", "Search term relevance"], tracking: ["Verify form submission and CRM/lead handoff measurement."]
    }),
    creative: verticalCreative({
      layout: "SOFTWARE_WORKFLOW", style: "Minimal product focus",
      visualDirection: "Show a real current software workflow or interface in a clean workspace. Do not invent UI functions, customer results, savings or security claims.",
      overlayHeadline: "See the workflow", overlaySupport: "Request a product demo",
      cta: "Sign up", metaCallToAction: "SIGN_UP", backgroundColor: "#eaf0f8", accentColor: "#5278b9", textColor: "#1d2b43",
    }),
  }),
  template({
    id: "hospitality-booking-leads",
    name: "Get booking enquiries",
    description: "Showcase your venue or experience and help interested customers enquire about a booking.",
    industry: "HOSPITALITY",
    objective: "LEADS",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["hospitality", "reservations", "bookings"],
    marketingPlaybook: searchPlaybook({
      verticalId: "HOSPITALITY", useCaseId: "HOSPITALITY_BOOKING_ENQUIRIES", useCaseLabel: "Hospitality booking enquiries",
      fit: "For hotels, restaurants, venues and experience providers with a current booking or enquiry path.",
      categories: ["Hotel stays", "Restaurant reservations", "Event venues", "Experiences and activities"], businessModels: ["STORE_FRONT", "HYBRID", "ONLINE_ONLY"],
      notSuitableFor: ["Businesses without a live booking/contact path", "Promotions relying on unverified rates, dates or availability"],
      problem: "Customers comparing a stay, table, venue or experience need accurate details and a clear way to enquire or check availability.",
      funnelStage: "CONVERSION", primaryAction: "Submit a booking enquiry or continue to the verified booking path.",
      why: "Venue, stay or experience searches can be routed to matching details and a booking/contact action.",
      whenToUse: ["The advertised venue or experience is active", "Booking details and destination are current", "The business can respond to enquiries"],
      whenNotToUse: ["The venue or experience is closed/unavailable", "Rates, dates or terms cannot be verified", "The page does not match the venue or experience"],
      messageAngles: [
        { id: "venue-experience", label: "Venue or experience", angle: "Introduce the actual venue, stay or experience with factual details.", proofRequired: ["Current approved venue/experience information"] },
        { id: "booking-details", label: "Booking details", angle: "Explain the next step for checking a date or making an enquiry.", proofRequired: ["Working booking path and current terms"] },
        { id: "location-information", label: "Location information", angle: "Use verified location and contact details to help customers plan.", proofRequired: ["Verified address, directions or service area"] }
      ],
      audiences: [
        { id: "booking-researchers", label: "Booking researchers", intent: "Searching for a hotel, restaurant, venue or experience in a defined location.", rationale: "They need matching venue information and a relevant booking destination.", exclusionsToConsider: ["Closed venues/unavailable experiences", "Locations not served"] },
        { id: "reservation-enquirers", label: "Reservation enquirers", intent: "Looking for reservation, event or stay information before contacting the provider.", rationale: "A clear enquiry action supports the next step without promising availability.", exclusionsToConsider: ["Dates or services the business cannot accept"] }
      ],
      performanceGoal: "CONVERSIONS", destination: "A verified venue/stay/experience page with current booking information and working enquiry path.",
      prerequisites: ["Verified venue/experience details and URL", "Current contact and booking process", "Measurable booking/enquiry conversion action"],
      adGroup: { id: "booking-intent", name: "Venue and booking intent", purpose: "Capture searches for a specific venue, stay, reservation or experience.", rationale: "Separate locations or services when destination pages differ.", keywordThemes: ["[venue/hotel] in [city]", "restaurant reservation [city]", "event venue booking [city]", "[experience] booking"], keywordThemesRecommendationOnly: true, adVariantMode: "SINGLE_AD" },
      meta: { objective: "LEADS", optimizationGoal: "LEAD_GENERATION", rationale: "A Meta booking-enquiry concept can be reviewed, but general Meta Lead Ads are not enabled by the current creation route.", destinationIntent: "Verified venue or booking enquiry destination.", prerequisites: ["Verified Page identity", "Current venue/experience details", "Working booking/contact workflow"], limitation: "Preview only. This template does not submit a general Meta booking Lead Ads campaign." },
      creativeConcept: "Show the real venue, stay or experience in a way that reflects the actual offering.",
      copyApproach: "Use verified features, location and booking terms. Do not invent ratings, awards, amenities, rates or availability.",
      formats: ["Google Responsive Search Ad copy", "Authentic venue/experience images for eligible formats"],
      assets: ["Current venue/experience photography", "Verified booking/enquiry page", "Accurate location and business identity assets"],
      setup: [
        { id: "venue-name", label: "Venue, hotel or experience name", whyNeeded: "Keeps the ad and booking destination consistent.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "booking-url", label: "Booking/enquiry URL", whyNeeded: "Customers need a working path to check details or enquire.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "availability-terms", label: "Current availability and booking terms (if mentioned)", whyNeeded: "Prevents unverified date, rate or availability claims.", requiredBeforeLaunch: false, inputType: "OPTIONAL_CONFIRMATION" },
        { id: "lead-tracking", label: "Booking or enquiry conversion action", whyNeeded: "Measures the intended action.", requiredBeforeLaunch: true, inputType: "ACCOUNT_RESOURCE" }
      ],
      outcome: "Qualified booking enquiries or completed bookings where tracked.", metrics: ["Booking/enquiry submissions", "Lead qualification rate", "Booking page engagement", "Search term relevance"], tracking: ["Define whether the primary conversion is an enquiry, reservation or confirmed booking and track it consistently."]
    }),
    googleHeadlines: ["Explore [Venue Name]", "View Booking Details", "Discover [Experience Name]"],
    googleDescriptions: ["Review current details for [Venue Name] and use the verified booking or enquiry path.", "Explore the venue or experience and contact the team about available options."],
    metaPrimaryText: "Explore [Venue Name] and review the current booking information. Contact the team to ask about details.",
    metaHeadline: "Explore booking details",
    metaDescription: "View venue information.",
    creative: verticalCreative({
      layout: "VENUE_EXPERIENCE", style: "Premium lifestyle",
      visualDirection: "Show the actual venue, stay or experience with an accurate depiction of its current setting. Avoid invented amenities, ratings, awards or availability.",
      overlayHeadline: "Explore the experience", overlaySupport: "Review booking information",
      cta: "Learn more", metaCallToAction: "LEARN_MORE", backgroundColor: "#f2e9df", accentColor: "#b8794f", textColor: "#3f2b20",
    }),
  }),
  template({
    id: "general-website-traffic",
    name: "Grow relevant website visits",
    description: "Bring relevant visitors to an important page, service, product or resource on your website.",
    industry: "GENERAL",
    objective: "WEBSITE_TRAFFIC",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CLICKS",
    metaOptimizationGoal: "LANDING_PAGE_VIEWS",
    tags: ["website", "visits", "consideration"],
    googleHeadlines: ["Explore [Business Name]", "Visit [Product or Service]", "Learn About [Business Name]"],
    googleDescriptions: ["Explore [Product or Service] from [Business Name] and review the details.", "Visit the relevant page to find information and decide on the next step."],
    metaPrimaryText: "Explore [Product or Service] from [Business Name]. Review the details and learn more.",
    metaHeadline: "Explore the details",
    metaDescription: "Visit the relevant page.",
    creative: verticalCreative({
      layout: "BRAND_EDITORIAL", style: "Editorial / magazine",
      visualDirection: "Use a neutral advertiser-led image concept. Keep the subject category broad and avoid implying a specific product, service, price or business feature.",
      overlayHeadline: "Explore the details", overlaySupport: "Learn more about the offering",
      cta: "Learn more", metaCallToAction: "LEARN_MORE", backgroundColor: "#edf0f2", accentColor: "#496a7a", textColor: "#1e3038",
    }),
    marketingPlaybook: searchPlaybook({
      verticalId: "GENERAL_FALLBACK", useCaseId: "GENERAL_SEARCH_DISCOVERY", useCaseLabel: "General Search discovery fallback",
      fit: "A clearly labelled fallback for unknown or mixed businesses that can provide a verified destination page and a defined product or service.",
      categories: ["Advertiser-defined product", "Advertiser-defined service", "Mixed or emerging business"],
      businessModels: ["ONLINE_ONLY", "SERVICE_AREA", "STORE_FRONT", "HYBRID", "B2B", "B2C"],
      notSuitableFor: ["Businesses that match a specific active industry playbook", "Campaigns without a verified destination or defined customer action"],
      problem: "The advertiser needs an editable starting point while the exact vertical strategy is not yet known.",
      funnelStage: "DISCOVERY", primaryAction: "Visit the advertiser-confirmed destination page.",
      why: "This neutral Google Search fallback does not assume a specific industry, audience, offer or conversion event.",
      whenToUse: ["The business is mixed or not covered by an active vertical", "A relevant destination page is available", "The advertiser confirms the actual goal and search intent"],
      whenNotToUse: ["A more specific active vertical playbook is available", "The advertiser wants to launch without supplying an offering and destination"],
      messageAngles: [
        { id: "business-introduction", label: "Business introduction", angle: "Describe only the verified product or service and invite visitors to the relevant page.", proofRequired: ["Advertiser-confirmed business offering", "Verified destination page"] },
        { id: "use-case-introduction", label: "Use-case introduction", angle: "Explain the customer use case only after the advertiser confirms it.", proofRequired: ["Advertiser-confirmed use case"] },
      ],
      audiences: [{ id: "advertiser-defined-searchers", label: "Advertiser-defined searchers", intent: "People searching for the confirmed product, service or use case.", rationale: "No audience segment is inferred until the business and intended customer are confirmed.", exclusionsToConsider: ["Unrelated categories", "Unconfirmed service areas"] }],
      performanceGoal: "CLICKS", destination: "The advertiser-confirmed product, service or information page.",
      prerequisites: ["Confirmed business offering", "Verified destination URL", "Advertiser-selected language and service area where relevant"],
      adGroup: { id: "confirmed-search-intent", name: "Advertiser-confirmed search intent", purpose: "Start with one search-intent group until there is evidence for further segmentation.", rationale: "Do not create duplicate test groups; split only for a distinct destination or confirmed customer intent.", keywordThemes: ["[confirmed product or service]", "[confirmed customer problem]", "[business name] [confirmed offering]"], keywordThemesRecommendationOnly: true, negativeKeywordThemes: [], negativeKeywordRationale: "Negative keywords must be reviewed using actual offering and search-term evidence; none are prefilled.", adVariantMode: "SINGLE_AD" },
      meta: { objective: "WEBSITE_TRAFFIC", optimizationGoal: "LANDING_PAGE_VIEWS", rationale: "General Meta traffic is preview-only because the current general Meta campaign creation route is not enabled for this use case.", destinationIntent: "The advertiser-confirmed destination page.", prerequisites: ["Verified Page identity", "Confirmed destination", "Page-view measurement where used"], limitation: "Preview only. No general Meta traffic campaign is submitted from this fallback." },
      creativeConcept: "A neutral business introduction that leaves unknown business information editable.",
      copyApproach: "Use explicit placeholders until the advertiser supplies the real business, offering and value proposition.",
      formats: ["Google Responsive Search Ad copy"],
      assets: ["Advertiser-approved image assets where required", "Verified destination page", "Brand identity assets where used"],
      setup: [
        { id: "business-offering", label: "Product or service", whyNeeded: "The campaign must describe what the business actually provides.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "destination", label: "Verified destination URL", whyNeeded: "Search ads must direct customers to the relevant page.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "goal", label: "Confirmed campaign goal and customer action", whyNeeded: "This fallback does not assume a conversion event.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
      ],
      outcome: "Advertiser-defined relevant visits.", metrics: ["Search term relevance", "Click-through rate", "Landing-page engagement"], tracking: ["Choose and verify downstream events only after the advertiser confirms the business goal."],
    }),
  }),
  template({
    id: "general-performance-max-sales",
    name: "Grow sales with Performance Max",
    description: "Build a Google Performance Max campaign around a focused Asset Group, then add your business URL and approved creative assets.",
    industry: "GENERAL",
    objective: "SALES",
    providers: ["googleAds"],
    googleCampaignType: "PERFORMANCE_MAX",
    googlePerformanceGoal: "CONVERSION_VALUE",
    metaOptimizationGoal: "OFFSITE_CONVERSIONS",
    tags: ["performance max", "asset group", "sales", "google automation"],
    googleHeadlines: ["Shop [Brand Name]", "Explore the collection", "Find your next favourite"],
    googleLongHeadlines: ["Discover products and offers from [Brand Name]"],
    googleDescriptions: [
      "Explore the range from [Brand Name] and find product details online.",
      "Discover available products and choose the option that suits your needs.",
    ],
    metaPrimaryText: "Explore [Product or Service] from [Business Name]. Review the confirmed details and decide whether it meets your needs.",
    metaHeadline: "Explore the product or service",
    metaDescription: "Review the details.",
    creative: verticalCreative({
      layout: "BRAND_EDITORIAL", style: "Minimal product focus",
      visualDirection: "Use advertiser-supplied product or service imagery only; keep the image brief generic until the offering is confirmed.",
      overlayHeadline: "Explore [Product or Service]", overlaySupport: "Review confirmed details",
      cta: "Learn more", metaCallToAction: "LEARN_MORE", backgroundColor: "#edf0f2", accentColor: "#496a7a", textColor: "#1e3038",
    }),
  }),
  template({
    id: "general-sales-conversions",
    name: "Drive more sales",
    description: "Promote a product, subscription or bookable service to people who are ready to take the next step.",
    industry: "GENERAL",
    objective: "SALES",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "OFFSITE_CONVERSIONS",
    tags: ["sales", "purchases", "bookings"],
    googleHeadlines: ["Explore [Offer Name]", "Choose [Brand Name]", "View [Product or Service]"],
    googleDescriptions: ["Review the details of [offer] from [Brand Name] and choose the next step.", "Explore [product or service] and visit the website for more information."],
    metaPrimaryText: "Discover [offer] from [Brand Name]. Explore the details and find out how to get started.",
    metaHeadline: "Explore the offer",
    metaDescription: "View details from [Brand Name].",
    creative: verticalCreative({
      layout: "BRAND_EDITORIAL", style: "Bold promotional",
      visualDirection: "Use verified product or service imagery supplied by the advertiser. Do not introduce a price, offer, rating or claim not supplied by the advertiser.",
      overlayHeadline: "Explore [Product or Service]", overlaySupport: "View confirmed details",
      cta: "Shop now", metaCallToAction: "SHOP_NOW", backgroundColor: "#edf0f2", accentColor: "#496a7a", textColor: "#1e3038",
    }),
  }),
  template({
    id: "general-lead-enquiries",
    name: "Collect qualified enquiries",
    description: "Give interested customers a clear way to request information, a quote, a consultation or a callback.",
    industry: "GENERAL",
    objective: "LEADS",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["lead generation", "consultation", "quote requests"],
    googleHeadlines: ["Ask [Brand Name]", "Request More Information", "Get Details About [Offer]"],
    googleDescriptions: ["Learn more about [offer] and send an enquiry to the team.", "Request details from [Brand Name] about the product or service you need."],
    metaPrimaryText: "Need more information about [offer]? Send an enquiry to [Brand Name] and the team can help with the next step.",
    metaHeadline: "Request more information",
    metaDescription: "Send an enquiry.",
    creative: verticalCreative({
      layout: "BRAND_EDITORIAL", style: "Premium lifestyle",
      visualDirection: "Use an authentic advertiser-provided image that represents the real service or team. Do not invent certifications, guarantees or response times.",
      overlayHeadline: "Request information", overlaySupport: "Tell us what you need",
      cta: "Get quote", metaCallToAction: "GET_QUOTE", backgroundColor: "#edf0f2", accentColor: "#496a7a", textColor: "#1e3038",
    }),
  }),
  template({
    id: "general-brand-awareness",
    name: "Build brand awareness",
    description: "Introduce your brand to relevant audiences with a clear message and recognizable creative.",
    industry: "GENERAL",
    objective: "AWARENESS",
    providers: BOTH,
    googleCampaignType: "DISPLAY",
    googlePerformanceGoal: "IMPRESSIONS",
    metaOptimizationGoal: "REACH",
    tags: ["reach", "brand introduction", "visibility"],
    googleHeadlines: ["Meet [Business Name]", "Discover [Product or Service]", "Learn About [Business Name]"],
    googleDescriptions: ["Introduce [Business Name] and its confirmed product or service.", "Visit the website to learn about the business and its offering."],
    metaPrimaryText: "Meet [Business Name]. Explore the verified product or service details and learn more.",
    metaHeadline: "Meet [Business Name]",
    metaDescription: "Discover the business.",
    creative: verticalCreative({
      layout: "BRAND_EDITORIAL", style: "Editorial / magazine",
      visualDirection: "Use an advertiser-approved brand or product visual without assuming brand values or product benefits.",
      overlayHeadline: "Meet [Business Name]", overlaySupport: "Discover the details",
      cta: "Learn more", metaCallToAction: "LEARN_MORE", backgroundColor: "#edf0f2", accentColor: "#496a7a", textColor: "#1e3038",
    }),
  }),
  template({
    id: "general-engagement",
    name: "Increase content engagement",
    description: "Encourage people to interact with useful or interesting content from your business.",
    industry: "GENERAL",
    objective: "ENGAGEMENT",
    providers: META,
    googleCampaignType: "DEMAND_GEN",
    googlePerformanceGoal: "CLICKS",
    metaOptimizationGoal: "POST_ENGAGEMENT",
    tags: ["social content", "interaction", "community"],
    googleHeadlines: ["Explore [Business Name]", "Discover [Topic]", "View [Business Name] Content"],
    googleDescriptions: ["Explore content published by [Business Name] and review the details.", "Visit the page to learn more about [Topic] and related content."],
    metaPrimaryText: "Explore [Topic] from [Business Name]. Review the content and decide how you would like to engage.",
    metaHeadline: "Explore the content",
    metaDescription: "View the latest information.",
    creative: verticalCreative({
      layout: "BRAND_EDITORIAL", style: "Playful and energetic",
      visualDirection: "Create a content-led visual from an advertiser-confirmed topic. Do not invent community size, popularity or social proof.",
      overlayHeadline: "Join the conversation", overlaySupport: "Explore the content",
      cta: "Learn more", metaCallToAction: "LEARN_MORE", backgroundColor: "#edf0f2", accentColor: "#496a7a", textColor: "#1e3038",
    }),
  }),
  template({
    id: "general-app-promotion",
    name: "Promote app installs",
    description: "Introduce your mobile app and help relevant users discover the app listing and installation path.",
    industry: "GENERAL",
    objective: "APP_PROMOTION",
    providers: META,
    googleCampaignType: "APP",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "APP_INSTALLS",
    tags: ["mobile app", "installs", "app promotion"],
    googleHeadlines: ["Discover [App Name]", "Explore App Features", "View the App Listing"],
    googleDescriptions: ["Review verified features of [App Name] and visit the official app listing.", "Learn about the app and confirm device and region availability."],
    metaPrimaryText: "Discover [App Name]. Review the confirmed app features and visit the official listing to learn more.",
    metaHeadline: "Discover the app",
    metaDescription: "View the official listing.",
    creative: verticalCreative({
      layout: "SOFTWARE_WORKFLOW", style: "Minimal product focus",
      visualDirection: "Show an advertiser-supplied, current app screen only. Do not invent interface features, ratings, download counts or outcomes.",
      overlayHeadline: "Discover [App Name]", overlaySupport: "Explore verified features",
      cta: "Install now", metaCallToAction: "INSTALL_MOBILE_APP", backgroundColor: "#eaf0f8", accentColor: "#5278b9", textColor: "#1d2b43",
    }),
  }),
  template({
    id: "apparel-first-time-customer-acquisition",
    name: "Acquire new customers for an apparel brand",
    description: "Reach people discovering a clothing category or brand and guide them to a verified product destination.",
    industry: "ECOMMERCE",
    objective: "SALES",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "OFFSITE_CONVERSIONS",
    tags: ["apparel-fashion", "new-customer-acquisition"],
    googleHeadlines: ["Discover [Brand Name]", "Explore [Clothing Category]", "Shop [Product Range]"],
    googleDescriptions: ["Explore [Brand Name]'s [clothing category] and review verified product details.", "Browse the range and visit the product page to choose the right option."],
    metaPrimaryText: "Discover [Brand Name]. Explore the [clothing category] range and review the product information.",
    metaHeadline: "Discover the collection",
    metaDescription: "Explore the product range.",
    creative: verticalCreative({
      layout: "PRODUCT_HERO",
      style: "Editorial / magazine",
      visualDirection: "Show a current range of real apparel products with styling that matches the brand's verified positioning. Keep the composition product-led and do not invent a discount, bestseller status or fabric claim.",
      overlayHeadline: "Discover the collection",
      overlaySupport: "Explore verified product details",
      cta: "Shop now",
      metaCallToAction: "SHOP_NOW",
      backgroundColor: "#f3eee7",
      accentColor: "#8b5e45",
      textColor: "#30251f",
    }),
    marketingPlaybook: searchPlaybook({
      verticalId: "APPAREL_FASHION", useCaseId: "NEW_CUSTOMER_ACQUISITION", useCaseLabel: "Acquire new customers for an apparel brand",
      fit: "For apparel businesses seeking new-to-brand demand through a verified product or category page.",
      categories: ["Apparel"],
      businessModels: ["ONLINE_ONLY", "HYBRID"],
      notSuitableFor: ["The brand has no working online purchase path; Advertised product claims cannot be verified"],
      problem: "New shoppers may not know the brand or where to begin exploring its product range.",
      funnelStage: "CONVERSION",
      primaryAction: "Visit a relevant product or category page and complete a purchase.",
      why: "Category and brand discovery searches can be matched to a specific destination and measured purchase action.",
      whenToUse: ["The brand has a current product or category page", "Purchase tracking and checkout are verified", "Products are available in the selected market"],
      whenNotToUse: ["The brand has no working online purchase path", "Advertised product claims cannot be verified"],
      messageAngles: [{ "id": "brand-discovery", "label": "Brand discovery", "angle": "Introduce the verified brand and product category.", "proofRequired": ["Brand identity and current product page"] }, { "id": "category-benefit", "label": "Category relevance", "angle": "Describe only a customer-relevant category fact that appears on the destination.", "proofRequired": ["Verified product/category details"] }],
      audiences: [{ "id": "new-brand-discoverers", "label": "New-brand category explorers", "intent": "Searching for the clothing category or discovering brands in that category.", "rationale": "Category intent provides a relevant entry point for a first visit.", "exclusionsToConsider": ["Existing customers if running a strictly new-customer experiment; exclude only with confirmed lists", "Out-of-market regions"] }],
      performanceGoal: "CONVERSIONS",
      destination: "A verified apparel category or product page with a working checkout.",
      prerequisites: ["Verified category/product URL", "Current product availability", "Purchase conversion and transaction value tracking"],
      adGroup: { id: "primary-intent", name: "new customer acquisition", purpose: "Visit a relevant product or category page and complete a purchase.", rationale: "Category and brand discovery searches can be matched to a specific destination and measured purchase action.", keywordThemes: ["[confirmed offering] [location if applicable]", "[business name] [offering]", "[customer need] [offering]"], keywordThemesRecommendationOnly: true, negativeKeywordThemes: [], negativeKeywordRationale: "Negative themes need advertiser/search-term review and are not pre-applied.", adVariantMode: "SINGLE_AD" },
      meta: { objective: "SALES", optimizationGoal: "OFFSITE_CONVERSIONS", rationale: "A Meta concept may be reviewed, but the existing general campaign creation route does not support this standard setup for live launch.", destinationIntent: "A verified apparel category or product page with a working checkout.", prerequisites: ["Verified Meta identity", "Verified destination", "Required measurement setup"], limitation: "Preview only. General Meta sales launch is not supported in the current campaign creation route." },
      creativeConcept: "A real product-led brand introduction using current apparel photography.",
      copyApproach: "Introduce the brand/category, use accurate product details and leave all offers/discounts out until advertiser-confirmed.",
      formats: ["Google Responsive Search Ad copy", "Relevant supplied imagery for supported workflows"],
      assets: ["Current apparel photography", "Verified product/category page", "Brand identity assets if used"],
      setup: [{ "id": "category", "label": "Advertised category", "whyNeeded": "Aligns the search themes and copy with the real catalogue.", "requiredBeforeLaunch": true, "inputType": "ADVERTISER_INPUT" }, { "id": "purchase", "label": "Purchase conversion action", "whyNeeded": "Measures the intended acquisition outcome.", "requiredBeforeLaunch": true, "inputType": "ACCOUNT_RESOURCE" }],
      outcome: "Verified purchases from new-to-brand traffic when the advertiser can measure that distinction.",
      metrics: ["Search term relevance", "Product page engagement", "Purchase conversion rate"],
      tracking: ["Use a new-customer metric only when account measurement supports it."],
    }),
  }),
  template({
    id: "local-service-consultation-requests",
    name: "Generate consultation requests for a local service",
    description: "Reach customers who need advice or an assessment before choosing a local service provider.",
    industry: "LOCAL_SERVICES",
    objective: "LEADS",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["local-services", "consultation-requests"],
    googleHeadlines: ["Consult About [Service]", "Talk to [Business Name]", "Get Advice About [Service]"],
    googleDescriptions: ["Ask [Business Name] about [service] and the options available in your service area.", "Request a consultation and share the details of your requirements."],
    metaPrimaryText: "Need advice about [service]? Contact [Business Name] to ask about a consultation and next steps.",
    metaHeadline: "Request a consultation",
    metaDescription: "Ask about service options.",
    creative: verticalCreative({
      layout: "SERVICE_IN_ACTION",
      style: "Premium lifestyle",
      visualDirection: "Show a real service professional discussing a customer's request in a credible local setting. Avoid claims about qualifications, diagnosis, response times or outcomes unless verified.",
      overlayHeadline: "Talk through your requirements",
      overlaySupport: "Request service information",
      cta: "Get quote",
      metaCallToAction: "GET_QUOTE",
      backgroundColor: "#e9f0ec",
      accentColor: "#34745e",
      textColor: "#183b30",
    }),
    marketingPlaybook: searchPlaybook({
      verticalId: "LOCAL_SERVICES", useCaseId: "CONSULTATION_REQUESTS", useCaseLabel: "Generate consultation requests for a local service",
      fit: "For local service providers that offer a consultation, assessment or discovery call before a quote.",
      categories: ["Local services"],
      businessModels: ["SERVICE_AREA", "STORE_FRONT", "HYBRID"],
      notSuitableFor: ["There is no consultation or assessment process; The service is not available in the target area"],
      problem: "Customers may need help understanding the service scope before requesting a quote or booking work.",
      funnelStage: "CONVERSION",
      primaryAction: "Submit a consultation request or contact the service team.",
      why: "Consultation-intent search terms align with a dedicated enquiry destination and a measurable lead action.",
      whenToUse: ["The provider offers a real consultation/assessment", "Service area and contact route are confirmed", "The team can respond to and qualify enquiries"],
      whenNotToUse: ["There is no consultation or assessment process", "The service is not available in the target area"],
      messageAngles: [{ "id": "consultation-purpose", "label": "Consultation purpose", "angle": "Explain what the initial discussion covers without promising an outcome.", "proofRequired": ["Confirmed consultation process"] }, { "id": "local-coverage", "label": "Service area", "angle": "Mention only verified areas where the provider can respond.", "proofRequired": ["Current service-area record"] }],
      audiences: [{ "id": "service-consultation-seekers", "label": "Consultation-seeking customers", "intent": "Searching for advice or an assessment before engaging a local provider.", "rationale": "Their query reflects a need to discuss requirements and next steps.", "exclusionsToConsider": ["Locations outside service coverage", "Services not offered"] }],
      performanceGoal: "CONVERSIONS",
      destination: "A service-specific consultation or contact page.",
      prerequisites: ["Verified service and consultation details", "Confirmed service area", "Working form/phone route", "Lead conversion action"],
      adGroup: { id: "primary-intent", name: "consultation requests", purpose: "Submit a consultation request or contact the service team.", rationale: "Consultation-intent search terms align with a dedicated enquiry destination and a measurable lead action.", keywordThemes: ["[confirmed offering] [location if applicable]", "[business name] [offering]", "[customer need] [offering]"], keywordThemesRecommendationOnly: true, negativeKeywordThemes: [], negativeKeywordRationale: "Negative themes need advertiser/search-term review and are not pre-applied.", adVariantMode: "SINGLE_AD" },
      meta: { objective: "LEADS", optimizationGoal: "LEAD_GENERATION", rationale: "A Meta concept may be reviewed, but the existing general campaign creation route does not support this standard setup for live launch.", destinationIntent: "A service-specific consultation or contact page.", prerequisites: ["Verified Meta identity", "Verified destination", "Required measurement setup"], limitation: "Preview only. General Meta Lead Ads are not enabled by the current campaign creation route." },
      creativeConcept: "A credible service consultation scene with a clear enquiry action.",
      copyApproach: "Explain the consultation step and service coverage; do not imply free advice, credentials or guaranteed outcomes unless verified.",
      formats: ["Google Responsive Search Ad copy", "Relevant supplied imagery for supported workflows"],
      assets: ["Real service photography", "Consultation enquiry page", "Business identity assets"],
      setup: [{ "id": "consultation", "label": "Consultation process", "whyNeeded": "The advertised first step must really be offered.", "requiredBeforeLaunch": true, "inputType": "ADVERTISER_INPUT" }, { "id": "service-area", "label": "Service area", "whyNeeded": "Prevents advertising unavailable locations.", "requiredBeforeLaunch": true, "inputType": "ADVERTISER_INPUT" }, { "id": "lead-event", "label": "Lead conversion action", "whyNeeded": "Measures completed consultation requests.", "requiredBeforeLaunch": true, "inputType": "ACCOUNT_RESOURCE" }],
      outcome: "Qualified consultation requests.",
      metrics: ["Consultation form submissions", "Lead qualification rate", "Search term relevance"],
      tracking: ["Count a completed enquiry only once and verify the form/call event."],
    }),
  }),
  template({
    id: "education-course-discovery",
    name: "Drive discovery for a specific course",
    description: "Help prospective learners discover a course, compare key programme details and visit the official course page.",
    industry: "EDUCATION",
    objective: "WEBSITE_TRAFFIC",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CLICKS",
    metaOptimizationGoal: "LANDING_PAGE_VIEWS",
    tags: ["education", "course-discovery"],
    googleHeadlines: ["Explore [Course Name]", "Learn About [Subject]", "View [Institute] Courses"],
    googleDescriptions: ["Explore [Course Name] at [Institute] and review the course details.", "Visit the official programme page to understand curriculum and delivery format."],
    metaPrimaryText: "Explore [Course Name] at [Institute]. Review the current programme details and learning format.",
    metaHeadline: "Explore course details",
    metaDescription: "Visit the official programme page.",
    creative: verticalCreative({
      layout: "LEARNING_MOMENT",
      style: "Premium lifestyle",
      visualDirection: "Show an authentic learning environment, class material or instructor-led session representing the advertised course. Avoid job placement, ranking or salary claims.",
      overlayHeadline: "Explore the course",
      overlaySupport: "Review official programme details",
      cta: "Learn more",
      metaCallToAction: "LEARN_MORE",
      backgroundColor: "#edf0f8",
      accentColor: "#586da8",
      textColor: "#202d54",
    }),
    marketingPlaybook: searchPlaybook({
      verticalId: "EDUCATION", useCaseId: "COURSE_DISCOVERY", useCaseLabel: "Drive discovery for a specific course",
      fit: "For education providers who want prospective learners to discover a particular course before enquiring.",
      categories: ["Courses"],
      businessModels: ["ONLINE_ONLY", "STORE_FRONT", "HYBRID"],
      notSuitableFor: ["Admissions or the programme are closed; The destination does not describe the advertised course"],
      problem: "Learners may not know which programme is relevant or where to compare curriculum and delivery details.",
      funnelStage: "DISCOVERY",
      primaryAction: "Visit the official course page and review the programme.",
      why: "Course and subject search intent can direct prospective learners to a relevant programme page.",
      whenToUse: ["The programme is currently offered", "The official course page has accurate details", "The campaign goal is discovery traffic rather than an admissions lead"],
      whenNotToUse: ["Admissions or the programme are closed", "The destination does not describe the advertised course"],
      messageAngles: [{ "id": "course-outline", "label": "Course outline", "angle": "Introduce the programme using its approved course name and subject.", "proofRequired": ["Current official course page"] }, { "id": "learning-format", "label": "Learning format", "angle": "Explain online, in-person or hybrid delivery only when verified.", "proofRequired": ["Approved delivery mode and duration"] }],
      audiences: [{ "id": "course-explorers", "label": "Course explorers", "intent": "Researching courses or subjects before selecting a programme.", "rationale": "A course page gives the learner verified detail for discovery.", "exclusionsToConsider": ["Courses not currently offered", "Locations/modes not supported"] }],
      performanceGoal: "CLICKS",
      destination: "An official course page with current programme details.",
      prerequisites: ["Official course URL", "Current curriculum and course name", "Mobile-friendly course page"],
      adGroup: { id: "primary-intent", name: "course discovery", purpose: "Visit the official course page and review the programme.", rationale: "Course and subject search intent can direct prospective learners to a relevant programme page.", keywordThemes: ["[confirmed offering] [location if applicable]", "[business name] [offering]", "[customer need] [offering]"], keywordThemesRecommendationOnly: true, negativeKeywordThemes: [], negativeKeywordRationale: "Negative themes need advertiser/search-term review and are not pre-applied.", adVariantMode: "SINGLE_AD" },
      meta: { objective: "WEBSITE_TRAFFIC", optimizationGoal: "LANDING_PAGE_VIEWS", rationale: "A Meta concept may be reviewed, but the existing general campaign creation route does not support this standard setup for live launch.", destinationIntent: "An official course page with current programme details.", prerequisites: ["Verified Meta identity", "Verified destination", "Required measurement setup"], limitation: "Preview only. General Meta traffic is not enabled in the current campaign creation route." },
      creativeConcept: "A real learning environment or course-material visual that reflects the actual programme.",
      copyApproach: "Use official programme details; avoid outcome, placement, ranking or salary claims.",
      formats: ["Google Responsive Search Ad copy", "Relevant supplied imagery for supported workflows"],
      assets: ["Official course page", "Authentic learning image", "Approved institute branding"],
      setup: [{ "id": "course", "label": "Course name", "whyNeeded": "Keeps search themes specific to the programme.", "requiredBeforeLaunch": true, "inputType": "ADVERTISER_INPUT" }, { "id": "programme-url", "label": "Official course URL", "whyNeeded": "The destination must describe the programme in the ad.", "requiredBeforeLaunch": true, "inputType": "ADVERTISER_INPUT" }],
      outcome: "Relevant course-page visits.",
      metrics: ["Search term relevance", "Course page engagement", "Click-through rate"],
      tracking: ["Set downstream enquiry measurement separately when the business goal changes to leads."],
    }),
  }),
  template({
    id: "saas-free-trial-signups",
    name: "Generate sign-ups for a software trial",
    description: "Reach people researching a specific software workflow and guide them to a verified trial or account registration path.",
    industry: "SAAS",
    objective: "LEADS",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["saas", "free-trial-signups"],
    googleHeadlines: ["Try [Product Name]", "Explore [Workflow] Software", "Create [Product Name] Account"],
    googleDescriptions: ["Explore how [Product Name] supports [verified workflow] and review trial details.", "Visit the official sign-up page to see the current account options."],
    metaPrimaryText: "Explore [Product Name] for [workflow]. Review the current trial details and sign-up process.",
    metaHeadline: "Explore the software",
    metaDescription: "Review trial details.",
    creative: verticalCreative({
      layout: "SOFTWARE_WORKFLOW",
      style: "Minimal product focus",
      visualDirection: "Show a current product workflow or interface only where it represents the actual software. Avoid unverified savings, productivity or security claims.",
      overlayHeadline: "Explore the workflow",
      overlaySupport: "Review sign-up details",
      cta: "Get quote",
      metaCallToAction: "GET_QUOTE",
      backgroundColor: "#eaf0f8",
      accentColor: "#5278b9",
      textColor: "#1d2b43",
    }),
    marketingPlaybook: searchPlaybook({
      verticalId: "SAAS", useCaseId: "FREE_TRIAL_SIGNUPS", useCaseLabel: "Generate sign-ups for a software trial",
      fit: "For SaaS providers with a working registration path and a clearly defined product use case.",
      categories: ["Subscription software"],
      businessModels: ["ONLINE_ONLY", "HYBRID"],
      notSuitableFor: ["The trial is unavailable or restricted; The feature being advertised is not in the current product"],
      problem: "Prospective users want to understand whether the product supports their workflow before registering.",
      funnelStage: "CONVERSION",
      primaryAction: "Visit the product page and complete a trial or account sign-up.",
      why: "Use-case and product-intent searches can be mapped to the matching feature page and a measurable registration event.",
      whenToUse: ["Trial/sign-up access is currently available", "The workflow is supported by the product", "Registration and conversion tracking are verified"],
      whenNotToUse: ["The trial is unavailable or restricted", "The feature being advertised is not in the current product"],
      messageAngles: [{ "id": "workflow", "label": "Workflow fit", "angle": "Describe a real workflow and how the current product supports it.", "proofRequired": ["Current product documentation or feature evidence"] }, { "id": "trial-path", "label": "Trial/sign-up path", "angle": "Explain the real next step and any conditions for registration.", "proofRequired": ["Current sign-up and trial terms"] }],
      audiences: [{ "id": "workflow-researchers", "label": "Workflow researchers", "intent": "Searching for software to support a defined business workflow.", "rationale": "The workflow intent can be matched to a product-use-case page.", "exclusionsToConsider": ["Unsupported use cases", "Unavailable regions"] }],
      performanceGoal: "CONVERSIONS",
      destination: "A verified product/use-case page with a working trial or registration path.",
      prerequisites: ["Current product page", "Verified feature and trial terms", "Working registration path", "Registration conversion action"],
      adGroup: { id: "primary-intent", name: "free trial signups", purpose: "Visit the product page and complete a trial or account sign-up.", rationale: "Use-case and product-intent searches can be mapped to the matching feature page and a measurable registration event.", keywordThemes: ["[confirmed offering] [location if applicable]", "[business name] [offering]", "[customer need] [offering]"], keywordThemesRecommendationOnly: true, negativeKeywordThemes: [], negativeKeywordRationale: "Negative themes need advertiser/search-term review and are not pre-applied.", adVariantMode: "SINGLE_AD" },
      meta: { objective: "LEADS", optimizationGoal: "LEAD_GENERATION", rationale: "A Meta concept may be reviewed, but the existing general campaign creation route does not support this standard setup for live launch.", destinationIntent: "A verified product/use-case page with a working trial or registration path.", prerequisites: ["Verified Meta identity", "Verified destination", "Required measurement setup"], limitation: "Preview only. General Meta Lead Ads are not enabled by the current campaign creation route." },
      creativeConcept: "A current product-interface or real workflow visual.",
      copyApproach: "Describe verified software features and real registration terms only.",
      formats: ["Google Responsive Search Ad copy", "Relevant supplied imagery for supported workflows"],
      assets: ["Current product screenshot", "Verified sign-up page", "Current product and brand information"],
      setup: [{ "id": "workflow", "label": "Advertised workflow", "whyNeeded": "Prevents claims about unsupported product features.", "requiredBeforeLaunch": true, "inputType": "ADVERTISER_INPUT" }, { "id": "trial-terms", "label": "Current trial/sign-up terms", "whyNeeded": "Ensures the next step and conditions are accurate.", "requiredBeforeLaunch": true, "inputType": "ADVERTISER_INPUT" }, { "id": "registration-event", "label": "Registration conversion action", "whyNeeded": "Measures completed sign-ups.", "requiredBeforeLaunch": true, "inputType": "ACCOUNT_RESOURCE" }],
      outcome: "Completed trial or account registrations.",
      metrics: ["Registration rate", "Qualified sign-ups", "Product page engagement"],
      tracking: ["Verify the registration event and distinguish trial start from account creation if they differ."],
    }),
  }),
  template({
    id: "hospitality-venue-discovery",
    name: "Promote a venue to local and destination visitors",
    description: "Help people discover a hotel, restaurant or event venue using accurate venue information and a verified destination page.",
    industry: "HOSPITALITY",
    objective: "WEBSITE_TRAFFIC",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CLICKS",
    metaOptimizationGoal: "LANDING_PAGE_VIEWS",
    tags: ["hospitality", "venue-discovery"],
    googleHeadlines: ["Discover [Venue Name]", "Explore [Venue Type] in [City]", "View Venue Information"],
    googleDescriptions: ["Explore current information for [Venue Name] and review the venue details.", "Visit the official page to find location and contact information."],
    metaPrimaryText: "Discover [Venue Name]. Explore the current venue information and review the official details.",
    metaHeadline: "Discover the venue",
    metaDescription: "View venue information.",
    creative: verticalCreative({
      layout: "VENUE_EXPERIENCE",
      style: "Premium lifestyle",
      visualDirection: "Show the real venue in a way that reflects its current condition and offering. Avoid invented amenities, awards, reviews or availability.",
      overlayHeadline: "Discover the venue",
      overlaySupport: "Explore verified details",
      cta: "Learn more",
      metaCallToAction: "LEARN_MORE",
      backgroundColor: "#f2e9df",
      accentColor: "#b8794f",
      textColor: "#3f2b20",
    }),
    marketingPlaybook: searchPlaybook({
      verticalId: "HOSPITALITY", useCaseId: "VENUE_DISCOVERY", useCaseLabel: "Promote a venue to local and destination visitors",
      fit: "For hospitality operators who want relevant visitors to discover the venue before making a booking enquiry.",
      categories: ["Hospitality experiences"],
      businessModels: ["STORE_FRONT", "HYBRID", "ONLINE_ONLY"],
      notSuitableFor: ["Venue is closed or no longer accepting visitors; The page is missing key details or is unrelated to the venue"],
      problem: "Potential guests may not know the venue or where to find accurate location and offering information.",
      funnelStage: "DISCOVERY",
      primaryAction: "Visit the venue page and review the details.",
      why: "Venue and location discovery searches can connect interested visitors to the correct information page.",
      whenToUse: ["The venue is currently operating", "Location and venue information are current", "The business wants discovery visits rather than immediate booking optimisation"],
      whenNotToUse: ["Venue is closed or no longer accepting visitors", "The page is missing key details or is unrelated to the venue"],
      messageAngles: [{ "id": "venue-introduction", "label": "Venue introduction", "angle": "Introduce the real venue and its location.", "proofRequired": ["Current venue details and destination URL"] }, { "id": "visit-information", "label": "Visit information", "angle": "Share accurate location and contact details.", "proofRequired": ["Verified venue address/contact"] }],
      audiences: [{ "id": "venue-discoverers", "label": "Venue discoverers", "intent": "Searching for a venue, restaurant or hotel in a location.", "rationale": "Discovery intent is best served by a matching venue page.", "exclusionsToConsider": ["Locations outside the venue market", "Unavailable venue types"] }],
      performanceGoal: "CLICKS",
      destination: "Official venue information page.",
      prerequisites: ["Current venue page", "Verified address and contact details", "Mobile-friendly destination"],
      adGroup: { id: "primary-intent", name: "venue discovery", purpose: "Visit the venue page and review the details.", rationale: "Venue and location discovery searches can connect interested visitors to the correct information page.", keywordThemes: ["[confirmed offering] [location if applicable]", "[business name] [offering]", "[customer need] [offering]"], keywordThemesRecommendationOnly: true, negativeKeywordThemes: [], negativeKeywordRationale: "Negative themes need advertiser/search-term review and are not pre-applied.", adVariantMode: "SINGLE_AD" },
      meta: { objective: "WEBSITE_TRAFFIC", optimizationGoal: "LANDING_PAGE_VIEWS", rationale: "A Meta concept may be reviewed, but the existing general campaign creation route does not support this standard setup for live launch.", destinationIntent: "Official venue information page.", prerequisites: ["Verified Meta identity", "Verified destination", "Required measurement setup"], limitation: "Preview only. General Meta traffic campaign creation is not enabled in the current route." },
      creativeConcept: "An authentic venue photograph that accurately represents the current space.",
      copyApproach: "Use confirmed venue details and location. Do not invent star ratings, amenities or awards.",
      formats: ["Google Responsive Search Ad copy", "Relevant supplied imagery for supported workflows"],
      assets: ["Current venue photography", "Official venue page", "Accurate location and contact data"],
      setup: [{ "id": "venue", "label": "Venue identity", "whyNeeded": "Avoids mismatching the venue with another property or location.", "requiredBeforeLaunch": true, "inputType": "ADVERTISER_INPUT" }, { "id": "venue-url", "label": "Official venue URL", "whyNeeded": "Ensures users land on the right information.", "requiredBeforeLaunch": true, "inputType": "ADVERTISER_INPUT" }],
      outcome: "Relevant venue-information visits.",
      metrics: ["Venue page visits", "Search term relevance", "Directions/contact interactions"],
      tracking: ["Track booking enquiries separately if the business later optimises for reservations."],
    }),
  }),
  template({
    id: "local-service-area-lead-generation",
    name: "Generate enquiries across a service area",
    description: "Reach customers in verified service areas who need a specific local service and guide them to a working enquiry path.",
    industry: "LOCAL_SERVICES", objective: "LEADS", providers: ["googleAds"],
    googleCampaignType: "SEARCH", googlePerformanceGoal: "CONVERSIONS", metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["local services", "service area", "quote requests", "local enquiries"],
    googleHeadlines: ["[Service] in [City]", "Request [Service] Details", "Contact [Business Name]", "Explore Service Options"],
    googleDescriptions: ["Review [Business Name]'s [service] and confirm whether your location is covered.", "Send an enquiry about [service] and share your requirements."],
    metaPrimaryText: "Need [service] in [service area]? Review [Business Name]'s information and contact the team.",
    metaHeadline: "Ask about local coverage", metaDescription: "Confirm the service area.",
    creative: verticalCreative({ layout: "SERVICE_IN_ACTION", style: "Premium lifestyle", visualDirection: "Show a real service professional delivering the advertised service in a credible local setting. Do not invent response times, licences, prices or guarantees.", overlayHeadline: "Service where you need it", overlaySupport: "Confirm local coverage", cta: "Get quote", metaCallToAction: "GET_QUOTE", backgroundColor: "#e9f0ec", accentColor: "#34745e", textColor: "#183b30" }),
    marketingPlaybook: focusedSearchPlaybook({
      verticalId: "LOCAL_SERVICES", useCaseId: "SERVICE_AREA_LEAD_GENERATION", useCaseLabel: "Service-area lead generation",
      summary: "For mobile, field-service or local providers that serve multiple confirmed areas and can respond to leads from each location.",
      categories: ["Home services", "Repairs and maintenance", "Mobile and field services"],
      businessModels: ["SERVICE_AREA", "HYBRID"],
      notSuitableFor: ["The business does not serve the advertised area", "The service is unavailable or the team cannot respond to leads"],
      problem: "Customers need to know whether a provider serves their location before submitting a service request.",
      funnelStage: "CONVERSION", action: "Submit a service enquiry from a confirmed coverage area.",
      why: "Location-specific service searches map to the actual coverage footprint and a measurable enquiry action.",
      whenToUse: ["Current service-area list exists", "The service is offered in each selected area", "Calls/forms can be handled and measured"],
      whenNotToUse: ["Coverage is uncertain or out of date", "The provider cannot serve the advertised areas", "The page describes a different service"],
      angles: [
        { label: "Verified coverage", angle: "Name only the areas where the business can currently deliver the service.", proof: ["Current approved service-area list"] },
        { label: "Local service intent", angle: "Match the advertised service and location to the right enquiry destination.", proof: ["Service-specific page and location mapping"] },
      ],
      audiences: [
        { label: "Area-specific service seekers", intent: "Searching for the service in a particular city, suburb or coverage area.", rationale: "Location-modified intent must map to an area the provider actually serves.", exclusions: ["Locations outside verified coverage", "Services not offered in the area"] },
        { label: "Local quote requesters", intent: "Comparing providers and looking for a way to request a quote.", rationale: "A verified contact path is the next meaningful action when coverage is confirmed.", exclusions: ["Irrelevant employment/DIY searches where appropriate"] },
      ],
      goal: "CONVERSIONS", destination: "A service-specific page confirming covered areas with a working enquiry route.",
      prerequisites: ["Current service list", "Verified service-area records", "Working contact/form", "Lead or call conversion action"],
      keywords: ["[service] in [city]", "[service] near [area]", "request [service] quote [city]", "[business name] [service]"],
      negativeKeywords: ["jobs", "careers", "DIY"],
      metaObjective: "LEADS", metaGoal: "LEAD_GENERATION",
      metaLimitation: "Preview only. No general Meta Lead Ads campaign is submitted from this playbook.",
      concept: "A real service-in-action image that helps customers recognise the advertised service.",
      copyApproach: "Use verified service and coverage details; never imply universal coverage or an unverified response time.",
      formats: ["Google Responsive Search Ad copy", "Authentic service imagery for supported media workflows"],
      assets: ["Current service photography", "Verified service-area page", "Accurate business identity assets"],
      setup: [
        { id: "service-name", label: "Service being advertised", whyNeeded: "Aligns search themes and copy with a real service.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "coverage-list", label: "Confirmed service areas", whyNeeded: "Prevents advertising locations the business cannot serve.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "enquiry-route", label: "Working quote/contact path", whyNeeded: "The advertised action must be available.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "lead-event", label: "Lead or call conversion action", whyNeeded: "Measures completed enquiries.", requiredBeforeLaunch: true, inputType: "ACCOUNT_RESOURCE" },
      ],
      outcome: "Qualified enquiries from locations the business serves.", metrics: ["Calls/forms by service area", "Lead qualification rate", "Search term relevance"], tracking: ["Verify lead/call tracking and assess lead quality by confirmed coverage area."],
    }),
  }),
  template({
    id: "education-programme-lead-generation",
    name: "Generate enquiries for a specific programme",
    description: "Reach prospective learners researching a defined programme and guide them to an official admissions enquiry.",
    industry: "EDUCATION", objective: "LEADS", providers: ["googleAds"],
    googleCampaignType: "SEARCH", googlePerformanceGoal: "CONVERSIONS", metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["education", "programme leads", "admissions", "course enquiries"],
    googleHeadlines: ["Enquire About [Programme]", "Explore [Institute]", "Review Entry Details", "Request Programme Info"],
    googleDescriptions: ["Review official details for [Programme] at [Institute] and request information.", "Check current eligibility before contacting the admissions team."],
    metaPrimaryText: "Considering [Programme] at [Institute]? Review the current course information and contact admissions.",
    metaHeadline: "Request programme details", metaDescription: "Contact the admissions team.",
    creative: verticalCreative({ layout: "LEARNING_MOMENT", style: "Premium lifestyle", visualDirection: "Show an authentic learner or instructor in a real programme-related setting. Do not imply guaranteed admission, placement, salary or academic outcomes.", overlayHeadline: "Explore your next step", overlaySupport: "Ask about programme details", cta: "Get quote", metaCallToAction: "GET_QUOTE", backgroundColor: "#edf0f8", accentColor: "#586da8", textColor: "#202d54" }),
    marketingPlaybook: focusedSearchPlaybook({
      verticalId: "EDUCATION", useCaseId: "PROGRAMME_SPECIFIC_LEAD_GENERATION", useCaseLabel: "Programme-specific admissions leads",
      summary: "For institutes and training providers with one defined programme, current admission status and an admissions team.",
      categories: ["Degree programmes", "Professional programmes", "Vocational training", "Certification courses"],
      businessModels: ["ONLINE_ONLY", "STORE_FRONT", "HYBRID"],
      notSuitableFor: ["The programme or admission period is closed", "Eligibility or official programme details cannot be verified"],
      problem: "Prospective learners need programme-specific details and an official contact route before making an enquiry.",
      funnelStage: "CONVERSION", action: "Submit a programme-specific enquiry to the admissions team.",
      why: "Programme-name and eligibility searches map to the exact official programme page and a measurable enquiry action.",
      whenToUse: ["The programme is currently offered", "Admissions and eligibility details are current", "The admissions team can respond"],
      whenNotToUse: ["Admissions are closed", "The landing page describes a different programme", "Outcome or eligibility claims cannot be verified"],
      angles: [
        { label: "Programme fit", angle: "Describe the programme using the approved curriculum and official name.", proof: ["Current programme page and curriculum"] },
        { label: "Entry requirements", angle: "Explain eligibility and prerequisites only as stated by the provider.", proof: ["Approved entry requirements"] },
      ],
      audiences: [
        { label: "Programme-specific researchers", intent: "Searching for a named programme and comparing curriculum or entry requirements.", rationale: "The programme-specific page provides accurate detail for an informed enquiry.", exclusions: ["Programmes not currently offered", "Expired admission periods"] },
        { label: "Admissions enquirers", intent: "Looking for official information about applying to a particular programme.", rationale: "An admissions contact route supports the next meaningful action.", exclusions: ["Unverified eligibility assumptions", "Unsupported modes/locations"] },
      ],
      goal: "CONVERSIONS", destination: "Official programme page with current entry criteria and working admissions enquiry.",
      prerequisites: ["Official programme page", "Current admissions and eligibility", "Working response process", "Lead conversion action"],
      keywords: ["[programme name] admission", "[programme name] eligibility", "[institute] [programme]", "[programme type] application [city]"],
      negativeKeywords: ["jobs", "careers", "salary"],
      metaObjective: "LEADS", metaGoal: "LEAD_GENERATION",
      metaLimitation: "Preview only. No general Meta Lead Ads campaign is submitted from this playbook.",
      concept: "An authentic learning environment tied to the programme's actual subject or delivery format.",
      copyApproach: "Use approved programme details; avoid job, salary, placement, ranking or guaranteed admission claims.",
      formats: ["Google Responsive Search Ad copy", "Authentic programme/classroom imagery for supported workflows"],
      assets: ["Official programme information", "Authentic learning imagery", "Admissions enquiry page"],
      setup: [
        { id: "programme-name", label: "Programme name", whyNeeded: "Aligns search, copy and landing page.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "programme-url", label: "Official programme URL", whyNeeded: "Must describe the exact advertised programme.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "admissions-status", label: "Admission status and entry criteria", whyNeeded: "Avoids promoting closed or inaccurate information.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "enquiry-event", label: "Admissions enquiry conversion action", whyNeeded: "Measures completed programme enquiries.", requiredBeforeLaunch: true, inputType: "ACCOUNT_RESOURCE" },
      ],
      outcome: "Qualified enquiries for the named programme.", metrics: ["Programme enquiry submissions", "Lead qualification rate", "Programme-page engagement"], tracking: ["Define a completed admissions enquiry and avoid duplicate form events."],
    }),
  }),
  template({
    id: "real-estate-project-discovery",
    name: "Drive discovery for a property project",
    description: "Reach people researching a named property project and direct them to verified project details and disclosures.",
    industry: "REAL_ESTATE", objective: "WEBSITE_TRAFFIC", providers: ["googleAds"],
    googleCampaignType: "SEARCH", googlePerformanceGoal: "CLICKS", metaOptimizationGoal: "LANDING_PAGE_VIEWS",
    tags: ["real estate", "project discovery", "property information"],
    googleHeadlines: ["Explore [Project Name]", "View [Property Type]", "Project Details in [City]", "Official Project Details"],
    googleDescriptions: ["Review verified information for [Project Name] at the official project page.", "Explore property details, location information and required disclosures."],
    metaPrimaryText: "Explore [Project Name]. Review the current project information and official details.",
    metaHeadline: "Explore project details", metaDescription: "Visit the official project page.",
    creative: verticalCreative({ layout: "PROPERTY_SHOWCASE", style: "Premium lifestyle", visualDirection: "Show an approved image of the actual property or factual location context. Do not imply unbuilt amenities, approvals, returns, price or availability unless verified.", overlayHeadline: "Explore the project", overlaySupport: "Review verified details", cta: "Learn more", metaCallToAction: "LEARN_MORE", backgroundColor: "#eeeae4", accentColor: "#7d776a", textColor: "#322f2a" }),
    marketingPlaybook: focusedSearchPlaybook({
      verticalId: "REAL_ESTATE", useCaseId: "PROPERTY_PROJECT_DISCOVERY", useCaseLabel: "Property project discovery",
      summary: "For developers or agencies with an active project and an official destination containing current disclosures.",
      categories: ["Residential projects", "Commercial projects", "Property developments"],
      businessModels: ["ONLINE_ONLY", "HYBRID", "STORE_FRONT"],
      notSuitableFor: ["The project is inactive or details are outdated", "Required disclosures or approved destination details are missing"],
      problem: "People researching property projects need a reliable source of current details before contacting the advertiser.",
      funnelStage: "DISCOVERY", action: "Visit the official project page and review verified details.",
      why: "Project-name and location searches map to a project-specific page without assumptions about eligibility or purchasing capacity.",
      whenToUse: ["The project is active and accurately represented", "Location and disclosures are current", "The goal is discovery rather than lead submission"],
      whenNotToUse: ["The project page is missing or unrelated", "The project is unavailable", "Material claims cannot be substantiated"],
      angles: [
        { label: "Project introduction", angle: "Introduce the named project and verified location.", proof: ["Approved project name and official URL"] },
        { label: "Verified property details", angle: "Direct visitors to current official information and disclosures.", proof: ["Current disclosures and registration details where required"] },
      ],
      audiences: [
        { label: "Project researchers", intent: "Searching for a specific development or project in a location.", rationale: "The query should lead to that project's official information page.", exclusions: ["Expired/unavailable projects", "Locations unrelated to the project"] },
        { label: "Property category explorers", intent: "Exploring a property type or development in a particular location.", rationale: "A project-specific page gives context without assuming buyer suitability.", exclusions: ["Unverified property categories", "Unsupported eligibility assumptions"] },
      ],
      goal: "CLICKS", destination: "Official project page with current location information and required disclosures.",
      prerequisites: ["Verified project name and advertiser identity", "Official project URL", "Current details and applicable disclosures"],
      keywords: ["[project name] in [city]", "[developer] project [location]", "[property type] project [city]", "official details [project name]"],
      negativeKeywords: ["jobs", "careers", "rental"],
      metaObjective: "WEBSITE_TRAFFIC", metaGoal: "LANDING_PAGE_VIEWS",
      metaLimitation: "Preview only. Do not submit a general Meta property traffic campaign; verify current market-specific Special Ad Category requirements separately.",
      concept: "An accurate project or location visual matching current approved project information.",
      copyApproach: "Use verified project name, location and property type; never invent price, amenities, approvals, returns or availability.",
      formats: ["Google Responsive Search Ad copy", "Approved property imagery for supported workflows"],
      assets: ["Approved project imagery", "Official project page", "Required regulatory disclosures"],
      setup: [
        { id: "project-name", label: "Project name and type", whyNeeded: "Prevents mixing different properties.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "project-url", label: "Official project URL", whyNeeded: "Must contain advertised information and disclosures.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "project-disclosures", label: "Required property disclosures", whyNeeded: "Verify the jurisdiction's required registration and notices.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
      ],
      outcome: "Relevant visits to the official project page.", metrics: ["Project page visits", "Search term relevance", "Engagement with location/details"], tracking: ["Track downstream enquiries separately if the objective changes to leads."],
    }),
  }),
  template({
    id: "real-estate-site-visit-requests",
    name: "Generate qualified property site-visit requests",
    description: "Reach people searching for a specific project or listing and guide them to a verified site-visit enquiry.",
    industry: "REAL_ESTATE", objective: "LEADS", providers: ["googleAds"],
    googleCampaignType: "SEARCH", googlePerformanceGoal: "CONVERSIONS", metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["real estate", "site visit", "property enquiries"],
    googleHeadlines: ["Ask About [Project Name]", "Request a Site Visit", "View Project Information", "Contact [Developer]"],
    googleDescriptions: ["Review project details and ask [Developer] about a possible site visit.", "Send an enquiry about [Project Name] using the official contact process."],
    metaPrimaryText: "Interested in [Project Name]? Review the details and contact the team to ask about site-visit arrangements.",
    metaHeadline: "Ask about a site visit", metaDescription: "Request official information.",
    creative: verticalCreative({ layout: "PROPERTY_SHOWCASE", style: "Premium lifestyle", visualDirection: "Show an approved view of the actual property or site context. Do not imply visit availability on a particular date, or invent price, approvals, amenities or investment outcomes.", overlayHeadline: "Ask about a site visit", overlaySupport: "Review official project details", cta: "Get quote", metaCallToAction: "GET_QUOTE", backgroundColor: "#eeeae4", accentColor: "#7d776a", textColor: "#322f2a" }),
    marketingPlaybook: focusedSearchPlaybook({
      verticalId: "REAL_ESTATE", useCaseId: "PROPERTY_SITE_VISIT_LEADS", useCaseLabel: "Property site-visit enquiries",
      summary: "For property developers or agencies with an active project/listing and a team that can handle site-visit requests.",
      categories: ["Residential projects", "Commercial projects", "Property listings"],
      businessModels: ["ONLINE_ONLY", "HYBRID", "STORE_FRONT"],
      notSuitableFor: ["The project is not open for enquiries", "The advertiser cannot verify project details or visit process"],
      problem: "Interested property researchers need a reliable way to ask questions and discuss a possible visit.",
      funnelStage: "CONVERSION", action: "Submit a qualified site-visit or project-information enquiry.",
      why: "Project-specific searches can route to an approved enquiry page without promising visit availability.",
      whenToUse: ["The project/listing is active", "The advertiser can respond", "The visit process and disclosures are confirmed"],
      whenNotToUse: ["The project/listing is unavailable", "The sales team cannot respond", "The destination or disclosures are missing"],
      angles: [
        { label: "Site-visit enquiry", angle: "Explain how to ask about a visit without promising a date or availability.", proof: ["Confirmed site-visit enquiry workflow"] },
        { label: "Project details", angle: "Direct prospects to verified project information before an enquiry.", proof: ["Official project page and current details"] },
      ],
      audiences: [
        { label: "Project visit enquirers", intent: "Searching for site-visit information for a named project or listing.", rationale: "The action maps to the exact advertised property.", exclusions: ["Unavailable projects", "Unverified appointment dates"] },
        { label: "Property information leads", intent: "Seeking official project information and a way to contact the advertiser.", rationale: "A verified enquiry path supports the next action.", exclusions: ["Unsupported financial assumptions", "Unavailable listings"] },
      ],
      goal: "CONVERSIONS", destination: "Official project page with a working site-visit enquiry/contact route.",
      prerequisites: ["Verified project/listing details", "Current disclosures", "Working lead response process", "Enquiry conversion action"],
      keywords: ["site visit [project name]", "enquire [project name]", "[developer] project visit [city]", "property enquiry [project name]"],
      negativeKeywords: ["jobs", "careers", "rental"],
      metaObjective: "LEADS", metaGoal: "LEAD_GENERATION",
      metaLimitation: "Preview only. No general Meta property Lead Ads campaign is submitted; check market-specific Special Ad Category requirements before launch.",
      concept: "An approved property visual paired with an invitation to request project information.",
      copyApproach: "Invite a site-visit enquiry; do not promise availability, pricing, returns, financing or eligibility.",
      formats: ["Google Responsive Search Ad copy", "Approved property imagery for supported workflows"],
      assets: ["Approved project photography", "Official project enquiry page", "Required disclosures"],
      setup: [
        { id: "project", label: "Project/listing identity", whyNeeded: "Keeps the ad tied to the intended property.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "visit-process", label: "Site-visit enquiry process", whyNeeded: "The promoted action must be available and handled.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "disclosures", label: "Required property disclosures", whyNeeded: "Ensures the destination reflects jurisdictional requirements.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "lead-event", label: "Site-visit enquiry conversion action", whyNeeded: "Measures completed visit requests.", requiredBeforeLaunch: true, inputType: "ACCOUNT_RESOURCE" },
      ],
      outcome: "Qualified site-visit or project-information enquiries.", metrics: ["Site-visit request submissions", "Lead qualification rate", "Project page engagement"], tracking: ["Measure a completed request, not a page view or call click, as the primary lead event."],
    }),
  }),
  template({
    id: "saas-workflow-demand-capture",
    name: "Capture demand for a specific B2B workflow",
    description: "Reach business teams researching a defined workflow problem and guide them to a relevant product/use-case page.",
    industry: "SAAS", objective: "WEBSITE_TRAFFIC", providers: ["googleAds"],
    googleCampaignType: "SEARCH", googlePerformanceGoal: "CLICKS", metaOptimizationGoal: "LANDING_PAGE_VIEWS",
    tags: ["saas", "B2B", "workflow demand", "software research"],
    googleHeadlines: ["Explore [Workflow] Software", "Solutions for [Workflow]", "See [Product Name] Details", "Review Workflow Options"],
    googleDescriptions: ["Explore how [Product Name] supports [verified workflow] and review product details.", "Visit the use-case page to understand current software capabilities."],
    metaPrimaryText: "Researching [workflow]? Explore how [Product Name] supports the use case and review product information.",
    metaHeadline: "Explore the workflow", metaDescription: "Review product capabilities.",
    creative: verticalCreative({ layout: "SOFTWARE_WORKFLOW", style: "Minimal product focus", visualDirection: "Show an actual software workflow or current interface for the stated use case. Do not invent automation, savings, integrations, security certifications or productivity claims.", overlayHeadline: "Explore the workflow", overlaySupport: "Review verified capabilities", cta: "Learn more", metaCallToAction: "LEARN_MORE", backgroundColor: "#eaf0f8", accentColor: "#5278b9", textColor: "#1d2b43" }),
    marketingPlaybook: focusedSearchPlaybook({
      verticalId: "SAAS", useCaseId: "B2B_WORKFLOW_DEMAND_CAPTURE", useCaseLabel: "B2B workflow demand capture",
      summary: "For B2B software providers with a verified workflow/use-case page and a clear description of current product capabilities.",
      categories: ["B2B software", "Workflow platforms", "Business process software"],
      businessModels: ["B2B"],
      notSuitableFor: ["The workflow is not supported by the current product", "The use-case page is generic or lacks current capability information"],
      problem: "Business teams researching a workflow need relevant information before deciding whether to evaluate a product.",
      funnelStage: "CONSIDERATION", action: "Visit a workflow-specific product page and review documented capabilities.",
      why: "Workflow searches can be matched to the right use-case page, creating qualified demand without assuming readiness for a demo.",
      whenToUse: ["The workflow is supported by the current product", "A specific use-case page is live", "The goal is discovery rather than demo/trial conversion"],
      whenNotToUse: ["The capability is unavailable", "The use-case page is missing or generic", "The primary goal is a demo/trial and a measurable conversion route exists"],
      angles: [
        { label: "Workflow problem", angle: "Describe the business workflow using advertiser-verified language.", proof: ["Approved workflow description"] },
        { label: "Product capability", angle: "Show only current software functionality relevant to the workflow.", proof: ["Current product documentation or interface evidence"] },
      ],
      audiences: [
        { label: "B2B workflow researchers", intent: "Business users researching software for a defined operational workflow.", rationale: "Use-case intent should lead to a page documenting the relevant workflow.", exclusions: ["Consumer-only searches", "Unsupported workflows"] },
        { label: "Software category evaluators", intent: "Comparing approaches or tools for a business software category.", rationale: "A factual product page can educate before a demo request.", exclusions: ["Unsupported features", "Unverified ROI claims"] },
      ],
      goal: "CLICKS", destination: "A dedicated B2B workflow/use-case page with current capability information.",
      prerequisites: ["Verified B2B workflow and product page", "Current capability evidence", "Mobile-friendly destination"],
      keywords: ["[business workflow] software", "[workflow] platform for businesses", "[software category] for B2B teams", "[industry] workflow tools"],
      negativeKeywords: ["jobs", "careers", "cracked software"],
      metaObjective: "WEBSITE_TRAFFIC", metaGoal: "LANDING_PAGE_VIEWS",
      metaLimitation: "Preview only. No general Meta traffic campaign is submitted from this playbook.",
      concept: "A software workflow visual based on the current product interface or a real process illustration.",
      copyApproach: "Explain the verified workflow and documented capabilities. Avoid unsupported ROI or time-saving claims.",
      formats: ["Google Responsive Search Ad copy", "Current product interface visual for supported workflows"],
      assets: ["Current product screenshot/workflow diagram", "Verified use-case page", "Brand identity assets"],
      setup: [
        { id: "workflow", label: "Advertised B2B workflow", whyNeeded: "Keeps the message specific to a process the product supports.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "use-case-url", label: "Workflow/use-case destination", whyNeeded: "The page must document the advertised workflow.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
        { id: "capability-proof", label: "Current capability evidence", whyNeeded: "Prevents unsupported software claims.", requiredBeforeLaunch: true, inputType: "ADVERTISER_INPUT" },
      ],
      outcome: "Qualified visits to the selected B2B workflow/use-case page.", metrics: ["Use-case page engagement", "Search term relevance", "Product page progression"], tracking: ["Track downstream demos/sign-ups separately; do not treat page visits as qualified leads."],
    }),
  }),
  template({
    id: "hospitality-experience-promotion",
    name: "Promote a bookable hospitality experience",
    description: "Reach people searching for a specific experience, activity or event and guide them to verified booking details.",
    industry: "HOSPITALITY",
    objective: "SALES",
    providers: ["googleAds"],
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "OFFSITE_CONVERSIONS",
    tags: ["hospitality", "experience-promotion"],
    googleHeadlines: ["Explore [Experience Name]", "Book [Experience Type]", "View Experience Details"],
    googleDescriptions: ["Review details for [Experience Name] and use the official booking path.", "Explore current information about dates, terms and booking options."],
    metaPrimaryText: "Explore [Experience Name]. Review the current details and use the official booking path to enquire or reserve.",
    metaHeadline: "Explore the experience",
    metaDescription: "Review booking details.",
    creative: verticalCreative({
      layout: "VENUE_EXPERIENCE",
      style: "Premium lifestyle",
      visualDirection: "Show the actual activity or experience, using imagery that reflects the real offering and setting. Do not invent dates, rates, popularity or availability.",
      overlayHeadline: "Explore the experience",
      overlaySupport: "Review current booking details",
      cta: "Shop now",
      metaCallToAction: "SHOP_NOW",
      backgroundColor: "#f2e9df",
      accentColor: "#b8794f",
      textColor: "#3f2b20",
    }),
    marketingPlaybook: searchPlaybook({
      verticalId: "HOSPITALITY", useCaseId: "EXPERIENCE_PROMOTION", useCaseLabel: "Promote a bookable hospitality experience",
      fit: "For hospitality businesses offering an identifiable, bookable experience, activity or event.",
      categories: ["Hospitality experiences"],
      businessModels: ["STORE_FRONT", "HYBRID", "ONLINE_ONLY"],
      notSuitableFor: ["The activity/event is unavailable; Dates, terms or destination cannot be verified"],
      problem: "Customers researching an activity need reliable information and a clear next step to check dates or make a booking.",
      funnelStage: "CONVERSION",
      primaryAction: "Visit the verified booking page and complete the advertiser-defined booking action.",
      why: "Experience-specific searches can route to a matching detail page and a measurable booking action.",
      whenToUse: ["The experience is currently offered", "Booking information and terms are up to date", "The booking event can be measured"],
      whenNotToUse: ["The activity/event is unavailable", "Dates, terms or destination cannot be verified"],
      messageAngles: [{ "id": "experience-description", "label": "Experience details", "angle": "Describe the actual experience and what visitors can expect.", "proofRequired": ["Approved current experience description"] }, { "id": "booking-action", "label": "Booking path", "angle": "Invite visitors to check details or continue to the official booking route.", "proofRequired": ["Verified booking URL and current terms"] }],
      audiences: [{ "id": "experience-searchers", "label": "Experience searchers", "intent": "Looking for a defined activity, event or hospitality experience.", "rationale": "Their search intent maps to the experience detail and booking page.", "exclusionsToConsider": ["Dates outside availability", "Experiences no longer offered"] }],
      performanceGoal: "CONVERSIONS",
      destination: "A verified experience detail/booking page with current terms.",
      prerequisites: ["Current experience details", "Verified booking URL", "Current availability and terms", "Booking conversion action"],
      adGroup: { id: "primary-intent", name: "experience promotion", purpose: "Visit the verified booking page and complete the advertiser-defined booking action.", rationale: "Experience-specific searches can route to a matching detail page and a measurable booking action.", keywordThemes: ["[confirmed offering] [location if applicable]", "[business name] [offering]", "[customer need] [offering]"], keywordThemesRecommendationOnly: true, negativeKeywordThemes: [], negativeKeywordRationale: "Negative themes need advertiser/search-term review and are not pre-applied.", adVariantMode: "SINGLE_AD" },
      meta: { objective: "SALES", optimizationGoal: "OFFSITE_CONVERSIONS", rationale: "A Meta concept may be reviewed, but the existing general campaign creation route does not support this standard setup for live launch.", destinationIntent: "A verified experience detail/booking page with current terms.", prerequisites: ["Verified Meta identity", "Verified destination", "Required measurement setup"], limitation: "Preview only. General Meta sales campaign creation is not enabled through the current route." },
      creativeConcept: "An authentic editorial photograph of the real experience.",
      copyApproach: "Describe verified experience details and booking terms; do not invent ratings or availability.",
      formats: ["Google Responsive Search Ad copy", "Relevant supplied imagery for supported workflows"],
      assets: ["Current experience photography", "Official booking page", "Verified event/activity information"],
      setup: [{ "id": "experience", "label": "Experience name and details", "whyNeeded": "Keeps the campaign tied to the actual offering.", "requiredBeforeLaunch": true, "inputType": "ADVERTISER_INPUT" }, { "id": "booking", "label": "Official booking URL", "whyNeeded": "Customers need a reliable booking path.", "requiredBeforeLaunch": true, "inputType": "ADVERTISER_INPUT" }, { "id": "booking-event", "label": "Booking conversion action", "whyNeeded": "Measures the intended outcome.", "requiredBeforeLaunch": true, "inputType": "ACCOUNT_RESOURCE" }],
      outcome: "Qualified bookings or verified booking enquiries.",
      metrics: ["Booking completion rate", "Experience page engagement", "Search term relevance"],
      tracking: ["Confirm whether the tracked event is an enquiry, reservation or confirmed purchase."],
    }),
  }),
];
