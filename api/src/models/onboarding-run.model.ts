import {
  Schema,
  Types,
  model,
  type HydratedDocument,
} from "mongoose";

import {
  ONBOARDING_GOALS,
  ONBOARDING_MODES,
  ONBOARDING_PROVIDERS,
  ONBOARDING_STATUSES,
  type OnboardingGoal,
  type OnboardingMode,
  type OnboardingProvider,
  type OnboardingRunStatus,
  type OnboardingRunStep,
  type OnboardingAiCampaignDraftGeneration,
  type OnboardingAiCampaignDraftRetry,
  AI_CAMPAIGN_DRAFT_CONSUMPTION_STATES,
  type OnboardingAiCampaignDraftConsumption,
  type OnboardingAiCampaignProviderConsumption,
} from "../services/onboarding/onboarding-run.types.js";

export {
  ONBOARDING_GOALS,
  ONBOARDING_MODES,
  ONBOARDING_PROVIDERS,
  ONBOARDING_STATUSES,
};
export type {
  OnboardingGoal,
  OnboardingMode,
  OnboardingProvider,
  OnboardingRunStatus,
};

export interface OnboardingRun {
  clerkUserId: string;
  businessProfileId?: Types.ObjectId;
  mode: OnboardingMode;
  primaryGoal?: OnboardingGoal;
  selectedProviders: OnboardingProvider[];
  connectedProviders: OnboardingProvider[];
  /** Providers for which account discovery completed successfully, even if zero accounts were found. */
  discoveredProviders: OnboardingProvider[];
  status: OnboardingRunStatus;
  currentStep: OnboardingRunStep;
  aiCampaignDraft?: unknown;
  aiCampaignDraftGeneratedAt?: Date;
  aiCampaignDraftGeneration?: OnboardingAiCampaignDraftGeneration;
  aiCampaignDraftRetry?: OnboardingAiCampaignDraftRetry;
  aiCampaignDraftConsumption?: OnboardingAiCampaignDraftConsumption;
  idempotencyKey: string;
  createdAt: Date;
  updatedAt: Date;
}

export type OnboardingRunDocument = HydratedDocument<OnboardingRun>;

const aiCampaignDraftGenerationSchema =
  new Schema<OnboardingAiCampaignDraftGeneration>(
    {
      status: {
        type: String,
        enum: ["GENERATING", "FAILED", "SUCCEEDED"],
        required: true,
      },
      requestId: {
        type: String,
        required: true,
        trim: true,
        maxlength: 64,
      },
      startedAt: {
        type: Date,
        required: true,
      },
      completedAt: {
        type: Date,
        default: null,
      },
      lastError: {
        type: String,
        default: null,
        maxlength: 500,
      },
    },
    {
      _id: false,
      id: false,
      versionKey: false,
      strict: "throw",
    },
  );

const aiCampaignDraftRetrySchema =
  new Schema<OnboardingAiCampaignDraftRetry>(
    {
      status: {
        type: String,
        enum: ["GENERATING", "FAILED", "SUCCEEDED"],
        required: true,
      },
      requestId: {
        type: String,
        required: true,
        trim: true,
        maxlength: 64,
      },
      claimId: {
        type: String,
        required: true,
        trim: true,
        maxlength: 64,
      },
      startedAt: {
        type: Date,
        required: true,
      },
      completedAt: {
        type: Date,
        default: null,
      },
      lastError: {
        type: String,
        default: null,
        maxlength: 500,
      },
    },
    {
      _id: false,
      id: false,
      versionKey: false,
      strict: "throw",
    },
  );

const aiCampaignProviderConsumptionSchema =
  new Schema<OnboardingAiCampaignProviderConsumption>(
    {
      status: {
        type: String,
        enum: AI_CAMPAIGN_DRAFT_CONSUMPTION_STATES,
        required: true,
      },
      campaignId: {
        type: String,
        default: null,
        trim: true,
        maxlength: 64,
      },
      accountId: {
        type: String,
        default: null,
        trim: true,
        maxlength: 150,
      },
      requestId: {
        type: String,
        default: null,
        trim: true,
        maxlength: 200,
      },
      startedAt: {
        type: Date,
        default: null,
      },
      completedAt: {
        type: Date,
        default: null,
      },
      lastError: {
        type: String,
        default: null,
        maxlength: 500,
      },
    },
    {
      _id: false,
      id: false,
      versionKey: false,
      strict: "throw",
    },
  );

const aiCampaignDraftConsumptionSchema =
  new Schema<OnboardingAiCampaignDraftConsumption>(
    {
      expectedProviders: {
        type: [{ type: String, enum: ["googleAds", "metaAds"] }],
        default: [],
      },
      providers: {
        googleAds: {
          type: aiCampaignProviderConsumptionSchema,
          default: undefined,
        },
        metaAds: {
          type: aiCampaignProviderConsumptionSchema,
          default: undefined,
        },
      },
      completedAt: {
        type: Date,
        default: null,
      },
    },
    {
      _id: false,
      id: false,
      versionKey: false,
      strict: "throw",
    },
  );

const onboardingRunSchema = new Schema<OnboardingRun>(
  {
    clerkUserId: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
      index: true,
    },
    businessProfileId: {
      type: Schema.Types.ObjectId,
      ref: "BusinessProfile",
    },
    mode: {
      type: String,
      enum: ONBOARDING_MODES,
      required: true,
    },
    primaryGoal: {
      type: String,
      enum: ONBOARDING_GOALS,
    },
    selectedProviders: {
      type: [{ type: String, enum: ONBOARDING_PROVIDERS }],
      default: [],
    },
    connectedProviders: {
      type: [{ type: String, enum: ONBOARDING_PROVIDERS }],
      default: [],
    },
    discoveredProviders: {
      type: [{ type: String, enum: ONBOARDING_PROVIDERS }],
      default: [],
    },
    status: {
      type: String,
      enum: ONBOARDING_STATUSES,
      required: true,
    },
    currentStep: {
      type: String,
      enum: [
        "business_profile",
        "ai_campaign_draft",
        "provider_connection",
        "asset_discovery",
        "asset_review",
        "workspace",
      ],
      required: true,
    },
    aiCampaignDraft: {
      type: Schema.Types.Mixed,
      default: undefined,
    },
    aiCampaignDraftGeneratedAt: {
      type: Date,
      default: undefined,
    },
    aiCampaignDraftGeneration: {
      type: aiCampaignDraftGenerationSchema,
      default: undefined,
    },
    aiCampaignDraftRetry: {
      type: aiCampaignDraftRetrySchema,
      default: undefined,
    },
    aiCampaignDraftConsumption: {
      type: aiCampaignDraftConsumptionSchema,
      default: undefined,
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
    },
  },
  {
    collection: "onboarding_runs",
    timestamps: true,
    versionKey: false,
    strict: "throw",
  },
);

onboardingRunSchema.index(
  { clerkUserId: 1, idempotencyKey: 1 },
  { unique: true, name: "uniq_onboarding_run_user_idempotency" },
);
onboardingRunSchema.index(
  { clerkUserId: 1, updatedAt: -1 },
  { name: "onboarding_run_user_recent" },
);

const OnboardingRunModel = model<OnboardingRun>(
  "OnboardingRun",
  onboardingRunSchema,
);

export default OnboardingRunModel;
