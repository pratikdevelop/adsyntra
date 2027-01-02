"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserButton, useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";

import { authenticatedApiRequest } from "@/lib/api";

type OnboardingMode = "beginner" | "existing_accounts";
type OnboardingProvider = "google" | "meta";

interface OnboardingRun {
  _id?: string;
  id?: string;
  mode?: OnboardingMode;
}

interface CurrentRunResponse {
  run?: OnboardingRun | null;
}

interface CreateRunResponse {
  run?: OnboardingRun;
}

const PROVIDER_OPTIONS: Array<{
  id: OnboardingProvider;
  name: string;
  description: string;
  mark: string;
}> = [
  {
    id: "google",
    name: "Google Ads",
    description: "Search, Display, Shopping and Performance Max",
    mark: "G",
  },
  {
    id: "meta",
    name: "Meta Ads",
    description: "Facebook and Instagram advertising",
    mark: "M",
  },
];

interface OnboardingGateStatusResponse {
  state: "COMPLETE" | "IN_PROGRESS" | "NOT_STARTED";
  resume?: { path: string };
}

function getRunId(run: OnboardingRun | undefined | null): string | null {
  const id = run?._id ?? run?.id;
  return typeof id === "string" && id.trim() ? id : null;
}

async function getOrCreateRun(
  token: string,
  mode: OnboardingMode,
): Promise<string> {
  // Reuse an open run for the same onboarding path instead of creating a new
  // run every time the user returns to the welcome screen.
  const current = (await authenticatedApiRequest(
    "/api/onboarding/runs/current",
    token,
  )) as CurrentRunResponse;

  if (current.run?.mode === mode) {
    const existingId = getRunId(current.run);
    if (existingId) return existingId;
  }

  const idempotencyKey = `${mode}:${Date.now()}:${Math.random()
    .toString(36)
    .slice(2, 12)}`;

  const created = (await authenticatedApiRequest(
    "/api/onboarding/runs",
    token,
    {
      method: "POST",
      body: JSON.stringify({ mode, idempotencyKey }),
    },
  )) as CreateRunResponse;

  const runId = getRunId(created.run);
  if (!runId) {
    throw new Error("The onboarding run was created, but its ID was not returned.");
  }

  return runId;
}

