import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test, { afterEach } from "node:test";
import {
  AiModelError,
  type AiModelTransport,
} from "./ai-model.adapter.js";
import {
  AiProviderCircuitBreaker,
  AiTaskBurstLimiter,
  InMemoryAiTaskCache,
  InMemoryAiTaskUsageLedger,
  aiTaskUsageLedger,
  purgeAiGatewayDataForUser,
  checkAiTaskQuota,
  executeExternalAiTask,
  clearAiGatewayStateForTests,
  estimateAiTaskCostUsd,
  executeAiTask,
} from "./ai-gateway.js";
import { checkDailyAiQuota, InMemoryAiUsageStore, type AiUsageStore } from "../utils/ai-usage-limits.js";
import { getAiTaskDefinition } from "./ai-task-registry.js";

const originalGlobalLimit = process.env.AI_GLOBAL_DAILY_LIMIT;
const originalRankingLimit = process.env.AI_TEMPLATE_RANKING_DAILY_LIMIT;
const originalCreativeLimit = process.env.AI_CREATIVE_COPY_DAILY_LIMIT;
const originalImageLimit = process.env.AI_CREATIVE_IMAGE_DAILY_LIMIT;
const originalInputRate = process.env.AI_INPUT_COST_PER_MILLION_TOKENS_USD;
const originalOutputRate = process.env.AI_OUTPUT_COST_PER_MILLION_TOKENS_USD;

afterEach(() => {
  clearAiGatewayStateForTests();
  restoreEnv("AI_GLOBAL_DAILY_LIMIT", originalGlobalLimit);
  restoreEnv("AI_TEMPLATE_RANKING_DAILY_LIMIT", originalRankingLimit);
  restoreEnv("AI_CREATIVE_COPY_DAILY_LIMIT", originalCreativeLimit);
  restoreEnv("AI_CREATIVE_IMAGE_DAILY_LIMIT", originalImageLimit);
  restoreEnv("AI_INPUT_COST_PER_MILLION_TOKENS_USD", originalInputRate);
  restoreEnv("AI_OUTPUT_COST_PER_MILLION_TOKENS_USD", originalOutputRate);
});

function restoreEnv(key: string, value: string | undefined): void {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

function completion(content: string, promptTokens = 10, completionTokens = 5) {
  return {
    choices: [{ finish_reason: "stop", message: { content } }],
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
    },
  };
}

function rankingRequest(userId: string, requestId = "gateway-test") {
  return {
    taskId: "campaign-template.ranking" as const,
    userId,
    request: {
      system: "Return a ranking object.",
      user: { advertiserFact: "A supplied and verified fact." },
      maxTokens: 100,
      timeoutMs: 1_000,
      userId,
      requestId,
    },
  };
}

test("AI gateway fails closed and returns 503 when quota storage is unavailable", async () => {
  let providerCalls = 0;
  const original = console.error;
  console.error = () => {};
  try {
    await assert.rejects(
      executeAiTask({
        ...rankingRequest("quota-store-unavailable-user", "quota-store-unavailable"),
        usageStore: {
          get: async () => { throw new Error("quota store unavailable"); },
          increment: async () => { throw new Error("quota store unavailable"); },
        },
        transport: async () => {
          providerCalls += 1;
          return completion(JSON.stringify({ ranked: [] }));
        },
      }),
      (error: unknown) =>
        error instanceof AiModelError &&
        error.code === "PROVIDER_ERROR" &&
        error.statusCode === 503,
    );
  } finally {
    console.error = original;
  }

  assert.equal(providerCalls, 0, "the AI provider must not be called when quota enforcement is unavailable");
});

