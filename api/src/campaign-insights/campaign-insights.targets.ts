// Advertiser-supplied performance targets for one campaign.
//
// Targets are never invented or suggested by this module or by AI. They are
// numbers the advertiser typed in, validated here and nothing more. Comparing a
// target with the report happens in the frontend summary using the same
// (possibly withheld) CPA/ROAS values the advertiser already sees.

export const MAX_TARGET_CPA = 1_000_000_000;
export const MAX_TARGET_ROAS = 1000;

export class CampaignInsightTargetsValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CampaignInsightTargetsValidationError";
  }
}

export interface CampaignInsightTargetValues {
  /** Target cost per conversion, in the advertising account's currency. */
  targetCpa: number | null;
  /** Target return on ad spend as a ratio, e.g. 3 means 3x. */
  targetRoas: number | null;
}

function parseTargetNumber(value: unknown, label: string, max: number): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new CampaignInsightTargetsValidationError(`${label} must be a number.`);
  }
  if (value <= 0) {
    throw new CampaignInsightTargetsValidationError(`${label} must be greater than zero.`);
  }
  if (value > max) {
    throw new CampaignInsightTargetsValidationError(`${label} is too large.`);
  }
  const rounded = Math.round(value * 100) / 100;
  if (rounded <= 0) {
    throw new CampaignInsightTargetsValidationError(`${label} must be at least 0.01.`);
  }
  return rounded;
}

/**
 * Full-replace semantics: a missing or null field means "no target for that metric".
 * Sending both as null/missing clears the campaign's targets.
 */
export function parseCampaignInsightTargets(body: unknown): CampaignInsightTargetValues {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new CampaignInsightTargetsValidationError("Send the targets as a JSON object.");
  }
  const record = body as Record<string, unknown>;
  return {
    targetCpa: parseTargetNumber(record.targetCpa, "Target cost per conversion", MAX_TARGET_CPA),
    targetRoas: parseTargetNumber(record.targetRoas, "Target ROAS", MAX_TARGET_ROAS),
  };
}
