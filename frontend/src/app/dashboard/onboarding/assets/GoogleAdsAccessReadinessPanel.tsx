"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";

type ReadinessStatus =
  | "ready"
  | "action_required"
  | "not_eligible"
  | "permission_missing"
  | "not_selected"
  | "unable_to_verify";

interface GoogleAccessResponse {
  success: true;
  apiVersion: string;
  checkedAt: string;
  account: null | {
    id: string;
    name: string;
    providerStatus: string | null;
    providerStatusLabel: string;
    readiness: ReadinessStatus;
    message: string;
  };
  undeclaredCampaigns: {
    status: ReadinessStatus;
    undeclaredCampaignCount: number | null;
    sampleCampaigns: Array<{ id: string; name: string | null }>;
    possiblyTruncated: boolean;
    message: string;
  };
  userAccessRoster: {
    status: ReadinessStatus;
    totalUsers: number | null;
    roleCounts: Record<string, number> | null;
    message: string;
  };
  connectedIdentityRole: {
    status: "not_matched";
    message: string;
  };
  warnings: string[];
  readOnly: true;
}

const STATUS_LABELS: Record<ReadinessStatus, string> = {
  ready: "Ready",
  action_required: "Action required",
  not_eligible: "Not eligible",
  permission_missing: "Permission missing",
  not_selected: "Not selected",
  unable_to_verify: "Unable to verify",
};

function StatusPill({ status }: { status: ReadinessStatus }) {
  const color =
    status === "ready"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : status === "action_required"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : status === "permission_missing" || status === "not_eligible"
          ? "border-rose-200 bg-rose-50 text-rose-700"
          : "border-slate-200 bg-slate-100 text-slate-600";

  return (
    <span className={"inline-flex rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide " + color}>
      {STATUS_LABELS[status]}
    </span>
  );
}

