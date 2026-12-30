import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveMetaExistingPostWebsiteSettings,
  resolveMetaPreviewContent,
} from "./meta-existing-post-mode.ts";

test("resolves guarded Single Image Website objectives for existing Page posts", () => {
  assert.deepEqual(resolveMetaExistingPostWebsiteSettings("OUTCOME_LEADS", "SINGLE_IMAGE"), {
    destinationType: "WEBSITE", optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS",
  });
  assert.deepEqual(resolveMetaExistingPostWebsiteSettings("OUTCOME_SALES", "SINGLE_IMAGE"), {
    destinationType: "WEBSITE", optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS",
  });
  assert.deepEqual(resolveMetaExistingPostWebsiteSettings("OUTCOME_TRAFFIC", "SINGLE_IMAGE"), {
    destinationType: "WEBSITE", optimizationGoal: "LINK_CLICKS", billingEvent: "LINK_CLICKS",
  });
  assert.equal(resolveMetaExistingPostWebsiteSettings("OUTCOME_LEADS", "SINGLE_VIDEO"), null);
  assert.equal(resolveMetaExistingPostWebsiteSettings("OUTCOME_ENGAGEMENT", "SINGLE_IMAGE"), null);
  assert.equal(resolveMetaExistingPostWebsiteSettings("OUTCOME_APP_PROMOTION", "SINGLE_IMAGE"), null);
});

test("selected Facebook Page post replaces stale template copy and image in preview content", () => {
  const preview = resolveMetaPreviewContent({
    primaryText: "Old template copy",
    headline: "Old template headline",
    description: "Old template description",
    callToAction: "GET_QUOTE",
    destinationUrl: "https://example.com",
    imageUrl: "https://example.com/template.jpg",
    existingPost: {
      id: "123_456",
      message: "Published Facebook post copy",
      pictureUrl: "https://scontent.example/post.jpg",
      permalinkUrl: "https://facebook.com/post/123",
      createdTime: "2026-12-29T10:00:00Z",
    },
  });
  assert.equal(preview.isExistingPost, true);
  assert.equal(preview.primaryText, "Published Facebook post copy");
  assert.equal(preview.imageUrl, "https://scontent.example/post.jpg");
  assert.equal(preview.headline, "");
  assert.equal(preview.description, "");
  assert.equal(preview.callToAction, "");
  assert.equal(preview.destinationUrl, "");
  assert.equal(preview.permalinkUrl, "https://facebook.com/post/123");
});

test("normal Meta ad preview keeps the editable draft copy and image", () => {
  const preview = resolveMetaPreviewContent({
    primaryText: "New ad copy",
    headline: "New ad headline",
    description: "New description",
    callToAction: "LEARN_MORE",
    destinationUrl: "https://example.com",
    imageUrl: "https://example.com/ad.jpg",
  });
  assert.equal(preview.isExistingPost, false);
  assert.equal(preview.primaryText, "New ad copy");
  assert.equal(preview.imageUrl, "https://example.com/ad.jpg");
  assert.equal(preview.headline, "New ad headline");
});
