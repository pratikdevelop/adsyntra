import type { CampaignTemplateFinderContext } from "../models/user.model.js";

type JsonRecord = Record<string, unknown>;

const FIELD_LIMITS = {
  productOrService: 180,
  targetCustomer: 180,
  differentiator: 180,
  workflow: 180,
  offer: 160,
  locationOverride: 160,
} as const;

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function assertOnlyKeys(value: JsonRecord, allowed: readonly string[], label: string): void {
  const unexpected = Object.keys(value).find((key) => !allowed.includes(key));
  if (unexpected) throw new Error("Unsupported " + label + " field: " + unexpected + ".");
}

function normalizeText(value: unknown, field: string, maxLength: number): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new Error(field + " must be text.");
  const normalized = value.trim().replace(/\s+/g, " ");
  if (normalized.length > maxLength) {
    throw new Error(field + " must be " + maxLength + " characters or fewer.");
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(normalized)) {
    throw new Error(field + " contains unsupported control characters.");
  }
  return normalized;
}

function normalizeWebsiteUrl(value: unknown): string {
  const candidate = normalizeText(value, "websiteUrl", 2048);
  if (!candidate) return "";

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error("websiteUrl must be a valid HTTP or HTTPS URL.");
  }

  if (
    (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password
  ) {
    throw new Error("websiteUrl must be a public HTTP or HTTPS URL without embedded credentials.");
  }

  return parsed.toString();
}

export function validateCampaignTemplateFinderContext(value: unknown): CampaignTemplateFinderContext {
  if (!isRecord(value)) throw new Error("Request body must be an object.");
  assertOnlyKeys(value, ["businessName", "businessDescription", "websiteUrl", "personalization"], "context");

  const businessName = normalizeText(value.businessName, "businessName", 160);
  const businessDescription = normalizeText(value.businessDescription, "businessDescription", 2000);
  if (businessDescription.length < 20) {
    throw new Error("Add at least 20 characters describing your business before saving.");
  }
  const websiteUrl = normalizeWebsiteUrl(value.websiteUrl);

  const personalizationInput = value.personalization === undefined
    ? {}
    : value.personalization;
  if (!isRecord(personalizationInput)) {
    throw new Error("personalization must be an object.");
  }
  assertOnlyKeys(personalizationInput, Object.keys(FIELD_LIMITS), "personalization");

  const personalization = Object.fromEntries(
    Object.entries(FIELD_LIMITS).map(([field, limit]) => [
      field,
      normalizeText(personalizationInput[field], field, limit),
    ]),
  ) as CampaignTemplateFinderContext["personalization"];

  return {
    businessName,
    businessDescription,
    websiteUrl,
    personalization,
  };
}
