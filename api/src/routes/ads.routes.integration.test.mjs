import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import { after, before, beforeEach, mock, test } from "node:test";

const state = {
  userId: "user-1",
  account: null,
  connection: { id: "connection-1" },
  accountFilters: [],
  connectionFilters: [],
  googleListCalls: [],
  googleStatusCalls: [],
  metaListCalls: [],
  metaStatusCalls: [],
  metaPreviewCalls: [],
  metaInsightsCalls: [],
};

function query(result) {
  return {
    select() { return this; },
    lean() { return this; },
    exec: async () => result,
  };
}

const accountModel = {
  findOne(filter) {
    state.accountFilters.push(filter);
    return query(state.account);
  },
};
const providerConnectionModel = {
  findOne(filter) {
    state.connectionFilters.push(filter);
    return query(state.connection);
  },
};

mock.module("@clerk/express", {
  namedExports: {
    getAuth(request) {
      const userId = request.headers["x-test-user-id"];
      return {
        isAuthenticated: typeof userId === "string" && userId.length > 0,
        userId: typeof userId === "string" ? userId : null,
      };
    },
  },
});
mock.module(new URL("../models/ad-account.model.js", import.meta.url), {
  defaultExport: accountModel,
});
mock.module(new URL("../models/provider-connection.model.js", import.meta.url), {
  defaultExport: providerConnectionModel,
});
mock.module(new URL("../metaadsAPI/services/campaign-creation.js", import.meta.url), {
  namedExports: {
    async getMetaAdsCreationContext(userId, accountId) {
      return { userId, accountId, accessToken: "test-token" };
    },
  },
});
mock.module(new URL("../googleadsAPI/services/ads.js", import.meta.url), {
  namedExports: {
    async listGoogleAds(...args) {
      state.googleListCalls.push(args);
      return { ads: [{ id: "google-ad-1" }], nextPageToken: null };
    },
    async listGoogleAdsAdGroups() { return { adGroups: [] }; },
    async listGoogleAdsAssetGroups() { return { assetGroups: [] }; },
    async listGoogleAdsAssetGroupAssets() { return { assets: [] }; },
    async updateGoogleAdsAdStatus(...args) {
      state.googleStatusCalls.push(args);
      return { verifiedStatus: args[3] };
    },
  },
});
mock.module(new URL("../metaadsAPI/services/ads.js", import.meta.url), {
  namedExports: {
    async listMetaAccountAds(...args) {
      state.metaListCalls.push(args);
      return { ads: [{ id: "meta-ad-1" }], paging: {} };
    },
    async listMetaCampaignAdSets() { return { adSets: [] }; },
    async listMetaAdSetAds() { return { ads: [] }; },
    async updateMetaAdStatus(...args) {
      state.metaStatusCalls.push(args);
      return { verifiedStatus: args[3] };
    },
    async getMetaAdPreviewForAccount(...args) {
      state.metaPreviewCalls.push(args);
      return { previews: [{ body: "<div>Meta test preview</div>" }] };
    },
    async getMetaAdInsightsForAccount(...args) {
      state.metaInsightsCalls.push(args);
      return { impressions: 42, spend: 12.5 };
    },
  },
});

const { default: adsRouter } = await import("./ads.routes.js");
const app = express();
app.use(express.json());
app.use("/ads", adsRouter);
const server = createServer(app);

function selectedAccount(provider = "googleAds", externalAccountId = "1234567890") {
  return {
    externalAccountId,
    connectionId: "connection-1",
    currency: "USD",
    timezone: "UTC",
    provider,
  };
}

function resetState() {
  state.userId = "user-1";
  state.account = selectedAccount();
  state.connection = { id: "connection-1" };
  state.accountFilters = [];
  state.connectionFilters = [];
  state.googleListCalls = [];
  state.googleStatusCalls = [];
  state.metaListCalls = [];
  state.metaStatusCalls = [];
  state.metaPreviewCalls = [];
  state.metaInsightsCalls = [];
}

