import { normalizeResearchUrl } from "../ai-campaign-setup/website-research/safe-url.js";
import {
  CAMPAIGN_TEMPLATE_PERSONALIZATION_FIELDS,
  type CampaignTemplatePersonalizationField,
  type CampaignTemplatePersonalizationSuggestionsRequest,
  type CampaignTemplatePersonalizationSuggestion,
  type CampaignTemplatePersonalizationSuggestionSource,
  type ModelPersonalizationSuggestion,
  type PersonalizationEvidenceSourceType,
  type TrustedPersonalizationEvidence,
  CampaignTemplatePersonalizationValidationError,
} from "./campaign-template-personalization.types.js";

const MAX_EVIDENCE_REFERENCES_PER_SUGGESTION = 8;

const FIELD_MAX_LENGTH: Record<CampaignTemplatePersonalizationField, number> = {
  productOrService: 180,
  targetCustomer: 180,
  differentiator: 180,
  workflow: 180,
  offer: 160,
  locationOverride: 160,
};

const ALLOWED_REQUEST_KEYS = ["businessName", "websiteUrl", "businessDescription"] as const;
const ALLOWED_MODEL_KEYS = ["suggestions"] as const;
const ALLOWED_SUGGESTION_KEYS = ["field", "suggestedValue", "explanation", "basis", "evidence"] as const;
const ALLOWED_EVIDENCE_KEYS = ["sourceId", "quote"] as const;
const SOURCE_TYPE_BY_KIND: Record<
  TrustedPersonalizationEvidence["kind"],
  PersonalizationEvidenceSourceType
> = {
  PROFILE_BUSINESS_NAME: "BUSINESS_PROFILE",
  PROFILE_INDUSTRY: "BUSINESS_PROFILE",
  PROFILE_BUSINESS_MODEL: "BUSINESS_PROFILE",
  PROFILE_DESCRIPTION: "BUSINESS_PROFILE",
  PROFILE_ADDRESS: "BUSINESS_PROFILE",
  PROFILE_SERVICE_AREA: "BUSINESS_PROFILE",
  USER_BUSINESS_DESCRIPTION: "USER_INPUT",
  WEBSITE_PAGE: "WEBSITE",
};
const NON_FACTUAL_CLAIM_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "by", "for", "from", "in", "is", "of",
  "on", "or", "the", "this", "to", "we", "with", "you", "your", "our",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertOnlyKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
  label: string,
): void {
  const unknownKey = Object.keys(value).find((key) => !allowed.includes(key));
  if (unknownKey) {
    throw new CampaignTemplatePersonalizationValidationError(
      `Unsupported ${label} field: ${unknownKey}.`,
    );
  }
}

function normalizeText(value: unknown, maxLength: number, label: string): string {
  if (typeof value !== "string") {
    throw new CampaignTemplatePersonalizationValidationError(`${label} must be text.`);
  }
  const normalized = value.trim().replace(/\s+/g, " ");
  if (!normalized || normalized.length > maxLength || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(normalized)) {
    throw new CampaignTemplatePersonalizationValidationError(
      `${label} must contain between 1 and ${maxLength} valid characters.`,
    );
  }
  return normalized;
}

export function validateCampaignTemplatePersonalizationRequest(
  value: unknown,
): CampaignTemplatePersonalizationSuggestionsRequest {
  if (!isRecord(value)) {
    throw new CampaignTemplatePersonalizationValidationError("Request body must be a JSON object.");
  }
  assertOnlyKeys(value, ALLOWED_REQUEST_KEYS, "request");

  const result: CampaignTemplatePersonalizationSuggestionsRequest = {};

  if (Object.prototype.hasOwnProperty.call(value, "businessName")) {
    if (typeof value.businessName !== "string") {
      throw new CampaignTemplatePersonalizationValidationError("businessName must be text.");
    }
    const businessName = value.businessName.trim();
    if (businessName) {
      result.businessName = normalizeText(businessName, 120, "businessName");
    }
  }

  if (Object.prototype.hasOwnProperty.call(value, "websiteUrl")) {
    if (value.websiteUrl === null || value.websiteUrl === "") {
      result.websiteUrl = null;
    } else if (typeof value.websiteUrl === "string") {
      try {
        result.websiteUrl = normalizeResearchUrl(value.websiteUrl).toString();
      } catch (error) {
        throw new CampaignTemplatePersonalizationValidationError(
          error instanceof Error ? error.message : "Enter a valid public website URL.",
        );
      }
    } else {
      throw new CampaignTemplatePersonalizationValidationError("websiteUrl must be a public HTTP or HTTPS URL, or null.");
    }
  }

  if (Object.prototype.hasOwnProperty.call(value, "businessDescription")) {
    if (typeof value.businessDescription !== "string") {
      throw new CampaignTemplatePersonalizationValidationError("businessDescription must be text.");
    }
    const businessDescription = value.businessDescription.trim();
    if (businessDescription) {
      result.businessDescription = normalizeText(
        businessDescription,
        2_000,
        "businessDescription",
      );
    }
  }

  return result;
}

