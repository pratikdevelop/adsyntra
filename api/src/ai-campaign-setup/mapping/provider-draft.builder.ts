import type {
  AiCampaignBlueprint,
  AiCampaignCapabilityResolution,
  AiCampaignSetupProvider,
} from "../ai-campaign-setup.types.js";
import type { BusinessProfile } from "../../models/business-profile.model.js";
import { isMetaGuardedLiveCreateCandidate } from "../../campaign-capabilities/campaign-capability.enforcement.js";
import { META_RESTRICTED_AUDIENCE_CATEGORIES } from "../../metaadsAPI/services/meta-special-ad-category.constants.js";

export const AI_PROVIDER_CAMPAIGN_DRAFT_VERSION = "1.0.0" as const;

export type ProviderDraftStatus =
  | "NOT_SELECTED"
  | "NOT_RECOMMENDED"
  | "BLOCKED"
  | "PREVIEW_ONLY"
  | "NEEDS_ACCOUNT"
  | "CONFIGURING";

export type ProviderDraftRequirement =
  | "AI_PROPOSABLE"
  | "ADVERTISER_REQUIRED"
  | "ACCOUNT_LOOKUP_REQUIRED"
  | "SYSTEM_DERIVED"
  | "UNSUPPORTED";

export type ProviderDraftFieldState =
  | "PROPOSED"
  | "MISSING"
  | "LOOKUP_PENDING"
  | "RESOLVED"
  | "SYSTEM_DERIVED"
  | "INVALID"
  | "CONDITIONAL"
  | "NOT_APPLICABLE"
  | "BLOCKED";

export type ProviderDraftFieldValue = string | number | boolean | string[] | null;

export interface ProviderDraftOption {
  value: string;
  label: string;
  /** Provider-returned media metadata needed to build a complete native creative. */
  metadata?: { thumbnailUrl?: string };
}

export interface ProviderDraftLookupOptions {
  fieldPath: string;
  options: ProviderDraftOption[];
  defaultValue?: ProviderDraftFieldValue;
  autoSelectSingle?: boolean;
  /** Keep AI-derived defaults visibly pending advertiser confirmation. */
  requiresConfirmation?: boolean;
  note?: string;
}

export interface ProviderDraftField {
  path: string;
  label: string;
  resource: "CAMPAIGN" | "AD_GROUP" | "ASSET_GROUP" | "AD_SET" | "AD" | "CREATIVE" | "TARGETING" | "BUDGET" | "MEASUREMENT" | "ASSET";
  requirement: ProviderDraftRequirement;
  state: ProviderDraftFieldState;
  value: ProviderDraftFieldValue;
  required: boolean;
  blocking: boolean;
  requiresConfirmation: boolean;
  editable: boolean;
  source: "AI_BLUEPRINT" | "BUSINESS_PROFILE" | "USER_INPUT" | "PROVIDER_REGISTRY" | "ACCOUNT_LOOKUP" | "SYSTEM_DEFAULT" | "NONE";
  evidenceIds?: string[];
  /** Values returned by an authenticated provider lookup; never model-generated IDs. */
  options?: ProviderDraftOption[];
  constraints?: {
    minItems?: number;
    maxItems?: number;
    minLength?: number;
    maxLength?: number;
    acceptedValues?: string[];
    minValue?: number;
    maxValue?: number;
    note?: string;
  };
  note?: string;
  validationMessages?: string[];
  appliesWhen?: { fieldPath: string; equals: ProviderDraftFieldValue; required?: boolean };
}

export type ProviderDraftReadinessState =
  | "NOT_SELECTED"
  | "NOT_RECOMMENDED"
  | "PREVIEW_ONLY"
  | "BLOCKED"
  | "WAITING_FOR_ACCOUNT"
  | "WAITING_FOR_RESOURCES"
  | "NEEDS_REVIEW"
  | "READY_FOR_PROVIDER_PREFLIGHT";

export interface ProviderDraftReadiness {
  state: ProviderDraftReadinessState;
  canRunProviderValidation: boolean;
  canCreateCampaign: false;
  blockingFieldPaths: string[];
  lookupPendingFieldPaths: string[];
  confirmationFieldPaths: string[];
}

export interface ProviderCampaignDraft {
  provider: AiCampaignSetupProvider;
  status: ProviderDraftStatus;
  capabilityId: string | null;
  campaignType: string | null;
  label: string | null;
  apiVersion: string;
  registryVersion: string;
  resourceHierarchy: string[];
  fields: ProviderDraftField[];
  readiness: ProviderDraftReadiness;
  reasons: string[];
  liveCreateScope: "REGISTRY_IMPLEMENTED" | "GUARDED_META_SINGLE_IMAGE" | "GUARDED_META_FORMAT" | "NOT_ENABLED";
  accountConnectionRequired: boolean;
  providerMutationAllowed: false;
}

export interface AiProviderCampaignDrafts {
  contractVersion: typeof AI_PROVIDER_CAMPAIGN_DRAFT_VERSION;
  generatedAt: string;
  registryVersion: string;
  providers: Record<AiCampaignSetupProvider, ProviderCampaignDraft>;
}

export function recommendDailyBudget(
  profile: Pick<BusinessProfile, "monthlyAdBudget" | "currency" | "businessModel" | "industry" | "description"> | null,
  accountCurrency: string | null | undefined,
  selectedProviders: string[],
): number | undefined {
  const currency = String(accountCurrency ?? "").trim().toUpperCase();
  if (!profile || !/^[A-Z]{3}$/.test(currency)) return undefined;

  const profileCurrency = String(profile.currency ?? "").trim().toUpperCase();
  const hasExplicitMonthlyBudget = typeof profile.monthlyAdBudget === "number";
  const monthly = Number(profile.monthlyAdBudget);
  if (hasExplicitMonthlyBudget && Number.isFinite(monthly) && monthly === 0) return undefined;
  const hasMatchingProfileBudget =
    hasExplicitMonthlyBudget && Number.isFinite(monthly) && monthly > 0 && profileCurrency === currency;

  let monthlyMinimum: number;
  if (hasMatchingProfileBudget) {
    monthlyMinimum = monthly;
  } else {
    // Reuse the same conservative starter ranges shown in the onboarding
    // guidance, but calculate them in the selected ad account's currency.
    // Never convert a profile amount across currencies without an FX decision.
    const industryContext = [
      profile.industry?.code ?? "",
      profile.industry?.label ?? "",
      profile.description ?? "",
    ].join(" ").toLowerCase();
    const onlineRetail = profile.businessModel === "ONLINE_ONLY" ||
      /e-?commerce|online\s*(store|retail)|d2c|direct.to.consumer/.test(industryContext);
    const starterRanges: Record<string, { minimum: number; maximum: number }> = {
      INR: onlineRetail
        ? { minimum: 15_000, maximum: 30_000 }
        : { minimum: 7_500, maximum: 15_000 },
      USD: onlineRetail
        ? { minimum: 300, maximum: 600 }
        : { minimum: 150, maximum: 300 },
    };
    const starterRange = starterRanges[currency];
    if (!starterRange) return undefined;
    monthlyMinimum = starterRange.minimum;
  }

  const normalizedProviders = selectedProviders.map((value) =>
    value === "google" ? "googleAds" : value === "meta" ? "metaAds" : value,
  );
  const providerCount = Math.max(
    1,
    new Set(normalizedProviders.filter((value) => ["googleAds", "metaAds"].includes(value))).size,
  );
  const amount = Math.round((monthlyMinimum / providerCount / 30.4) * 100) / 100;
  return amount >= 0.01 ? amount : undefined;
}

