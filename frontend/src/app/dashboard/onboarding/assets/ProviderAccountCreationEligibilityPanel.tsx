"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";

type Provider = "google" | "meta";
type ActionOwner = "you" | "adsyntra" | "provider";

interface EligibilityAction {
  id: string;
  title: string;
  description: string;
  owner: ActionOwner;
  blocking: boolean;
  url?: string;
}

interface ProviderEligibility {
  provider: Provider;
  status: string;
  title: string;
  summary: string;
  actions: EligibilityAction[];
  facts: string[];
  readOnly: true;
  noAssetsCreated: true;
}

interface EligibilityResponse {
  success: true;
  checkedAt: string;
  providers: Partial<Record<Provider, ProviderEligibility>>;
  readOnly: true;
  noAssetsCreated: true;
  message: string;
}

const STATUS_LABELS: Record<string, string> = {
  not_connected: "Connection needed",
  discovery_required: "Discovery needed",
  existing_account_available: "Existing account found",
  ready_for_confirmation: "Ready for your review",
  conditional: "Prerequisites found",
  manual_setup_required: "Provider step required",
  permission_required: "Permission required",
  platform_configuration_required: "AdSyntra setup required",
  not_eligible: "Not eligible",
  unable_to_verify: "Unable to verify",
};

function statusStyle(status: string): string {
  if (status === "existing_account_available" || status === "ready_for_confirmation") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (status === "conditional" || status === "manual_setup_required" || status === "discovery_required") {
    return "border-amber-200 bg-amber-50 text-amber-900";
  }
  if (status === "permission_required" || status === "not_eligible") {
    return "border-rose-200 bg-rose-50 text-rose-800";
  }
  return "border-slate-200 bg-slate-100 text-slate-700";
}