function normalizeEvidence(
  value: unknown,
  trustedSources: Map<string, TrustedPersonalizationEvidence>,
): ModelPersonalizationSuggestion["evidence"] {
  if (!Array.isArray(value) || value.length > MAX_EVIDENCE_REFERENCES_PER_SUGGESTION) {
    throw new CampaignTemplatePersonalizationValidationError(
      `Each suggestion must contain at most ${MAX_EVIDENCE_REFERENCES_PER_SUGGESTION} evidence references.`,
    );
  }

  const seen = new Set<string>();
  return value.map((entry) => {
    if (!isRecord(entry)) {
      throw new CampaignTemplatePersonalizationValidationError("Evidence references must be objects.");
    }
    assertOnlyKeys(entry, ALLOWED_EVIDENCE_KEYS, "evidence reference");
    const sourceId = normalizeText(entry.sourceId, 100, "evidence.sourceId");
    const quote = normalizeText(entry.quote, 240, "evidence.quote");
    if (quote.length < 6) {
      throw new CampaignTemplatePersonalizationValidationError("Evidence quotes must contain at least six characters.");
    }
    if (seen.has(sourceId)) {
      throw new CampaignTemplatePersonalizationValidationError("A suggestion cannot repeat the same evidence source.");
    }
    seen.add(sourceId);

    const trustedSource = trustedSources.get(sourceId);
    if (!trustedSource) {
      throw new CampaignTemplatePersonalizationValidationError("AI referenced a source that AdSyntra did not provide.");
    }
    const normalizedSourceText = trustedSource.searchableText.replace(/\s+/g, " ").toLocaleLowerCase();
    const normalizedQuote = quote.replace(/\s+/g, " ").toLocaleLowerCase();
    if (!normalizedSourceText.includes(normalizedQuote)) {
      throw new CampaignTemplatePersonalizationValidationError("An evidence quote could not be verified against its trusted source.");
    }

    return { sourceId, quote };
  });
}

function sourceForEvidence(
  evidence: ModelPersonalizationSuggestion["evidence"],
  trustedSources: Map<string, TrustedPersonalizationEvidence>,
): CampaignTemplatePersonalizationSuggestionSource[] {
  return evidence.map(({ sourceId, quote }) => {
    const source = trustedSources.get(sourceId);
    if (!source) {
      throw new CampaignTemplatePersonalizationValidationError("Trusted evidence disappeared during validation.");
    }
    return {
      type: source.type,
      title: source.title,
      ...(source.url ? { url: source.url } : {}),
      excerpt: quote,
      retrievedAt: source.retrievedAt,
    };
  });
}