export default function GoogleAdsAccessReadinessPanel({ enabled }: { enabled: boolean }) {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [result, setResult] = useState<GoogleAccessResponse | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [lastChecked, setLastChecked] = useState("");

  const load = useCallback(async () => {
    if (!enabled || !isSignedIn) return;
    setIsLoading(true);
    setError("");

    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");

      const response = await fetch(API_BASE_URL + "/api/auth/google-assets/access", {
        method: "GET",
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({})) as Partial<GoogleAccessResponse> & { message?: string };

      if (!response.ok || payload.success !== true) {
        throw new Error(payload.message || "Google Ads access check failed (HTTP " + String(response.status) + ").");
      }

      setResult(payload as GoogleAccessResponse);
      setLastChecked(new Date(payload.checkedAt || Date.now()).toLocaleString());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Google Ads access check failed.");
      setResult(null);
    } finally {
      setIsLoading(false);
    }
  }, [enabled, getToken, isSignedIn]);

  useEffect(() => {
    if (enabled && isLoaded && isSignedIn) void load();
  }, [enabled, isLoaded, isSignedIn, load]);

  if (!enabled || !isLoaded) return null;

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-600">Google Ads provider access</p>
          <h2 className="mt-1 text-lg font-bold text-slate-950">Customer status and user access</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500">
            AdSyntra checks the selected customer's live account status and reads the account-level confirmed-user role summary. This is read-only.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={isLoading || !isSignedIn || !enabled}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading ? "Checking…" : "Refresh Google checks"}
        </button>
      </div>

      {error && (
        <div role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {error}
          <p className="mt-1 text-xs leading-5 text-amber-800">
            Check that Google Ads is connected, an account is selected, and the Google Cloud project that owns your OAuth client has the required Google Ads API access level.
          </p>
        </div>
      )}

      {isLoading && !result && !error && (
        <p className="mt-4 text-sm text-slate-500">Checking the selected Google Ads customer…</p>
      )}

      {result && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
            <span>Google Ads API {result.apiVersion}</span>
            {lastChecked && <span>Checked {lastChecked}</span>}
            <span>{result.readOnly ? "Read-only check" : "Provider state check"}</span>
          </div>

          <div className="mt-5 rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">Selected Google Ads customer</h3>
              {result.account && <StatusPill status={result.account.readiness} />}
            </div>
            {!result.account ? (
              <p className="mt-2 text-xs leading-5 text-slate-600">No Google Ads account is selected. Select one in Account Connections to run this check.</p>
            ) : (
              <>
                <p className="mt-2 text-sm font-semibold text-slate-900">{result.account.name}</p>
                <p className="mt-1 break-all font-mono text-[11px] text-slate-500">{result.account.id}</p>
                <p className="mt-2 text-xs leading-5 text-slate-600">Provider status: {result.account.providerStatusLabel}. {result.account.message}</p>
              </>
            )}
          </div>

          <div className="mt-4 rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">Existing campaign EU declarations</h3>
              <StatusPill status={result.undeclaredCampaigns.status} />
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-600">{result.undeclaredCampaigns.message}</p>
            {result.undeclaredCampaigns.sampleCampaigns.length > 0 && (
              <ul className="mt-3 space-y-1">
                {result.undeclaredCampaigns.sampleCampaigns.map((campaign) => (
                  <li key={campaign.id} className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <strong>{campaign.name || "Campaign"}</strong>
                    <span className="ml-2 font-mono text-[10px]">ID {campaign.id}</span>
                  </li>
                ))}
              </ul>
            )}
            {result.undeclaredCampaigns.possiblyTruncated && (
              <p className="mt-2 text-[11px] text-amber-800">Only the first sample campaigns are shown; additional undeclared campaigns may exist.</p>
            )}
            {result.undeclaredCampaigns.status === "action_required" && (
              <a
                href="https://ads.google.com/aw/campaigns"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex rounded-lg bg-amber-700 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-800"
              >
                Review declarations in Google Ads
              </a>
            )}
          </div>

          <div className="mt-4 rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">Account user-access roster</h3>
              <StatusPill status={result.userAccessRoster.status} />
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-600">{result.userAccessRoster.message}</p>
            {result.userAccessRoster.totalUsers !== null && result.userAccessRoster.roleCounts && (
              <>
                <p className="mt-3 text-sm font-semibold text-slate-900">
                  {result.userAccessRoster.totalUsers} confirmed user{result.userAccessRoster.totalUsers === 1 ? "" : "s"}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {Object.entries(result.userAccessRoster.roleCounts)
                    .filter(([, count]) => count > 0)
                    .map(([role, count]) => (
                      <span key={role} className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-700">
                        <strong>{role.replaceAll("_", " ")}</strong>: {count}
                      </span>
                    ))}
                </div>
              </>
            )}
          </div>

          <div className="mt-4 rounded-lg border border-blue-100 bg-blue-50 p-3">
            <p className="text-xs font-semibold text-blue-900">Individual Google role is not matched</p>
            <p className="mt-1 text-xs leading-5 text-blue-800">{result.connectedIdentityRole.message}</p>
          </div>

          {result.warnings.length > 0 && (
            <details className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <summary className="cursor-pointer text-xs font-semibold text-amber-900">Warnings ({result.warnings.length})</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px] leading-5 text-amber-900">
                {result.warnings.map((warning, index) => <li key={index}>{warning}</li>)}
              </ul>
            </details>
          )}
        </>
      )}

      <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <p className="text-xs font-semibold text-slate-800">No Google Ads settings were changed</p>
        <p className="mt-1 text-xs leading-5 text-slate-600">
          AdSyntra only reads customer status, existing campaign declaration status and the confirmed-user role roster. It does not change roles, send invitations, pause campaigns or modify billing. Existing undeclared campaigns affect geographic-targeting edits to those campaigns; every new campaign must still include its own declaration.
        </p>
      </div>
    </section>
  );
}
