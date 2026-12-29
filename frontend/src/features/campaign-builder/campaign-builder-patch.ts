import { isAccountAudiencePatchValue } from "./account-audience-patch";
import { isMetaCampaignLocationPatchValue } from "./meta-location-patch";
import { inspectSharedObjectiveSupport, isSharedBusinessObjective } from "./objective-mapping";
import type {
  CampaignCapabilityDefinition,
  CampaignCapabilityProvider,
  CapabilityImplementationStatus,
} from "../../interfaces/campaign-capability.interface";

export type CampaignPatchValue =
  | string
  | number
  | boolean
  | null
  | CampaignPatchValue[]
  | { [key: string]: CampaignPatchValue };

/** @deprecated Use CampaignPatchValue; retained for existing imports. */
export type CampaignPatchPrimitive = CampaignPatchValue;
type CampaignFeature = keyof CampaignCapabilityDefinition["features"];

export type CampaignBuilderPatchFieldPath =
  | "campaign.name"
  | "campaign.objective"
  | "campaign.websiteUrl"
  | "campaign.description"
  | "campaign.dailyBudget"
  | "campaign.currency"
  | "campaign.locations"
  | "campaign.languages"
  | "campaign.targetAudience"
  | "campaign.keywords"
  | "campaign.messaging.primaryText"
  | "campaign.messaging.headline"
  | "campaign.messaging.description"
  | "campaign.callToAction"
  | "campaign.platforms"
  | "campaign.startDate"
  | "campaign.endDate";

export type CampaignBuilderPatchTask =
  | "campaign-insights.deep-analysis"
  | "campaign-setup.blueprint-generation"
  | "campaign-setup.section-refinement"
  | "ai-creative.copy"
  | "campaign-template.ranking"
  | "campaign-template.personalization"
  | "campaign-template.keyword-assistance";

export type CampaignBuilderPatchPhase = "DRAFT" | "EXISTING";

export interface CampaignBuilderPatchChange {
  fieldPath: CampaignBuilderPatchFieldPath;
  beforeValue: CampaignPatchValue;
  afterValue: CampaignPatchValue;
}

export interface CampaignBuilderPatchProposal {
  patchId: string;
  taskId: CampaignBuilderPatchTask;
  provider: CampaignCapabilityProvider;
  campaignType: string;
  accountId: string;
  expectedRevision: number;
  changes: CampaignBuilderPatchChange[];
}

export interface CampaignBuilderPatchContext {
  phase: CampaignBuilderPatchPhase;
  provider: CampaignCapabilityProvider;
  campaignType: string;
  accountId: string;
  campaignStatus?: string | null;
  revision: number;
  currentValues: Partial<Record<CampaignBuilderPatchFieldPath, CampaignPatchValue>>;
  userEditedFieldPaths: readonly CampaignBuilderPatchFieldPath[];
  capability: CampaignCapabilityDefinition;
}

export interface CampaignBuilderPatchFieldReview {
  fieldPath: CampaignBuilderPatchFieldPath;
  currentValue: CampaignPatchValue;
  beforeValue: CampaignPatchValue;
  proposedValue: CampaignPatchValue;
  status: "READY" | "UNCHANGED" | "CONFLICT" | "BLOCKED";
  reason: string | null;
}

export interface CampaignBuilderPatchPreview {
  patchId: string;
  taskId: CampaignBuilderPatchTask;
  provider: CampaignCapabilityProvider;
  campaignType: string;
  accountId: string;
  expectedRevision: number;
  status: "READY" | "CONFLICT" | "BLOCKED";
  changes: CampaignBuilderPatchFieldReview[];
  conflicts: string[];
  blockers: string[];
  warnings: string[];
}

export interface CampaignBuilderPatchReceipt {
  patchId: string;
  taskId: CampaignBuilderPatchTask;
  provider: CampaignCapabilityProvider;
  campaignType: string;
  accountId: string;
  revisionBefore: number;
  revisionAfter: number;
  changes: CampaignBuilderPatchChange[];
  appliedAt: string;
}

export type CampaignBuilderPatchApplyResult =
  | {
      status: "APPLIED";
      values: Partial<Record<CampaignBuilderPatchFieldPath, CampaignPatchPrimitive>>;
      revision: number;
      receipt: CampaignBuilderPatchReceipt;
    }
  | {
      status: "REVIEW_REQUIRED";
      reason: string;
      conflicts: string[];
    };