function appendNoteOnce(existing: string | undefined, addition: string): string {
  const preserved = (existing ?? "")
    .split(addition)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return [preserved, addition].filter(Boolean).join(" ");
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function fitSuggestedText(value: ProviderDraftFieldValue, maxLength: number): {
  value: ProviderDraftFieldValue;
  adjusted: boolean;
} {
  if (typeof value !== "string" && !Array.isArray(value)) return { value, adjusted: false };
  let adjusted = false;
  const fit = (text: string) => {
    const characters = [...text.trim()];
    if (characters.length <= maxLength) return text.trim();
    adjusted = true;
    const candidate = characters.slice(0, maxLength).join("");
    const lastWordBoundary = candidate.lastIndexOf(" ");
    return (lastWordBoundary >= Math.floor(maxLength * 0.6)
      ? candidate.slice(0, lastWordBoundary)
      : candidate).trim();
  };
  return {
    value: Array.isArray(value) ? value.map(fit) : fit(value),
    adjusted,
  };
}

function fitPmaxHeadline(value: ProviderDraftFieldValue, maxLength: number): {
  value: ProviderDraftFieldValue;
  adjusted: boolean;
} {
  if (typeof value !== "string" && !Array.isArray(value)) return { value, adjusted: false };
  let adjusted = false;
  const fit = (text: string) => {
    const original = text.trim();
    if ([...original].length <= maxLength) return original;

    const pending = [original];
    const seen = new Set(pending);
    const fitting: string[] = [];
    while (pending.length) {
      const candidate = pending.shift()!;
      const leadIn = candidate.replace(/^(?:discover|explore|shop|find|browse)\s+/i, "").trim();
      const phrasePrefix = candidate.match(
        /^(.+?)\s+(?:for|in|with|at|near|across|through|from)\s+.+$/i,
      )?.[1]?.trim();
      const urgencyPrefix = candidate.replace(/\s+(?:today|now)$/i, "").trim();

      for (const shortened of [leadIn, phrasePrefix, urgencyPrefix]) {
        if (!shortened || shortened === candidate || seen.has(shortened)) continue;
        seen.add(shortened);
        if ([...shortened].length <= maxLength) {
          if (shortened.split(/\s+/).length >= 2 && !/\b(?:a|an|and|for|in|of|the|to|with)$/i.test(shortened)) {
            fitting.push(shortened);
          }
        } else {
          pending.push(shortened);
        }
      }
    }

    const result = fitting.sort((left, right) => [...right].length - [...left].length)[0];
    if (!result) return original;
    adjusted = true;
    return result;
  };
  return {
    value: Array.isArray(value) ? value.map(fit) : fit(value),
    adjusted,
  };
}

function getConstraintErrors(
  value: ProviderDraftFieldValue,
  constraints: ProviderDraftField["constraints"] | undefined,
): string[] {
  if (value === null || !constraints) return [];
  const errors: string[] = [];

  if (Array.isArray(value)) {
    if (constraints.minItems !== undefined && value.length < constraints.minItems) {
      errors.push(`Provide at least ${constraints.minItems} items.`);
    }
    if (constraints.maxItems !== undefined && value.length > constraints.maxItems) {
      errors.push(`Use no more than ${constraints.maxItems} items.`);
    }
    if (constraints.acceptedValues?.length) {
      const unsupported = value.filter((item) => !constraints.acceptedValues?.includes(item));
      if (unsupported.length) errors.push(`Unsupported values: ${unsupported.join(", ")}.`);
    }
    if (constraints.maxLength !== undefined) {
      const oversized = value.filter((item) => [...item].length > constraints.maxLength!);
      if (oversized.length) errors.push(`Each text item must be ${constraints.maxLength} characters or fewer.`);
    }
    return errors;
  }

  if (typeof value === "number") {
    if (constraints.minValue !== undefined && value < constraints.minValue) {
      errors.push(`Enter a value of at least ${constraints.minValue}.`);
    }
    if (constraints.maxValue !== undefined && value > constraints.maxValue) {
      errors.push(`Enter a value no greater than ${constraints.maxValue}.`);
    }
  }

  if (typeof value === "string") {
    if (constraints.minLength !== undefined && [...value].length < constraints.minLength) {
      errors.push(`Enter at least ${constraints.minLength} characters.`);
    }
    if (constraints.maxLength !== undefined && [...value].length > constraints.maxLength) {
      errors.push(`Use no more than ${constraints.maxLength} characters.`);
    }
    if (constraints.acceptedValues?.length && !constraints.acceptedValues.includes(value)) {
      errors.push(`Choose one of: ${constraints.acceptedValues.join(", ")}.`);
    }
  }

  return errors;
}

function field(
  path: string,
  label: string,
  resource: ProviderDraftField["resource"],
  requirement: ProviderDraftRequirement,
  value: ProviderDraftFieldValue,
  options: Partial<Pick<ProviderDraftField, "required" | "evidenceIds" | "constraints" | "note" | "editable" | "requiresConfirmation" | "appliesWhen" | "source">> = {},
): ProviderDraftField {
  const emptyValue = value === null || (Array.isArray(value) && value.length === 0);
  const source = emptyValue && options.source === "AI_BLUEPRINT"
    ? "NONE"
    : options.source ??
      (requirement === "ACCOUNT_LOOKUP_REQUIRED" ? "ACCOUNT_LOOKUP" :
      requirement === "SYSTEM_DERIVED" ? "PROVIDER_REGISTRY" :
      emptyValue ? "NONE" :
      requirement === "AI_PROPOSABLE" ? "AI_BLUEPRINT" : "SYSTEM_DEFAULT");
  const suggested = source === "AI_BLUEPRINT" && options.constraints?.maxLength !== undefined
    ? path === "assetGroups[0].headlines"
      ? fitPmaxHeadline(value, options.constraints.maxLength)
      : fitSuggestedText(value, options.constraints.maxLength)
    : { value, adjusted: false };
  const normalizedValue = suggested.value;
  const validationMessages = getConstraintErrors(normalizedValue, options.constraints);
  const missingValue = normalizedValue === null || (Array.isArray(normalizedValue) && normalizedValue.length === 0);
  const state: ProviderDraftFieldState =
    requirement === "UNSUPPORTED" ? "BLOCKED" :
    requirement === "ACCOUNT_LOOKUP_REQUIRED" ? "MISSING" :
    requirement === "SYSTEM_DERIVED" ? "SYSTEM_DERIVED" :
    missingValue ? "MISSING" :
    validationMessages.length ? "INVALID" : "PROPOSED";
  const blocking = requirement === "UNSUPPORTED" ||
    validationMessages.length > 0 ||
    ((options.required ?? false) && (state === "MISSING" || state === "BLOCKED"));

  return {
    path,
    label,
    resource,
    requirement,
    state,
    value: normalizedValue,
    required: options.required ?? false,
    blocking,
    requiresConfirmation: options.requiresConfirmation ?? requirement === "AI_PROPOSABLE",
    editable: options.editable ?? (resource !== "ASSET" && requirement !== "SYSTEM_DERIVED" && requirement !== "ACCOUNT_LOOKUP_REQUIRED" && requirement !== "UNSUPPORTED"),
    source,
    ...(options.evidenceIds?.length ? { evidenceIds: options.evidenceIds } : {}),
    ...(options.constraints ? { constraints: options.constraints } : {}),
    ...((options.note || suggested.adjusted)
      ? {
          note: [
            options.note,
            ...(suggested.adjusted
              ? [path === "assetGroups[0].headlines"
                  ? "AI-generated PMax headlines were shortened at phrase boundaries to fit the 30-character provider limit; review before use."
                  : "AI copy was shortened to fit the provider character limit; review it before use."]
              : []),
          ].filter(Boolean).join(" "),
        }
      : {}),
    ...(options.appliesWhen ? { appliesWhen: options.appliesWhen } : {}),
    ...(validationMessages.length ? { validationMessages } : {}),
  };
}

function baseFields(
  blueprint: AiCampaignBlueprint,
  provider: AiCampaignSetupProvider,
): ProviderDraftField[] {
  return [
    field("campaign.name", "Campaign name", "CAMPAIGN", "AI_PROPOSABLE", blueprint.campaignDefaults.campaignName?.trim() || null, {
      required: true,
      constraints: { maxLength: 128 },
      note: "Suggested from the business context. Review and edit before account creation.",
    }),
    field("adSyntra.businessObjective", "Business objective", "CAMPAIGN", "AI_PROPOSABLE", blueprint.strategy.primaryGoal === "UNKNOWN" ? null : blueprint.strategy.primaryGoal, {
      required: true,
      evidenceIds: blueprint.strategy.primaryGoalEvidenceIds,
      note: [
        "AdSyntra shared business outcome; not a provider API field by itself.",
        blueprint.strategy.primaryGoalRationale,
        (blueprint.strategy.primaryGoalEvidenceIds?.length ?? 0)
          ? "AI recommendation grounded in the cited Business Profile / website evidence; advertiser confirmation is required."
          : "Preserved advertiser-selected objective; review and confirm before provider setup.",
      ].filter(Boolean).join(" "),
      requiresConfirmation: true,
    }),
    field("campaign.status", "Initial campaign status", "CAMPAIGN", "SYSTEM_DERIVED", "PAUSED", {
      required: true,
      editable: false,
      note: "All new campaigns must be created paused. Launch requires a separate explicit action.",
    }),
    field(
      "campaign.providerAccountId",
      provider === "googleAds" ? "Google Ads customer" : "Meta Ad Account",
      "CAMPAIGN",
      "ACCOUNT_LOOKUP_REQUIRED",
      null,
      { required: true, note: "Resolved from the authenticated connection and selected account; never generated by AI." },
    ),
    field(
      "campaign.accountTimeZone",
      "Advertising account time zone",
      "CAMPAIGN",
      "ACCOUNT_LOOKUP_REQUIRED",
      null,
      { required: false, note: "Read-only account setting. Campaign schedule values must be interpreted in this account time zone." },
    ),
  ];
}


function resolveConditionalDraftFields(fields: ProviderDraftField[]): ProviderDraftField[] {
  return fields.map((item) => {
    if (!item.appliesWhen) return item;
    const conditionField = fields.find((candidate) => candidate.path === item.appliesWhen?.fieldPath);
    if (!conditionField) {
      return {
        ...item,
        state: "BLOCKED",
        blocking: true,
        validationMessages: ["The provider draft is missing the field required to evaluate this configuration."],
      };
    }
    if (conditionField.value === null) {
      return {
        ...item,
        value: Array.isArray(item.value) ? [] : null,
        required: false,
        state: "CONDITIONAL",
        blocking: false,
        editable: false,
        requiresConfirmation: false,
        validationMessages: undefined,
      };
    }
    if (conditionField.value !== item.appliesWhen.equals) {
      return {
        ...item,
        value: Array.isArray(item.value) ? [] : null,
        required: false,
        state: "NOT_APPLICABLE",
        blocking: false,
        editable: false,
        requiresConfirmation: false,
        validationMessages: undefined,
      };
    }

    const missingValue = item.value === null || (Array.isArray(item.value) && item.value.length === 0);
    const errors = getConstraintErrors(item.value, item.constraints);
    const accountLookup = item.requirement === "ACCOUNT_LOOKUP_REQUIRED";
    return {
      ...item,
      required: item.appliesWhen.required ?? true,
      state: missingValue
        ? accountLookup ? "MISSING" : "MISSING"
        : errors.length ? "INVALID" : accountLookup ? "RESOLVED" : "PROPOSED",
      blocking: (item.appliesWhen.required ?? true) && missingValue || errors.length > 0,
      editable: accountLookup
        ? Boolean(item.options?.length)
        : item.resource !== "ASSET" && item.requirement !== "SYSTEM_DERIVED" &&
          item.requirement !== "UNSUPPORTED",
      ...(errors.length ? { validationMessages: errors } : { validationMessages: undefined }),
    };
  });
}

function suggestedGroupName(blueprint: AiCampaignBlueprint, suffix: string): string {
  const intent = blueprint.strategy.keywordThemes[0]
    ?? blueprint.strategy.audiences[0]?.name
    ?? blueprint.businessProfile.offerings[0]?.name;
  return ((intent?.trim() || blueprint.campaignDefaults.campaignName) + " — " + suffix).slice(0, 128);
}

function suggestedMetaResourceName(blueprint: AiCampaignBlueprint, suffix: string, maxLength: number): string {
  const headline = blueprint.messaging.headlines[0]?.trim();
  const base = headline || blueprint.strategy.audiences[0]?.name || blueprint.campaignDefaults.campaignName;
  return (base + " — " + suffix).slice(0, maxLength);
}

function googleFields(
  blueprint: AiCampaignBlueprint,
  capability: AiCampaignCapabilityResolution["providers"]["googleAds"],
): ProviderDraftField[] {
  const campaignType = capability.builderCampaignType ?? "";
  const fields: ProviderDraftField[] = [
    field("adSyntra.providerObjective", "Google Ads business objective mapping", "CAMPAIGN", "AI_PROPOSABLE", capability.selectedObjective, {
      evidenceIds: blueprint.strategy.primaryGoalEvidenceIds,
      constraints: { acceptedValues: capability.allowedObjectives.map((item) => item.value) },
      note: "AdSyntra maps the shared business outcome to this Google campaign-type-specific registry value. Google Ads does not expose one universal Campaign objective field; the selected campaign type and optimization intent carry the provider configuration. " + blueprint.strategy.primaryGoalRationale,
      requiresConfirmation: true,
    }),
    field("campaign.channelType", "Google campaign channel", "CAMPAIGN", "SYSTEM_DERIVED", campaignType, { required: true, editable: false }),
    field("campaign.containsEuPoliticalAdvertising", "EU political advertising declaration", "CAMPAIGN", "ADVERTISER_REQUIRED", null, {
      required: true,
      constraints: { acceptedValues: ["DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING", "CONTAINS_EU_POLITICAL_ADVERTISING"] },
      note: "The advertiser must explicitly declare whether the campaign contains EU political advertising. Never infer this from the business profile or default to 'does not contain'.",
    }),
    field("campaign.schedule.startDate", "Start date", "CAMPAIGN", "ADVERTISER_REQUIRED", null, {
      note: "Optional customer-account-time-zone date (YYYY-MM-DD); not AI-generated.",
    }),
    field("campaign.schedule.endDate", "End date", "CAMPAIGN", "ADVERTISER_REQUIRED", null, {
      note: "Optional customer-account-time-zone date (YYYY-MM-DD); when supplied it must be later than the start date.",
    }),
    field("budget.amount", "Budget amount", "BUDGET", "ADVERTISER_REQUIRED", null, {
      required: true,
      constraints: { minValue: 0.01 },
      note: "Enter or confirm a budget in the connected account currency. This field does not authorize spend by itself.",
    }),
    field("budget.currencyCode", "Account currency", "BUDGET", "ACCOUNT_LOOKUP_REQUIRED", null, {
      required: true,
      note: "Read from the selected Google Ads customer; do not use business-profile currency.",
    }),
    field("campaign.biddingStrategy", "Bidding strategy", "CAMPAIGN", "ADVERTISER_REQUIRED", null, {
      required: true,
      constraints: { acceptedValues: capability.allowedBiddingStrategies.map((item) => item.value) },
      note: "Choose a provider-supported strategy. AdSyntra will validate any target requirements before the create request.",
    }),
    field("campaign.biddingOptions.targetCpa", "Target CPA", "CAMPAIGN", "ADVERTISER_REQUIRED", null, {
      constraints: { minValue: 0.01 },
      note: "Required only when the selected strategy uses a target CPA. Enter an amount in the selected account currency.",
    }),
    field("campaign.biddingOptions.targetRoas", "Target ROAS", "CAMPAIGN", "ADVERTISER_REQUIRED", null, {
      constraints: { minValue: 0.01 },
      note: "Required only when the selected strategy uses a target ROAS. Enter a ratio, not a currency amount.",
    }),
    field("campaign.biddingOptions.cpcBidCeiling", "Maximum CPC bid", "CAMPAIGN", "ADVERTISER_REQUIRED", null, {
      constraints: { minValue: 0.01 },
      note: "Required only for supported Manual CPC configurations. Enter an amount in the selected account currency.",
    }),
    field("campaign.optimizationIntent", "Optimization intent", "CAMPAIGN", "AI_PROPOSABLE", capability.selectedOptimizationIntent, {
      required: true,
      constraints: { acceptedValues: capability.allowedOptimizationOptions.map((item) => item.value) },
      note: "Candidate selected from the current capability registry; advertiser must confirm the goal.",
      requiresConfirmation: true,
    }),
    field("campaign.targeting.locations", "Included and excluded locations", "TARGETING", "AI_PROPOSABLE", [
      ...blueprint.targeting.includedLocations.map((item) => item.name),
      ...blueprint.targeting.excludedLocations.map((item) => "Exclude: " + item.name),
    ], {
      required: true,
      evidenceIds: [...new Set([
        ...blueprint.targeting.includedLocations.flatMap((item) => item.evidenceIds),
        ...blueprint.targeting.excludedLocations.flatMap((item) => item.evidenceIds),
      ])],
      requiresConfirmation: true,
      note: "Location proposals require advertiser confirmation and must be resolved to Google geo-target resources.",
    }),
    field("locations.includedGeoTargetConstants", "Resolved included Google geo-target resources", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
      required: true,
      note: "Select provider-returned Google GeoTargetConstant resources matching the advertiser-confirmed included locations. The selected resources are converted into positive CampaignCriterion locations.",
    }),
    field("locations.excludedGeoTargetConstants", "Resolved excluded Google geo-target resources", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
      note: "Select provider-returned Google GeoTargetConstant resources matching the advertiser-confirmed excluded locations. The selected resources are converted into negative CampaignCriterion locations.",
    }),
    field("locations.geoTargetConstants", "Resolved Google geo-target resources", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
      required: false,
      note: "Backward-compatible aggregate location field. Use includedGeoTargetConstants and excludedGeoTargetConstants for provider-specific positive and negative targeting.",
    }),
    field("proximities", "Proximity targeting", "TARGETING", "ADVERTISER_REQUIRED", [], {
      editable: false,
      note: "Optional structured address/radius targeting. The current review editor does not collect address, coordinates, radius and unit as a typed object; configure this in the full campaign builder.",
    }),
  ];

  if (campaignType === "SEARCH") {
    fields.push(
      field("campaign.networkSettings.targetGoogleSearch", "Target Google Search", "CAMPAIGN", "SYSTEM_DERIVED", true, {
        required: true,
        editable: false,
        note: "Search campaigns always target Google Search.",
      }),
      field("campaign.networkSettings.targetSearchNetwork", "Include Search Partners", "CAMPAIGN", "ADVERTISER_REQUIRED", false, {
        requiresConfirmation: true,
        note: "Explicitly choose whether to extend reach to Google Search Partners.",
      }),
      field("campaign.networkSettings.targetContentNetwork", "Display Network expansion", "CAMPAIGN", "ADVERTISER_REQUIRED", false, {
        requiresConfirmation: true,
        note: "Explicitly choose whether to enable Display Network expansion for this Search campaign.",
      }),
      field("adGroup.name", "Ad group name", "AD_GROUP", "AI_PROPOSABLE", suggestedGroupName(blueprint, "Search"), { required: true, source: "AI_BLUEPRINT", note: "Suggested from the AI-recommended search theme or audience; review before use." }),
      field("keywords.themes", "Positive keyword themes", "AD_GROUP", "AI_PROPOSABLE", blueprint.strategy.keywordThemes, {
        note: "AI-generated high-intent search phrase candidates also prefill executable positive keywords with Phrase match. Review and edit them before campaign creation.",
      }),
      field("keywords.positive", "Executable positive keywords", "AD_GROUP", "ADVERTISER_REQUIRED", blueprint.strategy.keywordThemes, {
        source: blueprint.strategy.keywordThemes.length ? "AI_BLUEPRINT" : "NONE",
        requiresConfirmation: true,
        required: true,
        constraints: { minItems: 1, maxItems: 100 },
        note: "AI may prefill concrete, high-intent keyword candidates. Review or edit the phrases; the selected match type is applied to each keyword before provider creation.",
      }),
      field("keywords.negativeThemes", "Negative keyword themes", "AD_GROUP", "AI_PROPOSABLE", blueprint.strategy.negativeKeywordThemes),
      field("keywords.negative", "Executable negative keywords", "AD_GROUP", "ADVERTISER_REQUIRED", [], {
        constraints: { maxItems: 100 },
        note: "Optional negative keyword text. The selected match type is applied by the current Search create contract.",
      }),
      field("keywords.matchType", "Keyword match type", "AD_GROUP", "ADVERTISER_REQUIRED", null, {
        required: true,
        constraints: { acceptedValues: ["EXACT", "PHRASE", "BROAD"] },
        note: "Advertiser chooses the match type for concrete positive and negative keyword text.",
      }),
      field("ad.headlines", "Responsive Search Ad headlines", "AD", "AI_PROPOSABLE", blueprint.messaging.headlines, {
        required: true,
        evidenceIds: blueprint.messaging.evidenceIds,
        constraints: { minItems: 3, maxItems: 15, maxLength: 30 },
      }),
      field("ad.descriptions", "Responsive Search Ad descriptions", "AD", "AI_PROPOSABLE", blueprint.messaging.descriptions, {
        required: true,
        evidenceIds: blueprint.messaging.evidenceIds,
        constraints: { minItems: 2, maxItems: 4, maxLength: 90 },
      }),
      field("ad.finalUrl", "Final URL", "AD", "ADVERTISER_REQUIRED", blueprint.businessProfile.websiteUrl, {
        source: "BUSINESS_PROFILE",
        required: true,
        requiresConfirmation: true,
        note: "Advertiser must confirm the exact landing page for this campaign.",
      }),
    );
  } else if (campaignType === "DISPLAY") {
    fields.push(
      field("adGroup.defaultCpcBidAmount", "Default CPC bid", "AD_GROUP", "ADVERTISER_REQUIRED", null, {
        constraints: { minValue: 0.01 },
        note: "Used only with supported Manual CPC bidding.",
      }),
      field("adGroup.defaultCpmBidAmount", "Default CPM bid", "AD_GROUP", "ADVERTISER_REQUIRED", null, {
        constraints: { minValue: 0.01 },
        note: "Used only with supported Manual CPM bidding.",
      }),
      field("adGroup.name", "Ad group name", "AD_GROUP", "AI_PROPOSABLE", suggestedGroupName(blueprint, "Display"), { required: true, source: "AI_BLUEPRINT", note: "Suggested from the AI-recommended audience or offering; review before use." }),
      field("adCreativeDraft.headlines", "Responsive Display headlines", "AD", "AI_PROPOSABLE", blueprint.messaging.headlines, {
        required: true,
        evidenceIds: blueprint.messaging.evidenceIds,
        constraints: { minItems: 1, maxItems: 5, maxLength: 30 },
      }),
      field("adCreativeDraft.longHeadline", "Long headline", "AD", "AI_PROPOSABLE", blueprint.messaging.longHeadlines[0] ?? null, {
        required: true,
        source: blueprint.messaging.longHeadlines[0] ? "AI_BLUEPRINT" : "NONE",
        evidenceIds: blueprint.messaging.evidenceIds,
        constraints: { maxLength: 90 },
        note: "Requires a dedicated long headline; do not assume a short headline satisfies this field.",
      }),
      field("adCreativeDraft.descriptions", "Responsive Display descriptions", "AD", "AI_PROPOSABLE", blueprint.messaging.descriptions, {
        required: true,
        evidenceIds: blueprint.messaging.evidenceIds,
        constraints: { minItems: 1, maxItems: 5, maxLength: 90 },
      }),
      field("adCreativeDraft.businessName", "Advertiser business name", "AD", "ADVERTISER_REQUIRED", blueprint.businessProfile.businessName, { required: true, constraints: { maxLength: 25 }, source: "BUSINESS_PROFILE" }),
      field("adCreativeDraft.imageAssets.marketingImageAssetResourceNames", "Landscape image assets", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], { required: true, constraints: { minItems: 1, maxItems: 15 }, note: "Select landscape image assets already available in the selected Google Ads customer. Live Display creation requires provider-owned asset resource names." }),
      field("adCreativeDraft.imageAssets.squareMarketingImageAssetResourceNames", "Square image assets", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], { required: true, constraints: { minItems: 1, maxItems: 15 }, note: "Select square image assets already available in the selected Google Ads customer. Live Display creation requires provider-owned asset resource names." }),
      field("adGroup.audienceThemes", "Audience themes", "TARGETING", "AI_PROPOSABLE", blueprint.strategy.audiences.map((item) => item.name), {
        evidenceIds: [...new Set(blueprint.strategy.audiences.flatMap((item) => item.evidenceIds))],
        note: "Review as audience ideas; resolve to eligible account audiences or supported targeting criteria.",
      }),
      field("adGroup.audienceCriteria", "Eligible account audiences", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
        note: "Optional account-owned audience resources must be selected from authenticated Google Ads lookups.",
      }),
      field("languages", "Display language targeting", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
        note: "Resolve selected languages to Google languageConstant resource names. Do not copy this field into Search, which does not expose manual language criteria in the current v26 workflow.",
      }),
      field("ad.finalUrl", "Final URL", "AD", "ADVERTISER_REQUIRED", blueprint.businessProfile.websiteUrl, { required: true, requiresConfirmation: true, source: "BUSINESS_PROFILE" }),
    );
  } else if (campaignType === "DEMAND_GEN") {
    fields.push(
      field("adGroup.name", "Demand Gen Ad Group name", "AD_GROUP", "AI_PROPOSABLE", suggestedGroupName(blueprint, "Demand Gen"), { required: true, source: "AI_BLUEPRINT" }),
      field("adCreativeDraft.format", "Demand Gen creative format", "AD", "ADVERTISER_REQUIRED", "MULTI_ASSET", {
        required: true,
        constraints: { acceptedValues: ["MULTI_ASSET", "VIDEO_RESPONSIVE", "CAROUSEL"] },
        requiresConfirmation: true,
        note: "Choose one explicit Demand Gen format. Multi-asset, video-responsive and carousel ads must not be mixed.",
      }),
      field("adCreativeDraft.finalUrl", "Demand Gen final URL", "AD", "ADVERTISER_REQUIRED", blueprint.businessProfile.websiteUrl, { required: true, requiresConfirmation: true, source: "BUSINESS_PROFILE" }),
      field("adCreativeDraft.businessName", "Advertiser business name", "AD", "ADVERTISER_REQUIRED", blueprint.businessProfile.businessName, { required: true, constraints: { maxLength: 25 }, source: "BUSINESS_PROFILE" }),
      field("adCreativeDraft.headlines", "Demand Gen headlines", "AD", "AI_PROPOSABLE", blueprint.messaging.headlines, {
        required: false,
        constraints: { maxItems: 5, maxLength: 30 },
        evidenceIds: blueprint.messaging.evidenceIds,
        note: "Required for Multi-asset and responsive-video formats; the selected format is checked before provider preflight.",
      }),
      field("adCreativeDraft.descriptions", "Demand Gen descriptions", "AD", "AI_PROPOSABLE", blueprint.messaging.descriptions, {
        required: false,
        constraints: { maxItems: 5, maxLength: 90 },
        evidenceIds: blueprint.messaging.evidenceIds,
        note: "Required for Multi-asset and responsive-video formats; the selected format is checked before provider preflight.",
      }),
      field("adCreativeDraft.headline", "Demand Gen carousel headline", "AD", "AI_PROPOSABLE", blueprint.messaging.headlines[0] ?? null, {
        required: true,
        appliesWhen: { fieldPath: "adCreativeDraft.format", equals: "CAROUSEL" },
        constraints: { maxLength: 40 },
        evidenceIds: blueprint.messaging.evidenceIds,
      }),
      field("adCreativeDraft.description", "Demand Gen carousel description", "AD", "AI_PROPOSABLE", blueprint.messaging.descriptions[0] ?? null, {
        required: true,
        appliesWhen: { fieldPath: "adCreativeDraft.format", equals: "CAROUSEL" },
        constraints: { maxLength: 40 },
        evidenceIds: blueprint.messaging.evidenceIds,
      }),
      field("adCreativeDraft.marketingImageAssetResourceNames", "Demand Gen landscape image assets", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], {
        required: false,
        appliesWhen: { fieldPath: "adCreativeDraft.format", equals: "MULTI_ASSET", required: false },
        constraints: { maxItems: 20 },
        note: "Optional individually for Multi-asset format; select a landscape image or a square image. The combined selection must contain at least one marketing image.",
      }),
      field("adCreativeDraft.squareMarketingImageAssetResourceNames", "Demand Gen square image assets", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], {
        required: false,
        appliesWhen: { fieldPath: "adCreativeDraft.format", equals: "MULTI_ASSET", required: false },
        constraints: { maxItems: 20 },
        note: "Optional individually for Multi-asset format; select a square image or a landscape image. The combined selection must contain at least one marketing image.",
      }),
      field("adCreativeDraft.logoAssetResourceNames", "Demand Gen logo assets", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], {
        required: false,
        constraints: { maxItems: 5 },
        note: "Live creation requires 1–5 provider-owned square logo assets. Validate-only preflight may omit logos; select them before live creation.",
      }),
      field("adCreativeDraft.youtubeVideoAssetResourceNames", "Demand Gen YouTube video Asset resources", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], {
        required: false,
        appliesWhen: { fieldPath: "adCreativeDraft.format", equals: "VIDEO_RESPONSIVE", required: false },
        constraints: { maxItems: 10 },
        note: "Live responsive-video creation requires at least one provider-owned YouTube Asset resource (or a YouTube ID uploaded during creation). Validate-only preflight may omit videos.",
      }),
      field("adCreativeDraft.carouselCardAssetResourceNames", "Demand Gen carousel card Asset resources", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], {
        required: false,
        appliesWhen: { fieldPath: "adCreativeDraft.format", equals: "CAROUSEL", required: false },
        constraints: { maxItems: 10 },
        note: "Live carousel creation requires 2–10 provider-owned Demand Gen carousel card Asset resources. Validate-only preflight may omit cards.",
      }),
      field("adGroup.audienceCriteria", "Demand Gen eligible account audiences", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
        note: "Optional Google Audience or account-owned User List resources resolved through authenticated account lookups.",
      }),
      field("languages", "Demand Gen language targeting", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
        note: "Resolve selected languages to Google languageConstant resource names.",
      }),
    );
  } else if (campaignType === "APP") {
    fields.push(
      field("campaign.advertisingChannelSubType", "Google App campaign subtype", "CAMPAIGN", "ADVERTISER_REQUIRED", "APP_CAMPAIGN", {
        required: true,
        constraints: { acceptedValues: ["APP_CAMPAIGN", "APP_CAMPAIGN_FOR_ENGAGEMENT", "APP_CAMPAIGN_FOR_PRE_REGISTRATION"] },
        requiresConfirmation: true,
      }),
      field("campaign.appCampaignSetting.appId", "App package or App Store ID", "CAMPAIGN", "ADVERTISER_REQUIRED", null, {
        required: true,
        note: "Android package name or numeric iOS App Store app ID. Store identity must be validated before live creation.",
      }),
      field("campaign.appCampaignSetting.appStore", "App store", "CAMPAIGN", "ADVERTISER_REQUIRED", null, {
        required: true,
        constraints: { acceptedValues: ["GOOGLE_APP_STORE", "APPLE_APP_STORE"] },
      }),
      field("campaign.appCampaignSetting.biddingStrategyGoalType", "App campaign optimization goal", "CAMPAIGN", "ADVERTISER_REQUIRED", null, {
        required: true,
        constraints: {
          acceptedValues: [
            "OPTIMIZE_INSTALLS_TARGET_INSTALL_COST",
            "OPTIMIZE_INSTALLS_WITHOUT_TARGET_INSTALL_COST",
            "OPTIMIZE_IN_APP_CONVERSIONS_TARGET_INSTALL_COST",
            "OPTIMIZE_IN_APP_CONVERSIONS_WITHOUT_TARGET_INSTALL_COST",
            "OPTIMIZE_IN_APP_CONVERSIONS",
            "OPTIMIZE_RETURN_ON_ADVERTISING_SPEND",
            "OPTIMIZE_PRE_REGISTRATION_CONVERSION_VOLUME",
          ],
        },
        note: "Choose a goal supported by the selected App subtype; the API rejects subtype/goal mismatches.",
      }),
      field("campaign.selectiveConversionActions", "Selective in-app conversion actions", "CONVERSION", "ACCOUNT_LOOKUP_REQUIRED", [], {
        note: "Optional account-owned Google conversion actions; configuration must match the selected App subtype and goal.",
      }),
      field("ad.headlines", "App campaign headlines", "AD", "AI_PROPOSABLE", blueprint.messaging.headlines, {
        required: true,
        constraints: { minItems: 2, maxItems: 5, maxLength: 30 },
        evidenceIds: blueprint.messaging.evidenceIds,
      }),
      field("ad.descriptions", "App campaign descriptions", "AD", "AI_PROPOSABLE", blueprint.messaging.descriptions, {
        required: true,
        constraints: { minItems: 1, maxItems: 5, maxLength: 90 },
        evidenceIds: blueprint.messaging.evidenceIds,
      }),
      field("ad.imageAssetResourceNames", "App image assets", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], {
        note: "Select provider-owned image assets from the authenticated Google Ads account.",
      }),
      field("ad.youtubeVideoAssetResourceNames", "App YouTube video assets", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], {
        note: "Use authenticated YouTube/video Asset resource names for supported App ad formats.",
      }),
    );
  } else if (campaignType === "PERFORMANCE_MAX") {
    fields.push(
      field("campaign.budget.period", "Budget period", "BUDGET", "ADVERTISER_REQUIRED", null, {
        required: true,
        constraints: { acceptedValues: ["DAILY", "CUSTOM_PERIOD"] },
        requiresConfirmation: true,
        note: "Confirm daily versus custom-period budget behavior before setting the budget amount.",
      }),
      field("campaign.assetAutomation.finalUrlExpansionEnabled", "Final URL expansion", "CAMPAIGN", "ADVERTISER_REQUIRED", null, {
        note: "Optional automation control. Confirm the landing-page expansion behavior before enabling.",
      }),
      field("campaign.assetAutomation.textAssetCustomizationEnabled", "Text asset customization", "CAMPAIGN", "ADVERTISER_REQUIRED", null, {
        note: "Optional automation control. Validate its relationship to final URL expansion before create.",
      }),
      field("campaign.assetAutomation.generateEnhancedYoutubeVideos", "Enhanced YouTube video generation", "CAMPAIGN", "ADVERTISER_REQUIRED", null),
      field("campaign.assetAutomation.generateImageEnhancement", "Image enhancement", "CAMPAIGN", "ADVERTISER_REQUIRED", null),
      field("assetGroups[0].callToAction", "Asset group call to action", "ASSET_GROUP", "ADVERTISER_REQUIRED", null, {
        constraints: { acceptedValues: ["APPLY_NOW", "BOOK_NOW", "CONTACT_US", "DOWNLOAD", "GET_QUOTE", "LEARN_MORE", "SHOP_NOW", "SIGN_UP", "SUBSCRIBE"] },
        note: "Optional explicit CTA. Leave unset to let Google choose automatically.",
      }),
      field("assetGroups[0].name", "Asset group name", "ASSET_GROUP", "AI_PROPOSABLE", suggestedGroupName(blueprint, "Asset group"), { required: true, source: "AI_BLUEPRINT", note: "Suggested from the AI-recommended audience or offering; review before use." }),
      field("assetGroups[0].finalUrls", "Asset group final URLs", "ASSET_GROUP", "ADVERTISER_REQUIRED", blueprint.businessProfile.websiteUrl ? [blueprint.businessProfile.websiteUrl] : [], {
        required: true,
        source: "BUSINESS_PROFILE",
        requiresConfirmation: true,
        note: "At least one relevant final URL is required for a standard non-retail asset group.",
      }),
      field("assetGroups[0].headlines", "Asset group headlines", "ASSET_GROUP", "AI_PROPOSABLE", blueprint.messaging.headlines, {
        required: true,
        evidenceIds: blueprint.messaging.evidenceIds,
        constraints: { minItems: 3, maxItems: 15, maxLength: 30 },
      }),
      field("assetGroups[0].longHeadlines", "Asset group long headlines", "ASSET_GROUP", "AI_PROPOSABLE", blueprint.messaging.longHeadlines, {
        source: blueprint.messaging.longHeadlines.length ? "AI_BLUEPRINT" : "NONE",
        required: true,
        constraints: { minItems: 1, maxItems: 5, maxLength: 90 },
        note: "Needs dedicated long-headline copy; do not pad by copying short headlines.",
      }),
      field("assetGroups[0].descriptions", "Asset group descriptions", "ASSET_GROUP", "AI_PROPOSABLE", blueprint.messaging.descriptions, {
        required: true,
        evidenceIds: blueprint.messaging.evidenceIds,
        constraints: { minItems: 2, maxItems: 5, maxLength: 90 },
      }),
      field("campaign.brandGuidelinesEnabled", "Google brand guidelines", "CAMPAIGN", "ADVERTISER_REQUIRED", null, {
        required: true,
        note: "Choose enabled or disabled. It changes whether business name and logo assets are linked at Campaign or Asset Group level.",
      }),
      field("assetGroups[0].businessName", "Asset Group business name text asset", "ASSET_GROUP", "ADVERTISER_REQUIRED", blueprint.businessProfile.businessName, {
        required: true,
        source: "BUSINESS_PROFILE",
        constraints: { maxLength: 25 },
        appliesWhen: { fieldPath: "campaign.brandGuidelinesEnabled", equals: false },
        note: "Required as a BUSINESS_NAME media asset when brand guidelines are disabled.",
      }),
      field("assetGroups[0].mediaAssets.logoAssetResourceNames", "Asset Group logo assets", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], {
        required: true,
        constraints: { minItems: 1, maxItems: 5 },
        appliesWhen: { fieldPath: "campaign.brandGuidelinesEnabled", equals: false },
        note: "Select at least one eligible LOGO resource returned from the selected Google Ads customer; the native resource name is passed to the create DTO.",
      }),
      field("assetGroups[0].mediaAssets.landscapeLogoAssetResourceNames", "Asset Group landscape logo assets", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], {
        constraints: { maxItems: 4 },
        appliesWhen: { fieldPath: "campaign.brandGuidelinesEnabled", equals: false, required: false },
        note: "Optional LANDSCAPE_LOGO resources returned from the selected Google Ads customer.",
      }),
      field("campaign.branding.businessName", "Campaign business name", "CAMPAIGN", "ADVERTISER_REQUIRED", blueprint.businessProfile.businessName, {
        required: true,
        source: "BUSINESS_PROFILE",
        constraints: { maxLength: 25 },
        appliesWhen: { fieldPath: "campaign.brandGuidelinesEnabled", equals: true },
        note: "Required exactly once in CampaignAsset when brand guidelines are enabled.",
      }),
      field("campaign.branding.logoAssetResourceNames", "Campaign logo assets", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], {
        required: true,
        constraints: { minItems: 1, maxItems: 5 },
        appliesWhen: { fieldPath: "campaign.brandGuidelinesEnabled", equals: true },
        note: "Select at least one eligible LOGO resource returned from the selected Google Ads customer; the complete brand asset set is linked at Campaign level.",
      }),
      field("campaign.branding.landscapeLogoAssetResourceNames", "Campaign landscape logo assets", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], {
        constraints: { maxItems: 4 },
        appliesWhen: { fieldPath: "campaign.brandGuidelinesEnabled", equals: true, required: false },
        note: "Optional LANDSCAPE_LOGO resources linked to the Campaign.",
      }),
      field("assetGroups[0].landscapeMarketingImages", "Landscape marketing images", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], {
        required: true,
        constraints: { minItems: 1, maxItems: 20 },
        note: "Select at least one provider-owned landscape MARKETING_IMAGE (minimum 600×314; recommended 1200×628).",
      }),
      field("assetGroups[0].squareMarketingImages", "Square marketing images", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], {
        required: true,
        constraints: { minItems: 1, maxItems: 20 },
        note: "Select at least one provider-owned 1:1 SQUARE_MARKETING_IMAGE (minimum 300×300; recommended 1200×1200).",
      }),
      field("assetGroups[0].videos", "YouTube video assets", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", [], {
        constraints: { maxItems: 15 },
        note: "Optional YouTube video assets already available in the selected Google Ads customer. Select from authenticated account lookup results; free-text video IDs are not accepted.",
      }),
      field("languages", "Language criteria", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
        note: "Resolve selected languages to Google languageConstant resource names. This is not a free-text language field.",
      }),
      field("negativeKeywords", "Negative keyword criteria", "TARGETING", "ADVERTISER_REQUIRED", [], {
        editable: false,
        note: "Optional typed keyword criteria require concrete text plus an allowed match type. Use the full campaign builder until the structured negative-keyword editor is available.",
      }),
      field("urlExclusions", "Final URL expansion exclusions", "TARGETING", "ADVERTISER_REQUIRED", [], {
        editable: false,
        note: "Optional structured WEBPAGE criteria require value plus EXACT/CONTAINS match type. Use the full campaign builder until the URL-exclusion editor is available.",
      }),
      field("assetGroups[0].searchThemes", "Search themes", "ASSET_GROUP", "AI_PROPOSABLE", blueprint.strategy.keywordThemes, {
        note: "Signals for Google's automation, not strict keyword targeting.",
      }),
      field("assetGroups[0].audienceSignals", "Performance Max audience signals", "ASSET_GROUP", "ACCOUNT_LOOKUP_REQUIRED", null, {
        note: "Optional reusable Google Ads Audience resources from the selected customer. This accepts only provider-returned Audience resource names, not AI-generated audience themes or User List IDs.",
      }),
    );
  } else {
    fields.push(
      field("campaign.configuration", "Campaign-specific configuration", "CAMPAIGN", "UNSUPPORTED", null, {
        required: true,
        note: "This campaign type does not yet have a complete AdSyntra provider-specific draft contract.",
      }),
    );
  }

  return fields;
}

