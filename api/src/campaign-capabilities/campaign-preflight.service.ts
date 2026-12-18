import {
  evaluateCampaignCreateGate,
  getCapabilityConfigurationError,
} from "./campaign-capability.enforcement.js";
import type { CampaignProvider } from "./campaign-capability.types.js";

export type CampaignPreflightAccountRecordStatus = "missing" | "inactive" | "active";
export type CampaignPreflightProviderReadiness =
  | "ready"
  | "action_required"
  | "not_eligible"
  | "permission_missing"
  | "not_selected"
  | "unable_to_verify";
export type CampaignPreflightStatus = "ready" | "attention" | "blocked" | "unverified";

export interface CampaignCapabilityPreflightInput {
  provider: CampaignProvider;
  providerCampaignType: string;
  providerObjective: string;
  configuration: unknown;
  accountRecordStatus: CampaignPreflightAccountRecordStatus;
  providerReadiness: CampaignPreflightProviderReadiness;
  accountName?: string | null;
  accountMessage?: string | null;
  accountCanAdvertise?: boolean | null;
  adsManagementPermission?: "granted" | "declined" | "expired" | "not_granted" | "unknown";
  prerequisiteError?: string | null;
  warnings?: string[];
}

export interface CampaignCapabilityPreflightCheck {
  id: string;
  label: string;
  status: "passed" | "warning" | "blocked" | "unverified";
  message: string;
}

export interface CampaignCapabilityPreflightResult {
  provider: CampaignProvider;
  capabilityId: string | null;
  capabilityLabel: string | null;
  createImplementationStatus: string | null;
  status: CampaignPreflightStatus;
  accountName: string | null;
  accountCanAdvertise: boolean | null;
  canRunProviderValidation: boolean;
  liveCreationAllowedByRegistry: boolean;
  checks: CampaignCapabilityPreflightCheck[];
}

