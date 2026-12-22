export type AiCampaignCreativePlatform = "googleAds" | "metaAds";
export type AiCampaignCreativeStatus = "DRAFT" | "APPROVED";

export interface AiCampaignCreativeDraft {
  id: string;
  headline: string;
  primaryText: string;
  description: string;
  callToAction: string;
  imageAssetId: string;
  imageContentUrl: string;
  imageMimeType: string;
  imageWidth: number;
  imageHeight: number;
  imageAspectRatio: string;
  campaignImageAssets?: Array<{
    assetId: string;
    imageContentUrl: string;
    imageMimeType: string;
    imageWidth: number;
    imageHeight: number;
    imageAspectRatio: string;
    platform: AiCampaignCreativePlatform;
    capabilityId: string;
    requirementId: string;
    role: string;
    assetIndex: number;
    targetId?: string;
  }>;
  assetGenerationWarnings?: string[];
  googleImageAssets?: Array<{
    assetId: string;
    imageContentUrl: string;
    imageMimeType: string;
    imageWidth: number;
    imageHeight: number;
    imageAspectRatio: string;
    role: "LANDSCAPE" | "SQUARE";
  }>;
  platforms: AiCampaignCreativePlatform[];
  previewPlatform: AiCampaignCreativePlatform;
  campaignType: string;
  campaignObjective?: string | null;
  googlePack?: {
    campaignType?: string;
    subFormat?: string;
    formatLabel?: string;
    headlines?: string[];
    longHeadlines?: string[];
    descriptions?: string[];
    finalUrl?: string;
    validationWarnings?: string[];
  } | null;
  metaPack?: {
    format?: "SINGLE_IMAGE" | "SINGLE_VIDEO" | "CAROUSEL";
    carouselCards?: Array<{
      id?: string;
      headline: string;
      description?: string;
      imageUrl?: string;
      destinationUrl?: string;
    }>;
    primaryTexts?: string[];
    headlines?: string[];
    descriptions?: string[];
    callToAction?: string;
    callToActionType?: string;
    destinationUrl?: string;
    validationWarnings?: string[];
  } | null;
  prompt: string;
  model: string;
  imageProvider: string;
  generatedAt: string;
  status: AiCampaignCreativeStatus;
  approvedAt: string | null;
}

export interface AiCampaignCreativeGeneration {
  status: "GENERATING" | "FAILED" | "SUCCEEDED";
  requestId: string;
  startedAt: string;
  completedAt?: string | null;
  lastError?: string | null;
}

export interface AiCreativeApiResponse {
  success?: boolean;
  message?: string;
  draft?: unknown;
  creative?: AiCampaignCreativeDraft;
}