export type CampaignBuilderPatchUndoResult =
  | {
      status: "UNDONE";
      values: Partial<Record<CampaignBuilderPatchFieldPath, CampaignPatchPrimitive>>;
      revision: number;
    }
  | {
      status: "CONFLICT";
      reason: string;
      conflicts: string[];
    };

const TASK_WRITABLE_FIELDS: Record<CampaignBuilderPatchTask, readonly CampaignBuilderPatchFieldPath[]> = {
  "campaign-insights.deep-analysis": [],
  "campaign-setup.blueprint-generation": [
    "campaign.name",
    "campaign.objective",
    "campaign.websiteUrl",
    "campaign.description",
    "campaign.dailyBudget",
    "campaign.locations",
    "campaign.languages",
    "campaign.targetAudience",
    "campaign.startDate",
    "campaign.endDate",
  ],
  "campaign-setup.section-refinement": [
    "campaign.locations",
    "campaign.languages",
    "campaign.targetAudience",
    "campaign.messaging.primaryText",
    "campaign.messaging.headline",
    "campaign.messaging.description",
  ],
  "ai-creative.copy": [
    "campaign.messaging.primaryText",
    "campaign.messaging.headline",
    "campaign.messaging.description",
    "campaign.callToAction",
  ],
  "campaign-template.ranking": [],
  "campaign-template.personalization": [
    "campaign.description",
    "campaign.targetAudience",
    "campaign.locations",
    "campaign.languages",
  ],
  "campaign-template.keyword-assistance": ["campaign.keywords"],
};

const FEATURE_BY_FIELD: Partial<Record<CampaignBuilderPatchFieldPath, CampaignFeature>> = {
  "campaign.websiteUrl": "identityAndDestination",
  "campaign.description": "identityAndDestination",
  "campaign.dailyBudget": "budget",
  "campaign.locations": "locationTargeting",
  "campaign.languages": "languageTargeting",
  "campaign.targetAudience": "audienceTargeting",
  "campaign.messaging.primaryText": "creativeAssets",
  "campaign.messaging.headline": "creativeAssets",
  "campaign.messaging.description": "creativeAssets",
  "campaign.callToAction": "creativeAssets",
  "campaign.startDate": "schedule",
  "campaign.endDate": "schedule",
};

const EXISTING_EDITABLE_FIELDS = new Set<CampaignBuilderPatchFieldPath>([
  "campaign.name",
  "campaign.dailyBudget",
  "campaign.startDate",
  "campaign.endDate",
]);

const BLOCKED_CAPABILITY_STATUSES = new Set<CapabilityImplementationStatus>([
  "NOT_IMPLEMENTED",
  "BLOCKED_EXTERNAL",
  "READ_ONLY",
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isJsonValue(value: unknown): value is CampaignPatchValue {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJsonValue);
  return isPlainRecord(value) && Object.values(value).every(isJsonValue);
}

function clonePatchValue<T extends CampaignPatchValue>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => clonePatchValue(item)) as T;
  if (isPlainRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, clonePatchValue(item as CampaignPatchValue)]),
    ) as T;
  }
  return value;
}

function patchValuesEqual(left: CampaignPatchValue, right: CampaignPatchValue): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left)
      && Array.isArray(right)
      && left.length === right.length
      && left.every((item, index) => {
        const rightItem = right[index];
        return rightItem !== undefined && patchValuesEqual(item, rightItem);
      });
  }
  if (isPlainRecord(left) || isPlainRecord(right)) {
    if (!isPlainRecord(left) || !isPlainRecord(right)) return false;
    const leftKeys = Object.keys(left).sort();
    const rightKeys = Object.keys(right).sort();
    return leftKeys.length === rightKeys.length
      && leftKeys.every((key, index) => key === rightKeys[index]
        && isJsonValue(left[key])
        && isJsonValue(right[key])
        && patchValuesEqual(left[key] as CampaignPatchValue, right[key] as CampaignPatchValue));
  }
  return false;
}

function isNonEmptyStringArray(value: unknown, maxLength = 120): value is string[] {
  return Array.isArray(value)
    && value.length > 0
    && value.every((item) => typeof item === "string"
      && item.trim().length > 0
      && item.length <= maxLength);
}

