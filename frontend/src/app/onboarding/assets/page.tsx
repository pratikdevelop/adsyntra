"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MetaAssetReadinessPanel from "@/app/dashboard/onboarding/assets/MetaAssetReadinessPanel";
import GoogleAdsAccessReadinessPanel from "@/app/dashboard/onboarding/assets/GoogleAdsAccessReadinessPanel";
import ProviderAccountCreationEligibilityPanel from "@/app/dashboard/onboarding/assets/ProviderAccountCreationEligibilityPanel";
import { getClientApiBaseUrl } from "@/lib/api-base-url";

const API_BASE_URL = getClientApiBaseUrl();

type OnboardingProvider = "google" | "meta";
interface OnboardingRun {
  mode?: "beginner" | "existing_accounts";
  businessProfileId?: string | null;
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
  const [discoveryErrorProvider, setDiscoveryErrorProvider] = useState<OnboardingProvider | null>(null);
  const [connectingProvider, setConnectingProvider] = useState<OnboardingProvider | null>(null);
  const [savingAccount, setSavingAccount] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const autoDiscoveryAttempted = useRef(new Set<string>());

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("onboardingRunId") ?? "";
    if (!id) {
      setError("Your onboarding session is missing. Please return to Get Started and begin again.");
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
      fetch(API_BASE_URL + "/api/onboarding/runs/" + encodeURIComponent(runId), {
        method: "GET",
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
      }),
      fetch(API_BASE_URL + "/api/connections/me", {
        method: "GET",
        headers: { Authorization: "Bearer " + token },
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
      setError("Please sign in to continue your advertising setup.");
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setError("");

    void readInventory()
      .then((nextSnapshot) => {
        if (cancelled) return;
        if (
          nextSnapshot.run.status === "awaiting_business_profile" ||
          nextSnapshot.run.currentStep === "business_profile" ||
          !nextSnapshot.run.businessProfileId
        ) {
          router.replace(`/onboarding/beginner?onboardingRunId=${encodeURIComponent(runId)}`);
          return;
        }
        applyInventory(nextSnapshot);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Unable to load your provider setup.");
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [applyInventory, isLoaded, isSignedIn, readInventory, router, runId]);

  const selectedProviders = snapshot?.run.selectedProviders ?? [];
  const isBeginnerJourney = snapshot?.run.mode === "beginner";
  // Keep the journey predictable even when channel recommendations or
  // checkbox interactions saved providers in a different order.
  const providerSequence = useMemo(
    () => (["google", "meta"] as const).filter((provider) => selectedProviders.includes(provider)),
    [selectedProviders],
  );

  const startProviderConnection = async (provider: OnboardingProvider) => {
    try {
      setConnectingProvider(provider);
      setError("");
      setNotice("");
      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");

      const authUrl = new URL(API_BASE_URL + "/api/auth/" + provider);
      authUrl.searchParams.set("onboardingRunId", runId);

      const response = await fetch(authUrl.toString(), {
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({})) as { authUrl?: string; message?: string };
      if (!response.ok || !payload.authUrl) {
        throw new Error(payload.message || "Unable to start " + PROVIDER_DETAILS[provider].title + " connection.");
      }
      window.location.assign(payload.authUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to start provider connection.");
      setConnectingProvider(null);
    }
  };

  const selectProviderAccount = async (provider: OnboardingProvider, accountId: string) => {
    const key = provider + ":" + accountId;
    try {
      setSavingAccount(key);
      setError("");
      setNotice("");
      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");

      const response = await fetch(API_BASE_URL + "/api/connections/" + provider + "Ads/select-account", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ accountId }),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message || "Unable to select this advertising account.");

      const nextSnapshot = await readInventory();
      applyInventory(nextSnapshot);
      setNotice(PROVIDER_DETAILS[provider].title + " account selected and saved. Your next platform step is now available.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to select the advertising account.");
    } finally {
      setSavingAccount(null);
    }
  };

  const refreshDiscovery = useCallback(async (provider: OnboardingProvider) => {
    if (!runId) return;
    setRefreshingProvider(provider);
    setDiscoveryErrorProvider(null);
    setError("");
    setNotice("");

    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");

      const endpoint = provider === "google"
        ? "/api/auth/google/accounts"
        : "/api/auth/meta/accounts";
      const response = await fetch(
        API_BASE_URL + endpoint + "?onboardingRunId=" + encodeURIComponent(runId),
        {
          method: "GET",
          headers: { Authorization: "Bearer " + token },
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
        throw new Error(data.message || PROVIDER_DETAILS[provider].title + " discovery failed (HTTP " + response.status + ").");
      }

      const nextSnapshot = await readInventory();
      applyInventory(nextSnapshot);
      const count = data.accountCount ?? data.accounts?.length ?? nextSnapshot.providers[provider].accounts.length;

      if (provider === "google" && data.status === "no_accounts") {
        setNotice("Google Ads discovery completed, but no advertiser account is accessible to this identity yet. Follow the Google Ads first-time setup guide below, then return here to discover and select the account.");
      } else if (data.status === "no_accounts") {
        setNotice(PROVIDER_DETAILS[provider].title + " is connected, but no advertising account was returned. Review the provider setup and access guidance below before continuing.");
      } else {
        setNotice(
          data.message ||
          PROVIDER_DETAILS[provider].title + " discovery is complete. " + count + " advertising account" + (count === 1 ? "" : "s") + " found. Select the account AdSyntra should use to unlock the next step.",
        );
      }
    } catch (cause) {
      setDiscoveryErrorProvider(provider);
      setError(cause instanceof Error ? cause.message : PROVIDER_DETAILS[provider].title + " discovery failed.");
    } finally {
      setRefreshingProvider(null);
    }
  }, [applyInventory, getToken, isBeginnerJourney, readInventory, runId]);

  const refreshInventorySnapshot = useCallback(async () => {
    const nextSnapshot = await readInventory();
    applyInventory(nextSnapshot);
    setDiscoveryErrorProvider(null);
    setError("");
  }, [applyInventory, readInventory]);

  const isProviderComplete = useCallback((provider: OnboardingProvider) => {
    const connection = snapshot?.providers[provider];
    const discovered = snapshot?.run.discoveredProviders?.includes(provider) === true;
    const selectedAccountIsDiscovered = Boolean(
      connection?.selectedAccountId &&
      connection.accounts.some((account) => getAccountId(account) === connection.selectedAccountId),
    );
    return Boolean(
      connection?.connected &&
      discovered &&
      selectedAccountIsDiscovered,
    );
  }, [snapshot]);

  const completedProviders = useMemo(
    () => providerSequence.filter((provider) => isProviderComplete(provider)),
    [isProviderComplete, providerSequence],
  );

  const activeProvider = useMemo(
    () => providerSequence.find((provider) => !isProviderComplete(provider)) ?? null,
    [isProviderComplete, providerSequence],
  );

  const activeProviderIndex = activeProvider
    ? providerSequence.indexOf(activeProvider)
    : providerSequence.length;

  const canFinishSetup = providerSequence.length > 0 && activeProvider === null;
  const [savingProviderChoices, setSavingProviderChoices] = useState(false);
  const [finishingSetup, setFinishingSetup] = useState(false);

  const updateBeginnerProviderChoices = async (providers: OnboardingProvider[]) => {
    try {
      setSavingProviderChoices(true);
      setError("");
      setNotice("");
      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");
      const response = await fetch(API_BASE_URL + "/api/onboarding/runs/" + encodeURIComponent(runId) + "/advance-to-connections", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ selectedProviders: providers }),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message || "Unable to save your platform choices.");
      const nextSnapshot = await readInventory();
      applyInventory(nextSnapshot);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save your platform choices.");
    } finally {
      setSavingProviderChoices(false);
    }
  };

  const completeBeginnerSetup = async () => {
    try {
      setFinishingSetup(true);
      setError("");
      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");
      const response = await fetch(API_BASE_URL + "/api/onboarding/runs/" + encodeURIComponent(runId) + "/complete", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message || "Unable to complete onboarding.");
      router.push("/dashboard");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to complete onboarding.");
    } finally {
      setFinishingSetup(false);
    }
  };

  const continueToDashboard = async () => {
    if (isBeginnerJourney) {
      router.push(`/onboarding/ai-campaign?onboardingRunId=${encodeURIComponent(runId)}&afterConnections=1`);
      return;
    }

    try {
      setFinishingSetup(true);
      setError("");
      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");
      const response = await fetch(API_BASE_URL + "/api/onboarding/runs/" + encodeURIComponent(runId) + "/complete", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message || "Unable to complete onboarding.");
      router.push("/dashboard");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to complete onboarding.");
    } finally {
      setFinishingSetup(false);
    }
  };

  // After the OAuth provider redirects back, automatically run discovery for
  // the current step. A failed attempt is not looped; the user can retry below.
  const activeConnection = activeProvider ? snapshot?.providers[activeProvider] : undefined;
  const activeDiscoveryComplete = activeProvider
    ? snapshot?.run.discoveredProviders?.includes(activeProvider) === true
    : false;

  useEffect(() => {
    if (!runId || !activeProvider || activeConnection?.connected !== true || activeDiscoveryComplete) return;
    const attemptKey = runId + ":" + activeProvider;
    if (autoDiscoveryAttempted.current.has(attemptKey)) return;
    autoDiscoveryAttempted.current.add(attemptKey);
    void refreshDiscovery(activeProvider);
  }, [activeConnection?.connected, activeDiscoveryComplete, activeProvider, refreshDiscovery, runId]);

  const refreshAll = async () => {
    try {
      setIsLoading(true);
      setError("");
      const nextSnapshot = await readInventory();
      applyInventory(nextSnapshot);
      setNotice("Your saved provider connections and account selections have been refreshed.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to refresh your setup progress.");
    } finally {
      setIsLoading(false);
    }
  };

  if (!isLoaded || isLoading) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center px-6">
        <div className="text-center">
          <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600" />
          <p className="text-sm font-medium text-slate-700">Preparing your provider setup…</p>
          <p className="mt-1 text-xs text-slate-500">Loading your saved connections and onboarding progress.</p>
        </div>
      </main>
    );
  }

