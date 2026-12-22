import {
  findCampaignCapabilityByProviderType,
} from "./campaign-capability.registry.js";
import type {
  CampaignCapabilityDefinition,
  CampaignProvider,
  CapabilityOption,
} from "./campaign-capability.types.js";
import { evaluateMetaCampaignMatrix } from "../metaadsAPI/services/meta-campaign-capability-matrix.js";

export interface CampaignCreateGateResult {
  allowed: boolean;
  capability: CampaignCapabilityDefinition | null;
  reason: string | null;
  warning: string | null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function readString(
  record: Record<string, unknown> | null,
  ...keys: string[]
): string | null {
  if (!record) return null;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function optionContains(
  options: CapabilityOption[] | undefined,
  value: string,
): boolean {
  return Boolean(options?.some((option) =>
    option.value === value &&
    (!option.implementationStatus || option.implementationStatus === "IMPLEMENTED_IN_SOURCE"),
  ));
}

export interface MetaGuardedLiveCreateCandidateInput {
  objective: string | null | undefined;
  optimizationGoal: string | null | undefined;
  destinationType: string | null | undefined;
  creativeFormat: string | null | undefined;
  buyingType?: string | null;
}

/**
 * Shared, fail-closed objective/optimization/destination/format policy for the
 * only Meta Single Image create combinations connected end-to-end in AdSyntra.
 * Draft planning and the provider create gate must use this same function.
 */
export function isMetaGuardedLiveCreateCandidate(
  input: MetaGuardedLiveCreateCandidateInput,
): boolean {
  const buyingType = input.buyingType?.trim().toUpperCase() || "AUCTION";
  const creativeFormat = input.creativeFormat?.trim().toUpperCase() || "";
  if (buyingType !== "AUCTION" || creativeFormat !== "SINGLE_IMAGE") return false;
  return evaluateMetaCampaignMatrix({
  objective: input.objective,
  optimizationGoal: input.optimizationGoal,
  destination: input.destinationType,
  creativeFormat,
  }).allowed;
}

export interface MetaLiveCreationSupportResult {
  allowed: boolean;
  reason: string | null;
  objective: string | null;
  optimizationGoal: string | null;
  destinationType: string | null;
  creativeFormat: string | null;
}

/**
 * Live Meta template launch is deliberately narrower than Meta's full API
 * surface. Only the source-connected, account-validated Single Image flows
 * below are eligible. Other formats/objectives remain validation-only.
 *
 * Accepts both the route's persisted provider configuration and the direct
 * Campaign -> Ad Set -> Creative -> Ad service bundle shape.
 */
export function evaluateMetaLiveCreationSupport(configurationValue: unknown): MetaLiveCreationSupportResult {
  const configuration = asRecord(configurationValue);
  const campaign = asRecord(configuration?.campaign);
  const adSet = asRecord(configuration?.adSet) ?? asRecord(configuration?.ad_set);
  const ad = asRecord(configuration?.ad);
  const creative = asRecord(configuration?.creative) ??
    asRecord(ad?.creativeDraft) ??
    asRecord(ad?.creative_draft);
  const destination = asRecord(creative?.destination);

  const objective = readString(campaign, "objective") ??
    readString(configuration, "providerObjective", "objective");
  const optimizationGoal = readString(adSet, "optimization_goal", "optimizationGoal");
  const destinationType = readString(destination, "type") ??
    readString(creative, "destinationType", "destination_type");
  const creativeFormat = readString(creative, "format", "creativeFormat");
  const buyingType = readString(campaign, "buyingType", "buying_type") ?? "AUCTION";
  const existingPostId = readString(creative, "existingPostId", "existing_post_id");
  const catalogId = readString(
    asRecord(campaign?.promotedObject) ?? asRecord(campaign?.promoted_object),
    "product_catalog_id",
    "productCatalogId",
  );

  const result = (
    allowed: boolean,
    reason: string | null,
  ): MetaLiveCreationSupportResult => ({
    allowed,
    reason,
    objective: objective ?? null,
    optimizationGoal: optimizationGoal ?? null,
    destinationType: destinationType ?? null,
    creativeFormat: creativeFormat?.toUpperCase() ?? null,
  });

  if (!configuration || !campaign || !adSet || !creative) {
    return result(false, "A complete Meta Campaign, Ad Set and Creative configuration is required for live creation.");
  }
  if (creativeFormat?.toUpperCase() !== "SINGLE_IMAGE") {
    return result(false, "Live Meta template creation currently supports Single Image creatives only. Video, Carousel and Catalog formats remain validation/preview-only.");
  }
  if (existingPostId) {
    return result(false, "Template launch must create a new Single Image Ad Creative. Existing Page-post mode is not supported by this launch path.");
  }
  if (buyingType !== "AUCTION") {
    return result(false, "The current live Meta template path supports Auction buying only.");
  }
  if (catalogId) {
    return result(false, "Catalog campaigns must use the separately gated Meta Catalog Dynamic Product Ads workflow.");
  }

  if (!isMetaGuardedLiveCreateCandidate({
    objective,
    optimizationGoal,
    destinationType,
    creativeFormat,
    buyingType,
  })) {
    return result(false, "This Meta objective, optimization goal, destination, creative format or buying type is not enabled for live template launch. Use a supported Auction Single Image Website or Page-owned Instant Form setup.");
  }

  const pageId = readString(creative, "pageId", "page_id");
  if (!pageId || !/^\d+$/.test(pageId)) {
    return result(false, "Select a Facebook Page with advertising access before creating a Meta ad.");
  }

  const destinationUrl = readString(destination, "url", "destinationUrl", "destination_url") ??
    readString(creative, "destinationUrl", "destination_url");
  if (destinationType === "WEBSITE") {
    let isHttps = false;
    try {
      isHttps = typeof destinationUrl === "string" && new URL(destinationUrl).protocol === "https:";
    } catch {
      isHttps = false;
    }
    if (!isHttps) {
      return result(false, "A valid HTTPS Website destination is required for this Meta template.");
    }
  }
  if (destinationType === "INSTANT_FORM") {
    const formId = readString(destination, "instantFormId", "instant_form_id") ??
      readString(creative, "instantFormId", "instant_form_id");
    if (!formId || !/^\d+$/.test(formId)) {
      return result(false, "A Page-owned Meta Instant Form must be selected before live lead creation.");
    }
  }

  return result(true, null);
}

/**
 * Enforce the registry's create-operation status at the API boundary.
 * PARTIAL workflows are blocked by default. Meta has a narrow, explicit
 * configuration-aware exception for the supported Single Image Website and
 * Page-owned Instant Form combinations; all other Meta configurations fail closed.
 */
export function evaluateCampaignCreateGate(
  provider: CampaignProvider,
  providerCampaignType: string,
  validateOnly: boolean,
  configurationValue?: unknown,
): CampaignCreateGateResult {
  const capability = findCampaignCapabilityByProviderType(
    provider,
    providerCampaignType,
  ) ?? null;

  if (!capability) {
    return {
      allowed: false,
      capability: null,
      reason: `Campaign creation is not enabled for ${provider} campaign type "${providerCampaignType}" because it is not registered in the Campaign Capability Registry.`,
      warning: null,
    };
  }

  const createStatus = capability.operations.create.status;
  const detail = capability.operations.create;
  const limitationText = detail.limitations?.length
    ? ` Limitations: ${detail.limitations.join(" ")}`
    : "";

  if (createStatus === "IMPLEMENTED_IN_SOURCE") {
    if (
      provider === "googleAds" &&
      providerCampaignType.trim().toUpperCase() === "DEMAND_GEN" &&
      !validateOnly &&
      process.env.GOOGLE_DEMAND_GEN_LIVE_CREATION_ENABLED?.trim().toLowerCase() !== "true"
    ) {
      return {
        allowed: false,
        capability,
        reason: "Live Google Demand Gen creation is disabled for this server. It remains available for validation-only preflight.",
        warning: null,
      };
    }
    if (
      provider === "googleAds" &&
      providerCampaignType.trim().toUpperCase() === "APP" &&
      !validateOnly &&
      process.env.GOOGLE_APP_LIVE_CREATION_ENABLED?.trim().toLowerCase() !== "true"
    ) {
      return {
        allowed: false,
        capability,
        reason: "Live Google App campaign creation is disabled for this server. It remains available for validation-only preflight.",
        warning: null,
      };
    }
    return { allowed: true, capability, reason: null, warning: null };
  }

  if (createStatus === "PARTIAL") {
    if (validateOnly) {
      return {
        allowed: true,
        capability,
        reason: null,
        warning: `${capability.label} is partially implemented. This request is validation-only; only the explicit Single Image Website/Instant Form subset is currently eligible for live template creation.${limitationText}`,
      };
    }

    if (provider === "metaAds") {
      const configuration = asRecord(configurationValue);
      const ad = asRecord(configuration?.ad);
      const creative = asRecord(configuration?.creative) ??
        asRecord(ad?.creativeDraft) ??
        asRecord(ad?.creative_draft);
      const creativeFormat = (readString(creative, "format", "creativeFormat") ?? "").toUpperCase();
      if (
        creativeFormat === "CATALOG_TEMPLATE" &&
        process.env.META_CATALOG_LIVE_CREATION_ENABLED?.trim().toLowerCase() === "true"
      ) {
        return {
          allowed: true,
          capability,
          reason: null,
          warning: "Meta Catalog Dynamic Product Ads use the separate Catalog/Product Set live-creation gate and retain their own account/resource checks.",
        };
      }

      const support = evaluateMetaLiveCreationSupport(configurationValue);
      if (support.allowed) {
        return {
          allowed: true,
          capability,
          reason: null,
          warning: "Limited Meta live creation is enabled for a new Single Image creative with a supported Website or Page-owned Instant Form destination. Provider account resources are revalidated before each mutation; the created campaign remains PAUSED.",
        };
      }
      return {
        allowed: false,
        capability,
        reason: support.reason ?? `Live creation is not enabled for this Meta configuration.${limitationText}`,
        warning: null,
      };
    }

    return {
      allowed: false,
      capability,
      reason: `Live creation is blocked for ${capability.label} because its registry status is PARTIAL. ${detail.summary}${limitationText} Submit a validation-only request or complete the documented implementation work first.`,
      warning: null,
    };
  }

  return {
    allowed: false,
    capability,
    reason: `Creation is not available for ${capability.label} (${createStatus}). ${detail.summary}${limitationText}`,
    warning: null,
  };
}

/**
 * Validate provider options that are explicitly enumerated in the registry.
 * This guards direct API calls as well as the frontend selectors.
 */
export function getCapabilityConfigurationError(
  provider: CampaignProvider,
  providerCampaignType: string,
  providerObjective: string,
  configurationValue: unknown,
): string | null {
  const capability = findCampaignCapabilityByProviderType(
    provider,
    providerCampaignType,
  );
  if (!capability) return null;

  const configuration = asRecord(configurationValue);
  if (!configuration) return null;

  const campaign = asRecord(configuration.campaign);
  const adSet = asRecord(configuration.adSet);

  if (provider === "googleAds") {
    const performanceGoal = readString(campaign, "performanceGoalPreset", "performance_goal_preset");
    if (
      performanceGoal &&
      capability.options?.performanceGoals &&
      !optionContains(capability.options.performanceGoals, performanceGoal)
    ) {
      return `Google Ads performance goal "${performanceGoal}" is not listed as supported for ${capability.label} in the Campaign Capability Registry.`;
    }

    const biddingStrategy = readString(campaign, "biddingStrategy", "bidding_strategy");
    if (
      biddingStrategy &&
      capability.options?.biddingStrategies &&
      !optionContains(capability.options.biddingStrategies, biddingStrategy)
    ) {
      return `Google Ads bidding strategy "${biddingStrategy}" is not listed as supported for ${capability.label} in the Campaign Capability Registry.`;
    }
    return null;
  }

  const objective = readString(campaign, "objective") ?? providerObjective;
  const objectiveOptions = capability.options?.providerObjectives;
  if (objectiveOptions && !optionContains(objectiveOptions, objective)) {
    return `Meta campaign objective "${objective}" is not listed as supported in the Campaign Capability Registry.`;
  }

  const buyingType = readString(campaign, "buyingType", "buying_type") ?? "AUCTION";
  if (
    capability.options?.buyingTypes &&
    !optionContains(capability.options.buyingTypes, buyingType)
  ) {
    return `Meta buying type "${buyingType}" is not enabled for the current AdSyntra campaign workflow.`;
  }

  const optimizationGoal = readString(adSet, "optimization_goal", "optimizationGoal");
  if (optimizationGoal) {
    const allowedGoals = capability.options?.optimizationGoalsByObjective?.[objective];
    if (allowedGoals && !optionContains(allowedGoals, optimizationGoal)) {
      return `Meta optimization goal "${optimizationGoal}" is not supported for objective "${objective}" according to the Campaign Capability Registry.`;
    }
  }

  const bidStrategy =
    readString(adSet, "bid_strategy", "bidStrategy") ??
    readString(campaign, "bidStrategy", "bid_strategy");
  if (
    bidStrategy &&
    capability.options?.biddingStrategies &&
    !optionContains(capability.options.biddingStrategies, bidStrategy)
  ) {
    return `Meta bid strategy "${bidStrategy}" is not enabled for the current AdSyntra campaign workflow.`;
  }

  return null;
}