function validStructuredFieldValue(
  fieldPath: CampaignBuilderPatchFieldPath,
  value: CampaignPatchValue,
): boolean {
  if (fieldPath === "campaign.objective") return isSharedBusinessObjective(value);
  if (fieldPath === "campaign.locations") {
    if (isMetaCampaignLocationPatchValue(value)) return true;
    if (!isPlainRecord(value)) return false;
    const source = value.source;
    const mode = value.mode;
    const values = value.values;
    // A saved business address/service area is profile context, not advertiser-approved ad targeting.
    return (source === "CAMPAIGN_INPUT" || source === "NEEDS_ADVERTISER_INPUT")
      && ["BUSINESS_LOCATION", "SERVICE_AREAS", "CAMPAIGN_OVERRIDE", "ADVERTISER_DEFINED"].includes(String(mode))
      && isNonEmptyStringArray(values, 160)
      && value.recommendationOnly === true;
  }
  if (fieldPath === "campaign.languages") {
    return isNonEmptyStringArray(value, 64);
  }
  if (fieldPath === "campaign.targetAudience") {
    if (isAccountAudiencePatchValue(value)) return true;
    if (typeof value === "string") return value.trim().length > 0 && value.length <= 2_000;
    return Array.isArray(value)
      && value.length > 0
      && value.every((item) => isPlainRecord(item)
        && typeof item.id === "string" && item.id.trim().length > 0
        && typeof item.title === "string" && item.title.trim().length > 0
        && typeof item.persona === "string" && item.persona.trim().length > 0
        && typeof item.rationale === "string"
        && Array.isArray(item.interestThemes)
        && item.interestThemes.every((theme) => typeof theme === "string" && theme.trim().length > 0));
  }
  if (fieldPath === "campaign.keywords") {
    return Array.isArray(value)
      && value.length <= 1_000
      && value.every((keyword) => typeof keyword === "string"
        && keyword.trim().length > 0
        && keyword.length <= 80);
  }
  return false;
}

function validPatchBaselineValue(
  fieldPath: CampaignBuilderPatchFieldPath,
  value: CampaignPatchValue,
): boolean {
  // Empty draft fields are valid baselines for proposals, but not valid proposed values.
  if (value === null && ["campaign.name", "campaign.objective", "campaign.dailyBudget"].includes(fieldPath)) return true;
  if (fieldPath === "campaign.languages" && Array.isArray(value) && value.length === 0) return true;
  return validPrimitiveForField(fieldPath, value);
}

function validPrimitiveForField(
  fieldPath: CampaignBuilderPatchFieldPath,
  value: CampaignPatchValue,
): boolean {
  if (!isJsonValue(value)) return false;
  if (value === null) {
    return [
      "campaign.websiteUrl",
      "campaign.description",
      "campaign.locations",
      "campaign.languages",
      "campaign.targetAudience",
      "campaign.keywords",
      "campaign.startDate",
      "campaign.endDate",
    ].includes(fieldPath);
  }
  if (fieldPath === "campaign.objective") return isSharedBusinessObjective(value);
  if (["campaign.locations", "campaign.languages", "campaign.targetAudience", "campaign.keywords"].includes(fieldPath)) {
    // Keep legacy free-text audience values readable while validating all structured targeting values.
    if (fieldPath === "campaign.targetAudience" && typeof value === "string") return value.trim().length > 0 && value.length <= 2_000;
    return validStructuredFieldValue(fieldPath, value);
  }
  if (fieldPath === "campaign.dailyBudget") {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
  }
  if (fieldPath === "campaign.startDate" || fieldPath === "campaign.endDate") {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(value + "T00:00:00.000Z");
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }
  if (fieldPath === "campaign.websiteUrl") {
    if (typeof value !== "string" || value.trim().length > 2_000) return false;
    try {
      const parsed = new URL(value);
      return ["http:", "https:"].includes(parsed.protocol);
    } catch {
      return false;
    }
  }
  if (typeof value !== "string") return false;
  if (fieldPath === "campaign.name") return value.trim().length > 0 && value.length <= 120;
  if (fieldPath === "campaign.messaging.primaryText") return value.length <= 5_000;
  return value.length <= 2_000;
}

