import type { AiCampaignSetupGoal } from "../ai-campaign-setup.types.js";

const GOOGLE_OBJECTIVE_BY_PRIMARY_GOAL: Record<AiCampaignSetupGoal, string> = {
  SALES: "SALES",
  LEADS: "LEADS",
  WEBSITE_TRAFFIC: "WEBSITE_TRAFFIC",
  AWARENESS: "AWARENESS",
  ENGAGEMENT: "CONSIDERATION",
  APP_INSTALLS: "APP_PROMOTION",
};

const META_OBJECTIVE_BY_PRIMARY_GOAL: Record<AiCampaignSetupGoal, string> = {
  SALES: "OUTCOME_SALES",
  LEADS: "OUTCOME_LEADS",
  WEBSITE_TRAFFIC: "OUTCOME_TRAFFIC",
  AWARENESS: "OUTCOME_AWARENESS",
  ENGAGEMENT: "OUTCOME_ENGAGEMENT",
  APP_INSTALLS: "OUTCOME_APP_PROMOTION",
};

export function mapPrimaryGoalToGoogleObjective(goal: AiCampaignSetupGoal): string {
  return GOOGLE_OBJECTIVE_BY_PRIMARY_GOAL[goal];
}

export function mapPrimaryGoalToMetaObjective(goal: AiCampaignSetupGoal): string {
  return META_OBJECTIVE_BY_PRIMARY_GOAL[goal];
}

/**
 * Google Ads performance goals are campaign-type dependent. This compatibility
 * guard prevents a supported registry value from contradicting the shared goal.
 */
export function isGoogleOptimizationIntentCompatible(
  goal: AiCampaignSetupGoal,
  intent: string,
): boolean {
  const allowedByGoal: Record<AiCampaignSetupGoal, readonly string[]> = {
    SALES: ["CONVERSIONS", "CONVERSION_VALUE"],
    LEADS: ["CONVERSIONS"],
    WEBSITE_TRAFFIC: ["CLICKS"],
    AWARENESS: ["IMPRESSIONS"],
    ENGAGEMENT: ["CLICKS"],
    APP_INSTALLS: [],
  };
  return allowedByGoal[goal].includes(intent);
}
