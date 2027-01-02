import assert from "node:assert/strict";
import test from "node:test";

import { validateCreativeBrandContext } from "./ai-creative.service.js";

const validAssetIds = [
  "64b000000000000000000001",
  "64b000000000000000000002",
  "64b000000000000000000003",
];

test("accepts and normalizes selected private Asset Library reference IDs", () => {
  const result = validateCreativeBrandContext({
    referenceAssetIds: [
      "64B000000000000000000001",
      "64b000000000000000000002",
    ],
  });

  assert.deepEqual(result?.referenceAssetIds, validAssetIds.slice(0, 2));
});

test("deduplicates repeated saved reference asset IDs", () => {
  const result = validateCreativeBrandContext({
    referenceAssetIds: [
      validAssetIds[0],
      validAssetIds[0].toUpperCase(),
      validAssetIds[1],
    ],
  });

  assert.deepEqual(result?.referenceAssetIds, validAssetIds.slice(0, 2));
});

test("rejects malformed saved reference asset IDs", () => {
  assert.throws(
    () => validateCreativeBrandContext({ referenceAssetIds: ["not-an-object-id"] }),
    /valid Asset Library ID/,
  );
});

test("rejects more than three saved private reference IDs", () => {
  assert.throws(
    () => validateCreativeBrandContext({
      referenceAssetIds: [...validAssetIds, "64b000000000000000000004"],
    }),
    /no more than 3/,
  );
});

test("rejects more than three references across website and Asset Library selections", () => {
  assert.throws(
    () => validateCreativeBrandContext({
      websiteUrl: "https://example.com",
      referenceImageUrls: [
        "https://example.com/one.jpg",
        "https://example.com/two.jpg",
      ],
      referenceAssetIds: validAssetIds.slice(0, 2),
    }),
    /up to 3 total/,
  );
});

test("allows saved private references without a website URL", () => {
  const result = validateCreativeBrandContext({
    referenceAssetIds: [validAssetIds[0]],
  });

  assert.deepEqual(result?.referenceAssetIds, [validAssetIds[0]]);
});

test("requires a website URL only when public website image URLs are selected", () => {
  assert.throws(
    () => validateCreativeBrandContext({
      referenceImageUrls: ["https://example.com/product.jpg"],
    }),
    /Add the business website/,
  );
  const result = validateCreativeBrandContext({
    websiteUrl: "https://example.com",
    referenceImageUrls: ["https://example.com/product.jpg"],
  });
  assert.deepEqual(result?.referenceImageUrls, ["https://example.com/product.jpg"]);
});
