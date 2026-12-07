import assert from "node:assert/strict";
import test from "node:test";
import {
  AdsAccountAuthorizationError,
  authorizeSelectedAdsAccount,
  type AdsAccountAuthorizationRepository,
  type SelectedAdsAccountRecord,
} from "./ads-account-authorization.utils.js";

type Account = SelectedAdsAccountRecord & { name: string };
function makeRepository(options: { account?: Account | null; connection?: unknown | null } = {}) {
  const calls: Array<{ kind: string; filter: unknown }> = [];
  const repository: AdsAccountAuthorizationRepository<Account> = {
    async findSelectedAccount(filter) {
      calls.push({ kind: "account", filter });
      return options.account === undefined
        ? { externalAccountId: "1234567890", connectionId: "connection-1", name: "Test account" }
        : options.account;
    },
    async findConnectedProviderConnection(filter) {
      calls.push({ kind: "connection", filter });
      return options.connection === undefined ? { id: "connection-1" } : options.connection;
    },
  };
  return { repository, calls };
}

test("selected account query includes user, provider, active and selected constraints", async () => {
  const { repository, calls } = makeRepository();
  const account = await authorizeSelectedAdsAccount(repository, { userId: "user-1", provider: "googleAds" });
  assert.equal(account.externalAccountId, "1234567890");
  assert.deepEqual(calls[0], { kind: "account", filter: {
    userId: "user-1", provider: "googleAds", isSelected: true, status: "active",
  }});
  assert.deepEqual(calls[1], { kind: "connection", filter: {
    connectionId: "connection-1", userId: "user-1", provider: "googleAds", status: "connected",
  }});
});

test("missing selected account returns 404 and does not check a connection", async () => {
  const { repository, calls } = makeRepository({ account: null });
  await assert.rejects(authorizeSelectedAdsAccount(repository, { userId: "u", provider: "metaAds" }),
    (e: unknown) => e instanceof AdsAccountAuthorizationError && e.statusCode === 404);
  assert.equal(calls.length, 1);
});

test("missing connection ID and disconnected connection fail closed", async () => {
  const missingId = makeRepository({ account: { externalAccountId: "1234567890", connectionId: null, name: "Broken" } });
  await assert.rejects(authorizeSelectedAdsAccount(missingId.repository, { userId: "u", provider: "googleAds" }),
    (e: unknown) => e instanceof AdsAccountAuthorizationError && e.statusCode === 409);
  assert.equal(missingId.calls.length, 1);
  const disconnected = makeRepository({ connection: null });
  await assert.rejects(authorizeSelectedAdsAccount(disconnected.repository, { userId: "u", provider: "googleAds" }),
    (e: unknown) => e instanceof AdsAccountAuthorizationError && e.statusCode === 409);
  assert.equal(disconnected.calls.length, 2);
});

test("cross-account request is rejected after selected connection ownership is checked", async () => {
  const { repository, calls } = makeRepository();
  await assert.rejects(authorizeSelectedAdsAccount(repository, {
    userId: "u", provider: "googleAds", requestedAccountId: "9999999999",
  }), (e: unknown) => e instanceof AdsAccountAuthorizationError && e.statusCode === 403);
  assert.equal(calls.length, 2);
});

test("Google customer formatting and Meta act_ prefix normalize to the selected account", async () => {
  const google = makeRepository({ account: { externalAccountId: "1234567890", connectionId: "g", name: "Google" } });
  const gr = await authorizeSelectedAdsAccount(google.repository, {
    userId: "u", provider: "googleAds", requestedAccountId: "customers/123-456-7890",
  });
  assert.equal(gr.name, "Google");
  const meta = makeRepository({ account: { externalAccountId: "act_1234567890", connectionId: "m", name: "Meta" } });
  const mr = await authorizeSelectedAdsAccount(meta.repository, {
    userId: "u", provider: "metaAds", requestedAccountId: "1234567890",
  });
  assert.equal(mr.name, "Meta");
});

test("blank authenticated user fails before any database lookup", async () => {
  const { repository, calls } = makeRepository();
  await assert.rejects(authorizeSelectedAdsAccount(repository, { userId: " ", provider: "googleAds" }),
    (e: unknown) => e instanceof AdsAccountAuthorizationError && e.statusCode === 401);
  assert.equal(calls.length, 0);
});