function addCapabilityWarningsOrBlockers(
  context: CampaignBuilderPatchContext,
  fieldPath: CampaignBuilderPatchFieldPath,
  proposedValue: CampaignPatchValue,
  blockers: string[],
  warnings: string[],
): void {
  const capability = context.capability;
  if (context.phase === "EXISTING") {
    const editStatus = capability.operations.editConfiguration.status;
    if (BLOCKED_CAPABILITY_STATUSES.has(editStatus)) {
      blockers.push("Configuration editing is not available for this campaign type.");
      return;
    }
    if (context.campaignStatus?.toUpperCase() !== "PAUSED") {
      blockers.push("Existing campaign changes are only supported while the campaign is PAUSED.");
      return;
    }
    if (!EXISTING_EDITABLE_FIELDS.has(fieldPath)) {
      blockers.push(fieldPath + " is not in the verified existing-campaign edit subset.");
      return;
    }
    if (editStatus === "PARTIAL") warnings.push(capability.operations.editConfiguration.summary);
    if (fieldPath === "campaign.name") {
      if (capability.operations.rename.status !== "IMPLEMENTED_IN_SOURCE") {
        blockers.push("Campaign rename is not implemented for this campaign type.");
      }
      return;
    }
  } else {
    const createStatus = capability.operations.create.status;
    if (BLOCKED_CAPABILITY_STATUSES.has(createStatus)) {
      blockers.push("Campaign creation is unavailable for this provider campaign type.");
      return;
    }
    if (createStatus === "PARTIAL") warnings.push(capability.operations.create.summary);
    if (fieldPath === "campaign.name") return;
  }

  if (fieldPath === "campaign.objective") {
    if (!isSharedBusinessObjective(proposedValue)) {
      blockers.push("The proposed business objective is not a supported AdSyntra objective.");
      return;
    }
    const objectiveSupport = inspectSharedObjectiveSupport(capability, proposedValue);
    if (!objectiveSupport.supported) blockers.push(objectiveSupport.reason ?? "The provider capability does not support this business objective.");
    return;
  }

  if (fieldPath === "campaign.keywords") {
    if (context.provider !== "googleAds" || context.campaignType.trim().toUpperCase() !== "SEARCH") {
      blockers.push("Keyword assistance is currently supported only for Google Ads Search campaigns.");
    }
    return;
  }

  const feature = FEATURE_BY_FIELD[fieldPath];
  if (!feature) {
    blockers.push("The Campaign Capability Registry has no writable feature mapping for " + fieldPath + ".");
    return;
  }
  const detail = capability.features[feature];
  if (!detail || BLOCKED_CAPABILITY_STATUSES.has(detail.status)) {
    blockers.push("The selected campaign type does not support " + feature + " in the current capability registry.");
    return;
  }
  if (detail.status === "PARTIAL") {
    warnings.push(detail.summary);
    if (detail.limitations?.length) warnings.push(...detail.limitations);
  }
}

