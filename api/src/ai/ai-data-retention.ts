import { purgeAiGatewayDataForUser } from "./ai-gateway.js";
import type { AiUsageStore } from "../utils/ai-usage-limits.js";
import { purgeWebsiteEvidenceCacheForUser } from "../ai-campaign-setup/evidence/website-evidence-cache.js";

export interface TemporaryAiDataPurgeResult {
  userScoped: true;
  gateway: {
    cacheEntries: number;
    burstWindows: number;
    usageRecords: number;
    quotaPurged: boolean;
  };
  websiteEvidenceEntries: number;
}

/**
 * Deletes only temporary, in-process AI state for an authenticated account owner.
 * Persistent profiles, onboarding/campaign drafts, reports, creative assets and
 * uploaded files belong to their feature stores and are intentionally untouched.
 * Call this helper from a future account-deletion workflow after that workflow
 * has independently deleted/reconciled caller-owned persistent records.
 */
export async function purgeTemporaryAiDataForUser(
  userId: string,
  usageStore?: AiUsageStore,
): Promise<TemporaryAiDataPurgeResult> {
  if (!userId.trim()) throw new Error("An authenticated account owner is required to purge AI data.");

  const [gateway, websiteEvidenceEntries] = await Promise.all([
    purgeAiGatewayDataForUser(userId, usageStore),
    Promise.resolve(purgeWebsiteEvidenceCacheForUser(userId)),
  ]);

  return {
    userScoped: true,
    gateway,
    websiteEvidenceEntries,
  };
}
