import { Schema, model, type HydratedDocument } from "mongoose";

export interface CampaignInsightTargetFields {
  userId: string;
  provider: "googleAds" | "metaAds";
  accountId: string;
  campaignId: string;
  targetCpa: number | null;
  targetRoas: number | null;
  /** Account currency when the target was saved. A CPA target is only comparable in that currency. */
  currency: string | null;
}

export type CampaignInsightTargetDocument = HydratedDocument<CampaignInsightTargetFields>;

const campaignInsightTargetSchema = new Schema<CampaignInsightTargetFields>(
  {
    userId: { type: String, required: true, trim: true },
    provider: { type: String, required: true, enum: ["googleAds", "metaAds"] },
    accountId: { type: String, required: true, trim: true },
    campaignId: { type: String, required: true, trim: true },
    targetCpa: { type: Number, default: null, min: 0 },
    targetRoas: { type: Number, default: null, min: 0 },
    currency: { type: String, default: null, trim: true },
  },
  { timestamps: true },
);

campaignInsightTargetSchema.index(
  { userId: 1, provider: 1, accountId: 1, campaignId: 1 },
  { unique: true },
);

const CampaignInsightTargetModel = model<CampaignInsightTargetFields>(
  "CampaignInsightTarget",
  campaignInsightTargetSchema,
);

export default CampaignInsightTargetModel;
