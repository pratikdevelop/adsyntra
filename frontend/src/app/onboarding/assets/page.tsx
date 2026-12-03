"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useMemo, useState } from "react";
import MetaAssetReadinessPanel from "@/app/dashboard/onboarding/assets/MetaAssetReadinessPanel";
import GoogleAdsAccessReadinessPanel from "@/app/dashboard/onboarding/assets/GoogleAdsAccessReadinessPanel";
import ProviderAccountCreationEligibilityPanel from "@/app/dashboard/onboarding/assets/ProviderAccountCreationEligibilityPanel";
const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";

type OnboardingProvider = "google" | "meta";
interface OnboardingRun {
  mode?: "beginner" | "existing_accounts";
  selectedProviders?: OnboardingProvider[];
  connectedProviders?: OnboardingProvider[];
  discoveredProviders?: OnboardingProvider[];
  status?: string;
  currentStep?: string;
}

interface OnboardingRunResponse {
  success?: boolean;
  message?: string;
  run?: OnboardingRun | null;
}

interface ProviderConnection {
  connected: boolean;
  accounts: unknown[];
  selectedAccountId: string | null;
}

interface ConnectionsResponse {
  userId?: string;
  message?: string;
  providers?: {
    googleAds?: Partial<ProviderConnection>;
    metaAds?: Partial<ProviderConnection>;
  };
}

interface InventorySnapshot {
  run: OnboardingRun;
  providers: Record<OnboardingProvider, ProviderConnection>;
}

const EMPTY_CONNECTION: ProviderConnection = {
  connected: false,
  accounts: [],
  selectedAccountId: null,
};

const PROVIDER_DETAILS: Record<OnboardingProvider, { title: string; subtitle: string; shortName: string }> = {
  google: {
    title: "Google Ads",
    subtitle: "Google Ads customer and manager accounts accessible to the connected Google identity.",
    shortName: "Google",
  },
  meta: {
    title: "Meta Ads",
    subtitle: "Meta advertising accounts returned by the connected Meta authorization.",
    shortName: "Meta",
  },
};

function normalizeProvider(
  provider?: Partial<ProviderConnection>,
): ProviderConnection {
  return {
    connected: provider?.connected === true,
    accounts: Array.isArray(provider?.accounts) ? provider.accounts : [],
    selectedAccountId:
      typeof provider?.selectedAccountId === "string"
        ? provider.selectedAccountId
        : null,
  };
}

function getAccountId(account: unknown): string | null {
  if (typeof account === "string" && account.trim()) return account.trim();
  if (!account || typeof account !== "object") return null;

  const record = account as Record<string, unknown>;
  const value =
    record.resourceName ??
    record.resource_name ??
    record.customerId ??
    record.customer_id ??
    record.accountId ??
    record.account_id ??
    record.id;

  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  return null;
}

function getAccountName(account: unknown): string {
  if (typeof account === "string" && account.trim()) return account.trim();
  if (!account || typeof account !== "object") return "Advertising account";

  const record = account as Record<string, unknown>;
  const value =
    record.descriptiveName ??
    record.descriptive_name ??
    record.accountName ??
    record.account_name ??
    record.business_name ??
    record.name ??
    record.label;

  if (typeof value === "string" && value.trim()) return value.trim();
  const id = getAccountId(account);
  return id ? `Account ${id}` : "Advertising account";
}

const META_AD_ACCOUNT_STATUS_LABELS: Record<number, string> = {
  1: "Active",
  2: "Disabled",
  3: "Unsettled",
  7: "Pending risk review",
  8: "Pending settlement",
  9: "In grace period",
  100: "Pending closure",
  101: "Closed",
};