function isMetaGuardedLiveCandidate(blueprint: AiCampaignBlueprint, resolution: AiCampaignCapabilityResolution["providers"]["metaAds"]): boolean {
  const recommendation = blueprint.providerRecommendations.metaAds;
  const creativeFormat = recommendation.creativeApproach.trim().toUpperCase();
  // This onboarding provider-draft path currently has complete media handoff
  // for Single Image and Single Video. Carousel and Catalog stay blocked here
  // until their own ordered-card/feed handoff milestones are complete.
  if (!["SINGLE_IMAGE", "SINGLE_VIDEO"].includes(creativeFormat)) return false;
  return isMetaGuardedLiveCreateCandidate({
    objective: recommendation.objective,
    optimizationGoal: resolution.selectedOptimizationIntent,
    destinationType: recommendation.destination,
    creativeFormat,
    buyingType: "AUCTION",
  });
}

function metaFields(
  blueprint: AiCampaignBlueprint,
  resolution: AiCampaignCapabilityResolution["providers"]["metaAds"],
): ProviderDraftField[] {
  const recommendation = blueprint.providerRecommendations.metaAds;
  const creativeFormat = recommendation.creativeApproach.trim().toUpperCase();
  const guardedCandidate = isMetaGuardedLiveCandidate(blueprint, resolution);
  const destination = recommendation.destination === "WEBSITE" ? "WEBSITE" :
    recommendation.destination === "INSTANT_FORM" ? "INSTANT_FORM" : null;
  return [
    field("campaign.objective", "Meta campaign objective", "CAMPAIGN", "AI_PROPOSABLE", resolution.selectedObjective, {
      required: true,
      evidenceIds: blueprint.strategy.primaryGoalEvidenceIds,
      constraints: { acceptedValues: resolution.allowedObjectives.map((item) => item.value) },
      note: "Mapped from AdSyntra business objective " + blueprint.strategy.primaryGoal + ". " + blueprint.strategy.primaryGoalRationale + " Confirm the Meta optimization goal and destination separately.",
      requiresConfirmation: true,
    }),
    field("adSets[0].name", "Ad Set name", "AD_SET", "AI_PROPOSABLE", suggestedMetaResourceName(blueprint, "Audience set", 255), {
      source: "AI_BLUEPRINT",
      required: true,
      constraints: { maxLength: 255 },
      note: "Suggested name for the first Ad Set. Additional Ad Sets are not yet represented in this onboarding draft.",
    }),
    field("ads[0].name", "Ad name", "AD", "AI_PROPOSABLE", suggestedMetaResourceName(blueprint, "Ad", 255), {
      source: "AI_BLUEPRINT",
      required: true,
      constraints: { maxLength: 255 },
    }),
    field("ads[0].creative.name", "Ad Creative name", "CREATIVE", "AI_PROPOSABLE", suggestedMetaResourceName(blueprint, "Creative", 100), {
      source: "AI_BLUEPRINT",
      required: true,
      constraints: { maxLength: 100 },
    }),
    field("campaign.specialAdCategoryDeclaration", "Special Ad Category declaration", "CAMPAIGN", "ADVERTISER_REQUIRED", null, {
      required: true,
      constraints: { acceptedValues: ["NONE", "CATEGORIES_APPLY"] },
      note: "Meta requires every new or edited campaign to declare whether a Special Ad Category applies. NONE maps to an empty special_ad_categories array.",
    }),
    field("campaign.specialAdCategories", "Applicable Special Ad Categories", "CAMPAIGN", "ADVERTISER_REQUIRED", [], {
      required: true,
      constraints: {
        minItems: 1,
        acceptedValues: [
          "HOUSING",
          "EMPLOYMENT",
          "CREDIT",
          "ISSUES_ELECTIONS_POLITICS",
          "FINANCIAL_PRODUCTS_SERVICES",
          "ONLINE_GAMBLING_AND_GAMING",
        ],
      },
      appliesWhen: { fieldPath: "campaign.specialAdCategoryDeclaration", equals: "CATEGORIES_APPLY" },
      note: "Choose only the categories that actually apply to the advertised offer. Category-specific targeting restrictions must be enforced.",
    }),
    field("campaign.specialAdCategoryCountries", "Special Ad Category countries", "CAMPAIGN", "ADVERTISER_REQUIRED", [], {
      required: true,
      appliesWhen: { fieldPath: "campaign.specialAdCategoryDeclaration", equals: "CATEGORIES_APPLY" },
      note: "Enter ISO 3166-1 alpha-2 country codes required by Meta for the declared category. The server validates the final country list.",
    }),
    field("campaign.buyingType", "Buying type", "CAMPAIGN", "SYSTEM_DERIVED", "AUCTION", {
      required: true,
      editable: false,
      note: "Only Auction is in the current guarded live-creation path. Reservation is not enabled.",
    }),
    field("campaign.budgetMode", "Budget mode", "BUDGET", "ADVERTISER_REQUIRED", null, {
      required: true,
      constraints: { acceptedValues: ["CAMPAIGN_DAILY", "CAMPAIGN_LIFETIME", "AD_SET_DAILY", "AD_SET_LIFETIME"] },
      note: "Choose one owner and one budget period. This maps to exactly one provider budget level and one daily/lifetime amount.",
    }),
    field("campaign.dailyBudgetAmount", "Campaign daily budget", "BUDGET", "ADVERTISER_REQUIRED", null, {
      required: true,
      constraints: { minValue: 0.01 },
      appliesWhen: { fieldPath: "campaign.budgetMode", equals: "CAMPAIGN_DAILY" },
    }),
    field("campaign.lifetimeBudgetAmount", "Campaign lifetime budget", "BUDGET", "ADVERTISER_REQUIRED", null, {
      required: true,
      constraints: { minValue: 0.01 },
      appliesWhen: { fieldPath: "campaign.budgetMode", equals: "CAMPAIGN_LIFETIME" },
    }),
    field("adSets[0].dailyBudgetAmount", "Ad Set daily budget", "BUDGET", "ADVERTISER_REQUIRED", null, {
      required: true,
      constraints: { minValue: 0.01 },
      appliesWhen: { fieldPath: "campaign.budgetMode", equals: "AD_SET_DAILY" },
    }),
    field("adSets[0].lifetimeBudgetAmount", "Ad Set lifetime budget", "BUDGET", "ADVERTISER_REQUIRED", null, {
      required: true,
      constraints: { minValue: 0.01 },
      appliesWhen: { fieldPath: "campaign.budgetMode", equals: "AD_SET_LIFETIME" },
    }),
    field("adSets[0].budget.currencyCode", "Ad Account currency", "BUDGET", "ACCOUNT_LOOKUP_REQUIRED", null, {
      required: true,
      note: "Resolve from the selected Meta Ad Account. API budget values are converted to account minor currency units.",
    }),
    field("adSets[0].optimizationGoal", "Conversion focus / optimization goal", "AD_SET", "AI_PROPOSABLE", resolution.selectedOptimizationIntent, {
      required: true,
      constraints: { acceptedValues: resolution.allowedOptimizationOptions.map((item) => item.value) },
      note: "This is separate from the Meta campaign objective and is selected only from options compatible with the mapped objective and destination.",
      requiresConfirmation: true,
    }),
    field("adSets[0].billingEvent", "Billing event", "AD_SET", "ACCOUNT_LOOKUP_REQUIRED", null, {
      required: true,
      note: "Load allowed events from the server-side Meta billing capability matrix for the selected, owner-verified Ad Account, API version, objective and optimization goal. Never accept a guessed billing event.",
    }),
    field("adSets[0].bidStrategy", "Bid strategy", "AD_SET", "ADVERTISER_REQUIRED", null, {
      constraints: { acceptedValues: resolution.allowedBiddingStrategies.map((item) => item.value) },
      note: "Choose only a bidding strategy currently returned by the capability registry for this objective and optimization goal.",
    }),
    field("adSets[0].bidAmountInput", "Bid amount / cost cap", "AD_SET", "ADVERTISER_REQUIRED", null, {
      constraints: { minValue: 0.01 },
      note: "Required only for bid strategies that require an advertiser-set bid or cost cap. Units must be normalized using the Ad Account currency.",
    }),
    field("adSets[0].bidConstraints.roasAverageFloor", "Minimum ROAS constraint", "AD_SET", "ADVERTISER_REQUIRED", null, {
      constraints: { minValue: 0.01 },
      note: "Required only when the chosen Meta bid strategy and optimization goal support a minimum ROAS target.",
    }),
    field("adSets[0].schedule.startTime", "Start time", "AD_SET", "ADVERTISER_REQUIRED", null, {
      note: "Optional unless chosen budget/delivery setup requires a schedule.",
    }),
    field("adSets[0].schedule.endTime", "End time", "AD_SET", "ADVERTISER_REQUIRED", null),
    field("adSets[0].destinationType", "Destination type", "AD_SET", "AI_PROPOSABLE", destination, {
      required: true,
      constraints: { acceptedValues: ["WEBSITE", "INSTANT_FORM"] },
      note: "Choose Website or a Page-owned Instant Form. Messaging and App Store destinations are not enabled in this onboarding slice.",
    }),
    field("adSets[0].targeting.includedGeoLocations", "Included geographic locations", "TARGETING", "AI_PROPOSABLE", blueprint.targeting.includedLocations.map((item) => item.name), {
      required: true,
      evidenceIds: [...new Set(blueprint.targeting.includedLocations.flatMap((item) => item.evidenceIds))],
      requiresConfirmation: true,
      note: "Advertiser must confirm intended included locations. These are search terms, not Meta targeting keys.",
    }),
    field("adSets[0].targeting.excludedGeoLocations", "Excluded geographic locations", "TARGETING", "AI_PROPOSABLE", blueprint.targeting.excludedLocations.map((item) => item.name), {
      evidenceIds: [...new Set(blueprint.targeting.excludedLocations.flatMap((item) => item.evidenceIds))],
      requiresConfirmation: true,
      note: "Advertiser must confirm exclusions. These are search terms, not Meta targeting keys.",
    }),
    field("adSets[0].targeting.includedGeoResourceIds", "Resolved included Meta geo resources", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
      required: true,
      note: "Resolve included country, region, city or ZIP resources through Meta targeting search after advertiser confirmation.",
    }),
    field("adSets[0].targeting.excludedGeoResourceIds", "Resolved excluded Meta geo resources", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
      note: "Resolve excluded country, region, city or ZIP resources through Meta targeting search after advertiser confirmation.",
    }),
    field("adSets[0].targeting.locationTypes", "Location presence type", "TARGETING", "ADVERTISER_REQUIRED", [], {
      constraints: { acceptedValues: ["home", "recent", "travel_in"] },
      note: "Optional Meta location_types choice. Select the presence/recency behaviour the advertiser intends; do not infer it from the business address.",
    }),
    field("adSets[0].targeting.audienceThemes", "Audience themes", "TARGETING", "AI_PROPOSABLE", blueprint.strategy.audiences.map((item) => item.name), {
      evidenceIds: [...new Set(blueprint.strategy.audiences.flatMap((item) => item.evidenceIds))],
      note: "Suggestions for review only; do not translate themes directly into sensitive or protected-trait targeting.",
    }),
    field("adSets[0].targeting.includedCustomAudiences", "Included Custom Audiences", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
      note: "Select only eligible account-owned Custom Audiences returned by authenticated Meta lookups.",
    }),
    field("adSets[0].targeting.excludedCustomAudiences", "Excluded Custom Audiences", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
      note: "Select only eligible account-owned Custom Audiences. The same audience cannot be both included and excluded.",
    }),
    field("adSets[0].targeting.locales", "Language / locale targeting", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
      note: "Resolve Meta locale IDs through authenticated targeting search. Do not pass language names or invent locale IDs.",
    }),
    field("adSets[0].targeting.flexibleSpec", "Detailed targeting options", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
      note: "Resolve interests, behaviors and demographic options through Meta targeting search. Only provider-returned IDs may be used; category and policy restrictions must be applied.",
    }),
    field("adSets[0].targeting.educationStatuses", "Education status targeting", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
      note: "Optional provider-returned demographic IDs. Do not expose when restricted by Special Ad Category or current policy.",
    }),
    field("adSets[0].targeting.relationshipStatuses", "Relationship status targeting", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
      note: "Optional provider-returned demographic IDs. Do not expose when restricted by Special Ad Category or current policy.",
    }),
    field("adSets[0].targeting.collegeYears", "College year targeting", "TARGETING", "ACCOUNT_LOOKUP_REQUIRED", null, {
      note: "Optional provider-returned demographic IDs. Do not expose when restricted by Special Ad Category or current policy.",
    }),
    field("adSets[0].targeting.ageMin", "Minimum age", "TARGETING", "ADVERTISER_REQUIRED", null, {
      constraints: { minValue: 18, maxValue: 65 },
      note: "Optional explicit hard age restriction. Never infer age from the business profile; restricted Meta categories can prohibit this field.",
    }),
    field("adSets[0].targeting.ageMax", "Maximum age", "TARGETING", "ADVERTISER_REQUIRED", null, {
      constraints: { minValue: 18, maxValue: 65 },
      note: "Optional explicit hard age restriction. Never infer age from the business profile; restricted Meta categories can prohibit this field.",
    }),
    field("adSets[0].targeting.genders", "Gender restrictions", "TARGETING", "ADVERTISER_REQUIRED", [], {
      constraints: { maxItems: 2, acceptedValues: ["1", "2"] },
      note: "Optional advertiser-supplied provider values (1=male, 2=female). Do not infer or recommend protected-trait targeting. Some Meta categories prohibit this field.",
    }),
    field("adSets[0].targeting.advantageAgeRangeMin", "Advantage+ age suggestion minimum", "TARGETING", "ADVERTISER_REQUIRED", null, {
      constraints: { minValue: 18, maxValue: 65 },
      appliesWhen: { fieldPath: "adSets[0].advantageAudience.enabled", equals: true, required: false },
      note: "Optional Advantage+ age suggestion, not a hard targeting restriction. Must be an advertiser choice.",
    }),
    field("adSets[0].targeting.advantageAgeRangeMax", "Advantage+ age suggestion maximum", "TARGETING", "ADVERTISER_REQUIRED", null, {
      constraints: { minValue: 18, maxValue: 65 },
      appliesWhen: { fieldPath: "adSets[0].advantageAudience.enabled", equals: true, required: false },
      note: "Optional Advantage+ age suggestion, not a hard targeting restriction. Must be an advertiser choice.",
    }),
    field("ads[0].identity.pageId", "Facebook Page identity", "CREATIVE", "ACCOUNT_LOOKUP_REQUIRED", null, {
      required: true,
      note: "Resolve a Page the authenticated user can advertise for. The selected Page also populates Ad Set promoted_object.page_id when the objective/destination requires it.",
    }),
    field("ads[0].identity.instagramActorId", "Instagram identity", "CREATIVE", "ACCOUNT_LOOKUP_REQUIRED", null, {
      note: "Resolve an eligible linked identity when required by the selected placement.",
    }),
    field("ads[0].measurement.pixelOrDatasetId", "Pixel / Dataset", "MEASUREMENT", "ACCOUNT_LOOKUP_REQUIRED", null, {
      required: destination === "WEBSITE" && resolution.selectedOptimizationIntent === "OFFSITE_CONVERSIONS",
      note: "Resolve an eligible account-owned Pixel/Dataset for website conversion use cases. The provider mapper places it in Ad Set promoted_object.pixel_id; existence does not prove event health.",
    }),
    field("ads[0].measurement.conversionEvent", "Standard conversion event", "MEASUREMENT", "ACCOUNT_LOOKUP_REQUIRED", null, {
      note: "Optional alternative to a selected Meta Custom Conversion. When website conversion optimization is used, preflight requires one of these two measurement choices and an eligible Pixel/Dataset.",
    }),
    field("ads[0].measurement.customConversionId", "Meta Custom Conversion", "MEASUREMENT", "ACCOUNT_LOOKUP_REQUIRED", null, {
      note: "Optional alternative to a standard conversion event. Choose an active Custom Conversion belonging to the selected Pixel/Dataset and Ad Account.",
    }),
    field("ads[0].destination.url", "Website destination URL", "AD", "ADVERTISER_REQUIRED", destination === "WEBSITE" ? blueprint.businessProfile.websiteUrl : null, {
      required: destination === "WEBSITE",
      requiresConfirmation: destination === "WEBSITE",
      source: destination === "WEBSITE" ? "BUSINESS_PROFILE" : undefined,
      note: "Advertiser confirms the exact HTTPS destination. Validate destination compatibility again immediately before create.",
    }),
    field("ads[0].destination.instantFormId", "Page-owned Instant Form", "CREATIVE", "ACCOUNT_LOOKUP_REQUIRED", null, {
      required: destination === "INSTANT_FORM",
      note: "Must be selected from forms owned by the selected Page.",
    }),
    field("ads[0].creative.format", "Creative format", "CREATIVE", guardedCandidate ? "SYSTEM_DERIVED" : "UNSUPPORTED", creativeFormat || recommendation.creativeApproach, {
      required: true,
      editable: false,
      note: guardedCandidate
        ? creativeFormat === "SINGLE_VIDEO"
          ? "Single Video is available only for a compatible Website or Page-owned Instant Form combination. The selected video must be processed by Meta and have an HTTPS thumbnail before creative validation; live creation remains behind META_VIDEO_LIVE_CREATION_ENABLED."
          : "Single Image is available only for combinations in the guarded Meta objective/optimization/destination matrix."
        : "This Meta creative format or objective/optimization/destination combination is not enabled in the current onboarding handoff. Carousel and Catalog require their separate integration milestones.",
    }),
    field("ads[0].creative.primaryText", "Primary text", "CREATIVE", "AI_PROPOSABLE", blueprint.messaging.primaryTexts[0] ?? null, {
      required: true,
      evidenceIds: blueprint.messaging.evidenceIds,
    }),
    field("ads[0].creative.headline", "Headline", "CREATIVE", "AI_PROPOSABLE", blueprint.messaging.headlines[0] ?? null, {
      required: true,
      evidenceIds: blueprint.messaging.evidenceIds,
    }),
    field("ads[0].creative.description", "Description", "CREATIVE", "AI_PROPOSABLE", blueprint.messaging.descriptions[0] ?? null, {
      evidenceIds: blueprint.messaging.evidenceIds,
    }),
    field("ads[0].creative.callToAction", "Call to action", "CREATIVE", "ADVERTISER_REQUIRED", null, {
      required: true,
      constraints: { acceptedValues: ["LEARN_MORE", "SHOP_NOW", "SIGN_UP", "CONTACT_US", "GET_QUOTE", "DOWNLOAD", "INSTALL_MOBILE_APP", "APPLY_NOW", "SUBSCRIBE", "MESSAGE_PAGE", "INSTAGRAM_MESSAGE", "WHATSAPP_MESSAGE"] },
      note: "Choose a CTA compatible with the selected destination and objective.",
    }),
    ...(creativeFormat === "SINGLE_VIDEO"
      ? [
          field("ads[0].creative.video", "Meta account video asset", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", null, {
            required: true,
            note: "Select a processed video owned by the selected Meta Ad Account, or upload a private Asset Library VIDEO after explicit confirmation. The provider video ID and its HTTPS thumbnail are passed together to the native AdCreative DTO.",
          }),
        ]
      : [
          field("ads[0].creative.image", "Meta account image asset", "ASSET", "ACCOUNT_LOOKUP_REQUIRED", null, {
            required: true,
            note: "Select an image already uploaded to the selected Meta Ad Account. The selected provider image hash is passed directly to the native AdCreative DTO.",
          }),
        ]),
    field("adSets[0].advantageAudience.enabled", "Advantage+ audience", "AD_SET", "ADVERTISER_REQUIRED", null, {
      note: "Choose explicitly whether Meta may use Advantage+ audience controls. This is not inferred by AI.",
    }),
    field("adSets[0].advantageAudience.ageAsSuggestion", "Treat age as a suggestion", "AD_SET", "ADVERTISER_REQUIRED", null, {
      appliesWhen: { fieldPath: "adSets[0].advantageAudience.enabled", equals: true, required: false },
    }),
    field("adSets[0].advantageAudience.genderAsSuggestion", "Treat gender as a suggestion", "AD_SET", "ADVERTISER_REQUIRED", null, {
      appliesWhen: { fieldPath: "adSets[0].advantageAudience.enabled", equals: true, required: false },
    }),
    field("adSets[0].advantageAudience.customAudienceExpansion", "Custom Audience expansion", "AD_SET", "ADVERTISER_REQUIRED", null, {
      appliesWhen: { fieldPath: "adSets[0].advantageAudience.enabled", equals: true, required: false },
    }),
    field("adSets[0].advantageAudience.lookalikeExpansion", "Lookalike expansion", "AD_SET", "ADVERTISER_REQUIRED", null, {
      appliesWhen: { fieldPath: "adSets[0].advantageAudience.enabled", equals: true, required: false },
    }),
    field("adSets[0].placements.deviceExpansion", "Placement device expansion", "AD_SET", "ADVERTISER_REQUIRED", null, {
      note: "Optional provider-supported placement expansion. Confirm it explicitly.",
    }),
    field("adSets[0].placements.mode", "Placement mode", "AD_SET", "ADVERTISER_REQUIRED", null, {
      required: true,
      constraints: { acceptedValues: ["AUTOMATIC", "MANUAL"] },
      note: "Automatic placements are the default only after the advertiser explicitly chooses AUTOMATIC. Manual mode requires at least one publisher platform.",
    }),
    field("adSets[0].placements.publisherPlatforms", "Manual publisher platforms", "AD_SET", "ADVERTISER_REQUIRED", [], {
      required: true,
      constraints: { minItems: 1, acceptedValues: ["facebook", "instagram", "audience_network", "messenger"] },
      appliesWhen: { fieldPath: "adSets[0].placements.mode", equals: "MANUAL" },
    }),
    field("adSets[0].placements.facebookPositions", "Facebook placements", "AD_SET", "ADVERTISER_REQUIRED", [], {
      constraints: { acceptedValues: ["feed", "story", "video_feeds", "right_hand_column", "marketplace", "instream_video", "facebook_reels"] },
      appliesWhen: { fieldPath: "adSets[0].placements.mode", equals: "MANUAL", required: false },
    }),
    field("adSets[0].placements.instagramPositions", "Instagram placements", "AD_SET", "ADVERTISER_REQUIRED", [], {
      constraints: { acceptedValues: ["stream", "story", "reels", "profile_feed", "ig_search", "profile_reels"] },
      appliesWhen: { fieldPath: "adSets[0].placements.mode", equals: "MANUAL", required: false },
    }),
    field("adSets[0].placements.audienceNetworkPositions", "Audience Network placements", "AD_SET", "ADVERTISER_REQUIRED", [], {
      constraints: { acceptedValues: ["classic", "instream_video", "rewarded_video"] },
      appliesWhen: { fieldPath: "adSets[0].placements.mode", equals: "MANUAL", required: false },
    }),
    field("adSets[0].placements.messengerPositions", "Messenger placements", "AD_SET", "ADVERTISER_REQUIRED", [], {
      constraints: { acceptedValues: ["messenger_home", "sponsored_messages"] },
      appliesWhen: { fieldPath: "adSets[0].placements.mode", equals: "MANUAL", required: false },
    }),
    field("adSets[0].placements.devicePlatforms", "Placement device platforms", "AD_SET", "ADVERTISER_REQUIRED", [], {
      constraints: { acceptedValues: ["mobile", "desktop"] },
      appliesWhen: { fieldPath: "adSets[0].placements.mode", equals: "MANUAL", required: false },
    }),

    ...(!guardedCandidate ? [
      field("provider.liveCreateGate", "Live-create compatibility", "CAMPAIGN", "UNSUPPORTED", null, {
        required: true,
        note: "This objective, optimization goal and destination is not in the currently guarded Meta live-creation allowlist.",
      }),
    ] : []),
  ];
}