export function previewCampaignBuilderPatch(
  proposal: CampaignBuilderPatchProposal,
  context: CampaignBuilderPatchContext,
): CampaignBuilderPatchPreview {
  const blockers: string[] = [];
  const conflicts: string[] = [];
  const warnings: string[] = [];
  const reviews: CampaignBuilderPatchFieldReview[] = [];

  if (!proposal.patchId.trim()) blockers.push("A patch ID is required.");
  if (!proposal.accountId.trim() || proposal.accountId !== context.accountId) {
    blockers.push("The patch account does not match the currently selected account.");
  }
  if (
    proposal.provider !== context.provider
    || proposal.provider !== context.capability.provider
    || proposal.campaignType.trim().toUpperCase() !== context.campaignType.trim().toUpperCase()
    || proposal.campaignType.trim().toUpperCase() !== context.capability.builderCampaignType.trim().toUpperCase()
  ) {
    blockers.push("The patch provider or campaign type does not match the current capability context.");
  }
  if (proposal.expectedRevision !== context.revision) {
    conflicts.push("The draft revision changed after this patch was generated. Refresh the patch before applying it.");
  }
  if (!proposal.changes.length) blockers.push("The patch does not contain any field changes.");
  if (proposal.changes.length > 30) blockers.push("A patch may contain at most 30 field changes.");

  const seen = new Set<string>();
  for (const change of proposal.changes) {
    const fieldPath = change.fieldPath;
    const currentValue = context.currentValues[fieldPath] ?? null;
    let status: CampaignBuilderPatchFieldReview["status"] = "READY";
    let reason: string | null = null;

    if (seen.has(fieldPath)) {
      status = "BLOCKED";
      reason = "A patch cannot contain the same field more than once.";
      blockers.push(fieldPath + " appears more than once.");
    }
    seen.add(fieldPath);

    if (!TASK_WRITABLE_FIELDS[proposal.taskId]?.includes(fieldPath)) {
      status = "BLOCKED";
      reason = "This AI task is not permitted to write " + fieldPath + ".";
      blockers.push(reason);
    } else if (
      !validPatchBaselineValue(fieldPath, change.beforeValue)
      || !validPrimitiveForField(fieldPath, change.afterValue)
      || (fieldPath === "campaign.targetAudience"
        && isAccountAudiencePatchValue(change.afterValue)
        && change.afterValue.provider !== proposal.provider)
    ) {
      status = "BLOCKED";
      reason = "The proposed field value has an invalid type or format.";
      blockers.push(fieldPath + " has an invalid value type or format.");
    } else {
      const beforeCapabilityBlockers = blockers.length;
      addCapabilityWarningsOrBlockers(context, fieldPath, change.afterValue, blockers, warnings);
      if (blockers.length > beforeCapabilityBlockers) {
        status = "BLOCKED";
        reason = blockers[blockers.length - 1] ?? "The Campaign Capability Registry blocks this field.";
      } else if (context.userEditedFieldPaths.includes(fieldPath)) {
        status = "CONFLICT";
        reason = "You edited this field manually. The AI suggestion cannot overwrite your value.";
        conflicts.push(fieldPath + " was edited manually.");
      } else if (!patchValuesEqual(currentValue, change.beforeValue)) {
        status = "CONFLICT";
        reason = "The field changed after the AI suggestion was generated.";
        conflicts.push(fieldPath + " no longer matches the value used to generate this patch.");
      } else if (patchValuesEqual(currentValue, change.afterValue)) {
        status = "UNCHANGED";
        reason = "The current field already matches the proposed value.";
      }
    }

    reviews.push({
      fieldPath,
      currentValue,
      beforeValue: change.beforeValue,
      proposedValue: change.afterValue,
      status,
      reason,
    });
  }

  const proposedStartDate = proposal.changes.find((change) => change.fieldPath === "campaign.startDate")?.afterValue;
  const proposedEndDate = proposal.changes.find((change) => change.fieldPath === "campaign.endDate")?.afterValue;
  const startDate = typeof proposedStartDate === "string"
    ? proposedStartDate
    : context.currentValues["campaign.startDate"];
  const endDate = typeof proposedEndDate === "string"
    ? proposedEndDate
    : context.currentValues["campaign.endDate"];
  if (typeof startDate === "string" && typeof endDate === "string" && startDate > endDate) {
    blockers.push("The proposed campaign end date cannot be earlier than its start date.");
  }

  if (
    blockers.length === 0
    && conflicts.length === 0
    && !reviews.some((review) => review.status === "READY")
  ) {
    blockers.push("All proposed fields already match their current values; there is no change to apply.");
  }

  const status = blockers.length
    ? "BLOCKED"
    : conflicts.length
      ? "CONFLICT"
      : "READY";
  return {
    patchId: proposal.patchId,
    taskId: proposal.taskId,
    provider: proposal.provider,
    campaignType: proposal.campaignType,
    accountId: proposal.accountId,
    expectedRevision: proposal.expectedRevision,
    status,
    changes: reviews,
    conflicts: [...new Set(conflicts)],
    blockers: [...new Set(blockers)],
    warnings: [...new Set(warnings)],
  };
}

