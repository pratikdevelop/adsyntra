import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import {
  AiModelError,
  generateJson,
  generateJsonText,
  isAiModelConfigured,
  isAiModelTimeout,
  setAiModelTransportForTests,
} from "./ai-model.adapter.js";

const originalKey = process.env.GROQ_API_KEY;
const originalModel = process.env.AI_TEXT_MODEL;

afterEach(() => {
  setAiModelTransportForTests(null);
  if (originalKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = originalKey;
  if (originalModel === undefined) delete process.env.AI_TEXT_MODEL; else process.env.AI_TEXT_MODEL = originalModel;
});

const request = { system: "sys", user: { a: 1 }, maxTokens: 100, timeoutMs: 1000 };

test("adapter reports NOT_CONFIGURED when there is no provider key", async () => {
  delete process.env.GROQ_API_KEY;
  assert.equal(isAiModelConfigured(), false);
  await assert.rejects(generateJsonText(request), (error: unknown) =>
    error instanceof AiModelError && error.code === "NOT_CONFIGURED");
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
