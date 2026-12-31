import { Typography } from "@mui/material";

export type CampaignFieldKey =
  | "platforms"
  | "googleAccountId"
  | "metaAccountId"
  | "campaignName"
  | "businessName"
  | "objective"
  | "websiteUrl"
  | "metaPageId"
  | "googleDailyBudget"
  | "googleCampaignTotalBudget"
  | "googleDateRange"
  | "googleBiddingMode"
  | "googlePortfolioStrategyResourceName"
  | "googleEuPoliticalStatus"
  | "googleCustomConversionGoalResourceName"
  | "googleLocationTargets"
  | "googleLanguageTargets"
  | "googleAdGroupUserLists"
  | "googleAudienceSignals"
  | "googleCampaignType"
  | "googleMerchantCenterId"
  | "googleDemandGenChannels"
  | "googleHotelCenterId"
  | "googleHotelBidCeiling"
  | "googleHotelAdGroupName"
  | "googleHotelTargetCountry"
  | "googleHotelLanguage"
  | "googleHotelPropertyIds"
  | "googleAppIdentity"
  | "googleAppStore"
  | "googleAppEngagementAudienceResource"
  | "googleAppSelectiveConversionActions"
  | "googleAppTargetCost"
  | "googleAppTargetRoas"
  | "googlePerformanceGoal"
  | "googleImpressionSharePercent"
  | "googleImpressionShareMaxCpc"
  | "googleTargetCpa"
  | "googleTargetRoas"
  | "metaDailyBudget"
  | "metaLifetimeBudget"
  | "metaSchedule"
  | "metaBuyingType"
  | "metaPlacementPositions"
  | "metaOptimizationGoal"
  | "metaBillingEvent"
  | "metaAgeMin"
  | "metaAgeMax"
  | "metaIncludedLocations"
  | "metaExcludedLocations"
  | "metaCityRadius"
  | "metaExcludedCityRadius"
  | "metaBidStrategy"
  | "metaBidAmount"
  | "metaMinimumRoas"
  | "pmaxAssetGroupName"
  | "googleAdGroupName"
  | "googleKeywordLines"
  | "googleNegativeKeywordLines"
  | "googleDefaultCpcBid"
  | "metaAdSetName"
  | "metaPixelId"
  | "metaConversionEvent"
  | "metaCustomConversionId"
  | "googleSearchFinalUrl"
  | "googleSearchHeadlines"
  | "googleSearchDescriptions"
  | "pmaxFinalUrl"
  | "pmaxHeadlines"
  | "pmaxLongHeadlines"
  | "pmaxDescriptions"
  | "pmaxBusinessName"
  | "pmaxLogoAssets"
  | "pmaxLandscapeAssets"
  | "pmaxSquareAssets"
  | "pmaxAssetSlots"
  | "pmaxYoutubeVideoIds"
  | "googleDisplayFinalUrl"
  | "googleDisplayHeadlines"
  | "googleDisplayLongHeadline"
  | "googleDisplayDescriptions"
  | "googleDisplayBusinessName"
  | "googleDisplayImages"
  | "googleDemandGenFinalUrl"
  | "googleDemandGenLogoResources"
  | "googleDemandGenAssets"
  | "googleDemandGenFormat"
  | "googleDemandGenVideoAssets"
  | "googleDemandGenCarousel"
  | "googleAppHeadlines"
  | "googleAppDescriptions"
  | "metaInstagramActorId"
  | "metaDestinationType"
  | "metaPlacementMode"
  | "metaCallToAction"
  | "metaCatalogEnabled"
  | "metaCatalogId"
  | "metaProductSetId"
  | "metaPrimaryText"
  | "metaAdHeadline"
  | "metaExistingPostId"
  | "metaTemplateConfiguration"
  | "metaCreativeImage"
  | "metaCreativeVideo"
  | "metaCarouselCards"
  | "metaDestinationUrl"
  | "metaInstantFormId"
  | "metaMessagingDestinationId"
  | "metaAppId"
  | "metaAppStoreIdentity";

export type FieldErrors = Partial<Record<CampaignFieldKey, string>>;

export function campaignFieldErrorId(key: CampaignFieldKey): string {
  return `campaign-field-error-${key}`;
}

export function InlineFieldError({
  error,
  fieldKey,
  animationKey = 0,
  shake = false,
}: {
  error?: string;
  fieldKey: CampaignFieldKey;
  animationKey?: number;
  shake?: boolean;
}) {
  if (!error) return null;

  return (
    <Typography
      key={`${fieldKey}-${animationKey}`}
      id={campaignFieldErrorId(fieldKey)}
      component="span"
      role="alert"
      aria-live="polite"
      aria-atomic="true"
      sx={{
        display: "block",
        mt: 0.5,
        mb: 0,
        color: "error.main",
        fontSize: "0.75rem",
        lineHeight: 1.45,
        animation: shake
          ? "fadeSlideDown 180ms ease-out, shake 320ms ease-in-out"
          : "fadeSlideDown 180ms ease-out",
        "@keyframes fadeSlideDown": {
          from: { opacity: 0, transform: "translateY(-5px)" },
          to: { opacity: 1, transform: "translateY(0)" },
        },
        "@keyframes shake": {
          "0%, 100%": { transform: "translateX(0)" },
          "20%, 60%": { transform: "translateX(-3px)" },
          "40%, 80%": { transform: "translateX(3px)" },
        },
        "@media (prefers-reduced-motion: reduce)": {
          animation: "none",
        },
      }}
    >
      {error}
    </Typography>
  );
}

export function campaignFieldInputProps(
  fieldKey: CampaignFieldKey,
  error?: string,
  animationKey = 0,
  shake = false,
  existingInputProps: Record<string, any> = {},
  renderHelperText = true,
) {
  const existingDescription = existingInputProps["aria-describedby"];
  const describedBy = [
    typeof existingDescription === "string" ? existingDescription : "",
    error ? campaignFieldErrorId(fieldKey) : "",
  ].filter(Boolean).join(" ");

  return {
    error: Boolean(error),
    helperText: error && renderHelperText ? (
      <InlineFieldError
        fieldKey={fieldKey}
        error={error}
        animationKey={animationKey}
        shake={shake}
      />
    ) : undefined,
    inputProps: {
      ...existingInputProps,
      "aria-invalid": Boolean(error),
      "aria-describedby": describedBy || undefined,
      "data-campaign-field-key": fieldKey,
    },
    "data-campaign-field-key": fieldKey,
  };
}
export function campaignFieldAriaProps(
  fieldKey: CampaignFieldKey,
  error?: string,
) {
  return {
    "aria-invalid": Boolean(error),
    "aria-describedby": error ? campaignFieldErrorId(fieldKey) : undefined,
    "data-campaign-field-key": fieldKey,
  };
}
