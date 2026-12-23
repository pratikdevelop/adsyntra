export const BUSINESS_MODELS = [
  "STORE_FRONT",
  "SERVICE_AREA",
  "HYBRID",
  "ONLINE_ONLY",
] as const;

export type BusinessModelType = (typeof BUSINESS_MODELS)[number];

export interface BusinessIndustry {
  code: string;
  label: string;
}

export interface BusinessAddress {
  line1: string;
  line2?: string;
  locality: string;
  administrativeArea?: string;
  postalCode?: string;
  countryCode: string;
}

export interface BusinessMarketingContext {
  productOrService?: string;
  targetCustomer?: string;
  differentiator?: string;
  workflow?: string;
}

export interface BusinessProfileFields {
  businessName: string;
  industry: BusinessIndustry;
  businessModel: BusinessModelType;
  brandName?: string;
  websiteUrl?: string;
  productPriceRange?: string;
  monthlyAdBudget?: number;
  targetLocations?: string[];
  preferredLanguages?: string[];
  landingPageUrl?: string;
  competitorWebsites?: string[];
  businessEmail: string;
  phoneE164?: string;
  countryCode: string;
  address?: BusinessAddress;
  serviceAreas: string[];
  timezone: string;
  currency: string;
  description?: string;
  marketingContext?: BusinessMarketingContext;
}
