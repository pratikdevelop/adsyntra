import type { OnboardingAiCampaignDraftRetry } from "../services/onboarding/onboarding-run.types.js";
import type { GeneratedOnboardingAiCampaignDraft } from "./blueprint-generation.service.js";
import type { AiCampaignBlueprint, AiCampaignSetupProvider } from "./ai-campaign-setup.types.js";
import {
  applyProviderDraftRecommendations,
  type AiProviderCampaignDrafts,
  type ProviderCampaignDraft,
} from "./mapping/provider-draft.builder.js";
import { isAiCampaignDraftGenerationLeaseExpired } from "./ai-campaign-draft-generation.js";

export type AiCampaignDraftRetryDecision =
  | "START"
  | "IN_PROGRESS"
  | "REPLAY_SUCCESS"
  | "ALREADY_USED"
  | "PREVIOUSLY_FAILED";

export function decideAiCampaignDraftRetry(
  retry: OnboardingAiCampaignDraftRetry | null | undefined,
  requestId: string,
  now: Date = new Date(),
): AiCampaignDraftRetryDecision {
  if (!retry) return "START";
  if (retry.status === "SUCCEEDED") {
    return retry.requestId === requestId ? "REPLAY_SUCCESS" : "ALREADY_USED";
  }
  if (retry.status === "GENERATING" && !isAiCampaignDraftGenerationLeaseExpired(retry, now)) {
    return "IN_PROGRESS";
  }
  if (retry.status === "FAILED" && retry.requestId === requestId) {
    return "PREVIOUSLY_FAILED";
  }
  return "START";
}

export function applyBlueprintSectionToProviderDraft(
  provider: AiCampaignSetupProvider,
  draft: ProviderCampaignDraft,
  blueprint: AiCampaignBlueprint,
  section: "targeting" | "messaging",
): ProviderCampaignDraft {
  const defaults: Record<string, string | number | boolean | string[] | null> = {};
  const hasField = (path: string) => draft.fields.some((item) => item.path === path);

  if (section === "targeting") {
    if (provider === "googleAds") {
      const locationProposals = [
        ...blueprint.targeting.includedLocations.map((item) => item.name),
        ...blueprint.targeting.excludedLocations.map((item) => "Exclude: " + item.name),
      ];
      const keywordThemes = blueprint.targeting.keywordThemes.length
        ? blueprint.targeting.keywordThemes
        : blueprint.strategy.keywordThemes;
      if (hasField("campaign.targeting.locations")) defaults["campaign.targeting.locations"] = locationProposals;
      if (hasField("keywords.themes")) defaults["keywords.themes"] = keywordThemes;
      if (hasField("keywords.negativeThemes")) defaults["keywords.negativeThemes"] = blueprint.strategy.negativeKeywordThemes;
      if (hasField("adGroup.audienceThemes")) defaults["adGroup.audienceThemes"] = blueprint.targeting.audienceThemes.length
        ? blueprint.targeting.audienceThemes
        : blueprint.strategy.audiences.map((item) => item.name);
      if (hasField("assetGroups[0].searchThemes")) defaults["assetGroups[0].searchThemes"] = keywordThemes;
    } else {
      if (hasField("adSets[0].targeting.includedGeoLocations")) {
        defaults["adSets[0].targeting.includedGeoLocations"] = blueprint.targeting.includedLocations.map((item) => item.name);
      }
      if (hasField("adSets[0].targeting.excludedGeoLocations")) {
        defaults["adSets[0].targeting.excludedGeoLocations"] = blueprint.targeting.excludedLocations.map((item) => item.name);
      }
      if (hasField("adSets[0].targeting.audienceThemes")) {
        defaults["adSets[0].targeting.audienceThemes"] = blueprint.targeting.audienceThemes.length
          ? blueprint.targeting.audienceThemes
          : blueprint.strategy.audiences.map((item) => item.name);
      }
    }
  } else {
    const firstLongHeadline = (
      blueprint.businessProfile.valueProposition ||
      blueprint.messaging.angles[0] ||
      blueprint.messaging.valuePropositions[0] ||
      ""
    ).trim().slice(0, 90);
    if (provider === "googleAds") {
      for (const fieldPath of [
        "ad.headlines",
        "adCreativeDraft.headlines",
        "assetGroups[0].headlines",
      ]) {
        if (hasField(fieldPath)) defaults[fieldPath] = blueprint.messaging.headlines;
      }
      for (const fieldPath of [
        "ad.descriptions",
        "adCreativeDraft.descriptions",
        "assetGroups[0].descriptions",
      ]) {
        if (hasField(fieldPath)) defaults[fieldPath] = blueprint.messaging.descriptions;
      }
      if (hasField("adCreativeDraft.headline")) {
        defaults["adCreativeDraft.headline"] = blueprint.messaging.headlines[0] ?? "";
      }
      if (hasField("adCreativeDraft.description")) {
        defaults["adCreativeDraft.description"] = blueprint.messaging.descriptions[0] ?? "";
      }
      if (firstLongHeadline && hasField("adCreativeDraft.longHeadline")) {
        defaults["adCreativeDraft.longHeadline"] = firstLongHeadline;
      }
      if (firstLongHeadline && hasField("assetGroups[0].longHeadlines")) {
        defaults["assetGroups[0].longHeadlines"] = [firstLongHeadline];
      }
    } else {
      if (hasField("ads[0].creative.primaryText")) {
        defaults["ads[0].creative.primaryText"] = blueprint.messaging.primaryTexts[0] ?? "";
      }
      if (hasField("ads[0].creative.headline")) {
        defaults["ads[0].creative.headline"] = blueprint.messaging.headlines[0] ?? "";
      }
      if (hasField("ads[0].creative.description")) {
        defaults["ads[0].creative.description"] = blueprint.messaging.descriptions[0] ?? "";
      }
    }
  }

  return applyProviderDraftRecommendations(draft, defaults);
}

