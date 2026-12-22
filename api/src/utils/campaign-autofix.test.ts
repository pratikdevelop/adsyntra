import assert from "node:assert/strict";
import test from "node:test";
import { autoFixCampaign } from "./campaign-autofix.js";

test("campaign autofix reviews Meta creative text from the AI provider-draft payload shape", () => {
    const body = {
        platforms: ["metaAds"],
        businessName: "Example Co",
        websiteUrl: "https://example.com",
        providers: {
            metaAds: {
                configuration: {
                    creative: {
                        primaryText: "Guaranteed results for your business.",
                        headline: "No experience needed",
                        description: "Thoughtful home furnishings.",
                        destinationUrl: "https://example.com",
                    },
                },
            },
        },
    };

    const result = autoFixCampaign(body);

    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.fixes, [
        'Meta primaryText: removed claim from "Guaranteed results for your business."',
        'Meta headline: removed claim from "No experience needed"',
    ]);
    assert.deepEqual(body.providers.metaAds.configuration.creative, {
        primaryText: "",
        headline: "",
        description: "Thoughtful home furnishings.",
        destinationUrl: "https://example.com",
    });
});

test("campaign autofix continues to support the legacy nested Meta creative payload", () => {
    const body = {
        platforms: ["metaAds"],
        businessName: "Example Co",
        websiteUrl: "https://example.com",
        providers: {
            metaAds: {
                configuration: {
                    ad: {
                        creativeDraft: {
                            primaryText: "Risk-free results.",
                            headline: "Learn more",
                            description: "Explore our collection.",
                            destinationUrl: "https://example.com",
                        },
                    },
                },
            },
        },
    };

    const result = autoFixCampaign(body);

    assert.deepEqual(result.errors, []);
    assert.equal(body.providers.metaAds.configuration.ad.creativeDraft.primaryText, "");
    assert.equal(body.providers.metaAds.configuration.ad.creativeDraft.headline, "Learn more");
});