function getAccountStatusLabel(
  status: unknown,
  provider: OnboardingProvider,
): string | null {
  if (status === undefined || status === null || !String(status).trim()) {
    return null;
  }

  if (provider === "meta") {
    const numericStatus = typeof status === "number"
      ? status
      : /^\d+$/.test(String(status).trim())
        ? Number(status)
        : null;

    if (numericStatus !== null) {
      const label = META_AD_ACCOUNT_STATUS_LABELS[numericStatus];
      if (label) return label;
      if (numericStatus === 201) return "Any active (API filter value)";
      if (numericStatus === 202) return "Any closed (API filter value)";
      return `Unknown status (${numericStatus})`;
    }
  }

  const normalized = String(status).trim().replace(/_/g, " ").toLowerCase();
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function getAccountDetails(
  account: unknown,
  provider: OnboardingProvider,
): string[] {
  if (!account || typeof account !== "object") return [];
  const record = account as Record<string, unknown>;
  const details: string[] = [];

  const currency = record.currency ?? record.currencyCode ?? record.currency_code;
  if (typeof currency === "string" && currency.trim()) {
    details.push(`Currency: ${currency.trim()}`);
  }

  const timezone = record.timezone ?? record.timeZone ?? record.timezone_name;
  if (typeof timezone === "string" && timezone.trim()) {
    details.push(`Time zone: ${timezone.trim()}`);
  }

  const isManager = record.isManager === true || record.manager === true;
  if (isManager) details.push("Manager account");

  const status = record.accountStatus ?? record.account_status ?? record.status;
  const statusLabel = getAccountStatusLabel(status, provider);
  if (statusLabel) details.push(`Account status: ${statusLabel}`);

  return details;
}

export default function OnboardingAssetReadinessPage() {
  const router = useRouter();
  const { getToken, isLoaded, isSignedIn } = useAuth();

  const [runId, setRunId] = useState("");
  const [snapshot, setSnapshot] = useState<InventorySnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshingProvider, setRefreshingProvider] = useState<OnboardingProvider | null>(null);
  const [connectingProvider, setConnectingProvider] = useState<OnboardingProvider | null>(null);
  const [savingAccount, setSavingAccount] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("onboardingRunId") ?? "";
    if (!id) {
      setError("Your onboarding session is missing. Please return to the welcome screen and start again.");
      setIsLoading(false);
      router.replace("/onboarding");
      return;
    }
    setRunId(id);
  }, [router]);

  const readInventory = useCallback(async (): Promise<InventorySnapshot> => {
    if (!runId) throw new Error("Your onboarding session is missing.");

    const token = await getToken();
    if (!token) throw new Error("Unable to get your authentication token.");

    const [runResponse, connectionsResponse] = await Promise.all([
      fetch(`${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),
      fetch(`${API_BASE_URL}/api/connections/me`, {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),
    ]);

    const [runData, connectionsData] = await Promise.all([
      runResponse.json().catch(() => ({})) as Promise<OnboardingRunResponse>,
      connectionsResponse.json().catch(() => ({})) as Promise<ConnectionsResponse>,
    ]);

    if (!runResponse.ok || !runData.run) {
      throw new Error(runData.message || "Unable to load your onboarding session.");
    }
    if (!connectionsResponse.ok) {
      throw new Error(connectionsData.message || "Unable to load your connected advertising accounts.");
    }

    return {
      run: runData.run,
      providers: {
        google: normalizeProvider(connectionsData.providers?.googleAds),
        meta: normalizeProvider(connectionsData.providers?.metaAds),
      },
    };
  }, [getToken, runId]);

  const applyInventory = useCallback((nextSnapshot: InventorySnapshot) => {
    setSnapshot(nextSnapshot);
  }, []);

  useEffect(() => {
    if (!isLoaded || !runId) return;
    if (!isSignedIn) {
      setError("Please sign in to review your advertising assets.");
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setError("");

    void readInventory()
      .then((nextSnapshot) => {
        if (!cancelled) applyInventory(nextSnapshot);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Unable to load asset readiness.");
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [applyInventory, isLoaded, isSignedIn, readInventory, runId]);

  const selectedProviders = snapshot?.run.selectedProviders ?? [];
  const isBeginnerJourney = snapshot?.run.mode === "beginner";

  const startProviderConnection = async (provider: OnboardingProvider) => {
    try {
      setConnectingProvider(provider);
      setError("");
      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");
      const authUrl = new URL(`${API_BASE_URL}/api/auth/${provider}`);
      if (runId) authUrl.searchParams.set("onboardingRunId", runId);
      const response = await fetch(authUrl.toString(), {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({})) as { authUrl?: string; message?: string };
      if (!response.ok || !payload.authUrl) {
        throw new Error(payload.message || `Unable to start ${PROVIDER_DETAILS[provider].title} connection.`);
      }
      window.location.assign(payload.authUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to start provider connection.");
      setConnectingProvider(null);
    }
  };

  const selectProviderAccount = async (provider: OnboardingProvider, accountId: string) => {
    const key = `${provider}:${accountId}`;
    try {
      setSavingAccount(key);
      setError("");
      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");
      const response = await fetch(`${API_BASE_URL}/api/connections/${provider}Ads/select-account`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ accountId }),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message || "Unable to select this advertising account.");
      const next = await readInventory();
      applyInventory(next);
      setNotice(`${PROVIDER_DETAILS[provider].title} account selected.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to select the advertising account.");
    } finally {
      setSavingAccount(null);
    }
  };
  const discoveryComplete = useMemo(
    () => selectedProviders.length > 0 && selectedProviders.every((provider) =>
      snapshot?.providers[provider]?.connected === true &&
      snapshot?.run.discoveredProviders?.includes(provider) === true,
    ),
    [selectedProviders, snapshot],
  );

  const readyProviders = useMemo(
    () => selectedProviders.filter((provider) => {
      const connection = snapshot?.providers[provider];
      return Boolean(
        connection?.connected &&
        connection.accounts.length > 0 &&
        connection.selectedAccountId,
      );
    }),
    [selectedProviders, snapshot],
  );

  const accountSelectionComplete = selectedProviders.length > 0 && readyProviders.length === selectedProviders.length;

  const refreshDiscovery = async (provider: OnboardingProvider) => {
    if (!runId) return;
    setRefreshingProvider(provider);
    setError("");
    setNotice("");

    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");

      const endpoint = provider === "google"
        ? "/api/auth/google/accounts"
        : "/api/auth/meta/accounts";
      const response = await fetch(
        `${API_BASE_URL}${endpoint}?onboardingRunId=${encodeURIComponent(runId)}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        },
      );
      const data = await response.json().catch(() => ({})) as {
        message?: string;
        status?: string;
        accountCount?: number;
        accounts?: unknown[];
      };

      if (!response.ok) {
        throw new Error(data.message || `${PROVIDER_DETAILS[provider].title} discovery failed (HTTP ${response.status}).`);
      }

      const nextSnapshot = await readInventory();
      applyInventory(nextSnapshot);

      if (provider === "google" && data.status === "no_accounts" && isBeginnerJourney) {
        setNotice("Your Google identity is connected. No existing Google Ads account was found, which is normal for a new advertiser. Continue with the Google-hosted account setup guidance below, then check discovery again.");
      } else if (provider === "google" && data.status === "no_accounts") {
        setNotice(data.message || "Google authorization is active, but no Google Ads accounts were found for this login.");
      } else {
        const count = data.accountCount ?? data.accounts?.length ?? nextSnapshot.providers[provider].accounts.length;
        setNotice(
          data.message ||
          `${PROVIDER_DETAILS[provider].title} discovery finished. ${count} advertising account${count === 1 ? "" : "s"} found.`,
        );
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `${PROVIDER_DETAILS[provider].title} discovery failed.`);
    } finally {
      setRefreshingProvider(null);
    }
  };

  const refreshAll = async () => {
    try {
      setIsLoading(true);
      setError("");
      const nextSnapshot = await readInventory();
      applyInventory(nextSnapshot);
      setNotice("Asset inventory refreshed from your saved provider connections.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to refresh asset inventory.");
    } finally {
      setIsLoading(false);
    }
  };

  const canFinishSetup = discoveryComplete && (isBeginnerJourney || accountSelectionComplete);

  if (!isLoaded || isLoading) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center px-6">
        <p className="text-sm text-slate-500">Loading your discovered advertising assets…</p>
      </main>
    );
  }

  if (!isSignedIn) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center px-6">
        <p role="alert" className="text-sm text-slate-600">Please sign in to review your advertising assets.</p>
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100vh-5rem)] bg-slate-50 px-4 py-8 text-slate-900 sm:px-6 lg:py-12">
      <div className="mx-auto max-w-5xl">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
          <Link href="/onboarding" className="text-sm font-medium text-slate-500 hover:text-slate-900">
            ← Back to onboarding
          </Link>
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Guided setup · Asset readiness</span>
        </div>

        <header className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-600">Phase 3 · Business asset discovery and eligibility</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">{isBeginnerJourney ? "Set up your advertising accounts" : "Review your advertising assets"}</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">
            {isBeginnerJourney
              ? "AdSyntra checks what can be discovered and created for your business. You do not need to own an advertising account already; any unavoidable provider setup steps will be explained and your progress will be preserved."
              : "AdSyntra checks the advertising accounts already accessible to your connected providers. Review the results below before linking assets or preparing campaigns."}
          </p>
        </header>

        {error && (
          <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="mb-6 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
            {notice}
          </div>
        )}

        <section className="mb-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Selected providers</p>
            <p className="mt-2 text-3xl font-bold">{selectedProviders.length}</p>
            <p className="mt-1 text-xs text-slate-500">For this onboarding run</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Discovery status</p>
            <p className="mt-2 text-lg font-bold">{discoveryComplete ? "Checked" : "In progress"}</p>
            <p className="mt-1 text-xs text-slate-500">A zero-account result still counts as a completed check</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{isBeginnerJourney ? "Existing accounts selected" : "Selected ad accounts"}</p>
            <p className="mt-2 text-3xl font-bold">{readyProviders.length} / {selectedProviders.length}</p>
            <p className="mt-1 text-xs text-slate-500">{isBeginnerJourney ? "Not required when AdSyntra is checking first-time account setup" : "One selected account per chosen provider; selection does not mean provider-active"}</p>
          </div>
        </section>

        <section id="discovered-advertising-accounts" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Discovered advertising accounts</h2>
              <p className="mt-1 text-sm text-slate-500">{isBeginnerJourney ? "Existing accounts are reused where available. If none exist yet, AdSyntra checks whether the provider lets us create them." : "These are the accounts returned by the provider integrations currently connected to AdSyntra."}</p>
            </div>
            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={isLoading || Boolean(refreshingProvider)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Refresh inventory
            </button>
          </div>

          {selectedProviders.length === 0 ? (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              No advertising provider was selected for this onboarding run. Return to your business setup and choose Google Ads, Meta Ads, or both.
            </div>
          ) : (
            <div className="mt-5 space-y-5">
              {selectedProviders.map((provider) => {
                const details = PROVIDER_DETAILS[provider];
                const connection = snapshot?.providers[provider] ?? EMPTY_CONNECTION;
                const discovered = snapshot?.run.discoveredProviders?.includes(provider) === true;
                const hasSelectedAccount = Boolean(connection.selectedAccountId);

                return (
                  <section key={provider} className="rounded-xl border border-slate-200 p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-slate-900">{details.title}</h3>
                        <p className="mt-1 text-xs leading-5 text-slate-500">{details.subtitle}</p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${!connection.connected ? "bg-slate-100 text-slate-600" : connection.accounts.length > 0 ? "bg-emerald-100 text-emerald-700" : isBeginnerJourney ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-800"}`}>
                        {!connection.connected
                          ? "Not connected"
                          : connection.accounts.length > 0
                            ? `${connection.accounts.length} account${connection.accounts.length === 1 ? "" : "s"} found`
                            : discovered
                              ? isBeginnerJourney ? "Not created yet · Checked" : "Checked · No account found"
                              : "Connected · Not checked"}
                      </span>
                    </div>

                    {!connection.connected ? (
                      <div className="mt-4 rounded-lg bg-slate-50 p-3">
                        <p className="text-sm text-slate-600">
                          Connect {details.title} here. {isBeginnerJourney ? "An existing advertising account is not required for the beginner setup path." : "Then choose an accessible advertising account."}
                        </p>
                        <button
                          type="button"
                          onClick={() => void startProviderConnection(provider)}
                          disabled={connectingProvider !== null}
                          className="mt-3 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                        >
                          {connectingProvider === provider ? "Redirecting…" : `Connect ${details.title}`}
                        </button>
                      </div>
                    ) : connection.accounts.length === 0 ? (
                      <p className={`mt-4 rounded-lg p-3 text-sm leading-6 ${isBeginnerJourney ? "bg-sky-50 text-sky-800" : "bg-amber-50 text-amber-800"}`}>
                        {discovered
                          ? isBeginnerJourney
                            ? `No existing ${details.shortName} advertising account was found. That is expected for a first-time advertiser; the eligibility section below checks what AdSyntra can set up and whether the provider requires a first-time step.`
                            : `AdSyntra checked this ${details.shortName} connection but did not receive an advertising account. Review provider access, then run discovery again.`
                          : `The ${details.shortName} identity is connected. Run account discovery to check which advertising accounts it can access.`}
                      </p>
                    ) : (
                      <div className="mt-4 space-y-2">
                        {connection.accounts.map((account, index) => {
                          const id = getAccountId(account);
                          const name = getAccountName(account);
                          const accountDetails = getAccountDetails(account, provider);
                          const selected = id !== null && id === connection.selectedAccountId;

                          return (
                            <div key={id ?? `${provider}-account-${index}`} className={`rounded-lg border p-3 ${selected ? "border-blue-300 bg-blue-50/60" : "border-slate-200 bg-white"}`}>
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="break-words text-sm font-semibold text-slate-900">{name}</p>
                                  {id && <p className="mt-1 break-all text-xs text-slate-500">{id}</p>}
                                  {accountDetails.length > 0 && <p className="mt-2 text-xs leading-5 text-slate-500">{accountDetails.join(" · ")}</p>}
                                </div>
                                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${selected ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`}>
                                  {selected ? "Selected account" : "Not selected"}
                                </span>
                              </div>
                              {id && !selected && (
                                <button
                                  type="button"
                                  onClick={() => void selectProviderAccount(provider, id)}
                                  disabled={savingAccount !== null}
                                  className="mt-3 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                                >
                                  {savingAccount === `${provider}:${id}` ? "Saving…" : "Use this account"}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {connection.connected && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void refreshDiscovery(provider)}
                          disabled={refreshingProvider === provider}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {refreshingProvider === provider ? "Checking…" : `Refresh ${details.shortName} discovery`}
                        </button>
                        <button
                          type="button"
                          onClick={() => void startProviderConnection(provider)}
                          disabled={connectingProvider !== null}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                        >
                          {connectingProvider === provider ? "Redirecting…" : `Reconnect / switch ${details.shortName}`}
                        </button>
                      </div>
                    )}

                    {!isBeginnerJourney && connection.connected && connection.accounts.length > 0 && !hasSelectedAccount && (
                      <p className="mt-3 text-xs text-amber-700">Choose the account AdSyntra should use from Account Connections.</p>
                    )}
                  </section>
                );
              })}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <p className="max-w-2xl text-xs leading-5 text-slate-500">
              Connect providers, refresh discovery, and select existing accounts directly on this page. You do not need to visit a separate Provider Settings screen.
            </p>
            <span className="text-xs font-semibold text-blue-700">All provider connections are managed in Phase 3</span>
          </div>
        </section>

        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <h2 className="text-lg font-bold">Optional business assets</h2>
          <p className="mt-1 text-sm text-slate-500">
            Google Business Profile is intentionally deferred. AdSyntra's Google Cloud project still needs Business Profile API approval; you do not need to create a Business Profile just to use AdSyntra.
          </p>
          <div className="mt-5">
            <AssetStatusCard
              title="Google Business Profile"
              provider="Google"
              statusLabel="Deferred · API approval required"
              description="Optional for local-business workflows. Revisit this integration when the project is approved and a customer authorizes access to an existing profile."
            />
          </div>
        </section>

        {isBeginnerJourney ? (
          <ProviderAccountCreationEligibilityPanel enabled={selectedProviders.length > 0} runId={runId} />
        ) : (
          <>
            {selectedProviders.includes("google") && (
              <GoogleAdsAccessReadinessPanel enabled={true} />
            )}
            {selectedProviders.includes("meta") && (
              <MetaAssetReadinessPanel enabled={true} />
            )}
          </>
        )}

        {canFinishSetup && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <div>
              <p className="text-sm font-semibold text-emerald-900">Onboarding checks are complete</p>
              <p className="mt-1 text-xs leading-5 text-emerald-800">
                {isBeginnerJourney
                  ? "Your selected providers have completed discovery. Any first-time provider signup can be continued later from this workspace."
                  : "Your selected providers are connected, discovered and have an account selected."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => router.push("/dashboard")}
              className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Finish setup · Go to Dashboard
            </button>
          </div>
        )}

        <div className="mt-6 rounded-xl border border-blue-100 bg-blue-50 p-4">
          <p className="text-sm font-semibold text-blue-900">{isBeginnerJourney ? "No provider assets were created during this check" : "No provider assets were created or changed"}</p>
          <p className="mt-1 text-sm leading-6 text-blue-800">
            {isBeginnerJourney
              ? "The beginner path does not require an existing ad account to continue through eligibility. AdSyntra will ask for your explicit approval before any future Business Portfolio or Ad Account creation request; campaigns will never be published automatically."
              : "This screen only reads account data already returned by Google Ads and Meta Ads. A connected identity, a discovered account and an eligible asset are different states. AdSyntra will ask before any asset is created or linked."}
          </p>
          {!isBeginnerJourney && !accountSelectionComplete && selectedProviders.length > 0 && (
            <p className="mt-2 text-xs font-medium text-blue-900">
              Complete each selected provider connection and choose one active ad account before continuing with account-level management checks.
            </p>
          )}
        </div>
      </div>
    </main>
  );
}

function AssetStatusCard({
  title,
  provider,
  description,
  statusLabel = "Not checked",
}: {
  title: string;
  provider: string;
  description: string;
  statusLabel?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-600">{provider} · {statusLabel}</span>
      </div>
      <p className="mt-2 text-xs leading-5 text-slate-500">{description}</p>
    </div>
  );
}
