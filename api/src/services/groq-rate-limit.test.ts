import assert from "node:assert/strict";
import test from "node:test";

import {
  executeGroqRequestWithRetry,
  getGroqRateLimitError,
  getGroqRetryDelaySeconds,
  getRetryAfterSecondsFromMessage,
  isGroqCopyRateLimitMessage,
  queueGroqRequest,
} from "./groq-rate-limit.js";

function rateLimitError(message: string, retryAfter?: string) {
  return {
    message: "Request failed with status code 429",
    response: {
      status: 429,
      headers: retryAfter ? { "retry-after": retryAfter } : {},
      data: { error: { message } },
    },
  };
}

test("parses Groq retry delays from its error text and Retry-After header", () => {
  assert.equal(getRetryAfterSecondsFromMessage("Please try again in 8.1675s."), 8.1675);
  assert.equal(getGroqRateLimitError(rateLimitError("rate limit", "12"))?.retryAfterSeconds, 12);
  assert.equal(getGroqRateLimitError(rateLimitError("Please try again in 8.2s."))?.retryAfterSeconds, 8.2);
});

test("retries one Groq 429 after the bounded provider delay", async () => {
  let attempts = 0;
  const waits: number[] = [];

  const result = await executeGroqRequestWithRetry(
    async () => {
      attempts += 1;
      if (attempts === 1) throw rateLimitError("Please try again in 8.1675s.");
      return "generated";
    },
    async (milliseconds) => {
      waits.push(milliseconds);
    },
  );

  assert.equal(result, "generated");
  assert.equal(attempts, 2);
  assert.deepEqual(waits, [8_168]);
});

test("recognizes normalized AI Gateway 429 errors and retries after Retry-After", async () => {
  const normalized = {
    name: "AiModelError",
    code: "RATE_LIMITED",
    statusCode: 429,
    providerStatus: 429,
    retryAfterSeconds: 14.7,
    providerMessage: "Groq TPM limit reached. Please try again in 14.7s.",
    message: "AI generation is temporarily rate-limited.",
  };
  const parsed = getGroqRateLimitError(normalized);
  assert.equal(parsed?.retryAfterSeconds, 14.7);

  let attempts = 0;
  const waits: number[] = [];
  const result = await executeGroqRequestWithRetry(
    async () => {
      attempts += 1;
      if (attempts === 1) throw normalized;
      return "generated after cooldown";
    },
    async (milliseconds) => { waits.push(milliseconds); },
  );

  assert.equal(result, "generated after cooldown");
  assert.equal(attempts, 2);
  assert.deepEqual(waits, [14_700]);
});

test("does not automatically retry when the provider delay exceeds the bound", async () => {
  let attempts = 0;

  await assert.rejects(
    executeGroqRequestWithRetry(async () => {
      attempts += 1;
      throw rateLimitError("Please try again in 60s.");
    }, async () => {
      assert.fail("A long provider delay must not be slept through automatically.");
    }),
    (error: unknown) => {
      assert.equal(getGroqRateLimitError(error)?.retryAfterSeconds, 60);
      return true;
    },
  );
  assert.equal(attempts, 1);
});

test("preserves a repeated 429 after the single retry", async () => {
  let attempts = 0;

  await assert.rejects(
    executeGroqRequestWithRetry(async () => {
      attempts += 1;
      throw rateLimitError(`Please try again in ${attempts + 2}s.`);
    }, async () => {}),
    (error: unknown) => {
      assert.equal(getGroqRateLimitError(error)?.retryAfterSeconds, 4);
      return true;
    },
  );
  assert.equal(attempts, 2);
});

test("does not retry non-rate-limit failures", async () => {
  let attempts = 0;
  const failure = new Error("provider unavailable");

  await assert.rejects(
    executeGroqRequestWithRetry(async () => {
      attempts += 1;
      throw failure;
    }),
    failure,
  );
  assert.equal(attempts, 1);
});

test("recognizes only creative-copy rate-limit failures as retryable saved failures", () => {
  assert.equal(isGroqCopyRateLimitMessage(
    "AI creative generation failed. Groq copy generation failed (429): rate limit reached.",
  ), true);
  assert.equal(isGroqCopyRateLimitMessage("Groq copy generation failed (502): unavailable."), false);
  assert.equal(isGroqCopyRateLimitMessage("Image generation failed (429)."), false);
});

test("allows a saved Groq creative failure to retry only after its provider delay", () => {
  const message = "Groq copy generation failed (429): Please try again in 8s.";
  const completedAt = new Date(10_000);

  assert.equal(getGroqRetryDelaySeconds(message, completedAt, 12_000), 6);
  assert.equal(getGroqRetryDelaySeconds(message, completedAt, 20_000), 0);
  assert.equal(getGroqRetryDelaySeconds("Groq copy generation failed (502)", completedAt, 12_000), null);
});

test("queues Groq requests one at a time", async () => {
  const sequence: string[] = [];
  let releaseFirst!: () => void;
  const firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  const first = queueGroqRequest(async () => {
    sequence.push("first-start");
    await firstGate;
    sequence.push("first-end");
  });
  const second = queueGroqRequest(async () => {
    sequence.push("second-start");
  });

  await Promise.resolve();
  assert.deepEqual(sequence, ["first-start"]);
  releaseFirst();
  await Promise.all([first, second]);
  assert.deepEqual(sequence, ["first-start", "first-end", "second-start"]);
});
