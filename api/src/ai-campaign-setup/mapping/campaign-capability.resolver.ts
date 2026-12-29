import {
  CAMPAIGN_CAPABILITY_REGISTRY_VERSION,
  getCampaignCapabilityRegistry,
} from "../../campaign-capabilities/campaign-capability.registry.js";
import { isGoogleOptimizationIntentCompatible, mapPrimaryGoalToGoogleObjective, mapPrimaryGoalToMetaObjective } from "./business-objective.mapping.js";
import type {
  CampaignCapabilityDefinition,
  CampaignProvider,
  CapabilityOption,
} from "../../campaign-capabilities/campaign-capability.types.js";
import type {
  AiCampaignBlueprint,
  AiCampaignCapabilityResolution,
  AiCampaignSetupIntake,
  AiCampaignSetupProvider,
  CampaignCapabilityResolutionStatus,
  ResolvedProviderCampaignCapability,
} from "../ai-campaign-setup.types.js";

function toOptionList(options: CapabilityOption[] | undefined): Array<{ value: string; label: string }> {
  return (options ?? []).map(({ value, label }) => ({ value, label }));
}

function selectedProvidersFor(intake: AiCampaignSetupIntake): Set<AiCampaignSetupProvider> {
  return new Set(intake.selectedProviders ?? ["googleAds", "metaAds"]);
}

function findGoogleCapability(
  campaignType: string,
  capabilities: CampaignCapabilityDefinition[],
): CampaignCapabilityDefinition | undefined {
  const normalized = campaignType.trim().toUpperCase();
  return capabilities.find((capability) => capability.builderCampaignType.toUpperCase() === normalized);
}

function resolveGoogle(
  blueprint: AiCampaignBlueprint,
  intake: AiCampaignSetupIntake,
  apiVersion: string,
): ResolvedProviderCampaignCapability {
  const provider: CampaignProvider = "googleAds";
  const recommendation = blueprint.providerRecommendations.googleAds;
  const capabilities = getCampaignCapabilityRegistry().providers.find((item) => item.provider === provider)?.campaignTypes ?? [];
  const empty = (status: CampaignCapabilityResolutionStatus, reasons: string[]): ResolvedProviderCampaignCapability => ({
    provider,
    status,
    registryVersion: CAMPAIGN_CAPABILITY_REGISTRY_VERSION,
    apiVersion,
    capabilityId: null,
    label: null,
    builderCampaignType: null,
    providerCampaignType: null,
    selectedObjective: null,
    selectedOptimizationIntent: null,
    allowedObjectives: [],
    allowedOptimizationOptions: [],
    allowedBiddingStrategies: [],
    createOperationStatus: null,
    reasons,
  });

  if (!selectedProvidersFor(intake).has(provider)) return empty("NOT_SELECTED", ["Google Ads was not selected for this setup."]);
  if (blueprint.strategy.primaryGoal === "UNKNOWN") {
    return empty("NEEDS_USER_INPUT", ["Confirm a business objective before mapping this draft to a Google Ads campaign type or optimization intent."]);
  }
  if (!recommendation.recommended || ["UNKNOWN", "NOT_RECOMMENDED"].includes(recommendation.campaignType)) {
    return empty("NOT_RECOMMENDED", [recommendation.rationale || "The blueprint does not recommend Google Ads for this business."]);
  }

  const capability = findGoogleCapability(recommendation.campaignType, capabilities);
  if (!capability) return empty("UNSUPPORTED", [`Campaign type '${recommendation.campaignType}' is not present in the current Google Ads capability registry.`]);
  if (recommendation.campaignType === "APP") {
    return empty("UNSUPPORTED", [
      "Google App campaigns are not recommended by AI until subtype-specific App ad validation has completed live-account QA.",
    ]);
  }
  if (recommendation.campaignType === "SHOPPING") {
    return empty("UNSUPPORTED", [
      "Google Shopping is not available for campaign creation. First link a Merchant Center account to the selected Google Ads customer, verify and claim the Merchant Center homepage, and configure a primary product data source with the Shopping ads destination enabled. Then rerun the read-only Shopping readiness check; campaign creation remains unavailable until its separate workflow is implemented.",
    ]);
  }

  const reasons: string[] = [];
  const expectedBusinessObjective = mapPrimaryGoalToGoogleObjective(blueprint.strategy.primaryGoal);
  const allowedObjectives = toOptionList(capability.options?.businessObjectives);
  const allowedOptimizationOptions = toOptionList(capability.options?.performanceGoals);
  const allowedBiddingStrategies = toOptionList(capability.options?.biddingStrategies);
  const objectiveSupported = Boolean(capability.options?.businessObjectives?.some((option) => option.value === expectedBusinessObjective));
  const optimizationIntentAvailable = allowedOptimizationOptions.some((option) => option.value === recommendation.optimizationIntent);
  const optimizationGoalMatchesBusinessObjective = isGoogleOptimizationIntentCompatible(blueprint.strategy.primaryGoal, recommendation.optimizationIntent);
  const optimizationSupported = optimizationIntentAvailable && optimizationGoalMatchesBusinessObjective;
  if (recommendation.businessObjective !== expectedBusinessObjective) {
    reasons.push(`Shared business goal ${blueprint.strategy.primaryGoal} maps to Google Ads objective ${expectedBusinessObjective}; the separate AI candidate ${recommendation.businessObjective} was not used.`);
  }
  if (!objectiveSupported) reasons.push(`Shared business goal ${blueprint.strategy.primaryGoal} maps to ${expectedBusinessObjective}, which is not listed for ${capability.label}.`);
  if (!optimizationSupported) reasons.push(!optimizationGoalMatchesBusinessObjective
    ? `Google optimization intent '${recommendation.optimizationIntent}' conflicts with the shared business goal ${blueprint.strategy.primaryGoal}; choose a compatible goal for ${capability.label} during review.`
    : recommendation.optimizationIntent === "UNKNOWN"
      ? `The AI did not identify a supported optimization intent for ${capability.label}; choose one of the registry options during review.`
      : `Optimization intent '${recommendation.optimizationIntent}' is not an exact option for ${capability.label}; choose from the registry options during review.`);
  if (capability.operations.create.status !== "IMPLEMENTED_IN_SOURCE") reasons.push(capability.operations.create.summary);

  let status: CampaignCapabilityResolutionStatus = "READY";
  if (!objectiveSupported) status = "UNSUPPORTED";
  else if (!optimizationSupported) status = "NEEDS_USER_INPUT";
  else if (capability.operations.create.status === "NOT_IMPLEMENTED" || capability.operations.create.status === "BLOCKED_EXTERNAL" || capability.operations.create.status === "READ_ONLY") status = "UNSUPPORTED";
  else if (capability.operations.create.status !== "IMPLEMENTED_IN_SOURCE") status = "PARTIAL";

  return {
    provider,
    status,
    registryVersion: CAMPAIGN_CAPABILITY_REGISTRY_VERSION,
    apiVersion,
    capabilityId: capability.id,
    label: capability.label,
    builderCampaignType: capability.builderCampaignType,
    providerCampaignType: capability.providerCampaignType,
    selectedObjective: objectiveSupported ? expectedBusinessObjective : null,
    selectedOptimizationIntent: optimizationSupported ? recommendation.optimizationIntent : null,
    allowedObjectives,
    allowedOptimizationOptions,
    allowedBiddingStrategies,
    createOperationStatus: capability.operations.create.status,
    reasons,
  };
}

