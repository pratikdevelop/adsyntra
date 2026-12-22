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
