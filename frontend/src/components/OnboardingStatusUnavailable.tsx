"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Shown when onboarding progress cannot be checked, e.g. during a network problem. */
export default function OnboardingStatusUnavailable() {
  const router = useRouter();
  const [retrying, setRetrying] = useState(false);

  return (
    <main className="flex min-h-[70vh] items-center justify-center px-6">
      <div className="max-w-md space-y-4 text-center">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">We could not load your workspace</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          We could not check your setup progress. This is usually a temporary connection problem.
          Please try again.
        </p>
        <button
          type="button"
          disabled={retrying}
          onClick={() => {
            setRetrying(true);
            router.refresh();
            window.setTimeout(() => setRetrying(false), 1_500);
          }}
          className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
        >
          {retrying ? "Retrying…" : "Try again"}
        </button>
      </div>
    </main>
  );
}
