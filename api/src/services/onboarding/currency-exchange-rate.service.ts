export interface CurrencyExchangeRate {
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  provider: "ExchangeRate-API Open Access";
  providerUrl: string;
  documentationUrl: string;
  rateUpdatedAtUtc: string | null;
  fetchedAt: string;
}

interface OpenExchangeRatePayload {
  result?: string;
  base_code?: string;
  time_last_update_utc?: string;
  time_next_update_unix?: number;
  rates?: Record<string, number>;
}

interface CachedBaseRates {
  rates: Record<string, number>;
  rateUpdatedAtUtc: string | null;
  expiresAt: number;
}

const RATE_PROVIDER = "ExchangeRate-API Open Access";
const RATE_PROVIDER_URL = "https://www.exchangerate-api.com/";
const RATE_DOCUMENTATION_URL = "https://www.exchangerate-api.com/docs/free";
const OPEN_ACCESS_ENDPOINT = "https://open.er-api.com/v6/latest";
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const baseRateCache = new Map<string, CachedBaseRates>();

function normalizeCurrency(value: string): string {
  const currency = value.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new Error("Currency codes must be three-letter ISO 4217 values.");
  }
  return currency;
}

export async function getLatestCurrencyExchangeRate(
  fromCurrencyInput: string,
  toCurrencyInput: string,
  fetcher: typeof fetch = fetch,
): Promise<CurrencyExchangeRate> {
  const fromCurrency = normalizeCurrency(fromCurrencyInput);
  const toCurrency = normalizeCurrency(toCurrencyInput);
  const fetchedAt = new Date().toISOString();

  if (fromCurrency === toCurrency) {
    return {
      fromCurrency,
      toCurrency,
      rate: 1,
      provider: RATE_PROVIDER,
      providerUrl: RATE_PROVIDER_URL,
      documentationUrl: RATE_DOCUMENTATION_URL,
      rateUpdatedAtUtc: fetchedAt,
      fetchedAt,
    };
  }

  let cached = baseRateCache.get(fromCurrency);
  if (!cached || cached.expiresAt <= Date.now()) {
    const response = await fetcher(`${OPEN_ACCESS_ENDPOINT}/${fromCurrency}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      throw new Error(`Exchange-rate provider returned HTTP ${response.status}.`);
    }

    const payload = await response.json() as OpenExchangeRatePayload;
    if (
      payload.result !== "success" ||
      String(payload.base_code ?? "").toUpperCase() !== fromCurrency ||
      !payload.rates ||
      typeof payload.rates !== "object"
    ) {
      throw new Error("Exchange-rate provider returned an invalid response.");
    }

    const rates = Object.fromEntries(
      Object.entries(payload.rates).filter(([currency, rate]) =>
        /^[A-Z]{3}$/.test(currency) && typeof rate === "number" && Number.isFinite(rate) && rate > 0,
      ),
    );
    cached = {
      rates,
      rateUpdatedAtUtc: typeof payload.time_last_update_utc === "string"
        ? payload.time_last_update_utc
        : null,
      expiresAt: Date.now() + CACHE_TTL_MS,
    };
    baseRateCache.set(fromCurrency, cached);
  }

  const rate = cached.rates[toCurrency];
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
    throw new Error(`The exchange-rate provider does not currently support ${fromCurrency} to ${toCurrency}.`);
  }

  return {
    fromCurrency,
    toCurrency,
    rate,
    provider: RATE_PROVIDER,
    providerUrl: RATE_PROVIDER_URL,
    documentationUrl: RATE_DOCUMENTATION_URL,
    rateUpdatedAtUtc: cached.rateUpdatedAtUtc,
    fetchedAt,
  };
}

export function clearCurrencyExchangeRateCacheForTests(): void {
  baseRateCache.clear();
}
