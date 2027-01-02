import {
  BUSINESS_MODELS,
  type BusinessAddress,
  type BusinessIndustry,
  type BusinessMarketingContext,
  type BusinessModelType,
} from "./business-profile.types.js";

export interface BusinessProfileInput {
  businessName: string;
  industry: BusinessIndustry;
  businessModel: BusinessModelType;
  brandName?: string;
  websiteUrl?: string;
  productPriceRange?: string;
  monthlyAdBudget?: number;
  targetLocations: string[];
  preferredLanguages: string[];
  landingPageUrl?: string;
  competitorWebsites: string[];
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

export type ExistingBusinessProfile = Partial<BusinessProfileInput>;
type JsonRecord = Record<string, unknown>;

const ALLOWED_KEYS = [
  "businessName",
  "industry",
  "businessModel",
  "brandName",
  "websiteUrl",
  "productPriceRange",
  "monthlyAdBudget",
  "targetLocations",
  "preferredLanguages",
  "landingPageUrl",
  "competitorWebsites",
  "businessEmail",
  "phoneE164",
  "countryCode",
  "address",
  "serviceAreas",
  "timezone",
  "currency",
  "description",
  "marketingContext",
] as const;

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireRecord(value: unknown, field: string): JsonRecord {
  if (!isRecord(value)) throw new Error(`${field} must be an object.`);
  return value;
}

function requiredString(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${field} is required.`);
  }
  const normalized = value.trim();
  if (normalized.length > maxLength) {
    throw new Error(`${field} must be ${maxLength} characters or fewer.`);
  }
  return normalized;
}

function optionalString(value: unknown, field: string, maxLength: number): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") throw new Error(`${field} must be a string.`);
  const normalized = value.trim();
  if (!normalized) return undefined;
  if (normalized.length > maxLength) {
    throw new Error(`${field} must be ${maxLength} characters or fewer.`);
  }
  return normalized;
}

function assertOnlyKeys(value: JsonRecord, allowed: readonly string[], field: string): void {
  const unexpected = Object.keys(value).find((key) => !allowed.includes(key));
  if (unexpected) throw new Error(`Unsupported ${field} field: ${unexpected}.`);
}

function normalizeWebsite(value: unknown, field = "websiteUrl"): string | undefined {
  const candidate = optionalString(value, field, 2048);
  if (!candidate) return undefined;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(`${field} must be a valid HTTP or HTTPS URL.`);
  }

  if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
      !parsed.hostname || parsed.username || parsed.password) {
    throw new Error(`${field} must be a valid HTTP or HTTPS URL without embedded credentials.`);
  }

  return parsed.toString();
}

function optionalNumber(value: unknown, field: string, maximum: number): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > maximum) {
    throw new Error(`${field} must be a number between 0 and ${maximum}.`);
  }
  return Math.round(value * 100) / 100;
}

function normalizeStringList(value: unknown, field: string, maxItems: number, maxLength: number): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(`${field} must be an array of strings.`);
  if (value.length > maxItems) throw new Error(`${field} must contain ${maxItems} items or fewer.`);
  const items = value.map((item, index) => requiredString(item, `${field}[${index}]`, maxLength));
  const unique = new Map<string, string>();
  for (const item of items) {
    const key = item.toLocaleLowerCase();
    if (!unique.has(key)) unique.set(key, item);
  }
  return [...unique.values()];
}

function normalizeCompetitorWebsites(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error("competitorWebsites must be an array of URLs.");
  if (value.length > 10) throw new Error("competitorWebsites must contain 10 URLs or fewer.");
  const urls = value.map((item, index) => {
    const url = normalizeWebsite(item, `competitorWebsites[${index}]`);
    if (!url) throw new Error(`competitorWebsites[${index}] is required.`);
    return url;
  });
  return [...new Set(urls)];
}

function normalizeIndustry(value: unknown): BusinessIndustry {
  const industry = requireRecord(value, "industry");
  assertOnlyKeys(industry, ["code", "label"], "industry");
  return {
    code: requiredString(industry.code, "industry.code", 64).toUpperCase(),
    label: requiredString(industry.label, "industry.label", 120),
  };
}

function normalizeAddress(value: unknown, expectedCountry: string): BusinessAddress | undefined {
  if (value === undefined || value === null) return undefined;
  const address = requireRecord(value, "address");
  assertOnlyKeys(
    address,
    ["line1", "line2", "locality", "administrativeArea", "postalCode", "countryCode"],
    "address",
  );

  const countryCode = requiredString(
    address.countryCode ?? expectedCountry,
    "address.countryCode",
    2,
  ).toUpperCase();
  if (!/^[A-Z]{2}$/.test(countryCode) || countryCode !== expectedCountry) {
    throw new Error("address.countryCode must match the business countryCode.");
  }

  const line2 = optionalString(address.line2, "address.line2", 200);
  const administrativeArea = optionalString(address.administrativeArea, "address.administrativeArea", 120);
  const postalCode = optionalString(address.postalCode, "address.postalCode", 32);

  return {
    line1: requiredString(address.line1, "address.line1", 200),
    ...(line2 ? { line2 } : {}),
    locality: requiredString(address.locality, "address.locality", 120),
    ...(administrativeArea ? { administrativeArea } : {}),
    ...(postalCode ? { postalCode } : {}),
    countryCode,
  };
}

function normalizeMarketingContext(
  value: unknown,
  existing?: BusinessMarketingContext,
): BusinessMarketingContext | undefined {
  if (value === undefined) return existing;
  if (value === null) return undefined;

  const context = requireRecord(value, "marketingContext");
  assertOnlyKeys(
    context,
    ["productOrService", "targetCustomer", "differentiator", "workflow"],
    "marketingContext",
  );

  const merged: JsonRecord = { ...(existing ?? {}), ...context };
  const result: BusinessMarketingContext = {};
  const productOrService = optionalString(merged.productOrService, "marketingContext.productOrService", 500);
  const targetCustomer = optionalString(merged.targetCustomer, "marketingContext.targetCustomer", 500);
  const differentiator = optionalString(merged.differentiator, "marketingContext.differentiator", 500);
  const workflow = optionalString(merged.workflow, "marketingContext.workflow", 500);

  if (productOrService) result.productOrService = productOrService;
  if (targetCustomer) result.targetCustomer = targetCustomer;
  if (differentiator) result.differentiator = differentiator;
  if (workflow) result.workflow = workflow;

  return Object.keys(result).length ? result : undefined;
}

function normalizeServiceAreas(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error("serviceAreas must be an array of strings.");
  const areas = value.map((item, index) => requiredString(item, `serviceAreas[${index}]`, 160));
  return [...new Set(areas)];
}

function validateTimezone(value: unknown): string {
  const timezone = requiredString(value, "timezone", 100);
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format();
  } catch {
    throw new Error("timezone must be a valid IANA timezone, such as Asia/Kolkata.");
  }
  return timezone;
}

function validateCurrency(value: unknown): string {
  const currency = requiredString(value, "currency", 3).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new Error("currency must be a three-letter ISO 4217 code, such as INR or USD.");
  }
  if (typeof Intl.supportedValuesOf === "function") {
    const supported = Intl.supportedValuesOf("currency");
    if (!supported.includes(currency)) {
      throw new Error("currency must be a supported ISO 4217 currency code.");
    }
  }
  try {
    new Intl.NumberFormat("en", { style: "currency", currency }).format(1);
  } catch {
    throw new Error("currency must be a supported ISO 4217 currency code.");
  }
  return currency;
}

function validateBusinessEmail(value: unknown): string {
  const email = requiredString(value, "businessEmail", 320).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("businessEmail must be a valid email address.");
  }
  return email;
}

/**
 * Validate a complete profile. For PATCH, saved values are merged with the
 * submitted top-level fields before validation. Send null to clear an optional field.
 */
export function parseBusinessProfile(
  input: unknown,
  existing?: ExistingBusinessProfile,
): BusinessProfileInput {
  const patch = requireRecord(input, "Request body");
  assertOnlyKeys(patch, ALLOWED_KEYS, "business profile");
  const merged: JsonRecord = { ...(existing ?? {}), ...patch };

  const businessName = requiredString(merged.businessName, "businessName", 160);
  const industry = normalizeIndustry(merged.industry);
  const businessModelValue = requiredString(merged.businessModel, "businessModel", 32);
  if (!BUSINESS_MODELS.includes(businessModelValue as BusinessModelType)) {
    throw new Error(`businessModel must be one of: ${BUSINESS_MODELS.join(", ")}.`);
  }
  const businessModel = businessModelValue as BusinessModelType;

  const countryCode = requiredString(merged.countryCode, "countryCode", 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(countryCode)) {
    throw new Error("countryCode must be a two-letter ISO 3166-1 alpha-2 code.");
  }

  const address = normalizeAddress(merged.address, countryCode);
  const serviceAreas = normalizeServiceAreas(merged.serviceAreas);
  if ((businessModel === "STORE_FRONT" || businessModel === "HYBRID") && !address) {
    throw new Error("address is required for a storefront or hybrid business.");
  }
  if (businessModel === "SERVICE_AREA" && serviceAreas.length === 0) {
    throw new Error("Add at least one service area for a service-area business.");
  }

  const brandName = optionalString(merged.brandName, "brandName", 160);
  const websiteUrl = normalizeWebsite(merged.websiteUrl);
  const productPriceRange = optionalString(merged.productPriceRange, "productPriceRange", 120);
  const monthlyAdBudget = optionalNumber(merged.monthlyAdBudget, "monthlyAdBudget", 1_000_000_000);
  const targetLocations = normalizeStringList(merged.targetLocations, "targetLocations", 30, 160);
  const preferredLanguages = normalizeStringList(merged.preferredLanguages, "preferredLanguages", 12, 80);
  const landingPageUrl = normalizeWebsite(merged.landingPageUrl, "landingPageUrl");
  const competitorWebsites = normalizeCompetitorWebsites(merged.competitorWebsites);
  const businessEmail = validateBusinessEmail(merged.businessEmail);
  const phoneE164 = optionalString(merged.phoneE164, "phoneE164", 16);
  if (phoneE164 && !/^\+[1-9]\d{7,14}$/.test(phoneE164)) {
    throw new Error("phoneE164 must use international E.164 format, for example +919876543210.");
  }
  const description = optionalString(merged.description, "description", 2000);
  const marketingContext = normalizeMarketingContext(patch.marketingContext, existing?.marketingContext);

  const result: BusinessProfileInput = {
    businessName,
    industry,
    businessModel,
    targetLocations,
    preferredLanguages,
    competitorWebsites,
    businessEmail,
    countryCode,
    serviceAreas,
    timezone: validateTimezone(merged.timezone),
    currency: validateCurrency(merged.currency),
  };

  if (brandName) result.brandName = brandName;
  if (websiteUrl) result.websiteUrl = websiteUrl;
  if (productPriceRange) result.productPriceRange = productPriceRange;
  if (monthlyAdBudget !== undefined) result.monthlyAdBudget = monthlyAdBudget;
  if (landingPageUrl) result.landingPageUrl = landingPageUrl;
  if (phoneE164) result.phoneE164 = phoneE164;
  if (description) result.description = description;
  if (address) result.address = address;
  if (marketingContext) result.marketingContext = marketingContext;
  return result;
}