test("AI cache hits preserve previously recorded estimated provider cost", () => {
  const ledger = new InMemoryAiTaskUsageLedger();
  const base = {
    taskId: "campaign-template.ranking" as const,
    userIdHash: createHash("sha256").update("cache-cost-user").digest("hex"),
    date: "2027-01-01",
    requestCount: 1,
    successfulRequests: 1,
    failedRequests: 0,
    retries: 0,
    cacheHits: 0,
    promptTokens: 100,
    completionTokens: 50,
    totalTokens: 150,
    estimatedCostUsd: 0.025,
    latencyMs: 120,
    lastOutcome: "success",
  };

  ledger.record(base);
  ledger.record({
    ...base,
    requestCount: 1,
    cacheHits: 1,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    estimatedCostUsd: null,
    latencyMs: 3,
    lastOutcome: "success",
  });

  const snapshot = ledger.snapshot("cache-cost-user", "campaign-template.ranking");
  assert.equal(snapshot.length, 1);
  assert.equal(snapshot[0].estimatedCostUsd, 0.025);
  assert.equal(snapshot[0].cacheHits, 1);
  assert.equal(snapshot[0].requestCount, 2);
});

test("AI Creative task registers the optional Google Callouts field and strict GPT-OSS schema", () => {
  const definition = getAiTaskDefinition("ai-creative.copy");
  assert.ok(definition.allowedOutputFields.includes("googleCallouts"));
  assert.equal(definition.strictResponseFormat?.type, "json_schema");
  if (definition.strictResponseFormat?.type === "json_schema") {
    assert.equal(definition.strictResponseFormat.json_schema.strict, true);
    assert.equal(definition.strictResponseFormat.json_schema.schema.additionalProperties, false);
  } else {
    assert.fail("AI Creative task must expose a strict JSON schema.");
  }
});

test("governance policy blocks prohibited request fields before consuming quota or calling the provider", async () => {
  const usageStore = new InMemoryAiUsageStore();
  let calls = 0;
  await assert.rejects(
    executeAiTask({
      ...rankingRequest("governance-user", "blocked-input"),
      request: {
        ...rankingRequest("governance-user").request,
        user: { advertiserFacts: ["A valid business fact."], rawCustomerList: [{ email: "person@example.invalid" }] },
      },
      usageStore,
      transport: async () => {
        calls += 1;
        return completion(JSON.stringify({ ranked: [] }));
      },
    }),
    (error: unknown) => error instanceof AiModelError && error.statusCode === 400,
  );

  const quota = await checkAiTaskQuota("campaign-template.ranking", "governance-user", { usageStore });
  assert.equal(calls, 0);
  assert.equal(quota.global.used, 0);
  assert.equal(quota.task.used, 0);
  assert.equal(aiTaskUsageLedger.snapshot("governance-user", "campaign-template.ranking")[0]?.lastOutcome, "input_policy_blocked");
});

test("gateway discards model output containing prohibited secret fields without repair or cache", async () => {
  let calls = 0;
  await assert.rejects(
    executeAiTask({
      ...rankingRequest("output-policy-user", "unsafe-output"),
      cache: { key: "unsafe-output" },
      transport: async () => {
        calls += 1;
        return completion(JSON.stringify({
          ranked: [],
          apiKey: "not-a-real-key",
        }));
      },
    }),
    (error: unknown) => error instanceof AiModelError && error.code === "INVALID_JSON",
  );
  assert.equal(calls, 1);
  assert.equal(aiTaskUsageLedger.snapshot("output-policy-user", "campaign-template.ranking")[0]?.lastOutcome, "output_policy_blocked");
});

test("governance policy checks system instructions as well as user payloads", async () => {
  let calls = 0;
  await assert.rejects(
    executeAiTask({
      ...rankingRequest("governance-system-user", "blocked-system"),
      request: {
        ...rankingRequest("governance-system-user").request,
        system: "Use this provider key gsk_abcdefghijklmnopqrstuvwxyz123456",
      },
      transport: async () => {
        calls += 1;
        return completion(JSON.stringify({ ranked: [] }));
      },
    }),
    (error: unknown) => error instanceof AiModelError && error.statusCode === 400,
  );
  assert.equal(calls, 0);
  assert.equal(aiTaskUsageLedger.snapshot("governance-system-user", "campaign-template.ranking")[0]?.lastOutcome, "input_policy_blocked");
});

