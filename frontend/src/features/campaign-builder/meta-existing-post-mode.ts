export type MetaExistingPostWebsiteSettings = {
  destinationType: "WEBSITE";
  optimizationGoal: "OFFSITE_CONVERSIONS" | "LINK_CLICKS";
  billingEvent: "IMPRESSIONS" | "LINK_CLICKS";
};

export interface MetaExistingPagePostPreview {
  id: string;
  message: string;
  pictureUrl: string | null;
  permalinkUrl: string | null;
  createdTime: string | null;
}

/** Guarded objective/format combinations currently supported for Single Image + Website. */
export function resolveMetaExistingPostWebsiteSettings(
  objective: unknown,
  creativeFormat: unknown,
): MetaExistingPostWebsiteSettings | null {
  const normalizedObjective = typeof objective === "string" ? objective.trim().toUpperCase() : "";
  const normalizedFormat = typeof creativeFormat === "string" ? creativeFormat.trim().toUpperCase() : "";
  if (normalizedFormat !== "SINGLE_IMAGE") return null;

  if (normalizedObjective === "OUTCOME_SALES" || normalizedObjective === "OUTCOME_LEADS") {
    return { destinationType: "WEBSITE", optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS" };
  }
  if (normalizedObjective === "OUTCOME_TRAFFIC") {
    return { destinationType: "WEBSITE", optimizationGoal: "LINK_CLICKS", billingEvent: "LINK_CLICKS" };
  }
  return null;
}

export interface MetaPreviewContentInput {
  primaryText: string;
  headline: string;
  description: string;
  callToAction: string;
  destinationUrl: string;
  imageUrl?: string;
  existingPost?: MetaExistingPagePostPreview | null;
}

export function resolveMetaPreviewContent(input: MetaPreviewContentInput) {
  if (input.existingPost) {
    return {
      isExistingPost: true,
      primaryText: input.existingPost.message,
      headline: "",
      description: "",
      callToAction: "",
      destinationUrl: "",
      imageUrl: input.existingPost.pictureUrl ?? "",
      permalinkUrl: input.existingPost.permalinkUrl ?? "",
      createdTime: input.existingPost.createdTime ?? "",
    };
  }
  return {
    isExistingPost: false,
    primaryText: input.primaryText,
    headline: input.headline,
    description: input.description,
    callToAction: input.callToAction,
    destinationUrl: input.destinationUrl,
    imageUrl: input.imageUrl ?? "",
    permalinkUrl: "",
    createdTime: "",
  };
}