export function applyCampaignBuilderPatch(input: {
  preview: CampaignBuilderPatchPreview;
  context: CampaignBuilderPatchContext;
  explicitlyApproved: boolean;
  now?: Date;
}): CampaignBuilderPatchApplyResult {
  const { preview, context } = input;
  if (!input.explicitlyApproved) {
    return {
      status: "REVIEW_REQUIRED",
      reason: "An explicit user approval is required before applying an AI patch.",
      conflicts: [],
    };
  }
  if (preview.status !== "READY") {
    return {
      status: "REVIEW_REQUIRED",
      reason: "Resolve every blocker and conflict before applying this patch.",
      conflicts: [...preview.blockers, ...preview.conflicts],
    };
  }
  if (preview.expectedRevision !== context.revision) {
    return {
      status: "REVIEW_REQUIRED",
      reason: "The draft changed after the patch preview. Generate a fresh preview before applying it.",
      conflicts: ["Draft revision changed."],
    };
  }
  if (
    preview.provider !== context.provider
    || preview.provider !== context.capability.provider
    || preview.campaignType.trim().toUpperCase() !== context.campaignType.trim().toUpperCase()
    || preview.campaignType.trim().toUpperCase() !== context.capability.builderCampaignType.trim().toUpperCase()
    || preview.accountId !== context.accountId
  ) {
    return {
      status: "REVIEW_REQUIRED",
      reason: "The selected provider, campaign type or account changed after preview.",
      conflicts: ["Campaign context changed."],
    };
  }

  const conflicts = preview.changes.flatMap((change) => {
    if (context.userEditedFieldPaths.includes(change.fieldPath)) {
      return [change.fieldPath + " was edited manually after preview."];
    }
    if (!patchValuesEqual(context.currentValues[change.fieldPath] ?? null, change.beforeValue)) {
      return [change.fieldPath + " changed after preview."];
    }
    return [];
  });
  if (conflicts.length) {
    return {
      status: "REVIEW_REQUIRED",
      reason: "The draft changed after preview; no field was modified.",
      conflicts,
    };
  }

  const values = Object.fromEntries(
    Object.entries(context.currentValues).map(([key, value]) => [key, value === undefined ? null : clonePatchValue(value)]),
  ) as Partial<Record<CampaignBuilderPatchFieldPath, CampaignPatchValue>>;
  const changes = preview.changes
    .filter((change) => change.status === "READY")
    .map((change) => ({
      fieldPath: change.fieldPath,
      beforeValue: change.beforeValue,
      afterValue: change.proposedValue,
    }));
  if (!changes.length) {
    return {
      status: "REVIEW_REQUIRED",
      reason: "There are no changed fields to apply.",
      conflicts: [],
    };
  }
  for (const change of changes) values[change.fieldPath] = clonePatchValue(change.afterValue);
  const revisionAfter = context.revision + 1;
  return {
    status: "APPLIED",
    values,
    revision: revisionAfter,
    receipt: {
      patchId: preview.patchId,
      taskId: preview.taskId,
      provider: preview.provider,
      campaignType: preview.campaignType,
      accountId: preview.accountId,
      revisionBefore: context.revision,
      revisionAfter,
      changes,
      appliedAt: (input.now ?? new Date()).toISOString(),
    },
  };
}

export function undoCampaignBuilderPatch(
  receipt: CampaignBuilderPatchReceipt,
  context: CampaignBuilderPatchContext,
): CampaignBuilderPatchUndoResult {
  if (
    context.provider !== receipt.provider
    || context.accountId !== receipt.accountId
    || context.campaignType.trim().toUpperCase() !== receipt.campaignType.trim().toUpperCase()
    || context.capability.provider !== receipt.provider
    || context.capability.builderCampaignType.trim().toUpperCase() !== receipt.campaignType.trim().toUpperCase()
  ) {
    return {
      status: "CONFLICT",
      reason: "The selected provider, campaign type or account changed after the patch was applied; undo was withheld.",
      conflicts: ["Campaign context changed."],
    };
  }
  if (context.revision !== receipt.revisionAfter) {
    return {
      status: "CONFLICT",
      reason: "The draft has changed since this patch was applied; undo was withheld to protect newer edits.",
      conflicts: ["Draft revision changed."],
    };
  }
  const conflicts = receipt.changes.flatMap((change) => {
    if (!patchValuesEqual(context.currentValues[change.fieldPath] ?? null, change.afterValue)) {
      return [change.fieldPath + " changed after the patch was applied."];
    }
    return [];
  });
  if (conflicts.length) {
    return {
      status: "CONFLICT",
      reason: "Undo was withheld because one or more fields contain newer values.",
      conflicts,
    };
  }
  const values = { ...context.currentValues };
  for (const change of receipt.changes) values[change.fieldPath] = clonePatchValue(change.beforeValue);
  return { status: "UNDONE", values, revision: context.revision + 1 };
}
