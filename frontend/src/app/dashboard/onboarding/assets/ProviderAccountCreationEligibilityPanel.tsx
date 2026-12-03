"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import ProvisioningOperationsPanel from "./ProvisioningOperationsPanel";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";
const GOOGLE_ADS_SIGNUP_URL = "https://ads.google.com/home/";
const GOOGLE_ADS_SIGNUP_HELP_URL = "https://support.google.com/google-ads/answer/6366720?hl=en";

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
  ready_for_confirmation: "Provider setup required",
  conditional: "Ready for automated review",
  manual_setup_required: "Action needed with provider",
  permission_required: "Permission required",
  platform_configuration_required: "AdSyntra configuration pending",
  not_eligible: "Not eligible",
  unable_to_verify: "Unable to verify",
};

function statusStyle(status: string): string {
  if (status === "existing_account_available" || status === "conditional") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (status === "manual_setup_required" || status === "permission_required" || status === "discovery_required") {
    return "border-amber-200 bg-amber-50 text-amber-900";
  }
  if (status === "not_eligible") {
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
  const accountConnectionsHref = `/dashboard/provider?onboardingRunId=${encodeURIComponent(runId)}`;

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
          headers: { Authorization: "Bearer " + token },
          cache: "no-store",
        },
      );
      const payload = await response.json().catch(() => ({})) as EligibilityResponse & { message?: string };
      if (!response.ok || payload.success !== true) {
        throw new Error(payload.message || `Eligibility check failed (HTTP ${response.status}).`);
      }
      setResult(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to check provider setup requirements.");
    } finally {
      setIsLoading(false);
    }
  }, [enabled, getToken, isSignedIn, runId]);

  useEffect(() => {
    if (enabled && isLoaded && isSignedIn) void load();
  }, [enabled, isLoaded, isSignedIn, load]);

  if (!enabled || !isLoaded || !isSignedIn) return null;

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">First-time advertiser setup</p>
          <h2 className="mt-1 text-lg font-bold text-slate-950">Recommended next step for each provider</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">
            AdSyntra checks provider eligibility and chooses the supported setup path. You will not be asked to select internal operations or fill in account-creation forms.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={isLoading}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
        >
          {isLoading ? "Checking…" : "Refresh eligibility"}
        </button>
      </div>

      {error && (
        <div role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {isLoading && !result && !error && (
        <p className="mt-4 text-sm text-slate-500">Checking the completed provider discovery results…</p>
      )}

      {result && (
        <div className="mt-5 space-y-4">
          {(["google", "meta"] as const).map((provider) => {
            const item = result.providers[provider];
            if (!item) return null;

            return (
              <article key={provider} className="rounded-xl border border-slate-200 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      {provider === "google" ? "Google Ads" : "Meta Ads"}
                    </p>
                    <h3 className="mt-1 text-base font-bold text-slate-950">{item.title}</h3>
                  </div>
                  <span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${statusStyle(item.status)}`}>
                    {STATUS_LABELS[item.status] ?? item.status.replaceAll("_", " ")}
                  </span>
                </div>
                <p className="mt-3 text-sm leading-6 text-slate-700">{item.summary}</p>

                {provider === "google" && item.status !== "existing_account_available" && (
                  <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-blue-800">Google-hosted first-time setup</p>
                    <h4 className="mt-1 text-sm font-bold text-slate-950">Create your first Google Ads account with Google</h4>
                    <p className="mt-2 text-xs leading-5 text-slate-700">
                      Google first-account signup stays on Google's website. AdSyntra will not create a Google client account under its Manager Account for this customer setup. Use the same Google identity connected here, finish the initial account setup, then return and refresh Google discovery.
                    </p>
                    <ol className="mt-3 list-decimal space-y-1.5 pl-4 text-xs leading-5 text-slate-700">
                      <li>Open Google Ads and sign in with the same Google identity connected to AdSyntra.</li>
                      <li>Complete Google's account setup. Choose the option to create an account without launching a campaign when offered.</li>
                      <li>Review country, currency, time zone and any billing prompts directly with Google.</li>
                      <li>Return to AdSyntra and refresh Google Ads discovery so the new account can be found and selected.</li>
                    </ol>
                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                      <a
                        href={GOOGLE_ADS_SIGNUP_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-semibold text-blue-700 underline underline-offset-2"
                      >
                        Open Google Ads
                      </a>
                      <a
                        href={GOOGLE_ADS_SIGNUP_HELP_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-semibold text-blue-700 underline underline-offset-2"
                      >
                        Google's official signup guide
                      </a>
                      <Link
                        href={accountConnectionsHref}
                        className="text-xs font-semibold text-blue-700 underline underline-offset-2"
                      >
                        Return to account connections
                      </Link>
                    </div>
                  </div>
                )}

                {provider === "meta" && (
                  <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-blue-800">AdSyntra-managed setup</p>
                    <h4 className="mt-1 text-sm font-bold text-slate-950">One automated Meta setup flow</h4>
                    <p className="mt-2 text-xs leading-5 text-slate-700">
                      AdSyntra checks for a reusable Business Portfolio and Page first. When creation is needed and Meta app access is enabled, it prepares the required steps from your saved business profile and discovered assets. You only review and approve the summary; no operation dropdown or manual account fields are shown.
                    </p>

                    {item.status === "platform_configuration_required" && (
                      <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                        <p className="font-semibold">Automated Meta setup is waiting on AdSyntra.</p>
                        <p className="mt-1">The customer-side connection and discovery checks are complete, but provider-side creation remains disabled until Meta app access and authorised tests are verified. No action or account-creation form is required from you right now.</p>
                      </div>
                    )}

                    {item.status === "conditional" && (
                      <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs leading-5 text-emerald-900">
                        The provider checks passed. AdSyntra can now prepare the automated setup summary for your review.
                      </p>
                    )}

                    {item.actions.filter((action) =>
                      action.owner === "you" &&
                      action.id !== "meta-confirm-business-details" &&
                      action.id !== "meta-confirm-account-details",
                    ).length > 0 && (
                      <div className="mt-3 space-y-2">
                        {item.actions
                          .filter((action) =>
                            action.owner === "you" &&
                            action.id !== "meta-confirm-business-details" &&
                            action.id !== "meta-confirm-account-details",
                          )
                          .map((action) => (
                            <div key={action.id} className="rounded-lg bg-white p-3">
                              <p className="text-xs font-semibold text-slate-900">{action.title}</p>
                              <p className="mt-1 text-xs leading-5 text-slate-600">{action.description}</p>
                              {action.url && (
                                <a href={action.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-xs font-semibold text-blue-700 underline underline-offset-2">
                                  Open Meta settings
                                </a>
                              )}
                              {action.owner === "adsyntra" && (
                                <span className="mt-2 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">AdSyntra action</span>
                              )}
                            </div>
                          ))}
                      </div>
                    )}

                    {(item.status === "conditional" || item.status === "platform_configuration_required") && (
                      <ProvisioningOperationsPanel
                        enabled={true}
                        canStart={item.status === "conditional"}
                        runId={runId}
                        onRefresh={load}
                      />
                    )}
                  </div>
                )}

                {item.facts.length > 0 && (
                  <ul className="mt-3 space-y-1 text-xs leading-5 text-slate-600">
                    {item.facts.map((fact, index) => <li key={index}>• {fact}</li>)}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      )}

      <p className="mt-5 text-xs leading-5 text-slate-500">
        Eligibility checks are read-only. Creating a provider asset requires a separate review and explicit approval. No campaign, budget or payment method is created by this workflow.
      </p>
    </section>
  );
}