function hasDraftValue(value: ProviderDraftFieldValue): boolean {
  return value !== null && !(Array.isArray(value) && value.length === 0) &&
    !(typeof value === "string" && value.trim().length === 0);
}


function applyProviderDraftCrossFieldRules(
  provider: AiCampaignSetupProvider,
  fields: ProviderDraftField[],
): ProviderDraftField[] {
  const updated = fields.map((item) => ({ ...item }));
  const updateField = (
    path: string,
    transform: (field: ProviderDraftField) => ProviderDraftField,
  ) => {
    const index = updated.findIndex((item) => item.path === path);
    if (index >= 0) {
    const current = updated[index];
    if (current) updated[index] = transform(current);
    }
  };
  const valueOf = (path: string): ProviderDraftFieldValue =>
    updated.find((item) => item.path === path)?.value ?? null;

  if (provider === "googleAds") {
    if (valueOf("campaign.channelType") === "DEMAND_GEN") {
      const format = valueOf("adCreativeDraft.format");
      const landscapeValue = valueOf("adCreativeDraft.marketingImageAssetResourceNames");
      const squareValue = valueOf("adCreativeDraft.squareMarketingImageAssetResourceNames");
      const headlineValue = valueOf("adCreativeDraft.headlines");
      const descriptionValue = valueOf("adCreativeDraft.descriptions");
      const headlineCount = Array.isArray(headlineValue) ? headlineValue.filter((value) => typeof value === "string" && value.trim()).length : 0;
      const descriptionCount = Array.isArray(descriptionValue) ? descriptionValue.filter((value) => typeof value === "string" && value.trim()).length : 0;
      const landscapeCount = Array.isArray(landscapeValue) ? landscapeValue.length : 0;
      const squareCount = Array.isArray(squareValue) ? squareValue.length : 0;
      const messages: string[] = [];
      if (format === "MULTI_ASSET") {
        if (landscapeCount + squareCount === 0) messages.push("Demand Gen multi-asset ads require at least one landscape or square marketing image.");
        if (headlineCount < 1) messages.push("Demand Gen multi-asset ads require at least one headline.");
        if (descriptionCount < 1) messages.push("Demand Gen multi-asset ads require at least one description.");
      } else if (format === "VIDEO_RESPONSIVE") {
        if (headlineCount < 1) messages.push("Demand Gen responsive-video ads require at least one headline.");
        if (descriptionCount < 1) messages.push("Demand Gen responsive-video ads require at least one description.");
      }
      updateField("adCreativeDraft.format", (item) => {
        const existingMessages = item.validationMessages?.filter((entry) => !entry.startsWith("Demand Gen ")) ?? [];
        if (messages.length) {
          return { ...item, state: "INVALID", blocking: true, validationMessages: [...existingMessages, ...messages] };
        }
        const hadDemandGenErrors = item.validationMessages?.some((entry) => entry.startsWith("Demand Gen ")) ?? false;
        return {
          ...item,
          state: hadDemandGenErrors ? "PROPOSED" : item.state,
          blocking: hadDemandGenErrors ? false : item.blocking,
          validationMessages: existingMessages.length ? existingMessages : undefined,
        };
      });
    }
    const finalUrlExpansion = valueOf("campaign.assetAutomation.finalUrlExpansionEnabled");
    const textCustomizationPath = "campaign.assetAutomation.textAssetCustomizationEnabled";
    if (finalUrlExpansion === true && valueOf(textCustomizationPath) === false) {
      updateField(textCustomizationPath, (item) => ({
        ...item,
        state: "INVALID",
        blocking: true,
        validationMessages: [
          "Text asset customization cannot be disabled while Final URL expansion is enabled.",
        ],
      }));
    } else {
      updateField(textCustomizationPath, (item) => ({
        ...item,
        validationMessages: item.validationMessages?.filter((message) =>
          !message.includes("Text asset customization cannot be disabled"),
        ),
        state: item.state === "INVALID" && item.validationMessages?.some((message) =>
          message.includes("Text asset customization cannot be disabled"),
        ) ? (hasDraftValue(item.value) ? "PROPOSED" : "MISSING") : item.state,
        blocking: item.state === "INVALID" && item.validationMessages?.some((message) =>
          message.includes("Text asset customization cannot be disabled"),
        ) ? false : item.blocking,
      }));
    }
  }

  const schedulePairs = provider === "googleAds"
    ? [["campaign.schedule.startDate", "campaign.schedule.endDate"] as const]
    : [["adSets[0].schedule.startTime", "adSets[0].schedule.endTime"] as const];
  for (const [startPath, endPath] of schedulePairs) {
    const startValue = valueOf(startPath);
    const endValue = valueOf(endPath);
    const startTime = typeof startValue === "string" ? Date.parse(startValue) : Number.NaN;
    const endTime = typeof endValue === "string" ? Date.parse(endValue) : Number.NaN;
    const invalidOrder = Number.isFinite(startTime) && Number.isFinite(endTime) && endTime <= startTime;
    updateField(endPath, (item) => {
      const existingMessages = item.validationMessages?.filter((message) =>
        !message.includes("must be later than the start"),
      ) ?? [];
      if (!invalidOrder) {
        return {
          ...item,
          validationMessages: existingMessages.length ? existingMessages : undefined,
          state: item.state === "INVALID" && item.validationMessages?.some((message) =>
            message.includes("must be later than the start"),
          ) ? (hasDraftValue(item.value) ? "PROPOSED" : "MISSING") : item.state,
          blocking: item.state === "INVALID" && item.validationMessages?.some((message) =>
            message.includes("must be later than the start"),
          ) ? false : item.blocking,
        };
      }
      return {
        ...item,
        state: "INVALID",
        blocking: true,
        validationMessages: [...existingMessages, "End date/time must be later than the start date/time."],
      };
    });
  }

  if (provider === "metaAds") {
    const budgetMode = valueOf("campaign.budgetMode");
    const lifetimeBudget = budgetMode === "CAMPAIGN_LIFETIME" || budgetMode === "AD_SET_LIFETIME";
    updateField("adSets[0].schedule.endTime", (item) => {
      if (!lifetimeBudget) {
        const hasLifetimeMessage = item.validationMessages?.some((message) =>
          message.includes("required for a lifetime budget"),
        );
        return {
          ...item,
          required: false,
          state: hasLifetimeMessage ? (hasDraftValue(item.value) ? "PROPOSED" : "MISSING") : item.state,
          blocking: hasLifetimeMessage ? false : item.blocking,
          validationMessages: hasLifetimeMessage
            ? item.validationMessages?.filter((message) => !message.includes("required for a lifetime budget"))
            : item.validationMessages,
        };
      }
      const missing = !hasDraftValue(item.value);
      const existingMessages = item.validationMessages?.filter((message) =>
        !message.includes("required for a lifetime budget"),
      ) ?? [];
      return {
        ...item,
        required: true,
        state: missing ? "MISSING" : item.state,
        blocking: missing || item.blocking,
        validationMessages: missing
          ? [...existingMessages, "An end date/time is required when using a lifetime budget."]
          : existingMessages.length ? existingMessages : undefined,
      };
    });

    const ageMin = valueOf("adSets[0].targeting.ageMin");
    const ageMax = valueOf("adSets[0].targeting.ageMax");
    const advantageAgeMin = valueOf("adSets[0].targeting.advantageAgeRangeMin");
    const advantageAgeMax = valueOf("adSets[0].targeting.advantageAgeRangeMax");
    const validateAgePair = (maxPath: string, min: ProviderDraftFieldValue, max: ProviderDraftFieldValue) => {
      const invalid = typeof min === "number" && typeof max === "number" && min > max;
      updateField(maxPath, (item) => {
        const existingMessages = item.validationMessages?.filter((message) =>
          !message.includes("minimum age cannot exceed maximum age"),
        ) ?? [];
        if (!invalid) {
          return {
            ...item,
            validationMessages: existingMessages.length ? existingMessages : undefined,
            state: item.state === "INVALID" && item.validationMessages?.some((message) =>
              message.includes("minimum age cannot exceed maximum age"),
            ) ? "PROPOSED" : item.state,
            blocking: item.state === "INVALID" && item.validationMessages?.some((message) =>
              message.includes("minimum age cannot exceed maximum age"),
            ) ? false : item.blocking,
          };
        }
        return {
          ...item,
          state: "INVALID",
          blocking: true,
          validationMessages: [...existingMessages, "The minimum age cannot exceed the maximum age."],
        };
      });
    };
    validateAgePair("adSets[0].targeting.ageMax", ageMin, ageMax);
    validateAgePair("adSets[0].targeting.advantageAgeRangeMax", advantageAgeMin, advantageAgeMax);

    const destinationType = valueOf("adSets[0].destinationType");
    const optimizationGoal = String(valueOf("adSets[0].optimizationGoal") ?? "").toUpperCase();
    const websiteDestination = destinationType === "WEBSITE";
    const instantFormDestination = destinationType === "INSTANT_FORM";
    const websiteConversionRequired = websiteDestination &&
      ["OFFSITE_CONVERSIONS", "VALUE"].includes(optimizationGoal);
    const hasCustomConversion = hasDraftValue(valueOf("ads[0].measurement.customConversionId"));

    updateField("ads[0].destination.url", (item) => {
      if (!websiteDestination) {
        return {
          ...item,
          required: false,
          state: "NOT_APPLICABLE",
          blocking: false,
          editable: false,
          requiresConfirmation: false,
          validationMessages: undefined,
        };
      }
      const missing = !hasDraftValue(item.value);
      const errors = getConstraintErrors(item.value, item.constraints);
      return {
        ...item,
        required: true,
        state: missing ? "MISSING" : errors.length ? "INVALID" : "PROPOSED",
        blocking: missing || errors.length > 0,
        editable: true,
        requiresConfirmation: !missing && item.source !== "USER_INPUT",
        ...(errors.length ? { validationMessages: errors } : { validationMessages: undefined }),
      };
    });

    updateField("ads[0].destination.instantFormId", (item) => {
      if (!instantFormDestination) {
        return {
          ...item,
          required: false,
          state: "NOT_APPLICABLE",
          blocking: false,
          editable: false,
          requiresConfirmation: false,
          validationMessages: undefined,
        };
      }
      const missing = !hasDraftValue(item.value);
      const errors = getConstraintErrors(item.value, item.constraints);
      return {
        ...item,
        required: true,
        state: missing ? "LOOKUP_PENDING" : errors.length ? "INVALID" : "RESOLVED",
        blocking: missing || errors.length > 0,
        editable: Boolean(item.options?.length),
        requiresConfirmation: false,
        ...(errors.length ? { validationMessages: errors } : { validationMessages: undefined }),
        note: "Select an active Instant Form owned by the selected Facebook Page.",
      };
    });

    updateField("ads[0].measurement.pixelOrDatasetId", (item) => {
      if (!websiteConversionRequired) {
        return {
          ...item,
          required: false,
          state: "NOT_APPLICABLE",
          blocking: false,
          editable: false,
          requiresConfirmation: false,
          validationMessages: undefined,
        };
      }
      const missing = !hasDraftValue(item.value);
      const errors = getConstraintErrors(item.value, item.constraints);
      return {
        ...item,
        required: true,
        state: missing ? "LOOKUP_PENDING" : errors.length ? "INVALID" : "RESOLVED",
        blocking: missing || errors.length > 0,
        editable: Boolean(item.options?.length),
        requiresConfirmation: false,
        ...(errors.length ? { validationMessages: errors } : { validationMessages: undefined }),
        note: "Website conversion optimization requires a Pixel/Dataset returned for the selected Ad Account.",
      };
    });

    updateField("ads[0].measurement.conversionEvent", (item) => {
      if (!websiteConversionRequired) {
        return {
          ...item,
          required: false,
          state: "NOT_APPLICABLE",
          blocking: false,
          editable: false,
          requiresConfirmation: false,
          validationMessages: undefined,
        };
      }
      const missing = !hasDraftValue(item.value);
      const errors = getConstraintErrors(item.value, item.constraints);
      return {
        ...item,
        required: !hasCustomConversion,
        state: missing ? "LOOKUP_PENDING" : errors.length ? "INVALID" : "RESOLVED",
        blocking: !hasCustomConversion && (missing || errors.length > 0),
        editable: Boolean(item.options?.length),
        requiresConfirmation: false,
        ...(errors.length ? { validationMessages: errors } : { validationMessages: undefined }),
        note: "Choose a standard event unless an eligible Custom Conversion is selected. At least one measurement choice is required for website conversion optimization.",
      };
    });

    updateField("ads[0].measurement.customConversionId", (item) => {
      if (!websiteConversionRequired) {
        return {
          ...item,
          required: false,
          state: "NOT_APPLICABLE",
          blocking: false,
          editable: false,
          requiresConfirmation: false,
          validationMessages: undefined,
        };
      }
      const hasValue = hasDraftValue(item.value);
      const errors = getConstraintErrors(item.value, item.constraints);
      return {
        ...item,
        required: false,
        state: hasValue ? errors.length ? "INVALID" : "RESOLVED" : "MISSING",
        blocking: errors.length > 0,
        editable: Boolean(item.options?.length),
        requiresConfirmation: false,
        ...(errors.length ? { validationMessages: errors } : { validationMessages: undefined }),
      };
    });

    const categoryDeclaration = valueOf("campaign.specialAdCategoryDeclaration");
    const selectedSpecialCategories = valueOf("campaign.specialAdCategories");
    const hasRestrictedSpecialCategory = Array.isArray(selectedSpecialCategories) &&
      selectedSpecialCategories.some((category) =>
        typeof category === "string" && META_RESTRICTED_AUDIENCE_CATEGORIES.has(category.toUpperCase()),
      );
    const categoryDecisionPending =
      categoryDeclaration === null ||
      (categoryDeclaration === "CATEGORIES_APPLY" &&
        (!Array.isArray(selectedSpecialCategories) || selectedSpecialCategories.length === 0));

    const categoryConditionalPaths = [
      "adSets[0].targeting.ageMin",
      "adSets[0].targeting.ageMax",
      "adSets[0].targeting.genders",
      "adSets[0].targeting.advantageAgeRangeMin",
      "adSets[0].targeting.advantageAgeRangeMax",
      "adSets[0].targeting.flexibleSpec",
      "adSets[0].targeting.educationStatuses",
      "adSets[0].targeting.relationshipStatuses",
      "adSets[0].targeting.collegeYears",
      "adSets[0].placements.deviceExpansion",
      "adSets[0].advantageAudience.ageAsSuggestion",
      "adSets[0].advantageAudience.genderAsSuggestion",
    ];

    for (const restrictedPath of categoryConditionalPaths) {
      updateField(restrictedPath, (item) => {
        if (categoryDecisionPending) {
          return {
            ...item,
            value: Array.isArray(item.value) ? [] : null,
            required: false,
            state: "CONDITIONAL",
            blocking: false,
            editable: false,
            requiresConfirmation: false,
            validationMessages: undefined,
            note: "Choose whether a Special Ad Category applies and select the applicable category before configuring this targeting option.",
          };
        }

        if (hasRestrictedSpecialCategory) {
          return {
            ...item,
            value: Array.isArray(item.value) ? [] : null,
            required: false,
            state: "NOT_APPLICABLE",
            blocking: false,
            editable: false,
            requiresConfirmation: false,
            validationMessages: undefined,
            note: "This targeting option is unavailable for Housing, Employment, Credit and Financial Products & Services Special Ad Categories.",
          };
        }

        const hasValue = hasDraftValue(item.value);
        const isLookup = item.requirement === "ACCOUNT_LOOKUP_REQUIRED";
        const validationMessages = item.validationMessages ?? [];
        const constraintErrors = getConstraintErrors(item.value, item.constraints);
        const hasValidationErrors = validationMessages.length > 0 || constraintErrors.length > 0;
        return {
          ...item,
          required: false,
          state: hasValidationErrors ? "INVALID" : isLookup ? "LOOKUP_PENDING" : hasValue ? "PROPOSED" : "MISSING",
          blocking: hasValidationErrors,
          editable: (isLookup && Boolean(item.options?.length)) ||
            (item.resource !== "ASSET" &&
              item.requirement !== "SYSTEM_DERIVED" &&
              item.requirement !== "ACCOUNT_LOOKUP_REQUIRED" &&
              item.requirement !== "UNSUPPORTED"),
          requiresConfirmation: item.requirement === "AI_PROPOSABLE" && hasValue,
          validationMessages: hasValidationErrors
            ? [...new Set([...validationMessages, ...constraintErrors])]
            : undefined,
          note: "Optional only where permitted by the selected Meta objective, Special Ad Category and account policy.",
        };
      });
    }

    const strategy = valueOf("adSets[0].bidStrategy");
    const rules = [
      {
        path: "adSets[0].bidAmountInput",
        requiredFor: ["LOWEST_COST_WITH_BID_CAP", "COST_CAP"],
      },
      {
        path: "adSets[0].bidConstraints.roasAverageFloor",
        requiredFor: ["LOWEST_COST_WITH_MIN_ROAS"],
      },
    ] as const;

    for (const rule of rules) {
      updateField(rule.path, (item) => {
        if (strategy === null) {
          return {
            ...item,
            required: false,
            state: "CONDITIONAL",
            blocking: false,
            editable: false,
            requiresConfirmation: false,
          };
        }
        if (!(rule.requiredFor as readonly string[]).includes(String(strategy))) {
          return {
            ...item,
            required: false,
            state: "NOT_APPLICABLE",
            blocking: false,
            editable: false,
            requiresConfirmation: false,
            validationMessages: undefined,
          };
        }
        const missing = !hasDraftValue(item.value);
        const errors = getConstraintErrors(item.value, item.constraints);
        return {
          ...item,
          required: true,
          state: missing ? "MISSING" : errors.length ? "INVALID" : "PROPOSED",
          blocking: missing || errors.length > 0,
          editable: true,
          requiresConfirmation: false,
          ...(errors.length ? { validationMessages: errors } : { validationMessages: undefined }),
        };
      });
    }
  }

  return updated;
}

