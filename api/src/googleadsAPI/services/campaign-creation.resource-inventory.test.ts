import assert from "node:assert/strict";
import test from "node:test";

import {
    extractGoogleAdsResourceInventoryFromMutationDetails,
} from "./campaign-creation.js";

test("extracts only positive resource IDs from Google Ads mutation Result objects", () => {
    const details = {
        mutateOperationResponses: [
            { campaignBudgetResult: { resourceName: "customers/1234567890/campaignBudgets/11" } },
            { campaignResult: { resourceName: "customers/1234567890/campaigns/22" } },
            { assetGroupSignalResult: { resourceName: "customers/1234567890/assetGroupSignals/35" } },
            { adGroupResult: { resourceName: "customers/1234567890/adGroups/33" } },
            { campaignResult: { resourceName: "customers/9999999999/campaigns/44" } },
            { campaignResult: { resourceName: "customers/1234567890/campaigns/-1" } },
        ],
        message: "customers/1234567890/campaigns/999 is mentioned in an error message only",
    };

    assert.deepEqual(
        extractGoogleAdsResourceInventoryFromMutationDetails(details, "123-456-7890"),
        [
            {
                resourceType: "campaignBudget",
                resourceId: "11",
                resourceName: "customers/1234567890/campaignBudgets/11",
            },
            {
                resourceType: "campaign",
                resourceId: "22",
                resourceName: "customers/1234567890/campaigns/22",
            },
            {
                resourceType: "assetGroupSignal",
                resourceId: "35",
                resourceName: "customers/1234567890/assetGroupSignals/35",
            },
            {
                resourceType: "adGroup",
                resourceId: "33",
                resourceName: "customers/1234567890/adGroups/33",
            },
        ],
    );
});

test("deduplicates resource names across nested mutation response details", () => {
    const resource = { campaignResult: { resourceName: "customers/1234567890/campaigns/22" } };
    const details = {
        googleResponse: { mutateOperationResponses: [resource] },
        relatedDetails: [resource],
    };

    const inventory = extractGoogleAdsResourceInventoryFromMutationDetails(
        details,
        "1234567890",
    );
    assert.equal(inventory.length, 1);
    assert.equal(inventory[0].resourceId, "22");
});

test("returns no resource inventory for an invalid selected customer ID", () => {
    assert.deepEqual(
        extractGoogleAdsResourceInventoryFromMutationDetails(
            { mutateOperationResponses: [{ campaignResult: { resourceName: "customers/123/campaigns/1" } }] },
            "not-a-customer",
        ),
        [],
    );
});
