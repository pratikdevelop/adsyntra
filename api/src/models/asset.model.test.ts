import assert from "node:assert/strict";
import test from "node:test";

import AssetModel, {
  MAX_ASSET_PROMPT_LENGTH,
} from "./asset.model.js";

function createAiImageAsset(prompt: string) {
  return new AssetModel({
    ownerUserId: "user_test",
    name: "Generated creative",
    kind: "IMAGE",
    origin: "AI_STUDIO",
    prompt,
  });
}

test("accepts a generated creative prompt above the legacy 5,000-character limit", () => {
  const asset = createAiImageAsset("p".repeat(5940));

  assert.equal(asset.validateSync(), undefined);
});

test("rejects asset prompts above the configured maximum", () => {
  const asset = createAiImageAsset(
    "p".repeat(MAX_ASSET_PROMPT_LENGTH + 1),
  );
  const error = asset.validateSync();

  assert.ok(error);
  assert.match(error.message, /prompt/i);
});


test("accepts an AUDIO asset kind for private generated audio files", () => {
  const asset = new AssetModel({
    ownerUserId: "user_test",
    name: "Generated instrumental",
    kind: "AUDIO",
    origin: "AI_STUDIO",
    mimeType: "audio/webm",
    sizeBytes: 48_000,
  });

  assert.equal(asset.validateSync(), undefined);
});