test("registered task limits reject oversized model requests before quota or provider use", async () => {
  const usageStore = new InMemoryAiUsageStore();
  let calls = 0;
  const transport: AiModelTransport = async () => {
    calls += 1;
    return completion(JSON.stringify({ ranked: [] }));
  };

  await assert.rejects(
    executeAiTask({
      ...rankingRequest("user-limits"),
      request: { ...rankingRequest("user-limits").request, maxTokens: 701 },
      usageStore,
      transport,
    }),
    (error: unknown) => error instanceof AiModelError && error.statusCode === 400,
  );
  assert.equal(calls, 0);
  const quota = await checkAiTaskQuota("campaign-template.ranking", "user-limits", { usageStore });
  assert.equal(quota.global.used, 0);
  assert.equal(quota.task.used, 0);
});

test("global and task quotas are user-scoped and enforced consistently", async () => {
  process.env.AI_GLOBAL_DAILY_LIMIT = "20";
  process.env.AI_TEMPLATE_RANKING_DAILY_LIMIT = "1";
  const usageStore = new InMemoryAiUsageStore();
  let calls = 0;
  const transport: AiModelTransport = async () => {
    calls += 1;
    return completion(JSON.stringify({ ranked: [] }));
  };
  const run = (userId: string, suffix: string) => executeAiTask({
    ...rankingRequest(userId, suffix),
    request: { ...rankingRequest(userId, suffix).request, user: { unique: suffix } },
    usageStore,
    transport,
  });

  await run("user-a", "one");
  await assert.rejects(
    run("user-a", "two"),
    (error: unknown) => error instanceof AiModelError && error.code === "RATE_LIMITED",
  );
  await run("user-b", "one");
  assert.equal(calls, 2);

  const userA = await checkAiTaskQuota("campaign-template.ranking", "user-a", { usageStore });
  const userB = await checkAiTaskQuota("campaign-template.ranking", "user-b", { usageStore });
  assert.equal(userA.allowed, false);
  assert.equal(userA.task.used, 1);
  assert.equal(userB.allowed, false);
  assert.equal(userB.task.used, 1);
  assert.equal(userB.global.used, 1);
});

test("one invalid structured response receives one repair attempt and aggregates both attempts' token usage", async () => {
  process.env.AI_GLOBAL_DAILY_LIMIT = "10";
  process.env.AI_CREATIVE_COPY_DAILY_LIMIT = "10";
  const usageStore = new InMemoryAiUsageStore();
  let calls = 0;
  const transport: AiModelTransport = async () => {
    calls += 1;
    return calls === 1
      ? completion(JSON.stringify({ headline: null }), 10, 3)
      : completion(JSON.stringify({ headline: "A valid headline" }), 20, 7);
  };

  const result = await executeAiTask<{ headline: string }>({
    taskId: "ai-creative.copy",
    userId: "creative-user",
    request: {
      system: "Return a creative copy pack.",
      user: { brief: "A safe and factual campaign brief." },
      maxTokens: 100,
      timeoutMs: 1_000,
      userId: "creative-user",
    },
    usageStore,
    transport,
    validate: (content) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(content);
      } catch {
        return { valid: false, reason: "Expected JSON." };
      }
      const headline = parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>).headline
        : null;
      return typeof headline === "string" && headline.trim()
        ? { valid: true, value: { headline } }
        : { valid: false, reason: "A non-empty headline is required." };
    },
  });

  assert.equal(calls, 2);
  assert.equal(result.attempts, 2);
  assert.equal(result.cacheHit, false);
  assert.equal(result.value.headline, "A valid headline");
  assert.deepEqual(result.completion.usage, {
    promptTokens: 30,
    completionTokens: 10,
    totalTokens: 40,
  });

  const records = aiTaskUsageLedger.snapshot("creative-user", "ai-creative.copy");
  assert.equal(records.length, 1);
  assert.equal(records[0]?.requestCount, 2);
  assert.equal(records[0]?.retries, 1);
  assert.equal(records[0]?.promptTokens, 30);
  assert.equal(records[0]?.completionTokens, 10);
  assert.equal(records[0]?.totalTokens, 40);
});