function buildProviderDraftReadiness(
  status: ProviderDraftStatus,
  fields: ProviderDraftField[],
): ProviderDraftReadiness {
  const blockingFieldPaths = fields.filter((item) => item.blocking).map((item) => item.path);
  const lookupPendingFieldPaths = fields
    .filter((item) => item.required && item.requirement === "ACCOUNT_LOOKUP_REQUIRED" && !hasDraftValue(item.value))
    .map((item) => item.path);
  const confirmationFieldPaths = fields
    .filter((item) => item.requiresConfirmation && hasDraftValue(item.value))
    .map((item) => item.path);

  let state: ProviderDraftReadinessState;
  if (status === "NOT_SELECTED") state = "NOT_SELECTED";
  else if (status === "NOT_RECOMMENDED") state = "NOT_RECOMMENDED";
  else if (status === "PREVIEW_ONLY") state = "PREVIEW_ONLY";
  else if (status === "BLOCKED") state = "BLOCKED";
  else if (lookupPendingFieldPaths.length > 0) state = status === "CONFIGURING" ? "WAITING_FOR_RESOURCES" : "WAITING_FOR_ACCOUNT";
  else if (blockingFieldPaths.length > 0 || confirmationFieldPaths.length > 0) state = "NEEDS_REVIEW";
  else state = "READY_FOR_PROVIDER_PREFLIGHT";

  return {
    state,
    canRunProviderValidation: state === "READY_FOR_PROVIDER_PREFLIGHT",
    canCreateCampaign: false,
    blockingFieldPaths,
    lookupPendingFieldPaths,
    confirmationFieldPaths,
  };
}

