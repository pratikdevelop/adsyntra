import type { CampaignStart } from "../campaign-template-picker/campaign-template-handoff";
import type {
  CampaignStarterTemplate,
  CampaignTemplateProvider as Provider,
} from "../campaign-template-picker/campaign-template-picker.types";
import type { ProviderConnection } from "../../interfaces/campaign-creation.interface";

const providers: Provider[] = ["googleAds", "metaAds"];
const EMPTY_STRING_LIST: string[] = [];
export function resolveSavedGoogleKeywordPrefill(executableValue: unknown, themeValue: unknown): string[] {
  const normalize = (value: unknown): string[] => {
    const values = Array.isArray(value)
      ? value
      : typeof value === "string"
        ? value.split(/[\r\n,;]+/)
        : value && typeof value === "object"
          ? [value]
          : [];
    return values.flatMap((item) => {
      if (typeof item === "string") return item.trim() ? [item.trim()] : [];
      if (!item || typeof item !== "object" || Array.isArray(item)) return [];
      const record = item as Record<string, unknown>;
      const candidate = [record.keyword, record.text, record.name, record.value, record.phrase]
        .find((entry) => typeof entry === "string" && entry.trim());
      return typeof candidate === "string" ? [candidate.trim()] : [];
    });
  };
  const executable = normalize(executableValue);
  const source = executable.length ? executable : normalize(themeValue);
  const seen = new Set<string>();
  return source.filter((item) => {
    const key = item.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
type Accounts = Record<Provider, Pick<ProviderConnection, "connected" | "selectedAccountId">>;

export function availablePlatforms(accounts: Accounts): Provider[] {
  return providers.filter(key => accounts[key].connected && accounts[key].selectedAccountId?.trim());
}

export function selectTemplatePlatforms(
  start: CampaignStart,
  accounts: Accounts,
  explicit: readonly Provider[] | null = null,
) {
  const available = availablePlatforms(accounts);
  const supported = start.kind === "invalid" || start.kind === "completed"
    ? []
    : providers.filter(key => start.kind !== "restored" || start.hierarchy.campaign[key]);
  const raw = "params" in start ? start.params.getAll("providers") : [];
  const requested = [...new Set(raw.flatMap(value => value.split(",")).map(value => value.trim()).filter(Boolean))];
  const unsupported = requested.filter(value => !supported.some(key => key === value));
  const restricted = raw.length > 0 && (start.kind !== "manual" || requested.some(value => providers.some(key => key === value)));
  const eligible = supported.filter(key => !restricted || requested.includes(key));
  const missing = eligible.filter(key => !available.includes(key));
  // An explicit empty list is meaningful after the selected account was removed.
  const selected = start.kind === "invalid" || start.kind === "completed"
    ? []
    : available.filter(key =>
      eligible.includes(key) && (explicit ?? eligible).includes(key),
    );
  return { available, supported, selected, missing, unsupported, emptyRestriction: restricted && !requested.length };
}

export function alternativeStarters(
  templates: CampaignStarterTemplate[],
  currentId: string,
  available: Provider[],
) {
  return templates.filter(item => item.id !== currentId &&
    available.some(key => item.providers.includes(key) && item.hierarchy?.campaign?.[key])
  ).slice(0, 2);
}

// Catalog rows can contain flat copy for a platform with no hierarchy branch.
// Shared fields remain available when the advertiser adds that platform manually.
export function templatePrefill(start: Exclude<CampaignStart, { kind: "invalid" | "completed" }>) {
  const params = start.kind === "manual" ? new URLSearchParams() : start.params;
  const campaign = start.kind === "restored" ? start.hierarchy.campaign : undefined;
  const google = start.kind === "manual" ? false : (!campaign || Boolean(campaign.googleAds));
  const meta = start.kind === "manual" ? false : (!campaign || Boolean(campaign.metaAds));
  const field = (name: string) => params.get(name) ?? "";
  const googleField = (name: string) => google ? field(name) : "";
  const metaField = (name: string) => meta ? field(name) : "";
  const parseList = (value: string) => value.split(/[\r\n,]+/).map(item => item.trim()).filter(Boolean);
  const metaList = (name: string) => meta ? parseList(field(name)) : EMPTY_STRING_LIST;
  const businessName = field("businessName").trim();
  const businessDescription = field("businessDescription").trim();
  const websiteUrl = field("websiteUrl").trim();
  const templateName = start.kind === "manual" ? "" : field("templateName").trim() || "Campaign template";
  const pmax = campaign?.googleAds?.assetGroups?.[0];
  const oneOf = <T extends string>(value: string, choices: readonly T[], fallback: T): T =>
    choices.find(choice => choice === value) ?? fallback;
  const objective = oneOf(field("objective"), [
    "SALES", "LEADS", "WEBSITE_TRAFFIC", "AWARENESS", "ENGAGEMENT", "APP_PROMOTION",
  ], "");
  const app = meta && objective === "APP_PROMOTION";
  const metaPlan = start.kind === "restored"
    ? start.marketingPlaybook?.providerPlans.metaAds
    : undefined;
  const metaOptimizationGoal = metaPlan?.optimizationGoal ||
    metaField("metaOptimizationGoal") ||
    "OFFSITE_CONVERSIONS";
  const metaHierarchyFormats = start.kind === "restored"
    ? start.creativeFormats.filter((format) => format.provider === "metaAds").map((format) => format.format)
    : [];
  const metaSupportedCreativeFormats = [
    ...new Set(metaPlan?.supportedCreativeFormats ?? metaHierarchyFormats),
  ].length ? [...new Set(metaPlan?.supportedCreativeFormats ?? metaHierarchyFormats)] : EMPTY_STRING_LIST;
  const metaPreviewOnlyCreativeFormats = [
    ...new Set(metaPlan?.previewOnlyCreativeFormats ?? []),
  ].length ? [...new Set(metaPlan?.previewOnlyCreativeFormats ?? [])] : EMPTY_STRING_LIST;
  const requestedMetaFormat = metaField("metaCreativeFormat");
  const defaultMetaFormat = requestedMetaFormat === "SINGLE_VIDEO" ? "SINGLE_VIDEO" : "SINGLE_IMAGE";
  const metaCreativeFormat = metaSupportedCreativeFormats.length
    ? metaSupportedCreativeFormats.includes(defaultMetaFormat as typeof metaSupportedCreativeFormats[number])
      ? defaultMetaFormat
      : metaSupportedCreativeFormats[0]
    : defaultMetaFormat;
  const metaDestinationType = metaPlan?.destinationType ??
    (metaOptimizationGoal === "LEAD_GENERATION" ? "INSTANT_FORM" :
      metaOptimizationGoal === "CONVERSATIONS" ? "MESSAGING" :
        metaOptimizationGoal === "APP_INSTALLS" ? "APP" : "WEBSITE");
  const ratios = ["1:1", "4:5", "9:16", "16:9", "1.91:1"] as const;
  return {
    templateName, businessName, businessDescription, websiteUrl, objective,
    productOrService: field("productOrService").trim(),
    targetCustomer: field("targetCustomer").trim(),
    differentiator: field("differentiator").trim(),
    websiteLandingPageUrl: field("websiteLandingPageUrl").trim(),
    campaignName: field("campaignName").trim() || [templateName, businessName].filter(Boolean).join(" - "),
    googleObjective: google ? objective : "",
    googleDraftAccountId: googleField("googleDraftAccountId"),
    googleLocationSuggestions: googleField("googleLocationSuggestions"),
    googleExcludedLocationSuggestions: googleField("googleExcludedLocationSuggestions"),
    googleKeywordThemeSuggestions: googleField("googleKeywordThemeSuggestions"),
    googleAudienceSuggestions: googleField("googleAudienceSuggestions"),
    googleLanguageSuggestions: googleField("googleLanguageSuggestions"),
    googleNegativeKeywordThemeSuggestions: googleField("googleNegativeKeywordThemeSuggestions"),
    googleDisplayLongHeadline: googleField("googleDisplayLongHeadline"),
    googleCampaignType: oneOf(googleField("googleCampaignType"),
      ["SEARCH", "DISPLAY", "DEMAND_GEN", "APP", "PERFORMANCE_MAX", "SHOPPING", "HOTEL"], "SEARCH"),
    googleDemandGenFormat: oneOf(googleField("googleDemandGenFormat"),
      ["MULTI_ASSET", "VIDEO_RESPONSIVE", "CAROUSEL"], "MULTI_ASSET"),
    googleDemandGenLandscapeImageResources: google ? parseList(field("googleDemandGenLandscapeImageResources")) : EMPTY_STRING_LIST,
    googleDemandGenSquareImageResources: google ? parseList(field("googleDemandGenSquareImageResources")) : EMPTY_STRING_LIST,
    googleDemandGenLogoResources: google ? parseList(field("googleDemandGenLogoResources")) : EMPTY_STRING_LIST,
    googleDemandGenVideoResources: google ? parseList(field("googleDemandGenVideoResources")) : EMPTY_STRING_LIST,
    googleDemandGenCarouselCardResources: google ? parseList(field("googleDemandGenCarouselCardResources")) : EMPTY_STRING_LIST,
    googleDemandGenCarouselHeadline: googleField("googleDemandGenCarouselHeadline"),
    googleDemandGenCarouselDescription: googleField("googleDemandGenCarouselDescription"),
    googlePerformanceGoal: oneOf(googleField("googlePerformanceGoal"),
      ["CONVERSIONS", "CLICKS", "IMPRESSIONS", "IMPRESSION_SHARE", "CONVERSION_VALUE"], "CONVERSIONS"),
    googleBiddingMode: oneOf(googleField("googleBiddingMode"), ["AUTOMATED", "MANUAL_CPC", "MANUAL_CPM"], "AUTOMATED"),
    googleBudgetMode: oneOf(googleField("googleBudgetMode"), ["DAILY", "CAMPAIGN_TOTAL"], "DAILY"),
    googleDefaultCpcBid: googleField("googleDefaultCpcBid"),
    googleSearchPartners: googleField("googleSearchPartners") === "true",
    googleDisplayExpansion: googleField("googleDisplayExpansion") === "true",
    googleHeadlines: googleField("googleHeadlines"),
    googleDescriptions: googleField("googleDescriptions"),
    googleDailyBudget: googleField("googleDailyBudget"),
    googleCampaignTotalBudget: googleField("googleCampaignTotalBudget"),
    googleGeoTargetResources: googleField("googleGeoTargetResources"),
    googleExcludedGeoTargetResources: googleField("googleExcludedGeoTargetResources"),
    googleLanguageResourceNames: googleField("googleLanguageResourceNames"),
    googlePmaxAudienceResourceNames: googleField("pmaxAudienceResourceNames"),
    googleStartDate: googleField("googleStartDate"),
    googleEndDate: googleField("googleEndDate"),
    googleTargetCpa: googleField("googleTargetCpa"),
    googleTargetRoas: googleField("googleTargetRoas"),
    googleKeywordLines: googleField("googleKeywordLines"),
    googleNegativeKeywordLines: googleField("googleNegativeKeywordLines"),
    googleKeywordMatchType: googleField("googleKeywordMatchType"),
    googleAdGroupUserLists: googleField("googleAdGroupUserLists"),
    googleFinalUrl: google ? (googleField("googleFinalUrl") || websiteUrl) : "",
    googleAdGroupName: googleField("googleAdGroupName") || (campaign?.googleAds?.adGroups[0]?.name ?? ""),
    pmaxAssetGroupName: googleField("pmaxAssetGroupName") || pmax?.name || "",
    pmaxFinalUrl: google ? (googleField("pmaxFinalUrl") || googleField("googleFinalUrl") || websiteUrl) : "",
    pmaxBusinessName: googleField("pmaxBusinessName") || pmax?.businessName || businessName,
    pmaxHeadlines: googleField("pmaxHeadlines"),
    pmaxLongHeadline: googleField("pmaxLongHeadline"),
    pmaxDescriptions: googleField("pmaxDescriptions"),
    pmaxSearchThemes: googleField("pmaxSearchThemes"),
    googleBusinessName: google ? (googleField("googleBusinessName") || businessName) : "",
    googleUrl: google ? websiteUrl : "",
    pmax,
    metaAdSetName: campaign?.metaAds?.adSets[0]?.name ?? metaField("metaAdSetName"),
    metaDraftAccountId: metaField("metaDraftAccountId"),
    metaLocationSuggestions: metaField("metaLocationSuggestions"),
    metaExcludedLocationSuggestions: metaField("metaExcludedLocationSuggestions"),
    metaAudienceSuggestions: metaField("metaAudienceSuggestions"),
    metaLanguageSuggestions: metaField("metaLanguageSuggestions"),
    metaCallToActionSuggestions: meta ? parseList(field("metaCallToActionSuggestions")) : EMPTY_STRING_LIST,
    metaBudgetLevel: metaField("metaBudgetLevel") === "AD_SET" ? "AD_SET" : "CAMPAIGN",
    metaBudgetMode: metaField("metaBudgetMode") === "LIFETIME" ? "LIFETIME" : "DAILY",
    metaDailyBudget: metaField("metaDailyBudget"),
    metaLifetimeBudget: metaField("metaLifetimeBudget"),
    metaCountries: metaField("metaCountry"),
    metaRegionKeys: metaField("metaRegion"),
    metaCityKeys: metaField("metaCity"),
    metaZipKeys: metaField("metaZip"),
    metaExcludedCountries: metaField("metaExcludedCountry"),
    metaExcludedRegionKeys: metaField("metaExcludedRegion"),
    metaExcludedCityKeys: metaField("metaExcludedCity"),
    metaExcludedZipKeys: metaField("metaExcludedZip"),
    metaLocaleResourceIds: metaField("metaLocaleResourceIds"),
    metaAgeMin: metaField("metaAgeMin"),
    metaAgeMax: metaField("metaAgeMax"),
    metaGender: oneOf(metaField("metaGender"), ["ALL", "MEN", "WOMEN"], "ALL"),
    metaStartTime: metaField("metaStartTime"),
    metaEndTime: metaField("metaEndTime"),
    metaBillingEvent: metaField("metaBillingEvent") || "IMPRESSIONS",
    metaBidStrategy: metaField("metaBidStrategy") || "LOWEST_COST_WITHOUT_CAP",
    metaBidAmount: metaField("metaBidAmount"),
    metaMinimumRoas: metaField("metaMinimumRoas"),
    metaPlacementMode: oneOf(metaField("metaPlacementMode"), ["AUTOMATIC", "MANUAL"], "AUTOMATIC"),
    metaPublisherPlatforms: metaList("metaPublisherPlatforms"),
    metaFacebookPositions: metaList("metaFacebookPositions"),
    metaInstagramPositions: metaList("metaInstagramPositions"),
    metaAudienceNetworkPositions: metaList("metaAudienceNetworkPositions"),
    metaMessengerPositions: metaList("metaMessengerPositions"),
    metaIncludedCustomAudienceIds: metaField("metaIncludedCustomAudienceIds"),
    metaExcludedCustomAudienceIds: metaField("metaExcludedCustomAudienceIds"),
    metaAudienceInterestIds: metaField("metaAudienceInterestIds"),
    metaPageId: metaField("metaPageId"),
    metaInstagramActorId: metaField("metaInstagramActorId"),
    metaPixelId: metaField("metaPixelId"),
    metaConversionEvent: metaField("metaConversionEvent"),
    metaCustomConversionId: metaField("metaCustomConversionId"),
    metaInstantFormId: metaField("metaInstantFormId"),
    metaOptimizationGoal,
    metaDestinationType: app ? "APP" : metaDestinationType,
    metaCreativeFormat,
    metaSupportedCreativeFormats,
    metaPreviewOnlyCreativeFormats,
    metaCallToAction: oneOf(metaField("metaCallToAction"),
      ["SHOP_NOW", "LEARN_MORE", "GET_QUOTE", "SIGN_UP", "INSTALL_MOBILE_APP", "CONTACT_US", "DOWNLOAD", "SUBSCRIBE", "APPLY_NOW"], app ? "INSTALL_MOBILE_APP" : "LEARN_MORE"),
    metaUrl: meta ? (metaField("metaUrl") || websiteUrl) : "",
    metaPrimaryText: metaField("metaPrimaryText"),
    metaHeadline: metaField("metaHeadline"),
    metaDescription: metaField("metaDescription"),
    creativePrompt: field("creativePrompt").trim().slice(0, 2000),
    creativeStyle: oneOf(field("creativeStyle"), [
      "Premium lifestyle", "Minimal product focus", "Bold promotional", "Editorial / magazine", "Playful and energetic",
    ], "Premium lifestyle"),
    creativeAspectRatio: oneOf(field("creativeAspectRatio"), ratios, "1:1"),
    googleCreativeAspectRatio: oneOf(googleField("googleCreativeAspectRatio"), ratios, "1.91:1"),
  } as const;
}
