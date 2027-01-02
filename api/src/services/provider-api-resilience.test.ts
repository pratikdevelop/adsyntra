import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyProviderHttpError,
  parseRetryAfterSeconds,
  ProviderHttpError,
  requestProviderResponse,
  withProviderRetry,
} from "./provider-api-resilience.js";

test("classifies Google Ads HTTP 429 as rate limited", () => {
  assert.equal(classifyProviderHttpError(429), "rate_limited");
});

test("parses Retry-After headers", () => {
  const response = new Response(null, {
    status: 429,
    headers: { "retry-after": "8" },
  });
  assert.equal(parseRetryAfterSeconds(response), 8);
});

test("does not retry a Google Ads 429 in a short exponential loop", async () => {
  let calls = 0;
  await assert.rejects(
    () => withProviderRetry(async () => {
      calls += 1;
      throw new ProviderHttpError("googleAds", 429, "Quota exhausted", 4);
    }, {
      attempts: 3,
      getStatus: (error) => error instanceof ProviderHttpError ? error.httpStatus : null,
      getRetryAfterSeconds: (error) => error instanceof ProviderHttpError ? error.retryAfterSeconds : null,
      shouldRetry: (_error, status) => status !== 429,
    }),
    (error: unknown) => error instanceof ProviderHttpError && error.httpStatus === 429,
  );
  assert.equal(calls, 1);
});

test("campaign retrieval requests share Google's response-body quota cooldown", async () => {
  let networkCalls = 0;
  const quotaResponse = () => new Response(JSON.stringify({
    error: {
      code: 429,
      message: "Resource has been exhausted (e.g. check quota).",
      details: [{
        errors: [{
          details: {
            quotaErrorDetails: {
              retryDelay: "6s",
            },
          },
        }],
      }],
    },
  }), {
    status: 429,
    headers: { "content-type": "application/json" },
  });

  await assert.rejects(
    () => requestProviderResponse(
      "googleAds",
      "https://googleads.googleapis.com/v26/customers/123/googleAds:search",
      { method: "POST" },
      {
        retrySafe: true,
        fetcher: async () => {
          networkCalls += 1;
          return quotaResponse();
        },
      },
    ),
    (error: unknown) => {
      assert.ok(error instanceof ProviderHttpError);
      assert.equal(error.httpStatus, 429);
      assert.equal(error.statusCode, 429);
      assert.equal(error.retryAfterSeconds, 6);
      assert.match(error.message, /approximately 6 seconds/);
      return true;
    },
  );

  await assert.rejects(
    () => requestProviderResponse(
      "googleAds",
      "https://googleads.googleapis.com/v26/customers/123/googleAds:search",
      { method: "POST" },
      {
        retrySafe: true,
        fetcher: async () => {
          networkCalls += 1;
          return new Response("{}");
        },
      },
    ),
    (error: unknown) => {
      assert.ok(error instanceof ProviderHttpError);
      assert.equal(error.httpStatus, 429);
      assert.equal(error.statusCode, 429);
      assert.equal(error.retryAfterSeconds, 6);
      return true;
    },
  );

  assert.equal(networkCalls, 1);
});

test("surfaces field-level Google Ads 400 diagnostics and request ID", async () => {
  await assert.rejects(
    () => requestProviderResponse(
      "googleAds",
      "https://googleads.googleapis.com/v26/customers/123/campaigns:mutate",
      { method: "POST" },
      {
        retrySafe: false,
        fetcher: async () => new Response(JSON.stringify({
          error: {
            code: 400,
            message: "Request contains an invalid argument.",
            details: [{
              requestId: "google-request-test",
              errors: [{
                message: "The campaign cannot use the selected bidding strategy.",
                errorCode: { campaignError: "BIDDING_STRATEGY_NOT_SUPPORTED" },
                location: { fieldPathElements: [
                  { fieldName: "operations", index: 0 },
                  { fieldName: "campaignOperation" },
                  { fieldName: "create" },
                  { fieldName: "maximizeConversions" }
                ] }
              }]
            }]
          }
        }), {
          status: 400,
          headers: { "content-type": "application/json" }
        }),
      },
    ),
    (error: unknown) => {
      assert.ok(error instanceof ProviderHttpError);
      assert.equal(error.httpStatus, 400);
      assert.match(error.message, /BIDDING_STRATEGY_NOT_SUPPORTED/);
      assert.match(error.message, /operations\[0\]\.campaignOperation\.create\.maximizeConversions/);
      assert.match(error.message, /google-request-test/);
      return true;
    },
  );
});

test("Meta provider calls do not use the Google Ads cooldown", async () => {
  const response = await requestProviderResponse(
    "metaAds",
    "https://graph.facebook.com/vXX.X/me",
    { method: "GET" },
    {
      retrySafe: true,
      fetcher: async () => new Response(JSON.stringify({ id: "test" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    },
  );
  assert.equal(response.status, 200);
});
