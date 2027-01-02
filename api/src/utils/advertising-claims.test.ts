import assert from "node:assert/strict";
import test from "node:test";
import { hasUnsupportedAdvertisingClaims } from "./advertising-claims.js";

test("ignores claim language in creative asset prompts and provider metadata", () => {
    const configuration = {
        creative: {
            primaryText: "Discover fresh drops and flattering fits for every occasion.",
            headline: "Turn Heads with TrendVibe Party Wear",
            description: "Fast shipping across India. Easy returns.",
        },
        creativeAssetReferences: [{
            prompt: "Do not invent prices, offers or guarantees. Do not fabricate testimonials.",
            providerAsset: {
                description: "No experience needed for the provider upload workflow.",
            },
        }],
        apiResourceMapping: "Never send guarantees to the provider API.",
    };

    assert.equal(hasUnsupportedAdvertisingClaims(configuration), false);
});

test("continues to reject unsupported claims in provider creative copy fields", () => {
    const configurations = [
        {
            creative: {
                primaryText: "Guaranteed results for your business.",
            },
        },
        {
            ad: {
                creativeDraft: {
                    headline: "No experience needed",
                },
            },
        },
        {
            assetGroup: {
                textAssets: {
                    headlines: ["100% effective results"],
                },
            },
        },
    ];

    for (const configuration of configurations) {
        assert.equal(hasUnsupportedAdvertisingClaims(configuration), true);
    }
});


test("does not reinterpret existing Page-post copy as new ad creative text", () => {
    const configuration = {
        creative: {
            pageId: "123456",
            existingPostId: "123456_987654",
            primaryText: "Guaranteed 25% off with free delivery.",
            headline: "100% guaranteed savings",
        },
    };

    assert.equal(hasUnsupportedAdvertisingClaims(configuration), false);
});

test("does not exempt malformed or cross-Page post references from claim validation", () => {
    const configurations = [
        { creative: { pageId: "123456", existingPostId: "not-a-post-id", primaryText: "Guaranteed results." } },
        { creative: { pageId: "123456", existingPostId: "999999_987654", primaryText: "Guaranteed results." } },
        { creative: { pageId: "123456", primaryText: "Guaranteed results." } },
    ];

    for (const configuration of configurations) {
        assert.equal(hasUnsupportedAdvertisingClaims(configuration), true);
    }
});
