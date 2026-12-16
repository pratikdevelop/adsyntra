import type {
  CampaignTemplateObjective as Objective,
  CampaignCreativeBlueprint,
  CampaignCreativeLayout,
  CampaignCreativeStyle,
  CampaignStarterTemplate,
  CampaignTemplateCreativeRequirement,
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
} from "./campaign-template.types.js";

export const INDUSTRY_LABELS: Record<CampaignTemplateIndustry, string> = {
  ECOMMERCE: "E-commerce",
  LOCAL_SERVICES: "Local services",
  EDUCATION: "Education",
  REAL_ESTATE: "Real estate",
  SAAS: "Software & SaaS",
  HOSPITALITY: "Hospitality",
  GENERAL: "All businesses",
};

const BOTH = ["googleAds", "metaAds"] as CampaignTemplateProvider[];
const META = ["metaAds"] as CampaignTemplateProvider[];

const CREATIVE_VISUAL_DIRECTIONS: Record<CampaignTemplateIndustry, {
  layout: CampaignCreativeLayout;
  style: CampaignCreativeStyle;
  direction: string;
  backgroundColor: string;
  accentColor: string;
  textColor: string;
}> = {
  ECOMMERCE: {
    layout: "PRODUCT_HERO",
    style: "Minimal product focus",
    direction: "A premium product hero photograph with the featured item as the clear focal point, tactile material detail, soft studio light and generous negative space for ad copy.",
    backgroundColor: "#f3eee7",
    accentColor: "#b86b4b",
    textColor: "#30251f",
  },
  LOCAL_SERVICES: {
    layout: "SERVICE_IN_ACTION",
    style: "Premium lifestyle",
    direction: "A credible professional delivering the service in a bright, real customer setting. Show an authentic moment, clean surroundings and a confident human presence.",
    backgroundColor: "#e9f0ec",
    accentColor: "#34745e",
    textColor: "#183b30",
  },
  EDUCATION: {
    layout: "LEARNING_MOMENT",
    style: "Premium lifestyle",
    direction: "An aspirational learning moment with a focused learner, practical study materials and a bright modern learning environment. Keep the image authentic and encouraging.",
    backgroundColor: "#edf0f8",
    accentColor: "#586da8",
    textColor: "#202d54",
  },
  REAL_ESTATE: {
    layout: "PROPERTY_SHOWCASE",
    style: "Editorial / magazine",
    direction: "An architectural property photograph with strong natural light, clean composition and a clear view of the property's most compelling real feature. Avoid unrealistic luxury cues.",
    backgroundColor: "#eeeae3",
    accentColor: "#8b7654",
    textColor: "#302b23",
  },
  SAAS: {
    layout: "SOFTWARE_WORKFLOW",
    style: "Minimal product focus",
    direction: "A polished product-marketing composition with a laptop or phone showing abstract, legible-free interface blocks, supported by a calm modern workspace and a clear focal point.",
    backgroundColor: "#eaf0f8",
    accentColor: "#5278b9",
    textColor: "#1d2b43",
  },
  HOSPITALITY: {
    layout: "VENUE_EXPERIENCE",
    style: "Premium lifestyle",
    direction: "An inviting editorial photograph of the guest experience: warm natural light, thoughtful details, welcoming surroundings and a realistic sense of place.",
    backgroundColor: "#f2e9df",
    accentColor: "#b8794f",
    textColor: "#3f2b20",
  },
  GENERAL: {
    layout: "BRAND_EDITORIAL",
    style: "Bold promotional",
    direction: "A clear, polished brand campaign photograph that communicates the product or service benefit at a glance, with a single strong focal point and uncluttered composition.",
    backgroundColor: "#edf0f2",
    accentColor: "#496a7a",
    textColor: "#1e3038",
  },
};

