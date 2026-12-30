import assert from "node:assert/strict";
import test from "node:test";
import { generateAiVideo } from "./ai-video-creation.js";

const envKeys = ["AI_VIDEO_PROVIDER", "NVIDIA_COSMOS_API_KEY", "NODE_ENV", "VERCEL_ENV"] as const;
type EnvKey = typeof envKeys[number];

function saveEnv(): Record<EnvKey, string | undefined> {
  return Object.fromEntries(envKeys.map((key) => [key, process.env[key]])) as Record<EnvKey, string | undefined>;
}

function restoreEnv(saved: Record<EnvKey, string | undefined>): void {
  for (const key of envKeys) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
}

test("NVIDIA Cosmos development provider returns an MP4 and maps portrait output", async () => {
  const saved = saveEnv();
  const originalFetch = globalThis.fetch;
  let requestBody: Record<string, unknown> | undefined;
  try {
    process.env.AI_VIDEO_PROVIDER = "nvidia-cosmos-dev";
    process.env.NVIDIA_COSMOS_API_KEY = "test-cosmos-key";
    process.env.NODE_ENV = "test";
    process.env.VERCEL_ENV = "development";
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({
        b64_video: Buffer.from("test mp4 bytes").toString("base64"),
      }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;

    const media = await generateAiVideo({
      prompt: "A calm product scene with gentle camera movement.",
      aspectRatio: "9:16",
    });

    assert.equal(media.type, "VIDEO");
    assert.equal(media.mimeType, "video/mp4");
    assert.equal(media.provider, "nvidia/cosmos3-nano");
    assert.equal(media.width, 480);
    assert.equal(media.height, 832);
    assert.equal(media.durationSeconds, 6.04);
    assert.equal(requestBody?.model_mode, "text2video");
    assert.equal(requestBody?.resolution, "480_9_16");
    assert.equal(requestBody?.num_frames, 145);
    assert.equal(requestBody?.fps, 24);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv(saved);
  }
});

test("NVIDIA Cosmos is blocked in production before any provider call", async () => {
  const saved = saveEnv();
  const originalFetch = globalThis.fetch;
  let called = false;
  try {
    process.env.AI_VIDEO_PROVIDER = "nvidia-cosmos-dev";
    process.env.NVIDIA_COSMOS_API_KEY = "test-cosmos-key";
    process.env.NODE_ENV = "production";
    process.env.VERCEL_ENV = "production";
    globalThis.fetch = (async () => {
      called = true;
      return new Response("{}", { status: 200 });
    }) as typeof fetch;

    await assert.rejects(
      generateAiVideo({
        prompt: "A calm product scene with gentle camera movement.",
        aspectRatio: "16:9",
      }),
      (error: unknown) => {
        assert.equal((error as { code?: string }).code, "AI_VIDEO_PROVIDER_PRODUCTION_BLOCKED");
        assert.equal((error as { statusCode?: number }).statusCode, 503);
        return true;
      },
    );
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv(saved);
  }
});

test("NVIDIA Cosmos surfaces a plain-text HTTP 404 instead of masking it as a JSON parse error", async () => {
  const saved = saveEnv();
  const originalFetch = globalThis.fetch;
  try {
    process.env.AI_VIDEO_PROVIDER = "nvidia-cosmos-dev";
    process.env.NVIDIA_COSMOS_API_KEY = "test-cosmos-key";
    process.env.NODE_ENV = "test";
    process.env.VERCEL_ENV = "development";
    globalThis.fetch = (async () => new Response("404 page not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    })) as typeof fetch;

    await assert.rejects(
      generateAiVideo({
        prompt: "A calm product scene with gentle camera movement.",
        aspectRatio: "16:9",
      }),
      (error: unknown) => {
        const message = (error as Error).message;
        assert.match(message, /HTTP 404/);
        assert.ok(message.includes("text/plain"));
        assert.match(message, /404 page not found/);
        assert.equal((error as { code?: string }).code, "AI_VIDEO_PROVIDER_FAILED");
        return true;
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv(saved);
  }
});
