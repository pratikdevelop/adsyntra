import assert from "node:assert/strict";
import test from "node:test";
import {
    createGoogleAdsLookupCacheKey,
    GoogleAdsQuotaCooldownError,
    memoizeGoogleAdsLookup,
    parseGoogleAdsRetryDelayMs,
    runGoogleAdsApiRequest,
} from "./google-ads-api-request-guard.js";

test("parses the nested Google Ads quota retryDelay", () => {
    const payload = {
        error: {
            details: [{
                errors: [{
                    details: {
                        quotaErrorDetails: {
                            retryDelay: "714s",
                        },
                    },
                }],
            }],
        },
    };
    assert.equal(parseGoogleAdsRetryDelayMs(payload), 714_000);
});

test("parses the retry duration included in Google's message", () => {
    assert.equal(
        parseGoogleAdsRetryDelayMs({ error: { message: "Retry in 12 seconds." } }),
        12_000,
    );
});

test("uses a Retry-After header when supplied", () => {
    assert.equal(parseGoogleAdsRetryDelayMs({}, "7"), 7_000);
});

test("cache keys are scoped to customer, API version and access-token fingerprint", () => {
    const context = {
        apiVersion: "v26",
        customerId: "1234567890",
        accessToken: "token-one",
    };
    assert.equal(
        createGoogleAdsLookupCacheKey(context, "languages"),
        createGoogleAdsLookupCacheKey(context, "languages"),
    );
    assert.notEqual(
        createGoogleAdsLookupCacheKey(context, "languages"),
        createGoogleAdsLookupCacheKey({ ...context, customerId: "9999999999" }, "languages"),
    );
    assert.notEqual(
        createGoogleAdsLookupCacheKey(context, "languages"),
        createGoogleAdsLookupCacheKey({ ...context, accessToken: "token-two" }, "languages"),
    );
});

test("coalesces concurrent lookups and caches successful results", async () => {
    const key = `test:coalesce:${Date.now()}:${Math.random()}`;
    let calls = 0;
    let release!: (value: { rows: number[] }) => void;
    const loader = () => {
        calls += 1;
        return new Promise<{ rows: number[] }>((resolve) => {
            release = resolve;
        });
    };

    const first = memoizeGoogleAdsLookup(key, loader, 60_000);
    const second = memoizeGoogleAdsLookup(key, loader, 60_000);
    await Promise.resolve();
    assert.equal(calls, 1);
    release({ rows: [1] });
    assert.deepEqual(await first, { rows: [1] });
    assert.deepEqual(await second, { rows: [1] });
    assert.deepEqual(await memoizeGoogleAdsLookup(key, loader, 60_000), { rows: [1] });
    assert.equal(calls, 1);
});

test("does not cache failed lookups", async () => {
    const key = `test:failure:${Date.now()}:${Math.random()}`;
    let calls = 0;
    await assert.rejects(() => memoizeGoogleAdsLookup(key, async () => {
        calls += 1;
        throw new Error("quota");
    }));
    const result = await memoizeGoogleAdsLookup(key, async () => {
        calls += 1;
        return "recovered";
    });
    assert.equal(result, "recovered");
    assert.equal(calls, 2);
});

test("opens a shared cooldown after a Google Ads 429 response", async () => {
    let followUpRequestCalls = 0;
    const response = new Response(JSON.stringify({
        error: {
            details: [{
                errors: [{
                    details: {
                        quotaErrorDetails: { retryDelay: "5s" },
                    },
                }],
            }],
        },
    }), {
        status: 429,
        headers: { "content-type": "application/json" },
    });

    const firstResponse = await runGoogleAdsApiRequest(async () => response);
    assert.equal(firstResponse.status, 429);

    await assert.rejects(
        () => runGoogleAdsApiRequest(async () => {
            followUpRequestCalls += 1;
            return new Response("should not be requested");
        }),
        (error: unknown) => {
            assert.ok(error instanceof GoogleAdsQuotaCooldownError);
            assert.equal(error.statusCode, 429);
            assert.equal(error.details.retryAfterSeconds, 5);
            return true;
        },
    );
    assert.equal(followUpRequestCalls, 0);
});