function buildProviderDraft(
  blueprint: AiCampaignBlueprint,
  capabilityResolution: AiCampaignCapabilityResolution,
  provider: AiCampaignSetupProvider,
): ProviderCampaignDraft {
  const capability = capabilityResolution.providers[provider];
  const reasons = [...capability.reasons];
  let status: ProviderDraftStatus;

  if (capability.status === "NOT_SELECTED") status = "NOT_SELECTED";
  else if (capability.status === "NOT_RECOMMENDED") status = "NOT_RECOMMENDED";
  else if (capability.status === "UNSUPPORTED") status = "BLOCKED";
  else if (provider === "metaAds") {
    status = isMetaGuardedLiveCandidate(blueprint, capability) ? "NEEDS_ACCOUNT" : "PREVIEW_ONLY";
  } else if (capability.createOperationStatus !== "IMPLEMENTED_IN_SOURCE") {
    status = "PREVIEW_ONLY";
  } else {
    status = "NEEDS_ACCOUNT";
  }

  const campaignType = capability.builderCampaignType;
  const fields = provider === "googleAds"
    ? (campaignType ? googleFields(blueprint, capability) : [])
    : campaignType ? metaFields(blueprint, capability) : [];
  if (provider === "googleAds" && !["SEARCH", "DISPLAY", "PERFORMANCE_MAX", "DEMAND_GEN", "APP"].includes(campaignType ?? "")) {
    if (status !== "NOT_SELECTED" && status !== "NOT_RECOMMENDED") status = "PREVIEW_ONLY";
    reasons.push("Complete provider-specific field coverage is not implemented for this Google campaign type; this draft is planning-only.");
  }
  if (provider === "metaAds" && status === "PREVIEW_ONLY") {
    reasons.push("Only the guarded Meta Single Image Website Sales/Traffic and Page-owned Instant Form Leads combinations may proceed to live preflight.");
  }

  const candidateFields = applyProviderDraftCrossFieldRules(
    provider,
    resolveConditionalDraftFields([...baseFields(blueprint, provider), ...fields]),
  );
  const seenFieldPaths = new Set<string>();
  const duplicateFieldPaths = new Set<string>();
  const allFields = candidateFields.filter((item) => {
    if (seenFieldPaths.has(item.path)) {
      duplicateFieldPaths.add(item.path);
      return false;
    }
    seenFieldPaths.add(item.path);
    return true;
  });
  if (duplicateFieldPaths.size > 0) {
    status = "BLOCKED";
    reasons.push("The provider draft contains duplicate field paths and cannot be reviewed safely: " + [...duplicateFieldPaths].join(", ") + ".");
  }
  if (allFields.some((item) => item.requirement === "UNSUPPORTED") &&
      status !== "NOT_SELECTED" && status !== "NOT_RECOMMENDED" && status !== "BLOCKED") {
    status = "PREVIEW_ONLY";
  }

  return {
    provider,
    status,
    capabilityId: capability.capabilityId,
    campaignType: capability.providerCampaignType,
    label: capability.label,
    apiVersion: capability.apiVersion,
    registryVersion: capability.registryVersion,
    resourceHierarchy: provider === "googleAds"
      ? campaignType === "PERFORMANCE_MAX"
        ? ["Google Ads Customer", "Campaign", "Asset Group", "Asset Group Assets / Signals", "Campaign Criteria"]
        : ["Google Ads Customer", "Campaign", "Ad Group", "Ad / Criteria"]
      : ["Meta Ad Account", "Campaign", "Ad Set", "Ad Creative", "Ad"],
    fields: allFields,
    readiness: buildProviderDraftReadiness(status, allFields),
    reasons: uniqueStrings(reasons),
    liveCreateScope: provider === "googleAds"
      ? capability.createOperationStatus === "IMPLEMENTED_IN_SOURCE" &&
        ["SEARCH", "DISPLAY", "PERFORMANCE_MAX", "DEMAND_GEN", "APP"].includes(campaignType ?? "")
        ? "REGISTRY_IMPLEMENTED" : "NOT_ENABLED"
      : isMetaGuardedLiveCandidate(blueprint, capability)
        ? blueprint.providerRecommendations.metaAds.creativeApproach.trim().toUpperCase() === "SINGLE_IMAGE"
          ? "GUARDED_META_SINGLE_IMAGE"
          : "GUARDED_META_FORMAT"
        : "NOT_ENABLED",
    accountConnectionRequired: status === "NEEDS_ACCOUNT",
    providerMutationAllowed: false,
  };
}