function validateFieldEvidenceRules(
  field: CampaignTemplatePersonalizationField,
  basis: ModelPersonalizationSuggestion["basis"],
  evidence: ModelPersonalizationSuggestion["evidence"],
  suggestedValue: string | null,
  trustedSources: Map<string, TrustedPersonalizationEvidence>,
): void {
  if (basis === "HYPOTHESIS" && field === "differentiator") {
    throw new CampaignTemplatePersonalizationValidationError("The differentiator field cannot be supplied as an unsupported AI hypothesis; cite trusted supporting evidence.");
  }
  if (basis === "HYPOTHESIS" && field === "offer") {
    throw new CampaignTemplatePersonalizationValidationError("The offer field cannot be supplied as an unsupported AI hypothesis; cite explicit trusted evidence.");
  }
  if (basis === "HYPOTHESIS" && field === "locationOverride") {
    throw new CampaignTemplatePersonalizationValidationError("The locationOverride field cannot be supplied as an unsupported AI hypothesis; cite trusted location evidence.");
  }

  if (basis === "HYPOTHESIS") {
    if (!["targetCustomer", "workflow"].includes(field) || evidence.length > 0) {
      throw new CampaignTemplatePersonalizationValidationError(
        `The ${field} field cannot be supplied as an unsupported AI hypothesis.`,
      );
    }
    return;
  }

  if (basis === "EVIDENCE" && evidence.length === 0) {
    throw new CampaignTemplatePersonalizationValidationError("Evidence-based suggestions must cite at least one trusted source.");
  }

  if (basis === "NOT_FOUND" && evidence.length > 0) {
    throw new CampaignTemplatePersonalizationValidationError("Not-found suggestions cannot cite evidence.");
  }


  const citedSources = evidence
    .map(({ sourceId }) => trustedSources.get(sourceId))
    .filter((source): source is TrustedPersonalizationEvidence => Boolean(source));
  if (citedSources.some((source) => SOURCE_TYPE_BY_KIND[source.kind] !== source.type)) {
    throw new CampaignTemplatePersonalizationValidationError(
      "A trusted evidence source has an invalid source type for its server-owned classification.",
    );
  }

  const allowedKindsByField: Partial<Record<CampaignTemplatePersonalizationField, string[]>> = {
    productOrService: ["PROFILE_DESCRIPTION", "USER_BUSINESS_DESCRIPTION", "WEBSITE_PAGE"],
    targetCustomer: ["PROFILE_DESCRIPTION", "USER_BUSINESS_DESCRIPTION", "WEBSITE_PAGE"],
    differentiator: ["PROFILE_DESCRIPTION", "USER_BUSINESS_DESCRIPTION", "WEBSITE_PAGE"],
    workflow: ["PROFILE_DESCRIPTION", "USER_BUSINESS_DESCRIPTION", "WEBSITE_PAGE"],
    offer: ["PROFILE_DESCRIPTION", "USER_BUSINESS_DESCRIPTION", "WEBSITE_PAGE"],
    locationOverride: ["PROFILE_ADDRESS", "PROFILE_SERVICE_AREA", "WEBSITE_PAGE"],
  };
  const allowedKinds = allowedKindsByField[field];
  if (allowedKinds && citedSources.some((source) => !allowedKinds.includes(source.kind))) {
    throw new CampaignTemplatePersonalizationValidationError(
      `The ${field} suggestion cites a source that is not suitable for that field.`,
    );
  }

  if (basis === "EVIDENCE" && suggestedValue !== null) {
    const citedWords = new Set(
      evidence.flatMap(({ quote }) =>
        quote.normalize("NFKC").toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [],
      ),
    );
    const claimWords = suggestedValue
      .normalize("NFKC")
      .toLocaleLowerCase()
      .match(/[\p{L}\p{N}]+/gu)
      ?.filter((word) => !NON_FACTUAL_CLAIM_WORDS.has(word)) ?? [];
    const unsupportedWords = claimWords.filter((word) => !citedWords.has(word));
    if (!claimWords.length || unsupportedWords.length) {
      throw new CampaignTemplatePersonalizationValidationError(
        "An evidence-based suggestion contains factual terms that are not present in its cited evidence.",
      );
    }
  }

  if (field === "locationOverride" && basis === "EVIDENCE" && !citedSources.some((source) =>
    source.kind === "PROFILE_ADDRESS" ||
    source.kind === "PROFILE_SERVICE_AREA" ||
    source.kind === "WEBSITE_PAGE"
  )) {
    throw new CampaignTemplatePersonalizationValidationError("Location suggestions must cite an address, service-area or website source.");
  }
}

