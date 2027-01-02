"use client";

import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";

interface ProviderDraftSummary {
  status?: string;
  label?: string | null;
  campaignType?: string | null;
  readiness?: { state?: string };
  reasons?: string[];
}

interface SavedAiCampaignDraft {
  blueprint?: {
    businessProfile?: { businessName?: string };
    strategy?: { primaryGoal?: string; summary?: string };
    research?: { status?: string };
    review?: { warnings?: string[]; blockingQuestions?: Array<{ question?: string; blocking?: boolean }> };
  };
  providerDrafts?: {
    providers?: Record<string, ProviderDraftSummary>;
  };
}

interface SavedOnboardingRun {
  runId: string;
  status: string;
  currentStep?: string;
  selectedProviders?: string[];
  aiCampaignDraft?: SavedAiCampaignDraft;
  aiCampaignDraftGeneratedAt?: string | null;
  aiCampaignDraftGeneration?: { status?: string; lastError?: string | null };
  aiCampaignDraftConsumption?: {
    expectedProviders?: string[];
    completedAt?: string | null;
    providers?: Partial<Record<"googleAds" | "metaAds", { status?: string; campaignId?: string | null }>>;
  };
}

interface LatestDraftResponse {
  success?: boolean;
  message?: string;
  run?: SavedOnboardingRun | null;
}