test("a second invalid response fails safely after exactly one repair attempt", async () => {
  let calls = 0;
  const transport: AiModelTransport = async () => {
    calls += 1;
    return completion(JSON.stringify({ headline: "" }));
  };
  await assert.rejects(
    executeAiTask<{ headline: string }>({
      taskId: "ai-creative.copy",
      userId: "invalid-user",
      request: {
        system: "Return a creative copy pack.",
        user: { brief: "A factual brief." },
        maxTokens: 100,
        timeoutMs: 1_000,
      },
      transport,
      validate: () => ({ valid: false, reason: "The headline was invalid." }),
    }),
    (error: unknown) => error instanceof AiModelError && error.code === "INVALID_JSON",
  );
  assert.equal(calls, 2);
});

test("top-level task allowlists reject unexpected response fields and repair once", async () => {
  let calls = 0;
  const transport: AiModelTransport = async () => {
    calls += 1;
    return calls === 1
      ? completion(JSON.stringify({ ranked: [], budget: 100 }))
      : completion(JSON.stringify({ ranked: [] }));
  };
  const result = await executeAiTask<{ ranked: unknown[] }>({
    ...rankingRequest("allowlist-user"),
    transport,
  });
  assert.equal(calls, 2);
  assert.deepEqual(result.value, { ranked: [] });
});

test("cache entries are bounded, model/task/schema/user scoped and cache hits do not consume quota", async () => {
  process.env.AI_GLOBAL_DAILY_LIMIT = "1";
  process.env.AI_TEMPLATE_RANKING_DAILY_LIMIT = "1";
  const usageStore = new InMemoryAiUsageStore();
  const cacheStore = new InMemoryAiTaskCache(2);
  let calls = 0;
  const transport: AiModelTransport = async () => {
    calls += 1;
    return completion(JSON.stringify({ ranked: [{ templateId: "template-1" }] }));
  };
  const makeInput = (userId: string, cacheKey: string) => ({
    ...rankingRequest(userId, "cache-" + cacheKey),
    request: { ...rankingRequest(userId).request, user: { cacheKey } },
    cache: { key: cacheKey, ttlMs: 60_000 },
    cacheStore,
    usageStore,
    transport,
  });

  const first = await executeAiTask(makeInput("cache-user-a", "same"));
  const second = await executeAiTask(makeInput("cache-user-a", "same"));
  assert.equal(first.cacheHit, false);
  assert.equal(second.cacheHit, true);
  assert.equal(calls, 1);

  await assert.rejects(
    executeAiTask(makeInput("cache-user-a", "different")),
    (error: unknown) => error instanceof AiModelError && error.code === "RATE_LIMITED",
  );
  const otherUser = await executeAiTask(makeInput("cache-user-b", "same"));
  assert.equal(otherUser.cacheHit, false);
  assert.equal(calls, 2);
  assert.ok(cacheStore.size <= 2);
});

test("central burst limits are per user and per task, with a clear retry window", () => {
  let nowMs = 1_000;
  const limiter = new AiTaskBurstLimiter(10, () => nowMs);
  const first = limiter.consume("burst-user-a", "campaign-template.ranking", 2, 60_000);
  const second = limiter.consume("burst-user-a", "campaign-template.ranking", 2, 60_000);
  const blocked = limiter.consume("burst-user-a", "campaign-template.ranking", 2, 60_000);
  const otherUser = limiter.consume("burst-user-b", "campaign-template.ranking", 2, 60_000);
  const otherTask = limiter.consume("burst-user-a", "campaign-insights.deep-analysis", 2, 60_000);

  assert.equal(first.allowed, true);
  assert.equal(second.allowed, true);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 60);
  assert.equal(otherUser.allowed, true);
  assert.equal(otherTask.allowed, true);

  nowMs += 60_000;
  assert.equal(limiter.consume("burst-user-a", "campaign-template.ranking", 2, 60_000).allowed, true);
});

