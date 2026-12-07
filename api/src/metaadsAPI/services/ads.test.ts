import assert from "node:assert/strict";
import test from "node:test";

import {
  getMetaAdInsightsForAccount,
  getMetaAdPreviewForAccount,
  listMetaAccountAds,
  MetaAdsServiceError,
  updateMetaAdStatus,
} from "./ads.js";

type MockResponse = { status?: number; body: unknown };
type RecordedRequest = { url: string; method: string; body: unknown };

const context = { accessToken: "unit-test-token", apiVersion: "v26.0" };

async function withMockMetaFetch<T>(
  responses: MockResponse[],
  run: (requests: RecordedRequest[]) => Promise<T>,
): Promise<T> {
  const originalFetch = globalThis.fetch;
  const queue = [...responses];
  const requests: RecordedRequest[] = [];

  const mockedFetch: typeof fetch = async (input, init) => {
    const next = queue.shift();
    if (!next) throw new Error("Unexpected Meta fetch call: no fixture response remains.");
    requests.push({
      url: String(input),
      method: init?.method ?? "GET",
      body: init?.body,
    });
    return new Response(JSON.stringify(next.body), {
      status: next.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  };

  globalThis.fetch = mockedFetch;
  try {
    const result = await run(requests);
    assert.equal(queue.length, 0, "All mocked Meta responses should be consumed.");
    return result;
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("Meta pause/resume sends the provider status and verifies account plus read-back status", async () => {
  const result = await withMockMetaFetch([
    { body: { id: "ad-456", account_id: "act_123" } },
    { body: { success: true } },
    { body: { id: "ad-456", account_id: "act_123", status: "PAUSED" } },
  ], async (requests) => {
    const updated = await updateMetaAdStatus(context, "123", "456", "PAUSED");
    assert.equal(requests.length, 3);
    assert.equal(requests[0]!.method, "GET");
    assert.match(requests[0]!.url, /\/v26\.0\/456\?/);
    assert.equal(requests[1]!.method, "POST");
    assert.equal(String(requests[1]!.body), "status=PAUSED");
    assert.equal(requests[2]!.method, "GET");
    assert.match(requests[2]!.url, /fields=id%2Cstatus%2Caccount_id/);
    return updated;
  });

  assert.equal(result.verifiedStatus, "PAUSED");
  assert.equal(result.adAccountId, "act_123");
});

test("Meta mutation refuses a cross-account ad before sending a write", async () => {
  await withMockMetaFetch([
    { body: { id: "ad-456", account_id: "act_999" } },
  ], async (requests) => {
    await assert.rejects(
      updateMetaAdStatus(context, "act_123", "456", "PAUSED"),
      (error: unknown) => error instanceof MetaAdsServiceError && error.statusCode === 403,
    );
    assert.equal(requests.length, 1);
    assert.equal(requests[0]!.method, "GET");
  });
});

test("Meta preview verifies account ownership and requests the selected placement", async () => {
  const result = await withMockMetaFetch([
    { body: { id: "456", account_id: "act_123" } },
    { body: { data: [{ body: "<div>preview</div>" }] } },
  ], async (requests) => {
    const preview = await getMetaAdPreviewForAccount(context, "act_123", {
      adId: "456",
      adFormat: "INSTAGRAM_STORY",
    });
    assert.equal(requests.length, 2);
    assert.match(requests[1]!.url, /\/456\/previews\?/);
    assert.match(requests[1]!.url, /ad_format=INSTAGRAM_STORY/);
    return preview;
  });

  assert.equal(result.adFormat, "INSTAGRAM_STORY");
  assert.equal(result.previews[0]?.body, "<div>preview</div>");
});

test("Meta Insights maps provider metrics and applies the requested date preset", async () => {
  const result = await withMockMetaFetch([
    { body: { id: "456", account_id: "act_123" } },
    {
      body: {
        data: [{
          impressions: "1000",
          reach: "800",
          frequency: "1.25",
          clicks: "35",
          inline_link_clicks: "22",
          ctr: "3.5",
          spend: "44.75",
          cpm: "44.75",
          cpc: "1.28",
          actions: [{ action_type: "purchase", value: "4" }],
          action_values: [{ action_type: "purchase", value: "210.50" }],
          purchase_roas: [{ action_type: "omni_purchase", value: "4.7" }],
        }],
      },
    },
  ], async (requests) => {
    const insights = await getMetaAdInsightsForAccount(context, "123", "456", "last_7d");
    assert.equal(requests.length, 2);
    const params = new URL(requests[1]!.url).searchParams;
    assert.equal(params.get("date_preset"), "last_7d");
    assert.match(params.get("fields") ?? "", /purchase_roas/);
    return insights;
  });

  assert.equal(result.impressions, 1000);
  assert.equal(result.reach, 800);
  assert.equal(result.inlineLinkClicks, 22);
  assert.equal(result.spend, 44.75);
  assert.equal(result.purchases, 4);
  assert.equal(result.purchaseValue, 210.5);
  assert.equal(result.purchaseRoas, 4.7);
});

test("Meta ad listing preserves cursor pagination and resolves dynamic creative image hashes", async () => {
  const result = await withMockMetaFetch([
    {
      body: {
        data: [{
          id: "456",
          name: "Dynamic creative",
          creative: {
            asset_feed_spec: {
              images: [{ hash: "image-hash-1" }],
            },
          },
        }],
        paging: {
          next: "https://graph.facebook.com/v26.0/act_123/ads?after=cursor-next",
          cursors: { after: "cursor-next" },
        },
      },
    },
    {
      body: {
        data: [{
          hash: "image-hash-1",
          url: "https://cdn.example.test/ad-image.jpg",
          url_128: "https://cdn.example.test/ad-image-small.jpg",
          name: "Creative image",
          width: 1200,
          height: 628,
        }],
      },
    },
  ], async (requests) => {
    const listed = await listMetaAccountAds(context, {
      adAccountId: "act_123",
      limit: 50,
      after: "cursor-current",
    });
    assert.equal(requests.length, 2);
    const listParams = new URL(requests[0]!.url).searchParams;
    assert.equal(listParams.get("limit"), "50");
    assert.equal(listParams.get("after"), "cursor-current");
    assert.match(listParams.get("fields") ?? "", /asset_feed_spec/);
    assert.match(requests[1]!.url, /\/act_123\/adimages\?/);
    const imageParams = new URL(requests[1]!.url).searchParams;
    assert.deepEqual(JSON.parse(imageParams.get("hashes") ?? "[]"), ["image-hash-1"]);
    return listed;
  });

  assert.equal(result.pagination.hasNextPage, true);
  assert.equal(result.pagination.nextCursor, "cursor-next");
  assert.equal(result.ads[0]?.resolvedAssets?.[0]?.mediaUrl, "https://cdn.example.test/ad-image.jpg");
  assert.equal(result.ads[0]?.resolvedAssets?.[0]?.width, 1200);
});

test("Meta Graph API errors preserve provider status and message", async () => {
  await withMockMetaFetch([
    {
      status: 400,
      body: {
        error: {
          message: "Unsupported request",
          type: "GraphMethodException",
          code: 100,
        },
      },
    },
  ], async () => {
    await assert.rejects(
      getMetaAdPreviewForAccount(context, "act_123", { adId: "456" }),
      (error: unknown) =>
        error instanceof MetaAdsServiceError &&
        error.statusCode === 400 &&
        error.message === "Unsupported request" &&
        error.metaErrorCode === 100,
    );
  });
});


test("Meta status update reports a failed read-back instead of false success", async () => {
  await withMockMetaFetch([
    { body: { id: "456", account_id: "act_123" } },
    { body: { success: true } },
    { body: { id: "456", account_id: "act_123", status: "ACTIVE" } },
  ], async (requests) => {
    await assert.rejects(
      updateMetaAdStatus(context, "act_123", "456", "PAUSED"),
      (error: unknown) => error instanceof MetaAdsServiceError && error.statusCode === 502,
    );
    assert.equal(requests.length, 3);
    assert.equal(requests[1]!.method, "POST");
  });
});
