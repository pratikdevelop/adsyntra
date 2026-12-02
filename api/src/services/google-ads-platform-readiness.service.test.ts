import assert from "node:assert/strict";
import test from "node:test";

import { validateGoogleAdsPlatformManager } from "./google-ads-platform-readiness.service.js";
import { GOOGLE_ADS_API_VERSION } from "./google-ads-api-request.service.js";

const managerCustomerId = "1234567890";

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("platform MCC validation requires direct access and an enabled Manager Account", async () => {
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  const result = await validateGoogleAdsPlatformManager({
    accessToken: "platform-access-token",
    managerCustomerId: "123-456-7890",
  }, async (input, init) => {
    calls.push({
      url: String(input),
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? init.body : undefined,
    });

    if (calls.length === 1) {
      return response({ resourceNames: ["customers/" + managerCustomerId] });
    }
    return response({
      results: [{
        customer: {
          id: managerCustomerId,
          manager: true,
          status: "ENABLED",
        },
      }],
    });
  });

  assert.equal(result.status, "validated");
  assert.equal(calls.length, 2);
  assert.equal(calls[0]?.url, `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers:listAccessibleCustomers`);
  assert.match(calls[1]?.url ?? "", new RegExp(`customers/${managerCustomerId}/googleAds:search$`));
  assert.match(calls[1]?.body ?? "", /customer\.manager/);
  assert.match(calls[1]?.body ?? "", /customer\.status/);
});

test("platform MCC validation stops when the configured account is not directly accessible", async () => {
  let requestCount = 0;
  const result = await validateGoogleAdsPlatformManager({
    accessToken: "platform-access-token",
    managerCustomerId,
  }, async () => {
    requestCount += 1;
    return response({ resourceNames: ["customers/9999999999"] });
  });

  assert.equal(result.status, "manager_access_missing");
  assert.equal(requestCount, 1);
});

test("an accessible advertiser account is not accepted as the platform MCC", async () => {
  let requestCount = 0;
  const result = await validateGoogleAdsPlatformManager({
    accessToken: "platform-access-token",
    managerCustomerId,
  }, async () => {
    requestCount += 1;
    return requestCount === 1
      ? response({ resourceNames: ["customers/" + managerCustomerId] })
      : response({
          results: [{
            customer: {
              id: managerCustomerId,
              manager: false,
              status: "ENABLED",
            },
          }],
        });
  });

  assert.equal(result.status, "not_a_manager");
  assert.equal(requestCount, 2);
});

test("a suspended Manager Account does not pass platform MCC validation", async () => {
  let requestCount = 0;
  const result = await validateGoogleAdsPlatformManager({
    accessToken: "platform-access-token",
    managerCustomerId,
  }, async () => {
    requestCount += 1;
    return requestCount === 1
      ? response({ resourceNames: ["customers/" + managerCustomerId] })
      : response({
          results: [{
            customer: {
              id: managerCustomerId,
              manager: true,
              status: "SUSPENDED",
            },
          }],
        });
  });

  assert.equal(result.status, "manager_not_enabled");
  assert.equal(result.status === "manager_not_enabled" ? result.managerStatus : null, "SUSPENDED");
});

test("missing Manager Account metadata remains unverifiable", async () => {
  let requestCount = 0;
  const result = await validateGoogleAdsPlatformManager({
    accessToken: "platform-access-token",
    managerCustomerId,
  }, async () => {
    requestCount += 1;
    return requestCount === 1
      ? response({ resourceNames: ["customers/" + managerCustomerId] })
      : response({ results: [{ customer: { id: managerCustomerId, manager: true } }] });
  });

  assert.equal(result.status, "unable_to_verify");
});

test("invalid configured Manager Account IDs make no Google API requests", async () => {
  let requestCount = 0;
  const result = await validateGoogleAdsPlatformManager({
    accessToken: "platform-access-token",
    managerCustomerId: "123",
  }, async () => {
    requestCount += 1;
    return response({});
  });

  assert.equal(result.status, "unable_to_verify");
  assert.equal(requestCount, 0);
});

