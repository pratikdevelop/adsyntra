import { isSharedBusinessObjective, mapSharedGoogleMarketingObjective } from "./objective-mapping";
import type { GoogleMarketingObjective } from "../../types/campaign-creation.type";
import type {
  CampaignBuilderPatchFieldPath,
  CampaignPatchValue,
} from "./campaign-builder-patch";

export type CampaignBuilderFieldProvider = "googleAds" | "metaAds";

export interface CampaignBuilderFieldSnapshot {
  objective: string;
  campaignName: string;
  websiteUrl: string;
  description: string;
  googleBudgetMode: string;
  googleDailyBudget: string;
  googleStartDate: string;
  googleEndDate: string;
  googleKeywordLines: string;
  metaBudgetLevel: string;
  metaBudgetMode: string;
  metaDailyBudget: string;
}

export type CampaignBuilderFieldRead =
  | { supported: true; value: CampaignPatchValue | null }
  | { supported: false };

export type CampaignBuilderFieldUpdate = Partial<{
  objective: string;
  googleMarketingObjective: GoogleMarketingObjective;
  campaignName: string;
  websiteUrl: string;
  description: string;
  googleDailyBudget: string;
  googleStartDate: string;
  googleEndDate: string;
  googleKeywordLines: string;
  metaDailyBudget: string;
}>;

export type CampaignBuilderFieldApply =
  | { supported: true; updates: CampaignBuilderFieldUpdate }
  | { supported: false };

const emptyToNull = (value: string): string | null => value.trim() ? value : null;

function readDailyBudget(raw: string): CampaignBuilderFieldRead {
  if (!raw.trim()) return { supported: true, value: null };
  const amount = Number(raw);
  return Number.isFinite(amount) && amount > 0
    ? { supported: true, value: amount }
    : { supported: false };
}

/**
 * Reads only Builder-owned Campaign Basics fields. Provider-specific targeting,
 * messaging and resource IDs remain in their dedicated adapters.
 */
export function readCampaignBuilderField(
  fieldPath: CampaignBuilderPatchFieldPath,
  provider: CampaignBuilderFieldProvider,
  campaignType: string,
  snapshot: CampaignBuilderFieldSnapshot,
): CampaignBuilderFieldRead {
  if (fieldPath === "campaign.objective") {
    return { supported: true, value: isSharedBusinessObjective(snapshot.objective) ? snapshot.objective : null };
  }
  if (fieldPath === "campaign.name") {
    return { supported: true, value: emptyToNull(snapshot.campaignName) };
  }
  if (fieldPath === "campaign.websiteUrl") {
    return { supported: true, value: emptyToNull(snapshot.websiteUrl) };
  }
  if (fieldPath === "campaign.description") {
    return { supported: true, value: emptyToNull(snapshot.description) };
  }
  if (fieldPath === "campaign.dailyBudget") {
    if (provider === "googleAds") {
      if (snapshot.googleBudgetMode !== "DAILY") return { supported: false };
      return readDailyBudget(snapshot.googleDailyBudget);
    }
    if (snapshot.metaBudgetLevel !== "CAMPAIGN" || snapshot.metaBudgetMode !== "DAILY") {
      return { supported: false };
    }
    return readDailyBudget(snapshot.metaDailyBudget);
  }
  if (fieldPath === "campaign.startDate" || fieldPath === "campaign.endDate") {
    if (provider !== "googleAds") return { supported: false };
    const value = fieldPath === "campaign.startDate"
      ? snapshot.googleStartDate
      : snapshot.googleEndDate;
    return { supported: true, value: emptyToNull(value) };
  }
  if (fieldPath === "campaign.keywords") {
    if (provider !== "googleAds" || campaignType.trim().toUpperCase() !== "SEARCH") {
      return { supported: false };
    }
    const keywords = snapshot.googleKeywordLines
      .split(/\r?\n/)
      .map((keyword) => keyword.trim())
      .filter(Boolean);
    return {
      supported: true,
      value: [...new Set(keywords.filter((keyword, index) =>
        keywords.findIndex((candidate) => candidate.toLocaleLowerCase() === keyword.toLocaleLowerCase()) === index,
      ))],
    };
  }
  return { supported: false };
}

/**
 * Converts a previously validated patch value into the exact local Builder
 * input update. It never returns changes for fields outside the requested path.
 */
export function applyCampaignBuilderField(
  fieldPath: CampaignBuilderPatchFieldPath,
  provider: CampaignBuilderFieldProvider,
  campaignType: string,
  value: CampaignPatchValue,
  snapshot: CampaignBuilderFieldSnapshot,
): CampaignBuilderFieldApply {
  if (fieldPath === "campaign.objective") {
    if (!isSharedBusinessObjective(value)) return { supported: false };
    const updates: CampaignBuilderFieldUpdate = { objective: value };
    // Meta's native campaign objective is derived from the shared objective
    // in Meta's own form mapping. Never mutate the Google-specific marketing
    // objective when the patch is scoped to Meta.
    if (provider === "googleAds") {
      updates.googleMarketingObjective = mapSharedGoogleMarketingObjective(value);
    }
    return { supported: true, updates };
  }
  if (fieldPath === "campaign.name") {
    return typeof value === "string" || value === null
      ? { supported: true, updates: { campaignName: value ?? "" } }
      : { supported: false };
  }
  if (fieldPath === "campaign.websiteUrl") {
    return typeof value === "string" || value === null
      ? { supported: true, updates: { websiteUrl: value ?? "" } }
      : { supported: false };
  }
  if (fieldPath === "campaign.description") {
    return typeof value === "string" || value === null
      ? { supported: true, updates: { description: value ?? "" } }
      : { supported: false };
  }
  if (fieldPath === "campaign.dailyBudget") {
    if (value === null) {
      if (provider === "googleAds" && snapshot.googleBudgetMode === "DAILY") {
        return { supported: true, updates: { googleDailyBudget: "" } };
      }
      if (provider === "metaAds" && snapshot.metaBudgetLevel === "CAMPAIGN" && snapshot.metaBudgetMode === "DAILY") {
        return { supported: true, updates: { metaDailyBudget: "" } };
      }
      return { supported: false };
    }
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
      return { supported: false };
    }
    if (provider === "googleAds" && snapshot.googleBudgetMode === "DAILY") {
      return { supported: true, updates: { googleDailyBudget: String(value) } };
    }
    if (provider === "metaAds" && snapshot.metaBudgetLevel === "CAMPAIGN" && snapshot.metaBudgetMode === "DAILY") {
      return { supported: true, updates: { metaDailyBudget: String(value) } };
    }
    return { supported: false };
  }
  if (fieldPath === "campaign.startDate" || fieldPath === "campaign.endDate") {
    if (provider !== "googleAds" || (typeof value !== "string" && value !== null)) {
      return { supported: false };
    }
    return fieldPath === "campaign.startDate"
      ? { supported: true, updates: { googleStartDate: value ?? "" } }
      : { supported: true, updates: { googleEndDate: value ?? "" } };
  }
  if (fieldPath === "campaign.keywords") {
    if (
      provider !== "googleAds"
      || campaignType.trim().toUpperCase() !== "SEARCH"
      || !Array.isArray(value)
      || !value.every((keyword) => typeof keyword === "string" && keyword.trim().length > 0)
    ) {
      return { supported: false };
    }
    return {
      supported: true,
      updates: {
        googleKeywordLines: [...new Set((value as string[]).map((keyword) => keyword.trim()))].join("\n"),
      },
    };
  }
  return { supported: false };
}
