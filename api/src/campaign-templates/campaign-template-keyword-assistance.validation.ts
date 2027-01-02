import { getGoogleAdsKeywordTextError } from "../utils/google-ads-keyword.validation.js";

export type CampaignTemplateKeywordAssistanceMode =
  | "REFINE_TEMPLATE_KEYWORDS"
  | "SUGGEST_MORE_KEYWORDS";

export interface CampaignTemplateKeywordAssistanceRequest {
  mode: CampaignTemplateKeywordAssistanceMode;
  businessContext: string;
  campaignContext: string;
  sourceKeywords: string[];
  existingKeywords: string[];
}

export interface CampaignTemplateKeywordSuggestion {
  keyword: string;
  reason: string;
  sourceKeyword?: string;
}

export interface CampaignTemplateKeywordAssistanceResponse {
  mode: CampaignTemplateKeywordAssistanceMode;
  suggestions: CampaignTemplateKeywordSuggestion[];
  omittedInvalidOrDuplicateCount: number;
}

export class CampaignTemplateKeywordAssistanceValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CampaignTemplateKeywordAssistanceValidationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function assertOnlyKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
  label: string,
): void {
  const unsupported = Object.keys(value).find((key) => !allowed.includes(key));
  if (unsupported) {
    throw new CampaignTemplateKeywordAssistanceValidationError(
      "Unsupported " + label + " field: " + unsupported + ".",
    );
  }
}

function normalizeText(value: unknown, label: string, maxLength: number): string {
  if (typeof value !== "string") {
    throw new CampaignTemplateKeywordAssistanceValidationError(label + " must be text.");
  }
  const normalized = value.trim().replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ");
  if (normalized.length > maxLength) {
    throw new CampaignTemplateKeywordAssistanceValidationError(
      label + " must be " + maxLength + " characters or fewer.",
    );
  }
  return normalized;
}

function normalizeLines(value: unknown, label: string, maxItems: number, maxItemLength: number): string[] {
  if (!Array.isArray(value) || value.length > maxItems) {
    throw new CampaignTemplateKeywordAssistanceValidationError(
      label + " must contain no more than " + maxItems + " items.",
    );
  }
  const seen = new Set<string>();
  return value.map((item, index) => {
    const normalized = normalizeText(item, label + "[" + index + "]", maxItemLength);
    if (!normalized) {
      throw new CampaignTemplateKeywordAssistanceValidationError(label + " cannot contain empty items.");
    }
    const key = normalized.toLocaleLowerCase();
    if (seen.has(key)) {
      throw new CampaignTemplateKeywordAssistanceValidationError(label + " cannot contain duplicates.");
    }
    seen.add(key);
    return normalized;
  });
}

export function validateCampaignTemplateKeywordAssistanceRequest(
  value: unknown,
): CampaignTemplateKeywordAssistanceRequest {
  if (!isRecord(value)) {
    throw new CampaignTemplateKeywordAssistanceValidationError("Request body must be an object.");
  }
  assertOnlyKeys(
    value,
    ["mode", "businessContext", "campaignContext", "sourceKeywords", "existingKeywords"],
    "request",
  );

  if (
    value.mode !== "REFINE_TEMPLATE_KEYWORDS" &&
    value.mode !== "SUGGEST_MORE_KEYWORDS"
  ) {
    throw new CampaignTemplateKeywordAssistanceValidationError("Unsupported keyword assistance mode.");
  }

  const sourceKeywords = normalizeLines(value.sourceKeywords, "sourceKeywords", 30, 300);
  const existingKeywords = value.existingKeywords === undefined
    ? []
    : normalizeLines(value.existingKeywords, "existingKeywords", 100, 300);
  const businessContext = normalizeText(value.businessContext ?? "", "businessContext", 2_000);
  const campaignContext = normalizeText(value.campaignContext ?? "", "campaignContext", 2_000);

  if (value.mode === "REFINE_TEMPLATE_KEYWORDS" && sourceKeywords.length === 0) {
    throw new CampaignTemplateKeywordAssistanceValidationError(
      "The selected template does not contain any Search keyword themes to refine.",
    );
  }
  if (
    value.mode === "SUGGEST_MORE_KEYWORDS" &&
    sourceKeywords.length === 0 &&
    existingKeywords.length === 0 &&
    !businessContext &&
    !campaignContext
  ) {
    throw new CampaignTemplateKeywordAssistanceValidationError(
      "Add business or campaign details before requesting AI keyword ideas.",
    );
  }

  return {
    mode: value.mode,
    businessContext,
    campaignContext,
    sourceKeywords,
    existingKeywords,
  };
}

