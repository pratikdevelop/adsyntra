import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import test, { after, afterEach, before } from "node:test";
import express from "express";
import BusinessProfileModel from "../models/business-profile.model.js";
import { setAiModelTransportForTests } from "../ai/ai-model.adapter.js";
import { fakeClerkAuth } from "../test-utils/fake-clerk-auth.js";
import router from "./campaign-templates.routes.js";

let server: Server;
let base = "";
const originalKey = process.env.GROQ_API_KEY;
const originalFind = BusinessProfileModel.findOne;
const FIELDS = ["productOrService", "targetCustomer", "differentiator", "workflow", "offer", "locationOverride"];
const allNotFound = () => ({ suggestions: FIELDS.map((field) => ({ field, suggestedValue: null, explanation: "Missing.", basis: "NOT_FOUND", evidence: [] })) });

before(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const user = req.header("x-test-user") || null;
    (req as unknown as { auth: unknown }).auth = fakeClerkAuth(user);
    next();
  });
  app.use("/api/campaign-templates", router);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/campaign-templates`;
  (BusinessProfileModel as unknown as { findOne: unknown }).findOne = () => ({ lean: () => ({ exec: async () => null }) });
});

after(async () => {
  (BusinessProfileModel as unknown as { findOne: unknown }).findOne = originalFind;
  await new Promise((resolve) => server.close(resolve));
});

afterEach(() => {
  setAiModelTransportForTests(null);
  if (originalKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = originalKey;
  delete process.env.AI_PERSONALIZATION_DAILY_LIMIT;
});

let counter = 0;
const post = async (path: string, body: unknown, user: string | null = `route-user-${++counter}`) => {
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(user ? { "x-test-user": user } : {}) },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() as Record<string, unknown> };
};
const valid = { businessDescription: "We sell handmade leather wallets online to office professionals." };
const PATH = "/personalization/suggestions";

test("personalization: 401 when not signed in", async () => {
  process.env.GROQ_API_KEY = "test";
  assert.equal((await post(PATH, valid, null)).status, 401);
});

test("personalization: 400 for invalid bodies and when there is nothing to analyse", async () => {
  process.env.GROQ_API_KEY = "test";
  assert.equal((await post(PATH, { userId: "x" })).status, 400);
  const empty = await post(PATH, {});
  assert.equal(empty.status, 400);
  assert.match(String(empty.body.message), /description or website/);
});

test("personalization: 503 when the AI provider is not configured", async () => {
  delete process.env.GROQ_API_KEY;
  assert.equal((await post(PATH, valid)).status, 503);
});

test("personalization: 200 with validated suggestions and no-store caching", async () => {
  setAiModelTransportForTests(async () => JSON.stringify(allNotFound()));
  const response = await fetch(`${base}${PATH}`, { method: "POST", headers: { "Content-Type": "application/json", "x-test-user": `route-user-${++counter}` }, body: JSON.stringify(valid) });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  const json = await response.json() as { success: boolean; data: { status: string; suggestions: unknown[] } };
  assert.equal(json.success, true);
  assert.equal(json.data.suggestions.length, 6);
});

test("personalization: 502 when the AI response fails validation or the provider errors", async () => {
  setAiModelTransportForTests(async () => JSON.stringify({ suggestions: [] }));
  const invalid = await post(PATH, valid);
  assert.equal(invalid.status, 502);
  assert.match(String(invalid.body.message), /safely validated/);

  setAiModelTransportForTests(async () => { throw new Error("provider down"); });
  const original = console.error; console.error = () => {};
  const failed = await post(PATH, valid);
  console.error = original;
  assert.equal(failed.status, 502);
});

test("personalization: 504 when the AI provider times out", async () => {
  setAiModelTransportForTests(async () => { throw Object.assign(new Error("slow"), { code: "ECONNABORTED" }); });
  assert.equal((await post(PATH, valid)).status, 504);
});

test("personalization: 429 once the per-user daily quota is used", async () => {
  process.env.AI_PERSONALIZATION_DAILY_LIMIT = "1";
  setAiModelTransportForTests(async () => JSON.stringify(allNotFound()));
  const user = `quota-user-${++counter}`;
  assert.equal((await post(PATH, valid, user)).status, 200);
  const blocked = await post(PATH, valid, user);
  assert.equal(blocked.status, 429);
  assert.match(String(blocked.body.message), /today's limit/);
  assert.equal((await post(PATH, valid, `quota-user-${++counter}`)).status, 200, "another user is unaffected");
});

test("keyword assistance: 401, 400 and 503 guard rails", async () => {
  process.env.GROQ_API_KEY = "test";
  assert.equal((await post("/keyword-assistance", {}, null)).status, 401);
  assert.equal((await post("/keyword-assistance", { mode: "NOPE" })).status, 400);
  delete process.env.GROQ_API_KEY;
  const ok = { mode: "SUGGEST_MORE_KEYWORDS", businessContext: { businessName: "Acme" }, campaignContext: {}, sourceKeywords: ["leather wallet"], existingKeywords: [] };
  const res = await post("/keyword-assistance", ok);
  assert.ok([400, 503].includes(res.status));
});