function label(value?: string | null): string {
  if (!value) return "Not specified";
  return value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function SavedAiCampaignDraftPage() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const [run, setRun] = useState<SavedOnboardingRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isLoaded) return;
    let active = true;

    const load = async () => {
      if (!isSignedIn) {
        setError("Sign in to view your saved AI campaign draft.");
        setLoading(false);
        return;
      }

      try {
        const token = await getToken();
        if (!token) throw new Error("Your session has expired. Sign in again.");
        const response = await fetch(
          `${API_BASE_URL}/api/onboarding/runs/latest-ai-campaign-draft`,
          {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
            cache: "no-store",
          },
        );
        const payload = await response.json().catch(() => ({})) as LatestDraftResponse;
        if (!response.ok || !payload.success) {
          throw new Error(payload.message || "Unable to load the saved AI campaign draft.");
        }
        if (active) setRun(payload.run ?? null);
      } catch (requestError) {
        if (active) {
          setError(requestError instanceof Error ? requestError.message : "Unable to load the saved AI campaign draft.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => { active = false; };
  }, [getToken, isLoaded, isSignedIn]);

  const draft = run?.aiCampaignDraft;
  const blueprint = draft?.blueprint;
  const providers = Object.entries(draft?.providerDrafts?.providers ?? {});
  const normalizeDraftProvider = (value: string): "googleAds" | "metaAds" | null =>
    value === "google" || value === "googleAds" ? "googleAds"
      : value === "meta" || value === "metaAds" ? "metaAds" : null;
  const expectedProviders = Array.from(new Set(
    (run?.aiCampaignDraftConsumption?.expectedProviders?.length
      ? run.aiCampaignDraftConsumption.expectedProviders
      : run?.selectedProviders ?? providers.map(([key]) => key))
      .map(normalizeDraftProvider)
      .filter((key): key is "googleAds" | "metaAds" => key !== null),
  ));
  const consumptionProviders = run?.aiCampaignDraftConsumption?.providers ?? {};
  const availableProviders = expectedProviders.filter((key) => {
    const providerDraft = draft?.providerDrafts?.providers?.[key];
    if (!providerDraft) return false;
    if (["NOT_SELECTED", "NOT_RECOMMENDED", "BLOCKED", "PREVIEW_ONLY"].includes(String(providerDraft.status ?? "").toUpperCase())) return false;
    const status = consumptionProviders[key]?.status;
    return !status || status === "AVAILABLE";
  });
  const allSucceeded = expectedProviders.length > 0 && expectedProviders.every(
    (key) => consumptionProviders[key]?.status === "SUCCEEDED",
  );
  const recoveryCampaignId = expectedProviders
    .filter((key) => consumptionProviders[key]?.status === "NEEDS_ATTENTION")
    .map((key) => consumptionProviders[key]?.campaignId)
    .find((id): id is string => typeof id === "string" && /^[a-fA-F0-9]{24}$/.test(id));
  const resumeUrl = run && availableProviders.length > 0 && !allSucceeded
    ? `/dashboard/campaigns/new?aiDraftRunId=${encodeURIComponent(run.runId)}`
    : recoveryCampaignId
      ? `/dashboard/campaigns/recovery?campaignId=${encodeURIComponent(recoveryCampaignId)}`
      : "/dashboard/campaigns/new";
  const resumeLabel = run && availableProviders.length > 0 && !allSucceeded
    ? expectedProviders.some((key) => {
      const status = consumptionProviders[key]?.status;
      return status === "SUCCEEDED" || status === "NEEDS_ATTENTION";
    })
      ? `Continue available providers (${availableProviders.map(label).join(", ")})`
      : "Continue with AI draft"
    : recoveryCampaignId
      ? "Open campaign recovery"
      : "Create another campaign";

  return (
    <main className="min-h-[calc(100vh-5rem)] bg-slate-50 px-4 py-8 text-slate-900 sm:px-6 lg:py-12">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6">
          <Link href="/dashboard/campaigns/drafts" className="text-sm font-medium text-slate-500 hover:text-slate-900">
            ← Back to campaign drafts
          </Link>
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-blue-600">AdSyntra · Saved AI plan</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Your AI campaign draft</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
            This is the planning draft saved from onboarding. It is not a live provider campaign and does not create or publish advertising resources.
          </p>
        </div>

        {loading && (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Loading your saved AI campaign draft…
          </div>
        )}

        {!loading && error && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {error}
          </div>
        )}

        {!loading && !error && !run && (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold text-slate-950">No saved AI campaign draft yet</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Complete Business Details and the AI campaign planning step to create your first saved draft.
            </p>
            <Link href="/onboarding/beginner" className="mt-5 inline-flex rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
              Start business setup
            </Link>
          </section>
        )}

        {!loading && !error && run && (
          <div className="space-y-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="rounded-full bg-violet-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-violet-800">
                    Saved planning draft · Not published
                  </span>
                  <h2 className="mt-3 text-xl font-bold text-slate-950">
                    {blueprint?.businessProfile?.businessName || "Your business campaign plan"}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-slate-700">
                    {blueprint?.strategy?.summary || "The saved AI draft does not contain a strategy summary."}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  Onboarding: {label(run.status)}
                </div>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Campaign goal</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{label(blueprint?.strategy?.primaryGoal)}</p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Website research</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{label(blueprint?.research?.status)}</p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Generation status</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{label(run.aiCampaignDraftGeneration?.status || "Saved")}</p>
                </div>
              </div>

              {run.aiCampaignDraftGeneration?.lastError && (
                <p role="status" className="mt-4 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                  Previous generation attempt: {run.aiCampaignDraftGeneration.lastError}
                </p>
              )}

              <div className="mt-5 flex flex-wrap gap-3">
                <Link href={resumeUrl} className="inline-flex rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
                  {resumeLabel}
                </Link>
                {allSucceeded && (
                  <span className="inline-flex items-center rounded-lg bg-emerald-100 px-3 py-2 text-xs font-semibold text-emerald-800">
                    All expected provider campaigns completed
                  </span>
                )}
                <Link href="/dashboard/campaigns" className="inline-flex rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  Campaign management
                </Link>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <h2 className="text-base font-bold text-slate-950">Provider draft readiness</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                Provider configurations remain planning data until account lookups, advertiser inputs, confirmations and provider preflight are complete.
              </p>
              {providers.length > 0 ? (
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {providers.map(([provider, item]) => {
                    const normalizedKey = normalizeDraftProvider(provider);
                    const consumptionStatus = normalizedKey
                      ? consumptionProviders[normalizedKey]?.status
                      : undefined;
                    return (
                    <article key={provider} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-900">{label(provider)}</h3>
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-700">
                          {label(consumptionStatus || item.readiness?.state || item.status)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{item.label || item.campaignType || "Campaign configuration"}</p>
                      {item.reasons?.length ? (
                        <ul className="mt-3 list-disc space-y-1 pl-4 text-xs leading-5 text-amber-800">
                          {item.reasons.slice(0, 4).map((reason, index) => <li key={index}>{reason}</li>)}
                        </ul>
                      ) : <p className="mt-3 text-xs text-slate-500">No additional provider blockers were saved.</p>}
                    </article>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">No provider-specific draft was saved with this onboarding run.</p>
              )}
              {blueprint?.review?.blockingQuestions?.length ? (
                <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
                  <h3 className="text-sm font-semibold text-amber-950">Still needs your input</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-5 text-amber-900">
                    {blueprint.review.blockingQuestions.slice(0, 6).map((item, index) => <li key={index}>{item.question || "Additional information is required."}</li>)}
                  </ul>
                </div>
              ) : null}
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