test("gateway burst rejection does not consume another daily quota unit", async () => {
  const usageStore = new InMemoryAiUsageStore();
  const burstLimiter = new AiTaskBurstLimiter();
  const now = () => new Date("2026-12-28T10:00:00.000Z");
  let calls = 0;
  const transport: AiModelTransport = async () => {
    calls += 1;
    return completion(JSON.stringify({ ranked: [] }));
  };
  const run = (suffix: string) => executeAiTask({
    ...rankingRequest("burst-gateway-user", suffix),
    usageStore,
    now,
    burstLimiter,
    transport,
  });

  for (let index = 0; index < 20; index += 1) {
    await run("attempt-" + index);
  }
  await assert.rejects(
    run("attempt-21"),
    (error: unknown) => error instanceof AiModelError && error.statusCode === 429,
  );
  const usage = await checkAiTaskQuota("campaign-template.ranking", "burst-gateway-user", { usageStore, now });
  assert.equal(calls, 20);
  assert.equal(usage.global.used, 20);
  assert.equal(usage.task.used, 20);
});

test("an open provider circuit breaker rejects before charging another quota unit", async () => {
  process.env.AI_GLOBAL_DAILY_LIMIT = "10";
  const usageStore = new InMemoryAiUsageStore();
  const breaker = new AiProviderCircuitBreaker(1, 60_000);
  const failingTransport: AiModelTransport = async () => {
    throw new Error("upstream unavailable");
  };
  await assert.rejects(
    executeAiTask({
      ...rankingRequest("circuit-user", "first"),
      usageStore,
      circuitBreaker: breaker,
      transport: failingTransport,
    }),
  );
  const before = await checkAiTaskQuota("campaign-template.ranking", "circuit-user", { usageStore });
  assert.equal(before.global.used, 1);

  await assert.rejects(
    executeAiTask({
      ...rankingRequest("circuit-user", "second"),
      usageStore,
      circuitBreaker: breaker,
      transport: failingTransport,
    }),
    (error: unknown) => error instanceof AiModelError && error.statusCode === 503,
  );
  const after = await checkAiTaskQuota("campaign-template.ranking", "circuit-user", { usageStore });
  assert.equal(after.global.used, before.global.used);
  assert.equal(after.task.used, before.task.used);
});

test("ranking cache entries expire at the task TTL", () => {
  let nowMs = 1_000;
  const cache = new InMemoryAiTaskCache(5, () => nowMs);
  cache.set("ranking-key", {
    content: JSON.stringify({ ranked: [] }),
    model: "test-model",
    ownerUserHash: createHash("sha256").update("retention-user").digest("hex").slice(0, 16),
    expiresAt: nowMs + 60_000,
  });
  assert.ok(cache.get("ranking-key"));
  nowMs += 60_001;
  assert.equal(cache.get("ranking-key"), null);
  assert.equal(cache.size, 0);
});

