import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import express from "express";
import { fakeClerkAuth } from "../test-utils/fake-clerk-auth.js";
import {
  InMemoryAiUsageStore,
  checkDailyAiQuota,
  consumeDailyAiQuota,
  purgeDailyAiQuotaForUser,
  createDailyAiQuota,
  createPerUserAiLimiter,
} from "./ai-usage-limits.js";

type FakeRes = { statusCode: number; body: unknown; status(c: number): FakeRes; json(b: unknown): FakeRes };
const fakeRes = (): FakeRes => {
  const r: FakeRes = { statusCode: 200, body: null, status(c) { r.statusCode = c; return r; }, json(b) { r.body = b; return r; } };
  return r;
};
const fakeReq = (userId: string | null) => ({ auth: fakeClerkAuth(userId) }) as never;

test("in-memory store counts within a window and resets after expiry", async () => {
  let now = 0;
  const store = new InMemoryAiUsageStore(() => now);
  assert.equal(await store.increment("k", 1000), 1);
  assert.equal(await store.increment("k", 1000), 2);
  now = 1001;
  assert.equal(await store.increment("k", 1000), 1);
});

test("daily quota allows up to the limit then returns 429, per user", async () => {
  process.env.TEST_DAILY_LIMIT = "2";
  const quota = createDailyAiQuota({
    scope: "t", envVar: "TEST_DAILY_LIMIT", defaultLimit: 99, message: "limit reached",
    store: new InMemoryAiUsageStore(), now: () => new Date("2026-12-18T10:00:00Z"),
  });
  const run = async (user: string | null) => {
    const res = fakeRes(); let called = false;
    await quota(fakeReq(user), res as never, () => { called = true; });
    return { called, res };
  };
  assert.equal((await run("a")).called, true);
  assert.equal((await run("a")).called, true);
  const blocked = await run("a");
  assert.equal(blocked.called, false);
  assert.equal(blocked.res.statusCode, 429);
  assert.deepEqual(blocked.res.body, { success: false, message: "limit reached" });
  assert.equal((await run("b")).called, true); // another user is unaffected
  assert.equal((await run(null)).called, true); // unauthenticated falls through to the 401 handler
  delete process.env.TEST_DAILY_LIMIT;
});

test("daily quota resets on the next UTC day and never blocks if the store fails", async () => {
  process.env.TEST_DAILY_LIMIT2 = "1";
  let date = new Date("2026-12-18T23:59:00Z");
  const quota = createDailyAiQuota({ scope: "t2", envVar: "TEST_DAILY_LIMIT2", defaultLimit: 1, message: "m", store: new InMemoryAiUsageStore(), now: () => date });
  const hit = async () => { const res = fakeRes(); let ok = false; await quota(fakeReq("u"), res as never, () => { ok = true; }); return ok; };
  assert.equal(await hit(), true);
  assert.equal(await hit(), false);
  date = new Date("2026-12-19T00:01:00Z");
  assert.equal(await hit(), true);

  const failing = createDailyAiQuota({ scope: "t3", envVar: "TEST_DAILY_LIMIT2", defaultLimit: 1, message: "m", store: { increment: async () => { throw new Error("down"); } } });
  const res = fakeRes(); let ok = false;
  const original = console.error; console.error = () => {};
  await failing(fakeReq("u"), res as never, () => { ok = true; });
  console.error = original;
  assert.equal(ok, true);
  delete process.env.TEST_DAILY_LIMIT2;
});

test("burst limiter buckets by user id, not by shared IP", async () => {
  const app = express();
  app.use((req, _res, next) => {
    const user = req.header("x-test-user") ?? null;
    (req as unknown as { auth: unknown }).auth = fakeClerkAuth(user);
    next();
  });
  app.get("/x", createPerUserAiLimiter({ limit: 2, message: "slow down" }), (_req, res) => { res.json({ ok: true }); });
  const server: Server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/x`;
  const call = async (user: string) => (await fetch(base, { headers: { "x-test-user": user } })).status;
  try {
    assert.equal(await call("alice"), 200);
    assert.equal(await call("alice"), 200);
    assert.equal(await call("alice"), 429);
    // Same IP (127.0.0.1) but a different advertiser still has a full bucket.
    assert.equal(await call("bob"), 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("consumeDailyAiQuota reports usage per user and scope, then blocks past the limit", async () => {
  process.env.TEST_CONSUME_LIMIT = "2";
  const store = new InMemoryAiUsageStore();
  const now = () => new Date("2026-12-21T09:00:00Z");
  const options = { scope: "draft", envVar: "TEST_CONSUME_LIMIT", defaultLimit: 99, store, now };

  assert.deepEqual(await consumeDailyAiQuota("u1", options), { allowed: true, limit: 2, used: 1 });
  assert.deepEqual(await consumeDailyAiQuota("u1", options), { allowed: true, limit: 2, used: 2 });
  assert.deepEqual(await consumeDailyAiQuota("u1", options), { allowed: false, limit: 2, used: 3 });
  assert.equal((await consumeDailyAiQuota("u2", options)).allowed, true, "other users are unaffected");
  assert.equal((await consumeDailyAiQuota("u1", { ...options, scope: "other" })).allowed, true, "scopes are independent");
  delete process.env.TEST_CONSUME_LIMIT;
});

test("consumeDailyAiQuota falls back to the default for invalid env values and never blocks on store failure", async () => {
  process.env.TEST_CONSUME_LIMIT2 = "not-a-number";
  const store = new InMemoryAiUsageStore();
  assert.equal((await consumeDailyAiQuota("u", { scope: "s", envVar: "TEST_CONSUME_LIMIT2", defaultLimit: 7, store })).limit, 7);
  delete process.env.TEST_CONSUME_LIMIT2;

  const original = console.error; console.error = () => {};
  const result = await consumeDailyAiQuota("u", { scope: "s", envVar: "X_UNSET", defaultLimit: 1, store: { increment: async () => { throw new Error("down"); } } });
  console.error = original;
  assert.equal(result.allowed, true);
});

test("daily quota purge removes one owner's hashed counters without affecting another user", async () => {
  const store = new InMemoryAiUsageStore();
  const options = {
    scope: "retention-test",
    envVar: "UNSET_RETENTION_TEST_LIMIT",
    defaultLimit: 10,
    store,
    now: () => new Date("2026-12-28T10:00:00.000Z"),
  };
  await consumeDailyAiQuota("retention-owner-a", options);
  await consumeDailyAiQuota("retention-owner-b", options);

  assert.equal((await checkDailyAiQuota("retention-owner-a", options)).used, 1);
  assert.equal((await checkDailyAiQuota("retention-owner-b", options)).used, 1);
  assert.equal(await purgeDailyAiQuotaForUser("retention-owner-a", store), true);
  assert.equal((await checkDailyAiQuota("retention-owner-a", options)).used, 0);
  assert.equal((await checkDailyAiQuota("retention-owner-b", options)).used, 1);
});

test("daily quota purge reports when a backing store does not support owner deletion", async () => {
  const unsupportedStore = { increment: async () => 1 };
  assert.equal(await purgeDailyAiQuotaForUser("retention-owner", unsupportedStore), false);
});