export interface ProviderDraftSelectedAccount {
  provider: AiCampaignSetupProvider;
  accountId: string;
  accountName: string;
  currency?: string | null;
  timezone?: string | null;
}

export function bindSelectedAccountToProviderDraft(
  draft: ProviderCampaignDraft,
  account: ProviderDraftSelectedAccount,
): ProviderCampaignDraft {
  if (draft.provider !== account.provider) {
    throw new Error("The selected advertising account provider does not match the provider draft.");
  }
  if (!account.accountId.trim() || !account.accountName.trim()) {
    throw new Error("The selected advertising account must have a valid ID and name.");
  }
  if (draft.status !== "NEEDS_ACCOUNT" && draft.status !== "CONFIGURING" && draft.status !== "PREVIEW_ONLY") {
    throw new Error("This provider draft is not eligible for selected-account binding.");
  }
  const nextStatus = draft.status === "PREVIEW_ONLY" ? "PREVIEW_ONLY" : "CONFIGURING";

  const previousAccountId = draft.fields.find((item) => item.path === "campaign.providerAccountId")?.value;
  const accountChanged = hasDraftValue(previousAccountId ?? null) && previousAccountId !== account.accountId.trim();
  const normalizedCurrency = account.currency?.trim().toUpperCase() ?? "";
  const validCurrency = /^[A-Z]{3}$/.test(normalizedCurrency);
  const normalizedTimezone = account.timezone?.trim() ?? "";

  const fields = draft.fields.map((item) => {
    if (
      accountChanged &&
      item.requirement === "ACCOUNT_LOOKUP_REQUIRED" &&
      !["campaign.providerAccountId", "campaign.accountTimeZone", "budget.currencyCode", "adSets[0].budget.currencyCode"].includes(item.path)
    ) {
      return {
        ...item,
        value: null,
        state: "LOOKUP_PENDING" as const,
        blocking: item.required,
        requiresConfirmation: false,
        editable: false,
        source: "ACCOUNT_LOOKUP" as const,
        options: [],
        constraints: { ...item.constraints, acceptedValues: undefined },
        validationMessages: undefined,
        note: "The selected advertising account changed. Re-resolve this resource under the newly selected account.",
      };
    }

    if (item.path === "campaign.providerAccountId") {
      return {
        ...item,
        value: account.accountId.trim(),
        state: "RESOLVED" as const,
        blocking: false,
        requiresConfirmation: false,
        editable: false,
        source: "ACCOUNT_LOOKUP" as const,
        note: `Resolved from the selected ${account.provider === "googleAds" ? "Google Ads customer" : "Meta Ad Account"}: ${account.accountName.trim()}.`,
        validationMessages: undefined,
      };
    }

    if (
      item.path === "budget.currencyCode" ||
      item.path === "adSets[0].budget.currencyCode"
    ) {
      if (!validCurrency) {
        return { ...item, value: null, state: "LOOKUP_PENDING" as const, blocking: item.required, requiresConfirmation: false, editable: false, source: "ACCOUNT_LOOKUP" as const, validationMessages: undefined, note: "The newly selected account did not provide a valid currency. Refresh account discovery before validating the campaign." };
      }
      return {
        ...item,
        value: normalizedCurrency,
        state: "RESOLVED" as const,
        blocking: false,
        requiresConfirmation: false,
        editable: false,
        source: "ACCOUNT_LOOKUP" as const,
        note: `Read-only currency resolved from the selected advertising account: ${normalizedCurrency}.`,
        validationMessages: undefined,
      };
    }

    if (item.path === "campaign.accountTimeZone") {
      if (!normalizedTimezone) {
        return accountChanged
          ? { ...item, value: null, state: "LOOKUP_PENDING" as const, blocking: item.required, requiresConfirmation: false, editable: false, source: "ACCOUNT_LOOKUP" as const, validationMessages: undefined, note: "The newly selected account did not provide a time zone. Refresh account discovery before using scheduled campaign dates." }
          : item;
      }
      return {
        ...item,
        value: normalizedTimezone,
        state: "RESOLVED" as const,
        blocking: false,
        requiresConfirmation: false,
        editable: false,
        source: "ACCOUNT_LOOKUP" as const,
        note: `Read-only time zone resolved from the selected advertising account: ${normalizedTimezone}.`,
        validationMessages: undefined,
      };
    }

    return item;
  });

  return {
    ...draft,
    status: nextStatus,
    fields,
    readiness: buildProviderDraftReadiness(nextStatus, fields),
    accountConnectionRequired: false,
    reasons: uniqueStrings([
      ...draft.reasons.filter((reason) =>
        !/connect|select .*account|^selected account resolved:/i.test(reason),
      ),
      `Selected account resolved: ${account.accountName.trim()}.`,
    ]),
  };
}

