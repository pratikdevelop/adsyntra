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
  platforms: AiCampaignCreativePlatform[];
  previewPlatform: AiCampaignCreativePlatform;
  campaignType: string;
  campaignObjective?: string | null;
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
