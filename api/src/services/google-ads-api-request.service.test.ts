import assert from "node:assert/strict";
import test from "node:test";

import {
  GoogleAdsApiRequestError,
  isExplicitGoogleNoAccountError,
  listAccessibleGoogleAdsCustomers,
  normalizeGoogleOAuthAccessToken,
  requestGoogleAdsJson,
} from "./google-ads-api-request.service.js";

test("explicit Google no-account responses are distinguished from auth and permission failures", () => {
  const noAccountError = new GoogleAdsApiRequestError({
    message: "No Google Ads account found for this identity.",
    httpStatus: 404,
    apiCode: 404,
    apiStatus: "NOT_FOUND",
  });
  const customerNotFoundError = new GoogleAdsApiRequestError({
    message: "CUSTOMER_NOT_FOUND",
    httpStatus: 404,
    apiCode: 404,
    apiStatus: "NOT_FOUND",
  });
  const authError = new GoogleAdsApiRequestError({
    message: "Request is missing required authentication credential.",
    httpStatus: 401,
    apiCode: 401,
    apiStatus: "UNAUTHENTICATED",
  });
  const permissionError = new GoogleAdsApiRequestError({
    message: "No accessible accounts found because access was denied.",
    httpStatus: 403,
    apiCode: 403,
    apiStatus: "PERMISSION_DENIED",
  });

  assert.equal(isExplicitGoogleNoAccountError(noAccountError), true);
  assert.equal(isExplicitGoogleNoAccountError(customerNotFoundError), true);
  assert.equal(isExplicitGoogleNoAccountError(authError), false);
  assert.equal(isExplicitGoogleNoAccountError(permissionError), false);
  assert.equal(isExplicitGoogleNoAccountError(new Error("No account found")), false);
});

test("Google access token normalization strips an optional Bearer prefix", () => {
  assert.equal(normalizeGoogleOAuthAccessToken("  Bearer abc.def  "), "abc.def");
  assert.equal(normalizeGoogleOAuthAccessToken("abc.def"), "abc.def");
  assert.equal(normalizeGoogleOAuthAccessToken("   "), "");
  assert.equal(normalizeGoogleOAuthAccessToken(null), "");
});

test("ListAccessibleCustomers sends OAuth Bearer auth and omits the sunset developer-token header", async () => {
  let requestUrl = "";
  let requestHeaders: HeadersInit | undefined;
  const result = await listAccessibleGoogleAdsCustomers(
    "Bearer test-access-token",
    async (input, init) => {
      requestUrl = String(input);
      requestHeaders = init?.headers;
      return new Response(JSON.stringify({
        resourceNames: ["customers/1234567890", 123, null],
      }), { status: 200 });
    },
  );

  const headers = new Headers(requestHeaders);
  assert.equal(requestUrl, "https://googleads.googleapis.com/v26/customers:listAccessibleCustomers");
  assert.equal(headers.get("authorization"), "Bearer test-access-token");
  assert.equal(headers.get("developer-token"), null);
  assert.deepEqual(result.resourceNames, ["customers/1234567890"]);
});

test("Google Ads API 401 responses preserve safe status and request ID metadata", async () => {
  await assert.rejects(
    () => requestGoogleAdsJson({
      url: "https://googleads.googleapis.com/v26/customers:listAccessibleCustomers",
      accessToken: "test-access-token",
    }, async () => new Response(JSON.stringify({
      error: {
        code: 401,
        status: "UNAUTHENTICATED",
        message: "Request is missing required authentication credential.",
      },
    }), {
      status: 401,
      headers: { "request-id": "request-123" },
    })),
    (error: unknown) => {
      assert.ok(error instanceof GoogleAdsApiRequestError);
      assert.equal(error.httpStatus, 401);
      assert.equal(error.apiStatus, "UNAUTHENTICATED");
      assert.equal(error.requestId, "request-123");
      assert.match(error.message, /missing required authentication credential/i);
      assert.doesNotMatch(error.message, /test-access-token/);
      return true;
    },
  );
});

test("Google Ads REST helper rejects an empty token before making a request", async () => {
  let called = false;
  await assert.rejects(
    () => requestGoogleAdsJson({
      url: "https://googleads.googleapis.com/v26/customers:listAccessibleCustomers",
      accessToken: " ",
    }, async () => {
      called = true;
      return new Response("{}", { status: 200 });
    }),
    /OAuth access token is empty/i,
  );
  assert.equal(called, false);
});


test("Google Ads REST helper omits the sunset developer-token header", async () => {
  let capturedHeaders: Headers | null = null;
  const result = await requestGoogleAdsJson<{ resourceNames?: string[] }>({
    url: "https://googleads.googleapis.com/v26/customers:listAccessibleCustomers",
    accessToken: "test-access-token",
  }, async (_input, init) => {
    capturedHeaders = new Headers(init?.headers);
    return new Response(JSON.stringify({ resourceNames: ["customers/1234567890"] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });

  assert.equal(capturedHeaders?.get("authorization"), "Bearer test-access-token");
  assert.equal(capturedHeaders?.get("developer-token"), null);
  assert.deepEqual(result.resourceNames, ["customers/1234567890"]);
});

test("Google Ads REST helper shares quota cooldown without retrying too soon", async () => {
  let networkCalls = 0;
  const quotaResponse = () => new Response(JSON.stringify({
    error: {
      code: 429,
      status: "RESOURCE_EXHAUSTED",
      message: "Resource has been exhausted (e.g. check quota).",
      details: [{
        errors: [{
          details: {
            quotaErrorDetails: { retryDelay: "6s" },
          },
        }],
      }],
    },
  }), {
    status: 429,
    headers: { "content-type": "application/json" },
  });

  await assert.rejects(
    () => requestGoogleAdsJson({
      url: "https://googleads.googleapis.com/v26/customers:listAccessibleCustomers",
      accessToken: "test-access-token",
    }, async () => {
      networkCalls += 1;
      return quotaResponse();
    }),
    (error: unknown) => {
      assert.ok(error instanceof GoogleAdsApiRequestError);
      assert.equal(error.httpStatus, 429);
      assert.equal(error.statusCode, 429);
      assert.equal(error.retryAfterSeconds, 6);
      assert.match(error.message, /Resource has been exhausted/i);
      return true;
    },
  );

  await assert.rejects(
    () => requestGoogleAdsJson({
      url: "https://googleads.googleapis.com/v26/customers:listAccessibleCustomers",
      accessToken: "test-access-token",
    }, async () => {
      networkCalls += 1;
      return new Response(JSON.stringify({ resourceNames: [] }), { status: 200 });
    }),
    (error: unknown) => {
      assert.ok(error instanceof GoogleAdsApiRequestError);
      assert.equal(error.httpStatus, 429);
      assert.equal(error.retryAfterSeconds, 6);
      assert.match(error.message, /approximately 6 seconds/i);
      return true;
    },
  );

  assert.equal(networkCalls, 1);
});
