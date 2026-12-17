import type { AiCampaignBlueprint } from "./ai-campaign-setup.types.js";

export interface AiCampaignContextHypothesis {
  fieldPath: string;
  summary: string;
  evidenceIds: string[];
  confidence: number | null;
  requiresAdvertiserConfirmation: true;
}

/**
 * Converts model-produced strategy candidates into explicitly unverified
 * review items. This must only be called after blueprint evidence validation.
 */
export function buildAiCampaignContextHypotheses(
  blueprint: AiCampaignBlueprint,
): AiCampaignContextHypothesis[] {
  return [
    ...blueprint.strategy.audiences.map((audience, index) => ({
      fieldPath: `strategy.audiences[${index}]`,
      summary: `${audience.name}: ${audience.description}`,
      evidenceIds: audience.evidenceIds,
      confidence: audience.confidence,
      requiresAdvertiserConfirmation: true as const,
    })),
    ...blueprint.strategy.recommendedChannels.map((channel, index) => ({
      fieldPath: `strategy.recommendedChannels[${index}]`,
      summary: `${channel.provider}: ${channel.rationale}`,
      evidenceIds: channel.evidenceIds,
      confidence: null,
      requiresAdvertiserConfirmation: true as const,
    })),
    ...(["googleAds", "metaAds"] as const).map((provider) => ({
      fieldPath: `providerRecommendations.${provider}`,
      summary: blueprint.providerRecommendations[provider].rationale,
      evidenceIds: blueprint.providerRecommendations[provider].evidenceIds,
      confidence: null,
      requiresAdvertiserConfirmation: true as const,
    })),
    ...(blueprint.targeting.geoStatus === "SUGGESTED_REQUIRES_CONFIRMATION" ? [{
      fieldPath: "targeting.includedLocations",
      summary: blueprint.targeting.includedLocations.map((location) => location.name).join(", "),
      evidenceIds: blueprint.targeting.includedLocations.flatMap((location) => location.evidenceIds),
      confidence: null,
      requiresAdvertiserConfirmation: true as const,
    }] : []),
  ];
}
