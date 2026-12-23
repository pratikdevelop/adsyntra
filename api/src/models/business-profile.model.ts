import {
  Schema,
  model,
  type HydratedDocument,
} from "mongoose";

import { BUSINESS_MODELS, type BusinessAddress, type BusinessIndustry, type BusinessMarketingContext, type BusinessModelType } from "../services/onboarding/business-profile.types.js";
import type { BusinessProfileFields } from "../services/onboarding/business-profile.types.js";

export { BUSINESS_MODELS };
export type { BusinessAddress, BusinessIndustry, BusinessMarketingContext, BusinessModelType };

export interface BusinessProfile extends BusinessProfileFields {
  clerkUserId: string;
  createdAt: Date;
  updatedAt: Date;
}

export type BusinessProfileDocument = HydratedDocument<BusinessProfile>;

const industrySchema = new Schema<BusinessIndustry>(
  {
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 64 },
    label: { type: String, required: true, trim: true, maxlength: 120 },
  },
  { _id: false, id: false, strict: "throw" },
);

const addressSchema = new Schema<BusinessAddress>(
  {
    line1: { type: String, required: true, trim: true, maxlength: 200 },
    line2: { type: String, trim: true, maxlength: 200 },
    locality: { type: String, required: true, trim: true, maxlength: 120 },
    administrativeArea: { type: String, trim: true, maxlength: 120 },
    postalCode: { type: String, trim: true, maxlength: 32 },
    countryCode: { type: String, required: true, trim: true, uppercase: true, minlength: 2, maxlength: 2 },
  },
  { _id: false, id: false, strict: "throw" },
);

const marketingContextSchema = new Schema<BusinessMarketingContext>(
  {
    productOrService: { type: String, trim: true, maxlength: 500 },
    targetCustomer: { type: String, trim: true, maxlength: 500 },
    differentiator: { type: String, trim: true, maxlength: 500 },
    workflow: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false, id: false, strict: "throw" },
);

const businessProfileSchema = new Schema<BusinessProfile>(
  {
    clerkUserId: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
    },
    businessName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    industry: {
      type: industrySchema,
      required: true,
    },
    businessModel: {
      type: String,
      enum: BUSINESS_MODELS,
      required: true,
    },
    brandName: {
      type: String,
      trim: true,
      maxlength: 160,
    },
    websiteUrl: {
      type: String,
      trim: true,
      maxlength: 2048,
    },
    productPriceRange: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    monthlyAdBudget: {
      type: Number,
      min: 0,
      max: 1_000_000_000,
    },
    targetLocations: {
      type: [{ type: String, trim: true, maxlength: 160 }],
      default: [],
    },
    preferredLanguages: {
      type: [{ type: String, trim: true, maxlength: 80 }],
      default: [],
    },
    landingPageUrl: {
      type: String,
      trim: true,
      maxlength: 2048,
    },
    competitorWebsites: {
      type: [{ type: String, trim: true, maxlength: 2048 }],
      default: [],
    },
    businessEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 320,
    },
    phoneE164: {
      type: String,
      trim: true,
      maxlength: 16,
    },
    countryCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 2,
      maxlength: 2,
    },
    address: {
      type: addressSchema,
      default: undefined,
    },
    serviceAreas: {
      type: [String],
      default: [],
    },
    timezone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 3,
      maxlength: 3,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    marketingContext: {
      type: marketingContextSchema,
      default: undefined,
    },
  },
  {
    collection: "business_profiles",
    timestamps: true,
    versionKey: false,
    strict: "throw",
  },
);

// MVP: one default business profile per AdSyntra user. This is separate from
// User.preferences because business timezone/currency are provider setup data,
// not merely dashboard display preferences.
businessProfileSchema.index(
  { clerkUserId: 1 },
  { unique: true, name: "uniq_business_profile_clerk_user" },
);

const BusinessProfileModel = model<BusinessProfile>(
  "BusinessProfile",
  businessProfileSchema,
);

export default BusinessProfileModel;
