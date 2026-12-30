import assert from "node:assert/strict";
import test from "node:test";

import CampaignModel from "./campaign.model.js";

function createCampaign(extra: Record<string, unknown> = {}) {
  return new CampaignModel({
    ownerUserId: "user_test",
    contractVersion: "campaign-builder.v1",
    name: "Campaign test",
    businessName: "Example business",
    objective: "SALES",
    platforms: ["googleAds"],
    providers: {
      googleAds: {
        accountId: "1234567890",
        providerObjective: "SALES",
        providerCampaignType: "SEARCH",
        configuration: {},
        creationStatus: "pending",
        deliveryStatus: "PAUSED",
        resources: [],
      },
    },
    ...extra,
  });
}

test("Campaign can apply the auditTrail array default without evaluating a DocumentArray expression", () => {
  const campaign = createCampaign();

  assert.equal(campaign.validateSync(), undefined);
  assert.ok(Array.isArray(campaign.auditTrail));
  assert.equal(campaign.auditTrail?.length, 0);
});

test("Campaign auditTrail accepts valid entries as embedded subdocuments without generated _id values", () => {
  const campaign = createCampaign({
    auditTrail: [{
      at: new Date("2026-12-30T10:00:00.000Z"),
      actorUserId: "user_test",
      action: "CREATE",
      provider: "googleAds",
      providerResourceNames: ["customers/1234567890/campaigns/123"],
      outcome: "SUCCEEDED",
    }],
  });

  assert.equal(campaign.validateSync(), undefined);
  const auditEntry = campaign.toObject().auditTrail?.[0] as Record<string, unknown> | undefined;
  assert.ok(auditEntry);
  assert.equal(auditEntry._id, undefined);
});

test("Campaign rejects invalid auditTrail provider and outcome values", () => {
  const campaign = createCampaign({
    auditTrail: [{
      at: new Date(),
      actorUserId: "user_test",
      action: "CREATE",
      provider: "unknown",
      providerResourceNames: [],
      outcome: "UNKNOWN",
    }],
  });

  const error = campaign.validateSync();
  assert.ok(error);
  assert.match(error.message, /auditTrail/);
});