function recommendMetaOptimizationGoal(input: {
  objective: string;
  destination: string | null;
  modelIntent: string;
  allowed: string[];
}): string | null {
  const { objective, destination, modelIntent, allowed } = input;
  if (allowed.includes(modelIntent)) return modelIntent;
  const preferred = objective === "OUTCOME_SALES"
    ? modelIntent === "VALUE" || modelIntent === "CONVERSION_VALUE"
      ? ["VALUE", "OFFSITE_CONVERSIONS"] : ["OFFSITE_CONVERSIONS", "VALUE"]
    : objective === "OUTCOME_LEADS"
      ? destination === "INSTANT_FORM" ? ["LEAD_GENERATION", "OFFSITE_CONVERSIONS"] : ["OFFSITE_CONVERSIONS", "LEAD_GENERATION"]
      : objective === "OUTCOME_TRAFFIC"
        ? modelIntent === "LANDING_PAGE_VIEWS" ? ["LANDING_PAGE_VIEWS", "LINK_CLICKS"] : ["LINK_CLICKS", "LANDING_PAGE_VIEWS"]
        : objective === "OUTCOME_AWARENESS"
          ? modelIntent === "IMPRESSIONS" ? ["IMPRESSIONS", "REACH"] : ["REACH", "IMPRESSIONS"]
          : objective === "OUTCOME_ENGAGEMENT"
            ? destination === "MESSAGING" ? ["CONVERSATIONS", "POST_ENGAGEMENT"] : ["POST_ENGAGEMENT", "CONVERSATIONS", "PAGE_LIKES"]
            : objective === "OUTCOME_APP_PROMOTION" ? ["APP_INSTALLS", "OFFSITE_CONVERSIONS"] : [];
  return preferred.find((value) => allowed.includes(value)) ?? null;
}