function deriveStatus(
  field: CampaignTemplatePersonalizationField,
  basis: ModelPersonalizationSuggestion["basis"],
  evidence: ModelPersonalizationSuggestion["evidence"],
  trustedSources: Map<string, TrustedPersonalizationEvidence>,
): CampaignTemplatePersonalizationSuggestion["status"] {
  if (basis === "NOT_FOUND") return "NOT_FOUND";
  if (basis === "HYPOTHESIS") return "AI_HYPOTHESIS";
  if (field === "offer" || field === "locationOverride") return "CONFIRMATION_REQUIRED";

  const hasWebsiteEvidence = evidence.some(({ sourceId }) =>
    trustedSources.get(sourceId)?.type === "WEBSITE",
  );
  return hasWebsiteEvidence ? "WEBSITE_EVIDENCE" : "PROFILE_INFORMATION";
}

export function validateModelPersonalizationSuggestions(
  value: unknown,
  trustedEvidence: TrustedPersonalizationEvidence[],
): CampaignTemplatePersonalizationSuggestion[] {
  if (!isRecord(value)) {
    throw new CampaignTemplatePersonalizationValidationError("AI response must be a JSON object.");
  }
  assertOnlyKeys(value, ALLOWED_MODEL_KEYS, "AI response");

  if (!Array.isArray(value.suggestions) || value.suggestions.length !== CAMPAIGN_TEMPLATE_PERSONALIZATION_FIELDS.length) {
    throw new CampaignTemplatePersonalizationValidationError("AI must return exactly one suggestion for each of the six personalization fields.");
  }

  const trustedSources = new Map(trustedEvidence.map((source) => [source.id, source]));
  const seenFields = new Set<string>();

  const suggestions = value.suggestions.map((rawSuggestion): CampaignTemplatePersonalizationSuggestion => {
    if (!isRecord(rawSuggestion)) {
      throw new CampaignTemplatePersonalizationValidationError("Each AI suggestion must be an object.");
    }
    assertOnlyKeys(rawSuggestion, ALLOWED_SUGGESTION_KEYS, "suggestion");

    if (
      typeof rawSuggestion.field !== "string" ||
      !CAMPAIGN_TEMPLATE_PERSONALIZATION_FIELDS.includes(rawSuggestion.field as CampaignTemplatePersonalizationField)
    ) {
      throw new CampaignTemplatePersonalizationValidationError("AI returned an unsupported personalization field.");
    }
    const field = rawSuggestion.field as CampaignTemplatePersonalizationField;
    if (seenFields.has(field)) {
      throw new CampaignTemplatePersonalizationValidationError(`AI returned more than one suggestion for ${field}.`);
    }
    seenFields.add(field);

    const explanation = normalizeText(rawSuggestion.explanation, 500, `${field}.explanation`);
    const basis = rawSuggestion.basis;
    if (basis !== "EVIDENCE" && basis !== "HYPOTHESIS" && basis !== "NOT_FOUND") {
      throw new CampaignTemplatePersonalizationValidationError(`${field}.basis is invalid.`);
    }

    const evidence = normalizeEvidence(rawSuggestion.evidence, trustedSources);
    let suggestedValue: string | null;
    if (rawSuggestion.suggestedValue === null) {
      suggestedValue = null;
    } else {
      suggestedValue = normalizeText(
        rawSuggestion.suggestedValue,
        FIELD_MAX_LENGTH[field],
        `${field}.suggestedValue`,
      );
    }

    validateFieldEvidenceRules(field, basis, evidence, suggestedValue, trustedSources);

    if (basis === "NOT_FOUND" && suggestedValue !== null) {
      throw new CampaignTemplatePersonalizationValidationError("Not-found suggestions must have a null value.");
    }
    if (basis !== "NOT_FOUND" && suggestedValue === null) {
      throw new CampaignTemplatePersonalizationValidationError("Evidence and hypothesis suggestions must contain a value.");
    }

    const status = deriveStatus(field, basis, evidence, trustedSources);
    const sources = sourceForEvidence(evidence, trustedSources);
    const requiresConfirmation =
      status === "CONFIRMATION_REQUIRED" ||
      status === "AI_HYPOTHESIS";

    return {
      field,
      suggestedValue,
      status,
      explanation,
      sources,
      requiresConfirmation,
    };
  });

  for (const field of CAMPAIGN_TEMPLATE_PERSONALIZATION_FIELDS) {
    if (!seenFields.has(field)) {
      throw new CampaignTemplatePersonalizationValidationError(`AI omitted the ${field} suggestion.`);
    }
  }

  return suggestions;
}
