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

  const runAction = async (action: EligibilityAction) => {
    if (action.id === "discover-google") {
      setIsLoading(true);
      setError("");
      try {
        const token = await getToken();
        if (!token) throw new Error("Unable to get your authentication token.");
        const response = await fetch(
          `${API_BASE_URL}/api/auth/google/accounts?onboardingRunId=${encodeURIComponent(runId)}`,
          {
            method: "GET",
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
          },
        );
        const payload = await response.json().catch(() => ({})) as { message?: string };
        if (!response.ok) throw new Error(payload.message || "Google Ads discovery failed.");
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Google Ads discovery failed.");
      } finally {
        await load();
      }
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
                            <a href={action.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-xs font-semibold text-blue-700 underline underline-offset-2">
                              Open provider page
                            </a>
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

          <div className="mt-5 rounded-lg border border-blue-100 bg-blue-50 p-3">
            <p className="text-xs font-semibold text-blue-900">No advertising accounts or business assets were created</p>
            <p className="mt-1 text-xs leading-5 text-blue-800">
              These checks only read provider permissions and available account information. Any future creation request will be a separate step with your review and explicit approval. Campaigns will not be published and no advertising spend will be started by onboarding.
            </p>
          </div>
        </>
      )}
    </section>
  );
}
