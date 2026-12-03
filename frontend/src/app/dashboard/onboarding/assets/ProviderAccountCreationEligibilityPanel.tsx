"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";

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
  activeProvider,
  onboardingMode,
  accountCount,
  discoveryCompleted,
  onProviderProgressUpdated,
  onReconnectProvider,
}: {
  enabled: boolean;
  runId: string;
  activeProvider: Provider;
  onboardingMode: "beginner" | "existing_accounts";
  accountCount: number;
  discoveryCompleted: boolean;
  onProviderProgressUpdated?: () => Promise<void> | void;
  onReconnectProvider?: () => void;
}) {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [result, setResult] = useState<EligibilityResponse | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [lastChecked, setLastChecked] = useState("");
  const [googleManualSetupLaunched, setGoogleManualSetupLaunched] = useState(false);
  const [metaManualSetupLaunched, setMetaManualSetupLaunched] = useState(false);
  const isExistingAccountJourney = onboardingMode === "existing_accounts";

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
    // This endpoint evaluates beginner provisioning prerequisites. Existing-
    // account journeys use the Google account guide below and must not surface
    // the endpoint's beginner-only 409 as a customer-facing setup error.
    if (
      enabled &&
      isLoaded &&
      isSignedIn &&
      runId &&
      !(activeProvider === "google" && isExistingAccountJourney)
    ) {
      void load();
    }
  }, [activeProvider, enabled, isExistingAccountJourney, isLoaded, isSignedIn, runId, load]);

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

      // Beginner journeys also refresh the detailed eligibility assessment.
      // Existing-account journeys deliberately bypass that beginner-only
      // endpoint and refresh only the provider inventory.
      if (!(activeProvider === "google" && isExistingAccountJourney)) {
        await load();
      }
      await onProviderProgressUpdated?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Google Ads discovery failed.");
    } finally {
      setIsLoading(false);
    }
  }, [activeProvider, getToken, isExistingAccountJourney, load, onProviderProgressUpdated, runId]);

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

  const refreshMetaEligibility = useCallback(async () => {
    if (!runId) return;
    setMetaManualSetupLaunched(false);
    setIsLoading(true);
    setError("");

    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");

      const response = await fetch(
        API_BASE_URL + "/api/auth/meta/accounts?onboardingRunId=" + encodeURIComponent(runId),
        {
          method: "GET",
          headers: { Authorization: "Bearer " + token },
          cache: "no-store",
        },
      );
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) {
        throw new Error(payload.message || "Meta Ad Account discovery failed (HTTP " + response.status + ").");
      }

      // Refresh Meta inventory and provider eligibility before the flow
      // can move to the next selected platform.
      await load();
      await onProviderProgressUpdated?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Meta setup could not be refreshed.");
    } finally {
      setIsLoading(false);
    }
  }, [getToken, load, onProviderProgressUpdated, runId]);

  useEffect(() => {
    if (!metaManualSetupLaunched) return;

    const refreshWhenUserReturns = () => {
      if (document.visibilityState !== "visible") return;
      void refreshMetaEligibility();
    };

    window.addEventListener("focus", refreshWhenUserReturns);
    return () => window.removeEventListener("focus", refreshWhenUserReturns);
  }, [metaManualSetupLaunched, refreshMetaEligibility]);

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

  const providerSettingsHref = "#discovered-advertising-accounts";
  const activeProviderTitle = activeProvider === "google" ? "Google Ads" : "Meta Ads";

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-600">Step 2 · Provider setup guide</p>
          <h2 className="mt-1 text-lg font-bold text-slate-950">
            {activeProvider === "google"
              ? isExistingAccountJourney
                ? "Google Ads account setup guide"
                : "Google Ads account and access guide"
              : "Complete your Meta Ads account setup"}
          </h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">
            {activeProvider === "google"
              ? isExistingAccountJourney
                ? discoveryCompleted && accountCount === 0
                  ? "AdSyntra checked this Google identity and found no accessible advertiser account. Follow the first-time setup steps below, then return to discover and select the new account."
                  : "AdSyntra has not confirmed an accessible account yet. Use the same Google identity below: reuse an account if Google already shows one, or create your first account only when Google confirms none exists."
                : "This guide stays available while account discovery is pending or has failed. A failed check does not prove that you have no Google Ads account."
              : "Follow the provider-specific instructions below. Return to AdSyntra after completing a provider step so it can verify the available assets."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (activeProvider === "google" && isExistingAccountJourney) {
              void refreshGoogleDiscovery();
            } else {
              void load();
            }
          }}
          disabled={isLoading}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading
            ? "Checking…"
            : activeProvider === "google" && isExistingAccountJourney
              ? "Step 3 · Check Google Ads accounts"
              : `Recheck ${activeProviderTitle} setup`}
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

      {activeProvider === "google" && isExistingAccountJourney && (
        <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-blue-800">
            {discoveryCompleted && accountCount === 0
              ? "First-time Google Ads account setup"
              : "Google Ads account access and setup"}
          </p>
          <h3 className="mt-1 text-sm font-bold text-slate-950">
            {discoveryCompleted && accountCount === 0
              ? "Create your first Google Ads account"
              : "Check whether you already have a Google Ads account"}
          </h3>
          <p className="mt-2 text-xs leading-5 text-slate-700">
            {discoveryCompleted && accountCount === 0
              ? "AdSyntra completed discovery for this connected identity but found no accessible advertiser account or eligible directly accessible Manager Account. Use the same Google identity to complete Google's first-time account setup."
              : "AdSyntra has not confirmed whether this Google identity can access an Ads account. Start by opening Google Ads with the same identity. If an existing account opens, reuse it and do not create another one. If Google shows that no Ads account exists and offers Start now, follow the first-time setup steps below."}
          </p>
          <ol className="mt-3 list-decimal space-y-2 pl-4 text-xs leading-5 text-slate-700">
            <li>Open Google Ads and sign in with the <strong>same Google identity</strong> connected to AdSyntra.</li>
            <li>
              {discoveryCompleted && accountCount === 0
                ? <>Choose <strong>Start now</strong> to begin creating your first Google Ads account.</>
                : <>If an existing advertiser account opens, keep using it. Create a new account only when Google confirms this identity does not already have one and shows <strong>Start now</strong>.</>}
            </li>
            <li>Enter your business details when Google asks. Review the billing country, currency and time zone carefully before confirming.</li>
            <li>When Google offers campaign setup, choose <strong>Create an account without a campaign</strong> when that option is available. You can create campaigns later in AdSyntra.</li>
            <li>Finish Google's account setup without publishing or activating a campaign.</li>
            <li>Return to this AdSyntra tab, run Step 3 account discovery again, and select the advertiser account it finds.</li>
          </ol>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <a
              href={GOOGLE_ADS_SIGNUP_URL}
              target="_blank"
              rel="noreferrer"
              onClick={() => setGoogleManualSetupLaunched(true)}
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
              Read Google's official account setup guide
            </a>
            {!discoveryCompleted && onReconnectProvider && (
              <button
                type="button"
                onClick={onReconnectProvider}
                disabled={isLoading}
                className="text-xs font-semibold text-blue-800 underline underline-offset-2 disabled:opacity-50"
              >
                Reconnect Google Ads
              </button>
            )}
            <button
              type="button"
              onClick={() => void refreshGoogleDiscovery()}
              disabled={isLoading}
              className="text-xs font-semibold text-blue-800 underline underline-offset-2 disabled:opacity-50"
            >
              {isLoading ? "Checking…" : "Step 3 · Check Google Ads accounts"}
            </button>
          </div>
          {!discoveryCompleted && (
            <p className="mt-3 text-[11px] leading-5 text-slate-500">
              Discovery has not confirmed the account state yet. The guide helps you verify your Google Ads setup, but AdSyntra will not mark Google complete until discovery succeeds and you select an account.
            </p>
          )}
        </div>
      )}

      {activeProvider === "google" && !isExistingAccountJourney && !result && (
        <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-blue-800">Google Ads account recovery guide</p>
          <h3 className="mt-1 text-sm font-bold text-slate-950">Verify Google access before creating an account</h3>
          <p className="mt-2 text-xs leading-5 text-slate-700">
            AdSyntra could not load the eligibility result. This is not evidence that your Google identity has no advertiser account. First verify the saved Google authorization; only a successful discovery response with zero accounts can confirm that first-time setup is needed.
          </p>
          <ol className="mt-3 list-decimal space-y-2 pl-4 text-xs leading-5 text-slate-700">
            <li>Reconnect using the same Google identity you intend to manage ads with.</li>
            <li>Approve the Google Ads access requested by AdSyntra.</li>
            <li>Return to this onboarding page and run account discovery again.</li>
            <li>If Google still returns HTTP 401 after a fresh authorization, check the OAuth client/project configuration and the API request diagnostics before attempting account creation.</li>
          </ol>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            {onReconnectProvider && (
              <button type="button" onClick={onReconnectProvider} disabled={isLoading} className="text-xs font-semibold text-blue-800 underline underline-offset-2 disabled:opacity-50">
                Reconnect Google Ads
              </button>
            )}
            <button type="button" onClick={() => void refreshGoogleDiscovery()} disabled={isLoading} className="text-xs font-semibold text-blue-800 underline underline-offset-2 disabled:opacity-50">
              {isLoading ? "Checking…" : "Step 3 · Retry Google account discovery"}
            </button>
          </div>
        </div>
      )}

      {result && (
        <>
          <div className="mt-5 grid gap-4">
            {([activeProvider] as const).map((provider) => {
              const item = result.providers[provider];
              if (!item) return null;
              const googleFirstAccountAction = provider === "google"
                ? item.actions.find((action) =>
                    action.id === "google-first-account" ||
                    action.id === "google-first-account-manual",
                  )
                : undefined;
              const googleConnected = provider === "google" && item.status !== "not_connected";
              const googleDiscoveryComplete = googleConnected && discoveryCompleted;
              const googleAccountFound = provider === "google" && item.status === "existing_account_available";
              const googleProgressCount = Number(googleConnected) +
                Number(googleDiscoveryComplete) +
                Number(googleAccountFound);
              const googleSteps = [
                {
                  title: "Connect your Google identity",
                  complete: googleConnected,
                  detail: googleConnected
                    ? "Your Google identity is linked to AdSyntra. Account discovery must still succeed before the account is confirmed."
                    : "Connect the Google identity that owns or manages your advertising using the Connect Google Ads step on this page.",
                },
                {
                  title: "Check accessible advertising accounts",
                  complete: googleDiscoveryComplete,
                  detail: googleDiscoveryComplete
                    ? "AdSyntra has completed account discovery for this onboarding run."
                    : "AdSyntra has not confirmed account discovery for this onboarding run. Reconnect the same Google identity if authentication failed, then retry discovery.",
                },
                {
                  title: "Make an advertiser account available",
                  complete: googleAccountFound,
                  detail: googleAccountFound
                    ? "An active Google Ads advertiser account was found. Select it from the discovered account list in the current setup step."
                    : googleFirstAccountAction
                      ? "Google requires a provider-side first-time setup step. Use the same Google identity, then return here to refresh discovery."
                      : !googleDiscoveryComplete
                        ? "Do not create another account yet. First reconnect Google if needed and complete account discovery; AdSyntra must check for an account you can already reuse."
                        : googleDiscoveryComplete
                        ? item.status === "ready_for_confirmation"
                          ? "The Manager Account check passed. Review the account details before any separate creation approval."
                          : item.summary
                        : "After discovery, AdSyntra will tell you whether to reuse an existing account or complete a provider-side step.",
                },
              ];
              const metaActionIds = item.actions.map((action) => action.id);
              const metaConnected = provider === "meta" && item.status !== "not_connected";
              const metaDiscoveryComplete = metaConnected && item.status !== "unable_to_verify";
              const metaAccountAvailable = provider === "meta" && item.status === "existing_account_available";
              const metaBusinessCreationPending = provider === "meta" && metaActionIds.includes("meta-confirm-business-details");
              const metaAdAccountCreationPending = provider === "meta" && metaActionIds.includes("meta-confirm-account-details");
              const metaPageBlockerIds = [
                "grant-meta-business-management",
                "grant-meta-ads-management",
                "verify-meta-page-access",
                "meta-create-page",
                "meta-add-primary-page",
                "meta-request-business-admin",
                "verify-meta-business-role",
                "retry-meta-permissions",
              ];
              const metaPageAndPermissionReady = metaAccountAvailable || (
                metaDiscoveryComplete &&
                metaActionIds.some((id) => id === "meta-confirm-business-details" || id === "meta-confirm-account-details") &&
                !item.actions.some((action) => metaPageBlockerIds.includes(action.id))
              );
              const metaBusinessPortfolioReady = metaAccountAvailable || metaAdAccountCreationPending;
              const metaPageAction = item.actions.find((action) =>
                ["meta-create-page", "meta-add-primary-page"].includes(action.id),
              );
              const metaPagePermissionAction = item.actions.find((action) =>
                metaPageBlockerIds.includes(action.id),
              );
              const metaSteps = [
                {
                  title: "Connect your Facebook identity",
                  complete: metaConnected,
                  detail: metaConnected
                    ? "Your Facebook identity is connected to AdSyntra."
                    : "Connect the Facebook identity that owns or manages your business assets.",
                },
                {
                  title: "Discover your existing Meta assets",
                  complete: metaDiscoveryComplete,
                  detail: metaDiscoveryComplete
                    ? "AdSyntra has checked the Business Portfolios, Pages, permissions and accessible Ad Accounts for this identity."
                    : "AdSyntra needs a successful read-only discovery before it can recommend the next setup step.",
                },
                {
                  title: "Confirm a manageable Facebook Page and permissions",
                  complete: metaPageAndPermissionReady,
                  detail: metaPageAction
                    ? metaPageAction.description
                    : metaPagePermissionAction
                      ? metaPagePermissionAction.description
                      : metaPageAndPermissionReady
                        ? "The Page and permission prerequisites reported by Meta are available for the selected setup path."
                        : "AdSyntra will verify Page management access and the required Meta permissions before any new business asset is prepared.",
                },
                {
                  title: "Reuse or prepare a Business Portfolio",
                  complete: metaBusinessPortfolioReady,
                  detail: metaBusinessCreationPending
                    ? "No suitable Business Portfolio was found. The Page and permission checks passed, but AdSyntra's Business Portfolio creation flow is not enabled yet."
                    : metaBusinessPortfolioReady
                      ? "A suitable Business Portfolio is available for the existing Ad Account setup; AdSyntra will reuse it."
                      : "AdSyntra will reuse an eligible Business Portfolio where available. A new Portfolio is a separate step and will not be created without verified app access and your approval.",
                },
                {
                  title: "Reuse or finish setting up a Meta Ad Account",
                  complete: metaAccountAvailable,
                  detail: metaAccountAvailable
                    ? "An active Meta Ad Account was found. Select it from the discovered account list in the current setup step."
                    : metaAdAccountCreationPending
                      ? "The Business Portfolio and Page prerequisites were found. AdSyntra's Ad Account creation flow is not enabled yet; it will require a separate review and your approval."
                      : metaBusinessCreationPending
                        ? "Complete the Business Portfolio step first. AdSyntra will then reassess Ad Account setup."
                        : item.summary,
                },
              ];
              const metaProgressCount = metaSteps.filter((step) => step.complete).length;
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

                  {provider === "meta" && (
                    <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wide text-blue-800">Platform setup guide</p>
                          <h4 className="mt-1 text-sm font-bold text-slate-950">Your Meta Ads setup checklist</h4>
                        </div>
                        <span className="text-xs font-semibold text-blue-800">
                          {metaProgressCount} of 5 steps confirmed
                        </span>
                      </div>
                      <div
                        className="mt-3 h-2 overflow-hidden rounded-full bg-blue-100"
                        role="progressbar"
                        aria-label="Meta Ads setup progress"
                        aria-valuemin={0}
                        aria-valuemax={5}
                        aria-valuenow={metaProgressCount}
                      >
                        <div
                          className="h-full rounded-full bg-blue-600 transition-all"
                          style={{ width: String((metaProgressCount / 5) * 100) + "%" }}
                        />
                      </div>
                      <ol className="mt-4 space-y-3">
                        {metaSteps.map((step, index) => (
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
                      {(metaBusinessCreationPending || metaAdAccountCreationPending) && (
                        <div className="mt-4 space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                          {metaBusinessCreationPending && (
                            <p>
                              <strong>Business Portfolio:</strong> this is a planned AdSyntra-managed step, not a completed creation. Meta app access must be verified and the shared provisioning workflow must be enabled before AdSyntra can show a creation preview.
                            </p>
                          )}
                          {metaAdAccountCreationPending && (
                            <p>
                              <strong>Ad Account:</strong> this is separate from Business Portfolio setup. AdSyntra will ask you to review the account details and explicitly approve creation once Meta access and the provisioning workflow are ready.
                            </p>
                          )}
                          <p>No Business Portfolio or Ad Account has been created by this eligibility check.</p>
                        </div>
                      )}
                      {metaBusinessCreationPending && (
                        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
                          <p className="text-xs font-bold uppercase tracking-wide text-slate-700">Business Portfolio · Manual setup</p>
                          <p className="mt-2 text-xs leading-5 text-slate-600">
                            AdSyntra's Business Portfolio automation is not enabled yet. To finish setup now, use Meta Business Suite. If you already own a suitable Business Portfolio, select and reuse it instead of creating a duplicate.
                          </p>
                          <ol className="mt-3 list-decimal space-y-2 pl-4 text-xs leading-5 text-slate-700">
                            <li>Open Meta Business Suite on a desktop browser and sign in with the same Facebook identity connected to AdSyntra.</li>
                            <li>Select <strong>Create new account</strong>, then choose <strong>Create a business portfolio</strong>.</li>
                            <li>Enter your business/portfolio name, your name and business email, then complete Meta's email confirmation if requested.</li>
                            <li>Add or connect the Facebook Page you manage and confirm that your identity has the required business and Page admin access.</li>
                          </ol>
                          <div className="mt-3 flex flex-wrap items-center gap-4">
                            <a
                              href="https://business.facebook.com/"
                              target="_blank"
                              rel="noreferrer"
                              onClick={() => setMetaManualSetupLaunched(true)}
                              className="text-xs font-semibold text-blue-700 underline underline-offset-2"
                            >
                              Open Meta Business Suite
                            </a>
                            <button
                              type="button"
                              onClick={() => void refreshMetaEligibility()}
                              disabled={isLoading}
                              className="text-xs font-semibold text-blue-800 underline underline-offset-2 disabled:opacity-50"
                            >
                              {isLoading ? "Checking…" : "I've created or selected a Portfolio — recheck"}
                            </button>
                          </div>
                        </div>
                      )}
                      {metaAdAccountCreationPending && (
                        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
                          <p className="text-xs font-bold uppercase tracking-wide text-slate-700">Meta Ad Account · Manual setup</p>
                          <p className="mt-2 text-xs leading-5 text-slate-600">
                            AdSyntra's Ad Account automation is not enabled yet. You can create the Ad Account in the Business Portfolio that owns your Page. This is a separate step from creating the Business Portfolio.
                          </p>
                          <ol className="mt-3 list-decimal space-y-2 pl-4 text-xs leading-5 text-slate-700">
                            <li>Open the correct Business Portfolio in Meta Business Suite.</li>
                            <li>Go to <strong>Settings → Accounts → Ad accounts</strong>, choose <strong>Add</strong>, then select the option to create a new Ad Account.</li>
                            <li>Enter the account details. Review the currency and time zone carefully before confirming.</li>
                            <li>Make sure the Facebook Page is connected to the Business Portfolio and your Facebook identity has the required Ad Account permissions.</li>
                          </ol>
                          <div className="mt-3 flex flex-wrap items-center gap-4">
                            <a
                              href="https://business.facebook.com/settings/ad-accounts"
                              target="_blank"
                              rel="noreferrer"
                              onClick={() => setMetaManualSetupLaunched(true)}
                              className="text-xs font-semibold text-blue-700 underline underline-offset-2"
                            >
                              Open Meta Ad Account settings
                            </a>
                            <button
                              type="button"
                              onClick={() => void refreshMetaEligibility()}
                              disabled={isLoading}
                              className="text-xs font-semibold text-blue-800 underline underline-offset-2 disabled:opacity-50"
                            >
                              {isLoading ? "Checking…" : "I've created the Ad Account — rediscover"}
                            </button>
                          </div>
                        </div>
                      )}
                      <p className="mt-3 text-[11px] leading-5 text-slate-500">
                        When a Page or Business Settings link opens, keep this onboarding run open. Returning to AdSyntra refreshes Meta Ad Account inventory and Meta eligibility; you can also use the recheck action below. Only provider discovery can confirm that an asset is available.
                      </p>
                    </div>
                  )}

                  {provider === "google" && (
                    <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wide text-blue-800">Step 2 · Google Ads account setup</p>
                          <h4 className="mt-1 text-sm font-bold text-slate-950">{!googleDiscoveryComplete ? "Verify your Google Ads account access" : googleFirstAccountAction ? "Create or finish your Google Ads account" : "Review your Google Ads account status"}</h4>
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
                      {!googleAccountFound ? (
                        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
                          <p className="text-xs font-bold uppercase tracking-wide text-slate-700">{!googleDiscoveryComplete ? "Google Ads access verification" : googleFirstAccountAction ? "First-time Google Ads account setup" : "Google Ads account status review"}</p>
                          {!googleDiscoveryComplete ? (
                            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                              <strong>Do not create an account yet.</strong> Account discovery has not completed for this onboarding run. This does not prove that the identity has no advertiser account. Reconnect the same Google identity if needed, then retry discovery before deciding whether first-time signup is required.
                              {onReconnectProvider && (
                                <button
                                  type="button"
                                  onClick={onReconnectProvider}
                                  disabled={isLoading}
                                  className="mt-2 block font-semibold text-blue-800 underline underline-offset-2 disabled:opacity-50"
                                >
                                  Reconnect Google Ads
                                </button>
                              )}
                            </div>
                          ) : googleFirstAccountAction ? (
                            <div className="mt-2 text-xs leading-5 text-slate-600">
                              AdSyntra completed account discovery and did not find an accessible advertiser account or an eligible Manager Account for this identity. Use the same Google identity for the provider-side first-time setup below. Do not create a duplicate if Google shows that an account already exists.
                            </div>
                          ) : (
                            <div className="mt-2 text-xs leading-5 text-slate-600">
                              Discovery completed, but the current account details need review. Follow the action and status guidance below; do not create another account to work around an account restriction.
                            </div>
                          )}
                          {!googleDiscoveryComplete ? (
                            <ol className="mt-3 list-decimal space-y-2 pl-4 text-xs leading-5 text-slate-700">
                              <li>Confirm which Google identity is currently signed in to AdSyntra.</li>
                              <li>Reconnect Google Ads and grant the requested Google Ads access to that same identity.</li>
                              <li>Return to AdSyntra and retry Step 3 account discovery.</li>
                              <li>If the API still returns HTTP 401 after a new authorization, verify that the running API uses the same Google Cloud project as the OAuth client ID and that the Google Ads API is enabled for that project.</li>
                            </ol>
                          ) : googleFirstAccountAction ? (
                            <ol className="mt-3 list-decimal space-y-2 pl-4 text-xs leading-5 text-slate-700">
                              <li>Open Google Ads and sign in with the <strong>same Google account</strong> you connected in AdSyntra. Choose <strong>Start now</strong>.</li>
                              <li>Enter your business name and website when Google asks for your business information. Link other Google properties only when you want to.</li>
                              <li>When Google offers campaign setup, choose <strong>Create an account without a campaign</strong> to create the Ads account first and configure campaigns later.</li>
                              <li>Complete any account and billing prompts Google requires. Check the billing country, currency and time zone carefully before confirming.</li>
                              <li>Finish Google's signup. Do not publish or activate a campaign unless you separately intend to advertise.</li>
                              <li>Return to this AdSyntra tab and run Google discovery again, then select the advertiser account it finds.</li>
                            </ol>
                          ) : (
                            <ol className="mt-3 list-decimal space-y-2 pl-4 text-xs leading-5 text-slate-700">
                              <li>Review the provider status and the action items reported above.</li>
                              <li>Resolve the reported Google-side account status or permission issue.</li>
                              <li>Retry Step 3 account discovery and select an eligible advertiser account.</li>
                            </ol>
                          )}
                          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                            <a
                              href={GOOGLE_ADS_SIGNUP_URL}
                              target="_blank"
                              rel="noreferrer"
                              onClick={() => setGoogleManualSetupLaunched(true)}
                              className="inline-flex text-xs font-semibold text-blue-700 underline underline-offset-2"
                            >
                              {!googleDiscoveryComplete ? "Open Google Ads to check the existing account" : googleFirstAccountAction ? "Open Google Ads — Start now" : "Open Google Ads"}
                            </a>
                            <a
                              href={GOOGLE_ADS_SIGNUP_HELP_URL}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex text-xs font-semibold text-blue-700 underline underline-offset-2"
                            >
                              {googleDiscoveryComplete && googleFirstAccountAction ? "Read Google's official signup guide" : "Read Google's account help"}
                            </a>
                            {googleDiscoveryComplete && googleFirstAccountAction && (
                              <button
                                type="button"
                                onClick={() => void refreshGoogleDiscovery()}
                                disabled={isLoading}
                                className="text-xs font-semibold text-blue-800 underline underline-offset-2 disabled:opacity-50"
                              >
                                {isLoading ? "Checking…" : "Step 3 · Check Google Ads accounts"}
                              </button>
                            )}
                            {!googleDiscoveryComplete && (
                              <button
                                type="button"
                                onClick={() => void refreshGoogleDiscovery()}
                                disabled={isLoading}
                                className="text-xs font-semibold text-blue-800 underline underline-offset-2 disabled:opacity-50"
                              >
                                {isLoading ? "Checking…" : "Step 3 · Retry Google account discovery"}
                              </button>
                            )}
                            {!googleDiscoveryComplete && onReconnectProvider && (
                              <button
                                type="button"
                                onClick={onReconnectProvider}
                                disabled={isLoading}
                                className="text-xs font-semibold text-blue-800 underline underline-offset-2 disabled:opacity-50"
                              >
                                Reconnect Google Ads
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                          <p className="text-xs font-semibold text-emerald-900">An active Google Ads account was discovered.</p>
                          <p className="mt-1 text-xs leading-5 text-emerald-800">
                            Reuse this account instead of creating another one. Select it from the discovered account list above.
                          </p>
                          <Link href={providerSettingsHref} className="mt-2 inline-flex text-xs font-semibold text-blue-700 underline underline-offset-2">
                            Review discovered accounts
                          </Link>
                        </div>
                      )}
                      <p className="mt-3 text-[11px] leading-5 text-slate-500">
                        The next platform unlocks only after AdSyntra confirms discovery and you select an advertiser account. Opening Google Ads or clicking refresh alone never marks setup as complete. Google-hosted signup, billing and every campaign decision remain under your control.
                      </p>
                    </div>
                  )}

                  {item.facts.length > 0 && (
                    <ul className="mt-3 space-y-1 text-xs leading-5 text-slate-600">
                      {item.facts.map((fact, index) => <li key={index}>• {fact}</li>)}
                    </ul>
                  )}

                  {item.actions.filter((action) =>
                    provider !== "google" || !["discover-google", "google-first-account", "google-first-account-manual"].includes(action.id),
                  ).length > 0 && (
                    <div className="mt-4 space-y-3">
                      {item.actions.filter((action) =>
                        provider !== "google" || !["discover-google", "google-first-account", "google-first-account-manual"].includes(action.id),
                      ).map((action) => (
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
                                  if (provider === "meta") {
                                    setMetaManualSetupLaunched(true);
                                  }
                                }}
                                className="inline-flex text-xs font-semibold text-blue-700 underline underline-offset-2"
                              >
                                {provider === "google" && googleFirstAccountAction?.id === action.id
                                  ? "Open Google Ads account setup"
                                  : action.id === "google-api-access-upgrade"
                                    ? "Review Google Ads API access requirements"
                                    : action.id === "meta-create-page"
                                      ? "Create a Facebook Page"
                                      : ["meta-add-primary-page", "meta-request-business-admin", "verify-meta-business-role"].includes(action.id)
                                        ? "Open Meta Business Settings"
                                        : action.id === "meta-review-account-billing"
                                          ? "Open Meta billing"
                                          : action.id === "meta-review-account-status"
                                            ? "Review Meta Ad Account status"
                                            : "Open provider page"}
                              </a>

                              {provider === "meta" && action.url && (
                                <button
                                  type="button"
                                  onClick={() => void refreshMetaEligibility()}
                                  disabled={isLoading}
                                  className="text-xs font-semibold text-blue-800 underline underline-offset-2 disabled:opacity-50"
                                >
                                  {isLoading ? "Checking…" : "I’ve finished this step — recheck Meta"}
                                </button>
                              )}
                            </div>
                          ) : action.id === "connect-google" || action.id === "connect-meta" || action.id === "select-google-existing" || action.id === "select-meta-existing" ? (
                            <Link href={providerSettingsHref} className="mt-2 inline-flex text-xs font-semibold text-blue-700 underline underline-offset-2">
                              Review discovered accounts
                            </Link>
                          ) : action.id === "discover-google" ? (
                            <button type="button" onClick={() => void runAction(action)} disabled={isLoading} className="mt-2 text-xs font-semibold text-blue-700 underline underline-offset-2 disabled:opacity-50">
                              Step 3 · Retry Google account discovery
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