/** Pure readiness evaluator shared by the authenticated route and regression tests. */
export function evaluateCampaignCapabilityPreflight(
  input: CampaignCapabilityPreflightInput,
): CampaignCapabilityPreflightResult {
  const checks: CampaignCapabilityPreflightCheck[] = [];
  const gate = evaluateCampaignCreateGate(
    input.provider,
    input.providerCampaignType,
    true,
    input.configuration,
  );
  const liveGate = evaluateCampaignCreateGate(
    input.provider,
    input.providerCampaignType,
    false,
    input.configuration,
  );
  const capability = gate.capability;

  if (!capability || !gate.allowed) {
    checks.push({
      id: "campaign-capability",
      label: "Campaign type compatibility",
      status: "blocked",
      message: gate.reason ?? "This campaign type is not registered for the selected provider.",
    });
  } else {
    checks.push({
      id: "campaign-capability",
      label: "Campaign type compatibility",
      status: "passed",
      message: `${capability.label} is registered for ${input.provider}.`,
    });
    if (gate.warning) {
      checks.push({
        id: "implementation-scope",
        label: "Implementation scope",
        status: "warning",
        message: gate.warning,
      });
    }
  }

  const configurationError = getCapabilityConfigurationError(
    input.provider,
    input.providerCampaignType,
    input.providerObjective,
    input.configuration,
  );
  checks.push(configurationError
    ? {
        id: "campaign-configuration",
        label: "Objective and bidding compatibility",
        status: "blocked",
        message: configurationError,
      }
    : {
        id: "campaign-configuration",
        label: "Objective and bidding compatibility",
        status: "passed",
        message: "The configured objective, bidding and optimization values match the registered provider options.",
      });

  if (input.accountRecordStatus === "missing") {
    checks.push({
      id: "connected-account",
      label: "Selected advertising account",
      status: "blocked",
      message: "The selected account is not connected to this AdSyntra user. Reconnect the provider or select an account from your connected accounts.",
    });
  } else if (input.accountRecordStatus === "inactive") {
    checks.push({
      id: "connected-account",
      label: "Selected advertising account",
      status: "blocked",
      message: "The selected AdSyntra advertising account is inactive.",
    });
  } else {
    checks.push({
      id: "connected-account",
      label: "Selected advertising account",
      status: "passed",
      message: input.accountName
        ? `The selected account (${input.accountName}) is linked to this AdSyntra user and active.`
        : "The selected account is linked to this AdSyntra user and active.",
    });
    if (input.providerReadiness === "ready") {
      checks.push({
        id: "provider-account-status",
        label: "Provider account status",
        status: "passed",
        message: input.accountMessage || "The provider reports that this account is active.",
      });
    } else if (input.providerReadiness === "action_required" || input.providerReadiness === "not_eligible" || input.providerReadiness === "permission_missing") {
      checks.push({
        id: "provider-account-status",
        label: "Provider account status",
        status: "blocked",
        message: input.accountMessage || "The provider reports that the selected account needs attention or is not eligible.",
      });
    } else {
      checks.push({
        id: "provider-account-status",
        label: "Provider account status",
        status: "unverified",
        message: input.accountMessage || "The provider account status could not be verified.",
      });
    }
  }

  if (input.provider === "metaAds") {
    if (input.adsManagementPermission === "granted") {
      checks.push({
        id: "provider-permission",
        label: "Meta ads_management permission",
        status: "passed",
        message: "Meta reports that ads_management is granted for the connected identity.",
      });
    } else if (input.adsManagementPermission === "unknown") {
      checks.push({
        id: "provider-permission",
        label: "Meta ads_management permission",
        status: "unverified",
        message: "Meta did not confirm ads_management permission. Reconnect or review the Login for Business permission request.",
      });
    } else {
      checks.push({
        id: "provider-permission",
        label: "Meta ads_management permission",
        status: "blocked",
        message: `Meta reports ads_management as ${input.adsManagementPermission}. Grant this permission before campaign work.`,
      });
    }

    if (input.accountCanAdvertise === true) {
      checks.push({
        id: "account-advertising-role",
        label: "Meta Ad Account role",
        status: "passed",
        message: "The connected Meta identity has an advertising task on this Ad Account.",
      });
    } else if (input.accountCanAdvertise === false) {
      checks.push({
        id: "account-advertising-role",
        label: "Meta Ad Account role",
        status: "blocked",
        message: "The connected Meta identity does not have ADVERTISE or MANAGE access on this Ad Account.",
      });
    } else {
      checks.push({
        id: "account-advertising-role",
        label: "Meta Ad Account role",
        status: "unverified",
        message: "Meta did not return the Ad Account task list, so advertising access could not be confirmed.",
      });
    }

    if (input.prerequisiteError) {
      checks.push({
        id: "campaign-prerequisites",
        label: "Meta campaign resources and targeting",
        status: "blocked",
        message: input.prerequisiteError,
      });
    } else if (
      input.accountRecordStatus === "active" &&
      input.providerReadiness === "ready" &&
      input.accountCanAdvertise === true &&
      input.adsManagementPermission === "granted"
    ) {
      checks.push({
        id: "campaign-prerequisites",
        label: "Meta campaign resources and targeting",
        status: "passed",
        message: "Selected Page, destination, Pixel/Form/App references, Special Ad Category and targeting prerequisites passed the server-side checks.",
      });
    } else {
      checks.push({
        id: "campaign-prerequisites",
        label: "Meta campaign resources and targeting",
        status: "unverified",
        message: "These checks were skipped until the selected account and campaign permissions can be verified.",
      });
    }
  }

  for (const warning of input.warnings ?? []) {
    if (!warning.trim()) continue;
    checks.push({
      id: `provider-warning-${checks.length + 1}`,
      label: "Provider verification note",
      status: "warning",
      message: warning,
    });
  }

  const hasBlocked = checks.some((check) => check.status === "blocked");
  const hasUnverified = checks.some((check) => check.status === "unverified");
  const hasWarning = checks.some((check) => check.status === "warning");
  const status: CampaignPreflightStatus = hasBlocked
    ? "blocked"
    : hasUnverified
      ? "unverified"
      : hasWarning
        ? "attention"
        : "ready";

  return {
    provider: input.provider,
    capabilityId: capability?.id ?? null,
    capabilityLabel: capability?.label ?? null,
    createImplementationStatus: capability?.operations.create.status ?? null,
    status,
    accountName: input.accountName ?? null,
    accountCanAdvertise: input.accountCanAdvertise ?? null,
    canRunProviderValidation: !hasBlocked && !hasUnverified,
    liveCreationAllowedByRegistry: liveGate.allowed && !hasBlocked && !hasUnverified,
    checks,
  };
}