async function request(path, { method = "GET", userId = "user-1", body } = {}) {
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const headers = {};
  if (userId) headers["x-test-user-id"] = userId;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch("http://127.0.0.1:" + address.port + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

before(async () => {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
});

after(async () => {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

beforeEach(resetState);

test("Google Ads endpoint rejects unauthenticated requests before database access", async () => {
  const response = await request("/ads/google/ads?accountId=1234567890", { userId: null });
  assert.equal(response.status, 401);
  assert.deepEqual(response.body, { message: "Authentication required." });
  assert.equal(state.accountFilters.length, 0);
  assert.equal(state.googleListCalls.length, 0);
});

test("Google Ads endpoint requires an account ID before database access", async () => {
  const response = await request("/ads/google/ads");
  assert.equal(response.status, 400);
  assert.match(response.body.message, /accountId is required/i);
  assert.equal(state.accountFilters.length, 0);
});

test("Google Ads endpoint scopes account and connection queries, normalizes the ID and returns ads", async () => {
  const response = await request("/ads/google/ads?accountId=customers%2F123-456-7890&metricsDateRange=LAST_7_DAYS");
  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.count, 1);
  assert.equal(response.body.ads[0].id, "google-ad-1");

  assert.deepEqual(state.accountFilters, [{
    userId: "user-1",
    provider: "googleAds",
    isSelected: true,
    status: "active",
  }]);
  assert.deepEqual(state.connectionFilters, [{
    _id: "connection-1",
    userId: "user-1",
    provider: "googleAds",
    status: "connected",
  }]);
  assert.equal(state.googleListCalls.length, 1);
  assert.equal(state.googleListCalls[0][0], "user-1");
  assert.equal(state.googleListCalls[0][1], "1234567890");
  assert.equal(state.googleListCalls[0][2].metricsDateRange, "LAST_7_DAYS");
});

test("Google Ads endpoint rejects a non-selected account without calling the provider", async () => {
  const response = await request("/ads/google/ads?accountId=9999999999");
  assert.equal(response.status, 403);
  assert.match(response.body.message, /currently selected Google Ads account/i);
  assert.equal(state.accountFilters.length, 1);
  assert.equal(state.connectionFilters.length, 1);
  assert.equal(state.googleListCalls.length, 0);
});

test("Google Ads endpoint fails closed when the provider connection is disconnected", async () => {
  state.connection = null;
  const response = await request("/ads/google/ads?accountId=1234567890");
  assert.equal(response.status, 409);
  assert.match(response.body.message, /reconnect the provider/i);
  assert.equal(state.googleListCalls.length, 0);
});

test("Google Ads endpoint returns 404 when no active selected account exists", async () => {
  state.account = null;
  const response = await request("/ads/google/ads?accountId=1234567890");
  assert.equal(response.status, 404);
  assert.match(response.body.message, /No selected Google Ads account/i);
  assert.equal(state.connectionFilters.length, 0);
});

test("Google pause/resume endpoint authorizes the selected account before the provider action", async () => {
  const response = await request("/ads/google/ads/ad-42/status", {
    method: "POST",
    body: { accountId: "customers/123-456-7890", status: "paused" },
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.verifiedStatus, "PAUSED");
  assert.deepEqual(state.googleStatusCalls, [[
    "user-1", "1234567890", "ad-42", "PAUSED",
  ]]);
});

test("Google pause/resume endpoint rejects unsupported states before database or provider access", async () => {
  const response = await request("/ads/google/ads/ad-42/status", {
    method: "POST",
    body: { accountId: "1234567890", status: "REMOVED" },
  });
  assert.equal(response.status, 400);
  assert.equal(state.accountFilters.length, 0);
  assert.equal(state.googleStatusCalls.length, 0);
});

test("Meta Ads endpoint accepts the provider account prefix and uses the selected account context", async () => {
  state.account = selectedAccount("metaAds", "act_1234567890");
  const response = await request("/ads/meta/ads?accountId=1234567890");
  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.provider, "metaAds");
  assert.equal(response.body.adAccountId, "act_1234567890");
  assert.equal(response.body.ads[0].id, "meta-ad-1");
  assert.equal(state.accountFilters[0].provider, "metaAds");
  assert.equal(state.connectionFilters[0].provider, "metaAds");
  assert.equal(state.metaListCalls.length, 1);
  assert.equal(state.metaListCalls[0][1].adAccountId, "act_1234567890");
});


test("Meta pause/resume endpoint authorizes the selected account before the provider action", async () => {
  state.account = selectedAccount("metaAds", "act_1234567890");
  const response = await request("/ads/meta/ads/meta-ad-7/status", {
    method: "POST",
    body: { accountId: "1234567890", status: "paused" },
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.verifiedStatus, "PAUSED");
  assert.equal(state.metaStatusCalls.length, 1);
  assert.equal(state.metaStatusCalls[0][1], "act_1234567890");
  assert.equal(state.metaStatusCalls[0][2], "meta-ad-7");
  assert.equal(state.metaStatusCalls[0][3], "PAUSED");
});

test("Meta preview endpoint requests the selected placement and rejects unsupported placements", async () => {
  state.account = selectedAccount("metaAds", "act_1234567890");
  const accepted = await request("/ads/meta/ads/meta-ad-8/preview?accountId=1234567890&adFormat=INSTAGRAM_REELS");
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.previewType, "OFFICIAL_META_PREVIEW");
  assert.equal(state.metaPreviewCalls.length, 1);
  assert.equal(state.metaPreviewCalls[0][1], "act_1234567890");
  assert.equal(state.metaPreviewCalls[0][2].adId, "meta-ad-8");
  assert.equal(state.metaPreviewCalls[0][2].adFormat, "INSTAGRAM_REELS");

  resetState();
  state.account = selectedAccount("metaAds", "act_1234567890");
  const rejected = await request("/ads/meta/ads/meta-ad-8/preview?accountId=1234567890&adFormat=UNKNOWN");
  assert.equal(rejected.status, 400);
  assert.equal(state.accountFilters.length, 0);
  assert.equal(state.metaPreviewCalls.length, 0);
});

test("Meta Insights endpoint validates date presets and returns selected-account currency and timezone", async () => {
  state.account = selectedAccount("metaAds", "act_1234567890");
  const accepted = await request("/ads/meta/ads/meta-ad-9/insights?accountId=1234567890&datePreset=last_7d");
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.currency, "USD");
  assert.equal(accepted.body.timezone, "UTC");
  assert.equal(accepted.body.impressions, 42);
  assert.equal(state.metaInsightsCalls.length, 1);
  assert.equal(state.metaInsightsCalls[0][1], "act_1234567890");
  assert.equal(state.metaInsightsCalls[0][2], "meta-ad-9");
  assert.equal(state.metaInsightsCalls[0][3], "last_7d");

  resetState();
  state.account = selectedAccount("metaAds", "act_1234567890");
  const rejected = await request("/ads/meta/ads/meta-ad-9/insights?accountId=1234567890&datePreset=all_time");
  assert.equal(rejected.status, 400);
  assert.equal(state.accountFilters.length, 0);
  assert.equal(state.metaInsightsCalls.length, 0);
});
