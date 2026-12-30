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


test("preserves published Page-post copy without applying new-creative claim rewrites", () => {
    const originalPrimaryText = "Guaranteed 25% off — free delivery and easy returns.";
    const originalHeadline = "100% guaranteed savings";
    const originalDescription = "Risk-free shopping today.";
    const body = {
        platforms: ["metaAds"],
        businessName: "Example Co",
        providers: {
            metaAds: {
                configuration: {
                    creative: {
                        pageId: "123456",
                        existingPostId: "123456_987654",
                        primaryText: originalPrimaryText,
                        headline: originalHeadline,
                        description: originalDescription,
                        destinationType: "WEBSITE",
                    },
                },
            },
        },
    };

    const result = autoFixCampaign(body);

    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.fixes, []);
    assert.equal(body.providers.metaAds.configuration.creative.primaryText, originalPrimaryText);
    assert.equal(body.providers.metaAds.configuration.creative.headline, originalHeadline);
    assert.equal(body.providers.metaAds.configuration.creative.description, originalDescription);
});

test("does not treat a malformed or cross-Page post reference as an exemption", () => {
    const body = {
        platforms: ["metaAds"],
        providers: {
            metaAds: {
                configuration: {
                    creative: {
                        pageId: "123456",
                        existingPostId: "999999_987654",
                        primaryText: "Guaranteed results.",
                        headline: "No experience needed",
                    },
                },
            },
        },
    };

    const result = autoFixCampaign(body);

    assert.ok(result.fixes.length > 0);
    assert.ok(result.errors.some((message) => /Meta primaryText|Meta headline/.test(message)));
});