function buildCreativeBlueprint(
  item: Pick<CampaignStarterTemplate, "industry" | "objective" | "googleCampaignType" | "description">,
): CampaignCreativeBlueprint {
  const visual = CREATIVE_VISUAL_DIRECTIONS[item.industry];
  const objectiveCopy: Record<Objective, { headline: string; support: string; cta: string; metaCta: CampaignCreativeBlueprint["metaCallToAction"] }> = {
    SALES: { headline: "Find your next favourite", support: "Explore the collection", cta: "Shop now", metaCta: "SHOP_NOW" },
    LEADS: { headline: "Let's find the right fit", support: "Get the details you need", cta: "Get quote", metaCta: "GET_QUOTE" },
    WEBSITE_TRAFFIC: { headline: "Explore what is possible", support: "See the details online", cta: "Learn more", metaCta: "LEARN_MORE" },
    AWARENESS: { headline: "Meet [Brand Name]", support: "A better way to discover [offer]", cta: "Learn more", metaCta: "LEARN_MORE" },
    ENGAGEMENT: { headline: "Be part of the conversation", support: "Discover and share more", cta: "Learn more", metaCta: "LEARN_MORE" },
    APP_PROMOTION: { headline: "More, right at your fingertips", support: "Discover the app", cta: "Install now", metaCta: "INSTALL_MOBILE_APP" },
  };
  const copy = objectiveCopy[item.objective];
  const googleAspectRatio = item.googleCampaignType === "DISPLAY"
    ? "1.91:1"
    : item.googleCampaignType === "APP"
      ? "1:1"
      : "1.91:1";

  return {
    format: "SINGLE_IMAGE",
    formatLabel: "Single image · Meta Feed",
    aspectRatio: "4:5",
    googleAspectRatio,
    style: visual.style,
    layout: visual.layout,
    visualDirection: visual.direction,
    overlayHeadline: copy.headline,
    overlaySupport: copy.support,
    cta: copy.cta,
    metaCallToAction: copy.metaCta,
    backgroundColor: visual.backgroundColor,
    accentColor: visual.accentColor,
    textColor: visual.textColor,
    imagePrompt: [
      "Create an original, high-quality paid social advertising image.",
      visual.direction,
      `Business offer and campaign context: ${item.description}`,
      "Composition: one clear hero subject, balanced negative space for a headline overlay, strong visual hierarchy and mobile-first readability.",
      "Use realistic photography or polished commercial art direction appropriate to the business. Keep the subject and important details inside the safe area.",
      "Do not render words, letters, prices, logos, watermarks, fake testimonials or interface text; the ad copy and brand identity will be added separately in the editor.",
      "Deliver a clean 4:5 portrait image suitable for a social feed advertisement.",
    ].join(" "),
  };
}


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
  return [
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
            searchThemes: [],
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
            const groupDefinitions = playbookGroups?.length
              ? playbookGroups
              : [
                  { id: "core", name: "Core messaging", purpose: "Primary message variations", rationale: "Primary message variations for this campaign objective.", keywordThemes: [], adVariantMode: "COPY_VARIANTS" as const },
                  { id: "alternative", name: "Alternative messaging", purpose: "Controlled creative test", rationale: "A separate message group for controlled creative testing.", keywordThemes: [], adVariantMode: "COPY_VARIANTS" as const },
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
                    recommendationOnly: true as const,
                  },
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
        adSets: ["primary", "alternative"].map((setKey, setIndex) => {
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
            ),
          });
          return {
            id: `${item.id}-meta-${setKey}`,
            name: setIndex === 0 ? "Primary creative test" : "Alternative creative test",
            description: setIndex === 0
              ? "Primary creative variations. Budget and schedule are configured later."
              : "A separate creative test. Budget and schedule are configured later.",
            targetingSuggestions: buildMetaTargetingSuggestions(item, ["META_FEED", "META_STORIES", "META_REELS"]),
            ads: [buildAd("primary"), buildAd("alternative")],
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

function apparelPlaybook(value: CampaignTemplateMarketingPlaybook): CampaignTemplateMarketingPlaybook {
  return value;
}

type CampaignStarterTemplateInput = Omit<
  CampaignStarterTemplate,
  "googleHeadlines" | "googleDescriptions" | "googleLongHeadlines" | "metaPrimaryText" | "metaHeadline" |
  "metaDescription" | "creative" | "hierarchy"
> & Partial<Pick<
  CampaignStarterTemplate,
  "googleHeadlines" | "googleDescriptions" | "googleLongHeadlines" | "metaPrimaryText" | "metaHeadline" |
  "metaDescription" | "creative"
>>;


function template(item: CampaignStarterTemplateInput): CampaignStarterTemplate {
  const normalized = {
    ...item,
    googleHeadlines: item.googleHeadlines ?? [
      "Discover [Brand Name]",
      "Explore [Product or Service]",
      "Learn More About [Offer]",
    ],
    googleDescriptions: item.googleDescriptions ?? [
      "Explore [Brand Name]'s [product or service] and find the information you need.",
      "Learn more about [product or service] and choose the next step that works for you.",
    ],
    googleLongHeadlines: item.googleLongHeadlines ?? [],
    metaPrimaryText: item.metaPrimaryText ?? "Looking for [product or service]? Explore what [Brand Name] offers and learn more.",
    metaHeadline: item.metaHeadline ?? "Explore [Brand Name]",
    metaDescription: item.metaDescription ?? "View details and learn more.",
    creative: item.creative ?? buildCreativeBlueprint(item),
  };
  return {
    ...normalized,
    hierarchy: buildCampaignTemplateHierarchy(normalized),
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
    googleHeadlines: ["Shop [Clothing Category]", "Explore [Brand Name]", "View [Product Category]"],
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
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "OFFSITE_CONVERSIONS",
    tags: ["online store", "product discovery", "purchases"],
    googleHeadlines: ["Shop [Product Category]", "Explore [Brand Name]", "Find [Product Type]"],
    googleDescriptions: ["Browse [Brand Name]'s [product category] and review product details.", "Explore the range and visit the product page to find the right option."],
    metaPrimaryText: "Explore [Brand Name]'s [product category]. Browse product details and find an option that fits your needs.",
    metaHeadline: "Explore the collection",
    metaDescription: "See product details on the website.",
  }),
  template({
    id: "ecommerce-website-traffic",
    name: "Bring visitors to a collection",
    description: "Introduce a product range and bring relevant visitors to a focused collection page.",
    industry: "ECOMMERCE",
    objective: "WEBSITE_TRAFFIC",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CLICKS",
    metaOptimizationGoal: "LANDING_PAGE_VIEWS",
    tags: ["collection", "website visits", "product range"],
  }),
  template({
    id: "local-services-leads",
    name: "Generate service enquiries",
    description: "Reach people looking for a local service and guide them to request a quote or contact your team.",
    industry: "LOCAL_SERVICES",
    objective: "LEADS",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["local business", "quote requests", "enquiries"],
    googleHeadlines: ["[Service] Near You", "Contact [Business Name]", "Request Service Details"],
    googleDescriptions: ["Learn about [Business Name]'s [service] and request more information.", "See available service details and contact the team about your requirements."],
    metaPrimaryText: "Need help with [service]? Learn about the services offered by [Business Name] and send an enquiry.",
    metaHeadline: "Request service information",
    metaDescription: "Tell us what you need.",
  }),
  template({
    id: "education-course-leads",
    name: "Get course enquiries",
    description: "Help prospective learners discover a course and request information about curriculum, eligibility or admissions.",
    industry: "EDUCATION",
    objective: "LEADS",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["courses", "admissions", "education"],
    googleHeadlines: ["Explore [Course Name]", "Learn About [Institute]", "Course Information"],
    googleDescriptions: ["Review course details, format and eligibility from [Institute].", "Explore the programme and request information about the next step."],
    metaPrimaryText: "Considering [subject or course]? Explore the programme details and request information from [Institute].",
    metaHeadline: "Explore course details",
    metaDescription: "Get course information.",
  }),
  template({
    id: "real-estate-leads",
    name: "Generate property enquiries",
    description: "Reach people researching property options and guide them to project details or a site-visit enquiry.",
    industry: "REAL_ESTATE",
    objective: "LEADS",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["property", "project enquiries", "site visits"],
    googleHeadlines: ["Explore [Project Name]", "View Property Details", "Enquire About [Location]"],
    googleDescriptions: ["Review verified details for [Project Name] and request more information.", "Explore the property information and ask about a visit or availability."],
    metaPrimaryText: "Explore [Project Name]. Review the available property information and send an enquiry to learn more.",
    metaHeadline: "View project details",
    metaDescription: "Request more information.",
  }),
  template({
    id: "saas-demo-leads",
    name: "Get software demo requests",
    description: "Reach teams researching a business solution and guide interested prospects to request a demo.",
    industry: "SAAS",
    objective: "LEADS",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["software", "product demo", "B2B leads"],
    googleHeadlines: ["Explore [Product Name]", "See [Workflow] in Action", "Request a Product Demo"],
    googleDescriptions: ["Learn how [Product Name] supports [verified workflow or use case].", "Explore product details and request a walkthrough with the team."],
    metaPrimaryText: "Looking to improve [workflow]? Explore [Product Name] and request a demo to see its available features.",
    metaHeadline: "Explore the product",
    metaDescription: "Request a product demo.",
  }),
  template({
    id: "hospitality-booking-leads",
    name: "Get booking enquiries",
    description: "Showcase your venue or experience and help interested customers enquire about a booking.",
    industry: "HOSPITALITY",
    objective: "LEADS",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["hospitality", "reservations", "bookings"],
  }),
  template({
    id: "general-website-traffic",
    name: "Grow relevant website visits",
    description: "Bring relevant visitors to an important page, service, product or resource on your website.",
    industry: "GENERAL",
    objective: "WEBSITE_TRAFFIC",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CLICKS",
    metaOptimizationGoal: "LANDING_PAGE_VIEWS",
    tags: ["website", "visits", "consideration"],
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
  }),
];
