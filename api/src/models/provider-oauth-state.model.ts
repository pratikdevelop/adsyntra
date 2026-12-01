import { Schema, model, Types, type HydratedDocument } from "mongoose";

export type ProviderOAuthName = "googleAds" | "metaAds" | "googleAdsPlatform";

export interface ProviderOAuthState {
  nonceHash: string;
  clerkUserId: string;
  provider: ProviderOAuthName;
  onboardingRunId?: Types.ObjectId;
  expiresAt: Date;
  createdAt: Date;
}

export type ProviderOAuthStateDocument = HydratedDocument<ProviderOAuthState>;

const providerOAuthStateSchema = new Schema<ProviderOAuthState>(
  {
    nonceHash: {
      type: String,
      required: true,
      immutable: true,
    },
    clerkUserId: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
      index: true,
    },
    provider: {
      type: String,
      enum: ["googleAds", "metaAds", "googleAdsPlatform"],
      required: true,
      immutable: true,
    },
    onboardingRunId: {
      type: Schema.Types.ObjectId,
      ref: "OnboardingRun",
      immutable: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 },
    },
  },
  {
    collection: "provider_oauth_states",
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    strict: "throw",
  },
);

providerOAuthStateSchema.index(
  { nonceHash: 1 },
  { unique: true, name: "uniq_provider_oauth_state_nonce" },
);

const ProviderOAuthStateModel = model<ProviderOAuthState>(
  "ProviderOAuthState",
  providerOAuthStateSchema,
);

export default ProviderOAuthStateModel;