  if (!isSignedIn) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center px-6">
        <p role="alert" className="text-sm text-slate-600">Please sign in to continue your advertising setup.</p>
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100vh-5rem)] bg-slate-50 px-4 py-8 text-slate-900 sm:px-6 lg:py-12">
      <div className="mx-auto max-w-5xl">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/onboarding/beginner?onboardingRunId=${encodeURIComponent(runId)}`}
            className="text-sm font-medium text-slate-500 hover:text-slate-900"
          >
            ← Back to Business Details
          </Link>
          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={isLoading || refreshingProvider !== null}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700 disabled:opacity-50"
          >
            Refresh setup status
          </button>
        </div>

        <header className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-600">{isBeginnerJourney ? "Step 2 of 3 · Connectivity" : "Step 2 of 2 · Connectivity"}</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
            {isBeginnerJourney ? "Let’s connect your advertising platforms" : "Connect your advertising accounts"}
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">
            {isBeginnerJourney
              ? "We’ll guide you through one platform at a time. When both are selected, Google Ads comes first and Meta Ads follows. If no Google Ads account exists, we’ll show you how to set one up before checking access again. Your progress is saved as you go."
              : "We’ll process Google Ads first and Meta Ads next whenever both are selected. For each platform, connect the identity, discover accessible accounts, and select the account you want to manage before moving on."}
          </p>
        </header>

        {error && (
          <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-800">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="mb-5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm leading-6 text-blue-800">
            {notice}
          </div>
        )}

        {isBeginnerJourney && providerSequence.length === 0 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <p className="text-xs font-bold uppercase tracking-wide text-blue-700">Choose when you are ready</p>
            <h2 className="mt-1 text-lg font-bold text-slate-950">Which advertising account would you like to connect now?</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Your business details and platform choices are saved on this onboarding run. Choose one platform, both, or skip account connections for now. You can connect accounts later from Provider Settings.
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => void updateBeginnerProviderChoices(["google"])} disabled={savingProviderChoices} className="rounded-xl border border-slate-200 p-4 text-left hover:border-blue-300 hover:bg-blue-50 disabled:opacity-50">
                <span className="block text-sm font-bold text-slate-900">Connect Google Ads</span>
                <span className="mt-1 block text-xs leading-5 text-slate-500">Connect a Google identity, discover accounts and select one.</span>
              </button>
              <button type="button" onClick={() => void updateBeginnerProviderChoices(["meta"])} disabled={savingProviderChoices} className="rounded-xl border border-slate-200 p-4 text-left hover:border-blue-300 hover:bg-blue-50 disabled:opacity-50">
                <span className="block text-sm font-bold text-slate-900">Connect Meta Ads</span>
                <span className="mt-1 block text-xs leading-5 text-slate-500">Connect Meta, discover ad accounts and select one.</span>
              </button>
              <button type="button" onClick={() => void updateBeginnerProviderChoices(["google", "meta"])} disabled={savingProviderChoices} className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 text-left hover:bg-blue-100 disabled:opacity-50 sm:col-span-2">
                <span className="block text-sm font-bold text-blue-950">Connect both platforms</span>
                <span className="mt-1 block text-xs leading-5 text-blue-800">Complete Google Ads first, then Meta Ads.</span>
              </button>
            </div>
            <button type="button" onClick={() => void completeBeginnerSetup()} disabled={finishingSetup || savingProviderChoices} className="mt-5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              {finishingSetup ? "Finishing onboarding…" : "Skip connections for now"}
            </button>
          </section>
        ) : providerSequence.length === 0 ? (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-900">
            No advertising platform is selected for this setup. Return to the previous step and select the accounts you already use.
          </section>
        ) : (
          <>
            <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Your setup progress</p>
                  <p className="mt-1 text-lg font-bold text-slate-950">
                    {completedProviders.length} of {providerSequence.length} platforms ready
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    A platform is complete when its connection is active, discovery succeeds, and an advertising account is selected.
                  </p>
                </div>
                <span className={"rounded-full px-3 py-1.5 text-xs font-semibold " + (canFinishSetup ? "bg-emerald-100 text-emerald-800" : "bg-blue-50 text-blue-800")}>
                  {canFinishSetup ? "All provider steps complete" : "Step " + (activeProviderIndex + 1) + " of " + providerSequence.length}
                </span>
              </div>
              <div className="mt-4 flex gap-2" aria-label="Provider setup progress">
                {providerSequence.map((provider) => (
                  <div
                    key={provider}
                    title={PROVIDER_DETAILS[provider].title}
                    className={"h-2 flex-1 rounded-full " + (isProviderComplete(provider) ? "bg-emerald-500" : provider === activeProvider ? "bg-blue-200" : "bg-slate-200")}
                  />
                ))}
              </div>
            </section>

            <div className="space-y-4">
              {providerSequence.map((provider, index) => {
                const details = PROVIDER_DETAILS[provider];
                const connection = snapshot?.providers[provider] ?? EMPTY_CONNECTION;
                const discovered = snapshot?.run.discoveredProviders?.includes(provider) === true;
                const complete = isProviderComplete(provider);
                const current = provider === activeProvider;
                const selectedAccount = connection.accounts.find(
                  (account) => getAccountId(account) === connection.selectedAccountId,
                );

                return (
                  <article
                    key={provider}
                    className={"overflow-hidden rounded-2xl border bg-white shadow-sm " + (current ? "border-blue-200 ring-1 ring-blue-100" : complete ? "border-emerald-200" : "border-slate-200")}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={"flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold " + (complete ? "bg-emerald-100 text-emerald-800" : current ? "bg-blue-100 text-blue-800" : "bg-slate-100 text-slate-500")}>
                          {complete ? "✓" : index + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Platform {index + 1} of {providerSequence.length}</p>
                          <h2 className="mt-0.5 text-base font-bold text-slate-950">{details.title}</h2>
                        </div>
                      </div>
                      <span className={"rounded-full px-3 py-1 text-[11px] font-semibold " + (complete ? "bg-emerald-100 text-emerald-800" : current ? "bg-blue-50 text-blue-800" : "bg-slate-100 text-slate-500")}>
                        {complete ? "Complete" : current ? connection.connected ? refreshingProvider === provider ? "Connection active · Checking" : discovered ? "Setup in progress" : "Connection active · Check needed" : "Current step" : "Next step"}
                      </span>
                    </div>

                    {complete ? (
                      <div className="border-t border-emerald-100 bg-emerald-50/50 px-5 py-4 sm:px-6">
                        <p className="text-sm font-semibold text-emerald-900">{details.title} is connected and ready.</p>
                        <p className="mt-1 text-xs leading-5 text-emerald-800">
                          Selected account: {getAccountName(selectedAccount)}. AdSyntra has verified discovery and saved this account for your workspace.
                        </p>
                        {!isBeginnerJourney && provider === "google" && (
                          <div className="mt-4">
                            <GoogleAdsAccessReadinessPanel enabled={true} />
                          </div>
                        )}
                        {!isBeginnerJourney && provider === "meta" && (
                          <div className="mt-4">
                            <MetaAssetReadinessPanel enabled={true} />
                          </div>
                        )}
                      </div>
                    ) : current ? (
                      <div className="border-t border-slate-100 px-5 py-5 sm:px-6">
                        <p className="text-sm leading-6 text-slate-600">
                          {isBeginnerJourney
                            ? "Complete " + details.title + " first. AdSyntra will then show the right setup guide for this platform before moving to the next one."
                            : "Connect " + details.title + ", check the accounts available to this identity, and select the account you want to manage."}
                        </p>

                        {!connection.connected ? (
                          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                            <p className="text-sm font-semibold text-slate-900">Step 1 · Connect {details.title}</p>
                            <p className="mt-1 text-xs leading-5 text-slate-600">
                              Sign in with the {provider === "google" ? "Google" : "Facebook"} identity that owns or manages the advertising account. AdSyntra will request only the access needed to read your assets and manage ads through the permissions you grant.
                            </p>
                            <button
                              type="button"
                              onClick={() => void startProviderConnection(provider)}
                              disabled={connectingProvider !== null}
                              className="mt-4 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {connectingProvider === provider ? "Opening secure connection…" : "Connect " + details.title}
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                              <p className="text-sm font-semibold text-emerald-900">Step 1 complete · {details.title} identity connected</p>
                              <p className="mt-1 text-xs leading-5 text-emerald-800">
                                {discoveryErrorProvider === provider
                                  ? "Your Google identity authorization is saved, but Google Ads did not confirm account access. This is an authentication failure, not proof that an advertiser account is missing. Use the guide below to reconnect and verify access."
                                  : refreshingProvider === provider
                                    ? "Your provider authorization is saved. AdSyntra is checking which advertising accounts this identity can access."
                                    : "Your provider authorization is saved. Account discovery is the next step; the setup guide remains available if the check needs attention."}
                              </p>
                            </div>

                            {!discovered ? (
                              <div className="mt-4 rounded-xl border border-slate-200 p-4">
                                <p className="text-sm font-semibold text-slate-900">Step 2 · Check accessible advertising accounts</p>
                                {refreshingProvider === provider ? (
                                  <div className="mt-3 flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-2.5 text-xs font-medium text-blue-800" role="status">
                                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-200 border-t-blue-700" />
                                    AdSyntra is checking accessible {details.title} accounts. You do not need to click anything.
                                  </div>
                                ) : (
                                  <>
                                    <p className="mt-1 text-xs leading-5 text-slate-600">
                                      {discoveryErrorProvider === provider
                                        ? provider === "google"
                                          ? "Account discovery did not complete. Use the Google Ads access guide below to reconnect or investigate the authentication issue, then retry Step 3 there."
                                          : "The automatic account check did not complete. Review the error message above, then retry the discovery check."
                                        : "AdSyntra starts this check automatically after you return from the provider. The manual retry option appears only if that check fails."}
                                    </p>
                                    {discoveryErrorProvider === provider && provider === "meta" && (
                                      <button
                                        type="button"
                                        onClick={() => void refreshDiscovery(provider)}
                                        disabled={refreshingProvider !== null}
                                        className="mt-3 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700 disabled:opacity-50"
                                      >
                                        Retry {details.shortName} account check
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            ) : connection.accounts.length === 0 ? (
                              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
                                <p className="text-sm font-semibold text-amber-950">
                                  {provider === "google"
                                    ? "Step 2 · Create or finish your Google Ads account"
                                    : "Step 2 · Complete your Meta business setup"}
                                </p>
                                <p className="mt-1 text-xs leading-5 text-amber-900">
                                  {provider === "google"
                                    ? "Your Google identity is connected, and AdSyntra has confirmed that no Google Ads advertiser account is available yet. Follow the Google Ads setup checklist below using this same Google identity. The next selected platform stays locked until Google discovery succeeds and you select an account."
                                    : "Your Meta identity is connected, but no advertising account is available yet. Follow the Meta setup checklist below to make the required business assets and Ad Account available. AdSyntra will verify the result before moving to the next platform."}
                                </p>
                                <p className="mt-2 text-xs font-medium text-amber-950">
                                  {provider === "google"
                                    ? "Next: complete the provider-hosted signup, then use Step 3 in the guide below to check Google Ads access again."
                                    : "Next: complete the Meta steps in the guide below, then recheck Meta asset discovery."}
                                </p>
                              </div>
                            ) : (
                              <div className="mt-4 rounded-xl border border-slate-200 p-4">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div>
                                    <p className="text-sm font-semibold text-slate-900">{isBeginnerJourney ? "Step 3 · Select your advertising account" : "Step 2 · Select your advertising account"}</p>
                                    <p className="mt-1 text-xs leading-5 text-slate-600">
                                      AdSyntra found {connection.accounts.length} account{connection.accounts.length === 1 ? "" : "s"} you can access. Choose the account you want to manage. Once saved, the next platform will unlock.
                                    </p>
                                  </div>
                                  <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-semibold text-emerald-800">
                                    {connection.accounts.length} found
                                  </span>
                                </div>
                                <div className="mt-3 space-y-2">
                                  {connection.accounts.map((account, accountIndex) => {
                                    const id = getAccountId(account);
                                    const name = getAccountName(account);
                                    const detailsText = getAccountDetails(account, provider);
                                    const selected = id !== null && id === connection.selectedAccountId;
                                    return (
                                      <div
                                        key={id ?? provider + "-account-" + accountIndex}
                                        className={"rounded-lg border p-3 " + (selected ? "border-blue-300 bg-blue-50/60" : "border-slate-200 bg-white")}
                                      >
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                          <div className="min-w-0">
                                            <p className="break-words text-sm font-semibold text-slate-900">{name}</p>
                                            {id && <p className="mt-1 break-all text-xs text-slate-500">{id}</p>}
                                            {detailsText.length > 0 && (
                                              <p className="mt-1.5 text-xs leading-5 text-slate-500">{detailsText.join(" · ")}</p>
                                            )}
                                          </div>
                                          <span className={"rounded-full px-2.5 py-1 text-[10px] font-semibold " + (selected ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600")}>
                                            {selected ? "Selected" : "Available"}
                                          </span>
                                        </div>
                                        {id && !selected && (
                                          <button
                                            type="button"
                                            onClick={() => void selectProviderAccount(provider, id)}
                                            disabled={savingAccount !== null}
                                            className="mt-3 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                                          >
                                            {savingAccount === provider + ":" + id ? "Saving selection…" : "Use this account"}
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                                {!connection.selectedAccountId && (
                                  <p className="mt-3 text-xs font-medium text-amber-800">
                                    Choose an account above to complete this platform and continue to the next one.
                                  </p>
                                )}
                              </div>
                            )}

                            {connection.accounts.length > 0 && (
                              <div className="mt-4 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => void refreshDiscovery(provider)}
                                  disabled={refreshingProvider !== null}
                                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-700 disabled:opacity-50"
                                >
                                  {refreshingProvider === provider ? "Refreshing…" : "Refresh " + details.shortName + " discovery"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void startProviderConnection(provider)}
                                  disabled={connectingProvider !== null}
                                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                                >
                                  {connectingProvider === provider ? "Redirecting…" : "Reconnect " + details.shortName}
                                </button>
                              </div>
                            )}

                            {(
                              (provider === "google" && connection.connected && (!discovered || connection.accounts.length === 0)) ||
                              (provider === "meta" && discovered && connection.accounts.length === 0)
                            ) && (
                              <ProviderAccountCreationEligibilityPanel
                                key={provider}
                                enabled={true}
                                runId={runId}
                                activeProvider={provider}
                                onboardingMode={snapshot.run.mode === "beginner" ? "beginner" : "existing_accounts"}
                                accountCount={connection.accounts.length}
                                discoveryCompleted={discovered}
                                onProviderProgressUpdated={refreshInventorySnapshot}
                                onReconnectProvider={provider === "google" ? () => void startProviderConnection("google") : undefined}
                              />
                            )}
                          </>
                        )}
                      </div>
                    ) : (
                      <div className="border-t border-slate-100 bg-slate-50 px-5 py-4 sm:px-6">
                        <p className="text-sm font-semibold text-slate-700">
                          This step unlocks after {PROVIDER_DETAILS[providerSequence[index - 1]]?.title ?? "the previous platform"} is ready.
                        </p>
                        <p className="mt-1 text-xs leading-5 text-slate-500">
                          Complete the current platform connection, account discovery and account selection. Then this {details.title} step will open automatically.
                        </p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </>
        )}

        {canFinishSetup && (
          <section className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">Setup complete</p>
                <h2 className="mt-1 text-lg font-bold text-emerald-950">{isBeginnerJourney ? "Your advertising accounts are connected" : "Your advertising workspace is ready"}</h2>
                <p className="mt-1 max-w-2xl text-sm leading-6 text-emerald-900">
                  {completedProviders.map((provider) => PROVIDER_DETAILS[provider].title).join(" and ")} {completedProviders.length === 1 ? "is" : "are"} connected, verified and selected. {isBeginnerJourney ? "Review the account-specific AI campaign draft next. Remaining Page, Pixel, Form, location and audience resources still require authenticated lookups." : "You can now continue to your AdSyntra dashboard."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void continueToDashboard()}
                disabled={finishingSetup}
                className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {finishingSetup ? "Opening…" : isBeginnerJourney ? "Review campaign configuration" : "Continue to Dashboard"}
              </button>
            </div>
          </section>
        )}

        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm font-semibold text-slate-900">Your accounts and billing stay under your control</p>
          <p className="mt-1 text-xs leading-5 text-slate-600">
            AdSyntra verifies provider access and saves the advertising account you select. Any required account creation, identity checks or payment details are completed with Google or Meta. AdSyntra does not publish a campaign or start advertising during onboarding.
          </p>
        </section>

        {isBeginnerJourney && providerSequence.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs leading-5 text-slate-600">Your business details and completed connection steps are saved as you go. Nothing is published or changed on your advertising accounts.</p>
            <button type="button" onClick={() => void completeBeginnerSetup()} disabled={finishingSetup || savingProviderChoices} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              {finishingSetup ? "Finishing…" : "Skip remaining connections"}
            </button>
          </div>
        )}

        {canFinishSetup && (
          <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-bold text-slate-900">Optional business assets</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Google Business Profile is optional and is not required to complete advertising account setup. We can revisit it later when the required API access is available.
            </p>
            <div className="mt-4">
              <AssetStatusCard
                title="Google Business Profile"
                provider="Google"
                statusLabel="Optional · Deferred"
                description="Used for selected local-business workflows. It does not block your advertising workspace."
              />
            </div>
          </section>
        )}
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