export default function OnboardingWelcomePage() {
  const router = useRouter();
  const { getToken, isLoaded, isSignedIn } = useAuth();

  const [selectedProviders, setSelectedProviders] = useState<OnboardingProvider[]>([]);
  const [startingMode, setStartingMode] = useState<OnboardingMode | null>(null);
  const [error, setError] = useState("");
  const [gate, setGate] = useState<OnboardingGateStatusResponse | null>(null);

  // Find out whether an earlier onboarding attempt can be resumed (for example after a
  // network failure) and whether leaving for the dashboard is allowed yet.
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await getToken();
        if (!token) return;
        const status = (await authenticatedApiRequest("/api/onboarding/status", token)) as OnboardingGateStatusResponse;
        if (!cancelled) setGate(status);
      } catch {
        // Leave the welcome screen usable even if the status check fails.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getToken, isLoaded, isSignedIn]);

  const toggleProvider = (provider: OnboardingProvider) => {
    setSelectedProviders((current) =>
      current.includes(provider)
        ? current.filter((item) => item !== provider)
        : [...current, provider],
    );
  };

  const startBeginnerJourney = async () => {
    try {
      setStartingMode("beginner");
      setError("");

      if (!isLoaded || !isSignedIn) {
        throw new Error("Please sign in to start onboarding.");
      }

      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");

      const runId = await getOrCreateRun(token, "beginner");
      router.push(
        `/onboarding/beginner?onboardingRunId=${encodeURIComponent(runId)}`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to start guided onboarding. Please try again.",
      );
      setStartingMode(null);
    }
  };

  const startExistingAccountsJourney = async () => {
    try {
      setStartingMode("existing_accounts");
      setError("");

      if (!selectedProviders.length) {
        throw new Error("Choose Google Ads, Meta Ads, or both to continue.");
      }
      if (!isLoaded || !isSignedIn) {
        throw new Error("Please sign in to connect your advertising accounts.");
      }

      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");

      const runId = await getOrCreateRun(token, "existing_accounts");

      await authenticatedApiRequest(
        `/api/onboarding/runs/${encodeURIComponent(runId)}/sync-existing-connections`,
        token,
        {
          method: "POST",
          body: JSON.stringify({ providers: selectedProviders }),
        },
      );

      router.push(
        `/onboarding/beginner?onboardingRunId=${encodeURIComponent(runId)}`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to start account connection. Please try again.",
      );
      setStartingMode(null);
    }
  };

  const busy = startingMode !== null;

  if (!isLoaded || !isSignedIn) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center px-6">
        <p className="text-sm text-slate-500">Preparing your onboarding workspace…</p>
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100vh-5rem)] bg-slate-50 px-4 py-10 sm:px-6 lg:py-14">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8 flex items-center justify-between">
          {gate?.state === "COMPLETE" ? (
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition hover:text-slate-900"
            >
              <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
                <path d="M12.5 4.5 7 10l5.5 5.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Back to workspace
            </Link>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-3">
            <span className="rounded-full border border-blue-100 bg-white px-3 py-1 text-xs font-semibold text-blue-700">
              AdSyntra onboarding
            </span>
            <UserButton />
          </div>
        </div>

        {gate?.state === "IN_PROGRESS" && gate.resume?.path && (
          <div className="mx-auto mb-8 flex max-w-2xl flex-col items-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-5 text-center sm:flex-row sm:text-left">
            <div className="flex-1">
              <p className="text-sm font-semibold text-blue-900">Pick up where you left off</p>
              <p className="mt-1 text-sm text-blue-800">
                Your setup was not finished. Continue to get your workspace ready.
              </p>
            </div>
            <Link
              href={gate.resume.path}
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
            >
              Continue setup
            </Link>
          </div>
        )}

        <header className="mx-auto mb-10 max-w-2xl text-center">
          <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-lg font-extrabold text-white shadow-lg shadow-blue-600/20">
            AS
          </div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-600">
            One workspace for your advertising
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
            Get Started
          </h1>
          <p className="mt-4 text-base leading-7 text-slate-600">
            How would you like to get started? Choose the path that best matches your advertising experience. You can change how you work later.
          </p>
        </header>

        {error && (
          <div
            role="alert"
            className="mx-auto mb-6 max-w-3xl rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="flex flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
                <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
                  <path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.5l-1.9-5.7-5.6-1.9L10.1 9 12 3.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                  <path d="m19 14.5.9 2.6 2.6.9-2.6.9L19 21.5l-.9-2.6-2.6-.9 2.6-.9.9-2.6Z" fill="currentColor" />
                </svg>
              </div>
              <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                Guided setup
              </span>
            </div>

            <h2 className="mt-6 text-xl font-bold text-slate-950">
              I’m New to Advertising
            </h2>
            <p className="mt-3 min-h-14 text-sm leading-6 text-slate-600">
              I want to grow my business, but I’m not sure how advertising accounts work. Guide me through the setup step by step.
            </p>

            <ul className="mt-6 space-y-3 text-sm text-slate-700">
              {[
                "Tell us about your business once",
                "Understand which advertising channels fit your goal",
                "Get guided help connecting or setting up eligible accounts",
                "Prepare your first campaign with AI assistance",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                    <svg viewBox="0 0 16 16" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
                      <path d="m3.5 8 2.8 2.8 6.2-6.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  {item}
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={startBeginnerJourney}
              disabled={busy}
              className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {startingMode === "beginner" ? "Starting guided setup…" : "Start guided setup"}
              {startingMode !== "beginner" && <span aria-hidden="true">→</span>}
            </button>
          </section>

          <section className="flex flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700">
                <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
                  <rect x="3.5" y="4" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
                  <rect x="13.5" y="4" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
                  <rect x="3.5" y="14" width="7" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
                  <rect x="13.5" y="14" width="7" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </div>
              <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                Quick connect
              </span>
            </div>

            <h2 className="mt-6 text-xl font-bold text-slate-950">
              I Already Have Accounts
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              I already advertise on Google or Meta. Let me connect the accounts I use and bring them into one workspace.
            </p>

            <fieldset className="mt-6 space-y-3">
              <legend className="mb-3 text-sm font-semibold text-slate-800">
                Which platforms do you already use?
              </legend>
              {PROVIDER_OPTIONS.map((provider) => {
                const checked = selectedProviders.includes(provider.id);
                return (
                  <label
                    key={provider.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition ${
                      checked
                        ? "border-blue-300 bg-blue-50/60"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleProvider(provider.id)}
                      disabled={busy}
                      className="h-4 w-4 accent-blue-600"
                    />
                    <span className={`flex h-9 w-9 items-center justify-center rounded-lg text-sm font-extrabold ${provider.id === "google" ? "bg-white text-blue-700 ring-1 ring-slate-200" : "bg-indigo-600 text-white"}`}>
                      {provider.mark}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-900">
                        {provider.name}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {provider.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </fieldset>

            <p className="mt-4 text-xs leading-5 text-slate-500">
              Next, share your business details once, then connect and select your Google or Meta ad accounts.
            </p>

            <button
              type="button"
              onClick={startExistingAccountsJourney}
              disabled={busy || selectedProviders.length === 0}
              className="mt-auto inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {startingMode === "existing_accounts" ? "Preparing your accounts…" : "Connect existing accounts"}
              {startingMode !== "existing_accounts" && <span aria-hidden="true">→</span>}
            </button>
          </section>
        </div>

        <p className="mx-auto mt-8 max-w-2xl text-center text-xs leading-5 text-slate-500">
          AdSyntra only performs account actions supported by the provider APIs and permissions you grant. Some identity, verification, invitation or payment steps may still require action with Google or Meta. Your onboarding progress is saved so you can return to it.
        </p>
      </div>
    </main>
  );
}
