import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import {
  AiModelError,
  executeGroqRequestWithApiKeyFallback,
  generateJson,
  generateJsonText,
  getGroqApiKeys,
  isAiModelConfigured,
  isAiModelTimeout,
  isGroqApiKeyFallbackEligible,
  parseGroqApiKeys,
  setAiModelTransportForTests,
} from "./ai-model.adapter.js";

const originalKey = process.env.GROQ_API_KEY;
const originalKeys = process.env.GROQ_API_KEYS;
const originalModel = process.env.AI_TEXT_MODEL;

afterEach(() => {
  setAiModelTransportForTests(null);
  if (originalKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = originalKey;
  if (originalKeys === undefined) delete process.env.GROQ_API_KEYS; else process.env.GROQ_API_KEYS = originalKeys;
  if (originalModel === undefined) delete process.env.AI_TEXT_MODEL; else process.env.AI_TEXT_MODEL = originalModel;
});

const request = { system: "sys", user: { a: 1 }, maxTokens: 100, timeoutMs: 1000 };

test("adapter reports NOT_CONFIGURED when there is no provider key", async () => {
  delete process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEYS;
  assert.equal(isAiModelConfigured(), false);
  await assert.rejects(generateJsonText(request), (error: unknown) =>
    error instanceof AiModelError && error.code === "NOT_CONFIGURED");
});


test("parses comma-separated Groq keys and removes duplicates", () => {
  assert.deepEqual(parseGroqApiKeys(" key-one, key-two\nkey-three;key-two "), [
    "key-one", "key-two", "key-three",
  ]);
});


test("reads comma-separated keys from the existing GROQ_API_KEY variable", () => {
  delete process.env.GROQ_API_KEYS;
  process.env.GROQ_API_KEY = "key-one, key-two";
  assert.equal(isAiModelConfigured(), true);
  assert.deepEqual(getGroqApiKeys(), ["key-one", "key-two"]);
});

test("AI adapter is configured when only the plural Groq key variable is set", () => {
  delete process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEYS = "key-one, key-two";
  assert.equal(isAiModelConfigured(), true);
  assert.deepEqual(getGroqApiKeys(), ["key-one", "key-two"]);
});

test("Groq requests rotate to the next key on credit exhaustion and reuse the successful key", async () => {
  const attempts: string[] = [];
  const quotaError = {
    response: {
      status: 402,
      data: { error: { message: "Insufficient credits for this API key." } },
    },
  };
  const result = await executeGroqRequestWithApiKeyFallback(
    ["key-one", "key-two"],
    async (key) => {
      attempts.push(key);
      if (key === "key-one") throw quotaError;
      return "generated";
    },
    0,
  );
  assert.equal(result, "generated");
  assert.deepEqual(attempts, ["key-one", "key-two"]);

  const nextAttempts: string[] = [];
  await executeGroqRequestWithApiKeyFallback(
    ["key-one", "key-two"],
    async (key) => {
      nextAttempts.push(key);
      return "generated-again";
    },
  );
  assert.deepEqual(nextAttempts, ["key-two"]);
});

test("Groq key rotation recognises rate, credit and TPM errors but not invalid response schemas", () => {
  const rateLimit = { response: { status: 429, data: { error: { message: "Rate limit reached." } } } };
  const tpmLimit = { response: { status: 413, data: { error: { message: "Tokens per minute (TPM) limit reached." } } } };
  const schemaError = { response: { status: 400, data: { error: { message: "max completion tokens reached before generating a valid document; missing required properties." } } } };
  assert.equal(isGroqApiKeyFallbackEligible(rateLimit), true);
  assert.equal(isGroqApiKeyFallbackEligible(tpmLimit), true);
  assert.equal(isGroqApiKeyFallbackEligible(schemaError), false);
});

test("adapter stringifies object payloads and defaults to temperature 0", async () => {
  let seen: Record<string, unknown> | null = null;
  setAiModelTransportForTests(async (input) => {
    seen = input as unknown as Record<string, unknown>;
    return "{\"ok\":true}";
  });
  assert.deepEqual(await generateJson(request), { ok: true });
  assert.equal(seen!.user, "{\"a\":1}");
  assert.equal(seen!.temperature, 0);
  assert.equal(seen!.maxTokens, 100);
});

test("adapter lets AI_TEXT_MODEL override the default model", async () => {
  process.env.AI_TEXT_MODEL = "custom-model-x";
  let model = "";
  setAiModelTransportForTests(async (input) => { model = input.model; return "{}"; });
  await generateJson(request);
  assert.equal(model, "custom-model-x");
});

test("adapter maps timeouts, provider failures, empty and invalid JSON to typed errors", async () => {
  setAiModelTransportForTests(async () => { throw Object.assign(new Error("slow"), { code: "ECONNABORTED" }); });
  await assert.rejects(generateJsonText(request), (e: unknown) => e instanceof AiModelError && e.code === "TIMEOUT" && isAiModelTimeout(e));

  setAiModelTransportForTests(async () => { throw new Error("boom"); });
  await assert.rejects(generateJsonText(request), (e: unknown) => e instanceof AiModelError && e.code === "PROVIDER_ERROR");

  setAiModelTransportForTests(async () => "   ");
  await assert.rejects(generateJsonText(request), (e: unknown) => e instanceof AiModelError && e.code === "EMPTY");

  setAiModelTransportForTests(async () => undefined);
  await assert.rejects(generateJsonText(request), (e: unknown) => e instanceof AiModelError && e.code === "EMPTY");

  setAiModelTransportForTests(async () => "not json");
  await assert.rejects(generateJson(request), (e: unknown) => e instanceof AiModelError && e.code === "INVALID_JSON");
});

test("isAiModelTimeout recognises raw axios-style timeout codes", () => {
  assert.equal(isAiModelTimeout(Object.assign(new Error("x"), { code: "ETIMEDOUT" })), true);
  assert.equal(isAiModelTimeout(new Error("x")), false);
});