type RetryDraft = {
  blueprint: AiCampaignBlueprint;
  capabilityResolution?: unknown;
  providerDrafts: AiProviderCampaignDrafts;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
};

export function mergeAiCampaignDraftRetry(
  savedDraft: RetryDraft,
  targeting: GeneratedOnboardingAiCampaignDraft,
  messaging: GeneratedOnboardingAiCampaignDraft,
  retriedAt: string,
): RetryDraft {
  const targetingSection = preserveEmptySuggestions(
    savedDraft.blueprint.targeting,
    targeting.blueprint.targeting,
  );
  const messagingSection = preserveEmptySuggestions(
    savedDraft.blueprint.messaging,
    messaging.blueprint.messaging,
  );
  const latestResearch = messaging.blueprint.research;
  const sourcesById = new Map(
    [
      ...savedDraft.blueprint.research.sources,
      ...targeting.blueprint.research.sources,
      ...messaging.blueprint.research.sources,
    ].map((source) => [source.id, source] as const),
  );
  const blueprint: AiCampaignBlueprint = {
    ...savedDraft.blueprint,
    targeting: targetingSection,
    messaging: messagingSection,
    research: {
      ...latestResearch,
      sources: [...sourcesById.values()],
    },
  };
  const providers = { ...savedDraft.providerDrafts.providers };
  for (const provider of ["googleAds", "metaAds"] as const) {
    const providerDraft = providers[provider];
    if (!providerDraft ||
        providerDraft.status === "NOT_SELECTED" ||
        providerDraft.status === "NOT_RECOMMENDED" ||
        providerDraft.status === "BLOCKED") continue;
    providers[provider] = applyBlueprintSectionToProviderDraft(
      provider,
      applyBlueprintSectionToProviderDraft(provider, providerDraft, blueprint, "targeting"),
      blueprint,
      "messaging",
    );
  }

  function preserveEmptySuggestions<T extends object>(saved: T, proposed: T): T {
    const merged = Object.assign({}, proposed);
    for (const [key, value] of Object.entries(proposed)) {
      const previous = Reflect.get(saved, key) as unknown;
      if (Array.isArray(value) && value.length === 0 && Array.isArray(previous) && previous.length > 0) {
        Object.assign(merged, { [key]: previous });
      } else if (typeof value === "string" && !value.trim() && typeof previous === "string" && previous.trim()) {
        Object.assign(merged, { [key]: previous });
      } else if (value === null && previous !== null && previous !== undefined) {
        Object.assign(merged, { [key]: previous });
      }
    }
    return merged;
  }

  const priorSnapshots = savedDraft.metadata?.sectionContextSnapshots;
  const snapshots = priorSnapshots && typeof priorSnapshots === "object" && !Array.isArray(priorSnapshots)
    ? priorSnapshots as Record<string, unknown>
    : {};

  return {
    ...savedDraft,
    blueprint,
    providerDrafts: {
      ...savedDraft.providerDrafts,
      generatedAt: retriedAt,
      providers,
    },
    metadata: {
      ...(savedDraft.metadata ?? {}),
      generatedAt: retriedAt,
      suggestionRetryAt: retriedAt,
      sectionContextSnapshots: {
        ...snapshots,
        ...(targeting.metadata.refinementContext
          ? { targeting: targeting.metadata.refinementContext }
          : {}),
        ...(messaging.metadata.refinementContext
          ? { messaging: messaging.metadata.refinementContext }
          : {}),
      },
    },
  };
}
