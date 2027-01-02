import type { AiCampaignBlueprint, AiCampaignSetupProvider } from "../ai-campaign-setup.types.js";
import type { CreateCampaignRequest } from "../../services/campaign-validation.service.js";
import type { AiProviderCampaignDrafts, ProviderCampaignDraft } from "./provider-draft.builder.js";

export class ProviderDraftHandoffError extends Error {
  readonly statusCode: number;
  readonly fieldPaths: string[];

  constructor(message: string, fieldPaths: string[] = [], statusCode = 409) {
    super(message);
    this.name = "ProviderDraftHandoffError";
    this.statusCode = statusCode;
    this.fieldPaths = fieldPaths;
  }
}

export function normalizeOnboardingProviderSelection(values: readonly string[]): AiCampaignSetupProvider[] {
  return [...new Set(values.flatMap((provider): AiCampaignSetupProvider[] => {
    if (provider === "google") return ["googleAds"];
    if (provider === "meta") return ["metaAds"];
    return [];
  }))];
}

const NON_CONFIGURATION_PATHS = new Set([
  "campaign.providerAccountId",
  "campaign.accountTimeZone",
  "campaign.status",
  "campaign.conversionAction",
  "campaign.targeting.locations",
  "locations.geoTargetConstants",
  "locations.includedGeoTargetConstants",
  "locations.excludedGeoTargetConstants",
  "adGroup.audienceThemes",
  "keywords.themes",
  "keywords.negativeThemes",
  "adSets[0].targeting.includedGeoLocations",
  "adSets[0].targeting.excludedGeoLocations",
  "adSets[0].targeting.includedGeoResourceIds",
  "adSets[0].targeting.excludedGeoResourceIds",
  "adSets[0].targeting.audienceThemes",
  "adSets[0].targeting.audiences",
  "adSets[0].targeting.locales",
]);

function setPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.replace(/\[(\d+)\]/g, ".$1").split(".");
  if (!parts.length || parts.some((part) =>
    !part || part === "__proto__" || part === "prototype" || part === "constructor"
  )) {
    throw new ProviderDraftHandoffError(`Unsafe provider configuration path: ${path}`, [path], 400);
  }

  let current: Record<string, unknown> | unknown[] = target;
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index]!;
    const last = index === parts.length - 1;
    const nextIsIndex = /^\d+$/.test(parts[index + 1] ?? "");

    if (last) {
      if (Array.isArray(current)) {
        current[Number(part)] = value;
      } else {
        if (Object.prototype.hasOwnProperty.call(current, part)) {
          throw new ProviderDraftHandoffError(`Duplicate provider configuration path: ${path}`, [path], 400);
        }
        current[part] = value;
      }
      return;
    }

    const key: string | number = Array.isArray(current) ? Number(part) : part;
    const existing = (current as Record<string | number, unknown>)[key];
    if (existing === undefined) {
      (current as Record<string | number, unknown>)[key] = nextIsIndex ? [] : {};
    } else if (!existing || typeof existing !== "object") {
      throw new ProviderDraftHandoffError(`Conflicting provider configuration path: ${path}`, [path], 400);
    }
    current = (current as Record<string | number, unknown>)[key] as Record<string, unknown> | unknown[];
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function selectedStrings(providerDraft: ProviderCampaignDraft, path: string): string[] {
  const value = providerDraft.fields.find((field) => field.path === path)?.value;
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function selectedLookupStrings(providerDraft: ProviderCampaignDraft, path: string): string[] {
  const field = providerDraft.fields.find((item) => item.path === path);
  const values = selectedStrings(providerDraft, path);
  if (!values.length) return [];
  const allowed = new Set((field?.options ?? []).map((option) => option.value));
  if (!field || allowed.size === 0 || values.some((value) => !allowed.has(value))) {
    throw new ProviderDraftHandoffError(
      "A selected account resource is no longer available in the latest lookup results. Reload the draft and select an available resource.",
      [path],
      409,
    );
  }
  return values;
}


function mapGoogleConfiguration(
  configuration: Record<string, unknown>,
  providerDraft: ProviderCampaignDraft,
): Record<string, unknown> {
  const campaign = asRecord(configuration.campaign);
  const budget = asRecord(configuration.budget);
  const schedule = asRecord(campaign.schedule);
  if (schedule.startDate !== undefined) campaign.startDate = schedule.startDate;
  if (schedule.endDate !== undefined) campaign.endDate = schedule.endDate;
  delete campaign.schedule;
  const campaignBudget = asRecord(campaign.budget);
  if (campaignBudget.period !== undefined) budget.period = campaignBudget.period;
  delete campaign.budget;
  const networkSettings = asRecord(campaign.networkSettings);
  delete networkSettings.targetGoogleSearch;
  if (Object.keys(networkSettings).length) campaign.networkSettings = networkSettings;
  else delete campaign.networkSettings;
  delete campaign.status;
  delete campaign.conversionAction;
  delete campaign.channelType;
  delete campaign.optimizationIntent;

  delete budget.currencyCode;
  if (Object.keys(budget).length) configuration.budget = budget;
  else delete configuration.budget;

  const included = selectedLookupStrings(providerDraft, "locations.includedGeoTargetConstants");
  const excluded = selectedLookupStrings(providerDraft, "locations.excludedGeoTargetConstants");
  const locations = [
    ...included.map((resourceName) => ({ geoTargetConstantResourceName: resourceName, negative: false })),
    ...excluded.map((resourceName) => ({ geoTargetConstantResourceName: resourceName, negative: true })),
  ];
  for (const location of locations) {
    if (!/^geoTargetConstants\/\d+$/.test(location.geoTargetConstantResourceName)) {
      throw new ProviderDraftHandoffError("A selected Google location is not a valid GeoTargetConstant resource.", [
        location.negative ? "locations.excludedGeoTargetConstants" : "locations.includedGeoTargetConstants",
      ], 400);
    }
  }
  if (locations.length) configuration.locations = locations;

  const languages = selectedLookupStrings(providerDraft, "languages");
  if (languages.length) {
    for (const resourceName of languages) {
      if (!/^languageConstants\/\d+$/.test(resourceName)) {
        throw new ProviderDraftHandoffError("A selected Google language is not a valid languageConstant resource.", ["languages"], 400);
      }
    }
    configuration.languages = languages.map((languageConstantResourceName) => ({ languageConstantResourceName }));
  } else {
    delete configuration.languages;
  }

  const keywords = asRecord(configuration.keywords);
  const matchType = typeof keywords.matchType === "string" ? keywords.matchType : null;
  if (matchType) {
    const allowed = new Set(["EXACT", "PHRASE", "BROAD"]);
    if (!allowed.has(matchType)) {
      throw new ProviderDraftHandoffError("Choose a valid Google Ads keyword match type.", ["keywords.matchType"], 400);
    }
    for (const key of ["positive", "negative"] as const) {
      const values = keywords[key];
      if (Array.isArray(values)) {
        keywords[key] = values.map((text) => ({ text, matchType }));
      }
    }
  }
  delete keywords.matchType;
  if (Object.keys(keywords).length) configuration.keywords = keywords;

  const adGroup = asRecord(configuration.adGroup);
  const selectedUserListResourceNames = selectedLookupStrings(providerDraft, "adGroup.audienceCriteria");
  if (selectedUserListResourceNames.length) {
    adGroup.audienceCriteria = selectedUserListResourceNames.map((userListResourceName) => ({
      type: "USER_LIST",
      userListResourceName,
    }));
    configuration.adGroup = adGroup;
  } else {
    delete adGroup.audienceCriteria;
  }

  if (providerDraft.campaignType === "DISPLAY") {
    const landscapeImages = selectedLookupStrings(providerDraft, "adCreativeDraft.imageAssets.marketingImageAssetResourceNames");
    const squareImages = selectedLookupStrings(providerDraft, "adCreativeDraft.imageAssets.squareMarketingImageAssetResourceNames");
    if (landscapeImages.length + squareImages.length > 15) {
      throw new ProviderDraftHandoffError(
        "Responsive Display Ads support at most 15 combined landscape and square marketing images.",
        ["adCreativeDraft.imageAssets.marketingImageAssetResourceNames", "adCreativeDraft.imageAssets.squareMarketingImageAssetResourceNames"],
        400,
      );
    }
    const creative = asRecord(configuration.adCreativeDraft);
    creative.format = "RESPONSIVE_DISPLAY_AD";
    configuration.adCreativeDraft = creative;
  }

  if (providerDraft.campaignType === "PERFORMANCE_MAX") {
    const assetGroups = Array.isArray(configuration.assetGroups) ? configuration.assetGroups : [];
    const assetGroup = asRecord(assetGroups[0]);
    const groupMedia = asRecord(assetGroup.mediaAssets);
    const branding = asRecord(campaign.branding);
    const groupLogoNames = Array.isArray(groupMedia.logoAssetResourceNames) ? groupMedia.logoAssetResourceNames : [];
    const groupLandscapeLogoNames = Array.isArray(groupMedia.landscapeLogoAssetResourceNames) ? groupMedia.landscapeLogoAssetResourceNames : [];
    branding.businessName = branding.businessName ?? assetGroup.businessName;
    branding.logoAssetResourceNames = branding.logoAssetResourceNames ?? groupLogoNames;
    branding.landscapeLogoAssetResourceNames = branding.landscapeLogoAssetResourceNames ?? groupLandscapeLogoNames;
    campaign.branding = branding;
    delete assetGroup.businessName;

    const mediaAssets: Array<{
      assetResourceName: string;
      fieldType: "MARKETING_IMAGE" | "SQUARE_MARKETING_IMAGE" | "YOUTUBE_VIDEO";
    }> = [];
    const appendAssets = (
      values: unknown,
      fieldType: "MARKETING_IMAGE" | "SQUARE_MARKETING_IMAGE" | "YOUTUBE_VIDEO",
    ) => {
      if (!Array.isArray(values)) return;
      for (const value of values) {
        if (typeof value === "string" && value.trim()) mediaAssets.push({ assetResourceName: value.trim(), fieldType });
      }
    };
    appendAssets(assetGroup.landscapeMarketingImages, "MARKETING_IMAGE");
    appendAssets(assetGroup.squareMarketingImages, "SQUARE_MARKETING_IMAGE");
    appendAssets(assetGroup.videos, "YOUTUBE_VIDEO");
    assetGroup.mediaAssets = mediaAssets;

    selectedLookupStrings(providerDraft, "assetGroups[0].videos");
    const assetGroupLogoNames = selectedLookupStrings(providerDraft, "assetGroups[0].mediaAssets.logoAssetResourceNames");
    const assetGroupLandscapeLogoNames = selectedLookupStrings(providerDraft, "assetGroups[0].mediaAssets.landscapeLogoAssetResourceNames");
    const campaignLogoNames = selectedLookupStrings(providerDraft, "campaign.branding.logoAssetResourceNames");
    const campaignLandscapeLogoNames = selectedLookupStrings(providerDraft, "campaign.branding.landscapeLogoAssetResourceNames");
    selectedLookupStrings(providerDraft, "adCreativeDraft.imageAssets.marketingImageAssetResourceNames");
    selectedLookupStrings(providerDraft, "adCreativeDraft.imageAssets.squareMarketingImageAssetResourceNames");
    const brandGuidelinesEnabled = campaign.brandGuidelinesEnabled !== false;
    const logoCount = brandGuidelinesEnabled
      ? campaignLogoNames.length + campaignLandscapeLogoNames.length
      : assetGroupLogoNames.length + assetGroupLandscapeLogoNames.length;
    if (brandGuidelinesEnabled && logoCount > 5) {
      throw new ProviderDraftHandoffError(
        "Performance Max supports at most five combined Campaign-level LOGO and LANDSCAPE_LOGO assets when brand guidelines are enabled.",
        ["campaign.branding.logoAssetResourceNames", "campaign.branding.landscapeLogoAssetResourceNames"],
        400,
      );
    }
    const selectedAudienceResourceNames = selectedLookupStrings(providerDraft, "assetGroups[0].audienceSignals");
    if (selectedAudienceResourceNames.length) {
      const accountId = String(
        providerDraft.fields.find((field) => field.path === "campaign.providerAccountId")?.value ?? "",
      ).replace(/[^0-9]/g, "");
      if (!accountId) {
        throw new ProviderDraftHandoffError("The selected Google Ads customer is required to validate Performance Max audience resources.", ["campaign.providerAccountId"]);
      }
      const accountAudiencePattern = new RegExp("^customers/" + accountId + "/audiences/[0-9]+$");
      if (selectedAudienceResourceNames.some((resourceName) => !accountAudiencePattern.test(resourceName))) {
        throw new ProviderDraftHandoffError("A Performance Max audience signal does not belong to the selected Google Ads customer.", ["assetGroups[0].audienceSignals"], 400);
      }
      assetGroup.audienceSignals = selectedAudienceResourceNames.map((audienceResourceName) => ({
        audienceResourceName,
      }));
    } else {
      delete assetGroup.audienceSignals;
    }
    delete assetGroup.landscapeMarketingImages;
    delete assetGroup.squareMarketingImages;
    delete assetGroup.videos;
    if (assetGroups.length) configuration.assetGroups = [assetGroup];
  }
  return configuration;
}

function buildMetaGeoLocations(values: string[], fieldPath: string): Record<string, unknown> | null {
  const countries: string[] = [];
  const regions: Array<{ key: string }> = [];
  const cities: Array<{ key: string }> = [];
  const zips: Array<{ key: string }> = [];

  for (const value of values) {
    const separator = value.indexOf(":");
    if (separator <= 0 || separator === value.length - 1) {
      throw new ProviderDraftHandoffError("A selected Meta location is not a valid provider search result.", [fieldPath], 400);
    }
    const type = value.slice(0, separator).toLowerCase();
    const key = value.slice(separator + 1).trim();
    if (!key) throw new ProviderDraftHandoffError("A selected Meta location has an empty provider key.", [fieldPath], 400);
    if (type === "country") countries.push(key);
    else if (type === "region") regions.push({ key });
    else if (type === "city") cities.push({ key });
    else if (type === "zip") zips.push({ key });
    else throw new ProviderDraftHandoffError("The selected Meta location type is not supported by the campaign targeting contract.", [fieldPath], 400);
  }

  const result: Record<string, unknown> = {};
  if (countries.length) result.countries = [...new Set(countries)];
  if (regions.length) result.regions = regions.filter((item, index, all) => all.findIndex((candidate) => candidate.key === item.key) === index);
  if (cities.length) result.cities = cities.filter((item, index, all) => all.findIndex((candidate) => candidate.key === item.key) === index);
  if (zips.length) result.zips = zips.filter((item, index, all) => all.findIndex((candidate) => candidate.key === item.key) === index);
  return Object.keys(result).length ? result : null;
}

function selectedMetaLocaleIds(providerDraft: ProviderCampaignDraft): number[] {
  const values = selectedLookupStrings(providerDraft, "adSets[0].targeting.locales");
  const ids = values.map((value) => {
    if (!/^\d+$/.test(value)) {
      throw new ProviderDraftHandoffError("A selected Meta locale must be a numeric adlocale ID.", ["adSets[0].targeting.locales"], 400);
    }
    return Number(value);
  });
  if (ids.some((value) => !Number.isSafeInteger(value) || value <= 0)) {
    throw new ProviderDraftHandoffError("A selected Meta locale ID is outside the supported numeric range.", ["adSets[0].targeting.locales"], 400);
  }
  return [...new Set(ids)];
}

function mapMetaConfiguration(
  configuration: Record<string, unknown>,
  providerDraft: ProviderCampaignDraft,
): Record<string, unknown> {
  const campaign = asRecord(configuration.campaign);
  const adSets = Array.isArray(configuration.adSets) ? configuration.adSets : [];
  const ads = Array.isArray(configuration.ads) ? configuration.ads : [];
  const adSet = asRecord(adSets[0]);
  const ad = asRecord(ads[0]);
  const targeting = asRecord(adSet.targeting);

  selectedLookupStrings(providerDraft, "adSets[0].targeting.includedCustomAudiences");
  selectedLookupStrings(providerDraft, "adSets[0].targeting.excludedCustomAudiences");
  const includedGeoField = providerDraft.fields.find((field) => field.path === "adSets[0].targeting.includedGeoResourceIds");
  const excludedGeoField = providerDraft.fields.find((field) => field.path === "adSets[0].targeting.excludedGeoResourceIds");
  const includedGeoValues = selectedLookupStrings(providerDraft, "adSets[0].targeting.includedGeoResourceIds");
  const excludedGeoValues = selectedLookupStrings(providerDraft, "adSets[0].targeting.excludedGeoResourceIds");
  const includedGeo = includedGeoField
    ? buildMetaGeoLocations(includedGeoValues, "adSets[0].targeting.includedGeoResourceIds")
    : null;
  const excludedGeo = excludedGeoField
    ? buildMetaGeoLocations(excludedGeoValues, "adSets[0].targeting.excludedGeoResourceIds")
    : null;
  if (includedGeo) {
    if ("includedGeoResourceIds" in includedGeo) targeting.includedGeoResourceIds = includedGeo.includedGeoResourceIds;
    else targeting.geo_locations = includedGeo;
  }
  if (excludedGeo) {
    if ("excludedGeoResourceIds" in excludedGeo) targeting.excludedGeoResourceIds = excludedGeo.excludedGeoResourceIds;
    else targeting.excluded_geo_locations = excludedGeo;
  }

  const locales = selectedMetaLocaleIds(providerDraft);
  if (locales.length) targeting.locales = locales;

  if (Array.isArray(targeting.locationTypes) && targeting.locationTypes.length) {
    targeting.location_types = targeting.locationTypes;
  }
  delete targeting.locationTypes;
  const flexibleSelections = selectedLookupStrings(providerDraft, "adSets[0].targeting.flexibleSpec");
  if (flexibleSelections.length) {
    const group: Record<string, Array<{ id: string; name: string }>> = {};
    const allowedFields = new Set(["interests", "behaviors"]);
    for (const selection of flexibleSelections) {
      const firstSeparator = selection.indexOf(":");
      const secondSeparator = selection.indexOf(":", firstSeparator + 1);
      if (firstSeparator <= 0 || secondSeparator <= firstSeparator + 1) {
        throw new ProviderDraftHandoffError(
          "A selected Meta detailed-targeting option is malformed.",
          ["adSets[0].targeting.flexibleSpec"],
          400,
        );
      }
      const field = selection.slice(0, firstSeparator);
      const id = selection.slice(firstSeparator + 1, secondSeparator);
      if (!allowedFields.has(field) || !/^[0-9]+$/.test(id)) {
        throw new ProviderDraftHandoffError(
          "A selected Meta detailed-targeting option is not a supported provider result.",
          ["adSets[0].targeting.flexibleSpec"],
          400,
        );
      }
      let name: string;
      try {
        name = decodeURIComponent(selection.slice(secondSeparator + 1));
      } catch {
        throw new ProviderDraftHandoffError(
          "A selected Meta detailed-targeting option has an invalid label encoding.",
          ["adSets[0].targeting.flexibleSpec"],
          400,
        );
      }
      if (!name.trim()) {
        throw new ProviderDraftHandoffError(
          "A selected Meta detailed-targeting option is missing its provider label.",
          ["adSets[0].targeting.flexibleSpec"],
          400,
        );
      }
      group[field] ??= [];
      if (!group[field].some((item) => item.id === id)) {
        group[field].push({ id, name: name.trim() });
      }
    }
    targeting.flexible_spec = [group];
  }
  delete targeting.flexibleSpec;

  if (Array.isArray(targeting.includedCustomAudiences)) {
    targeting.custom_audiences = targeting.includedCustomAudiences.map((id) => ({ id: String(id) }));
  }
  if (Array.isArray(targeting.excludedCustomAudiences)) {
    targeting.excluded_custom_audiences = targeting.excludedCustomAudiences.map((id) => ({ id: String(id) }));
  }
  delete targeting.includedCustomAudiences;
  delete targeting.excludedCustomAudiences;

  if (targeting.ageMin !== undefined) targeting.age_min = targeting.ageMin;
  if (targeting.ageMax !== undefined) targeting.age_max = targeting.ageMax;
  if (Array.isArray(targeting.genders)) targeting.genders = targeting.genders.map((value) => Number(value));
  if (Array.isArray(targeting.educationStatuses)) targeting.education_statuses = targeting.educationStatuses.map((value) => Number(value));
  if (Array.isArray(targeting.relationshipStatuses)) targeting.relationship_statuses = targeting.relationshipStatuses.map((value) => Number(value));
  if (Array.isArray(targeting.collegeYears)) targeting.college_years = targeting.collegeYears.map((value) => Number(value));
  if (targeting.advantageAgeRangeMin !== undefined && targeting.advantageAgeRangeMax !== undefined) {
    targeting.age_range = [Number(targeting.advantageAgeRangeMin), Number(targeting.advantageAgeRangeMax)];
  }
  delete targeting.ageMin;
  delete targeting.ageMax;
  delete targeting.educationStatuses;
  delete targeting.relationshipStatuses;
  delete targeting.collegeYears;
  delete targeting.advantageAgeRangeMin;
  delete targeting.advantageAgeRangeMax;
  adSet.targeting = targeting;

  const budget = asRecord(adSet.budget);
  if (typeof budget.currencyCode === "string") adSet.budgetCurrency = budget.currencyCode;
  delete adSet.budget;

  const schedule = asRecord(adSet.schedule);
  if (schedule.startTime !== undefined) adSet.startTime = schedule.startTime;
  if (schedule.endTime !== undefined) adSet.endTime = schedule.endTime;
  delete adSet.schedule;

  if (adSet.optimizationGoal !== undefined) adSet.optimization_goal = adSet.optimizationGoal;
  if (adSet.billingEvent !== undefined) adSet.billing_event = adSet.billingEvent;
  if (adSet.bidStrategy !== undefined) adSet.bid_strategy = adSet.bidStrategy;
  const bidConstraints = asRecord(adSet.bidConstraints);
  if (bidConstraints.roasAverageFloor !== undefined) {
    adSet.bid_constraints = { roas_average_floor: bidConstraints.roasAverageFloor };
  }
  delete adSet.optimizationGoal;
  delete adSet.billingEvent;
  delete adSet.bidStrategy;
  delete adSet.bidConstraints;
  if (campaign.objective !== undefined) adSet.campaignObjective = campaign.objective;

  const budgetMode = typeof campaign.budgetMode === "string" ? campaign.budgetMode : "";
  if (budgetMode.startsWith("CAMPAIGN_")) {
    campaign.budgetLevel = "CAMPAIGN";
    adSet.budgetLevel = "CAMPAIGN";
    if (typeof adSet.budgetCurrency === "string") campaign.budgetCurrency = adSet.budgetCurrency;
  } else if (budgetMode.startsWith("AD_SET_")) {
    campaign.budgetLevel = "AD_SET";
    adSet.budgetLevel = "AD_SET";
  }
  if (campaign.specialAdCategoryDeclaration === "NONE") campaign.specialAdCategories = [];
  delete campaign.specialAdCategoryDeclaration;
  delete campaign.budgetMode;

  const identity = asRecord(ad.identity);
  const destination = asRecord(ad.destination);
  const measurement = asRecord(ad.measurement);
  const creativeDraft = asRecord(ad.creative);
  const destinationType = typeof adSet.destinationType === "string" ? adSet.destinationType : undefined;

  const promotedObject: Record<string, unknown> = {};
  if (typeof identity.pageId === "string" && identity.pageId.trim()) {
    promotedObject.page_id = identity.pageId.trim();
  }
  if (typeof measurement.pixelOrDatasetId === "string" && measurement.pixelOrDatasetId.trim()) {
    promotedObject.pixel_id = measurement.pixelOrDatasetId.trim();
  }
  if (typeof measurement.customConversionId === "string" && measurement.customConversionId.trim()) {
    if (!/^[0-9]+$/.test(measurement.customConversionId.trim())) {
      throw new ProviderDraftHandoffError("The selected Meta Custom Conversion ID is invalid.", ["ads[0].measurement.customConversionId"], 400);
    }
    promotedObject.custom_conversion_id = measurement.customConversionId.trim();
  }
  if (typeof measurement.conversionEvent === "string" && measurement.conversionEvent.trim() &&
      !(typeof measurement.customConversionId === "string" && measurement.customConversionId.trim())) {
    promotedObject.custom_event_type = measurement.conversionEvent.trim();
  }
  if (Object.keys(promotedObject).length) adSet.promoted_object = promotedObject;
  const imageLookupField = providerDraft.fields.find((field) => field.path === "ads[0].creative.image");
  const imageValue = typeof creativeDraft.image === "string" ? creativeDraft.image.trim() : "";
  const isHttpsImageUrl = /^https:\/\//i.test(imageValue);
  const isSelectedMetaAccountImage = Boolean(
    imageValue &&
    imageLookupField?.options?.some((option) => option.value === imageValue),
  );
  if (imageValue && !isHttpsImageUrl && !isSelectedMetaAccountImage) {
    throw new ProviderDraftHandoffError(
      "Select a Meta image returned by the currently selected Ad Account.",
      ["ads[0].creative.image"],
      400,
    );
  }

  const videoLookupField = providerDraft.fields.find((field) => field.path === "ads[0].creative.video");
  const videoValue = typeof creativeDraft.video === "string" ? creativeDraft.video.trim() : "";
  const selectedVideoOption = videoLookupField?.options?.find((option) => option.value === videoValue);
  let videoThumbnailUrl: string | undefined;
  if (String(creativeDraft.format ?? "").trim().toUpperCase() === "SINGLE_VIDEO") {
    if (!videoValue || !/^\d+$/.test(videoValue) || !selectedVideoOption) {
      throw new ProviderDraftHandoffError(
        "Select a processed Meta video returned by the currently selected Ad Account.",
        ["ads[0].creative.video"],
        400,
      );
    }
    const thumbnailValue = selectedVideoOption.metadata?.thumbnailUrl?.trim() ?? "";
    try {
      const thumbnail = new URL(thumbnailValue);
      if (thumbnail.protocol !== "https:") throw new Error("HTTPS is required.");
      videoThumbnailUrl = thumbnail.toString();
    } catch {
      throw new ProviderDraftHandoffError(
        "The selected Meta video has no verified HTTPS thumbnail. Refresh the account video list or upload a video and wait for Meta processing to finish.",
        ["ads[0].creative.video"],
        409,
      );
    }
  } else if (videoValue) {
    throw new ProviderDraftHandoffError(
      "A Meta video asset can only be attached to a Single Video creative.",
      ["ads[0].creative.video"],
      400,
    );
  }

  const creative: Record<string, unknown> = {
    ...(typeof creativeDraft.name === "string" ? { name: creativeDraft.name } : {}),
    ...(typeof identity.pageId === "string" ? { pageId: identity.pageId } : {}),
    ...(typeof identity.instagramActorId === "string" ? { instagramActorId: identity.instagramActorId } : {}),
    ...(typeof creativeDraft.format === "string" ? { format: creativeDraft.format } : {}),
    ...(destinationType ? { destinationType } : {}),
    ...(typeof destination.instantFormId === "string" ? { instantFormId: destination.instantFormId } : {}),
    ...(typeof creativeDraft.primaryText === "string" ? { primaryText: creativeDraft.primaryText } : {}),
    ...(typeof creativeDraft.headline === "string" ? { headline: creativeDraft.headline } : {}),
    ...(typeof creativeDraft.description === "string" ? { description: creativeDraft.description } : {}),
    ...(typeof creativeDraft.callToAction === "string" ? { callToAction: creativeDraft.callToAction } : {}),
    ...(typeof destination.url === "string" ? { destinationUrl: destination.url } : {}),
    ...(isHttpsImageUrl ? { imageUrl: imageValue } : {}),
    ...(isSelectedMetaAccountImage ? { imageHash: imageValue } : {}),
    ...(videoValue ? { videoId: videoValue, videoThumbnailUrl } : {}),
  };

  configuration.campaign = campaign;
  configuration.adSet = adSet;
  configuration.creative = creative;
  configuration.ad = { ...(typeof ad.name === "string" ? { name: ad.name } : {}) };
  delete configuration.adSets;
  delete configuration.ads;
  return configuration;
}

function buildConfiguration(providerDraft: ProviderCampaignDraft): Record<string, unknown> {
  if (providerDraft.readiness.state !== "READY_FOR_PROVIDER_PREFLIGHT" ||
      !providerDraft.readiness.canRunProviderValidation) {
    throw new ProviderDraftHandoffError(
      `${providerDraft.provider} is not ready for provider validation.`,
      providerDraft.readiness.blockingFieldPaths,
    );
  }

  const configuration: Record<string, unknown> = {};
  const blocking: string[] = [];
  for (const field of providerDraft.fields) {
    if (field.requirement === "UNSUPPORTED" || field.state === "NOT_APPLICABLE") continue;
    if (field.blocking || field.state === "INVALID" ||
        (field.required && (field.value === null || (Array.isArray(field.value) && field.value.length === 0))) ||
        field.requiresConfirmation) {
      blocking.push(field.path);
      continue;
    }
    if (field.value === null || field.value === undefined) continue;
    if (NON_CONFIGURATION_PATHS.has(field.path) ||
        field.path.startsWith("adSyntra.") ||
        field.path.startsWith("provider.")) continue;
    setPath(configuration, field.path, field.value);
  }

  if (blocking.length) {
    throw new ProviderDraftHandoffError(
      "Resolve required, invalid, or unconfirmed provider draft fields before validation.",
      blocking,
    );
  }
  return providerDraft.provider === "googleAds"
    ? mapGoogleConfiguration(configuration, providerDraft)
    : mapMetaConfiguration(configuration, providerDraft);
}

/**
 * Converts an account-bound, fully reviewed provider draft into the existing
 * shared campaign request contract. This is validation-only by construction:
 * it cannot request a live campaign mutation.
 */
export function buildProviderDraftValidationRequest(input: {
  blueprint: AiCampaignBlueprint;
  providerDrafts: AiProviderCampaignDrafts;
  providers: AiCampaignSetupProvider[];
}): CreateCampaignRequest {
  const selected = [...new Set(input.providers)];
  if (!selected.length) throw new ProviderDraftHandoffError("Select at least one advertising provider.", [], 400);

  const providers: CreateCampaignRequest["providers"] = {};
  for (const provider of selected) {
    const draft = input.providerDrafts.providers[provider] as ProviderCampaignDraft | undefined;
    if (!draft || draft.status === "NOT_SELECTED" || draft.status === "NOT_RECOMMENDED") {
      throw new ProviderDraftHandoffError(`${provider} is not available in this campaign draft.`, [], 409);
    }
    const accountId = String(draft.fields.find((field) => field.path === "campaign.providerAccountId")?.value ?? "").trim();
    if (!accountId) {
      throw new ProviderDraftHandoffError(`Select an authenticated ${provider} account before validation.`, ["campaign.providerAccountId"]);
    }

    const providerObjective = provider === "googleAds"
      ? input.blueprint.providerRecommendations.googleAds.businessObjective
      : input.blueprint.providerRecommendations.metaAds.objective;
    if (!providerObjective || providerObjective === "UNKNOWN" || !draft.campaignType) {
      throw new ProviderDraftHandoffError(`A supported objective and campaign type are required for ${provider}.`);
    }

    providers[provider] = {
      accountId,
      providerObjective,
      providerCampaignType: draft.campaignType,
      requestedProviderApiTarget: draft.apiVersion,
      configuration: buildConfiguration(draft),
    };
  }

  const profile = input.blueprint.businessProfile;
  const websiteUrl = profile.websiteUrl;
  return {
    name: input.blueprint.campaignDefaults.campaignName || `${profile.businessName} campaign`,
    businessName: profile.businessName,
    websiteUrl,
    description: input.blueprint.strategy.summary || null,
    objective: input.blueprint.strategy.primaryGoal,
    platforms: selected,
    providers,
    execution: { validateOnly: true, confirm: false },
  };
}