export default function ProviderAccountCreationEligibilityPanel({
  enabled,
  runId,
}: {
  enabled: boolean;
  runId: string;
}) {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [result, setResult] = useState<EligibilityResponse | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [lastChecked, setLastChecked] = useState("");
  const [googleManualSetupLaunched, setGoogleManualSetupLaunched] = useState(false);

  const load = useCallback(async () => {
    if (!enabled || !isSignedIn || !runId) return;
    setIsLoading(true);
    setError("");

    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");
      const response = await fetch(
        `${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}/creation-eligibility`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        },
      );
      const payload = await response.json().catch(() => ({})) as Partial<EligibilityResponse> & { message?: string };
      if (!response.ok || payload.success !== true) {
        throw new Error(payload.message || `Eligibility check failed (HTTP ${response.status}).`);
      }
      setResult(payload as EligibilityResponse);
      setLastChecked(new Date(payload.checkedAt || Date.now()).toLocaleString());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Provider eligibility could not be checked.");
      setResult(null);
    } finally {
      setIsLoading(false);
    }
  }, [enabled, getToken, isSignedIn, runId]);

  useEffect(() => {
    if (enabled && isLoaded && isSignedIn && runId) void load();
  }, [enabled, isLoaded, isSignedIn, runId, load]);

  const refreshGoogleDiscovery = useCallback(async () => {
    if (!runId) return;

    setIsLoading(true);
    setError("");
    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");
      const response = await fetch(
        API_BASE_URL + "/api/auth/google/accounts?onboardingRunId=" + encodeURIComponent(runId),
        {
          method: "GET",
          headers: { Authorization: "Bearer " + token },
          cache: "no-store",
        },
      );
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) {
        throw new Error(payload.message || "Google Ads discovery failed (HTTP " + response.status + ").");
      }

      // Re-read eligibility after discovery. The provider response, not a
      // client-side checkbox, determines whether the account setup is complete.
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Google Ads discovery failed.");
    } finally {
      setIsLoading(false);
    }
  }, [getToken, load, runId]);

  useEffect(() => {
    if (!googleManualSetupLaunched) return;

    const refreshWhenUserReturns = () => {
      if (document.visibilityState !== "visible") return;
      setGoogleManualSetupLaunched(false);
      void refreshGoogleDiscovery();
    };

    window.addEventListener("focus", refreshWhenUserReturns);
    return () => window.removeEventListener("focus", refreshWhenUserReturns);
  }, [googleManualSetupLaunched, refreshGoogleDiscovery]);

  const runAction = async (action: EligibilityAction) => {
    if (
      action.id === "discover-google" ||
      action.id === "google-first-account" ||
      action.id === "google-first-account-manual"
    ) {
      await refreshGoogleDiscovery();
      return;
    }

    await load();
  };

  if (!enabled || !isLoaded || !isSignedIn) return null;

  const providerSettingsHref = `/dashboard/provider?onboardingRunId=${encodeURIComponent(runId)}`;

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-600">Beginner setup · Account creation eligibility</p>
          <h2 className="mt-1 text-lg font-bold text-slate-950">What can AdSyntra set up for you?</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">
            AdSyntra checks your connected identity, existing assets, permissions and provider rules. An empty account list is normal for a new advertiser; it does not mean onboarding has failed.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={isLoading}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading ? "Checking…" : "Recheck eligibility"}
        </button>
      </div>

      {lastChecked && <p className="mt-3 text-[11px] text-slate-500">Last checked: {lastChecked}</p>}
      {error && (
        <div role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {error}
        </div>
      )}
      {isLoading && !result && !error && (
        <p className="mt-4 text-sm text-slate-500">Checking provider setup requirements…</p>
      )}

      {result && (
        <>
          <div className="mt-5 grid gap-4">
            {(["google", "meta"] as const).map((provider) => {
              const item = result.providers[provider];
              if (!item) return null;
              const googleFirstAccountAction = provider === "google"
                ? item.actions.find((action) =>
                    action.id === "google-first-account" ||
                    action.id === "google-first-account-manual",
                  )
                : undefined;
              const googleConnected = provider === "google" && item.status !== "not_connected";
              const googleDiscoveryComplete = googleConnected && item.status !== "discovery_required";
              const googleAccountFound = provider === "google" && item.status === "existing_account_available";
              const googleProgressCount = Number(googleConnected) +
                Number(googleDiscoveryComplete) +
                Number(googleAccountFound);
              const googleSteps = [
                {
                  title: "Connect your Google identity",
                  complete: googleConnected,
                  detail: googleConnected
                    ? "Your Google identity is connected to AdSyntra."
                    : "Connect the Google identity that owns or manages your advertising.",
                },
                {
                  title: "Check accessible advertising accounts",
                  complete: googleDiscoveryComplete,
                  detail: googleDiscoveryComplete
                    ? "AdSyntra has completed account discovery for this onboarding run."
                    : "AdSyntra will look for advertiser accounts you can already use.",
                },
                {
                  title: "Make an advertiser account available",
                  complete: googleAccountFound,
                  detail: googleAccountFound
                    ? "An active Google Ads advertiser account was found. Review and select it under Account Connections."
                    : googleFirstAccountAction
                      ? "Google requires a provider-side first-time setup step. Use the same Google identity, then return here to refresh discovery."
                      : googleDiscoveryComplete
                        ? item.status === "ready_for_confirmation"
                          ? "The Manager Account check passed. Review the account details before any separate creation approval."
                          : item.summary
                        : "After discovery, AdSyntra will tell you whether to reuse an existing account or complete a provider-side step.",
                },
              ];
              return (
                <article key={provider} className="rounded-xl border border-slate-200 p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{provider === "google" ? "Google Ads" : "Meta Ads"}</p>
                      <h3 className="mt-1 text-base font-bold text-slate-950">{item.title}</h3>
                    </div>
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${statusStyle(item.status)}`}>
                      {STATUS_LABELS[item.status] ?? item.status.replaceAll("_", " ")}
                    </span>
                  </div>
                  <p className="mt-3 text-sm leading-6 text-slate-700">{item.summary}</p>

                  {provider === "google" && (
                    <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wide text-blue-800">Beginner setup guide</p>
                          <h4 className="mt-1 text-sm font-bold text-slate-950">Your Google Ads setup progress</h4>
                        </div>
                        <span className="text-xs font-semibold text-blue-800">
                          {googleProgressCount} of 3 steps confirmed
                        </span>
                      </div>
                      <div
                        className="mt-3 h-2 overflow-hidden rounded-full bg-blue-100"
                        role="progressbar"
                        aria-label="Google Ads setup progress"
                        aria-valuemin={0}
                        aria-valuemax={3}
                        aria-valuenow={googleProgressCount}
                      >
                        <div
                          className="h-full rounded-full bg-blue-600 transition-all"
                          style={{ width: `${(googleProgressCount / 3) * 100}%` }}
                        />
                      </div>
                      <ol className="mt-4 space-y-3">
                        {googleSteps.map((step, index) => (
                          <li key={step.title} className="flex items-start gap-3">
                            <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${step.complete ? "bg-emerald-100 text-emerald-800" : "bg-white text-slate-500 ring-1 ring-slate-200"}`}>
                              {step.complete ? "✓" : index + 1}
                            </span>
                            <div>
                              <p className="text-xs font-semibold text-slate-900">{step.title}</p>
                              <p className="mt-0.5 text-xs leading-5 text-slate-600">{step.detail}</p>
                            </div>
                          </li>
                        ))}
                      </ol>
                      {googleFirstAccountAction && !googleAccountFound && (
                        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                          Keep this onboarding run open while you complete Google's step. AdSyntra keeps your saved business profile and session; when you return to this tab it will check Google Ads again.
                        </p>
                      )}
                      <p className="mt-3 text-[11px] leading-5 text-slate-500">
                        Progress advances only when AdSyntra confirms the connection or discovery result. Opening Google Ads or clicking refresh does not mark an account as created.
                      </p>
                    </div>
                  )}

                  {item.facts.length > 0 && (
                    <ul className="mt-3 space-y-1 text-xs leading-5 text-slate-600">
                      {item.facts.map((fact, index) => <li key={index}>• {fact}</li>)}
                    </ul>
                  )}

                  {item.actions.length > 0 && (
                    <div className="mt-4 space-y-3">
                      {item.actions.map((action) => (
                        <div key={action.id} className="rounded-lg bg-slate-50 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-900">{action.title}</p>
                            <span className="rounded-full bg-white px-2 py-1 text-[10px] font-medium text-slate-500">
                              {action.owner === "you" ? "Your step" : action.owner === "adsyntra" ? "AdSyntra team" : "Provider check"}
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-5 text-slate-600">{action.description}</p>
                          {action.url ? (
                            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                              <a
                                href={action.url}
                                target="_blank"
                                rel="noreferrer"
                                onClick={() => {
                                  if (provider === "google" && googleFirstAccountAction?.id === action.id) {
                                    setGoogleManualSetupLaunched(true);
                                  }
                                }}
                                className="inline-flex text-xs font-semibold text-blue-700 underline underline-offset-2"
                              >
                                {provider === "google" && googleFirstAccountAction?.id === action.id
                                  ? "Open Google Ads setup in a new tab"
                                  : action.id === "google-api-access-upgrade"
                                    ? "Review Google Ads API access requirements"
                                    : "Open provider page"}
                              </a>
                              {provider === "google" && googleFirstAccountAction?.id === action.id && (
                                <button
                                  type="button"
                                  onClick={() => void runAction(action)}
                                  disabled={isLoading}
                                  className="text-xs font-semibold text-blue-800 underline underline-offset-2 disabled:opacity-50"
                                >
                                  {isLoading ? "Checking…" : "I’ve finished setup — check Google Ads again"}
                                </button>
                              )}
                            </div>
                          ) : action.id === "connect-google" || action.id === "connect-meta" || action.id === "select-google-existing" || action.id === "select-meta-existing" ? (
                            <Link href={providerSettingsHref} className="mt-2 inline-flex text-xs font-semibold text-blue-700 underline underline-offset-2">
                              Open account connections
                            </Link>
                          ) : action.id === "discover-google" ? (
                            <button type="button" onClick={() => void runAction(action)} disabled={isLoading} className="mt-2 text-xs font-semibold text-blue-700 underline underline-offset-2 disabled:opacity-50">
                              Run Google discovery
                            </button>
                          ) : (
                            <button type="button" onClick={() => void runAction(action)} disabled={isLoading} className="mt-2 text-xs font-semibold text-blue-700 underline underline-offset-2 disabled:opacity-50">
                              Refresh check
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>


        </>
      )}
    </section>
  );
}
