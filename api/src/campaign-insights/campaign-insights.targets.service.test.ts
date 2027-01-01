import assert from "node:assert/strict";
import test from "node:test";
import {
  getCampaignInsightTargets,
  saveCampaignInsightTargets,
  type CampaignInsightTargetRepository,
  type CampaignInsightTargetScope,
} from "./campaign-insights.targets.service.js";

function createMemoryRepository(): CampaignInsightTargetRepository & { size(): number } {
  const rows = new Map<string, { targetCpa: number | null; targetRoas: number | null; currency: string | null; updatedAt: Date }>();
  const key = (scope: CampaignInsightTargetScope) =>
    [scope.userId, scope.provider, scope.accountId, scope.campaignId].join("|");
  let tick = 0;
  return {
    size: () => rows.size,
    async find(scope) {
      return rows.get(key(scope)) ?? null;
    },
    async upsert(scope, values, currency) {
      const record = { ...values, currency, updatedAt: new Date(Date.UTC(2026, 11, 29, 0, 0, tick++)) };
      rows.set(key(scope), record);
      return record;
    },
    async remove(scope) {
      rows.delete(key(scope));
    },
  };
}

const scope: CampaignInsightTargetScope = {
  userId: "user_1",
  provider: "googleAds",
  accountId: "1234567890",
  campaignId: "111",
};

test("nothing stored returns null", async () => {
  assert.equal(await getCampaignInsightTargets(scope, createMemoryRepository()), null);
});

test("saves, reads back and reports an ISO updatedAt", async () => {
  const repository = createMemoryRepository();
  const saved = await saveCampaignInsightTargets(scope, { targetCpa: 250, targetRoas: null }, "INR", repository);
  assert.deepEqual(saved, {
    targetCpa: 250,
    targetRoas: null,
    currency: "INR",
    updatedAt: "2026-12-29T00:00:00.000Z",
  });
  assert.deepEqual(await getCampaignInsightTargets(scope, repository), saved);
});

test("saving again replaces both targets", async () => {
  const repository = createMemoryRepository();
  await saveCampaignInsightTargets(scope, { targetCpa: 250, targetRoas: 3 }, "INR", repository);
  const replaced = await saveCampaignInsightTargets(scope, { targetCpa: null, targetRoas: 4 }, "INR", repository);
  assert.equal(replaced?.targetCpa, null);
  assert.equal(replaced?.targetRoas, 4);
  assert.equal(repository.size(), 1);
});

test("saving two empty targets deletes the record", async () => {
  const repository = createMemoryRepository();
  await saveCampaignInsightTargets(scope, { targetCpa: 250, targetRoas: 3 }, "INR", repository);
  const cleared = await saveCampaignInsightTargets(scope, { targetCpa: null, targetRoas: null }, "INR", repository);
  assert.equal(cleared, null);
  assert.equal(repository.size(), 0);
  assert.equal(await getCampaignInsightTargets(scope, repository), null);
});

test("targets are isolated by user, account, provider and campaign", async () => {
  const repository = createMemoryRepository();
  await saveCampaignInsightTargets(scope, { targetCpa: 250, targetRoas: null }, "INR", repository);
  for (const other of [
    { ...scope, userId: "user_2" },
    { ...scope, accountId: "999" },
    { ...scope, provider: "metaAds" as const },
    { ...scope, campaignId: "222" },
  ]) {
    assert.equal(await getCampaignInsightTargets(other, repository), null);
  }
});