test("owner-scoped gateway purge removes only that user's cache, burst, ledger and quota data", async () => {
  const usageStore = new InMemoryAiUsageStore();
  const transport: AiModelTransport = async () => completion(JSON.stringify({ ranked: [] }));
  const executeFor = (userId: string, cacheKey: string) => executeAiTask({
    ...rankingRequest(userId, cacheKey),
    request: { ...rankingRequest(userId).request, user: { cacheKey } },
    cache: { key: cacheKey },
    usageStore,
    transport,
  });

  await executeFor("purge-owner-a", "same-candidate-set");
  await executeFor("purge-owner-b", "same-candidate-set");
  assert.equal(aiTaskUsageLedger.snapshot("purge-owner-a").length, 1);
  assert.equal(aiTaskUsageLedger.snapshot("purge-owner-b").length, 1);

  const purged = await purgeAiGatewayDataForUser("purge-owner-a", usageStore);
  assert.ok(purged.cacheEntries >= 1);
  assert.ok(purged.burstWindows >= 1);
  assert.equal(purged.usageRecords, 1);
  assert.equal(purged.quotaPurged, true);
  assert.equal(aiTaskUsageLedger.snapshot("purge-owner-a").length, 0);
  assert.equal(aiTaskUsageLedger.snapshot("purge-owner-b").length, 1);

  const ownerAQuota = await checkAiTaskQuota("campaign-template.ranking", "purge-owner-a", { usageStore });
  const ownerBQuota = await checkAiTaskQuota("campaign-template.ranking", "purge-owner-b", { usageStore });
  assert.equal(ownerAQuota.global.used, 0);
  assert.equal(ownerAQuota.task.used, 0);
  assert.equal(ownerBQuota.global.used, 1);
  assert.equal(ownerBQuota.task.used, 1);
});

test("usage ledger expires metadata after the declared 30-day retention cap", () => {
  let nowMs = Date.parse("2026-12-28T00:00:00.000Z");
  const ledger = new InMemoryAiTaskUsageLedger(10, () => nowMs);
  const userIdHash = createHash("sha256").update("retention-user").digest("hex").slice(0, 16);
  ledger.record({
    taskId: "campaign-template.ranking",
    userIdHash,
    date: "2026-12-28",
    requestCount: 1,
    successfulRequests: 1,
    failedRequests: 0,
    retries: 0,
    cacheHits: 0,
    promptTokens: 10,
    completionTokens: 5,
    totalTokens: 15,
    estimatedCostUsd: null,
    latencyMs: 25,
    lastOutcome: "success",
  });
  assert.equal(ledger.snapshot("retention-user").length, 1);
  nowMs += 30 * 24 * 60 * 60 * 1_000 + 1;
  assert.equal(ledger.snapshot("retention-user").length, 0);
});

test("usage cost estimates require configured rates and are recorded against the AI task", async () => {
  process.env.AI_INPUT_COST_PER_MILLION_TOKENS_USD = "2";
  process.env.AI_OUTPUT_COST_PER_MILLION_TOKENS_USD = "3";
  assert.equal(estimateAiTaskCostUsd("configured-model", 1_000_000, 1_000_000), 5);
  assert.equal(estimateAiTaskCostUsd("configured-model", null, 1_000_000), null);

  await executeAiTask({
    ...rankingRequest("cost-user", "cost-record"),
    transport: async () => completion(JSON.stringify({ ranked: [] }), 1_000_000, 1_000_000),
  });
  const record = aiTaskUsageLedger.snapshot("cost-user", "campaign-template.ranking")[0];
  assert.equal(record?.promptTokens, 1_000_000);
  assert.equal(record?.completionTokens, 1_000_000);
  assert.equal(record?.estimatedCostUsd, 5);
});

test("gateway telemetry does not log prompt or customer input content", async () => {
  const output: string[] = [];
  const originalInfo = console.info;
  console.info = (...args: unknown[]) => output.push(args.map(String).join(" "));
  try {
    await executeAiTask({
      ...rankingRequest("redaction-user"),
      request: {
        ...rankingRequest("redaction-user").request,
        system: "Never log CUSTOMER_SECRET_SYSTEM_PROMPT",
        user: { customerText: "CUSTOMER_PRIVATE_CAMPAIGN_FACT" },
      },
      transport: async () => completion(JSON.stringify({ ranked: [] })),
    });
  } finally {
    console.info = originalInfo;
  }
  const joined = output.join("\n");
  assert.equal(joined.includes("CUSTOMER_SECRET_SYSTEM_PROMPT"), false);
  assert.equal(joined.includes("CUSTOMER_PRIVATE_CAMPAIGN_FACT"), false);
  assert.match(joined, /userIdHash/);
});

