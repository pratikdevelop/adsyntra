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
  googleCreateCalls: [],
  metaCreativeCreateCalls: [],
  metaAdCreateCalls: [],
  idempotencyRecords: new Map(),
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

const adCreationRequestModel = {
  findOne(filter) {
    const key = [filter.ownerUserId, filter.provider, filter.accountId, filter.idempotencyKey].join(":");
    return query(state.idempotencyRecords.get(key) ?? null);
  },
  async create(input) {
    const key = [input.ownerUserId, input.provider, input.accountId, input.idempotencyKey].join(":");
    if (state.idempotencyRecords.has(key)) {
      const error = new Error("duplicate key");
      error.code = 11000;
      throw error;
    }
    const stored = { ...input, _id: `request-${state.idempotencyRecords.size + 1}` };
    state.idempotencyRecords.set(key, stored);
    return { toObject: () => ({ ...stored }) };
  },
  updateOne(filter, update) {
    return {
      exec: async () => {
        const stored = [...state.idempotencyRecords.values()].find(item =>
          item._id === filter._id && item.ownerUserId === filter.ownerUserId
        );
        if (stored) Object.assign(stored, update.$set);
        return { matchedCount: stored ? 1 : 0 };
      },
    };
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
mock.module(new URL("../models/ad-creation-request.model.js", import.meta.url), {
  defaultExport: adCreationRequestModel,
});
mock.module(new URL("../metaadsAPI/services/campaign-creation.js", import.meta.url), {
  namedExports: {
    async getMetaAdsCreationContext(userId, accountId) {
      return { userId, accountId, accessToken: "test-token", apiVersion: "v26.0", adAccountId: accountId };
    },
    async createMetaAdsAdCreative(context, input) {
      state.metaCreativeCreateCalls.push({ context, input });
      return { validateOnly: input.validateOnly !== false, creativeId: input.validateOnly === false ? "55555" : null };
    },
    async createMetaAdsAd(context, input) {
      state.metaAdCreateCalls.push({ context, input });
      return { validateOnly: false, adId: "66666", status: "PAUSED" };
    },
  },
});
mock.module(new URL("../googleadsAPI/services/campaign-creation.js", import.meta.url), {
  namedExports: {
    async getGoogleAdsCreationContext(userId, accountId) {
      return { userId, customerId: accountId, accessToken: "test-google-token", apiVersion: "v22" };
    },
    async createGoogleAdsResponsiveSearchAd(context, input) {
      state.googleCreateCalls.push({ context, input });
      return { validateOnly: input.validateOnly !== false, resourceId: input.validateOnly === false ? "77777" : null };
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
    async resolveGoogleAdsAdGroupResourceName(userId, accountId, campaignId, adGroupId) {
      return `customers/${accountId}/adGroups/${adGroupId}`;
    },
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
    async assertMetaAdSetBelongsToCampaign() { return; },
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
  state.googleCreateCalls = [];
  state.metaCreativeCreateCalls = [];
  state.metaAdCreateCalls = [];
  state.idempotencyRecords.clear();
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
  const response = await request("/ads/google/ads/42/status", {
    method: "POST",
    body: { accountId: "customers/123-456-7890", status: "paused" },
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.verifiedStatus, "PAUSED");
  assert.deepEqual(state.googleStatusCalls, [[
    "user-1", "1234567890", "42", "PAUSED",
  ]]);
});

test("Google pause/resume endpoint rejects unsupported states before database or provider access", async () => {
  const response = await request("/ads/google/ads/42/status", {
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
  const response = await request("/ads/meta/ads/7/status", {
    method: "POST",
    body: { accountId: "1234567890", status: "paused" },
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.verifiedStatus, "PAUSED");
  assert.equal(state.metaStatusCalls.length, 1);
  assert.equal(state.metaStatusCalls[0][1], "act_1234567890");
  assert.equal(state.metaStatusCalls[0][2], "7");
  assert.equal(state.metaStatusCalls[0][3], "PAUSED");
});

test("Meta preview endpoint requests the selected placement and rejects unsupported placements", async () => {
  state.account = selectedAccount("metaAds", "act_1234567890");
  const accepted = await request("/ads/meta/ads/8/preview?accountId=1234567890&adFormat=INSTAGRAM_REELS");
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.previewType, "OFFICIAL_META_PREVIEW");
  assert.equal(state.metaPreviewCalls.length, 1);
  assert.equal(state.metaPreviewCalls[0][1], "act_1234567890");
  assert.equal(state.metaPreviewCalls[0][2].adId, "8");
  assert.equal(state.metaPreviewCalls[0][2].adFormat, "INSTAGRAM_REELS");

  resetState();
  state.account = selectedAccount("metaAds", "act_1234567890");
  const rejected = await request("/ads/meta/ads/8/preview?accountId=1234567890&adFormat=UNKNOWN");
  assert.equal(rejected.status, 400);
  assert.equal(state.accountFilters.length, 0);
  assert.equal(state.metaPreviewCalls.length, 0);
});

test("Meta Insights endpoint validates date presets and returns selected-account currency and timezone", async () => {
  state.account = selectedAccount("metaAds", "act_1234567890");
  const accepted = await request("/ads/meta/ads/9/insights?accountId=1234567890&datePreset=last_7d");
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.currency, "USD");
  assert.equal(accepted.body.timezone, "UTC");
  assert.equal(accepted.body.impressions, 42);
  assert.equal(state.metaInsightsCalls.length, 1);
  assert.equal(state.metaInsightsCalls[0][1], "act_1234567890");
  assert.equal(state.metaInsightsCalls[0][2], "9");
  assert.equal(state.metaInsightsCalls[0][3], "last_7d");

  resetState();
  state.account = selectedAccount("metaAds", "act_1234567890");
  const rejected = await request("/ads/meta/ads/9/insights?accountId=1234567890&datePreset=all_time");
  assert.equal(rejected.status, 400);
  assert.equal(state.accountFilters.length, 0);
  assert.equal(state.metaInsightsCalls.length, 0);
});


test("Google Create Ad defaults to provider validate-only and does not create an idempotency record", async () => {
  const response = await request("/ads/google/ads", {
    method: "POST",
    body: {
      accountId: "1234567890",
      campaignId: "100",
      adGroupId: "200",
      headlines: ["Headline one", "Headline two", "Headline three"],
      descriptions: ["Description one", "Description two"],
      finalUrl: "https://example.com",
    },
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.validateOnly, true);
  assert.equal(state.googleCreateCalls.length, 1);
  assert.equal(state.googleCreateCalls[0].input.validateOnly, true);
  assert.equal(state.idempotencyRecords.size, 0);
});

test("Google live Create Ad requires confirmation and replays the same idempotency key", async () => {
  const body = {
    accountId: "1234567890",
    campaignId: "100",
    adGroupId: "200",
    headlines: ["Headline one", "Headline two", "Headline three"],
    descriptions: ["Description one", "Description two"],
    finalUrl: "https://example.com",
    validateOnly: false,
    confirm: true,
    idempotencyKey: "google-create-0001",
  };
  const created = await request("/ads/google/ads", { method: "POST", body });
  assert.equal(created.status, 201);
  assert.equal(created.body.adId, "77777");
  assert.equal(created.body.status, "PAUSED");
  assert.equal(state.idempotencyRecords.size, 1);

  const replay = await request("/ads/google/ads", { method: "POST", body });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.idempotentReplay, true);
  assert.equal(replay.body.adId, "77777");
  assert.equal(state.googleCreateCalls.filter(call => call.input.validateOnly === false).length, 1);
});

test("Meta Create Ad validates the selected hierarchy and defaults to validate-only", async () => {
  state.account = selectedAccount("metaAds", "act_1234567890");
  const response = await request("/ads/meta/ads", {
    method: "POST",
    body: {
      accountId: "1234567890",
      campaignId: "100",
      adSetId: "200",
      name: "Test Meta Ad",
      pageId: "300",
      primaryText: "Primary message",
      headline: "Meta headline",
      imageUrl: "https://example.com/ad.jpg",
      destinationUrl: "https://example.com",
      callToAction: "SHOP_NOW",
    },
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.validateOnly, true);
  assert.equal(state.metaCreativeCreateCalls.length, 1);
  assert.equal(state.metaCreativeCreateCalls[0].input.validateOnly, true);
  assert.equal(state.metaAdCreateCalls.length, 0);
  assert.equal(state.idempotencyRecords.size, 0);
});

test("Meta live Create Ad stores the Creative and Ad under one idempotent request", async () => {
  state.account = selectedAccount("metaAds", "act_1234567890");
  const body = {
    accountId: "1234567890",
    campaignId: "100",
    adSetId: "200",
    name: "Test Meta Ad",
    pageId: "300",
    primaryText: "Primary message",
    headline: "Meta headline",
    imageUrl: "https://example.com/ad.jpg",
    destinationUrl: "https://example.com",
    callToAction: "SHOP_NOW",
    validateOnly: false,
    confirm: true,
    idempotencyKey: "meta-create-0001",
  };
  const created = await request("/ads/meta/ads", { method: "POST", body });
  assert.equal(created.status, 201);
  assert.equal(created.body.adId, "66666");
  assert.equal(created.body.creativeId, "55555");
  assert.equal(created.body.status, "PAUSED");
  assert.equal(state.metaCreativeCreateCalls.filter(call => call.input.validateOnly === false).length, 1);
  assert.equal(state.metaAdCreateCalls.length, 1);

  const replay = await request("/ads/meta/ads", { method: "POST", body });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.idempotentReplay, true);
  assert.equal(state.metaAdCreateCalls.length, 1);
});