export function validateModelCampaignTemplateKeywordSuggestions(
  value: unknown,
  request: CampaignTemplateKeywordAssistanceRequest,
): CampaignTemplateKeywordAssistanceResponse {
  if (!isRecord(value)) {
    throw new CampaignTemplateKeywordAssistanceValidationError("AI response must be a JSON object.");
  }
  assertOnlyKeys(value, ["suggestions"], "AI response");
  const maximumSuggestions = request.mode === "REFINE_TEMPLATE_KEYWORDS"
    ? request.sourceKeywords.length
    : 12;
  if (!Array.isArray(value.suggestions) || value.suggestions.length === 0 || value.suggestions.length > maximumSuggestions) {
    throw new CampaignTemplateKeywordAssistanceValidationError(
      "AI returned an unexpected number of keyword suggestions.",
    );
  }

  const existing = new Set([
    ...request.existingKeywords,
    ...request.sourceKeywords,
  ].map((keyword) => keyword.toLocaleLowerCase()));
  const sourceSet = new Set(request.sourceKeywords);
  const usedSources = new Set<string>();
  const suggestions: CampaignTemplateKeywordSuggestion[] = [];
  let omittedInvalidOrDuplicateCount = 0;

  for (const item of value.suggestions) {
    if (!isRecord(item)) {
      throw new CampaignTemplateKeywordAssistanceValidationError("Each AI keyword suggestion must be an object.");
    }
    assertOnlyKeys(item, ["sourceKeyword", "keyword", "reason"], "keyword suggestion");
    const keyword = normalizeText(item.keyword, "keyword", 300);
    const reason = normalizeText(item.reason, "reason", 240);
    if (!reason) {
      throw new CampaignTemplateKeywordAssistanceValidationError("Each keyword suggestion requires a short reason.");
    }

    let sourceKeyword: string | undefined;
    if (request.mode === "REFINE_TEMPLATE_KEYWORDS") {
      if (typeof item.sourceKeyword !== "string" || !sourceSet.has(item.sourceKeyword)) {
        throw new CampaignTemplateKeywordAssistanceValidationError(
          "A refined keyword must map to one of the supplied template keywords.",
        );
      }
      sourceKeyword = item.sourceKeyword;
      if (usedSources.has(sourceKeyword)) {
        throw new CampaignTemplateKeywordAssistanceValidationError(
          "AI returned more than one rephrase for the same template keyword.",
        );
      }
      usedSources.add(sourceKeyword);
    } else if (item.sourceKeyword !== undefined && item.sourceKeyword !== null) {
      throw new CampaignTemplateKeywordAssistanceValidationError(
        "Additional keyword suggestions must not claim to be template rephrases.",
      );
    }

    const keywordError = getGoogleAdsKeywordTextError(keyword);
    const identity = keyword.toLocaleLowerCase();
    const sourceIdentity = sourceKeyword?.toLocaleLowerCase();
    if (
      keywordError ||
      existing.has(identity) ||
      (sourceIdentity && sourceIdentity === identity)
    ) {
      omittedInvalidOrDuplicateCount += 1;
      continue;
    }

    existing.add(identity);
    suggestions.push({
      keyword,
      reason,
      ...(sourceKeyword ? { sourceKeyword } : {}),
    });
  }

  if (request.mode === "REFINE_TEMPLATE_KEYWORDS" && usedSources.size !== request.sourceKeywords.length) {
    throw new CampaignTemplateKeywordAssistanceValidationError(
      "AI must return exactly one rephrased keyword for each supplied template keyword.",
    );
  }
  if (suggestions.length === 0) {
    throw new CampaignTemplateKeywordAssistanceValidationError(
      "No valid, unique keywords were returned. Try again with a narrower business description.",
    );
  }

  return {
    mode: request.mode,
    suggestions,
    omittedInvalidOrDuplicateCount,
  };
}