function resolveMeta(
  blueprint: AiCampaignBlueprint,
  intake: AiCampaignSetupIntake,
  apiVersion: string,
): ResolvedProviderCampaignCapability {
  const provider: CampaignProvider = "metaAds";
  const recommendation = blueprint.providerRecommendations.metaAds;
  const capabilities = getCampaignCapabilityRegistry().providers.find((item) => item.provider === provider)?.campaignTypes ?? [];
  const empty = (status: CampaignCapabilityResolutionStatus, reasons: string[]): ResolvedProviderCampaignCapability => ({
    provider,
    status,
    registryVersion: CAMPAIGN_CAPABILITY_REGISTRY_VERSION,
    apiVersion,
    capabilityId: null,
    label: null,
    builderCampaignType: null,
    providerCampaignType: null,
    selectedObjective: null,
    selectedOptimizationIntent: null,
    allowedObjectives: [],
    allowedOptimizationOptions: [],
    allowedBiddingStrategies: [],
    createOperationStatus: null,
    reasons,
  });

  if (!selectedProvidersFor(intake).has(provider)) return empty("NOT_SELECTED", ["Meta Ads was not selected for this setup."]);
  if (blueprint.strategy.primaryGoal === "UNKNOWN") {
    return empty("NEEDS_USER_INPUT", ["Confirm a business objective before mapping this draft to a Meta campaign objective or conversion focus."]);
  }
  if (!recommendation.recommended || ["UNKNOWN", "NOT_RECOMMENDED"].includes(recommendation.objective)) {
    return empty("NOT_RECOMMENDED", [recommendation.rationale || "The blueprint does not recommend Meta Ads for this business."]);
  }

  const capability = capabilities.find((item) => item.builderCampaignType === "CAMPAIGN");
  if (!capability) return empty("UNSUPPORTED", ["The Meta Campaign capability is missing from the current registry."]);

  const expectedMetaObjective = mapPrimaryGoalToMetaObjective(blueprint.strategy.primaryGoal);
  const allowedObjectives = toOptionList(capability.options?.providerObjectives);
  const allowedOptimizationOptions = toOptionList(capability.options?.optimizationGoalsByObjective?.[expectedMetaObjective]);
  const allowedBiddingStrategies = toOptionList(capability.options?.biddingStrategies);
  const objectiveSupported = allowedObjectives.some((option) => option.value === expectedMetaObjective);
  const selectedOptimizationIntent = recommendMetaOptimizationGoal({
    objective: expectedMetaObjective,
    destination: recommendation.destination,
    modelIntent: recommendation.optimizationIntent,
    allowed: allowedOptimizationOptions.map((option) => option.value),
  });
  const optimizationSupported = Boolean(selectedOptimizationIntent);
  const reasons: string[] = [];
  if (recommendation.objective !== expectedMetaObjective) {
    reasons.push(`Shared business goal ${blueprint.strategy.primaryGoal} maps to Meta objective ${expectedMetaObjective}; the separate AI candidate ${recommendation.objective} was not used.`);
  }
  if (!objectiveSupported) reasons.push(`Shared business goal ${blueprint.strategy.primaryGoal} maps to ${expectedMetaObjective}, which is not listed in the current Meta capability registry.`);
  if (!optimizationSupported) reasons.push(recommendation.optimizationIntent === "UNKNOWN"
    ? `The AI did not identify a compatible v${apiVersion} optimization goal for ${expectedMetaObjective}; no safe registry default was available.`
    : `No compatible v${apiVersion} optimization goal could be resolved from intent '${recommendation.optimizationIntent}' for ${expectedMetaObjective} and destination ${recommendation.destination}.`);
  else if (selectedOptimizationIntent !== recommendation.optimizationIntent) {
    reasons.push(`AI intent '${recommendation.optimizationIntent}' was mapped to provider-supported Meta conversion focus '${selectedOptimizationIntent}' for ${expectedMetaObjective} / ${recommendation.destination}.`);
  }
  if (capability.operations.create.status !== "IMPLEMENTED_IN_SOURCE") reasons.push(capability.operations.create.summary);

  let status: CampaignCapabilityResolutionStatus = "READY";
  if (!objectiveSupported) status = "UNSUPPORTED";
  else if (!optimizationSupported) status = "NEEDS_USER_INPUT";
  else if (capability.operations.create.status === "NOT_IMPLEMENTED" || capability.operations.create.status === "BLOCKED_EXTERNAL" || capability.operations.create.status === "READ_ONLY") status = "UNSUPPORTED";
  else if (capability.operations.create.status !== "IMPLEMENTED_IN_SOURCE") status = "PARTIAL";

  return {
    provider,
    status,
    registryVersion: CAMPAIGN_CAPABILITY_REGISTRY_VERSION,
    apiVersion,
    capabilityId: capability.id,
    label: capability.label,
    builderCampaignType: capability.builderCampaignType,
    providerCampaignType: capability.providerCampaignType,
    selectedObjective: objectiveSupported ? expectedMetaObjective : null,
    selectedOptimizationIntent: objectiveSupported ? selectedOptimizationIntent : null,
    allowedObjectives,
    allowedOptimizationOptions,
    allowedBiddingStrategies,
    createOperationStatus: capability.operations.create.status,
    reasons,
  };
}

/**
 * Resolve only against AdSyntra's current, versioned registry. This does not
 * perform account-specific eligibility checks or create provider resources.
 */
export function resolveBlueprintCampaignCapabilities(
  blueprint: AiCampaignBlueprint,
  intake: AiCampaignSetupIntake,
): AiCampaignCapabilityResolution {
  const registry = getCampaignCapabilityRegistry();
  const googleApiVersion = registry.apiVersions.googleAds;
  const metaApiVersion = registry.apiVersions.metaAds;
  return {
    registryVersion: registry.registryVersion,
    apiVersions: registry.apiVersions,
    providers: {
      googleAds: resolveGoogle(blueprint, intake, googleApiVersion),
      metaAds: resolveMeta(blueprint, intake, metaApiVersion),
    },
  };
}
