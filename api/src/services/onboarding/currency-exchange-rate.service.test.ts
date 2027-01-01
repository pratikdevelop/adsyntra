import assert from "node:assert/strict";
import testCase from "node:test";
import {
  clearCurrencyExchangeRateCacheForTests,
  getLatestCurrencyExchangeRate,
} from "./currency-exchange-rate.service.js";

testCase("returns an identity rate without calling the provider", async () => {
  clearCurrencyExchangeRateCacheForTests();
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls += 1;
    throw new Error("The provider must not be called for identical currencies.");
  };
  const result = await getLatestCurrencyExchangeRate("INR", "inr", fetcher);

  assert.equal(result.rate, 1);
  assert.equal(result.fromCurrency, "INR");
  assert.equal(result.toCurrency, "INR");
  assert.equal(calls, 0);
});

testCase("loads and caches provider rates by base currency", async () => {
  clearCurrencyExchangeRateCacheForTests();
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    return new Response(JSON.stringify({
      result: "success",
      base_code: "USD",
      time_last_update_utc: "Tue, 29 Dec 2026 00:00:01 +0000",
      rates: { USD: 1, INR: 90.25, EUR: 0.85 },
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  const first = await getLatestCurrencyExchangeRate("USD", "INR", fetcher as typeof fetch);
  const second = await getLatestCurrencyExchangeRate("USD", "EUR", fetcher as typeof fetch);

  assert.equal(first.rate, 90.25);
  assert.equal(second.rate, 0.85);
  assert.equal(first.provider, "ExchangeRate-API Open Access");
  assert.equal(calls, 1);
});

testCase("rejects unsupported target currencies instead of inventing a rate", async () => {
  clearCurrencyExchangeRateCacheForTests();
  const fetcher = async () => new Response(JSON.stringify({
    result: "success",
    base_code: "USD",
    rates: { USD: 1 },
  }), { status: 200 });

  await assert.rejects(
    getLatestCurrencyExchangeRate("USD", "INR", fetcher as typeof fetch),
    /does not currently support USD to INR/,
  );
});

testCase("rejects malformed currency codes", async () => {
  await assert.rejects(getLatestCurrencyExchangeRate("US", "INR"), /three-letter ISO 4217/);
});
