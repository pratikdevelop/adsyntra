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
  "locations.geoTargetConstants",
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
  return configuration;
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
