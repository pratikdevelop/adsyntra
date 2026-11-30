import {
  ONBOARDING_GOALS,
  ONBOARDING_MODES,
  ONBOARDING_PROVIDERS,
  type OnboardingGoal,
  type OnboardingMode,
  type OnboardingProvider,
} from "./onboarding-run.types.js";

export interface CreateOnboardingRunInput {
  mode: OnboardingMode;
  idempotencyKey: string;
}

export interface UpdateOnboardingRunInput {
  primaryGoal?: OnboardingGoal;
  selectedProviders?: OnboardingProvider[];
}

type RecordValue = Record<string, unknown>;

function asRecord(value: unknown, label: string): RecordValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return value as RecordValue;
}

function assertAllowedKeys(record: RecordValue, allowed: readonly string[]): void {
  const unexpected = Object.keys(record).find((key) => !allowed.includes(key));
  if (unexpected) throw new Error(`Unsupported field: ${unexpected}.`);
}

export function parseCreateOnboardingRun(input: unknown): CreateOnboardingRunInput {
  const record = asRecord(input, "Request body");
  assertAllowedKeys(record, ["mode", "idempotencyKey"]);

  if (typeof record.mode !== "string" || !ONBOARDING_MODES.includes(record.mode as OnboardingMode)) {
    throw new Error(`mode must be one of: ${ONBOARDING_MODES.join(", ")}.`);
  }
  if (typeof record.idempotencyKey !== "string" || !record.idempotencyKey.trim()) {
    throw new Error("idempotencyKey is required.");
  }
  const idempotencyKey = record.idempotencyKey.trim();
  if (idempotencyKey.length > 128) throw new Error("idempotencyKey must be 128 characters or fewer.");

  return { mode: record.mode as OnboardingMode, idempotencyKey };
}

export function parseUpdateOnboardingRun(input: unknown): UpdateOnboardingRunInput {
  const record = asRecord(input, "Request body");
  assertAllowedKeys(record, ["primaryGoal", "selectedProviders"]);
  const result: UpdateOnboardingRunInput = {};

  if (Object.prototype.hasOwnProperty.call(record, "primaryGoal")) {
    if (typeof record.primaryGoal !== "string" || !ONBOARDING_GOALS.includes(record.primaryGoal as OnboardingGoal)) {
      throw new Error(`primaryGoal must be one of: ${ONBOARDING_GOALS.join(", ")}.`);
    }
    result.primaryGoal = record.primaryGoal as OnboardingGoal;
  }

  if (Object.prototype.hasOwnProperty.call(record, "selectedProviders")) {
    if (!Array.isArray(record.selectedProviders)) {
      throw new Error("selectedProviders must be an array.");
    }
    const providers = record.selectedProviders;
    if (providers.length < 1 || providers.some((provider) =>
      typeof provider !== "string" || !ONBOARDING_PROVIDERS.includes(provider as OnboardingProvider),
    )) {
      throw new Error("Select at least one supported provider: google or meta.");
    }
    result.selectedProviders = [...new Set(providers as OnboardingProvider[])];
  }

  if (Object.keys(result).length === 0) {
    throw new Error("Provide at least one supported onboarding update.");
  }
  return result;
}
