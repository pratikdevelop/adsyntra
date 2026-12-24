import assert from "node:assert/strict";
import test from "node:test";

import { normalizeMetaPagePost } from "./meta-page-post-lookups.service.js";

test("normalizes only post IDs belonging to the selected Page", () => {
  const post = normalizeMetaPagePost({
    id: "1524303760757602_1234567890",
    message: "Existing published post",
    permalink_url: "https://www.facebook.com/example/posts/1234567890",
    created_time: "2026-12-01T10:00:00+0000",
    full_picture: "https://example.com/post.jpg",
  }, "1524303760757602");

  assert.ok(post);
  assert.equal(post.id, "1524303760757602_1234567890");
  assert.equal(post.message, "Existing published post");
  assert.equal(post.pictureUrl, "https://example.com/post.jpg");
  assert.equal(normalizeMetaPagePost({
    id: "999_123456",
    message: "Other Page post",
  }, "1524303760757602"), null);
  assert.equal(normalizeMetaPagePost({ id: "not-a-post-id" }, "1524303760757602"), null);
});

test("truncates long post copy returned for the selection UI", () => {
  const post = normalizeMetaPagePost({ id: "123_456", message: "x".repeat(900) }, "123");
  assert.equal(post?.message.length, 500);
});