test("external image generation enforces owner quotas and records metadata only", async () => {
  process.env.AI_GLOBAL_DAILY_LIMIT = "5";
  process.env.AI_CREATIVE_IMAGE_DAILY_LIMIT = "1";
  const usageStore = new InMemoryAiUsageStore();
  const logs: string[] = [];
  const originalInfo = console.info;
  console.info = (...args: unknown[]) => logs.push(args.map(String).join(" "));
  let providerCalls = 0;
  const run = (requestId: string) => executeExternalAiTask({
    taskId: "ai-creative.image",
    userId: "external-image-owner",
    requestId,
    model: "pollinations-test-model",
    input: {
      prompt: "PRIVATE_IMAGE_PROMPT_DO_NOT_LOG",
      model: "pollinations-test-model",
      aspectRatio: "1:1",
      width: 1024,
      height: 1024,
    },
    metadata: { aspectRatio: "1:1", width: 1024, height: 1024, referenceImageCount: 0 },
    usageStore,
    run: async () => {
      providerCalls += 1;
      return { generated: true };
    },
  });

  try {
    assert.deepEqual(await run("image-one"), { generated: true });
    await assert.rejects(
      run("image-two"),
      (error: unknown) => error instanceof AiModelError && error.statusCode === 429,
    );
  } finally {
    console.info = originalInfo;
  }

  assert.equal(providerCalls, 1);
  assert.equal(logs.join(" ").includes("PRIVATE_IMAGE_PROMPT_DO_NOT_LOG"), false);
  const taskQuota = await checkDailyAiQuota("external-image-owner", {
    scope: "ai-task:ai-creative.image",
    envVar: "AI_CREATIVE_IMAGE_DAILY_LIMIT",
    defaultLimit: 100,
    store: usageStore,
  });
  assert.equal(taskQuota.used, 1);
  const record = aiTaskUsageLedger.snapshot("external-image-owner", "ai-creative.image")[0];
  assert.equal(record?.requestCount, 1);
  assert.equal(record?.successfulRequests, 1);
  assert.equal(record?.failedRequests, 0);
  assert.equal(record?.lastOutcome, "daily_quota_limited");
});

test("external image policy blocks credentials before provider calls or quota use", async () => {
  const usageStore = new InMemoryAiUsageStore();
  let providerCalls = 0;
  await assert.rejects(
    executeExternalAiTask({
      taskId: "ai-creative.image",
      userId: "external-policy-owner",
      model: "pollinations-test-model",
      input: { prompt: "A safe creative brief.", apiKey: "not-a-real-key" },
      usageStore,
      run: async () => {
        providerCalls += 1;
        return true;
      },
    }),
    (error: unknown) => error instanceof AiModelError && error.statusCode === 400,
  );
  assert.equal(providerCalls, 0);
  const globalQuota = await checkDailyAiQuota("external-policy-owner", {
    scope: "ai-global", envVar: "AI_GLOBAL_DAILY_LIMIT", defaultLimit: 100, store: usageStore,
  });
  const taskQuota = await checkDailyAiQuota("external-policy-owner", {
    scope: "ai-task:ai-creative.image", envVar: "AI_CREATIVE_IMAGE_DAILY_LIMIT", defaultLimit: 100, store: usageStore,
  });
  assert.equal(globalQuota.used, 0);
  assert.equal(taskQuota.used, 0);
});

test("external image tasks fail closed when quota storage is unavailable", async () => {
  const unavailableStore: AiUsageStore = {
    get: async () => { throw new Error("database details must not be logged"); },
    increment: async () => { throw new Error("database details must not be logged"); },
  };
  let providerCalls = 0;
  await assert.rejects(
    executeExternalAiTask({
      taskId: "ai-creative.image",
      userId: "external-store-owner",
      model: "pollinations-test-model",
      input: { prompt: "A safe creative brief." },
      usageStore: unavailableStore,
      run: async () => {
        providerCalls += 1;
        return true;
      },
    }),
    (error: unknown) => error instanceof AiModelError && error.statusCode === 503,
  );
  assert.equal(providerCalls, 0);
});