export class ProviderDraftFieldUpdateError extends Error {
  constructor(message: string, public statusCode = 400) {
    super(message);
    this.name = "ProviderDraftFieldUpdateError";
  }
}

function expectedEditableValueKind(field: ProviderDraftField): "string" | "number" | "boolean" | "string[]" {
  if (Array.isArray(field.value)) return "string[]";
  if (field.options?.length) return "string";
  if (typeof field.value === "number") return "number";
  if (typeof field.value === "boolean") return "boolean";
  if (typeof field.value === "string") return "string";

  if (
    field.path === "campaign.brandGuidelinesEnabled" ||
    field.path.startsWith("campaign.assetAutomation.") ||
    field.path.endsWith(".deviceExpansion") ||
    field.path.startsWith("adSets[0].advantageAudience.")
  ) return "boolean";
  if (
    /(?:budget\.amount|dailyBudgetAmount|lifetimeBudgetAmount|targetCpa|targetRoas|cpcBidCeiling|targetCpc|defaultCpc|defaultCpmBidAmount|bidAmountInput|roasAverageFloor|ageMin|ageMax|advantageAgeRangeMin|advantageAgeRangeMax)$/.test(field.path)
  ) return "number";
  if (
    /(?:headlines|longHeadlines|descriptions|keywords|negativeKeywordThemes|keywordThemes|audienceThemes|audienceSignals|locations|geoLocations|finalUrls|videos|languages)$/.test(field.path)
  ) return "string[]";
  return "string";
}

function validateEditableValue(
  field: ProviderDraftField,
  value: unknown,
): ProviderDraftFieldValue {
  if (value === null) return null;
  const kind = expectedEditableValueKind(field);

  if (kind === "string" && typeof value !== "string") {
    throw new ProviderDraftFieldUpdateError(`${field.label} must be text.`);
  }
  // Numeric bounds are handled by field constraints so zero/negative values
  // remain visible as INVALID draft input instead of disappearing as API errors.
  if (kind === "number" && (typeof value !== "number" || !Number.isFinite(value))) {
    throw new ProviderDraftFieldUpdateError(`${field.label} must be a valid number.`);
  }
  if (kind === "boolean" && typeof value !== "boolean") {
    throw new ProviderDraftFieldUpdateError(`${field.label} must be enabled or disabled.`);
  }
  if (kind === "string[]" && (
    !Array.isArray(value) ||
    value.length > 100 ||
    value.some((item) => typeof item !== "string" || item.length > 500)
  )) {
    throw new ProviderDraftFieldUpdateError(`${field.label} must be a list of up to 100 text items (500 characters each).`);
  }
  if (kind === "string[]" && Array.isArray(value) && field.options?.length) {
    const allowed = new Set(field.options.map((option) => option.value));
    const unsupported = value.filter((item) => !allowed.has(item));
    if (unsupported.length) {
      throw new ProviderDraftFieldUpdateError(
        `${field.label} contains values that are no longer available in the selected account: ${unsupported.join(", ")}.`,
        409,
      );
    }
  }
  if (kind === "string[]" && Array.isArray(value) && field.constraints?.acceptedValues?.length) {
    const unsupported = value.filter((item) => !field.constraints?.acceptedValues?.includes(item));
    if (unsupported.length) {
      throw new ProviderDraftFieldUpdateError(
        `${field.label} contains unsupported values: ${unsupported.join(", ")}.`,
      );
    }
  }

  if (typeof value === "string" && value.length > 2_000) {
    throw new ProviderDraftFieldUpdateError(`${field.label} is too long.`);
  }
  if (typeof value === "string" && field.options?.length && !field.options.some((option) => option.value === value)) {
    throw new ProviderDraftFieldUpdateError(`${field.label} is not available in the currently selected account.`, 409);
  }

  return value as ProviderDraftFieldValue;
}

/**
 * Apply one user-authored field edit to the stored provider draft.
 * This edits only planning/review data; it can never execute a provider mutation.
 */
export function updateProviderDraftField(
  providerDraft: ProviderCampaignDraft,
  fieldPath: string,
  rawValue: unknown,
): ProviderCampaignDraft {
  const target = providerDraft.fields.find((item) => item.path === fieldPath);
  if (!target) {
    throw new ProviderDraftFieldUpdateError("This field is not part of the current provider draft.", 404);
  }
  if (
    !target.editable ||
    (target.requirement === "ACCOUNT_LOOKUP_REQUIRED" && !target.options?.length) ||
    target.requirement === "SYSTEM_DERIVED" ||
    target.requirement === "UNSUPPORTED" ||
    (target.resource === "ASSET" &&
      !(target.requirement === "ACCOUNT_LOOKUP_REQUIRED" && Boolean(target.options?.length)))
  ) {
    throw new ProviderDraftFieldUpdateError("This field must be resolved through an authenticated account lookup or asset upload; it cannot be edited as free text.", 409);
  }

  const value = validateEditableValue(target, rawValue);
  const validationMessages = getConstraintErrors(value, target.constraints);
  const missingValue = value === null || (Array.isArray(value) && value.length === 0);
  const state: ProviderDraftFieldState = missingValue
    ? "MISSING"
    : validationMessages.length
      ? "INVALID"
      : "PROPOSED";

  const updatedField: ProviderDraftField = {
    ...target,
    value,
    state,
    blocking: validationMessages.length > 0 ||
      (target.required && missingValue),
    requiresConfirmation: false,
    source: "USER_INPUT",
    ...(validationMessages.length ? { validationMessages } : { validationMessages: undefined }),
  };

  return {
    ...providerDraft,
    fields: applyProviderDraftCrossFieldRules(
      providerDraft.provider,
      resolveConditionalDraftFields(providerDraft.fields.map((item) =>
        item.path === fieldPath ? updatedField : item,
      )),
    ),
    readiness: buildProviderDraftReadiness(
      providerDraft.status,
      applyProviderDraftCrossFieldRules(
        providerDraft.provider,
        resolveConditionalDraftFields(providerDraft.fields.map((item) =>
          item.path === fieldPath ? updatedField : item,
        )),
      ),
    ),
    providerMutationAllowed: false,
  };
}

/**
 * Apply business-evidence recommendations without turning them into provider
 * mutations. Suggested values remain editable and are clearly labelled.
 */
export function applyProviderDraftRecommendations(
  providerDraft: ProviderCampaignDraft,
  defaults: Record<string, ProviderDraftFieldValue>,
  options: { onlyMissing?: boolean } = {},
): ProviderCampaignDraft {
  const legacyBudgetNote = "Estimated from the user-provided monthly budget, split across selected providers and converted to a daily amount using 30.4 days per month. Confirm or edit before saving; the LLM did not set spend.";
  const fields = providerDraft.fields.map((originalItem) => {
    const cleanedNote = (originalItem.note ?? "")
      .replaceAll(legacyBudgetNote, "")
      .replaceAll("Advertiser must enter a budget. The model must not set spend.", "")
      .trim();
    const item = cleanedNote === originalItem.note
      ? originalItem
      : { ...originalItem, note: cleanedNote || undefined };
    if (!Object.prototype.hasOwnProperty.call(defaults, item.path)) return item;
    const defaultValue = defaults[item.path];
    if (defaultValue === undefined) return item;
    const hasExistingValue = item.value !== null &&
      item.value !== "" &&
      (!Array.isArray(item.value) || item.value.length > 0);
    const existingValueIsInvalid = item.state === "INVALID" ||
      getConstraintErrors(item.value, item.constraints).length > 0;
    if (options.onlyMissing && hasExistingValue && !existingValueIsInvalid) return item;
    const conditionWillApply = item.appliesWhen && defaults[item.appliesWhen.fieldPath] === item.appliesWhen.equals;
    if (
      (!item.editable && !conditionWillApply) ||
      item.requirement === "ACCOUNT_LOOKUP_REQUIRED" ||
      item.requirement === "SYSTEM_DERIVED" || item.requirement === "UNSUPPORTED" ||
      item.resource === "ASSET" || item.source === "USER_INPUT"
    ) return item;
    const suggested = item.constraints?.maxLength !== undefined
      ? item.path === "assetGroups[0].headlines"
        ? fitPmaxHeadline(defaultValue, item.constraints.maxLength)
        : fitSuggestedText(defaultValue, item.constraints.maxLength)
      : { value: defaultValue, adjusted: false };
    const value = validateEditableValue(item, suggested.value);
    const validationMessages = getConstraintErrors(value, item.constraints);
    const missingValue = value === null || (Array.isArray(value) && value.length === 0);
    const isBudgetField = item.resource === "BUDGET" && /amount/i.test(item.path);
    const noteAddition = isBudgetField
      ? "Suggested deterministically from the saved Business Profile and selected ad account currency. A matching monthly amount is used as entered; when it is missing or in another currency, the lower end of a currency-specific starter range is used without converting the saved amount. The monthly planning amount is split across selected providers and converted to a daily value using 30.4 days per month. Confirm or edit before campaign creation; this does not authorize spend."
      : "Suggested by AdSyntra from the saved business context and current provider capabilities; editable before saving.";
    let note = appendNoteOnce(item.note, noteAddition);
    if (suggested.adjusted) {
      note = appendNoteOnce(
        note,
        item.path === "assetGroups[0].headlines"
          ? "AI-generated PMax headlines were shortened at phrase boundaries to fit the 30-character provider limit; review before use."
          : "AI copy was shortened to fit the provider character limit; review it before use.",
      );
    }
    return {
      ...item,
      value,
      state: missingValue ? "MISSING" as const : validationMessages.length ? "INVALID" as const : "PROPOSED" as const,
      blocking: validationMessages.length > 0 || (item.required && missingValue),
      requiresConfirmation: !missingValue,
      source: isBudgetField
        ? "BUSINESS_PROFILE" as const
        : "AI_BLUEPRINT" as const,
      validationMessages: validationMessages.length ? validationMessages : undefined,
      note,
    };
  });
  const resolved = applyProviderDraftCrossFieldRules(providerDraft.provider, resolveConditionalDraftFields(fields));
  return {
    ...providerDraft,
    fields: resolved,
    readiness: buildProviderDraftReadiness(providerDraft.status, resolved),
    reasons: uniqueStrings(providerDraft.reasons),
    providerMutationAllowed: false,
  };
}

/**
 * Attach verified provider lookup choices to a draft field. A sole eligible
 * resource is preselected; ambiguous inventories stay selectable. A user's
 * valid earlier choice is preserved on subsequent account refreshes.
 */
export function applyProviderDraftLookupOptions(
  providerDraft: ProviderCampaignDraft,
  lookups: ProviderDraftLookupOptions[],
): ProviderCampaignDraft {
  const lookupByPath = new Map(lookups.map((lookup) => [lookup.fieldPath, lookup]));
  const fields = providerDraft.fields.map((item) => {
    const lookup = lookupByPath.get(item.path);
    if (!lookup) return item;
    const options = lookup.options.filter((option) => option.value && option.label);
    const lookupStatusNote = options.length
      ? `${options.length} eligible resource option(s) loaded from the selected account.`
      : "No eligible resources were returned for the selected account.";
    const preservedNote = (item.note ?? "")
      .replace(/\d+ eligible resource option\(s\) loaded from the selected account\./g, "")
      .replace(/No eligible resources were returned for the selected account\./g, "")
      .replace(/\s+/g, " ")
      .trim();
    const note = appendNoteOnce(
      lookup.note ? appendNoteOnce(preservedNote, lookup.note) : preservedNote,
      lookupStatusNote,
    );
    const allowed = new Set(options.map((option) => option.value));
    const previousValue = item.value;
    const hasPreviousSelection = item.source === "USER_INPUT" || hasDraftValue(previousValue);
    const previousIsValid = hasPreviousSelection && (
      previousValue === null ||
      typeof previousValue === "string" && allowed.has(previousValue) ||
      Array.isArray(previousValue) && previousValue.every((value) => allowed.has(value))
    ) && (item.source === "USER_INPUT" || !item.requiresConfirmation);
    const defaultValue = lookup.defaultValue !== undefined
      ? lookup.defaultValue
      : lookup.autoSelectSingle !== false && options.length === 1
        ? (Array.isArray(item.value) ? [options[0]!.value] : options[0]!.value)
        : Array.isArray(item.value) ? [] : null;
    const value = previousIsValid ? previousValue : defaultValue;
    const hasValue = hasDraftValue(value);
    const validationMessages = getConstraintErrors(value, {
      ...item.constraints,
      acceptedValues: options.length ? options.map((option) => option.value) : item.constraints?.acceptedValues,
    });
    return {
      ...item,
      value,
      options,
      constraints: { ...item.constraints, acceptedValues: options.length ? options.map((option) => option.value) : undefined },
      state: hasValue ? "RESOLVED" as const : item.required ? "LOOKUP_PENDING" as const : "MISSING" as const,
      blocking: validationMessages.length > 0 || (item.required && !hasValue),
      editable: options.length > 0,
      requiresConfirmation: previousIsValid ? item.requiresConfirmation : Boolean(lookup.requiresConfirmation && hasValue),
      source: previousIsValid ? item.source : "ACCOUNT_LOOKUP" as const,
      validationMessages: validationMessages.length ? validationMessages : undefined,
      note,
    };
  });
  const resolved = applyProviderDraftCrossFieldRules(providerDraft.provider, resolveConditionalDraftFields(fields));
  return {
    ...providerDraft,
    fields: resolved,
    readiness: buildProviderDraftReadiness(providerDraft.status, resolved),
    reasons: uniqueStrings(providerDraft.reasons),
    providerMutationAllowed: false,
  };
}

/**
 * Build a deterministic provider-specific draft envelope from the already
 * validated strategy blueprint and the live capability registry. This function
 * never calls a model, resolves account IDs or performs provider mutations.
 */
export function buildAiProviderCampaignDrafts(
  blueprint: AiCampaignBlueprint,
  capabilityResolution: AiCampaignCapabilityResolution,
  generatedAt = new Date().toISOString(),
): AiProviderCampaignDrafts {
  return {
    contractVersion: AI_PROVIDER_CAMPAIGN_DRAFT_VERSION,
    generatedAt,
    registryVersion: capabilityResolution.registryVersion,
    providers: {
      googleAds: buildProviderDraft(blueprint, capabilityResolution, "googleAds"),
      metaAds: buildProviderDraft(blueprint, capabilityResolution, "metaAds"),
    },
  };
}
