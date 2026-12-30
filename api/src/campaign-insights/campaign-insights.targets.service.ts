import CampaignInsightTargetModel from "../models/campaign-insight-target.model.js";
import type { CampaignInsightTargetValues } from "./campaign-insights.targets.js";

export interface CampaignInsightTargetScope {
  userId: string;
  provider: "googleAds" | "metaAds";
  accountId: string;
  campaignId: string;
}

export interface StoredCampaignInsightTargets extends CampaignInsightTargetValues {
  currency: string | null;
  updatedAt: string;
}

interface TargetRecord extends CampaignInsightTargetValues {
  currency: string | null;
  updatedAt: Date;
}

export interface CampaignInsightTargetRepository {
  find(scope: CampaignInsightTargetScope): Promise<TargetRecord | null>;
  upsert(scope: CampaignInsightTargetScope, values: CampaignInsightTargetValues, currency: string | null): Promise<TargetRecord>;
  remove(scope: CampaignInsightTargetScope): Promise<void>;
}

function toStored(record: TargetRecord): StoredCampaignInsightTargets {
  return {
    targetCpa: record.targetCpa ?? null,
    targetRoas: record.targetRoas ?? null,
    currency: record.currency ?? null,
    updatedAt: record.updatedAt.toISOString(),
  };
}

// Every field of `scope` is server-derived (authenticated user, selected account, validated
// numeric campaign id, provider enum), never copied from the request body.
export const mongoCampaignInsightTargetRepository: CampaignInsightTargetRepository = {
  async find(scope) {
    const doc = await CampaignInsightTargetModel.findOne(scope).lean().exec();
    if (!doc) return null;
    return {
      targetCpa: doc.targetCpa ?? null,
      targetRoas: doc.targetRoas ?? null,
      currency: doc.currency ?? null,
      updatedAt: (doc as { updatedAt?: Date }).updatedAt ?? new Date(0),
    };
  },
  async upsert(scope, values, currency) {
    const doc = await CampaignInsightTargetModel.findOneAndUpdate(
      scope,
      { $set: { targetCpa: values.targetCpa, targetRoas: values.targetRoas, currency } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean().exec();
    return {
      targetCpa: doc?.targetCpa ?? null,
      targetRoas: doc?.targetRoas ?? null,
      currency: doc?.currency ?? null,
      updatedAt: (doc as { updatedAt?: Date } | null)?.updatedAt ?? new Date(),
    };
  },
  async remove(scope) {
    await CampaignInsightTargetModel.deleteOne(scope).exec();
  },
};

export async function getCampaignInsightTargets(
  scope: CampaignInsightTargetScope,
  repository: CampaignInsightTargetRepository = mongoCampaignInsightTargetRepository,
): Promise<StoredCampaignInsightTargets | null> {
  const record = await repository.find(scope);
  return record ? toStored(record) : null;
}

/** Saves the targets, or deletes the record when both targets are empty. */
export async function saveCampaignInsightTargets(
  scope: CampaignInsightTargetScope,
  values: CampaignInsightTargetValues,
  currency: string | null,
  repository: CampaignInsightTargetRepository = mongoCampaignInsightTargetRepository,
): Promise<StoredCampaignInsightTargets | null> {
  if (values.targetCpa === null && values.targetRoas === null) {
    await repository.remove(scope);
    return null;
  }
  return toStored(await repository.upsert(scope, values, currency));
}
